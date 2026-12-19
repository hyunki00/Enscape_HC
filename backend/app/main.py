"""API 서버. 실행 (backend 폴더에서):  uvicorn app.main:app --reload --port 8000
자동 문서: http://localhost:8000/docs"""
import hashlib
import uuid
from datetime import datetime
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
from sqlalchemy import select

from . import ai, config, excel, rules
from .db import Reservation, Session, Trip, Vehicle, create_tables
from .seed import seed

app = FastAPI(title="차량 운행일지 API")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
create_tables()
seed()


def _row(obj, **extra) -> dict:
    d = {c.name: getattr(obj, c.name) for c in obj.__table__.columns}
    return {**d, **extra}


@app.get("/api/health")
def health():
    return {"status": "ok", "ai": ai.status(), "fuel_rate": config.FUEL_RATE}


# ───────────── 사진 · AI ─────────────
def _save_photo(f: UploadFile) -> tuple[str, str, bytes]:
    data = f.file.read()
    if not data:
        raise HTTPException(400, "빈 파일이에요")
    name = f"{uuid.uuid4().hex}.{(f.filename or 'jpg').rsplit('.', 1)[-1].lower()[:4]}"
    (config.PHOTO_DIR / name).write_bytes(data)
    return name, hashlib.sha256(data).hexdigest(), data


@app.get("/api/photos/{name}")
def photo(name: str):
    p = config.PHOTO_DIR / name
    if "/" in name or "\\" in name or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


@app.post("/api/ai/odometer")
def read_odometer(photo: UploadFile = File(...)):
    """사진 한 장만 판독해 보기 (저장 안 함). 개발 · 시연용."""
    return ai.read_odometer(photo.file.read())


# ───────────── 차량 ─────────────
class VehicleIn(BaseModel):
    plate: str
    model: str
    kind: str = "corporate"
    owner: str | None = None
    oil_cycle_km: int | None = None
    tire_cycle_km: int | None = None


@app.get("/api/vehicles")
def list_vehicles(kind: str | None = None):
    with Session() as s:
        q = select(Vehicle).where(Vehicle.active)
        if kind:
            q = q.where(Vehicle.kind == kind)
        return [_row(v) for v in s.scalars(q.order_by(Vehicle.plate))]


@app.post("/api/vehicles")
def create_vehicle(body: VehicleIn):
    with Session() as s:
        if s.scalar(select(Vehicle).where(Vehicle.plate == body.plate)):
            raise HTTPException(409, "이미 등록된 차량 번호예요")
        v = Vehicle(**body.model_dump())
        s.add(v)
        s.commit()
        return _row(v)


@app.put("/api/vehicles/{vid}")
def update_vehicle(vid: int, body: VehicleIn):
    with Session() as s:
        v = s.get(Vehicle, vid) or _404()
        for k, val in body.model_dump().items():
            setattr(v, k, val)
        s.commit()
        return _row(v)


@app.delete("/api/vehicles/{vid}")
def delete_vehicle(vid: int):
    """기록이 남아 있을 수 있으므로 지우지 않고 숨긴다."""
    with Session() as s:
        v = s.get(Vehicle, vid) or _404()
        v.active = False
        s.commit()
        return {"ok": True}


# ───────────── 예약 ─────────────
class ReservationIn(BaseModel):
    vehicle_id: int
    user_name: str
    dept: str | None = None
    start_at: datetime
    end_at: datetime
    purpose: str | None = None


def _check_reservation(s, body: ReservationIn, exclude_id: int | None = None):
    if body.end_at <= body.start_at:
        raise HTTPException(400, "종료 시각이 시작 시각보다 늦어야 해요")
    others = s.scalars(select(Reservation).where(Reservation.vehicle_id == body.vehicle_id, ~Reservation.canceled))
    for r in others:
        if r.id != exclude_id and rules.overlaps(body.start_at, body.end_at, r.start_at, r.end_at):
            raise HTTPException(409, {"message": "같은 시간에 이미 예약이 있어요", "conflict": jsonable_encoder(_row(r))})


@app.get("/api/reservations")
def list_reservations(date_from: datetime | None = None, date_to: datetime | None = None, vehicle_id: int | None = None):
    with Session() as s:
        q = select(Reservation).where(~Reservation.canceled)
        if vehicle_id:
            q = q.where(Reservation.vehicle_id == vehicle_id)
        if date_from:
            q = q.where(Reservation.end_at > date_from)
        if date_to:
            q = q.where(Reservation.start_at < date_to)
        return [_row(r) for r in s.scalars(q.order_by(Reservation.start_at))]


@app.post("/api/reservations")
def create_reservation(body: ReservationIn):
    with Session() as s:
        _check_reservation(s, body)
        r = Reservation(**body.model_dump())
        s.add(r)
        s.commit()
        return _row(r)


@app.put("/api/reservations/{rid}")
def update_reservation(rid: int, body: ReservationIn):
    with Session() as s:
        r = s.get(Reservation, rid) or _404()
        _check_reservation(s, body, exclude_id=rid)
        for k, val in body.model_dump().items():
            setattr(r, k, val)
        s.commit()
        return _row(r)


@app.delete("/api/reservations/{rid}")
def cancel_reservation(rid: int):
    with Session() as s:
        r = s.get(Reservation, rid) or _404()
        r.canceled = True
        s.commit()
        return {"ok": True}


# ───────────── 운행 기록 ─────────────
@app.post("/api/trips/start")
def start_trip(vehicle_id: int = Form(...), user_name: str = Form(...), dept: str = Form(None),
               origin: str = Form(None), project: str = Form(None), photo: UploadFile = File(...)):
    """운행 시작: 출발 계기판 사진 저장 → AI가 ODO 읽기. 최종값은 사용자가 확인 후 PATCH로 정한다."""
    name, h, data = _save_photo(photo)
    res = ai.read_odometer(data)
    with Session() as s:
        v = s.get(Vehicle, vehicle_id) or _404()
        t = Trip(vehicle_id=v.id, kind=v.kind, user_name=user_name, dept=dept, origin=origin, project=project,
                 start_at=datetime.now().replace(second=0, microsecond=0),
                 start_photo=name, start_photo_hash=h, start_odo_ai=res["odo_km"], start_odo=res["odo_km"],
                 start_ai_status=res["status"])
        s.add(t)
        s.commit()
        return {"trip": _row(t), "ai": res}


@app.post("/api/trips/{tid}/end")
def end_trip(tid: int, photo: UploadFile = File(...)):
    """운행 종료: 도착 계기판 사진 → AI ODO. 거리 = 도착 − 출발 (최종값 기준)."""
    name, h, data = _save_photo(photo)
    res = ai.read_odometer(data)
    with Session() as s:
        t = s.get(Trip, tid) or _404()
        t.end_photo, t.end_photo_hash = name, h
        t.end_odo_ai = t.end_odo = res["odo_km"]
        t.end_ai_status = res["status"]
        t.end_at = datetime.now().replace(second=0, microsecond=0)
        t.status = "done"
        s.commit()
        return {"trip": _trip_out(s, t), "ai": res}


class TripPatch(BaseModel):
    """사용자가 확인 · 수정하는 값. AI 최초값(start_odo_ai, end_odo_ai)은 여기서 바꿀 수 없다."""
    start_odo: int | None = None
    end_odo: int | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    origin: str | None = None
    via: str | None = None
    destination: str | None = None
    project: str | None = None
    fuel_liter: float | None = None
    fuel_amount: int | None = None
    card_type: str | None = None
    trip_type: str | None = None
    account: str | None = None
    company: str | None = None
    toll: int | None = None
    parking: int | None = None
    doc_no: str | None = None
    memo: str | None = None


@app.patch("/api/trips/{tid}")
def patch_trip(tid: int, body: TripPatch):
    with Session() as s:
        t = s.get(Trip, tid) or _404()
        for k, val in body.model_dump(exclude_unset=True).items():
            setattr(t, k, val)
        s.commit()
        return _trip_out(s, t)


@app.post("/api/trips/{tid}/confirm")
def confirm_trip(tid: int, confirmed: bool = True):
    with Session() as s:
        t = s.get(Trip, tid) or _404()
        t.confirmed = confirmed
        s.commit()
        return _trip_out(s, t)


def _trip_out(s, t: Trip) -> dict:
    same_car = list(s.scalars(select(Trip).where(Trip.vehicle_id == t.vehicle_id)))
    prev = max((o for o in same_car if o.id != t.id and o.end_at and t.start_at and o.end_at <= t.start_at),
               key=lambda o: o.end_at, default=None)
    v = s.get(Vehicle, t.vehicle_id)
    return _row(t, distance=t.distance, plate=v.plate, model=v.model,
                warnings=rules.check_trip(t, same_car, prev.end_odo if prev else None),
                fuel_cost=rules.fuel_cost(t.distance, config.FUEL_RATE) if t.kind == "personal" else None)


def _trips(s, kind=None, vehicle_id=None, user=None, date_from=None, date_to=None):
    q = select(Trip)
    if kind:
        q = q.where(Trip.kind == kind)
    if vehicle_id:
        q = q.where(Trip.vehicle_id == vehicle_id)
    if user:
        q = q.where(Trip.user_name.contains(user) | Trip.dept.contains(user))
    if date_from:
        q = q.where(Trip.start_at >= date_from)
    if date_to:
        q = q.where(Trip.start_at < date_to)
    return list(s.scalars(q.order_by(Trip.start_at)))


@app.get("/api/trips")
def list_trips(kind: str | None = None, vehicle_id: int | None = None, user: str | None = None,
               date_from: datetime | None = None, date_to: datetime | None = None):
    with Session() as s:
        return [_trip_out(s, t) for t in reversed(_trips(s, kind, vehicle_id, user, date_from, date_to))]


@app.get("/api/trips/{tid}")
def get_trip(tid: int):
    with Session() as s:
        return _trip_out(s, s.get(Trip, tid) or _404())


# ───────────── 엑셀 ─────────────
def _xlsx(data: bytes, name: str) -> Response:
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


@app.get("/api/export/corporate")
def export_corporate(vehicle_id: int, date_from: datetime | None = None, date_to: datetime | None = None):
    with Session() as s:
        v = s.get(Vehicle, vehicle_id) or _404()
        trips = [t for t in _trips(s, "corporate", vehicle_id, None, date_from, date_to) if t.status == "done"]
        return _xlsx(excel.corporate_log(v, trips), excel.filename(f"운행기록부_{v.plate}"))


@app.get("/api/export/personal")
def export_personal(user: str, dept: str = "", date_from: datetime | None = None, date_to: datetime | None = None,
                    rate: int = Query(None)):
    with Session() as s:
        trips = [t for t in _trips(s, "personal", None, user, date_from, date_to) if t.status == "done"]
        return _xlsx(excel.personal_expense(user, dept, trips, rate or config.FUEL_RATE), excel.filename(f"개인경비_{user}"))


# ───────────── 조직도 · 프로젝트 (API 명세가 오면 교체) ─────────────
@app.get("/api/org/users")
def org_users(q: str = ""):
    """TODO: 조직도 API 명세서를 받으면 실제 API 호출로 교체."""
    users = [{"name": "[사원 이름]", "dept": "[부서]"}]
    return [u for u in users if q in u["name"] or q in u["dept"]]


@app.get("/api/projects")
def projects():
    """TODO: 프로젝트 목록 API로 교체."""
    return [{"code": "P-0000", "name": "[프로젝트명]"}]


def _404():
    raise HTTPException(404, "없는 항목이에요")

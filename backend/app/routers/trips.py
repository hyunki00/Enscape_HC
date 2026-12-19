"""운행 기록: 사진 · AI · 시작 · 종료 · 수정 · 확인 · 목록. [담당: A — 직원 흐름 / 목록 · 확인 · 수정 API는 우정도 사용]"""
import hashlib
import io
import uuid
from datetime import datetime

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import ai, config, rules
from ..common import available_vehicle, not_found, row
from ..db import Session, Trip, Vehicle

router = APIRouter()


# ───────────── 사진 · AI ─────────────
def exif_taken_at(data: bytes) -> datetime | None:
    """사진 EXIF의 촬영 시각(DateTimeOriginal). 없으면 None → 화면에 '미확인' (업로드 시각으로 대신하지 않음)."""
    try:
        import io
        from PIL import Image
        ex = Image.open(io.BytesIO(data)).getexif()
        raw = ex.get_ifd(0x8769).get(36867) or ex.get(306)        # DateTimeOriginal, 없으면 DateTime
        return datetime.strptime(str(raw).strip("\x00 "), "%Y:%m:%d %H:%M:%S") if raw else None
    except Exception:
        return None


def _read_photo(f: UploadFile) -> bytes:
    data = f.file.read()
    if not data:
        raise HTTPException(400, "빈 파일이에요")
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.load()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, "사진 파일을 읽을 수 없어요. JPG 또는 PNG로 다시 저장해 첨부해 주세요.") from None
    return data


def _save_photo(f: UploadFile) -> tuple[str, str, bytes]:
    data = _read_photo(f)
    name = f"{uuid.uuid4().hex}.{(f.filename or 'jpg').rsplit('.', 1)[-1].lower()[:4]}"
    (config.PHOTO_DIR / name).write_bytes(data)
    return name, hashlib.sha256(data).hexdigest(), data


@router.get("/api/photos/{name}")
def photo(name: str):
    p = config.PHOTO_DIR / name
    if "/" in name or "\\" in name or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


@router.post("/api/ai/odometer")
def read_odometer(photo: UploadFile = File(...)):
    """사진 한 장만 판독해 보기 (저장 안 함). 개발 · 시연용."""
    return ai.read_odometer(_read_photo(photo))


# ───────────── 운행 기록 ─────────────
@router.post("/api/trips/start")
def start_trip(vehicle_id: int = Form(...), user_name: str = Form(...), dept: str = Form(None),
               origin: str = Form(None), project: str = Form(None), photo: UploadFile = File(...)):
    """운행 시작: 출발 계기판 사진 저장 → AI가 ODO 읽기. 최종값은 사용자가 확인 후 PATCH로 정한다."""
    with Session() as s:
        available_vehicle(s, vehicle_id)
    name, h, data = _save_photo(photo)
    res = ai.read_odometer(data)
    with Session() as s:
        v = available_vehicle(s, vehicle_id)
        t = Trip(vehicle_id=v.id, kind=v.kind, user_name=user_name, dept=dept, origin=origin, project=project,
                 start_at=datetime.now().replace(second=0, microsecond=0),
                 start_photo=name, start_photo_hash=h, start_odo_ai=res["odo_km"], start_odo=res["odo_km"],
                 start_ai_status=res["status"], photo_taken_at=exif_taken_at(data), start_uploaded_at=datetime.now())
        s.add(t)
        s.commit()
        return {"trip": row(t), "ai": res}


@router.post("/api/trips/{tid}/end")
def end_trip(tid: int, photo: UploadFile = File(...)):
    """운행 종료: 도착 계기판 사진 → AI ODO. 거리 = 도착 − 출발 (최종값 기준)."""
    name, h, data = _save_photo(photo)
    res = ai.read_odometer(data)
    with Session() as s:
        t = s.get(Trip, tid) or not_found()
        t.end_photo, t.end_photo_hash = name, h
        t.end_odo_ai = t.end_odo = res["odo_km"]
        t.end_ai_status = res["status"]
        t.end_at = datetime.now().replace(second=0, microsecond=0)
        t.end_photo_taken_at, t.end_uploaded_at = exif_taken_at(data), datetime.now()
        t.status = "done"
        s.commit()
        return {"trip": _trip_out(s, t), "ai": res}


class TripPatch(BaseModel):
    """사용자가 확인 · 수정하는 값. AI 최초값(start_odo_ai, end_odo_ai)은 여기서 바꿀 수 없다."""
    start_odo: int | None = Field(None, ge=0)
    end_odo: int | None = Field(None, ge=0)
    start_at: datetime | None = None
    end_at: datetime | None = None
    origin: str | None = None
    via: str | None = None
    destination: str | None = None
    project: str | None = None
    fuel_liter: float | None = Field(None, ge=0)
    fuel_amount: int | None = Field(None, ge=0)
    card_type: str | None = None
    trip_type: str | None = None
    account: str | None = None
    company: str | None = None
    toll: int | None = Field(None, ge=0)
    parking: int | None = Field(None, ge=0)
    daily_allowance: int | None = Field(None, ge=0)
    holiday_pay: int | None = Field(None, ge=0)
    other_cost: int | None = Field(None, ge=0)
    fuel_manual: int | None = Field(None, ge=0)
    doc_no: str | None = None
    memo: str | None = None


@router.patch("/api/trips/{tid}")
def patch_trip(tid: int, body: TripPatch):
    updates = body.model_dump(exclude_unset=True)

    # 1. 저장 전 경비 및 ODO 검증
    if rules.invalid_trip_values(updates):
        raise HTTPException(
            422,
            "경비와 누적 주행거리는 0 이상의 올바른 숫자로 입력해 주세요."
        )

    with Session() as s:
        t = s.get(Trip, tid) or not_found()

        # 2. 실제 변경 여부 확인
        changed = any(
            getattr(t, k) != val
            for k, val in updates.items()
        )

        # 3. 운행 정보 수정
        for k, val in updates.items():
            setattr(t, k, val)

        # 4. 변경된 기록은 관리자 재확인 필요
        if changed:
            t.confirmed = False

        # 5. DB 저장 및 응답
        s.commit()
        return _trip_out(s, t)


@router.post("/api/trips/{tid}/confirm")
def confirm_trip(tid: int, confirmed: bool = True):
    with Session() as s:
        t = s.get(Trip, tid) or not_found()
        t.confirmed = confirmed
        s.commit()
        return _trip_out(s, t)


def _trip_out(s, t: Trip) -> dict:
    same_car = list(s.scalars(select(Trip).where(Trip.vehicle_id == t.vehicle_id)))
    prev = max((o for o in same_car if o.id != t.id and o.end_at and t.start_at and o.end_at <= t.start_at),
               key=lambda o: o.end_at, default=None)
    v = s.get(Vehicle, t.vehicle_id)
    return row(t, distance=t.distance, plate=v.plate, model=v.model,
                warnings=rules.check_trip(t, same_car, prev.end_odo if prev else None),
                fuel_cost=(t.fuel_manual if t.fuel_manual is not None else rules.fuel_cost(t.distance, config.FUEL_RATE))
                if t.kind == "personal" else None)


def trips_query(s, kind=None, vehicle_id=None, user=None, date_from=None, date_to=None):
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


@router.get("/api/trips")
def list_trips(kind: str | None = None, vehicle_id: int | None = None, user: str | None = None,
               date_from: datetime | None = None, date_to: datetime | None = None):
    with Session() as s:
        return [_trip_out(s, t) for t in reversed(trips_query(s, kind, vehicle_id, user, date_from, date_to))]


@router.get("/api/trips/{tid}")
def get_trip(tid: int):
    with Session() as s:
        return _trip_out(s, s.get(Trip, tid) or not_found())

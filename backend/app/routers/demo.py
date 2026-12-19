"""시연 데이터 넣기 · 지우기 [담당: A]

배포 서버(Render 무료)는 재시작하면 DB가 비므로, 관리자 화면 버튼 한 번으로 예시 기록을 넣는다.
- 숫자는 과제 안내서 계산 예시(25,086 → 25,214km = 128km, 128 × 190 = 24,320원)와
  개인경비 작성 예시 PDF(용인 → 오창 → 용인 186km, 통행료 10,000원)를 따른다.
- 사진은 넣지 않는다 (제공 사진은 공개 저장소 · 서버에 올리지 않는 규칙). 사진 판독은 시연 때 휴대폰 화면에서 직접.
- 이름은 가상 인물. 모든 기록의 적요(memo)가 '[시연]'으로 시작해서 지우기 버튼으로 이것만 지운다.
"""
from datetime import datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import delete, select

from .. import rules
from ..db import Reservation, Session, Trip, Vehicle

router = APIRouter()
TAG = "[시연]"
DEMO_PEOPLE = ("김민수", "이서연", "박지훈", "최유진", "홍길동")


def _vehicle(s, plate, model, kind="corporate", owner=None):
    v = s.scalar(select(Vehicle).where(Vehicle.plate == plate))
    if not v:
        v = Vehicle(plate=plate, model=model, kind=kind, owner=owner)
        s.add(v)
        s.flush()
    return v


def _at(day: datetime, hm: str) -> datetime:
    h, m = map(int, hm.split(":"))
    return day.replace(hour=h, minute=m, second=0, microsecond=0)


@router.post("/api/demo/seed")
def seed_demo():
    with Session() as s:
        if s.scalar(select(Trip).where(Trip.memo.like(f"{TAG}%"))):
            return {"ok": True, "message": "시연 데이터가 이미 들어가 있어요", "added": 0}
        today = datetime.now()
        d = lambda n: today - timedelta(days=n)                       # noqa: E731
        car = s.scalar(select(Vehicle).where(Vehicle.kind == "corporate", Vehicle.active).order_by(Vehicle.id)) \
            or _vehicle(s, "195호6707", "카니발")
        car2 = _vehicle(s, "12가3456", "쏘나타 (시연)")
        mine = _vehicle(s, "34나5678", "아반떼 (시연)", "personal", "홍길동")

        trips = [
            # 법인 ① 과제 안내서 계산 예시 그대로 · 주유 · 관리자 확인 완료
            dict(vehicle_id=car.id, kind="corporate", user_name="김민수", dept="P&C팀", start_at=_at(d(3), "09:00"), end_at=_at(d(3), "12:10"),
                 origin="본사", destination="(주)한화 아산", start_odo_ai=25086, start_odo=25086, end_odo_ai=25214, end_odo=25214,
                 start_ai_status="ok", end_ai_status="ok", fuel_liter=40.0, fuel_amount=68000, card_type="법인", confirmed=True, memo=f"{TAG} 계산 예시"),
            # 법인 ② AI가 잘못 읽어 사용자가 고친 기록 → 'AI 최초값 ≠ 최종값' 표시
            dict(vehicle_id=car.id, kind="corporate", user_name="이서연", dept="설계팀", start_at=_at(d(2), "13:30"), end_at=_at(d(2), "17:00"),
                 origin="본사", destination="평택 현장", start_odo_ai=25214, start_odo=25214, end_odo_ai=25391, end_odo=25301,
                 start_ai_status="ok", end_ai_status="ok", memo=f"{TAG} AI 오인식 수정"),
            # 법인 ③ 도착 ODO < 출발 ODO → 거리 역전 경고
            # (문제 기록 두 건은 두 번째 차량에 모았다 → 카니발 운행기록부는 바로 내려받기, 쏘나타는 '수정 후 내려받기' 시연)
            dict(vehicle_id=car2.id, kind="corporate", user_name="박지훈", dept="영업팀", start_at=_at(d(2), "10:00"), end_at=_at(d(2), "11:30"),
                 origin="본사", destination="(주)서브원 판교", start_odo_ai=51728, start_odo=51728, end_odo_ai=51700, end_odo=51700,
                 start_ai_status="ok", end_ai_status="ok", memo=f"{TAG} 거리 역전"),
            # 법인 ④ 다른 차량 · 도착 시각이 출발보다 빠름 → 시간 오류 안내
            dict(vehicle_id=car2.id, kind="corporate", user_name="최유진", dept="품질팀", start_at=_at(d(1), "15:00"), end_at=_at(d(1), "14:20"),
                 origin="본사", destination="(주)성우 화성", start_odo_ai=51790, start_odo=51790, end_odo_ai=51842, end_odo=51842,
                 start_ai_status="ok", end_ai_status="ok", fuel_liter=35.5, fuel_amount=60350, card_type="개인", memo=f"{TAG} 시간 역전"),
        ]
        # 개인 — 작성 예시 PDF의 출장 패턴 (여비교통비 · 국내출장 · 용인 → 오창 → 용인, 186km, 통행료 10,000원)
        odo = 40120
        for n, (km, via, dest, extra) in enumerate([(186, "오창", "용인", {}), (93, None, "오창", {}),
                                                     (93, None, "용인", {"daily_allowance": 20000}), (186, "오창", "용인", {"holiday_pay": 50000})]):
            day = d(6 - n)
            trips.append(dict(vehicle_id=mine.id, kind="personal", user_name="홍길동", dept="기술팀", start_at=_at(day, "08:30"), end_at=_at(day, "18:40"),
                              origin="용인" if dest != "용인" or via else "오창", via=via, destination=dest, company="(주)엘지에너지솔루션",
                              trip_type="국내출장", account="여비교통비", project="LGES 외관검사기 광학계 개조", doc_no=f"출장-2026-{120 + n}",
                              start_odo_ai=odo, start_odo=odo, end_odo_ai=odo + km, end_odo=odo + km, start_ai_status="ok", end_ai_status="ok",
                              toll=10000, parking=0, memo=f"{TAG} 작성 예시", **extra))
            odo += km
        for t in trips:
            s.add(Trip(status="done", **t))

        added_r = 0
        day = today.replace(second=0, microsecond=0)
        for vid, who, dept, a, b, purpose in [(car.id, "김민수", "P&C팀", "09:00", "12:00", "(주)한화 아산"),
                                              (car.id, "이서연", "설계팀", "14:00", "17:30", "평택 현장"),
                                              (car2.id, "최유진", "품질팀", "10:00", "15:00", "(주)성우 화성")]:
            st, en = _at(day, a), _at(day, b)
            busy = s.scalars(select(Reservation).where(Reservation.vehicle_id == vid, ~Reservation.canceled))
            if not any(rules.overlaps(st, en, r.start_at, r.end_at) for r in busy):
                s.add(Reservation(vehicle_id=vid, user_name=who, dept=dept, start_at=st, end_at=en, purpose=purpose))
                added_r += 1
        s.commit()
        return {"ok": True, "message": f"운행 {len(trips)}건 · 예약 {added_r}건을 넣었어요", "added": len(trips)}


@router.post("/api/demo/clear")
def clear_demo():
    """'[시연]' 운행 기록과 시연 인물의 예약만 지운다 (직접 등록한 기록 · 차량은 그대로)."""
    with Session() as s:
        n = s.execute(delete(Trip).where(Trip.memo.like(f"{TAG}%"))).rowcount
        m = s.execute(delete(Reservation).where(Reservation.user_name.in_(DEMO_PEOPLE))).rowcount
        s.commit()
        return {"ok": True, "message": f"시연 운행 {n}건 · 예약 {m}건을 지웠어요"}

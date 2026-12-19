"""처음 실행할 때 법인차량 기본 목록을 넣는다 (DB가 비어 있을 때만).
제공 자료의 '법인차량 목록'을 받으면 여기 값을 바꾸면 된다."""
from sqlalchemy import select

from .db import Session, Vehicle

CORPORATE = [
    ("195호6707", "카니발"),    # 운행기록부 양식 제목에 있던 차량
]


def seed():
    with Session() as s:
        if s.scalar(select(Vehicle)):
            return
        s.add_all(Vehicle(plate=p, model=m, kind="corporate", oil_cycle_km=10000, tire_cycle_km=50000) for p, m in CORPORATE)
        s.commit()

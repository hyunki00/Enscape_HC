"""법인차량 예약 (겹침 방지). [담당: A]"""
from datetime import datetime

from fastapi import APIRouter, HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel
from sqlalchemy import select

from .. import rules
from ..common import available_vehicle, not_found, row
from ..db import Reservation, Session

router = APIRouter()


# ───────────── 예약 ─────────────
class ReservationIn(BaseModel):
    vehicle_id: int
    user_name: str
    dept: str | None = None
    start_at: datetime
    end_at: datetime
    purpose: str | None = None


def _check_reservation(s, body: ReservationIn, exclude_id: int | None = None):
    available_vehicle(s, body.vehicle_id)
    if body.end_at <= body.start_at:
        raise HTTPException(400, "종료 시각이 시작 시각보다 늦어야 해요")
    others = s.scalars(select(Reservation).where(Reservation.vehicle_id == body.vehicle_id, ~Reservation.canceled))
    for r in others:
        if r.id != exclude_id and rules.overlaps(body.start_at, body.end_at, r.start_at, r.end_at):
            raise HTTPException(409, {"message": "같은 시간에 이미 예약이 있어요", "conflict": jsonable_encoder(row(r))})


@router.get("/api/reservations")
def list_reservations(date_from: datetime | None = None, date_to: datetime | None = None, vehicle_id: int | None = None):
    with Session() as s:
        q = select(Reservation).where(~Reservation.canceled)
        if vehicle_id:
            q = q.where(Reservation.vehicle_id == vehicle_id)
        if date_from:
            q = q.where(Reservation.end_at > date_from)
        if date_to:
            q = q.where(Reservation.start_at < date_to)
        return [row(r) for r in s.scalars(q.order_by(Reservation.start_at))]


@router.post("/api/reservations")
def create_reservation(body: ReservationIn):
    with Session() as s:
        _check_reservation(s, body)
        r = Reservation(**body.model_dump())
        s.add(r)
        s.commit()
        return row(r)


@router.put("/api/reservations/{rid}")
def update_reservation(rid: int, body: ReservationIn):
    with Session() as s:
        r = s.get(Reservation, rid) or not_found()
        _check_reservation(s, body, exclude_id=rid)
        for k, val in body.model_dump().items():
            setattr(r, k, val)
        s.commit()
        return row(r)


@router.delete("/api/reservations/{rid}")
def cancel_reservation(rid: int):
    with Session() as s:
        r = s.get(Reservation, rid) or not_found()
        r.canceled = True
        s.commit()
        return {"ok": True}

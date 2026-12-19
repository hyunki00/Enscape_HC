"""법인 · 개인 차량. [담당: 우정 — 관리자 차량 관리]"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from ..common import not_found, row
from ..db import Session, Vehicle

router = APIRouter()


# ───────────── 차량 ─────────────
class VehicleIn(BaseModel):
    plate: str
    model: str
    kind: str = "corporate"
    owner: str | None = None
    oil_cycle_km: int | None = None
    tire_cycle_km: int | None = None


@router.get("/api/vehicles")
def list_vehicles(kind: str | None = None):
    with Session() as s:
        q = select(Vehicle).where(Vehicle.active)
        if kind:
            q = q.where(Vehicle.kind == kind)
        return [row(v) for v in s.scalars(q.order_by(Vehicle.plate))]


@router.post("/api/vehicles")
def create_vehicle(body: VehicleIn):
    with Session() as s:
        if s.scalar(select(Vehicle).where(Vehicle.plate == body.plate)):
            raise HTTPException(409, "이미 등록된 차량 번호예요")
        v = Vehicle(**body.model_dump())
        s.add(v)
        s.commit()
        return row(v)


@router.put("/api/vehicles/{vid}")
def update_vehicle(vid: int, body: VehicleIn):
    with Session() as s:
        v = s.get(Vehicle, vid) or not_found()
        for k, val in body.model_dump().items():
            setattr(v, k, val)
        s.commit()
        return row(v)


@router.delete("/api/vehicles/{vid}")
def delete_vehicle(vid: int):
    """기록이 남아 있을 수 있으므로 지우지 않고 숨긴다."""
    with Session() as s:
        v = s.get(Vehicle, vid) or not_found()
        v.active = False
        s.commit()
        return {"ok": True}

"""법인 · 개인 차량. [담당: 우정 — 관리자 차량 관리]"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator
from typing import Literal
from sqlalchemy.exc import IntegrityError
from sqlalchemy import select

from .. import erp
from ..common import not_found, row
from ..db import Session, Vehicle

router = APIRouter()


# ───────────── 차량 ─────────────
class VehicleIn(BaseModel):
    plate: str = Field(min_length=1, max_length=20)
    model: str = Field(min_length=1, max_length=40)
    kind: Literal["corporate", "personal"] = "corporate"
    owner: str | None = None
    oil_cycle_km: int | None = Field(None, gt=0)
    tire_cycle_km: int | None = Field(None, gt=0)
    capacity: int | None = Field(None, gt=0)

    @field_validator("plate", "model", mode="before")
    @classmethod
    def clean_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("owner", mode="before")
    @classmethod
    def clean_owner(cls, value):
        return value.strip() or None if isinstance(value, str) else value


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
        try:
            s.commit()
        except IntegrityError:
            s.rollback()
            raise HTTPException(409, "이미 등록된 차량 번호예요")
        return row(v)


@router.put("/api/vehicles/{vid}")
def update_vehicle(vid: int, body: VehicleIn):
    with Session() as s:
        v = s.get(Vehicle, vid) or not_found()
        if s.scalar(select(Vehicle).where(Vehicle.plate == body.plate, Vehicle.id != vid)):
            raise HTTPException(409, "이미 등록된 차량 번호예요")
        if v.kind != body.kind:
            raise HTTPException(400, "등록된 차량의 법인/개인 구분은 변경할 수 없어요")
        for k, val in body.model_dump().items():
            setattr(v, k, val)
        try:
            s.commit()
        except IntegrityError:
            s.rollback()
            raise HTTPException(409, "이미 등록된 차량 번호예요")
        return row(v)


@router.delete("/api/vehicles/{vid}")
def delete_vehicle(vid: int):
    """기록이 남아 있을 수 있으므로 지우지 않고 숨긴다."""
    with Session() as s:
        v = s.get(Vehicle, vid) or not_found()
        v.active = False
        s.commit()
        return {"ok": True}


@router.get("/api/vehicles/models")
def corporate_models():
    return [v for v in erp.vehicles() or [] if v["model"] != "법인차량"]


@router.put("/api/vehicles/{vid}/repair")
def set_repair(vid: int, repairing: bool):
    with Session.begin() as s:
        vehicle = s.get(Vehicle, vid) or not_found()
        if not vehicle.active or vehicle.kind != "corporate":
            raise HTTPException(400, "등록된 법인차량만 변경할 수 있어요")
        vehicle.repairing = repairing
        return row(vehicle)

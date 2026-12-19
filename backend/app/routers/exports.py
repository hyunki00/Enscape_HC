"""엑셀 다운로드 (회사 양식). [담당: 우정]"""
from datetime import datetime
from urllib.parse import quote

from fastapi import APIRouter, Query
from fastapi.responses import Response

from .. import config, excel
from ..common import not_found
from ..db import Session, Vehicle
from .trips import trips_query

router = APIRouter()


# ───────────── 엑셀 ─────────────
def _xlsx(data: bytes, name: str) -> Response:
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


@router.get("/api/export/corporate")
def export_corporate(vehicle_id: int, date_from: datetime | None = None, date_to: datetime | None = None):
    with Session() as s:
        v = s.get(Vehicle, vehicle_id) or not_found()
        trips = [t for t in trips_query(s, "corporate", vehicle_id, None, date_from, date_to) if t.status == "done"]
        return _xlsx(excel.corporate_log(v, trips), excel.filename(f"운행기록부_{v.plate}"))


@router.get("/api/export/personal")
def export_personal(user: str, dept: str = "", date_from: datetime | None = None, date_to: datetime | None = None,
                    rate: int = Query(None)):
    with Session() as s:
        trips = [t for t in trips_query(s, "personal", None, user, date_from, date_to) if t.status == "done"]
        return _xlsx(excel.personal_expense(user, dept, trips, rate or config.FUEL_RATE), excel.filename(f"개인경비_{user}"))

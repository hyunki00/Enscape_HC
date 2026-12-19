"""엑셀 다운로드 (회사 양식). [담당: 팀원]"""
from datetime import datetime, timedelta
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from .. import config, excel, rules
from ..common import not_found
from ..db import Session, Vehicle
from .trips import trips_query

router = APIRouter()


def _xlsx(data: bytes, name: str) -> Response:
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


def _period(date_from, date_to):
    """날짜만 받은 종료일은 그 날 전체를 포함한다. 시각이 있으면 기존 배타적 종료 기준 유지."""
    try:
        start = datetime.fromisoformat(date_from) if date_from else None
        end = datetime.fromisoformat(date_to) if date_to else None
        if end and len(date_to) == 10:
            end += timedelta(days=1)
        if (start and start.tzinfo) or (end and end.tzinfo):
            raise ValueError
        if start and end and start >= end:
            raise ValueError
    except (ValueError, OverflowError):
        raise HTTPException(400, "조회 기간이 올바르지 않아요")
    return start, end


def _check_export(trips):
    if not trips:
        raise HTTPException(400, "내려받을 완료 운행 기록이 없어요")
    for t in trips:
        if t.distance is None or t.distance < 0 or not t.start_at or not t.end_at or t.end_at < t.start_at:
            raise HTTPException(400, f"운행 기록 #{t.id}의 일시 또는 ODO를 먼저 확인해 주세요")
        if rules.invalid_trip_values(t):
            raise HTTPException(400, f"운행 기록 #{t.id}의 음수/잘못된 경비 또는 ODO를 수정해 주세요")


@router.get("/api/export/corporate")
def export_corporate(vehicle_id: int, date_from: str | None = None, date_to: str | None = None, user: str | None = None):
    start, end = _period(date_from, date_to)
    with Session() as s:
        v = s.get(Vehicle, vehicle_id) or not_found()
        if v.kind != "corporate":
            raise HTTPException(400, "법인차량을 선택해 주세요")
        trips = [t for t in trips_query(s, "corporate", vehicle_id, user, start, end) if t.status == "done"]
        _check_export(trips)
        try:
            return _xlsx(excel.corporate_log(v, trips), excel.filename(f"운행기록부_{v.plate}"))
        except FileNotFoundError:
            raise HTTPException(503, "법인차량 엑셀 원본 양식이 없어요. 관리자에게 문의해 주세요")


@router.get("/api/export/personal")
def export_personal(user: str, dept: str = "", date_from: str | None = None, date_to: str | None = None,
                    rate: int | None = Query(None, ge=0), vehicle_id: int | None = None):
    user = user.strip()
    if not user:
        raise HTTPException(400, "정산 대상 사원 이름을 선택해 주세요")
    start, end = _period(date_from, date_to)
    with Session() as s:
        trips = [t for t in trips_query(s, "personal", vehicle_id, user, start, end)
                 if t.status == "done" and t.user_name == user and (not dept or (t.dept or "") == dept)]
        _check_export(trips)
        departments = {t.dept or "" for t in trips}
        if len(departments) > 1:
            raise HTTPException(400, "같은 이름의 부서가 여러 개예요. 부서를 선택해 주세요")
        actual_dept = dept or next(iter(departments))
        try:
            data = excel.personal_expense(user, actual_dept, trips, config.FUEL_RATE if rate is None else rate)
            return _xlsx(data, excel.filename(f"개인경비_{user}"))
        except FileNotFoundError:
            raise HTTPException(503, "개인차량 엑셀 원본 양식이 없어요. 관리자에게 문의해 주세요")

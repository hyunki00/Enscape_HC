"""검증 규칙 (과제 안내 4장 '확인할 상황'). 화면 · 엑셀 · 테스트가 모두 이 함수를 쓴다."""
from datetime import datetime
from math import isfinite

# 경고 코드 → (등급, 화면 문구). 등급: bad(위험) · warn(경고) · info(정보)
MESSAGES = {
    "ODO_MISSING": ("warn", "ODO를 읽지 못했어요. 재촬영하거나 직접 입력해 주세요"),
    "ODO_REVERSED": ("bad", "도착 ODO가 출발 ODO보다 작아요 (거리 역전)"),
    "TIME_REVERSED": ("bad", "도착 시각이 출발 시각보다 빨라요"),
    "ZERO_DISTANCE": ("warn", "운행거리가 0km예요"),
    "SAME_PHOTO": ("bad", "출발과 도착에 같은 사진을 썼어요"),
    "PHOTO_REUSED": ("warn", "다른 운행에 쓴 사진과 같은 사진이에요"),
    "DUPLICATE_TRIP": ("warn", "같은 차량 · 같은 시각의 운행이 이미 있어요 (중복 의심)"),
    "ODO_GAP": ("info", "직전 운행의 도착 ODO와 이번 출발 ODO가 달라요"),
    "INVALID_EXPENSE": ("bad", "경비는 0 이상의 숫자로 입력해 주세요"),
    "INVALID_ODO": ("bad", "누적 주행거리는 0 이상의 정수로 입력해 주세요"),
    "AI_EDITED": ("info", "AI 인식값을 사용자가 수정했어요"),
}


def check_trip(trip, others=(), prev_end_odo: int | None = None) -> list[dict]:
    """trip: db.Trip. others: 같은 차량의 다른 운행들. prev_end_odo: 같은 차량 직전 운행의 도착 ODO."""
    codes = []
    invalid = invalid_trip_values(trip)
    if any(k in EXPENSE_FIELDS for k in invalid):
        codes.append("INVALID_EXPENSE")
    if any(k in ODO_FIELDS for k in invalid):
        codes.append("INVALID_ODO")
    if trip.status == "done" and (trip.start_odo is None or trip.end_odo is None):
        codes.append("ODO_MISSING")
    if trip.start_odo is not None and trip.end_odo is not None:
        if trip.end_odo < trip.start_odo:
            codes.append("ODO_REVERSED")
        elif trip.end_odo == trip.start_odo:
            codes.append("ZERO_DISTANCE")
    if trip.start_at and trip.end_at and trip.end_at < trip.start_at:
        codes.append("TIME_REVERSED")
    if trip.start_photo_hash and trip.start_photo_hash == trip.end_photo_hash:
        codes.append("SAME_PHOTO")
    my_hashes = {h for h in (trip.start_photo_hash, trip.end_photo_hash) if h}
    for o in others:
        if o.id == trip.id:
            continue
        if my_hashes & {o.start_photo_hash, o.end_photo_hash}:
            codes.append("PHOTO_REUSED")
        if o.start_at and trip.start_at and abs((o.start_at - trip.start_at).total_seconds()) < 60:
            codes.append("DUPLICATE_TRIP")
    if prev_end_odo is not None and trip.start_odo is not None and prev_end_odo != trip.start_odo:
        codes.append("ODO_GAP")
    if (trip.start_odo_ai is not None and trip.start_odo != trip.start_odo_ai) or \
       (trip.end_odo_ai is not None and trip.end_odo != trip.end_odo_ai):
        codes.append("AI_EDITED")
    seen, out = set(), []
    for c in codes:
        if c not in seen:
            seen.add(c)
            level, msg = MESSAGES[c]
            out.append({"code": c, "level": level, "message": msg})
    return out


def overlaps(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    """두 시간대가 겹치나? 끝 = 다음 시작은 겹치지 않음 (14:00 종료, 14:00 시작 가능)."""
    return a_start < b_end and b_start < a_end


def fuel_cost(distance_km: int | None, rate: int) -> int:
    """개인차량 유류환산 금액 = 거리 × 단가 (예: 128 × 190 = 24,320원)."""
    return max(distance_km or 0, 0) * rate


# TripPatch에서도 이 공통 함수를 호출하면 저장 전 검증이 가능하다.
EXPENSE_FIELDS = ("fuel_liter", "fuel_amount", "toll", "parking", "daily_allowance", "holiday_pay", "other_cost", "fuel_manual")
ODO_FIELDS = ("start_odo", "end_odo")

def invalid_trip_values(values) -> list[str]:
    """기존 운행 객체 또는 수정 payload에서 음수·문자열·NaN·소수 ODO/금액을 검출."""
    invalid = []
    for field in ODO_FIELDS + EXPENSE_FIELDS:
        value = values.get(field) if isinstance(values, dict) else getattr(values, field, None)
        if value is None:
            continue
        if (isinstance(value, bool) or not isinstance(value, (int, float)) or
            value < 0 or value > 9_223_372_036_854_775_807 or not isfinite(value) or (field != "fuel_liter" and value != int(value))):
            invalid.append(field)
    return invalid

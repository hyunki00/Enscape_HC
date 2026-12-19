"""회사 엑셀 양식(backend/templates)에 그대로 채워 넣는다. 서식 · 열 순서 · 수식은 건드리지 않는다."""
import io
from datetime import datetime

from openpyxl import load_workbook

from .config import TEMPLATE_DIR

CORP_FIRST_ROW, CORP_LAST_ROW = 5, 31         # 운행기록부: 5행부터 27줄
PERS_FIRST_ROW, PERS_LAST_ROW = 10, 81        # 개인경비 내역서: 10행부터 (J=유류환산, P=합계, B=요일은 양식 수식)


def corporate_log(vehicle, trips) -> bytes:
    """법인차량 운행기록부. trips는 출발 시각 순. 27건을 넘으면 넘는 만큼 잘림 → 화면에서 기간을 나눠 받기."""
    wb = load_workbook(TEMPLATE_DIR / "corporate_log.xlsx")
    ws = wb.active
    ws["A1"] = f"업무용 차량 운행기록부 ({vehicle.plate} / {vehicle.model})"
    for i, t in enumerate(trips[: CORP_LAST_ROW - CORP_FIRST_ROW + 1]):
        r = CORP_FIRST_ROW + i
        ws[f"A{r}"] = t.start_at.strftime("%m/%d") if t.start_at else "/"
        ws[f"B{r}"] = t.start_at.strftime("%H:%M") if t.start_at else None
        ws[f"C{r}"] = t.end_at.strftime("%m/%d") if t.end_at else "/"
        ws[f"D{r}"] = t.end_at.strftime("%H:%M") if t.end_at else None
        ws[f"E{r}"] = t.dept
        ws[f"F{r}"] = t.user_name
        ws[f"G{r}"] = t.start_odo
        ws[f"H{r}"] = t.end_odo
        ws[f"I{r}"] = t.distance
        ws[f"J{r}"] = t.destination
        ws[f"K{r}"] = f"{t.fuel_liter:g} / {t.fuel_amount:,}" if t.fuel_liter and t.fuel_amount else "/"
        ws[f"L{r}"] = t.card_type
    return _save(wb)


def personal_expense(user_name, dept, trips, rate: int) -> bytes:
    """개인차량 경비 정산서. 유류환산(J) · 행 합계(P) · 월 합계(7행)는 양식의 수식이 계산한다."""
    wb = load_workbook(TEMPLATE_DIR / "personal_expense.xlsx")
    ws = wb.worksheets[0]
    ws["A4"], ws["B4"] = dept, user_name
    ws["R6"] = rate                                        # 금월 유류비 기준 (원/km)
    for i, t in enumerate(trips[: PERS_LAST_ROW - PERS_FIRST_ROW + 1]):
        r = PERS_FIRST_ROW + i
        ws[f"A{r}"] = t.start_at.date() if t.start_at else None
        ws[f"A{r}"].number_format = "yyyy-mm-dd"
        ws[f"C{r}"] = t.account
        ws[f"D{r}"] = t.trip_type
        ws[f"E{r}"] = t.company
        ws[f"F{r}"], ws[f"G{r}"], ws[f"H{r}"] = t.origin, t.via, t.destination
        ws[f"I{r}"] = max(t.distance or 0, 0)
        ws[f"K{r}"] = t.toll or 0
        ws[f"L{r}"] = t.parking or 0
        ws[f"M{r}"] = t.daily_allowance or 0
        ws[f"N{r}"] = t.holiday_pay or 0
        ws[f"O{r}"] = t.other_cost or 0
        if t.fuel_manual is not None:              # 유류비를 직접 입력했으면 수식 대신 그 값 (한 번만 합산되게)
            ws[f"J{r}"] = t.fuel_manual
        ws[f"Q{r}"] = t.project
        ws[f"R{r}"] = t.memo
    return _save(wb)


def _save(wb) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def filename(prefix: str) -> str:
    return f"{prefix}_{datetime.now():%Y%m%d_%H%M}.xlsx"

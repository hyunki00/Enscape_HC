"""원본 회사 양식에 값만 채운다. 원본 파일 자체는 수정하지 않는다."""
import io
from copy import copy
from datetime import datetime

from openpyxl import load_workbook
from openpyxl.formula.translate import Translator
from openpyxl.worksheet.datavalidation import DataValidation

from .config import TEMPLATE_DIR

CORP_FIRST_ROW, CORP_LAST_ROW = 5, 31
# 원본의 실제 데이터/수식과 인쇄영역은 80행까지.
PERS_FIRST_ROW, PERS_LAST_ROW = 10, 80


def _copy_row(ws, source, dest, columns):
    for col in range(1, columns + 1):
        a, b = ws.cell(source, col), ws.cell(dest, col)
        b._style = copy(a._style)
        if a.data_type == "f":
            b.value = Translator(a.value, origin=a.coordinate).translate_formula(b.coordinate)
    if ws.row_dimensions[source].height is not None:
        ws.row_dimensions[dest].height = ws.row_dimensions[source].height


def _text(ws, address, value):
    """사용자 입력이 '='로 시작해도 엑셀 수식으로 해석되지 않게 한다."""
    cell = ws[address]
    cell.value = value
    if isinstance(value, str):
        cell.data_type = "s"


def corporate_log(vehicle, trips) -> bytes:
    """27건이 넘어도 마지막 데이터 행의 서식을 복제하여 모두 출력한다."""
    wb = load_workbook(TEMPLATE_DIR / "corporate_log.xlsx")
    ws = wb.active
    _text(ws, "A1", f"업무용 차량 운행기록부 ({vehicle.plate} / {vehicle.model})")
    trips = list(trips)
    last = max(CORP_LAST_ROW, CORP_FIRST_ROW + len(trips) - 1)
    for r in range(CORP_LAST_ROW + 1, last + 1):
        _copy_row(ws, CORP_LAST_ROW, r, 12)
    for r, t in enumerate(trips, CORP_FIRST_ROW):
        ws[f"A{r}"] = t.start_at.strftime("%m/%d") if t.start_at else "/"
        ws[f"B{r}"] = t.start_at.strftime("%H:%M") if t.start_at else None
        ws[f"C{r}"] = t.end_at.strftime("%m/%d") if t.end_at else "/"
        ws[f"D{r}"] = t.end_at.strftime("%H:%M") if t.end_at else None
        _text(ws, f"E{r}", t.dept)
        _text(ws, f"F{r}", t.user_name)
        ws[f"G{r}"], ws[f"H{r}"], ws[f"I{r}"] = t.start_odo, t.end_odo, t.distance
        _text(ws, f"J{r}", t.destination)
        liters = f"{t.fuel_liter:g}" if t.fuel_liter is not None else "-"
        amount = f"{t.fuel_amount:,}" if t.fuel_amount is not None else "-"
        ws[f"K{r}"] = f"{liters} / {amount}" if t.fuel_liter is not None or t.fuel_amount is not None else "/"
        _text(ws, f"L{r}", t.card_type)
    if last > CORP_LAST_ROW:
        ws.print_area = f"A1:L{last}"
        ws.print_title_rows = "1:4"
    return _save(wb)


def _restore_dropdowns(ws, last):
    """원본 x14 유효성 검사는 openpyxl이 제거하므로 표준 목록 검사로 복원한다."""
    rules = [
        (f"C10:C{last}", "'목록'!$A$2:$A$8"),
        (f"D10:D{last}", "'목록'!$C$2:$C$5"),
        ("E10", "'목록'!$E$2:$E$38"),
        (f"E11:E{last}", "'목록'!$E$2:$E$37"),
    ]
    for cell_range, source in rules:
        # INDIRECT는 다른 시트의 목록 참조를 Excel에서도 허용한다.
        dv = DataValidation(type="list", formula1=f'INDIRECT("{source}")', allow_blank=True,
                            showErrorMessage=True, showInputMessage=True, showDropDown=False)
        dv.errorTitle = "목록 확인"
        dv.error = "목록에 있는 항목을 선택해 주세요."
        ws.add_data_validation(dv)
        dv.add(cell_range)


def personal_expense(user_name, dept, trips, rate: int) -> bytes:
    """유류환산(J), 요일(B), 합계(P)는 원본 수식으로 계산한다."""
    wb = load_workbook(TEMPLATE_DIR / "personal_expense.xlsx")
    ws = wb["개인경비 청구 내역서"]
    _text(ws, "A4", dept)
    _text(ws, "B4", user_name)
    ws["R6"] = rate
    trips = list(trips)
    last = max(PERS_LAST_ROW, PERS_FIRST_ROW + len(trips) - 1)
    # 원본의 81행 이후 여백을 밀어내고 새 데이터 행에 수식/서식을 복제한다.
    if last > PERS_LAST_ROW:
        ws.insert_rows(PERS_LAST_ROW + 1, last - PERS_LAST_ROW)
        for r in range(PERS_LAST_ROW + 1, last + 1):
            _copy_row(ws, PERS_LAST_ROW, r, 18)
        if last > 120:
            for col in "IJKLMNOP":
                ws[f"{col}7"] = f"=SUM({col}8:{col}{last})"
        ws.print_area = f"A1:R{last}"
    _restore_dropdowns(ws, last)
    for r, t in enumerate(trips, PERS_FIRST_ROW):
        ws[f"A{r}"] = t.start_at.date() if t.start_at else None
        ws[f"A{r}"].number_format = "yyyy-mm-dd"
        for c, key in {"C":"account", "D":"trip_type", "E":"company", "F":"origin",
                       "G":"via", "H":"destination", "Q":"project", "R":"memo"}.items():
            _text(ws, f"{c}{r}", getattr(t, key, None))
        ws[f"I{r}"] = t.distance
        ws[f"K{r}"] = t.toll or 0
        ws[f"L{r}"] = t.parking or 0
        for col, key in (("M", "daily_allowance"), ("N", "holiday_pay"), ("O", "other_cost")):
            ws[f"{col}{r}"] = getattr(t, key, None) or 0
        if getattr(t, "fuel_manual", None) is not None:   # 유류비를 직접 입력했으면 수식 대신 그 값 (한 번만 합산되게)
            ws[f"J{r}"] = t.fuel_manual
    return _save(wb)


def _save(wb) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def filename(prefix: str) -> str:
    return f"{prefix}_{datetime.now():%Y%m%d_%H%M}.xlsx"

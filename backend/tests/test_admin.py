"""관리자 담당 검증: 차량, 엑셀 수식/행 확장, 경비 오류."""
import io
from datetime import datetime
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from app import excel, rules
from app.main import app

client = TestClient(app)


def example_trip(**overrides):
    record = dict(start_at=datetime(2026, 12, 18, 9), end_at=datetime(2026, 12, 18, 11),
                  user_name="테스트", dept="가상부서", start_odo=1000, end_odo=1128, distance=128,
                  destination="테스트 목적지", fuel_liter=10, fuel_amount=20000, card_type="법인",
                  account="여비교통비", trip_type="외근", company="가상 업체", origin="출발",
                  via=None, toll=1000, parking=2000, project="가상 프로젝트", memo=None)
    return SimpleNamespace(**(record | overrides))


def test_corporate_all_rows():
    v = SimpleNamespace(plate="12가1234", model="테스트")
    trips = [example_trip(start_odo=1000+i*128, end_odo=1128+i*128) for i in range(35)]
    wb = load_workbook(io.BytesIO(excel.corporate_log(v,trips)))
    ws = wb.active
    assert ws["I39"].value == 128
    assert ws["H39"].value == 1128+34*128
    assert ws["A39"].style_id == ws["A31"].style_id
    assert ws["K39"].value == "10 / 20,000"


def test_personal_formulas_and_dropdowns():
    wb = load_workbook(io.BytesIO(excel.personal_expense("테스트","개발", [example_trip()] * 115, 190)))
    ws = wb["개인경비 청구 내역서"]
    assert "목록" in wb.sheetnames
    assert ws["R6"].value == 190
    assert ws["J10"].value == "=$R$6*I10"
    assert ws["P10"].value == "=SUM(J10:O10)"
    assert ws["I124"].value == 128
    assert ws["J124"].value == "=$R$6*I124"
    assert ws["P124"].value == "=SUM(J124:O124)"
    assert ws["I7"].value == "=SUM(I8:I124)"
    assert len(ws.data_validations.dataValidation) == 4
    assert any("C124" in dv for dv in ws.data_validations.dataValidation)
    assert ws["K10"].value == 1000 and ws["L10"].value == 2000


def test_nonnegative_expense_and_odo():
    assert rules.invalid_trip_values({"fuel_amount": 0, "fuel_liter": 2.2, "toll": None}) == []
    assert set(rules.invalid_trip_values({"fuel_amount": -1, "parking": "abc", "start_odo": 1.5})) == {"fuel_amount","parking","start_odo"}
    assert rules.invalid_trip_values({"fuel_liter": float("nan")}) == ["fuel_liter"]


def test_vehicle_duplicate_and_input():
    suffix=uuid4().hex[:6]
    body={"plate":"가상"+suffix,"model":"가상차","oil_cycle_km":10000}
    res=client.post("/api/vehicles",json=body)
    assert res.status_code==200
    one=res.json()
    two=client.post("/api/vehicles",json={**body,"plate":"다른"+suffix}).json()
    assert client.put(f"/api/vehicles/{two['id']}",json=body).status_code==409
    assert client.post("/api/vehicles",json={**body,"plate":"   "}).status_code==422
    assert client.post("/api/vehicles",json={**body,"plate":"새"+suffix,"oil_cycle_km":-1}).status_code==422
    assert client.delete(f"/api/vehicles/{one['id']}").status_code==200
    assert not any(v["id"] == one["id"] for v in client.get("/api/vehicles").json())


def test_invalid_download_query():
    assert client.get("/api/export/personal",params={"user":" "}).status_code==400
    assert client.get("/api/export/personal",params={"user":"가상","rate":-1}).status_code==422
    assert client.get("/api/export/personal",params={"user":"가상","date_from":"2026-12-19","date_to":"2026-12-18"}).status_code==400


def test_personal_export_exact_user_end_date_and_safe_strings():
    from app.db import Session, Trip, Vehicle
    token=uuid4().hex[:6]
    name="테스트"+token
    with Session() as session:
        v=Vehicle(plate="가상"+token, model="가상",kind="personal")
        session.add(v)
        session.flush()
        for user, day in [(name,18),(name+"다른사원",18),(name,19)]:
            session.add(Trip(vehicle_id=v.id,kind="personal",user_name=user,dept="가상부서",
                             start_at=datetime(2026,12,day,23,59),end_at=datetime(2026,12,day,23,59,59),
                             status="done", start_odo=1000,end_odo=1128,memo="=1+1"))
        session.commit()
    response=client.get("/api/export/personal",params={"user":name,"date_from":"2026-12-18","date_to":"2026-12-18"})
    assert response.status_code == 200
    ws=load_workbook(io.BytesIO(response.content)).active
    assert ws["A4"].value=="가상부서"
    assert ws["B4"].value==name
    assert ws["I10"].value==128 and ws["I11"].value is None
    assert ws["R10"].data_type=="s" and ws["R10"].value=="=1+1"

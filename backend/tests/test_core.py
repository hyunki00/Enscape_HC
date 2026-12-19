"""pytest -q  (backend 폴더에서)"""
import io
from datetime import datetime
from types import SimpleNamespace as T

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from PIL import Image

from app import rules
from app.main import app

c = TestClient(app)


def png(color="red"):
    b = io.BytesIO()
    Image.new("RGB", (40, 30), color).save(b, "PNG")
    return b.getvalue()


def trip(**k):
    base = dict(id=1, status="done", start_odo=25086, end_odo=25214, start_odo_ai=25086, end_odo_ai=25214,
                start_at=datetime(2026, 12, 18, 9), end_at=datetime(2026, 12, 18, 11),
                start_photo_hash="a", end_photo_hash="b")
    return T(**{**base, **k})


def codes(t, *a, **k):
    return {w["code"] for w in rules.check_trip(t, *a, **k)}


def test_rules():
    assert codes(trip()) == set()
    assert "ODO_REVERSED" in codes(trip(end_odo=25000))
    assert "ZERO_DISTANCE" in codes(trip(end_odo=25086))
    assert "TIME_REVERSED" in codes(trip(end_at=datetime(2026, 12, 18, 8)))
    assert "SAME_PHOTO" in codes(trip(end_photo_hash="a"))
    assert "ODO_MISSING" in codes(trip(end_odo=None))
    assert "AI_EDITED" in codes(trip(end_odo=25200))
    assert "ODO_GAP" in codes(trip(), prev_end_odo=25000)
    assert "PHOTO_REUSED" in codes(trip(), [trip(id=2, start_photo_hash="b", start_at=datetime(2026, 12, 1))])
    assert rules.fuel_cost(128, 190) == 24320          # 과제 안내 계산 예시


def test_overlap():
    d = lambda h: datetime(2026, 12, 22, h)
    assert rules.overlaps(d(14), d(17), d(15), d(18))
    assert not rules.overlaps(d(14), d(17), d(17), d(18))   # 끝 = 시작은 괜찮음


def test_flow_and_excel():
    v = c.post("/api/vehicles", json={"plate": "12가3456", "model": "쏘나타"}).json()
    # 예약 · 중복 방지
    r = {"vehicle_id": v["id"], "user_name": "홍길동", "start_at": "2026-12-22T14:00", "end_at": "2026-12-22T17:00"}
    assert c.post("/api/reservations", json=r).status_code == 200
    assert c.post("/api/reservations", json={**r, "start_at": "2026-12-22T15:00", "end_at": "2026-12-22T18:00"}).status_code == 409
    # 운행: AI가 못 읽어도(mock) 0km가 아니라 빈 값 + 확인 필요
    s = c.post("/api/trips/start", data={"vehicle_id": v["id"], "user_name": "홍길동", "dept": "개발팀"},
               files={"photo": ("a.png", png("red"), "image/png")}).json()
    assert s["ai"]["status"] == "needs_check" and s["trip"]["start_odo"] is None
    tid = s["trip"]["id"]
    c.post(f"/api/trips/{tid}/end", files={"photo": ("b.png", png("blue"), "image/png")})
    out = c.patch(f"/api/trips/{tid}", json={"start_odo": 25086, "end_odo": 25214, "destination": "고려이노테크"}).json()
    assert out["distance"] == 128
    # 엑셀: 양식 그대로, 5행에 값
    x = c.get("/api/export/corporate", params={"vehicle_id": v["id"]})
    ws = load_workbook(io.BytesIO(x.content)).active
    assert ws["A1"].value.startswith("업무용 차량 운행기록부 (12가3456")
    assert (ws["G5"].value, ws["H5"].value, ws["I5"].value) == (25086, 25214, 128)


def test_personal_expense_excel():
    v = c.post("/api/vehicles", json={"plate": "34나5678", "model": "아반떼", "kind": "personal", "owner": "김사원"}).json()
    s = c.post("/api/trips/start", data={"vehicle_id": v["id"], "user_name": "김사원", "dept": "설비팀"},
               files={"photo": ("c.png", png("green"), "image/png")}).json()
    tid = s["trip"]["id"]
    c.post(f"/api/trips/{tid}/end", files={"photo": ("d.png", png("white"), "image/png")})
    c.patch(f"/api/trips/{tid}", json={"start_odo": 25086, "end_odo": 25214, "toll": 2400, "daily_allowance": 10000})
    x = c.get("/api/export/personal", params={"user": "김사원", "dept": "설비팀"})
    ws = load_workbook(io.BytesIO(x.content)).worksheets[0]
    assert (ws["I10"].value, ws["K10"].value, ws["M10"].value) == (128, 2400, 10000)
    assert ws["J10"].value == "=$R$6*I10" and ws["R6"].value == 190      # 유류환산은 양식 수식 그대로 → 128 × 190 = 24,320

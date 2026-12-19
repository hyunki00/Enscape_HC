"""조직도 · 프로젝트 · 선택 목록 · ERP 차량 가져오기. [담당: A]

ERP(.env의 ERP_BASE_URL · ERP_API_KEY)가 되면 실제 데이터, 안 되면 임시 데이터.
응답의 source 값('erp' | 'temp')으로 화면이 어느 쪽인지 표시한다.
"""
import threading
from functools import lru_cache

from fastapi import APIRouter
from openpyxl import load_workbook
from sqlalchemy import select

from .. import erp
from ..config import TEMPLATE_DIR
from ..db import Session, Vehicle

router = APIRouter()

TEMP_PEOPLE = [{"name": "[사원 이름]", "dept": "[부서]"}]
TEMP_PROJECTS = [{"code": "P-0000", "name": "[프로젝트명]"}]


# ───────────── 조직도 ─────────────
@router.get("/api/org/users")
def org_users(q: str = ""):
    """재직자 [{name, dept}]. q로 이름 · 부서 일부 검색 (최대 50명)."""
    people = erp.people()
    source = "erp" if people else "temp"
    people = people or TEMP_PEOPLE
    q = q.strip()
    hits = [p for p in people if not q or q in p["name"] or q in p["dept"]]
    return {"source": source, "total": len(people), "users": hits[:50] if q else hits}


# ───────────── 프로젝트 ─────────────
@router.get("/api/projects")
def projects(q: str = "", limit: int = 10):
    """프로젝트 번호 또는 이름 일부로 검색 (ERP는 2자 이상)."""
    found, diagnostics = erp.search_projects_details(q, limit) if erp.configured() else (
        None, {"state": "unavailable", "raw_count": None, "parsed_count": 0})
    if found is None:
        return {"source": "temp", "projects": [], **diagnostics}
    return {"source": "erp", "projects": found, **diagnostics}


# ───────────── 선택 목록 (개인경비 양식 '목록' 시트 + ERP 비용 계정) ─────────────
@lru_cache
def _template_lists():
    """개인경비 양식의 '목록' 시트: 계정과목 · 외근/출장 · 업체명. 양식이 없으면 기본값."""
    try:
        ws = load_workbook(TEMPLATE_DIR / "personal_expense.xlsx", read_only=True)["목록"]
        cols = {0: [], 2: [], 4: []}                      # A열 계정과목, C열 외근/출장, E열 업체명
        for r in ws.iter_rows(min_row=2, values_only=True):
            for i in cols:
                v = r[i] if i < len(r) else None
                if v and str(v).strip():
                    cols[i].append(str(v).strip())         # 엑셀 드롭다운과 같은 값 그대로 저장 ("외    근" 등)
        return {"accounts": cols[0], "trip_types": cols[2], "companies": cols[4]}
    except Exception:
        return {"accounts": ["여비교통비", "기타"], "trip_types": ["외근", "국내출장", "해외출장", "본사"], "companies": ["본사", "기타"]}


@router.get("/api/lists")
def lists():
    """개인차량 정산 드롭다운. 계정과목은 ERP 비용 계정(세부계정 포함)이 되면 그것, 아니면 양식 목록."""
    base = dict(_template_lists())
    cats = erp.expense_categories() if erp.configured() else None
    if cats:
        base.update(accounts=[c["name"] for c in cats], sub_accounts={c["name"]: c["subs"] for c in cats}, accounts_source="erp")
    else:
        base.update(sub_accounts={}, accounts_source="template")
    return base


# ───────────── ERP 상태 · 법인차량 가져오기 ─────────────
@router.get("/api/erp/status")
def erp_status():
    """연결 상태와 개수만 (이름은 안 보여 줌)."""
    return erp.status()


_import_lock = threading.Lock()


def import_vehicles() -> dict:
    """ERP 법인차량을 차량 표에 넣는다. 같은 번호는 차종만 맞추고 다시 활성화. 지우지는 않는다."""
    with _import_lock:                                            # 동시에 두 번 돌면 같은 번호를 두 번 넣으려다 실패
        return _import_vehicles()


def _import_vehicles() -> dict:
    found = erp.vehicles()
    if found is None:
        return {"ok": False, "message": "ERP 차량 목록을 가져오지 못했어요 (.env ERP 설정 · 네트워크 확인)"}
    added = updated = 0
    with Session() as s:
        have = {v.plate.replace(" ", ""): v for v in s.scalars(select(Vehicle))}
        for v in found:
            old = have.get(v["plate"])
            if old:
                if old.kind == "corporate" and (old.model != v["model"] or not old.active):
                    old.model, old.active = v["model"], True
                    updated += 1
            else:
                s.add(Vehicle(plate=v["plate"], model=v["model"], kind="corporate"))
                added += 1
        s.commit()
    return {"ok": True, "erp_count": len(found), "added": added, "updated": updated}


@router.post("/api/erp/vehicles/import")
def erp_import_vehicles():
    return import_vehicles()


_started = False


@router.on_event("startup")
def _import_on_startup():
    """서버가 켜질 때 ERP 차량을 한 번 가져온다 (느려도 서버 시작을 막지 않게 뒤에서)."""
    global _started
    if erp.configured() and not _started:
        _started = True
        threading.Thread(target=lambda: print("[erp] 차량 가져오기:", import_vehicles()), daemon=True).start()

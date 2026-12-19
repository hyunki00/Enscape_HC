"""조직도 · 프로젝트 (API 명세를 받으면 교체). [담당: A]"""
from functools import lru_cache

from fastapi import APIRouter
from openpyxl import load_workbook

from ..config import TEMPLATE_DIR

router = APIRouter()


# ───────────── 조직도 · 프로젝트 (API 명세가 오면 교체) ─────────────
@router.get("/api/org/users")
def org_users(q: str = ""):
    """TODO: 조직도 API 명세서를 받으면 실제 API 호출로 교체."""
    users = [{"name": "[사원 이름]", "dept": "[부서]"}]
    return [u for u in users if q in u["name"] or q in u["dept"]]


@router.get("/api/projects")
def projects():
    """TODO: 프로젝트 목록 API로 교체."""
    return [{"code": "P-0000", "name": "[프로젝트명]"}]


@lru_cache
def _lists():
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
    """개인차량 정산 입력 드롭다운용 선택 목록."""
    return _lists()

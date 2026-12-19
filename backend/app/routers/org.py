"""조직도 · 프로젝트 (API 명세를 받으면 교체). [담당: 우정]"""
from fastapi import APIRouter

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

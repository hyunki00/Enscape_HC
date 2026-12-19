"""ERP 응답의 '모양'만 보여 준다 (이름 · 값은 가림). 연동이 안 맞을 때 이 출력을 개발자에게 전달. [담당: A]

    cd backend
    python scripts/erp_peek.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import config, erp  # noqa: E402


def shape(x, depth=0):
    if depth > 4:
        return "…"
    if isinstance(x, dict):
        return {k: shape(v, depth + 1) for k, v in list(x.items())[:12]}
    if isinstance(x, list):
        return [f"{len(x)}개"] + ([shape(x[0], depth + 1)] if x else [])
    if isinstance(x, str):
        return f"str({len(x)})"
    return type(x).__name__


if not erp.configured():
    sys.exit(".env에 ERP_BASE_URL · ERP_API_KEY가 없어요")
print("ERP:", config.ERP_BASE_URL)
for path, params in [("/org-chart", None), ("/projects/search", {"q": "프로젝트", "limit": 2}), ("/vehicles", None), ("/expense-categories", None)]:
    j = erp.get(path, params, ttl=0)
    print(f"\n== {path}", "실패" if j is None else "")
    if j is not None:
        print(json.dumps(shape(j), ensure_ascii=False, indent=1)[:1500])
print("\n== 읽어 낸 결과 (개수)")
print(json.dumps(erp.status(), ensure_ascii=False))
print("차량 번호 · 차종:", erp.vehicles())
print("비용 계정:", [c["name"] for c in (erp.expense_categories() or [])])

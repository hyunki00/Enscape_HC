"""해커톤 ERP API 연결 [담당: A] — 조직도 · 프로젝트 검색 · 법인차량 · 비용 계정.

- 주소 · 키는 .env의 ERP_BASE_URL, ERP_API_KEY (헤더 X-API-Key). 코드 · 저장소에 키를 적지 않는다.
- ERP가 꺼져 있거나 느리면 None을 돌려주고, 부르는 쪽(routers/org.py)이 임시 데이터로 바꾼다.
- 응답 모양을 미리 몰라서 흔한 형태(목록 / {"items": [...]} / 부서 트리)를 모두 받아들인다.
  실제 모양 확인: python scripts/erp_peek.py
- 조직도에는 실제 직원 이름이 있다 → DB · 파일 · 로그에 저장하지 않고 메모리 캐시(5분)만 쓴다.
"""
import threading
import time

from . import config

_cache: dict[str, tuple[float, object]] = {}
_lock = threading.Lock()
TTL_OK, TTL_FAIL = 300, 30

NAME = ("name", "employee_name", "member_name", "user_name", "full_name", "이름", "성명")
DEPT = ("department_name", "dept_name", "department", "dept", "team", "name", "title", "부서", "부서명")
MEMBERS = ("members", "employees", "staff", "people", "users", "persons", "member_names", "employee_names", "names", "재직자")
PROJ_CODE = ("project_no", "project_number", "project_code", "number", "code", "no", "project_id", "id", "프로젝트번호")
PROJ_NAME = ("project_name", "name", "title", "프로젝트명")
PLATE = ("plate", "plate_number", "plate_no", "license_plate", "vehicle_no", "vehicle_number", "car_number", "car_no", "number", "차량번호")
MODEL = ("model", "model_name", "vehicle_name", "car_name", "car_model", "name", "차종", "차명")
ACCOUNT = ("name", "account_name", "account", "category_name", "category", "title", "계정", "계정과목")
SUBS = ("sub_accounts", "subaccounts", "sub_categories", "subcategories", "details", "children", "items", "세부계정")


def configured() -> bool:
    return bool(config.ERP_BASE_URL and config.ERP_API_KEY)


def get(path: str, params: dict | None = None, ttl: int = TTL_OK):
    """GET → JSON. 실패하면 None (잠깐 캐시해서 화면이 매번 6초씩 기다리지 않게)."""
    if not configured():
        return None
    key = path + "?" + "&".join(f"{k}={v}" for k, v in sorted((params or {}).items()))
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
    import httpx
    try:
        r = httpx.get(config.ERP_BASE_URL + path, params=params, timeout=config.ERP_TIMEOUT,
                      headers={"X-API-Key": config.ERP_API_KEY})
        r.raise_for_status()
        data = r.json()
        exp = now + ttl
    except Exception as e:
        print(f"[erp] {path} 실패: {type(e).__name__}")            # 키 · 응답 내용은 찍지 않는다
        data, exp = None, now + TTL_FAIL
    with _lock:
        _cache[key] = (exp, data)
    return data


# ───────────── 모양이 달라도 읽어 내는 도우미 ─────────────
def _pick(d: dict, keys) -> str | None:
    low = {str(k).lower(): v for k, v in d.items()}
    for k in keys:
        v = low.get(k.lower())
        if isinstance(v, (str, int)) and not isinstance(v, bool) and str(v).strip():
            return str(v).strip()
    return None


def _items(j) -> list:
    if isinstance(j, list):
        return j
    if isinstance(j, dict):
        for k in ("items", "results", "data", "list", "rows", "projects", "vehicles", "categories", "accounts", "departments"):
            if isinstance(j.get(k), list):
                return j[k]
        lists = [v for v in j.values() if isinstance(v, list)]
        if len(lists) == 1:
            return lists[0]
    return []


# ───────────── 조직도 ─────────────
def people() -> list[dict] | None:
    """[{name, dept}] (재직자). ERP를 못 쓰면 None."""
    j = get("/org-chart")
    if j is None:
        return None
    out: list[dict] = []

    def add(name, dept):
        if name and not any(p["name"] == name and p["dept"] == dept for p in out):
            out.append({"name": name, "dept": dept or ""})

    def walk(node, dept=None):
        if isinstance(node, list):
            for x in node:
                walk(x, dept)
            return
        if not isinstance(node, dict):
            return
        low = {str(k).lower(): v for k, v in node.items()}
        has_members = any(isinstance(low.get(k), list) for k in MEMBERS)
        child_lists = [v for k, v in low.items() if isinstance(v, list) and k not in MEMBERS]
        is_dept = has_members or any(any(isinstance(c, dict) for c in v) for v in child_lists)
        here = (_pick(node, DEPT) if is_dept else None) or dept
        if not is_dept:                                           # 사람 한 명 {"name":..., "department":...}
            add(_pick(node, NAME), _pick(node, ("department_name", "dept_name", "department", "dept", "부서")) or dept)
            return
        for k in MEMBERS:
            for m in low.get(k) or []:
                if isinstance(m, str):
                    add(m.strip(), here)
                elif isinstance(m, dict):
                    add(_pick(m, NAME), _pick(m, ("department_name", "dept_name", "department", "dept")) or here)
        for v in child_lists:
            walk(v, here)
        # {"개발팀": ["홍길동", ...]} 같은 부서명 → 이름 목록 사전
        for k, v in node.items():
            if isinstance(v, list) and v and all(isinstance(x, str) for x in v) and str(k).lower() not in MEMBERS:
                for name in v:
                    add(name.strip(), str(k))

    walk(j)
    return out


# ───────────── 프로젝트 ─────────────
def search_projects(q: str, limit: int = 10) -> list[dict] | None:
    q = q.strip()
    if len(q) < 2:
        return []
    j = get("/projects/search", {"q": q[:50], "limit": max(1, min(limit, 10))}, ttl=60)
    if j is None:
        return None
    out = []
    for p in _items(j):
        if isinstance(p, dict):
            code, name = _pick(p, PROJ_CODE), _pick(p, PROJ_NAME)
            if code or name:
                out.append({"code": code or "", "name": name or code})
    return out


# ───────────── 법인차량 ─────────────
def vehicles() -> list[dict] | None:
    j = get("/vehicles")
    if j is None:
        return None
    out = []
    for v in _items(j):
        if isinstance(v, dict):
            plate = _pick(v, PLATE)
            if plate:
                model = _pick(v, MODEL)
                out.append({"plate": plate.replace(" ", ""), "model": model if model and model != plate else "법인차량"})
    return out


# ───────────── 비용 계정 ─────────────
def expense_categories() -> list[dict] | None:
    """[{name, subs: [세부계정 이름]}]"""
    j = get("/expense-categories")
    if j is None:
        return None
    out = []
    if isinstance(j, dict) and not _items(j):                     # {"여비교통비": ["주차비", ...]} 모양
        for k, v in j.items():
            out.append({"name": str(k), "subs": [str(x) for x in v] if isinstance(v, list) else []})
        return out
    for c in _items(j):
        if isinstance(c, str):
            out.append({"name": c, "subs": []})
        elif isinstance(c, dict):
            name = _pick(c, ACCOUNT)
            subs = []
            low = {str(k).lower(): v for k, v in c.items()}
            for k in SUBS:
                for s in low.get(k) or []:
                    sname = s if isinstance(s, str) else _pick(s, ACCOUNT) if isinstance(s, dict) else None
                    if sname:
                        subs.append(str(sname).strip())
            if name:
                out.append({"name": name, "subs": subs})
    return out


def status() -> dict:
    """화면 · 발표용 연결 상태 (개수만, 이름 없음)."""
    if not configured():
        return {"configured": False}
    p, v, c = people(), vehicles(), expense_categories()
    return {"configured": True,
            "org_chart": p is not None, "people": len(p or []),
            "vehicles": v is not None, "vehicle_count": len(v or []),
            "expense_categories": c is not None, "category_count": len(c or []),
            "projects": search_projects("프로젝") is not None or search_projects("PR") is not None}

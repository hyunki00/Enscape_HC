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
def _parse_people(j) -> list[dict]:
    """조직도 응답의 중첩 객체, 부서 트리, 직원 이름 목록을 정규화한다."""
    out, seen = [], set()

    def norm(key):
        return str(key).replace("_", "").replace("-", "").replace(" ", "").lower()

    def lookup(node, keys):
        values = {norm(k): v for k, v in node.items()}
        for key in keys:
            value = values.get(norm(key))
            if isinstance(value, str) and value.strip():
                return value.strip()
        return None

    member_keys = {norm(k) for k in (*MEMBERS, "employeeList", "memberList", "staffList",
        "userList", "activeEmployees", "activeMembers", "activeEmployeeNames", "workerNames",
        "workers", "personnel", "재직자명", "직원", "직원명", "직원목록", "구성원", "사원", "사원명")}
    dept_keys = ("department_name", "dept_name", "department", "dept", "team",
                 "orgName", "orgNm", "departmentNm", "deptNm", "deptTitle",
                 "teamName", "groupName", "부서", "부서명", "조직명")
    person_keys = (*NAME, "employeeNm", "empName", "empNm", "memberNm", "userNm",
                   "personName", "displayName", "workerName", "직원명", "사원명")
    wrappers = {norm(k) for k in ("data", "result", "results", "items", "list", "rows",
        "orgChart", "organization", "orgTree", "tree", "root", "departments", "departmentList",
        "children", "childDepartments", "subDepartments", "nodes", "groups", "teams", "divisions")}
    metadata = {norm(k) for k in ("status", "success", "message", "code", "id", "total",
        "count", "level", "path", "description", "departmentPath", "roles", "permissions",
        "parentId", "departmentCode", "deptCode", "tags", "metadata")}

    def add(name, dept):
        if not isinstance(name, str) or not name.strip():
            return
        key = (name.strip(), (dept or "").strip())
        if key not in seen:
            seen.add(key)
            out.append({"name": key[0], "dept": key[1]})

    def walk(node, dept=None, member_context=False, dept_context=False):
        if isinstance(node, list):
            for item in node:
                walk(item, dept, member_context, dept_context)
            return
        if isinstance(node, str):
            if member_context:
                add(node, dept)
            return
        if not isinstance(node, dict):
            return

        pairs = [(norm(k), k, v) for k, v in node.items()]
        has_members = any(k in member_keys and isinstance(v, (list, dict)) for k, _, v in pairs)
        has_children = any(k in wrappers and isinstance(v, (list, dict)) for k, _, v in pairs)
        explicit_dept = lookup(node, dept_keys)
        explicit_person = lookup(node, tuple(k for k in person_keys if k != "name"))
        generic_name = lookup(node, ("name", "title", "label"))
        # 부서 노드의 name은 직원으로 취급하지 않는다.
        is_dept = has_members or (has_children and not member_context) or (
            dept_context and not member_context and not explicit_person and not
            (generic_name and explicit_dept))
        here = explicit_dept or (generic_name if is_dept else None) or dept
        if not is_dept:
            name = explicit_person or (generic_name if member_context or explicit_dept or dept else None)
            if name:
                add(name, explicit_dept or dept)

        for k, raw, value in pairs:
            if k in metadata:
                continue
            if k in member_keys:
                if isinstance(value, (list, dict)):
                    walk(value, here, True)
                continue
            if k in wrappers:
                walk(value, here, member_context, not member_context)
                continue
            if isinstance(value, dict):
                # 미지의 래퍼 객체도 재귀적으로 탐색한다.
                walk(value, here, member_context)
            elif isinstance(value, list):
                if value and all(isinstance(x, str) for x in value):
                    # 부서명 → 이름 목록 사전. 구조/메타데이터 문자열은 제외.
                    if not is_dept and not member_context and not explicit_person and not generic_name:
                        for name in value:
                            add(name, str(raw))
                else:
                    walk(value, here, member_context)

    walk(j)
    return out


def people() -> list[dict] | None:
    """[{name, dept}] (재직자). ERP 요청 실패는 None."""
    j = get("/org-chart")
    return None if j is None else _parse_people(j)


# ───────────── 프로젝트 ─────────────
def _parse_projects(payload, limit=10):
    """프로젝트 응답의 중첩 래퍼와 camelCase/snake_case 필드를 정규화.
    값은 로그에 남기지 않고 원본 후보 건수와 추출 건수만 반환한다."""
    def norm(key):
        return str(key).replace("_", "").replace("-", "").replace(" ", "").lower()

    def value(node, keys):
        for key in keys:
            v = node.get(norm(key))
            if isinstance(v, (str, int)) and not isinstance(v, bool) and str(v).strip():
                return str(v).strip()
        return None

    code_keys = ("projectNo", "projectNumber", "projectCode", "projectId", "projectNum",
                 "prjNo", "prjCode", "prjNum", "pjtNo", "pjtCode", "projNo", "projCode",
                 "projectCd", "prjCd", "pjtCd", "projCd", "프로젝트번호", "프로젝트코드", "프로젝트ID")
    name_keys = ("projectName", "projectNm", "projectTitle", "prjName", "prjNm", "pjtName",
                 "pjtNm", "projName", "projNm", "프로젝트명", "프로젝트이름")
    wrappers = {norm(k) for k in ("data", "result", "results", "items", "list", "rows",
        "projects", "projectList", "project", "records", "content", "payload", "response",
        "searchResults", "searchResult", "projectResults", "entries", "value", "values")}
    metadata = {norm(k) for k in ("meta", "metadata", "pagination", "pageInfo", "errors", "error",
        "warnings", "message", "status", "links", "facets", "summary", "total", "count")}
    out, seen = [], set()
    raw_count = 0
    recognized = False

    def walk(node, row_context=False):
        nonlocal raw_count, recognized
        if isinstance(node, list):
            recognized = True
            for item in node:
                if isinstance(item, (dict, list)):
                    walk(item, True)
                else:
                    raw_count += 1
            return
        if not isinstance(node, dict):
            return
        normalized = {norm(k): v for k, v in node.items()}
        code, name = value(normalized, code_keys), value(normalized, name_keys)
        children = [(k, v) for k, v in normalized.items()
                    if k not in metadata and isinstance(v, (dict, list))]
        has_wrapper = any(k in wrappers for k, _ in children)
        if code or name or (row_context and not has_wrapper and not children):
            raw_count += 1
            recognized = True
            # 일반 code/id/name/title은 실제 행에서만 허용하여 응답 상태값을 제외한다.
            if row_context or code or name:
                name = name or value(normalized, ("name", "title", "label", "nm"))
                code = code or value(normalized, ("code", "number", "no", "cd"))
                if not code and name:
                    code = value(normalized, ("id",))
                if (code or name) and not (not name and ("message" in normalized or "status" in normalized)):
                    key = (code or "", name or code)
                    if key not in seen:
                        seen.add(key)
                        out.append({"code": key[0], "name": key[1]})
            return
        for _, child in children:
            walk(child, row_context or isinstance(child, list))

    walk(payload, isinstance(payload, list))
    return out[:limit], raw_count, recognized


def search_projects_details(q: str, limit: int = 10):
    q = q.strip()
    limit = max(1, min(limit, 10))
    if len(q) < 2:
        return [], {"state": "idle", "raw_count": 0, "parsed_count": 0}
    j = get("/projects/search", {"q": q[:50], "limit": limit}, ttl=60)
    if j is None:
        return None, {"state": "unavailable", "raw_count": None, "parsed_count": 0}
    out, raw_count, recognized = _parse_projects(j, limit)
    state = "ok" if out else "empty" if recognized and raw_count == 0 else "unrecognized"
    return out, {"state": state, "raw_count": raw_count, "parsed_count": len(out)}


def search_projects(q: str, limit: int = 10) -> list[dict] | None:
    return search_projects_details(q, limit)[0]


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
            "org_chart_parsed": bool(p),
            "vehicles": v is not None, "vehicle_count": len(v or []),
            "expense_categories": c is not None, "category_count": len(c or []),
            "projects": search_projects("프로젝") is not None or search_projects("PR") is not None}

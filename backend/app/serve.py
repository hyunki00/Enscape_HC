"""배포용 진입점 [담당: A] — API와 빌드된 웹 화면을 **한 주소**에서 내보낸다.

    로컬 개발:  uvicorn app.main:app --reload     (웹은 npm run dev)
    배포:       uvicorn app.serve:app --host 0.0.0.0 --port $PORT   (Dockerfile이 이걸 실행)

엑셀 양식(templates/*.xlsx)은 업체 목록이 있어 GitHub에 안 올린다.
배포 서버에 파일이 없으면 아래 둘 중 하나에서 복원한다 (값 = 파일을 base64로 바꾼 글자):
  1) Render Secret File   /etc/secrets/corporate_log.xlsx.b64, /etc/secrets/personal_expense.xlsx.b64
  2) 환경변수              TEMPLATE_CORPORATE_LOG_B64, TEMPLATE_PERSONAL_EXPENSE_B64
"""
import base64
import os
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import ROOT, TEMPLATE_DIR

TEMPLATES = ("corporate_log.xlsx", "personal_expense.xlsx")
SECRET_DIR = Path(os.getenv("SECRET_DIR", "/etc/secrets"))


def restore_templates() -> list[str]:
    """없는 양식을 비밀 값에서 만든다. 결과: 쓸 수 있는 양식 이름 목록."""
    TEMPLATE_DIR.mkdir(exist_ok=True)
    ready = []
    for name in TEMPLATES:
        target = TEMPLATE_DIR / name
        if not target.exists():
            secret = SECRET_DIR / f"{name}.b64"
            raw = secret.read_text().strip() if secret.is_file() else os.getenv(f"TEMPLATE_{Path(name).stem.upper()}_B64", "")
            if raw:
                target.write_bytes(base64.b64decode("".join(raw.split())))
        if target.exists():
            ready.append(name)
    missing = set(TEMPLATES) - set(ready)
    if missing:
        print(f"[serve] 엑셀 양식 없음: {', '.join(sorted(missing))} → 엑셀 다운로드가 안 됩니다 (docs/DEPLOY.md 참고)")
    return ready


restore_templates()

from .main import app  # noqa: E402  (양식 복원 뒤에 불러온다)

DIST = Path(os.getenv("WEB_DIST") or ROOT.parent / "web" / "dist")

if (DIST / "index.html").exists():
    if (DIST / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str):
        """/api 이외의 주소는 웹 화면. /m, /admin/... 같은 주소로 바로 들어와도(새로고침) index.html을 준다."""
        if path.startswith("api/"):
            raise HTTPException(404, "없는 API 주소예요")
        f = (DIST / path).resolve()
        if path and f.is_file() and DIST.resolve() in f.parents:
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
else:
    print(f"[serve] 웹 빌드가 없음: {DIST} → API만 동작 (cd web; npm run build)")

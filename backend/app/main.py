"""API 서버. 실행 (backend 폴더에서):  uvicorn app.main:app --reload --port 8000
자동 문서: http://localhost:8000/docs

기능별 라우터 (app/routers/) — 담당이 나뉘어 있으니 남의 파일은 고치기 전에 말하기 (CLAUDE.md '업무 분담')
  trips.py         운행 기록 · 사진 · AI        A
  reservations.py  예약                         A
  org.py           조직도 · 프로젝트            A
  vehicles.py      차량                         우정
  exports.py       엑셀 다운로드                우정
  demo.py          시연 데이터 넣기 · 지우기     A
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import ai, config
from .db import create_tables
from .routers import demo, exports, notices, org, reservations, trips, vehicles
from .seed import seed

app = FastAPI(title="차량 운행일지 API")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
create_tables()
seed()

for r in (trips, reservations, org, vehicles, exports, demo, notices):
    app.include_router(r.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "ai": ai.status(), "fuel_rate": config.FUEL_RATE}

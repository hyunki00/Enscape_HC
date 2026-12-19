"""설정값은 전부 여기서 읽는다 (.env → 환경변수)."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent          # backend/
load_dotenv(ROOT.parent / ".env")                       # 저장소 맨 위의 .env

DATA_DIR = Path(os.getenv("DATA_DIR") or ROOT / "data")  # DB · 업로드 사진 (GitHub에 안 올라감). 배포: 디스크 경로
PHOTO_DIR = DATA_DIR / "photos"
TEMPLATE_DIR = ROOT / "templates"                       # 회사 엑셀 양식 (배포 때는 app/serve.py가 비밀 값에서 복원)
DATA_DIR.mkdir(parents=True, exist_ok=True)
PHOTO_DIR.mkdir(exist_ok=True)

DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{(DATA_DIR / 'app.db').as_posix()}"
CORS_ORIGINS = [o.strip().rstrip("/") for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
FUEL_RATE = int(os.getenv("FUEL_RATE", "190"))          # 개인차량 유류비 원/km (엑셀 양식 기본값)

# AI: 주소 · 키 · 모델 세 가지만 바꾸면 사내 LLM으로 전환
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "openai")      # openai | agent | mock
AI_AGENT_URL = os.getenv("AI_AGENT_URL", "http://localhost:9000/ai/odometer")   # agent: 팀원 AI 에이전트 주소
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")
LLM_KEY = os.getenv("LLM_KEY", "")
LLM_REASONING_EFFORT = os.getenv("LLM_REASONING_EFFORT", "")   # 사내 LLM: none
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "90"))

# 해커톤 ERP (조직도 · 프로젝트 · 법인차량 · 비용 계정). 키는 .env에만. 비어 있으면 임시 데이터로 동작
ERP_BASE_URL = os.getenv("ERP_BASE_URL", "").rstrip("/")
ERP_API_KEY = os.getenv("ERP_API_KEY", "")
ERP_TIMEOUT = float(os.getenv("ERP_TIMEOUT", "6"))

import os
import tempfile

# 테스트는 진짜 DB · AI를 쓰지 않는다
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"
os.environ["LLM_PROVIDER"] = "mock"

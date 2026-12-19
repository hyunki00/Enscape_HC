"""공용 도우미 (여러 라우터가 같이 씀)."""
from fastapi import HTTPException


def row(obj, **extra) -> dict:
    """DB 객체 → dict (모든 컬럼 + 추가 값)."""
    d = {c.name: getattr(obj, c.name) for c in obj.__table__.columns}
    return {**d, **extra}


def not_found():
    raise HTTPException(404, "없는 항목이에요")

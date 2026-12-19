"""DB 표 정의 (SQLite 파일 하나: backend/data/app.db)."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .config import DATABASE_URL

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})
Session = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Notice(Base):
    __tablename__ = "notices"
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(100))
    content: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class Vehicle(Base):
    """차량. 법인차량은 관리자가 등록, 개인차량은 사원이 직접 등록."""
    __tablename__ = "vehicles"
    id: Mapped[int] = mapped_column(primary_key=True)
    plate: Mapped[str] = mapped_column(String(20), unique=True)        # 차량 번호
    model: Mapped[str] = mapped_column(String(40))                     # 차종
    kind: Mapped[str] = mapped_column(String(10), default="corporate") # corporate | personal
    owner: Mapped[str | None] = mapped_column(String(40))              # 개인차량 주인
    capacity: Mapped[int | None] = mapped_column(Integer)              # 차량 탑승 정원
    oil_cycle_km: Mapped[int | None] = mapped_column(Integer)          # 선택: 엔진오일 교환 주기
    tire_cycle_km: Mapped[int | None] = mapped_column(Integer)         # 선택: 타이어 교환 주기
    repairing: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Trip(Base):
    """운행 기록 1건. ODO는 'AI가 처음 읽은 값'과 '사용자가 확인한 최종값'을 따로 보관한다."""
    __tablename__ = "trips"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    kind: Mapped[str] = mapped_column(String(10))                      # corporate | personal
    user_name: Mapped[str] = mapped_column(String(40))
    dept: Mapped[str | None] = mapped_column(String(60))
    project: Mapped[str | None] = mapped_column(String(80))

    start_at: Mapped[datetime | None] = mapped_column(DateTime)
    end_at: Mapped[datetime | None] = mapped_column(DateTime)
    origin: Mapped[str | None] = mapped_column(String(80))
    via: Mapped[str | None] = mapped_column(String(80))
    destination: Mapped[str | None] = mapped_column(String(80))

    # 출발 · 도착 계기판
    start_photo: Mapped[str | None] = mapped_column(String(120))       # data/photos 안의 파일 이름
    start_photo_hash: Mapped[str | None] = mapped_column(String(64))   # 같은 사진 두 번 쓰기 잡기
    start_odo_ai: Mapped[int | None] = mapped_column(Integer)          # AI 최초 인식값 (수정 금지)
    start_odo: Mapped[int | None] = mapped_column(Integer)             # 최종값
    start_ai_status: Mapped[str | None] = mapped_column(String(20))    # ok | needs_check | failed
    end_photo: Mapped[str | None] = mapped_column(String(120))
    end_photo_hash: Mapped[str | None] = mapped_column(String(64))
    end_odo_ai: Mapped[int | None] = mapped_column(Integer)
    end_odo: Mapped[int | None] = mapped_column(Integer)
    end_ai_status: Mapped[str | None] = mapped_column(String(20))

    # 주유 (법인차량)
    fuel_liter: Mapped[float | None] = mapped_column(Float)
    fuel_amount: Mapped[int | None] = mapped_column(Integer)
    card_type: Mapped[str | None] = mapped_column(String(10))          # 법인 | 개인
    # 개인차량 정산
    trip_type: Mapped[str | None] = mapped_column(String(10))          # 외근 | 국내출장 | 해외출장
    account: Mapped[str | None] = mapped_column(String(20))            # 계정과목
    company: Mapped[str | None] = mapped_column(String(80))            # 업체명
    toll: Mapped[int | None] = mapped_column(Integer)
    parking: Mapped[int | None] = mapped_column(Integer)
    daily_allowance: Mapped[int | None] = mapped_column(Integer)      # 일비
    holiday_pay: Mapped[int | None] = mapped_column(Integer)          # 휴일 근무
    other_cost: Mapped[int | None] = mapped_column(Integer)           # 기타
    fuel_manual: Mapped[int | None] = mapped_column(Integer)          # 유류비 직접 입력 (있으면 자동환산 대신 씀 · 엑셀 J열 덮어씀)
    doc_no: Mapped[str | None] = mapped_column(String(40))             # 업무 문서번호 (엑셀 열 없음, 상세 화면에서)
    photo_taken_at: Mapped[datetime | None] = mapped_column(DateTime)  # 출발 사진 촬영 시각 (EXIF). 없으면 None = 미확인
    end_photo_taken_at: Mapped[datetime | None] = mapped_column(DateTime)  # 도착 사진 촬영 시각 (EXIF)
    start_uploaded_at: Mapped[datetime | None] = mapped_column(DateTime)   # 출발 사진 업로드 시각 (촬영 시각과 구분)
    end_uploaded_at: Mapped[datetime | None] = mapped_column(DateTime)
    memo: Mapped[str | None] = mapped_column(Text)

    status: Mapped[str] = mapped_column(String(12), default="driving") # driving | done
    confirmed: Mapped[bool] = mapped_column(Boolean, default=False)    # 관리자 확인
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    @property
    def distance(self) -> int | None:
        if self.start_odo is None or self.end_odo is None:
            return None
        return self.end_odo - self.start_odo


class Reservation(Base):
    """법인차량 예약. 같은 차량의 시간이 겹치면 등록되지 않는다 (rules.overlaps)."""
    __tablename__ = "reservations"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    user_name: Mapped[str] = mapped_column(String(40))
    dept: Mapped[str | None] = mapped_column(String(60))
    start_at: Mapped[datetime] = mapped_column(DateTime)
    end_at: Mapped[datetime] = mapped_column(DateTime)
    purpose: Mapped[str | None] = mapped_column(String(120))
    canceled: Mapped[bool] = mapped_column(Boolean, default=False)


def create_tables():
    """표 만들기 + 기존 DB에 새 컬럼이 빠져 있으면 추가 (app.db를 안 지워도 되게).
    모델에 있는데 DB 표에 없는 컬럼을 찾아 ALTER TABLE ADD COLUMN 한다 (값은 NULL)."""
    from sqlalchemy import inspect

    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        insp = inspect(conn)
        for table in Base.metadata.sorted_tables:
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name not in existing:
                    default = " DEFAULT 0 NOT NULL" if col is Vehicle.__table__.c.repairing else ""
                    conn.exec_driver_sql(f"ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)}{default}")

# 차량 운행일지 (AX 해커톤 · 세션 2 법인차량 운행일지 자동화)

> AI 코딩 도구 · 팀원은 먼저 **[CLAUDE.md](CLAUDE.md)** (작업 기준 · 기능 체크리스트 · AI/엑셀/디자인 규칙)를 읽으세요.

출발 · 도착 때 계기판을 찍으면 AI가 누적 주행거리(ODO)를 읽어 운행거리를 계산하고,
관리자는 기록을 검토한 뒤 회사 양식 그대로 엑셀로 내려받는 서비스.

| 화면 | 주소 | 누가 |
|---|---|---|
| 첫 화면 (사원 / 관리자 선택) | `/` | 모두 |
| 휴대폰 운행 기록 (촬영 → AI 확인 → 저장) | `/m` | 사원 (휴대폰 브라우저) |
| 내 개인차량 기록 · 정산서 엑셀 | `/me` | 사원 |
| 법인차량 예약 | `/me/reservations` | 사원 |
| 운행 기록 검토 · 운행기록부 엑셀 | `/admin` | 관리자 |
| 운행 상세 (사진 · AI 값 · 최종값 · 경고) | `/admin/trips/:id` | 관리자 |
| 차량 목록 | `/admin/vehicles` | 관리자 |
| 예약 관리 | `/admin/reservations` | 관리자 |

## 처음 실행 (Windows PowerShell)

```powershell
# 0) 설정 파일
copy .env.example .env          # 그리고 .env에 LLM_KEY 등 채우기

# 1) 서버 (터미널 1)
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000      # http://localhost:8000/docs 에 API 문서

# 2) 웹 (터미널 2)
cd web
npm install
npm run dev                                    # http://localhost:5173
```

- **휴대폰으로 시연:** PC와 휴대폰을 같은 Wi-Fi에 두고, 휴대폰에서 `http://<PC의 IP>:5173/m` 접속.
  (PC IP는 PowerShell `ipconfig`의 IPv4 주소. 웹이 `/api`를 서버로 넘겨 주므로 따로 설정할 것 없음)
- **AI 키 없이 화면만 보기:** `.env`에 `LLM_PROVIDER=mock` → 항상 '확인 필요'로 응답, 직접 입력으로 흐름 확인
- **테스트:** `cd backend` 후 `pytest -q`

## AI 바꾸기 (오후 3시 사내 LLM)

AI를 부르는 코드는 **`backend/app/ai.py` 한 파일**뿐. 코드는 그대로 두고 `.env`만 바꾼 뒤 서버를 다시 켠다.
팀원 AI 에이전트를 쓰려면 `LLM_PROVIDER=agent`, `AI_AGENT_URL=<에이전트 주소>` (규격은 CLAUDE.md §5).

```
LLM_BASE_URL=http://192.168.51.238/llm/v1
LLM_MODEL=qwen3.5:27b
LLM_KEY=sk-student-...          # 받은 키 (절대 커밋 금지)
LLM_REASONING_EFFORT=none       # 생각 끄기 (1초 vs 10초)
```

- 사내 Wi-Fi `enscape24`에서만 접속됨
- `ai.py`가 이미 지키는 것: 이미지 긴 변 1,600px로 축소, 타임아웃 90초, 한 번에 한 건씩, 실패 시 3초 쉬고 1번만 재시도, 사진만 전송(이름 · 부서는 안 보냄), JSON 형식 지원 안 하면 자동으로 일반 응답에서 JSON 추출
- 화면 오른쪽 위 배지에 지금 쓰는 모델 이름이 보임 (발표용)

## 구조

```
backend/
  app/
    main.py      API (차량 · 예약 · 운행 · 사진 · 엑셀)
    ai.py        AI 호출 (여기만 바꾸면 됨)
    rules.py     검증: 거리 역전 · 시간 오류 · 0km · 같은 사진 · 중복 · 직전 ODO 불일치 · AI 값 수정
    excel.py     회사 양식에 채우기 (서식 · 열 순서 · 수식 유지)
    db.py        SQLite 표: vehicles · trips · reservations
    seed.py      첫 실행 때 법인차량 목록
    config.py    .env 읽기
  templates/     회사 엑셀 양식 원본 (운행기록부, 개인경비 내역서)
  data/          DB · 업로드 사진 (GitHub에 안 올라감)
  tests/         pytest
web/
  src/
    api.js       서버 호출 모음
    styles.css   디자인 가이드 값 (색 · 유리 패널 · 버튼 · 배지 · 표)
    pages/       admin/ · employee/ · mobile/ · Home · Reservations
```

## 정해 둔 규칙 (발표 때 밝히기)

| 항목 | 이번 시연 규칙 |
|---|---|
| 유류비 단가 | 190원/km (엑셀 양식 기본값). `.env`의 `FUEL_RATE`, 내려받을 때 `rate`로 변경 가능 |
| ODO 값 | AI 최초값(`*_odo_ai`)은 바꾸지 않고 따로 보관, 사용자가 확인한 값이 최종값 |
| 판독 실패 | 0km로 저장하지 않음. 값 없음 + '확인 필요' → 재촬영 또는 직접 입력 |
| 예약 겹침 | 같은 차량에서 시간이 조금이라도 겹치면 거절 (끝 시각 = 다음 시작 시각은 허용) |
| 직전 ODO와 다름 | 막지 않고 '정보' 경고로 비교만 보여 줌 (현업 협의 전) |
| 차량 삭제 | 기록 보존을 위해 숨김 처리 |
| 운행기록부 | 원본 27줄을 넘으면 마지막 행의 서식을 복제해 모든 기록을 출력 |
| 개인경비 | 80행 이후는 수식/서식을 복제하고, 원본 목록 드롭다운을 표준 Excel 데이터 유효성 검사로 복원 |
| XLSX 대상 | 완료된 운행만, 시작·종료일 포함. ODO/일시/경비 값 오류가 있으면 수정 안내. 개인경비는 사원별 출력 |
| 관리자 확인 | 기록 수정 시 확인 상태를 취소하고 재검토. 완료 전·위험 경고·ODO 누락 기록은 관리자 화면에서 확인 제한 |

## TODO (우선순위 순)

1. 사내 LLM으로 계기판 사진 15장 판독 정확도 확인 → 프롬프트 조정 (`ai.py`의 `ODO_PROMPT`)
2. 관리자 상세 값 수정 폼 구현 → 브라우저 통합 검증 및 공용 TripPatch 저장 검증 연결
3. 예약 화면을 차량별 시간표로 (디자인 시안 참고)
4. 개인차량: 경유지 · 업무 문서번호 · 통행료 · 주차료 입력, 사진 촬영 시각(EXIF) 읽기
5. 조직도 API · 프로젝트 API 연결 (`main.py`의 `org_users`, `projects`)
6. 선택: 주유 영수증 판독, 정비 알림, 운영 통계

## 지켜야 할 것

- `.env`(키), 제공 자료(계기판 사진 · 직원 정보)는 GitHub에 올리지 않는다 (`.gitignore`에 들어 있음)
- 사내 LLM은 암호화 안 된 HTTP → 개인정보를 AI 요청에 넣지 않는다

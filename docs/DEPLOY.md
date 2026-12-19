# 배포 방법 (Render, 주소 하나) — 담당: A

웹 화면과 API를 **컨테이너 하나 · 주소 하나**로 올린다 (`Dockerfile` → `uvicorn app.serve:app`).
웹은 같은 주소의 `/api`를 부르므로 `VITE_API_URL` · `CORS_ORIGINS`를 따로 설정할 필요가 없다.

| 주소 | 내용 |
|---|---|
| `https://<서비스>.onrender.com/` | 첫 화면 (사원 / 관리자) |
| `…/m` | 휴대폰 운행 기록 |
| `…/api/health` | 서버 · AI 상태 (`key_set`만 표시, 키 값은 안 보임) |

## 1. Render에 서비스 만들기 (15:15)

1. 저장소를 GitHub에 push (`main`에 합쳐진 상태). **`.env`가 올라가지 않았는지** 한 번 더 확인.
2. Render → **New → Web Service** → 저장소 선택.
3. **Language: Docker** (저장소 맨 위 `Dockerfile`을 자동으로 씀). Branch `main`, Region Singapore.
4. **Environment Variables** — 값은 Render 화면에만 넣는다 (저장소 · 메신저에 쓰지 않기):

   | 이름 | 값 |
   |---|---|
   | `LLM_PROVIDER` | `openai` (팀원 에이전트를 공개 주소로 띄웠으면 `agent` + `AI_AGENT_URL`) |
   | `LLM_BASE_URL` | 지금 쓰는 AI 주소 (OpenAI면 `https://api.openai.com/v1`) |
   | `LLM_MODEL` | 예: `gpt-4o-mini` |
   | `LLM_KEY` | 지금 쓰는 AI 키 |
   | `FUEL_RATE` | `190` |
   | `ERP_BASE_URL` | 해커톤 ERP 주소 (공지된 trycloudflare 주소) |
   | `ERP_API_KEY` | 해커톤 ERP 키 |

   사내 LLM(`192.168.51.238`)은 사내 Wi-Fi 안에서만 열려서 **배포 서버에서는 연결되지 않는다** → 사내 LLM 버전은 노트북에서 시연.

5. **엑셀 양식 넣기** (양식은 업체 목록 때문에 GitHub에 없음 → 없으면 엑셀 다운로드 · 업체 드롭다운이 안 됨)
   노트북 PowerShell에서 저장소 폴더로 가서 한 파일씩 클립보드에 복사:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("backend\templates\corporate_log.xlsx")) | Set-Clipboard
   ```
   Render → Environment → **Secret Files → Add** → 파일 이름 `corporate_log.xlsx.b64`, 내용에 붙여넣기.
   같은 방법으로 `personal_expense.xlsx` → `personal_expense.xlsx.b64`.
   (Secret Files 대신 환경변수 `TEMPLATE_CORPORATE_LOG_B64` · `TEMPLATE_PERSONAL_EXPENSE_B64`에 넣어도 된다.)
6. **Create Web Service** → 빌드 3~5분.

## 2. 올라간 뒤 확인 (비로그인 창에서)

- [ ] `…/api/health` 에 `"key_set": true`, 모델 이름이 맞게 나온다
- [ ] 첫 화면 → 휴대폰 `/m` 운행 1건 (출발 · 도착 사진) → 관리자 기록에 보인다
- [ ] `/m`, `/admin/...` 주소에서 **새로고침**해도 화면이 뜬다
- [ ] 관리자 → 엑셀 두 종류 내려받기가 된다 (안 되면 5번 Secret Files 이름 확인 후 **Manual Deploy → Restart**)
- [ ] Render Logs에 `엑셀 양식 없음` 줄이 없다
- [ ] 제출 폼에 이 주소를 적는다

## 3. 알아 둘 점 (무료 플랜)

- 15분 동안 아무도 안 쓰면 잠들고, 다음 접속 때 깨는 데 **30초~1분** 걸린다 → 발표 · 심사 직전에 주소를 한 번 열어 깨워 둔다.
- 무료 플랜은 디스크가 유지되지 않는다 → **재시작 · 재배포 · 잠들었다 깨면 DB와 사진이 처음 상태로 돌아간다** (법인차량 시드는 다시 들어감).
  유지가 필요하면 유료 인스턴스에 **Persistent Disk**를 붙이고(Mount Path `/data`) 환경변수 `DATA_DIR=/data`.
  발표에서는 "시연 서버는 재시작 시 초기화"라고 밝힌다.
- 코드를 고쳐 `main`에 push하면 자동으로 다시 배포된다 (= DB 초기화). **15:20 이후에는 push를 최소로.**

## 4. 노트북에서 배포판 그대로 돌려 보기 (선택)

```powershell
cd web; npm run build; cd ..\backend
uvicorn app.serve:app --port 8000        # http://localhost:8000 (웹 + API 한 주소)
```
Docker Desktop이 있으면: `docker build -t carlog .` → `docker run -p 8000:8000 --env-file .env carlog`

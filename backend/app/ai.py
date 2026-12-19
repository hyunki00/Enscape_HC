"""AI를 부르는 곳은 이 파일 하나뿐이다.

사내 LLM으로 바꿀 때는 코드를 고치지 않고 .env의 LLM_BASE_URL · LLM_KEY · LLM_MODEL만 바꾼다.
(OpenAI 형식 API면 무엇이든 동작: OpenAI, Gemini의 OpenAI 호환 주소, 사내 qwen3.5:27b)

사내 LLM 안내에 맞춘 것
- 생각 끄기: LLM_REASONING_EFFORT=none
- 이미지는 긴 변 1,600px로 줄여서 보냄
- 타임아웃 넉넉히(기본 90초), 동시에 보내지 않고 한 건씩(lock), 실패하면 잠깐 쉬고 한 번만 다시
- 사진만 보내고 이름 · 부서 같은 개인정보는 보내지 않음
"""
import base64
import io
import json
import re
import threading
import time

from PIL import Image, ImageOps, UnidentifiedImageError

from . import config

_lock = threading.Lock()   # 서버가 한 번에 1건씩 처리하므로 우리도 한 건씩 보낸다

ODO_SCHEMA = {
    "type": "object",
    "properties": {
        "odo_km": {"type": ["integer", "null"], "description": "누적 주행거리(ODO) km. 읽을 수 없으면 null"},
        "readable": {"type": "boolean", "description": "ODO를 확실히 읽었으면 true"},
        "confidence": {"type": "number", "description": "0~1"},
        "note": {"type": "string", "description": "판단 근거 한 줄 (예: 'ODO 표시 옆 숫자')"},
    },
    "required": ["odo_km", "readable", "confidence", "note"],
}

ODO_PROMPT = """이 사진은 자동차 계기판입니다. 누적 주행거리(ODO, 총 주행거리, km)만 읽어 주세요.

ODO 찾는 법:
- 'ODO', 'Total', 'TOTAL', '누적' 표시 옆의 km 값. 표시가 없으면 보통 화면 아래쪽 구석(온도 · 기어 표시 근처)에 단위 km와 함께 있는 정수입니다.
- 자릿수는 1~6자리로 다양합니다(새 차는 4자리도 흔함). 앞의 0은 빼고 정수로 답하세요 (예: 04461 → 4461). 쉼표 · 공백도 뺍니다.
- ODO는 소수점이 없는 정수입니다.

ODO가 아닌 값 (헷갈리기 쉬움):
- 현재 속도(km/h), 주행 가능 거리 · 남은 거리(연료 · 배터리 · 주유기 아이콘 옆, 화살표 옆), TRIP A/B · 현 주행 정보 · 구간 거리(보통 소수점 있음),
  평균 연비(km/L, km/kWh), 주행 시간, rpm, 타이어 공기압(psi), 제한 속도 표지, 시계, 외부 온도, 배터리 %.
- km 값이 여러 개면, 위 항목에 해당하지 않는 '가장 큰 정수 km'가 대개 ODO입니다.
- 숫자가 흐리거나 일부가 가려져 자릿수 하나라도 확실하지 않으면 readable=false, odo_km=null.
- 확실하지 않으면 추측하지 말고 readable=false, odo_km=null로 답하세요. 0으로 채우지 마세요.

JSON으로만 답하세요: {"odo_km": 정수 또는 null, "readable": true/false, "confidence": 0~1, "note": "근거 한 줄"}"""


def _client():
    from openai import OpenAI
    return OpenAI(base_url=config.LLM_BASE_URL, api_key=config.LLM_KEY or "none", timeout=config.LLM_TIMEOUT)


def shrink_image(data: bytes, max_side: int = 1600) -> tuple[bytes, str]:
    """사진 방향(EXIF)을 바로잡고 긴 변을 max_side로 줄여 JPEG로. → (바이트, mime)"""
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    im.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=88)
    return buf.getvalue(), "image/jpeg"


def _parse_json(text: str) -> dict:
    """모델이 JSON 앞뒤에 글을 붙여도 { … } 부분만 꺼내 읽는다."""
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        raise ValueError(f"JSON이 없는 응답: {text[:200]!r}")
    return json.loads(m.group(0))


def ask_image_json(prompt: str, image: bytes, schema: dict, name: str = "result") -> dict:
    """이미지 1장 + 질문 → JSON(dict). 모든 AI 호출이 이 함수를 지난다."""
    img, mime = shrink_image(image)
    content = [{"type": "text", "text": prompt},
               {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{base64.b64encode(img).decode()}"}}]
    kwargs = dict(model=config.LLM_MODEL, messages=[{"role": "user", "content": content}], temperature=0)
    if config.LLM_REASONING_EFFORT:
        kwargs["reasoning_effort"] = config.LLM_REASONING_EFFORT
    with _lock:
        for attempt in range(2):
            try:
                try:   # 정해진 JSON 형식으로 받기 (지원 안 하는 모델이면 아래에서 형식 없이 다시)
                    r = _client().chat.completions.create(
                        response_format={"type": "json_schema", "json_schema": {"name": name, "schema": schema}}, **kwargs)
                except Exception as e:
                    if "response_format" not in str(e) and "json_schema" not in str(e):
                        raise
                    r = _client().chat.completions.create(**kwargs)
                return _parse_json(r.choices[0].message.content)
            except Exception:
                if attempt == 1:
                    raise
                time.sleep(3)   # 바로 다시 보내지 않고 잠깐 쉼


def read_odometer(image: bytes) -> dict:
    """계기판 사진 → {"odo_km": int|None, "status": "ok"|"needs_check"|"failed", "confidence", "note", "model"}
    인식 실패를 0km로 만들지 않는다: 못 읽으면 odo_km=None, status='needs_check' 또는 'failed'."""
    base = {"model": config.LLM_MODEL if config.LLM_PROVIDER != "mock" else "mock"}
    if config.LLM_PROVIDER == "mock":
        return {**base, "odo_km": None, "status": "needs_check", "confidence": 0.0, "note": "AI 없이 실행 중 (mock)"}
    if config.LLM_PROVIDER == "agent":
        return {**base, "model": "agent", **_ask_agent(image)}
    try:
        r = ask_image_json(ODO_PROMPT, image, ODO_SCHEMA, "odometer")
    except Exception as e:
        return {**base, "odo_km": None, "status": "failed", "confidence": 0.0, "note": f"AI 호출 실패: {str(e)[:120]}"}
    odo = r.get("odo_km")
    try:
        odo = int(str(odo).replace(",", "")) if odo not in (None, "") else None
    except ValueError:
        odo = None
    ok = bool(r.get("readable")) and odo is not None and odo > 0 and float(r.get("confidence") or 0) >= 0.6
    return {**base, "odo_km": odo if odo and odo > 0 else None, "status": "ok" if ok else "needs_check",
            "confidence": float(r.get("confidence") or 0), "note": str(r.get("note", ""))[:200]}


def _ask_agent(image: bytes) -> dict:
    """팀원 AI 에이전트(Inscape_Car_Distance, agent/odometer_api.py) 호출. 규격 (CLAUDE.md 'AI 연동 규격'):
    POST AI_AGENT_URL, multipart 'photo'(JPEG) → {"success": bool, "odometer_km": number|null, "message": str|null}
    판독 실패는 HTTP 200 + success=false, 판독기 장애는 503 'ocr_unavailable', 잘못된 업로드는 4xx."""
    import httpx
    try:
        img, mime = shrink_image(image)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return {"odo_km": None, "status": "failed", "confidence": 0.0,
                "note": "사진 파일을 읽을 수 없어요. JPG 또는 PNG로 다시 저장해 주세요."}
    try:
        with _lock:
            r = httpx.post(config.AI_AGENT_URL, files={"photo": ("odo.jpg", img, mime)}, timeout=config.LLM_TIMEOUT)
        try:
            j = r.json()
        except ValueError:
            j = {}
        if not isinstance(j, dict):
            j = {}
        if r.status_code != 200:
            return {"odo_km": None, "status": "failed", "confidence": 0.0,
                    "note": f"AI 에이전트 오류 {r.status_code}: {j.get('message') or r.text[:80]}"}
    except Exception as e:
        return {"odo_km": None, "status": "failed", "confidence": 0.0, "note": f"AI 에이전트 연결 실패: {str(e)[:120]}"}
    odo = j.get("odometer_km")
    if isinstance(odo, float) and odo.is_integer():
        odo = int(odo)
    ok = bool(j.get("success")) and isinstance(odo, int) and not isinstance(odo, bool) and odo > 0
    return {"odo_km": odo if ok else None, "status": "ok" if ok else "needs_check",
            "confidence": 1.0 if ok else 0.0, "note": j.get("message") or ("" if ok else "누적 주행거리 확인 필요")}


def status() -> dict:
    """화면 구석에 보여 줄 현재 AI 정보 (키는 절대 내보내지 않음)."""
    return {"provider": config.LLM_PROVIDER, "model": "agent" if config.LLM_PROVIDER == "agent" else config.LLM_MODEL,
            "base_url": config.LLM_BASE_URL, "key_set": bool(config.LLM_KEY)}

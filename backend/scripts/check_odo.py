r"""개발용 계기판 사진을 지금 .env의 AI로 한 장씩 읽어 최초 인식값을 확인한다. [담당: A]

    cd backend
    python scripts/check_odo.py "<개발용 사진 폴더>" --expected ..\samples\dev_expected.csv

- 앱과 똑같이 app.ai.read_odometer()를 부른다 (프롬프트 · 이미지 축소 · 재시도 동일).
- 한 장씩 순서대로 보낸다 (사내 LLM에 몰아서 보내지 않기). 같은 파일(해시 같음)은 한 번만.
- 결과는 화면 표 + backend/data/odo_check.csv (git 제외).
- --expected: "번호,odo_km,메모" CSV (예: 1,30357,). 정답은 앱 코드에 넣지 않는다 — 비교용일 뿐.
"""
import argparse
import csv
import hashlib
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import ai, config  # noqa: E402

EXT = {".jpg", ".jpeg", ".png", ".webp"}


def num(name: str) -> str:
    m = re.match(r"\s*(\d+)", name)
    return m.group(1) if m else name


def main():
    p = argparse.ArgumentParser()
    p.add_argument("folder")
    p.add_argument("--expected", help="번호,odo_km,메모 CSV")
    p.add_argument("--only", help="이 번호만 (예: 5,11)")
    a = p.parse_args()

    expected = {}
    if a.expected:
        with open(a.expected, encoding="utf-8-sig") as f:
            for r in csv.reader(f):
                if r and r[0].strip().isdigit():
                    expected[r[0].strip()] = (int(r[1]) if len(r) > 1 and r[1].strip() else None, r[2].strip() if len(r) > 2 else "")

    files = sorted((f for f in Path(a.folder).iterdir() if f.suffix.lower() in EXT), key=lambda f: int(num(f.name)) if num(f.name).isdigit() else 999)
    if a.only:
        keep = {s.strip() for s in a.only.split(",")}
        files = [f for f in files if num(f.name) in keep]
    print(f"AI: {config.LLM_PROVIDER} · {config.LLM_MODEL} · {config.LLM_BASE_URL}  ({len(files)}장)\n")
    print(f"{'번호':>4} {'AI 최초값':>10} {'상태':<12} {'정답':>8} {'결과':<6} {'초':>5}  메모")

    seen, rows, hit, total = {}, [], 0, 0
    for f in files:
        data = f.read_bytes()
        h = hashlib.sha256(data).hexdigest()
        if h in seen:
            print(f"{num(f.name):>4} {'':>10} {'같은 파일':<12} {'':>8} {'':<6} {'':>5}  = {seen[h]}번")
            continue
        seen[h] = num(f.name)
        t = time.time()
        r = ai.read_odometer(data)
        sec = time.time() - t
        exp, memo = expected.get(num(f.name), (None, ""))
        if exp is None:
            mark = ""
        else:
            total += 1
            mark = "맞음" if r["odo_km"] == exp else ("확인필요" if r["odo_km"] is None else "틀림")
            hit += mark == "맞음"
        odo = "" if r["odo_km"] is None else f"{r['odo_km']:,}"
        print(f"{num(f.name):>4} {odo:>10} {r['status']:<12} {'' if exp is None else f'{exp:,}':>8} {mark:<6} {sec:5.1f}  {(r.get('note') or '')[:60]} {memo}")
        rows.append({"번호": num(f.name), "파일": f.name, "ai_odo": r["odo_km"], "상태": r["status"], "확신도": r.get("confidence"),
                     "정답": exp, "결과": mark, "초": round(sec, 1), "모델": r.get("model"), "메모": r.get("note")})

    out = config.DATA_DIR / "odo_check.csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]) if rows else ["번호"])
        w.writeheader()
        w.writerows(rows)
    if total:
        print(f"\n정답 일치 {hit}/{total}  (틀림 = 다른 숫자를 읽음 → 감점 위험, 확인필요 = 못 읽음 → 직접 입력으로 처리)")
    print(f"저장: {out}")


if __name__ == "__main__":
    main()

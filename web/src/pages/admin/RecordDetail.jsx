import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, dt, fmt } from "../../api.js";
import { PhotoModal } from "../../components/Modal.jsx";

function OdoPanel({ title, time, photo, ai, final, aiStatus }) {
  const [zoom, setZoom] = useState(false);
  const changed = ai != null && final !== ai;
  return (
    <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}><h2>{title}</h2><span style={{ color: "var(--text-muted)", fontSize: 14 }}>{dt(time)}</span></div>
      {zoom && <PhotoModal src={api.photoUrl(photo)} title={`${title} 사진`} onClose={() => setZoom(false)} />}
      {photo ? <button className="photo-btn" onClick={() => setZoom(true)} aria-label={`${title} 사진 크게 보기`}><img className="photo" src={api.photoUrl(photo)} alt={`${title} 사진`} /></button>
             : <div className="photo" style={{ display: "grid", placeItems: "center", color: "var(--text-muted)" }}>사진 없음</div>}
      <div className="table-box"><table className="t t-compact"><thead><tr><th>항목</th><th className="num">AI 인식값</th><th className="num">최종값</th></tr></thead>
        <tbody><tr><td>누적 주행거리 (ODO)</td>
          <td className="num" style={changed ? { textDecoration: "line-through", color: "var(--text-muted)" } : undefined}>{ai == null ? "판독 실패" : `${fmt(ai)} km`}</td>
          <td className="num"><b style={{ color: changed ? "var(--brand)" : undefined }}>{final == null ? "–" : `${fmt(final)} km`}</b></td></tr>
          <tr><td>판독 상태</td><td className="num"><span className={`badge ${aiStatus === "ok" ? "info" : "warn"}`}>{aiStatus === "ok" ? "인식 성공" : "확인 필요"}</span></td>
          <td className="num">{ai == null ? (final == null ? <span className="badge bad">값 없음</span> : <span className="badge warn">직접 입력</span>) : changed ? <span className="badge warn">수정됨</span> : <span className="badge ok">AI 그대로</span>}</td></tr>
        </tbody></table></div>
    </section>
  );
}

const FIELDS = [
  ["start_at", "출발 일시", "datetime-local"], ["end_at", "도착 일시", "datetime-local"],
  ["start_odo", "출발 최종 ODO (km)", "number"], ["end_odo", "도착 최종 ODO (km)", "number"],
  ["origin", "출발지", "text"], ["destination", "목적지", "text"],
  ["project", "프로젝트", "text"],
];
const CORPORATE = [["fuel_liter", "주유량 (L)", "number"], ["fuel_amount", "주유 금액 (원)", "number"], ["card_type", "카드 구분", "select", ["법인", "개인"]]];
const PERSONAL = [
  ["via", "경유지", "text"], ["company", "업체명", "text"], ["doc_no", "업무 문서번호", "text"],
  ["account", "계정과목", "select", ["복리후생비", "여비교통비", "통신비", "소모품비", "지급수수료", "교육훈련비", "기타"]],
  ["trip_type", "외근/출장", "select", ["외근", "국내출장", "해외출장", "본사"]],
  ["toll", "통행료 (원)", "number"], ["parking", "주차료 (원)", "number"],
  ["daily_allowance", "일비 (원)", "number"], ["holiday_pay", "휴일 근무 (원)", "number"],
  ["other_cost", "기타 (원)", "number"], ["memo", "적요", "text"],
];

function EditForm({ trip, onCancel, onSaved }) {
  const fields = [...FIELDS, ...(trip.kind === "corporate" ? CORPORATE : PERSONAL.filter(([key]) => !["daily_allowance", "holiday_pay", "other_cost"].includes(key) || key in trip))];
  const initial = () => Object.fromEntries(fields.map(([key, , type]) => [key, type === "datetime-local" ? (trip[key]?.slice(0, 16) || "") : (trip[key] ?? "")]));
  const [form, setForm] = useState(initial);
  const [lists, setLists] = useState(null);                     // 계정과목 · 외근/출장: 사원 화면과 같은 목록(ERP · 양식 '목록' 시트)
  useEffect(() => { api.lists().then(setLists).catch(() => {}); }, []);
  const choicesFor = (key, fallback) => (key === "account" && lists?.accounts?.length ? lists.accounts
    : key === "trip_type" && lists?.trip_types?.length ? lists.trip_types : fallback);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (event) => {
    event.preventDefault();
    setError("");
    const payload = {};
    for (const [key, label, type] of fields) {
      const value = form[key];
      if (type === "number" && value !== "") {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0 || (key !== "fuel_liter" && !Number.isInteger(n))) {
          setError(label + "은 0 이상의 올바른 숫자여야 합니다.");
          return;
        }
      }
      if (String(value) !== String(initial()[key])) payload[key] = value === "" ? null : type === "number" ? Number(value) : value;
    }
    if (!form.start_at || (trip.status === "done" && !form.end_at)) return setError("출발·도착 일시를 입력해 주세요.");
    if (form.end_at && form.start_at > form.end_at) return setError("도착 일시는 출발보다 빨라질 수 없어요.");
    if (form.start_odo === "" || (trip.status === "done" && form.end_odo === "")) return setError("최종 누적 주행거리를 입력해 주세요.");
    if (form.end_odo !== "" && Number(form.end_odo) < Number(form.start_odo)) return setError("도착 ODO는 출발 ODO보다 작을 수 없어요.");
    if (!Object.keys(payload).length) return onCancel();
    setBusy(true);
    try {
      // 수정된 기록은 재검토할 수 있도록 확인을 먼저 취소한다.
      if (trip.confirmed) await api.confirmTrip(trip.id, false);
      const updated = await api.patchTrip(trip.id, payload);
      onSaved(updated);
    } catch (e) {
      setError(e.message + (trip.confirmed ? " (확인 상태도 다시 확인해 주세요.)" : ""));
    } finally { setBusy(false); }
  };
  return <section className="glass" style={{ marginTop: 24 }}>
    <form onSubmit={save}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2>운행 기록 수정</h2>
        <div style={{ display: "flex", gap: 8 }}><button type="button" className="btn btn-s" disabled={busy} onClick={onCancel}>취소</button><button className="btn btn-p" disabled={busy}>{busy ? "저장 중…" : "수정 저장"}</button></div>
      </div>
      <p style={{ color: "var(--text-muted)", margin: "8px 0 16px" }}>AI 최초 인식값과 원본 사진은 변경하지 않습니다. 수정 후 다시 확인해 주세요.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))", gap: 16 }}>
        {fields.map(([key, label, type, choices]) => <label className="field" key={key}>{label}
          {type === "select" ? <select className="inp" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
            <option value="">선택 안 함</option>{choicesFor(key, choices).map((c) => <option key={c} value={c}>{c.replace(/\s+/g, "")}</option>)}
            {form[key] && !choicesFor(key, choices).includes(form[key]) && <option>{form[key]}</option>}
          </select> : <input className="inp" type={type} value={form[key]} min={type === "number" ? 0 : undefined} step={type === "number" ? (key === "fuel_liter" ? "any" : 1) : undefined}
            disabled={trip.status === "driving" && ["end_at","end_odo"].includes(key)} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/>}
        </label>)}
      </div>
      {form.start_odo !== "" && form.end_odo !== "" && <p>수정 후 운행거리: <b>{fmt(Number(form.end_odo) - Number(form.start_odo))} km</b></p>}
      {error && <p role="alert" style={{ color: "var(--bad-fg)" }}>{error}</p>}
    </form>
  </section>;
}

export default function RecordDetail() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setT(null); setError(""); setEditing(false); setNotice("");
    api.trip(id).then((x) => active && setT(x)).catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [id]);
  const confirmRecord = async () => {
    setBusy(true); setError(""); setNotice("");
    try { setT(await api.confirmTrip(t.id, !t.confirmed)); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (!t) return <p className="empty" role={error ? "alert" : undefined}>{error || "불러오는 중…"}</p>;
  const blocking = t.status !== "done" || t.warnings.some((w) => w.level === "bad" || w.code === "ODO_MISSING");

  return (
    <>
      <Link to="/admin" style={{ fontSize: 14, display: "inline-block", marginTop: 12 }}>‹ 운행 기록</Link>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 8 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <h1>{t.plate} {t.model}</h1>
          <span className={`badge ${t.kind === "corporate" ? "info" : "neu"}`}>{t.kind === "corporate" ? "법인" : "개인"}</span>
          <span className={`badge ${t.confirmed ? "ok" : "warn"}`}>{t.confirmed ? "확인" : "미확인"}</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-s" disabled={editing || busy} onClick={() => { setEditing(true); setNotice(""); }}>기록 수정</button>
          <button className="btn btn-p" disabled={editing || busy || (blocking && !t.confirmed)} onClick={confirmRecord}>{t.confirmed ? "확인 취소" : "확인 완료"}</button>
        </div>
      </div>
      <p style={{ color: "var(--text-muted)", margin: "4px 0 0" }}>{t.user_name} · {t.dept || "부서 없음"} · {t.destination || "목적지 없음"}{t.doc_no && ` · 문서번호 ${t.doc_no}`}</p>
      {error && <p role="alert" style={{ color: "var(--bad-fg)" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "var(--ok-fg)" }}>{notice}</p>}
      {editing && <EditForm key={t.id} trip={t} onCancel={() => { setEditing(false); api.trip(id).then(setT).catch((e) => setError(e.message)); }} onSaved={(updated) => { setT(updated); setEditing(false); setNotice("수정했습니다. 운행 기록을 다시 확인해 주세요."); }} />}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 640px", minWidth: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%,300px), 1fr))", gap: 24 }}>
          <OdoPanel title="출발 계기판" time={t.start_at} photo={t.start_photo} ai={t.start_odo_ai} final={t.start_odo} aiStatus={t.start_ai_status} />
          <OdoPanel title="도착 계기판" time={t.end_at} photo={t.end_photo} ai={t.end_odo_ai} final={t.end_odo} aiStatus={t.end_ai_status} />
        </div>
        <section className="glass" style={{ flex: "1 1 360px", minWidth: 0 }}>
          <h2>운행거리</h2>
          <p style={{ margin: "16px 0 0", color: "var(--text-muted)" }}>{fmt(t.end_odo)} − {fmt(t.start_odo)} =</p>
          <p style={{ margin: "4px 0 0", fontSize: 30, fontWeight: 600, color: "var(--brand)" }}>{fmt(t.distance)} km</p>
          {t.fuel_cost != null && <p>유류환산 {fmt(t.fuel_cost)}원</p>}
          <ul style={{ listStyle: "none", padding: 0, margin: "20px 0 0", display: "flex", flexDirection: "column", gap: 8 }}>
            {t.warnings.length === 0 && <li><span className="badge ok">이상 없음</span></li>}
            {t.warnings.map((w) => <li key={w.code}><span className={`badge ${w.level}`} style={{ height: "auto", minHeight: 24, whiteSpace: "normal" }}>{w.message}</span></li>)}
          </ul>
          {blocking && !t.confirmed && <p style={{ color: "var(--bad-fg)", fontSize: 14 }}>운행이 완료되고 위험 경고를 해결해야 확인할 수 있어요.</p>}
        </section>
      </div>
      <section className="glass" style={{ marginTop: 24 }}>
        <h2>운행 정보 및 경비</h2>
        <div className="table-box" style={{ marginTop: 16 }}><table className="t"><tbody>
          <tr><th>출발지 → 목적지</th><td>{[t.origin, t.via, t.destination].filter(Boolean).join(" → ") || "–"}</td></tr>
          <tr><th>프로젝트</th><td>{t.project || "–"}</td></tr>
          {t.kind === "corporate" ? <>
            <tr><th>주유량</th><td>{fmt(t.fuel_liter)} L</td></tr><tr><th>주유 금액</th><td>{fmt(t.fuel_amount)}원 · {t.card_type || "카드 미선택"}</td></tr>
          </> : <><tr><th>업체 / 문서번호</th><td>{t.company || "–"} / {t.doc_no || "–"}</td></tr><tr><th>계정과목 / 출장</th><td>{t.account || "–"} / {t.trip_type || "–"}</td></tr><tr><th>통행료 / 주차료</th><td>{fmt(t.toll)}원 / {fmt(t.parking)}원</td></tr>
            {["daily_allowance","holiday_pay","other_cost"].some((k) => k in t) && <tr><th>일비 / 휴일 / 기타</th><td>{fmt(t.daily_allowance)}원 / {fmt(t.holiday_pay)}원 / {fmt(t.other_cost)}원</td></tr>}
            <tr><th>정산 합계</th><td><b>{fmt((t.fuel_cost || 0) + (t.toll || 0) + (t.parking || 0) + (t.daily_allowance || 0) + (t.holiday_pay || 0) + (t.other_cost || 0))}원</b></td></tr>
            <tr><th>적요 / 촬영시각</th><td>{t.memo || "–"} / {t.photo_taken_at ? dt(t.photo_taken_at) : "미확인"}</td></tr></>}
        </tbody></table></div>
      </section>
    </>
  );
}

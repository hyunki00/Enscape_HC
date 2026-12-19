import { useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import QuickBooking from "../components/QuickBooking.jsx";

/* 법인차량 예약 [담당: A]
   - 차량별 하루 시간표(07–21시). 빈 칸을 누르면 그 시각으로 새 예약, 예약 막대를 누르면 변경.
   - 겹치면 서버가 409 + 겹친 예약을 돌려줌 → 그대로 안내.
   - admin: 같은 화면, 모든 예약 변경 · 취소 가능 (예약자 확인용). */
const H0 = 7, H1 = 21;                                    // 시간표 범위
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = ymd(new Date());
const hm = (s) => new Date(s).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const local = (s) => (s ? s.slice(0, 16) : "");
const blank = (vid, date, h = 9) => ({ id: null, vehicle_id: vid, user_name: "", dept: "", purpose: "",
  start_at: `${date}T${pad(h)}:00`, end_at: `${date}T${pad(Math.min(h + 3, 23))}:00` });

function Timeline({ vehicles, list, date, selected, onSlot, onPick }) {
  const day0 = new Date(`${date}T${pad(H0)}:00`).getTime(), span = (H1 - H0) * 3600e3;
  const pos = (s) => Math.min(Math.max((new Date(s).getTime() - day0) / span, 0), 1) * 100;
  const hours = Array.from({ length: H1 - H0 }, (_, i) => H0 + i);
  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ minWidth: 720 }}>
        <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", fontSize: 12, color: "var(--text-muted)" }}>
          <span style={{ position: "sticky", left: 0, background: "var(--surface-soft)", zIndex: 2 }} />
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
            {hours.map((h) => <span key={h} className="num" style={{ textAlign: "left" }}>{pad(h)}</span>)}
          </div>
        </div>
        {vehicles.map((v) => (
          <div key={v.id} className={v.repairing ? "repair-muted" : ""} style={{ display: "grid", gridTemplateColumns: "120px 1fr", alignItems: "center", marginTop: 8 }}>
            <div style={{ lineHeight: 1.3, position: "sticky", left: 0, zIndex: 2, alignSelf: "stretch", display: "flex", flexDirection: "column", justifyContent: "center", background: "var(--surface-soft)", borderRadius: 10, paddingLeft: 4 }}><b>{v.plate}</b><span style={{ fontSize: 13, color: "var(--text-muted)" }}>{v.repairing ? "수리중" : v.model}</span></div>
            <div style={{ position: "relative", height: 48, borderRadius: 10, background: "var(--blue-100)", overflow: "hidden" }}>
              <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
                {hours.map((h) => (
                  <button disabled={v.repairing} key={h} aria-label={`${v.plate} ${h}시 예약`} onClick={() => onSlot(v.id, h)}
                    style={{ border: 0, borderLeft: h === H0 ? 0 : "1px solid var(--blue-200)", background: "transparent", cursor: "pointer" }} />
                ))}
              </div>
              {list.filter((r) => r.vehicle_id === v.id).map((r) => {
                const l = pos(r.start_at), w = Math.max(pos(r.end_at) - l, 2), on = selected === r.id;
                return (
                  <button disabled={v.repairing} key={r.id} onClick={() => onPick(r)} title={`${hm(r.start_at)}–${hm(r.end_at)} ${r.user_name}`}
                    style={{ position: "absolute", top: 6, bottom: 6, left: `${l}%`, width: `${w}%`, border: 0, borderRadius: 8, padding: "0 8px",
                      background: on ? "var(--brand)" : "var(--accent)", color: "#fff", font: "inherit", fontSize: 13, fontWeight: 600,
                      textAlign: "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", cursor: "pointer",
                      outline: on ? "2px solid var(--brand)" : "none", outlineOffset: 2 }}>
                    {hm(r.start_at)} {r.user_name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Reservations({ admin = false }) {
  const { state } = useLocation();
  const [vehicles, setVehicles] = useState([]);
  const [list, setList] = useState([]);
  const [date, setDate] = useState(() => ymd(new Date()));
  const [form, setForm] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [quickRefresh, setQuickRefresh] = useState(0);
  const [asking, setAsking] = useState(false);              // 취소 확인
  const load = () => api.reservations({ date_from: `${date}T00:00`, date_to: `${date}T23:59` }).then(setList);
  useEffect(() => {
    let version = 0;
    function refreshVehicles() {
      const request = ++version;
      api.vehicles("corporate").then(cars => {
        if (request !== version) return;
        setVehicles(cars);
        const available = cars.filter(car => !car.repairing);
        setForm(current => {
          if (current && available.some(car => car.id === Number(current.vehicle_id))) return current;
          if (!available.length) return null;
          const chosen = available.find(car => car.id === state?.vehicle);
          if (chosen && state.date === date) {
            const draft = blank(chosen.id, date, state.hour);
            draft.end_at = `${date}T${pad(state.hour + 1)}:00`;
            return draft;
          }
          return blank(available[0].id, date);
        });
      }).catch(() => {});
    }
    refreshVehicles();
    window.addEventListener("focus", refreshVehicles);
    const timer = setInterval(refreshVehicles, 30000);
    return () => {
      version++;
      clearInterval(timer);
      window.removeEventListener("focus", refreshVehicles);
    };
  }, [date]);
  const repairing = id => vehicles.some(v => v.id === id && v.repairing);
  useEffect(() => { load(); }, [date]);

  const set = (k) => (e) => { setConflict(null); setForm({ ...form, [k]: e.target.value }); };
  const editing = !!form?.id;
  const ok = form && form.vehicle_id && form.user_name.trim() && form.start_at && form.end_at && form.end_at > form.start_at;

  const submit = async () => {
    const body = { vehicle_id: Number(form.vehicle_id), user_name: form.user_name.trim(), dept: form.dept, purpose: form.purpose,
      start_at: form.start_at, end_at: form.end_at };
    try {
      const r = editing ? await api.updateReservation(form.id, body) : await api.createReservation(body);
      setConflict(null); await load(); setForm({ ...form, id: r.id }); setQuickRefresh(n => n + 1);
    } catch (e) { setConflict(e.detail?.conflict ? e.detail : { message: e.message }); }
  };
  const cancel = async () => { await api.cancelReservation(form.id); setAsking(false); await load(); setForm(blank(form.vehicle_id, date)); setQuickRefresh(n => n + 1); };
  const pick = (r) => { setConflict(null); setAsking(false); setForm({ ...r, start_at: local(r.start_at), end_at: local(r.end_at), dept: r.dept || "", purpose: r.purpose || "" }); };
  const slot = (vid, h) => { setConflict(null); setAsking(false); setForm({ ...blank(vid, date, h), user_name: form?.user_name || "", dept: form?.dept || "" }); };
  const quickSlot = (vid, hour, selectedDate) => {
    setConflict(null);
    setAsking(false);
    setDate(selectedDate);
    setForm(current => ({
      ...blank(vid, selectedDate, hour),
      end_at: `${selectedDate}T${pad(hour + 1)}:00`,
      user_name: current?.user_name || "",
      dept: current?.dept || "",
    }));
    document.getElementById("reservation-form")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const plate = (id) => vehicles.find((v) => v.id === Number(id))?.plate ?? id;
  const mine = list.filter((r) => form?.user_name && r.user_name === form.user_name.trim());

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 16 }}>
        <h1>{admin ? "예약 관리" : "법인차량 예약"}</h1>
        <div className="reservation-date-actions">
          <button className="btn btn-s" onClick={() => { const d = new Date(`${date}T12:00`); d.setDate(d.getDate() - 1); setDate(ymd(d)); }}>이전 날</button>
          <input className="inp" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜" />
          <button className="btn btn-s" onClick={() => { const d = new Date(`${date}T12:00`); d.setDate(d.getDate() + 1); setDate(ymd(d)); }}>다음 날</button>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <section id="reservation-timeline" className="glass" style={{ flex: "999 1 640px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>차량별 시간표</h2><span style={{ fontSize: 13, color: "var(--text-muted)" }}>빈 칸: 새 예약 · 막대: 변경</span>
          </div>
          {vehicles.length ? <Timeline vehicles={vehicles} list={list} date={date} selected={form?.id} onSlot={slot} onPick={pick} />
                           : <p className="empty">법인차량이 없습니다</p>}
          <div className="table-box">
            <table className="t">
              <thead><tr><th>차량</th><th>시간</th><th>예약자</th><th>목적지</th></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id} aria-disabled={repairing(r.vehicle_id)} onClick={repairing(r.vehicle_id) ? undefined : () => pick(r)} className={repairing(r.vehicle_id) ? "repair-muted" : form?.id === r.id ? "reservation-row selected" : "reservation-row"}>
                  <td style={{ fontWeight: 600 }}>{plate(r.vehicle_id)} {repairing(r.vehicle_id) && "· 수리중"}</td>
                  <td style={{ fontVariantNumeric: "tabular-nums" }}>{hm(r.start_at)}–{hm(r.end_at)}</td>
                  <td>{r.user_name}{r.dept ? ` · ${r.dept}` : ""}</td><td>{r.purpose || "–"}</td>
                </tr>
              ))}</tbody>
            </table>
            {list.length === 0 && <p className="empty">이 날 예약이 없습니다</p>}
          </div>
        </section>

        <div style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
        {vehicles.length > 0 && !form && <p className="empty">예약 가능한 차량이 없습니다</p>}
        {form && (
          <section id="reservation-form" className="glass" style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="reservation-form-head">
              <h2>{editing ? "예약 변경" : "새 예약"}</h2>
              <div className="reservation-form-actions">
                {editing && <button className="btn btn-s" onClick={() => slot(form.vehicle_id, 9)}>새 예약</button>}
                <button className="btn btn-p" onClick={submit} disabled={!ok || !!conflict}>{editing ? "변경 저장" : "예약하기"}</button>
                  </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
              <label className="field">예약자<input className="inp" value={form.user_name} onChange={set("user_name")} placeholder="이름" /></label>
              <label className="field">부서<input className="inp" value={form.dept} onChange={set("dept")} placeholder="부서" /></label>
            </div>
            <label className="field">차량<select className="inp" value={form.vehicle_id} onChange={set("vehicle_id")}>
              {vehicles.map((v) => <option disabled={v.repairing} key={v.id} value={v.id}>{v.plate} {v.model}{v.repairing && " · 수리중"}</option>)}</select></label>
            <label className="field">시작<input className={`inp ${conflict ? "error" : ""}`} type="datetime-local" value={form.start_at} onChange={set("start_at")} /></label>
            <label className="field">종료<input className={`inp ${conflict || (form.end_at && form.end_at <= form.start_at) ? "error" : ""}`} type="datetime-local" value={form.end_at} onChange={set("end_at")} /></label>
            {form.end_at && form.end_at <= form.start_at && <span className="badge bad">종료가 시작보다 늦어야 해요</span>}
            {conflict && (
              <div role="alert" className="bad" style={{ padding: "12px 14px", borderRadius: 12, fontSize: 14 }}>
                <b>{conflict.conflict ? `${hm(conflict.conflict.start_at)}–${hm(conflict.conflict.end_at)} ${conflict.conflict.user_name} 예약과 겹쳐요.` : conflict.message}</b>
                <br />시간을 바꾸거나 다른 차량을 골라 주세요.
              </div>
            )}
            <label className="field">목적지<input className="inp" value={form.purpose} onChange={set("purpose")} placeholder="예: (주)한화 아산" /></label>
            {editing && !asking && <button className="btn btn-d" onClick={() => setAsking(true)}>예약 취소</button>}
            {editing && asking && (
              <div className="warn" role="alert" style={{ padding: "12px 14px", borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <b>{plate(form.vehicle_id)} {hm(form.start_at)}–{hm(form.end_at)} 예약을 취소할까요?</b>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-s" style={{ flex: 1 }} onClick={() => setAsking(false)}>그대로 두기</button>
                  <button className="btn btn-d" style={{ flex: 1 }} onClick={cancel}>취소하기</button>
                </div>
              </div>
            )}
            {!admin && mine.length > 0 && (
              <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)" }}>이 날 {form.user_name.trim()} 님 예약 {mine.length}건</p>
            )}
          </section>
        )}
        {!admin && <QuickBooking onSelect={quickSlot} refreshKey={quickRefresh} />}
        </div>
      </div>
    </>
  );
}

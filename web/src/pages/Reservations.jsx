import { useEffect, useState } from "react";
import { api } from "../api.js";

// TODO: 시안처럼 차량별 시간표(타임라인)로 바꾸기. 지금은 목록 + 등록 폼 + 중복 경고까지.
const today = new Date().toISOString().slice(0, 10);
const hm = (s) => new Date(s).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

export default function Reservations({ admin = false }) {
  const [vehicles, setVehicles] = useState([]);
  const [list, setList] = useState([]);
  const [date, setDate] = useState(today);
  const [form, setForm] = useState({ vehicle_id: "", start: "09:00", end: "12:00", purpose: "", user_name: "[사원 이름]", dept: "[부서]" });
  const [conflict, setConflict] = useState(null);
  const load = () => api.reservations({ date_from: `${date}T00:00`, date_to: `${date}T23:59` }).then(setList);
  useEffect(() => { api.vehicles("corporate").then((v) => { setVehicles(v); v[0] && setForm((f) => ({ ...f, vehicle_id: f.vehicle_id || v[0].id })); }); }, []);
  useEffect(() => { load(); }, [date]);
  const set = (k) => (e) => { setConflict(null); setForm({ ...form, [k]: e.target.value }); };

  const submit = async () => {
    try {
      await api.createReservation({ vehicle_id: Number(form.vehicle_id), user_name: form.user_name, dept: form.dept,
        start_at: `${date}T${form.start}`, end_at: `${date}T${form.end}`, purpose: form.purpose });
      setConflict(null); load();
    } catch (e) { setConflict(e.detail?.conflict ? e.detail : { message: e.message }); }
  };
  const plate = (id) => vehicles.find((v) => v.id === id)?.plate ?? id;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 16 }}>
        <h1>{admin ? "예약 관리" : "법인차량 예약"}</h1>
        <input className="inp" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="날짜" />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <section className="glass" style={{ flex: "999 1 640px", minWidth: 0 }}>
          <h2>차량별 예약 현황</h2>
          <div className="table-box" style={{ marginTop: 16 }}>
            <table className="t">
              <thead><tr><th>차량</th><th className="num">시간</th><th>예약자</th><th>목적</th><th></th></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id}><td style={{ fontWeight: 600 }}>{plate(r.vehicle_id)}</td><td className="num">{hm(r.start_at)}–{hm(r.end_at)}</td>
                  <td>{r.user_name} · {r.dept}</td><td>{r.purpose || "–"}</td>
                  <td><button className="btn btn-s" style={{ height: 32, color: "var(--bad-fg)" }}
                    onClick={() => confirm("예약을 취소할까요?") && api.cancelReservation(r.id).then(load)}>취소</button></td></tr>
              ))}</tbody>
            </table>
            {list.length === 0 && <p className="empty">이 날 예약이 없습니다</p>}
          </div>
        </section>
        {!admin && (
          <section className="glass" style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2>새 예약</h2><button className="btn btn-p" onClick={submit} disabled={!form.vehicle_id || !!conflict}>예약하기</button>
            </div>
            <label className="field">차량<select className="inp" value={form.vehicle_id} onChange={set("vehicle_id")}>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.model}</option>)}</select></label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field">시작<input className={`inp ${conflict ? "error" : ""}`} type="time" value={form.start} onChange={set("start")} /></label>
              <label className="field">종료<input className={`inp ${conflict ? "error" : ""}`} type="time" value={form.end} onChange={set("end")} /></label>
            </div>
            {conflict && (
              <div role="alert" className="bad" style={{ padding: "12px 14px", borderRadius: 12, fontSize: 14 }}>
                <b>{conflict.conflict ? `${hm(conflict.conflict.start_at)}–${hm(conflict.conflict.end_at)} ${conflict.conflict.user_name} 예약과 겹쳐요.` : conflict.message}</b>
                <br />시간을 바꾸거나 다른 차량을 골라 주세요.
              </div>
            )}
            <label className="field">목적지<input className="inp" value={form.purpose} onChange={set("purpose")} placeholder="예: (주)한화 아산" /></label>
          </section>
        )}
      </div>
    </>
  );
}

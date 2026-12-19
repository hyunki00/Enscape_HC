import { useEffect, useState } from "react";
import { api, fmt } from "../../api.js";

const EMPTY = { plate: "", model: "", kind: "corporate", oil_cycle_km: 10000, tire_cycle_km: 50000 };

export default function Vehicles() {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState(null);
  const load = () => api.vehicles("corporate").then(setList);
  useEffect(() => { load(); }, []);

  const save = async () => {
    setError(null);
    try {
      editing ? await api.updateVehicle(editing, form) : await api.createVehicle(form);
      setForm(EMPTY); setEditing(null); load();
    } catch (e) { setError(e.message); }
  };
  const remove = async (v) => { if (confirm(`${v.plate} 차량을 삭제할까요?`)) { await api.deleteVehicle(v.id); load(); } };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <h1 style={{ marginTop: 16 }}>차량 목록</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <section className="glass" style={{ flex: "999 1 640px", minWidth: 0 }}>
          <h2>법인차량 {list.length}대</h2>
          <div className="table-box" style={{ marginTop: 16 }}>
            <table className="t">
              <thead><tr><th>차량 번호</th><th>차종</th><th className="num">엔진오일 주기</th><th className="num">타이어 주기</th><th></th></tr></thead>
              <tbody>{list.map((v) => (
                <tr key={v.id}><td style={{ fontWeight: 600, color: "var(--text-title)" }}>{v.plate}</td><td>{v.model}</td>
                  <td className="num">{fmt(v.oil_cycle_km)} km</td><td className="num">{fmt(v.tire_cycle_km)} km</td>
                  <td><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button className="btn btn-s" style={{ height: 32 }} onClick={() => { setEditing(v.id); setForm(v); }}>수정</button>
                    <button className="btn btn-s" style={{ height: 32, color: "var(--bad-fg)" }} onClick={() => remove(v)}>삭제</button>
                  </div></td></tr>
              ))}</tbody>
            </table>
            {list.length === 0 && <p className="empty">등록된 차량이 없습니다</p>}
          </div>
        </section>
        <section className="glass" style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>{editing ? "차량 수정" : "차량 등록"}</h2>
            <button className="btn btn-p" onClick={save} disabled={!form.plate || !form.model}>저장</button>
          </div>
          <label className="field">차량 번호<input className="inp" value={form.plate} onChange={set("plate")} placeholder="예: 12가3456" /></label>
          <label className="field">차종<input className="inp" value={form.model} onChange={set("model")} placeholder="예: 카니발" /></label>
          {error && <p style={{ margin: 0, color: "var(--bad-fg)", fontSize: 14 }}>{error}</p>}
          {editing && <button className="btn btn-s" onClick={() => { setEditing(null); setForm(EMPTY); }}>취소</button>}
        </section>
      </div>
    </>
  );
}

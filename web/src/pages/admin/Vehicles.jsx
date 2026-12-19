import { useEffect, useState } from "react";
import { ConfirmModal } from "../../components/Modal.jsx";
import { api, fmt } from "../../api.js";

const plateKey = value => value.replace(/[\s-]/g, "").toUpperCase();

const EMPTY = { plate: "", model: "", kind: "corporate", capacity: "", oil_cycle_km: 10000, tire_cycle_km: 50000 };

export default function Vehicles() {
  const [models, setModels] = useState([]);
  const [list, setList] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = () => api.vehicles("corporate").then(setList).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    api.vehicleModels().then(setModels).catch(() => setModels([]));
  }, []);

  const findModel = plate => [...list, ...models].find(v => plateKey(v.plate) === plateKey(plate))?.model;
  useEffect(() => {
    if (!form.plate || form.model) return;
    const model = findModel(form.plate);
    if (model) setForm(current => ({ ...current, model }));
  }, [models, list]);

  function changePlate(event) {
    const plate = event.target.value;
    const previous = findModel(form.plate);
    const model = findModel(plate) || (previous === form.model ? "" : form.model);
    setForm({ ...form, plate, model });
  }

  async function toggleRepair(vehicle) {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const updated = await api.setRepair(vehicle.id, !vehicle.repairing);
      setList(rows => rows.map(row => row.id === updated.id ? updated : row));
      setNotice(updated.plate + (updated.repairing ? " 수리중 · 예약 및 운행 중단" : " 운행 재개"));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const save = async () => {
    setError(null); setNotice(""); setBusy(true);
    try {
      const body = { ...form, plate: form.plate.trim(), model: form.model.trim(),
        capacity: form.capacity === "" || form.capacity == null ? null : Number(form.capacity),
        oil_cycle_km: form.oil_cycle_km === "" || form.oil_cycle_km == null ? null : Number(form.oil_cycle_km),
        tire_cycle_km: form.tire_cycle_km === "" || form.tire_cycle_km == null ? null : Number(form.tire_cycle_km) };
      if (!body.plate || !body.model) throw new Error("차량 번호와 차종을 입력해 주세요.");
      if ([body.oil_cycle_km, body.tire_cycle_km].some((v) => v !== null && (!Number.isInteger(v) || v <= 0))) throw new Error("정비 주기는 1 이상의 정수로 입력해 주세요.");
      if (body.capacity !== null && (!Number.isInteger(body.capacity) || body.capacity <= 0)) {throw new Error("차량 정원은 1 이상의 정수로 입력해 주세요.");}
      editing ? await api.updateVehicle(editing, body) : await api.createVehicle(body);
      setNotice(editing ? "차량을 수정했습니다." : "차량을 등록했습니다.");
      setForm(EMPTY); setEditing(null); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const [asking, setAsking] = useState(null);                  // 삭제 확인 모달에 띄울 차량
  const remove = async (v) => {
    setAsking(null);
    setError(null); setNotice(""); setBusy(true);
    try { await api.deleteVehicle(v.id); if (editing === v.id) { setEditing(null); setForm(EMPTY); } await load(); setNotice("차량을 삭제했습니다."); }
    catch(e) { setError(e.message); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      {asking && <ConfirmModal title="차량 삭제" busy={busy} onCancel={() => setAsking(null)} onConfirm={() => remove(asking)}
        message={`${asking.plate} ${asking.model} 차량을 목록에서 삭제할까요? 기존 운행 기록은 그대로 남아요.`} />}
      <h1 style={{ marginTop: 16 }}>차량 목록</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <section className="glass" style={{ flex: "999 1 640px", minWidth: 0 }}>
          <h2>법인차량 {list.length}대</h2>
          <div className="table-box" style={{ marginTop: 16 }}>
            <table className="t">
              <thead><tr><th>차량 번호</th><th>차종</th><th>정원</th><th className="num">엔진오일 주기</th><th className="num">타이어 주기</th><th></th></tr></thead>
              <tbody>{list.map((v) => (
                <tr key={v.id}><td style={{ fontWeight: 600, color: "var(--text-title)" }}>{v.plate} {v.repairing && <span className="badge neu">수리중</span>}</td><td>{v.model}</td><td>{v.capacity ? `${v.capacity}명` : "–"}</td>
                  <td className="num">{fmt(v.oil_cycle_km)} km</td><td className="num">{fmt(v.tire_cycle_km)} km</td>
                  <td><div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                    <button className="btn btn-s" style={{ height: 32 }} disabled={busy} onClick={() => { setEditing(v.id); setForm(v); setError(null); setNotice(""); }}>수정</button>
                    <button className="btn btn-s" disabled={busy} onClick={() => toggleRepair(v)}>
                      {v.repairing ? "운행 재개" : "수리중"}
                    </button>
                    <button className="btn btn-d" style={{ height: 32 }} disabled={busy} onClick={() => setAsking(v)}>삭제</button>
                  </div></td></tr>
              ))}</tbody>
            </table>
            {list.length === 0 && <p className="empty">등록된 차량이 없습니다</p>}
          </div>
        </section>
        <section className="glass" style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>{editing ? "차량 수정" : "차량 등록"}</h2>
            <button className="btn btn-p" onClick={save} disabled={busy || !form.plate.trim() || !form.model.trim()}>{busy ? "처리 중…" : "저장"}</button>
          </div>
          <label className="field">차량 번호<input className="inp" maxLength={20} value={form.plate} onChange={changePlate} placeholder="예: 12가3456" /></label>
          <label className="field">차종<input className="inp" maxLength={40} value={form.model} onChange={set("model")} placeholder="일치하는 차종이 없으면 직접 입력" /></label>
          <label className="field">탑승 정원 (명)<input  className="inp" type="number"  min="1"  step="1"  value={form.capacity ?? ""}  onChange={set("capacity")}  placeholder="예: 9"/></label>
          <label className="field">엔진오일 교환 주기 (km)<input className="inp" type="number" min="1" step="1" value={form.oil_cycle_km ?? ""} onChange={set("oil_cycle_km")} /></label>
          <label className="field">타이어 교환 주기 (km)<input className="inp" type="number" min="1" step="1" value={form.tire_cycle_km ?? ""} onChange={set("tire_cycle_km")} /></label>
          {notice && <p role="status" style={{ margin: 0, color: "var(--ok-fg)" }}>{notice}</p>}
          {error && <p style={{ margin: 0, color: "var(--bad-fg)", fontSize: 14 }}>{error}</p>}
          {editing && <button className="btn btn-s" onClick={() => { setEditing(null); setForm(EMPTY); }}>취소</button>}
        </section>
      </div>
    </>
  );
}

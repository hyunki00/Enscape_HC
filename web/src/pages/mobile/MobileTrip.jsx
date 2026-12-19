import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmt } from "../../api.js";

// 휴대폰 화면: 차량 선택 → 출발 사진 → AI ODO 확인 → (운행) → 도착 사진 → AI ODO 확인 → 저장
// 카메라 촬영과 기존 사진 업로드 둘 다: <input type=file accept=image/*> (capture를 안 붙이면 휴대폰이 둘 중 고르게 해 줌)
function PhotoButton({ label, onPick, busy, disabled }) {
  const ref = useRef();
  return (
    <>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && onPick(e.target.files[0])} />
      <button className="btn btn-p m-btn" disabled={busy || disabled} onClick={() => ref.current.click()}>{busy ? "AI가 계기판을 읽는 중…" : label}</button>
    </>
  );
}

function OdoConfirm({ title, ai, value, setValue }) {
  const bad = ai.status !== "ok";
  return (
    <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2>{title}</h2><span className={`badge ${bad ? "warn" : "info"}`}>{bad ? "확인 필요" : "AI 인식"}</span>
      </div>
      <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>AI 인식값 {ai.odo_km == null ? "없음 (판독 실패)" : `${fmt(ai.odo_km)} km`}</p>
      <label className="field">누적 주행거리 (km)
        <input className={`inp num ${bad && !value ? "error" : ""}`} inputMode="numeric" value={value ?? ""} placeholder="직접 입력"
          onChange={(e) => setValue(e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "")))} />
      </label>
    </section>
  );
}

export default function MobileTrip() {
  const [vehicles, setVehicles] = useState([]);
  const [vid, setVid] = useState("");
  const [user, setUser] = useState({ user_name: "", dept: "" });
  const [trip, setTrip] = useState(null);
  const [ai, setAi] = useState(null);
  const [odo, setOdo] = useState(null);
  const [dest, setDest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { api.vehicles().then(setVehicles); }, []);

  const step = !trip ? "start" : trip.status === "driving" ? (ai ? "confirmStart" : "driving") : "confirmEnd";
  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };

  const start = (photo) => run(async () => { const r = await api.startTrip({ vehicle_id: vid, ...user }, photo); setTrip(r.trip); setAi(r.ai); setOdo(r.ai.odo_km); });
  const saveStart = () => run(async () => { setTrip(await api.patchTrip(trip.id, { start_odo: odo, destination: dest })); setAi(null); });
  const end = (photo) => run(async () => { const r = await api.endTrip(trip.id, photo); setTrip(r.trip); setAi(r.ai); setOdo(r.ai.odo_km); });
  const saveEnd = () => run(async () => { setTrip(await api.patchTrip(trip.id, { end_odo: odo })); setAi({ ...ai, saved: true }); });

  return (
    <div className="m-page">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ fontSize: 24, lineHeight: "32px" }}>운행 기록</h1><Link to="/" style={{ fontSize: 14 }}>처음으로</Link>
      </header>

      {step === "start" && (
        <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <label className="field">차량<select className="inp" value={vid} onChange={(e) => setVid(e.target.value)}>
            <option value="">차량 선택</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.kind === "corporate" ? "[법인]" : "[개인]"} {v.plate} {v.model}</option>)}
          </select></label>
          <label className="field">이름<input className="inp" value={user.user_name} onChange={(e) => setUser({ ...user, user_name: e.target.value })} /></label>
          <label className="field">부서<input className="inp" value={user.dept} onChange={(e) => setUser({ ...user, dept: e.target.value })} /></label>
        </section>
      )}
      {(step === "confirmStart" || step === "confirmEnd") && ai && !ai.saved && (
        <>
          <OdoConfirm title={step === "confirmStart" ? "출발 계기판" : "도착 계기판"} ai={ai} value={odo} setValue={setOdo} />
          {step === "confirmStart" && <section className="glass"><label className="field">목적지<input className="inp" value={dest} onChange={(e) => setDest(e.target.value)} /></label></section>}
        </>
      )}
      {step === "driving" && <section className="glass"><h2>운행 중</h2><p style={{ margin: "8px 0 0" }}>출발 ODO {fmt(trip.start_odo)} km · {trip.destination || "목적지 없음"}</p></section>}
      {ai?.saved && (
        <section className="glass" style={{ textAlign: "center" }}>
          <h2>저장했어요</h2>
          <p style={{ fontSize: 30, fontWeight: 600, color: "var(--brand)", margin: "12px 0" }}>{fmt(trip.distance)} km</p>
          {trip.warnings?.map((w) => <p key={w.code} style={{ margin: "4px 0" }}><span className={`badge ${w.level}`}>{w.message}</span></p>)}
        </section>
      )}
      {error && <p role="alert" className="bad" style={{ padding: 12, borderRadius: 12, margin: 0 }}>{error}</p>}

      <div className="m-bottom"><div>
        {step === "start" && <PhotoButton label="출발 계기판 촬영 · 업로드" onPick={start} busy={busy} disabled={!vid || !user.user_name} />}
        {step === "confirmStart" && <button className="btn btn-p m-btn" disabled={busy || !odo} onClick={saveStart}>확인하고 운행 시작</button>}
        {step === "driving" && <PhotoButton label="도착 계기판 촬영 · 업로드" onPick={end} busy={busy} />}
        {step === "confirmEnd" && !ai?.saved && <button className="btn btn-p m-btn" disabled={busy || !odo} onClick={saveEnd}>확인하고 저장</button>}
        {ai?.saved && <button className="btn btn-s m-btn" onClick={() => { setTrip(null); setAi(null); setOdo(null); setDest(""); }}>새 운행</button>}
      </div></div>
    </div>
  );
}

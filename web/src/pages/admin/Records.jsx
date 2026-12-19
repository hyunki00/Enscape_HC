import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, dt, fmt } from "../../api.js";

const KINDS = [["", "전체"], ["corporate", "법인차량"], ["personal", "개인차량"]];

// 기록 상태 배지: 가장 심한 경고 > 미확인 > 확인
function statusBadge(t) {
  const w = t.warnings.find((x) => x.level === "bad") || t.warnings.find((x) => x.level === "warn");
  if (w) return <span className={`badge ${w.level}`} title={w.message}>{w.message.split(" (")[0].slice(0, 10)}</span>;
  if (t.status === "driving") return <span className="badge info">운행 중</span>;
  return t.confirmed ? <span className="badge ok">확인</span> : <span className="badge warn">미확인</span>;
}

export default function Records() {
  const [f, setF] = useState({ kind: "", vehicle_id: "", user: "", date_from: "", date_to: "" });
  const [trips, setTrips] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => { api.vehicles().then(setVehicles).catch(() => {}); }, []);
  useEffect(() => {
    api.trips({ ...f, date_to: f.date_to && `${f.date_to}T23:59` }).then(setTrips).catch((e) => setError(e.message));
  }, [f]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 16 }}>
        <h1>운행 기록</h1>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <a className="btn btn-s" href={api.exportPersonal({ user: f.user, date_from: f.date_from, date_to: f.date_to })}>개인차량 경비 정산서</a>
          <a className="btn btn-p" href={f.vehicle_id ? api.exportCorporate({ vehicle_id: f.vehicle_id, date_from: f.date_from, date_to: f.date_to }) : undefined}
             aria-disabled={!f.vehicle_id} onClick={(e) => !f.vehicle_id && (e.preventDefault(), alert("운행기록부는 차량을 먼저 골라 주세요"))}>운행기록부 엑셀</a>
        </div>
      </div>

      <section className="glass" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 16 }}>
          <div className="field"><span>구분</span>
            <div role="tablist" style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 12, background: "var(--blue-100)" }}>
              {KINDS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={f.kind === k} onClick={() => setF({ ...f, kind: k })}
                  style={{ height: 32, padding: "0 14px", border: 0, borderRadius: 9, font: "inherit", fontSize: 13, fontWeight: 650, cursor: "pointer",
                    background: f.kind === k ? "var(--brand)" : "transparent", color: f.kind === k ? "#fff" : "var(--text-title)" }}>{label}</button>
              ))}
            </div>
          </div>
          <label className="field">차량
            <select className="inp" value={f.vehicle_id} onChange={set("vehicle_id")}>
              <option value="">전체 차량</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.model}</option>)}
            </select>
          </label>
          <label className="field">사용자<input className="inp" value={f.user} onChange={set("user")} placeholder="이름 또는 부서" /></label>
          <label className="field">기간
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="inp" type="date" value={f.date_from} onChange={set("date_from")} />~
              <input className="inp" type="date" value={f.date_to} onChange={set("date_to")} />
            </span>
          </label>
        </div>

        <div className="table-box" style={{ marginTop: 20 }}>
          <table className="t">
            <thead><tr>
              <th>상태</th><th>구분</th><th>차량</th><th>사용자</th><th className="num">출발</th><th className="num">도착</th>
              <th className="num">출발 ODO</th><th className="num">도착 ODO</th><th className="num">거리(km)</th><th>목적지</th>
            </tr></thead>
            <tbody>
              {trips?.map((t) => (
                <tr key={t.id}>
                  <td>{statusBadge(t)}</td>
                  <td><span className={`badge ${t.kind === "corporate" ? "info" : "neu"}`}>{t.kind === "corporate" ? "법인" : "개인"}</span></td>
                  <td><Link to={`/admin/trips/${t.id}`} style={{ fontWeight: 600 }}>{t.plate} {t.model}</Link></td>
                  <td>{t.user_name}{t.dept && ` · ${t.dept}`}</td>
                  <td className="num">{dt(t.start_at)}</td><td className="num">{dt(t.end_at)}</td>
                  <td className="num">{fmt(t.start_odo)}</td><td className="num">{fmt(t.end_odo)}</td>
                  <td className="num"><b style={{ color: t.distance <= 0 ? "var(--bad-fg)" : undefined }}>{fmt(t.distance)}</b></td>
                  <td>{t.destination || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {trips?.length === 0 && <p className="empty">등록된 운행 기록이 없습니다</p>}
          {!trips && !error && <p className="empty">불러오는 중…</p>}
          {error && <p className="empty" style={{ color: "var(--bad-fg)" }}>{error}</p>}
        </div>
      </section>
    </>
  );
}

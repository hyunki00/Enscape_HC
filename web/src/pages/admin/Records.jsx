import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, dt, fmt } from "../../api.js";

const KINDS = [["", "전체"], ["corporate", "법인차량"], ["personal", "개인차량"]];

// 기록 상태 배지: 가장 심한 경고 > 미확인 > 확인
function statusBadge(t) {
  const w = t.warnings.find((x) => x.level === "bad") || t.warnings.find((x) => x.level === "warn");
  return <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
    {t.status === "driving" ? <span className="badge info">운행 중</span> : t.confirmed ? <span className="badge ok">확인</span> : <span className="badge warn">미확인</span>}
    {w && <span className={`badge ${w.level}`} title={w.message}>{w.level === "bad" ? "이상" : "경고"}</span>}
  </div>;
}

// 정렬: 이상(bad) → 경고(warn) → 미확인 → 운행 중 → 확인, 같은 단계는 최근 출발부터
const rank = (t) => t.warnings.some((w) => w.level === "bad") ? 0 : t.warnings.some((w) => w.level === "warn") ? 1
  : t.status === "driving" ? 3 : t.confirmed ? 4 : 2;
const SORTS = [["problem", "확인할 기록 먼저"], ["recent", "최근 출발순"]];

export default function Records() {
  const [sort, setSort] = useState("problem");
  const [f, setF] = useState({ kind: "", vehicle_id: "", user: "", date_from: "", date_to: "" });
  const [trips, setTrips] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const hasDemo = (trips || []).some((t) => t.memo?.startsWith("[시연]"));
  const demo = async () => {
    setDemoBusy(true); setNotice("");
    try { const r = hasDemo ? await api.demoClear() : await api.demoSeed(); setNotice(r.message); setReload((n) => n + 1);
      api.vehicles().then(setVehicles).catch(() => {}); }
    catch (e) { setDownloadError(e.message); } finally { setDemoBusy(false); }
  };
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState(null);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [person, setPerson] = useState("");
  const [rate, setRate] = useState(190);
  const [showStats, setShowStats] = useState(false);
  const [allPeople, setAllPeople] = useState([]);
  useEffect(() => {
    api.health().then((h) => setRate(h.fuel_rate)).catch(() => {});
    api.trips({ kind: "personal" }).then(setAllPeople).catch(() => {});
  }, []);
  const people = [...new Map(allPeople.filter((t) => t.status === "done").map(t => [JSON.stringify([t.user_name, t.dept || ""]), t])).values()];
  const selectedVehicle = vehicles.find((v) => String(v.id) === String(f.vehicle_id));
  const filteredVehicles = vehicles.filter((v) => !f.kind || v.kind === f.kind);
  const endExclusive = (d) => {
    if (!d) return "";
    const day = new Date(d + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() + 1);
    return day.toISOString().slice(0, 10) + "T00:00";
  };
  const download = async (kind) => {
    setDownloadError("");
    let url;
    if (kind === "corporate") {
      if (selectedVehicle?.kind !== "corporate") return setDownloadError("법인차량을 먼저 선택해 주세요.");
      url = api.exportCorporate({ vehicle_id: selectedVehicle.id, date_from: f.date_from, date_to: f.date_to, user: f.user });
    } else {
      if (!person) return setDownloadError("개인경비 정산 대상 사원을 선택해 주세요.");
      if (rate === "" || !Number.isInteger(Number(rate)) || Number(rate) < 0) return setDownloadError("유류비 단가는 0 이상의 정수로 입력해 주세요.");
      const [user, dept] = JSON.parse(person);
      url = api.exportPersonal({ user, dept, rate, date_from: f.date_from, date_to: f.date_to, vehicle_id: selectedVehicle?.kind === "personal" ? selectedVehicle.id : "" });
    }
    setDownloading(true);
    try { await api.downloadExcel(url, kind === "corporate" ? "운행기록부.xlsx" : "개인경비.xlsx"); }
    catch (e) { setDownloadError(e.message); } finally { setDownloading(false); }
  };

  useEffect(() => { api.vehicles().then(setVehicles).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let active = true;
    setError(null); setTrips(null); setDownloadError("");
    if (f.date_from && f.date_to && f.date_from > f.date_to) { setError("종료일은 시작일 이후여야 해요."); return; }
    api.trips({ ...f, date_to: endExclusive(f.date_to) }).then((data) => active && setTrips(data)).catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [f, reload]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 16 }}>
        <h1>운행 기록</h1>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button className="btn btn-s" disabled={demoBusy} onClick={demo} title="빈 서버에서 바로 시연할 수 있게 예시 운행 8건 · 예약 3건을 넣어요 (사진 없음)">
            {demoBusy ? "넣는 중…" : hasDemo ? "시연 데이터 지우기" : "시연 데이터 넣기"}</button>
          <button className="btn btn-s" onClick={() => setShowStats(!showStats)}>{showStats ? "운영 통계 닫기" : "운영 통계"}</button>
          <button className="btn btn-p" disabled={downloading || !trips || selectedVehicle?.kind !== "corporate"} onClick={() => download("corporate")}>운행기록부 엑셀</button>
        </div>
      </div>

      <section className="glass" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 16 }}>
          <div className="field"><span>구분</span>
            <div role="tablist" style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 12, background: "var(--blue-100)" }}>
              {KINDS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={f.kind === k} onClick={() => setF({ ...f, kind: k, vehicle_id: "" })}
                  style={{ height: 32, padding: "0 14px", border: 0, borderRadius: 9, font: "inherit", fontSize: 13, fontWeight: 650, cursor: "pointer",
                    background: f.kind === k ? "var(--brand)" : "transparent", color: f.kind === k ? "#fff" : "var(--text-title)" }}>{label}</button>
              ))}
            </div>
          </div>
          <div className="field"><span>정렬</span>
            <div role="tablist" style={{ display: "inline-flex", gap: 4, padding: 4, borderRadius: 12, background: "var(--blue-100)" }}>
              {SORTS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={sort === k} onClick={() => setSort(k)}
                  style={{ height: 32, padding: "0 14px", border: 0, borderRadius: 9, font: "inherit", fontSize: 13, fontWeight: 650, cursor: "pointer",
                    background: sort === k ? "var(--brand)" : "transparent", color: sort === k ? "#fff" : "var(--text-title)" }}>{label}</button>
              ))}
            </div>
          </div>
          <label className="field">차량
            <select className="inp" value={f.vehicle_id} onChange={set("vehicle_id")}>
              <option value="">전체 차량</option>
              {filteredVehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.model}</option>)}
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

        {selectedVehicle?.kind !== "corporate" && <p style={{ color: "var(--text-muted)", fontSize: 14 }}>법인차량 운행기록부는 차량을 선택하면 내려받을 수 있어요.</p>}
        {downloadError && <p role="alert" style={{ color: "var(--bad-fg)" }}>{downloadError}</p>}
        {notice && <p role="status" className="badge ok" style={{ margin: "8px 0 0" }}>{notice}</p>}
        <div className="table-box" style={{ marginTop: 20 }}>
          <table className="t">
            <thead><tr>
              <th>상태</th><th>구분</th><th>차량</th><th>사용자</th><th className="num">출발</th><th className="num">도착</th>
              <th className="num">출발 ODO</th><th className="num">도착 ODO</th><th className="num">거리(km)</th><th>목적지</th>
            </tr></thead>
            <tbody>
              {trips && [...trips].sort((a, b) => (sort === "problem" ? rank(a) - rank(b) : 0) || String(b.start_at).localeCompare(String(a.start_at))).map((t) => (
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
      <section className="glass" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <h2>개인차량 경비 정산서</h2>
          <button className="btn btn-p" disabled={downloading || !trips || !person} onClick={() => download("personal")}>{downloading ? "처리 중…" : "엑셀 다운로드"}</button>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 16 }}>
          <label className="field">정산 사원<select className="inp" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">선택해 주세요</option>
            {people.map((t) => <option key={JSON.stringify([t.user_name, t.dept || ""])} value={JSON.stringify([t.user_name, t.dept || ""])}>{t.user_name} · {t.dept || "부서 없음"}</option>)}
          </select></label>
          <label className="field">유류비 단가 (원/km)<input className="inp" type="number" min="0" step="1" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        </div>
        {downloadError && <p role="alert" style={{ color: "var(--bad-fg)" }}>{downloadError}</p>}
      </section>
      {showStats && <Stats trips={trips || []}/>}
    </>
  );
}


function Stats({ trips }) {
  const done = trips.filter((t) => t.status === "done");
  const byVehicle = new Map();
  for (const t of done) {
    const v = byVehicle.get(t.vehicle_id) || { name: t.plate + " " + t.model, count: 0, km: 0, liters: 0, amount: 0, invalid: 0 };
    v.count++;
    if (t.distance == null || t.distance < 0) v.invalid++;
    else v.km += t.distance;
    v.liters += Math.max(t.fuel_liter || 0, 0);
    v.amount += Math.max(t.fuel_amount || 0, 0);
    byVehicle.set(t.vehicle_id, v);
  }
  const rows = [...byVehicle.values()];
  return <section className="glass" style={{ marginTop: 24 }}>
    <h2>차량별 운영 통계 (현재 조회 조건)</h2>
    <div style={{ display: "flex", gap: 32, flexWrap: "wrap", margin: "18px 0" }}>
      {[["완료 운행", fmt(done.length) + "건"], ["총 주행거리", fmt(rows.reduce((a,v) => a+v.km,0))+" km"], ["주유 금액", fmt(rows.reduce((a,v)=>a+v.amount,0))+"원"]].map(([label,value]) => <div key={label}><div style={{ color: "var(--text-muted)" }}>{label}</div><h2 style={{ marginTop: 4 }}>{value}</h2></div>)}
    </div>
    <div className="table-box"><table className="t"><thead><tr><th>차량</th><th className="num">운행</th><th className="num">거리(km)</th><th className="num">주유(L)</th><th className="num">금액(원)</th><th className="num">거리 확인 필요</th></tr></thead>
    <tbody>{rows.map((v,i) => <tr key={i}><td>{v.name}</td><td className="num">{fmt(v.count)}</td><td className="num">{fmt(v.km)}</td><td className="num">{fmt(v.liters)}</td><td className="num">{fmt(v.amount)}</td><td className="num">{fmt(v.invalid)}</td></tr>)}</tbody></table>
    {!rows.length && <p className="empty">완료한 운행 기록이 없습니다</p>}</div>
  </section>;
}

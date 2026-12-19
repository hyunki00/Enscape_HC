import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, dt, fmt } from "../../api.js";

function OdoPanel({ title, time, photo, ai, final, aiStatus }) {
  const changed = ai != null && final !== ai;
  return (
    <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}><h2>{title}</h2><span style={{ color: "var(--text-muted)", fontSize: 14 }}>{dt(time)}</span></div>
      {photo ? <a href={api.photoUrl(photo)} target="_blank" rel="noreferrer"><img className="photo" src={api.photoUrl(photo)} alt={`${title} 사진`} /></a>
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

export default function RecordDetail() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const load = () => api.trip(id).then(setT);
  useEffect(() => { load(); }, [id]);
  if (!t) return <p className="empty">불러오는 중…</p>;

  return (
    <>
      <Link to="/admin" style={{ fontSize: 14, display: "inline-block", marginTop: 12 }}>‹ 운행 기록</Link>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 8 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <h1>{t.plate} {t.model}</h1>
          <span className={`badge ${t.kind === "corporate" ? "info" : "neu"}`}>{t.kind === "corporate" ? "법인" : "개인"}</span>
          <span className={`badge ${t.confirmed ? "ok" : "warn"}`}>{t.confirmed ? "확인" : "미확인"}</span>
        </div>
        <button className="btn btn-p" onClick={() => api.confirmTrip(t.id, !t.confirmed).then(setT)}>{t.confirmed ? "확인 취소" : "확인 완료"}</button>
      </div>
      <p style={{ color: "var(--text-muted)", margin: "4px 0 0" }}>{t.user_name} · {t.dept || "부서 없음"} · {t.destination || "목적지 없음"}{t.doc_no && ` · 문서번호 ${t.doc_no}`}</p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 24, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 640px", minWidth: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 24 }}>
          <OdoPanel title="출발 계기판" time={t.start_at} photo={t.start_photo} ai={t.start_odo_ai} final={t.start_odo} aiStatus={t.start_ai_status} />
          <OdoPanel title="도착 계기판" time={t.end_at} photo={t.end_photo} ai={t.end_odo_ai} final={t.end_odo} aiStatus={t.end_ai_status} />
        </div>
        <section className="glass" style={{ flex: "1 1 360px", minWidth: 0 }}>
          <h2>운행거리</h2>
          <p style={{ margin: "16px 0 0", color: "var(--text-muted)" }}>{fmt(t.end_odo)} − {fmt(t.start_odo)} =</p>
          <p style={{ margin: "4px 0 0", fontSize: 30, fontWeight: 600, color: "var(--brand)" }}>{fmt(t.distance)} km</p>
          {t.fuel_cost != null && <p style={{ margin: "4px 0 0" }}>유류환산 {fmt(t.fuel_cost)}원</p>}
          <ul style={{ listStyle: "none", padding: 0, margin: "20px 0 0", display: "flex", flexDirection: "column", gap: 8 }}>
            {t.warnings.length === 0 && <li><span className="badge ok">이상 없음</span></li>}
            {t.warnings.map((w) => <li key={w.code}><span className={`badge ${w.level}`}>{w.message}</span></li>)}
          </ul>
          {/* TODO: 운행 정보 수정 폼 (출발·도착 일시, ODO 최종값, 주유, 카드 구분) → api.patchTrip */}
        </section>
      </div>
    </>
  );
}

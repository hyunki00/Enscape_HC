import { useEffect, useState } from "react";
import { api, fmt } from "../../api.js";

// TODO: 로그인 사용자 (조직도 API) 연결. 지금은 이름을 직접 입력.
export default function MyRecords() {
  const [user, setUser] = useState("");
  const [trips, setTrips] = useState([]);
  const [rate, setRate] = useState(190);
  useEffect(() => { api.health().then((h) => setRate(h.fuel_rate)).catch(() => {}); }, []);
  useEffect(() => { api.trips({ kind: "personal", user }).then(setTrips).catch(() => setTrips([])); }, [user]);
  const sum = (k) => trips.reduce((a, t) => a + (t[k] || 0), 0);
  const km = trips.reduce((a, t) => a + Math.max(t.distance || 0, 0), 0);

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 16 }}>
        <h1>내 개인차량 기록</h1>
        <a className="btn btn-p" href={api.exportPersonal({ user, rate })}>경비 정산서 엑셀</a>
      </div>
      <section className="glass" style={{ marginTop: 24 }}>
        <label className="field" style={{ maxWidth: 240 }}>이름<input className="inp" value={user} onChange={(e) => setUser(e.target.value)} placeholder="[사원 이름]" /></label>
        <div className="table-box" style={{ marginTop: 20 }}>
          <table className="t">
            <thead><tr><th className="num">날짜</th><th>외근/출장</th><th>업체명</th><th>출발지 → 도착지</th><th className="num">거리(km)</th>
              <th className="num">유류환산</th><th className="num">통행요금</th><th className="num">주차요금</th><th>촬영 시각</th></tr></thead>
            <tbody>{trips.map((t) => (
              <tr key={t.id}><td className="num">{t.start_at?.slice(5, 10)}</td><td>{t.trip_type || "–"}</td><td>{t.company || "–"}</td>
                <td>{[t.origin, t.via, t.destination].filter(Boolean).join(" → ") || "–"}</td>
                <td className="num">{fmt(t.distance)}</td><td className="num">{fmt(t.fuel_cost)}</td><td className="num">{fmt(t.toll)}</td><td className="num">{fmt(t.parking)}</td>
                <td>{t.photo_taken_at ? <span className="badge ok">확인</span> : <span className="badge warn">미확인</span>}</td></tr>
            ))}</tbody>
            {trips.length > 0 && <tfoot><tr><th>합계</th><td /><td /><td /><td className="num"><b>{fmt(km)}</b></td>
              <td className="num"><b>{fmt(km * rate)}</b></td><td className="num"><b>{fmt(sum("toll"))}</b></td><td className="num"><b>{fmt(sum("parking"))}</b></td><td /></tr></tfoot>}
          </table>
          {trips.length === 0 && <p className="empty">등록된 개인차량 기록이 없습니다</p>}
        </div>
      </section>
    </>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmt } from "../../api.js";
import QuickBooking from "../../components/QuickBooking.jsx";

/* 사원: 내 개인차량 기록 · 월별 경비 정산서 [담당: A]
   이름은 ERP 조직도에서 고른다(연결 안 되면 직접 입력). 로그인이 아니라 시연용 선택. */
const pad = (n) => String(n).padStart(2, "0");
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthRange = (m) => {
  const [y, mo] = m.split("-").map(Number);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${pad(mo + 1)}`;
  return { date_from: `${m}-01T00:00`, date_to: `${next}-01T00:00`, last: new Date(y, mo, 0).getDate() };
};
const won = (t) => (t.fuel_cost || 0) + (t.toll || 0) + (t.parking || 0) + (t.daily_allowance || 0) + (t.holiday_pay || 0) + (t.other_cost || 0);

export default function MyRecords() {
  const [people, setPeople] = useState({ source: "temp", users: [] });
  const [user, setUser] = useState("");
  const [dept, setDept] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [trips, setTrips] = useState(null);
  const [rate, setRate] = useState(190);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.health().then((h) => setRate(h.fuel_rate)).catch(() => {});
    api.orgUsers("").then(setPeople).catch(() => {});
  }, []);
  useEffect(() => {
    if (!user.trim()) { setTrips([]); return; }
    const { date_from, date_to } = monthRange(month);
    setTrips(null);
    api.trips({ kind: "personal", user: user.trim(), date_from, date_to })
      .then((list) => setTrips(list.filter((t) => t.user_name === user.trim())))
      .catch(() => setTrips([]));
  }, [user, month]);

  const done = (trips || []).filter((t) => t.status === "done");
  const sum = (f) => done.reduce((a, t) => a + (f(t) || 0), 0);
  const download = async () => {
    setError(""); setBusy(true);
    const { date_from, date_to } = monthRange(month);
    try {
      await api.downloadExcel(api.exportPersonal({ user: user.trim(), dept, rate, date_from, date_to }),
        `개인경비_${user.trim()}_${month}.xlsx`);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <QuickBooking />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginTop: 24 }}>
        <h1>내 개인차량 기록</h1>
        <div className="record-actions">
          <Link className="btn btn-s" to="/m">휴대폰 화면으로 기록</Link>
          <button className="btn btn-p" disabled={busy || !done.length} onClick={download}>{busy ? "만드는 중…" : `${month.slice(5)}월 경비 정산서 엑셀`}</button>
        </div>
      </div>

      <section className="glass" style={{ marginTop: 24 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
          <label className="field" style={{ width: 240 }}>이름
            <input className="inp" list="me-people" value={user} autoComplete="off" placeholder={people.source === "erp" ? "이름 입력 후 선택" : "이름 직접 입력"}
              onChange={(e) => { setUser(e.target.value); const p = people.users.find((x) => x.name === e.target.value); setDept(p ? p.dept : ""); }} />
            <datalist id="me-people">{people.users.map((p) => <option key={p.name + p.dept} value={p.name}>{p.dept}</option>)}</datalist>
          </label>
          <label className="field" style={{ width: 180 }}>정산 월<input className="inp" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
          <span className={`badge ${people.source === "erp" ? "info" : "neu"}`} style={{ marginBottom: 8 }}>{people.source === "erp" ? `ERP 조직도 · ${dept || "부서 선택 전"}` : "조직도 연결 전 · 임시 데이터"}</span>
        </div>

        {done.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 32, marginTop: 24 }}>
            {[["운행", `${done.length}건`], ["거리", `${fmt(sum((t) => Math.max(t.distance || 0, 0)))} km`], ["유류비", `${fmt(sum((t) => t.fuel_cost))}원`], ["청구 합계", `${fmt(sum(won))}원`]].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 14, color: "var(--text-muted)" }}>{k}</div><div style={{ fontSize: 30, lineHeight: "36px", fontWeight: 600, color: "var(--text-title)" }}>{v}</div></div>
            ))}
          </div>
        )}
        {error && <p role="alert" className="bad" style={{ padding: "12px 14px", borderRadius: 12, marginTop: 16 }}>{error}</p>}

        <div className="table-box" style={{ marginTop: 20 }}>
          <table className="t">
            <thead><tr><th className="num">날짜</th><th>계정 · 외근/출장</th><th>업체명</th><th>출발지 → 도착지</th><th className="num">거리(km)</th>
              <th className="num">유류비</th><th className="num">통행 · 주차</th><th className="num">일비 · 휴일 · 기타</th><th className="num">합계</th><th>촬영 시각</th><th>상태</th></tr></thead>
            <tbody>{(trips || []).map((t) => (
              <tr key={t.id}>
                <td className="num">{t.start_at?.slice(5, 10).replace("-", ".")}</td>
                <td>{[t.account, t.trip_type?.replace(/\s+/g, "")].filter(Boolean).join(" · ") || "–"}</td>
                <td>{t.company || "–"}</td>
                <td>{[t.origin, t.via, t.destination].filter(Boolean).join(" → ") || "–"}</td>
                <td className="num">{fmt(t.distance)}</td>
                <td className="num">{fmt(t.fuel_cost)}{t.fuel_manual != null && <span className="badge neu" style={{ marginLeft: 6 }}>직접</span>}</td>
                <td className="num">{fmt((t.toll || 0) + (t.parking || 0))}</td>
                <td className="num">{fmt((t.daily_allowance || 0) + (t.holiday_pay || 0) + (t.other_cost || 0))}</td>
                <td className="num"><b>{fmt(won(t))}</b></td>
                <td>{t.photo_taken_at && t.end_photo_taken_at ? <span className="badge ok">확인</span> : <span className="badge warn" title="사진에 촬영 정보(EXIF)가 없어요">미확인</span>}</td>
                <td>{t.status === "driving" ? <span className="badge info">운행 중</span> : t.warnings?.some((w) => w.level === "bad")
                  ? <span className="badge bad" title={t.warnings.map((w) => w.message).join("\n")}>이상</span>
                  : t.confirmed ? <span className="badge ok">관리자 확인</span> : <span className="badge neu">확인 대기</span>}</td>
              </tr>
            ))}</tbody>
          </table>
          {trips === null && <p className="empty">불러오는 중…</p>}
          {trips?.length === 0 && <p className="empty">{user.trim() ? `${month.slice(5)}월 개인차량 기록이 없습니다` : "이름을 고르면 기록이 보여요"}</p>}
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 14, color: "var(--text-muted)" }}>유류비 = 거리 × {rate}원/km (직접 입력한 건은 그 금액). 엑셀은 회사 양식 그대로 채워져요.</p>
      </section>
    </>
  );
}

import Notices from "../components/Notices.jsx";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Link } from "react-router-dom";
import { CarIcon, CompanyLogo } from "../components/Layout.jsx";

function StatusPanel({ title, counts }) {
  return (
    <section className="glass home-panel">
      <h2>{title}</h2>
      {counts ? (
        <dl className="home-counts">
          {Object.entries(counts).map(([label, count]) => (
            <div key={label}><dt>{label}</dt><dd>{count.toLocaleString("ko-KR")}건</dd></div>
          ))}
        </dl>
      ) : <span className="home-message">{counts === null ? "조회 중…" : "현황을 불러오지 못했습니다"}</span>}
    </section>
  );
}

const midnight = (date) => date.toLocaleDateString("sv-SE") + "T00:00:00";

export default function Home() {
  const [trips, setTrips] = useState(null);
  const [reservations, setReservations] = useState(null);

  useEffect(() => {
    let version = 0;
    function refresh() {
      const request = ++version;
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(now.getDate() + 1);
      const range = { date_from: midnight(now), date_to: midnight(tomorrow) };

      const tripRequest = api.trips(range);
      const bookingRequest = api.reservations(range);

      tripRequest.then((rows) => {
        if (request !== version) return;
        setTrips({
          "출발": rows.length,
          "운행 중": rows.filter(t => t.status === "driving").length,
          "완료": rows.filter(t => t.status === "done").length,
        });
      }).catch(() => { if (request === version) setTrips(false); });

      bookingRequest.then((rows) => {
        if (request !== version) return;
        setReservations({
          "전체": rows.length,
          "진행 중": rows.filter(r => new Date(r.start_at) <= now && now < new Date(r.end_at)).length,
          "예정": rows.filter(r => new Date(r.start_at) > now).length,
        });
      }).catch(() => { if (request === version) setReservations(false); });
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      version++;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return (
    <>
      <header className="page home-brand">
        <CompanyLogo />
        <div className="home-title"><CarIcon /><h1>차량 운행일지</h1></div>
      </header>
      <main className="page home-page">
        <Notices />
        <div className="home-grid">
          <section className="glass home-panel">
            <h2>일반 사원</h2>
            <div className="home-actions">
              <Link className="btn btn-p" to="/me">내 운행 기록</Link>
              <Link className="btn btn-s" to="/me/reservations">법인차량 예약</Link>
            </div>
            <Link className="btn btn-s" to="/m">모바일 운행 기록</Link>
          </section>
          <section className="glass home-panel">
            <h2>관리자</h2>
            <div className="home-actions">
              <Link className="btn btn-p" to="/admin">운행 기록 검토</Link>
              <Link className="btn btn-s" to="/admin/vehicles">차량 관리</Link>
            </div>
          </section>
        </div>
        <div className="home-grid">
          <StatusPanel title="오늘의 운행 현황" counts={trips} />
          <StatusPanel title="오늘의 예약 현황" counts={reservations} />
        </div>
      </main>
    </>
  );
}

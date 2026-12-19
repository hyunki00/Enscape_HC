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

function QuickBooking({ data }) {
  return (
    <section className="glass home-panel quick-booking">
      <h2>오늘의 법인차량 빠른 예약</h2>
      {!data ? <span className="home-message">{data === null ? "조회 중…" : "차량 현황을 불러오지 못했습니다"}</span> :
        data.cars.map(car => {
          if (car.repairing) return (
            <div key={car.id} className="booking-row booking-summary repair-muted">
              <h3>{car.plate} · {car.model}</h3><span className="badge neu">수리중</span>
            </div>
          );
          const driving = data.trips.some(t => t.vehicle_id === car.id && t.status === "driving");
          const bookings = data.bookings.filter(r => r.vehicle_id === car.id);
          const slots = [];
          for (let hour = 7; hour < 21; hour++) {
            const start = new Date(data.now);
            start.setHours(hour, 0, 0, 0);
            const end = new Date(start.getTime() + 3600000);
            if (start < data.now || bookings.some(r => new Date(r.start_at) < end && new Date(r.end_at) > start)) continue;
            slots.push(hour);
          }
          return (
            <div key={car.id} className="booking-row">
              <div className="booking-summary">
                <h3>{car.plate} · {car.model}</h3>
                <span className={driving ? "badge info" : "badge neu"}>{driving ? "오늘 운행 중" : "오늘 진행 중인 운행 없음"}</span>
              </div>
              <div className="booking-times">
                {slots.slice(0, 3).map(hour => (
                  <Link key={hour} className="btn btn-s" state={{ vehicle: car.id, hour, date: data.date }} to="/me/reservations">
                    {String(hour).padStart(2, "0")}:00–{String(hour + 1).padStart(2, "0")}:00
                  </Link>
                ))}
                {!slots.length && <span className="home-message">남은 1시간 예약 구간이 없습니다</span>}
                <Link className="btn btn-s" to="/me/reservations">전체 시간표</Link>
              </div>
            </div>
          );
        })}
      {data?.cars?.length === 0 && <span className="empty">등록된 법인차량이 없습니다</span>}
    </section>
  );
}

export default function Home() {
  const [availability, setAvailability] = useState(null);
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
      Promise.all([api.vehicles("corporate"), tripRequest, bookingRequest])
        .then(([cars, trips, bookings]) => {
          if (request === version) setAvailability({ cars, trips, bookings, now, date: range.date_from.slice(0, 10) });
        })
        .catch(() => { if (request === version) setAvailability(false); });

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
        <QuickBooking data={availability} />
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

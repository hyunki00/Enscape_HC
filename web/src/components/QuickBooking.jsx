import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";

const midnight = (date) => date.toLocaleDateString("sv-SE") + "T00:00:00";

export default function QuickBooking() {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const pageSize = 4;
  useEffect(() => {
    let version = 0;
    function refresh() {
      const request = ++version;
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(now.getDate() + 1);
      const range = { date_from: midnight(now), date_to: midnight(tomorrow) };
      Promise.all([api.vehicles("corporate"), api.trips(range), api.reservations(range)])
        .then(([cars, trips, bookings]) => {
          if (request !== version) return;
          setData({ cars, trips, bookings, now, date: range.date_from.slice(0, 10) });
          setPage(p => Math.min(p, Math.max(0, Math.ceil(cars.length / pageSize) - 1)));
        })
        .catch(() => { if (request === version) setData(false); });
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { version++; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const pages = Math.ceil((data?.cars?.length || 0) / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  return (
    <section className="glass home-panel quick-booking" style={{ width: "100%", marginTop: 24 }}>
      <h2>오늘의 법인차량 빠른 예약</h2>
      {!data ? <span className="home-message">{data === null ? "조회 중…" : "차량 현황을 불러오지 못했습니다"}</span> :
        data.cars.slice(current * pageSize, (current + 1) * pageSize).map(car => {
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
      {pages > 0 && <div aria-label="빠른 예약 페이지" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", alignItems: "center", gap: 12, borderTop: "1px solid var(--blue-200)", paddingTop: 12 }}>
        <span className="home-message" aria-live="polite">{current * pageSize + 1}–{Math.min((current + 1) * pageSize, data.cars.length)} / 전체 {data.cars.length}대</span>
        <div className="record-actions">
          <button type="button" className="btn btn-s" disabled={current === 0} onClick={() => setPage(current - 1)}>이전</button>
          {Array.from({ length: pages }, (_, i) => <button type="button" key={i} className={i === current ? "btn btn-p" : "btn btn-s"} aria-current={i === current ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button>)}
          <button type="button" className="btn btn-s" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>다음</button>
        </div>
      </div>}
    </section>
  );
}


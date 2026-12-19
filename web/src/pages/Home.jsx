import { Link } from "react-router-dom";
import { CarIcon } from "../components/Layout.jsx";

export default function Home() {
  return (
    <main className="page" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 40 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><CarIcon size={32} /><h1>차량 운행일지</h1></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 24, width: "100%", maxWidth: 880 }}>
        <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <h2 style={{ fontSize: 24, lineHeight: "32px" }}>일반 사원</h2>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link className="btn btn-p" to="/me" style={{ flex: 1 }}>내 운행 기록</Link>
            <Link className="btn btn-s" to="/me/reservations" style={{ flex: 1 }}>법인차량 예약</Link>
          </div>
          <Link className="btn btn-s" to="/m">휴대폰 화면으로 운행 기록하기</Link>
        </section>
        <section className="glass" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <h2 style={{ fontSize: 24, lineHeight: "32px" }}>관리자</h2>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link className="btn btn-p" to="/admin" style={{ flex: 1 }}>운행 기록 검토</Link>
            <Link className="btn btn-s" to="/admin/vehicles" style={{ flex: 1 }}>차량 관리</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

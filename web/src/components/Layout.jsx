import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { api } from "../api.js";

const MENUS = {
  admin: [["/admin", "운행 기록", true], ["/admin/vehicles", "차량 목록"], ["/admin/reservations", "예약 관리"]],
  employee: [["/me", "내 운행 기록", true], ["/me/reservations", "법인차량 예약"]],
};

export const CarIcon = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#003B90" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17h14M6 17l1.5-6.5A2 2 0 0 1 9.4 9h5.2a2 2 0 0 1 1.9 1.5L18 17" /><circle cx="8" cy="17" r="2" /><circle cx="16" cy="17" r="2" />
  </svg>
);

export default function Layout({ role }) {
  const [ai, setAi] = useState(null);
  useEffect(() => { api.health().then((h) => setAi(h.ai)).catch(() => setAi(false)); }, []);
  return (
    <>
      <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px 32px", padding: "16px 32px", maxWidth: 1800, margin: "0 auto" }}>
        <Link to="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          <CarIcon /><span style={{ fontSize: 18, fontWeight: 700, color: "var(--text-title)" }}>차량 운행일지</span>
        </Link>
        <nav className="nav" aria-label="메뉴" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {MENUS[role].map(([to, label, end]) => <NavLink key={to} to={to} end={end}>{label}</NavLink>)}
        </nav>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12, fontSize: 14 }}>
          {/* 발표 때 어떤 AI로 돌고 있는지 보이게 */}
          {ai === false && <span className="badge bad">서버 연결 안 됨</span>}
          {ai && <span className="badge neu" title={ai.base_url}>AI · {ai.model}</span>}
          <span className={`badge ${role === "admin" ? "info" : "neu"}`}>{role === "admin" ? "관리자" : "일반 사원"}</span>
          <Link to="/" style={{ color: "var(--text-muted)" }}>화면 전환</Link>
        </div>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}

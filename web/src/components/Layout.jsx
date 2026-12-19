import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useMatches } from "react-router-dom";
import { api } from "../api.js";

const MENUS = {
  admin: [["/admin", "운행 기록", true], ["/admin/vehicles", "차량 목록"], ["/admin/reservations", "예약 관리"], ["/admin/notices", "공지사항"]],
  employee: [["/me", "내 운행 기록", true], ["/me/reservations", "법인차량 예약"]],
};

function usePageTitle() {
  return useMatches().at(-1).handle?.title ?? "차량 운행일지";
}

export function CompanyLogo() {
  const title = usePageTitle();
  useEffect(() => { document.title = title; }, [title]);
  return <Link className="company-logo" to="/" aria-label="회사 로고, 홈으로 이동">회사 로고</Link>;
}

export const CarIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17h14M6 17l1.5-6.5A2 2 0 0 1 9.4 9h5.2a2 2 0 0 1 1.9 1.5L18 17" /><circle cx="8" cy="17" r="2" /><circle cx="16" cy="17" r="2" />
  </svg>
);

export default function Layout({ role }) {
  const title = usePageTitle();
  const [ai, setAi] = useState(null);
  useEffect(() => { api.health().then((h) => setAi(h.ai)).catch(() => setAi(false)); }, []);
  return (
    <>
      <header className="page app-header">
        <CompanyLogo />
        <Link to="/" className="app-brand">
          <CarIcon /><span>{title}</span>
        </Link>
        <nav className="nav app-nav" aria-label="메뉴">
          {MENUS[role].map(([to, label, end]) => <NavLink key={to} to={to} end={end}>{label}</NavLink>)}
        </nav>
        <div className="app-header-tools">
          {/* 발표 때 어떤 AI로 돌고 있는지 보이게 */}
          {ai === false && <span className="badge bad">서버 연결 안 됨</span>}
          {ai && <span className="badge neu" title={ai.base_url}>AI · {ai.model}</span>}
          <span className="badge neu">{role === "admin" ? "관리자" : "일반 사원"}</span>
          <Link to="/">화면 전환</Link>
        </div>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}

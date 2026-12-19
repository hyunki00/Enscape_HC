import Notices, { NoticePage } from "./components/Notices.jsx";
import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./styles.css";
import Layout from "./components/Layout.jsx";
import Home from "./pages/Home.jsx";
import Records from "./pages/admin/Records.jsx";
import RecordDetail from "./pages/admin/RecordDetail.jsx";
import Vehicles from "./pages/admin/Vehicles.jsx";
import Reservations from "./pages/Reservations.jsx";
import MyRecords from "./pages/employee/MyRecords.jsx";
import MobileTrip from "./pages/mobile/MobileTrip.jsx";

// 웹: /admin/… (관리자), /me/… (일반 사원)   모바일: /m (휴대폰 브라우저로 접속)
const router = createBrowserRouter([
  { path: "/", handle: { title: "차량 운행일지" }, element: <Home /> },
  { path: "/notices", handle: { title: "공지사항" }, element: <NoticePage /> },
  { path: "/m", handle: { title: "운행 기록" }, element: <MobileTrip /> },
  { path: "/admin", element: <Layout role="admin" />, children: [
    { index: true, handle: { title: "관리자" }, element: <Records /> },
    { path: "trips/:id", handle: { title: "운행 상세" }, element: <RecordDetail /> },
    { path: "notices", handle: { title: "공지사항" }, element: <Notices admin /> },
    { path: "vehicles", handle: { title: "차량 관리" }, element: <Vehicles /> },
    { path: "reservations", handle: { title: "예약 관리" }, element: <Reservations admin /> },
  ] },
  { path: "/me", element: <Layout role="employee" />, children: [
    { index: true, handle: { title: "내 운행 기록" }, element: <MyRecords /> },
    { path: "reservations", handle: { title: "예약" }, element: <Reservations /> },
  ] },
]);

ReactDOM.createRoot(document.getElementById("root")).render(<RouterProvider router={router} />);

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
  { path: "/", element: <Home /> },
  { path: "/m", element: <MobileTrip /> },
  { path: "/admin", element: <Layout role="admin" />, children: [
    { index: true, element: <Records /> },
    { path: "trips/:id", element: <RecordDetail /> },
    { path: "vehicles", element: <Vehicles /> },
    { path: "reservations", element: <Reservations admin /> },
  ] },
  { path: "/me", element: <Layout role="employee" />, children: [
    { index: true, element: <MyRecords /> },
    { path: "reservations", element: <Reservations /> },
  ] },
]);

ReactDOM.createRoot(document.getElementById("root")).render(<RouterProvider router={router} />);

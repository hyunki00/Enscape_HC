// 서버 호출은 전부 여기. 개발 중엔 vite가 /api를 localhost:8000으로 넘겨 준다.
const BASE = import.meta.env.VITE_API_URL || "";

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, opts);
  const body = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const d = body?.detail;
    const err = new Error(typeof d === "string" ? d : d?.message || `요청 실패 (${res.status})`);
    err.status = res.status; err.detail = d;
    throw err;
  }
  return body;
}
const json = (method, data) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
const qs = (p = {}) => { const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v != null && v !== "")).toString(); return s ? `?${s}` : ""; };

export const api = {
  notices: () => req("/api/notices"),
  saveNotice: (id, body) => id
    ? req(`/api/notices/${id}`, json("PUT", body))
    : req("/api/notices", json("POST", body)),
  deleteNotice: (id) => req(`/api/notices/${id}`, { method: "DELETE" }),
  health: () => req("/api/health"),

  // ── 차량 [우정] ──
  vehicles: (kind) => req(`/api/vehicles${qs({ kind })}`),
  vehicleModels: () => req("/api/vehicles/models"),
  setRepair: (id, repairing) => req(`/api/vehicles/${id}/repair?repairing=${repairing}`, { method: "PUT" }),
  createVehicle: (v) => req("/api/vehicles", json("POST", v)),
  updateVehicle: (id, v) => req(`/api/vehicles/${id}`, json("PUT", v)),
  deleteVehicle: (id) => req(`/api/vehicles/${id}`, { method: "DELETE" }),

  // ── 조직도 · 프로젝트 · 선택 목록 · ERP [A] (ERP 연결이 안 되면 임시 데이터) ──
  orgUsers: (q) => req(`/api/org/users${qs({ q })}`),        // → {source: "erp"|"temp", total, users: [{name, dept}]}
  projects: (q) => req(`/api/projects${qs({ q })}`),         // → {source, projects: [{code, name}]} (ERP는 2자 이상)
  lists: () => req("/api/lists"),                            // → {accounts, sub_accounts, accounts_source, trip_types, companies}
  erpStatus: () => req("/api/erp/status"),
  erpImportVehicles: () => req("/api/erp/vehicles/import", { method: "POST" }),
  demoSeed: () => req("/api/demo/seed", { method: "POST" }),     // 시연 데이터 넣기 (사진 없음, 적요 '[시연]')
  demoClear: () => req("/api/demo/clear", { method: "POST" }),

  // ── 예약 [A] ──
  reservations: (p) => req(`/api/reservations${qs(p)}`),
  createReservation: (r) => req("/api/reservations", json("POST", r)),
  updateReservation: (id, r) => req(`/api/reservations/${id}`, json("PUT", r)),
  cancelReservation: (id) => req(`/api/reservations/${id}`, { method: "DELETE" }),

  // ── 운행 기록 [A, 목록 · 상세 · 수정 · 확인은 우정도 사용] ──
  trips: (p) => req(`/api/trips${qs(p)}`),
  trip: (id) => req(`/api/trips/${id}`),
  startTrip: (fields, photo) => {
    const f = new FormData();
    Object.entries(fields).forEach(([k, v]) => v != null && f.append(k, v));
    f.append("photo", photo);
    return req("/api/trips/start", { method: "POST", body: f });
  },
  endTrip: (id, photo) => { const f = new FormData(); f.append("photo", photo); return req(`/api/trips/${id}/end`, { method: "POST", body: f }); },
  patchTrip: (id, p) => req(`/api/trips/${id}`, json("PATCH", p)),
  confirmTrip: (id, ok = true) => req(`/api/trips/${id}/confirm${qs({ confirmed: ok })}`, { method: "POST" }),

  // ── 사진 · 엑셀 [우정] ──
  photoUrl: (name) => (name ? `${BASE}/api/photos/${name}` : null),
  exportCorporate: (p) => `${BASE}/api/export/corporate${qs(p)}`,
  exportPersonal: (p) => `${BASE}/api/export/personal${qs(p)}`,
  // 관리자 다운로드: JSON 오류를 화면에 표시하고 성공한 XLSX만 저장.
  downloadExcel: async (url, fallbackName) => {
    const res = await fetch(url);
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(typeof error.detail === "string" ? error.detail : `엑셀 다운로드 실패 (${res.status})`);
    }
    const header = res.headers.get("Content-Disposition") || "";
    const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    let name = fallbackName;
    if (encoded) { try { name = decodeURIComponent(encoded); } catch {} }
    const objectUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = objectUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },
};

// 경고 등급 → 배지 클래스 (서버 rules.py의 level과 같음)
export const levelClass = { bad: "bad", warn: "warn", info: "info" };
export const fmt = (n) => (n == null ? "–" : Number(n).toLocaleString("ko-KR"));
export const dt = (s) => (s ? new Date(s).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "–");

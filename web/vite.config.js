import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api 요청은 백엔드(8000)로 넘김 → 휴대폰에서 PC IP:5173으로 접속해도 그대로 동작
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:8000" } },
});

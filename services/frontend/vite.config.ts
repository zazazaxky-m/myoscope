import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// In development the API and presigned audio go through the gateway of a running stack
// (make up), so the browser sees one origin, exactly like production.
const gateway = process.env.MYOSCOPE_GATEWAY ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: gateway, changeOrigin: false },
      "/myoscope-audio": { target: gateway, changeOrigin: false },
    },
  },
  build: {
    sourcemap: false,
    // No inline scripts or styles: the gateway's CSP allows only same-origin files.
    assetsInlineLimit: 0,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
  },
});

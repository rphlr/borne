import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Local dev against a running `pnpm server`
    proxy: {
      "/api": "http://localhost:17777",
    },
  },
  build: {
    // Everything must be self-contained: the phone has no Internet access.
    assetsInlineLimit: 0,
  },
});

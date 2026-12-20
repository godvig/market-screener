import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The demo is hosted at https://screener.godvig.com/
  base: "/",
  server: {
    port: 5173,
    // 127.0.0.1, not localhost: localhost may resolve to ::1, where the API doesn't listen.
    proxy: { "/api": `http://127.0.0.1:${process.env.PORT ?? 8787}` },
  },
});

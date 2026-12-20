import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * The hosted demo stays a plain web page, as before: the tags that make the app
 * installable on a phone's home screen are for your own server only (docs/phone.md).
 */
const demoWithoutInstall = (): Plugin => ({
  name: "demo-without-install",
  transformIndexHtml: (html) =>
    process.env.VITE_DEMO ? html.replace(/^\s*<(link rel="(manifest|apple-touch-icon)"|meta name="apple-mobile-web-app-title")[^>]*>\n/gm, "") : html,
});

export default defineConfig({
  plugins: [react(), demoWithoutInstall()],
  // The demo is hosted at https://screener.godvig.com/
  base: "/",
  server: {
    port: 5173,
    // 127.0.0.1, not localhost: localhost may resolve to ::1, where the API doesn't listen.
    proxy: { "/api": `http://127.0.0.1:${process.env.PORT ?? 8787}` },
  },
});

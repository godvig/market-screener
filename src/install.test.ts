// The files that make the app installable on a phone's home screen.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pub = (f: string) => `public/${f}`;
/** Width and height from a PNG's IHDR chunk. */
const pngSize = (file: string) => {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe("the web app manifest", () => {
  const manifest = JSON.parse(readFileSync(pub("manifest.webmanifest"), "utf8"));

  it("has what Chrome needs to offer an install", () => {
    expect(manifest).toMatchObject({ name: "Market Screener", short_name: "Screener", start_url: "/", scope: "/", display: "standalone" });
    expect(manifest.prefer_related_applications).toBeUndefined();
  });

  it("uses the light theme's background colour", () => {
    const bg = /--bg:\s*(#[0-9a-f]{6})/.exec(readFileSync("src/styles.css", "utf8"))![1];
    expect(manifest.background_color).toBe(bg);
    expect(manifest.theme_color).toBe(bg);
  });

  it("points at icons that exist, at the sizes it claims, one of them maskable", () => {
    for (const icon of manifest.icons as { src: string; sizes: string; purpose: string }[]) {
      const [w, h] = pngSize(pub(icon.src.slice(1)));
      expect(`${w}x${h}`).toBe(icon.sizes);
    }
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBe(true);
    expect(pngSize(pub("apple-touch-icon.png"))).toEqual([180, 180]);
  });
});

describe("index.html", () => {
  const html = readFileSync("index.html", "utf8");
  it("links the manifest and the Apple touch icon, and lets the page run edge to edge", () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
    expect(html).toContain("viewport-fit=cover");
  });
});

describe("the service worker", () => {
  const sw = readFileSync(pub("sw.js"), "utf8");
  it("passes every request through and caches nothing", () => {
    expect(sw).toContain("event.respondWith(fetch(event.request))");
    expect(sw).not.toMatch(/caches\.|cache\.put|CacheStorage/);
  });
});

describe("the systemd example", () => {
  const unit = readFileSync("docs/market-screener.service.example", "utf8");
  it("runs the server on one fixed port, on this computer only, from the home folder", () => {
    expect(unit).toContain("Environment=PORT=8787");
    expect(unit).toContain("Environment=HOST=127.0.0.1");
    expect(unit).toMatch(/^ExecStart=.*tsx\/dist\/cli\.mjs server\/index\.ts$/m);
    expect(unit).toMatch(/^WorkingDirectory=%h\//m);
    expect(existsSync("docs/phone.md")).toBe(true);
  });
});

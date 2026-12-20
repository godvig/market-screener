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

/**
 * Runs public/sw.js against a fake service-worker global: a Map for the cache
 * storage and a fetch that answers as the test says. Returns the handlers it registered.
 */
function loadServiceWorker() {
  const handlers: Record<string, (e: unknown) => void> = {};
  const storage = new Map<string, Map<string, Response>>([["market-screener-offline-v0", new Map()], ["something-else", new Map()]]);
  const open = async (name: string) => {
    if (!storage.has(name)) storage.set(name, new Map());
    const c = storage.get(name)!;
    return {
      add: async (req: Request) => void c.set(new URL(req.url, "https://x").pathname, new Response(`<h1>offline</h1>`)),
      match: async (url: string) => c.get(url)?.clone(),
    };
  };
  const caches = { open, keys: async () => [...storage.keys()], delete: async (k: string) => storage.delete(k) };
  const fetched: string[] = [];
  let answer: (url: string) => Promise<Response> = async () => new Response("app");
  const self = { addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  new Function("self", "caches", "fetch", "Request", readFileSync(pub("sw.js"), "utf8"))(
    self,
    caches,
    (req: Request) => (fetched.push(req.url), answer(req.url)),
    class extends Request {
      constructor(url: string, init?: RequestInit) {
        super(new URL(url, "https://x"), init);
      }
    },
  );
  const lifecycle = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  /** A request as the page makes it; undefined when the worker leaves it to the network. */
  const request = async (url: string, mode: RequestMode) => {
    let res: Promise<Response> | undefined;
    handlers.fetch({ request: { url, mode }, respondWith: (r: Promise<Response>) => (res = r) });
    return res && (await res);
  };
  return { handlers, storage, fetched, lifecycle, request, answerWith: (fn: typeof answer) => (answer = fn) };
}

describe("the service worker", () => {
  it("caches only the offline page, in a versioned cache, and drops every other cache", async () => {
    const sw = loadServiceWorker();
    await sw.lifecycle("install");
    await sw.lifecycle("activate");
    expect([...sw.storage.keys()]).toEqual(["market-screener-offline-v1"]);
    expect([...sw.storage.get("market-screener-offline-v1")!.keys()]).toEqual(["/offline.html"]);
  });

  it("never stores a response: no app files, nothing under /api", () => {
    const src = readFileSync(pub("sw.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""); // code only
    expect(src).not.toMatch(/\.put\(|addAll|\/api|\/assets|\.js["']/);
    expect(src.match(/cache\.add\(/g)).toHaveLength(1);
  });

  it("leaves everything but page loads to the network, untouched", async () => {
    const sw = loadServiceWorker();
    await sw.lifecycle("install");
    sw.answerWith(async () => new Response("", { status: 502 }));
    for (const url of ["/api/health", "/api/store", "/assets/index.js", "/manifest.webmanifest"]) {
      expect(await sw.request(url, "cors")).toBeUndefined();
    }
    expect(sw.fetched).toEqual([]);
  });

  it("loads pages from the network when it answers", async () => {
    const sw = loadServiceWorker();
    await sw.lifecycle("install");
    const res = await sw.request("/?list=a", "navigate");
    expect(await res!.text()).toBe("app");
    for (const status of [404, 500]) {
      sw.answerWith(async () => new Response("server's own answer", { status }));
      expect((await sw.request("/", "navigate"))!.status).toBe(status);
    }
  });

  it("shows the offline page when a page load fails or the proxy says the server is down", async () => {
    const sw = loadServiceWorker();
    await sw.lifecycle("install");
    sw.answerWith(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await (await sw.request("/", "navigate"))!.text()).toBe("<h1>offline</h1>");
    for (const status of [502, 503, 504]) {
      sw.answerWith(async () => new Response("", { status }));
      expect(await (await sw.request("/", "navigate"))!.text()).toBe("<h1>offline</h1>");
    }
  });
});

describe("the offline page", () => {
  const html = readFileSync(pub("offline.html"), "utf8");
  const css = readFileSync("src/styles.css", "utf8");
  const token = (name: string, block: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{3,6})`).exec(block)![1];

  it("says what is wrong and offers Retry", () => {
    expect(html).toContain("<h1>Can't reach your Market Screener</h1>");
    expect(html).toMatch(/asleep or off.*Tailscale/);
    expect(html).toContain('onclick="location.reload()">Retry</button>');
  });

  it("needs no other file", () => {
    expect(html).not.toMatch(/<link\b|\bsrc=|url\(|@import|https?:\/\//);
  });

  it("uses the app's light and dark colours", () => {
    const light = css.slice(0, css.indexOf(":root[data-theme=\"dark\"]"));
    const dark = css.slice(css.indexOf(":root[data-theme=\"dark\"]"));
    const pageDark = html.slice(html.indexOf(':root[data-theme="dark"]'));
    for (const name of ["bg", "text", "accent", "accent-ink"]) {
      expect(token(name, html)).toBe(token(name, light));
      expect(token(name, pageDark)).toBe(token(name, dark));
    }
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

// The real server, started on a spare port with mock data and a throw-away
// data folder: where it listens, the revision check over HTTP, and that a
// busy port makes it fail instead of moving.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

function start(port: number, dataDir: string) {
  const child = spawn(process.execPath, [path.resolve("node_modules/tsx/dist/cli.mjs"), "server/index.ts"], {
    env: { ...process.env, PORT: String(port), HOST: "", PROVIDER: "mock", DATA_DIR: dataDir, CACHE_DIR: path.join(dataDir, "cache") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout!.on("data", (d) => (output += d));
  child.stderr!.on("data", (d) => (output += d));
  const ready = new Promise<string>((resolve, reject) => {
    child.stdout!.on("data", () => output.includes("Market Screener on") && resolve(output));
    child.on("exit", (code) => reject(Object.assign(new Error(`exited ${code}: ${output}`), { code })));
  });
  return { child, ready, output: () => output };
}

const reaches = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const s = net.connect({ host, port, timeout: 1000 });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
    s.once("timeout", () => (s.destroy(), resolve(false)));
  });

describe("the server", () => {
  let port: number;
  let dataDir: string;
  let server: ChildProcess;
  let log: string;
  const url = (p: string) => `http://127.0.0.1:${port}${p}`;
  const put = (body: unknown, ifMatch?: string) =>
    fetch(url("/api/store"), {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(ifMatch ? { "If-Match": ifMatch } : {}) },
      body: JSON.stringify(body),
    });
  const lists = (...names: string[]) => ({ version: 2, groups: [], lists: names.map((n) => ({ id: n, name: n, symbols: ["AAA"] })) });

  beforeAll(async () => {
    port = await freePort();
    dataDir = await mkdtemp(path.join(os.tmpdir(), "ms-http-"));
    const s = start(port, dataDir);
    server = s.child;
    log = await s.ready;
  }, 30_000);
  afterAll(async () => {
    server?.kill();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("listens on 127.0.0.1 by default and says so", async () => {
    expect(log).toContain(`Market Screener on http://127.0.0.1:${port}`);
    expect(await reaches("127.0.0.1", port)).toBe(true);
    // Not on this machine's network addresses.
    const external = Object.values(os.networkInterfaces())
      .flat()
      .filter((a) => a && !a.internal && a.family === "IPv4");
    for (const a of external) expect(await reaches(a!.address, port)).toBe(false);
  });

  it("hands out the revision as an ETag and refuses saves without it or based on an older one", async () => {
    const first = await fetch(url("/api/store"));
    expect(first.headers.get("ETag")).toBe('"0"');
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(await first.json()).toBeNull();

    expect((await put(lists("A"))).status).toBe(428);

    const saved = await put(lists("A"), '"0"');
    expect(saved.status).toBe(200);
    expect(saved.headers.get("ETag")).toBe('"1"');

    const late = await put(lists("B"), '"0"');
    expect(late.status).toBe(409);
    expect(late.headers.get("ETag")).toBe('"1"');
    expect((await late.json()).lists[0].name).toBe("A");

    const again = await fetch(url("/api/store"));
    expect(again.headers.get("ETag")).toBe('"1"');
    expect((await again.json()).lists[0].name).toBe("A");
  });

  it("keeps a company it has no quote for when there are imported key figures", async () => {
    const at = new Date().toISOString().slice(0, 10);
    const rev = (await fetch(url("/api/store"))).headers.get("ETag")!;
    // The mock provider has no quote for tickers ending in .XX.
    const imported = { "GONE.XX": { pe: { v: 11.5, src: "import: made-up.csv", at } } };
    expect((await put({ ...lists("A"), imported }, rev)).status).toBe(200);

    const [gone, bad, fine] = await (await fetch(url("/api/watchlist?symbols=GONE.XX,BAD.XX,AAPL"))).json();
    expect(gone.error).toBeUndefined();
    expect(gone.quote).toMatchObject({ symbol: "GONE.XX", price: null });
    expect(gone.fundamentals.pe).toBe(11.5);
    expect(gone.sources.pe).toContain("import: made-up.csv");
    expect(bad.error).toContain("No quote for BAD.XX");
    expect(bad.fundamentals).toEqual({});
    expect(fine.quote.price).toBeGreaterThan(0);
  });

  it("copies the lists first when a restore asks for it, however recent the last copy is", async () => {
    const folder = path.join(dataDir, "backups");
    const save = async (name: string, query = "") => {
      const rev = (await fetch(url("/api/store"))).headers.get("ETag")!;
      return fetch(url(`/api/store${query}`), { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": rev }, body: JSON.stringify(lists(name)) });
    };
    await save("Before");
    await save("Just edited");
    const before = await readdir(folder);
    expect((await save("Restored", "?backup=now")).status).toBe(200);
    const added = (await readdir(folder)).filter((n) => !before.includes(n));
    expect(added).toHaveLength(1);
    expect(JSON.parse(await readFile(path.join(folder, added[0]), "utf8")).lists[0].name).toBe("Just edited");
  });

  it("fails on a busy port instead of moving to another", async () => {
    const second = start(port, dataDir);
    const err = (await second.ready.then(
      () => null,
      (e) => e,
    )) as (Error & { code: number }) | null;
    expect(err?.code).toBe(1);
    expect(second.output()).toContain(`Could not listen on 127.0.0.1:${port}`);
  }, 30_000);
});

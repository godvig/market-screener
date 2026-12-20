// Market Screener's service worker. The demo build doesn't register it.
//
// It caches one thing: offline.html, the page shown when the app itself can't
// be loaded (the computer is asleep or off, the server isn't running and
// Tailscale Serve answers 502, or this device isn't on Tailscale). Without it
// the phone shows the browser's own error page, or a blank one.
//
// Nothing else is ever cached, not the app's files and not /api: prices, scores
// and lists always come from the network, so they are never stale without
// saying so. Requests other than page loads aren't touched at all.
const CACHE = "market-screener-offline-v1";
const OFFLINE_URL = "/offline.html";
/** What Tailscale Serve (or another proxy) answers when the server behind it is down. */
const UNREACHABLE = [502, 503, 504];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

// Drop every other cache, including older versions of this one.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const offlinePage = () => caches.open(CACHE).then((cache) => cache.match(OFFLINE_URL));

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return; // straight to the network, as without a service worker
  event.respondWith(
    fetch(event.request).then(
      async (response) => (UNREACHABLE.includes(response.status) && (await offlinePage())) || response,
      async (error) => {
        const page = await offlinePage();
        if (page) return page;
        throw error;
      },
    ),
  );
});

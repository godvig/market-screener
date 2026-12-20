// Market Screener's service worker. It caches nothing: every request goes to
// the network, exactly as without it, so prices, scores and lists are never
// served stale. It exists only because Chrome shows its install prompt for
// apps with a fetch handler. The demo build doesn't register it.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => event.respondWith(fetch(event.request)));

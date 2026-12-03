// Offline support: keeps the page, the sealed garden and the libraries it needs.
const CACHE = "okay-v1";
const TILES = "okay-tiles-v1";
const CORE = ["/", "/garden.json", "/manifest.webmanifest", "/favicon.ico", "/icon-32.png", "/icon-180.png", "/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== TILES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function withTimeout(p, ms) {
  return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("timeout")), ms); p.then((r) => { clearTimeout(t); res(r); }, (e) => { clearTimeout(t); rej(e); }); });
}

// Network first (so updates arrive), falling back to the saved copy when offline or slow.
async function networkFirst(req, key, ms) {
  const c = await caches.open(CACHE);
  try {
    const r = await withTimeout(fetch(req), ms);
    if (r && r.ok) c.put(key, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

// Saved copy first, refreshed in the background.
async function cacheFirst(req, name, limit) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  const net = fetch(req).then((r) => {
    if (r && (r.ok || r.type === "opaque")) {
      c.put(req, r.clone());
      if (limit) c.keys().then((ks) => { if (ks.length > limit) ks.slice(0, ks.length - limit).forEach((k) => c.delete(k)); });
    }
    return r;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") { e.respondWith(networkFirst(req, "/", 5000)); return; }
    if (url.pathname === "/garden.json") { e.respondWith(networkFirst(req, "/garden.json", 6000)); return; }
    e.respondWith(cacheFirst(req, CACHE));
    return;
  }
  if (/(^|\.)tile\.openstreetmap\.org$|tiles\.openrailwaymap\.org$/.test(url.hostname)) { e.respondWith(cacheFirst(req, TILES, 600)); return; }
  if (/^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com|cdn\.jsdelivr\.net)$/.test(url.hostname)) {
    e.respondWith(cacheFirst(req, CACHE));
  }
});

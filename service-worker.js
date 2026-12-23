const CACHE = "tnhan-rescue-v27";
const ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/theme-init.js",
  "./js/app.js",
  "./js/gdrive.js",
  "./js/gdrive-config.js",
  "./js/rescue-apps.js",
  "./js/network-tools.js",
  "./js/command-builder.js",
  "./js/stats.js",
  "./js/vn-holidays.js",
  "./js/error-lookup.js",
  "./js/qr-offline.js",
  "./js/search.js",
  "./data/fallback-drive.json",
  "./data/error-codes.json",
  "./manifest.json",
  "./icons/logo.svg",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!req.url.startsWith("http")) return;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
        return res;
      }).catch(() => caches.match("./index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const fresh = fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});

/*
 * Service worker for the Image Converter PWA.
 *
 * Purpose: make the app installable and usable fully offline once served over
 * http(s). This does NOT run under file:// — browsers refuse to register a
 * service worker from a file URL, and the app doesn't need it there anyway.
 *
 * Strategy:
 *  - Page loads (navigations): network first, so a new version shows up as
 *    soon as it's deployed; fall back to the cached page when offline.
 *  - Everything else (manifest, icons, vendored JSZip): cache first.
 * Every app asset is same-origin, so the whole thing caches cleanly with no
 * opaque responses. (On goreyapps.com, analytics.js loads Google Tag Manager,
 * which this worker leaves alone: it only handles same-origin requests.)
 *
 * The page is cached under "./" only. Hosts such as Cloudflare redirect
 * /index.html to /, and a cached redirect served back for a navigation makes
 * the browser refuse to show the page — so redirected responses are never
 * cached, and any navigation inside our scope falls back to the cached "./".
 */
const CACHE = "image-converter-v7";

const APP_SHELL = [
  "./",
  "./manifest.webmanifest",
  "./analytics.js",
  "./vendor/jszip.min.js",
  "./icons/camera.svg",
  "./icons/favicon.ico",
  "./icons/favicon-16.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Only plain, complete, same-origin answers are worth keeping.
function cacheable(res) {
  return res && res.ok && !res.redirected && res.type === "basic";
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Only handle same-origin GETs; anything else goes straight to the network
  // (in practice the app never makes cross-origin requests).
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then((res) => {
        if (cacheable(res)) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put("./", copy));
        }
        return res;
      }).catch(() =>
        caches.match("./").then((cached) => cached || Response.error())
      )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (cacheable(res)) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});

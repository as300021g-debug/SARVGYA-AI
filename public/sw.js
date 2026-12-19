// SARVAGYA Universal Service Worker v2.0
// Shell Offline Support ONLY — Strict Bypass for All Authenticated /api/ Routes

const SHELL_CACHE = "sarvagya-shell-v2";
const SHELL_ASSETS = ["/", "/index.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => {
      return cache.addAll(SHELL_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== SHELL_CACHE) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Strictly skip external origins (Google APIs, gstatic, Maps, CDNs)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Strictly bypass ALL /api/* requests so authenticated server state & errors are never spoofed
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Handle offline HTML shell fallback only for navigation requests
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match("/index.html");
        return cached || Response.error();
      })
    );
  }
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || !data.type) return;

  switch (data.type) {
    case "SKIP_WAITING":
      self.skipWaiting();
      break;

    case "GET_CACHE_STATS":
      caches.open(SHELL_CACHE).then((c) => c.keys()).then((shellKeys) => {
        event.ports[0]?.postMessage({
          shellCacheCount: shellKeys.length,
          aiCacheCount: 0,
          profileCacheCount: 0,
          status: "Active (API Bypass Enforced)",
        });
      });
      break;

    case "CLEAR_ALL_CACHES":
      caches.keys().then((keys) => {
        Promise.all(keys.map((k) => caches.delete(k))).then(() => {
          event.ports[0]?.postMessage({ success: true, message: "All caches cleared" });
        });
      });
      break;

    default:
      break;
  }
});

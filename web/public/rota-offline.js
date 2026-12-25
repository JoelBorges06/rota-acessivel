const cacheName = "rota-reader-v1";
const reader = new URL("offline.html", self.registration.scope).href;
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.add(reader))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  const url = new URL(event.request.url);
  if (
    url.origin !== location.origin ||
    ![
      new URL(self.registration.scope).pathname,
      new URL(reader).pathname,
    ].includes(url.pathname)
  )
    return;
  event.respondWith(fetch(event.request).catch(() => caches.match(reader)));
});

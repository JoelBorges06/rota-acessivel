const cacheName = "rota-reader-v1";
const reader = new URL("offline.html", self.registration.scope).href;
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.add(new Request(reader, { cache: "reload" })))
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
  event.respondWith(
    (async () => {
      const fallback = () =>
        caches.open(cacheName).then((cache) => cache.match(reader));
      try {
        const response = await fetch(event.request);
        if (response.status >= 500) return (await fallback()) ?? response;
        return response;
      } catch {
        return (await fallback()) ?? Response.error();
      }
    })(),
  );
});

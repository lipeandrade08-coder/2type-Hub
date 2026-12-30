/* global clients */
self.addEventListener("push", (event) => {
  let body = "Você tem um novo aviso no Hub.";
  try {
    const payload = event.data?.json();
    if (typeof payload?.body === "string") body = payload.body.slice(0, 160);
  } catch {
    // The notification is still useful without its optional payload.
  }
  event.waitUntil(self.registration.showNotification("2Type Hub", {
    body,
    icon: "/brand/hub-192.png",
    data: { path: "/notificacoes" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL("/notificacoes", self.location.origin);
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === destination.origin);
    if (existing) {
      await existing.navigate(destination.href);
      return existing.focus();
    }
    return clients.openWindow(destination.href);
  })());
});

const offlineCache = "2type-hub-offline-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(offlineCache).then((cache) => cache.add("/hub-offline.html")));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(async () =>
    await caches.match("/hub-offline.html") ?? Response.error()));
});

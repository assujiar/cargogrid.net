/**
 * Service worker for admin push notifications. Registered with scope /admin by
 * src/lib/push/client.ts, and it has no fetch handler, so it never touches the
 * public site or caches anything.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Fall through to the defaults. Every push has to show something: browsers
    // revoke the subscription of a site that receives one silently.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "CargoGrid", {
      body: message.body || "Ada aktivitas baru di portal admin.",
      icon: "/android-chrome-192x192.png?v=2",
      tag: message.tag,
      data: { url: message.url || "/admin" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin", self.location.origin);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    const open = windows.find((client) => new URL(client.url).pathname === "/admin");
    if (!open) return self.clients.openWindow(url.href);
    // Told rather than navigated, so a half-written campaign is not reloaded away.
    open.postMessage({ type: "open-inquiry", id: url.searchParams.get("inquiry") });
    return open.focus();
  })());
});

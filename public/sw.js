// Dar Henani PMS service worker.
// Intentionally does not cache pages/API responses — every screen shows live,
// permission-checked data, so serving anything stale here would be a bug, not a feature.
// Its job is installability (required for "Add to Home Screen") and Web Push delivery.

function safeRelativePath(rawUrl) {
  if (typeof rawUrl !== "string") return "/dashboard";
  if (!rawUrl.startsWith("/") || rawUrl.startsWith("//")) return "/dashboard";
  return rawUrl;
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Dar Henani PMS", body: event.data.text() };
  }

  const title = payload.title || "Dar Henani PMS";
  const options = {
    body: payload.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-96.png",
    data: { url: safeRelativePath(payload.url) },
    tag: payload.tag,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = safeRelativePath(event.notification.data?.url);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (new URL(client.url).pathname === targetUrl && "focus" in client) return client.focus();
      }
      if (clientList.length > 0 && "focus" in clientList[0]) {
        clientList[0].navigate(targetUrl);
        return clientList[0].focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

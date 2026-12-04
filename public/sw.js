// CU Foods service worker: shows order notifications pushed by the server, even when
// no tab of the site is open. Kept tiny on purpose: no caching, no offline mode.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, tag, url } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      // same tag as the in-app alert, so one event shows one notification
      tag,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: url || "/" },
    }),
  );
});

// focus an open tab of the site (moving it to the right page), or open a new one
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      if (tab) return tab.navigate(url).then((t) => (t ?? tab).focus());
      return self.clients.openWindow(url);
    }),
  );
});

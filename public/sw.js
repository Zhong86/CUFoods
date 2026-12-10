// CU Foods used to show web push notifications through this service worker. Order
// alerts now go to WhatsApp, so a browser that still has it installed removes it and
// reloads its open tabs once. Kept at this path so those browsers find this version.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.registration
      .unregister()
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((tabs) => Promise.all(tabs.map((tab) => tab.navigate(tab.url)))),
  );
});

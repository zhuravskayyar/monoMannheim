// The game is server-authoritative. Never cache room data or an obsolete game client.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
 if (event.request.mode !== "navigate" || new URL(event.request.url).origin !== self.location.origin) return;
 event.respondWith(fetch(event.request).catch(() => new Response(
  '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><title>Mannheim</title><body style="font:18px system-ui;background:#191527;color:white;padding:2rem"><h1>Mannheim</h1><p>Немає зв’язку / Offline</p><p>Підключіться до інтернету, щоб продовжити гру.</p><button onclick="location.reload()">↻</button></body>',
  {headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control":"no-store"}}
 )));
});

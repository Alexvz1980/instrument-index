/*
 * Service worker del Instrument Index: guarda la app en el dispositivo para que abra sin conexión.
 * Estrategia: responde al instante con la copia guardada y la actualiza en segundo plano
 * (la versión nueva se ve en la siguiente apertura; la página avisa cuando hay una).
 * Al cambiar la lista de archivos, sube VERSION.
 */
const VERSION = "ii-v2";
const FILES = [
  "index.html", "drive_ids.json", "manifest.webmanifest",
  "img/fondo-industria.svg", "img/icono.svg", "img/icono-180.png", "img/icono-192.png", "img/icono-512.png",
];

self.addEventListener("install", e => {
  // Uno a uno: si falta un archivo (p. ej. drive_ids.json en la versión cifrada) el resto se guarda igual
  e.waitUntil(caches.open(VERSION)
    .then(c => Promise.all(FILES.map(f => c.add(new Request(f, {cache: "reload"})).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // Drive y demás: directo a la red
  // index.html y "./" comparten copia; se ignoran ?query y #hash
  const key = req.mode === "navigate" ? new Request(new URL("index.html", self.registration.scope)) : new Request(url.origin + url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(key);
    const fresh = fetch(req.mode === "navigate" ? key.url : req.url, {cache: "no-cache"})
      .then(async res => {
        if (res.ok) {
          const old = cached && cached.headers.get("etag");
          await cache.put(key, res.clone());
          const etag = res.headers.get("etag");
          if (cached && key.url.endsWith("index.html") && etag && old && etag !== old) {
            (await self.clients.matchAll()).forEach(c => c.postMessage({type: "update"}));
          }
        }
        return res;
      })
      .catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    return (await fresh) || new Response("Sin conexión y sin copia guardada todavía.", {status: 503, headers: {"Content-Type": "text/plain; charset=utf-8"}});
  })());
});

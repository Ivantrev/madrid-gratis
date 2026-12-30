// Guarda la app para usarla sin conexión. Se pide primero a internet; si no hay conexión o tarda más de 4 s, se usa la última copia.
const CACHE = "mg-v26";
const SHELL = ["./", "index.html", "privacidad.html", "fuentes.html", "legal.css", "data.json", "manifest.webmanifest", "idiomas/en.js", "icons/icon-192.png", "icons/icon-512.png", "vendor/leaflet.js", "vendor/leaflet.css", "vendor/leaflet.markercluster.js", "vendor/MarkerCluster.css", "vendor/fonts/instrument-serif-latin-400-normal.woff2", "vendor/fonts/instrument-serif-latin-400-italic.woff2", "vendor/fonts/inter-latin-wght-normal.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // el tiempo (Open-Meteo) y el mapa van siempre a internet
  e.respondWith((async () => {
    const red = fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; });
    const guardada = await caches.match(e.request, { ignoreSearch: true });
    if (!guardada) return red.catch(() => caches.match("index.html"));
    // con mala cobertura (metro), no esperar más de 4 segundos
    const espera = new Promise(res => setTimeout(() => res(guardada), 4000));
    return Promise.race([red.catch(() => guardada), espera]);
  })());
});

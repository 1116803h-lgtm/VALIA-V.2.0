/* VALIA · Service Worker — funcionamiento sin conexión
   Sube la versión (CACHE) cada vez que publiques una nueva app para forzar refresco. */
const CACHE = 'valia-v4';
const NAV_TIMEOUT_MS = 4000;   // espera máxima a la red al abrir la app
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

// Instalación: precachea la app completa y sus íconos.
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

// Activación: borra cachés de versiones anteriores.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Navegaciones (abrir la app): primero red si hay, con respaldo al caché → offline total.
// Resto de recursos: primero caché (instantáneo), y se refresca en segundo plano.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    // Primero la red, pero sin esperar indefinidamente: si la red tarda más de
    // NAV_TIMEOUT_MS se muestra la copia sin conexión y la descarga sigue en
    // segundo plano para que la próxima apertura ya tenga la versión nueva.
    const network = fetch(req).then((res) => {
      // Solo guarda respuestas válidas: un 404 o error del servidor no debe
      // reemplazar la copia sin conexión que sí funciona.
      if (res && res.ok) {
        const copy = res.clone();
        return caches.open(CACHE).then((c) => c.put('./index.html', copy)).then(() => res);
      }
      return caches.match('./index.html').then((r) => r || res);
    });
    e.waitUntil(network.catch(() => {}));
    const offline = () => caches.match('./index.html').then((r) => r || caches.match('./'));
    const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS))
      .then(offline).then((r) => r || network);
    e.respondWith(
      Promise.race([network.catch(() => offline().then((r) => r || Promise.reject(new Error('sin red ni copia')))), timeout])
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

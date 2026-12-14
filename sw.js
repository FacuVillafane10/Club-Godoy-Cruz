// Service worker: el sitio se puede instalar y se ve sin señal con lo último que se descargó.
//
// Estrategia:
// - Páginas, datos (data/*.json), CSS y JS: primero la red (siempre lo más nuevo);
//   si no hay conexión, la última copia guardada.
// - Imágenes y fuentes: primero la copia guardada (no cambian), y se completa desde la red.
// Al cambiar VERSION se descarta la caché anterior.

const VERSION = 'tomba-v10';

// Lo mínimo para que el sitio abra sin señal. Rutas relativas a este archivo.
const BASE = [
  './',
  'index.html',
  '404.html',
  'html/partidos.html',
  'html/estadio.html',
  'html/jugadores.html',
  'html/historia.html',
  'html/contacto.html',
  'html/apoyar.html',
  'css/estilos.css',
  'manifest.webmanifest',
  'fotos/escudo-tomba.webp',
  'fotos/ligas/primera.webp',
  'fotos/ligas/nacional.webp',
  'fotos/icono-192.png',
  'JavaScript/home/index.js',
  'JavaScript/home/config.js',
  'JavaScript/home/dataService.js',
  'JavaScript/home/dom.js',
  'JavaScript/home/renderEfemeride.js',
  'JavaScript/home/renderFixtures.js',
  'JavaScript/home/renderMeta.js',
  'JavaScript/home/renderProximo.js',
  'JavaScript/home/renderScorers.js',
  'JavaScript/home/renderStandings.js',
  'JavaScript/home/renderTablero.js',
  'JavaScript/lib/agendar.js',
  'JavaScript/lib/campania.js',
  'JavaScript/lib/efemerides.js',
  'JavaScript/lib/envivo.js',
  'JavaScript/lib/grupos-ligas.js',
  'JavaScript/lib/espn-partido.js',
  'JavaScript/lib/ics.js',
  'JavaScript/lib/instalar.js',
  'JavaScript/lib/registrar-sw.js',
  'JavaScript/partidos/index.js',
  'JavaScript/jugadores.js',
  'data/meta.json',
  'data/standings.json',
  'data/fixtures.json',
  'data/scorers.json',
  'data/nacional/meta.json',
  'data/nacional/standings.json',
  'data/nacional/fixtures.json',
  'data/nacional/scorers.json',
];

// Recursos de terceros que el sitio necesita para verse bien (estilos, fuentes, íconos).
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'kit.fontawesome.com', 'ka-f.fontawesome.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Uno por uno: si falta un archivo, el resto se guarda igual.
    await Promise.all(BASE.map((ruta) => cache.add(new URL(ruta, self.registration.scope)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const nombre of await caches.keys()) if (nombre !== VERSION) await caches.delete(nombre);
    await self.clients.claim();
  })());
});

// La clave de caché va sin "?v=..." (dataService.js agrega uno cada 5 minutos).
const sinQuery = (request) => {
  const url = new URL(request.url);
  url.search = '';
  return url.href;
};

async function redPrimero(request) {
  const cache = await caches.open(VERSION);
  try {
    const resp = await fetch(request);
    if (resp.ok) cache.put(sinQuery(request), resp.clone());
    return resp;
  } catch {
    const guardada = await cache.match(sinQuery(request));
    if (guardada) return guardada;
    if (request.mode === 'navigate') {
      return (await cache.match(new URL('404.html', self.registration.scope).href))
        ?? new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    throw new Error('sin conexión');
  }
}

async function cachePrimero(request) {
  const cache = await caches.open(VERSION);
  const guardada = await cache.match(request);
  if (guardada) return guardada;
  const resp = await fetch(request);
  if (resp.ok || resp.type === 'opaque') cache.put(request, resp.clone());
  return resp;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.destination === 'image' || request.destination === 'font') {
      event.respondWith(cachePrimero(request));
    } else {
      event.respondWith(redPrimero(request));
    }
    return;
  }

  if (EXTERNOS.includes(url.hostname)) {
    // Fuentes e íconos casi no cambian; los estilos de Bootstrap tienen versión fija en la URL.
    event.respondWith(cachePrimero(request));
  }
  // Cualquier otro origen (YouTube, Google Maps, Mercado Pago, redes) va directo a la red.
});

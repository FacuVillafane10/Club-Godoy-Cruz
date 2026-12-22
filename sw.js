// Service worker: el sitio se puede instalar y se ve sin señal con lo último que se descargó.
//
// Estrategia:
// - Páginas, datos (data/*.json), CSS y JS: primero la red (siempre lo más nuevo);
//   si no hay conexión, o la red tarda más de ESPERA_RED y hay copia guardada, esa copia
//   (la red la actualiza igual cuando llega). Una página sin copia y sin red: offline.html.
// - Imágenes y fuentes: primero la copia guardada (no cambian), y se completa desde la red.
// Al cambiar VERSION se descarta la caché anterior.

// Prefijo 'primera-': JavaScript/lib/sitio.js reconoce las instalaciones del sitio del Tomba
// por el prefijo 'tomba-' de su caché.
const VERSION = 'primera-v24';
const MARCA_TOMBA = 'vino-del-tomba';

// Lo mínimo para que el sitio abra sin señal. Rutas relativas a este archivo.
const BASE = [
  './',
  'index.html',
  '404.html',
  'offline.html',
  'html/partidos.html',
  'html/prode.html',
  'html/jugadores.html',
  'html/apoyar.html',
  'html/sugerencias.html',
  'css/estilos.css',
  'manifest.webmanifest',
  'fotos/ligas/primera.webp',
  'fotos/ligas/nacional.webp',
  'fotos/ligas/premier.webp',
  'fotos/ligas/laliga.webp',
  'fotos/ligas/serie-a.webp',
  'fotos/ligas/bundesliga.webp',
  'fotos/ligas/ligue-1.webp',
  'fotos/ligas/trofeo-campeones.webp',
  'fotos/icono-192.png',
  'fotos/iconos.svg',
  'JavaScript/home/index.js',
  'JavaScript/home/config.js',
  'JavaScript/home/dataService.js',
  'JavaScript/home/dom.js',
  'JavaScript/home/renderDuelo.js',
  'JavaScript/home/renderFixtures.js',
  'JavaScript/home/renderMeta.js',
  'JavaScript/home/renderProximo.js',
  'JavaScript/home/renderScorers.js',
  'JavaScript/home/renderStandings.js',
  'JavaScript/home/renderTablero.js',
  'JavaScript/lib/agendar.js',
  'JavaScript/lib/campania.js',
  'JavaScript/lib/club.js',
  'JavaScript/lib/clubes.js',
  'JavaScript/lib/cuotas.js',
  'JavaScript/lib/duelo.js',
  'JavaScript/lib/envivo.js',
  'JavaScript/lib/promiedos-partido.js',
  'JavaScript/lib/espn-partido.js',
  'JavaScript/lib/grupos-ligas.js',
  'JavaScript/lib/ics.js',
  'JavaScript/lib/partidos-dia.js',
  'JavaScript/lib/todas-ligas.js',
  'JavaScript/lib/instalar.js',
  'JavaScript/lib/registrar-sw.js',
  'JavaScript/lib/sitio.js',
  'JavaScript/lib/prode.js',
  'JavaScript/prode/index.js',
  'JavaScript/prode/api.js',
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

// Recursos de terceros que el sitio necesita para verse bien (estilos y fuentes).
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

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
    const nombres = await caches.keys();
    // Instalación del sitio del Tomba: se deja una marca para que siga con Godoy Cruz
    // (JavaScript/lib/sitio.js) aunque su caché se borre antes de que abra una página.
    if (nombres.some((n) => n.startsWith('tomba-'))) await caches.open(MARCA_TOMBA);
    for (const nombre of nombres) if (nombre !== VERSION && nombre !== MARCA_TOMBA) await caches.delete(nombre);
    await self.clients.claim();
  })());
});

// La clave de caché va sin "?v=..." (dataService.js agrega uno cada 5 minutos).
const sinQuery = (request) => {
  const url = new URL(request.url);
  url.search = '';
  return url.href;
};

// Con señal débil (en la cancha, por ejemplo) no se espera a la red más que esto si hay copia guardada.
const ESPERA_RED = 4000;

async function sinConexion(cache, request) {
  const guardada = await cache.match(sinQuery(request));
  if (guardada) return guardada;
  if (request.mode === 'navigate') {
    return (await cache.match(new URL('offline.html', self.registration.scope).href))
      ?? new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  throw new Error('sin conexión');
}

async function redPrimero(request) {
  const cache = await caches.open(VERSION);
  const red = fetch(request).then((resp) => {
    if (resp.ok) cache.put(sinQuery(request), resp.clone());
    return resp;
  });
  red.catch(() => {}); // si ganó la copia guardada, un fallo posterior de la red no importa
  let espera;
  // Si la red tarda, la copia guardada; sin copia, se sigue esperando a la red.
  const lenta = new Promise((resolver) => {
    espera = setTimeout(async () => {
      const guardada = await cache.match(sinQuery(request));
      if (guardada) resolver(guardada);
    }, ESPERA_RED);
  });
  try {
    return await Promise.race([red, lenta]);
  } catch {
    return sinConexion(cache, request);
  } finally {
    clearTimeout(espera);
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
    // API del prode: siempre a la red, nunca de la caché (grupos y pronósticos cambian).
    if (url.pathname.startsWith('/api/')) return;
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

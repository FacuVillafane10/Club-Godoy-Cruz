// Service worker: el sitio se puede instalar, cambia de página sin esperar a la red y se ve sin
// señal con lo último que se descargó.
//
// Estrategia:
// - Sitio (la lista BASE: páginas, CSS, JS e íconos): siempre la copia guardada. Se baja entera al
//   instalar cada versión, así nunca se mezclan módulos viejos con nuevos.
// - Datos (data/*.json), según la edad de la copia guardada:
//     hasta FRESCO        la copia, sin pedir nada;
//     hasta ACEPTABLE     la copia, y la red la actualiza de fondo;
//     más vieja, o si se recargó la página: primero la red y, si no hay conexión o tarda más de
//     ESPERA_RED, la copia (la red la actualiza igual cuando llega).
//   Los partidos en juego no dependen de esto: van directo a ESPN (JavaScript/lib/envivo.js).
// - Lo demás del sitio: primero la red, con el mismo límite. Una página sin copia y sin red: offline.html.
// - Imágenes y fuentes: primero la copia guardada (no cambian), y se completa desde la red.
//
// VERSION sale del contenido de los archivos de BASE: `npm run sw` la reescribe y `npm test` falla
// si quedó vieja. Es lo que hace que los visitantes reciban lo nuevo: al cambiar se instala la
// versión nueva y se descarta la caché anterior.

// Prefijo 'primera-': JavaScript/lib/sitio.js reconoce las instalaciones del sitio del Tomba
// por el prefijo 'tomba-' de su caché.
const VERSION = 'primera-98e5b0c6c41d';
const MARCA_TOMBA = 'vino-del-tomba';

// El sitio completo. Rutas relativas a este archivo.
const BASE = [
  './',
  'index.html',
  '404.html',
  'offline.html',
  'html/partidos.html',
  'html/prode.html',
  'html/jugadores.html',
  'html/simulador.html',
  'html/temporadas.html',
  'html/avisos.html',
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
  'fotos/afa.webp',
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
  'JavaScript/lib/abrir-ficha.js',
  'JavaScript/lib/agendar.js',
  'JavaScript/lib/campania.js',
  'JavaScript/lib/club.js',
  'JavaScript/lib/clubes.js',
  'JavaScript/lib/copas.js',
  'JavaScript/lib/cuotas.js',
  'JavaScript/lib/duelo.js',
  'JavaScript/lib/edad.js',
  'JavaScript/lib/envivo.js',
  'JavaScript/lib/promiedos-partido.js',
  'JavaScript/lib/espn-partido.js',
  'JavaScript/lib/ficha.js',
  'JavaScript/lib/grupos-ligas.js',
  'JavaScript/lib/ics.js',
  'JavaScript/lib/partidos-dia.js',
  'JavaScript/lib/todas-ligas.js',
  'JavaScript/lib/instalar.js',
  'JavaScript/lib/link-ficha.js',
  'JavaScript/lib/lugar.js',
  'JavaScript/lib/registrar-sw.js',
  'JavaScript/lib/simulador.js',
  'JavaScript/lib/temporadas.js',
  'JavaScript/lib/avisos.js',
  'JavaScript/lib/visitas.js',
  'JavaScript/lib/sitio.js',
  'JavaScript/lib/tema.js',
  'JavaScript/lib/sugerencias.js',
  'JavaScript/lib/prode.js',
  'JavaScript/prode/index.js',
  'JavaScript/prode/api.js',
  'JavaScript/partidos/ficha.js',
  'JavaScript/partidos/index.js',
  'JavaScript/simulador/index.js',
  'JavaScript/temporadas/index.js',
  'JavaScript/avisos/index.js',
  'JavaScript/jugadores.js',
];

// Datos que usan Inicio y Partidos: se bajan de fondo apenas la primera página queda lista
// (mensaje 'calentar' de JavaScript/lib/registrar-sw.js), así la siguiente abre sin esperar.
// Son los de scripts/precarga-modulos.mjs (archivosPartidos); lo controla npm test.
const DATOS = [
  'data/meta.json',
  'data/standings.json',
  'data/fixtures.json',
  'data/scorers.json',
  'data/nacional/meta.json',
  'data/nacional/standings.json',
  'data/nacional/fixtures.json',
  'data/nacional/scorers.json',
  'data/copas/trofeo-de-campeones/meta.json',
  'data/copas/trofeo-de-campeones/standings.json',
  'data/copas/trofeo-de-campeones/fixtures.json',
  'data/copas/copa-argentina/meta.json',
  'data/copas/copa-argentina/standings.json',
  'data/copas/copa-argentina/fixtures.json',
  'data/copas/libertadores/meta.json',
  'data/copas/libertadores/standings.json',
  'data/copas/libertadores/fixtures.json',
  'data/copas/sudamericana/meta.json',
  'data/copas/sudamericana/standings.json',
  'data/copas/sudamericana/fixtures.json',
  'data/cuotas.json',
  'data/europa/premier/meta.json',
  'data/europa/premier/standings.json',
  'data/europa/premier/fixtures.json',
  'data/europa/laliga/meta.json',
  'data/europa/laliga/standings.json',
  'data/europa/laliga/fixtures.json',
  'data/europa/serie-a/meta.json',
  'data/europa/serie-a/standings.json',
  'data/europa/serie-a/fixtures.json',
  'data/europa/bundesliga/meta.json',
  'data/europa/bundesliga/standings.json',
  'data/europa/bundesliga/fixtures.json',
  'data/europa/ligue-1/meta.json',
  'data/europa/ligue-1/standings.json',
  'data/europa/ligue-1/fixtures.json',
];

// Recursos de terceros que el sitio necesita para verse bien (estilos y fuentes).
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

const MINUTO = 60 * 1000;
const FRESCO = 5 * MINUTO; // lo mismo que promete el ?v= de JavaScript/home/dataService.js
const ACEPTABLE = 30 * MINUTO; // los datos se publican una vez por hora
// Con señal débil (en la cancha, por ejemplo) no se espera a la red más que esto si hay copia guardada.
const ESPERA_RED = 4000;
const GUARDADO = 'x-guardado'; // cuándo se guardó cada copia (milisegundos)

const absoluta = (ruta) => new URL(ruta, self.registration.scope).href;
const URLS_BASE = new Set(BASE.map(absoluta));
const RAIZ_DATOS = absoluta('data/');

// La clave de caché va sin "?v=..." (dataService.js agrega uno cada 5 minutos).
const sinQuery = (request) => {
  const url = new URL(request.url);
  url.search = '';
  return url.href;
};

// Guarda una copia con la hora, para saber después qué edad tiene.
function guardar(cache, clave, resp) {
  const headers = new Headers(resp.headers);
  headers.set(GUARDADO, String(Date.now()));
  return cache.put(clave, new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers }));
}

// Sin la marca (o con el reloj del celular atrasado después de guardarla) cuenta como vieja.
function edad(resp) {
  const guardada = Number(resp?.headers.get(GUARDADO));
  const ms = Date.now() - guardada;
  return guardada && ms >= 0 ? ms : Infinity;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Todo o nada: si falta un archivo del sitio no se instala, y sigue la versión anterior.
    // 'no-cache' revalida contra el servidor lo que tenga el navegador.
    await Promise.all(BASE.map((ruta) => cache.add(new Request(absoluta(ruta), { cache: 'no-cache' }))));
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

self.addEventListener('message', (event) => {
  if (event.data === 'calentar') event.waitUntil(calentar());
});

// Avisos (netlify/lib/avisos.mjs): { titulo, texto, tag, url }. Uno con el mismo tag reemplaza al anterior.
self.addEventListener('push', (event) => {
  let aviso = {};
  try { aviso = event.data?.json() ?? {}; } catch { /* sin datos legibles */ }
  // Siempre se muestra algo: el navegador da de baja al sitio que recibe un aviso y no lo muestra.
  event.waitUntil(self.registration.showNotification(aviso.titulo ?? 'Primera', {
    body: aviso.texto ?? 'Hay novedades en el sitio.', tag: aviso.tag, icon: absoluta('fotos/icono-192.png'), data: { url: aviso.url ?? './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Solo páginas del sitio.
  const pedida = absoluta(event.notification.data?.url ?? './');
  const url = pedida.startsWith(self.registration.scope) ? pedida : absoluta('./');
  event.waitUntil((async () => {
    const [abierta] = await self.clients.matchAll({ type: 'window' });
    if (!abierta) return self.clients.openWindow(url);
    await abierta.focus();
    return abierta.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});

// Baja los datos que falten o que ya no estén frescos.
async function calentar() {
  const cache = await caches.open(VERSION);
  await Promise.all(DATOS.map(async (ruta) => {
    const clave = absoluta(ruta);
    if (edad(await cache.match(clave)) <= FRESCO) return;
    try {
      const resp = await fetch(clave, { cache: 'no-cache' });
      if (resp.ok) await guardar(cache, clave, resp);
    } catch {
      // sin señal: queda la copia que había
    }
  }));
}

async function sinConexion(cache, request) {
  const guardada = await cache.match(sinQuery(request));
  if (guardada) return guardada;
  if (request.mode === 'navigate') {
    return (await cache.match(absoluta('offline.html')))
      ?? new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  throw new Error('sin conexión');
}

// Pide a la red y actualiza la copia guardada.
async function deLaRed(cache, request) {
  const resp = await fetch(request);
  if (resp.ok) guardar(cache, sinQuery(request), resp.clone()).catch(() => {}); // sin espacio: sigue sin copia
  return resp;
}

async function redPrimero(request) {
  const cache = await caches.open(VERSION);
  const red = deLaRed(cache, request);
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

// Páginas que se abrieron recargando: quien recarga quiere datos nuevos.
const recargadas = new Set();

async function datos(event) {
  const { request } = event;
  const cache = await caches.open(VERSION);
  const guardada = await cache.match(sinQuery(request));
  const ms = edad(guardada);
  if (ms > ACEPTABLE || recargadas.has(event.clientId)) return redPrimero(request);
  if (ms > FRESCO) event.waitUntil(deLaRed(cache, request).catch(() => {}));
  return guardada;
}

async function cachePrimero(request) {
  const cache = await caches.open(VERSION);
  const guardada = await cache.match(request);
  if (guardada) return guardada;
  const resp = await fetch(request);
  if (resp.ok || resp.type === 'opaque') cache.put(request, resp.clone()).catch(() => {});
  return resp;
}

// Un archivo de BASE. Si el navegador borró la copia, va a la red como el resto.
async function delSitio(request) {
  const cache = await caches.open(VERSION);
  return (await cache.match(sinQuery(request))) ?? redPrimero(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    // API del prode: siempre a la red, nunca de la caché (grupos y pronósticos cambian).
    if (url.pathname.startsWith('/api/')) return;
    // Al recargar, el navegador pide la página con cache 'no-cache'.
    if (request.mode === 'navigate' && request.cache === 'no-cache' && event.resultingClientId) {
      recargadas.add(event.resultingClientId);
    }
    if (URLS_BASE.has(sinQuery(request))) event.respondWith(delSitio(request));
    else if (request.destination === 'image' || request.destination === 'font') event.respondWith(cachePrimero(request));
    else if (url.href.startsWith(RAIZ_DATOS) && url.pathname.endsWith('.json')) event.respondWith(datos(event));
    else event.respondWith(redPrimero(request));
    return;
  }

  if (EXTERNOS.includes(url.hostname)) {
    // Fuentes e íconos casi no cambian; los estilos de Bootstrap tienen versión fija en la URL.
    event.respondWith(cachePrimero(request));
  }
  // Cualquier otro origen (YouTube, Google Maps, Mercado Pago, redes) va directo a la red.
});

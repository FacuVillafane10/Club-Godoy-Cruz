// Service worker (sw.js): se carga en un contexto aislado con caché y red simuladas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { actualizar, lista } from '../version-sw.mjs';
import { archivosPartidos, dependencias } from '../precarga-modulos.mjs';

const CODIGO = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const SCOPE = 'https://sitio.test/';

// Caché en memoria compatible con lo que usa sw.js (open, match, put, add, keys, delete).
function cachesFalsas(fetch) {
  const guardado = new Map();
  const clave = (r) => (typeof r === 'string' ? r : r.url ?? r.href ?? String(r));
  const cache = {
    match: async (r) => guardado.get(clave(r))?.clone(),
    put: async (r, resp) => { guardado.set(clave(r), resp); },
    add: async (r) => {
      const resp = await fetch(r);
      if (!resp.ok) throw new TypeError('Request failed');
      guardado.set(clave(r), resp);
    },
  };
  return { guardado, api: { open: async () => cache, keys: async () => [], delete: async () => true } };
}

function cargarSW({ fetch }) {
  const escuchas = {};
  const { guardado, api } = cachesFalsas(fetch);
  const self = {
    addEventListener: (tipo, fn) => { escuchas[tipo] = fn; },
    registration: { scope: SCOPE },
    location: { origin: new URL(SCOPE).origin },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(CODIGO, { self, caches: api, fetch, URL, Response, Request, Headers, setTimeout, clearTimeout });
  // Simula un evento fetch y devuelve la respuesta que eligió el SW.
  const pedir = (url, { mode = 'no-cors', destination = '', cache = 'default', clientId = '', resultingClientId = '' } = {}) => {
    let respuesta;
    const request = { url, method: 'GET', mode, destination, cache };
    escuchas.fetch({ request, clientId, resultingClientId, respondWith: (p) => { respuesta = p; }, waitUntil: () => {} });
    return respuesta;
  };
  // Dispara install, activate o message y espera a que termine.
  const evento = async (tipo, data) => {
    let espera;
    escuchas[tipo]({ data, waitUntil: (p) => { espera = p; } });
    await espera;
  };
  return { pedir, guardado, evento };
}

const pagina = (texto) => new Response(texto, { status: 200, headers: { 'Content-Type': 'text/html' } });
const dato = (texto, minutos) => new Response(texto, { headers: { 'x-guardado': String(Date.now() - minutos * 60000) } });
const vuelta = () => new Promise((r) => setTimeout(r, 5));
const sinRed = async () => { throw new TypeError('Failed to fetch'); };

test('sw: sin conexión, una página no guardada muestra la página offline, no la 404', async () => {
  const { pedir, guardado } = cargarSW({ fetch: sinRed });
  guardado.set(`${SCOPE}404.html`, pagina('Esta página no existe'));
  guardado.set(`${SCOPE}offline.html`, pagina('Sin conexión'));
  const resp = await pedir(`${SCOPE}club/boca-juniors/`, { mode: 'navigate' });
  assert.equal(await resp.text(), 'Sin conexión');
});

test('sw: offline.html está en la lista de lo que se guarda al instalar', () => {
  assert.match(CODIGO, /^\s*'offline\.html',$/m);
});

test('sw: sin conexión, una página guardada se sigue mostrando', async () => {
  const { pedir, guardado } = cargarSW({ fetch: sinRed });
  guardado.set(`${SCOPE}html/partidos.html`, pagina('Partidos guardados'));
  const resp = await pedir(`${SCOPE}html/partidos.html`, { mode: 'navigate' });
  assert.equal(await resp.text(), 'Partidos guardados');
});

test('sw: con red rápida responde la red y actualiza la copia guardada', async () => {
  const { pedir, guardado } = cargarSW({ fetch: async () => pagina('nueva') });
  guardado.set(`${SCOPE}data/fixtures.json`, pagina('vieja'));
  const resp = await pedir(`${SCOPE}data/fixtures.json?v=123`);
  assert.equal(await resp.text(), 'nueva');
  assert.equal(await guardado.get(`${SCOPE}data/fixtures.json`).clone().text(), 'nueva');
});

test('sw: con red lenta, a los 4 s usa la copia guardada y la red la actualiza al llegar', { timeout: 2000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let llegar;
  const { pedir, guardado } = cargarSW({ fetch: () => new Promise((ok) => { llegar = ok; }) });
  guardado.set(`${SCOPE}data/fixtures.json`, pagina('guardada'));
  const p = pedir(`${SCOPE}data/fixtures.json`);
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(3999);
  let resuelta = false;
  p.then(() => { resuelta = true; });
  await new Promise((r) => setImmediate(r));
  assert.equal(resuelta, false, 'antes de los 4 s todavía espera a la red');
  t.mock.timers.tick(1);
  assert.equal(await (await p).text(), 'guardada');
  llegar(pagina('nueva'));
  await new Promise((r) => setImmediate(r));
  assert.equal(await guardado.get(`${SCOPE}data/fixtures.json`).clone().text(), 'nueva');
});

test('sw: con red lenta y sin copia guardada, espera a la red', { timeout: 2000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let llegar;
  const { pedir } = cargarSW({ fetch: () => new Promise((ok) => { llegar = ok; }) });
  const p = pedir(`${SCOPE}data/nacional/fixtures.json`);
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(10000);
  llegar(pagina('tarde pero llega'));
  assert.equal(await (await p).text(), 'tarde pero llega');
});

test('sw: la API del prode nunca pasa por la caché', () => {
  const { pedir } = cargarSW({ fetch: sinRed });
  assert.equal(pedir(`${SCOPE}api/prode/grupo/abc`), undefined);
});

test('sw: las páginas, el CSS y los módulos salen de la copia guardada, sin pedir nada', async () => {
  let pedidos = 0;
  const { pedir, guardado } = cargarSW({ fetch: async () => { pedidos += 1; return pagina('red'); } });
  for (const [ruta, mode] of [['html/partidos.html', 'navigate'], ['css/estilos.css', 'no-cors'], ['JavaScript/home/dom.js', 'cors']]) {
    guardado.set(SCOPE + ruta, pagina('copia'));
    assert.equal(await (await pedir(`${SCOPE}${ruta}?equipo=x`, { mode })).text(), 'copia');
  }
  assert.equal(pedidos, 0);
});

test('sw: un archivo del sitio sin copia va a la red', async () => {
  const { pedir } = cargarSW({ fetch: async () => pagina('red') });
  assert.equal(await (await pedir(`${SCOPE}css/estilos.css`)).text(), 'red');
});

test('sw: datos de menos de 5 minutos, sin pedir nada; hasta 30, copia y actualiza de fondo', async () => {
  let pedidos = 0;
  const { pedir, guardado } = cargarSW({ fetch: async () => { pedidos += 1; return pagina('nueva'); } });
  const url = `${SCOPE}data/fixtures.json`;
  guardado.set(url, dato('copia', 4));
  assert.equal(await (await pedir(`${url}?v=1`)).text(), 'copia');
  assert.equal(pedidos, 0);
  guardado.set(url, dato('copia', 20));
  assert.equal(await (await pedir(`${url}?v=2`)).text(), 'copia');
  await vuelta();
  assert.equal(pedidos, 1);
  assert.equal(await (await pedir(`${url}?v=2`)).text(), 'nueva', 'la próxima ya es la nueva');
  assert.equal(pedidos, 1);
});

test('sw: datos de más de 30 minutos (o guardados con el reloj adelantado): primero la red', async () => {
  const { pedir, guardado } = cargarSW({ fetch: async () => pagina('nueva') });
  for (const minutos of [31, -10]) {
    guardado.set(`${SCOPE}data/meta.json`, dato('copia', minutos));
    assert.equal(await (await pedir(`${SCOPE}data/meta.json`)).text(), 'nueva');
  }
});

test('sw: al recargar la página los datos salen de la red, y sin señal de la copia', async () => {
  for (const [fetch, esperado] of [[async () => pagina('nueva'), 'nueva'], [sinRed, 'copia']]) {
    const { pedir, guardado } = cargarSW({ fetch });
    guardado.set(`${SCOPE}index.html`, pagina('inicio'));
    guardado.set(`${SCOPE}data/meta.json`, dato('copia', 1));
    await pedir(`${SCOPE}index.html`, { mode: 'navigate', cache: 'no-cache', resultingClientId: 'a' });
    assert.equal(await (await pedir(`${SCOPE}data/meta.json`, { clientId: 'b' })).text(), 'copia', 'otra pestaña');
    assert.equal(await (await pedir(`${SCOPE}data/meta.json`, { clientId: 'a' })).text(), esperado);
  }
});

test('sw: calentar baja los datos que faltan o no están frescos', async () => {
  const pedidas = [];
  const { guardado, evento } = cargarSW({ fetch: async (url) => { pedidas.push(url); return pagina('nueva'); } });
  guardado.set(`${SCOPE}data/meta.json`, dato('fresca', 1));
  guardado.set(`${SCOPE}data/fixtures.json`, dato('vieja', 10));
  await evento('message', 'calentar');
  assert.equal(pedidas.length, lista(CODIGO, 'DATOS').length - 1);
  assert.ok(!pedidas.includes(`${SCOPE}data/meta.json`));
  assert.equal(await guardado.get(`${SCOPE}data/fixtures.json`).clone().text(), 'nueva');
});

test('sw: si falta un archivo del sitio no se instala la versión nueva', async () => {
  const ok = cargarSW({ fetch: async () => pagina('x') });
  await ok.evento('install');
  assert.ok(ok.guardado.has(`${SCOPE}index.html`));
  const roto = cargarSW({ fetch: async (r) => (r.url.endsWith('dom.js') ? new Response('', { status: 404 }) : pagina('x')) });
  await assert.rejects(roto.evento('install'));
});

test('sw: VERSION está al día con los archivos del sitio (npm run sw)', () => {
  assert.equal(actualizar(CODIGO), CODIGO, 'correr npm run sw');
});

test('sw: VERSION cambia si cambia un archivo del sitio', () => {
  const con = (texto) => actualizar(CODIGO, () => texto);
  assert.equal(con('a'), con('a'));
  assert.notEqual(con('a'), con('b'));
});

test('sw: BASE tiene todos los módulos que usan sus páginas, y DATOS los de Partidos', () => {
  const raiz = fileURLToPath(new URL('../../', import.meta.url));
  const base = lista(CODIGO, 'BASE');
  for (const pagina of base.filter((r) => r.endsWith('.html'))) {
    const dir = dirname(resolve(raiz, pagina));
    for (const [, src] of readFileSync(resolve(raiz, pagina), 'utf8').matchAll(/<script type="module" src="([^"]+)"/g)) {
      const entrada = src.startsWith('/') ? resolve(raiz, src.slice(1)) : resolve(dir, src);
      for (const f of [entrada, ...dependencias(entrada)]) {
        const ruta = relative(raiz, f).split('\\').join('/');
        assert.ok(base.includes(ruta), `${pagina}: falta ${ruta} en BASE`);
      }
    }
  }
  const { siempre, enTodas } = archivosPartidos();
  assert.deepEqual(lista(CODIGO, 'DATOS'), [...siempre, ...enTodas].map((a) => `data/${a}`));
});

// Service worker (sw.js): se carga en un contexto aislado con caché y red simuladas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODIGO = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const SCOPE = 'https://sitio.test/';

// Caché en memoria compatible con lo que usa sw.js (open, match, put, add, keys, delete).
function cachesFalsas() {
  const guardado = new Map();
  const clave = (r) => (typeof r === 'string' ? r : r.url ?? r.href ?? String(r));
  const cache = {
    match: async (r) => guardado.get(clave(r))?.clone(),
    put: async (r, resp) => { guardado.set(clave(r), resp); },
    add: async () => {},
  };
  return { guardado, api: { open: async () => cache, keys: async () => [], delete: async () => true } };
}

function cargarSW({ fetch }) {
  const escuchas = {};
  const { guardado, api } = cachesFalsas();
  const self = {
    addEventListener: (tipo, fn) => { escuchas[tipo] = fn; },
    registration: { scope: SCOPE },
    location: { origin: new URL(SCOPE).origin },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(CODIGO, { self, caches: api, fetch, URL, Response, Request, setTimeout, clearTimeout });
  // Simula un evento fetch y devuelve la respuesta que eligió el SW.
  const pedir = (url, { mode = 'no-cors', destination = '' } = {}) => {
    let respuesta;
    const request = { url, method: 'GET', mode, destination };
    escuchas.fetch({ request, respondWith: (p) => { respuesta = p; } });
    return respuesta;
  };
  return { pedir, guardado };
}

const pagina = (texto) => new Response(texto, { status: 200, headers: { 'Content-Type': 'text/html' } });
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


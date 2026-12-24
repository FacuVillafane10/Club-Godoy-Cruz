// Tests de los avisos al celular: API y envío (netlify/lib/avisos.mjs) con stores y envío en memoria, la
// agenda (scripts/build-agenda.mjs), el armado del mensaje con web-push y lo que manda la página.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import webpush from 'web-push';
import { avisoPartido, avisoProde, crearApiAvisos, enviarAvisos, porJugar, suscripcionValida } from '../../netlify/lib/avisos.mjs';
import { crearApi } from '../../netlify/lib/prode-api.mjs';
import { generar as generarReal } from '../../netlify/lib/web-push.mjs';
import { armarAgenda } from '../build-agenda.mjs';
import { firmaDe, pedidoDe } from '../../JavaScript/lib/avisos.js';

function storeEnMemoria() {
  const datos = new Map();
  let n = 0;
  return {
    datos,
    async get(key) { return datos.has(key) ? structuredClone(datos.get(key).data) : null; },
    async getWithMetadata(key) {
      const d = datos.get(key);
      return d ? { data: structuredClone(d.data), etag: d.etag, metadata: {} } : null;
    },
    async setJSON(key, data, { onlyIfNew, onlyIfMatch } = {}) {
      const actual = datos.get(key);
      if ((onlyIfNew && actual) || (onlyIfMatch && actual?.etag !== onlyIfMatch)) return { modified: false };
      n += 1;
      datos.set(key, { data: structuredClone(data), etag: `e${n}` });
      return { modified: true, etag: `e${n}` };
    },
    async delete(key) { datos.delete(key); },
    async list({ prefix = '' } = {}) {
      return { blobs: [...datos.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), directories: [] };
    },
  };
}

function subDe(nombre, host = 'fcm.googleapis.com') {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { endpoint: `https://${host}/fcm/send/${nombre}`, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } };
}

const P = (id, date, home, away, extra = {}) => ({ id, date, status: 'programado', score: null, round: 'Fecha 1', home: { id: home, name: home.toUpperCase() }, away: { id: away, name: away.toUpperCase() }, ...extra });
const PRIMERA = [
  P('m1', '2027-01-24T19:30:00-03:00', 'boca', 'river'),
  P('m2', '2027-01-24T21:45:00-03:00', 'racing', 'lanus'),
  P('m3', '2027-01-25T21:00:00-03:00', 'huracan', 'boca'),
];
const NACIONAL = [P('n1', '2027-01-24T17:00:00-03:00', 'godoy-cruz', 'moron')];
const AGENDA = armarAgenda([
  { clave: 'primera', nombre: 'Liga Profesional', partidos: PRIMERA },
  { clave: 'nacional', nombre: 'Primera Nacional', partidos: NACIONAL },
]);
const hora = (h, dia = 24) => Date.parse(`2027-01-${dia}T${h}:00-03:00`);

function entorno() {
  const s = storeEnMemoria();
  const prode = storeEnMemoria();
  const estado = { ahora: hora('10:00'), ip: '1.1.1.1', enviados: [], falla: null };
  const generar = () => ({ publica: 'pub', privada: 'priv' });
  const enviar = async (sub, mensaje, opciones) => {
    if (estado.falla) throw Object.assign(new Error('falla'), { statusCode: estado.falla });
    estado.enviados.push({ a: sub.endpoint.split('/').at(-1), ...mensaje, ttl: opciones.ttl });
  };
  const api = crearApiAvisos({ store: () => s, storeProde: () => prode, generar, enviar, ahora: () => estado.ahora, ip: () => estado.ip });
  const apiProde = crearApi({ store: () => prode, partidos: async () => PRIMERA, ahora: () => estado.ahora });
  const pedido = (fn, base) => async (method, ruta, cuerpo, clave) => {
    const res = await fn(new Request(`https://sitio.test${base}${ruta}`, {
      method, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      headers: { 'Content-Type': 'application/json', ...(clave ? { Authorization: `Bearer ${clave}` } : {}) },
    }));
    return { status: res.status, body: await res.json() };
  };
  const correr = (t) => {
    estado.ahora = t;
    return enviarAvisos({ store: s, storeProde: prode, agenda: AGENDA, generar, enviar, ahora: () => estado.ahora });
  };
  return { s, prode, estado, pedir: pedido(api, '/api/avisos'), pedirProde: pedido(apiProde, '/api/prode/'), correr };
}

test('suscripción: solo https y servicios de los navegadores', () => {
  for (const host of ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-bl2p.notify.windows.com']) {
    assert.ok(suscripcionValida(subDe('x', host)), host);
  }
  for (const host of ['localhost', '169.254.169.254', 'fcm.googleapis.com.malo.test', 'malopush.apple.com', 'fcm.googleapis.com:8443', 'u:p@fcm.googleapis.com']) {
    assert.equal(suscripcionValida(subDe('x', host)), null, host);
  }
  const s = subDe('x');
  assert.equal(suscripcionValida({ ...s, endpoint: s.endpoint.replace('https', 'http') }), null);
  assert.equal(suscripcionValida({ ...s, keys: { p256dh: 'corta', auth: s.keys.auth } }), null);
  assert.equal(suscripcionValida(null), null);
});

test('agenda: sin hora confirmada ni terminados; los provisorios no son del prode', () => {
  const a = armarAgenda([{ clave: 'primera', nombre: 'Liga', partidos: [
    P('b', '2027-01-25T21:00:00-03:00', 'x', 'y', { provisional: true }),
    P('a', '2027-01-24T21:00:00-03:00', 'x', 'y'),
    P('c', '2027-01-26T00:00:00-03:00', 'x', 'y'),
    P('d', '2027-01-20T21:00:00-03:00', 'x', 'y', { status: 'finalizado' }),
    P('e', '2027-01-27T21:00:00-03:00', 'x', 'y', { status: 'postergado' }),
  ] }]);
  assert.deepEqual(a.partidos.map((p) => [p[0], p[5]]), [['a', 1], ['b', 0]]);
  assert.deepEqual(a.equipos, { x: 'X', y: 'Y' });
});

test('avisoPartido: en la última hora y cuarto, no antes ni después', () => {
  const con = (t) => avisoPartido(porJugar(AGENDA, t), AGENDA.equipos, 'godoy-cruz', t);
  assert.equal(con(hora('15:44')), null);
  assert.equal(con(hora('15:45')).mensaje.titulo, 'Juega GODOY-CRUZ a las 17:00');
  assert.equal(con(hora('16:59')).mensaje.texto, 'GODOY-CRUZ - MORON · Primera Nacional · Fecha 1');
  assert.equal(con(hora('17:00')), null);
});

test('avisoProde: cuenta lo que falta del día y calla si está todo', () => {
  const t = hora('16:30');
  const de = (pronosticos, t2 = t) => avisoProde(porJugar(AGENDA, t2), [{ id: 'g', nombre: 'Asado', pronosticos }], t2);
  assert.equal(de(null).mensaje.titulo, 'El prode cierra a las 19:30');
  assert.equal(de(null).mensaje.texto, 'Te faltan 2 pronósticos de hoy en Asado.');
  assert.equal(de({ m1: { l: 0, v: 0 } }), null); // el que falta es a las 21:45: todavía no
  const tarde = de({ m1: { l: 0, v: 0 } }, hora('18:45'));
  assert.equal(tarde.mensaje.titulo, 'El prode cierra a las 21:45');
  assert.equal(tarde.mensaje.texto, 'Te falta 1 pronóstico de hoy en Asado.');
  assert.equal(de({ m1: { l: 0, v: 0 }, m2: { l: 1, v: 0 } }, hora('18:45')), null);
});

test('API: activar, cambiar, renovar la dirección y desactivar', async () => {
  const { s, pedir, pedirProde } = entorno();
  assert.deepEqual((await pedir('GET', '')).body, { publica: 'pub' });
  const sub = subDe('ana');
  assert.equal((await pedir('PUT', '', { sub, club: null, grupos: [] })).status, 400);
  assert.equal((await pedir('PUT', '', { sub: { endpoint: 'https://malo.test/x' }, club: 'boca' })).status, 400);

  const g = (await pedirProde('POST', 'grupos', { nombre: 'Asado', apodo: 'Ana' })).body;
  const r = await pedir('PUT', '', { sub, club: 'boca', grupos: [{ id: g.grupo.id, clave: g.clave }, { id: g.grupo.id, clave: 'a'.repeat(24) }] });
  assert.deepEqual([r.status, r.body], [200, { club: 'boca', grupos: [g.grupo.id] }]);
  const guardado = JSON.stringify([...s.datos.values()]);
  assert.ok(!guardado.includes(g.clave) && !guardado.includes('1.1.1.1'));

  const nueva = subDe('ana2');
  await pedir('PUT', '', { sub: nueva, club: 'river', grupos: [], anterior: sub.endpoint });
  const subs = [...s.datos].filter(([k]) => k.startsWith('subs/')).map(([, v]) => v.data);
  assert.deepEqual(subs.map((x) => [x.sub.endpoint, x.club]), [[nueva.endpoint, 'river']]);
  await pedir('DELETE', '', { endpoint: nueva.endpoint });
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('subs/')).length, 0);
  assert.equal((await pedir('POST', '/prueba', { endpoint: nueva.endpoint })).status, 404);
});

test('API: tope de suscripciones nuevas por conexión; cambiar una no cuenta', async () => {
  const { pedir } = entorno();
  const primera = subDe('s0');
  for (let i = 0; i < 20; i += 1) assert.equal((await pedir('PUT', '', { sub: i ? subDe(`s${i}`) : primera, club: 'boca' })).status, 200);
  assert.equal((await pedir('PUT', '', { sub: subDe('otra'), club: 'boca' })).status, 429);
  assert.equal((await pedir('PUT', '', { sub: primera, club: 'river' })).status, 200);
});

test('API: la prueba llega, una por minuto, y una vencida se borra', async () => {
  const { s, estado, pedir } = entorno();
  const sub = subDe('ana');
  await pedir('PUT', '', { sub, club: 'boca' });
  assert.equal((await pedir('POST', '/prueba', { endpoint: sub.endpoint })).status, 200);
  assert.equal((await pedir('POST', '/prueba', { endpoint: sub.endpoint })).status, 429);
  assert.equal(estado.enviados.length, 1);
  estado.ahora += 61000;
  estado.falla = 410;
  assert.equal((await pedir('POST', '/prueba', { endpoint: sub.endpoint })).status, 410);
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('subs/')).length, 0);
});

test('envío: a quien juega, una sola vez aunque corran dos a la vez', async () => {
  const { estado, pedir, correr } = entorno();
  await pedir('PUT', '', { sub: subDe('mza'), club: 'godoy-cruz' });
  await pedir('PUT', '', { sub: subDe('bo'), club: 'boca' });
  assert.equal((await correr(hora('12:00'))).enviados, 0);
  await Promise.all([correr(hora('15:50')), correr(hora('15:50'))]);
  await correr(hora('16:05'));
  assert.deepEqual(estado.enviados.map((e) => e.a), ['mza']);
  assert.equal(estado.enviados[0].ttl, 70 * 60);
});

test('envío del prode: solo a quien le falta y sigue en el grupo', async () => {
  const { estado, pedir, pedirProde, correr } = entorno();
  const ana = (await pedirProde('POST', 'grupos', { nombre: 'Asado', apodo: 'Ana' })).body;
  const g = ana.grupo.id;
  const juan = (await pedirProde('POST', `grupos/${g}/unirse`, { apodo: 'Juan' })).body;
  const eva = (await pedirProde('POST', `grupos/${g}/unirse`, { apodo: 'Eva' })).body;
  for (const [n, j] of [['ana', ana], ['juan', juan], ['eva', eva]]) await pedir('PUT', '', { sub: subDe(n), grupos: [{ id: g, clave: j.clave }] });
  const r = await pedirProde('PUT', `grupos/${g}/pronosticos`, { m1: { l: 1, v: 0 }, m2: { l: 1, v: 1 } }, ana.clave);
  assert.equal(r.status, 200);
  await pedirProde('POST', `grupos/${g}/salir`, undefined, eva.clave);
  await correr(hora('16:20'));
  await correr(hora('16:35'));
  assert.deepEqual(estado.enviados.map((e) => [e.a, e.url]), [['juan', `html/prode.html?g=${g}`]]);
});

test('envío: un error pasajero se reintenta; una vencida se borra', async () => {
  const { s, estado, pedir, correr } = entorno();
  await pedir('PUT', '', { sub: subDe('mza'), club: 'godoy-cruz' });
  estado.falla = 500;
  assert.equal((await correr(hora('15:50'))).errores, 1);
  estado.falla = null;
  assert.equal((await correr(hora('16:05'))).enviados, 1);
  await pedir('PUT', '', { sub: subDe('vieja'), club: 'godoy-cruz' });
  estado.falla = 410;
  assert.equal((await correr(hora('16:20'))).vencidas, 1);
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('subs/')).length, 1);
});

test('web-push arma el pedido cifrado y firmado con las claves generadas', () => {
  const claves = generarReal();
  const d = webpush.generateRequestDetails(subDe('x'), '{"titulo":"hola"}', { TTL: 60, vapidDetails: { subject: 'https://sitio.test', publicKey: claves.publica, privateKey: claves.privada } });
  assert.match(d.headers.Authorization, /^vapid t=/);
  assert.equal(d.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(!d.body.toString().includes('hola'));
});

test('página: manda solo lo elegido y la firma cambia con el club, los grupos o la dirección', () => {
  const grupos = [{ id: 'b', clave: 'kb', nombre: 'B' }, { id: 'a', clave: 'ka' }];
  const todo = pedidoDe({ partido: true, prode: true }, { id: 'boca' }, grupos);
  assert.deepEqual(todo, { club: 'boca', grupos: [{ id: 'b', clave: 'kb' }, { id: 'a', clave: 'ka' }] });
  assert.deepEqual(pedidoDe({ partido: false, prode: false }, { id: 'boca' }, grupos), { club: null, grupos: [] });
  assert.deepEqual(pedidoDe({ partido: true, prode: true }, null, []), { club: null, grupos: [] });
  const f = firmaDe('e', todo);
  assert.equal(f, firmaDe('e', pedidoDe({ partido: true, prode: true }, { id: 'boca' }, [...grupos].reverse())));
  assert.notEqual(f, firmaDe('e2', todo));
  assert.notEqual(f, firmaDe('e', { ...todo, club: 'river' }));
  assert.ok(!f.includes('ka'));
});

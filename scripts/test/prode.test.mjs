// Tests del prode: reglas (JavaScript/lib/prode.js) y API (netlify/lib/prode-api.mjs) con un
// store en memoria que imita Netlify Blobs (get, getWithMetadata, setJSON con onlyIfNew/onlyIfMatch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  armarTabla, bloqueado, claveApodo, golesValidos, idDeGrupo, limpiarApodo, limpiarNombre, puntos,
  pronosticosVisibles, resultadoFinal,
} from '../../JavaScript/lib/prode.js';
import { crearApi, storeDelProde } from '../../netlify/lib/prode-api.mjs';

const partido = (id, date, status = 'programado', score = null) => ({
  id, date, status, score, home: { id: 'a', name: 'A' }, away: { id: 'b', name: 'B' },
});

// --- Reglas -----------------------------------------------------------------------------------

test('puntos: exacto 3, acierto 1, error 0, sin datos null', () => {
  assert.equal(puntos({ l: 2, v: 1 }, { home: 2, away: 1 }), 3);
  assert.equal(puntos({ l: 3, v: 0 }, { home: 2, away: 1 }), 1);
  assert.equal(puntos({ l: 1, v: 1 }, { home: 0, away: 0 }), 1);
  assert.equal(puntos({ l: 0, v: 0 }, { home: 0, away: 0 }), 3);
  assert.equal(puntos({ l: 0, v: 1 }, { home: 2, away: 1 }), 0);
  assert.equal(puntos({ l: 1, v: 1 }, { home: 2, away: 1 }), 0);
  assert.equal(puntos(null, { home: 2, away: 1 }), null);
  assert.equal(puntos({ l: 2, v: 1 }, undefined), null);
});

test('resultadoFinal: solo finalizados con marcador', () => {
  assert.deepEqual(resultadoFinal(partido('1', '2027-01-01T20:00:00-03:00', 'finalizado', { home: 1, away: 0 })), { home: 1, away: 0 });
  assert.equal(resultadoFinal(partido('1', '2027-01-01T20:00:00-03:00', 'en-juego', { home: 1, away: 0 })), null);
  assert.equal(resultadoFinal(partido('1', '2027-01-01T20:00:00-03:00', 'postergado')), null);
  assert.equal(resultadoFinal(partido('1', '2027-01-01T20:00:00-03:00', 'finalizado')), null);
});

test('bloqueado: a la hora de inicio, por estado o sin fecha', () => {
  const inicio = Date.parse('2027-01-25T21:00:00-03:00');
  const p = partido('1', '2027-01-25T21:00:00-03:00');
  assert.equal(bloqueado(p, inicio - 1), false);
  assert.equal(bloqueado(p, inicio), true);
  assert.equal(bloqueado({ ...p, status: 'en-juego' }, inicio - 3600e3), true);
  assert.equal(bloqueado({ ...p, status: 'suspendido' }, inicio - 3600e3), true);
  assert.equal(bloqueado({ ...p, status: 'postergado' }, inicio - 3600e3), false);
  assert.equal(bloqueado({ ...p, date: 'x' }, 0), true);
  assert.equal(bloqueado(undefined, 0), true);
  // Hora a confirmar (00:00): se cierra al empezar el día.
  const sinHora = partido('2', '2027-01-26T00:00:00-03:00');
  assert.equal(bloqueado(sinHora, Date.parse('2027-01-25T23:59:00-03:00')), false);
  assert.equal(bloqueado(sinHora, Date.parse('2027-01-26T00:00:00-03:00')), true);
});

test('armarTabla: puntos, desempate por exactos y aciertos, posición compartida', () => {
  const miembros = [{ id: 'x', apodo: 'Zeta' }, { id: 'y', apodo: 'Ana' }, { id: 'z', apodo: 'Beto' }, { id: 'w', apodo: 'Caro' }];
  const resultados = { m1: { home: 2, away: 1 }, m2: { home: 0, away: 0 }, m3: { home: 1, away: 3 } };
  const pron = {
    x: { m1: { l: 2, v: 1 }, m2: { l: 1, v: 0 } }, // 3 + 0 = 3 (1 exacto)
    y: { m1: { l: 1, v: 0 }, m2: { l: 1, v: 1 }, m3: { l: 0, v: 1 } }, // 1+1+1 = 3 (0 exactos)
    z: { m1: { l: 2, v: 1 }, m2: { l: 2, v: 2 }, futuro: { l: 1, v: 0 } }, // 3+1 = 4
    w: { m1: { l: 2, v: 1 }, m2: { l: 1, v: 0 } }, // igual que x
  };
  const t = armarTabla(miembros, pron, resultados);
  assert.deepEqual(t.map((f) => [f.apodo, f.pos, f.pts, f.exactos, f.aciertos, f.jugados]), [
    ['Beto', 1, 4, 1, 1, 2],
    ['Caro', 2, 3, 1, 0, 2],
    ['Zeta', 2, 3, 1, 0, 2],
    ['Ana', 4, 3, 0, 3, 3],
  ]);
});

test('pronosticosVisibles: solo de partidos cerrados', () => {
  const ahora = Date.parse('2027-01-25T22:00:00-03:00');
  const partidos = [partido('m1', '2027-01-25T21:00:00-03:00'), partido('m2', '2027-01-26T21:00:00-03:00')];
  const pron = { x: { m1: { l: 1, v: 0, t: 'algo' }, m2: { l: 2, v: 2 } }, y: { m1: { l: 0, v: 0 } } };
  assert.deepEqual(pronosticosVisibles(pron, partidos, ahora), { m1: { x: { l: 1, v: 0 }, y: { l: 0, v: 0 } } });
});

test('validaciones de goles, apodo, nombre e id de grupo', () => {
  assert.equal(golesValidos(0), 0);
  assert.equal(golesValidos(20), 20);
  for (const malo of [-1, 21, 1.5, '2', null, undefined, NaN]) assert.equal(golesValidos(malo), null);
  assert.equal(limpiarApodo('  Facu   V  '), 'Facu V');
  assert.equal(limpiarApodo('F'), null);
  assert.equal(limpiarApodo('x'.repeat(21)), null);
  assert.equal(limpiarNombre(''), null);
  assert.equal(limpiarNombre('Los del asado'), 'Los del asado');
  assert.equal(claveApodo('Facú'), claveApodo(' facu '));
  assert.equal(idDeGrupo('https://hinchadeprimera.netlify.app/html/prode.html?g=abcd2345'), 'abcd2345');
  assert.equal(idDeGrupo(' ABCD2345 '), 'abcd2345');
  assert.equal(idDeGrupo('abc'), null);
  assert.equal(idDeGrupo('https://x.com/?g=../../a'), null);
});

// --- API ----------------------------------------------------------------------------------------

function storeEnMemoria() {
  const datos = new Map();
  let n = 0;
  return {
    datos,
    async get(key) {
      return datos.has(key) ? structuredClone(datos.get(key).data) : null;
    },
    async getWithMetadata(key) {
      const d = datos.get(key);
      return d ? { data: structuredClone(d.data), etag: d.etag, metadata: {} } : null;
    },
    async setJSON(key, data, { onlyIfNew, onlyIfMatch } = {}) {
      const actual = datos.get(key);
      if (onlyIfNew && actual) return { modified: false };
      if (onlyIfMatch && actual?.etag !== onlyIfMatch) return { modified: false };
      n += 1;
      datos.set(key, { data: structuredClone(data), etag: `e${n}` });
      return { modified: true, etag: `e${n}` };
    },
    async delete(key) {
      datos.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { blobs: [...datos.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, etag: datos.get(key).etag })), directories: [] };
    },
  };
}

function entorno() {
  const s = storeEnMemoria();
  const estado = {
    ahora: Date.parse('2027-01-24T12:00:00-03:00'),
    partidos: [
      partido('m1', '2027-01-24T19:00:00-03:00'),
      partido('m2', '2027-01-25T21:00:00-03:00'),
    ],
  };
  const api = crearApi({ store: () => s, partidos: async () => estado.partidos, ahora: () => estado.ahora });
  const pedir = async (method, ruta, cuerpo, clave) => {
    const res = await api(new Request(`https://sitio.test/api/prode/${ruta}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(clave ? { Authorization: `Bearer ${clave}` } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    }));
    return { status: res.status, body: await res.json() };
  };
  return { s, estado, pedir };
}

test('API: crear, unirse, apodo repetido, recuperar', async () => {
  const { s, pedir } = entorno();
  const creado = await pedir('POST', 'grupos', { nombre: 'Los del asado', apodo: 'Facu' });
  assert.equal(creado.status, 201);
  const g = creado.body.grupo.id;
  assert.match(g, /^[a-z0-9]{8}$/);
  assert.match(creado.body.clave, /^[a-z0-9]{24}$/);
  // La clave no se guarda en claro.
  assert.ok(!JSON.stringify([...s.datos.values()]).includes(creado.body.clave));

  const juan = await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Juan' });
  assert.equal(juan.status, 201);
  assert.equal((await pedir('POST', `grupos/${g}/unirse`, { apodo: 'facú' })).status, 409);
  assert.equal((await pedir('POST', `grupos/${g}/unirse`, { apodo: 'J' })).status, 400);

  const rec = await pedir('POST', `grupos/${g}/recuperar`, { clave: juan.body.clave.toUpperCase() });
  assert.equal(rec.status, 200);
  assert.equal(rec.body.jugador.apodo, 'Juan');
  assert.equal((await pedir('POST', `grupos/${g}/recuperar`, { clave: 'a'.repeat(24) })).status, 404);

  const ver = await pedir('GET', `grupos/${g}`);
  assert.deepEqual(ver.body.miembros.map((m) => m.apodo), ['Facu', 'Juan']);
  assert.equal(ver.body.yo, null);
  assert.equal(ver.body.mios, null);
  assert.equal(JSON.stringify(ver.body).includes('hash'), false);

  assert.equal((await pedir('GET', 'grupos/noexiste')).status, 404);
  assert.equal((await pedir('GET', 'grupos/abcd2345')).status, 404);
});

test('API: pronósticos, bloqueo, visibilidad y puntaje', async () => {
  const { estado, pedir } = entorno();
  const facu = (await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' })).body;
  const g = facu.grupo.id;
  const juan = (await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Juan' })).body;

  assert.equal((await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 1, v: 0 } })).status, 401);

  const r1 = await pedir('PUT', `grupos/${g}/pronosticos`, {
    m1: { l: 2, v: 1 }, m2: { l: 0, v: 0 }, m9: { l: 1, v: 1 }, x: { l: -1, v: 0 },
  }, facu.clave);
  assert.deepEqual(r1.body, { guardados: ['m1', 'm2'], rechazados: ['m9', 'x'] });
  await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 0, v: 1 } }, juan.clave);

  // Antes del partido: cada uno ve los suyos, nadie ve los ajenos.
  let ver = await pedir('GET', `grupos/${g}`, undefined, juan.clave);
  assert.deepEqual(ver.body.mios, { m1: { l: 0, v: 1 } });
  assert.deepEqual(ver.body.visibles, {});

  // Empezó m1: ya no se cambia y se ven los de todos.
  estado.ahora = Date.parse('2027-01-24T19:00:00-03:00');
  const tarde = await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 2, v: 1 }, m2: { l: 1, v: 1 } }, juan.clave);
  assert.deepEqual(tarde.body, { guardados: ['m2'], rechazados: ['m1'] });
  ver = await pedir('GET', `grupos/${g}`, undefined, facu.clave);
  assert.deepEqual(ver.body.visibles, { m1: { [facu.jugador.id]: { l: 2, v: 1 }, [juan.jugador.id]: { l: 0, v: 1 } } });

  // Termina 2-1: Facu exacto.
  estado.partidos = [partido('m1', '2027-01-24T19:00:00-03:00', 'finalizado', { home: 2, away: 1 }), estado.partidos[1]];
  ver = await pedir('GET', `grupos/${g}`);
  assert.deepEqual(ver.body.tabla.map((f) => [f.apodo, f.pts, f.exactos]), [['Facu', 3, 1], ['Juan', 0, 0]]);

  // Cambia el torneo (m1 ya no está en fixtures.json): los puntos quedan por el archivo de resultados.
  estado.partidos = [partido('n1', '2027-07-20T21:00:00-03:00')];
  ver = await pedir('GET', `grupos/${g}`);
  assert.equal(ver.body.tabla[0].pts, 3);
});

test('API: dos que se suman a la vez no se pisan', async () => {
  const { s, pedir } = entorno();
  const g = (await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' })).body.grupo.id;
  // Simula que otro escribió entre la lectura y la escritura: el primer setJSON condicional falla.
  const original = s.setJSON.bind(s);
  let primera = true;
  s.setJSON = async (key, data, op) => {
    if (primera && op?.onlyIfMatch) {
      primera = false;
      const otro = await s.get(key);
      otro.miembros.push({ id: 'zzzzzz', apodo: 'Otro', hash: 'h' });
      await original(key, otro);
    }
    return original(key, data, op);
  };
  assert.equal((await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Juan' })).status, 201);
  const ver = await pedir('GET', `grupos/${g}`);
  assert.deepEqual(ver.body.miembros.map((m) => m.apodo), ['Facu', 'Otro', 'Juan']);
});

test('API: salir y borrar el grupo', async () => {
  const { s, pedir } = entorno();
  const facu = (await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' })).body;
  const g = facu.grupo.id;
  assert.equal(facu.grupo.creador, facu.jugador.id);
  const juan = (await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Juan' })).body;
  const ana = (await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Ana' })).body;
  await pedir('PUT', `grupos/${g}/pronosticos`, { m2: { l: 1, v: 0 } }, juan.clave);
  await pedir('PUT', `grupos/${g}/pronosticos`, { m2: { l: 2, v: 0 } }, ana.clave);

  // Solo el creador borra; el creador no sale; sin clave, nada.
  assert.equal((await pedir('DELETE', `grupos/${g}`, undefined, juan.clave)).status, 403);
  assert.equal((await pedir('POST', `grupos/${g}/salir`, undefined, facu.clave)).status, 409);
  assert.equal((await pedir('POST', `grupos/${g}/salir`)).status, 401);

  // Juan sale: se van él y sus pronósticos.
  assert.equal((await pedir('POST', `grupos/${g}/salir`, undefined, juan.clave)).status, 200);
  assert.equal(s.datos.has(`pron/${g}/${juan.jugador.id}`), false);
  const ver = await pedir('GET', `grupos/${g}`, undefined, juan.clave);
  assert.deepEqual(ver.body.miembros.map((m) => m.apodo), ['Facu', 'Ana']);
  assert.equal(ver.body.yo, null);

  // Facu borra: no queda nada del grupo.
  assert.equal((await pedir('DELETE', `grupos/${g}`, undefined, facu.clave)).status, 200);
  assert.deepEqual([...s.datos.keys()].filter((k) => k.includes(g)), []);
  assert.equal((await pedir('GET', `grupos/${g}`)).status, 404);
});

test('API: un grupo guardado sin creador lo toma del primer jugador', async () => {
  const { s, pedir } = entorno();
  const facu = (await pedir('POST', 'grupos', { nombre: 'Prueba', apodo: 'Facu' })).body;
  const g = facu.grupo.id;
  const juan = (await pedir('POST', `grupos/${g}/unirse`, { apodo: 'Juan' })).body;
  const viejo = await s.get(`grupos/${g}`);
  delete viejo.creador;
  await s.setJSON(`grupos/${g}`, viejo);
  assert.equal((await pedir('GET', `grupos/${g}`)).body.grupo.creador, facu.jugador.id);
  assert.equal((await pedir('DELETE', `grupos/${g}`, undefined, juan.clave)).status, 403);
  assert.equal((await pedir('DELETE', `grupos/${g}`, undefined, facu.clave)).status, 200);
});

// Store por contexto: los deploys de vista previa y de rama no tocan los grupos de producción.
test('storeDelProde: producción (o contexto desconocido) usa el store del sitio; cualquier otro deploy, uno propio', () => {
  const llamadas = [];
  const blobs = {
    getStore: (o) => { llamadas.push(['sitio', o]); return 'sitio'; },
    getDeployStore: (o) => { llamadas.push(['deploy', o]); return 'deploy'; },
  };
  const opciones = { name: 'prode', consistency: 'strong' };
  assert.equal(storeDelProde({ deploy: { context: 'production' } }, blobs), 'sitio');
  assert.equal(storeDelProde(undefined, blobs), 'sitio');
  assert.equal(storeDelProde({}, blobs), 'sitio');
  assert.equal(storeDelProde({ deploy: { context: 'deploy-preview' } }, blobs), 'deploy');
  assert.equal(storeDelProde({ deploy: { context: 'branch-deploy' } }, blobs), 'deploy');
  assert.equal(storeDelProde({ deploy: { context: 'dev' } }, blobs), 'deploy');
  // Los otros contextos de Netlify: Preview Server y ramas con contexto propio (por ejemplo staging).
  assert.equal(storeDelProde({ deploy: { context: 'preview-server' } }, blobs), 'deploy');
  assert.equal(storeDelProde({ deploy: { context: 'staging' } }, blobs), 'deploy');
  assert.deepEqual(llamadas.map(([, o]) => o), Array(8).fill(opciones));
});

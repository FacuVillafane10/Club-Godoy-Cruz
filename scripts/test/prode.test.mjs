// Tests del prode: reglas (JavaScript/lib/prode.js) y API (netlify/lib/prode-api.mjs) con un
// store en memoria que imita Netlify Blobs (get, getWithMetadata, setJSON con onlyIfNew/onlyIfMatch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  armarTabla, bloqueado, claveApodo, evolucion, golesValidos, idDeGrupo, limpiarApodo, limpiarNombre, pendientes, puntos,
  pronosticosVisibles, resultadoFinal, resumenFecha, textoFecha, textoResumen,
} from '../../JavaScript/lib/prode.js';
import { copiaDe, guardarCopia, olvidarGrupo, ErrorApi, crearGrupo as crearGrupoCliente } from '../../JavaScript/prode/api.js';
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
  // Un partido con cierre registrado sigue visible aunque el fixture lo muestre abierto.
  assert.deepEqual(pronosticosVisibles(pron, partidos, ahora, { m2: '2027-01-24T19:00:00.000Z' }),
    { m1: { x: { l: 1, v: 0 }, y: { l: 0, v: 0 } }, m2: { x: { l: 2, v: 2 } } });
});

// Dos fechas: la 1 terminada y la 2 con un partido por jugar.
const MIEMBROS = [{ id: 'x', apodo: 'Ana' }, { id: 'y', apodo: 'Beto' }];
const RONDAS = [
  { ronda: 'Fecha 1', partidos: [partido('m1', '2027-01-24T19:00:00-03:00'), partido('m2', '2027-01-25T19:00:00-03:00')] },
  { ronda: 'Fecha 2', partidos: [partido('m3', '2027-01-31T19:00:00-03:00'), partido('m4', '2027-02-01T19:00:00-03:00')] },
];
const RESULTADOS = { m1: { home: 1, away: 0 }, m2: { home: 0, away: 0 }, m3: { home: 2, away: 2 } };
const VISIBLES = {
  m1: { x: { l: 1, v: 0 }, y: { l: 2, v: 0 } }, // Ana 3, Beto 1
  m2: { x: { l: 1, v: 0 }, y: { l: 1, v: 1 } }, // Ana 0, Beto 1
  m3: { x: { l: 1, v: 0 }, y: { l: 2, v: 2 } }, // Ana 0, Beto 3
};

test('fecha: ganador, parcial, empate y nadie', () => {
  const de = (partidos, visibles = VISIBLES) => textoFecha(resumenFecha(MIEMBROS, visibles, partidos, RESULTADOS));
  assert.equal(de(RONDAS[0].partidos), 'Ganó la fecha: Ana, con 3 puntos.');
  assert.equal(de(RONDAS[1].partidos), 'Va ganando la fecha: Beto, con 3 puntos. Falta 1 partido.');
  assert.equal(de(RONDAS[0].partidos, { m1: { x: { l: 2, v: 1 }, y: { l: 3, v: 0 } } }), 'Ganaron la fecha: Ana y Beto, con 1 punto.');
  assert.equal(de(RONDAS[0].partidos, {}), 'Nadie sumó en esta fecha.');
  assert.equal(de([RONDAS[1].partidos[1]]), null);
});

test('evolución: la última posición es la de la tabla, también con puntos de un torneo anterior', () => {
  assert.deepEqual(evolucion(MIEMBROS, VISIBLES, RONDAS, RESULTADOS), [
    { ronda: 'Fecha 1', posiciones: { x: 1, y: 2 } },
    { ronda: 'Fecha 2', posiciones: { x: 2, y: 1 } },
  ]);
  const viejo = { v1: { home: 1, away: 0 }, v2: { home: 1, away: 0 }, ...RESULTADOS };
  const conViejo = { v1: { x: { l: 1, v: 0 } }, v2: { x: { l: 1, v: 0 } }, ...VISIBLES };
  assert.deepEqual(evolucion(MIEMBROS, conViejo, RONDAS, viejo).at(-1).posiciones, { x: 1, y: 2 });
});

test('pendientes: la primera fecha abierta, sin los cerrados ni los ya pronosticados', () => {
  const t = Date.parse('2027-01-24T20:00:00-03:00');
  assert.deepEqual(pendientes(RONDAS, {}, t), { ronda: 'Fecha 1', faltan: 1, cierra: RONDAS[0].partidos[1] });
  assert.deepEqual(pendientes(RONDAS, { m2: { l: 0, v: 0 } }, t), { ronda: 'Fecha 1', faltan: 0, cierra: null });
  assert.equal(pendientes(RONDAS, {}, t, { m2: 'x' }).ronda, 'Fecha 2');
  assert.equal(pendientes(RONDAS, {}, Date.parse('2027-03-01')), null);
  // Un postergado de la fecha 1, para marzo, no tapa la fecha 2.
  const conPostergado = [{ ronda: 'Fecha 1', partidos: [partido('m2', '2027-03-10T19:00:00-03:00', 'postergado')] }, RONDAS[1]];
  assert.deepEqual(pendientes(conPostergado, {}, t), { ronda: 'Fecha 2', faltan: 2, cierra: RONDAS[1].partidos[0] });
});

test('resumen para WhatsApp', () => {
  const tabla = [{ pos: 1, apodo: 'Beto', pts: 5 }, { pos: 2, apodo: 'Ana', pts: 1 }];
  const fecha = resumenFecha(MIEMBROS, VISIBLES, RONDAS[1].partidos, RESULTADOS);
  assert.equal(textoResumen({ nombre: 'Los del asado', tabla, ronda: 'Fecha 2', fecha }),
    '*Prode Los del asado*\nFecha 2: Va ganando la fecha: Beto, con 3 puntos. Falta 1 partido.\n\n*Tabla*\n1. Beto: 5 puntos\n2. Ana: 1 punto');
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
    ip: undefined,
    ahora: Date.parse('2027-01-24T12:00:00-03:00'),
    partidos: [
      partido('m1', '2027-01-24T19:00:00-03:00'),
      partido('m2', '2027-01-25T21:00:00-03:00'),
    ],
  };
  const api = crearApi({
    store: () => s, partidos: async () => estado.partidos, ahora: () => estado.ahora, ip: () => estado.ip,
  });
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

// Copia de todo el store, para comprobar que un pedido rechazado no cambió nada.
const foto = (s) => JSON.stringify([...s.datos.entries()].sort(([a], [b]) => a.localeCompare(b)));
const ERROR_TOPE = 'Ya se crearon 5 grupos desde esta conexión hoy. Probá de nuevo mañana.';

test('API: tope de 5 grupos por IP por día (día de Argentina), sin guardar la IP', async () => {
  const { s, estado, pedir } = entorno();
  estado.ip = '203.0.113.7';
  // 20:00 en Argentina = 23:00 UTC del mismo día.
  estado.ahora = Date.parse('2027-01-24T20:00:00-03:00');
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await pedir('POST', 'grupos', { nombre: `G${i}`, apodo: 'Facu' })).status, 201);
  }
  // 22:00 en Argentina ya es el 25 en UTC, pero sigue siendo el 24 acá: el sexto se rechaza.
  estado.ahora = Date.parse('2027-01-24T22:00:00-03:00');
  const antes = foto(s);
  const sexto = await pedir('POST', 'grupos', { nombre: 'G6', apodo: 'Facu' });
  assert.equal(sexto.status, 429);
  assert.deepEqual(sexto.body, { error: ERROR_TOPE });
  assert.equal(foto(s), antes);
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('grupos/')).length, 5);
  // Un pedido inválido no gasta cupo ni cambia el error de validación.
  assert.equal((await pedir('POST', 'grupos', { nombre: '', apodo: 'Facu' })).status, 400);

  // Otra IP no comparte el cupo.
  estado.ip = '198.51.100.9';
  assert.equal((await pedir('POST', 'grupos', { nombre: 'Otro', apodo: 'Ana' })).status, 201);
  // Al día siguiente (Argentina) la primera vuelve a tener cupo.
  estado.ip = '203.0.113.7';
  estado.ahora = Date.parse('2027-01-25T00:00:01-03:00');
  assert.equal((await pedir('POST', 'grupos', { nombre: 'G7', apodo: 'Facu' })).status, 201);

  // La IP nunca se guarda en claro (ni en las claves ni en los datos).
  const todo = JSON.stringify([...s.datos.entries()]);
  assert.equal(todo.includes('203.0.113.7'), false);
  assert.equal(todo.includes('198.51.100.9'), false);
});

test('API: sin IP conocida no se frena la creación de grupos', async () => {
  const { s, pedir } = entorno();
  for (let i = 0; i < 7; i += 1) {
    assert.equal((await pedir('POST', 'grupos', { nombre: `G${i}`, apodo: 'Facu' })).status, 201);
  }
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('grupos/')).length, 7);
});

test('API: el contador de grupos no se pisa con dos pedidos a la vez', async () => {
  const { s, estado, pedir } = entorno();
  estado.ip = '203.0.113.7';
  for (let i = 0; i < 4; i += 1) await pedir('POST', 'grupos', { nombre: `G${i}`, apodo: 'Facu' });
  // Otro pedido de la misma IP crea el quinto entre la lectura y la escritura del contador.
  const original = s.setJSON.bind(s);
  let primera = true;
  s.setJSON = async (key, data, op) => {
    if (primera && !key.startsWith('grupos/') && (op?.onlyIfMatch || op?.onlyIfNew)) {
      primera = false;
      s.setJSON = original;
      assert.equal((await pedir('POST', 'grupos', { nombre: 'G4', apodo: 'Ana' })).status, 201);
    }
    return original(key, data, op);
  };
  const r = await pedir('POST', 'grupos', { nombre: 'G5', apodo: 'Facu' });
  assert.equal(r.status, 429);
  assert.deepEqual(r.body, { error: ERROR_TOPE });
  assert.equal(primera, false);
  assert.equal([...s.datos.keys()].filter((k) => k.startsWith('grupos/')).length, 5);
});

test('API: un partido cerrado no se reabre aunque el fixture lo reprograme', async () => {
  const { s, estado, pedir } = entorno();
  const facu = (await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' })).body;
  const g = facu.grupo.id;
  await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 2, v: 1 }, m2: { l: 0, v: 0 } }, facu.clave);

  // Empieza m1: el servidor lo ve cerrado una vez (al mostrar el grupo) y lo registra.
  estado.ahora = Date.parse('2027-01-24T19:05:00-03:00');
  let ver = await pedir('GET', `grupos/${g}`, undefined, facu.clave);
  assert.deepEqual(ver.body.visibles, { m1: { [facu.jugador.id]: { l: 2, v: 1 } } });
  assert.deepEqual(ver.body.cierres, { m1: new Date(estado.ahora).toISOString() });

  // ESPN lo pasa a postergado con fecha nueva: sigue cerrado y visible; m2 (nunca cerrado) sigue abierto.
  estado.partidos = [partido('m1', '2027-02-10T21:00:00-03:00', 'postergado'), estado.partidos[1]];
  const pron = `pron/${g}/${facu.jugador.id}`;
  const antes = JSON.stringify(s.datos.get(pron));
  const r = await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 0, v: 3 } }, facu.clave);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { guardados: [], rechazados: ['m1'] });
  assert.equal(JSON.stringify(s.datos.get(pron)), antes);
  ver = await pedir('GET', `grupos/${g}`, undefined, facu.clave);
  assert.deepEqual(ver.body.visibles, { m1: { [facu.jugador.id]: { l: 2, v: 1 } } });
  assert.deepEqual(ver.body.mios, { m1: { l: 2, v: 1 }, m2: { l: 0, v: 0 } });

  // Lo mismo si vuelve a 'programado' con fecha futura; el cierre registrado no cambia de hora.
  estado.partidos = [partido('m1', '2027-02-10T21:00:00-03:00'), estado.partidos[1]];
  estado.ahora = Date.parse('2027-01-24T20:00:00-03:00');
  const r2 = await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 0, v: 3 }, m2: { l: 1, v: 1 } }, facu.clave);
  assert.deepEqual(r2.body, { guardados: ['m2'], rechazados: ['m1'] });
  ver = await pedir('GET', `grupos/${g}`, undefined, facu.clave);
  assert.deepEqual(ver.body.visibles, { m1: { [facu.jugador.id]: { l: 2, v: 1 } } });
  assert.deepEqual(ver.body.mios, { m1: { l: 2, v: 1 }, m2: { l: 1, v: 1 } });
  assert.deepEqual(ver.body.cierres, { m1: new Date(Date.parse('2027-01-24T19:05:00-03:00')).toISOString() });
});

test('API: el cierre se registra también al guardar, sin que nadie haya mirado el grupo', async () => {
  const { estado, pedir } = entorno();
  const facu = (await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' })).body;
  const g = facu.grupo.id;
  estado.ahora = Date.parse('2027-01-24T19:00:00-03:00');
  assert.deepEqual((await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 1, v: 1 } }, facu.clave)).body,
    { guardados: [], rechazados: ['m1'] });
  estado.partidos = [partido('m1', '2027-02-10T21:00:00-03:00'), estado.partidos[1]];
  assert.deepEqual((await pedir('PUT', `grupos/${g}/pronosticos`, { m1: { l: 1, v: 1 } }, facu.clave)).body,
    { guardados: [], rechazados: ['m1'] });
});

test('API: un store anterior (sin cierres ni contadores) sigue funcionando', async () => {
  const { s, estado, pedir } = entorno();
  estado.ip = '203.0.113.7';
  // Datos como los de producción antes del cambio: grupo, pronósticos y resultados.
  const hash = 'f'.repeat(64);
  await s.setJSON('grupos/abcd2345', { id: 'abcd2345', nombre: 'Viejo', creado: '2026-01-01T00:00:00.000Z', miembros: [{ id: 'aaaaaa', apodo: 'Facu', hash, desde: '2026-01-01T00:00:00.000Z' }] });
  await s.setJSON('pron/abcd2345/aaaaaa', { m0: { l: 1, v: 0, t: '2026-01-01T00:00:00.000Z' } });
  await s.setJSON('resultados', { m0: { home: 1, away: 0 } });
  const ver = await pedir('GET', 'grupos/abcd2345');
  assert.equal(ver.status, 200);
  assert.deepEqual(ver.body.tabla.map((f) => [f.apodo, f.pts]), [['Facu', 3]]);
  assert.deepEqual(ver.body.cierres, {});
  assert.equal((await pedir('POST', 'grupos/abcd2345/unirse', { apodo: 'Juan' })).status, 201);
  const juan = (await pedir('POST', 'grupos/abcd2345/unirse', { apodo: 'Ana' })).body;
  assert.deepEqual((await pedir('PUT', 'grupos/abcd2345/pronosticos', { m2: { l: 1, v: 0 } }, juan.clave)).body,
    { guardados: ['m2'], rechazados: [] });
  assert.equal((await pedir('POST', 'grupos', { nombre: 'Nuevo', apodo: 'Facu' })).status, 201);
});

// Rate limit de Netlify: se lee del archivo porque la función importa @netlify/blobs (no está en
// los tests) y Netlify exige que `config` sea literal.
test('función de Netlify: rate limit por IP y dominio, ventana de hasta 180 s', async () => {
  const fuente = await readFile(new URL('../../netlify/functions/prode.mjs', import.meta.url), 'utf8');
  const bloque = /rateLimit:\s*\{([^}]*)\}/.exec(fuente)?.[1] ?? '';
  assert.match(bloque, /aggregateBy:\s*\[\s*'ip',\s*'domain'\s*\]/);
  const tamano = Number(/windowSize:\s*(\d+)/.exec(bloque)?.[1]);
  const limite = Number(/windowLimit:\s*(\d+)/.exec(bloque)?.[1]);
  assert.ok(tamano > 0 && tamano <= 180, `windowSize ${tamano}`);
  assert.ok(limite >= 60, `windowLimit ${limite}`);
  assert.match(fuente, /ip:\s*\(\)\s*=>\s*context\?\.ip/);
});

test('cliente: un 429 muestra un aviso claro en castellano', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const fallo = async (pedido) => {
    try {
      await pedido;
    } catch (e) {
      return e;
    }
    return null;
  };
  // El rate limit de Netlify responde 429 sin el JSON de la API.
  globalThis.fetch = async () => new Response('Too Many Requests', { status: 429 });
  let e = await fallo(crearGrupoCliente('G', 'Facu'));
  assert.ok(e instanceof ErrorApi);
  assert.equal(e.status, 429);
  assert.equal(e.message, 'Demasiados pedidos seguidos. Esperá un minuto y probá de nuevo.');
  // El tope diario trae su propio mensaje: se muestra ese.
  globalThis.fetch = async () => new Response(JSON.stringify({ error: ERROR_TOPE }), { status: 429 });
  e = await fallo(crearGrupoCliente('G', 'Facu'));
  assert.equal(e.message, ERROR_TOPE);
  // Otros errores sin mensaje siguen como antes.
  globalThis.fetch = async () => new Response('x', { status: 502 });
  e = await fallo(crearGrupoCliente('G', 'Facu'));
  assert.equal(e.message, 'Algo falló (HTTP 502).');
  assert.equal(e.status, 502);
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

test('API: ver el grupo pide el fixture y los pronósticos sin esperar uno al otro', async () => {
  const { s, pedir } = entorno();
  const { body: { grupo, clave } } = await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' });
  let soltarGrupo;
  let soltarPartidos;
  const pedidos = [];
  const anotado = {
    ...s,
    getWithMetadata: async (k, o) => {
      if (k.startsWith('grupos/')) await new Promise((r) => { soltarGrupo = r; });
      return s.getWithMetadata(k, o);
    },
    get: async (k, o) => { pedidos.push(k); return s.get(k, o); },
  };
  const api = crearApi({
    store: () => anotado,
    partidos: () => { pedidos.push('partidos'); return new Promise((r) => { soltarPartidos = () => r([]); }); },
  });
  const vuelta = () => new Promise((r) => { setTimeout(r, 10); });
  const res = api(new Request(`https://sitio.test/api/prode/grupos/${grupo.id}`, { headers: { Authorization: `Bearer ${clave}` } }));
  await vuelta();
  assert.deepEqual(pedidos, ['partidos'], 'el fixture no espera al grupo');
  soltarGrupo();
  await vuelta();
  assert.ok(pedidos.some((k) => k.startsWith('pron/')), 'los pronósticos no esperan al fixture');
  soltarPartidos();
  assert.equal((await res).status, 200);
});

test('API: si el fixture no se puede leer, un grupo que no existe da 404 y uno que existe 500', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { s, pedir } = entorno();
  const { body: { grupo } } = await pedir('POST', 'grupos', { nombre: 'G', apodo: 'Facu' });
  const api = crearApi({ store: () => s, partidos: async () => { throw new Error('sin fixture'); } });
  assert.equal((await api(new Request('https://sitio.test/api/prode/grupos/zzzzzzzz'))).status, 404);
  assert.equal((await api(new Request(`https://sitio.test/api/prode/grupos/${grupo.id}`))).status, 500);
});

test('cliente: la copia del grupo es del mismo jugador y se borra al olvidarlo', (t) => {
  const guardado = new Map();
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) },
  });
  t.after(() => { if (antes) Object.defineProperty(globalThis, 'localStorage', antes); else delete globalThis.localStorage; });
  const datos = { yo: { id: 'j1' }, mios: {} };
  guardarCopia('g1', datos);
  assert.deepEqual(copiaDe({ id: 'g1', jugador: { id: 'j1' } }), datos);
  assert.equal(copiaDe({ id: 'g1', jugador: { id: 'j2' } }), null);
  assert.equal(copiaDe({ id: 'g2', jugador: { id: 'j1' } }), null);
  olvidarGrupo('g1');
  assert.equal(copiaDe({ id: 'g1', jugador: { id: 'j1' } }), null);
});

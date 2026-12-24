// API del prode (html/prode.html), sin dependencias: netlify/functions/prode.mjs le pasa el store
// de Netlify Blobs (storeDelProde: el del sitio en producción, uno por deploy en las vistas previas)
// y los tests uno en memoria (scripts/test/prode.test.mjs).
//
// Sin login: cada jugador tiene una clave secreta que guarda su navegador; acá se guarda solo su hash.
//
//   POST /api/prode/grupos                    { nombre, apodo }   crea el grupo y su primer jugador
//   GET  /api/prode/grupos/:id                (clave opcional)    grupo, tabla, pronósticos visibles y los propios
//   POST /api/prode/grupos/:id/unirse         { apodo }           suma un jugador
//   POST /api/prode/grupos/:id/recuperar      { clave }           vuelve a entrar con el código
//   PUT  /api/prode/grupos/:id/pronosticos    { [matchId]: { l, v } }  con "Authorization: Bearer <clave>"
//   POST /api/prode/grupos/:id/salir          (clave)             se va un jugador (no el creador) con sus pronósticos
//   DELETE /api/prode/grupos/:id              (clave del creador) borra el grupo y todos los pronósticos
//
// El bloqueo (no se pronostica un partido empezado) se controla acá con data/fixtures.json
// publicado; el navegador solo lo refleja. Datos en el store "prode":
//   grupos/<id>          { id, nombre, creado, creador, miembros: [{ id, apodo, hash, desde }] }
//   pron/<grupo>/<jug>   { [matchId]: { l, v, t } }
//   resultados           { [matchId]: { home, away } }  archivo de terminados: fixtures.json trae solo
//                        el torneo actual y la tabla no puede perder puntos al cambiar de torneo.
//   cierres              { [matchId]: iso }  primera vez que el servidor vio cada partido bloqueado:
//                        desde ahí queda cerrado y visible aunque ESPN lo reprograme. Si falta (stores
//                        anteriores) se arranca vacío.
//   limites/<día>/<hash> { grupos }  grupos creados ese día (Argentina) desde una IP; el hash es
//                        SHA-256 de día + IP: la IP no se guarda.
import {
  MAX_GRUPOS_POR_DIA, MAX_MIEMBROS, armarTabla, bloqueado, cerrado, claveApodo, golesValidos, ID_GRUPO,
  limpiarApodo, limpiarNombre, pronosticosVisibles, resultadoFinal,
} from '../../JavaScript/lib/prode.js';

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
export const error = (status, mensaje) => json(status, { error: mensaje });

const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789'; // sin 0/o ni 1/l: se dictan sin confundir
function aleatorio(largo) {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}
// Ids de grupo: 8 caracteres (cumplen ID_GRUPO). Claves: 24 (~120 bits).
const nuevoIdGrupo = () => aleatorio(8);
const nuevoIdJugador = () => aleatorio(6);
const nuevaClave = () => aleatorio(24);
const CLAVE = /^[a-z0-9]{24}$/;

export async function sha256(texto) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function leerCuerpo(req) {
  try {
    const texto = await req.text();
    if (texto.length > 20_000) return null;
    const cuerpo = JSON.parse(texto);
    return cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : null;
  } catch {
    return null;
  }
}

// Partidos de Primera publicados (data/fixtures.json del mismo deploy). Un minuto en memoria.
let fixturesCache = { hasta: 0, partidos: null };
export async function partidosPublicados(req) {
  if (fixturesCache.partidos && Date.now() < fixturesCache.hasta) return fixturesCache.partidos;
  const res = await fetch(new URL('/data/fixtures.json', req.url), { headers: { 'Cache-Control': 'no-cache' } });
  if (!res.ok) throw new Error(`fixtures.json: HTTP ${res.status}`);
  const data = await res.json();
  // Los provisorios (fixture de Promiedos hasta que lo cargue ESPN) cambian de id: no se pronostican.
  const partidos = (data?.league?.matches ?? []).filter((m) => !m.provisional);
  fixturesCache = { hasta: Date.now() + 60_000, partidos };
  return partidos;
}

const claveDe = (req) => /^Bearer\s+([a-z0-9]{24})$/i.exec(req.headers.get('authorization') ?? '')?.[1]?.toLowerCase() ?? null;

export async function jugadorConClave(grupo, clave) {
  if (!clave) return null;
  const hash = await sha256(clave);
  return grupo.miembros.find((m) => m.hash === hash) ?? null;
}

export async function leerGrupo(s, id) {
  const r = await s.getWithMetadata(`grupos/${id}`, { type: 'json' });
  return { grupo: r?.data ?? null, etag: r?.etag };
}

// Los grupos creados antes de guardar `creador` lo toman del primer jugador (siempre es quien lo creó).
const creadorDe = (grupo) => grupo.creador ?? grupo.miembros[0]?.id ?? null;
const publico = (grupo) => ({ id: grupo.id, nombre: grupo.nombre, creado: grupo.creado, creador: creadorDe(grupo) });
const miembrosPublicos = (grupo) => grupo.miembros.map((m) => ({ id: m.id, apodo: m.apodo }));

async function nuevoMiembro(grupo, apodo) {
  const clave = nuevaClave();
  let id = nuevoIdJugador();
  while (grupo.miembros.some((m) => m.id === id)) id = nuevoIdJugador();
  const miembro = { id, apodo, hash: await sha256(clave), desde: new Date().toISOString() };
  return { miembro, clave };
}

// Suma al archivo los terminados del fixture actual y devuelve el archivo completo. Dos escrituras
// a la vez pueden perder un resultado, pero el siguiente pedido lo vuelve a sumar (sigue en el fixture).
async function resultados(s, partidos) {
  const archivo = (await s.get('resultados', { type: 'json' })) ?? {};
  let cambio = false;
  for (const p of partidos) {
    const r = resultadoFinal(p);
    if (!r) continue;
    const viejo = archivo[p.id];
    if (!viejo || viejo.home !== r.home || viejo.away !== r.away) {
      archivo[p.id] = r;
      cambio = true;
    }
  }
  if (cambio) await s.setJSON('resultados', archivo);
  return archivo;
}

// Registra el cierre de los partidos que hoy están bloqueados y devuelve todos los cierres. Con
// etag como unirse: dos pedidos a la vez no se borran cierres entre sí.
async function registrarCierres(s, partidos, t) {
  let cierres = {};
  for (let intento = 0; intento < 5; intento += 1) {
    const r = await s.getWithMetadata('cierres', { type: 'json' });
    cierres = r?.data ?? {};
    const nuevos = partidos.filter((p) => p?.id && !cierres[p.id] && bloqueado(p, t));
    if (!nuevos.length) return cierres;
    const iso = new Date(t).toISOString();
    for (const p of nuevos) cierres[p.id] = iso;
    const { modified } = await s.setJSON('cierres', cierres, r ? { onlyIfMatch: r.etag } : { onlyIfNew: true });
    if (modified) return cierres;
  }
  // Mucha concurrencia: este pedido igual respeta los cierres; el próximo los vuelve a registrar.
  return cierres;
}

// Día de Argentina (AAAA-MM-DD) para el tope de grupos.
const diaFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Suma un grupo (o lo que cuente `campo`) al contador de la IP para hoy. true: hay cupo (o la IP es desconocida);
// false: llegó al tope; null: no se pudo escribir el contador (mucha concurrencia).
export async function reservarCupo(s, ip, t, { maximo = MAX_GRUPOS_POR_DIA, campo = 'grupos' } = {}) {
  if (typeof ip !== 'string' || !ip) return true;
  const dia = diaFmt.format(new Date(t));
  const clave = `limites/${dia}/${await sha256(`${dia}|${ip}`)}`;
  for (let intento = 0; intento < 5; intento += 1) {
    const r = await s.getWithMetadata(clave, { type: 'json' });
    const usados = Number.isInteger(r?.data?.[campo]) ? r.data[campo] : 0;
    if (usados >= maximo) return false;
    const { modified } = await s.setJSON(clave, { [campo]: usados + 1 }, r ? { onlyIfMatch: r.etag } : { onlyIfNew: true });
    if (modified) return true;
  }
  return null;
}

const ERROR_APODO = 'Tu apodo tiene que tener entre 2 y 20 caracteres.';

// `store()`: un store de Netlify Blobs (o uno en memoria en los tests).
// `partidos(req)`: los partidos de Primera (fixtures.json → league.matches).
// `ahora()`: la hora en ms, para probar el bloqueo.
// `ip(req)`: la IP del cliente (context.ip en Netlify) para el tope de grupos por día; sin IP no se frena.
// Store de Netlify Blobs según el contexto del deploy (context.deploy.context de la función):
// producción usa el store del sitio; cualquier otro deploy (deploy-preview, branch-deploy,
// preview-server, dev o una rama con contexto propio como staging) usa uno propio, así un
// fixtures.json de prueba no escribe resultados ni grupos de producción.
// Sin contexto conocido se queda en el del sitio, como siempre.
export function storeDelSitio(name, context, { getStore, getDeployStore }) {
  const opciones = { name, consistency: 'strong' };
  const contexto = context?.deploy?.context;
  return contexto && contexto !== 'production' ? getDeployStore(opciones) : getStore(opciones);
}
export const storeDelProde = (context, stores) => storeDelSitio('prode', context, stores);

export function crearApi({ store, partidos = partidosPublicados, ahora = Date.now, ip = () => null }) {
  async function crearGrupo(req) {
    const cuerpo = await leerCuerpo(req);
    const nombre = limpiarNombre(cuerpo?.nombre);
    const apodo = limpiarApodo(cuerpo?.apodo);
    if (!nombre) return error(400, 'El nombre del grupo tiene que tener entre 1 y 40 caracteres.');
    if (!apodo) return error(400, ERROR_APODO);
    const s = store();
    const cupo = await reservarCupo(s, ip(req), ahora());
    if (cupo === false) {
      return error(429, `Ya se crearon ${MAX_GRUPOS_POR_DIA} grupos desde esta conexión hoy. Probá de nuevo mañana.`);
    }
    if (cupo === null) return error(503, 'No se pudo crear el grupo. Probá de nuevo.');
    // onlyIfNew: si el id ya existe (casi imposible) no se pisa; se prueba con otro.
    for (let intento = 0; intento < 5; intento += 1) {
      const grupo = { id: nuevoIdGrupo(), nombre, creado: new Date(ahora()).toISOString(), miembros: [] };
      const { miembro, clave } = await nuevoMiembro(grupo, apodo);
      grupo.miembros.push(miembro);
      grupo.creador = miembro.id;
      const { modified } = await s.setJSON(`grupos/${grupo.id}`, grupo, { onlyIfNew: true });
      if (modified) return json(201, { grupo: publico(grupo), jugador: { id: miembro.id, apodo }, clave });
    }
    return error(503, 'No se pudo crear el grupo. Probá de nuevo.');
  }

  // `pedidos`: los partidos ya pedidos (una promesa). Los pronósticos no los esperan.
  async function verGrupo(req, s, grupo, pedidos) {
    const t = ahora();
    const [lista, archivo, cierres, pares] = await Promise.all([
      pedidos,
      pedidos.then((l) => resultados(s, l)),
      pedidos.then((l) => registrarCierres(s, l, t)),
      Promise.all(grupo.miembros.map(async (m) => [m.id, (await s.get(`pron/${grupo.id}/${m.id}`, { type: 'json' })) ?? {}])),
    ]);
    const porJugador = Object.fromEntries(pares);
    const yo = await jugadorConClave(grupo, claveDe(req));
    const limpio = (suyos) => Object.fromEntries(Object.entries(suyos).map(([k, p]) => [k, { l: p.l, v: p.v }]));
    return json(200, {
      grupo: publico(grupo),
      miembros: miembrosPublicos(grupo),
      tabla: armarTabla(grupo.miembros, porJugador, archivo),
      resultados: archivo,
      visibles: pronosticosVisibles(porJugador, lista, t, cierres),
      cierres,
      yo: yo ? { id: yo.id, apodo: yo.apodo } : null,
      mios: yo ? limpio(porJugador[yo.id]) : null,
    });
  }

  // Dos que se suman a la vez: onlyIfMatch con el etag leído; si otro escribió antes, se relee el
  // grupo y se vuelve a probar (nadie pisa al otro ni se repite un apodo).
  async function unirse(req, s, grupo, etag) {
    const cuerpo = await leerCuerpo(req);
    const apodo = limpiarApodo(cuerpo?.apodo);
    if (!apodo) return error(400, ERROR_APODO);
    for (let intento = 0; intento < 5 && grupo; intento += 1) {
      if (grupo.miembros.length >= MAX_MIEMBROS) return error(409, `El grupo ya tiene ${MAX_MIEMBROS} jugadores.`);
      if (grupo.miembros.some((m) => claveApodo(m.apodo) === claveApodo(apodo))) {
        return error(409, 'Ese apodo ya está en el grupo. Si sos vos, entrá con tu código.');
      }
      const { miembro, clave } = await nuevoMiembro(grupo, apodo);
      const nuevo = { ...grupo, miembros: [...grupo.miembros, miembro] };
      const { modified } = await s.setJSON(`grupos/${grupo.id}`, nuevo, { onlyIfMatch: etag });
      if (modified) return json(201, { grupo: publico(nuevo), jugador: { id: miembro.id, apodo }, clave });
      ({ grupo, etag } = await leerGrupo(s, grupo.id));
    }
    return error(503, 'Mucha gente sumándose a la vez. Probá de nuevo.');
  }

  async function recuperar(req, grupo) {
    const cuerpo = await leerCuerpo(req);
    const clave = typeof cuerpo?.clave === 'string' ? cuerpo.clave.trim().toLowerCase() : '';
    const yo = CLAVE.test(clave) ? await jugadorConClave(grupo, clave) : null;
    if (!yo) return error(404, 'Ese código no es de este grupo.');
    return json(200, { grupo: publico(grupo), jugador: { id: yo.id, apodo: yo.apodo }, clave });
  }

  // El creador no sale: borra el grupo. Mismo cuidado que unirse con dos cambios a la vez.
  async function salir(req, s, grupo, etag) {
    const yo = await jugadorConClave(grupo, claveDe(req));
    if (!yo) return error(401, 'No estás en este grupo desde este navegador.');
    if (yo.id === creadorDe(grupo)) return error(409, 'Creaste el grupo: para irte, borralo.');
    for (let intento = 0; intento < 5 && grupo; intento += 1) {
      if (!grupo.miembros.some((m) => m.id === yo.id)) break;
      const nuevo = { ...grupo, creador: creadorDe(grupo), miembros: grupo.miembros.filter((m) => m.id !== yo.id) };
      const { modified } = await s.setJSON(`grupos/${grupo.id}`, nuevo, { onlyIfMatch: etag });
      if (modified) {
        await s.delete(`pron/${grupo.id}/${yo.id}`);
        return json(200, { ok: true });
      }
      ({ grupo, etag } = await leerGrupo(s, grupo.id));
    }
    if (!grupo || !grupo.miembros.some((m) => m.id === yo.id)) return json(200, { ok: true });
    return error(503, 'No se pudo salir. Probá de nuevo.');
  }

  // Primero los pronósticos (todos los del prefijo, también los de quienes ya salieron) y al final el
  // grupo: si algo falla a mitad, el grupo sigue y se puede volver a borrar.
  async function borrarGrupo(req, s, grupo) {
    const yo = await jugadorConClave(grupo, claveDe(req));
    if (!yo) return error(401, 'No estás en este grupo desde este navegador.');
    if (yo.id !== creadorDe(grupo)) return error(403, 'Solo quien creó el grupo lo puede borrar.');
    const { blobs } = await s.list({ prefix: `pron/${grupo.id}/` });
    await Promise.all(blobs.map((b) => s.delete(b.key)));
    await s.delete(`grupos/${grupo.id}`);
    return json(200, { ok: true });
  }

  async function guardarPronosticos(req, s, grupo) {
    const yo = await jugadorConClave(grupo, claveDe(req));
    if (!yo) return error(401, 'No estás en este grupo desde este navegador.');
    const cuerpo = await leerCuerpo(req);
    if (!cuerpo) return error(400, 'Pronósticos inválidos.');
    const lista = await partidos(req);
    const porId = new Map(lista.map((p) => [p.id, p]));
    const t = ahora();
    const cierres = await registrarCierres(s, lista, t);
    const clave = `pron/${grupo.id}/${yo.id}`;
    const mios = (await s.get(clave, { type: 'json' })) ?? {};
    const guardados = [];
    const rechazados = [];
    for (const [matchId, pron] of Object.entries(cuerpo)) {
      const partido = porId.get(matchId);
      const l = golesValidos(pron?.l);
      const v = golesValidos(pron?.v);
      if (!partido || cerrado(partido, t, cierres) || l === null || v === null) {
        rechazados.push(matchId);
        continue;
      }
      mios[matchId] = { l, v, t: new Date(t).toISOString() };
      guardados.push(matchId);
    }
    if (guardados.length) await s.setJSON(clave, mios);
    return json(200, { guardados, rechazados });
  }

  return async (req) => {
    const url = new URL(req.url);
    const partes = url.pathname.replace(/^\/api\/prode\/?/, '').split('/').filter(Boolean);
    try {
      if (partes[0] !== 'grupos') return error(404, 'No existe.');
      if (partes.length === 1) {
        return req.method === 'POST' ? await crearGrupo(req) : error(405, 'Método no permitido.');
      }
      const id = partes[1];
      if (!ID_GRUPO.test(id) || partes.length > 3) return error(404, 'No existe ese grupo.');
      const s = store();
      // Ver el grupo necesita también el fixture: se piden a la vez, no uno después del otro.
      const pedidos = req.method === 'GET' && !partes[2] ? partidos(req) : null;
      pedidos?.catch(() => {}); // si el grupo no existe nadie lo espera; si existe, falla en verGrupo
      const { grupo, etag } = await leerGrupo(s, id);
      if (!grupo) return error(404, 'No existe ese grupo.');
      switch (`${req.method} ${partes[2] ?? ''}`) {
        case 'GET ': return await verGrupo(req, s, grupo, pedidos);
        case 'POST unirse': return await unirse(req, s, grupo, etag);
        case 'POST recuperar': return await recuperar(req, grupo);
        case 'PUT pronosticos': return await guardarPronosticos(req, s, grupo);
        case 'POST salir': return await salir(req, s, grupo, etag);
        case 'DELETE ': return await borrarGrupo(req, s, grupo);
        default: return error(404, 'No existe.');
      }
    } catch (e) {
      console.error(e);
      return error(500, 'Algo falló. Probá de nuevo en un rato.');
    }
  };
}

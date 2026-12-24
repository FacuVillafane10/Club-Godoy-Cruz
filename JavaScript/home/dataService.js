import { CONFIG } from './config.js';

// Lee un JSON de data/. Agrega un parámetro con la hora para que el navegador
// no muestre una copia vieja después de cada actualización del workflow.
// `prioridad` ('high' o 'low') le dice al navegador qué pedir primero; el que no la entiende la ignora.
export async function loadJson(name, { prioridad } = {}) {
  const bust = Math.floor(Date.now() / (5 * 60 * 1000)); // cambia cada 5 minutos
  const res = await fetch(new URL(`${name}?v=${bust}`, CONFIG.dataPath), prioridad ? { priority: prioridad } : undefined);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json();
}

// Carga todos los archivos de una liga (dir: '' o 'nacional/') en paralelo; si uno falla,
// los demás se muestran igual.
// `ya`: archivos que ya se bajaron ({ standings }), para no pedirlos otra vez.
export async function loadAll(dir = '', { sinGoleadores = false } = {}, { prioridad, ya = {} } = {}) {
  const names = sinGoleadores ? ['meta', 'standings', 'fixtures'] : ['meta', 'standings', 'fixtures', 'scorers'];
  const results = await Promise.allSettled(names.map((n) => (ya[n] ? ya[n] : loadJson(`${dir}${n}.json`, { prioridad }))));
  const out = Object.fromEntries(
    names.map((n, i) => [n, results[i].status === 'fulfilled' ? results[i].value : null]),
  );
  return sinGoleadores ? { ...out, scorers: null } : out;
}

// Una liga de CONFIG.ligas con sus archivos: { clave, nombre, dir, data }.
export async function loadLiga(liga, opciones = {}) {
  return { ...liga, data: await loadAll(liga.dir, liga, opciones) };
}

// Las ligas de CONFIG.ligas: [{ clave, nombre, dir, data }]. Una liga sin meta.json (todavía no
// se publicó) queda afuera. `grupo` limita a las de ese grupo (el Inicio pide solo 'argentina':
// no baja los archivos de Europa). `lista`: las ligas a pedir (Partidos carga en dos tandas).
export async function loadLigas({ grupo = null, lista = null } = {}) {
  const pedidas = lista ?? CONFIG.ligas.filter((l) => !grupo || l.grupo === grupo);
  const ligas = await Promise.all(pedidas.map(async (l) => ({ ...l, data: await loadAll(l.dir, l) })));
  return ligas.filter((l, i) => i === 0 || l.data.meta);
}

// Las copas (CONFIG.ligas con `copa`) para sumar al club: [{ meta, fixtures }], sin sus tablas. Una
// que no se pudo bajar queda afuera: el resto de la portada se ve igual.
export async function loadCopas() {
  const copas = await Promise.all(CONFIG.ligas.filter((l) => l.copa).map(async (l) => {
    const [meta, fixtures] = await Promise.all(['meta', 'fixtures'].map((n) => loadJson(`${l.dir}${n}.json`).catch(() => null)));
    return { meta, fixtures };
  }));
  return copas.filter((c) => c.meta && c.fixtures);
}

// La liga en la que juega el club elegido: la de sus datos propios (meta.team) y, si no, la
// primera donde aparece en el fixture. `vista` es la liga ya filtrada por club (vistaDelClub).
export const ligaDelClub = (ligas) => ligas.find((l) => l.data.meta?.team) ?? null;

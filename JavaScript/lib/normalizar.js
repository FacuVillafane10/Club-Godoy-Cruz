// Defensa del navegador ante data/*.json con una forma inesperada. Los datos se validan antes de
// publicarse (scripts/lib/validate.mjs), así que esto es la segunda barrera: si algo llega roto
// (un cambio de formato no detectado, una copia dañada en la caché), se descarta lo que no sirve y
// se muestra el resto, en vez de que un error de JavaScript deje una sección en blanco.
//
// - Una entrada rota (un partido, una fila de la tabla, un goleador, un jugador) se quita y se avisa por consola.
// - Si el archivo entero no tiene la forma esperada, lanza un error: las páginas ya lo tratan
//   como "no se pudo cargar" (mensaje, o la liga sin ese archivo).
// Sin DOM ni Node: se prueba con node --test. Con datos válidos devuelve exactamente lo mismo.

const ESTADOS = ['programado', 'en-juego', 'finalizado', 'postergado', 'suspendido'];
const POSICIONES = ['arquero', 'defensor', 'mediocampista', 'delantero'];

const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const texto = (v) => typeof v === 'string' && v !== '';
const entero = (v) => Number.isInteger(v) && v >= 0;
const fechaOk = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const equipo = (t) => objeto(t) && texto(t.id) && texto(t.name) && (t.logo === undefined || t.logo === null || typeof t.logo === 'string');

function gol(g) {
  return objeto(g) && (g.team === 'home' || g.team === 'away') && typeof g.player === 'string';
}

function partido(m) {
  if (!objeto(m) || !texto(m.id) || !fechaOk(m.date) || !ESTADOS.includes(m.status) || !equipo(m.home) || !equipo(m.away)) return null;
  if ((m.status === 'finalizado' || m.status === 'en-juego') && !(objeto(m.score) && entero(m.score.home) && entero(m.score.away))) return null;
  let r = m;
  if (r.score !== null && r.score !== undefined && !(objeto(r.score) && entero(r.score.home) && entero(r.score.away))) r = { ...r, score: null };
  if (r.goals !== undefined && !(Array.isArray(r.goals) && r.goals.every(gol))) {
    const { goals, ...sinGoles } = r; // eslint-disable-line no-unused-vars
    r = sinGoles;
  }
  return r;
}

// Filtra una lista con `ok(x)` (o `arreglar(x)`, que devuelve el elemento o null). Cuenta lo que quita.
function filtrar(lista, arreglar, cuenta) {
  if (!Array.isArray(lista)) { cuenta.n += 1; return []; }
  const salida = [];
  for (const x of lista) {
    const r = arreglar(x);
    if (r) salida.push(r);
    else cuenta.n += 1;
  }
  return salida;
}

const NORMALIZADORES = {
  'meta.json'(d, c) {
    if (!objeto(d)) throw new Error('forma inesperada');
    return d;
  },

  'standings.json'(d, c) {
    if (!objeto(d) || !Array.isArray(d.tables)) throw new Error('forma inesperada');
    const tables = filtrar(d.tables, (t) => (objeto(t) && typeof t.name === 'string' && Array.isArray(t.rows)
      ? { ...t, rows: filtrar(t.rows, (r) => (objeto(r) && equipo(r.team) ? r : null), c) }
      : null), c);
    return { ...d, tables };
  },

  'fixtures.json'(d, c) {
    if (!objeto(d)) throw new Error('forma inesperada');
    const salida = { ...d, matches: filtrar(d.matches, partido, c) };
    if (d.league !== undefined) {
      if (objeto(d.league) && Array.isArray(d.league.matches)) salida.league = { ...d.league, matches: filtrar(d.league.matches, partido, c) };
      else { delete salida.league; c.n += 1; }
    }
    return salida;
  },

  'scorers.json'(d, c) {
    if (!objeto(d)) throw new Error('forma inesperada');
    const goleador = (s) => (objeto(s) && objeto(s.player) && texto(s.player.name) && equipo(s.team) && entero(s.goals) ? s : null);
    return { ...d, league: filtrar(d.league, goleador, c), team: filtrar(d.team, goleador, c) };
  },

  'plantel.json'(d, c) {
    if (!objeto(d) || !Array.isArray(d.jugadores)) throw new Error('forma inesperada');
    return {
      ...d,
      jugadores: filtrar(d.jugadores, (j) => (objeto(j) && texto(j.nombre) && POSICIONES.includes(j.posicion) ? j : null), c),
      cuerpoTecnico: filtrar(d.cuerpoTecnico, (p) => (objeto(p) && typeof p.nombre === 'string' && typeof p.rol === 'string' ? p : null), c),
    };
  },

  'cuotas.json'(d) {
    if (!objeto(d)) throw new Error('forma inesperada');
    return objeto(d.partidos) ? d : { ...d, partidos: {} };
  },
};

// nombre: la ruta del archivo en data/ ('fixtures.json', 'nacional/standings.json'). Los archivos
// que no se conocen (por ejemplo los de data/copas) se tratan por su nombre final.
export function normalizar(nombre, datos, { aviso = console.warn } = {}) {
  const base = String(nombre).split('/').pop();
  const norm = NORMALIZADORES[base];
  if (!norm) return datos;
  const c = { n: 0 };
  const salida = norm(datos, c);
  if (c.n) aviso(`${nombre}: se descartaron ${c.n} entradas con formato inesperado`);
  return salida;
}

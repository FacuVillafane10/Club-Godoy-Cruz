// El club de quien visita: se elige una vez (selector o link con ?equipo=<id>) y queda
// guardado en el navegador (localStorage). No hay usuarios ni servidor.
//
// localStorage:
//   club       id del club ('' = eligió no tener club; sin la clave = todavía no eligió)
//   club-info  { id, nombre, logo } del club elegido, para el encabezado
//   club-tema  { v: variables CSS, p: patrón }, que el script del <head> aplica antes de pintar
//
// Las funciones de colores y de datos son puras (sin DOM) y las prueban scripts/test.
import { CLUBES, NEUTRO, SELECCION } from './clubes.js';

const CLAVE = 'club';
const CLAVE_INFO = 'club-info';
const CLAVE_TEMA = 'club-tema';
export const PARAMETRO = 'equipo';

// ---------------------------------------------------------------------------
// Colores
// ---------------------------------------------------------------------------

const hexARgb = (hex) => {
  const h = hex.replace('#', '');
  const n = Number.parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbAHex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
// Mezcla a con b: p = 0 es a, p = 1 es b.
export const mezclar = (a, b, p) => rgbAHex(hexARgb(a).map((c, i) => c + (hexARgb(b)[i] - c) * p));

// Contraste WCAG entre dos colores (1 a 21).
export function contraste(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = hexARgb(hex).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// Modo oscuro: fondos de la página (los mismos que --t-fondo y --t-cal en sass/partials/_variables.scss).
export const OSCURO = { fondo: '#121a24', cal: '#1a2431' };

// Tinte oscuro del club: fondos suaves y hover en modo oscuro (lo que --club-claro es en el claro).
export const claroOscuro = (primario) => mezclar(primario, OSCURO.fondo, 0.7);

// El color del club como texto sobre el fondo oscuro: el primario aclarado lo justo para que se lea
// (AA, 4.5:1) sobre el fondo, las filas alternas y el tinte del club, sin perder el tono.
export function vivo(primario) {
  const fondos = [OSCURO.fondo, OSCURO.cal, claroOscuro(primario)];
  for (let p = 0; p <= 1; p += 0.05) {
    const c = mezclar(primario, '#ffffff', p);
    if (fondos.every((f) => contraste(c, f) >= 4.6)) return c;
  }
  return '#ffffff';
}

// Datos de un club conocido, el tema neutro (club sin tema) o el de la Selección (sin club).
export const datosClub = (id) => (id ? CLUBES[id] ?? NEUTRO : SELECCION);

// Variables CSS del tema. Las mismas que usa sass/partials/_variables.scss.
export function tema(id) {
  const c = datosClub(id);
  return {
    v: {
      '--club-primario': c.primario,
      '--club-oscuro': mezclar(c.primario, '#000000', 0.45),
      '--club-claro': mezclar(c.primario, '#ffffff', 0.89),
      '--club-vivo': vivo(c.primario),
      '--club-claro-o': claroOscuro(c.primario),
      '--club-c1': c.camiseta[0],
      '--club-c2': c.camiseta[1],
    },
    p: c.patron,
  };
}

// Equipos del selector, separados por liga: primero los de Primera y abajo los de Primera Nacional.
// `primera` y `nacional`: equipos { id, name, logo } de la tabla de cada liga. Un equipo que está en las
// dos (no debería) queda en Primera; cada grupo va en orden alfabético y uno vacío no se devuelve.
export const GRUPOS_CLUBES = [
  { clave: 'primera', nombre: 'Primera' },
  { clave: 'nacional', nombre: 'Primera Nacional' },
];

export function agruparClubes(primera = [], nacional = []) {
  const vistos = new Set();
  const sin = (lista) => lista.filter((t) => t?.id && !vistos.has(t.id) && vistos.add(t.id));
  const orden = (a, b) => a.name.localeCompare(b.name, 'es');
  const listas = { primera: sin(primera).sort(orden), nacional: sin(nacional).sort(orden) };
  return GRUPOS_CLUBES.map((g) => ({ ...g, equipos: listas[g.clave] })).filter((g) => g.equipos.length);
}

// Lo mismo, a partir de la lista de temas (sin datos): cada club en la liga que dice `liga`.
export function clubesDeLaLista() {
  const equipo = ([id, c]) => ({ id, name: c.nombre, logo: c.codigo ? `fotos/escudos/${c.codigo}.png` : null });
  const de = (liga) => Object.entries(CLUBES).filter(([, c]) => (c.liga ?? 'primera') === liga).map(equipo);
  return agruparClubes(de('primera'), de('nacional'));
}

// Clubes de la Nacional con código propio (los que pasaron por Primera). El selector los suma a los
// de las tablas: entre el fixture nuevo de Primera y el de la Nacional, un recién descendido no
// está en ninguna. Si ya está en una tabla, agruparClubes descarta el repetido.
export const clubesDescendidos = () => clubesDeLaLista()
  .find((g) => g.clave === 'nacional').equipos.filter((t) => CLUBES[t.id].codigo);

// Buscador del selector. Compara sin tildes, diéresis ni mayúsculas ("guemes" encuentra Güemes),
// sin apóstrofos ("newells") y con los paréntesis y guiones como espacios ("estudiantes lp").
export const normalizar = (texto) => String(texto ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/['’.]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// Los grupos de agruparClubes con los equipos que tienen todas las palabras buscadas en el nombre
// (en cualquier orden y en cualquier parte: "san juan" encuentra San Martín (San Juan)). Sin
// búsqueda devuelve todos; un grupo sin coincidencias no se devuelve.
export function filtrarClubes(grupos, busqueda) {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean);
  if (!palabras.length) return grupos;
  const coincide = (t) => {
    const nombre = normalizar(t.name);
    return palabras.every((p) => nombre.includes(p));
  };
  return grupos.map((g) => ({ ...g, equipos: g.equipos.filter(coincide) })).filter((g) => g.equipos.length);
}

// Lo que el buscador avisa (en pantalla y al lector de pantalla) después de filtrar.
export function textoResultados(cantidad, busqueda) {
  if (!normalizar(busqueda)) return '';
  if (!cantidad) return `Ningún club coincide con "${String(busqueda).trim()}". Probá con otra parte del nombre.`;
  return cantidad === 1 ? '1 club. Enter para elegirlo.' : `${cantidad} clubes. Enter elige el primero.`;
}

// ---------------------------------------------------------------------------
// Datos del club elegido (a partir de data/fixtures.json)
// ---------------------------------------------------------------------------

const porFecha = (a, b) => new Date(a.date) - new Date(b.date);

// Partidos del club en la temporada: los de la liga y, con la carga manual, los del equipo propio.
export function partidosDelClub(fixtures, id) {
  if (!id || !fixtures) return [];
  const todos = new Map();
  for (const m of [...(fixtures.league?.matches ?? []), ...(fixtures.matches ?? [])]) {
    if (m.home?.id === id || m.away?.id === id) todos.set(m.id, m);
  }
  return [...todos.values()].sort(porFecha);
}

// Equipo del club tal como aparece en los datos (nombre, escudo).
export function equipoEnDatos(id, { fixtures, standings } = {}) {
  for (const t of standings?.tables ?? []) {
    const r = t.rows.find((x) => x.team.id === id);
    if (r) return r.team;
  }
  const m = partidosDelClub(fixtures, id)[0];
  if (m) return m.home.id === id ? m.home : m.away;
  return null;
}

// Goleadores del club, contados con los goles de cada partido (sin los en contra).
// Mismo formato que scorers.json; los empatados comparten puesto.
export function goleadoresDelClub(partidos, id) {
  const goles = new Map();
  for (const m of partidos) {
    const lado = m.home.id === id ? 'home' : m.away.id === id ? 'away' : null;
    if (!lado) continue;
    for (const g of m.goals ?? []) {
      if (g.team !== lado || g.ownGoal) continue;
      const clave = g.player;
      if (!goles.has(clave)) goles.set(clave, { player: { id: clave, name: g.player, photo: null }, team: m[lado], goals: 0, penalties: 0, played: null });
      const s = goles.get(clave);
      s.goals += 1;
      if (g.penalty) s.penalties += 1;
    }
  }
  const lista = [...goles.values()]
    .map((s) => ({ ...s, penalties: s.penalties || null }))
    .sort((a, b) => b.goals - a.goals || a.player.name.localeCompare(b.player.name, 'es'));
  let rank = 0;
  return lista.map((s, i) => {
    if (i === 0 || lista[i - 1].goals !== s.goals) rank = i + 1;
    return { rank, ...s };
  });
}

// ---------------------------------------------------------------------------
// Club elegido (navegador)
// ---------------------------------------------------------------------------

const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado: no se recuerda */ } };

// Club pedido en la dirección: ?equipo=boca-juniors (el link para compartir) o #equipo=boca-juniors
// (al que lleva la página de vista previa del club, club/{id}/, ver scripts/build-compartir.mjs).
// El valor vacío es "sin club". Devuelve { id, href } con la dirección ya sin el pedido, o null.
export function pedidoDeLaDireccion(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  let id = null;
  if (url.searchParams.has(PARAMETRO)) {
    id = url.searchParams.get(PARAMETRO);
    url.searchParams.delete(PARAMETRO);
  }
  if (hash.has(PARAMETRO)) {
    id = hash.get(PARAMETRO);
    url.hash = '';
  }
  return id === null ? null : { id: id.trim().toLowerCase(), href: url.href };
}

// El club pedido en la dirección se guarda y se saca de la dirección.
function desdeLaDireccion() {
  if (typeof location === 'undefined') return;
  const pedido = pedidoDeLaDireccion(location.href);
  if (!pedido) return;
  const { id } = pedido;
  elegirClub(id ? { id, nombre: CLUBES[id]?.nombre ?? id, logo: null } : null);
  history.replaceState(null, '', pedido.href);
}

// true si la persona ya eligió (un club o ninguno).
export const yaEligio = () => leer(CLAVE) !== null;

// { id, nombre, logo } o null si no hay club.
export function clubActual() {
  const id = leer(CLAVE);
  if (!id) return null;
  let info = null;
  try { info = JSON.parse(leer(CLAVE_INFO)); } catch { /* se arma de nuevo */ }
  return info?.id === id ? info : { id, nombre: CLUBES[id]?.nombre ?? id, logo: null };
}

export const esClub = (team) => Boolean(team?.id) && team.id === leer(CLAVE);

// club: { id, nombre, logo } o null para "sin club".
export function elegirClub(club) {
  guardar(CLAVE, club?.id ?? '');
  guardar(CLAVE_INFO, JSON.stringify(club ? { id: club.id, nombre: club.nombre, logo: club.logo ?? null } : null));
  const t = tema(club?.id);
  guardar(CLAVE_TEMA, JSON.stringify(t));
  aplicarTema(t);
}

// Completa el nombre y el escudo con los de los datos (por ejemplo, después de un link ?equipo=).
// Devuelve el club actualizado.
export function completarClub(datos) {
  const club = clubActual();
  if (!club) return null;
  const t = equipoEnDatos(club.id, datos);
  if (!t || (t.name === club.nombre && t.logo === club.logo)) return club;
  const nuevo = { id: club.id, nombre: t.name, logo: t.logo ?? null };
  guardar(CLAVE_INFO, JSON.stringify(nuevo));
  return nuevo;
}

export function aplicarTema(t = tema(leer(CLAVE))) {
  if (typeof document === 'undefined') return;
  const raiz = document.documentElement;
  for (const [k, v] of Object.entries(t.v)) raiz.style.setProperty(k, v);
  raiz.dataset.patron = t.p;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.v['--club-primario']);
}

// Al cargar el módulo: un ?equipo= de la dirección manda sobre lo guardado.
desdeLaDireccion();

// El tema guardado es una copia: si los colores cambiaron desde que se eligió, se pone al día.
if (typeof document !== 'undefined' && yaEligio()) {
  const t = JSON.stringify(tema(leer(CLAVE)));
  if (t !== leer(CLAVE_TEMA)) {
    guardar(CLAVE_TEMA, t);
    aplicarTema();
  }
}

// ¿El club está en alguna tabla de la liga? (antes de que salga el fixture, la tabla ya trae a
// los equipos del torneo con 0 partidos jugados).
export const estaEnTabla = (standings, id) => Boolean(id)
  && (standings?.tables ?? []).some((t) => t.rows.some((r) => r.team?.id === id));

// Los datos de data/ vistos desde el club elegido, con la forma que esperan las páginas:
// meta.team es el club (o null si no hay club o no juega la temporada), fixtures.matches sus
// partidos y scorers.team sus goleadores. El club juega la liga si tiene partidos en el fixture
// o si está en su tabla (fixture todavía sin publicar: juega, pero sin partidos).
export function vistaDelClub(data, club) {
  const partidos = partidosDelClub(data.fixtures, club?.id);
  const juega = Boolean(club) && (partidos.length > 0 || estaEnTabla(data.standings, club.id));
  const meta = data.meta && {
    ...data.meta,
    team: !juega ? null : data.meta.team?.id === club.id ? data.meta.team : { id: club.id, name: club.nombre },
    // El aviso cargado a mano habla del equipo propio de los datos (Godoy Cruz).
    notice: (club?.id === 'godoy-cruz' ? data.meta.notice : undefined) ?? (club && !juega && data.meta.competition
      ? `${club.nombre} no juega la ${data.meta.competition.name} ${data.meta.season ?? ''}.`.replace(' .', '.')
      : undefined),
  };
  if (meta && meta.notice === undefined) delete meta.notice;
  return {
    ...data,
    meta,
    fixtures: data.fixtures && { ...data.fixtures, teamId: juega ? club.id : null, matches: partidos },
    // Si la liga trae los goleadores propios del club (carga manual / Promiedos), se respetan.
    scorers: data.scorers && {
      ...data.scorers,
      team: !juega ? []
        : data.meta?.team?.id === club.id && data.scorers.team?.length ? data.scorers.team
          : goleadoresDelClub(partidos, club.id),
    },
  };
}

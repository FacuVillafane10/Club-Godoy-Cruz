// Goleadores desde Promiedos (www.promiedos.com.ar). No hay API pública: las páginas de
// Promiedos (Next.js) traen sus datos en un JSON dentro del HTML (<script id="__NEXT_DATA__">),
// y se lee ese JSON, no el HTML visible. Si Promiedos cambia la forma, falla con un mensaje
// claro y fetch-data deja los goleadores publicados como estaban.
//
// Solo este archivo conoce la forma de las páginas de Promiedos.

import { withRanks } from '../lib/output.mjs';
import { EQUIPOS_ESPN, slug } from './espn.mjs';

const BASE = 'https://www.promiedos.com.ar';

// Equipo de Promiedos (url_name) → código del sitio (el de EQUIPOS_ESPN y fotos/escudos/).
// Un equipo que no está acá se muestra con el nombre de Promiedos y sin escudo.
export const EQUIPOS_PROMIEDOS = {
  aldosivi: 'ALD',
  'argentinos-juniors': 'ARG',
  'atletico-tucuman': 'ATU',
  banfield: 'BAN',
  'barracas-central': 'BAR',
  belgrano: 'BEL',
  'boca-juniors': 'BOC',
  'central-cordoba-sde': 'CCO',
  colon: 'COL',
  'dep.-madryn': 'DMA',
  'defensa-y-justicia': 'DYJ',
  riestra: 'RIE',
  'estudiantes-de-la-plata': 'EST',
  'estudiantes-rio-cuarto': 'ERC',
  'gimnasia-mendoza': 'GMZ',
  'gimnasia-la-plata': 'GLP',
  'godoy-cruz': 'GOD',
  huracan: 'HUR',
  independiente: 'IND',
  'independiente-rivadavia': 'IRV',
  'instituto-ac-cordoba': 'INS',
  lanus: 'LAN',
  "newell's-old-boys": 'NOB',
  platense: 'PLA',
  'racing-club': 'RAC',
  'river-plate': 'RIV',
  'rosario-central': 'CEN',
  'san-lorenzo': 'SLO',
  'sarmiento-junin': 'SAR',
  talleres: 'TAL',
  'talleres-cordoba': 'TAL',
  tigre: 'TIG',
  'union-santa-fe': 'UNI',
  'velez-sarsfield': 'VEL',
};

const ESPN_POR_CODIGO = Object.fromEntries(Object.entries(EQUIPOS_ESPN).map(([id, [code]]) => [code, id]));

export function createClient({ fetchImpl = fetch, log = console.log } = {}) {
  let calls = 0;
  async function page(path) {
    const url = `${BASE}/${path}`;
    const res = await fetchImpl(url, { headers: { accept: 'text/html' } });
    calls += 1;
    if (!res.ok) throw new Error(`Promiedos ${url}: HTTP ${res.status}`);
    log(`  GET promiedos /${path}`);
    return datosDePagina(await res.text(), url);
  }
  return { page, stats: () => ({ calls }) };
}

// El JSON de datos de una página de Promiedos.
export function datosDePagina(html, url = 'Promiedos') {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error(`${url}: no tiene __NEXT_DATA__ (¿cambió la página?)`);
  const data = JSON.parse(m[1])?.props?.pageProps?.data;
  if (!data || typeof data !== 'object') throw new Error(`${url}: __NEXT_DATA__ sin pageProps.data`);
  return data;
}

// Equipos de la página de la liga (tablas): id de Promiedos → { name, url_name }.
export function equiposDeLiga(liga) {
  const out = new Map();
  for (const g of liga.tables_groups ?? []) {
    for (const t of g.tables ?? []) {
      for (const r of t.table?.rows ?? []) {
        const o = r.entity?.object;
        if (o?.id) out.set(o.id, { name: o.name, url_name: o.url_name });
      }
    }
  }
  return out;
}

// mapTeam es el de ESPN (makeTeamMapper): así el equipo sale con el mismo id, nombre y
// escudo que en la tabla y los partidos (y Godoy Cruz se destaca igual).
export function equipoDelSitio(p, mapTeam) {
  const code = EQUIPOS_PROMIEDOS[p?.url_name];
  const espnId = code && ESPN_POR_CODIGO[code];
  return espnId ? mapTeam({ id: espnId }) : mapTeam({ displayName: p?.name ?? '?' });
}

const tablaDeGoles = (tables, donde) => {
  const t = (tables ?? []).find((x) => x.columns?.some((c) => c.key === 'Goals'));
  if (!t) throw new Error(`Promiedos: ${donde} no tiene la tabla de goles (¿cambió la página?)`);
  return t.rows ?? [];
};

const goles = (r) => {
  const n = Number.parseInt(r.values?.find((v) => v.key === 'Goals')?.value ?? '', 10);
  return Number.isInteger(n) ? n : null;
};

function goleador(r, team) {
  const name = r.entity?.object?.name;
  const n = goles(r);
  if (!name || n === null) throw new Error(`Promiedos: goleador sin nombre o sin goles (${JSON.stringify(r).slice(0, 120)})`);
  // Promiedos no informa partidos jugados; los penales se agregan después (agregarPenales).
  return { player: { id: slug(name), name, photo: null }, team, goals: n, penalties: null, played: null };
}

// Goleadores del torneo (página de la liga) y, si se pasa, del Tomba (página del equipo, con
// todos sus goleadores: la de la liga trae solo los 100 primeros).
export function normalizarGoleadores(liga, equipo, mapTeam, { limit = 25, nombreLiga = null } = {}) {
  const equipos = equiposDeLiga(liga);
  if (!equipos.size) throw new Error('Promiedos: la página de la liga no tiene equipos en las tablas (¿cambió la página?)');
  const filas = tablaDeGoles(liga.players_statistics?.tables, 'la página de la liga');
  const league = filas.slice(0, limit).map((r) => {
    const p = equipos.get(r.entity?.object?.team_id);
    if (!p) throw new Error(`Promiedos: equipo ${r.entity?.object?.team_id} del goleador ${r.entity?.object?.name} no está en las tablas`);
    return goleador(r, equipoDelSitio(p, mapTeam));
  }).filter((s) => s.goals > 0);

  let team = [];
  if (equipo) {
    // Filtro de la competencia: el de la liga configurada; si no, el que la página trae elegido.
    const filtros = equipo.stats?.filters ?? [];
    const filtro = filtros.find((f) => nombreLiga && f.name === nombreLiga) ?? filtros.find((f) => f.selected);
    if (!filtro) throw new Error('Promiedos: la página del equipo no tiene estadísticas (¿cambió la página?)');
    const t = equipoDelSitio(equipo.competitor, mapTeam);
    team = tablaDeGoles(filtro.tables, `la página del equipo (${filtro.name})`).map((r) => goleador(r, t)).filter((s) => s.goals > 0);
  }
  return { schemaVersion: 1, league: withRanks(league), team: withRanks(team) };
}

// ---------------------------------------------------------------------------
// Tabla anual y promedios (ESPN no las tiene). Salen de la página de la liga.
// ---------------------------------------------------------------------------

const valor = (r, key) => r.values?.find((v) => v.key === key)?.value;
const entero = (r, key, donde) => {
  const n = Number.parseInt(valor(r, key) ?? '', 10);
  if (!Number.isInteger(n)) throw new Error(`Promiedos: ${donde}: falta ${key} de ${r.entity?.object?.name ?? '?'}`);
  return n;
};

// "CONMEBOL Libertadores (2da Fase)" → tipo de zona del sitio y texto.
function zonaDe(nombre) {
  const label = String(nombre ?? '').replace(/CONMEBOL\s+(Copa\s+)?/gi, 'Copa ').replace(/\s+/g, ' ').trim();
  const type = /descenso/i.test(label) ? 'descenso' : /libertadores|campe[oó]n/i.test(label) ? 'clasifica' : 'otro';
  return { type, label };
}

// Franjas de la tabla: filas seguidas con el mismo color de destino.
function zonasDe(table) {
  const nombres = new Map((table.destinations ?? []).map((d) => [d.color, d.name]));
  const zonas = [];
  table.rows.forEach((r, i) => {
    const color = r.destination_color;
    if (!color || !nombres.has(color)) return;
    const ultima = zonas[zonas.length - 1];
    if (ultima && ultima.color === color && ultima.to === i) ultima.to = i + 1;
    else zonas.push({ color, from: i + 1, to: i + 1 });
  });
  return zonas.map(({ color, from, to }) => ({ from, to, ...zonaDe(nombres.get(color)) }));
}

const tablaPorNombre = (liga, re) => (liga.tables_groups ?? []).flatMap((g) => g.tables ?? []).find((t) => re.test(t.name ?? ''))?.table;

export function tablaAnual(liga, mapTeam) {
  const t = tablaPorNombre(liga, /anual/i);
  if (!t) return null;
  const donde = 'tabla anual';
  return {
    id: 'tabla-anual',
    name: 'Tabla anual',
    type: 'general',
    rows: t.rows.map((r, i) => {
      const [gf, gc] = String(valor(r, 'Goals') ?? '').split(':').map((x) => Number.parseInt(x, 10));
      if (!Number.isInteger(gf) || !Number.isInteger(gc)) throw new Error(`Promiedos: ${donde}: goles inválidos de ${r.entity?.object?.name}`);
      return {
        position: i + 1,
        team: equipoDelSitio(r.entity?.object, mapTeam),
        played: entero(r, 'GamePlayed', donde),
        won: entero(r, 'GamesWon', donde),
        drawn: entero(r, 'GamesEven', donde),
        lost: entero(r, 'GamesLost', donde),
        goalsFor: gf,
        goalsAgainst: gc,
        goalDiff: gf - gc,
        points: entero(r, 'Points', donde),
      };
    }),
    zones: zonasDe(t),
  };
}

// Promedios: Promiedos pone los puntos de cada temporada en columnas tituladas "24", "25", "26"
// (con claves que no tienen que ver, como GamesWon): se leen por el título de la columna.
export function tablaPromedios(liga, mapTeam) {
  const t = tablaPorNombre(liga, /promedios/i);
  if (!t) return null;
  const donde = 'promedios';
  const columnas = (t.columns ?? []).filter((c) => /^\d{2}$/.test(c.title ?? ''));
  if (!columnas.length) throw new Error('Promiedos: promedios sin columnas de temporadas (¿cambió la página?)');
  return {
    id: 'promedios',
    name: 'Promedios',
    type: 'promedios',
    seasons: columnas.map((c) => 2000 + Number(c.title)),
    rows: t.rows.map((r, i) => {
      const seasonPoints = columnas.map((c) => entero(r, c.key, donde));
      const points = seasonPoints.reduce((a, b) => a + b, 0);
      const played = entero(r, 'GamePlayed', donde);
      if (points !== entero(r, 'Points', donde)) throw new Error(`Promiedos: promedios: los puntos por temporada de ${r.entity?.object?.name} no suman el total`);
      // El promedio que publica Promiedos (redondea 0,8125 a 0,812, como la carga manual),
      // controlado contra puntos / partidos.
      const average = Number.parseFloat(valor(r, 'Pct') ?? '');
      if (!Number.isFinite(average) || Math.abs(average - points / played) > 0.0005 + 1e-9) {
        throw new Error(`Promiedos: promedios: el promedio de ${r.entity?.object?.name} no coincide con puntos / partidos`);
      }
      return {
        position: i + 1,
        team: equipoDelSitio(r.entity?.object, mapTeam),
        seasonPoints,
        points,
        played,
        average,
      };
    }),
    zones: zonasDe(t),
  };
}

// ---------------------------------------------------------------------------
// Penales. Promiedos los muestra en cada partido pero no en la tabla de goleadores; los
// partidos de ESPN (los de data/fixtures.json) marcan cada gol de penal. Se cruzan por
// jugador: "Ronaldo Martínez" de Promiedos es "R. Martínez" en ESPN.
// ---------------------------------------------------------------------------

const normal = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\./g, ' ').replace(/\s+/g, ' ').trim();

// "R. Martínez" (ESPN) corresponde a "Ronaldo Martínez" y a "Ramiro José Martínez".
function mismoJugador(espn, nombre) {
  const [inicial, ...resto] = normal(espn).split(' ');
  const apellido = resto.join(' ');
  const n = normal(nombre);
  return Boolean(inicial && apellido) && n.startsWith(inicial) && (n === `${inicial} ${apellido}` || n.endsWith(` ${apellido}`));
}

// Goles de cada jugador en los partidos de ESPN: "nombre ESPN" → equipo → { goles, penales }.
export function golesPorJugador(matches) {
  const out = new Map();
  const vistos = new Set();
  for (const m of matches) {
    if (vistos.has(m.id)) continue; // un partido del Tomba está en las dos listas
    vistos.add(m.id);
    for (const g of m.goals ?? []) {
      if (g.ownGoal) continue;
      const equipo = m[g.team]?.id;
      if (!out.has(g.player)) out.set(g.player, new Map());
      const porEquipo = out.get(g.player);
      if (!porEquipo.has(equipo)) porEquipo.set(equipo, { goles: 0, penales: 0 });
      const c = porEquipo.get(equipo);
      c.goles += 1;
      if (g.penalty) c.penales += 1;
    }
  }
  return out;
}

// Penales de un goleador de Promiedos, o null si no se puede saber con seguridad.
// Se toman sus goles con el equipo actual y, si cambió de club en el torneo, los del otro
// equipo solo mientras la suma no pase los goles que da Promiedos (así no se mezclan dos
// jugadores distintos con la misma inicial y apellido).
export function penalesDe(s, porJugador) {
  const candidatos = [...porJugador.keys()].filter((k) => mismoJugador(k, s.player.name));
  const grupos = candidatos.flatMap((k) => [...porJugador.get(k)].map(([equipo, c]) => ({ equipo, ...c })));
  const propios = grupos.filter((g) => g.equipo === s.team.id);
  if (!propios.length) return null;
  let goles = propios.reduce((n, g) => n + g.goles, 0);
  let penales = propios.reduce((n, g) => n + g.penales, 0);
  if (goles > s.goals) return null; // más goles que en Promiedos: hay dos jugadores mezclados
  for (const g of grupos.filter((x) => x.equipo !== s.team.id)) {
    if (goles + g.goles <= s.goals) {
      goles += g.goles;
      penales += g.penales;
    }
  }
  // Los partidos de ESPN tienen que cubrir sus goles (se tolera uno que ESPN no tenga): si
  // cubren menos (por ejemplo Promiedos cuenta toda la temporada y ESPN solo el torneo en
  // curso), los penales saldrían de menos.
  if (goles < s.goals - 1) return null;
  return penales;
}

export function agregarPenales(scorers, matches) {
  const porJugador = golesPorJugador(matches);
  const con = (lista) => lista.map((s) => ({ ...s, penalties: penalesDe(s, porJugador) }));
  return { ...scorers, league: con(scorers.league), team: con(scorers.team) };
}

// Descarga: 1 página (liga) o 2 (liga y equipo, si el Tomba juega el torneo).
// Goleadores (con penales) y tablas extra (anual y promedios, las que haya).
// matches: partidos de ESPN con goles, para los penales.
export async function fetchPromiedos(client, config, mapTeam, { participa, matches = [] }) {
  const { liga, equipo } = config.promiedos;
  const ligaData = await client.page(liga);
  const equipoData = participa ? await client.page(equipo) : null;
  const scorers = normalizarGoleadores(ligaData, equipoData, mapTeam, {
    limit: config.espn.scorersLimit ?? 25,
    nombreLiga: ligaData.league?.name ?? null,
  });
  const tablas = [tablaAnual(ligaData, mapTeam), tablaPromedios(ligaData, mapTeam)].filter(Boolean);
  return { scorers: agregarPenales(scorers, matches), tablas };
}

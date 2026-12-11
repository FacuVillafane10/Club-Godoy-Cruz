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
  // Promiedos no informa penales ni partidos jugados.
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

// Descarga: 1 página (liga) o 2 (liga y equipo, si el Tomba juega el torneo).
export async function fetchGoleadores(client, config, mapTeam, { participa }) {
  const { liga, equipo } = config.promiedos;
  const ligaData = await client.page(liga);
  const equipoData = participa ? await client.page(equipo) : null;
  return normalizarGoleadores(ligaData, equipoData, mapTeam, {
    limit: config.espn.scorersLimit ?? 25,
    nombreLiga: ligaData.league?.name ?? null,
  });
}

// Goleadores, tabla anual, promedios, plantel y números de fecha desde Promiedos
// (www.promiedos.com.ar). Las páginas (Next.js) traen los datos en un JSON dentro del HTML
// (<script id="__NEXT_DATA__">), y se lee ese JSON, no el HTML visible. Los partidos de cada
// fecha no están en la página: salen de su API (api.promiedos.com.ar, la misma que usa la
// página). Si Promiedos cambia la forma, falla con un mensaje claro y queda lo ya publicado.
//
// Solo este archivo conoce la forma de las páginas de Promiedos.
//
// Horarios: la API da start_time ("12-12-2026 16:00") en la hora del país de quien pide, según su
// IP. Se le pide siempre la de Argentina (country_id=AR): sin eso, la hora cambia según dónde
// corra el workflow. Las páginas ignoran ese parámetro: de ahí no se toman horarios.

import { withRanks } from '../lib/output.mjs';
import { EQUIPOS_ESPN, fechaLocal, slug } from './espn.mjs';
import { estadoJuego } from '../../JavaScript/lib/promiedos-partido.js';

const BASE = 'https://www.promiedos.com.ar';
const API = 'https://api.promiedos.com.ar';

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
  // pageProps completo (datos de la página y menú).
  async function props(path) {
    const url = `${BASE}/${path}`;
    const res = await fetchImpl(url, { headers: { accept: 'text/html' } });
    calls += 1;
    if (!res.ok) throw new Error(`Promiedos ${url}: HTTP ${res.status}`);
    log(`  GET promiedos /${path}`);
    return propsDePagina(await res.text(), url);
  }
  // Solo los datos de la página.
  const page = async (path) => (await props(path)).data;
  // JSON de la API.
  async function api(path) {
    const url = `${API}/${path}${path.includes('?') ? '&' : '?'}country_id=AR`;
    const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
    calls += 1;
    if (!res.ok) throw new Error(`Promiedos ${url}: HTTP ${res.status}`);
    log(`  GET promiedos-api /${path}`);
    return res.json();
  }
  return { page, props, api, stats: () => ({ calls }) };
}

// pageProps del JSON de una página de Promiedos, con sus datos en .data.
export function propsDePagina(html, url = 'Promiedos') {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error(`${url}: no tiene __NEXT_DATA__ (¿cambió la página?)`);
  const props = JSON.parse(m[1])?.props?.pageProps;
  if (!props?.data || typeof props.data !== 'object') throw new Error(`${url}: __NEXT_DATA__ sin pageProps.data`);
  return props;
}

// El JSON de datos de una página de Promiedos.
export const datosDePagina = (html, url) => propsDePagina(html, url).data;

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

// Clubes de la Nacional que Promiedos y ESPN (la tabla del sitio) escriben distinto.
const ID_DEL_SITIO = {
  'arsenal-sarandi': 'arsenal-sarandi',
  'estudiantes-buenos-aires': 'estudiantes-buenos-aires',
  'gimnasia-jujuy': 'gimnasia-y-esgrima-jujuy',
  'gimnasia-y-tiro': 'gimnasia-y-tiro-salta',
  'mitre-sde': 'mitre-santiago-del-estero',
  'racing-cordoba': 'racing-cordoba',
};

// Página de cada club de una liga. equipos: Map id → equipo de la tabla publicada. Devuelve
// { paginas: Map id → { equipo, path }, faltan: [ids de la tabla sin página] }.
export function paginasDeClubes(liga, mapTeam, equipos) {
  const paginas = new Map();
  for (const [idPromiedos, p] of equiposDeLiga(liga)) {
    const id = ID_DEL_SITIO[p.url_name] ?? equipoDelSitio(p, mapTeam).id;
    if (equipos.has(id)) paginas.set(id, { equipo: equipos.get(id), path: `team/${p.url_name}/${idPromiedos}` });
  }
  return { paginas, faltan: [...equipos.keys()].filter((id) => !paginas.has(id)) };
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

// Nombres como los muestra el sitio: Promiedos a veces los trae con espacios de más (" Tomás Attis").
const limpio = (txt) => (typeof txt === 'string' ? txt.replace(/\s+/g, ' ').trim() : txt);

function goleador(r, team) {
  const name = limpio(r.entity?.object?.name);
  const n = goles(r);
  if (!name || n === null) throw new Error(`Promiedos: goleador sin nombre o sin goles (${JSON.stringify(r).slice(0, 120)})`);
  // Promiedos no informa partidos jugados; los penales se agregan después (agregarPenales).
  return { player: { id: slug(name), name, photo: null }, team, goals: n, penalties: null, played: null };
}

// Goleadores del torneo (página de la liga) y, si se pasa, del Tomba (página del equipo, con
// todos sus goleadores: la de la liga trae solo los 100 primeros).
export function normalizarGoleadores(liga, equipo, mapTeam, { limit = 25, nombreLiga = null, year = null } = {}) {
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
    // "Primera Nacional - 2026": hasta que hay goles del torneo nuevo, la página trae elegido el anterior.
    const anio = Number(/ - (\d{4})$/.exec(filtro.name ?? '')?.[1]);
    const esOtro = Boolean(year && anio && anio !== year);
    team = esOtro ? [] : tablaDeGoles(filtro.tables, `la página del equipo (${filtro.name})`).map((r) => goleador(r, t)).filter((s) => s.goals > 0);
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
      if (!Number.isFinite(average) || Math.abs(average - (played ? points / played : 0)) > 0.0005 + 1e-9) {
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

// Descensos: Promiedos marca el de los promedios pero no el de la tabla anual (`descensoAnual`:
// cuántos bajan por ella, config.mjs). Si el último es el mismo en las dos, ya baja por promedios y el
// otro descenso pasa al siguiente de la anual (Estatuto AFA, art. 93; pasó en 2025: San Martín (SJ)
// último en las dos y Godoy Cruz anteúltimo de la anual).
export function marcarDescensos(tablas, descensoAnual = 0) {
  const anual = tablas.find((t) => t.id === 'tabla-anual');
  if (!descensoAnual || !anual?.rows.length) return tablas;
  const esDescenso = (z) => z.type === 'descenso';
  const n = anual.rows.length;
  if (!anual.zones.some(esDescenso)) anual.zones.push({ from: n - descensoAnual + 1, to: n, type: 'descenso', label: 'Descenso' });

  const zona = anual.zones.find(esDescenso);
  const promedios = tablas.find((t) => t.id === 'promedios');
  const [a, p] = [anual.rows.at(-1), promedios?.rows.at(-1)];
  if (promedios?.zones.some(esDescenso) && p.played > 0 && a.played > 0 && a.team.id === p.team.id
    && zona.from === n - descensoAnual + 1) zona.from -= 1;
  return tablas;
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
export async function fetchPromiedos(client, config, mapTeam, { participa, matches = [], year = null }) {
  const { liga, equipo } = config.promiedos;
  const ligaData = await client.page(liga);
  // Fixture publicado y nada jugado: todavía no hay goleadores (la página no trae la tabla).
  const sinJugar = matches.length > 0 && matches.every((m) => m.status === 'programado' || m.status === 'postergado');
  const equipoData = participa && !sinJugar ? await client.page(equipo) : null;
  const scorers = sinJugar ? { schemaVersion: 1, league: [], team: [] } : normalizarGoleadores(ligaData, equipoData, mapTeam, {
    limit: config.espn.scorersLimit ?? 25,
    nombreLiga: ligaData.league?.name ?? null,
    year,
  });
  const tablas = marcarDescensos([tablaAnual(ligaData, mapTeam), tablaPromedios(ligaData, mapTeam)].filter(Boolean), config.espn.descensoAnual);
  return { scorers: agregarPenales(scorers, matches), tablas };
}

// ---------------------------------------------------------------------------
// Número de fecha de los partidos de ESPN (que no lo informa). Promiedos lo tiene: la página
// de la liga lista las fechas ("Fecha 1" … "Fecha 36") y la API da los partidos de cada una.
// Los equipos se llaman distinto en cada fuente ("mitre-santiago-del-estero" / "mitre-sde"):
// los que no coinciden se cruzan por los partidos (mismo rival, mismo día).
// ---------------------------------------------------------------------------

// "Fecha 12" → { fecha: 12, key }. Solo la fase regular.
export function rondasRegulares(liga) {
  const filtros = liga?.games?.filters;
  if (!Array.isArray(filtros)) throw new Error('la liga no trae games.filters (¿cambió la página?)');
  return filtros.map((f) => ({ fecha: Number(/^Fecha (\d+)$/.exec(f.name ?? '')?.[1]), key: f.key }))
    .filter((r) => r.fecha > 0 && r.key);
}

// "25-07-2026 13:00", hora de Argentina (la API se pide con country_id=AR) → milisegundos.
export function horaDePromiedos(txt) {
  const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(txt ?? ''));
  return m ? Date.parse(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00-03:00`) : NaN;
}

// Partidos de una fecha (respuesta de la API): local, visitante y hora.
export function juegosDeRonda(body, fecha) {
  if (!Array.isArray(body?.games)) throw new Error(`Fecha ${fecha}: la API no trae games`);
  return body.games.map((g) => {
    const [local, visitante] = g.teams ?? [];
    if (!local?.url_name || !visitante?.url_name) throw new Error(`Fecha ${fecha}: partido ${g.id} sin equipos`);
    return { fecha, local: local.url_name, visitante: visitante.url_name, hora: horaDePromiedos(g.start_time) };
  });
}

const DIA_Y_MEDIO = 36 * 3600 * 1000;

// Equipo de ESPN (id) → equipo de Promiedos (url_name). Primero los que se llaman igual; el
// resto, por votos: en cada partido de ESPN con un equipo ya cruzado se busca el de Promiedos
// del mismo equipo, de local o de visitante igual, a menos de un día y medio, y el rival vota.
export function cruzarEquipos(partidos, juegos) {
  const deEspn = new Set(partidos.flatMap((m) => [m.home.id, m.away.id]));
  const dePromiedos = new Set(juegos.flatMap((j) => [j.local, j.visitante]));
  const cruce = new Map([...deEspn].filter((id) => dePromiedos.has(id)).map((id) => [id, id]));
  const usados = () => new Set(cruce.values());
  for (let vuelta = 0; vuelta < 10 && cruce.size < deEspn.size; vuelta += 1) {
    const votos = new Map();
    const usado = usados();
    const votar = (espnId, url) => {
      if (cruce.has(espnId) || usado.has(url)) return;
      const v = votos.get(espnId) ?? new Map();
      v.set(url, (v.get(url) ?? 0) + 1);
      votos.set(espnId, v);
    };
    for (const m of partidos) {
      const t = Date.parse(m.date);
      for (const [conocido, otro, lado] of [[m.home.id, m.away.id, 'local'], [m.away.id, m.home.id, 'visitante']]) {
        const p = cruce.get(conocido);
        if (!p || cruce.has(otro)) continue;
        const j = juegos.find((x) => x[lado] === p && Math.abs(x.hora - t) < DIA_Y_MEDIO);
        if (j) votar(otro, lado === 'local' ? j.visitante : j.local);
      }
    }
    let nuevos = 0;
    for (const [espnId, v] of votos) {
      const [[url, n], segundo] = [...v].sort((a, b) => b[1] - a[1]);
      if (segundo && segundo[1] * 2 > n) continue; // empate o duda: se espera otra vuelta
      if (usados().has(url)) continue;
      cruce.set(espnId, url);
      nuevos += 1;
    }
    if (!nuevos) break;
  }
  return cruce;
}

// { idDePartidoEspn: fecha } para los partidos de la fase regular. Error si un equipo no se
// cruza. Un partido que Promiedos no trae también es error, salvo que se pase `faltan`: ahí se
// anota en esa lista y se devuelven los demás.
export function fechasPorPartido(partidos, juegos, { faltan: anotar = null } = {}) {
  const cruce = cruzarEquipos(partidos, juegos);
  const sinCruzar = [...new Set(partidos.flatMap((m) => [m.home, m.away]).filter((t) => !cruce.has(t.id)).map((t) => t.name))];
  if (sinCruzar.length) throw new Error(`equipos de ESPN sin cruzar con Promiedos: ${sinCruzar.join(', ')}`);
  const porCruce = new Map();
  for (const j of juegos) {
    const k = `${j.local}|${j.visitante}`;
    if (!porCruce.has(k)) porCruce.set(k, []);
    porCruce.get(k).push(j);
  }
  const out = {};
  const faltan = [];
  for (const m of partidos) {
    const candidatos = porCruce.get(`${cruce.get(m.home.id)}|${cruce.get(m.away.id)}`) ?? [];
    // Si se enfrentan dos veces con la misma localía, la de hora más cercana.
    const t = Date.parse(m.date);
    const j = [...candidatos].sort((a, b) => Math.abs(a.hora - t) - Math.abs(b.hora - t))[0];
    if (j) out[m.id] = j.fecha;
    else faltan.push(`${m.home.name}-${m.away.name}`);
  }
  if (anotar) anotar.push(...faltan);
  else if (faltan.length) throw new Error(`partidos de ESPN que no están en Promiedos: ${faltan.slice(0, 5).join(', ')}${faltan.length > 5 ? '…' : ''}`);
  return out;
}

const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Partidos de las fechas de la fase regular: [{ fecha, body }]. Promiedos a veces contesta con
// fechas vacías o a medias, y con la lista de fechas cortada: se junta lo de varias vueltas (hasta
// `intentos`) y se vuelven a pedir solo las que tienen menos partidos que la más completa.
// `total`: partidos que tiene que haber; sin eso alcanza con que todas las fechas tengan los mismos.
// Devuelve { rondas, completo }.
export async function descargarRondas(client, ligaPath, { total = null, intentos = 6, espera = 5000 } = {}) {
  const id = String(ligaPath ?? '').split('/').pop();
  if (!id) throw new Error('falta la página de la liga en Promiedos');
  const claves = new Map();
  const porFecha = new Map(); // fecha → Map(partido → juego)
  const cuantos = (f) => porFecha.get(f)?.size ?? 0;
  const maximo = () => Math.max(0, ...[...claves.keys()].map(cuantos));
  const completo = () => maximo() > 0 && [...claves.keys()].every((f) => cuantos(f) === maximo())
    && (total === null || claves.size * maximo() >= total);
  for (let i = 0; i < intentos; i += 1) {
    if (i) await pausa(espera);
    // Desde la segunda vuelta la dirección cambia: la misma queda 5 minutos en la caché de Promiedos.
    const v = i ? `?v=${Date.now()}` : '';
    for (const r of rondasRegulares(await client.page(`${ligaPath}${v}`))) claves.set(r.fecha, r.key);
    if (!claves.size) throw new Error('la liga no tiene fechas de fase regular');
    const pedir = [...claves].filter(([f]) => !cuantos(f) || cuantos(f) < maximo());
    for (const [fecha, key] of pedir) {
      const body = await client.api(`league/games/${id}/${key}${v}`);
      if (!Array.isArray(body?.games)) throw new Error(`Fecha ${fecha}: la API no trae games`);
      const juegos = porFecha.get(fecha) ?? new Map();
      for (const g of body.games) juegos.set(g.id ?? g.teams?.map((t) => t.url_name).join('|'), g);
      porFecha.set(fecha, juegos);
    }
    if (completo()) break;
  }
  const rondas = [...claves.keys()].sort((a, b) => a - b).map((fecha) => ({ fecha, body: { games: [...porFecha.get(fecha).values()] } }));
  return { rondas, completo: completo() };
}

// Descarga las fechas y las cruza con los partidos de ESPN. Si Promiedos no llegó a dar todas,
// devuelve las confirmadas; error si no confirma ni la mitad (¿cambió la página?). Promiedos solo
// tiene la temporada actual: si los partidos son de otro año, el error lleva `otraTemporada: true`.
export async function fechasDePromiedos(client, ligaPath, partidos, opciones = {}) {
  const { rondas } = await descargarRondas(client, ligaPath, { total: partidos.length, ...opciones });
  const juegos = rondas.flatMap((r) => juegosDeRonda(r.body, r.fecha));
  const anios = (lista) => new Set(lista.map((t) => new Date(t).getUTCFullYear()));
  const deEspn = anios(partidos.map((m) => m.date));
  if (juegos.length && ![...anios(juegos.map((j) => j.hora))].some((a) => deEspn.has(a))) {
    throw Object.assign(new Error('Promiedos ya muestra otra temporada'), { otraTemporada: true });
  }
  const faltan = [];
  const fechas = fechasPorPartido(partidos, juegos, { faltan });
  if (faltan.length * 2 > partidos.length) throw new Error(`Promiedos no trae ${faltan.length} de ${partidos.length} partidos de ESPN: ${faltan.slice(0, 5).join(', ')}…`);
  return fechas;
}

// ---------------------------------------------------------------------------
// Fixture de respaldo: cuando ESPN todavía no cargó los partidos de un torneo que ya se sorteó
// (pasa con el Apertura: la Liga publica el fixture en diciembre y ESPN lo carga más tarde), los
// partidos salen de Promiedos, con los mismos equipos que la tabla de ESPN. Van marcados
// `provisional: true` y con id "promiedos-…": cuando ESPN los publique se reemplazan por los de
// ESPN (otro id), así que el prode no los ofrece (los pronósticos se guardan por id).
// Promiedos pone la misma hora a todos los partidos de una fecha sin horarios: esa fecha queda
// "hora a confirmar" (T00:00, como ESPN).
// ---------------------------------------------------------------------------

// rondas: [{ fecha, body }] (body: respuesta de league/games). equipos: Map id → equipo de la
// tabla de ESPN. Error si un equipo de Promiedos no está en la tabla.
export function partidosDeFechas(rondas, mapTeam, equipos) {
  const faltan = new Set();
  const equipo = (t) => {
    const m = equipoDelSitio(t, mapTeam);
    const deTabla = equipos.get(m.id);
    if (!deTabla) faltan.add(t?.name ?? t?.url_name ?? '?');
    return deTabla ?? m;
  };
  const matches = [];
  for (const { fecha, body } of rondas) {
    if (!Array.isArray(body?.games)) throw new Error(`Fecha ${fecha}: la API no trae games`);
    const horas = new Set(body.games.map((g) => g.start_time));
    const sinHorarios = body.games.length > 1 && horas.size === 1;
    for (const g of body.games) {
      const [local, visitante] = g.teams ?? [];
      if (!g.id || !local || !visitante) throw new Error(`Fecha ${fecha}: partido ${g.id ?? '?'} sin equipos`);
      const ms = horaDePromiedos(g.start_time);
      if (Number.isNaN(ms)) throw new Error(`Fecha ${fecha}: partido ${g.id} con hora ilegible (${g.start_time})`);
      const home = equipo(local);
      const away = equipo(visitante);
      const { clock: _clock, ...estado } = estadoJuego(g, home, away);
      matches.push({
        id: `promiedos-${g.id}`,
        round: `Fecha ${fecha}`,
        matchday: fecha,
        date: fechaLocal(new Date(ms).toISOString(), !sinHorarios),
        home,
        away,
        venue: null,
        ...estado,
        provisional: true,
      });
    }
  }
  if (faltan.size) throw new Error(`equipos de Promiedos que no están en la tabla de ESPN: ${[...faltan].join(', ')}`);
  return matches.sort((a, b) => new Date(a.date) - new Date(b.date) || a.matchday - b.matchday);
}

// Descarga: la página de la liga (sus fechas) y una consulta a la API por fecha. `total`:
// partidos ya publicados, para notar una lista de fechas cortada. Si no llega completo, el error
// lleva `incompleto: true` (es Promiedos, no un cambio de formato).
export async function fixtureDePromiedos(client, ligaPath, mapTeam, equipos, opciones = {}) {
  const { rondas, completo } = await descargarRondas(client, ligaPath, opciones);
  if (!completo) throw Object.assign(new Error('Promiedos contestó con fechas incompletas'), { incompleto: true });
  return partidosDeFechas(rondas, mapTeam, equipos);
}

// ---------------------------------------------------------------------------
// Plantel (página del equipo). Promiedos no tiene números de camiseta ni fotos.
// ---------------------------------------------------------------------------

const POSICIONES = { Arqueros: 'arquero', Defensores: 'defensor', Mediocampistas: 'mediocampista', Delanteros: 'delantero' };

// Países por código de Promiedos ("ba" → "Argentina"), sacados del menú de la misma página
// (cada país del menú tiene su bandera en .../images/country/{código}/1).
export function paisesDelMenu(menuData) {
  const out = {};
  for (const c of menuData?.categories ?? []) {
    const code = /\/country\/([a-z]+)\//.exec(c.icon_url ?? '')?.[1];
    if (code && !['Internacional', 'Selecciones'].includes(c.name)) out[code] = c.name;
  }
  return out;
}

// "07/07/1996" → "1996-07-07"; vacío o inválido → null.
function fecha(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(txt ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// "1.88" → 1.88; vacío o fuera de rango → null (Promiedos a veces trae basura en estos campos).
function altura(txt) {
  const n = Number.parseFloat(String(txt ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 1.4 && n < 2.3 ? n : null;
}

// fotos: nombres de archivo de fotos/jugadores/; una foto corresponde a un jugador si se
// llama como él ("lucas-arce.jpeg") o como su apellido ("claa.jpg").
export function normalizarPlantel(props, { fotos = [] } = {}) {
  const equipo = props.data;
  const grupos = equipo.squad?.groups;
  if (!Array.isArray(grupos) || !grupos.length) throw new Error('Promiedos: la página del equipo no tiene plantel (¿cambió la página?)');
  const paises = paisesDelMenu(props.menuData);
  const fotoDe = (nombre) => {
    const completo = slug(nombre);
    const apellido = slug(String(nombre).trim().split(/\s+/).pop());
    const f = fotos.find((x) => x.replace(/\.[a-z]+$/i, '') === completo) ?? fotos.find((x) => x.replace(/\.[a-z]+$/i, '') === apellido);
    return f ? `fotos/jugadores/${f}` : null;
  };

  const jugadores = [];
  const cuerpoTecnico = [];
  // Dos homónimos en un mismo plantel (pasa): el segundo lleva "-2".
  const ids = new Map();
  const idDe = (nombre) => {
    const id = slug(nombre);
    ids.set(id, (ids.get(id) ?? 0) + 1);
    return ids.get(id) > 1 ? `${id}-${ids.get(id)}` : id;
  };
  for (const g of grupos) {
    for (const r of g.rows ?? []) {
      const o = r.entity?.object;
      const nombre = limpio(o?.name);
      if (!nombre) continue;
      const base = { nombre, nacionalidad: paises[o.country_id] ?? null };
      if (o.is_staff) {
        cuerpoTecnico.push({ ...base, rol: limpio(o.formation_position) || g.name });
        continue;
      }
      const posicion = POSICIONES[g.name];
      if (!posicion) throw new Error(`Promiedos: posición desconocida en el plantel: "${g.name}"`);
      jugadores.push({
        id: idDe(nombre),
        ...base,
        posicion,
        puesto: limpio(o.formation_position) || null,
        nacimiento: fecha(o.birthdate),
        altura: altura(o.height),
        foto: fotoDe(nombre),
      });
    }
  }
  if (!jugadores.length) throw new Error('Promiedos: el plantel no tiene jugadores (¿cambió la página?)');
  return { schemaVersion: 1, equipo: equipo.competitor?.name ?? null, cuerpoTecnico, jugadores };
}

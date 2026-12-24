// Adaptador de la fuente pública de ESPN (site.api.espn.com). No es una API oficial ni
// documentada: no pide clave ni tiene costo, pero ESPN la puede cambiar sin aviso. Si una
// respuesta no tiene la forma esperada, la validación de data/ falla y no se escribe nada.
//
// Solo este archivo (y JavaScript/lib/espn-partido.js, que comparte con el marcador en vivo)
// conoce la forma de las respuestas de ESPN: lo que sale de acá ya está en el formato propio de data/.

import { seasonStatus, withRanks } from '../lib/output.mjs';
import { estadoPartido, matchStatus, toInt } from '../../JavaScript/lib/espn-partido.js';

export { matchStatus };

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const STANDINGS = 'https://site.api.espn.com/apis/v2/sports/soccer';

// ---------------------------------------------------------------------------
// Cliente HTTP
// ---------------------------------------------------------------------------

export function createClient({ fetchImpl = fetch, log = console.log } = {}) {
  let calls = 0;
  async function get(url) {
    const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
    calls += 1;
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const body = await res.json();
    log(`  GET ${url.replace(/^https:\/\/[^/]+/, '')}`);
    return body;
  }
  return { get, stats: () => ({ calls, remaining: null }) };
}

// ---------------------------------------------------------------------------
// Equipos: id de ESPN → código y nombre del sitio (los mismos que la carga manual
// y que los escudos de fotos/escudos/{CÓDIGO}.png). Un equipo que no está acá se
// muestra con el nombre y el escudo de ESPN.
// ---------------------------------------------------------------------------

export const EQUIPOS_ESPN = {
  9739: ['ALD', 'Aldosivi'],
  3: ['ARG', 'Argentinos Juniors'],
  9785: ['ATU', 'Atlético Tucumán'],
  235: ['BAN', 'Banfield'],
  10060: ['BAR', 'Barracas Central'],
  4: ['BEL', 'Belgrano'],
  5: ['BOC', 'Boca Juniors'],
  11989: ['CCO', 'Central Córdoba'],
  7: ['COL', 'Colón'],
  18260: ['DMA', 'Deportivo Madryn'],
  8950: ['DYJ', 'Defensa y Justicia'],
  17702: ['RIE', 'Deportivo Riestra'],
  8: ['EST', 'Estudiantes (LP)'],
  19685: ['ERC', 'Estudiantes (RC)'],
  11972: ['GMZ', 'Gimnasia y Esgrima (Mendoza)'],
  9: ['GLP', 'Gimnasia y Esgrima (LP)'],
  6756: ['GOD', 'Godoy Cruz'],
  10: ['HUR', 'Huracán'],
  11: ['IND', 'Independiente'],
  9744: ['IRV', 'Independiente Rivadavia'],
  2975: ['INS', 'Instituto'],
  12: ['LAN', 'Lanús'],
  14: ['NOB', "Newell's Old Boys"],
  7764: ['PLA', 'Platense'],
  15: ['RAC', 'Racing Club'],
  16: ['RIV', 'River Plate'],
  17: ['CEN', 'Rosario Central'],
  18: ['SLO', 'San Lorenzo'],
  10158: ['SAR', 'Sarmiento'],
  19: ['TAL', 'Talleres'],
  7767: ['TIG', 'Tigre'],
  20: ['UNI', 'Unión'],
  21: ['VEL', 'Vélez Sarsfield'],
};

const stripAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
export const slug = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// logos: códigos con escudo propio en fotos/escudos/.
export function makeTeamMapper(logos = new Set()) {
  return (t) => {
    const known = EQUIPOS_ESPN[t?.id];
    const name = known?.[1] ?? t?.displayName ?? t?.name ?? '?';
    const code = known?.[0] ?? t?.abbreviation ?? name.slice(0, 3).toUpperCase();
    const espnLogo = (t?.logos ?? []).find((l) => /^https:\/\//.test(l.href ?? ''))?.href
      ?? (t?.logo && /^https:\/\//.test(t.logo) ? t.logo : null);
    return {
      id: slug(name),
      name,
      shortName: code,
      logo: known && logos.has(code) ? `fotos/escudos/${code}.png` : espnLogo,
    };
  };
}

// ---------------------------------------------------------------------------
// Nombres de fases: ESPN los da en inglés.
// ---------------------------------------------------------------------------

const INSTANCIAS = [
  [/first round/i, 'Primera ronda'],
  [/round of 32/i, '16avos de final'],
  [/round of 16/i, 'Octavos de final'],
  [/quarter/i, 'Cuartos de final'],
  [/semi/i, 'Semifinal'],
  [/final/i, 'Final'],
];

// "Torneo Apertura" → "Apertura"; "Clausura - Semifinals" → "Clausura".
export function torneo(typeName) {
  const n = String(typeName ?? '').replace(/^torneo\s+/i, '').split(' - ')[0].trim();
  return /regular season|championship/i.test(n) ? '' : n;
}

// Nombre de la instancia de un partido: "Apertura" (fase regular) o "Clausura · Semifinal".
export function roundName(typeName) {
  const name = String(typeName ?? '');
  const base = torneo(name);
  const [, instancia = ''] = name.split(' - ');
  const fase = instancia || (/final/i.test(name) && !base ? name : '');
  const hit = fase && INSTANCIAS.find(([re]) => re.test(fase));
  const es = hit ? hit[1] : '';
  return [base, es].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------
// Normalización (funciones puras, cubiertas por scripts/test)
// ---------------------------------------------------------------------------

const stat = (entry, name) => entry.stats?.find((s) => s.name === name)?.value;

export function normalizeStandings(body, mapTeam, zonas = []) {
  const groups = (body?.children ?? []).filter((g) => g.standings?.entries?.length);
  const zona = groups.length > 1;
  const tables = groups.map((g, gi) => {
    const name = (g.name ?? g.abbreviation ?? '').replace(/\bGroup\b/g, 'Grupo').trim() || (zona ? `Grupo ${gi + 1}` : 'Tabla');
    const sorted = [...g.standings.entries].sort((a, b) => (stat(a, 'rank') ?? 99) - (stat(b, 'rank') ?? 99));
    return {
      id: slug(name) || `tabla-${gi + 1}`,
      name,
      type: zona ? 'zona' : 'general',
      rows: sorted.map((e, i) => {
        const won = toInt(stat(e, 'wins'));
        const drawn = toInt(stat(e, 'ties'));
        const lost = toInt(stat(e, 'losses'));
        const goalsFor = toInt(stat(e, 'pointsFor'));
        const goalsAgainst = toInt(stat(e, 'pointsAgainst'));
        return {
          position: i + 1,
          team: mapTeam(e.team),
          played: toInt(stat(e, 'gamesPlayed')),
          won, drawn, lost, goalsFor, goalsAgainst,
          goalDiff: goalsFor - goalsAgainst,
          points: toInt(stat(e, 'points')),
        };
      }),
      zones: zonas.map((z) => ({ ...z })),
    };
  });
  return { schemaVersion: 1, tables };
}

const pad = (n) => String(n).padStart(2, '0');
// Hora argentina (UTC-3 fijo, sin horario de verano desde 2009), como la carga manual.
// Sin hora confirmada: el día a las 00:00, que el sitio muestra como "hora a confirmar".
export function fechaLocal(iso, timeValid = true) {
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  const dia = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return timeValid === false ? `${dia}T00:00:00-03:00` : `${dia}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00-03:00`;
}

// "clausura---quarterfinals" → "Clausura - Quarterfinals"; "torneo-clausura" → "Torneo Clausura"
// (el partido del marcador de la liga trae el slug; el fixture de un equipo, el nombre).
export function typeNameFromSlug(slugTxt) {
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  return String(slugTxt ?? '').split('---').map((p) => p.split('-').filter(Boolean).map(cap).join(' ')).join(' - ');
}

export function eventToMatch(e, mapTeam) {
  const comp = e.competitions?.[0] ?? {};
  const home = comp.competitors?.find((c) => c.homeAway === 'home');
  const away = comp.competitors?.find((c) => c.homeAway === 'away');
  // El minuto de juego solo lo usa el marcador en vivo: no va a data/.
  const { status, score, detail, goals } = estadoPartido(e, mapTeam);
  const m = {
    id: String(e.id),
    round: roundName(e.seasonType?.name ?? typeNameFromSlug(e.season?.slug)),
    date: fechaLocal(e.date, e.timeValid ?? comp.timeValid),
    status,
    home: mapTeam(home?.team),
    away: mapTeam(away?.team),
    score,
    venue: comp.venue?.fullName ?? null,
  };
  if (detail) m.detail = detail;
  if (goals) m.goals = goals;
  return m;
}

const byDate = (a, b) => new Date(a.date) - new Date(b.date);

export function normalizeFixtures(body, mapTeam) {
  return (body?.events ?? []).map((e) => eventToMatch(e, mapTeam)).sort(byDate);
}

// "Matches: 16, Goals: 9" → 16.
const partidos = (txt) => toInt(/Matches:\s*(\d+)/i.exec(txt ?? '')?.[1]);

export function normalizeScorers(body, mapTeam, espnTeamId, limit) {
  const leaders = body?.stats?.find((c) => c.name === 'goalsLeaders')?.leaders ?? [];
  const all = leaders.map((l) => ({
    espnTeam: String(l.athlete?.team?.id ?? ''),
    s: {
      player: { id: String(l.athlete?.id ?? slug(l.athlete?.displayName ?? '')), name: l.athlete?.displayName ?? '?', photo: null },
      team: mapTeam(l.athlete?.team),
      goals: toInt(l.value) ?? 0,
      penalties: null,
      played: partidos(l.displayValue),
    },
  })).filter((x) => x.s.goals > 0);
  // ESPN ya las da ordenadas (goles y, ante igualdad, menos partidos): se respeta ese orden.
  const league = withRanks(all.slice(0, limit).map((x) => x.s));
  const team = withRanks(all.filter((x) => espnTeamId && x.espnTeam === String(espnTeamId)).map((x) => x.s));
  return { schemaVersion: 1, league, team };
}

// ---------------------------------------------------------------------------
// Partidos de toda la liga en el torneo actual. ESPN no acepta rangos de fechas: se
// pide día por día (los días con partidos vienen en el calendario del marcador). Los
// días ya terminados quedan en un caché y no se vuelven a pedir.
// ---------------------------------------------------------------------------

// Subir al cambiar lo que se guarda de cada partido: el caché viejo se descarta y se vuelve a bajar.
export const CACHE_VERSION = 2;

const ymd = (iso) => String(iso).slice(0, 10).replace(/-/g, '');
const hoyAr = (now) => ymd(new Date(now.getTime() - 3 * 3600 * 1000).toISOString());
const sumarDias = (yyyymmdd, n) => {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + n));
  return ymd(d.toISOString());
};

// Número de fecha de la fase regular. ESPN no lo informa: cada equipo juega un partido
// por fecha, así que en orden cronológico la fecha de un partido es la siguiente a la
// última que jugaron sus equipos. Un partido postergado va a la fecha que les quedó
// pendiente a los dos (por ejemplo, la 2 jugada después de la 4).
// Modifica los partidos: agrega matchday y "· Fecha N" al nombre de la instancia.
export function asignarFechas(regulares) {
  const jugadas = new Map();
  const pendientes = new Map();
  for (const m of [...regulares].sort(byDate)) {
    const a = m.home.id;
    const b = m.away.id;
    const ja = jugadas.get(a) ?? 0;
    const jb = jugadas.get(b) ?? 0;
    const pa = pendientes.get(a) ?? new Set();
    const pb = pendientes.get(b) ?? new Set();
    const comun = [...pa].filter((x) => pb.has(x)).sort((x, y) => x - y)[0];
    let fecha;
    if (comun) {
      fecha = comun;
      pa.delete(fecha);
      pb.delete(fecha);
    } else {
      fecha = Math.max(ja, jb) + 1;
      for (let k = ja + 1; k < fecha; k += 1) pa.add(k);
      for (let k = jb + 1; k < fecha; k += 1) pb.add(k);
      jugadas.set(a, fecha);
      jugadas.set(b, fecha);
    }
    pendientes.set(a, pa);
    pendientes.set(b, pb);
    m.matchday = fecha;
    m.round = [m.round, `Fecha ${fecha}`].filter(Boolean).join(' · ');
  }
  return regulares;
}

// anual: toda la temporada (fase regular, final y reducido de la Primera Nacional) en vez
// de solo el torneo en curso (Apertura o Clausura de la Liga Profesional).
export async function fetchLeagueMatches(client, league, scoreboard, mapTeam, {
  cache = null, now = new Date(), maxDias = 200, anual = false, nombreAnual = '', fechasDe = null, sinFases = false,
} = {}) {
  const year = scoreboard?.leagues?.[0]?.season?.year ?? scoreboard?.season?.year ?? null;
  const torneoActual = anual ? '' : torneo(scoreboard?.leagues?.[0]?.season?.type?.name);
  const clave = anual ? 'anual' : slug(torneoActual);
  const vigente = cache && cache.version === CACHE_VERSION && cache.year === year && cache.torneo === clave;
  const base = vigente ? cache : { dias: {} };
  const out = { version: CACHE_VERSION, year, torneo: clave, dias: {} };
  if (!clave) return { nombre: '', matches: [], cache: out };

  const hoy = hoyAr(now);
  const desdeRefrescar = sumarDias(hoy, -2);
  const dias = [...new Set((scoreboard?.leagues?.[0]?.calendar ?? []).map((x) => ymd(typeof x === 'string' ? x : x?.startDate ?? '')))]
    .filter((d) => /^\d{8}$/.test(d)).sort().reverse();

  let pedidos = 0;
  for (const d of dias) {
    const guardado = base.dias[d];
    const refrescar = !guardado || d >= desdeRefrescar || guardado.some((x) => x.status !== 'finalizado' && x.status !== 'suspendido');
    let partidos = guardado;
    if (refrescar) {
      if (pedidos >= maxDias) break;
      pedidos += 1;
      const body = await client.get(`${SITE}/${league}/scoreboard?dates=${d}`);
      partidos = (body?.events ?? []).map((e) => ({
        ...eventToMatch(e, mapTeam),
        // Ligas de una sola fase (Europa): ESPN pone el nombre de la temporada como fase; se
        // descarta para que todo sea fase regular ("Fecha N").
        ...(sinFases ? { round: '' } : {}),
        torneo: anual ? (e.season?.year === year ? clave : '') : slug(torneo(typeNameFromSlug(e.season?.slug))),
      }));
    }
    const propios = partidos.filter((x) => x.torneo === clave);
    // Un día con partidos solo del torneo (o la temporada) anterior: se llegó al principio del actual.
    if (partidos.length && !propios.length) break;
    out.dias[d] = propios;
  }
  const matches = Object.values(out.dias).flat().map(({ torneo: _t, ...m }) => m).sort(byDate);
  // Fase regular: la instancia es solo el nombre del torneo (las eliminatorias llevan "· Semifinal", etc.).
  const regulares = matches.filter((m) => m.round === torneoActual);
  // Números de fecha de otra fuente (fechasDe: partidos → { id: fecha }, o null si no pudo).
  // Pueden venir incompletos: los confirmados se guardan en el caché, los demás se calculan por
  // orden de partidos y se vuelven a pedir en la próxima corrida.
  asignarFechas(regulares);
  if (fechasDe && regulares.length) {
    const guardadas = vigente ? base.fechas ?? {} : {};
    const fechas = regulares.every((m) => guardadas[m.id]) ? guardadas : { ...guardadas, ...await fechasDe(regulares) };
    const confirmados = regulares.filter((m) => fechas[m.id]);
    if (confirmados.length) out.fechas = Object.fromEntries(confirmados.map((m) => [m.id, fechas[m.id]]));
    for (const m of confirmados) {
      m.matchday = fechas[m.id];
      m.round = [torneoActual, `Fecha ${m.matchday}`].filter(Boolean).join(' · ');
    }
  }
  const nombre = anual ? nombreAnual : torneoActual;
  return { nombre: year ? `${nombre} ${year}`.trim() : nombre, matches, cache: out, pedidos };
}

// ---------------------------------------------------------------------------
// Temporada siguiente. Entre un torneo y el otro ESPN ya publica el fixture del año que viene,
// pero su marcador sigue unas semanas en la temporada terminada. Cuando pasó el último día del
// calendario se le pregunta por el año siguiente: si ya tiene partidos, se usa ese marcador.
// Devuelve null si la temporada actual no terminó o la próxima todavía no está.
// ---------------------------------------------------------------------------

export async function temporadaSiguiente(client, league, scoreboard, now = new Date()) {
  const liga = scoreboard?.leagues?.[0];
  const year = liga?.season?.year;
  const dias = (liga?.calendar ?? []).map((x) => ymd(typeof x === 'string' ? x : x?.startDate ?? '')).filter((d) => /^\d{8}$/.test(d)).sort();
  // Dos días de margen: el último partido puede terminar (o corregirse) al día siguiente.
  if (!year || !dias.length || sumarDias(dias.at(-1), 2) >= hoyAr(now)) return null;
  let body;
  try {
    body = await client.get(`${SITE}/${league}/scoreboard?dates=${year + 1}`);
  } catch {
    return null; // sin el año siguiente se sigue con la temporada actual
  }
  const sig = body?.leagues?.[0];
  const hay = sig?.season?.year === year + 1 && sig.calendar?.length > 0 && body.events?.some((e) => e.season?.year === year + 1);
  return hay ? body : null;
}

// ---------------------------------------------------------------------------
// Descarga completa: 4 consultas más los días de la liga que falten en el caché.
// ---------------------------------------------------------------------------

// fixtureDeRespaldo(mapTeam, equipos): partidos de otra fuente (Promiedos) para cuando ESPN no
// tiene ninguno del torneo actual; null si tampoco hay. equipos: Map id → equipo de la tabla.
export async function fetchData(client, config, { now = new Date(), logos = new Set(), cache = null, fechasDe = null, fixtureDeRespaldo = null } = {}) {
  const { league, teamId, zonas = [], avisos = {}, scorersLimit = 25 } = config.espn;
  const mapTeam = makeTeamMapper(logos);

  let scoreboard = await client.get(`${SITE}/${league}/scoreboard`);
  const siguiente = config.espn.season ? null : await temporadaSiguiente(client, league, scoreboard, now);
  if (siguiente) scoreboard = siguiente;
  // La tabla se pide con el año del marcador: sin año, ESPN puede contestar la de la temporada
  // siguiente mientras el marcador sigue en la anterior, y se mezclarían las dos.
  const season = config.espn.season ?? scoreboard?.leagues?.[0]?.season?.year;
  const standingsBody = await client.get(`${STANDINGS}/${league}/standings${season ? `?season=${season}` : ''}`);
  const year = standingsBody?.season?.year ?? season;
  if (!year) throw new Error('ESPN no informa la temporada en la tabla: revisar la respuesta.');
  // Sin teamId (ligas de otros países: solo tabla y partidos) no se piden el fixture de un
  // equipo ni los goleadores.
  const scheduleBody = teamId ? await client.get(`${SITE}/${league}/teams/${teamId}/schedule?season=${year}`) : null;
  let statsBody = teamId ? await client.get(`${SITE}/${league}/statistics?season=${year}`) : null;
  // Antes de la primera fecha ESPN contesta con los goleadores de la temporada anterior.
  if (statsBody?.season?.year && statsBody.season.year !== year) statsBody = null;

  const standings = normalizeStandings(standingsBody, mapTeam, zonas);
  // Liga de una sola tabla: ESPN la nombra en inglés ("2026-27 English Premier League").
  // o "Group A" (torneo sin zonas).
  if (config.espn.nombreTabla && standings.tables.length === 1) standings.tables[0].name = config.espn.nombreTabla;
  let matches = normalizeFixtures(scheduleBody, mapTeam);
  const tomba = mapTeam({ id: teamId });

  // Sin tabla ni partidos (pretemporada sin datos todavía): no se pisan los datos actuales.
  if (!standings.tables.length && !matches.length && !siguiente) return { empty: true, year };

  // Fase actual según la liga ("Clausura - Semifinals" → "Clausura"). Un torneo anual se
  // nombra solo por el año ("Primera Nacional 2026"), aunque se esté jugando el reducido.
  const tipo = scoreboard?.leagues?.[0]?.season?.type?.name ?? '';
  const fase = config.espn.anual ? '' : torneo(tipo);
  const eventos = scoreboard?.events ?? [];
  const ligaTerminada = /\bfinal\b/i.test(tipo) && eventos.length > 0
    && eventos.every((e) => (e.status?.type?.state ?? e.competitions?.[0]?.status?.type?.state) === 'post');

  // Todos los partidos del torneo actual de la liga, o de la temporada si es anual (página de Partidos).
  const liga = await fetchLeagueMatches(client, league, scoreboard, mapTeam, {
    cache, now, anual: Boolean(config.espn.anual), nombreAnual: config.espn.competitionName ?? '', fechasDe, sinFases: Boolean(config.espn.sinFases),
  });
  // Torneo ya sorteado que ESPN todavía no cargó (tabla con los equipos, ningún partido).
  if (!liga.matches.length && fixtureDeRespaldo && standings.tables.length) {
    const equipos = new Map(standings.tables.flatMap((t) => t.rows.map((r) => [r.team.id, r.team])));
    const respaldo = await fixtureDeRespaldo(mapTeam, equipos);
    if (respaldo?.length) liga.matches = respaldo;
  }
  // El fixture por equipo de ESPN tarda más que el de la liga: mientras tanto, salen de la liga.
  if (teamId && !matches.length) {
    matches = liga.matches.filter((m) => m.home.id === tomba.id || m.away.id === tomba.id).map((m) => ({ ...m }));
  }
  const participa = matches.length > 0;
  const scorers = normalizeScorers(statsBody, mapTeam, participa ? teamId : null, scorersLimit);
  if (!teamId) scorers.league = [];
  // Los partidos del Tomba toman de la liga los goles (el fixture de un equipo no los trae)
  // y, en la fase regular, el número de fecha.
  const deLiga = new Map(liga.matches.map((m) => [m.id, m]));
  for (const m of matches) {
    const l = deLiga.get(m.id);
    if (!l) continue;
    if (l.goals && !m.goals) m.goals = l.goals;
    if (l.matchday) {
      m.matchday = l.matchday;
      m.round = l.round;
    }
  }

  const meta = {
    schemaVersion: 1,
    season: year,
    competition: { id: `espn-${league}`, name: config.espn.competitionName ?? 'Liga Profesional', phase: fase ? `${fase} ${year}` : String(year) },
    team: participa ? { id: tomba.id, name: tomba.name } : null,
    status: participa ? seasonStatus(matches) : (ligaTerminada ? 'finalizado' : 'en-curso'),
    startsAt: (matches[0] ?? liga.matches[0])?.date?.slice(0, 10) ?? null,
    source: 'espn',
    updatedAt: now.toISOString(),
  };
  if (avisos[year]) meta.notice = avisos[year];

  return {
    year,
    cache: liga.cache,
    data: {
      meta,
      standings,
      fixtures: {
        schemaVersion: 1,
        teamId: participa ? tomba.id : null,
        matches,
        league: { name: liga.nombre, matches: liga.matches },
      },
      scorers,
    },
  };
}

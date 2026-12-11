// Adaptador de la fuente pública de ESPN (site.api.espn.com). No es una API oficial ni
// documentada: no pide clave ni tiene costo, pero ESPN la puede cambiar sin aviso. Si una
// respuesta no tiene la forma esperada, la validación de data/ falla y no se escribe nada.
//
// Solo este archivo conoce la forma de las respuestas de ESPN: lo que sale de acá ya está
// en el formato propio de data/.

import { withRanks } from '../lib/output.mjs';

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
const toInt = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);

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
      zones: zona ? zonas.map((z) => ({ ...z })) : [],
    };
  });
  return { schemaVersion: 1, tables };
}

export function matchStatus(type) {
  const name = type?.name ?? '';
  if (/POSTPONED|DELAYED/.test(name)) return 'postergado';
  if (/CANCEL|SUSPEND|ABANDON|FORFEIT/.test(name)) return 'suspendido';
  if (type?.state === 'in') return 'en-juego';
  if (type?.state === 'post' || type?.completed) return 'finalizado';
  return 'programado';
}

const pad = (n) => String(n).padStart(2, '0');
// Hora argentina (UTC-3 fijo, sin horario de verano desde 2009), como la carga manual.
// Sin hora confirmada: el día a las 00:00, que el sitio muestra como "hora a confirmar".
export function fechaLocal(iso, timeValid = true) {
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  const dia = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return timeValid === false ? `${dia}T00:00:00-03:00` : `${dia}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00-03:00`;
}

const scoreOf = (c) => toInt(c?.score?.value ?? c?.score?.displayValue ?? c?.score);

// "clausura---quarterfinals" → "Clausura - Quarterfinals"; "torneo-clausura" → "Torneo Clausura"
// (el partido del marcador de la liga trae el slug; el fixture de un equipo, el nombre).
export function typeNameFromSlug(slugTxt) {
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  return String(slugTxt ?? '').split('---').map((p) => p.split('-').filter(Boolean).map(cap).join(' ')).join(' - ');
}

// Detalle de un partido definido en el alargue o por penales.
function detalle(comp, status, mapTeam) {
  const name = comp.status?.type?.name ?? '';
  const pen = /(\d+)\s*-\s*(\d+) on penalties/i.exec((comp.notes ?? []).map((n) => n.headline ?? n.text ?? '').join(' '));
  if (pen) {
    const ganador = comp.competitors?.find((c) => c.winner);
    return ganador ? `${mapTeam(ganador.team).name} ganó ${pen[1]}-${pen[2]} en los penales` : `Penales ${pen[1]}-${pen[2]}`;
  }
  if (/PEN/.test(name) && status === 'finalizado') return 'Definido por penales';
  if (/AET|EXTRA/.test(name) && status === 'finalizado') return 'Alargue';
  return null;
}

// Goles del partido (sin los de una definición por penales). El equipo del detalle es el
// que suma el gol, también en los goles en contra.
function golesDe(comp, home, away) {
  const lado = { [home?.team?.id]: 'home', [away?.team?.id]: 'away' };
  return (comp.details ?? [])
    .filter((x) => x.scoringPlay && !x.shootout && lado[x.team?.id])
    .map((x) => {
      const a = x.athletesInvolved?.[0];
      const g = {
        team: lado[x.team.id],
        player: a?.shortName ?? a?.displayName ?? '?',
        minute: x.clock?.displayValue ?? '',
      };
      if (x.penaltyKick || /penalty/i.test(x.type?.text ?? '')) g.penalty = true;
      if (x.ownGoal || /own goal/i.test(x.type?.text ?? '')) g.ownGoal = true;
      return g;
    });
}

export function eventToMatch(e, mapTeam) {
  const comp = e.competitions?.[0] ?? {};
  const status = matchStatus(comp.status?.type ?? e.status?.type);
  const home = comp.competitors?.find((c) => c.homeAway === 'home');
  const away = comp.competitors?.find((c) => c.homeAway === 'away');
  const sh = scoreOf(home);
  const sa = scoreOf(away);
  const m = {
    id: String(e.id),
    round: roundName(e.seasonType?.name ?? typeNameFromSlug(e.season?.slug)),
    date: fechaLocal(e.date, e.timeValid ?? comp.timeValid),
    status,
    home: mapTeam(home?.team),
    away: mapTeam(away?.team),
    score: (status === 'finalizado' || status === 'en-juego') && sh !== null && sa !== null ? { home: sh, away: sa } : null,
    venue: comp.venue?.fullName ?? null,
  };
  const d = detalle(comp, status, mapTeam);
  if (d) m.detail = d;
  const goles = golesDe(comp, home, away);
  if (goles.length) m.goals = goles;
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
// Partidos de toda la liga en la temporada (todos los torneos del año). ESPN no acepta
// rangos de fechas: se pide día por día (los días con partidos vienen en el calendario
// del marcador). Los días ya terminados quedan en un caché y no se vuelven a pedir.
// De acá sale todo lo de cada club: el sitio filtra los partidos del equipo elegido.
// ---------------------------------------------------------------------------

// Subir al cambiar lo que se guarda de cada partido: el caché viejo se descarta y se vuelve a bajar.
// 3: la temporada completa (antes solo el torneo actual).
export const CACHE_VERSION = 3;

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

// Devuelve { nombre: 'Clausura 2026', torneo: 'clausura', matches } con los partidos de todo
// el año; cada uno lleva tournament (slug del torneo: 'apertura', 'clausura'...).
export async function fetchLeagueMatches(client, league, scoreboard, mapTeam, { cache = null, now = new Date(), maxDias = 200 } = {}) {
  const year = scoreboard?.leagues?.[0]?.season?.year ?? scoreboard?.season?.year ?? null;
  const torneoActual = torneo(scoreboard?.leagues?.[0]?.season?.type?.name);
  const clave = slug(torneoActual);
  const vigente = cache && cache.version === CACHE_VERSION && cache.year === year;
  const base = vigente ? cache : { dias: {} };
  const out = { version: CACHE_VERSION, year, dias: {} };
  if (!year) return { nombre: '', torneo: '', matches: [], cache: out, pedidos: 0 };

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
      // Tope por corrida: lo que falte se baja en las corridas siguientes (el caché avanza).
      if (pedidos >= maxDias) {
        if (guardado) out.dias[d] = guardado;
        continue;
      }
      pedidos += 1;
      const body = await client.get(`${SITE}/${league}/scoreboard?dates=${d}`);
      partidos = (body?.events ?? [])
        .filter((e) => !e.season?.year || e.season.year === year)
        .map((e) => ({ ...eventToMatch(e, mapTeam), tournament: slug(torneo(typeNameFromSlug(e.season?.slug))) }));
    }
    out.dias[d] = partidos;
  }
  // Copias: asignarFechas modifica los partidos y el caché tiene que quedar como vino de ESPN.
  const matches = Object.values(out.dias).flat().map((m) => ({ ...m })).sort(byDate);
  // Fase regular de cada torneo: la instancia es solo el nombre del torneo (las eliminatorias
  // llevan "· Semifinal", etc.). Las fechas se numeran por torneo.
  const regulares = new Map();
  for (const m of matches) {
    if (!m.tournament || m.round !== torneo(typeNameFromSlug(m.tournament))) continue;
    if (!regulares.has(m.tournament)) regulares.set(m.tournament, []);
    regulares.get(m.tournament).push(m);
  }
  for (const lista of regulares.values()) asignarFechas(lista);
  return { nombre: torneoActual ? `${torneoActual} ${year}` : String(year), torneo: clave, matches, cache: out, pedidos };
}

// ---------------------------------------------------------------------------
// Descarga completa: 3 consultas más los días de la liga que falten en el caché.
// No hay equipo propio: el sitio elige el club en el navegador y filtra estos datos.
// ---------------------------------------------------------------------------

// Estado de la temporada visto desde la liga (sin un equipo propio).
export function leagueStatus(matches, ligaTerminada) {
  if (matches.some((m) => m.status === 'en-juego')) return 'en-curso';
  if (ligaTerminada) return 'finalizado';
  if (matches.length && !matches.some((m) => m.status === 'finalizado')) return 'pretemporada';
  return 'en-curso';
}

export async function fetchData(client, config, { now = new Date(), logos = new Set(), cache = null } = {}) {
  const { league, zonas = [], avisos = {}, scorersLimit = 25 } = config.espn;
  const mapTeam = makeTeamMapper(logos);

  const standingsBody = await client.get(`${STANDINGS}/${league}/standings${config.espn.season ? `?season=${config.espn.season}` : ''}`);
  const year = standingsBody?.season?.year ?? config.espn.season;
  if (!year) throw new Error('ESPN no informa la temporada en la tabla: revisar la respuesta.');
  const scoreboard = await client.get(`${SITE}/${league}/scoreboard`);
  const statsBody = await client.get(`${SITE}/${league}/statistics?season=${year}`);

  const standings = normalizeStandings(standingsBody, mapTeam, zonas);
  const scorers = normalizeScorers(statsBody, mapTeam, null, scorersLimit);

  // Todos los partidos de la temporada de la liga.
  const liga = await fetchLeagueMatches(client, league, scoreboard, mapTeam, { cache, now });

  // Sin tabla ni partidos (pretemporada sin datos todavía): no se pisan los datos actuales.
  if (!standings.tables.length && !liga.matches.length) return { empty: true, year, cache: liga.cache };

  // Fase actual según la liga ("Clausura - Semifinals" → "Clausura").
  const tipo = scoreboard?.leagues?.[0]?.season?.type?.name ?? '';
  const fase = torneo(tipo);
  const eventos = scoreboard?.events ?? [];
  const ligaTerminada = /\bfinal\b/i.test(tipo) && eventos.length > 0
    && eventos.every((e) => (e.status?.type?.state ?? e.competitions?.[0]?.status?.type?.state) === 'post');

  const meta = {
    schemaVersion: 1,
    season: year,
    competition: { id: `espn-${league}`, name: config.espn.competitionName ?? 'Liga Profesional', phase: fase ? `${fase} ${year}` : String(year) },
    team: null,
    status: leagueStatus(liga.matches, ligaTerminada),
    startsAt: liga.matches[0]?.date?.slice(0, 10) ?? null,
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
        teamId: null,
        matches: [],
        league: { name: liga.nombre, tournament: liga.torneo, matches: liga.matches },
      },
      scorers,
    },
  };
}

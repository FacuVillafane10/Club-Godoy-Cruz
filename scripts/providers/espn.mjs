// Adaptador de la fuente pública de ESPN (site.api.espn.com). No es una API oficial ni
// documentada: no pide clave ni tiene costo, pero ESPN la puede cambiar sin aviso. Si una
// respuesta no tiene la forma esperada, la validación de data/ falla y no se escribe nada.
//
// Solo este archivo conoce la forma de las respuestas de ESPN: lo que sale de acá ya está
// en el formato propio de data/.

import { seasonStatus, withRanks } from '../lib/output.mjs';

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

export function normalizeFixtures(body, mapTeam) {
  const matches = (body?.events ?? []).map((e) => {
    const comp = e.competitions?.[0] ?? {};
    const status = matchStatus(comp.status?.type ?? e.status?.type);
    const home = comp.competitors?.find((c) => c.homeAway === 'home');
    const away = comp.competitors?.find((c) => c.homeAway === 'away');
    const sh = scoreOf(home);
    const sa = scoreOf(away);
    return {
      id: String(e.id),
      round: roundName(e.seasonType?.name),
      date: fechaLocal(e.date, e.timeValid ?? comp.timeValid),
      status,
      home: mapTeam(home?.team),
      away: mapTeam(away?.team),
      score: (status === 'finalizado' || status === 'en-juego') && sh !== null && sa !== null ? { home: sh, away: sa } : null,
      venue: comp.venue?.fullName ?? null,
    };
  }).sort((a, b) => new Date(a.date) - new Date(b.date));
  return matches;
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
// Descarga completa: 4 consultas.
// ---------------------------------------------------------------------------

export async function fetchData(client, config, { now = new Date(), logos = new Set() } = {}) {
  const { league, teamId, zonas = [], avisos = {}, scorersLimit = 25 } = config.espn;
  const mapTeam = makeTeamMapper(logos);

  const standingsBody = await client.get(`${STANDINGS}/${league}/standings${config.espn.season ? `?season=${config.espn.season}` : ''}`);
  const year = standingsBody?.season?.year ?? config.espn.season;
  if (!year) throw new Error('ESPN no informa la temporada en la tabla: revisar la respuesta.');
  const scoreboard = await client.get(`${SITE}/${league}/scoreboard`);
  const scheduleBody = await client.get(`${SITE}/${league}/teams/${teamId}/schedule?season=${year}`);
  const statsBody = await client.get(`${SITE}/${league}/statistics?season=${year}`);

  const standings = normalizeStandings(standingsBody, mapTeam, zonas);
  const matches = normalizeFixtures(scheduleBody, mapTeam);
  const participa = matches.length > 0;
  const scorers = normalizeScorers(statsBody, mapTeam, participa ? teamId : null, scorersLimit);
  const tomba = mapTeam({ id: teamId });

  // Sin tabla ni partidos (pretemporada sin datos todavía): no se pisan los datos actuales.
  if (!standings.tables.length && !participa) return { empty: true, year };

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
    team: participa ? { id: tomba.id, name: tomba.name } : null,
    status: participa ? seasonStatus(matches) : (ligaTerminada ? 'finalizado' : 'en-curso'),
    startsAt: matches[0]?.date?.slice(0, 10) ?? null,
    source: 'espn',
    updatedAt: now.toISOString(),
  };
  if (avisos[year]) meta.notice = avisos[year];

  return {
    year,
    data: {
      meta,
      standings,
      fixtures: { schemaVersion: 1, teamId: participa ? tomba.id : null, matches },
      scorers,
    },
  };
}

// Adaptador de API-Football (v3.football.api-sports.io).
// Solo este archivo conoce la forma de las respuestas del proveedor: todo lo
// que sale de acá ya está en el formato propio de data/.

const BASE_URL = 'https://v3.football.api-sports.io';

// ---------------------------------------------------------------------------
// Cliente HTTP
// ---------------------------------------------------------------------------

export function createClient(apiKey, { fetchImpl = fetch, log = console.log } = {}) {
  if (!apiKey) throw new Error('Falta API_FOOTBALL_KEY (se configura en GitHub Secrets).');
  let calls = 0;
  let remaining = null;

  async function get(path, params = {}) {
    const url = new URL(path, BASE_URL);
    for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined) url.searchParams.set(k, v);

    const res = await fetchImpl(url, { headers: { 'x-apisports-key': apiKey } });
    calls += 1;
    const left = res.headers?.get?.('x-ratelimit-requests-remaining');
    if (left !== null && left !== undefined) remaining = Number(left);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);

    const body = await res.json();
    // La API responde 200 aun con errores (clave inválida, plan sin acceso a la temporada,
    // límite alcanzado): vienen en `errors`, como objeto o como array.
    const errs = body.errors && (Array.isArray(body.errors) ? body.errors : Object.values(body.errors));
    if (errs && errs.length) throw new Error(`${path}: ${errs.join(' | ')}`);
    log(`  GET ${path} ${url.searchParams} → ${body.results ?? 0} resultado(s)`);
    return body;
  }

  return { get, stats: () => ({ calls, remaining }) };
}

// ---------------------------------------------------------------------------
// Normalización (funciones puras, cubiertas por scripts/test)
// ---------------------------------------------------------------------------

const stripAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function makeTeamMapper(config) {
  const ownId = config.teamId === null || config.teamId === undefined ? null : String(config.teamId);
  return (t) => {
    const id = String(t.id);
    const derived = stripAccents(t.name).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
    return {
      id,
      name: t.name,
      shortName: id === ownId ? config.teamShortName : derived || t.name,
      logo: t.logo ?? null,
    };
  };
}

// "Group A" → "Zona A". Otros nombres se dejan como vienen, sin el prefijo de la liga.
export function tableName(group, leagueName) {
  let name = (group ?? '').trim();
  if (leagueName && name.startsWith(`${leagueName}:`)) name = name.slice(leagueName.length + 1).trim();
  name = name.replace(/\bGroup\b/g, 'Zona');
  return name || 'Tabla general';
}

export const slug = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Convierte la descripción de cada puesto ("Promotion - ...", "Relegation") en franjas de la tabla.
export function zoneType(description) {
  if (/relegation|descenso/i.test(description)) return 'descenso';
  if (/promotion|play.?off|next round|final|libertadores|sudamericana|clasif/i.test(description)) return 'clasifica';
  return 'otro';
}

export function zoneLabel(description) {
  return description
    .replace(/^Promotion\s*-\s*/i, '')
    .replace(/^Relegation\s*-?\s*/i, 'Descenso ')
    .trim();
}

export function buildZones(rows) {
  const zones = [];
  for (const r of rows) {
    const desc = r.description?.trim();
    if (!desc) continue;
    const last = zones[zones.length - 1];
    if (last && last.description === desc && last.to === r.rank - 1) last.to = r.rank;
    else zones.push({ from: r.rank, to: r.rank, description: desc });
  }
  return zones.map(({ from, to, description }) => ({
    from, to, type: zoneType(description), label: zoneLabel(description),
  }));
}

export function normalizeStandings(body, mapTeam) {
  const league = body.response?.[0]?.league;
  const groups = league?.standings ?? [];
  const usedIds = new Set();
  const tables = groups.filter((g) => g.length).map((rows) => {
    const name = tableName(rows[0].group, league.name);
    let id = slug(name) || 'tabla';
    while (usedIds.has(id)) id += '-2';
    usedIds.add(id);
    const sorted = [...rows].sort((a, b) => a.rank - b.rank);
    return {
      id,
      name,
      type: /zona/i.test(name) ? 'zona' : 'general',
      rows: sorted.map((r, i) => ({
        position: i + 1,
        team: mapTeam(r.team),
        played: r.all.played,
        won: r.all.win,
        drawn: r.all.draw,
        lost: r.all.lose,
        goalsFor: r.all.goals.for,
        goalsAgainst: r.all.goals.against,
        goalDiff: r.all.goals.for - r.all.goals.against,
        points: r.points,
      })),
      zones: buildZones(sorted),
    };
  });
  return { schemaVersion: 1, tables, leagueName: league?.name ?? null };
}

// Códigos de estado de API-Football → estados propios.
const STATUS = {
  programado: ['TBD', 'NS'],
  'en-juego': ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT'],
  finalizado: ['FT', 'AET', 'PEN', 'AWD', 'WO'],
  postergado: ['PST'],
  suspendido: ['SUSP', 'CANC', 'ABD'],
};
export function matchStatus(short) {
  for (const [k, codes] of Object.entries(STATUS)) if (codes.includes(short)) return k;
  return 'programado';
}

// "Apertura - 9" → "Apertura". "Regular Season - 9" no dice nada útil → null.
export function phaseName(round) {
  const m = /^(.*?)\s*-\s*\d+\s*$/.exec(round ?? '');
  if (!m || /regular season/i.test(m[1])) return null;
  return m[1].replace(/\b1st Phase\b/i, 'Primera fase').replace(/\b2nd Phase\b/i, 'Segunda fase');
}

// "Regular Season - 9" / "1st Phase - 9" → "Fecha 9". Fases eliminatorias quedan como vienen.
export function roundName(round) {
  const m = /^(?:regular season|1st phase|2nd phase|apertura|clausura)[^-]*-\s*(\d+)\s*$/i.exec(round ?? '');
  return m ? `Fecha ${m[1]}` : (round ?? '');
}

export function normalizeFixtures(body, mapTeam, teamId) {
  const matches = (body.response ?? []).map((f) => {
    const status = matchStatus(f.fixture.status?.short);
    const hasScore = Number.isInteger(f.goals?.home) && Number.isInteger(f.goals?.away);
    return {
      id: String(f.fixture.id),
      round: roundName(f.league?.round),
      date: f.fixture.date,
      status,
      home: mapTeam(f.teams.home),
      away: mapTeam(f.teams.away),
      score: hasScore && status !== 'programado' ? { home: f.goals.home, away: f.goals.away } : null,
      venue: f.fixture.venue?.name ?? null,
    };
  }).sort((a, b) => new Date(a.date) - new Date(b.date));
  return { schemaVersion: 1, teamId: String(teamId), matches };
}

// Ranking "de competición": quienes empatan en goles comparten el puesto (1, 2, 2, 4).
export function withRanks(list) {
  let rank = 0;
  return list.map((s, i) => {
    if (i === 0 || list[i - 1].goals !== s.goals) rank = i + 1;
    return { rank, ...s };
  });
}

function scorerFrom(item, leagueId, mapTeam) {
  const stats = item.statistics ?? [];
  const st = stats.find((s) => s.league?.id === leagueId) ?? stats[0];
  if (!st) return null;
  return {
    player: { id: String(item.player.id), name: item.player.name, photo: item.player.photo ?? null },
    team: mapTeam(st.team),
    goals: st.goals?.total ?? 0,
    penalties: st.penalty?.scored ?? 0,
    played: st.games?.appearences ?? null, // sic: así lo escribe la API
  };
}

const byGoals = (a, b) => b.goals - a.goals || (a.played ?? 99) - (b.played ?? 99) || a.player.name.localeCompare(b.player.name);

export function normalizeScorers(topBody, playerPages, leagueId, mapTeam, limit) {
  const league = (topBody.response ?? [])
    .map((x) => scorerFrom(x, leagueId, mapTeam)).filter((s) => s && s.goals > 0)
    .sort(byGoals).slice(0, limit);
  const team = playerPages.flatMap((p) => p.response ?? [])
    .map((x) => scorerFrom(x, leagueId, mapTeam)).filter((s) => s && s.goals > 0)
    .sort(byGoals);
  return { schemaVersion: 1, league: withRanks(league), team: withRanks(team) };
}

// ---------------------------------------------------------------------------
// Descarga completa
// ---------------------------------------------------------------------------

export async function resolveTeamId(client, config) {
  if (config.teamId) return String(config.teamId);
  const body = await client.get('/teams', { league: config.leagueId, season: config.season });
  // Sin equipos cargados = la temporada todavía no existe en la API (no es un error).
  if (!body.response?.length) return null;
  const target = stripAccents(config.teamName).toLowerCase();
  const hit = (body.response ?? []).find((x) => stripAccents(x.team.name).toLowerCase().includes(target));
  if (!hit) throw new Error(`No se encontró "${config.teamName}" en la liga ${config.leagueId}, temporada ${config.season}.`);
  console.log(`  → ${config.teamName} tiene id ${hit.team.id}: fijalo en scripts/config.mjs (teamId) para ahorrar esta llamada.`);
  return String(hit.team.id);
}

export async function fetchAll(client, config) {
  const teamId = await resolveTeamId(client, config);
  if (!teamId) return { empty: true };
  const mapTeam = makeTeamMapper({ ...config, teamId });
  const q = { league: config.leagueId, season: config.season };

  const fixturesBody = await client.get('/fixtures', { ...q, team: teamId });
  const standingsBody = await client.get('/standings', q);
  const topBody = await client.get('/players/topscorers', q);

  const pages = [];
  for (let page = 1; page <= config.maxPlayerPages; page += 1) {
    const body = await client.get('/players', { ...q, team: teamId, page });
    pages.push(body);
    if (!body.paging || body.paging.current >= body.paging.total) break;
  }

  const standings = normalizeStandings(standingsBody, mapTeam);
  const fixtures = normalizeFixtures(fixturesBody, mapTeam, teamId);
  const scorers = normalizeScorers(topBody, pages, config.leagueId, mapTeam, config.scorersLimit);
  const leagueName = standings.leagueName ?? fixturesBody.response?.[0]?.league?.name ?? 'Liga Profesional';
  delete standings.leagueName;

  // Fase del torneo según el próximo partido (o el último, si ya terminó todo).
  const raw = [...(fixturesBody.response ?? [])].sort((a, b) => new Date(a.fixture.date) - new Date(b.fixture.date));
  const ref = raw.find((f) => matchStatus(f.fixture.status?.short) !== 'finalizado') ?? raw[raw.length - 1];
  const phase = phaseName(ref?.league?.round);

  return { teamId, leagueName, phase, standings, fixtures, scorers };
}

// Información para decidir la configuración: plan, cuota, ligas argentinas y temporadas disponibles.
export async function probe(client, config) {
  const status = await client.get('/status');
  const acc = status.response ?? {};
  console.log(`\nCuenta: plan ${acc.subscription?.plan ?? '?'}, activa: ${acc.subscription?.active ?? '?'}`);
  console.log(`Pedidos hoy: ${acc.requests?.current ?? '?'} de ${acc.requests?.limit_day ?? '?'}`);

  const leagues = await client.get('/leagues', { country: 'Argentina', type: 'league' });
  console.log('\nLigas de Argentina:');
  for (const l of leagues.response ?? []) {
    const seasons = (l.seasons ?? []).slice(-3).map((s) => {
      const c = s.coverage ?? {};
      return `${s.year}${s.current ? '*' : ''} [tabla:${c.standings ? 'sí' : 'no'} goleadores:${c.top_scorers ? 'sí' : 'no'} jugadores:${c.players ? 'sí' : 'no'}]`;
    });
    console.log(`  ${l.league.id} ${l.league.name}: ${seasons.join('  ')}`);
  }

  const teams = await client.get('/teams', { search: 'Godoy' });
  console.log('\nEquipos que contienen "Godoy":');
  for (const t of teams.response ?? []) console.log(`  ${t.team.id} ${t.team.name} (${t.team.country})`);
  console.log(`\nConfiguración actual: liga ${config.leagueId}, temporada ${config.season}, teamId ${config.teamId ?? '(se busca por nombre)'}`);
}

// Prueba de la fuente pública de ESPN (no oficial, sin clave). Solo lee: muestra
// estructuras de ejemplo para escribir el adaptador. Uso: node scripts/probe-espn.mjs
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const STAND = 'https://site.api.espn.com/apis/v2/sports/soccer';
const get = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const t = await r.text();
  console.log(`\n### ${r.status} ${t.length}b ${url}`);
  try { return JSON.parse(t); } catch { return null; }
};
const j = (o, n = 1800) => JSON.stringify(o)?.slice(0, n);
const stat = (e, n) => e.stats?.find((s) => s.name === n)?.value;

for (const lg of ['arg.1', 'arg.2']) {
  const t = await get(`${SITE}/${lg}/teams`);
  const teams = t?.sports?.[0]?.leagues?.[0]?.teams?.map((x) => x.team) ?? [];
  console.log(teams.map((x) => `${x.id}|${x.abbreviation}|${x.displayName}|${x.shortDisplayName}`).join('\n'));
  if (lg === 'arg.1') console.log('team ejemplo:', j(teams[0], 900));
}

for (const q of ['', '?season=2026', '?season=2027']) {
  const s = await get(`${STAND}/arg.1/standings${q}`);
  console.log('season:', j(s?.season, 300), 'seasons:', s?.seasons?.length, 'name:', s?.name);
  for (const g of s?.children ?? []) {
    const es = [...(g.standings?.entries ?? [])].sort((a, b) => stat(a, 'rank') - stat(b, 'rank'));
    console.log(`  ${g.name} (${g.abbreviation}) ${es.length}: ` + es.map((e) => `${stat(e, 'rank')}.${e.team.abbreviation}:${stat(e, 'points')}${e.note ? '[' + e.note.description + ']' : ''}`).join(' '));
  }
  if (q === '?season=2026') console.log('entry ejemplo:', j(s?.children?.[0]?.standings?.entries?.[0], 2500));
}

const sch = await get(`${SITE}/arg.2/teams/6756/schedule?season=2026`);
const evs = sch?.events ?? [];
console.log('schedule claves evento:', Object.keys(evs[0] ?? {}).join(','));
console.log('evento ejemplo:', j(evs.at(-1), 3500));
console.log('season sched:', j(sch?.season, 300), 'requestedSeason:', j(sch?.requestedSeason, 300));
console.log('estados:', [...new Set(evs.map((e) => e.competitions?.[0]?.status?.type?.name))].join(','));
console.log('seasonType/week:', evs.slice(0, 40).map((e) => `${e.seasonType?.abbreviation ?? e.seasonType?.name ?? '?'}/${e.week?.number ?? e.week?.text ?? '?'}/${e.competitions?.[0]?.notes?.[0]?.headline ?? ''}`).join(' '));

for (const q of ['?season=2027', '']) {
  const s1 = await get(`${SITE}/arg.1/teams/6756/schedule${q}`);
  console.log(`GC arg.1 ${q}: ${s1?.events?.length} eventos`, j(s1?.events?.[0]?.competitions?.[0]?.competitors?.map((c) => c.team.displayName), 200));
}

const st = await get(`${SITE}/arg.1/statistics?season=2026`);
const goals = st?.stats?.find((c) => c.name === 'goalsLeaders');
console.log('leaders:', goals?.leaders?.length, 'categoria:', j({ ...goals, leaders: undefined }, 300));
console.log('leader ejemplo:', j(goals?.leaders?.[0], 2000));
console.log('leaders compactos:', (goals?.leaders ?? []).map((l) => `${l.athlete?.displayName}(${l.athlete?.team?.abbreviation ?? l.team?.abbreviation ?? '?'}) ${l.value ?? ''} ${l.displayValue}`).join(' | '));
const sb = await get(`${SITE}/arg.1/scoreboard`);
console.log('scoreboard season:', j(sb?.season, 200), 'leagues[0].season:', j(sb?.leagues?.[0]?.season, 600));
console.log('calendario:', j(sb?.leagues?.[0]?.calendar, 800));

// Prueba de la fuente pública de ESPN (solo lectura). Detalles para el adaptador.
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const get = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const t = await r.text();
  console.log(`\n### ${r.status} ${t.length}b ${url}`);
  try { return JSON.parse(t); } catch { return null; }
};
const j = (o, n = 1500) => JSON.stringify(o)?.slice(0, n);
const st = await get(`${SITE}/arg.1/statistics?season=2026`);
const l = st?.stats?.find((c) => c.name === 'goalsLeaders')?.leaders ?? [];
console.log('leader claves:', Object.keys(l[0] ?? {}), 'athlete claves:', Object.keys(l[0]?.athlete ?? {}));
console.log('athlete.team:', j(l[0]?.athlete?.team, 600), 'leader.team:', j(l[0]?.team, 600));
console.log('Sartori/Montiel:', j(l.filter((x) => /Sartori|Montiel/.test(x.athlete?.displayName)).map((x) => ({ n: x.athlete.displayName, t: x.athlete.team ?? x.team })), 900));
for (const url of [`${SITE}/arg.2/teams/6756/roster?season=2026`, `${SITE}/arg.1/teams/5/roster?season=2026`]) {
  const r = await get(url);
  const ath = r?.athletes ?? [];
  console.log('roster claves:', Object.keys(r ?? {}), 'atletas:', ath.length, 'claves atleta:', Object.keys(ath[0] ?? {}).join(','));
  console.log('atleta ejemplo stats:', j(ath[0]?.statistics ?? ath[0]?.stats, 1200));
  const withGoals = ath.map((a) => {
    const cats = a.statistics?.splits?.categories ?? [];
    const g = cats.flatMap((c) => c.stats ?? []).find((s) => s.name === 'totalGoals');
    const ap = cats.flatMap((c) => c.stats ?? []).find((s) => s.name === 'appearances');
    return `${a.displayName}:${g?.value ?? '-'}/${ap?.value ?? '-'}`;
  });
  console.log('goles:', withGoals.join(' | ').slice(0, 1500));
}
const b = await get(`${SITE}/arg.1/teams/5/schedule?season=2026`);
const evs = b?.events ?? [];
console.log('Boca eventos:', evs.length);
console.log(evs.map((e) => `${e.date.slice(0, 10)} ${e.seasonType?.name} ${e.competitions[0].status?.type?.name}/${e.competitions[0].status?.type?.state} ${e.competitions[0].competitors.map((c) => c.team.abbreviation + ':' + (c.score?.value ?? c.score?.displayValue ?? '')).join('-')} ${e.timeValid}`).join('\n'));
console.log('status ejemplo:', j(evs.at(-1)?.competitions?.[0]?.status, 600));
console.log('notes/week:', j(evs.at(-1)?.competitions?.[0]?.notes, 300), j(evs.at(-1)?.week, 200));
const sb = await get(`${SITE}/arg.1/scoreboard`);
const e = sb?.events?.[0];
console.log('scoreboard competitor score:', j(e?.competitions?.[0]?.competitors?.[0]?.score, 200), 'status:', j(e?.status, 500));

// Prueba (solo lectura): segundo ascenso (Colón vs Deportivo Madryn, 13/12/2026).
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
for (const d of ['20261213', '20261214']) {
  const r = await fetch(`${SITE}/arg.2/scoreboard?dates=${d}`);
  const b = await r.json();
  console.log(`\n### arg.2 ${d}: ${b.events?.length ?? 0} partidos`);
  for (const e of b.events ?? []) {
    const c = e.competitions[0];
    const goles = (c.details ?? []).filter((x) => x.scoringPlay && !x.shootout).map((x) => `${x.clock?.displayValue} ${x.athletesInvolved?.[0]?.displayName} (${x.team?.id})`);
    console.log(`  ${e.date} | ${e.season?.slug} | ${c.competitors.map((x) => `${x.homeAway}:${x.team.displayName}(${x.team.id}) ${x.score}${x.winner ? ' GANADOR' : ''}`).join(' | ')} | ${c.status?.type?.name} | notas: ${JSON.stringify((c.notes ?? []).map((n) => n.headline))} | ${c.venue?.fullName} | goles: ${goles.join('; ')}`);
  }
}
const t = await (await fetch(`${SITE}/arg.1/teams`)).json();
const ids = (t.sports?.[0]?.leagues?.[0]?.teams ?? []).map((x) => `${x.team.id}:${x.team.displayName}`);
console.log('\narg.1 equipos:', ids.length, ids.filter((x) => /Col|Madryn|Godoy|Aldo|Estudiantes de R/i.test(x)).join(', '));

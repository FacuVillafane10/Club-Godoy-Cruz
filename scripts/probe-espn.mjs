// Prueba (solo lectura): vuelta Deportivo Madryn - Colón (19/12/2026).
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
for (const d of ['20261219', '20261220']) {
  const b = await (await fetch(`${SITE}/arg.2/scoreboard?dates=${d}`)).json();
  console.log(`\n### arg.2 ${d}: ${b.events?.length ?? 0} partidos`);
  for (const e of b.events ?? []) {
    const c = e.competitions[0];
    const goles = (c.details ?? []).filter((x) => x.scoringPlay && !x.shootout).map((x) => `${x.clock?.displayValue} ${x.athletesInvolved?.[0]?.displayName} (${x.team?.id})`);
    console.log(`  ${e.date} | ${e.season?.slug} | ${c.competitors.map((x) => `${x.homeAway}:${x.team.displayName}(${x.team.id}) ${x.score}${x.winner ? ' GANADOR' : ''}`).join(' | ')} | ${c.status?.type?.name} | notas: ${JSON.stringify((c.notes ?? []).map((n) => n.headline))} | goles: ${goles.join('; ')}`);
  }
}

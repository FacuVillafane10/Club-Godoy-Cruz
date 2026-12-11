// Prueba (solo lectura): detalle de goles en el marcador por día.
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
for (const d of ['20261101', '20261030', '20261129', '20261207']) {
  const r = await fetch(`${SITE}/arg.1/scoreboard?dates=${d}`);
  const b = await r.json();
  console.log(`\n### ${d}: ${b.events?.length} partidos`);
  for (const e of b.events ?? []) {
    const c = e.competitions[0];
    const eq = Object.fromEntries(c.competitors.map((x) => [x.team.id, x.team.abbreviation]));
    const goles = (c.details ?? []).filter((x) => x.scoringPlay || /goal/i.test(x.type?.text ?? ''))
      .map((x) => `${x.clock?.displayValue ?? '?'} ${x.athletesInvolved?.map((a) => a.displayName).join('/') ?? '?'} (${eq[x.team?.id] ?? x.team?.id}${x.penaltyKick ? ', penal' : ''}${x.ownGoal ? ', en contra' : ''})`);
    console.log(`  ${c.competitors.map((x) => x.team.abbreviation + ' ' + x.score).join(' - ')} | details: ${(c.details ?? []).length} | ${goles.join('; ')}`);
  }
  const ej = b.events?.[0]?.competitions?.[0]?.details?.find((x) => x.scoringPlay);
  if (ej) console.log('  ejemplo detalle:', JSON.stringify(ej).slice(0, 700));
  const tipos = [...new Set((b.events ?? []).flatMap((e) => (e.competitions[0].details ?? []).map((x) => x.type?.text)))];
  console.log('  tipos de detalle:', tipos.join(', '));
}

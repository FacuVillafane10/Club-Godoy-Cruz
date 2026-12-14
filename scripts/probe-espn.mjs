// Prueba (solo lectura): fecha de la vuelta Colón - Deportivo Madryn.
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const sb = await (await fetch(`${SITE}/arg.2/scoreboard`)).json();
const cal = (sb.leagues?.[0]?.calendar ?? []).map((x) => String(x).slice(0, 10)).filter((d) => d >= '2026-12-13');
console.log('días con partidos desde el 13/12:', cal.join(', '));
for (const d of cal) {
  const b = await (await fetch(`${SITE}/arg.2/scoreboard?dates=${d.replace(/-/g, '')}`)).json();
  for (const e of b.events ?? []) {
    const c = e.competitions[0];
    console.log(`  ${e.date} | ${e.season?.slug} | ${c.competitors.map((x) => `${x.homeAway}:${x.team.displayName}`).join(' vs ')} | ${c.status?.type?.name} | ${JSON.stringify((c.notes ?? []).map((n) => n.headline))} | ${c.venue?.fullName}`);
  }
}
const s = await (await fetch(`${SITE}/arg.2/teams/7/schedule?season=2026`)).json();
for (const e of (s.events ?? []).slice(-3)) console.log('  Colón:', e.date, e.name, e.competitions?.[0]?.status?.type?.name);

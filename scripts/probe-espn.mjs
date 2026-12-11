// Prueba (solo lectura): partidos de la liga por día.
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const get = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const t = await r.text();
  console.log(`\n### ${r.status} ${t.length}b ${url}`);
  try { return JSON.parse(t); } catch { console.log(t.slice(0, 200)); return null; }
};
const err = await get(`${SITE}/arg.1/scoreboard?dates=20261101-20261130`);
console.log('error:', JSON.stringify(err));
for (const d of ['20261129', '20261107', '20260726', '20261212']) {
  const b = await get(`${SITE}/arg.1/scoreboard?dates=${d}`);
  const ev = b?.events ?? [];
  console.log(`  ${d}: ${ev.length} eventos`);
  for (const e of ev.slice(0, 3)) {
    const c = e.competitions[0];
    console.log(`   ${e.date} | season ${JSON.stringify(e.season)} | ${c.competitors.map((x) => x.homeAway + ':' + x.team.abbreviation + ' ' + x.score).join(' ')} | ${e.status.type.name} | notes ${JSON.stringify(c.notes)} | venue ${c.venue?.fullName}`);
  }
}
const t0 = Date.now();
const sb = await get(`${SITE}/arg.1/scoreboard`);
const cal = (sb?.leagues?.[0]?.calendar ?? []).map((x) => x.slice(0, 10).replace(/-/g, ''));
const desdeJulio = cal.filter((d) => d >= '20260720');
console.log('días desde julio:', desdeJulio.length);
let total = 0;
for (const d of desdeJulio) {
  const r = await fetch(`${SITE}/arg.1/scoreboard?dates=${d}`);
  const b = await r.json();
  total += (b.events ?? []).length;
}
console.log(`total partidos desde julio: ${total} en ${desdeJulio.length} consultas, ${Date.now() - t0} ms`);

// Prueba (solo lectura): partidos de toda la liga por rango de fechas.
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const get = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  const t = await r.text();
  console.log(`\n### ${r.status} ${t.length}b ${url}`);
  try { return JSON.parse(t); } catch { console.log(t.slice(0, 200)); return null; }
};
const resumen = (b) => {
  const ev = b?.events ?? [];
  const tipos = {};
  for (const e of ev) {
    const k = `${e.season?.slug ?? '?'} | ${e.competitions?.[0]?.type?.abbreviation ?? ''} | ${e.status?.type?.name}`;
    tipos[k] = (tipos[k] ?? 0) + 1;
  }
  console.log(`  eventos: ${ev.length}`, JSON.stringify(tipos));
  if (ev[0]) console.log('  claves evento:', Object.keys(ev[0]).join(','), '| season:', JSON.stringify(ev[0].season), '| comp keys:', Object.keys(ev[0].competitions[0]).join(','));
  if (ev[0]) console.log('  notas/tipo comp:', JSON.stringify(ev[0].competitions[0].notes), JSON.stringify(ev[0].competitions[0].type));
};
for (const q of ['dates=20261101-20261130&limit=100', 'dates=20261101-20261130', 'dates=20260701-20261231&limit=300', 'dates=20260701-20261231&limit=1000', 'dates=20261201-20261231&limit=100']) {
  resumen(await get(`${SITE}/arg.1/scoreboard?${q}`));
}
const sb = await get(`${SITE}/arg.1/scoreboard`);
const cal = sb?.leagues?.[0]?.calendar ?? [];
console.log('calendar tipo:', typeof cal[0], 'largo:', cal.length, JSON.stringify(cal.slice(-3)));
console.log('calendarType:', sb?.leagues?.[0]?.calendarType, 'calendarStartDate:', sb?.leagues?.[0]?.calendarStartDate, sb?.leagues?.[0]?.calendarEndDate);

// Prueba de la fuente de datos pública de ESPN (no oficial, sin clave).
// Solo lee y muestra un resumen: no escribe nada. Uso: node scripts/probe-espn.mjs [temporada]

const season = process.argv[2] ?? '2026';
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const STAND = 'https://site.api.espn.com/apis/v2/sports/soccer';
const CORE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues';

async function get(name, url) {
  try {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (sitio de hinchas)' } });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* no es JSON */ }
    console.log(`\n## ${name}\n${res.status} · ${text.length} bytes · ${url}`);
    if (!body) console.log('  (no es JSON) ' + text.slice(0, 200).replace(/\s+/g, ' '));
    else console.log('  claves: ' + Object.keys(body).slice(0, 15).join(', '));
    return body;
  } catch (e) {
    console.log(`\n## ${name}\n✗ ${e.message} · ${url}`);
    return null;
  }
}

const stat = (entry, n) => entry.stats?.find((s) => s.name === n || s.abbreviation === n)?.value;

function standings(body) {
  const groups = body?.children ?? (body?.standings ? [body] : []);
  console.log(`  grupos: ${groups.length}`);
  for (const g of groups) {
    const rows = g.standings?.entries ?? [];
    console.log(`  · ${g.name ?? g.abbreviation ?? '?'}: ${rows.length} equipos`);
    for (const r of rows.slice(0, 3)) {
      console.log(`      ${r.team?.displayName} (id ${r.team?.id}) PJ ${stat(r, 'gamesPlayed')} G ${stat(r, 'wins')} E ${stat(r, 'ties')} P ${stat(r, 'losses')} GF ${stat(r, 'pointsFor')} GC ${stat(r, 'pointsAgainst')} PTS ${stat(r, 'points')}`);
    }
    const gc = rows.find((r) => /godoy/i.test(r.team?.displayName ?? ''));
    if (gc) console.log(`      → Godoy Cruz: id ${gc.team.id}, PTS ${stat(gc, 'points')}`);
    if (rows[0]?.note) console.log(`      nota fila 1: ${JSON.stringify(rows[0].note)}`);
  }
  if (groups[0]?.standings?.entries?.[0]) {
    console.log('  stats disponibles: ' + groups[0].standings.entries[0].stats.map((s) => s.name).join(', '));
  }
}

function events(body) {
  const ev = body?.events ?? [];
  console.log(`  partidos: ${ev.length}`);
  for (const e of ev.slice(0, 4)) {
    const c = e.competitions?.[0];
    const t = (c?.competitors ?? []).map((x) => `${x.homeAway}:${x.team?.displayName} ${x.score?.displayValue ?? x.score ?? ''}`).join(' | ');
    console.log(`    ${e.date} · ${e.status?.type?.name} · ${t} · ${c?.venue?.fullName ?? ''} · ${e.season?.slug ?? ''} ${c?.notes?.[0]?.headline ?? ''}`);
  }
}

const teams = await get('Equipos Liga Profesional (arg.1)', `${SITE}/arg.1/teams`);
const list = teams?.sports?.[0]?.leagues?.[0]?.teams?.map((t) => t.team) ?? [];
console.log(`  equipos: ${list.length}; ` + list.slice(0, 40).map((t) => `${t.id}:${t.abbreviation}`).join(' '));
const godoy = list.find((t) => /godoy/i.test(t.displayName));
console.log(`  Godoy Cruz: ${godoy ? `id ${godoy.id}, logo ${godoy.logos?.[0]?.href}` : 'no está en arg.1'}`);

standings(await get(`Tabla Liga Profesional ${season}`, `${STAND}/arg.1/standings?season=${season}`));
events(await get('Partidos Liga Profesional (fecha actual)', `${SITE}/arg.1/scoreboard`));
events(await get(`Partidos Liga Profesional nov-dic ${season}`, `${SITE}/arg.1/scoreboard?dates=${season}1101-${season}1231&limit=200`));

// Primera Nacional: donde jugó Godoy Cruz en 2026 (sirve para probar el fixture de un equipo).
const teams2 = await get('Equipos Primera Nacional (arg.2)', `${SITE}/arg.2/teams`);
const gc2 = teams2?.sports?.[0]?.leagues?.[0]?.teams?.map((t) => t.team).find((t) => /godoy/i.test(t.displayName));
console.log(`  Godoy Cruz en arg.2: ${gc2 ? 'id ' + gc2.id : 'no'}`);
standings(await get(`Tabla Primera Nacional ${season}`, `${STAND}/arg.2/standings?season=${season}`));
const gcId = godoy?.id ?? gc2?.id;
if (gcId) {
  for (const lg of ['arg.2', 'arg.1']) {
    events(await get(`Fixture de Godoy Cruz (${lg}, ${season})`, `${SITE}/${lg}/teams/${gcId}/schedule?season=${season}`));
  }
}

// Goleadores: no hay un endpoint documentado; se prueban los conocidos.
for (const [name, url] of [
  ['Goleadores (core leaders)', `${CORE}/arg.1/seasons/${season}/types/1/leaders`],
  ['Goleadores (core leaders sin tipo)', `${CORE}/arg.1/seasons/${season}/leaders`],
  ['Goleadores (site statistics)', `${SITE}/arg.1/statistics?season=${season}`],
]) {
  const b = await get(name, url);
  const cats = b?.categories ?? b?.stats ?? [];
  if (Array.isArray(cats) && cats.length) {
    console.log('  categorías: ' + cats.map((c) => c.name ?? c.displayName).join(', '));
    const goles = cats.find((c) => /goal/i.test(c.name ?? ''));
    for (const l of (goles?.leaders ?? []).slice(0, 5)) {
      console.log(`    ${l.athlete?.displayName ?? l.athlete?.$ref ?? '?'} · ${l.displayValue ?? l.value}`);
    }
  }
}

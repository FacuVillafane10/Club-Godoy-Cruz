// Descarga los datos de la temporada, los normaliza, los valida y los escribe en data/.
//
// Uso:
//   node scripts/fetch-data.mjs            descarga y escribe data/ (solo si algo cambió)
//   node scripts/fetch-data.mjs --dry-run  descarga y valida, pero no escribe
//   node scripts/fetch-data.mjs --probe    (API-Football) muestra plan, cuota, ligas y el id de Godoy Cruz
//   --informe ARCHIVO                      además deja en ARCHIVO lo que no se publicó por no pasar la
//                                          validación (ver lib/informe-datos.mjs; lo usa el workflow)
//
// Fuente: ESPN (sin clave) si scripts/config.mjs tiene source 'espn'; API-Football con
// DATA_PROVIDER=api-football (requiere API_FOOTBALL_KEY). Nunca escribe datos que no pasen
// la validación: si algo falla, data/ queda como estaba.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { createClient, fetchAll, probe } from './providers/apiFootball.mjs';
import * as espn from './providers/espn.mjs';
import * as promiedos from './providers/promiedos.mjs';
import { fetchCopa } from './providers/promiedos-copa.mjs';
import { fetchCopaEspn } from './providers/espn-copa.mjs';
import { goleadoresManuales } from './providers/manual.mjs';
import { validateData } from './lib/validate.mjs';
import { corregirGoleadores, corregirPartidos } from './lib/correcciones.mjs';
import { readData, sameData, seasonStatus, writeData, writeIcs } from './lib/output.mjs';
import { archivoDeInforme, crearInforme } from './lib/informe-datos.mjs';

const args = new Set(process.argv.slice(2));
const informe = crearInforme();
const OUT_DIR = 'data';

const dayIn = (iso, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

function buildMeta(result, config) {
  const { matches } = result.fixtures;
  return {
    schemaVersion: 1,
    season: config.season,
    competition: {
      id: `${config.provider}-${config.leagueId}`,
      name: result.leagueName,
      phase: result.phase ? `${result.phase} ${config.season}` : String(config.season),
    },
    team: { id: result.teamId, name: config.teamName },
    status: seasonStatus(matches),
    startsAt: matches.length ? dayIn(matches[0].date, config.timeZone) : null,
    source: config.provider,
    updatedAt: new Date().toISOString(),
  };
}

function summary(data) {
  const tomba = data.meta.team?.id;
  console.log(`\nResumen: ${data.meta.competition.name} · ${data.meta.competition.phase} · estado ${data.meta.status}`);
  for (const t of data.standings.tables) {
    const row = t.rows.find((r) => r.team.id === tomba);
    console.log(`  Tabla "${t.name}": ${t.rows.length} equipos${row ? `, Godoy Cruz ${row.position}° con ${row.points} pts` : ''}`);
  }
  const next = data.fixtures.matches.find((m) => m.status !== 'finalizado');
  console.log(`  Partidos: ${data.fixtures.matches.length}${next ? `, próximo: ${next.home.name} vs ${next.away.name} (${next.date})` : ''}`);
  if (data.fixtures.league) console.log(`  Liga (${data.fixtures.league.name}): ${data.fixtures.league.matches.length} partidos`);
  console.log(`  Goleadores: ${data.scorers.league.length} en el torneo, ${data.scorers.team.length} de Godoy Cruz`);
}

// Escudos propios disponibles: fotos/escudos/{CODIGO}.png.
function localLogos() {
  const dir = 'fotos/escudos';
  return new Set(existsSync(dir) ? readdirSync(dir).filter((f) => /^[A-Z0-9]+\.png$/.test(f)).map((f) => f.slice(0, -4)) : []);
}

async function downloadApiFootball(config) {
  if (!process.env.API_FOOTBALL_KEY) {
    throw new Error('Falta API_FOOTBALL_KEY. En GitHub: Settings → Secrets and variables → Actions.');
  }
  const client = createClient(process.env.API_FOOTBALL_KEY);
  console.log(`API-Football · liga ${config.leagueId} · temporada ${config.season}`);
  if (args.has('--probe')) {
    await probe(client, config);
    return { client, data: null };
  }
  const result = await fetchAll(client, config);
  if (result.empty || !result.fixtures.matches.length) {
    // Todavía no hay fixture publicado: no se pisan los datos actuales con una página vacía.
    console.log('\nNo hay partidos publicados para esta temporada todavía. Se conservan los datos actuales.');
    return { client, data: null };
  }
  return {
    client,
    data: { meta: buildMeta(result, config), standings: result.standings, fixtures: result.fixtures, scorers: result.scorers },
  };
}

// Configuración de una liga: lo común de config.espn y config.promiedos más lo de la liga.
export function configDeLiga(config, liga) {
  return {
    ...config,
    espn: { ...config.espn, ...liga.espn },
    promiedos: { ...config.promiedos, liga: liga.promiedos },
  };
}

async function downloadEspn(config, liga) {
  const client = espn.createClient();
  const conf = configDeLiga(config, liga);
  console.log(`\n== ${conf.espn.competitionName} (ESPN ${conf.espn.league}) · temporada ${conf.espn.season ?? 'actual'} → ${liga.dir}/`);
  const cache = leerCache(liga.cache);
  const result = await espn.fetchData(client, conf, { logos: localLogos(), cache, fechasDe: fechasDeLiga(conf), fixtureDeRespaldo: respaldoDeLiga(conf, liga.dir) });
  if (result.empty) {
    console.log(`\nESPN todavía no tiene tabla ni partidos para ${result.year}. Se conservan los datos actuales.`);
    return { client, data: null };
  }
  const { data } = result;
  const participa = Boolean(data.meta.team);
  // Goles mal asignados (config.mjs → correcciones): antes de los goleadores, que cuentan los
  // penales con estos partidos.
  // Sobre una copia: los partidos comparten objetos con la caché, que guarda lo que dice ESPN.
  const correcciones = liga.correcciones ?? [];
  if (correcciones.length) data.fixtures = structuredClone(data.fixtures);
  for (const aviso of corregirPartidos([...data.fixtures.matches, ...(data.fixtures.league?.matches ?? [])], correcciones)) {
    console.log(`::warning title=Corrección::${aviso}`);
  }
  if (conf.espn.goleadores === 'manual') {
    // La carga manual es de la Liga Profesional.
    data.scorers = liga.clave === 'primera' ? goleadoresDelPanel(result.year, participa) : { schemaVersion: 1, league: [], team: [] };
  }
  if (conf.espn.goleadores === 'promiedos') {
    const partidos = [...data.fixtures.matches, ...(data.fixtures.league?.matches ?? [])];
    const extra = await datosDePromiedos(conf, participa, equiposDe(data), partidos, liga.dir, correcciones, result.year);
    data.scorers = extra.scorers;
    data.standings.tables.push(...extra.tablas);
  }
  return { client, data, cache: result.cache };
}

// Números de fecha desde Promiedos (solo torneos anuales: en la Primera Nacional los
// postergados confunden el cálculo propio). Si Promiedos falla, se calculan como siempre.
function fechasDeLiga(conf) {
  if (!conf.espn.anual || !conf.promiedos.liga) return null;
  return async (partidos) => {
    try {
      const fechas = await promiedos.fechasDePromiedos(promiedos.createClient(), conf.promiedos.liga, partidos);
      const confirmados = Object.keys(fechas).length;
      if (confirmados === partidos.length) console.log(`  Fechas: ${new Set(Object.values(fechas)).size} de Promiedos para ${partidos.length} partidos.`);
      else console.log(`::warning title=Promiedos::Fechas: Promiedos dio ${confirmados} de ${partidos.length} partidos. El resto se calcula por orden y se completa en la próxima corrida.`);
      return fechas;
    } catch (e) {
      // Goleadores y tablas salen de la misma página: tampoco sirven (datosDePromiedos).
      if (e.otraTemporada) conf.otraTemporada = true;
      else if (args.has('--dry-run')) throw e;
      console.log(`::warning title=Promiedos::Fechas: ${e.message}. Se calculan por orden de partidos.`);
      return null;
    }
  };
}

// Fixture desde Promiedos mientras ESPN no carga el del torneo (solo torneos cortos: Apertura y
// Clausura; ver promiedos.fixtureDePromiedos). Si Promiedos falla, se sigue sin partidos.
// Si contesta a medias o falla, queda el fixture provisorio ya publicado.
function respaldoDeLiga(conf, dir) {
  if (conf.espn.anual || !conf.promiedos.liga) return null;
  return async (mapTeam, equipos) => {
    const publicados = (readData(dir)?.fixtures?.league?.matches ?? []).filter((m) => m.provisional);
    try {
      const partidos = await promiedos.fixtureDePromiedos(promiedos.createClient(), conf.promiedos.liga, mapTeam, equipos, { total: publicados.length || null });
      console.log(`::notice title=Fixture de Promiedos::ESPN todavía no tiene partidos de ${conf.espn.competitionName}: ${partidos.length} partidos provisorios desde Promiedos.`);
      return partidos;
    } catch (e) {
      if (args.has('--dry-run') && !e.incompleto) throw e;
      console.log(`::warning title=Promiedos::Fixture de respaldo: ${e.message}. ${publicados.length ? 'Quedan los partidos ya publicados' : 'Se sigue sin partidos'}.`);
      return publicados.length ? publicados : null;
    }
  };
}

// Tablas que agrega Promiedos a las de ESPN (por id).
const TABLAS_PROMIEDOS = ['tabla-anual', 'promedios'];

// Goleadores, tabla anual y promedios desde Promiedos. Si Promiedos falla o cambió la página,
// no se frena la actualización de la tabla y los partidos de ESPN: quedan los goleadores y
// las tablas de Promiedos ya publicados, y el workflow muestra un aviso. Con --dry-run
// (prueba de los PR) el error sí hace fallar la corrida.
async function datosDePromiedos(config, participa, equipos, partidos, dir, correcciones = [], year = null) {
  const client = promiedos.createClient();
  const mapTeam = espn.makeTeamMapper(localLogos());
  // El mismo equipo que en la tabla y los partidos (con el escudo de ESPN si no hay uno propio).
  const mapear = (t) => {
    const m = mapTeam(t);
    return equipos.get(m.id) ?? m;
  };
  try {
    if (config.otraTemporada) throw Object.assign(new Error('Promiedos ya muestra otra temporada'), { otraTemporada: true });
    const bajados = await promiedos.fetchPromiedos(client, config, mapear, { participa, matches: partidos, year });
    const { tablas } = bajados;
    // Solo sobre lo recién bajado: lo ya publicado (si Promiedos falla) ya viene corregido.
    const corregidos = corregirGoleadores(bajados.scorers, correcciones, { limit: config.espn.scorersLimit ?? 25 });
    for (const aviso of corregidos.avisos) console.log(`::warning title=Corrección::${aviso}`);
    // Los penales se vuelven a contar con los goles ya corregidos.
    const scorers = correcciones.length ? promiedos.agregarPenales(corregidos.scorers, partidos) : bajados.scorers;
    // Se validan acá: un error de Promiedos no tiene que frenar los datos de ESPN.
    const errors = validateData({ scorers, standings: { schemaVersion: 1, tables: tablas } });
    if (errors.length) {
      informe.rechazar(`${dir}/ (goleadores, tabla anual y promedios de Promiedos)`, errors);
      throw Object.assign(new Error(`los datos no pasan la validación: ${errors.slice(0, 5).join('; ')}`), { validacion: true });
    }
    const sinPenales = [...scorers.league, ...scorers.team].filter((s) => s.penalties === null).map((s) => s.player.name);
    console.log(`  Goleadores: ${scorers.league.length} del torneo y ${scorers.team.length} del Tomba, desde Promiedos.`);
    if (sinPenales.length) console.log(`  Sin penales (no se encontraron en los partidos de ESPN): ${sinPenales.join(', ')}`);
    console.log(`  Tablas de Promiedos: ${tablas.map((t) => `${t.name} (${t.rows.length})`).join(', ') || 'ninguna'}.`);
    return { scorers, tablas };
  } catch (e) {
    if (args.has('--dry-run') && !e.otraTemporada) throw e;
    if (!e.validacion && !e.otraTemporada) informe.marcarIncompleto();
    // Solo si lo publicado es de la misma temporada: los de otro año no sirven.
    const publicado = readData(dir);
    const anterior = publicado.meta?.season === year ? publicado : {};
    console.log(`::warning title=Promiedos::${e.message}. Quedan los goleadores, la tabla anual y los promedios ya publicados.`);
    return {
      scorers: anterior.scorers ?? { schemaVersion: 1, league: [], team: [] },
      tablas: (anterior.standings?.tables ?? []).filter((t) => TABLAS_PROMIEDOS.includes(t.id)),
    };
  }
}

// Equipos de la tabla y los partidos, por id.
function equiposDe(data) {
  const out = new Map();
  for (const t of data.standings?.tables ?? []) for (const r of t.rows) out.set(r.team.id, r.team);
  for (const m of [...(data.fixtures?.matches ?? []), ...(data.fixtures?.league?.matches ?? [])]) {
    for (const t of [m.home, m.away]) if (!out.has(t.id)) out.set(t.id, t);
  }
  return out;
}

// Caché de los partidos de la liga por día (data/cache/, uno por liga): evita volver a pedir
// días terminados.
function leerCache(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}
function guardarCache(file, cache) {
  if (!cache) return;
  const txt = JSON.stringify(cache) + '\n';
  if (existsSync(file) && readFileSync(file, 'utf8') === txt) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, txt);
}

// Goleadores cargados a mano (panel /admin/) en data/manual/temporada-AAAA.json del año de ESPN.
function goleadoresDelPanel(year, participa) {
  const file = `data/manual/temporada-${year}.json`;
  if (!existsSync(file)) {
    console.log(`  Goleadores: no existe ${file}; la sección queda vacía.`);
    return { schemaVersion: 1, league: [], team: [] };
  }
  const { scorers, errors } = goleadoresManuales(JSON.parse(readFileSync(file, 'utf8')), { logos: localLogos() });
  if (errors.length) throw new Error(`Goleadores de ${file} con errores:\n  - ${errors.join('\n  - ')}`);
  console.log(`  Goleadores: ${scorers.league.length} del torneo y ${scorers.team.length} del Tomba, desde ${file}.`);
  return participa ? scorers : { ...scorers, team: [] };
}

// Valida y escribe los datos de una fuente en dir. Devuelve false si no pasan la validación.
function publicar(data, dir, { cacheFile = null, cache = null } = {}) {
  const errors = validateData(data);
  if (errors.length) {
    console.error(`\n✗ Los datos descargados no pasan la validación (${errors.length} error(es)). No se escribe nada en ${dir}/.`);
    for (const e of errors.slice(0, 30)) console.error('  - ' + e);
    informe.rechazar(`${dir}/`, errors);
    return false;
  }
  summary(data);
  if (args.has('--dry-run')) {
    console.log(`\n--dry-run: no se escribe ${dir}/.`);
    return true;
  }
  if (cacheFile) guardarCache(cacheFile, cache);
  if (sameData(data, readData(dir))) {
    console.log(`\nSin cambios respecto de ${dir}/.`);
  } else {
    writeData(dir, data);
    console.log(`\n✓ ${dir}/ actualizado.`);
  }
  return true;
}

const statsLine = (client) => {
  const { calls, remaining } = client.stats();
  return `Consultas en esta corrida: ${calls}${remaining !== null ? ` · quedan ${remaining} hoy` : ''}`;
};

// ESPN: cada liga por separado. Si una falla, las otras se publican igual (y la corrida
// termina con error, para que GitHub avise).
async function mainEspn(config) {
  const resultados = [];
  for (const liga of config.ligas) {
    let client = null;
    try {
      const out = await downloadEspn(config, liga);
      client = out.client;
      const ok = out.data ? publicar(out.data, liga.dir, { cacheFile: liga.cache, cache: out.cache }) : true;
      if (!ok) process.exitCode = 1;
      resultados.push({ liga, data: ok ? out.data : null, completa: ok && Boolean(out.data) });
    } catch (e) {
      console.error(`\n✗ ${liga.clave}: ${e.message}`);
      process.exitCode = 1;
      informe.marcarIncompleto();
      resultados.push({ liga, data: null, completa: false });
    } finally {
      if (client) console.log(statsLine(client));
    }
  }
  // Copas: si una falla, las demás y las ligas se publican igual, y para los calendarios se usa lo
  // último publicado de esa copa (si no, sus partidos se borrarían de los calendarios ya suscriptos).
  const copas = [];
  for (const copa of config.copas ?? []) {
    try {
      console.log(`\n== ${copa.clave} (${copa.espn ? `ESPN ${copa.espn.league}` : `Promiedos ${copa.promiedos}`}) → ${copa.dir}/`);
      const data = copa.espn
        ? await fetchCopaEspn(espn.createClient(), copa, { logos: localLogos() })
        : await fetchCopa(promiedos.createClient(), copa, { logos: localLogos() });
      if (!publicar(data, copa.dir)) throw Object.assign(new Error('los datos no pasan la validación'), { validacion: true });
      copas.push(data);
    } catch (e) {
      console.error(`\n✗ ${copa.clave}: ${e.message}`);
      process.exitCode = 1;
      if (!e.validacion) informe.marcarIncompleto();
      const publicada = readData(copa.dir);
      if (publicada.meta && publicada.fixtures) copas.push(publicada);
    }
  }
  if (args.has('--dry-run')) return;
  // Calendarios por club (data/calendarios/{club}.ics) con los partidos de todas las ligas, y
  // data/partidos.ics para Godoy Cruz (la dirección de la suscripción de siempre). Solo se
  // escriben si todas las ligas se bajaron bien: con una caída se borrarían los clubes de esa liga.
  // Las ligas con `calendarios: false` (Europa) no entran: no hay club propio que suscribir.
  const conCalendario = resultados.filter((r) => r.liga.calendarios !== false);
  if (!conCalendario.length || !conCalendario.every((r) => r.completa)) return;
  const deLigas = conCalendario.flatMap((r) => [...(r.data.fixtures.league?.matches ?? []), ...(r.data.fixtures.matches ?? [])]);
  // Los partidos de copa llevan su nombre: en el calendario se mezclan con los de la liga.
  const deCopas = copas.flatMap((c) => c.fixtures.league.matches.map((m) => ({ ...m, copa: c.meta.competition.name })));
  // Calendario solo para los clubes de las ligas, no para cada rival de copa.
  const clubes = new Set(deLigas.flatMap((m) => [m.home.id, m.away.id]));
  writeIcs(OUT_DIR, { meta: { competition: null }, fixtures: { matches: [], league: { matches: [...deLigas, ...deCopas] } } }, console.log, { clubes });
}

async function main() {
  const config = DATA_CONFIG;
  const provider = process.env.DATA_PROVIDER ?? (config.source === 'espn' ? 'espn' : 'api-football');
  if (provider === 'espn') {
    await mainEspn(config);
    const archivo = archivoDeInforme(process.argv);
    if (archivo) {
      const estado = informe.escribir(archivo);
      if (estado === 'rechazos') console.log(`\n::error title=Datos sin publicar::${informe.rechazos.map((r) => r.origen).join(', ')} no pasaron la validación. Detalle en ${archivo}.`);
    }
    return;
  }
  let client = null;
  try {
    const out = await downloadApiFootball(config);
    client = out.client;
    if (!out.data) return;
    if (!publicar(out.data, OUT_DIR)) {
      process.exitCode = 1;
      return;
    }
    if (!args.has('--dry-run')) writeIcs(OUT_DIR, out.data);
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    process.exitCode = 1;
  } finally {
    if (client) console.log(statsLine(client));
  }
}

// Solo corre al ejecutarlo directamente, no al importarlo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

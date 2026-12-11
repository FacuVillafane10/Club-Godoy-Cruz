// Descarga los datos de la temporada, los normaliza, los valida y los escribe en data/.
//
// Uso:
//   node scripts/fetch-data.mjs            descarga y escribe data/ (solo si algo cambió)
//   node scripts/fetch-data.mjs --dry-run  descarga y valida, pero no escribe
//   node scripts/fetch-data.mjs --probe    (API-Football) muestra plan, cuota, ligas y el id del equipo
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
import { goleadoresManuales } from './providers/manual.mjs';
import { validateData } from './lib/validate.mjs';
import { readData, sameData, seasonStatus, writeData, writeIcs } from './lib/output.mjs';

const args = new Set(process.argv.slice(2));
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
  console.log(`\nResumen: ${data.meta.competition.name} · ${data.meta.competition.phase} · estado ${data.meta.status}`);
  for (const t of data.standings.tables) console.log(`  Tabla "${t.name}": ${t.rows.length} equipos`);
  if (data.fixtures.matches.length) console.log(`  Partidos del equipo propio: ${data.fixtures.matches.length}`);
  const liga = data.fixtures.league;
  if (liga) {
    const torneos = [...new Set(liga.matches.map((m) => m.tournament).filter(Boolean))];
    const next = liga.matches.find((m) => m.status === 'programado');
    console.log(`  Liga (${liga.name}): ${liga.matches.length} partidos de la temporada${torneos.length ? ` (${torneos.join(', ')})` : ''}`
      + `${next ? `, próximo: ${next.home.name} vs ${next.away.name} (${next.date})` : ''}`);
  }
  console.log(`  Goleadores del torneo: ${data.scorers.league.length}`);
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

async function downloadEspn(config) {
  const client = espn.createClient();
  console.log(`ESPN · ${config.espn.league} · temporada ${config.espn.season ?? 'actual'}`);
  const cache = leerCache();
  const result = await espn.fetchData(client, config, { logos: localLogos(), cache });
  if (result.empty) {
    console.log(`\nESPN todavía no tiene tabla ni partidos para ${result.year}. Se conservan los datos actuales.`);
    return { client, data: null, cache: result.cache };
  }
  const { data } = result;
  if (config.espn.goleadores === 'manual') data.scorers = goleadoresDelPanel(result.year);
  return { client, data, cache: result.cache };
}

// Caché de los partidos de la liga por día (data/cache/): evita volver a pedir días terminados.
const CACHE_FILE = 'data/cache/espn-liga.json';
function leerCache() {
  try { return JSON.parse(readFileSync(CACHE_FILE, 'utf8')); } catch { return null; }
}
function guardarCache(cache) {
  if (!cache) return;
  const txt = JSON.stringify(cache) + '\n';
  if (existsSync(CACHE_FILE) && readFileSync(CACHE_FILE, 'utf8') === txt) return;
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  writeFileSync(CACHE_FILE, txt);
}

// Goleadores del torneo cargados a mano (panel /admin/) en data/manual/temporada-AAAA.json
// del año de ESPN. Los de cada club los arma el sitio con los goles de cada partido.
function goleadoresDelPanel(year) {
  const file = `data/manual/temporada-${year}.json`;
  if (!existsSync(file)) {
    console.log(`  Goleadores: no existe ${file}; la sección queda vacía.`);
    return { schemaVersion: 1, league: [], team: [] };
  }
  const { scorers, errors } = goleadoresManuales(JSON.parse(readFileSync(file, 'utf8')), { logos: localLogos() });
  if (errors.length) throw new Error(`Goleadores de ${file} con errores:\n  - ${errors.join('\n  - ')}`);
  console.log(`  Goleadores: ${scorers.league.length} del torneo, desde ${file}.`);
  return { ...scorers, team: [] };
}

async function main() {
  const config = DATA_CONFIG;
  const provider = process.env.DATA_PROVIDER ?? (config.source === 'espn' ? 'espn' : 'api-football');
  let client = null;
  try {
    const out = provider === 'espn' ? await downloadEspn(config) : await downloadApiFootball(config);
    client = out.client;
    const { data } = out;
    if (!data) {
      if (!args.has('--dry-run')) guardarCache(out.cache);
      return;
    }

    const errors = validateData(data);
    if (errors.length) {
      console.error(`\n✗ Los datos descargados no pasan la validación (${errors.length} error(es)). No se escribe nada.`);
      for (const e of errors.slice(0, 30)) console.error('  - ' + e);
      process.exitCode = 1;
      return;
    }
    summary(data);

    if (args.has('--dry-run')) {
      console.log('\n--dry-run: no se escribe data/.');
      return;
    }
    guardarCache(out.cache);
    if (sameData(data, readData(OUT_DIR))) {
      console.log('\nSin cambios respecto de data/.');
    } else {
      writeData(OUT_DIR, data);
      console.log('\n✓ data/ actualizado.');
    }
    writeIcs(OUT_DIR, data);
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    process.exitCode = 1;
  } finally {
    if (client) {
      const { calls, remaining } = client.stats();
      console.log(`Consultas en esta corrida: ${calls}${remaining !== null ? ` · quedan ${remaining} hoy` : ''}`);
    }
  }
}

// Solo corre al ejecutarlo directamente, no al importarlo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

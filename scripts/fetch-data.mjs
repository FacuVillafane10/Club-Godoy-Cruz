// Descarga los datos de la temporada, los normaliza, los valida y los escribe en data/.
//
// Uso:
//   node scripts/fetch-data.mjs            descarga y escribe data/ (solo si algo cambió)
//   node scripts/fetch-data.mjs --dry-run  descarga y valida, pero no escribe
//   node scripts/fetch-data.mjs --probe    muestra plan, cuota, ligas y el id de Godoy Cruz
//
// Requiere la variable API_FOOTBALL_KEY. Nunca escribe datos que no pasen la validación:
// si algo falla, data/ queda como estaba.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { createClient, fetchAll, probe } from './providers/apiFootball.mjs';
import { FILES, validateData } from './lib/validate.mjs';

const args = new Set(process.argv.slice(2));
const OUT_DIR = 'data';

const dayIn = (iso, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

export function seasonStatus(matches) {
  if (matches.some((m) => m.status === 'en-juego')) return 'en-curso';
  const played = matches.filter((m) => m.status === 'finalizado').length;
  if (played === 0) return 'pretemporada';
  const pending = matches.filter((m) => m.status === 'programado' || m.status === 'postergado').length;
  return pending === 0 ? 'finalizado' : 'en-curso';
}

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

function readCurrent() {
  const out = {};
  for (const name of FILES) {
    try { out[name] = JSON.parse(readFileSync(join(OUT_DIR, `${name}.json`), 'utf8')); } catch { out[name] = null; }
  }
  return out;
}

// Compara ignorando updatedAt, para no generar un commit en cada corrida sin novedades.
function sameData(a, b) {
  const strip = (d) => ({ ...d, meta: d.meta ? { ...d.meta, updatedAt: null } : null });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

function summary(data) {
  const tomba = data.meta.team.id;
  console.log(`\nResumen: ${data.meta.competition.name} · ${data.meta.competition.phase} · estado ${data.meta.status}`);
  for (const t of data.standings.tables) {
    const row = t.rows.find((r) => r.team.id === tomba);
    console.log(`  Tabla "${t.name}": ${t.rows.length} equipos${row ? `, Godoy Cruz ${row.position}° con ${row.points} pts` : ''}`);
  }
  const next = data.fixtures.matches.find((m) => m.status !== 'finalizado');
  console.log(`  Partidos: ${data.fixtures.matches.length}${next ? `, próximo: ${next.home.name} vs ${next.away.name} (${next.date})` : ''}`);
  console.log(`  Goleadores: ${data.scorers.league.length} en el torneo, ${data.scorers.team.length} de Godoy Cruz`);
}

async function main() {
  if (!process.env.API_FOOTBALL_KEY) {
    console.error('✗ Falta API_FOOTBALL_KEY. En GitHub: Settings → Secrets and variables → Actions.');
    process.exitCode = 1;
    return;
  }
  const client = createClient(process.env.API_FOOTBALL_KEY);
  const config = DATA_CONFIG;
  console.log(`API-Football · liga ${config.leagueId} · temporada ${config.season}`);

  try {
    if (args.has('--probe')) {
      await probe(client, config);
      return;
    }

    const result = await fetchAll(client, config);
    if (result.empty || !result.fixtures.matches.length) {
      // Todavía no hay fixture publicado: no se pisan los datos actuales con una página vacía.
      console.log('\nNo hay partidos publicados para esta temporada todavía. Se conservan los datos actuales.');
      return;
    }

    const data = {
      meta: buildMeta(result, config),
      standings: result.standings,
      fixtures: result.fixtures,
      scorers: result.scorers,
    };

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
    if (sameData(data, readCurrent())) {
      console.log('\nSin cambios respecto de data/.');
      return;
    }
    mkdirSync(OUT_DIR, { recursive: true });
    for (const name of FILES) writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(data[name], null, 2) + '\n');
    console.log('\n✓ data/ actualizado.');
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    process.exitCode = 1;
  } finally {
    const { calls, remaining } = client.stats();
    console.log(`Llamadas a la API en esta corrida: ${calls}${remaining !== null ? ` · quedan ${remaining} hoy` : ''}`);
  }
}

// Solo corre al ejecutarlo directamente (los tests importan seasonStatus).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

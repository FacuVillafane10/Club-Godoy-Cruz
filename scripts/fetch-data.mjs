// Descarga los datos de la temporada, los normaliza, los valida y los escribe en data/.
//
// Uso:
//   node scripts/fetch-data.mjs            descarga y escribe data/ (solo si algo cambió)
//   node scripts/fetch-data.mjs --dry-run  descarga y valida, pero no escribe
//   node scripts/fetch-data.mjs --probe    muestra plan, cuota, ligas y el id de Godoy Cruz
//
// Requiere la variable API_FOOTBALL_KEY. Nunca escribe datos que no pasen la validación:
// si algo falla, data/ queda como estaba.

import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { createClient, fetchAll, probe } from './providers/apiFootball.mjs';
import { validateData } from './lib/validate.mjs';
import { readData, sameData, seasonStatus, writeData } from './lib/output.mjs';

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
    if (sameData(data, readData(OUT_DIR))) {
      console.log('\nSin cambios respecto de data/.');
      return;
    }
    writeData(OUT_DIR, data);
    console.log('\n✓ data/ actualizado.');
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    process.exitCode = 1;
  } finally {
    const { calls, remaining } = client.stats();
    console.log(`Llamadas a la API en esta corrida: ${calls}${remaining !== null ? ` · quedan ${remaining} hoy` : ''}`);
  }
}

// Solo corre al ejecutarlo directamente, no al importarlo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

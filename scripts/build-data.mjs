// Genera data/*.json a partir del archivo de carga manual.
//
// Uso:
//   npm run data:build              genera data/ (solo si algo cambió)
//   npm run data:build -- --check   valida la carga sin escribir (lo usa el CI)
//
// Si hay errores no escribe nada. Las advertencias no frenan la generación.

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_CONFIG } from './config.mjs';
import { buildFromManual } from './providers/manual.mjs';
import { validateData } from './lib/validate.mjs';
import { readData, sameData, writeData } from './lib/output.mjs';
import { calendario } from '../JavaScript/lib/ics.js';

const args = process.argv.slice(2);
const check = args.includes('--check');
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 ? args[outIdx + 1] : 'data';
const file = DATA_CONFIG.manualFile;

let src;
try {
  src = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  // JSON.parse indica la posición del error: suele ser una coma de más o de menos.
  console.error(`✗ No se pudo leer ${file}: ${e.message}`);
  process.exit(1);
}

// Escudos disponibles: fotos/escudos/{CODIGO}.png (los baja npm run data:logos).
const LOGOS_DIR = 'fotos/escudos';
const logos = new Set(existsSync(LOGOS_DIR)
  ? readdirSync(LOGOS_DIR).filter((f) => /^[A-Z0-9]+\.png$/.test(f)).map((f) => f.slice(0, -4))
  : []);

const { data, errors, warnings } = buildFromManual(src, { logos });
errors.push(...(errors.length ? [] : validateData(data)));

for (const w of warnings) console.warn(`⚠ ${w}`);
if (errors.length) {
  console.error(`✗ ${errors.length} error(es) en ${file}:`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}

const t = data.standings.tables.length;
console.log(`✓ ${file}: ${t} tabla(s), ${data.fixtures.matches.length} partido(s), `
  + `${data.scorers.league.length} goleador(es) del torneo, ${data.scorers.team.length} del Tomba · estado ${data.meta.status}`);

if (check) process.exit(0);
if (sameData(data, readData(OUT_DIR))) {
  console.log(`Sin cambios en ${OUT_DIR}/.`);
} else {
  writeData(OUT_DIR, data);
  console.log(`✓ ${OUT_DIR}/ actualizado.`);
}

// Calendario de partidos de Godoy Cruz (para suscribirse desde el celular).
// Solo existe si el Tomba juega el torneo y hay partidos cargados.
const icsFile = join(OUT_DIR, 'partidos.ics');
if (data.meta.team && data.fixtures.matches.length) {
  const comp = [data.meta.competition.name, data.meta.competition.phase].filter(Boolean).join(' ');
  const ics = calendario(data.fixtures.matches, { nombre: 'Godoy Cruz - Partidos', competencia: comp });
  if (!existsSync(icsFile) || readFileSync(icsFile, 'utf8') !== ics) {
    writeFileSync(icsFile, ics);
    console.log(`✓ ${icsFile} actualizado (${data.fixtures.matches.length} partidos).`);
  }
} else if (existsSync(icsFile)) {
  rmSync(icsFile);
  console.log(`✓ ${icsFile} eliminado (sin partidos de Godoy Cruz).`);
}

// Valida los JSON de data/ contra el formato que espera la página principal.
// Uso: node scripts/validate-data.mjs [carpeta]   (por defecto: data)
// Sale con código 1 si encuentra errores. En la Fase 1 el workflow lo corre
// antes de hacer commit, para no publicar nunca datos rotos.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'data';
const errors = [];

const SCHEMA_VERSION = 1;
const STATUSES = ['ejemplo', 'pretemporada', 'en-curso', 'finalizado'];
const MATCH_STATUSES = ['programado', 'en-juego', 'finalizado', 'postergado', 'suspendido'];

function load(name) {
  try {
    return JSON.parse(readFileSync(join(dir, name), 'utf8'));
  } catch (e) {
    errors.push(`${name}: no se pudo leer (${e.message})`);
    return null;
  }
}

const check = (cond, msg) => { if (!cond) errors.push(msg); };
const isInt = (n) => Number.isInteger(n) && n >= 0;
const isDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

function checkTeam(t, where) {
  check(t && typeof t.id === 'string' && t.id !== '', `${where}: team.id vacío`);
  check(t && typeof t.name === 'string' && t.name !== '', `${where}: team.name vacío`);
}

function checkVersion(doc, name) {
  check(doc.schemaVersion === SCHEMA_VERSION, `${name}: schemaVersion debe ser ${SCHEMA_VERSION}`);
}

// meta.json
const meta = load('meta.json');
if (meta) {
  checkVersion(meta, 'meta.json');
  check(isInt(meta.season), 'meta.json: season inválida');
  check(STATUSES.includes(meta.status), `meta.json: status debe ser uno de ${STATUSES.join(', ')}`);
  check(isDate(meta.updatedAt), 'meta.json: updatedAt no es una fecha');
  check(meta.team && typeof meta.team.id === 'string', 'meta.json: falta team.id');
  check(meta.competition && typeof meta.competition.name === 'string', 'meta.json: falta competition.name');
}

// standings.json
const standings = load('standings.json');
if (standings) {
  checkVersion(standings, 'standings.json');
  check(Array.isArray(standings.tables), 'standings.json: tables debe ser un array');
  for (const [ti, table] of (standings.tables ?? []).entries()) {
    const w = `standings.json tables[${ti}]`;
    check(typeof table.id === 'string' && typeof table.name === 'string', `${w}: falta id o name`);
    check(Array.isArray(table.rows), `${w}: rows debe ser un array`);
    for (const [ri, r] of (table.rows ?? []).entries()) {
      const wr = `${w}.rows[${ri}]`;
      checkTeam(r.team, wr);
      const nums = ['position', 'played', 'won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst', 'points'];
      for (const k of nums) check(isInt(r[k]), `${wr}: ${k} debe ser entero >= 0`);
      check(Number.isInteger(r.goalDiff), `${wr}: goalDiff debe ser entero`);
      // Coherencia interna: detecta datos mal mapeados desde el proveedor.
      // Los puntos no se validan contra G*3+E porque puede haber quita de puntos.
      check(r.won + r.drawn + r.lost === r.played, `${wr}: G+E+P no coincide con PJ`);
      check(r.goalsFor - r.goalsAgainst === r.goalDiff, `${wr}: GF-GC no coincide con DIF`);
      check(r.position === ri + 1, `${wr}: position fuera de orden`);
    }
  }
}

// fixtures.json
const fixtures = load('fixtures.json');
if (fixtures) {
  checkVersion(fixtures, 'fixtures.json');
  check(Array.isArray(fixtures.matches), 'fixtures.json: matches debe ser un array');
  for (const [i, m] of (fixtures.matches ?? []).entries()) {
    const w = `fixtures.json matches[${i}]`;
    check(typeof m.id === 'string', `${w}: falta id`);
    check(isDate(m.date), `${w}: date no es una fecha`);
    check(MATCH_STATUSES.includes(m.status), `${w}: status inválido (${m.status})`);
    checkTeam(m.home, `${w}.home`);
    checkTeam(m.away, `${w}.away`);
    if (m.status === 'finalizado' || m.status === 'en-juego') {
      check(m.score && isInt(m.score.home) && isInt(m.score.away), `${w}: falta el resultado`);
    }
  }
}

// scorers.json
const scorers = load('scorers.json');
if (scorers) {
  checkVersion(scorers, 'scorers.json');
  for (const list of ['league', 'team']) {
    check(Array.isArray(scorers[list]), `scorers.json: ${list} debe ser un array`);
    for (const [i, s] of (scorers[list] ?? []).entries()) {
      const w = `scorers.json ${list}[${i}]`;
      check(s.player && typeof s.player.name === 'string', `${w}: falta player.name`);
      checkTeam(s.team, w);
      check(isInt(s.goals), `${w}: goals debe ser entero >= 0`);
    }
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} error(es) en ${dir}/:`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`✓ ${dir}/ válido`);

// Baja los escudos de los equipos de la carga manual a fotos/escudos/{CODIGO}.png.
// Se corre una vez (o cuando entra un equipo nuevo) desde el workflow "Bajar escudos".
//
// Uso:
//   API_FOOTBALL_KEY=... npm run data:logos               baja solo los que faltan
//   API_FOOTBALL_KEY=... npm run data:logos -- --todos    vuelve a bajar todos
//
// Usa 1 consulta (/teams?country=Argentina); las imágenes no cuentan para el límite.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from './providers/apiFootball.mjs';
import { matchTeams } from './lib/escudos.mjs';

const DIR = 'fotos/escudos';
const MAX_BYTES = 200 * 1024;
const todos = process.argv.includes('--todos');

// Códigos de todos los archivos de carga (así quedan listos también los de temporadas futuras).
const codes = new Set();
for (const f of readdirSync('data/manual').filter((f) => f.endsWith('.json'))) {
  const src = JSON.parse(readFileSync(join('data/manual', f), 'utf8'));
  for (const c of Object.keys(src.equipos ?? {})) codes.add(c);
}
const pending = [...codes].sort().filter((c) => todos || !existsSync(join(DIR, `${c}.png`)));
console.log(`${codes.size} equipo(s) en data/manual/, ${pending.length} para bajar.`);
if (!pending.length) process.exit(0);

const client = createClient(process.env.API_FOOTBALL_KEY);
const body = await client.get('/teams', { country: 'Argentina' });
const { found, missing } = matchTeams(body.response ?? [], pending);

mkdirSync(DIR, { recursive: true });
let ok = 0;
for (const [code, t] of Object.entries(found)) {
  try {
    const url = new URL(t.logo);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('api-sports.io')) throw new Error(`URL inesperada ${t.logo}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    // Firma PNG: evita guardar una página de error con extensión .png.
    if (buf.length > MAX_BYTES || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error(`no es un PNG válido (${buf.length} bytes)`);
    }
    writeFileSync(join(DIR, `${code}.png`), buf);
    ok += 1;
    console.log(`  ✓ ${code} ← ${t.id} ${t.name}`);
  } catch (e) {
    missing.push({ code, reason: e.message, candidates: [] });
  }
}

console.log(`\n${ok} escudo(s) guardado(s) en ${DIR}/.`);
if (missing.length) {
  console.log(`\n${missing.length} sin escudo (se muestran sin imagen):`);
  for (const m of missing) {
    console.log(`  ✗ ${m.code}: ${m.reason}`);
    for (const c of m.candidates) console.log(`      candidato: ${c}`);
  }
  console.log('\nPara corregir: agregar el nombre o el id en scripts/lib/escudos.mjs y volver a correr.');
}
const { calls, remaining } = client.stats();
console.log(`Consultas a la API: ${calls}${remaining !== null ? ` · quedan hoy: ${remaining}` : ''}`);

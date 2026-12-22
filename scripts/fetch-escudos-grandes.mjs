// Baja de ESPN los escudos en 500×500 a fotos/escudos/grandes/{CODIGO}.png, para la portada del
// celular (los de fotos/escudos/ miden 150×150 y ahí se veían borrosos). Después se achican con
// scripts/optimizar-escudos.py. Sin clave.
//
// Uso:
//   npm run data:escudos-grandes               baja solo los que faltan
//   npm run data:escudos-grandes -- --todos    vuelve a bajar todos
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EQUIPOS_ESPN } from './providers/espn.mjs';

const DIR = 'fotos/escudos/grandes';
const MAX_BYTES = 500 * 1024;
const todos = process.argv.includes('--todos');

mkdirSync(DIR, { recursive: true });
let fallas = 0;
for (const [id, [codigo, nombre]] of Object.entries(EQUIPOS_ESPN)) {
  const destino = join(DIR, `${codigo}.png`);
  if (!todos && existsSync(destino)) continue;
  try {
    const res = await fetch(`https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    // Firma PNG: evita guardar una página de error con extensión .png.
    if (buf.length > MAX_BYTES || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error(`no es un PNG válido (${buf.length} bytes)`);
    }
    writeFileSync(destino, buf);
    console.log(`  ✓ ${codigo} ${nombre}: ${buf.readUInt32BE(16)}×${buf.readUInt32BE(20)}`);
  } catch (e) {
    fallas += 1;
    console.log(`  ✗ ${codigo} ${nombre}: ${e.message} (se usa el de fotos/escudos/)`);
  }
}
console.log(fallas ? `${fallas} sin bajar.` : 'Listo.');

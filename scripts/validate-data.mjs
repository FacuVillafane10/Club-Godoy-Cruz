// Valida los JSON de data/ contra el formato que espera la página principal.
// Uso: node scripts/validate-data.mjs [carpeta...]
//   sin carpetas: data/ y, si existen, data/nacional/ (la Primera Nacional), data/europa/*/, data/copas/*/ y data/planteles/.
// Sale con código 1 si encuentra errores.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { loadDir, validateData, validatePlantel } from './lib/validate.mjs';

const europa = existsSync('data/europa') ? readdirSync('data/europa', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `data/europa/${d.name}`).sort() : [];
const subdirs = (base) => (existsSync(base) ? readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `${base}/${d.name}`).sort() : []);
const dirs = process.argv.length > 2 ? process.argv.slice(2) : ['data', 'data/nacional', ...europa, ...subdirs('data/copas')].filter((d, i) => i === 0 || existsSync(d));

let fallas = 0;
for (const dir of dirs) {
  const { data, errors: readErrors } = loadDir(dir);
  const errors = [...readErrors, ...validateData(data)];
  if (errors.length) {
    fallas += 1;
    console.error(`✗ ${errors.length} error(es) en ${dir}/:`);
    for (const e of errors) console.error('  - ' + e);
  } else {
    console.log(`✓ ${dir}/ válido`);
  }
}
// Planteles (data/planteles/{club}.json).
if (process.argv.length === 2 && existsSync('data/planteles')) {
  const archivos = readdirSync('data/planteles');
  // Una foto que no está en el repo deja la tarjeta del jugador vacía.
  const fotos = new Set(existsSync('fotos/jugadores') ? readdirSync('fotos/jugadores').map((f) => `fotos/jugadores/${f}`) : []);
  const errors = archivos.flatMap((f) => validatePlantel(JSON.parse(readFileSync(`data/planteles/${f}`, 'utf8')), { fotos }).map((e) => `${f}: ${e}`));
  if (errors.length) {
    fallas += 1;
    console.error(`✗ ${errors.length} error(es) en data/planteles/:`);
    for (const e of errors) console.error('  - ' + e);
  } else {
    console.log(`✓ data/planteles/ válido (${archivos.length} clubes)`);
  }
}
if (fallas) process.exit(1);

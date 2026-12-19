// Valida los JSON de data/ contra el formato que espera la página principal.
// Uso: node scripts/validate-data.mjs [carpeta...]
//   sin carpetas: data/ y, si existen, data/nacional/ (la Primera Nacional), data/europa/*/ y data/copas/*/.
// Sale con código 1 si encuentra errores.

import { existsSync, readdirSync } from 'node:fs';
import { loadDir, validateData } from './lib/validate.mjs';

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
if (fallas) process.exit(1);

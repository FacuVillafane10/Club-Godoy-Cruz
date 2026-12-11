// Valida los JSON de data/ contra el formato que espera la página principal.
// Uso: node scripts/validate-data.mjs [carpeta...]
//   sin carpetas: data/ y, si existe, data/nacional/ (la Primera Nacional).
// Sale con código 1 si encuentra errores.

import { existsSync } from 'node:fs';
import { loadDir, validateData } from './lib/validate.mjs';

const dirs = process.argv.length > 2 ? process.argv.slice(2) : ['data', 'data/nacional'].filter((d, i) => i === 0 || existsSync(d));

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

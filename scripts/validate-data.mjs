// Valida los JSON de data/ contra el formato que espera la página principal.
// Uso: node scripts/validate-data.mjs [carpeta]   (por defecto: data)
// Sale con código 1 si encuentra errores.

import { loadDir, validateData } from './lib/validate.mjs';

const dir = process.argv[2] ?? 'data';
const { data, errors: readErrors } = loadDir(dir);
const errors = [...readErrors, ...validateData(data)];

if (errors.length) {
  console.error(`✗ ${errors.length} error(es) en ${dir}/:`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`✓ ${dir}/ válido`);

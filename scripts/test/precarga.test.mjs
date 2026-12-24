// Precarga de módulos (scripts/precarga-modulos.mjs): cada página lista todos los módulos que
// importan sus scripts, así el navegador los pide de una vez y no nivel por nivel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGINAS, actualizar, bloque } from '../precarga-modulos.mjs';

test('precarga: el bloque de cada página está al día (npm run precarga)', () => {
  for (const pagina of PAGINAS) {
    const html = readFileSync(pagina, 'utf8');
    assert.equal(actualizar(pagina, html), html, `${pagina}: correr npm run precarga`);
  }
});

test('precarga: sigue imports encadenados, export … from e import sin nombres, sin repetir', () => {
  const archivos = {
    '/r/JavaScript/a.js': "import { b } from './b.js';\nimport './c.js';\nconst u = new URL('../', import.meta.url);",
    '/r/JavaScript/b.js': "export { d } from './lib/d.js';",
    '/r/JavaScript/c.js': "import {\n  d,\n} from './lib/d.js';",
    '/r/JavaScript/lib/d.js': 'export const d = 1;',
  };
  const html = '<script type="module" src="../JavaScript/a.js"></script>';
  // La página está en /r/html/: las rutas quedan relativas a ella.
  const salida = bloque('html/x.html', html, (f) => archivos[f.replace(/^.*?\/JavaScript\//, '/r/JavaScript/')]);
  const hrefs = [...salida.matchAll(/href="([^"]+)"/g)].map(([, h]) => h);
  assert.deepEqual(hrefs, ['../JavaScript/b.js', '../JavaScript/c.js', '../JavaScript/lib/d.js']);
});

// VERSION de sw.js a partir del contenido de los archivos del sitio (la lista BASE) y del propio
// sw.js. El service worker sirve esos archivos siempre de la copia guardada: si cambian y la versión
// no, los visitantes se quedan con lo viejo.
//
// npm run sw             reescribe VERSION (correrlo al cambiar páginas, estilos, scripts o íconos)
// npm run sw -- --check  falla si no está al día (también lo controla npm test)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LINEA = /^const VERSION = '[^']*';$/m;

// Las rutas de una lista de sw.js (BASE o DATOS).
export function lista(sw, nombre) {
  const bloque = new RegExp(`^const ${nombre} = \\[\\n([\\s\\S]*?)^\\];$`, 'm').exec(sw);
  if (!bloque) throw new Error(`sw.js: falta la lista ${nombre}`);
  return [...bloque[1].matchAll(/^\s*'([^']+)',$/gm)].map(([, ruta]) => ruta);
}

export function actualizar(sw, leer = (ruta) => readFileSync(resolve(RAIZ, ruta))) {
  if (!LINEA.test(sw)) throw new Error('sw.js: falta la línea de VERSION');
  const hash = createHash('sha256').update(sw.replace(LINEA, ''));
  for (const ruta of lista(sw, 'BASE')) hash.update(`\0${ruta}\0`).update(leer(ruta === './' ? 'index.html' : ruta));
  return sw.replace(LINEA, `const VERSION = 'primera-${hash.digest('hex').slice(0, 12)}';`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const archivo = resolve(RAIZ, 'sw.js');
  const sw = readFileSync(archivo, 'utf8');
  const nuevo = actualizar(sw);
  if (nuevo !== sw) {
    if (process.argv.includes('--check')) {
      console.error('La versión de sw.js no está al día. Correr npm run sw.');
      process.exit(1);
    }
    writeFileSync(archivo, nuevo);
  }
}

// Precarga de módulos: en cada página que tiene el bloque de marcas, escribe un
// <link rel="modulepreload"> por cada módulo que importan sus scripts. Sin esto el navegador
// descubre los imports de a un nivel por vez (index.js → dom.js → …) y en un celular con red
// lenta cada nivel suma una vuelta entera antes de pedir los datos.
//
// npm run precarga           reescribe los bloques
// npm run precarga -- --check  falla si algún bloque no está al día (lo corre npm test)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PAGINAS = ['index.html', 'html/partidos.html'];
export const INICIO = '<!-- precarga de módulos (npm run precarga, no editar a mano) -->';
export const FIN = '<!-- fin precarga de módulos -->';

// import … from './x.js', export … from './x.js' e import './x.js' (los imports dinámicos no).
const IMPORTS = [/^\s*(?:import|export)\s[^;]*?\sfrom\s*['"](\.{1,2}\/[^'"]+)['"]/gm, /^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm];

// Módulos que importa `archivo` (absoluto), directa o indirectamente, sin él mismo.
export function dependencias(archivo, leer = (f) => readFileSync(f, 'utf8')) {
  const vistos = new Set();
  const visitar = (f) => {
    const codigo = leer(f);
    for (const [, ruta] of IMPORTS.flatMap((re) => [...codigo.matchAll(re)])) {
      const dep = resolve(dirname(f), ruta);
      if (!vistos.has(dep)) {
        vistos.add(dep);
        visitar(dep);
      }
    }
  };
  visitar(archivo);
  vistos.delete(archivo);
  return vistos;
}

// El bloque para una página: los módulos de todos sus <script type="module" src>, sin repetir y
// sin los que la página ya carga como script.
export function bloque(pagina, html, leer) {
  const dirPagina = dirname(resolve(RAIZ, pagina));
  const entradas = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(([, src]) => resolve(dirPagina, src));
  const modulos = new Set();
  for (const e of entradas) for (const d of dependencias(e, leer)) modulos.add(d);
  for (const e of entradas) modulos.delete(e);
  const lineas = [...modulos]
    .map((m) => relative(dirPagina, m).split('\\').join('/'))
    .map((r) => (r.startsWith('.') ? r : `./${r}`))
    .sort()
    .map((r) => `    <link rel="modulepreload" href="${posix.normalize(r).startsWith('.') ? r : `./${r}`}" />`);
  return [`    ${INICIO}`, ...lineas, `    ${FIN}`].join('\n');
}

export function actualizar(pagina, html, leer) {
  const desde = html.indexOf(`    ${INICIO}`);
  const hasta = html.indexOf(FIN);
  if (desde < 0 || hasta < 0) throw new Error(`${pagina}: falta el bloque de precarga de módulos`);
  return html.slice(0, desde) + bloque(pagina, html, leer) + html.slice(hasta + FIN.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const revisar = process.argv.includes('--check');
  const viejos = [];
  for (const pagina of PAGINAS) {
    const ruta = resolve(RAIZ, pagina);
    const html = readFileSync(ruta, 'utf8');
    const nuevo = actualizar(pagina, html);
    if (nuevo === html) continue;
    if (revisar) viejos.push(pagina);
    else writeFileSync(ruta, nuevo);
  }
  if (viejos.length) {
    console.error(`La precarga de módulos no está al día en: ${viejos.join(', ')}. Correr npm run precarga.`);
    process.exit(1);
  }
}

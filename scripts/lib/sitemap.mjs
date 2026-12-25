// sitemap.xml: las páginas que Google puede indexar. Las secciones (index.html y html/*.html que
// no tengan noindex) y la página de cada club (club/{id}/, con su próximo partido). Lo escribe
// scripts/build-compartir.mjs junto con las páginas de los clubes; robots.txt apunta acá.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const NOINDEX = /<meta\s+name="robots"\s+content="[^"]*noindex/i;

// Rutas de las secciones, relativas a la raíz del sitio ('' es el inicio).
export function secciones({ existe = existsSync, listar = readdirSync, leer = (r) => readFileSync(r, 'utf8') } = {}) {
  const html = existe('html') ? listar('html').filter((f) => f.endsWith('.html')).sort().map((f) => `html/${f}`) : [];
  return ['index.html', ...html]
    .filter((ruta) => existe(ruta) && !NOINDEX.test(leer(ruta)))
    .map((ruta) => (ruta === 'index.html' ? '' : ruta));
}

const escaparXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function sitemap(sitio, rutas) {
  const urls = rutas.map((r) => `  <url><loc>${escaparXml(`${sitio}/${r}`)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generado por scripts/build-compartir.mjs: no editar a mano. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

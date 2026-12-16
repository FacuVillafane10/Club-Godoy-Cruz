// Vista previa por club al compartir. WhatsApp y las redes no ejecutan JavaScript: leen las
// etiquetas Open Graph del HTML tal como llega. Por eso cada club tiene una página chica,
// club/{id}/index.html, con su título y su imagen (fotos/vista-previa/{id}.png: el dibujo de su
// camiseta con el escudo), que enseguida abre el sitio con ese club elegido (#equipo=, que lee
// JavaScript/lib/club.js). Los links de siempre, ?equipo={id}, llegan a esa página por una regla
// de Netlify en _redirects (generada acá, entre las marcas del bloque).
//
// Uso:
//   node scripts/build-compartir.mjs            genera páginas, imágenes y reglas (baja de ESPN
//                                               los escudos que no están en fotos/escudos/)
//   node scripts/build-compartir.mjs --sin-red  lo mismo sin bajar nada: los clubes sin escudo
//                                               propio quedan con la tarjeta sin escudo
//   node scripts/build-compartir.mjs --todos    vuelve a dibujar todas las imágenes
//   node scripts/build-compartir.mjs --check    no escribe: avisa lo desactualizado y falla si algo
//                                               está roto (CI)
//
// Las imágenes solo se dibujan si cambió algo del club (colores, patrón o escudo): la huella de
// cada una queda en fotos/vista-previa/indice.json. El workflow "Vista previa por club" lo corre
// solo al cambiar los clubes o los escudos en main.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CLUBES } from '../JavaScript/lib/clubes.js';
import { PARAMETRO } from '../JavaScript/lib/club.js';
import { escribirPng, leerPng } from './lib/png.mjs';
import { ALTO, ANCHO, tarjeta } from './lib/tarjeta-club.mjs';

// Cambiar si cambia el dibujo de la tarjeta: así se vuelven a dibujar todas.
const VERSION_TARJETA = 1;
const DIR_PAGINAS = 'club';
const DIR_IMAGENES = 'fotos/vista-previa';
const INDICE = `${DIR_IMAGENES}/indice.json`;
const REDIRECTS = '_redirects';
const INICIO = '# --- inicio: vista previa por club (scripts/build-compartir.mjs, no editar a mano) ---';
const FIN = '# --- fin: vista previa por club ---';
const SITIO_NOMBRE = 'Sitio de un hincha';

// Dirección del sitio: la de <link rel="canonical"> del inicio (un solo lugar para cambiarla).
export function sitioDe(html) {
  const m = html.match(/<link rel="canonical" href="(https:\/\/[^"]+)"/);
  if (!m) throw new Error('index.html no tiene <link rel="canonical">');
  return new URL(m[1]).origin;
}

const escaparHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ID_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Página chica del club: las etiquetas para la vista previa y la redirección al sitio.
export function paginaClub(id, club, { sitio, version }) {
  if (!ID_VALIDO.test(id)) throw new Error(`id de club inválido: ${id}`);
  const nombre = escaparHtml(club.nombre);
  const titulo = `${nombre} · ${SITIO_NOMBRE}`;
  const descripcion = `Próximo partido, campaña y goleadores de ${nombre}, con los colores del club. Sitio no oficial hecho por un hincha.`;
  const destino = `../../#${PARAMETRO}=${id}`;
  return `<!DOCTYPE html>
<!-- Generado por scripts/build-compartir.mjs: no editar a mano. -->
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${titulo}</title>
    <meta name="description" content="${descripcion}" />
    <meta name="robots" content="noindex" />
    <meta name="theme-color" content="${club.primario}" />
    <link rel="icon" href="../../fotos/icono-192.png" type="image/png" />

    <!-- Vista previa al compartir (WhatsApp, redes): las leen sin ejecutar JavaScript -->
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="es_AR" />
    <meta property="og:site_name" content="Primera · ${SITIO_NOMBRE}" />
    <meta property="og:title" content="${titulo}" />
    <meta property="og:description" content="${descripcion}" />
    <meta property="og:url" content="${sitio}/${DIR_PAGINAS}/${id}/" />
    <meta property="og:image" content="${sitio}/${DIR_IMAGENES}/${id}.png?v=${version}" />
    <meta property="og:image:width" content="${ANCHO}" />
    <meta property="og:image:height" content="${ALTO}" />
    <meta property="og:image:alt" content="Escudo de ${nombre} con los colores de su camiseta" />
    <meta name="twitter:card" content="summary_large_image" />

    <!-- Abre el sitio con el club elegido (lo lee JavaScript/lib/club.js) -->
    <meta http-equiv="refresh" content="0; url=${destino}" />
    <script>location.replace(${JSON.stringify(destino)})</script>
  </head>
  <body>
    <p><a href="${destino}">Ver el sitio con ${nombre}</a></p>
  </body>
</html>
`;
}

// Reglas de Netlify: los links ?equipo={id} (al inicio) van a la página del club. Con "!" porque
// la dirección existe (index.html). 302: si un día se saca, los navegadores no lo recuerdan.
export function reglas(ids) {
  return ids.flatMap((id) => ['/', '/index.html'].map((desde) =>
    `${desde.padEnd(12)}${`${PARAMETRO}=${id}`.padEnd(40)}/${DIR_PAGINAS}/${id}/  302!`));
}

// Reemplaza el bloque generado de _redirects y deja como están las reglas escritas a mano.
export function conBloque(texto, lineas) {
  const bloque = [INICIO, ...lineas, FIN].join('\n');
  const i = texto.indexOf(INICIO);
  const f = texto.indexOf(FIN);
  if (i >= 0 && f > i) return `${texto.slice(0, i)}${bloque}${texto.slice(f + FIN.length)}`;
  const resto = texto.trimEnd();
  return `${resto ? `${resto}\n\n` : ''}${bloque}\n`;
}

// De dónde sale el escudo: el propio (fotos/escudos/{codigo}.png) o el de ESPN que trae data/.
export function fuenteEscudo(club, logos, existe = existsSync) {
  const local = club.codigo && `fotos/escudos/${club.codigo}.png`;
  if (local && existe(local)) return { tipo: 'local', ruta: local };
  const url = logos.get(club.id);
  if (url && /^https:\/\//.test(url)) return { tipo: 'remoto', url };
  return { tipo: 'ninguno' };
}

// Huella de la imagen: si no cambia, la imagen no se vuelve a dibujar.
export function huella(club, escudo) {
  const datos = { v: VERSION_TARJETA, primario: club.primario, camiseta: club.camiseta, patron: club.patron, escudo };
  return createHash('sha1').update(JSON.stringify(datos)).digest('hex').slice(0, 12);
}

// Escudos de ESPN de data/ (los clubes sin escudo propio), por id.
function logosDeLosDatos() {
  const logos = new Map();
  for (const ruta of ['data/standings.json', 'data/nacional/standings.json']) {
    if (!existsSync(ruta)) continue;
    const s = JSON.parse(readFileSync(ruta, 'utf8'));
    for (const t of s.tables ?? []) for (const r of t.rows ?? []) if (r.team?.id && r.team.logo) logos.set(r.team.id, r.team.logo);
  }
  return logos;
}

async function bajar(url) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return Buffer.from(await resp.arrayBuffer());
}

const sha1 = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 12);

// Lo que el escudo aporta a la huella: el contenido del archivo propio o la dirección de ESPN.
function claveEscudo(fuente) {
  if (fuente.tipo === 'local') return `local:${sha1(readFileSync(fuente.ruta))}`;
  if (fuente.tipo === 'remoto') return `espn:${fuente.url}`;
  return 'ninguno';
}

const archivoPagina = (id) => `${DIR_PAGINAS}/${id}/index.html`;
const archivoImagen = (id) => `${DIR_IMAGENES}/${id}.png`;

// Lo que tiene que haber en disco: páginas, reglas y la huella esperada de cada imagen.
function plan() {
  const sitio = sitioDe(readFileSync('index.html', 'utf8'));
  const logos = logosDeLosDatos();
  const clubes = Object.entries(CLUBES).map(([id, c]) => {
    if (!ID_VALIDO.test(id)) throw new Error(`id de club inválido en clubes.js: ${id}`);
    const fuente = fuenteEscudo({ ...c, id }, logos);
    return { id, club: c, fuente, huella: huella(c, claveEscudo(fuente)), sinEscudo: huella(c, 'ninguno') };
  });
  return { sitio, clubes };
}

const leerIndice = () => (existsSync(INDICE) ? JSON.parse(readFileSync(INDICE, 'utf8')) : {});
const textoIndice = (indice) => `${JSON.stringify(Object.fromEntries(Object.entries(indice).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;

// Carpetas de club/ y PNG de fotos/vista-previa/ que ya no corresponden a ningún club.
function sobrantes(ids) {
  const quedan = new Set(ids);
  const dirs = existsSync(DIR_PAGINAS) ? readdirSync(DIR_PAGINAS).filter((d) => !quedan.has(d)).map((d) => `${DIR_PAGINAS}/${d}`) : [];
  const imgs = existsSync(DIR_IMAGENES)
    ? readdirSync(DIR_IMAGENES).filter((f) => f.endsWith('.png') && !quedan.has(f.slice(0, -4))).map((f) => `${DIR_IMAGENES}/${f}`) : [];
  return [...dirs, ...imgs];
}

// Diferencias entre el disco y lo esperado (para --check y los tests).
// - errores: algo que hoy no anda, por ejemplo una regla de _redirects que lleva a una página que
//   no existe (un link ?equipo= daría 404) o una página sin su imagen.
// - desactualizados: algo que el workflow arregla solo al llegar a main (por ejemplo, se cambió un
//   color en clubes.js desde la web de GitHub, sin correr el generador).
// - pendientes: clubes con escudo de ESPN que todavía tienen la tarjeta sin escudo (la baja el workflow).
export function revisar() {
  const { sitio, clubes } = plan();
  const indice = leerIndice();
  const errores = [];
  const desactualizados = [];
  const pendientes = [];
  for (const { id, club, fuente, huella: h, sinEscudo } of clubes) {
    const guardada = indice[id];
    const pagina = archivoPagina(id);
    if (!existsSync(pagina)) desactualizados.push(`falta la página de ${id}`);
    else if (!existsSync(archivoImagen(id))) errores.push(`${pagina} no tiene su imagen (${archivoImagen(id)})`);
    if (!existsSync(archivoImagen(id)) || !guardada) desactualizados.push(`falta la imagen de ${id}`);
    else if (guardada !== h) {
      if (fuente.tipo === 'remoto' && guardada === sinEscudo) pendientes.push(id);
      else desactualizados.push(`la imagen de ${id} no está al día`);
    }
    if (existsSync(pagina) && readFileSync(pagina, 'utf8') !== paginaClub(id, club, { sitio, version: guardada ?? h })) {
      desactualizados.push(`la página de ${id} no está al día`);
    }
  }
  const red = existsSync(REDIRECTS) ? readFileSync(REDIRECTS, 'utf8') : '';
  if (conBloque(red, reglas(clubes.map((c) => c.id))) !== red) desactualizados.push(`${REDIRECTS} no está al día`);
  for (const destino of red.matchAll(/\s(\/club\/[^/\s]+\/)\s/g)) {
    if (!existsSync(`${destino[1].slice(1)}index.html`)) errores.push(`${REDIRECTS} lleva a ${destino[1]}, que no existe`);
  }
  for (const s of sobrantes(clubes.map((c) => c.id))) desactualizados.push(`sobra ${s}`);
  const extra = Object.keys(indice).filter((id) => !CLUBES[id]);
  if (extra.length) desactualizados.push(`${INDICE} tiene clubes que ya no están: ${extra.join(', ')}`);
  return { errores, desactualizados, pendientes };
}

async function generar({ sinRed, todos }) {
  const { sitio, clubes } = plan();
  const indice = leerIndice();
  mkdirSync(DIR_IMAGENES, { recursive: true });
  let dibujadas = 0;
  const avisos = [];
  for (const { id, club, fuente, huella: h, sinEscudo } of clubes) {
    const quiere = fuente.tipo === 'remoto' && sinRed ? sinEscudo : h;
    if (!todos && indice[id] === quiere && existsSync(archivoImagen(id))) continue;
    let escudo = null;
    let hecha = sinEscudo;
    try {
      if (fuente.tipo === 'local') escudo = leerPng(readFileSync(fuente.ruta));
      else if (fuente.tipo === 'remoto' && !sinRed) escudo = leerPng(await bajar(fuente.url));
      if (escudo) hecha = h;
    } catch (e) {
      avisos.push(`${id}: no se pudo usar el escudo (${e.message}); queda sin escudo`);
    }
    if (!todos && indice[id] === hecha && existsSync(archivoImagen(id))) continue;
    writeFileSync(archivoImagen(id), escribirPng(tarjeta(club, escudo)));
    indice[id] = hecha;
    dibujadas += 1;
  }
  for (const id of Object.keys(indice)) if (!CLUBES[id]) delete indice[id];
  writeFileSync(INDICE, textoIndice(indice));

  for (const { id, club } of clubes) {
    mkdirSync(`${DIR_PAGINAS}/${id}`, { recursive: true });
    writeFileSync(archivoPagina(id), paginaClub(id, club, { sitio, version: indice[id] }));
  }
  const red = existsSync(REDIRECTS) ? readFileSync(REDIRECTS, 'utf8') : '';
  writeFileSync(REDIRECTS, conBloque(red, reglas(clubes.map((c) => c.id))));
  for (const s of sobrantes(clubes.map((c) => c.id))) rmSync(s, { recursive: true, force: true });

  console.log(`${clubes.length} clubes: ${dibujadas} imagen(es) dibujada(s), páginas y ${REDIRECTS} al día.`);
  for (const a of avisos) console.log(`::warning::${a}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--check')) {
    const { errores, desactualizados, pendientes } = revisar();
    if (pendientes.length) console.log(`Sin escudo hasta que corra el workflow en main: ${pendientes.join(', ')}`);
    for (const d of desactualizados) console.log(`::warning::Vista previa por club: ${d} (lo arregla el workflow al llegar a main, o node scripts/build-compartir.mjs)`);
    if (errores.length) {
      console.error(`Vista previa por club rota:\n- ${errores.join('\n- ')}`);
      process.exit(1);
    }
    if (!desactualizados.length) console.log('Vista previa por club: al día.');
  } else {
    await generar({ sinRed: args.has('--sin-red'), todos: args.has('--todos') });
  }
}

// Clubes de las tablas de data/ que no tienen colores en JavaScript/lib/clubes.js.
//
// Las tablas cambian solas con cada temporada (ascensos y descensos) y las publica el bot de la
// corrida de datos, que no corre los tests. Un club sin tema no rompe el sitio (usa el tema neutro y
// el escudo de ESPN), así que esto no es un test: lo corre el workflow "Datos desde ESPN" después de
// publicar y, si falta alguno, abre (o actualiza) un issue con la línea para sumar a clubes.js.
//
// Uso:
//   node scripts/clubes-sin-tema.mjs                       lista los que faltan
//   node scripts/clubes-sin-tema.mjs --informe archivo.md  además escribe el texto del issue
// Sale con 0 si todos tienen tema, 3 si falta alguno y 1 si no puede leer los datos.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CLUBES } from '../JavaScript/lib/clubes.js';

export const TABLAS = [
  { liga: 'primera', ruta: 'data/standings.json' },
  { liga: 'nacional', ruta: 'data/nacional/standings.json' },
];

// [{ id, nombre, liga }] de los equipos de las tablas que no están en clubes, sin repetidos.
export function clubesSinTema(tablas, clubes = CLUBES) {
  const vistos = new Set();
  const faltan = [];
  for (const { liga, standings } of tablas) {
    for (const t of standings?.tables ?? []) {
      for (const r of t.rows ?? []) {
        const id = r.team?.id;
        if (!id || clubes[id] || vistos.has(id)) continue;
        vistos.add(id);
        faltan.push({ id, nombre: r.team.name ?? id, liga });
      }
    }
  }
  return faltan;
}

// Línea lista para pegar en clubes.js, con el tema neutro (los colores se ajustan a mano).
export const lineaClub = ({ id, nombre, liga }) => {
  const texto = (v) => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const ligaTexto = liga === 'primera' ? '' : `, liga: ${texto(liga)}`;
  return `  ${texto(id)}: { nombre: ${texto(nombre)}, codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones'${ligaTexto} },`;
};

export function informe(faltan) {
  return [
    'La corrida de datos encontró clubes en las tablas que no tienen colores en `JavaScript/lib/clubes.js`.',
    'Mientras tanto el sitio los muestra con el tema neutro y el escudo de ESPN.',
    '',
    ...faltan.map((c) => `- ${c.nombre} (\`${c.id}\`, ${c.liga === 'primera' ? 'Primera' : 'Primera Nacional'})`),
    '',
    'Líneas para sumar a `CLUBES` (en orden alfabético), con el color de la camiseta de cada uno:',
    '',
    '```js',
    ...faltan.map(lineaClub),
    '```',
    '',
    'Si un club dejó de jugar las dos ligas, su `liga` pasa a `\'otra\'` (queda para los links viejos).',
    'Este issue se cierra solo cuando todos los clubes de las tablas tienen tema.',
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--informe');
  const archivo = i >= 0 ? args[i + 1] : null;
  let tablas;
  try {
    tablas = TABLAS.filter((t) => existsSync(t.ruta)).map((t) => ({ ...t, standings: JSON.parse(readFileSync(t.ruta, 'utf8')) }));
  } catch (e) {
    console.error(`No se pudieron leer las tablas: ${e.message}`);
    process.exit(1);
  }
  const faltan = clubesSinTema(tablas);
  if (!faltan.length) {
    console.log('Todos los clubes de las tablas tienen tema en clubes.js.');
    process.exit(0);
  }
  for (const c of faltan) console.log(`::warning::${c.nombre} (${c.id}) no tiene tema en JavaScript/lib/clubes.js: usa el neutro`);
  if (archivo) writeFileSync(archivo, informe(faltan));
  process.exit(3);
}

// Archivo de temporadas terminadas desde ESPN → data/archivo/{liga}-{año}.json e index.json (los usa
// html/temporadas.html).
//
// Uso:
//   node scripts/archivar-temporadas.mjs                archiva la última temporada terminada que falte
//   node scripts/archivar-temporadas.mjs primera 2025   (re)genera una
//
// Un año se archiva una sola vez, cuando ESPN ya tiene la tabla del siguiente (de ahí salen los ascensos y
// descensos). Las tablas se calculan con los partidos y tienen que dar igual que las de ESPN: si no, no se
// escribe nada. Sin parámetros, un error es solo un aviso y se vuelve a intentar en la próxima corrida.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { armarTemporada, resumenTemporada } from './lib/archivo.mjs';
import { createClient, makeTeamMapper } from './providers/espn.mjs';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const STANDINGS = 'https://site.api.espn.com/apis/v2/sports/soccer';
const SALIDA = 'data/archivo';
const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

// Hasta 2024 la Primera jugaba también la Copa de la Liga, que en ESPN es otra competencia.
const LIGAS = {
  primera: { dir: 'data', nombre: 'Liga Profesional', competencias: (anio) => (anio <= 2024 ? ['arg.1', 'arg.copa_lpf'] : ['arg.1']) },
  nacional: { dir: 'data/nacional', nombre: 'Primera Nacional', competencias: () => ['arg.2'] },
};

const leer = (archivo) => (existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : null);

async function descargar(client, competencia, anio) {
  const [tabla, ...meses] = await Promise.all([
    client.get(`${STANDINGS}/${competencia}/standings?season=${anio}`),
    ...MESES.map((m) => client.get(`${SITE}/${competencia}/scoreboard?dates=${anio}${m}&limit=500`)),
  ]);
  const eventos = new Map(meses.flatMap((b) => b?.events ?? []).filter((e) => e.season?.year === anio).map((e) => [e.id, e]));
  return { competencia, tabla, eventos: [...eventos.values()] };
}

async function archivar(client, clave, anio) {
  const siguientes = await Promise.all(['arg.1', 'arg.2'].map((l) => client.get(`${STANDINGS}/${l}/standings?season=${anio + 1}`)));
  if (siguientes.some((s) => s?.season?.year !== anio + 1)) throw new Error(`ESPN todavía no tiene las tablas de ${anio + 1}`);
  const competencias = await Promise.all(LIGAS[clave].competencias(anio).map((c) => descargar(client, c, anio)));
  const escudos = existsSync('fotos/escudos') ? readdirSync('fotos/escudos') : [];
  const logos = new Set(escudos.filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
  const temporada = armarTemporada({
    liga: clave, nombre: LIGAS[clave].nombre, anio, competencias, siguientes: { primera: siguientes[0], nacional: siguientes[1] }, mapTeam: makeTeamMapper(logos),
  });
  mkdirSync(SALIDA, { recursive: true });
  // Un renglón por partido: el archivo ocupa poco y un cambio se lee bien en el diff.
  const { partidos, ...resto } = temporada;
  writeFileSync(join(SALIDA, `${clave}-${anio}.json`), `${JSON.stringify(resto).slice(0, -1)},"partidos":[\n${partidos.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
  console.log(`✓ ${clave} ${anio}: ${partidos.length} partidos.`);
}

function escribirIndice() {
  const temporadas = readdirSync(SALIDA).filter((f) => /^[a-z]+-\d{4}\.json$/.test(f))
    .map((f) => resumenTemporada(leer(join(SALIDA, f))))
    .sort((a, b) => b.anio - a.anio || Object.keys(LIGAS).indexOf(a.liga) - Object.keys(LIGAS).indexOf(b.liga));
  writeFileSync(join(SALIDA, 'index.json'), `${JSON.stringify({ schemaVersion: 1, temporadas }, null, 1)}\n`);
}

export async function main({ args = process.argv.slice(2), client = createClient({ log: () => {} }) } = {}) {
  if (args.length) {
    const [clave, anio] = args;
    if (!LIGAS[clave] || !/^\d{4}$/.test(anio ?? '')) throw new Error('Uso: node scripts/archivar-temporadas.mjs [primera|nacional año]');
    await archivar(client, clave, Number(anio));
    escribirIndice();
    return;
  }
  for (const [clave, { dir }] of Object.entries(LIGAS)) {
    const terminada = (leer(join(dir, 'meta.json'))?.season ?? 0) - 1;
    if (terminada < 2023 || existsSync(join(SALIDA, `${clave}-${terminada}.json`))) continue;
    try {
      await archivar(client, clave, terminada);
      escribirIndice();
    } catch (e) {
      console.log(`::warning title=Archivo de temporadas::${clave} ${terminada}: ${e.message}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

// Planteles de Primera y de la Primera Nacional desde Promiedos → data/planteles/{club}.json (los usa
// html/jugadores.html).
//
// Uso:
//   node scripts/fetch-plantel.mjs            descarga y escribe los que cambiaron
//   node scripts/fetch-plantel.mjs --dry-run  descarga y valida, pero no escribe
//   --informe ARCHIVO                         además deja en ARCHIVO los planteles que no pasaron la
//                                             validación (ver lib/informe-datos.mjs; lo usa el workflow)
//
// Lo que falle (una liga, un club, una página distinta) deja lo ya publicado y se avisa en Actions; la
// corrida no falla. Con --dry-run (prueba de los PR) sí falla si no salen al menos la mitad de los clubes.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { makeTeamMapper } from './providers/espn.mjs';
import { createClient, normalizarPlantel, paginasDeClubes } from './providers/promiedos.mjs';
import { validatePlantel } from './lib/validate.mjs';
import { archivoDeInforme, crearInforme } from './lib/informe-datos.mjs';

const FOTOS = 'fotos/jugadores';
// Las fotos de fotos/jugadores/ son de este club: en otro, un mismo apellido sería otra persona.
const CLUB_CON_FOTOS = 'godoy-cruz';
const A_LA_VEZ = 4;

// Igual si solo cambió la hora de actualización.
const sinFecha = (p) => JSON.stringify({ ...p, actualizado: null });
const leer = (archivo) => (existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : null);

// Equipos de la tabla publicada de una liga: id → equipo.
const equiposPublicados = (dir) => new Map((leer(join(dir, 'standings.json'))?.tables ?? []).flatMap((t) => t.rows.map((r) => [r.team.id, r.team])));

export async function main({
  dryRun = process.argv.includes('--dry-run'), client = createClient({ log: () => {} }), now = new Date(),
  ligas = DATA_CONFIG.ligas.filter((l) => l.promiedos), salida = 'data/planteles', equiposDe = equiposPublicados,
  archivoInforme = archivoDeInforme(process.argv),
} = {}) {
  const avisos = [];
  const informe = crearInforme();
  const clubes = new Map(); // id del sitio → { equipo, path }
  for (const liga of ligas) {
    try {
      const { paginas, faltan } = paginasDeClubes(await client.page(liga.promiedos), makeTeamMapper(), equiposDe(liga.dir));
      for (const [id, p] of paginas) clubes.set(id, p);
      if (faltan.length) avisos.push(`${liga.clave}: sin página para ${faltan.join(', ')}`);
    } catch (e) {
      avisos.push(`${liga.clave}: ${e.message}`);
      informe.marcarIncompleto();
    }
  }

  const fotos = existsSync(FOTOS) ? readdirSync(FOTOS) : [];
  let bien = 0;
  let cambios = 0;
  const cola = [...clubes];
  async function trabajar() {
    for (let club = cola.shift(); club; club = cola.shift()) {
      const [id, { equipo, path }] = club;
      try {
        const props = await client.props(path);
        const plantel = { ...normalizarPlantel(props, { fotos: id === CLUB_CON_FOTOS ? fotos : [] }), equipo: equipo.name, fuente: 'promiedos', actualizado: now.toISOString() };
        const errors = validatePlantel(plantel, { now });
        if (errors.length) {
          informe.rechazar(`${salida}/${id}.json`, errors);
          throw new Error(errors.slice(0, 3).join('; '));
        }
        const archivo = join(salida, `${id}.json`);
        const anterior = leer(archivo);
        // Promiedos contesta por momentos a medias: un plantel que se achica a menos de la mitad no se publica.
        if (anterior && plantel.jugadores.length < anterior.jugadores.length / 2) {
          throw new Error(`trae ${plantel.jugadores.length} jugadores y había ${anterior.jugadores.length}`);
        }
        bien += 1;
        if (dryRun || (anterior && sinFecha(anterior) === sinFecha(plantel))) continue;
        mkdirSync(salida, { recursive: true });
        writeFileSync(archivo, `${JSON.stringify(plantel, null, 1)}\n`);
        cambios += 1;
      } catch (e) {
        avisos.push(`${id}: ${e.message}`);
        if (!informe.rechazos.some((r) => r.origen === `${salida}/${id}.json`)) informe.marcarIncompleto();
      }
    }
  }
  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajar));

  console.log(`Planteles: ${bien} de ${clubes.size} clubes${dryRun ? ' (--dry-run: no se escribe)' : `, ${cambios} con cambios`}.`);
  if (avisos.length) console.log(`::warning title=Planteles de Promiedos::${avisos.join(' | ')}. Queda lo ya publicado.`);
  if (dryRun && (!bien || bien < clubes.size / 2)) process.exitCode = 1;
  const estado = archivoInforme ? informe.escribir(archivoInforme, { ahora: now }) : null;
  return { bien, cambios, avisos, estado };
}

// Solo corre al ejecutarlo directamente, no al importarlo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

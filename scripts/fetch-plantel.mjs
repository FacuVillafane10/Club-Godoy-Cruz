// Plantel del Tomba desde Promiedos → data/plantel.json (lo usa html/jugadores.html).
//
// Uso:
//   node scripts/fetch-plantel.mjs            descarga y escribe data/plantel.json (solo si cambió)
//   node scripts/fetch-plantel.mjs --dry-run  descarga y valida, pero no escribe
//
// Si Promiedos falla o cambió la página, queda el plantel ya publicado y se muestra un aviso
// en Actions (la corrida no falla). Con --dry-run (prueba de los PR) el error sí la hace fallar.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { createClient, normalizarPlantel } from './providers/promiedos.mjs';
import { validatePlantel } from './lib/validate.mjs';

const ARCHIVO = 'data/plantel.json';
const FOTOS = 'fotos/jugadores';

// Igual si solo cambió la hora de actualización.
const sinFecha = (p) => JSON.stringify({ ...p, actualizado: null });

export async function main({ dryRun = process.argv.includes('--dry-run'), client = createClient(), now = new Date() } = {}) {
  try {
    const props = await client.props(DATA_CONFIG.promiedos.equipo);
    const fotos = existsSync(FOTOS) ? readdirSync(FOTOS) : [];
    const plantel = { ...normalizarPlantel(props, { fotos }), fuente: 'promiedos', actualizado: now.toISOString() };
    const errors = validatePlantel(plantel);
    if (errors.length) throw new Error(`el plantel no pasa la validación: ${errors.slice(0, 5).join('; ')}`);

    const conFoto = plantel.jugadores.filter((j) => j.foto).map((j) => j.nombre);
    console.log(`Plantel: ${plantel.jugadores.length} jugadores, ${plantel.cuerpoTecnico.length} del cuerpo técnico. Con foto: ${conFoto.join(', ') || 'ninguno'}.`);
    if (dryRun) {
      console.log('--dry-run: no se escribe data/plantel.json.');
      return;
    }
    const anterior = existsSync(ARCHIVO) ? JSON.parse(readFileSync(ARCHIVO, 'utf8')) : null;
    if (anterior && sinFecha(anterior) === sinFecha(plantel)) {
      console.log('Sin cambios respecto de data/plantel.json.');
      return;
    }
    writeFileSync(ARCHIVO, JSON.stringify(plantel, null, 2) + '\n');
    console.log(`✓ ${ARCHIVO} actualizado.`);
  } catch (e) {
    if (dryRun) {
      console.error(`✗ ${e.message}`);
      process.exitCode = 1;
      return;
    }
    console.log(`::warning title=Plantel de Promiedos::${e.message}. Queda el plantel ya publicado.`);
  }
}

// Solo corre al ejecutarlo directamente, no al importarlo.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

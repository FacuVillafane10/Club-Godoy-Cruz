// data/agenda.json: los partidos que faltan de las ligas argentinas y las copas, en chico. Lo lee cada 15
// minutos la función que manda los avisos (netlify/functions/enviar-avisos.mjs): los fixtures completos
// pesan más de 500 KB. Sale solo de data/, sin la hora de la corrida: no cambia si no cambió un partido.
//
//   node scripts/build-agenda.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_CONFIG } from './config.mjs';
import { horaAConfirmar } from '../JavaScript/lib/ics.js';

const leer = (archivo) => (existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : null);

// torneos: [{ clave, nombre, partidos }]. Cada partido: [id, fecha, local, visitante, torneo, 1 si es del prode].
export function armarAgenda(torneos) {
  const equipos = {};
  const partidos = [];
  for (const { clave, nombre, partidos: lista } of torneos) {
    for (const m of lista) {
      if (m.status !== 'programado' || horaAConfirmar(m.date) || !m.home?.id || !m.away?.id) continue;
      equipos[m.home.id] = m.home.name;
      equipos[m.away.id] = m.away.name;
      // Los provisorios cambian de id cuando los carga ESPN: el prode no los ofrece.
      partidos.push([m.id, m.date, m.home.id, m.away.id, [nombre, m.round].filter(Boolean).join(' · '), clave === 'primera' && !m.provisional ? 1 : 0]);
    }
  }
  partidos.sort((a, b) => a[1].localeCompare(b[1]) || String(a[0]).localeCompare(String(b[0])));
  return { schemaVersion: 1, equipos: Object.fromEntries(Object.entries(equipos).sort(([a], [b]) => a.localeCompare(b))), partidos };
}

export function main() {
  const torneos = [...DATA_CONFIG.ligas.filter((l) => l.promiedos), ...DATA_CONFIG.copas].map(({ clave, dir }) => ({
    clave,
    nombre: leer(join(dir, 'meta.json'))?.competition?.name ?? '',
    partidos: leer(join(dir, 'fixtures.json'))?.league?.matches ?? [],
  }));
  const agenda = armarAgenda(torneos);
  const { partidos, ...resto } = agenda;
  writeFileSync('data/agenda.json', `${JSON.stringify(resto).slice(0, -1)},"partidos":[${partidos.length ? `\n${partidos.map((p) => JSON.stringify(p)).join(',\n')}\n` : ''}]}\n`);
  console.log(`Agenda: ${partidos.length} partidos con hora confirmada.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

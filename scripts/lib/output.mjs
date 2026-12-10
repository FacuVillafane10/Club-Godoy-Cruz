// Funciones compartidas por los generadores de data/ (carga manual y API).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILES } from './validate.mjs';

export function seasonStatus(matches) {
  if (matches.some((m) => m.status === 'en-juego')) return 'en-curso';
  const played = matches.filter((m) => m.status === 'finalizado').length;
  if (played === 0) return 'pretemporada';
  const pending = matches.filter((m) => m.status === 'programado' || m.status === 'postergado').length;
  return pending === 0 ? 'finalizado' : 'en-curso';
}

// Ranking "de competición": quienes empatan en goles comparten el puesto (1, 2, 2, 4).
export function withRanks(list) {
  let rank = 0;
  return list.map((s, i) => {
    if (i === 0 || list[i - 1].goals !== s.goals) rank = i + 1;
    return { rank, ...s };
  });
}

export function readData(dir) {
  const out = {};
  for (const name of FILES) {
    try { out[name] = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')); } catch { out[name] = null; }
  }
  return out;
}

// Compara ignorando meta.updatedAt, para no generar un commit cuando no cambió nada.
export function sameData(a, b) {
  const strip = (d) => ({ ...d, meta: d.meta ? { ...d.meta, updatedAt: null } : null });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

export function writeData(dir, data) {
  mkdirSync(dir, { recursive: true });
  for (const name of FILES) writeFileSync(join(dir, `${name}.json`), JSON.stringify(data[name], null, 2) + '\n');
}

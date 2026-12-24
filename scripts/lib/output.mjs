// Funciones compartidas por los generadores de data/ (carga manual y API).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILES } from './validate.mjs';
import { calendario } from '../../JavaScript/lib/ics.js';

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

// Calendarios por club (para suscribirse desde el celular): data/calendarios/{id}.ics con
// los partidos de la temporada de cada equipo. Salen de los partidos de la liga y, con la
// carga manual, de los partidos del equipo propio. Se borran los de equipos que ya no están.
export const ICS_DIR = 'calendarios';
// data/partidos.ics era el calendario del Tomba cuando el sitio era solo de Godoy Cruz: se
// sigue generando igual para quien ya estaba suscripto.
export const ICS_HEREDADO = { archivo: 'partidos.ics', club: 'godoy-cruz' };

// solo (Set de ids): si se pasa, los demás equipos no tienen calendario (los rivales de copa).
export function partidosPorClub(data, solo = null) {
  const clubes = new Map();
  const sumar = (team, m) => {
    if (!team?.id || (solo && !solo.has(team.id))) return;
    if (!clubes.has(team.id)) clubes.set(team.id, { nombre: team.name, partidos: new Map() });
    clubes.get(team.id).partidos.set(m.id, m);
  };
  for (const m of [...(data.fixtures?.league?.matches ?? []), ...(data.fixtures?.matches ?? [])]) {
    sumar(m.home, m);
    sumar(m.away, m);
  }
  return new Map([...clubes].map(([id, c]) => [id, { nombre: c.nombre, partidos: [...c.partidos.values()] }]));
}

const escribirSiCambia = (file, txt) => {
  if (existsSync(file) && readFileSync(file, 'utf8') === txt) return false;
  writeFileSync(file, txt);
  return true;
};

export function writeIcs(dir, data, log = console.log, { clubes: solo = null } = {}) {
  const carpeta = join(dir, ICS_DIR);
  mkdirSync(carpeta, { recursive: true });
  const competencia = data.meta?.competition?.name ?? '';
  const clubes = partidosPorClub(data, solo);
  let cambios = 0;
  for (const [id, { nombre, partidos }] of clubes) {
    const ics = calendario(partidos, { nombre: `${nombre} - Partidos`, competencia });
    if (escribirSiCambia(join(carpeta, `${id}.ics`), ics)) cambios += 1;
  }
  for (const f of readdirSync(carpeta)) {
    if (f.endsWith('.ics') && !clubes.has(f.slice(0, -4))) {
      rmSync(join(carpeta, f));
      log(`✓ ${ICS_DIR}/${f} eliminado (el equipo no está en la temporada).`);
    }
  }
  if (cambios) log(`✓ ${cambios} calendario(s) actualizados en ${carpeta}/ (${clubes.size} clubes).`);

  const heredado = join(dir, ICS_HEREDADO.archivo);
  const tomba = clubes.get(ICS_HEREDADO.club);
  if (tomba) {
    escribirSiCambia(heredado, calendario(tomba.partidos, { nombre: `${tomba.nombre} - Partidos`, competencia }));
  } else if (existsSync(heredado)) {
    rmSync(heredado);
    log(`✓ ${heredado} eliminado (sin partidos de ${ICS_HEREDADO.club}).`);
  }
}

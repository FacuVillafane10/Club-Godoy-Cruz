// "Todas": la pestaña con la que abre la página de Partidos. Junta los partidos de todas las
// ligas, por día, cada liga con su nombre y su logo; para ver una sola se elige su grupo y su liga
// (o el botón "Ver solo…" de cada liga). Sin DOM: se prueba con node --test.

import { agruparPorRonda } from './partidos-dia.js';

// Clave de la pestaña en la dirección (#todas), como #tomba o #primera.
export const TODAS = 'todas';

// Los datos de una liga que necesita su encabezado en "Todas".
const datosLiga = (l) => ({ clave: l.clave, nombre: l.nombre, sigla: l.sigla ?? null, escudo: l.escudo ?? null });

// Los partidos de varias ligas en una sola lista; cada uno lleva su liga ({ clave, nombre, sigla,
// escudo }) para poder agruparlos después. `partidosDe(liga)` devuelve los partidos de una liga.
export function partidosDeLigas(ligas, partidosDe) {
  return ligas.flatMap((l) => {
    const liga = datosLiga(l);
    return (partidosDe(l) ?? []).map((m) => ({ ...m, liga }));
  });
}

// Partidos de un día de varias ligas: un bloque por liga, en el orden de la configuración
// (`orden`: sus claves), y dentro de cada liga los partidos por ronda ("Fecha 17") y por horario.
// Una liga que no está en `orden` va al final.
export function agruparPorLiga(partidos, orden = []) {
  const porLiga = new Map();
  for (const m of [...partidos].sort((a, b) => new Date(a.date) - new Date(b.date))) {
    const clave = m.liga?.clave ?? '';
    if (!porLiga.has(clave)) porLiga.set(clave, { liga: m.liga ?? null, partidos: [] });
    porLiga.get(clave).partidos.push(m);
  }
  const lugar = (clave) => {
    const i = orden.indexOf(clave);
    return i < 0 ? orden.length : i;
  };
  return [...porLiga.entries()]
    .sort(([a], [b]) => lugar(a) - lugar(b))
    .map(([, { liga, partidos: ps }]) => ({ liga, rondas: agruparPorRonda(ps) }));
}

// Correcciones de goles mal asignados por las fuentes (config.mjs → ligas[].correcciones).
//
// Cada corrida vuelve a bajar los datos, así que un arreglo a mano en data/ se pisaría: la
// corrección se aplica acá, después de bajar. Cada una dice qué gol es (partido de ESPN y
// minuto), a quién se lo dieron y a quién corresponde, y cuántos goles tienen los dos en
// Promiedos *con* el error. Si Promiedos cambia esos números (lo corrigió, o sumó otros goles),
// esa parte no se aplica y la corrida avisa para revisarla: nunca se resta dos veces.
//
// {
//   partido: '401843625', minuto: "86'",          // id del partido en ESPN y minuto del gol
//   de: { espn: 'M. Pino', promiedos: 'Martín Pino', goles: 21 },     // a quién se lo dieron
//   a: { espn: 'V. Poggi', promiedos: 'Vicente Poggi', goles: 7 },    // a quién corresponde
//   motivo: '…',
// }

import { withRanks } from './output.mjs';

const nombre = (c) => `${c.de.promiedos} → ${c.a.promiedos} (partido ${c.partido}, ${c.minuto})`;

// Goles de los partidos de ESPN. Modifica los partidos recibidos (las dos listas, la del Tomba
// y la de la liga, pueden tener el mismo partido). Devuelve los avisos.
export function corregirPartidos(matches, correcciones = []) {
  const avisos = [];
  for (const c of correcciones) {
    const partidos = matches.filter((m) => m.id === c.partido);
    if (!partidos.length) continue; // partido fuera de lo bajado (otra temporada)
    let encontrado = false;
    for (const m of partidos) {
      for (const g of m.goals ?? []) {
        if (g.minute !== c.minuto) continue;
        if (g.player === c.de.espn) g.player = c.a.espn;
        if (g.player === c.a.espn) encontrado = true; // corregido acá o ya correcto en ESPN
      }
    }
    if (!encontrado) avisos.push(`Corrección ${nombre(c)}: ESPN no tiene ese gol de ${c.de.espn} ni de ${c.a.espn}. Revisar la corrección.`);
  }
  return avisos;
}

// Goleadores de Promiedos (torneo y Tomba). Devuelve los goleadores corregidos y los avisos.
// limit: largo de la lista del torneo (al subir uno puede entrar y otro quedar afuera).
export function corregirGoleadores(scorers, correcciones = [], { limit = 25 } = {}) {
  const avisos = [];
  const sinRank = (lista) => lista.map(({ rank, ...s }) => ({ ...s }));
  let league = sinRank(scorers.league);
  let team = sinRank(scorers.team);

  for (const c of correcciones) {
    for (const [lado, delta] of [['de', -1], ['a', +1]]) {
      const { promiedos: quien, goles } = c[lado];
      const enTomba = team.find((s) => s.player.name === quien);
      const enLiga = league.find((s) => s.player.name === quien);
      const actual = (enTomba ?? enLiga)?.goals;
      // La lista del Tomba solo está si juega el torneo; sin ninguna de las dos, no hay qué corregir.
      if (actual === undefined) {
        if (team.length) avisos.push(`Corrección ${nombre(c)}: ${quien} no está en los goleadores de Promiedos. Revisar la corrección.`);
        continue;
      }
      if (actual !== goles) {
        avisos.push(`Corrección ${nombre(c)}: Promiedos ya no le da ${goles} a ${quien} (le da ${actual}); no se aplica. Si ya lo corrigió, borrar la corrección.`);
        continue;
      }
      for (const s of [enTomba, enLiga]) if (s) s.goals += delta;
      // Al sumar puede entrar en la lista del torneo (con el equipo de la lista del Tomba).
      if (delta > 0 && !enLiga && enTomba) league.push({ ...enTomba });
    }
  }

  const ordenar = (lista) => lista
    .map((s, i) => ({ s, i }))
    .sort((x, y) => y.s.goals - x.s.goals || x.i - y.i) // empates: el orden de Promiedos
    .map(({ s }) => s)
    .filter((s) => s.goals > 0);
  league = ordenar(league).slice(0, limit);
  team = ordenar(team);
  return { scorers: { ...scorers, league: withRanks(league), team: withRanks(team) }, avisos };
}

// Campaña y filtros de los partidos jugados del Tomba. Sin DOM: se prueba con node --test.
// `esTomba(team)` dice si un equipo es Godoy Cruz (el id depende del proveedor de datos).

// Resultado de un partido terminado, visto desde Godoy Cruz: 'g', 'e' o 'p'.
// null si no terminó, no tiene marcador o no lo jugó el Tomba.
export function resultadoDe(m, esTomba) {
  if (m.status !== 'finalizado' || !m.score) return null;
  const local = esTomba(m.home);
  if (!local && !esTomba(m.away)) return null;
  const propio = local ? m.score.home : m.score.away;
  const rival = local ? m.score.away : m.score.home;
  if (propio > rival) return 'g';
  if (propio < rival) return 'p';
  return 'e';
}

// 'local' o 'visitante' según dónde jugó el Tomba (null si no jugó).
export function condicionDe(m, esTomba) {
  if (esTomba(m.home)) return 'local';
  if (esTomba(m.away)) return 'visitante';
  return null;
}

// Opciones de los dos grupos de filtros. Se combinan: "Local" + "Ganados".
export const FILTROS = {
  lugar: [['todos', 'Todos'], ['local', 'Local'], ['visitante', 'Visitante']],
  resultado: [['todos', 'Todos'], ['g', 'Ganados'], ['e', 'Empatados'], ['p', 'Perdidos']],
};
export const FILTRO_INICIAL = Object.freeze({ lugar: 'todos', resultado: 'todos' });

// Un valor que no existe (por ejemplo, de un estado viejo) vuelve a 'todos'.
export function normalizarFiltro(filtro = {}) {
  const valido = (grupo, v) => (FILTROS[grupo].some(([k]) => k === v) ? v : 'todos');
  return { lugar: valido('lugar', filtro.lugar), resultado: valido('resultado', filtro.resultado) };
}

const cumple = (m, { lugar, resultado }, esTomba) =>
  (lugar === 'todos' || condicionDe(m, esTomba) === lugar)
  && (resultado === 'todos' || resultadoDe(m, esTomba) === resultado);

// Los partidos que pasan el filtro, en el mismo orden.
export function filtrarPartidos(matches, filtro, esTomba) {
  const f = normalizarFiltro(filtro);
  return matches.filter((m) => cumple(m, f, esTomba));
}

// Cuántos partidos quedarían al elegir cada opción, manteniendo la del otro grupo.
// { lugar: { todos, local, visitante }, resultado: { todos, g, e, p } }
export function conteosFiltro(matches, filtro, esTomba) {
  const f = normalizarFiltro(filtro);
  const contar = (grupo) => Object.fromEntries(FILTROS[grupo].map(([k]) => [
    k, matches.filter((m) => cumple(m, { ...f, [grupo]: k }, esTomba)).length,
  ]));
  return { lugar: contar('lugar'), resultado: contar('resultado') };
}

// Campaña: partidos terminados del Tomba, en total y separada en local y visitante.
// Cada línea: { pj, g, e, p, gf, gc }.
export function resumenCampania(matches, esTomba) {
  const linea = () => ({ pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 });
  const r = { total: linea(), local: linea(), visitante: linea() };
  for (const m of matches) {
    const res = resultadoDe(m, esTomba);
    if (!res) continue;
    const cond = condicionDe(m, esTomba);
    const gf = cond === 'local' ? m.score.home : m.score.away;
    const gc = cond === 'local' ? m.score.away : m.score.home;
    for (const l of [r.total, r[cond]]) {
      l.pj += 1;
      l[res] += 1;
      l.gf += gf;
      l.gc += gc;
    }
  }
  return r;
}

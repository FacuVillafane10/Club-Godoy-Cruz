// Los partidos de copa del club elegido, sumados a los de su liga. Sin DOM: se prueba con node --test.
//
// Cada partido de copa lleva `copa` (el nombre de la copa), que es lo que lo distingue de uno de
// liga: así la campaña y los goleadores del torneo siguen contando solo la liga.

const porFecha = (a, b) => new Date(a.date) - new Date(b.date);

// data: la liga ya vista desde el club (vistaDelClub). copas: los datos de cada copa ({ meta, fixtures }).
// Devuelve la misma data con los partidos de copa en fixtures.matches y los cruces sin día en
// fixtures.sinFecha. Solo cuentan las copas de la misma temporada que la liga: entre un año y el
// otro queda publicada la edición terminada.
// Los partidos son los mismos objetos que los de la copa: el marcador en vivo los actualiza una vez.
export function sumarCopas(data, copas, club) {
  if (!club || !data?.meta?.team || !data.fixtures) return data;
  const matches = [...data.fixtures.matches];
  const sinFecha = [];
  for (const c of copas) {
    const copa = c?.meta?.competition?.name;
    if (!copa || c.meta.season !== data.meta.season) continue;
    const propios = (lista) => (lista ?? []).filter((m) => m.home.id === club.id || m.away.id === club.id)
      .map((m) => Object.assign(m, { copa, metaCopa: c.meta }));
    matches.push(...propios(c.fixtures?.league?.matches));
    sinFecha.push(...propios(c.fixtures?.league?.sinFecha));
  }
  return { ...data, fixtures: { ...data.fixtures, matches: matches.sort(porFecha), sinFecha } };
}

export const soloLiga = (matches) => matches.filter((m) => !m.copa);

// "Copa Argentina · 32avos de final"; en un partido de liga, solo la fecha.
export const rondaDe = (m) => [m.copa, m.round].filter(Boolean).join(' · ');

// Los datos (meta.json) de su liga o copa, para saber dónde pedir la ficha.
export const metaDe = (m, deLiga) => m.metaCopa ?? deLiga;

// Torneo de un partido: la copa o, si es de liga, `deLiga`.
export const competenciaDe = (m, deLiga = '') => m.copa ?? deLiga;

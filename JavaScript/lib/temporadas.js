// Archivo de temporadas (data/archivo/, lo genera scripts/archivar-temporadas.mjs): pasa el formato
// compacto al del resto del sitio. Sin DOM: lo prueban scripts/test.

const FILA = ['played', 'won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst', 'points'];

function tabla(id, name, filas, equipos) {
  return {
    id,
    name,
    type: 'general',
    zones: [],
    rows: filas.map(([equipo, ...n], i) => {
      const f = Object.fromEntries(FILA.map((k, j) => [k, n[j]]));
      return { position: i + 1, team: equipos[equipo], ...f, goalDiff: f.goalsFor - f.goalsAgainst };
    }),
  };
}

export function abrirTemporada(t) {
  const { equipos } = t;
  const torneos = t.torneos.map((x, i) => ({
    ...x,
    campeon: equipos[x.campeon],
    subcampeon: equipos[x.subcampeon],
    tablas: x.tablas.map((z, k) => tabla(`t${i}-${k}`, z.nombre, z.filas, equipos)),
    goleadores: x.goleadores.map(([nombre, equipo, goles]) => ({ nombre, equipo: equipos[equipo] ?? null, goles })),
  }));
  const partidos = t.partidos.map(([id, fecha, local, visitante, gl, gv, torneo, ronda, detail]) => ({
    id,
    date: `${fecha}:00-03:00`,
    home: equipos[local],
    away: equipos[visitante],
    score: gl === null ? null : { home: gl, away: gv },
    status: gl === null ? 'suspendido' : 'finalizado',
    torneo,
    ronda,
    // Con un solo torneo en el año, su nombre es el de la liga: no se repite.
    round: [torneos.length > 1 ? torneos[torneo].nombre : null, ronda].filter(Boolean).join(' · '),
    ...(detail ? { detail } : {}),
  }));
  return {
    ...t,
    torneos,
    partidos,
    anual: t.anual ? tabla('anual', 'Tabla anual', t.anual, equipos) : null,
    ascensos: t.ascensos.map((i) => equipos[i]),
    descensos: t.descensos.map((i) => equipos[i]),
  };
}

// Rondas eliminatorias de un torneo, en orden: [{ ronda, partidos }].
export const llavesDe = (t, torneo) => t.rondas
  .map((ronda) => ({ ronda, partidos: t.partidos.filter((m) => m.torneo === torneo && m.ronda === ronda) }))
  .filter((l) => l.partidos.length);

// El año del club: { partidos, torneos: [{ nombre, posicion, tabla, puntos, llegada }], ascendio, descendio }.
// null si no jugó esa liga ese año. llegada: 'Campeón', 'Subcampeón', la última ronda que jugó o null.
export function clubEnTemporada(t, id) {
  const es = (x) => x?.id === id;
  const torneos = t.torneos.flatMap((x, i) => {
    const z = x.tablas.find((k) => k.rows.some((r) => es(r.team)));
    if (!z) return [];
    const fila = z.rows.find((r) => es(r.team));
    const rondas = llavesDe(t, i).filter((l) => l.partidos.some((m) => es(m.home) || es(m.away)));
    // El desempate por el descenso no es una instancia a la que se llega.
    const ultima = rondas.filter((l) => !/descenso/i.test(l.ronda)).at(-1)?.ronda ?? null;
    return [{
      nombre: x.nombre,
      posicion: fila.position,
      tabla: x.tablas.length > 1 ? z.name : null,
      puntos: fila.points,
      llegada: es(x.campeon) ? 'Campeón' : es(x.subcampeon) && ultima === 'Final' ? 'Subcampeón' : ultima,
    }];
  });
  if (!torneos.length) return null;
  const anual = t.anual?.rows.find((r) => es(r.team));
  return {
    torneos,
    anual: anual ? { posicion: anual.position, puntos: anual.points } : null,
    partidos: t.partidos.filter((m) => es(m.home) || es(m.away)),
    ascendio: t.ascensos.some(es),
    descendio: t.descensos.some(es),
  };
}

// La temporada a mostrar: la pedida en la dirección; si no, la más nueva que jugó el club, y si no, la primera.
// indice: temporadas de index.json, de la más nueva a la más vieja.
export function elegirTemporada(indice, { liga, anio, club } = {}) {
  const deLiga = liga ? indice.filter((t) => t.liga === liga) : indice;
  return deLiga.find((t) => t.anio === Number(anio)
      && (liga || !club || t.clubes.includes(club)))
    ?? deLiga.find((t) => t.anio === Number(anio))
    ?? deLiga.find((t) => club && t.clubes.includes(club))
    ?? deLiga[0] ?? indice[0] ?? null;
}

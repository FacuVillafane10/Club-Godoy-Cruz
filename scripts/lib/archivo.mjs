// Arma el archivo de una temporada terminada con las respuestas de ESPN. Funciones puras: la descarga está
// en scripts/archivar-temporadas.mjs y la lectura, en JavaScript/lib/temporadas.js.
//
// Los equipos se guardan una vez y se nombran por su índice:
//   tablas[].filas: [equipo, PJ, G, E, P, GF, GC, PTS], ya ordenadas (PTS incluye las quitas de puntos)
//   partidos: [id de ESPN, "AAAA-MM-DDTHH:MM" de Argentina, local, visitante, goles, goles, torneo, ronda, detalle]

import { eventToMatch } from '../providers/espn.mjs';

const RONDAS = [
  [/round-of-16$/, 'Octavos de final'],
  [/quarterfinals$/, 'Cuartos de final'],
  [/semifinals$/, 'Semifinales'],
  [/first-round$/, 'Primera ronda'],
  [/relegation/, 'Desempate por el descenso'],
  [/championship-final$/, 'Final por el campeonato'],
  [/finals?$/, 'Final'],
];
// En orden de juego.
const DEL_REDUCIDO = ['Primera ronda', 'Cuartos de final', 'Semifinales', 'Final'].map((r) => `${r} del Reducido`);
const ORDEN = ['Octavos de final', 'Cuartos de final', 'Semifinales', 'Final', ...DEL_REDUCIDO, 'Final por el campeonato', 'Desempate por el descenso'];

// Torneo y ronda ('' = fase regular) de un partido, por el nombre de fase de ESPN.
export function faseDe(competencia, fase) {
  const base = RONDAS.find(([re]) => re.test(fase))?.[1] ?? '';
  // En la Nacional el Reducido define el segundo ascenso: su final no es la del campeonato.
  const ronda = /reducido/.test(fase) ? `${base} del Reducido` : base;
  if (!ronda && !/torneo-(apertura|clausura)$|regular-season$|group-stage$|argentine-liga-profesional$|argentin[ae]-nacional-b$/.test(fase)) {
    throw new Error(`fase desconocida: ${fase}`);
  }
  if (competencia === 'arg.copa_lpf') return { torneo: 'Copa de la Liga', ronda };
  if (competencia === 'arg.2') return { torneo: 'Primera Nacional', ronda };
  if (/apertura/.test(fase)) return { torneo: 'Apertura', ronda };
  if (/clausura/.test(fase)) return { torneo: 'Clausura', ronda };
  return { torneo: 'Liga Profesional', ronda };
}

const stat = (e, nombre) => e.stats?.find((s) => s.name === nombre)?.value ?? 0;

// Filas de una tabla con los partidos de la fase regular. ids: equipos de la zona. quitas: id → puntos.
export function tablaDe(partidos, ids, quitas = {}) {
  const filas = new Map(ids.map((id) => [id, { id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: -(quitas[id] ?? 0) }]));
  for (const m of partidos) {
    for (const [id, gf, gc] of [[m.home.id, m.score.home, m.score.away], [m.away.id, m.score.away, m.score.home]]) {
      const f = filas.get(id);
      if (!f) continue;
      f.pj += 1;
      f.gf += gf;
      f.gc += gc;
      f[gf > gc ? 'g' : gf === gc ? 'e' : 'p'] += 1;
      f.pts += gf > gc ? 3 : gf === gc ? 1 : 0;
    }
  }
  return [...filas.values()].sort((a, b) => b.pts - a.pts || (b.gf - b.gc) - (a.gf - a.gc) || b.gf - a.gf);
}

// Goleadores de un torneo, con los goles de sus partidos (sin los en contra ni las definiciones por penales).
export function goleadoresDe(eventos, idDe, limite = 10) {
  const jugadores = new Map();
  for (const e of eventos) {
    for (const d of e.competitions?.[0]?.details ?? []) {
      const a = d.athletesInvolved?.[0];
      if (!d.scoringPlay || d.shootout || d.ownGoal || /own goal/i.test(d.type?.text ?? '') || !a?.id) continue;
      const clave = `${a.id}|${d.team?.id}`;
      const j = jugadores.get(clave) ?? { nombre: a.displayName ?? a.shortName, equipo: idDe(d.team?.id), goles: 0 };
      j.goles += 1;
      jugadores.set(clave, j);
    }
  }
  const lista = [...jugadores.values()].sort((a, b) => b.goles - a.goles || a.nombre.localeCompare(b.nombre, 'es'));
  // Sin cortar un empate por la mitad: si el décimo empata con varios, quedan afuera los de esa cantidad.
  if (lista.length <= limite) return lista;
  const corte = lista[limite].goles;
  const enteros = lista.filter((j) => j.goles > corte);
  return enteros.length ? enteros : lista.slice(0, limite);
}

const equiposDe = (tabla, mapTeam) => (tabla?.children ?? []).flatMap((g) => g.standings?.entries ?? []).map((e) => mapTeam(e.team));

export function armarTemporada({ liga, nombre, anio, competencias, siguientes, mapTeam }) {
  const equipos = new Map(); // id → { id, name, shortName, logo }
  const porEspn = new Map(); // id de ESPN → id
  const torneos = new Map(); // nombre → { nombre, espn, eventos, zonas, quitas, tabla }
  const sumarEquipo = (t) => {
    const m = mapTeam(t);
    if (!equipos.has(m.id) || (!equipos.get(m.id).logo && m.logo)) equipos.set(m.id, m);
    porEspn.set(String(t.id), m.id);
    return m.id;
  };

  const partidos = [];
  for (const { competencia, tabla, eventos } of competencias) {
    const grupos = (tabla?.children ?? []).filter((g) => g.standings?.entries?.length);
    const entradas = grupos.flatMap((g) => g.standings.entries);
    const zonas = grupos.map((g, i) => ({ nombre: grupos.length > 1 ? `Zona ${'ABCDEFGH'[i]}` : 'Tabla', ids: g.standings.entries.map((e) => sumarEquipo(e.team)) }));
    // Puntos quitados: los ganados en la cancha menos los de la tabla. El dato "deductions" de ESPN no sirve:
    // trae quitas que la AFA anuló (Godoy Cruz 2024) y le faltan otras (Guillermo Brown 2023).
    const quita = (e) => 3 * stat(e, 'wins') + stat(e, 'ties') - stat(e, 'points');
    const quitas = Object.fromEntries(entradas.filter(quita).map((e) => [mapTeam(e.team).id, quita(e)]));
    for (const e of eventos) {
      const { torneo, ronda } = faseDe(competencia, e.season?.slug ?? '');
      const comp = e.competitions?.[0];
      for (const c of comp?.competitors ?? []) sumarEquipo(c.team);
      const m = eventToMatch(e, mapTeam);
      // Un partido suspendido con resultado (el del momento o el del Tribunal) cuenta para la tabla. ESPN lo
      // cuenta aunque el partido le haya quedado sin terminar.
      if (!m.score) {
        const goles = Object.fromEntries((comp?.competitors ?? []).map((c) => [c.homeAway, Number(c.score)]));
        if (goles.home || goles.away) {
          m.score = goles;
          m.detail = 'Suspendido';
        }
      }
      if (!torneos.has(torneo)) torneos.set(torneo, { nombre: torneo, espn: competencia, eventos: [], partidos: [], zonas, quitas, entradas });
      const t = torneos.get(torneo);
      t.eventos.push(e);
      const p = { ...m, torneo, ronda, ganador: comp?.competitors?.find((c) => c.winner)?.team?.id ?? null };
      t.partidos.push(p);
      partidos.push(p);
    }
  }
  partidos.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (!partidos.length) throw new Error('ESPN no tiene partidos de esa temporada');

  const ids = [...equipos.keys()].sort();
  const n = Object.fromEntries(ids.map((id, i) => [id, i]));
  const fila = (f) => [n[f.id], f.pj, f.g, f.e, f.p, f.gf, f.gc, f.pts];
  const lista = [...torneos.values()].sort((a, b) => Math.min(...a.partidos.map((m) => new Date(m.date))) - Math.min(...b.partidos.map((m) => new Date(m.date))));

  // Control: cada competencia tiene un torneo (el último jugado) cuya tabla publica ESPN.
  for (const { competencia } of competencias) {
    const t = lista.filter((x) => x.espn === competencia).at(-1);
    const nuestras = new Map(tablaDe(t.partidos.filter((m) => !m.ronda && m.score), t.zonas.flatMap((z) => z.ids), t.quitas).map((f) => [f.id, f]));
    for (const e of t.entradas) {
      const f = nuestras.get(mapTeam(e.team).id);
      const espn = [stat(e, 'gamesPlayed'), stat(e, 'points'), stat(e, 'pointsFor'), stat(e, 'pointsAgainst')].join('/');
      if ([f.pj, f.pts, f.gf, f.gc].join('/') !== espn) throw new Error(`${t.nombre}: la tabla no coincide con la de ESPN (${e.team.displayName})`);
    }
  }

  const salida = lista.map((t) => {
    const regulares = t.partidos.filter((m) => !m.ronda && m.score);
    const tablas = t.zonas.map((z) => ({ nombre: z.nombre, filas: tablaDe(regulares, z.ids, t.quitas).map(fila) }));
    const final = t.partidos.find((m) => m.ronda === 'Final por el campeonato') ?? (liga === 'primera' ? t.partidos.find((m) => m.ronda === 'Final') : null);
    let campeon;
    let subcampeon;
    if (final) {
      campeon = porEspn.get(String(final.ganador));
      if (!campeon) throw new Error(`${t.nombre}: la final no tiene ganador`);
      subcampeon = final.home.id === campeon ? final.away.id : final.home.id;
    } else {
      if (t.partidos.some((m) => m.ronda && !/descenso/.test(m.ronda)) || tablas.length !== 1) throw new Error(`${t.nombre}: falta la final`);
      [campeon, subcampeon] = tablas[0].filas.map(([i]) => ids[i]);
    }
    return {
      nombre: t.nombre,
      espn: t.espn,
      campeon: n[campeon],
      subcampeon: n[subcampeon],
      tablas,
      goleadores: goleadoresDe(t.eventos, (id) => porEspn.get(String(id))).map((j) => [j.nombre, n[j.equipo] ?? null, j.goles]),
    };
  });

  // Tabla anual de Primera: la suma de las fases regulares del año.
  const anual = liga === 'primera'
    ? tablaDe(partidos.filter((m) => !m.ronda && m.score), equiposDe(competencias[0].tabla, mapTeam).map((t) => t.id)).map(fila) : null;

  // Quién ascendió o descendió: en qué categoría está cada uno al año siguiente.
  const despues = Object.fromEntries(Object.entries(siguientes).map(([k, tabla]) => [k, new Set(equiposDe(tabla, mapTeam).map((t) => t.id))]));
  const enTablas = [...new Set(competencias.flatMap((c) => equiposDe(c.tabla, mapTeam).map((t) => t.id)))];
  const suben = liga === 'nacional' ? enTablas.filter((id) => despues.primera.has(id)) : [];
  const bajan = enTablas.filter((id) => !despues[liga].has(id) && !suben.includes(id));

  const torneoN = Object.fromEntries(lista.map((t, i) => [t.nombre, i]));
  return {
    schemaVersion: 1,
    liga,
    nombre,
    anio,
    equipos: ids.map((id) => equipos.get(id)),
    torneos: salida,
    anual,
    ascensos: suben.map((id) => n[id]),
    descensos: bajan.map((id) => n[id]),
    rondas: ORDEN.filter((r) => partidos.some((m) => m.ronda === r)),
    partidos: partidos.map((m) => {
      const p = [m.id, m.date.slice(0, 16), n[m.home.id], n[m.away.id], m.score?.home ?? null, m.score?.away ?? null, torneoN[m.torneo], m.ronda];
      return m.detail ? [...p, m.detail] : p;
    }),
  };
}

// Lo que va en index.json: para elegir temporada y para la lista de campeones, sin bajar cada archivo.
export function resumenTemporada(t) {
  const equipo = (i) => { const { id, name, logo } = t.equipos[i]; return { id, name, logo }; };
  const jugaron = new Set(t.torneos.flatMap((x) => x.tablas.flatMap((z) => z.filas.map(([i]) => i))));
  return {
    liga: t.liga,
    anio: t.anio,
    campeones: t.torneos.map((x) => ({ torneo: x.nombre, equipo: equipo(x.campeon) })),
    clubes: [...jugaron].map((i) => t.equipos[i].id).sort(),
  };
}

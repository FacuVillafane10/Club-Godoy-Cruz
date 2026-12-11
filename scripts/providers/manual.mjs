// Carga manual: convierte data/manual/temporada-AAAA.json (formato simple, en español)
// en los cuatro JSON que lee la página. Función pura: no lee ni escribe archivos.

import { seasonStatus, withRanks } from '../lib/output.mjs';

const ESTADOS = ['programado', 'en-juego', 'finalizado', 'postergado', 'suspendido'];
const TIPOS_ZONA = ['clasifica', 'descenso', 'otro'];
const ESTADOS_TEMPORADA = ['pretemporada', 'en-curso', 'finalizado'];

export const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// "2027-03-21 22:00" (hora argentina) → "2027-03-21T22:00:00-03:00".
// Supone UTC-3 fijo: Argentina no usa horario de verano desde 2009.
export function parseDia(dia) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(dia ?? '');
  if (!m) return null;
  return `${m[1]}T${m[2] ?? '00:00'}:00-03:00`;
}

export function parseResultado(r) {
  if (r === null || r === undefined || r === '') return null;
  const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(String(r));
  return m ? { home: Number(m[1]), away: Number(m[2]) } : undefined;
}

const isInt = (n) => Number.isInteger(n) && n >= 0;

// Promedio con 3 decimales, redondeando al par en el empate exacto (0,8125 → 0,812;
// 0,4375 → 0,438), igual que las tablas publicadas. Se calcula con enteros para no
// arrastrar errores de punto flotante.
export function average(points, played) {
  const num = points * 1000;
  let q = Math.floor(num / played);
  const r = num - q * played;
  if (2 * r > played || (2 * r === played && q % 2 === 1)) q += 1;
  return q / 1000;
}

// El panel de carga (admin/) no guarda los campos opcionales vacíos, y al editar a mano
// puede quedar "". Las dos cosas se tratan como un campo que no está.
export function sinVacios(v) {
  if (Array.isArray(v)) return v.map(sinVacios);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v)
      .filter(([, x]) => !(typeof x === 'string' && x.trim() === ''))
      .map(([k, x]) => [k, sinVacios(x)]));
  }
  return v;
}

// logos: códigos de equipo con escudo en fotos/escudos/{CODIGO}.png (lo arma build-data).
export function buildFromManual(original, { now = new Date(), logos = new Set() } = {}) {
  const src = sinVacios(original);
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);

  const equipos = src.equipos ?? {};
  const team = (code, where) => {
    if (!code || !equipos[code]) {
      err(`${where}: el equipo "${code}" no está en "equipos"`);
      return { id: slug(String(code ?? 'desconocido')), name: String(code ?? '?'), shortName: String(code ?? '?'), logo: null };
    }
    return { id: slug(equipos[code]), name: equipos[code], shortName: code, logo: logos.has(code) ? `fotos/escudos/${code}.png` : null };
  };

  if (!isInt(src.temporada)) err('"temporada" debe ser un año, por ejemplo 2027');
  // equipoPropio null (o sin poner) = Godoy Cruz no juega este torneo (se muestran solo tablas y goleadores).
  const participa = src.equipoPropio !== null && src.equipoPropio !== undefined;
  if (participa && (!src.equipoPropio || !equipos[src.equipoPropio])) {
    err('"equipoPropio" debe ser un código de "equipos" (por ejemplo "GOD"), o null si Godoy Cruz no juega este torneo');
  }
  const own = participa && equipos[src.equipoPropio] ? team(src.equipoPropio, 'equipoPropio') : null;
  if (!participa && (src.partidos ?? []).length) err('con "equipoPropio": null no se cargan "partidos" (son los de Godoy Cruz)');
  if (!participa && (src.goleadoresTomba ?? []).length) err('con "equipoPropio": null "goleadoresTomba" debe quedar vacío');
  if (src.estado !== undefined && !ESTADOS_TEMPORADA.includes(src.estado)) {
    err(`"estado" debe ser ${ESTADOS_TEMPORADA.join(', ')}`);
  }
  if (!participa && !src.ejemplo && src.estado === undefined) {
    err('con "equipoPropio": null hay que indicar "estado" (pretemporada, en-curso o finalizado)');
  }

  // Tablas: se respeta el orden cargado (el de la tabla oficial, con sus desempates).
  const tables = (src.tablas ?? []).map((t, ti) => {
    const w = `tablas[${ti}] "${t.nombre ?? ''}"`;
    if (!t.nombre) err(`tablas[${ti}]: falta "nombre"`);
    const seen = new Set();
    const checkTeamOnce = (code, wf) => {
      if (seen.has(code)) err(`${wf}: "${code}" aparece dos veces`);
      seen.add(code);
    };
    const esPromedios = t.tipo === 'promedios';
    if (t.tipo !== undefined && !esPromedios) err(`${w}: "tipo" solo puede ser "promedios" (o no ponerse)`);

    let rows;
    let seasons;
    if (esPromedios) {
      // Promedios: puntos de cada temporada (en el orden de "temporadas") y partidos jugados en total.
      seasons = t.temporadas ?? [];
      if (!seasons.length || !seasons.every(isInt)) err(`${w}: "temporadas" debe ser una lista de años, por ejemplo [2024, 2025, 2026]`);
      rows = (t.filas ?? []).map((f, i) => {
        const wf = `${w} fila ${i + 1}`;
        checkTeamOnce(f.equipo, wf);
        const pts = f.puntos ?? [];
        if (pts.length !== seasons.length || !pts.every(isInt)) {
          err(`${wf}: "puntos" debe tener un número entero por cada temporada (${seasons.length})`);
        }
        if (!isInt(f.pj) || f.pj === 0) err(`${wf}: "pj" debe ser un número entero mayor que 0`);
        const points = pts.reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0);
        return {
          position: i + 1, team: team(f.equipo, wf),
          seasonPoints: pts, points, played: f.pj, average: isInt(f.pj) && f.pj > 0 ? average(points, f.pj) : 0,
        };
      });
      for (let i = 1; i < rows.length; i += 1) {
        if (rows[i].points * rows[i - 1].played > rows[i - 1].points * rows[i].played) {
          warnings.push(`${w}: ${rows[i].team.name} tiene mejor promedio que el equipo de arriba; revisar el orden`);
        }
      }
    } else {
      rows = (t.filas ?? []).map((f, i) => {
        const wf = `${w} fila ${i + 1}`;
        checkTeamOnce(f.equipo, wf);
        for (const k of ['pj', 'g', 'e', 'p', 'gf', 'gc']) if (!isInt(f[k])) err(`${wf}: "${k}" debe ser un número entero`);
        // Puntos: 3 por partido ganado y 1 por empate, salvo que se indiquen (quita de puntos).
        const points = Number.isInteger(f.pts) ? f.pts : f.g * 3 + f.e;
        return {
          position: i + 1, team: team(f.equipo, wf),
          played: f.pj, won: f.g, drawn: f.e, lost: f.p,
          goalsFor: f.gf, goalsAgainst: f.gc, goalDiff: f.gf - f.gc, points,
        };
      });
      for (let i = 1; i < rows.length; i += 1) {
        if (rows[i].points > rows[i - 1].points) {
          warnings.push(`${w}: ${rows[i].team.name} tiene más puntos que el equipo de arriba; revisar el orden`);
        }
      }
    }
    const zones = (t.zonas ?? []).map((z, zi) => {
      if (!isInt(z.desde) || !isInt(z.hasta) || z.desde > z.hasta) err(`${w} zonas[${zi}]: "desde"/"hasta" inválidos`);
      if (!TIPOS_ZONA.includes(z.tipo)) err(`${w} zonas[${zi}]: "tipo" debe ser ${TIPOS_ZONA.join(', ')}`);
      return { from: z.desde, to: z.hasta, type: z.tipo, label: z.texto ?? '' };
    });
    const name = t.nombre ?? `Tabla ${ti + 1}`;
    const type = esPromedios ? 'promedios' : (/zona|grupo/i.test(name) ? 'zona' : 'general');
    const table = { id: slug(name) || `tabla-${ti + 1}`, name, type, rows, zones };
    if (esPromedios) table.seasons = seasons;
    return table;
  });

  const matches = (src.partidos ?? []).map((p, i) => {
    const w = `partidos[${i}] (${p.fecha ?? 'sin fecha'})`;
    const date = parseDia(p.dia);
    if (!date) err(`${w}: "dia" debe ser "AAAA-MM-DD HH:MM", por ejemplo "2027-03-21 21:30"`);
    const score = parseResultado(p.resultado);
    if (score === undefined) err(`${w}: "resultado" debe ser "2-1" o null`);
    const status = p.estado ?? (score ? 'finalizado' : 'programado');
    if (!ESTADOS.includes(status)) err(`${w}: "estado" debe ser ${ESTADOS.join(', ')}`);
    if ((status === 'finalizado' || status === 'en-juego') && !score) err(`${w}: falta "resultado"`);
    if (own && p.local !== src.equipoPropio && p.visitante !== src.equipoPropio) {
      err(`${w}: ni el local ni el visitante es ${src.equipoPropio}`);
    }
    return {
      id: `${src.temporada}-${slug(p.fecha ?? String(i + 1))}`,
      round: p.fecha ?? '',
      date: date ?? '',
      status,
      home: team(p.local, `${w} local`),
      away: team(p.visitante, `${w} visitante`),
      score: score ?? null,
      venue: p.estadio ?? null,
    };
  }).sort((a, b) => new Date(a.date) - new Date(b.date));

  const ids = new Set();
  for (const m of matches) {
    if (ids.has(m.id)) err(`partidos: "${m.round}" está repetida`);
    ids.add(m.id);
  }

  const byGoals = (a, b) => b.goals - a.goals;
  const scorer = (s, i, list, teamCode) => {
    const w = `${list}[${i}]`;
    if (!s.jugador) err(`${w}: falta "jugador"`);
    if (!isInt(s.goles)) err(`${w}: "goles" debe ser un número entero`);
    return {
      player: { id: slug(s.jugador ?? `jugador-${i}`), name: s.jugador ?? '?', photo: null },
      team: team(teamCode, w),
      goals: s.goles,
      penalties: isInt(s.penales) ? s.penales : 0,
      played: isInt(s.pj) ? s.pj : null,
    };
  };
  // sort es estable: ante igualdad de goles se respeta el orden cargado.
  const league = withRanks((src.goleadores ?? []).map((s, i) => scorer(s, i, 'goleadores', s.equipo)).sort(byGoals));
  const teamScorers = withRanks((src.goleadoresTomba ?? [])
    .map((s, i) => scorer(s, i, 'goleadoresTomba', src.equipoPropio)).sort(byGoals));

  // Control cruzado: la última temporada de los promedios contra la tabla anual del mismo año.
  const anual = tables.find((t) => t.type === 'general' && /anual/i.test(t.name));
  for (const t of tables.filter((x) => x.type === 'promedios')) {
    const idx = (t.seasons ?? []).indexOf(src.temporada);
    if (!anual || idx < 0) continue;
    for (const r of t.rows) {
      const a = anual.rows.find((x) => x.team.id === r.team.id);
      if (a && a.points !== r.seasonPoints[idx]) {
        warnings.push(`${t.name}: ${r.team.name} tiene ${r.seasonPoints[idx]} pts en ${src.temporada} y ${a.points} en "${anual.name}"`);
      }
    }
  }

  // Control cruzado: la fila del Tomba en la tabla contra sus partidos jugados.
  if (own) {
    const played = matches.filter((m) => m.status === 'finalizado');
    const tally = { pj: played.length, gf: 0, gc: 0 };
    for (const m of played) {
      const home = m.home.id === own.id;
      tally.gf += home ? m.score.home : m.score.away;
      tally.gc += home ? m.score.away : m.score.home;
    }
    for (const t of tables) {
      const row = t.rows.find((r) => r.team.id === own.id);
      if (row && t.type === 'zona' && (row.played !== tally.pj || row.goalsFor !== tally.gf || row.goalsAgainst !== tally.gc)) {
        warnings.push(`${t.name}: la fila de ${own.name} (PJ ${row.played}, GF ${row.goalsFor}, GC ${row.goalsAgainst}) `
          + `no coincide con los partidos cargados (PJ ${tally.pj}, GF ${tally.gf}, GC ${tally.gc})`);
      }
    }
  }

  const meta = {
    schemaVersion: 1,
    season: src.temporada,
    competition: { id: slug(src.torneo ?? 'torneo'), name: src.torneo ?? 'Torneo', phase: src.fase ?? String(src.temporada) },
    team: own ? { id: own.id, name: own.name } : null,
    status: src.ejemplo ? 'ejemplo' : (src.estado ?? seasonStatus(matches)),
    startsAt: src.inicio ?? (matches[0]?.date ? matches[0].date.slice(0, 10) : null),
    source: 'manual',
    updatedAt: now.toISOString(),
  };
  if (src.aviso) meta.notice = src.aviso;

  return {
    errors,
    warnings,
    data: {
      meta,
      standings: { schemaVersion: 1, tables },
      fixtures: { schemaVersion: 1, teamId: own?.id ?? null, matches },
      scorers: { schemaVersion: 1, league, team: teamScorers },
    },
  };
}

// Solo los goleadores de la carga manual, para combinarlos con otra fuente (ESPN).
// Devuelve los errores de esas secciones; los del resto del archivo no importan acá.
// Un archivo con "ejemplo": true no aporta goleadores.
export function goleadoresManuales(src, { logos = new Set() } = {}) {
  const vacio = { schemaVersion: 1, league: [], team: [] };
  if (!src || src.ejemplo) return { scorers: vacio, errors: [] };
  const { data, errors } = buildFromManual(src, { logos });
  return {
    scorers: data?.scorers ?? vacio,
    errors: errors.filter((e) => /^goleadores/.test(e)),
  };
}

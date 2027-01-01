// Validación del formato propio de data/. La usan validate-data.mjs (CLI)
// y fetch-data.mjs, que no escribe nada si los datos no pasan.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SCHEMA_VERSION = 1;
export const FILES = ['meta', 'standings', 'fixtures', 'scorers'];
export const STATUSES = ['ejemplo', 'pretemporada', 'en-curso', 'finalizado'];
export const MATCH_STATUSES = ['programado', 'en-juego', 'finalizado', 'postergado', 'suspendido'];

const isInt = (n) => Number.isInteger(n) && n >= 0;
const isDate = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

// Texto que se muestra tal cual en el sitio (equipos, jugadores, torneos): sin espacios de más,
// sin restos de HTML ni de un dato que faltó ("undefined", "null", "NaN", "[object Object]").
// Devuelve el motivo si no sirve, o null si está bien.
export function problemaDeTexto(s) {
  if (typeof s !== 'string' || s.trim() === '') return 'vacío';
  if (s !== s.trim()) return 'con espacios al principio o al final';
  if (/\s{2}/.test(s)) return 'con espacios de más';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\ufffd]/.test(s)) return 'con caracteres rotos';
  if (/\b(undefined|null|NaN)\b|\[object /.test(s)) return 'con un dato que faltó';
  if (/<\/?[a-z][^>]*>|&(#\d+|#x[\da-f]+|[a-z]+);/i.test(s)) return 'con restos de HTML';
  return null;
}

// Rango de fechas posible para una temporada: del año anterior al siguiente (las ligas de
// Europa van de agosto a mayo; una copa puede jugar su final al año siguiente).
const dentroDeTemporada = (fecha, season) => {
  const anio = Number(String(fecha).slice(0, 4));
  return anio >= season - 1 && anio <= season + 1;
};
// Hasta un día de diferencia con el reloj de la corrida (zonas horarias).
const UN_DIA = 24 * 60 * 60 * 1000;

// Lee los cuatro JSON de una carpeta. Un archivo ilegible queda en null y se informa como error.
export function loadDir(dir) {
  const data = {};
  const errors = [];
  for (const name of FILES) {
    try {
      data[name] = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
    } catch (e) {
      data[name] = null;
      errors.push(`${name}.json: no se pudo leer (${e.message})`);
    }
  }
  return { data, errors };
}

// now: reloj contra el que se revisa que updatedAt no esté en el futuro (para los tests).
export function validateData({ meta, standings, fixtures, scorers }, { now = Date.now() } = {}) {
  const errors = [];
  const check = (cond, msg) => { if (!cond) errors.push(msg); };
  const checkText = (s, where) => {
    const problema = problemaDeTexto(s);
    check(!problema, `${where} ${problema}: ${JSON.stringify(s)}`);
  };
  // Un mismo equipo (id) se llama igual en la tabla, los partidos y los goleadores.
  const nombres = new Map();
  const checkTeam = (t, where) => {
    check(t && typeof t.id === 'string' && t.id !== '', `${where}: team.id vacío`);
    check(t && typeof t.name === 'string' && t.name !== '', `${where}: team.name vacío`);
    if (t && typeof t.name === 'string' && t.name !== '') {
      checkText(t.name, `${where}: team.name`);
      const antes = nombres.get(t.id);
      check(antes === undefined || antes === t.name, `${where}: el equipo ${t.id} se llama "${t.name}" y en otro lado "${antes}"`);
      if (antes === undefined) nombres.set(t.id, t.name);
    }
    // Escudo: null, una imagen del repo (fotos/escudos/) o una URL https.
    check(!t || t.logo === null || t.logo === undefined
      || (typeof t.logo === 'string' && /^(https:\/\/|fotos\/escudos\/)[\w./%-]+$/.test(t.logo)),
    `${where}: team.logo inválido`);
  };
  const checkVersion = (doc, name) =>
    check(doc.schemaVersion === SCHEMA_VERSION, `${name}: schemaVersion debe ser ${SCHEMA_VERSION}`);

  if (meta) {
    checkVersion(meta, 'meta.json');
    check(isInt(meta.season), 'meta.json: season inválida');
    check(STATUSES.includes(meta.status), `meta.json: status debe ser uno de ${STATUSES.join(', ')}`);
    check(isDate(meta.updatedAt), 'meta.json: updatedAt no es una fecha');
    check(!isDate(meta.updatedAt) || Date.parse(meta.updatedAt) <= now + UN_DIA, 'meta.json: updatedAt está en el futuro');
    // team: el equipo propio (carga manual o API-Football) o null (ESPN: el club lo elige quien visita).
    check(meta.team === null || (meta.team && typeof meta.team.id === 'string' && meta.team.id !== ''), 'meta.json: team debe tener id, o ser null');
    check(meta.competition && typeof meta.competition.name === 'string', 'meta.json: falta competition.name');
    if (typeof meta.competition?.name === 'string') checkText(meta.competition.name, 'meta.json: competition.name');
  }

  if (standings) {
    checkVersion(standings, 'standings.json');
    check(Array.isArray(standings.tables), 'standings.json: tables debe ser un array');
    for (const [ti, table] of (standings.tables ?? []).entries()) {
      const w = `standings.json tables[${ti}]`;
      check(typeof table.id === 'string' && typeof table.name === 'string', `${w}: falta id o name`);
      if (typeof table.name === 'string') checkText(table.name, `${w}: name`);
      check(Array.isArray(table.rows), `${w}: rows debe ser un array`);
      const enTabla = new Set();
      for (const r of Array.isArray(table.rows) ? table.rows : []) {
        check(!enTabla.has(r.team?.id), `${w}: ${r.team?.id} aparece dos veces`);
        enTabla.add(r.team?.id);
      }
      if (table.type === 'promedios') {
        check(Array.isArray(table.seasons) && table.seasons.length > 0, `${w}: seasons debe ser una lista de años`);
        for (const [ri, r] of (table.rows ?? []).entries()) {
          const wr = `${w}.rows[${ri}]`;
          checkTeam(r.team, wr);
          check(r.position === ri + 1, `${wr}: position fuera de orden`);
          check(Array.isArray(r.seasonPoints) && r.seasonPoints.length === (table.seasons ?? []).length
            && r.seasonPoints.every(Number.isInteger), `${wr}: seasonPoints no coincide con seasons`);
          check(isInt(r.played), `${wr}: played debe ser entero >= 0`);
          check(Array.isArray(r.seasonPoints) && r.seasonPoints.reduce((a, b) => a + b, 0) === r.points,
            `${wr}: la suma de seasonPoints no coincide con points`);
          check(typeof r.average === 'number' && Math.abs(r.average - (r.played ? r.points / r.played : 0)) <= 0.0005 + 1e-9,
            `${wr}: average no coincide con points / played`);
        }
        continue;
      }
      for (const [ri, r] of (table.rows ?? []).entries()) {
        const wr = `${w}.rows[${ri}]`;
        checkTeam(r.team, wr);
        for (const k of ['position', 'played', 'won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst']) {
          check(isInt(r[k]), `${wr}: ${k} debe ser entero >= 0`);
        }
        // Los puntos pueden ser negativos por quita de puntos; no se validan contra G*3+E.
        check(Number.isInteger(r.points), `${wr}: points debe ser entero`);
        check(Number.isInteger(r.goalDiff), `${wr}: goalDiff debe ser entero`);
        // Coherencia interna: detecta datos mal mapeados desde el proveedor.
        check(r.won + r.drawn + r.lost === r.played, `${wr}: G+E+P no coincide con PJ`);
        check(r.goalsFor - r.goalsAgainst === r.goalDiff, `${wr}: GF-GC no coincide con DIF`);
        check(r.position === ri + 1, `${wr}: position fuera de orden`);
      }
    }
  }

  if (fixtures) {
    checkVersion(fixtures, 'fixtures.json');
    check(Array.isArray(fixtures.matches), 'fixtures.json: matches debe ser un array');
    // league (opcional): todos los partidos de la temporada de la liga, con el mismo formato.
    // tournament (opcional): torneo actual; cada partido indica el suyo.
    if (fixtures.league !== undefined) {
      check(fixtures.league && typeof fixtures.league.name === 'string' && Array.isArray(fixtures.league.matches),
        'fixtures.json: league debe tener name y matches');
      check(fixtures.league?.tournament === undefined || typeof fixtures.league.tournament === 'string',
        'fixtures.json: league.tournament debe ser texto');
    }
    // league.sinFecha (opcional, copas): cruces sorteados que todavía no tienen día (date: null).
    for (const [i, m] of (fixtures.league?.sinFecha ?? []).entries()) {
      const w = `fixtures.json league.sinFecha[${i}]`;
      check(typeof m.id === 'string', `${w}: falta id`);
      check(m.date === null, `${w}: date debe ser null`);
      checkTeam(m.home, `${w}.home`);
      checkTeam(m.away, `${w}.away`);
    }
    const todos = [
      ...(fixtures.matches ?? []).map((m, i) => [m, `fixtures.json matches[${i}]`]),
      ...(fixtures.league?.matches ?? []).map((m, i) => [m, `fixtures.json league.matches[${i}]`]),
    ];
    // Un partido repetido en una misma lista se mostraría dos veces.
    for (const [lista, nombre] of [[fixtures.matches, 'matches'], [fixtures.league?.matches, 'league.matches']]) {
      const ids = new Set();
      for (const m of Array.isArray(lista) ? lista : []) {
        check(!ids.has(m.id), `fixtures.json ${nombre}: el partido ${m.id} está dos veces`);
        ids.add(m.id);
      }
    }
    const season = Number.isInteger(meta?.season) ? meta.season : null;
    for (const [m, w] of todos) {
      check(typeof m.id === 'string', `${w}: falta id`);
      check(isDate(m.date), `${w}: date no es una fecha`);
      if (season !== null && isDate(m.date)) check(dentroDeTemporada(m.date, season), `${w}: date ${m.date} no es de la temporada ${season}`);
      check(!m.home?.id || m.home.id !== m.away?.id, `${w}: ${m.home?.id} juega contra sí mismo`);
      check(MATCH_STATUSES.includes(m.status), `${w}: status inválido (${m.status})`);
      checkTeam(m.home, `${w}.home`);
      checkTeam(m.away, `${w}.away`);
      check(m.tournament === undefined || typeof m.tournament === 'string', `${w}: tournament debe ser texto`);
      if (m.goals !== undefined) {
        check(Array.isArray(m.goals) && m.goals.every((g) => ['home', 'away'].includes(g.team) && typeof g.player === 'string'),
          `${w}: goals inválidos`);
        for (const g of Array.isArray(m.goals) ? m.goals : []) if (typeof g.player === 'string') checkText(g.player, `${w}: goals.player`);
      }
      if (m.status === 'finalizado' || m.status === 'en-juego') {
        check(m.score && isInt(m.score.home) && isInt(m.score.away), `${w}: falta el resultado`);
        // Más goles anotados que el resultado: los goles quedaron mal asignados.
        if (Array.isArray(m.goals) && m.score && isInt(m.score.home) && isInt(m.score.away)) {
          for (const lado of ['home', 'away']) {
            const n = m.goals.filter((g) => g.team === lado).length;
            check(n <= m.score[lado], `${w}: ${n} goles de ${lado} y el resultado dice ${m.score[lado]}`);
          }
        }
      }
    }
  }

  if (scorers) {
    checkVersion(scorers, 'scorers.json');
    for (const list of ['league', 'team']) {
      check(Array.isArray(scorers[list]), `scorers.json: ${list} debe ser un array`);
      for (const [i, s] of (scorers[list] ?? []).entries()) {
        const w = `scorers.json ${list}[${i}]`;
        check(s.player && typeof s.player.name === 'string', `${w}: falta player.name`);
        if (typeof s.player?.name === 'string') checkText(s.player.name, `${w}: player.name`);
        checkTeam(s.team, w);
        check(isInt(s.goals), `${w}: goals debe ser entero >= 0`);
      }
    }
  }

  return errors;
}

// data/planteles/{club}.json (desde Promiedos).
export const POSICIONES_PLANTEL = ['arquero', 'defensor', 'mediocampista', 'delantero'];

// fotos: si se pasa (Set de rutas), cada foto tiene que existir (si no, la tarjeta queda vacía).
// now: para revisar que la fecha de nacimiento sea posible.
export function validatePlantel(p, { fotos = null, now = new Date() } = {}) {
  const errors = [];
  const check = (cond, msg) => { if (!cond) errors.push(msg); };
  const checkText = (s, where) => {
    const problema = problemaDeTexto(s);
    check(!problema, `${where} ${problema}: ${JSON.stringify(s)}`);
  };
  const anioHoy = now.getUTCFullYear();
  check(p && p.schemaVersion === SCHEMA_VERSION, `plantel: schemaVersion debe ser ${SCHEMA_VERSION}`);
  check(Array.isArray(p?.jugadores) && p.jugadores.length > 0, 'plantel: jugadores debe ser una lista con jugadores');
  check(Array.isArray(p?.cuerpoTecnico), 'plantel: cuerpoTecnico debe ser una lista');
  const ids = new Set();
  for (const [i, j] of (p?.jugadores ?? []).entries()) {
    const w = `plantel jugadores[${i}]`;
    check(typeof j.nombre === 'string' && j.nombre !== '', `${w}: falta nombre`);
    if (typeof j.nombre === 'string' && j.nombre !== '') checkText(j.nombre, `${w}: nombre`);
    check(typeof j.id === 'string' && j.id !== '' && !ids.has(j.id), `${w}: id vacío o repetido`);
    ids.add(j.id);
    check(POSICIONES_PLANTEL.includes(j.posicion), `${w}: posicion debe ser ${POSICIONES_PLANTEL.join(', ')}`);
    check(j.nacimiento === null || /^\d{4}-\d{2}-\d{2}$/.test(j.nacimiento), `${w}: nacimiento debe ser AAAA-MM-DD o null`);
    // Un jugador de Primera tiene entre 14 y 50 años: otra fecha es un dato mal cargado.
    if (typeof j.nacimiento === 'string' && /^\d{4}/.test(j.nacimiento)) {
      const anio = Number(j.nacimiento.slice(0, 4));
      check(anio >= anioHoy - 50 && anio <= anioHoy - 14 && isDate(j.nacimiento), `${w}: nacimiento ${j.nacimiento} no es posible`);
    }
    check(j.altura === null || (typeof j.altura === 'number' && j.altura > 1.4 && j.altura < 2.3), `${w}: altura inválida`);
    check(j.foto === null || /^fotos\/jugadores\/[\w.-]+$/.test(j.foto), `${w}: foto inválida`);
    check(!fotos || j.foto === null || fotos.has(j.foto), `${w}: la foto ${j.foto} no está en el repo`);
    for (const k of ['nacionalidad', 'puesto']) if (j[k] !== null && j[k] !== undefined) checkText(j[k], `${w}: ${k}`);
  }
  for (const [i, c] of (p?.cuerpoTecnico ?? []).entries()) {
    check(typeof c.nombre === 'string' && c.nombre !== '' && typeof c.rol === 'string', `plantel cuerpoTecnico[${i}]: falta nombre o rol`);
    if (typeof c.nombre === 'string' && c.nombre !== '') checkText(c.nombre, `plantel cuerpoTecnico[${i}]: nombre`);
  }
  if (p?.equipo !== null && p?.equipo !== undefined) checkText(p.equipo, 'plantel: equipo');
  return errors;
}

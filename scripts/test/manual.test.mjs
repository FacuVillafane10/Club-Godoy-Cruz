// Tests de la carga manual. Correr con: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { average, buildFromManual, goleadoresManuales, parseDia, parseResultado } from '../providers/manual.mjs';
import { validateData } from '../lib/validate.mjs';

const base = () => ({
  temporada: 2027,
  torneo: 'Liga Profesional',
  fase: 'Apertura 2027',
  equipoPropio: 'GOD',
  equipos: { GOD: 'Godoy Cruz', RIV: 'River Plate', BOC: 'Boca Juniors' },
  tablas: [{
    nombre: 'Zona A',
    zonas: [{ desde: 1, hasta: 2, tipo: 'clasifica', texto: 'Clasifica' }],
    filas: [
      { equipo: 'GOD', pj: 2, g: 1, e: 1, p: 0, gf: 3, gc: 1 },
      { equipo: 'RIV', pj: 2, g: 1, e: 0, p: 1, gf: 2, gc: 2 },
      { equipo: 'BOC', pj: 2, g: 0, e: 1, p: 1, gf: 1, gc: 3 },
    ],
  }],
  partidos: [
    { fecha: 'Fecha 2', dia: '2027-01-31 19:00', local: 'RIV', visitante: 'GOD', resultado: '1-1' },
    { fecha: 'Fecha 1', dia: '2027-01-24 22:00', local: 'GOD', visitante: 'BOC', resultado: '2-0', estadio: 'Malvinas' },
    { fecha: 'Fecha 3', dia: '2027-02-07 21:30', local: 'GOD', visitante: 'RIV', resultado: null },
  ],
  goleadores: [
    { jugador: 'Jugador River', equipo: 'RIV', goles: 2 },
    { jugador: 'Agustín Auzmendi', equipo: 'GOD', goles: 2, penales: 1, pj: 2 },
  ],
  goleadoresTomba: [
    { jugador: 'Santino Andino', goles: 1 },
    { jugador: 'Agustín Auzmendi', goles: 2, penales: 1, pj: 2 },
  ],
});

test('carga válida: genera datos que pasan el validador', () => {
  const { data, errors, warnings } = buildFromManual(base());
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(validateData(data), []);
});

test('tabla: puntos calculados, orden respetado e ids estables', () => {
  const { data } = buildFromManual(base());
  const rows = data.standings.tables[0].rows;
  assert.deepEqual(rows.map((r) => [r.position, r.team.id, r.points, r.goalDiff]),
    [[1, 'godoy-cruz', 4, 2], [2, 'river-plate', 3, 0], [3, 'boca-juniors', 1, -2]]);
  assert.equal(rows[0].team.shortName, 'GOD');
  assert.equal(data.meta.team.id, 'godoy-cruz');
});

test('puntos explícitos para quitas de puntos', () => {
  const src = base();
  src.tablas[0].filas[2].pts = -2;
  const { data } = buildFromManual(src);
  assert.equal(data.standings.tables[0].rows[2].points, -2);
});

test('partidos: orden por día, estado según resultado y hora argentina', () => {
  const { data } = buildFromManual(base());
  const m = data.fixtures.matches;
  assert.deepEqual(m.map((x) => x.round), ['Fecha 1', 'Fecha 2', 'Fecha 3']);
  assert.deepEqual(m.map((x) => x.status), ['finalizado', 'finalizado', 'programado']);
  assert.equal(m[0].date, '2027-01-24T22:00:00-03:00');
  assert.deepEqual(m[0].score, { home: 2, away: 0 });
  assert.equal(data.meta.status, 'en-curso');
  assert.equal(data.meta.startsAt, '2027-01-24');
});

test('goleadores ordenados por goles con puestos compartidos', () => {
  const { data } = buildFromManual(base());
  assert.deepEqual(data.scorers.team.map((s) => [s.rank, s.player.name]), [[1, 'Agustín Auzmendi'], [2, 'Santino Andino']]);
  assert.deepEqual(data.scorers.league.map((s) => s.rank), [1, 1]);
  assert.equal(data.scorers.team[0].team.id, 'godoy-cruz');
});

test('errores claros: equipo inexistente, resultado y día mal escritos', () => {
  const src = base();
  src.partidos[0].visitante = 'GDO';
  src.partidos[1].resultado = '2 a 0';
  src.partidos[2].dia = '07/02/2027';
  const { errors } = buildFromManual(src);
  const all = errors.join('\n');
  assert.match(all, /"GDO" no está en "equipos"/);
  assert.match(all, /"resultado" debe ser "2-1" o null/);
  assert.match(all, /"dia" debe ser "AAAA-MM-DD HH:MM"/);
});

test('error si un partido no es de Godoy Cruz o si una fecha está repetida', () => {
  const src = base();
  src.partidos[2] = { fecha: 'Fecha 1', dia: '2027-02-07 21:30', local: 'RIV', visitante: 'BOC' };
  const all = buildFromManual(src).errors.join('\n');
  assert.match(all, /ni el local ni el visitante es GOD/);
  assert.match(all, /"Fecha 1" está repetida/);
});

test('advertencia si la tabla no coincide con los partidos del Tomba', () => {
  const src = base();
  src.tablas[0].filas[0].gf = 5;
  const { errors, warnings } = buildFromManual(src);
  assert.deepEqual(errors, []);
  assert.match(warnings.join('\n'), /no coincide con los partidos cargados/);
});

test('advertencia si el orden de la tabla no respeta los puntos', () => {
  const src = base();
  src.tablas[0].filas.reverse();
  assert.match(buildFromManual(src).warnings.join('\n'), /más puntos que el equipo de arriba/);
});

test('estados especiales y modo ejemplo', () => {
  const src = base();
  src.ejemplo = true;
  src.aviso = 'Datos de ejemplo';
  src.partidos[2].estado = 'postergado';
  const { data, errors } = buildFromManual(src);
  assert.deepEqual(errors, []);
  assert.equal(data.meta.status, 'ejemplo');
  assert.equal(data.meta.notice, 'Datos de ejemplo');
  assert.equal(data.fixtures.matches[2].status, 'postergado');
});

test('parsers de día y resultado', () => {
  assert.equal(parseDia('2027-03-21'), '2027-03-21T00:00:00-03:00');
  assert.equal(parseDia('21/03/2027'), null);
  assert.deepEqual(parseResultado(' 3 - 1 '), { home: 3, away: 1 });
  assert.equal(parseResultado(null), null);
  assert.equal(parseResultado('3:1'), undefined);
});

test('el archivo de carga del repo es válido', () => {
  const src = JSON.parse(readFileSync(new URL('../../data/manual/temporada-2027.json', import.meta.url), 'utf8'));
  const { data, errors } = buildFromManual(src);
  assert.deepEqual([...errors, ...validateData(data)], []);
});

const sinTomba = () => ({
  temporada: 2026,
  torneo: 'Liga Profesional',
  fase: 'Clausura 2026',
  equipoPropio: null,
  estado: 'finalizado',
  equipos: { RIV: 'River Plate', BOC: 'Boca Juniors' },
  tablas: [{ nombre: 'Zona A', filas: [
    { equipo: 'RIV', pj: 1, g: 1, e: 0, p: 0, gf: 2, gc: 1 },
    { equipo: 'BOC', pj: 1, g: 0, e: 0, p: 1, gf: 1, gc: 2 },
  ] }],
  partidos: [],
  goleadores: [{ jugador: 'Jugador River', equipo: 'RIV', goles: 2 }],
  goleadoresTomba: [],
});

test('torneo sin Godoy Cruz: meta.team null y estado indicado', () => {
  const { data, errors, warnings } = buildFromManual(sinTomba());
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(data.meta.team, null);
  assert.equal(data.meta.status, 'finalizado');
  assert.equal(data.fixtures.teamId, null);
  assert.deepEqual(validateData(data), []);
});

test('torneo sin Godoy Cruz: exige estado y no admite partidos ni goleadores del Tomba', () => {
  const src = sinTomba();
  delete src.estado;
  src.partidos = [{ fecha: 'Fecha 1', dia: '2026-02-01 20:00', local: 'RIV', visitante: 'BOC', resultado: '2-1' }];
  src.goleadoresTomba = [{ jugador: 'X', goles: 1 }];
  const all = buildFromManual(src).errors.join('\n');
  assert.match(all, /hay que indicar "estado"/);
  assert.match(all, /no se cargan "partidos"/);
  assert.match(all, /"goleadoresTomba" debe quedar vacío/);
});

test('como lo guarda el panel: campos opcionales vacíos u omitidos', () => {
  // Sin equipoPropio (el panel no guarda null) equivale a null.
  const sin = sinTomba();
  delete sin.equipoPropio;
  delete sin.partidos;
  delete sin.goleadoresTomba;
  sin.tablas[0].zonas = [];
  const r1 = buildFromManual(sin);
  assert.deepEqual(r1.errors, []);
  assert.equal(r1.data.meta.team, null);

  // Con el Tomba: estado, resultado, estadio y penales vacíos ("") no son errores.
  const src = base();
  src.partidos[0].estado = '';
  src.partidos.at(-1).resultado = '';
  src.partidos.at(-1).estadio = '   ';
  src.goleadoresTomba[0].penales = '';
  const r2 = buildFromManual(src);
  assert.deepEqual(r2.errors, []);
  assert.equal(r2.data.fixtures.matches.at(-1).venue, null);
});

test('equipoPropio mal escrito sigue siendo un error', () => {
  const src = base();
  src.equipoPropio = 'GDO';
  assert.match(buildFromManual(src).errors.join('\n'), /"equipoPropio" debe ser un código/);
});

const promedios = (filas) => ({ nombre: 'Promedios', tipo: 'promedios', temporadas: [2025, 2026],
  zonas: [{ desde: 2, hasta: 2, tipo: 'descenso', texto: 'Descenso' }], filas });

test('promedio con 3 decimales y redondeo al par en el empate exacto', () => {
  assert.equal(average(192, 105), 1.829);
  assert.equal(average(52, 64), 0.812); // 0,8125
  assert.equal(average(14, 32), 0.438); // 0,4375
  assert.equal(average(41, 32), 1.281); // 1,28125
});

test('tabla de promedios: suma, promedio y validación', () => {
  const src = sinTomba();
  src.tablas.push(promedios([
    { equipo: 'RIV', pj: 3, puntos: [4, 3] },
    { equipo: 'BOC', pj: 3, puntos: [3, 0] },
  ]));
  const { data, errors, warnings } = buildFromManual(src);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  const t = data.standings.tables[1];
  assert.equal(t.type, 'promedios');
  assert.deepEqual(t.seasons, [2025, 2026]);
  assert.deepEqual(t.rows.map((r) => [r.points, r.average]), [[7, 2.333], [3, 1]]);
  assert.deepEqual(validateData(data), []);
});

test('promedios: errores de carga y advertencia de orden', () => {
  const src = sinTomba();
  src.tablas.push(promedios([
    { equipo: 'RIV', pj: 3, puntos: [1] },
    { equipo: 'BOC', pj: 0, puntos: [3, 3] },
  ]));
  const all = buildFromManual(src).errors.join('\n');
  assert.match(all, /"puntos" debe tener un número entero por cada temporada/);
  assert.match(all, /"pj" debe ser un número entero mayor que 0/);

  const ok = sinTomba();
  ok.tablas.push(promedios([{ equipo: 'BOC', pj: 3, puntos: [0, 0] }, { equipo: 'RIV', pj: 3, puntos: [4, 3] }]));
  assert.match(buildFromManual(ok).warnings.join('\n'), /mejor promedio que el equipo de arriba/);
});

test('promedios: la última temporada se controla contra la tabla anual', () => {
  const src = sinTomba();
  src.tablas[0].nombre = 'Tabla anual';
  src.tablas.push(promedios([{ equipo: 'RIV', pj: 3, puntos: [4, 9] }, { equipo: 'BOC', pj: 3, puntos: [3, 0] }]));
  assert.match(buildFromManual(src).warnings.join('\n'), /River Plate tiene 9 pts en 2026 y 3 en "Tabla anual"/);
});

test('el archivo de carga 2026 es válido y sin advertencias', () => {
  const src = JSON.parse(readFileSync(new URL('../../data/manual/temporada-2026.json', import.meta.url), 'utf8'));
  const { data, errors, warnings } = buildFromManual(src);
  assert.deepEqual([...errors, ...validateData(data)], []);
  assert.deepEqual(warnings, []);
});

test('goleadoresManuales: solo los goleadores, con sus errores', () => {
  const { scorers, errors } = goleadoresManuales(base());
  assert.deepEqual(errors, []);
  assert.deepEqual(scorers.league.map((s) => [s.rank, s.player.name, s.goals]), [[1, 'Jugador River', 2], [1, 'Agustín Auzmendi', 2]]);
  assert.equal(scorers.team[0].team.id, 'godoy-cruz');

  // Un error en otra sección (tabla) no importa; uno en goleadores sí.
  const src = base();
  src.tablas[0].filas[0].pj = 'x';
  src.goleadores.push({ jugador: 'Sin equipo', equipo: 'XXX', goles: 1 });
  const r = goleadoresManuales(src);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /goleadores\[2\].*XXX/);

  // Datos de ejemplo: no aportan goleadores.
  assert.deepEqual(goleadoresManuales({ ...base(), ejemplo: true }).scorers.league, []);
});

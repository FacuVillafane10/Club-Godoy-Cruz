// Simulador: tablas con resultados elegidos y qué necesita un club (JavaScript/lib/simulador.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveDe, elegidosVigentes, partidosPendientes, queNecesita, simular } from '../../JavaScript/lib/simulador.js';

const eq = (id) => ({ id, name: id.toUpperCase() });
const fila = (id, position, points, played, goalsFor = 0, goalsAgainst = 0) => ({ position, team: eq(id), played, won: 0, drawn: 0, lost: 0, goalsFor, goalsAgainst, goalDiff: goalsFor - goalsAgainst, points });
const prom = (id, position, seasonPoints, played) => {
  const points = seasonPoints.reduce((a, b) => a + b, 0);
  return { position, team: eq(id), seasonPoints, points, played, average: played ? points / played : 0 };
};
const general = (rows, zones = [{ from: 1, to: 2, type: 'clasifica', label: 'Octavos de final' }]) => ({ id: 'grupo-a', name: 'Tabla', type: 'general', zones, rows });
const partido = (home, away, extra = {}) => ({ home: eq(home), away: eq(away), matchday: 1, status: 'programado', ...extra });
const orden = (t) => t.rows.map((r) => r.team.id).join('');

test('pendientes: solo fase regular sin jugar; los guardados de partidos ya jugados se descartan', () => {
  const ps = [partido('a', 'b'), partido('c', 'd', { status: 'finalizado' }), partido('a', 'c', { matchday: undefined }), partido('b', 'd', { status: 'postergado' }), partido('a', 'd', { status: 'en-juego' })];
  const pendientes = partidosPendientes(ps);
  assert.deepEqual(pendientes.map(claveDe), ['a|b', 'b|d']);
  assert.deepEqual(elegidosVigentes({ 'a|b': 'L', 'c|d': 'V', 'b|d': 'x' }, pendientes), { 'a|b': 'L' });
});

test('simular: suma puntos y goles, reordena y no toca las tablas originales', () => {
  const t = general([fila('a', 1, 6, 2, 3, 0), fila('b', 2, 4, 2, 2, 1), fila('c', 3, 4, 2, 1, 1), fila('d', 4, 1, 2, 0, 4)]);
  const copia = structuredClone(t);
  const ps = [partido('c', 'a'), partido('b', 'd')];
  assert.equal(simular([t], ps, {})[0], t);
  const [r] = simular([t], ps, { 'c|a': 'L', 'b|d': 'E' });
  assert.equal(orden(r), 'cabd'); // c 7; a 6; b 5; d 2
  assert.deepEqual(r.rows.map((x) => [x.position, x.points, x.played, x.goalDiff]), [[1, 7, 3, 1], [2, 6, 3, 2], [3, 5, 3, 1], [4, 2, 3, -4]]);
  assert.deepEqual([r.rows[0].won, r.rows[1].lost, r.rows[2].drawn], [1, 1, 1]);
  assert.deepEqual(t, copia);
});

test('simular: iguales en puntos, diferencia y goles conservan el orden que tenían', () => {
  const t = general([fila('a', 1, 0, 0), fila('b', 2, 0, 0), fila('c', 3, 0, 0), fila('d', 4, 0, 0)]);
  const [r] = simular([t], [partido('a', 'b'), partido('c', 'd')], { 'a|b': 'E', 'c|d': 'V' });
  assert.equal(orden(r), 'dabc');
});

const anual = (rows) => ({ id: 'tabla-anual', name: 'Tabla anual', type: 'general', zones: [{ from: rows.length, to: rows.length, type: 'descenso', label: 'Descenso' }], rows });
const promedios = (rows, from = rows.length) => ({ id: 'promedios', name: 'Promedios', type: 'promedios', seasons: [2026, 2027], zones: [{ from, to: rows.length, type: 'descenso', label: 'Descenso' }], rows });

test('promedios: suma a la temporada actual; si el último es el mismo que en la anual, bajan dos por la anual', () => {
  const an = anual([fila('a', 1, 3, 1), fila('b', 2, 3, 1), fila('c', 3, 1, 1), fila('d', 4, 0, 1)]);
  const pr = promedios([prom('a', 1, [50, 3], 31), prom('b', 2, [40, 3], 31), prom('d', 3, [30, 0], 31), prom('c', 4, [20, 1], 31)]);
  const ps = [partido('c', 'a'), partido('d', 'b')];
  // Gana c: sigue último en promedios y d último en la anual. Uno por cada tabla.
  const uno = simular([an, pr], ps, { 'c|a': 'L' });
  assert.deepEqual(uno[1].rows.find((r) => r.team.id === 'c').seasonPoints, [20, 4]);
  assert.equal(uno[1].rows.at(-1).average, 24 / 32);
  assert.deepEqual(uno.map((t) => t.zones[0].from), [4, 4]);
  // Gana d y pierde c: c es último en las dos. El otro descenso es del anteúltimo de la anual.
  const dos = simular([an, pr], ps, { 'c|a': 'V', 'd|b': 'L' });
  assert.deepEqual(dos.map((t) => orden(t).at(-1)), ['c', 'c']);
  assert.deepEqual(dos.map((t) => t.zones[0].from), [3, 4]);
  assert.equal(an.zones[0].from, 4);
  // Si los datos ya venían con el lugar corrido y dejan de coincidir, vuelve a uno.
  const an2 = { ...anual([fila('a', 1, 3, 1), fila('b', 2, 3, 1), fila('d', 3, 1, 1), fila('c', 4, 0, 1)]), zones: [{ from: 3, to: 4, type: 'descenso', label: 'Descenso' }] };
  assert.equal(simular([an2, pr], ps, { 'c|a': 'L' })[0].zones[0].from, 4);
  assert.equal(simular([an2, pr], ps, { 'c|a': 'V' })[0].zones[0].from, 3);
});

test('salvarse por la anual: el anteúltimo no está asegurado mientras se pueda correr el descenso', () => {
  const rows = [fila('a', 1, 20, 10), fila('b', 2, 10, 10), fila('c', 3, 1, 10)];
  const pr = promedios([prom('a', 1, [50, 20], 40), prom('b', 2, [40, 10], 40), prom('c', 3, [10, 1], 40)]);
  const de = (id, ...t) => queNecesita(t, id, { torneo: 11, anio: 11 })[0].estado;
  assert.equal(de('b', anual(rows)), 'asegurado'); // sin promedios baja uno solo
  const corrida = { ...anual(rows), zones: [{ from: 2, to: 3, type: 'descenso', label: 'Descenso' }] };
  assert.equal(de('b', corrida, pr), 'fuera');
  assert.equal(de('a', corrida, pr), 'asegurado');
  assert.equal(de('c', corrida, pr), 'imposible');
});

const estado = (rows, id, torneo) => queNecesita([general(rows)], id, { torneo, anio: 30 })[0];

test('entrar: asegurado, imposible, adentro y afuera', () => {
  const rows = [fila('a', 1, 10, 4), fila('b', 2, 7, 4), fila('c', 3, 4, 4), fila('d', 4, 1, 4)];
  // Torneo de 5 fechas: a cada uno le queda un partido.
  assert.equal(estado(rows, 'a', 5).estado, 'asegurado');
  assert.equal(estado(rows, 'd', 5).estado, 'imposible');
  // c llega a 7, los mismos que b: nadie lo tiene cerrado.
  assert.deepEqual(estado(rows, 'b', 5), { tabla: 'Tabla', objetivo: 'Octavos de final', estado: 'dentro', texto: 'Entra, con 3 puntos sobre el 3°.' });
  assert.match(estado(rows, 'c', 5).texto, /Está a 3 puntos del 2°/);
  // Sin partidos y con igualdad en puntos, manda la posición.
  const iguales = [fila('a', 1, 9, 5), fila('b', 2, 7, 5, 3), fila('c', 3, 7, 5, 1), fila('d', 4, 1, 5)];
  assert.equal(estado(iguales, 'b', 5).estado, 'asegurado');
  assert.equal(estado(iguales, 'c', 5).estado, 'imposible');
});

test('entrar: la estimación sale del ritmo del último que entra, desde el quinto partido', () => {
  const rows = [fila('a', 1, 12, 5), fila('b', 2, 9, 5), fila('c', 3, 6, 5), fila('d', 4, 2, 5)];
  // b: 9 en 5 → 18 en 10. A c le faltan 12 en 5 partidos.
  assert.equal(estado(rows, 'c', 10).texto, 'Está a 3 puntos del 2°. A este ritmo se entraría con unos 18: le faltan 12 en 5 partidos.');
  // El líder se compara con el que lo corre (c, 6 en 5 → 12), no con su propio ritmo.
  assert.equal(estado(rows, 'a', 10).texto, 'Entra, con 6 puntos sobre el 3°. A este ritmo se entraría con unos 12, y ya los tiene.');
  assert.match(estado(rows, 'd', 10).texto, /aflojen/);
  const pocos = rows.map((r) => ({ ...r, played: 4 }));
  assert.doesNotMatch(estado(pocos, 'c', 10).texto, /ritmo/);
});

test('nunca da por asegurado o imposible algo que un resultado todavía puede cambiar', () => {
  // Todas las combinaciones de los cuatro partidos que faltan, contra lo que dice cada tabla.
  const rows = [fila('a', 1, 6, 2, 4), fila('b', 2, 4, 2, 3), fila('c', 3, 2, 2, 2), fila('d', 4, 0, 2, 1)];
  const zones = [{ from: 1, to: 2, type: 'clasifica', label: 'Octavos de final' }, { from: 4, to: 4, type: 'descenso', label: 'Descenso' }];
  const ps = [partido('a', 'c'), partido('b', 'd'), partido('d', 'a'), partido('c', 'b')];
  for (let previa = 0; previa < 9; previa += 1) {
    const puestos = { [claveDe(ps[0])]: 'LEV'[previa % 3], [claveDe(ps[1])]: 'LEV'[Math.floor(previa / 3)] };
    const t = simular([general(rows, zones)], ps, puestos)[0];
    const resto = ps.slice(2);
    const finales = [...'LEV'].flatMap((x) => [...'LEV'].map((y) => simular([t], resto, { [claveDe(resto[0])]: x, [claveDe(resto[1])]: y })[0]));
    for (const id of 'abcd') {
      const [entrar, salvarse] = queNecesita([t], id, { torneo: 4, anio: 4 });
      const pos = finales.map((f) => f.rows.find((r) => r.team.id === id).position);
      if (entrar.estado === 'asegurado') assert.ok(pos.every((p) => p <= 2), `${id} ${pos}`);
      if (entrar.estado === 'imposible') assert.ok(pos.every((p) => p > 2), `${id} ${pos}`);
      if (salvarse.estado === 'asegurado') assert.ok(pos.every((p) => p < 4), `${id} ${pos}`);
      if (salvarse.estado === 'imposible') assert.ok(pos.every((p) => p === 4), `${id} ${pos}`);
    }
  }
});

test('salvarse: anual y promedios cuentan las fechas de todo el año', () => {
  const an = anual([fila('a', 1, 9, 4), fila('b', 2, 6, 4), fila('c', 3, 3, 4), fila('d', 4, 1, 4)]);
  const pr = promedios([prom('a', 1, [50, 9], 34), prom('b', 2, [40, 6], 34), prom('c', 3, [30, 3], 34), prom('d', 4, [28, 1], 34)]);
  const de = (id, fechas) => queNecesita([an, pr], id, { torneo: 15, anio: fechas });
  assert.deepEqual(de('d', 30).map((x) => [x.tabla, x.estado, x.texto]), [
    ['Tabla anual', 'fuera', 'Desciende: está a 2 puntos de salir.'],
    ['Promedios', 'fuera', 'Desciende: está a unos 4 puntos de salir.'],
  ]);
  assert.equal(de('a', 5)[0].estado, 'asegurado'); // a c y a d les queda uno: llegan a 6 y a 4
  assert.equal(de('a', 30)[0].estado, 'dentro');
  const nuevo = queNecesita([anual([fila('a', 1, 0, 0), fila('b', 2, 0, 0)])], 'b', { torneo: 15, anio: 30 });
  assert.deepEqual(nuevo.map((x) => x.estado), ['pendiente']);
});

test('salvarse: una igualdad final en el límite va a partido desempate', () => {
  const an = anual([fila('a', 1, 9, 5), fila('b', 2, 4, 5, 3), fila('c', 3, 4, 5, 1)]);
  const de = (id) => queNecesita([an], id, { torneo: 5, anio: 5 })[0];
  assert.deepEqual([de('a').estado, de('b').estado, de('c').estado], ['asegurado', 'pendiente', 'pendiente']);
  assert.match(de('c').texto, /partido desempate/);
});

test('copas por la anual: los cupos se corren, así que no da a nadie por afuera', () => {
  const zones = [{ from: 1, to: 1, type: 'clasifica', label: 'Campeón de Liga' }, { from: 2, to: 2, type: 'clasifica', label: 'Copa Libertadores (Fase de grupos)' }];
  const an = { ...anual([fila('a', 1, 30, 10), fila('b', 2, 25, 10), fila('c', 3, 5, 10)]), zones };
  const [campeon, copa] = queNecesita([an], 'c', { torneo: 5, anio: 11 });
  assert.equal(campeon.estado, 'imposible');
  assert.deepEqual([copa.objetivo, copa.estado], ['Copa Libertadores', 'fuera']);
  assert.match(copa.texto, /corran los cupos/);
});

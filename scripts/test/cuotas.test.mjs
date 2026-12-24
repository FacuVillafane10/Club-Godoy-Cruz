// Tests de las cuotas: cruce de The Odds API con ESPN (scripts/lib/cuotas.mjs) y lo que muestra
// la página (JavaScript/lib/cuotas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  combinarCuotas, cruzarCuotas, cuotasDelEvento, parecido, tienePartidosPronto, tocaConsultar,
} from '../lib/cuotas.mjs';
import { cuotaVisible, formatoCuota } from '../../JavaScript/lib/cuotas.js';

const partido = (id, home, away, date, status = 'programado') => ({
  id, date, status, home: { id: home, name: home }, away: { id: away, name: away },
});
const casa = (l, e, v, home, away) => ({
  key: `casa-${l}`,
  markets: [{ key: 'h2h', outcomes: [{ name: home, price: l }, { name: 'Draw', price: e }, { name: away, price: v }] }],
});
const evento = (home, away, commence, precios) => ({
  home_team: home, away_team: away, commence_time: commence,
  bookmakers: precios.map(([l, e, v]) => casa(l, e, v, home, away)),
});

test('parecido: sin tildes ni relleno, y prefijos largos', () => {
  assert.equal(parecido('Atletico Tucuman', 'Atlético Tucumán').c, 1);
  assert.equal(parecido('Hamburger SV', 'Hamburg SV').c, 1);
  assert.equal(parecido('Manchester United', 'Manchester City').c, 0.5);
  assert.ok(parecido('Independiente', 'Independiente').j > parecido('Independiente', 'Independiente Rivadavia').j);
});

test('cuotasDelEvento: mediana entre casas, sin las que no tienen las tres', () => {
  const ev = evento('River Plate', 'Belgrano', '2026-12-19T19:30:00Z', [[1.7, 3.4, 5], [1.8, 3.5, 4.6], [1.75, 3.3, 5.2]]);
  ev.bookmakers.push({ key: 'incompleta', markets: [{ key: 'h2h', outcomes: [{ name: 'River Plate', price: 1.5 }] }] });
  assert.deepEqual(cuotasDelEvento(ev), { l: 1.75, e: 3.4, v: 5, casas: 3 });
  assert.equal(cuotasDelEvento({ ...ev, bookmakers: [] }), null);
});

test('cruzarCuotas: por nombres y horario, con otros nombres y local/visitante invertidos', () => {
  const partidos = [
    partido('1', 'River Plate', 'Belgrano', '2026-12-19T16:30:00-03:00'),
    partido('2', 'Gimnasia y Esgrima (LP)', 'Estudiantes (LP)', '2026-12-20T17:00:00-03:00'),
    partido('3', 'Independiente Rivadavia', 'Talleres', '2026-12-20T19:00:00-03:00'),
    partido('4', 'Independiente', 'Huracán', '2026-12-20T21:00:00-03:00'),
    partido('5', 'Boca Juniors', 'Lanús', '2026-12-10T21:00:00-03:00', 'finalizado'),
    partido('6', 'Internazionale', 'Juventus', '2026-12-21T16:45:00-03:00'),
    partido('7', 'Deportivo', 'Real Madrid', '2026-12-20T17:00:00-03:00'),
  ];
  const eventos = [
    evento('River Plate', 'Belgrano', '2026-12-19T19:30:00Z', [[1.7, 3.4, 5]]),
    evento('Gimnasia La Plata', 'Estudiantes de La Plata', '2026-12-20T20:00:00Z', [[2.9, 3, 2.6]]),
    evento('Huracan', 'Independiente', '2026-12-21T00:00:00Z', [[3.1, 3, 2.4]]), // al revés que ESPN
    evento('Boca Juniors', 'Lanus', '2026-12-10T21:00:00Z', [[1.5, 4, 6]]), // ya jugado
    evento('Inter Milan', 'Juventus', '2026-12-21T19:45:00Z', [[2, 3.3, 3.8]]),
    evento('Barracas Central', 'Platense', '2026-12-22T19:00:00Z', [[2.5, 3, 3]]), // no está en ESPN
    evento('Deportivo La Coruña', 'Real Madrid', '2026-12-20T20:00:00Z', [[11, 7, 1.22]]),
  ];
  const { cuotas, sinCruzar } = cruzarCuotas(eventos, partidos);
  assert.deepEqual(cuotas['1'], { l: 1.7, e: 3.4, v: 5, casas: 1 });
  assert.deepEqual(cuotas['2'], { l: 2.9, e: 3, v: 2.6, casas: 1 });
  assert.deepEqual(cuotas['4'], { l: 2.4, e: 3, v: 3.1, casas: 1 });
  assert.equal(cuotas['3'], undefined);
  assert.equal(cuotas['5'], undefined);
  assert.deepEqual(cuotas['6'], { l: 2, e: 3.3, v: 3.8, casas: 1 });
  assert.deepEqual(cuotas['7'], { l: 11, e: 7, v: 1.22, casas: 1 });
  assert.deepEqual(sinCruzar, ['Boca Juniors - Lanus', 'Barracas Central - Platense']);
});

test('combinarCuotas: las de partidos ya empezados quedan como estaban y las nuevas pisan solo a los por empezar', () => {
  const ahora = new Date('2026-12-19T15:00:00Z');
  const partidos = [
    partido('1', 'A', 'B', '2026-12-19T19:00:00Z'),
    partido('2', 'C', 'D', '2026-12-19T14:00:00Z', 'en-juego'),
    partido('3', 'E', 'F', '2026-12-10T19:00:00Z', 'finalizado'),
    partido('4', 'G', 'H', '2026-09-01T19:00:00Z', 'finalizado'), // hace más de 60 días
  ];
  const viejas = { 1: { l: 2, e: 3, v: 4, at: 'x' }, 2: { l: 1.5, e: 4, v: 6, at: 'y' }, 3: { l: 2.2, e: 3, v: 3.1, at: 'z' }, 4: { l: 1, e: 1, v: 1 }, 9: { l: 1, e: 1, v: 1 } };
  const nuevas = { 1: { l: 2.1, e: 3, v: 3.9, casas: 4 }, 2: { l: 1.1, e: 9, v: 20, casas: 4 } };
  assert.deepEqual(combinarCuotas(viejas, nuevas, partidos, ahora), {
    1: { l: 2.1, e: 3, v: 3.9, casas: 4, at: ahora.toISOString() },
    2: { l: 1.5, e: 4, v: 6, at: 'y' },
    3: { l: 2.2, e: 3, v: 3.1, at: 'z' },
  });
});

test('tienePartidosPronto', () => {
  const ahora = new Date('2026-12-19T15:00:00Z');
  assert.equal(tienePartidosPronto([partido('1', 'A', 'B', '2026-12-21T19:00:00Z')], 3, ahora), true);
  assert.equal(tienePartidosPronto([partido('1', 'A', 'B', '2026-12-25T19:00:00Z')], 3, ahora), false);
  assert.equal(tienePartidosPronto([partido('1', 'A', 'B', '2026-12-20T19:00:00Z', 'postergado')], 3, ahora), false);
});

test('página: cuotas de antes del inicio también en partidos jugados, no en postergados', () => {
  const cuotas = { partidos: { 1: { l: 1.7, e: 3.4, v: 5 } } };
  assert.deepEqual(cuotaVisible(cuotas, partido('1', 'A', 'B', '2026-12-19T19:00:00Z')), { l: 1.7, e: 3.4, v: 5 });
  assert.deepEqual(cuotaVisible(cuotas, partido('1', 'A', 'B', '2026-12-19T19:00:00Z', 'en-juego')), { l: 1.7, e: 3.4, v: 5 });
  assert.deepEqual(cuotaVisible(cuotas, partido('1', 'A', 'B', '2026-12-19T19:00:00Z', 'finalizado')), { l: 1.7, e: 3.4, v: 5 });
  assert.equal(cuotaVisible(cuotas, partido('1', 'A', 'B', '2026-12-19T19:00:00Z', 'postergado')), null);
  assert.equal(cuotaVisible(cuotas, partido('2', 'A', 'B', '2026-12-19T19:00:00Z')), null);
  assert.equal(cuotaVisible(null, partido('1', 'A', 'B', '2026-12-19T19:00:00Z')), null);
  assert.equal(formatoCuota(1.7), '1,70');
  assert.equal(formatoCuota(12), '12,00');
});

test('tocaConsultar: a las 20 horas de la última consulta, sin depender de la hora', () => {
  const ultima = '2026-12-20T12:51:37.674Z';
  assert.equal(tocaConsultar(ultima, new Date('2026-12-21T05:00:00Z')), false);
  assert.equal(tocaConsultar(ultima, new Date('2026-12-21T11:11:00Z')), true);
  assert.equal(tocaConsultar(undefined, new Date()), true);
});

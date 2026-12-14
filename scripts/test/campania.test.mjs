// Tests de la campaña y los filtros de Jugados (JavaScript/lib/campania.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FILTRO_INICIAL, condicionDe, conteosFiltro, filtrarPartidos, normalizarFiltro, resultadoDe, resumenCampania,
} from '../../JavaScript/lib/campania.js';

const esTomba = (t) => t?.id === 'godoy-cruz';
const equipo = (id) => ({ id, name: id });
const tomba = equipo('godoy-cruz');
const rival = equipo('rival');
const partido = (id, local, [gl, gv], status = 'finalizado') => ({
  id, status, date: '2026-03-01T21:00:00-03:00',
  home: local ? tomba : rival, away: local ? rival : tomba,
  score: status === 'programado' ? null : { home: gl, away: gv },
});

// Local: ganó 2-0, empató 1-1, perdió 0-1. Visitante: ganó 1-3, perdió 2-0.
const jugados = [
  partido('L-g', true, [2, 0]),
  partido('L-e', true, [1, 1]),
  partido('L-p', true, [0, 1]),
  partido('V-g', false, [1, 3]),
  partido('V-p', false, [2, 0]),
];
const ids = (ms) => ms.map((m) => m.id);

test('resultadoDe: desde el lado del Tomba, de local y de visitante', () => {
  assert.deepEqual(jugados.map((m) => resultadoDe(m, esTomba)), ['g', 'e', 'p', 'g', 'p']);
});

test('resultadoDe: null si no terminó, no tiene marcador o no lo jugó el Tomba', () => {
  assert.equal(resultadoDe(partido('x', true, [0, 0], 'programado'), esTomba), null);
  assert.equal(resultadoDe({ ...partido('x', true, [1, 0]), status: 'en-juego' }, esTomba), null);
  assert.equal(resultadoDe({ ...partido('x', true, [1, 0]), score: null }, esTomba), null);
  assert.equal(resultadoDe({ ...partido('x', true, [1, 0]), home: equipo('otro') }, esTomba), null);
});

test('condicionDe: local, visitante o null', () => {
  assert.equal(condicionDe(jugados[0], esTomba), 'local');
  assert.equal(condicionDe(jugados[3], esTomba), 'visitante');
  assert.equal(condicionDe({ home: rival, away: equipo('otro') }, esTomba), null);
});

test('filtrarPartidos: sin filtro quedan todos, en el mismo orden', () => {
  assert.deepEqual(ids(filtrarPartidos(jugados, FILTRO_INICIAL, esTomba)), ids(jugados));
});

test('filtrarPartidos: por cancha', () => {
  assert.deepEqual(ids(filtrarPartidos(jugados, { lugar: 'local' }, esTomba)), ['L-g', 'L-e', 'L-p']);
  assert.deepEqual(ids(filtrarPartidos(jugados, { lugar: 'visitante' }, esTomba)), ['V-g', 'V-p']);
});

test('filtrarPartidos: por resultado', () => {
  assert.deepEqual(ids(filtrarPartidos(jugados, { resultado: 'g' }, esTomba)), ['L-g', 'V-g']);
  assert.deepEqual(ids(filtrarPartidos(jugados, { resultado: 'e' }, esTomba)), ['L-e']);
  assert.deepEqual(ids(filtrarPartidos(jugados, { resultado: 'p' }, esTomba)), ['L-p', 'V-p']);
});

test('filtrarPartidos: cancha y resultado se combinan', () => {
  assert.deepEqual(ids(filtrarPartidos(jugados, { lugar: 'visitante', resultado: 'p' }, esTomba)), ['V-p']);
  assert.deepEqual(filtrarPartidos(jugados, { lugar: 'visitante', resultado: 'e' }, esTomba), []);
});

test('normalizarFiltro: un valor desconocido vuelve a todos', () => {
  assert.deepEqual(normalizarFiltro(), { lugar: 'todos', resultado: 'todos' });
  assert.deepEqual(normalizarFiltro({ lugar: 'neutral', resultado: 'x' }), { lugar: 'todos', resultado: 'todos' });
  assert.deepEqual(normalizarFiltro({ lugar: 'local', resultado: 'g' }), { lugar: 'local', resultado: 'g' });
});

test('conteosFiltro: cada opción cuenta respetando la del otro grupo', () => {
  assert.deepEqual(conteosFiltro(jugados, FILTRO_INICIAL, esTomba), {
    lugar: { todos: 5, local: 3, visitante: 2 },
    resultado: { todos: 5, g: 2, e: 1, p: 2 },
  });
  assert.deepEqual(conteosFiltro(jugados, { lugar: 'visitante', resultado: 'g' }, esTomba), {
    lugar: { todos: 2, local: 1, visitante: 1 },
    resultado: { todos: 2, g: 1, e: 0, p: 1 },
  });
});

test('resumenCampania: total y separada en local y visitante', () => {
  const r = resumenCampania([...jugados, partido('prox', true, [0, 0], 'programado')], esTomba);
  assert.deepEqual(r.local, { pj: 3, g: 1, e: 1, p: 1, gf: 3, gc: 2 });
  assert.deepEqual(r.visitante, { pj: 2, g: 1, e: 0, p: 1, gf: 3, gc: 3 });
  assert.deepEqual(r.total, { pj: 5, g: 2, e: 1, p: 2, gf: 6, gc: 5 });
});

test('resumenCampania: sin partidos terminados todo queda en cero', () => {
  const cero = { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 };
  assert.deepEqual(resumenCampania([partido('prox', true, [0, 0], 'programado')], esTomba),
    { total: cero, local: cero, visitante: cero });
});

test('con los datos publicados: local + visitante = total, y los filtros suman igual', () => {
  const f = JSON.parse(readFileSync(new URL('../../data/nacional/fixtures.json', import.meta.url)));
  const delTomba = (t) => t?.id === f.teamId;
  const fin = f.matches.filter((m) => m.status === 'finalizado');
  const { total, local, visitante } = resumenCampania(fin, delTomba);
  for (const k of ['pj', 'g', 'e', 'p', 'gf', 'gc']) assert.equal(local[k] + visitante[k], total[k], k);
  const c = conteosFiltro(fin, FILTRO_INICIAL, delTomba);
  assert.equal(c.lugar.local + c.lugar.visitante, c.lugar.todos);
  assert.equal(c.resultado.g + c.resultado.e + c.resultado.p, c.resultado.todos);
  assert.equal(c.lugar.todos, total.pj);
});

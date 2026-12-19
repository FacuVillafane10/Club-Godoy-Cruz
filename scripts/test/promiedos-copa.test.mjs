// Tests de las copas de Promiedos (Trofeo de Campeones), con respuestas armadas según las reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoDe, juegoAPartido, makeMapperPromiedos, normalizarCopa } from '../providers/promiedos-copa.mjs';
import { validateData } from '../lib/validate.mjs';

const equipo = (name, url_name) => ({ name, short_name: name, url_name, id: url_name });
const RIVER = equipo('River Plate', 'river-plate');
const BELGRANO = equipo('Belgrano', 'belgrano');
const logos = new Set(['RIV', 'BEL']);
const mapTeam = makeMapperPromiedos(logos);

const PAGINA = {
  league: { name: 'Trofeo de Campeones', id: 'hcif' },
  brackets: { stages: [{ name: 'Final', groups: [{ games: [{ id: 'ejcbefb' }] }] }] },
  games: { filters: [{ name: 'Partidos actuales', key: 'latest' }] },
};
const programado = { id: 'ejcbefb', teams: [RIVER, BELGRANO], status: { enum: 1, name: 'Prog.' }, start_time: '19-12-2026 16:30' };

test('estadoDe: programado, terminado, en juego, aplazado', () => {
  assert.equal(estadoDe({ enum: 1, name: 'Prog.' }), 'programado');
  assert.equal(estadoDe({ enum: 3, name: 'Finalizado' }), 'finalizado');
  assert.equal(estadoDe({ enum: 3, name: 'Por penales' }), 'finalizado');
  assert.equal(estadoDe({ enum: 2, name: '1T' }), 'en-juego');
  assert.equal(estadoDe({ enum: 1, name: 'Aplazado' }), 'postergado');
});

test('mapTeam: mismo id y escudo que las ligas', () => {
  assert.deepEqual(mapTeam(RIVER), { id: 'river-plate', name: 'River Plate', shortName: 'RIV', logo: 'fotos/escudos/RIV.png' });
  const nuevo = mapTeam(equipo('Club Nuevo', 'club-nuevo'));
  assert.equal(nuevo.id, 'club-nuevo');
  assert.equal(nuevo.logo, null);
});

test('la hora del servidor se pasa a la argentina (+3 h)', () => {
  const m = juegoAPartido(programado, mapTeam, 'Final');
  assert.equal(m.date, '2026-12-19T19:30:00-03:00');
  assert.equal(m.score, null);
  assert.equal(m.round, 'Final');
});

test('partido terminado por penales: resultado y detalle como los de ESPN', () => {
  const m = juegoAPartido({ ...programado, status: { enum: 3, name: 'Por penales' }, scores: [0, 0], penalties: [4, 2] }, mapTeam);
  assert.deepEqual(m.score, { home: 0, away: 0 });
  assert.equal(m.status, 'finalizado');
  assert.equal(m.detail, 'River Plate ganó 4-2 en los penales');
});

test('normalizarCopa: pasa la validación de data/ y usa la fase de la página', () => {
  const data = normalizarCopa({ pagina: PAGINA, rondas: [{ filtro: 'Partidos actuales', body: { games: [programado] } }], mapTeam, now: new Date('2026-12-19T12:00:00Z') });
  assert.deepEqual(validateData(data), []);
  assert.equal(data.meta.competition.id, 'promiedos-hcif');
  assert.equal(data.meta.season, 2026);
  assert.equal(data.fixtures.league.name, 'Trofeo de Campeones 2026');
  assert.equal(data.fixtures.league.matches[0].round, 'Final');
  assert.deepEqual(data.standings.tables, []);
});

test('normalizarCopa: falla con un mensaje claro si cambia la forma', () => {
  assert.throws(() => normalizarCopa({ pagina: {}, rondas: [], mapTeam }), /league\.name/);
  assert.throws(() => normalizarCopa({ pagina: PAGINA, rondas: [{ filtro: 'x', body: {} }], mapTeam }), /games/);
  assert.throws(() => normalizarCopa({ pagina: PAGINA, rondas: [{ filtro: 'x', body: { games: [] } }], mapTeam }), /no hay partidos/);
});

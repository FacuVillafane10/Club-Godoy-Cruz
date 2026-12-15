// Tests de las correcciones de goles mal asignados (scripts/lib/correcciones.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corregirGoleadores, corregirPartidos } from '../lib/correcciones.mjs';
import { withRanks } from '../lib/output.mjs';

const GOD = { id: 'godoy-cruz', name: 'Godoy Cruz' };
const OTRO = { id: 'otro', name: 'Otro' };
const g = (name, goals, team = GOD) => ({ player: { id: name, name, photo: null }, team, goals, penalties: 0, played: null });

const C = {
  partido: '1', minuto: "86'",
  de: { espn: 'M. Pino', promiedos: 'Martín Pino', goles: 21 },
  a: { espn: 'V. Poggi', promiedos: 'Vicente Poggi', goles: 7 },
};

const partido = () => ({ id: '1', goals: [{ team: 'away', player: 'G. Sánchez', minute: "59'" }, { team: 'home', player: 'M. Pino', minute: "86'" }] });

test('partidos: pasa el gol al jugador correcto en las dos listas', () => {
  const tomba = partido();
  const liga = partido();
  assert.deepEqual(corregirPartidos([tomba, liga], [C]), []);
  assert.equal(tomba.goals[1].player, 'V. Poggi');
  assert.equal(liga.goals[1].player, 'V. Poggi');
  assert.equal(tomba.goals[0].player, 'G. Sánchez');
});

test('partidos: ya corregido (o corregido en ESPN) no avisa; sin el gol, avisa', () => {
  const m = partido();
  corregirPartidos([m], [C]);
  assert.deepEqual(corregirPartidos([m], [C]), []);
  const otro = { id: '1', goals: [{ team: 'home', player: 'X. Otro', minute: "86'" }] };
  assert.equal(corregirPartidos([otro], [C]).length, 1);
  assert.deepEqual(corregirPartidos([{ id: '2', goals: [] }], [C]), [], 'partido de otra temporada: nada que hacer');
});

test('goleadores: resta y suma, reordena y recalcula posiciones', () => {
  const scorers = {
    schemaVersion: 1,
    league: withRanks([g('Martín Pino', 21), g('Fulano', 9, OTRO), g('Mengano', 8, OTRO)]),
    team: withRanks([g('Martín Pino', 21), g('Axel Rodríguez', 8), g('Vicente Poggi', 7)]),
  };
  const { scorers: s, avisos } = corregirGoleadores(scorers, [C], { limit: 3 });
  assert.deepEqual(avisos, []);
  assert.deepEqual(s.team.map((x) => [x.rank, x.player.name, x.goals]), [
    [1, 'Martín Pino', 20], [2, 'Axel Rodríguez', 8], [2, 'Vicente Poggi', 8],
  ]);
  // Poggi entra en el torneo con 8, empatado con Mengano, que estaba antes: queda afuera por el límite.
  assert.deepEqual(s.league.map((x) => [x.rank, x.player.name, x.goals]), [
    [1, 'Martín Pino', 20], [2, 'Fulano', 9], [3, 'Mengano', 8],
  ]);
  assert.equal(scorers.team[0].goals, 21, 'no modifica lo recibido');
});

test('goleadores: si Promiedos ya no tiene el error, no se aplica y avisa', () => {
  const scorers = { schemaVersion: 1, league: [], team: withRanks([g('Martín Pino', 20), g('Vicente Poggi', 8)]) };
  const { scorers: s, avisos } = corregirGoleadores(scorers, [C]);
  assert.deepEqual(s.team.map((x) => x.goals), [20, 8]);
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /ya no le da 21 a Martín Pino/);
});

test('goleadores: corrección a medias de Promiedos (solo sumó a Poggi)', () => {
  const scorers = { schemaVersion: 1, league: [], team: withRanks([g('Martín Pino', 21), g('Vicente Poggi', 8)]) };
  const { scorers: s, avisos } = corregirGoleadores(scorers, [C]);
  assert.deepEqual(s.team.map((x) => [x.player.name, x.goals]), [['Martín Pino', 20], ['Vicente Poggi', 8]]);
  assert.equal(avisos.length, 1);
});

test('goleadores: el Tomba no juega el torneo (sin lista del Tomba) no avisa', () => {
  const scorers = { schemaVersion: 1, league: withRanks([g('Fulano', 9, OTRO)]), team: [] };
  const { avisos } = corregirGoleadores(scorers, [C]);
  assert.deepEqual(avisos, []);
});

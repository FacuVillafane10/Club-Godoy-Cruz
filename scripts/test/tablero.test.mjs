// Tests de lo que el tablero de la portada anuncia al lector de pantalla durante un partido en
// vivo (JavaScript/home/renderTablero.js, cambioEnVivo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambioEnVivo } from '../../JavaScript/home/renderTablero.js';

const equipo = (id, name) => ({ id, name });
const partido = (status, score = null) => ({
  id: '1', status, score,
  home: equipo('godoy-cruz', 'Godoy Cruz'), away: equipo('boca-juniors', 'Boca Juniors'),
});
const antes = (status, score = null) => ({ status, score });

test('la primera vez que se ve un partido no se anuncia nada', () => {
  assert.equal(cambioEnVivo(undefined, partido('en-juego', { home: 1, away: 0 })), null);
});

test('empieza, gol, gol anulado y final', () => {
  assert.equal(cambioEnVivo(antes('programado'), partido('en-juego', { home: 0, away: 0 })), 'Empezó Godoy Cruz contra Boca Juniors.');
  assert.equal(cambioEnVivo(antes('en-juego', { home: 0, away: 0 }), partido('en-juego', { home: 1, away: 0 })), 'Gol. Godoy Cruz 1, Boca Juniors 0.');
  assert.equal(cambioEnVivo(antes('en-juego', { home: 1, away: 0 }), partido('en-juego', { home: 0, away: 0 })), 'Marcador: Godoy Cruz 0, Boca Juniors 0.');
  assert.equal(cambioEnVivo(antes('en-juego', { home: 2, away: 1 }), partido('finalizado', { home: 2, away: 1 })), 'Terminó. Godoy Cruz 2, Boca Juniors 1.');
});

test('sin cambios, o solo el minuto, no se anuncia', () => {
  assert.equal(cambioEnVivo(antes('en-juego', { home: 1, away: 1 }), partido('en-juego', { home: 1, away: 1 })), null);
  assert.equal(cambioEnVivo(antes('finalizado', { home: 1, away: 1 }), partido('finalizado', { home: 1, away: 1 })), null);
  assert.equal(cambioEnVivo(antes('programado'), partido('programado')), null);
});

// Duelo (JavaScript/lib/duelo.js): colores legibles y distintos, qué partido abre la portada, días que
// faltan y el marcador que queda al tocar un equipo en el prode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLUBES } from '../../JavaScript/lib/clubes.js';
import { contraste } from '../../JavaScript/lib/club.js';
import { DISTANCIA_MINIMA, coloresDuelo, diasHasta, distancia, partidosDuelo, rondaInicial, tocarPronostico, vaGanando } from '../../JavaScript/lib/duelo.js';
import { MAX_GOLES } from '../../JavaScript/lib/prode.js';

test('colores: en cualquier cruce se distinguen y el texto se lee (AA)', () => {
  const ids = [...Object.keys(CLUBES), 'no-existe'];
  for (const l of ids) {
    for (const v of ids) {
      if (l === v) continue;
      const { local, visita } = coloresDuelo(l, v);
      assert.ok(distancia(local.fondo, visita.fondo) >= DISTANCIA_MINIMA, `${l} - ${v}: ${local.fondo} y ${visita.fondo} se confunden`);
      for (const x of [local, visita]) assert.ok(contraste(x.fondo, x.tinta) >= 4.5, `${l} - ${v}: ${x.tinta} sobre ${x.fondo}`);
      assert.equal(local.tinta, '#ffffff', `${l}: el encabezado lleva texto blanco`);
    }
  }
});

const m = (id, date, status, score = null) => ({ id, date, status, score });

test('partidos de la portada', () => {
  const a = m('a', '2027-01-24T21:00:00-03:00', 'finalizado', { home: 1, away: 0 });
  const b = m('b', '2027-01-31T21:00:00-03:00', 'en-juego', { home: 0, away: 0 });
  const c = m('c', '2027-02-07T21:00:00-03:00', 'programado');
  assert.deepEqual(partidosDuelo([c, b, a]), { enJuego: b, ultimo: a, proximo: c });
  assert.deepEqual(partidosDuelo(undefined), { enJuego: null, ultimo: null, proximo: null });
});

test('fecha inicial: en juego, próxima o la última', () => {
  const r = (ronda, ...partidos) => ({ ronda, partidos });
  const fin = m('1', '2027-01-24T21:00:00-03:00', 'finalizado', { home: 1, away: 0 });
  const prox = m('2', '2027-01-31T21:00:00-03:00', 'programado');
  const vivo = m('3', '2027-02-07T21:00:00-03:00', 'en-juego');
  assert.equal(rondaInicial([r('1', fin), r('2', prox)]), 1);
  assert.equal(rondaInicial([r('1', fin), r('2', prox), r('3', vivo)]), 2);
  assert.equal(rondaInicial([r('1', fin), r('2', fin)]), 1);
});

test('días que faltan: de calendario, en hora de Argentina', () => {
  const tz = 'America/Argentina/Mendoza';
  assert.equal(diasHasta('2027-01-24T00:00:00-03:00', '2026-12-22T23:00:00-03:00', tz), 33);
  assert.equal(diasHasta('2027-01-24T21:00:00-03:00', '2027-01-24T23:30:00-03:00', tz), 0);
  assert.equal(diasHasta('2027-01-24T00:30:00-03:00', '2027-01-23T23:30:00-03:00', tz), 1);
});

test('va ganando', () => {
  assert.equal(vaGanando({ home: 2, away: 1 }), 'local');
  assert.equal(vaGanando({ home: 0, away: 1 }), 'visita');
  assert.equal(vaGanando({ home: 1, away: 1 }), 'empate');
  assert.equal(vaGanando({ home: null, away: 1 }), null);
  assert.equal(vaGanando(null), null);
});

test('prode: tocar un lado o el empate', () => {
  assert.deepEqual(tocarPronostico({}, 'l'), { l: 1, v: 0 });
  assert.deepEqual(tocarPronostico({ l: 1, v: 0 }, 'l'), { l: 2, v: 0 });
  assert.deepEqual(tocarPronostico({ l: 2, v: 0 }, 'v'), { l: 2, v: 3 });
  assert.deepEqual(tocarPronostico({}, 'x'), { l: 0, v: 0 });
  assert.deepEqual(tocarPronostico({ l: 0, v: 0 }, 'x'), { l: 1, v: 1 });
  assert.deepEqual(tocarPronostico({ l: 2, v: 1 }, 'x'), { l: 1, v: 1 });
  const tope = tocarPronostico({ l: MAX_GOLES, v: MAX_GOLES }, 'v');
  assert.ok(tope.v > tope.l && tope.v <= MAX_GOLES);
});

// Tests de los partidos por día de la página de Partidos (JavaScript/lib/partidos-dia.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  agruparPorRonda, claveDia, diaInicial, diaVecino, diasConPartidos, esDiaValido, partidosDelDia,
  partidosEnVivo, proximoPartido,
} from '../../JavaScript/lib/partidos-dia.js';
import { CONFIG } from '../../JavaScript/home/config.js';

const TZ = 'America/Argentina/Mendoza';
const partido = (id, date, round = 'Fecha 1') => ({ id, date, round });

test('claveDia: el día en hora de Argentina, no en UTC', () => {
  // 23:30 del sábado en Argentina = 02:30 del domingo en UTC.
  assert.equal(claveDia('2026-12-19T23:30:00-03:00', TZ), '2026-12-19');
  assert.equal(claveDia('2026-12-20T02:30:00Z', TZ), '2026-12-19');
  assert.equal(claveDia(new Date('2026-12-20T03:00:00Z'), TZ), '2026-12-20');
  assert.equal(claveDia('no es una fecha', TZ), null);
});

test('esDiaValido: solo días que existen, en formato AAAA-MM-DD', () => {
  assert.ok(esDiaValido('2026-12-19'));
  assert.ok(esDiaValido('2028-02-29'));
  assert.ok(!esDiaValido('2027-02-29'));
  assert.ok(!esDiaValido('2026-13-01'));
  assert.ok(!esDiaValido('19/12/2026'));
  assert.ok(!esDiaValido(''));
  assert.ok(!esDiaValido(undefined));
});

const MATCHES = [
  partido('a', '2026-12-20T17:00:00-03:00', 'Fecha 2'),
  partido('b', '2026-12-19T21:00:00-03:00'),
  partido('c', '2026-12-19T15:00:00-03:00'),
  partido('d', '2026-12-26T12:00:00-03:00', 'Fecha 3'),
  partido('e', '2026-12-20T23:45:00-03:00', 'Fecha 2'),
];

test('diasConPartidos: días sin repetir y ordenados', () => {
  assert.deepEqual(diasConPartidos(MATCHES, TZ), ['2026-12-19', '2026-12-20', '2026-12-26']);
  assert.deepEqual(diasConPartidos([], TZ), []);
  assert.deepEqual(diasConPartidos(undefined, TZ), []);
});

test('partidosDelDia: los del día por horario, incluso los de la noche', () => {
  assert.deepEqual(partidosDelDia(MATCHES, '2026-12-19', TZ).map((m) => m.id), ['c', 'b']);
  assert.deepEqual(partidosDelDia(MATCHES, '2026-12-20', TZ).map((m) => m.id), ['a', 'e']);
  assert.deepEqual(partidosDelDia(MATCHES, '2026-12-21', TZ), []);
});

const DIAS = ['2026-12-12', '2026-12-19', '2026-12-20', '2027-01-02'];

test('diaInicial: hoy si hay partidos; si no, el próximo; si terminó todo, el último', () => {
  assert.deepEqual(diaInicial(DIAS, '2026-12-19'), { dia: '2026-12-19', motivo: 'hoy' });
  assert.deepEqual(diaInicial(DIAS, '2026-12-21'), { dia: '2027-01-02', motivo: 'proximo' });
  assert.deepEqual(diaInicial(DIAS, '2027-02-01'), { dia: '2027-01-02', motivo: 'ultimo' });
  assert.deepEqual(diaInicial(DIAS, '2026-01-01'), { dia: '2026-12-12', motivo: 'proximo' });
  assert.deepEqual(diaInicial([], '2026-12-19'), { dia: null, motivo: 'vacio' });
});

test('diaVecino: el día con partidos anterior o siguiente, aunque el elegido no tenga', () => {
  assert.equal(diaVecino(DIAS, '2026-12-19', 1), '2026-12-20');
  assert.equal(diaVecino(DIAS, '2026-12-19', -1), '2026-12-12');
  assert.equal(diaVecino(DIAS, '2026-12-25', 1), '2027-01-02');
  assert.equal(diaVecino(DIAS, '2026-12-25', -1), '2026-12-20');
  assert.equal(diaVecino(DIAS, '2026-12-12', -1), null);
  assert.equal(diaVecino(DIAS, '2027-01-02', 1), null);
  assert.equal(diaVecino([], '2026-12-19', 1), null);
});

test('agruparPorRonda: un día que cierra una fecha y abre otra muestra las dos, en orden', () => {
  const dia = [partido('x', '2026-12-20T13:00:00-03:00', 'Fecha 1'), partido('y', '2026-12-20T15:00:00-03:00', 'Fecha 2'),
    partido('z', '2026-12-20T17:00:00-03:00', 'Fecha 1'), { id: 'w', date: '2026-12-20T19:00:00-03:00' }];
  assert.deepEqual(agruparPorRonda(dia).map((g) => [g.ronda, g.partidos.map((m) => m.id)]),
    [['Fecha 1', ['x', 'z']], ['Fecha 2', ['y']], ['Partidos', ['w']]]);
});

test('los datos de cada liga tienen fechas que se pueden ubicar en un día', () => {
  for (const liga of CONFIG.ligas) {
    let fixtures;
    try {
      fixtures = JSON.parse(readFileSync(new URL(`../../data/${liga.dir}fixtures.json`, import.meta.url)));
    } catch {
      continue; // liga todavía sin datos
    }
    for (const m of fixtures.league?.matches ?? []) {
      assert.ok(claveDia(m.date, CONFIG.timeZone), `${liga.clave}: partido ${m.id} sin fecha válida (${m.date})`);
    }
  }
});

const conEstado = (id, date, status) => ({ id, date, status, round: 'Fecha 1' });
const ESTADOS = [
  conEstado('fin', '2026-12-19T12:00:00-03:00', 'finalizado'),
  conEstado('vivo2', '2026-12-19T17:30:00-03:00', 'en-juego'),
  conEstado('vivo1', '2026-12-19T17:00:00-03:00', 'en-juego'),
  conEstado('prox2', '2026-12-20T15:00:00-03:00', 'programado'),
  conEstado('prox1', '2026-12-19T21:00:00-03:00', 'programado'),
  conEstado('post', '2026-12-19T19:00:00-03:00', 'postergado'),
  conEstado('viejo', '2026-12-18T21:00:00-03:00', 'programado'),
];

test('partidosEnVivo: solo los que se están jugando, por horario', () => {
  assert.deepEqual(partidosEnVivo(ESTADOS).map((m) => m.id), ['vivo1', 'vivo2']);
  assert.deepEqual(partidosEnVivo(ESTADOS.filter((m) => m.status !== 'en-juego')), []);
  assert.deepEqual(partidosEnVivo(undefined), []);
});

test('proximoPartido: el próximo programado desde ahora (no postergados ni ya pasados)', () => {
  const ahora = '2026-12-19T18:00:00-03:00';
  assert.equal(proximoPartido(ESTADOS, ahora).id, 'prox1');
  // Sin los de hora a confirmar.
  assert.equal(proximoPartido(ESTADOS, ahora, (d) => d.startsWith('2026-12-19T21')).id, 'prox2');
  assert.equal(proximoPartido(ESTADOS, '2026-12-21T00:00:00-03:00'), null);
  assert.equal(proximoPartido([], ahora), null);
});

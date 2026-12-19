// Tests de "Todas" en la fila de ligas de la página de Partidos (JavaScript/lib/todas-ligas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TODAS, agruparPorLiga, partidosDeLigas,
} from '../../JavaScript/lib/todas-ligas.js';
import { TOMBA, agruparLigas, elegirVista } from '../../JavaScript/lib/grupos-ligas.js';
import { diasConPartidos, partidosDelDia } from '../../JavaScript/lib/partidos-dia.js';
import { CONFIG } from '../../JavaScript/home/config.js';

const TZ = 'America/Argentina/Mendoza';
const GRUPOS = [
  { clave: 'argentina', nombre: 'Argentina' },
  { clave: 'europa', nombre: 'Europa' },
];
const liga = (clave, grupo, matches = []) => ({
  clave, nombre: clave[0].toUpperCase() + clave.slice(1), grupo, sigla: clave.slice(0, 2).toUpperCase(), escudo: `fotos/ligas/${clave}.webp`, matches,
});

test('elegirVista: #todas abre Todas; con porDefecto "todas", la dirección vacía o desconocida también', () => {
  const gs = agruparLigas(GRUPOS, [liga('primera', 'argentina'), liga('nacional', 'argentina'), liga('premier', 'europa')]);
  assert.deepEqual(elegirVista('#todas', gs), { grupo: TODAS, liga: null });
  for (const h of ['', '#', '#cualquiera', null]) {
    assert.deepEqual(elegirVista(h, gs, { porDefecto: TODAS }), { grupo: TODAS, liga: null }, String(h));
  }
  // Filtrar por una liga, por un grupo o ir al club sigue andando igual.
  assert.deepEqual(elegirVista('#nacional', gs, { porDefecto: TODAS }), { grupo: 'argentina', liga: 'nacional' });
  assert.deepEqual(elegirVista('#europa', gs, { porDefecto: TODAS }), { grupo: 'europa', liga: 'premier' });
  assert.deepEqual(elegirVista('#tomba', gs, { porDefecto: TODAS }), { grupo: TOMBA, liga: null });
});

const partido = (id, date, round = 'Fecha 1') => ({ id, date, round });
const LIGAS = [
  liga('primera', 'argentina', [
    partido('p1', '2026-12-19T21:00:00-03:00', 'Fecha 17'),
    partido('p2', '2026-12-19T17:00:00-03:00', 'Fecha 17'),
    partido('p3', '2026-12-21T19:00:00-03:00', 'Fecha 18'),
  ]),
  liga('nacional', 'argentina', [
    partido('n1', '2026-12-19T15:00:00-03:00', 'Reducido · Semifinal'),
    partido('n2', '2026-12-20T16:00:00-03:00', 'Final'),
  ]),
];

test('partidosDeLigas: todos los partidos juntos, cada uno con su liga', () => {
  const ms = partidosDeLigas(LIGAS, (l) => l.matches);
  assert.deepEqual(ms.map((m) => [m.id, m.liga.clave]), [
    ['p1', 'primera'], ['p2', 'primera'], ['p3', 'primera'], ['n1', 'nacional'], ['n2', 'nacional'],
  ]);
  assert.deepEqual(ms[0].liga, { clave: 'primera', nombre: 'Primera', sigla: 'PR', escudo: 'fotos/ligas/primera.webp' });
  // No toca los partidos originales.
  assert.equal(LIGAS[0].matches[0].liga, undefined);
  // Una liga sin partidos (o sin fixture) no rompe.
  assert.deepEqual(partidosDeLigas([liga('x', 'a')], () => undefined), []);
});

test('los días de "Todas" son los de todas las ligas juntas', () => {
  const ms = partidosDeLigas(LIGAS, (l) => l.matches);
  assert.deepEqual(diasConPartidos(ms, TZ), ['2026-12-19', '2026-12-20', '2026-12-21']);
});

test('agruparPorLiga: un bloque por liga (en el orden de la configuración) con sus rondas, por horario', () => {
  const ms = partidosDeLigas(LIGAS, (l) => l.matches);
  const delDia = partidosDelDia(ms, '2026-12-19', TZ);
  const bloques = agruparPorLiga(delDia, ['primera', 'nacional']);
  assert.deepEqual(bloques.map((b) => [b.liga.nombre, b.rondas.map((r) => [r.ronda, r.partidos.map((m) => m.id)])]), [
    ['Primera', [['Fecha 17', ['p2', 'p1']]]],
    ['Nacional', [['Reducido · Semifinal', ['n1']]]],
  ]);
  assert.equal(bloques[0].liga.escudo, 'fotos/ligas/primera.webp');
});

test('agruparPorLiga: el orden lo da la configuración, no el horario; una liga que no está va al final', () => {
  const ms = partidosDeLigas(LIGAS, (l) => l.matches);
  const delDia = partidosDelDia(ms, '2026-12-19', TZ);
  assert.deepEqual(agruparPorLiga(delDia, ['nacional', 'primera']).map((b) => b.liga.clave), ['nacional', 'primera']);
  assert.deepEqual(agruparPorLiga(delDia, ['nacional']).map((b) => b.liga.clave), ['nacional', 'primera']);
  assert.deepEqual(agruparPorLiga([]), []);
});

test('agruparPorLiga: una liga con dos rondas el mismo día', () => {
  const ms = partidosDeLigas([liga('primera', 'argentina', [
    partido('a', '2026-12-19T21:00:00-03:00', 'Fecha 2'),
    partido('b', '2026-12-19T15:00:00-03:00', 'Fecha 1'),
  ])], (l) => l.matches);
  assert.deepEqual(agruparPorLiga(ms, ['primera'])[0].rondas.map((r) => r.ronda), ['Fecha 1', 'Fecha 2']);
});

test('configuración: ninguna liga ni grupo se llama como la pestaña "Todas"', () => {
  for (const l of CONFIG.ligas) assert.notEqual(l.clave, TODAS);
  for (const g of CONFIG.grupos) assert.notEqual(g.clave, TODAS);
});

test('sw.js guarda el módulo de "Todas" para abrir sin señal', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'JavaScript\/lib\/todas-ligas\.js'/);
});

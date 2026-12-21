import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizar } from '../../JavaScript/lib/normalizar.js';

const DATA = fileURLToPath(new URL('../../data/', import.meta.url));
const json = (dir, salida = []) => {
  for (const n of readdirSync(dir)) {
    const r = join(dir, n);
    if (n === 'cache') continue;
    if (statSync(r).isDirectory()) json(r, salida);
    else if (n.endsWith('.json')) salida.push(r);
  }
  return salida;
};
const real = (ruta) => JSON.parse(readFileSync(join(DATA, ruta), 'utf8'));
const callado = { aviso: () => {} };

test('normalizar: con los datos publicados no cambia ni descarta nada', () => {
  const archivos = json(DATA);
  assert.ok(archivos.length > 5);
  for (const f of archivos) {
    const avisos = [];
    const original = JSON.parse(readFileSync(f, 'utf8'));
    const salida = normalizar(relative(DATA, f), structuredClone(original), { aviso: (m) => avisos.push(m) });
    assert.deepEqual(avisos, [], `${relative(DATA, f)} descartó entradas`);
    assert.deepEqual(salida, original, `${relative(DATA, f)} cambió`);
  }
});

test('normalizar: un archivo que no tiene la forma esperada lanza (la página lo trata como "no se pudo cargar")', () => {
  for (const nombre of ['meta.json', 'standings.json', 'fixtures.json', 'scorers.json', 'plantel.json', 'cuotas.json']) {
    for (const malo of [null, [], 'x', 5, undefined]) {
      assert.throws(() => normalizar(nombre, malo, callado), /forma inesperada/, `${nombre} ${JSON.stringify(malo)}`);
    }
  }
  assert.throws(() => normalizar('standings.json', { tables: 'no' }, callado));
  assert.throws(() => normalizar('plantel.json', { jugadores: {} }, callado));
});

test('normalizar fixtures: quita los partidos rotos y deja los buenos', () => {
  const d = real('fixtures.json');
  const buenos = d.league.matches.length;
  const rotos = [null, 5, 'x', {}, { id: 1 }, { ...d.league.matches[0], date: 'no es fecha' }, { ...d.league.matches[0], status: 'raro' },
    { ...d.league.matches[0], home: null }, { ...d.league.matches[0], status: 'finalizado', score: { home: -5, away: 1 } },
    { ...d.league.matches[0], status: 'en-juego', score: null }];
  const avisos = [];
  const s = normalizar('fixtures.json', { ...d, matches: ['no es lista'], league: { ...d.league, matches: [...d.league.matches, ...rotos] } }, { aviso: (m) => avisos.push(m) });
  assert.equal(s.league.matches.length, buenos);
  assert.deepEqual(s.matches, []);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /descartaron \d+/);
});

test('normalizar fixtures: marcador raro en un partido sin jugar y goles rotos no tumban el partido', () => {
  const d = real('fixtures.json');
  const base = d.league.matches[0];
  const s = normalizar('fixtures.json', { ...d, league: { ...d.league, matches: [{ ...base, status: 'programado', score: 'x', goals: 'no' }] } }, callado);
  assert.equal(s.league.matches.length, 1);
  assert.equal(s.league.matches[0].score, null);
  assert.equal('goals' in s.league.matches[0], false);
});

test('normalizar fixtures: league que no es objeto se quita', () => {
  const s = normalizar('fixtures.json', { matches: [], league: 'no' }, callado);
  assert.equal('league' in s, false);
});

test('normalizar standings: quita tablas y filas rotas', () => {
  const d = real('standings.json');
  const filas = d.tables[0].rows.length;
  const s = normalizar('standings.json', { ...d, tables: [null, { name: 'x', rows: 'no' }, { ...d.tables[0], rows: [null, {}, { team: null }, ...d.tables[0].rows] }] }, callado);
  assert.equal(s.tables.length, 1);
  assert.equal(s.tables[0].rows.length, filas);
});

test('normalizar scorers y plantel: quita entradas rotas', () => {
  const sc = real('scorers.json');
  const s = normalizar('scorers.json', { ...sc, league: [null, {}, { player: null }, ...sc.league], team: 'no' }, callado);
  assert.equal(s.league.length, sc.league.length);
  assert.deepEqual(s.team, []);
  const pl = real('plantel.json');
  const p = normalizar('plantel.json', { ...pl, jugadores: [null, { nombre: 'x', posicion: 'rara' }, ...pl.jugadores], cuerpoTecnico: [null, ...pl.cuerpoTecnico] }, callado);
  assert.equal(p.jugadores.length, pl.jugadores.length);
  assert.equal(p.cuerpoTecnico.length, pl.cuerpoTecnico.length);
});

test('normalizar: archivos que no conoce los deja como están', () => {
  const x = { cualquier: 'cosa' };
  assert.equal(normalizar('otro.json', x, callado), x);
});

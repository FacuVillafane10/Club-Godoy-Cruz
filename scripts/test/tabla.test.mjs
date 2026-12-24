// Tests de cuántas filas muestra la tabla de posiciones en el celular antes de "Ver tabla completa"
// (JavaScript/home/renderStandings.js, corteDe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corteDe, visibles, zoneFor } from '../../JavaScript/home/renderStandings.js';

test('corteDe junta las zonas seguidas desde el 1°', () => {
  const zones = [{ from: 1, to: 1 }, { from: 2, to: 8 }, { from: 17, to: 18 }];
  assert.equal(corteDe({ zones }), 8);
  assert.equal(corteDe({ zones: [...zones].reverse() }), 8);
  // Tabla anual: 1°, 2° a 3°, 4°, 5° a 6°… sin huecos hasta el 12°.
  assert.equal(corteDe({ zones: [{ from: 1, to: 1 }, { from: 2, to: 3 }, { from: 4, to: 12 }, { from: 24, to: 24 }] }), 12);
});

test('corteDe usa 8 sin zonas o sin zona en el 1°', () => {
  assert.equal(corteDe({}), 8);
  assert.equal(corteDe({ zones: [] }), 8);
  assert.equal(corteDe({ zones: [{ from: 29, to: 30 }] }), 8);
});


test('zoneFor: el descenso no se marca en un equipo que todavía no jugó', () => {
  const table = { zones: [{ from: 1, to: 1, type: 'clasifica' }, { from: 30, to: 30, type: 'descenso' }] };
  assert.equal(zoneFor(table, { position: 30, played: 0 }), undefined);
  assert.equal(zoneFor(table, { position: 30, played: 1 }).type, 'descenso');
  assert.equal(zoneFor(table, { position: 1, played: 0 }).type, 'clasifica');
});

test('visibles: un grupo de copa se ve entero; una liga se corta', () => {
  const zones = [{ from: 1, to: 2 }, { from: 3, to: 3 }];
  assert.equal(visibles({ zones, rows: Array(4).fill({}) }), 4);
  assert.equal(visibles({ zones: [{ from: 1, to: 16 }], rows: Array(30).fill({}) }), 8);
});

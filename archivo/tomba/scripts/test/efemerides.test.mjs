import { test } from 'node:test';
import assert from 'node:assert/strict';
import { efemeride, EFEMERIDES } from '../../JavaScript/lib/efemerides.js';

// 12:00 en Mendoza (UTC-3) = 15:00 UTC
const dia = (iso) => new Date(`${iso}T15:00:00Z`);

test('un día como hoy: 20 de mayo devuelve el primer ascenso con los años', () => {
  const r = efemeride(dia('2027-05-20'));
  assert.equal(r.hoy.length, 1);
  assert.equal(r.hoy[0].fecha, '2006-05-20');
  assert.equal(r.hoy[0].anios, 21);
});

test('sin efeméride: devuelve la próxima y los días que faltan', () => {
  const r = efemeride(dia('2026-12-10'));
  assert.equal(r.hoy, undefined);
  assert.equal(r.proxima.fecha, '2011-02-17'); // pasa de año
  assert.equal(r.dias, 69);
  assert.equal(r.proxima.anios, 16);
});

test('no muestra como "hoy" algo del mismo año (todavía no es aniversario)', () => {
  const r = efemeride(dia('2026-11-15'));
  assert.equal(r.hoy, undefined);
});

test('usa la fecha de Mendoza, no la UTC', () => {
  // 20/05 a las 23:30 en Mendoza = 21/05 02:30 UTC
  const r = efemeride(new Date('2027-05-21T02:30:00Z'));
  assert.equal(r.hoy?.[0]?.fecha, '2006-05-20');
});

test('todas las fechas son válidas y únicas', () => {
  const vistas = new Set();
  for (const e of EFEMERIDES) {
    assert.match(e.fecha, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(e.fecha)), e.fecha);
    assert.ok(!vistas.has(e.fecha), e.fecha);
    vistas.add(e.fecha);
    assert.ok(e.texto.length > 10);
  }
});

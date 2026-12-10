import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchTeams, norm } from '../lib/escudos.mjs';
import { buildFromManual } from '../providers/manual.mjs';
import { validateData } from '../lib/validate.mjs';

const t = (id, name, extra = {}) => ({ team: { id, name, national: false, logo: `https://media.api-sports.io/football/teams/${id}.png`, ...extra } });

test('norm quita tildes, puntos y mayúsculas', () => {
  assert.equal(norm('Estudiantes L.P.'), 'estudiantes l p');
  assert.equal(norm("Newell's Old Boys"), 'newell s old boys');
  assert.equal(norm('Vélez Sársfield'), 'velez sarsfield');
});

test('matchTeams: coincide por nombre exacto normalizado y por id', () => {
  const teams = [t(451, 'Boca Juniors'), t(435, 'River Plate'), t(439, 'Godoy Cruz'), t(450, 'Estudiantes L.P.')];
  const { found, missing } = matchTeams(teams, ['BOC', 'RIV', 'GOD', 'EST']);
  assert.deepEqual(Object.keys(found).sort(), ['BOC', 'EST', 'GOD', 'RIV']);
  assert.equal(found.GOD.id, 439);
  assert.equal(missing.length, 0);
});

test('matchTeams: descarta reservas y femenino, no adivina', () => {
  const teams = [t(1, 'Boca Juniors II'), t(2, 'Boca Juniors W'), t(3, 'Talleres'), t(4, 'Talleres RE')];
  const { found, missing } = matchTeams(teams, ['BOC', 'TAL', 'XXX']);
  assert.deepEqual(found, {});
  assert.deepEqual(missing.map((m) => m.code), ['BOC', 'TAL', 'XXX']);
  assert.ok(missing.find((m) => m.code === 'TAL').candidates.some((c) => c.includes('Talleres')));
});

test('matchTeams: los candidatos al segundo ascenso 2026 (Colón y Deportivo Madryn)', () => {
  const teams = [t(10, 'Colon Santa Fe'), t(11, 'Deportivo Madryn'), t(12, 'Union Santa Fe')];
  const { found, missing } = matchTeams(teams, ['COL', 'DMA']);
  assert.deepEqual(Object.keys(found).sort(), ['COL', 'DMA']);
  assert.equal(found.COL.id, 10);
  assert.equal(missing.length, 0);
});

test('matchTeams: nombre repetido queda sin escudo', () => {
  const { found, missing } = matchTeams([t(1, 'Lanus'), t(2, 'Lanús')], ['LAN']);
  assert.deepEqual(found, {});
  assert.match(missing[0].reason, /varios/);
});

test('buildFromManual: logo solo para códigos con archivo', () => {
  const src = {
    temporada: 2026, torneo: 'Liga', equipoPropio: null, estado: 'en-curso',
    equipos: { BOC: 'Boca Juniors', RIV: 'River Plate' },
    tablas: [{ nombre: 'Tabla anual', filas: [
      { equipo: 'BOC', pj: 1, g: 1, e: 0, p: 0, gf: 1, gc: 0 },
      { equipo: 'RIV', pj: 1, g: 0, e: 0, p: 1, gf: 0, gc: 1 }] }],
    goleadores: [],
  };
  const { data, errors } = buildFromManual(src, { logos: new Set(['BOC']) });
  assert.deepEqual(errors, []);
  const rows = data.standings.tables[0].rows;
  assert.equal(rows[0].team.logo, 'fotos/escudos/BOC.png');
  assert.equal(rows[1].team.logo, null);
  assert.deepEqual(validateData(data), []);
});

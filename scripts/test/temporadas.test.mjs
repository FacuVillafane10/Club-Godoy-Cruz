import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { armarTemporada, faseDe, goleadoresDe } from '../lib/archivo.mjs';
import { abrirTemporada, clubEnTemporada, elegirTemporada, llavesDe } from '../../JavaScript/lib/temporadas.js';

const mapTeam = (t) => ({ id: t.displayName.toLowerCase(), name: t.displayName, shortName: t.displayName, logo: null });
const EQ = { 1: 'Alfa', 2: 'Beta', 3: 'Gama' };
const team = (id) => ({ id: String(id), displayName: EQ[id] });
let n = 0;
const evento = (fase, l, v, gl, gv, { estado = 'STATUS_FULL_TIME', details = [], gana = gl > gv ? l : gv > gl ? v : null } = {}) => {
  n += 1;
  return {
    id: String(n), date: `2025-01-${String(n).padStart(2, '0')}T20:00Z`, season: { year: 2025, slug: fase },
    competitions: [{
      status: { type: { name: estado, state: estado === 'STATUS_FULL_TIME' ? 'post' : 'pre', completed: estado === 'STATUS_FULL_TIME' } }, details,
      competitors: [[l, 'home', gl], [v, 'away', gv]].map(([id, homeAway, g]) => ({ homeAway, score: String(g), winner: gana === id, team: team(id) })),
    }],
  };
};
const entrada = (id, [wins, ties, losses, pointsFor, pointsAgainst, points], deductions = 0) => ({
  team: team(id),
  stats: Object.entries({ wins, ties, losses, pointsFor, pointsAgainst, points, deductions, gamesPlayed: wins + ties + losses }).map(([name, value]) => ({ name, value })),
});
const tabla = (...entries) => ({ children: [{ standings: { entries } }] });

const temporada = (cambios = {}) => {
  n = 0;
  return armarTemporada({
    liga: 'nacional', nombre: 'Primera Nacional', anio: 2025, mapTeam,
    competencias: [{
      competencia: 'arg.2',
      eventos: [
        evento('regular-season', 1, 2, 2, 0),
        evento('regular-season', 2, 3, 1, 1),
        evento('regular-season', 3, 1, 0, 1, { estado: 'STATUS_SCHEDULED' }), // suspendido, con el resultado del Tribunal
        evento('championship-final', 1, 2, 1, 1, { gana: 2 }),
      ],
      // A Alfa le sacaron 3; a Beta ESPN le marca una quita que no se aplicó.
      tabla: tabla(entrada(1, [2, 0, 0, 3, 0, 3]), entrada(2, [0, 1, 1, 1, 3, 1], 3), entrada(3, cambios.gama ?? [0, 1, 1, 1, 2, 1])),
    }],
    siguientes: { primera: tabla(entrada(2, [0, 0, 0, 0, 0, 0])), nacional: tabla(entrada(1, [0, 0, 0, 0, 0, 0])) },
  });
};

test('armarTemporada: tabla con quitas y suspendidos, campeón por penales, ascensos y descensos', () => {
  const t = abrirTemporada(JSON.parse(JSON.stringify(temporada())));
  assert.deepEqual(t.torneos[0].tablas[0].rows.map((r) => [r.position, r.team.id, r.played, r.points]), [[1, 'alfa', 2, 3], [2, 'gama', 2, 1], [3, 'beta', 2, 1]]);
  assert.equal(t.torneos[0].campeon.id, 'beta');
  assert.deepEqual([t.ascensos.map((x) => x.id), t.descensos.map((x) => x.id)], [['beta'], ['gama']]);
  assert.equal(t.partidos[2].detail, 'Suspendido');
  assert.equal(t.anual, null);
});

test('armarTemporada: si la tabla no coincide con la de ESPN, no sigue', () => {
  assert.throws(() => temporada({ gama: [0, 1, 1, 5, 2, 1] }), /no coincide con la de ESPN \(Gama\)/);
});

test('faseDe: torneo y ronda, y corta con una fase desconocida', () => {
  assert.deepEqual(faseDe('arg.1', 'apertura---round-of-16'), { torneo: 'Apertura', ronda: 'Octavos de final' });
  assert.deepEqual(faseDe('arg.1', 'torneo-clausura'), { torneo: 'Clausura', ronda: '' });
  assert.deepEqual(faseDe('arg.copa_lpf', 'final'), { torneo: 'Copa de la Liga', ronda: 'Final' });
  assert.deepEqual(faseDe('arg.2', '2024-argentine-nacional-b---championship-final'), { torneo: 'Primera Nacional', ronda: 'Final por el campeonato' });
  assert.deepEqual(faseDe('arg.2', 'torneo-reducido---finals'), { torneo: 'Primera Nacional', ronda: 'Final del Reducido' });
  assert.throws(() => faseDe('arg.1', 'liguilla'), /fase desconocida/);
});

test('goleadoresDe: sin goles en contra ni penales de la definición, y sin partir un empate', () => {
  const gol = (id, extra = {}) => ({ scoringPlay: true, team: { id: '1' }, athletesInvolved: [{ id: String(id), displayName: `J${id}` }], ...extra });
  const eventos = [{ competitions: [{ details: [gol(1), gol(1), gol(2), gol(3), gol(4, { ownGoal: true }), gol(4, { shootout: true })] }] }];
  assert.deepEqual(goleadoresDe(eventos, () => 'alfa', 2).map((j) => [j.nombre, j.goles]), [['J1', 2]]);
  assert.deepEqual(goleadoresDe(eventos, () => 'alfa', 3).map((j) => j.nombre), ['J1', 'J2', 'J3']);
});

test('elegirTemporada: la pedida, la última del club o la más nueva', () => {
  const indice = [['primera', 2026, ['a']], ['nacional', 2026, ['b']], ['primera', 2025, ['a', 'b']]].map(([liga, anio, clubes]) => ({ liga, anio, clubes }));
  const de = (p) => { const t = elegirTemporada(indice, p); return `${t.liga} ${t.anio}`; };
  assert.equal(de({}), 'primera 2026');
  assert.equal(de({ club: 'b' }), 'nacional 2026');
  assert.equal(de({ liga: 'primera', anio: '2025' }), 'primera 2025');
  assert.equal(de({ liga: 'primera', club: 'b' }), 'primera 2025');
  assert.equal(de({ anio: '1999' }), 'primera 2026');
  assert.equal(elegirTemporada([], {}), null);
});

// Lo publicado, contra resultados conocidos.
const leer = (f) => JSON.parse(readFileSync(`data/archivo/${f}.json`, 'utf8'));
test('data/archivo: campeones, ascensos y descensos conocidos', () => {
  const campeones = (f) => abrirTemporada(leer(f)).torneos.map((x) => `${x.nombre}: ${x.campeon.name}`);
  assert.deepEqual(campeones('primera-2023'), ['Liga Profesional: River Plate', 'Copa de la Liga: Rosario Central']);
  assert.deepEqual(campeones('primera-2024'), ['Copa de la Liga: Estudiantes (LP)', 'Liga Profesional: Vélez Sarsfield']);
  assert.deepEqual(campeones('primera-2025'), ['Apertura: Platense', 'Clausura: Estudiantes (LP)']);
  const t = abrirTemporada(leer('primera-2025'));
  assert.deepEqual(t.descensos.map((x) => x.name).sort(), ['Godoy Cruz', 'San Martín (San Juan)']);
  assert.deepEqual(abrirTemporada(leer('primera-2024')).descensos, []);
  const godoy = clubEnTemporada(abrirTemporada(leer('nacional-2026')), 'godoy-cruz');
  assert.equal(godoy.torneos[0].llegada, 'Campeón');
  assert.equal(godoy.ascendio, true);
  assert.equal(clubEnTemporada(t, 'colon'), null);
});

test('data/archivo: el índice y los archivos coinciden, y cada partido tiene equipos, torneo y ronda', () => {
  const indice = leer('index').temporadas;
  assert.deepEqual(indice.map((t) => `${t.liga}-${t.anio}.json`).sort(), readdirSync('data/archivo').filter((f) => f !== 'index.json').sort());
  for (const { liga, anio } of indice) {
    const t = abrirTemporada(leer(`${liga}-${anio}`));
    assert.ok(t.partidos.every((m) => m.home && m.away && t.torneos[m.torneo] && (!m.ronda || t.rondas.includes(m.ronda))), `${liga} ${anio}`);
    assert.equal(new Set(t.partidos.map((m) => m.id)).size, t.partidos.length);
    for (const e of t.equipos) assert.ok(!e.logo?.startsWith('fotos/') || existsSync(e.logo), e.logo);
    assert.ok(t.torneos.some((_, i) => llavesDe(t, i).length));
  }
});

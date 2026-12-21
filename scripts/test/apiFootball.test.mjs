// Tests del adaptador de API-Football con respuestas simuladas (sin red ni API key).
// Correr con: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createClient, fetchAll, makeTeamMapper, normalizeStandings, normalizeFixtures,
  matchStatus, roundName, phaseName, tableName,
} from '../providers/apiFootball.mjs';
import { withRanks, seasonStatus } from '../lib/output.mjs';
import { validateData, loadDir } from '../lib/validate.mjs';

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const config = {
  provider: 'api-football', leagueId: 128, season: 2027, teamId: '439',
  teamName: 'Godoy Cruz', teamShortName: 'GOD', timeZone: 'America/Argentina/Mendoza',
  scorersLimit: 20, maxPlayerPages: 4,
};
const mapTeam = makeTeamMapper(config);

// fetch falso: responde según el endpoint pedido y registra las llamadas.
function fakeFetch(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(`${url.pathname}?${url.searchParams}`);
    const key = url.pathname === '/players' ? `players-${url.searchParams.get('page')}` : url.pathname.slice(1);
    const body = routes[key];
    if (!body) throw new Error(`ruta no simulada: ${key}`);
    return { ok: true, status: 200, headers: new Map([['x-ratelimit-requests-remaining', '90']]), json: async () => body };
  };
  return { impl, calls };
}

const routes = {
  fixtures: fx('fixtures'), standings: fx('standings'), 'players/topscorers': fx('topscorers'),
  'players-1': fx('players-1'), 'players-2': fx('players-2'),
};

test('abreviatura propia para Godoy Cruz y derivada para el resto', () => {
  assert.equal(mapTeam({ id: 439, name: 'Godoy Cruz' }).shortName, 'GOD');
  assert.equal(mapTeam({ id: 435, name: 'River Plate' }).shortName, 'RIV');
  assert.equal(mapTeam({ id: 1, name: 'Huracán' }).shortName, 'HUR');
  assert.equal(mapTeam({ id: 439, name: 'Godoy Cruz' }).id, '439');
});

test('tabla: nombres, filas, franjas y coherencia', () => {
  const s = normalizeStandings(fx('standings'), mapTeam);
  assert.equal(s.tables.length, 1);
  const [t] = s.tables;
  assert.equal(t.name, 'Apertura, Zona A');
  assert.equal(t.rows[1].team.id, '439');
  assert.deepEqual(
    { pj: t.rows[1].played, g: t.rows[1].won, e: t.rows[1].drawn, p: t.rows[1].lost, dif: t.rows[1].goalDiff, pts: t.rows[1].points },
    { pj: 8, g: 4, e: 3, p: 1, dif: 6, pts: 15 },
  );
  assert.deepEqual(t.zones.map((z) => [z.from, z.to, z.type]), [[1, 2, 'clasifica'], [4, 4, 'descenso']]);
});

test('nombre de tabla sin prefijo de liga', () => {
  assert.equal(tableName('Group B', 'Liga Profesional Argentina'), 'Zona B');
  assert.equal(tableName('Liga Profesional Argentina: Group A', 'Liga Profesional Argentina'), 'Zona A');
  assert.equal(tableName('', 'X'), 'Tabla general');
});

test('partidos: orden, estados y resultados', () => {
  const f = normalizeFixtures(fx('fixtures'), mapTeam, '439');
  assert.deepEqual(f.matches.map((m) => m.id), ['1001', '1002', '1003']);
  assert.deepEqual(f.matches.map((m) => m.status), ['finalizado', 'finalizado', 'programado']);
  assert.deepEqual(f.matches[0].score, { home: 2, away: 0 });
  assert.equal(f.matches[2].score, null);
  assert.equal(f.matches[0].round, 'Fecha 1');
});

test('estados, fechas y fases', () => {
  assert.equal(matchStatus('2H'), 'en-juego');
  assert.equal(matchStatus('PEN'), 'finalizado');
  assert.equal(matchStatus('PST'), 'postergado');
  assert.equal(matchStatus('CANC'), 'suspendido');
  assert.equal(roundName('Regular Season - 12'), 'Fecha 12');
  assert.equal(roundName('Round of 16'), 'Round of 16');
  assert.equal(phaseName('Apertura - 3'), 'Apertura');
  assert.equal(phaseName('Regular Season - 3'), null);
});

test('ranking con empates comparte el puesto', () => {
  const r = withRanks([{ goals: 6 }, { goals: 5 }, { goals: 5 }, { goals: 3 }]);
  assert.deepEqual(r.map((x) => x.rank), [1, 2, 2, 4]);
});

test('estado de la temporada según los partidos', () => {
  assert.equal(seasonStatus([{ status: 'programado' }]), 'pretemporada');
  assert.equal(seasonStatus([{ status: 'finalizado' }, { status: 'programado' }]), 'en-curso');
  assert.equal(seasonStatus([{ status: 'finalizado' }, { status: 'en-juego' }]), 'en-curso');
  assert.equal(seasonStatus([{ status: 'finalizado' }, { status: 'suspendido' }]), 'finalizado');
});

test('descarga completa: llamadas esperadas y datos válidos', async () => {
  const { impl, calls } = fakeFetch(routes);
  const client = createClient('clave-de-prueba', { fetchImpl: impl, log: () => {} });
  const r = await fetchAll(client, config);

  assert.equal(calls.length, 5, 'fixtures + standings + topscorers + 2 páginas de jugadores');
  assert.equal(client.stats().remaining, 90);
  assert.equal(r.phase, 'Apertura');
  assert.deepEqual(r.scorers.league.map((s) => [s.rank, s.player.name]), [[1, 'J. Pérez'], [2, 'A. Auzmendi'], [2, 'M. Gómez']]);
  assert.deepEqual(r.scorers.team.map((s) => s.player.name), ['A. Auzmendi', 'S. Andino'], 'sin jugadores con 0 goles');

  const meta = {
    schemaVersion: 1, season: 2027, status: 'en-curso', updatedAt: new Date().toISOString(),
    team: { id: r.teamId, name: 'Godoy Cruz' }, competition: { name: r.leagueName },
  };
  assert.deepEqual(validateData({ meta, standings: r.standings, fixtures: r.fixtures, scorers: r.scorers }), []);
});

test('errores de la API (plan, clave) cortan la corrida', async () => {
  const impl = async () => ({
    ok: true, status: 200, headers: new Map(),
    json: async () => ({ errors: { plan: 'Free plans do not have access to this season.' }, response: [] }),
  });
  const client = createClient('x', { fetchImpl: impl, log: () => {} });
  await assert.rejects(() => fetchAll(client, config), /Free plans/);
});

test('el validador detecta datos incoherentes', () => {
  const s = normalizeStandings(fx('standings'), mapTeam);
  s.tables[0].rows[0].played = 99;
  assert.match(validateData({ standings: s }).join('\n'), /G\+E\+P no coincide/);
});

test('los datos de ejemplo de data/ son válidos', () => {
  const { data, errors } = loadDir(fileURLToPath(new URL('../../data/', import.meta.url)));
  assert.deepEqual([...errors, ...validateData(data)], []);
});

test('temporada todavía no cargada en la API: no es error y no descarga más', async () => {
  const { impl, calls } = fakeFetch({ teams: { errors: [], results: 0, response: [] } });
  const client = createClient('x', { fetchImpl: impl, log: () => {} });
  const r = await fetchAll(client, { ...config, teamId: null });
  assert.deepEqual(r, { empty: true });
  assert.equal(calls.length, 1);
});

// Fixture de respaldo desde Promiedos mientras ESPN no carga los partidos del torneo
// (scripts/providers/promiedos.mjs, partidosDeFechas y fixtureDePromiedos; espn.mjs, fetchData).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient as espnClient, fetchData, makeTeamMapper } from '../providers/espn.mjs';
import { createClient as promiedosClient, fixtureDePromiedos, partidosDeFechas } from '../providers/promiedos.mjs';
import { validateData } from '../lib/validate.mjs';

const mapTeam = makeTeamMapper(new Set(['GOD']));
const deTabla = (...espnIds) => new Map(espnIds.map((id) => {
  const t = mapTeam({ id });
  return [t.id, t];
}));
// Godoy Cruz, Boca, River y Racing en ESPN.
const EQUIPOS = deTabla('6756', '5', '16', '15');

const pm = (url_name, name) => ({ url_name, name });
const GOD = pm('godoy-cruz', 'Godoy Cruz');
const RAC = pm('racing-club', 'Racing');
const RIV = pm('river-plate', 'River');
const BOC = pm('boca-juniors', 'Boca Jrs.');
const juego = (id, local, visitante, start_time) => ({ id, teams: [local, visitante], status: { enum: 1, name: 'Prog.' }, start_time, scores: [] });

test('partidos de Promiedos con los equipos de la tabla de ESPN', () => {
  const ms = partidosDeFechas([
    // Fecha sin horarios: Promiedos les pone a todos la misma hora.
    { fecha: 1, body: { games: [juego('a1', RAC, GOD, '24-01-2027 14:00'), juego('a2', RIV, BOC, '24-01-2027 14:00')] } },
    // Fecha con horarios.
    { fecha: 2, body: { games: [juego('b1', GOD, RIV, '31-01-2027 21:00'), juego('b2', BOC, RAC, '30-01-2027 19:30')] } },
  ], mapTeam, EQUIPOS);
  assert.deepEqual(ms.map((m) => [m.id, m.round, m.matchday, m.date]), [
    ['promiedos-a1', 'Fecha 1', 1, '2027-01-24T00:00:00-03:00'],
    ['promiedos-a2', 'Fecha 1', 1, '2027-01-24T00:00:00-03:00'],
    ['promiedos-b2', 'Fecha 2', 2, '2027-01-30T19:30:00-03:00'],
    ['promiedos-b1', 'Fecha 2', 2, '2027-01-31T21:00:00-03:00'],
  ]);
  const [primero] = ms;
  assert.equal(primero.provisional, true);
  assert.equal(primero.status, 'programado');
  assert.equal(primero.score, null);
  assert.equal(primero.venue, null);
  // El mismo equipo que la tabla (id, nombre y escudo).
  assert.deepEqual(primero.away, EQUIPOS.get('godoy-cruz'));
  assert.equal(primero.home.id, 'racing-club');
});

test('un equipo de Promiedos que no está en la tabla de ESPN frena el respaldo', () => {
  assert.throws(() => partidosDeFechas([
    { fecha: 1, body: { games: [juego('a1', RAC, pm('club-raro', 'Club Raro'), '24-01-2027 14:00')] } },
  ], mapTeam, EQUIPOS), /Club Raro/);
  assert.throws(() => partidosDeFechas([{ fecha: 1, body: {} }], mapTeam, EQUIPOS), /no trae games/);
});

const pagina = (data) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { data } } })}</script>`;
const clientePromiedos = (respuestas) => promiedosClient({
  log: () => {},
  fetchImpl: async (url) => {
    const r = Object.entries(respuestas).find(([k]) => url.includes(k))?.[1];
    if (!r) return { ok: false, status: 404 };
    return { ok: true, text: async () => pagina(r), json: async () => r };
  },
});

test('descarga: una consulta por fecha de la fase regular (no "Partidos actuales" ni "Clausura")', async () => {
  const client = clientePromiedos({
    'league/liga-profesional/hc': { games: { filters: [{ name: 'Partidos actuales', key: 'x' }, { name: 'Fecha 1', key: 'f1' }, { name: 'Clausura', key: 'c' }] } },
    'league/games/hc/f1': { games: [juego('a1', RAC, GOD, '24-01-2027 14:00')] },
  });
  const ms = await fixtureDePromiedos(client, 'league/liga-profesional/hc', mapTeam, EQUIPOS);
  assert.deepEqual(ms.map((m) => m.id), ['promiedos-a1']);
  assert.equal(client.stats().calls, 2);
});

test('fechas incompletas: el respaldo avisa en vez de publicar un fixture cortado', async () => {
  const client = clientePromiedos({
    'league/liga-profesional/hc': { games: { filters: [{ name: 'Fecha 1', key: 'f1' }, { name: 'Fecha 2', key: 'f2' }] } },
    'league/games/hc/f1': { games: [juego('a1', RAC, GOD, '24-01-2027 14:00')] },
    'league/games/hc/f2': { games: [] },
  });
  await assert.rejects(fixtureDePromiedos(client, 'league/liga-profesional/hc', mapTeam, EQUIPOS, { espera: 0, intentos: 2 }), { incompleto: true });
});

// ESPN con la tabla del torneo y ningún partido (el Apertura ya sorteado, sin cargar en ESPN).
const fila = (id, name, rank) => ({
  team: { id, displayName: name, abbreviation: name.slice(0, 3).toUpperCase() },
  stats: [['gamesPlayed', 0], ['wins', 0], ['ties', 0], ['losses', 0], ['pointsFor', 0], ['pointsAgainst', 0], ['points', 0], ['rank', rank], ['pointDifferential', 0]]
    .map(([n, value]) => ({ name: n, value })),
});
const espnVacio = () => espnClient({
  log: () => {},
  fetchImpl: async (url) => {
    const body = url.includes('/standings')
      ? { season: { year: 2027 }, children: [{ name: 'Group A', standings: { entries: [fila('6756', 'Godoy Cruz', 1), fila('15', 'Racing Club', 2)] } }] }
      : url.includes('/scoreboard') ? { leagues: [{ season: { year: 2027, type: { name: 'Apertura' } }, calendar: [] }], events: [] }
        : { events: [] };
    return { ok: true, json: async () => body };
  },
});
const config = { espn: { league: 'arg.1', teamId: '6756', season: null, competitionName: 'Liga Profesional', zonas: [], avisos: {} } };

test('ESPN sin partidos: el torneo sale del respaldo y el Tomba juega', async () => {
  let pedido = null;
  const r = await fetchData(espnVacio(), config, {
    now: new Date('2026-12-24T12:00:00Z'),
    fixtureDeRespaldo: async (mt, equipos) => {
      pedido = [...equipos.keys()];
      return partidosDeFechas([{ fecha: 1, body: { games: [juego('a1', RAC, GOD, '24-01-2027 14:00')] } }], mt, equipos);
    },
  });
  assert.deepEqual(pedido, ['godoy-cruz', 'racing-club']);
  const { data } = r;
  assert.deepEqual(validateData(data), []);
  assert.deepEqual(data.meta.team, { id: 'godoy-cruz', name: 'Godoy Cruz' });
  assert.equal(data.meta.startsAt, '2027-01-24');
  assert.deepEqual(data.fixtures.league.matches.map((m) => m.id), ['promiedos-a1']);
  assert.deepEqual(data.fixtures.matches.map((m) => [m.id, m.round]), [['promiedos-a1', 'Fecha 1']]);
});

test('ESPN sin partidos y respaldo vacío o fallido: se sigue sin partidos', async () => {
  const r = await fetchData(espnVacio(), config, { fixtureDeRespaldo: async () => null });
  assert.equal(r.data.meta.team, null);
  assert.deepEqual(r.data.fixtures.league.matches, []);
});

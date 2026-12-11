// Tests del adaptador de ESPN, con respuestas armadas según las reales (diciembre de 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createClient, fechaLocal, fetchData, makeTeamMapper, matchStatus, normalizeFixtures,
  normalizeScorers, normalizeStandings, roundName, torneo,
} from '../providers/espn.mjs';
import { validateData } from '../lib/validate.mjs';

const logo = (id) => [{ href: `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png` }];
const team = (id, displayName, abbreviation) => ({ id: String(id), displayName, abbreviation, logos: logo(id) });
const entry = (t, rank, [gp, w, d, l, gf, ga, pts]) => ({
  team: t,
  stats: [
    ['gamesPlayed', gp], ['wins', w], ['ties', d], ['losses', l], ['pointsFor', gf],
    ['pointsAgainst', ga], ['points', pts], ['rank', rank], ['pointDifferential', gf - ga],
  ].map(([name, value]) => ({ name, value })),
});

const BOCA = team(5, 'Boca Juniors', 'CABJ');
const INSTITUTO = team(2975, 'Instituto (Córdoba)', 'IACC');
const RIVER = team(16, 'River Plate', 'RIV');
const IRV = team(9744, 'Independiente Rivadavia', 'RIV');
const TOMBA = team(6756, 'Godoy Cruz Antonio Tomba', 'GCM');
const RARO = team(99999, 'Club Nuevo', 'NUE');

const standingsBody = {
  season: { year: 2027 },
  children: [
    // ESPN no las ordena por puesto: se ordena por el stat "rank".
    { name: 'Group A', standings: { entries: [entry(BOCA, 2, [16, 9, 6, 1, 24, 14, 33]), entry(INSTITUTO, 1, [16, 10, 4, 2, 26, 15, 34])] } },
    { name: 'Group B', standings: { entries: [entry(TOMBA, 1, [16, 9, 4, 3, 20, 14, 31]), entry(IRV, 2, [16, 6, 5, 5, 18, 18, 23])] } },
  ],
};

const ev = (id, date, typeName, home, away, [sh, sa], statusType, extra = {}) => ({
  id, date, seasonType: { name: typeName }, timeValid: true,
  competitions: [{
    status: { type: statusType },
    venue: { fullName: 'Estadio Feliciano Gambarte' },
    competitors: [
      { homeAway: 'home', team: home, score: sh === null ? undefined : { value: sh, displayValue: String(sh) } },
      { homeAway: 'away', team: away, score: sa === null ? undefined : { value: sa, displayValue: String(sa) } },
    ],
  }],
  ...extra,
});
const FT = { name: 'STATUS_FULL_TIME', state: 'post', completed: true };
const PRE = { name: 'STATUS_SCHEDULED', state: 'pre', completed: false };
const scheduleBody = {
  events: [
    ev('3', '2027-02-08T00:00Z', 'Torneo Apertura', TOMBA, RARO, [null, null], PRE),
    ev('1', '2027-01-25T00:30Z', 'Torneo Apertura', TOMBA, BOCA, [2, 1], FT),
    ev('2', '2027-02-01T19:00Z', 'Apertura - Round of 16', RIVER, TOMBA, [0, 0], { name: 'STATUS_FINAL_PEN', state: 'post', completed: true }),
    ev('4', '2027-02-15T15:00Z', 'Torneo Apertura', BOCA, TOMBA, [null, null], PRE, { timeValid: false }),
  ],
};

const leader = (name, t, goals, matches) => ({
  value: goals, displayValue: `Matches: ${matches}, Goals: ${goals}`, athlete: { id: name.length, displayName: name, team: t },
});
const statsBody = {
  stats: [{
    name: 'goalsLeaders',
    leaders: [
      leader('Gabriel Ávalos', BOCA, 9, 16),
      leader('Martín Pino', TOMBA, 8, 15),
      leader('Fabrizio Sartori Prieto', IRV, 6, 15),
      leader('Gonzalo Montiel', RIVER, 6, 14),
      leader('Sin goles', RIVER, 0, 3),
    ],
  }],
};

const scoreboardBody = { leagues: [{ season: { type: { name: 'Torneo Apertura' } } }], events: [] };

const mapTeam = makeTeamMapper(new Set(['BOC', 'GOD', 'RIV', 'IRV']));

test('equipos: código y nombre propios, escudo local o de ESPN', () => {
  assert.deepEqual(mapTeam(BOCA), { id: 'boca-juniors', name: 'Boca Juniors', shortName: 'BOC', logo: 'fotos/escudos/BOC.png' });
  assert.equal(mapTeam(TOMBA).id, 'godoy-cruz');
  // Misma abreviatura en ESPN ("RIV"), equipos distintos: se distinguen por id.
  assert.equal(mapTeam(IRV).shortName, 'IRV');
  assert.equal(mapTeam(RIVER).shortName, 'RIV');
  // Conocido pero sin archivo de escudo: el de ESPN.
  assert.equal(mapTeam(INSTITUTO).logo, 'https://a.espncdn.com/i/teamlogos/soccer/500/2975.png');
  // Desconocido: nombre, abreviatura y escudo de ESPN.
  assert.deepEqual(mapTeam(RARO), { id: 'club-nuevo', name: 'Club Nuevo', shortName: 'NUE', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/99999.png' });
});

test('fases en castellano', () => {
  assert.equal(torneo('Torneo Clausura'), 'Clausura');
  assert.equal(torneo('Clausura - Semifinals'), 'Clausura');
  assert.equal(roundName('Torneo Apertura'), 'Apertura');
  assert.equal(roundName('Apertura - Round of 16'), 'Apertura · Octavos de final');
  assert.equal(roundName('Clausura - Quarterfinals'), 'Clausura · Cuartos de final');
  assert.equal(roundName('Clausura - Semifinals'), 'Clausura · Semifinal');
  assert.equal(roundName('Clausura - Final'), 'Clausura · Final');
  assert.equal(roundName('Championship Final'), 'Final');
  assert.equal(roundName('Regular Season'), '');
});

test('estados de partido', () => {
  assert.equal(matchStatus(FT), 'finalizado');
  assert.equal(matchStatus({ name: 'STATUS_FINAL_AET', state: 'post' }), 'finalizado');
  assert.equal(matchStatus(PRE), 'programado');
  assert.equal(matchStatus({ name: 'STATUS_HALFTIME', state: 'in' }), 'en-juego');
  assert.equal(matchStatus({ name: 'STATUS_POSTPONED', state: 'post' }), 'postergado');
  assert.equal(matchStatus({ name: 'STATUS_CANCELED', state: 'post' }), 'suspendido');
});

test('hora argentina y hora a confirmar', () => {
  assert.equal(fechaLocal('2027-01-25T00:30Z'), '2027-01-24T21:30:00-03:00');
  assert.equal(fechaLocal('2027-02-15T15:00Z', false), '2027-02-15T00:00:00-03:00');
});

test('tabla: grupos en castellano, ordenados por puesto, con zonas', () => {
  const zonas = [{ from: 1, to: 8, type: 'clasifica', label: 'Octavos de final' }];
  const { tables } = normalizeStandings(standingsBody, mapTeam, zonas);
  assert.deepEqual(tables.map((t) => [t.id, t.name, t.type]), [['grupo-a', 'Grupo A', 'zona'], ['grupo-b', 'Grupo B', 'zona']]);
  assert.deepEqual(tables[0].rows.map((r) => [r.position, r.team.shortName, r.points, r.goalDiff]), [[1, 'INS', 34, 11], [2, 'BOC', 33, 10]]);
  assert.deepEqual(tables[0].zones, zonas);
});

test('partidos: orden por fecha, resultado solo si se jugó', () => {
  const m = normalizeFixtures(scheduleBody, mapTeam);
  assert.deepEqual(m.map((x) => x.id), ['1', '2', '3', '4']);
  assert.deepEqual(m[0].score, { home: 2, away: 1 });
  assert.equal(m[1].round, 'Apertura · Octavos de final');
  assert.equal(m[2].score, null);
  assert.equal(m[2].status, 'programado');
  assert.equal(m[3].date, '2027-02-15T00:00:00-03:00');
});

test('goleadores: tope, sin ceros, y los del Tomba por id de equipo', () => {
  const s = normalizeScorers(statsBody, mapTeam, '6756', 3);
  assert.deepEqual(s.league.map((x) => [x.rank, x.player.name, x.goals, x.played]),
    [[1, 'Gabriel Ávalos', 9, 16], [2, 'Martín Pino', 8, 15], [3, 'Fabrizio Sartori Prieto', 6, 15]]);
  assert.equal(s.league[2].team.shortName, 'IRV');
  assert.deepEqual(s.team.map((x) => x.player.name), ['Martín Pino']);
  assert.deepEqual(normalizeScorers(statsBody, mapTeam, null, 10).team, []);
});

const config = {
  espn: {
    league: 'arg.1', teamId: '6756', season: null, scorersLimit: 25,
    zonas: [{ from: 1, to: 8, type: 'clasifica', label: 'Octavos de final' }],
    avisos: { 2026: 'Godoy Cruz no jugó la Liga Profesional 2026.' },
  },
};

const fakeClient = (bodies) => createClient({
  log: () => {},
  fetchImpl: async (url) => {
    const key = Object.keys(bodies).find((k) => url.includes(k));
    return { ok: true, json: async () => bodies[key] ?? {} };
  },
});

test('descarga completa con el Tomba: datos válidos para el sitio', async () => {
  const client = fakeClient({ '/standings': standingsBody, '/scoreboard': scoreboardBody, '/schedule': scheduleBody, '/statistics': statsBody });
  const { data } = await fetchData(client, config, { now: new Date('2027-02-02T12:00:00Z'), logos: new Set(['GOD']) });
  assert.deepEqual(validateData(data), []);
  assert.equal(data.meta.season, 2027);
  assert.equal(data.meta.competition.phase, 'Apertura 2027');
  assert.deepEqual(data.meta.team, { id: 'godoy-cruz', name: 'Godoy Cruz' });
  assert.equal(data.meta.status, 'en-curso');
  assert.equal(data.meta.notice, undefined);
  assert.equal(data.fixtures.teamId, 'godoy-cruz');
  assert.equal(client.stats().calls, 4);
});

test('sin el Tomba en la liga: team null, aviso del año y estado de la liga', async () => {
  const sb = { leagues: [{ season: { type: { name: 'Clausura - Final' } } }], events: [{ status: { type: { state: 'post' } } }] };
  const client = fakeClient({ '/standings': { ...standingsBody, season: { year: 2026 } }, '/scoreboard': sb, '/schedule': { events: [] }, '/statistics': statsBody });
  const { data } = await fetchData(client, config);
  assert.deepEqual(validateData(data), []);
  assert.equal(data.meta.team, null);
  assert.equal(data.meta.notice, 'Godoy Cruz no jugó la Liga Profesional 2026.');
  assert.equal(data.meta.status, 'finalizado');
  assert.deepEqual(data.scorers.team, []);
});

test('pretemporada sin datos: no se pisa lo publicado', async () => {
  const client = fakeClient({ '/standings': { season: { year: 2027 }, children: [] }, '/scoreboard': {}, '/schedule': { events: [] }, '/statistics': {} });
  const r = await fetchData(client, config);
  assert.equal(r.empty, true);
  assert.equal(r.data, undefined);
});

test('error HTTP: se informa y no hay datos', async () => {
  const client = createClient({ log: () => {}, fetchImpl: async () => ({ ok: false, status: 503 }) });
  await assert.rejects(fetchData(client, config), /HTTP 503/);
});

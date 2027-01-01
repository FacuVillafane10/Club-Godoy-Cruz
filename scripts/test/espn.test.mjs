// Tests del adaptador de ESPN, con respuestas armadas según las reales (diciembre de 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asignarFechas, createClient, fechaLocal, fetchData, fetchLeagueMatches, makeTeamMapper, matchStatus, normalizeFixtures,
  normalizeScorers, normalizeStandings, roundName, torneo, typeNameFromSlug, temporadaSiguiente,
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
  assert.deepEqual(validateData(data, { now: Date.parse('2027-02-02T12:00:00Z') }), []);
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

// --- Partidos de toda la liga (marcador por día, con caché) ---

const sbEvent = (id, date, slugTxt, home, away, [sh, sa], statusType, extra = {}) => ({
  id, date, season: { year: 2026, slug: slugTxt },
  competitions: [{
    status: { type: statusType },
    venue: { fullName: 'Cancha' },
    notes: extra.notes ?? [],
    details: extra.details ?? [],
    competitors: [
      { homeAway: 'home', team: home, score: String(sh ?? 0), winner: extra.homeWins ?? false },
      { homeAway: 'away', team: away, score: String(sa ?? 0), winner: false },
    ],
  }],
});
const ligaScoreboard = {
  leagues: [{
    season: { year: 2026, type: { name: 'Clausura - Final' } },
    calendar: ['2026-05-03T08:00Z', '2026-11-07T08:00Z', '2026-11-29T08:00Z', '2026-12-12T08:00Z'],
  }],
};
const porDia = {
  20261212: [sbEvent('f', '2026-12-12T22:00Z', 'clausura---final', BOCA, RIVER, [null, null], PRE)],
  20261129: [sbEvent('q', '2026-11-29T20:00Z', 'clausura---quarterfinals', INSTITUTO, IRV, [2, 2],
    { name: 'STATUS_FINAL_PEN', state: 'post', completed: true },
    {
      homeWins: true,
      notes: [{ headline: 'Instituto win 3-2 on penalties' }],
      details: [
        { scoringPlay: true, team: { id: '2975' }, clock: { displayValue: "15'" }, type: { text: 'Goal' }, athletesInvolved: [{ shortName: 'A. Luna' }] },
        { scoringPlay: true, team: { id: '9744' }, clock: { displayValue: "40'" }, type: { text: 'Penalty - Scored' }, penaltyKick: true, athletesInvolved: [{ shortName: 'F. Sartori' }] },
        { scoringPlay: true, team: { id: '2975' }, clock: { displayValue: "70'" }, type: { text: 'Own Goal' }, ownGoal: true, athletesInvolved: [{ shortName: 'X. Rival' }] },
        { scoringPlay: true, team: { id: '9744' }, clock: { displayValue: "90'+2'" }, type: { text: 'Goal' }, athletesInvolved: [{ shortName: 'J. Pérez' }] },
        { scoringPlay: true, shootout: true, team: { id: '2975' }, clock: { displayValue: "120'" }, type: { text: 'Penalty - Scored' }, athletesInvolved: [{ shortName: 'Pateador' }] },
        { yellowCard: true, team: { id: '2975' }, type: { text: 'Yellow Card' } },
      ],
    })],
  20261107: [sbEvent('r', '2026-11-07T18:00Z', 'torneo-clausura', TOMBA, BOCA, [1, 1], FT)],
  20260503: [sbEvent('a', '2026-05-03T18:00Z', 'torneo-apertura', BOCA, RIVER, [1, 0], FT)],
};
const clienteDias = (pedidos) => createClient({
  log: () => {},
  fetchImpl: async (url) => {
    const d = /dates=(\d{8})/.exec(url)?.[1];
    pedidos.push(d);
    return { ok: true, json: async () => ({ events: porDia[d] ?? [] }) };
  },
});

test('slug de fase de ESPN a nombre', () => {
  assert.equal(typeNameFromSlug('clausura---quarterfinals'), 'Clausura - Quarterfinals');
  assert.equal(typeNameFromSlug('torneo-clausura'), 'Torneo Clausura');
  assert.equal(roundName(typeNameFromSlug('clausura---round-of-16')), 'Clausura · Octavos de final');
  assert.equal(roundName(typeNameFromSlug('torneo-reducido---first-round')), 'Reducido · Primera ronda');
  assert.equal(roundName(typeNameFromSlug('championship-final')), 'Final');
  assert.equal(roundName(typeNameFromSlug('regular-season')), '');
});

test('liga: partidos del torneo actual, día por día, hasta el torneo anterior', async () => {
  const pedidos = [];
  const r = await fetchLeagueMatches(clienteDias(pedidos), 'arg.1', ligaScoreboard, mapTeam, { now: new Date('2026-12-11T12:00:00Z') });
  assert.equal(r.nombre, 'Clausura 2026');
  assert.deepEqual(r.matches.map((m) => [m.id, m.round]), [['r', 'Clausura · Fecha 1'], ['q', 'Clausura · Cuartos de final'], ['f', 'Clausura · Final']]);
  assert.equal(r.matches[0].matchday, 1);
  assert.equal(r.matches[1].matchday, undefined);
  assert.equal(r.matches[1].detail, 'Instituto ganó 3-2 en los penales');
  // Goles: sin los de la definición por penales ni las tarjetas; el en contra suma para quien lo recibe a favor.
  assert.deepEqual(r.matches[1].goals, [
    { team: 'home', player: 'A. Luna', minute: "15'" },
    { team: 'away', player: 'F. Sartori', minute: "40'", penalty: true },
    { team: 'home', player: 'X. Rival', minute: "70'", ownGoal: true },
    { team: 'away', player: 'J. Pérez', minute: "90'+2'" },
  ]);
  assert.equal(r.matches[0].goals, undefined);
  assert.equal(r.matches[2].score, null);
  // Se detiene al llegar a un día del Apertura (lo pide, ve que es de otro torneo y corta).
  assert.deepEqual(pedidos, ['20261212', '20261129', '20261107', '20260503']);
  assert.deepEqual(Object.keys(r.cache.dias).sort(), ['20261107', '20261129', '20261212']);
  assert.ok(!('torneo' in r.matches[0]));
});

test('liga: con caché, solo se piden los días recientes o sin terminar', async () => {
  const primera = await fetchLeagueMatches(clienteDias([]), 'arg.1', ligaScoreboard, mapTeam, { now: new Date('2026-12-11T12:00:00Z') });
  const pedidos = [];
  const r = await fetchLeagueMatches(clienteDias(pedidos), 'arg.1', ligaScoreboard, mapTeam,
    { cache: JSON.parse(JSON.stringify(primera.cache)), now: new Date('2026-12-11T12:00:00Z') });
  // 12/12: futuro y sin jugar; 03/05: del Apertura (no está en el caché, se pide y corta).
  assert.deepEqual(pedidos, ['20261212', '20260503']);
  assert.equal(r.matches.length, 3);

  // Caché de otro torneo: se descarta.
  const otro = await fetchLeagueMatches(clienteDias([]), 'arg.1', ligaScoreboard, mapTeam,
    { cache: { year: 2026, torneo: 'apertura', dias: { 20261107: [] } }, now: new Date('2026-12-11T12:00:00Z') });
  assert.equal(otro.matches.length, 3);

  // Caché de una versión anterior (sin goles): se descarta y se vuelve a bajar todo.
  const pedidosViejo = [];
  const viejo = { ...JSON.parse(JSON.stringify(primera.cache)), version: 1 };
  await fetchLeagueMatches(clienteDias(pedidosViejo), 'arg.1', ligaScoreboard, mapTeam, { cache: viejo, now: new Date('2026-12-11T12:00:00Z') });
  assert.equal(pedidosViejo.length, 4);
});

// Primera Nacional: torneo anual (fase regular, final por el ascenso y reducido).
const nacionalScoreboard = {
  leagues: [{
    season: { year: 2026, type: { name: 'Torneo Reducido - Quarterfinals' } },
    calendar: ['2025-11-30T08:00Z', '2026-02-14T08:00Z', '2026-03-01T08:00Z', '2026-11-15T08:00Z'],
  }],
};
const nacionalPorDia = {
  20261115: [
    sbEvent('rr', '2026-11-15T18:00Z', 'torneo-reducido---first-round', BOCA, RIVER, [1, 0], FT),
    sbEvent('fa', '2026-11-15T20:00Z', 'championship-final', TOMBA, INSTITUTO, [0, 1], FT),
  ],
  20260301: [sbEvent('r2', '2026-03-01T20:00Z', 'regular-season', RIVER, TOMBA, [1, 1], FT)],
  20260214: [sbEvent('r1', '2026-02-14T20:00Z', 'regular-season', TOMBA, BOCA, [2, 0], FT)],
  20251130: [{ ...sbEvent('v', '2025-11-30T20:00Z', 'regular-season', TOMBA, BOCA, [0, 0], FT), season: { year: 2025, slug: 'regular-season' } }],
};
const clienteNacional = (pedidos) => createClient({
  log: () => {},
  fetchImpl: async (url) => {
    const d = /dates=(\d{8})/.exec(url)?.[1];
    pedidos.push(d);
    return { ok: true, json: async () => ({ events: nacionalPorDia[d] ?? [] }) };
  },
});

test('liga anual: toda la temporada, hasta la anterior', async () => {
  const pedidos = [];
  const r = await fetchLeagueMatches(clienteNacional(pedidos), 'arg.2', nacionalScoreboard, mapTeam,
    { now: new Date('2026-12-11T12:00:00Z'), anual: true, nombreAnual: 'Primera Nacional' });
  assert.equal(r.nombre, 'Primera Nacional 2026');
  assert.deepEqual(r.matches.map((m) => [m.id, m.round, m.matchday]), [
    ['r1', 'Fecha 1', 1], ['r2', 'Fecha 2', 2], ['rr', 'Reducido · Primera ronda', undefined], ['fa', 'Final', undefined],
  ]);
  // Corta en el primer día de la temporada anterior.
  assert.deepEqual(pedidos, ['20261115', '20260301', '20260214', '20251130']);
  assert.equal(r.cache.torneo, 'anual');
});

test('liga anual: números de fecha de otra fuente, guardados en el caché', async () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const llamadas = [];
  const fechasDe = async (partidos) => {
    llamadas.push(partidos.map((m) => m.id));
    return { r1: 3, r2: 5 };
  };
  const r = await fetchLeagueMatches(clienteNacional([]), 'arg.2', nacionalScoreboard, mapTeam, { now, anual: true, fechasDe });
  assert.deepEqual(llamadas, [['r1', 'r2']]);
  assert.deepEqual(r.matches.filter((m) => m.matchday).map((m) => [m.id, m.round, m.matchday]), [['r1', 'Fecha 3', 3], ['r2', 'Fecha 5', 5]]);
  assert.deepEqual(r.cache.fechas, { r1: 3, r2: 5 });

  // Con todas en el caché no se vuelven a pedir.
  const otra = await fetchLeagueMatches(clienteNacional([]), 'arg.2', nacionalScoreboard, mapTeam,
    { now, anual: true, fechasDe, cache: JSON.parse(JSON.stringify(r.cache)) });
  assert.equal(llamadas.length, 1);
  assert.equal(otra.matches[1].matchday, 5);

  // Si vienen a medias, el resto se calcula por orden, no va al caché y se vuelve a pedir.
  const media = await fetchLeagueMatches(clienteNacional([]), 'arg.2', nacionalScoreboard, mapTeam, { now, anual: true, fechasDe: async () => ({ r2: 5 }) });
  assert.deepEqual(media.matches.filter((m) => m.matchday).map((m) => [m.round, m.matchday]), [['Fecha 1', 1], ['Fecha 5', 5]]);
  assert.deepEqual(media.cache.fechas, { r2: 5 });
  const sigue = await fetchLeagueMatches(clienteNacional([]), 'arg.2', nacionalScoreboard, mapTeam,
    { now, anual: true, fechasDe: async () => ({ r1: 3 }), cache: JSON.parse(JSON.stringify(media.cache)) });
  assert.deepEqual(sigue.cache.fechas, { r1: 3, r2: 5 });

  // Si la fuente no puede (null), se calculan por orden de partidos.
  const sin = await fetchLeagueMatches(clienteNacional([]), 'arg.2', nacionalScoreboard, mapTeam, { now, anual: true, fechasDe: async () => null });
  assert.deepEqual(sin.matches.filter((m) => m.matchday).map((m) => m.matchday), [1, 2]);
  assert.equal(sin.cache.fechas, undefined);
});

test('descarga completa: los partidos de la liga van en fixtures.league y validan', async () => {
  const client = createClient({
    log: () => {},
    fetchImpl: async (url) => {
      const d = /dates=(\d{8})/.exec(url)?.[1];
      let body = {};
      if (d) body = { events: porDia[d] ?? [] };
      else if (url.includes('/standings')) body = { ...standingsBody, season: { year: 2026 } };
      else if (url.includes('/scoreboard')) body = ligaScoreboard;
      else if (url.includes('/schedule')) body = { events: [] };
      else if (url.includes('/statistics')) body = statsBody;
      return { ok: true, json: async () => body };
    },
  });
  const r = await fetchData(client, config, { now: new Date('2026-12-11T12:00:00Z') });
  assert.deepEqual(validateData(r.data), []);
  assert.equal(r.data.fixtures.league.name, 'Clausura 2026');
  assert.equal(r.data.fixtures.league.matches.length, 3);
  assert.equal(r.cache.torneo, 'clausura');
});

test('descarga completa: los partidos del Tomba toman los goles de la liga, también en la fase final', async () => {
  const gol = { scoringPlay: true, team: { id: '6756' }, clock: { displayValue: "12'" }, type: { text: 'Penalty - Scored' }, penaltyKick: true, athletesInvolved: [{ shortName: 'E. Burgos' }] };
  const finalConGoles = sbEvent('fa', '2026-11-15T20:00Z', 'championship-final', TOMBA, INSTITUTO, [1, 0], FT, { details: [gol] });
  const dias = { ...nacionalPorDia, 20261115: [nacionalPorDia[20261115][0], finalConGoles] };
  const client = createClient({
    log: () => {},
    fetchImpl: async (url) => {
      const d = /dates=(\d{8})/.exec(url)?.[1];
      let body = {};
      if (d) body = { events: dias[d] ?? [] };
      else if (url.includes('/standings')) body = { ...standingsBody, season: { year: 2026 } };
      else if (url.includes('/scoreboard')) body = nacionalScoreboard;
      // El fixture del equipo no trae los goles.
      else if (url.includes('/schedule')) body = { events: [sbEvent('fa', '2026-11-15T20:00Z', 'championship-final', TOMBA, INSTITUTO, [1, 0], FT), sbEvent('r1', '2026-02-14T20:00Z', 'regular-season', TOMBA, BOCA, [2, 0], FT)] };
      else if (url.includes('/statistics')) body = statsBody;
      return { ok: true, json: async () => body };
    },
  });
  const conf = { ...config, espn: { ...config.espn, league: 'arg.2', anual: true, competitionName: 'Primera Nacional' } };
  const r = await fetchData(client, conf, { now: new Date('2026-12-11T12:00:00Z') });
  const fa = r.data.fixtures.matches.find((m) => m.id === 'fa');
  assert.deepEqual(fa.goals, [{ team: 'home', player: 'E. Burgos', minute: "12'", penalty: true }]);
  assert.equal(fa.round, 'Final');
  assert.equal(fa.matchday, undefined);
  assert.equal(r.data.fixtures.matches.find((m) => m.id === 'r1').round, 'Fecha 1');
  assert.equal(r.data.meta.competition.phase, '2026');
});

test('fechas de la fase regular: un partido por equipo y por fecha, con postergados', () => {
  const p = (id, dia, a, b) => ({ id, date: `2026-08-${dia}T20:00:00-03:00`, round: 'Clausura', home: { id: a }, away: { id: b } });
  // 4 equipos, 3 fechas. A-B de la fecha 1 se posterga y se juega después de la fecha 3.
  const ms = [
    p('1b', '02', 'C', 'D'),
    p('2a', '09', 'A', 'C'), p('2b', '09', 'B', 'D'),
    p('3a', '16', 'A', 'D'), p('3b', '16', 'B', 'C'),
    p('1a', '20', 'A', 'B'),
  ];
  asignarFechas(ms);
  const f = Object.fromEntries(ms.map((m) => [m.id, m.matchday]));
  assert.deepEqual(f, { '1b': 1, '2a': 2, '2b': 2, '3a': 3, '3b': 3, '1a': 1 });
  assert.equal(ms.find((m) => m.id === '3a').round, 'Clausura · Fecha 3');
});

// --- Ligas de otros países: solo tabla y partidos, sin equipo propio ---

test('liga sin teamId: no pide fixture de equipo ni goleadores; todo es fase regular', async () => {
  const pedidos = [];
  const evEu = (id, date, home, away, score) => ({
    ...sbEvent(id, date, '2026-27-english-premier-league', home, away, score, FT),
    seasonType: { name: '2026-27 English Premier League' },
  });
  const dias = {
    20260816: [evEu('e1', '2026-08-16T14:00Z', BOCA, RIVER, [2, 0])],
    20260823: [evEu('e2', '2026-08-23T14:00Z', RIVER, BOCA, [1, 1])],
  };
  const client = createClient({
    log: () => {},
    fetchImpl: async (url) => {
      pedidos.push(url);
      if (url.includes('/standings')) return { ok: true, json: async () => standingsBody };
      if (url.includes('/scoreboard?dates=')) return { ok: true, json: async () => ({ events: dias[/dates=(\d{8})/.exec(url)[1]] ?? [] }) };
      return { ok: true, json: async () => ({ leagues: [{ season: { year: 2026, type: { name: 'Regular Season' } }, calendar: ['2026-08-16T08:00Z', '2026-08-23T08:00Z'] }], events: [] }) };
    },
  });
  const cfg = { espn: { league: 'eng.1', teamId: null, season: null, anual: true, sinFases: true, competitionName: 'Premier League', zonas: [], avisos: {} } };
  const { data } = await fetchData(client, cfg, { now: new Date('2026-08-25T12:00:00Z') });
  assert.deepEqual(validateData(data), []);
  assert.equal(data.meta.team, null);
  assert.equal(data.meta.competition.name, 'Premier League');
  assert.deepEqual(data.fixtures.matches, []);
  assert.deepEqual(data.fixtures.league.matches.map((m) => [m.id, m.round, m.matchday]), [['e1', 'Fecha 1', 1], ['e2', 'Fecha 2', 2]]);
  assert.deepEqual(data.scorers, { schemaVersion: 1, league: [], team: [] });
  assert.ok(!pedidos.some((u) => /\/teams\/|\/statistics/.test(u)));
});

// --- Temporada siguiente: ESPN publica el fixture nuevo antes de cambiar su marcador ---

const PROXIMO = { id: '1', name: 'STATUS_SCHEDULED', state: 'pre', completed: false };
const evento27 = {
  ...sbEvent('n1', '2027-01-24T20:00Z', 'torneo-apertura', BOCA, TOMBA, [0, 0], PROXIMO),
  season: { year: 2027, slug: 'torneo-apertura' },
};
const marcador27 = {
  leagues: [{ season: { year: 2027, type: { name: 'Torneo Apertura' } }, calendar: ['2027-01-24T08:00Z'] }],
  events: [evento27],
};
const clienteSiguiente = (pedidos, siguiente) => createClient({
  log: () => {},
  fetchImpl: async (url) => {
    pedidos.push(url);
    const json = url.includes('/standings') ? { ...standingsBody, season: { year: 2027 }, children: standingsBody.children.slice(0, 1) }
      : url.includes('dates=2027') ? siguiente
        : url.includes('/scoreboard') ? ligaScoreboard
          : url.includes('/statistics') ? { ...statsBody, season: { year: 2026 } } : { events: [] };
    return { ok: true, json: async () => json };
  },
});

test('temporada siguiente: con la actual terminada se publica el fixture nuevo', async () => {
  const pedidos = [];
  const cfg = { espn: { ...config.espn, nombreTabla: 'Tabla de posiciones' } };
  const { data } = await fetchData(clienteSiguiente(pedidos, marcador27), cfg, { now: new Date('2026-12-22T12:00:00Z') });
  assert.deepEqual(validateData(data), []);
  assert.equal(data.meta.season, 2027);
  assert.equal(data.meta.status, 'pretemporada');
  assert.equal(data.meta.competition.phase, 'Apertura 2027');
  assert.ok(pedidos.some((u) => u.endsWith('/standings?season=2027')));
  // Con el marcador todavía en 2026 (un día después de la final), la tabla también se pide de 2026.
  const antes = [];
  await fetchData(clienteSiguiente(antes, marcador27), cfg, { now: new Date('2026-12-13T12:00:00Z') });
  assert.ok(antes.some((u) => u.endsWith('/standings?season=2026')));
  // El fixture por equipo viene vacío: los partidos del Tomba salen de la liga.
  assert.deepEqual(data.meta.team, { id: 'godoy-cruz', name: 'Godoy Cruz' });
  assert.deepEqual(data.fixtures.matches.map((m) => [m.id, m.round]), [['n1', 'Apertura · Fecha 1']]);
  // Los goleadores que contesta ESPN son de 2026.
  assert.deepEqual(data.scorers.league, []);
  // Tabla única: nombre propio y franja de clasificados.
  assert.deepEqual(data.standings.tables.map((t) => [t.name, t.type, t.zones.length]), [['Tabla de posiciones', 'general', 1]]);
});

test('temporada siguiente: no se busca antes de terminar, y sin fixture queda la actual', async () => {
  const pedidos = [];
  assert.equal(await temporadaSiguiente(clienteSiguiente(pedidos, marcador27), 'arg.1', ligaScoreboard, new Date('2026-12-13T12:00:00Z')), null);
  assert.equal(pedidos.length, 0);
  const vacio = { leagues: [{ season: { year: 2026 }, calendar: [] }], events: [] };
  assert.equal(await temporadaSiguiente(clienteSiguiente(pedidos, vacio), 'arg.2', ligaScoreboard, new Date('2026-12-22T12:00:00Z')), null);
  const caido = createClient({ log: () => {}, fetchImpl: async () => ({ ok: false, status: 400 }) });
  assert.equal(await temporadaSiguiente(caido, 'arg.2', ligaScoreboard, new Date('2026-12-22T12:00:00Z')), null);
});

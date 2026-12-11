// Tests de los goleadores de Promiedos, con páginas armadas según las reales (diciembre de 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agregarPenales, createClient, datosDePagina, fetchGoleadores, normalizarGoleadores } from '../providers/promiedos.mjs';
import { makeTeamMapper } from '../providers/espn.mjs';
import { validateData } from '../lib/validate.mjs';

const pagina = (data) => `<!DOCTYPE html><html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { menuData: {}, data } } })}</script></body></html>`;

const equipoTabla = (id, name, url_name) => ({ entity: { type: 1, object: { id, name, url_name } }, values: [] });
const fila = (num, name, team_id, goals) => ({ num, entity: { type: 3, object: { name, team_id } }, values: [{ key: 'Goals', value: String(goals) }] });

const LIGA = {
  league: { name: 'Liga Profesional', id: 'hc' },
  tables_groups: [{ name: 'Clausura', tables: [{ name: 'Grupo A', table: { rows: [
    equipoTabla('ihc', 'Vélez Sarsfield', 'velez-sarsfield'),
    equipoTabla('ihd', 'Godoy Cruz', 'godoy-cruz'),
    equipoTabla('zzz', 'Club Nuevo', 'club-nuevo'),
  ] } }] }],
  players_statistics: { tables: [
    { name: 'Goles', columns: [{ key: 'Goals' }], rows: [
      fila(1, 'Ronaldo Martínez', 'ihc', 12),
      fila(2, 'Martín Pino', 'ihd', 9),
      fila(3, 'Juan Nuevo', 'zzz', 9),
      fila(4, 'Otro', 'ihc', 5),
    ] },
    { name: 'Asistencias', columns: [{ key: 'Assists' }], rows: [] },
  ] },
};

const EQUIPO = {
  competitor: { name: 'Godoy Cruz', url_name: 'godoy-cruz', id: 'ihd' },
  stats: { filters: [
    { name: 'Copa Argentina', key: 'x', selected: false, tables: [{ name: 'Goles', columns: [{ key: 'Goals' }], rows: [fila(1, 'Copero', 'ihd', 3)] }] },
    { name: 'Liga Profesional', key: 'y', selected: true, tables: [{ name: 'Goles', columns: [{ key: 'Goals' }], rows: [
      fila(1, 'Martín Pino', 'ihd', 9), fila(2, 'Axel Rodríguez', 'ihd', 1), fila(3, 'Tomas Rossi', 'ihd', 1),
    ] }] },
  ] },
};

const mapTeam = makeTeamMapper(new Set(['VEL', 'GOD']));

test('datosDePagina: lee el JSON de Next.js y avisa si la página cambió', () => {
  assert.deepEqual(datosDePagina(pagina({ a: 1 })), { a: 1 });
  assert.throws(() => datosDePagina('<html></html>'), /no tiene __NEXT_DATA__/);
  assert.throws(() => datosDePagina(pagina(null)), /sin pageProps.data/);
});

test('normalizarGoleadores: equipos del sitio, puestos compartidos y límite', () => {
  const s = normalizarGoleadores(LIGA, null, mapTeam, { limit: 3 });
  assert.deepEqual(s.league.map((x) => [x.rank, x.player.name, x.team.shortName, x.goals]), [
    [1, 'Ronaldo Martínez', 'VEL', 12],
    [2, 'Martín Pino', 'GOD', 9],
    [2, 'Juan Nuevo', 'CLU', 9],
  ]);
  assert.equal(s.league[0].team.id, 'velez-sarsfield');
  assert.equal(s.league[0].team.logo, 'fotos/escudos/VEL.png');
  // Equipo que no está en la lista: nombre de Promiedos y sin escudo.
  assert.deepEqual(s.league[2].team, { id: 'club-nuevo', name: 'Club Nuevo', shortName: 'CLU', logo: null });
    assert.deepEqual(s.team, []);
  assert.deepEqual(validateData({ scorers: s }), []);
});

test('normalizarGoleadores: los del Tomba salen de su página, en la competencia de la liga', () => {
  const s = normalizarGoleadores(LIGA, EQUIPO, mapTeam, { nombreLiga: 'Liga Profesional' });
  assert.deepEqual(s.team.map((x) => [x.rank, x.player.name, x.goals]), [[1, 'Martín Pino', 9], [2, 'Axel Rodríguez', 1], [2, 'Tomas Rossi', 1]]);
  assert.equal(s.team[0].team.id, 'godoy-cruz');
  assert.deepEqual(validateData({ scorers: s }), []);
});

test('normalizarGoleadores: falla con un mensaje claro si cambió la forma', () => {
  assert.throws(() => normalizarGoleadores({ ...LIGA, players_statistics: { tables: [] } }, null, mapTeam), /no tiene la tabla de goles/);
  assert.throws(() => normalizarGoleadores({ ...LIGA, tables_groups: [] }, null, mapTeam), /no tiene equipos/);
  const sinEquipo = { ...LIGA, players_statistics: { tables: [{ columns: [{ key: 'Goals' }], rows: [fila(1, 'X', 'nope', 3)] }] } };
  assert.throws(() => normalizarGoleadores(sinEquipo, null, mapTeam), /equipo nope/);
  const malGol = { ...LIGA, players_statistics: { tables: [{ columns: [{ key: 'Goals' }], rows: [fila(1, 'X', 'ihc', 'muchos')] }] } };
  assert.throws(() => normalizarGoleadores(malGol, null, mapTeam), /sin goles/);
});

test('fetchGoleadores: pide la página del equipo solo si el Tomba juega el torneo', async () => {
  const pedidos = [];
  const fetchImpl = async (url) => {
    pedidos.push(url);
    return { ok: true, text: async () => pagina(url.includes('/team/') ? EQUIPO : LIGA) };
  };
  const config = { espn: { scorersLimit: 25 }, promiedos: { liga: 'league/liga-profesional/hc', equipo: 'team/godoy-cruz/ihd' } };
  const client = createClient({ fetchImpl, log: () => {} });

  const sin = await fetchGoleadores(client, config, mapTeam, { participa: false });
  assert.deepEqual(pedidos, ['https://www.promiedos.com.ar/league/liga-profesional/hc']);
  assert.equal(sin.team.length, 0);

  const con = await fetchGoleadores(client, config, mapTeam, { participa: true });
  assert.equal(pedidos[2], 'https://www.promiedos.com.ar/team/godoy-cruz/ihd');
  assert.equal(con.team.length, 3);
});

test('createClient: un error HTTP corta con la dirección', async () => {
  const client = createClient({ fetchImpl: async () => ({ ok: false, status: 503 }), log: () => {} });
  await assert.rejects(client.page('league/x/y'), /promiedos\.com\.ar\/league\/x\/y: HTTP 503/);
});

// Partidos de ESPN como los de data/fixtures.json (solo lo que usan los penales).
const eq = (id) => ({ id });
const pj = (id, home, away, goals) => ({ id, home: eq(home), away: eq(away), goals });
const g = (team, player, extra = {}) => ({ team, player, minute: "10'", ...extra });

test('agregarPenales: cruza por jugador, con cambio de club en el torneo', () => {
  const scorers = {
    schemaVersion: 1,
    league: [
      { rank: 1, player: { name: 'Ronaldo Martínez' }, team: { id: 'velez-sarsfield' }, goals: 3, penalties: null },
      { rank: 2, player: { name: 'Bruno Sepúlveda' }, team: { id: 'platense' }, goals: 3, penalties: null },
      { rank: 3, player: { name: 'Ángel Di María' }, team: { id: 'rosario-central' }, goals: 1, penalties: null },
      { rank: 4, player: { name: 'Sin Datos' }, team: { id: 'platense' }, goals: 1, penalties: null },
    ],
    team: [],
  };
  const matches = [
    pj('1', 'velez-sarsfield', 'banfield', [g('home', 'R. Martinez', { penalty: true }), g('away', 'B. Sepúlveda', { penalty: true }), g('home', 'R. Martínez')]),
    pj('2', 'platense', 'rosario-central', [g('home', 'B. Sepúlveda'), g('away', 'A. Di Maria', { penalty: true }), g('home', 'S. Datos', { ownGoal: true })]),
    pj('3', 'banfield', 'velez-sarsfield', [g('away', 'R. Martínez'), g('home', 'B. Sepúlveda')]),
    // El mismo partido repetido (el Tomba está en las dos listas) no cuenta dos veces.
    pj('3', 'banfield', 'velez-sarsfield', [g('away', 'R. Martínez'), g('home', 'B. Sepúlveda')]),
  ];
  const s = agregarPenales(scorers, matches);
  assert.deepEqual(s.league.map((x) => x.penalties), [1, 1, 1, null]);
});

test('agregarPenales: no mezcla a dos jugadores con la misma inicial y apellido', () => {
  const scorers = { schemaVersion: 1, team: [], league: [
    { player: { name: 'Mauro Fernández' }, team: { id: 'irv' }, goals: 2, penalties: null },
  ] };
  const matches = [
    pj('1', 'irv', 'x', [g('home', 'M. Fernández'), g('home', 'M. Fernández')]),
    // Otro "M. Fernández", de otro club: sumarlo pasaría los 2 goles de Promiedos.
    pj('2', 'dyj', 'x', [g('home', 'M. Fernández', { penalty: true })]),
  ];
  assert.equal(agregarPenales(scorers, matches).league[0].penalties, 0);
  // Si con su equipo ya tiene más goles que en Promiedos, no se puede saber.
  const mas = [pj('1', 'irv', 'x', [g('home', 'M. Fernández'), g('home', 'M. Fernández'), g('home', 'M. Fernández')])];
  assert.equal(agregarPenales(scorers, mas).league[0].penalties, null);
});

test('agregarPenales: si los partidos de ESPN cubren menos goles que Promiedos, sin penales', () => {
  const s = (goals) => ({ schemaVersion: 1, team: [], league: [{ player: { name: 'Martín Pino' }, team: { id: 'godoy-cruz' }, goals, penalties: null }] });
  const matches = [pj('1', 'godoy-cruz', 'x', [g('home', 'M. Pino', { penalty: true }), g('home', 'M. Pino')])];
  assert.equal(agregarPenales(s(3), matches).league[0].penalties, 1); // falta 1 gol: se tolera
  assert.equal(agregarPenales(s(21), matches).league[0].penalties, null); // Promiedos cuenta otra cosa
});

// Ficha del partido (JavaScript/lib/ficha.js), con respuestas armadas según las reales de ESPN y Promiedos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idPromiedos, tieneFicha } from '../../JavaScript/lib/abrir-ficha.js';
import {
  buscarJuego, cargarFicha, esPrevia, fichaDeEspn, fichaDePromiedos,
} from '../../JavaScript/lib/ficha.js';

const eq = (id, name) => ({ id, name });
const LIGA = { source: 'espn', competition: { id: 'espn-arg.1', name: 'Liga Profesional' } };
const TROFEO = { source: 'promiedos', competition: { id: 'promiedos-hcif' } };
const partido = (extra = {}) => ({
  id: '401', date: '2027-02-07T17:00:00-03:00', status: 'finalizado', venue: null, score: null,
  home: eq('racing-club', 'Racing Club'), away: eq('godoy-cruz', 'Godoy Cruz'), ...extra,
});

test('tieneFicha: hace falta día y una fuente', () => {
  assert.ok(tieneFicha(partido(), LIGA));
  assert.ok(!tieneFicha(partido({ date: null }), LIGA));
  assert.ok(!tieneFicha(partido(), { source: 'manual' }));
  assert.equal(idPromiedos(partido({ id: 'promiedos-abc' }), LIGA), 'abc');
  assert.equal(idPromiedos(partido({ id: 'xyz' }), TROFEO), 'xyz');
  assert.equal(idPromiedos(partido(), LIGA), null);
});

// --- El mismo partido en Promiedos ---

const juego = (id, local, visita) => ({ id, teams: [local, visita].map((u) => ({ id: u, name: u.replace(/-/g, ' '), url_name: u })) });
const dia = (...games) => ({ leagues: [{ id: 'hc', games }] });

test('buscarJuego: distingue equipos de nombre parecido y exige los dos', () => {
  const m = { home: eq('independiente', 'Independiente'), away: eq('talleres', 'Talleres (C)') };
  const body = dia(juego('a', 'independiente-rivadavia', 'talleres-cordoba'), juego('b', 'independiente', 'talleres-cordoba'));
  assert.equal(buscarJuego(body, m, 'hc'), 'b');
  assert.equal(buscarJuego(dia(juego('a', 'independiente', 'lanus')), m, 'hc'), null, 'coincide uno solo');
  assert.equal(buscarJuego(dia(juego('a', 'talleres-cordoba', 'independiente')), m, 'hc'), null, 'la localía al revés');
  assert.equal(buscarJuego(dia(juego('a', 'independiente', 'talleres'), juego('b', 'independiente', 'talleres')), m, 'hc'), null, 'dos iguales');
  assert.equal(buscarJuego(body, m, 'otra'), null);
  assert.equal(buscarJuego({}, m, 'hc'), null);
});

test('buscarJuego: nombres que cada fuente escribe distinto', () => {
  const m = { home: eq('fc-cologne', 'FC Cologne'), away: eq('paris-saint-germain', 'Paris Saint-Germain') };
  assert.equal(buscarJuego(dia(juego('a', '1.-fc-koln', 'psg')), m, 'hc'), 'a');
});

// --- ESPN ---

const suceso = (type, team, minuto, nombres, extra = {}) => ({
  type: { type }, team: { id: team }, clock: { displayValue: minuto }, participants: nombres.map((n) => ({ athlete: { displayName: n } })), ...extra,
});
const PUESTOS = ['G', 'CD-L', 'CD-R', 'LB', 'RB', 'CM', 'LM', 'RM', 'F', 'LF', 'RF'];
const plantel = (pre, cuantos = 11) => [
  ...PUESTOS.slice(0, cuantos).map((abbreviation, i) => ({ starter: true, jersey: String(i + 1), athlete: { displayName: `${pre}${i + 1}` }, position: { abbreviation }, subbedOut: i === 10 })),
  { starter: false, jersey: '12', athlete: { displayName: `${pre}12` }, position: { abbreviation: 'SUB' } },
  { starter: false, jersey: '13', athlete: { displayName: `${pre}13` }, position: { abbreviation: 'SUB' }, subbedIn: true },
];
const resumen = ({ state = 'post', cuantos = 11 } = {}) => ({
  header: { competitions: [{
    status: { type: { name: state === 'post' ? 'STATUS_FULL_TIME' : 'STATUS_SCHEDULED', state, completed: state === 'post' } },
    competitors: [{ homeAway: 'home', team: { id: '1' }, score: '2' }, { homeAway: 'away', team: { id: '2' }, score: '1' }],
  }] },
  gameInfo: { officials: [{ displayName: 'Yael Falcón Pérez' }] },
  boxscore: { teams: [['1', 'home', '64.5', '10'], ['2', 'away', '35.5', '0']].map(([id, homeAway, pos, tiros]) => ({
    team: { id }, homeAway, statistics: [{ name: 'possessionPct', displayValue: pos }, { name: 'totalShots', displayValue: tiros }],
  })) },
  rosters: [{ homeAway: 'home', formation: '4-3-3', roster: plantel('L', cuantos) }, { homeAway: 'away', roster: [] }],
  keyEvents: [
    suceso('kickoff', undefined, '', []),
    suceso('goal---header', '1', "10'", ['L9', 'L7'], { scoringPlay: true }),
    suceso('penalty---scored', '2', "20'", ['V9'], { scoringPlay: true }),
    suceso('own-goal', '1', "30'", ['V2'], { scoringPlay: true }),
    suceso('penalty---saved', '2', "40'", ['V9']),
    suceso('substitution', '1', "60'", ['L13', 'L11']),
    suceso('goal', '1', '', ['L9'], { scoringPlay: true, shootout: true }),
  ],
});

test('ESPN: incidencias sin la tanda de penales, estadísticas, formaciones y árbitro', () => {
  const f = fichaDeEspn(resumen(), partido());
  assert.deepEqual(f.estado, { status: 'finalizado', score: { home: 2, away: 1 }, clock: null });
  assert.deepEqual(f.incidencias.map((i) => [i.tipo, i.lado, i.jugador, i.otro]), [
    ['gol', 'home', 'L9', 'L7'], ['gol-penal', 'away', 'V9', undefined], ['en-contra', 'home', 'V2', undefined],
    ['penal-errado', 'away', 'V9', undefined], ['cambio', 'home', 'L13', 'L11'],
  ]);
  assert.deepEqual(f.estadisticas, [
    { nombre: 'Posesión', home: '65%', away: '35%', parte: 65 }, { nombre: 'Remates', home: '10', away: '0', parte: 100 },
  ]);
  const { home, away } = f.formaciones;
  assert.deepEqual(home.lineas.map((l) => [l.titulo, l.jugadores.length]), [['Arquero', 1], ['Defensores', 4], ['Mediocampistas', 3], ['Delanteros', 3]]);
  assert.equal(home.lineas[3].jugadores[2].sale, "60'");
  assert.deepEqual(home.suplentes.map((j) => [j.nombre, j.entra]), [['L13', "60'"], ['L12', null]]);
  assert.equal(away, null);
  assert.equal(f.arbitro, 'Yael Falcón Pérez');
});

test('ESPN: antes de empezar no muestra los promedios de la temporada ni una formación incompleta', () => {
  const f = fichaDeEspn(resumen({ state: 'pre', cuantos: 7 }), partido({ status: 'programado' }));
  assert.deepEqual(f.estadisticas, []);
  assert.equal(f.formaciones, null);
  assert.equal(f.estado.score, null);
});

test('ESPN: una respuesta vacía no rompe', () => {
  assert.deepEqual(fichaDeEspn({}, partido()), { estado: null, incidencias: [], estadisticas: [], formaciones: null, arbitro: null });
});

// --- Promiedos ---

const cruce = (id, local, visita, scores) => ({ ...juego(id, local, visita), scores, start_time: '20-07-2024 16:00', league: { name: 'Liga' } });
const centro = { game: {
  ...juego('g', 'racing-club', 'godoy-cruz'),
  game_info: [{ name: 'Estadio', value: 'El Cilindro' }, { name: 'Árbitro', value: 'Juan' }, { name: 'Arg TV', value: 'ESPN, TNT Sports, ESPN, Sportdigital' }],
  statistics: [{ name: 'Total Remates', values: ['3', '1'] }, { name: 'Posesión', values: ['62%', '38%'] }, { name: 'Ataques', values: ['9', '9'] }],
  head_to_head: { games: [
    cruce('g', 'racing-club', 'godoy-cruz', [5, 0]), cruce('h', 'racing-club', 'godoy-cruz', [3, 0]),
    cruce('i', 'godoy-cruz', 'racing-club', [2, 0]), cruce('j', 'godoy-cruz', 'racing-club', [1, 1]),
  ] },
} };

test('Promiedos: canales sin repetir ni de afuera, e historial sin este partido', () => {
  const f = fichaDePromiedos(centro);
  assert.deepEqual(f.canales, ['ESPN', 'TNT Sports']);
  assert.deepEqual(f.estadisticas.map((e) => [e.nombre, e.home, e.away]), [['Posesión', '62%', '38%'], ['Remates', '3', '1']]);
  const { cruces, ...total } = f.historial;
  assert.deepEqual(total, { home: 1, away: 1, empates: 1 });
  assert.equal(cruces.length, 3);
  assert.equal(cruces[0].fecha, '2024-07-20');
  assert.equal(fichaDePromiedos({}), null);
});

// --- Pedidos ---

const red = (respuestas) => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const [, r] = Object.entries(respuestas).find(([k]) => url.includes(k)) ?? [];
    return r ? { ok: true, json: async () => r } : { ok: false, status: 500 };
  };
  return { urls, fetchImpl };
};
const TODO = { '/summary': resumen(), '/games/07-02-2027': dia(juego('g', 'racing-club', 'godoy-cruz')), '/gamecenter/g': centro };

test('cargarFicha: junta las dos fuentes y no repite Promiedos al actualizar', async () => {
  const r = red(TODO);
  const f = await cargarFicha(partido(), LIGA, { fetchImpl: r.fetchImpl });
  assert.deepEqual([f.arbitro, f.estadio, f.canales.length, f.incompleta], ['Yael Falcón Pérez', 'El Cilindro', 2, false]);
  assert.equal(r.urls.length, 3);
  const g = await cargarFicha(partido(), LIGA, { fetchImpl: r.fetchImpl, previa: f.promiedos });
  assert.equal(r.urls.length, 4);
  assert.deepEqual(g.canales, f.canales);
});

test('cargarFicha: si falta mucho o es de Promiedos, no le pide nada a ESPN', async () => {
  const ahora = new Date('2027-02-06T12:00:00-03:00');
  assert.ok(esPrevia(partido({ status: 'programado' }), ahora));
  assert.ok(!esPrevia(partido({ status: 'programado' }), new Date('2027-02-07T16:00:00-03:00')));
  for (const m of [partido({ status: 'programado' }), partido({ id: 'promiedos-g' })]) {
    const r = red(TODO);
    await cargarFicha(m, LIGA, { fetchImpl: r.fetchImpl, ahora });
    assert.ok(r.urls.every((u) => u.includes('promiedos')), r.urls.join(' '));
  }
});

test('cargarFicha: con una fuente caída muestra la otra y lo avisa; con todas, falla', async () => {
  const sinEspn = await cargarFicha(partido(), LIGA, { fetchImpl: red({ ...TODO, '/summary': null }).fetchImpl });
  assert.ok(sinEspn.incompleta && sinEspn.canales.length);
  const sinPromiedos = await cargarFicha(partido(), LIGA, { fetchImpl: red({ '/summary': resumen() }).fetchImpl });
  assert.ok(sinPromiedos.incompleta && sinPromiedos.formaciones);
  assert.equal(sinPromiedos.promiedos, null);
  await assert.rejects(cargarFicha(partido(), LIGA, { fetchImpl: red({}).fetchImpl }));
});

// Tests de los goleadores de Promiedos, con páginas armadas según las reales (diciembre de 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agregarPenales, createClient, cruzarEquipos, datosDePagina, descargarRondas, fechasDePromiedos, fechasPorPartido, fetchPromiedos, horaDePromiedos,
  juegosDeRonda, marcarDescensos, normalizarGoleadores, rondasRegulares, tablaAnual, tablaPromedios,
} from '../providers/promiedos.mjs';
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

test('fetchPromiedos: pide la página del equipo solo si el Tomba juega el torneo', async () => {
  const pedidos = [];
  const fetchImpl = async (url) => {
    pedidos.push(url);
    return { ok: true, text: async () => pagina(url.includes('/team/') ? EQUIPO : LIGA) };
  };
  const config = { espn: { scorersLimit: 25 }, promiedos: { liga: 'league/liga-profesional/hc', equipo: 'team/godoy-cruz/ihd' } };
  const client = createClient({ fetchImpl, log: () => {} });

  const { scorers: sin } = await fetchPromiedos(client, config, mapTeam, { participa: false });
  assert.deepEqual(pedidos, ['https://www.promiedos.com.ar/league/liga-profesional/hc']);
  assert.equal(sin.team.length, 0);

  const { scorers: con } = await fetchPromiedos(client, config, mapTeam, { participa: true });
  assert.equal(pedidos[2], 'https://www.promiedos.com.ar/team/godoy-cruz/ihd');
  assert.equal(con.team.length, 3);
});

test('antes de la primera fecha: sin goleadores, y no se toman los del torneo anterior', async () => {
  const sinGoles = { ...LIGA };
  delete sinGoles.players_statistics;
  const client = createClient({ fetchImpl: async () => ({ ok: true, text: async () => pagina(sinGoles) }), log: () => {} });
  const config = { espn: {}, promiedos: { liga: 'l', equipo: 'e' } };
  const { scorers } = await fetchPromiedos(client, config, mapTeam, { participa: true, matches: [{ id: '1', status: 'programado' }], year: 2027 });
  assert.deepEqual(scorers, { schemaVersion: 1, league: [], team: [] });
  assert.equal(client.stats().calls, 1);
  const viejo = { ...EQUIPO, stats: { filters: EQUIPO.stats.filters.map((f) => ({ ...f, name: `${f.name} - 2026` })) } };
  assert.deepEqual(normalizarGoleadores(LIGA, viejo, mapTeam, { year: 2027 }).team, []);
});

test('promedios: un ascendido sin partidos tiene promedio 0', () => {
  const liga = JSON.parse(JSON.stringify(LIGA_TABLAS));
  for (const v of liga.tables_groups[1].tables[0].table.rows[1].values) v.value = '0';
  const t = tablaPromedios(liga, mapTeam);
  assert.deepEqual([t.rows[1].played, t.rows[1].average], [0, 0]);
  assert.deepEqual(validateData({ standings: { schemaVersion: 1, tables: [t] } }), []);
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

// Tabla anual y promedios como en la página real (las claves de las temporadas no tienen que ver).
const filaTabla = (name, url_name, color, values) => ({
  entity: { type: 1, object: { name, url_name } },
  values: Object.entries(values).map(([key, value]) => ({ key, value: String(value) })),
  destination_color: color,
});
const LIGA_TABLAS = {
  ...LIGA,
  tables_groups: [
    ...LIGA.tables_groups,
    { name: '', tables: [{ name: 'Promedios - Relegation', table: {
      destinations: [{ color: '#E61034', name: 'Descenso' }],
      columns: [{ key: 'Pct', title: 'Prom' }, { key: 'Points', title: 'Pts' }, { key: 'GamePlayed', title: 'PJ' },
        { key: 'GamesWon', title: '24' }, { key: 'GamesEven', title: '25' }, { key: 'GamesLost', title: '26' }],
      rows: [
        filaTabla('Vélez Sarsfield', 'velez-sarsfield', null, { Points: 172, GamePlayed: 105, Pct: '1.638', GamesWon: 76, GamesEven: 40, GamesLost: 56 }),
        filaTabla('Estudiantes', 'estudiantes-rio-cuarto', '#E61034', { Points: 14, GamePlayed: 32, Pct: '0.438', GamesWon: 0, GamesEven: 0, GamesLost: 14 }),
      ],
    } }] },
    { name: '', tables: [{ name: 'Tabla Anual - Tabla Anual', table: {
      destinations: [{ color: '#0CF737', name: 'Campeón de Liga. Clasificado a Copa Libertadores 2027' },
        { color: '#F5CB25', name: 'CONMEBOL Libertadores' }, { color: '#23EBE4', name: 'CONMEBOL Sudamericana' }, { color: '#E61034', name: 'Descenso' }],
      columns: [],
      rows: [
        filaTabla('Boca Juniors', 'boca-juniors', '#0CF737', { GamePlayed: 32, Goals: '46:23', Ratio: 23, Points: 63, GamesWon: 17, GamesEven: 12, GamesLost: 3 }),
        filaTabla('Rosario Central', 'rosario-central', '#F5CB25', { GamePlayed: 32, Goals: '46:28', Ratio: 18, Points: 62, GamesWon: 18, GamesEven: 8, GamesLost: 6 }),
        filaTabla('River Plate', 'river-plate', '#F5CB25', { GamePlayed: 32, Goals: '40:30', Ratio: 10, Points: 55, GamesWon: 15, GamesEven: 10, GamesLost: 7 }),
        filaTabla('Lanús', 'lanus', '#23EBE4', { GamePlayed: 32, Goals: '30:30', Ratio: 0, Points: 50, GamesWon: 14, GamesEven: 8, GamesLost: 10 }),
        filaTabla('Godoy Cruz', 'godoy-cruz', null, { GamePlayed: 32, Goals: '30:31', Ratio: -1, Points: 40, GamesWon: 10, GamesEven: 10, GamesLost: 12 }),
        filaTabla('Estudiantes', 'estudiantes-rio-cuarto', '#E61034', { GamePlayed: 32, Goals: '15:47', Ratio: -32, Points: 14, GamesWon: 3, GamesEven: 5, GamesLost: 24 }),
      ],
    } }] },
  ],
};

test('tablaAnual: filas, goles "46:23" y franjas por color de destino', () => {
  const t = tablaAnual(LIGA_TABLAS, mapTeam);
  assert.equal(t.id, 'tabla-anual');
  assert.deepEqual(t.rows[0], {
    position: 1, team: mapTeam({ id: '5' }), played: 32, won: 17, drawn: 12, lost: 3, goalsFor: 46, goalsAgainst: 23, goalDiff: 23, points: 63,
  });
  assert.equal(t.rows[4].team.id, 'godoy-cruz');
  assert.deepEqual(t.zones, [
    { from: 1, to: 1, type: 'clasifica', label: 'Campeón de Liga. Clasificado a Copa Libertadores 2027' },
    { from: 2, to: 3, type: 'clasifica', label: 'Copa Libertadores' },
    { from: 4, to: 4, type: 'otro', label: 'Copa Sudamericana' },
    { from: 6, to: 6, type: 'descenso', label: 'Descenso' },
  ]);
  assert.deepEqual(validateData({ standings: { schemaVersion: 1, tables: [t] } }), []);
});

test('tablaPromedios: temporadas por el título de la columna, promedio de Promiedos controlado', () => {
  const t = tablaPromedios(LIGA_TABLAS, mapTeam);
  assert.deepEqual(t.seasons, [2024, 2025, 2026]);
  assert.deepEqual(t.rows.map((r) => [r.team.shortName, r.seasonPoints, r.points, r.played, r.average]), [
    ['VEL', [76, 40, 56], 172, 105, 1.638],
    ['ERC', [0, 0, 14], 14, 32, 0.438],
  ]);
  assert.deepEqual(t.zones, [{ from: 2, to: 2, type: 'descenso', label: 'Descenso' }]);
  assert.deepEqual(validateData({ standings: { schemaVersion: 1, tables: [t] } }), []);
});

test('tablas extra: sin tabla en la página no hay tabla; datos rotos fallan con mensaje', () => {
  assert.equal(tablaAnual(LIGA, mapTeam), null);
  assert.equal(tablaPromedios(LIGA, mapTeam), null);
  const roto = JSON.parse(JSON.stringify(LIGA_TABLAS));
  roto.tables_groups[1].tables[0].table.rows[0].values.find((v) => v.key === 'Points').value = '999';
  assert.throws(() => tablaPromedios(roto, mapTeam), /no suman el total/);
  const promMal = JSON.parse(JSON.stringify(LIGA_TABLAS));
  promMal.tables_groups[1].tables[0].table.rows[0].values.find((v) => v.key === 'Pct').value = '1.9';
  assert.throws(() => tablaPromedios(promMal, mapTeam), /no coincide con puntos/);
  roto.tables_groups[2].tables[0].table.rows[0].values.find((v) => v.key === 'Goals').value = '';
  assert.throws(() => tablaAnual(roto, mapTeam), /goles inválidos/);
});

// Plantel: página del equipo como la real (menú con países y plantel por grupos).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main as plantelMain } from '../fetch-plantel.mjs';
import { normalizarPlantel, paginasDeClubes, paisesDelMenu } from '../providers/promiedos.mjs';
import { validatePlantel } from '../lib/validate.mjs';
import { edad } from '../../JavaScript/lib/edad.js';

const persona = (name, extra = {}) => ({ entity: { type: 2, object: { name, formation_position: '', country_id: 'ba', birthdate: '', height: '', is_staff: false, ...extra } } });
const PROPS_EQUIPO = {
  menuData: { categories: [
    { name: 'Destacado', items: [] },
    { icon_url: 'https://api.promiedos.com.ar/images/country/ba/1', name: 'Argentina' },
    { icon_url: 'https://api.promiedos.com.ar/images/country/bbb/1', name: 'Uruguay' },
    { icon_url: 'https://api.promiedos.com.ar/images/country/fe/1', name: 'Internacional' },
  ] },
  data: {
    competitor: { name: 'Godoy Cruz' },
    squad: { groups: [
      { name: 'Dirección', rows: [persona('Pablo de Muner', { formation_position: 'Entrenador', is_staff: true })] },
      { name: 'Arqueros', rows: [persona('Nicolas Claa', { formation_position: 'Arquero', birthdate: '20/05/2004', height: '1.85' })] },
      { name: 'Defensores', rows: [persona('Lucas Arce', { formation_position: 'Defensa Lateral Derecho', birthdate: '31/12/1996', height: '1.72' })] },
      { name: 'Mediocampistas', rows: [persona('Vicente Poggi', { country_id: 'bbb', height: '0.073 kg' })] },
      { name: 'Delanteros', rows: [persona('Martín Pino', { country_id: 'zzz' })] },
    ] },
  },
};

test('paisesDelMenu: código de país → nombre, sin las categorías que no son países', () => {
  assert.deepEqual(paisesDelMenu(PROPS_EQUIPO.menuData), { ba: 'Argentina', bbb: 'Uruguay' });
});

test('normalizarPlantel: posiciones, cuerpo técnico, datos limpios y fotos por nombre o apellido', () => {
  const p = normalizarPlantel(PROPS_EQUIPO, { fotos: ['claa.jpg', 'lucas-arce.jpeg', 'campeones.webp'] });
  assert.deepEqual(p.cuerpoTecnico, [{ nombre: 'Pablo de Muner', nacionalidad: 'Argentina', rol: 'Entrenador' }]);
  assert.deepEqual(p.jugadores.map((j) => [j.id, j.posicion, j.foto]), [
    ['nicolas-claa', 'arquero', 'fotos/jugadores/claa.jpg'],
    ['lucas-arce', 'defensor', 'fotos/jugadores/lucas-arce.jpeg'],
    ['vicente-poggi', 'mediocampista', null],
    ['martin-pino', 'delantero', null],
  ]);
  assert.deepEqual(p.jugadores[1], {
    id: 'lucas-arce', nombre: 'Lucas Arce', nacionalidad: 'Argentina', posicion: 'defensor',
    puesto: 'Defensa Lateral Derecho', nacimiento: '1996-12-31', altura: 1.72, foto: 'fotos/jugadores/lucas-arce.jpeg',
  });
  // Altura con basura y país desconocido: null.
  assert.equal(p.jugadores[2].altura, null);
  assert.equal(p.jugadores[2].nacionalidad, 'Uruguay');
  assert.equal(p.jugadores[3].nacionalidad, null);
  assert.deepEqual(validatePlantel(p), []);
});

test('normalizarPlantel: falla con mensaje claro si cambió la página', () => {
  assert.throws(() => normalizarPlantel({ ...PROPS_EQUIPO, data: { squad: {} } }), /no tiene plantel/);
  const raro = JSON.parse(JSON.stringify(PROPS_EQUIPO));
  raro.data.squad.groups[1].name = 'Porteros';
  assert.throws(() => normalizarPlantel(raro), /posición desconocida/);
});

test('normalizarPlantel: dos homónimos quedan con ids distintos', () => {
  const props = structuredClone(PROPS_EQUIPO);
  props.data.squad.groups[3].rows.push(persona('Lucas Arce', { birthdate: '01/01/2001' }));
  const p = normalizarPlantel(props);
  assert.deepEqual(p.jugadores.map((j) => j.id), ['nicolas-claa', 'lucas-arce', 'vicente-poggi', 'lucas-arce-2', 'martin-pino']);
  assert.deepEqual(validatePlantel(p), []);
});

const ligaCon = (...clubes) => ({ tables_groups: [{ tables: [{ table: { rows: clubes.map(([id, name, url]) => equipoTabla(id, name, url)) } }] }] });
const enTabla = (...ids) => new Map(ids.map((id) => [id, { id, name: id }]));

test('paginasDeClubes: la página de cada club de la tabla, también los que se escriben distinto', () => {
  const liga = ligaCon(['a1', 'Godoy Cruz', 'godoy-cruz'], ['a2', 'Mitre (SdE)', 'mitre-sde'], ['a3', 'Otro', 'otro']);
  const { paginas, faltan } = paginasDeClubes(liga, mapTeam, enTabla('godoy-cruz', 'mitre-santiago-del-estero', 'quilmes'));
  assert.deepEqual([...paginas].map(([id, p]) => [id, p.path]), [['godoy-cruz', 'team/godoy-cruz/a1'], ['mitre-santiago-del-estero', 'team/mitre-sde/a2']]);
  assert.deepEqual(faltan, ['quilmes']);
});

test('fetch-plantel: un club que falla o llega a medias no toca lo publicado, y las fotos son solo del club que las tiene', async (t) => {
  const salida = mkdtempSync(join(tmpdir(), 'planteles-'));
  t.after(() => rmSync(salida, { recursive: true }));
  t.mock.method(console, 'log', () => {});
  const conPlantel = (jugadores) => ({ menuData: {}, data: { squad: { groups: [{ name: 'Arqueros', rows: jugadores.map((n) => persona(n)) }] } } });
  let respuesta = conPlantel(['Nicolas Claa', 'Juan Uno', 'Juan Dos', 'Juan Tres']);
  const client = {
    page: async () => ligaCon(['a1', 'Godoy Cruz', 'godoy-cruz'], ['a2', 'Lanús', 'lanus'], ['a3', 'Tigre', 'tigre']),
    props: async (path) => { if (path.includes('tigre')) throw new Error('HTTP 500'); return respuesta; },
  };
  const correr = () => plantelMain({ dryRun: false, client, salida, ligas: [{ clave: 'x', dir: 'x', promiedos: 'x' }], equiposDe: () => enTabla('godoy-cruz', 'lanus', 'tigre') });
  const de = (id) => JSON.parse(readFileSync(join(salida, `${id}.json`), 'utf8'));

  const uno = await correr();
  assert.deepEqual([uno.bien, uno.cambios], [2, 2]);
  assert.match(uno.avisos.join(), /tigre: HTTP 500/);
  assert.equal(de('godoy-cruz').jugadores[0].foto, 'fotos/jugadores/claa.jpg');
  assert.equal(de('lanus').jugadores[0].foto, null);

  assert.equal((await correr()).cambios, 0);
  respuesta = conPlantel(['Nicolas Claa']);
  const dos = await correr();
  assert.equal(dos.cambios, 0);
  assert.match(dos.avisos.join(), /trae 1 jugadores y había 4/);
  assert.equal(de('lanus').jugadores.length, 4);
});

test('validatePlantel: detecta datos inválidos', () => {
  const p = normalizarPlantel(PROPS_EQUIPO);
  assert.deepEqual(validatePlantel({ ...p, jugadores: [] }), ['plantel: jugadores debe ser una lista con jugadores']);
  const malo = { ...p, jugadores: [{ ...p.jugadores[0], posicion: 'líbero', nacimiento: '20/05/2004' }, p.jugadores[0]] };
  const errores = validatePlantel(malo);
  assert.ok(errores.some((e) => /posicion/.test(e)) && errores.some((e) => /nacimiento/.test(e)) && errores.some((e) => /repetido/.test(e)));
});

test('edad: cumplida al día', () => {
  assert.equal(edad('1996-12-31', '2026-12-11'), 29);
  assert.equal(edad('1996-12-31', '2026-12-31'), 30);
  assert.equal(edad(null, '2026-12-11'), null);
});

// ---------------------------------------------------------------------------
// Números de fecha (Primera Nacional)
// ---------------------------------------------------------------------------

const club = (id) => ({ id, name: id });
const partido = (id, date, home, away) => ({ id, date, home: club(home), away: club(away) });
// Promiedos: start_time en hora de Argentina (country_id=AR).
const juego = (local, visitante, start_time) => ({ teams: [{ url_name: local }, { url_name: visitante }], start_time });

test('fechas: rondas de la fase regular y hora de Argentina', () => {
  const liga = { games: { filters: [
    { name: 'Partidos actuales', key: 'latest' }, { name: 'Fecha 1', key: '419_46_1_1' }, { name: 'Fecha 2', key: '419_46_1_2' },
    { name: 'Reducido - Primera Fase', key: 'x' }, { name: 'Final', key: 'y' },
  ] } };
  assert.deepEqual(rondasRegulares(liga), [{ fecha: 1, key: '419_46_1_1' }, { fecha: 2, key: '419_46_1_2' }]);
  assert.throws(() => rondasRegulares({}), /games.filters/);
  // 19:00 de Argentina = 22:00 UTC.
  assert.equal(new Date(horaDePromiedos('12-12-2026 19:00')).toISOString(), '2026-12-12T22:00:00.000Z');
  assert.ok(Number.isNaN(horaDePromiedos('mañana')));
  assert.deepEqual(juegosDeRonda({ games: [juego('a', 'b', '12-12-2026 19:00')] }, 4),
    [{ fecha: 4, local: 'a', visitante: 'b', hora: Date.parse('2026-12-12T22:00:00Z') }]);
  assert.throws(() => juegosDeRonda({}, 4), /Fecha 4/);
});

// Cuatro equipos, ida y vuelta (6 fechas). En Promiedos dos se llaman distinto.
const ESPN_NOMBRE = { mitre: 'mitre-santiago-del-estero', guemes: 'guemes', tomba: 'godoy-cruz', colon: 'colon' };
const PROM_NOMBRE = { mitre: 'mitre-sde', guemes: 'club-atletico-guemes', tomba: 'godoy-cruz', colon: 'colon' };
const FIXTURE = [
  [1, 'tomba', 'colon', '2026-02-14'], [1, 'mitre', 'guemes', '2026-02-14'],
  [2, 'colon', 'mitre', '2026-02-21'], [2, 'guemes', 'tomba', '2026-02-21'],
  [3, 'tomba', 'mitre', '2026-02-28'], [3, 'colon', 'guemes', '2026-02-28'],
  [4, 'colon', 'tomba', '2026-03-07'], [4, 'guemes', 'mitre', '2026-03-07'],
  [5, 'mitre', 'colon', '2026-03-14'], [5, 'tomba', 'guemes', '2026-03-14'],
  // Fecha 6: Guemes-Colón postergado al final.
  [6, 'mitre', 'tomba', '2026-03-21'], [6, 'guemes', 'colon', '2026-04-04'],
];
const partidosEspn = FIXTURE.map(([, h, a, d], i) => partido(`e${i}`, `${d}T19:00:00-03:00`, ESPN_NOMBRE[h], ESPN_NOMBRE[a]));
const [dd, mm, yy] = [(d) => d.slice(8, 10), (d) => d.slice(5, 7), (d) => d.slice(0, 4)];
const juegosProm = FIXTURE.map(([f, h, a, d]) => ({ fecha: f, local: PROM_NOMBRE[h], visitante: PROM_NOMBRE[a], hora: horaDePromiedos(`${dd(d)}-${mm(d)}-${yy(d)} 19:00`) }));

test('fechas: cruza equipos con otro nombre por los partidos', () => {
  const cruce = cruzarEquipos(partidosEspn, juegosProm);
  assert.equal(cruce.get('mitre-santiago-del-estero'), 'mitre-sde');
  assert.equal(cruce.get('guemes'), 'club-atletico-guemes');
  assert.equal(cruce.get('godoy-cruz'), 'godoy-cruz');
});

test('fechas: número de fecha de cada partido, con el postergado en su fecha', () => {
  const fechas = fechasPorPartido(partidosEspn, juegosProm);
  assert.deepEqual(Object.values(fechas), FIXTURE.map(([f]) => f));
  // Un partido que Promiedos no tiene: error (se usa el cálculo propio).
  assert.throws(() => fechasPorPartido([...partidosEspn, partido('x', '2026-05-01T19:00:00-03:00', 'colon', 'colon')], juegosProm), /no están en Promiedos/);
  // Un equipo imposible de cruzar: error.
  assert.throws(() => fechasPorPartido([partido('y', '2026-05-01T19:00:00-03:00', 'nadie', 'otro')], juegosProm), /sin cruzar/);
});

test('fechas: descarga la página de la liga y una consulta por fecha', async () => {
  const pedidos = [];
  const liga = { games: { filters: [{ name: 'Fecha 1', key: 'k1' }, { name: 'Fecha 2', key: 'k2' }, { name: 'Final', key: 'kf' }] } };
  const client = createClient({
    log: () => {},
    fetchImpl: async (url) => {
      pedidos.push(url);
      if (url.includes('www.')) return { ok: true, text: async () => pagina(liga) };
      const r = url.includes('/k1') ? 1 : 2;
      const js = juegosProm.filter((j) => j.fecha === r).map((j) => juego(j.local, j.visitante, FIXTURE.find(([f, h, a]) => f === r && PROM_NOMBRE[h] === j.local && PROM_NOMBRE[a] === j.visitante).at(3).split('-').reverse().join('-') + ' 19:00'));
      return { ok: true, json: async () => ({ games: js }) };
    },
  });
  const fechas = await fechasDePromiedos(client, 'league/primera-nacional/ebj', partidosEspn.slice(0, 4));
  assert.deepEqual(Object.values(fechas), [1, 1, 2, 2]);
  assert.deepEqual(pedidos, [
    'https://www.promiedos.com.ar/league/primera-nacional/ebj',
    'https://api.promiedos.com.ar/league/games/ebj/k1?country_id=AR',
    'https://api.promiedos.com.ar/league/games/ebj/k2?country_id=AR',
  ]);
});

// Promiedos contesta por momentos con fechas vacías o a medias. respuestas: por vuelta.
const clienteInestable = (vueltas) => {
  let v = -1;
  const pedidos = [];
  return {
    pedidos,
    page: async () => { v += 1; return { games: { filters: vueltas[v].lista.map((n) => ({ name: `Fecha ${n}`, key: `k${n}` })) } }; },
    api: async (path) => {
      const n = Number(/k(\d+)/.exec(path)[1]);
      pedidos.push(`${v}:k${n}`);
      return { games: juegosProm.filter((j) => j.fecha === n).slice(0, vueltas[v][n] ?? 2).map((j, i) => {
        const [y, m, d] = new Date(j.hora).toISOString().slice(0, 10).split('-');
        return { id: `${n}-${i}`, ...juego(j.local, j.visitante, `${d}-${m}-${y} 19:00`) };
      }) };
    },
  };
};

test('rondas incompletas: junta varias vueltas y vuelve a pedir solo lo que falta', async () => {
  const c = clienteInestable([{ lista: [1, 2], 2: 0 }, { lista: [1, 2, 3], 2: 1 }, { lista: [1, 2, 3] }]);
  const { rondas, completo } = await descargarRondas(c, 'league/x/ebj', { espera: 0 });
  assert.equal(completo, true);
  assert.deepEqual(rondas.map((r) => [r.fecha, r.body.games.length]), [[1, 2], [2, 2], [3, 2]]);
  assert.deepEqual(c.pedidos, ['0:k1', '0:k2', '1:k2', '1:k3', '2:k2']);
  // La lista de fechas cortada se nota por el total.
  const corta = clienteInestable([{ lista: [1] }, { lista: [1] }]);
  assert.equal((await descargarRondas(corta, 'league/x/ebj', { espera: 0, intentos: 2, total: 4 })).completo, false);
});

test('fechas incompletas: devuelve las confirmadas; con menos de la mitad, error', async () => {
  const c = () => clienteInestable([{ lista: [1, 2, 3, 4, 5, 6], 6: 1 }]);
  const fechas = await fechasDePromiedos(c(), 'league/x/ebj', partidosEspn, { espera: 0, intentos: 1 });
  assert.equal(Object.keys(fechas).length, partidosEspn.length - 1);
  const vacio = clienteInestable([{ lista: [1, 2, 3, 4, 5, 6], 1: 2, 2: 2, 3: 0, 4: 0, 5: 0, 6: 0 }]);
  await assert.rejects(fechasDePromiedos(vacio, 'league/x/ebj', partidosEspn, { espera: 0, intentos: 1 }), /no trae|sin cruzar/);
  // Una temporada que Promiedos ya no muestra.
  const vieja = partidosEspn.map((m) => ({ ...m, date: m.date.replace('2026', '2025') }));
  await assert.rejects(fechasDePromiedos(c(), 'league/x/ebj', vieja, { espera: 0, intentos: 1 }), { otraTemporada: true });
});

test('marcarDescensos: franja en la anual y, si el último es el mismo en las dos, dos por la anual', () => {
  const tablas = (ultimoAnual, played = 5) => [
    { id: 'tabla-anual', zones: [], rows: ['a', 'b', ultimoAnual].map((id) => ({ team: { id }, played })) },
    { id: 'promedios', zones: [{ from: 3, to: 3, type: 'descenso', label: 'Descenso' }], rows: ['x', 'y', 'z'].map((id) => ({ team: { id }, played })) },
  ];
  const franjas = (ts) => ts.map((t) => t.zones.map((z) => [z.from, z.to]));
  assert.deepEqual(franjas(marcarDescensos(tablas('w'), 1)), [[[3, 3]], [[3, 3]]]);
  assert.deepEqual(franjas(marcarDescensos(tablas('z'), 1)), [[[2, 3]], [[3, 3]]]);
  assert.deepEqual(franjas(marcarDescensos(tablas('z', 0), 1)), [[[3, 3]], [[3, 3]]], 'sin jugar no se suma nada');
  assert.deepEqual(franjas(marcarDescensos(tablas('z'), 0)), [[], [[3, 3]]]);
});

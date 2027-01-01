// Tema por club: colores legibles, datos completos y cálculos de partidos y goleadores del club.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CLUBES, NEUTRO, PATRONES, SELECCION } from '../../JavaScript/lib/clubes.js';
import { OSCURO, agruparClubes, clubesDeLaLista, clubesDescendidos, contraste, goleadoresDelClub, mezclar, partidosDelClub, tema, equipoEnDatos } from '../../JavaScript/lib/club.js';
import { EQUIPOS_ESPN, slug } from '../providers/espn.mjs';
import { clubesSinTema, informe, lineaClub } from '../clubes-sin-tema.mjs';

const TINTA = '#12223b'; // $tinta en sass/partials/_variables.scss
const SOBRE_OSCURO = '#c9d6ea'; // texto secundario del tablero (sass/partials/_main.scss)
const TINTA_OSCURO = '#e6ecf4'; // --t-tinta del modo oscuro en sass/partials/_variables.scss

test('colores: legibles para cada club (AA) y patrón conocido', () => {
  // 'club-sin-tema' no está en la lista (tema neutro); sin club, la Selección.
  for (const [id, c] of Object.entries({ ...CLUBES, 'club-sin-tema': NEUTRO, '': SELECCION })) {
    const { v, p } = tema(id);
    assert.equal(v['--club-primario'], c.primario, id);
    assert.ok(PATRONES.includes(p), `${id}: patrón ${p}`);
    // Texto blanco sobre el color del club (botones, encabezado) y el color como texto sobre blanco.
    assert.ok(contraste(v['--club-primario'], '#ffffff') >= 4.5, `${id}: primario vs blanco ${contraste(v['--club-primario'], '#ffffff').toFixed(2)}`);
    assert.ok(contraste(v['--club-oscuro'], '#ffffff') >= 7, `${id}: oscuro vs blanco`);
    // Texto secundario claro sobre el fondo oscuro del tablero de la portada (sass/partials/_main.scss).
    assert.ok(contraste(v['--club-oscuro'], SOBRE_OSCURO) >= 4.5, `${id}: texto claro sobre oscuro ${contraste(v['--club-oscuro'], SOBRE_OSCURO).toFixed(2)}`);
    // Fondos suaves: texto normal y el color del club encima.
    assert.ok(contraste(v['--club-claro'], TINTA) >= 7, `${id}: claro vs tinta`);
    assert.ok(contraste(v['--club-claro'], v['--club-primario']) >= 4.5, `${id}: primario sobre claro ${contraste(v['--club-claro'], v['--club-primario']).toFixed(2)}`);
    // Modo oscuro: el color del club como texto (--club-vivo) sobre el fondo, las filas alternas y el
    // tinte del club, y el texto normal sobre ese tinte.
    for (const f of [OSCURO.fondo, OSCURO.cal, v['--club-claro-o']]) {
      assert.ok(contraste(v['--club-vivo'], f) >= 4.5, `${id}: vivo ${v['--club-vivo']} sobre ${f} ${contraste(v['--club-vivo'], f).toFixed(2)}`);
    }
    assert.ok(contraste(v['--club-claro-o'], TINTA_OSCURO) >= 7, `${id}: tinta sobre el tinte oscuro`);
    for (const k of ['--club-c1', '--club-c2']) assert.match(v[k], /^#[0-9a-f]{6}$/i, `${id}: ${k}`);
  }
});

test('modo oscuro: los fondos de JavaScript son los del CSS y los textos se leen (AA)', () => {
  const scss = readFileSync('sass/partials/_variables.scss', 'utf8');
  const oscuro = scss.slice(scss.indexOf(":root[data-tema='oscuro']"));
  const valor = (k) => oscuro.match(new RegExp(`--t-${k}: (#[0-9a-f]{6});`, 'i'))?.[1];
  assert.equal(valor('fondo'), OSCURO.fondo);
  assert.equal(valor('cal'), OSCURO.cal);
  assert.equal(valor('tinta'), TINTA_OSCURO);
  for (const f of [valor('fondo'), valor('cal')]) {
    assert.ok(contraste(valor('tinta'), f) >= 7, `tinta sobre ${f}`);
    assert.ok(contraste(valor('gris'), f) >= 4.5, `gris sobre ${f}`);
    for (const k of ['perdido-texto', 'ganado-texto']) {
      const c = oscuro.match(new RegExp(`--${k}: (#[0-9a-f]{6});`, 'i'))[1];
      assert.ok(contraste(c, f) >= 4.5, `${k} sobre ${f}: ${contraste(c, f).toFixed(2)}`);
    }
  }
});

test('Selección: el CSS, las páginas y el manifiesto tienen los mismos colores de respaldo', () => {
  const { v } = tema(null);
  const scss = readFileSync('sass/partials/_variables.scss', 'utf8');
  for (const k of ['--club-primario', '--club-oscuro', '--club-claro', '--club-vivo', '--club-claro-o', '--club-c1']) assert.ok(scss.includes(`var(${k}, ${v[k]})`), `${k}: ${v[k]}`);
  for (const f of ['index.html', '404.html', 'offline.html', 'html/partidos.html', 'html/prode.html']) {
    assert.ok(readFileSync(f, 'utf8').includes(`name="theme-color" content="${v['--club-primario']}"`), f);
  }
  assert.equal(JSON.parse(readFileSync('manifest.webmanifest', 'utf8')).theme_color, v['--club-primario']);
});

test('clubes: todos los equipos de ESPN tienen tema y escudo', () => {
  for (const [codigo, nombre] of Object.values(EQUIPOS_ESPN)) {
    const c = CLUBES[slug(nombre)];
    assert.ok(c, `${nombre} (${slug(nombre)}) sin tema en JavaScript/lib/clubes.js`);
    assert.equal(c.codigo, codigo, `${nombre}: código`);
  }
  // Los clubes de las tablas de data/ no se controlan acá: cambian con cada temporada y los publica
  // el bot, que no corre los tests. Los controla scripts/clubes-sin-tema.mjs en la corrida de datos.
  for (const c of Object.values(CLUBES)) {
    if (c.codigo && !['COL'].includes(c.codigo)) assert.ok(existsSync(`fotos/escudos/${c.codigo}.png`), `falta el escudo ${c.codigo}`);
  }
});

test('clubes sin tema: los de las tablas que faltan en clubes.js, sin repetidos', () => {
  const fila = (id, name) => ({ team: { id, name } });
  const tablas = [
    { liga: 'primera', standings: { tables: [{ rows: [fila('boca-juniors', 'Boca Juniors'), fila('club-nuevo', 'Club Nuevo')] }, { rows: [fila('club-nuevo', 'Club Nuevo')] }] } },
    { liga: 'nacional', standings: { tables: [{ rows: [fila('quilmes', 'Quilmes'), fila("o'higgins", "O'Higgins")] }] } },
    { liga: 'nacional', standings: null },
  ];
  const faltan = clubesSinTema(tablas);
  assert.deepEqual(faltan, [
    { id: 'club-nuevo', nombre: 'Club Nuevo', liga: 'primera' },
    { id: "o'higgins", nombre: "O'Higgins", liga: 'nacional' },
  ]);
  assert.deepEqual(clubesSinTema(tablas, { 'club-nuevo': {}, "o'higgins": {}, 'boca-juniors': {}, quilmes: {} }), []);
  // La línea sugerida se puede pegar tal cual en clubes.js.
  assert.equal(lineaClub(faltan[0]), "  'club-nuevo': { nombre: 'Club Nuevo', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones' },");
  const entrada = Function(`return {${lineaClub(faltan[1])}}`)();
  assert.equal(entrada["o'higgins"].nombre, "O'Higgins");
  assert.equal(entrada["o'higgins"].liga, 'nacional');
  assert.match(informe(faltan), /Club Nuevo \(`club-nuevo`, Primera\)/);
});

test('clubes que dejaron las dos ligas: siguen con tema pero no aparecen en el selector sin datos', () => {
  const lista = clubesDeLaLista().flatMap((g) => g.equipos.map((t) => t.id));
  for (const [id, c] of Object.entries(CLUBES)) {
    assert.ok([undefined, 'primera', 'nacional', 'otra'].includes(c.liga), `${id}: liga ${c.liga}`);
    assert.equal(lista.includes(id), c.liga !== 'otra', id);
  }
});

test('selector: Primera arriba, Nacional abajo, sin repetidos ni grupos vacíos', () => {
  const t = (id, name) => ({ id, name, logo: null });
  const g = agruparClubes(
    [t('river-plate', 'River Plate'), t('boca-juniors', 'Boca Juniors'), t('river-plate', 'River Plate')],
    [t('quilmes', 'Quilmes'), t('boca-juniors', 'Boca Juniors'), t('almagro', 'Almagro')],
  );
  assert.deepEqual(g.map((x) => x.clave), ['primera', 'nacional']);
  assert.deepEqual(g[0].equipos.map((x) => x.id), ['boca-juniors', 'river-plate']);
  assert.deepEqual(g[1].equipos.map((x) => x.id), ['almagro', 'quilmes']);
  assert.deepEqual(agruparClubes([], [t('quilmes', 'Quilmes')]).map((x) => x.clave), ['nacional']);
  assert.deepEqual(agruparClubes([], []), []);
});

test('selector: un recién descendido que no está en ninguna tabla no desaparece', () => {
  const t = (id, name) => ({ id, name, logo: null });
  const g = agruparClubes([t('boca-juniors', 'Boca Juniors')], [t('colon', 'Colón'), ...clubesDescendidos()]);
  assert.deepEqual(g[1].equipos.map((x) => x.id), ['aldosivi', 'colon', 'estudiantes-rc']);
});

test('selector sin datos: la lista de temas se reparte por liga', () => {
  const g = clubesDeLaLista();
  assert.deepEqual(g.map((x) => x.clave), ['primera', 'nacional']);
  assert.ok(g[1].equipos.some((x) => x.id === 'quilmes' && x.logo === null));
  assert.ok(g[0].equipos.some((x) => x.id === 'boca-juniors' && x.logo === 'fotos/escudos/BOC.png'));
});

test('mezclar y contraste', () => {
  assert.equal(mezclar('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(Math.round(contraste('#000000', '#ffffff')), 21);
});

const eq = (id, name) => ({ id, name, shortName: name.slice(0, 3).toUpperCase(), logo: `fotos/escudos/${name.slice(0, 3).toUpperCase()}.png` });
const GOD = eq('godoy-cruz', 'Godoy Cruz');
const BOC = eq('boca-juniors', 'Boca Juniors');
const RIV = eq('river-plate', 'River Plate');
const m = (id, date, home, away, goals) => ({ id, date, status: 'finalizado', home, away, score: { home: 0, away: 0 }, goals });

test('partidos del club: liga y equipo propio, sin repetir y en orden', () => {
  const fixtures = {
    matches: [m('1', '2027-02-01T21:00:00-03:00', GOD, BOC)],
    league: { name: 'x', matches: [m('2', '2027-01-20T21:00:00-03:00', RIV, GOD), m('1', '2027-02-01T21:00:00-03:00', GOD, BOC), m('3', '2027-01-25T21:00:00-03:00', BOC, RIV)] },
  };
  assert.deepEqual(partidosDelClub(fixtures, 'godoy-cruz').map((x) => x.id), ['2', '1']);
  assert.deepEqual(partidosDelClub(fixtures, null), []);
  assert.equal(equipoEnDatos('river-plate', { fixtures }).name, 'River Plate');
});

test('goleadores del club: suma por jugador, sin goles en contra, con penales y puestos compartidos', () => {
  const partidos = [
    m('1', '2027-01-20', GOD, BOC, [
      { team: 'home', player: 'A. Auzmendi', minute: "10'" },
      { team: 'home', player: 'X. Rival', minute: "20'", ownGoal: true },
      { team: 'away', player: 'E. Cavani', minute: "30'" },
      { team: 'home', player: 'S. Andino', minute: "40'", penalty: true },
    ]),
    m('2', '2027-01-27', RIV, GOD, [{ team: 'away', player: 'A. Auzmendi', minute: "5'", penalty: true }]),
  ];
  const g = goleadoresDelClub(partidos, 'godoy-cruz');
  assert.deepEqual(g.map((s) => [s.rank, s.player.name, s.goals, s.penalties]), [
    [1, 'A. Auzmendi', 2, 1],
    [2, 'S. Andino', 1, 1],
  ]);
  assert.equal(g[0].team.id, 'godoy-cruz');
  assert.deepEqual(goleadoresDelClub(partidos, 'boca-juniors').map((s) => s.player.name), ['E. Cavani']);
});

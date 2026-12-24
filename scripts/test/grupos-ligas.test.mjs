// Tests de las ligas agrupadas de la página de Partidos (JavaScript/lib/grupos-ligas.js) y de
// su configuración (JavaScript/home/config.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  TOMBA, agruparLigas, dividirCarga, elegirVista, hashDeVista, moverIndice, unirLigas,
} from '../../JavaScript/lib/grupos-ligas.js';
import { CONFIG } from '../../JavaScript/home/config.js';

const GRUPOS = [
  { clave: 'argentina', nombre: 'Argentina' },
  { clave: 'europa', nombre: 'Europa' },
  { clave: 'copas', nombre: 'Copas' },
];
const liga = (clave, grupo) => ({ clave, nombre: clave, grupo });
const claves = (gs) => gs.map((g) => [g.clave, g.ligas.map((l) => l.clave)]);

test('agruparLigas: cada liga en su grupo, en el orden de la configuración', () => {
  const ligas = [liga('primera', 'argentina'), liga('premier', 'europa'), liga('nacional', 'argentina'), liga('champions', 'copas')];
  assert.deepEqual(claves(agruparLigas(GRUPOS, ligas)), [
    ['argentina', ['primera', 'nacional']],
    ['europa', ['premier']],
    ['copas', ['champions']],
  ]);
});

test('agruparLigas: un grupo sin ligas publicadas no aparece', () => {
  const ligas = [liga('primera', 'argentina'), liga('nacional', 'argentina')];
  assert.deepEqual(claves(agruparLigas(GRUPOS, ligas)), [['argentina', ['primera', 'nacional']]]);
  assert.deepEqual(agruparLigas(GRUPOS, []), []);
});

test('agruparLigas: una liga con un grupo desconocido va a "Otras", al final', () => {
  const gs = agruparLigas(GRUPOS, [liga('mls', 'america'), liga('primera', 'argentina'), liga('x', undefined)]);
  assert.deepEqual(claves(gs), [['argentina', ['primera']], ['otras', ['mls', 'x']]]);
  assert.equal(gs.at(-1).nombre, 'Otras');
});

test('agruparLigas: no modifica la configuración', () => {
  const grupos = structuredClone(GRUPOS);
  agruparLigas(grupos, [liga('primera', 'argentina')]);
  assert.deepEqual(grupos, GRUPOS);
});

const gruposCargados = agruparLigas(GRUPOS, [
  liga('primera', 'argentina'), liga('nacional', 'argentina'),
  liga('premier', 'europa'), liga('laliga', 'europa'),
]);

test('elegirVista: #tomba, vacío o desconocido abre Godoy Cruz', () => {
  for (const h of ['#tomba', '', '#', '#calendario', '#cualquiera', null, undefined]) {
    assert.deepEqual(elegirVista(h, gruposCargados), { grupo: TOMBA, liga: null }, String(h));
  }
});

test('elegirVista: #<liga> abre esa liga en su grupo (siguen andando #primera y #nacional)', () => {
  assert.deepEqual(elegirVista('#primera', gruposCargados), { grupo: 'argentina', liga: 'primera' });
  assert.deepEqual(elegirVista('#nacional', gruposCargados), { grupo: 'argentina', liga: 'nacional' });
  assert.deepEqual(elegirVista('#laliga', gruposCargados), { grupo: 'europa', liga: 'laliga' });
  assert.deepEqual(elegirVista('nacional', gruposCargados), { grupo: 'argentina', liga: 'nacional' });
});

test('elegirVista: #<grupo> abre la última liga mirada de ese grupo, o la primera', () => {
  assert.deepEqual(elegirVista('#europa', gruposCargados), { grupo: 'europa', liga: 'premier' });
  assert.deepEqual(elegirVista('#europa', gruposCargados, { ultimaLiga: { europa: 'laliga' } }), { grupo: 'europa', liga: 'laliga' });
  // Una liga recordada que ya no está publicada no rompe: abre la primera.
  assert.deepEqual(elegirVista('#europa', gruposCargados, { ultimaLiga: { europa: 'serie-a' } }), { grupo: 'europa', liga: 'premier' });
});

test('elegirVista: un grupo vacío (oculto) en la dirección abre lo que va por defecto', () => {
  assert.deepEqual(elegirVista('#copas', gruposCargados), { grupo: TOMBA, liga: null });
  assert.deepEqual(elegirVista('#copas', gruposCargados, { porDefecto: 'nacional' }), { grupo: 'argentina', liga: 'nacional' });
});

test('elegirVista: si el Tomba no juega ninguna liga, el defecto es una liga', () => {
  assert.deepEqual(elegirVista('', gruposCargados, { porDefecto: 'primera' }), { grupo: 'argentina', liga: 'primera' });
  // Defecto inválido: la primera liga del primer grupo.
  assert.deepEqual(elegirVista('', gruposCargados, { porDefecto: 'nada' }), { grupo: 'argentina', liga: 'primera' });
  // Sin grupos: Godoy Cruz.
  assert.deepEqual(elegirVista('', [], { porDefecto: 'nada' }), { grupo: TOMBA, liga: null });
});

test('hashDeVista: la liga si hay una, si no el grupo', () => {
  assert.equal(hashDeVista({ grupo: TOMBA, liga: null }), '#tomba');
  assert.equal(hashDeVista({ grupo: 'europa', liga: 'laliga' }), '#laliga');
  assert.equal(hashDeVista({ grupo: 'europa', liga: null }), '#europa');
  // Ida y vuelta.
  for (const g of gruposCargados) {
    for (const l of g.ligas) {
      const vista = { grupo: g.clave, liga: l.clave };
      assert.deepEqual(elegirVista(hashDeVista(vista), gruposCargados), vista);
    }
  }
});

test('moverIndice: flechas dan la vuelta, Home y End van a las puntas', () => {
  assert.equal(moverIndice(0, 4, 'ArrowRight'), 1);
  assert.equal(moverIndice(3, 4, 'ArrowRight'), 0);
  assert.equal(moverIndice(0, 4, 'ArrowLeft'), 3);
  assert.equal(moverIndice(2, 4, 'Home'), 0);
  assert.equal(moverIndice(1, 4, 'End'), 3);
  assert.equal(moverIndice(2, 4, 'Enter'), 2);
  assert.equal(moverIndice(0, 0, 'ArrowRight'), -1);
});

// La configuración real: que sumar una liga no rompa nada en silencio.
test('config: grupos y ligas con claves únicas, cada liga en un grupo que existe y con sigla', () => {
  const grupos = CONFIG.grupos.map((g) => g.clave);
  const ligas = CONFIG.ligas.map((l) => l.clave);
  assert.deepEqual(grupos, ['argentina', 'copas', 'europa']);
  assert.equal(new Set([...grupos, ...ligas, TOMBA]).size, grupos.length + ligas.length + 1, 'claves repetidas entre grupos, ligas y tomba');
  for (const l of CONFIG.ligas) {
    assert.ok(grupos.includes(l.grupo), `${l.clave}: grupo "${l.grupo}" no existe`);
    assert.match(l.sigla ?? '', /^[A-Z0-9]{1,4}$/, `${l.clave}: sigla de 1 a 4 letras`);
    assert.match(l.clave, /^[a-z0-9-]+$/, `${l.clave}: la clave va en la dirección (#clave)`);
    if (l.escudo) assert.ok(existsSync(new URL(`../../${l.escudo}`, import.meta.url)), `${l.clave}: no existe ${l.escudo}`);
  }
});

test('config: Argentina (con sus copas), las copas de la Conmebol y las 5 grandes ligas de Europa', () => {
  const gs = agruparLigas(CONFIG.grupos, CONFIG.ligas);
  assert.deepEqual(claves(gs), [
    ['argentina', ['primera', 'nacional', 'trofeo-campeones', 'copa-argentina']],
    ['copas', ['libertadores', 'sudamericana']],
    ['europa', ['premier', 'laliga', 'serie-a', 'bundesliga', 'ligue-1']],
  ]);
});

test('config: la Temporada del Inicio solo usa ligas argentinas, sin copas', () => {
  const inicio = CONFIG.ligas.filter((l) => l.grupo === 'argentina' && !l.copa);
  assert.deepEqual(inicio.map((l) => l.clave), ['primera', 'nacional']);
});

test('config: las copas del sitio coinciden con las que baja el workflow', async () => {
  const { DATA_CONFIG } = await import('../config.mjs');
  const sitio = CONFIG.ligas.filter((l) => l.copa);
  assert.deepEqual(sitio.map((l) => l.clave), DATA_CONFIG.copas.map((c) => c.clave));
  for (const l of sitio) assert.equal(`data/${l.dir}`.replace(/\/$/, ''), DATA_CONFIG.copas.find((c) => c.clave === l.clave).dir);
});

test('config: las ligas de Europa del sitio coinciden con las que baja el workflow', async () => {
  const { DATA_CONFIG } = await import('../config.mjs');
  const sitio = CONFIG.ligas.filter((l) => l.grupo === 'europa');
  const datos = DATA_CONFIG.ligas.filter((l) => l.calendarios === false);
  assert.deepEqual(sitio.map((l) => l.clave), datos.map((l) => l.clave));
  for (const l of sitio) {
    assert.equal(`data/${l.dir}`.replace(/\/$/, ''), datos.find((d) => d.clave === l.clave).dir);
    assert.equal(l.porClub, false, `${l.clave}: no se filtra por club`);
    assert.equal(datos.find((d) => d.clave === l.clave).espn.teamId, null, `${l.clave}: sin equipo propio`);
  }
});

test('el service worker guarda grupos-ligas.js para verse sin señal', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'JavaScript\/lib\/grupos-ligas\.js'/);
});

test('config: todas las ligas tienen escudo liviano, guardado para verse sin señal', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  for (const clave of ['primera', 'nacional', 'premier', 'laliga', 'serie-a', 'bundesliga', 'ligue-1']) {
    const l = CONFIG.ligas.find((x) => x.clave === clave);
    assert.match(l.escudo ?? '', /^fotos\/ligas\/[a-z0-9-]+\.(webp|png|svg)$/, `${clave}: escudo en fotos/ligas/`);
    const bytes = statSync(new URL(`../../${l.escudo}`, import.meta.url)).size;
    assert.ok(bytes < 20 * 1024, `${clave}: el escudo pesa ${bytes} bytes (máximo 20 KB, se muestra a 30 px)`);
    assert.ok(sw.includes(`'${l.escudo}'`), `${clave}: falta ${l.escudo} en el service worker`);
  }
});

// Carga en dos tandas de la página de Partidos: primero lo que se ve, después el resto.
const clavesDe = (ligas) => ligas.map((l) => l.clave);

test('dividirCarga: sin nada en la dirección, primero Argentina y las copas, y Europa después', () => {
  const { inicial, resto } = dividirCarga(CONFIG.ligas, '');
  assert.deepEqual(clavesDe(inicial), clavesDe(CONFIG.ligas.filter((l) => l.grupo === 'argentina' || l.copa)));
  assert.deepEqual(clavesDe(resto), clavesDe(CONFIG.ligas.filter((l) => l.grupo === 'europa')));
  assert.ok(clavesDe(inicial).includes('primera') && clavesDe(inicial).includes('nacional'));
  assert.ok(clavesDe(resto).includes('premier'));
});

test('dividirCarga: una liga o un grupo de la dirección (#premier, #europa) entra en la primera tanda', () => {
  const premier = dividirCarga(CONFIG.ligas, '#premier');
  assert.ok(clavesDe(premier.inicial).includes('premier'));
  assert.ok(!clavesDe(premier.resto).includes('premier'));
  assert.ok(clavesDe(premier.resto).includes('laliga'));
  const europa = dividirCarga(CONFIG.ligas, '#europa');
  assert.deepEqual(europa.resto, []);
  assert.equal(europa.inicial.length, CONFIG.ligas.length);
});

test('dividirCarga: #todas, #tomba, #calendario o algo desconocido no adelantan nada', () => {
  for (const hash of ['#todas', '#tomba', '#calendario', '#cualquiera', undefined]) {
    assert.deepEqual(clavesDe(dividirCarga(CONFIG.ligas, hash).inicial), clavesDe(dividirCarga(CONFIG.ligas, '').inicial), String(hash));
  }
});

test('unirLigas: junta las dos tandas en el orden de la configuración, sin repetir', () => {
  const { inicial, resto } = dividirCarga(CONFIG.ligas, '#premier');
  assert.deepEqual(clavesDe(unirLigas(CONFIG.ligas, resto, inicial)), clavesDe(CONFIG.ligas));
  assert.deepEqual(clavesDe(unirLigas(CONFIG.ligas, inicial, inicial)), clavesDe(inicial));
  // Una liga que no se cargó (sin datos) simplemente no está.
  assert.deepEqual(clavesDe(unirLigas(CONFIG.ligas, inicial.slice(1), [])), clavesDe(inicial.slice(1)));
});

// Buscador del selector "¿De qué club sos?": filtro sin tildes, por palabras, y avisos accesibles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agruparClubes, clubesDeLaLista, filtrarClubes, normalizar, textoResultados } from '../../JavaScript/lib/club.js';

const equipos = (grupos) => grupos.flatMap((g) => g.equipos.map((t) => t.name));
const total = (grupos) => grupos.reduce((n, g) => n + g.equipos.length, 0);

// Grupos fijos para probar el filtro, armados como en el selector. No salen de data/: las tablas
// cambian cada temporada (ascensos y descensos) y el bot que las publica no corre los tests.
const club = (name) => ({ id: normalizar(name).replace(/ /g, '-'), name, logo: null });
const PRIMERA = ['Atlético Tucumán', 'Belgrano', 'Boca Juniors', 'Deportivo Riestra', 'Estudiantes (LP)', 'Godoy Cruz', "Newell's Old Boys", 'Vélez Sarsfield'];
const NACIONAL = ['Colón', 'Defensores de Belgrano', 'Güemes', 'Quilmes', 'San Martín (San Juan)', 'San Martín (Tucumán)'];
const GRUPOS = agruparClubes(PRIMERA.map(club), NACIONAL.map(club));

test('normalizar: sin tildes, diéresis, mayúsculas ni apóstrofos', () => {
  assert.equal(normalizar('Güemes'), 'guemes');
  assert.equal(normalizar('  VÉLEZ   Sarsfield '), 'velez sarsfield');
  assert.equal(normalizar("Newell's Old Boys"), 'newells old boys');
  assert.equal(normalizar('Estudiantes (LP)'), 'estudiantes lp');
  assert.equal(normalizar('Tristán Suárez'), 'tristan suarez');
  assert.equal(normalizar(null), '');
});

test('filtrarClubes: sin búsqueda devuelve todos los grupos', () => {
  assert.equal(filtrarClubes(GRUPOS, ''), GRUPOS);
  assert.equal(filtrarClubes(GRUPOS, '   '), GRUPOS);
  assert.equal(total(GRUPOS), PRIMERA.length + NACIONAL.length);
});

test('filtrarClubes: sin importar tildes ni mayúsculas', () => {
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'guemes')), ['Güemes']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'GÜEMES')), ['Güemes']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'velez')), ['Vélez Sarsfield']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'COLON')), ['Colón']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'newells')), ["Newell's Old Boys"]);
});

test('filtrarClubes: todas las palabras, en cualquier orden y en cualquier parte del nombre', () => {
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'san juan')), ['San Martín (San Juan)']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'juan san')), ['San Martín (San Juan)']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'estudiantes lp')), ['Estudiantes (LP)']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'tucu')), ['Atlético Tucumán', 'San Martín (Tucumán)']);
  assert.deepEqual(equipos(filtrarClubes(GRUPOS, 'god')), ['Godoy Cruz']);
});

test('filtrarClubes: los grupos sin coincidencias no quedan y el orden se respeta', () => {
  // Primera arriba y Nacional abajo, como en el selector.
  const r = filtrarClubes(GRUPOS, 'belgrano');
  assert.deepEqual(r.map((g) => g.clave), ['primera', 'nacional']);
  assert.deepEqual(equipos(r), ['Belgrano', 'Defensores de Belgrano']);
  assert.deepEqual(filtrarClubes(GRUPOS, 'riestra').map((g) => g.clave), ['primera']);
  assert.deepEqual(filtrarClubes(GRUPOS, 'quilmes').map((g) => g.clave), ['nacional']);
  assert.deepEqual(filtrarClubes(GRUPOS, 'zzz'), []);
  // No cambia los grupos que recibe.
  assert.equal(total(GRUPOS), PRIMERA.length + NACIONAL.length);
});

test('filtrarClubes: también con la lista de temas (sin datos), cada club se encuentra por su nombre', () => {
  const lista = clubesDeLaLista();
  assert.ok(total(lista) > 0);
  for (const nombre of equipos(lista)) {
    assert.ok(equipos(filtrarClubes(lista, nombre)).includes(nombre), nombre);
    assert.ok(equipos(filtrarClubes(lista, normalizar(nombre))).includes(nombre), `${nombre} sin tildes`);
  }
});

test('textoResultados: cantidad, Enter y mensaje claro sin coincidencias', () => {
  assert.equal(textoResultados(66, ''), '');
  assert.equal(textoResultados(66, '  '), '');
  assert.equal(textoResultados(1, 'guemes'), '1 club. Enter para elegirlo.');
  assert.equal(textoResultados(2, 'tucu'), '2 clubes. Enter elige el primero.');
  assert.equal(textoResultados(0, ' zzz '), 'Ningún club coincide con "zzz". Probá con otra parte del nombre.');
});

test('selector: el buscador tiene etiqueta, aviso aria-live, Enter y estilos para ocultar', () => {
  const sitio = readFileSync('JavaScript/lib/sitio.js', 'utf8');
  assert.match(sitio, /el\('label', \{ for: 'club-buscar'/, 'el campo tiene <label>');
  assert.match(sitio, /type: 'search',\s*id: 'club-buscar'/, 'campo de búsqueda');
  assert.match(sitio, /'aria-live': 'polite'/, 'los resultados se avisan al lector de pantalla');
  assert.match(sitio, /'aria-describedby': 'club-buscar-estado'/);
  assert.match(sitio, /e\.key === 'Enter'/, 'Enter elige el primero');
  assert.match(sitio, /filtrarClubes\(grupos, campo\.value\)/);
  // .club-opcion tiene display: flex, que le ganaría al atributo hidden.
  for (const archivo of ['sass/partials/_headerfooter.scss', 'css/estilos.css']) {
    const css = readFileSync(archivo, 'utf8');
    assert.match(css, /\.club-opcion\[hidden\]/, `${archivo}: .club-opcion[hidden]`);
    assert.match(css, /\.club-grupo\[hidden\]/, `${archivo}: .club-grupo[hidden]`);
    assert.match(css, /\.club-buscar-campo/, `${archivo}: estilos del campo`);
  }
});

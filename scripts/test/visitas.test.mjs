// Estadísticas de visitas (JavaScript/lib/visitas.js): lo que se manda y lo que no.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contar, direccion } from '../../JavaScript/lib/visitas.js';

const datos = (u) => { const { rnd, ...resto } = Object.fromEntries(new URL(u).searchParams); return resto; };

test('visita: ruta y título; de dónde viene, solo el dominio y solo si es otro sitio', () => {
  const v = (desde) => direccion('primera', { ruta: '/html/prode.html', titulo: 'Prode', desde, ancho: 412 });
  assert.equal(new URL(v('')).origin, 'https://primera.goatcounter.com');
  assert.deepEqual(datos(v('')), { p: '/html/prode.html', t: 'Prode', s: '412' });
  assert.equal(datos(v('https://www.google.com/search?q=algo+privado')).r, 'https://www.google.com');
  // Desde el mismo sitio no va: la dirección puede tener el código de un grupo.
  assert.ok(!v('https://hinchadeprimera.netlify.app/html/prode.html?g=abcd1234').includes('abcd1234'));
});

test('toque: es un evento, sin origen', () => {
  assert.deepEqual(datos(direccion('primera', { ruta: 'liga: Primera', titulo: 'liga: Primera', evento: true, desde: 'https://x.test/' })), { p: 'liga: Primera', t: 'liga: Primera', e: 'true' });
});

test('fuera del navegador no hace nada', () => assert.doesNotThrow(() => contar('ficha')));

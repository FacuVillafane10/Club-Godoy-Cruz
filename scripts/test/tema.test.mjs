// Modo claro u oscuro (JavaScript/lib/tema.js): qué se ve, qué se guarda y que cada página lo
// aplique antes de pintar y tenga el botón.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alCambiar, temaVisible, textoBoton } from '../../JavaScript/lib/tema.js';

const PAGINAS = ['index.html', '404.html', 'offline.html', ...['apoyar', 'avisos', 'jugadores', 'partidos', 'prode', 'simulador', 'sugerencias', 'temporadas'].map((p) => `html/${p}.html`)];

test('tema: lo elegido manda; sin elección (o con algo raro guardado), el sistema', () => {
  assert.equal(temaVisible('oscuro', false), 'oscuro');
  assert.equal(temaVisible('claro', true), 'claro');
  assert.equal(temaVisible(null, true), 'oscuro');
  assert.equal(temaVisible(null, false), 'claro');
  assert.equal(temaVisible('azul', true), 'oscuro');
});

test('tema: el botón cambia y guarda solo si es distinto de lo que dice el sistema', () => {
  assert.deepEqual(alCambiar('claro', false), { tema: 'oscuro', guardar: 'oscuro' });
  assert.deepEqual(alCambiar('oscuro', false), { tema: 'claro', guardar: null });
  assert.deepEqual(alCambiar('oscuro', true), { tema: 'claro', guardar: 'claro' });
  assert.deepEqual(alCambiar('claro', true), { tema: 'oscuro', guardar: null });
  assert.equal(textoBoton('claro'), 'Pasar a modo oscuro');
  assert.equal(textoBoton('oscuro'), 'Pasar a modo claro');
});

test('tema: cada página lo aplica en el <head> antes de los estilos y tiene el botón', () => {
  const script = readFileSync('index.html', 'utf8').match(/<script>try\{var m=localStorage\.getItem\('tema'\)[^<]*<\/script>/)?.[0];
  assert.ok(script, 'index.html: falta el script del modo');
  for (const f of PAGINAS) {
    const html = readFileSync(f, 'utf8');
    assert.ok(html.includes(script), `${f}: el script del modo no es el mismo que el de index.html`);
    assert.ok(html.indexOf(script) < html.indexOf('rel="stylesheet"'), `${f}: el script va antes de los estilos`);
    assert.match(html, /<button type="button" class="boton-tema" data-cambiar-tema aria-pressed="false" aria-label="Modo oscuro"/, `${f}: falta el botón`);
    assert.match(html, /fotos\/iconos\.svg#i-moon/, `${f}: ícono de la luna`);
  }
});

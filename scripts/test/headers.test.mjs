// Headers de seguridad (_headers) y carga del panel (admin/index.html).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf8');

// { '/*': { 'X-Content-Type-Options': 'nosniff', … }, '/admin/*': { … } }
function reglas(texto) {
  const salida = {};
  let actual = null;
  for (const linea of texto.split('\n')) {
    if (!linea.trim() || linea.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(linea)) { actual = salida[linea.trim()] = {}; continue; }
    const i = linea.indexOf(':');
    actual[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
  }
  return salida;
}

const directivas = (csp) => Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((p) => p[0]).map(([n, ...v]) => [n, v]));

test('_headers: todo el sitio con nosniff, referrer acotado y sin iframes de otros dominios', () => {
  const sitio = reglas(leer('_headers'))['/*'];
  assert.equal(sitio['X-Content-Type-Options'], 'nosniff');
  assert.equal(sitio['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(sitio['X-Frame-Options'], 'SAMEORIGIN');
});

test('_headers: el panel solo corre scripts propios y de unpkg, y solo habla con GitHub', () => {
  const admin = reglas(leer('_headers'))['/admin/*'];
  // X-Frame-Options ya lo pone /*: repetirlo acá lo duplicaría (frame-ancestors lo cubre).
  assert.equal(admin['X-Frame-Options'], undefined);
  const csp = directivas(admin['Content-Security-Policy']);
  assert.deepEqual(csp['script-src'], ["'self'", 'https://unpkg.com']);
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.ok(csp['connect-src'].includes('https://api.github.com'));
  for (const [nombre, valores] of Object.entries(csp)) {
    assert.ok(!valores.includes("'unsafe-eval'"), `${nombre} sin unsafe-eval`);
    if (nombre !== 'style-src') assert.ok(!valores.includes("'unsafe-inline'"), `${nombre} sin unsafe-inline`);
  }
});

test('admin: el CMS se carga con versión fija, integrity sha384 y crossorigin', () => {
  const scripts = [...leer('admin/index.html').matchAll(/<script\b[^>]*>/g)].map(([s]) => s);
  assert.equal(scripts.length, 1);
  const [script] = scripts;
  assert.match(script, /src="https:\/\/unpkg\.com\/@sveltia\/cms@\d+\.\d+\.\d+\/dist\/sveltia-cms\.js"/);
  assert.match(script, /integrity="sha384-[A-Za-z0-9+/]{64}"/);
  assert.match(script, /crossorigin="anonymous"/);
});

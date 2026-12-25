// Vista previa por club al compartir: PNG, tarjeta, página del club, reglas de Netlify y que lo
// generado en el repo esté al día (scripts/build-compartir.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { CLUBES } from '../../JavaScript/lib/clubes.js';
import { pedidoDeLaDireccion } from '../../JavaScript/lib/club.js';
import { escribirPng, leerPng } from '../lib/png.mjs';
import { ALTO, ANCHO, dibujo, escalar, hexARgb, tarjeta } from '../lib/tarjeta-club.mjs';
import { conBloque, fuenteEscudo, huella, paginaClub, reglas, revisar, sitioDe } from '../build-compartir.mjs';

const pixel = ({ ancho, rgb }, x, y) => [...rgb.subarray((y * ancho + x) * 3, (y * ancho + x) * 3 + 3)];
const cerca = (a, b, tol = 2) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test('png: lo que se escribe se lee igual', () => {
  const ancho = 7;
  const alto = 5;
  const rgb = new Uint8Array(ancho * alto * 3).map((_, i) => (i * 37) % 256);
  const leido = leerPng(escribirPng({ ancho, alto, rgb }));
  assert.equal(leido.ancho, ancho);
  assert.equal(leido.alto, alto);
  for (let p = 0; p < ancho * alto; p++) {
    assert.deepEqual([...leido.rgba.subarray(p * 4, p * 4 + 4)], [...rgb.subarray(p * 3, p * 3 + 3), 255]);
  }
});

test('png: lee paleta con transparencia (como los escudos) y rechaza 16 bits', () => {
  const escudo = leerPng(readFileSync('fotos/escudos/BOC.png'));
  assert.equal(escudo.ancho, 150);
  const alfas = new Set();
  for (let p = 0; p < escudo.ancho * escudo.alto; p++) alfas.add(escudo.rgba[p * 4 + 3]);
  assert.ok(alfas.has(0) && alfas.has(255), 'tiene partes transparentes y opacas');

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 16; ihdr[9] = 2;
  const chunk = (tipo, datos) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(datos.length);
    return Buffer.concat([l, Buffer.from(tipo), datos, Buffer.alloc(4)]);
  };
  const png16 = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc(7))), chunk('IEND', Buffer.alloc(0))]);
  assert.throws(() => leerPng(png16), /no soportado/);
});

test('tarjeta: dibujo de la camiseta alrededor y escudo en el círculo blanco', () => {
  const boca = CLUBES['boca-juniors'];
  const t = tarjeta(boca, leerPng(readFileSync('fotos/escudos/BOC.png')));
  assert.equal(t.ancho, ANCHO);
  assert.equal(t.alto, ALTO);
  const [azul, oro] = boca.camiseta.map(hexARgb);
  assert.ok(cerca(pixel(t, 20, 20), azul), 'arriba: azul');
  assert.ok(cerca(pixel(t, 20, ALTO / 2), oro), 'franja del medio: oro');
  assert.ok(cerca(pixel(t, ANCHO / 2, 100), [255, 255, 255]), 'dentro del círculo, fuera del escudo: blanco');
  assert.ok(cerca(pixel(t, ANCHO / 2 - 228, ALTO / 2), hexARgb(boca.primario), 3), 'aro del color del club');
  assert.ok(!cerca(pixel(t, ANCHO / 2, ALTO / 2), [255, 255, 255], 30), 'el escudo está en el centro');

  // Sin escudo: un disco del color del club en el centro.
  const sin = tarjeta(CLUBES.quilmes, null);
  assert.ok(cerca(pixel(sin, ANCHO / 2, ALTO / 2), hexARgb(CLUBES.quilmes.primario)));
});

test('tarjeta: patrones como los del sitio', () => {
  const c1 = [1, 1, 1];
  const c2 = [2, 2, 2];
  const bastones = dibujo('bastones', c1, c2);
  assert.deepEqual(bastones(10, 300), c1);
  assert.deepEqual(bastones(80, 300), c2);
  const mitad = dibujo('mitad', c1, c2);
  assert.deepEqual(mitad(100, 300), c1);
  assert.deepEqual(mitad(1100, 300), c2);
  const franja = dibujo('franja', c1, c2);
  assert.deepEqual(franja(600, 50), c1);
  assert.deepEqual(franja(600, 315), c2);
  assert.deepEqual(dibujo('liso', c1, c2)(5, 5), c1);
  const banda = dibujo('banda', c1, c2);
  assert.deepEqual(banda(600, 315), c2);
  assert.deepEqual(banda(0, 0), c1);
});

test('escalar: mantiene la forma y entra en la caja', () => {
  const rgba = new Uint8Array(100 * 50 * 4).fill(255);
  const e = escalar({ ancho: 100, alto: 50, rgba }, 300);
  assert.deepEqual([e.ancho, e.alto], [300, 150]);
  assert.ok(Math.abs(e.rgba[(75 * 300 + 150) * 4 + 3] - 1) < 1e-6);
});

test('página del club: etiquetas para la vista previa y vuelta al sitio con el club si llega con ?equipo=', () => {
  const html = paginaClub('newell-s-old-boys', CLUBES['newell-s-old-boys'], { sitio: 'https://ejemplo.netlify.app', version: 'abc123' });
  assert.ok(html.includes('<meta property="og:title" content="Newell\'s Old Boys · Sitio de un hincha" />'));
  assert.ok(html.includes('<meta property="og:url" content="https://ejemplo.netlify.app/club/newell-s-old-boys/" />'));
  assert.ok(html.includes('<meta property="og:image" content="https://ejemplo.netlify.app/fotos/vista-previa/newell-s-old-boys.png?v=abc123" />'));
  assert.ok(html.includes('<link rel="canonical" href="https://ejemplo.netlify.app/club/newell-s-old-boys/" />'));
  // Solo los links ?equipo= abren el sitio enseguida; entrando directo (Google) la página se queda.
  assert.ok(html.includes('<script>if (/[?&]equipo=/.test(location.search)) location.replace("../../#equipo=newell-s-old-boys")</script>'));
  assert.ok(!html.includes('http-equiv="refresh"') && !html.includes('noindex'));
  assert.ok(html.includes('<a class="boton" href="../../#equipo=newell-s-old-boys">Ver el sitio con Newell\'s Old Boys</a>'));
  // Sin partido: lo dice y no lleva datos estructurados.
  assert.ok(html.includes('Todavía no hay un próximo partido cargado.') && !html.includes('ld+json'));
  assert.throws(() => paginaClub('a b', CLUBES.quilmes, { sitio: 'https://x', version: '1' }), /inválido/);
  const raro = paginaClub('club', { ...CLUBES.quilmes, nombre: 'A & "B" <C>' }, { sitio: 'https://x', version: '1' });
  assert.ok(raro.includes('A &amp; &quot;B&quot; &lt;C&gt;') && !raro.includes('<C>'));
});

test('dirección del sitio: la del canonical del inicio', () => {
  assert.equal(sitioDe('<link rel="canonical" href="https://hinchadeprimera.netlify.app/" />'), 'https://hinchadeprimera.netlify.app');
  assert.throws(() => sitioDe('<title>x</title>'), /canonical/);
});

test('reglas de Netlify: ?equipo= en el inicio va a la página del club, sin tocar otras reglas', () => {
  const r = reglas(['boca-juniors']);
  assert.equal(r.length, 2);
  assert.match(r[0], /^\/\s+equipo=boca-juniors\s+\/club\/boca-juniors\/\?equipo=boca-juniors\s+302!$/);
  assert.match(r[1], /^\/index\.html\s+equipo=boca-juniors\s+\/club\/boca-juniors\/\?equipo=boca-juniors\s+302!$/);

  const primera = conBloque('', r);
  assert.ok(primera.endsWith('302!\n# --- fin: vista previa por club ---\n'));
  const aMano = `/viejo  /nuevo  301\n\n${primera}/otro  /lado  200\n`;
  const otra = conBloque(aMano, reglas(['river-plate']));
  assert.ok(otra.startsWith('/viejo  /nuevo  301\n'));
  assert.ok(otra.endsWith('/otro  /lado  200\n'));
  assert.ok(otra.includes('river-plate') && !otra.includes('boca-juniors'));
  assert.equal(conBloque(otra, reglas(['river-plate'])), otra);
});

test('escudo: el propio, si no el de ESPN de los datos, si no ninguno; la huella cambia con él', () => {
  const logos = new Map([['quilmes', 'https://a.espncdn.com/i/teamlogos/soccer/500/1.png'], ['x', 'fotos/escudos/X.png']]);
  const hay = (r) => r === 'fotos/escudos/BOC.png';
  assert.deepEqual(fuenteEscudo({ id: 'boca-juniors', codigo: 'BOC' }, logos, hay), { tipo: 'local', ruta: 'fotos/escudos/BOC.png' });
  assert.deepEqual(fuenteEscudo({ id: 'quilmes', codigo: null }, logos, hay), { tipo: 'remoto', url: 'https://a.espncdn.com/i/teamlogos/soccer/500/1.png' });
  assert.deepEqual(fuenteEscudo({ id: 'x', codigo: 'X' }, logos, hay), { tipo: 'ninguno' });
  const c = CLUBES.quilmes;
  assert.notEqual(huella(c, 'ninguno'), huella(c, 'espn:https://a'));
  assert.notEqual(huella(c, 'ninguno'), huella({ ...c, primario: '#000000' }, 'ninguno'));
});

test('club elegido desde la dirección: ?equipo= y #equipo=, y la dirección queda limpia', () => {
  assert.deepEqual(pedidoDeLaDireccion('https://s.app/?equipo=Boca-Juniors'), { id: 'boca-juniors', href: 'https://s.app/' });
  assert.deepEqual(pedidoDeLaDireccion('https://s.app/#equipo=river-plate'), { id: 'river-plate', href: 'https://s.app/' });
  assert.deepEqual(pedidoDeLaDireccion('https://s.app/html/partidos.html?x=1&equipo='), { id: '', href: 'https://s.app/html/partidos.html?x=1' });
  assert.equal(pedidoDeLaDireccion('https://s.app/html/partidos.html#primera'), null);
  assert.equal(pedidoDeLaDireccion('https://s.app/'), null);
});

test('repo: cada regla de _redirects lleva a una página que existe, con su imagen; sitemap.xml al día', () => {
  const { errores, desactualizados } = revisar();
  assert.deepEqual(errores, []);
  // Desactualizado no rompe nada (lo arregla el workflow en main), pero en el repo tiene que estar al día.
  assert.deepEqual(desactualizados, [], 'correr node scripts/build-compartir.mjs');
});

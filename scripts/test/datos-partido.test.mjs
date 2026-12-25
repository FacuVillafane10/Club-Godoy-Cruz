// Próximo partido de cada club en su página (datos estructurados para Google) y sitemap.xml
// (scripts/lib/proximo-club.mjs, scripts/lib/sitemap.mjs y scripts/build-compartir.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLUBES } from '../../JavaScript/lib/clubes.js';
import { paginaClub } from '../build-compartir.mjs';
import { datosEstructurados, jsonEnHtml, nombreTorneo, proximoDelClub, textosPartido, torneosDeLosDatos } from '../lib/proximo-club.mjs';
import { secciones, sitemap } from '../lib/sitemap.mjs';

const equipo = (id, name) => ({ id, name });
const partido = (id, date, home, away, extra = {}) => ({ id, date, status: 'programado', round: 'Fecha 1', home: equipo(...home), away: equipo(...away), venue: null, ...extra });
const GOD = ['godoy-cruz', 'Godoy Cruz'];
const RAC = ['racing-club', 'Racing Club'];
const SITIO = { url: 'https://s.app/club/godoy-cruz/', imagen: 'https://s.app/fotos/vista-previa/godoy-cruz.png?v=1' };

test('torneo: el nombre con la fase, sin la fase que es solo el año', () => {
  assert.equal(nombreTorneo({ competition: { name: 'Liga Profesional', phase: 'Apertura 2027' } }), 'Liga Profesional · Apertura 2027');
  assert.equal(nombreTorneo({ competition: { name: 'Copa Libertadores', phase: '2027' } }), 'Copa Libertadores');
  assert.equal(nombreTorneo(null), '');
});

test('próximo del club: el primero que no empezó, de cualquier torneo, sin rivales a definir', () => {
  const datos = {
    ahora: Date.parse('2027-02-01T12:00:00-03:00'),
    torneos: [
      { nombre: 'Liga Profesional · Apertura 2027', argentina: true, partidos: [
        partido('a', '2027-01-24T21:00:00-03:00', RAC, GOD, { status: 'finalizado' }),
        partido('b', '2027-02-08T21:00:00-03:00', GOD, ['boca-juniors', 'Boca Juniors']),
        partido('c', '2027-02-02T19:00:00-03:00', ['river-plate', 'River Plate'], ['boca-juniors', 'Boca Juniors']),
      ] },
      { nombre: 'Copa Argentina', argentina: false, partidos: [
        partido('d', '2027-02-04T21:00:00-03:00', GOD, ['a-definir', 'A definir']),
        partido('e', '2027-02-06T21:00:00-03:00', ['quilmes', 'Quilmes'], GOD, { round: '32avos' }),
      ] },
    ],
  };
  const p = proximoDelClub('godoy-cruz', datos);
  assert.equal(p.id, 'e');
  assert.equal(p.torneo, 'Copa Argentina');
  assert.equal(proximoDelClub('talleres', datos), null);
});

test('próximo del club: la hora de referencia sale de los datos, no del reloj', () => {
  const leer = (ruta) => ({
    'd/meta.json': { competition: { name: 'Liga' }, updatedAt: '2027-03-01T10:00:00Z' },
    'd/fixtures.json': { league: { matches: [partido('x', '2027-02-01T21:00:00-03:00', RAC, GOD, { status: 'postergado' })] } },
  })[ruta] ?? null;
  const datos = torneosDeLosDatos({ ligas: [{ dir: 'd' }, { dir: 'e', calendarios: false }], copas: [] }, leer);
  assert.equal(datos.torneos.length, 1);
  assert.equal(datos.ahora, Date.parse('2027-03-01T10:00:00Z'));
  // Postergado con la fecha vieja ya pasada (según los datos): no es el próximo.
  assert.equal(proximoDelClub('godoy-cruz', datos), null);
});

test('textos: día, hora de Argentina o "hora a confirmar", torneo, cancha y avisos', () => {
  const conHora = textosPartido({ ...partido('a', '2027-02-08T21:30:00-03:00', GOD, RAC, { venue: 'Estadio Malvinas Argentinas' }), torneo: 'Liga Profesional · Apertura 2027' });
  assert.equal(conHora.rivales, 'Godoy Cruz vs Racing Club');
  assert.equal(conHora.cuando, 'lunes, 8 de febrero de 2027 · 21:30 (hora de Argentina)');
  assert.equal(conHora.torneo, 'Liga Profesional · Apertura 2027 · Fecha 1');
  assert.equal(conHora.cancha, 'Estadio Malvinas Argentinas');
  assert.equal(conHora.aviso, null);
  const provisorio = textosPartido({ ...partido('b', '2027-01-24T00:00:00-03:00', RAC, GOD, { provisional: true }), torneo: '' });
  assert.equal(provisorio.cuando, 'domingo, 24 de enero de 2027 · hora a confirmar');
  assert.match(provisorio.aviso, /provisoria/);
  assert.match(textosPartido({ ...partido('c', '2027-01-24T21:00:00-03:00', RAC, GOD, { status: 'postergado' }) }).aviso, /postergado/);
});

test('datos estructurados: SportsEvent con equipos, fecha y cancha; sin hora inventada', () => {
  const d = datosEstructurados({ ...partido('a', '2027-02-08T21:30:00-03:00', GOD, RAC, { venue: 'Estadio Malvinas Argentinas' }), torneo: 'Liga Profesional', argentina: true }, SITIO);
  assert.equal(d['@context'], 'https://schema.org');
  assert.equal(d['@type'], 'SportsEvent');
  assert.equal(d.name, 'Godoy Cruz vs Racing Club');
  assert.equal(d.startDate, '2027-02-08T21:30:00-03:00');
  assert.equal(d.eventStatus, 'https://schema.org/EventScheduled');
  assert.deepEqual(d.homeTeam, { '@type': 'SportsTeam', name: 'Godoy Cruz' });
  assert.deepEqual(d.awayTeam, { '@type': 'SportsTeam', name: 'Racing Club' });
  assert.deepEqual(d.location, { '@type': 'Place', name: 'Estadio Malvinas Argentinas', address: { '@type': 'PostalAddress', addressCountry: 'AR' } });
  assert.equal(d.url, SITIO.url);
  assert.deepEqual(d.image, [SITIO.imagen]);

  const sinHora = datosEstructurados({ ...partido('b', '2027-01-24T00:00:00-03:00', RAC, GOD), status: 'postergado' }, SITIO);
  assert.equal(sinHora.startDate, '2027-01-24');
  assert.equal(sinHora.eventStatus, 'https://schema.org/EventPostponed');
  assert.equal(sinHora.location, undefined, 'sin cancha conocida no se inventa una');
});

test('JSON en el HTML: no puede cerrar el <script>', () => {
  const texto = jsonEnHtml({ name: '</script><script>alert(1)</script>' });
  assert.ok(!texto.includes('<'));
  assert.equal(JSON.parse(texto).name, '</script><script>alert(1)</script>');
});

test('página del club con partido: se lee el partido y lleva sus datos estructurados', () => {
  const proximo = { ...partido('a', '2027-01-24T00:00:00-03:00', RAC, GOD, { provisional: true }), torneo: 'Liga Profesional · Apertura 2027', argentina: true };
  const html = paginaClub('godoy-cruz', CLUBES['godoy-cruz'], { sitio: 'https://s.app', version: '1', proximo, escudo: 'fotos/escudos/GOD.png' });
  assert.ok(html.includes('<p class="rivales">Racing Club vs Godoy Cruz</p>'));
  assert.ok(html.includes('<p>domingo, 24 de enero de 2027 · hora a confirmar</p>'));
  assert.ok(html.includes('<img src="../../fotos/escudos/GOD.png" alt="Escudo de Godoy Cruz"'));
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(json, 'tiene JSON-LD');
  const d = JSON.parse(json);
  assert.equal(d.name, 'Racing Club vs Godoy Cruz');
  assert.equal(d.startDate, '2027-01-24');
  assert.equal(d.url, 'https://s.app/club/godoy-cruz/');
});

test('sitemap: secciones sin noindex y las páginas de los clubes', () => {
  const archivos = {
    'index.html': '<title>x</title>',
    'html/partidos.html': '<title>p</title>',
    'html/oculta.html': '<meta name="robots" content="noindex, nofollow" />',
  };
  const rutas = secciones({ existe: (r) => r === 'html' || r in archivos, listar: () => ['partidos.html', 'oculta.html', 'notas.txt'], leer: (r) => archivos[r] });
  assert.deepEqual(rutas, ['', 'html/partidos.html']);
  const xml = sitemap('https://s.app', [...rutas, 'club/godoy-cruz/']);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['https://s.app/', 'https://s.app/html/partidos.html', 'https://s.app/club/godoy-cruz/']);
});

test('repo: robots.txt apunta al sitemap y el sitemap tiene cada club', () => {
  const robots = readFileSync('robots.txt', 'utf8');
  const sitio = readFileSync('index.html', 'utf8').match(/<link rel="canonical" href="(https:\/\/[^"]+?)\/?"/)[1];
  assert.ok(robots.includes(`Sitemap: ${sitio}/sitemap.xml`));
  const xml = readFileSync('sitemap.xml', 'utf8');
  for (const id of Object.keys(CLUBES)) assert.ok(xml.includes(`<loc>${sitio}/club/${id}/</loc>`), id);
  assert.ok(!xml.includes('/admin/') && !xml.includes('/archivo/'));
});

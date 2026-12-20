// Tests del marcador en vivo (JavaScript/lib/envivo.js), con respuestas armadas según el
// marcador de ESPN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarMarcador, aplicarMarcadorPromiedos, copaDe, esperaHastaProximo, ligaDe, partidosEnVentana, seguirEnVivo, textoEnJuego,
} from '../../JavaScript/lib/envivo.js';

const equipo = (id, name) => ({ id, name, shortName: name.slice(0, 3).toUpperCase(), logo: null });
const partido = (id, date, status = 'programado', extra = {}) => ({
  id, round: 'Clausura · Fecha 1', date, status,
  home: equipo('godoy-cruz', 'Godoy Cruz'), away: equipo('boca-juniors', 'Boca Juniors'),
  score: null, venue: 'Estadio Feliciano Gambarte', ...extra,
});

const evento = (id, { state = 'in', name = 'STATUS_FIRST_HALF', clock = "23'", score = [0, 0], details = [], notes = [], winner = null } = {}) => ({
  id,
  competitions: [{
    status: { type: { state, name, completed: state === 'post' }, displayClock: clock },
    notes,
    details,
    competitors: [
      { homeAway: 'home', team: { id: '6756' }, score: String(score[0]), winner: winner === 'home' },
      { homeAway: 'away', team: { id: '5' }, score: String(score[1]), winner: winner === 'away' },
    ],
  }],
});
const gol = (teamId, nombre, minuto, extra = {}) => ({
  scoringPlay: true, team: { id: teamId }, clock: { displayValue: minuto },
  athletesInvolved: [{ shortName: nombre }], type: { text: 'Goal' }, ...extra,
});

const indice = (...ms) => new Map(ms.map((m) => [m.id, [m]]));

test('ligaDe: solo con datos de ESPN', () => {
  assert.equal(ligaDe({ source: 'espn', competition: { id: 'espn-arg.1' } }), 'arg.1');
  assert.equal(ligaDe({ source: 'espn', competition: { id: 'espn-arg.2' } }), 'arg.2');
  assert.equal(ligaDe({ source: 'manual', competition: { id: 'espn-arg.1' } }), null);
  assert.equal(ligaDe(null), null);
});

test('partidosEnVentana: de 10 minutos antes a 4 horas después, sin finalizados ni hora a confirmar', () => {
  const ahora = new Date('2027-02-14T22:00:00-03:00');
  const ms = [
    partido('a', '2027-02-14T22:05:00-03:00'), // empieza en 5 minutos
    partido('b', '2027-02-14T22:30:00-03:00'), // falta media hora
    partido('c', '2027-02-14T20:00:00-03:00', 'en-juego'),
    partido('d', '2027-02-14T20:00:00-03:00', 'finalizado'),
    partido('e', '2027-02-14T17:00:00-03:00', 'programado'), // hace 5 horas: data/ quedó vieja
    partido('f', '2027-02-14T00:00:00-03:00'), // hora a confirmar
  ];
  assert.deepEqual(partidosEnVentana(ms, ahora).map((m) => m.id), ['a', 'c']);
});

test('esperaHastaProximo: hasta 10 minutos antes del próximo, como mucho una hora', () => {
  const ahora = new Date('2027-02-14T22:00:00-03:00');
  assert.equal(esperaHastaProximo([partido('a', '2027-02-14T22:30:00-03:00')], ahora), 20 * 60 * 1000);
  assert.equal(esperaHastaProximo([partido('a', '2027-02-16T22:30:00-03:00')], ahora), 60 * 60 * 1000);
  assert.equal(esperaHastaProximo([], ahora), 60 * 60 * 1000);
});

test('aplicarMarcador: empieza el partido y hay un gol', () => {
  const m = partido('401', '2027-02-14T22:00:00-03:00');
  const r = aplicarMarcador({ events: [evento('401', { score: [1, 0], details: [gol('6756', 'S. Rodríguez', "12'")] })] }, indice(m));
  assert.deepEqual(r, { cambios: true, reloj: false });
  assert.equal(m.status, 'en-juego');
  assert.deepEqual(m.score, { home: 1, away: 0 });
  assert.deepEqual(m.goals, [{ team: 'home', player: 'S. Rodríguez', minute: "12'" }]);
  assert.equal(m.clock, "23'");
  // Lo que no cambia en vivo queda como en data/.
  assert.equal(m.round, 'Clausura · Fecha 1');
  assert.equal(m.home.name, 'Godoy Cruz');
});

test('aplicarMarcador: si solo pasa el minuto, avisa reloj y no cambios', () => {
  const m = partido('401', '2027-02-14T22:00:00-03:00', 'en-juego', { score: { home: 0, away: 0 }, clock: "23'" });
  assert.deepEqual(aplicarMarcador({ events: [evento('401', { clock: "24'" })] }, indice(m)), { cambios: false, reloj: true });
  assert.deepEqual(aplicarMarcador({ events: [evento('401', { clock: "24'" })] }, indice(m)), { cambios: false, reloj: false });
  aplicarMarcador({ events: [evento('401', { name: 'STATUS_HALFTIME', clock: "45'" })] }, indice(m));
  assert.equal(m.clock, 'Entretiempo');
});

test('aplicarMarcador: al terminar se quita el minuto y queda el detalle de los penales con el nombre del sitio', () => {
  const m = partido('401', '2027-02-14T22:00:00-03:00', 'en-juego', { score: { home: 1, away: 1 }, clock: "90'+4'" });
  const fin = evento('401', {
    state: 'post', name: 'STATUS_FINAL_PEN', score: [1, 1], winner: 'home',
    notes: [{ headline: 'Godoy Cruz Antonio Tomba win 4-3 on penalties' }],
  });
  assert.deepEqual(aplicarMarcador({ events: [fin] }, indice(m)), { cambios: true, reloj: false });
  assert.equal(m.status, 'finalizado');
  assert.equal(m.clock, undefined);
  assert.equal(m.detail, 'Godoy Cruz ganó 4-3 en los penales');
});

test('aplicarMarcador: ignora partidos que no están en data/ y actualiza las dos copias de uno del Tomba', () => {
  const a = partido('401', '2027-02-14T22:00:00-03:00');
  const b = partido('401', '2027-02-14T22:00:00-03:00');
  const r = aplicarMarcador({ events: [evento('999'), evento('401', { score: [0, 1] })] }, new Map([['401', [a, b]]]));
  assert.equal(r.cambios, true);
  assert.deepEqual(a.score, { home: 0, away: 1 });
  assert.deepEqual(b.score, { home: 0, away: 1 });
});

test('textoEnJuego', () => {
  assert.equal(textoEnJuego({ clock: "67'" }), "En juego · 67'");
  assert.equal(textoEnJuego({ clock: "67'" }, true), "67'");
  assert.equal(textoEnJuego({}), 'En juego');
  // Corto, el entretiempo lleva un guion opcional para cortarse en dos renglones en el celular.
  assert.equal(textoEnJuego({ clock: 'Entretiempo' }, true), 'Entre\u00ADtiempo');
  assert.equal(textoEnJuego({ clock: 'Entretiempo' }), 'En juego · Entretiempo');
});

test('seguirEnVivo: consulta el día del partido en la liga de meta y avisa el cambio', async () => {
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  const m = partido('401', '2027-02-14T22:00:00-03:00');
  const pedidos = [];
  const fetchImpl = async (url) => {
    pedidos.push(url);
    return { ok: true, json: async () => ({ events: [evento('401', { score: [2, 0] })] }) };
  };
  const aviso = await new Promise((resolve) => {
    const detener = seguirEnVivo({
      meta: { source: 'espn', competition: { id: 'espn-arg.1' } },
      fixtures: { matches: [m], league: { matches: [] } },
      onCambio: (x) => { detener(); resolve(x); },
      fetchImpl,
      ahora: () => new Date('2027-02-14T22:30:00-03:00'),
    });
  });
  delete globalThis.document;
  assert.deepEqual(aviso, { cambios: true, reloj: false });
  assert.deepEqual(pedidos, ['https://site.api.espn.com/apis/site/v2/sports/soccer/arg.1/scoreboard?dates=20270214']);
  assert.deepEqual(m.score, { home: 2, away: 0 });
});

test('seguirEnVivo: con carga manual no consulta nada', () => {
  let llamadas = 0;
  const detener = seguirEnVivo({
    meta: { source: 'manual' }, fixtures: { matches: [] }, onCambio() {}, fetchImpl: () => { llamadas += 1; },
  });
  detener();
  assert.equal(llamadas, 0);
});

test('copaDe: solo las copas de Promiedos', () => {
  assert.equal(copaDe({ source: 'promiedos', competition: { id: 'promiedos-hcif' } }), 'hcif');
  assert.equal(copaDe({ source: 'espn', competition: { id: 'espn-arg.1' } }), null);
  assert.equal(ligaDe({ source: 'promiedos', competition: { id: 'promiedos-hcif' } }), null);
});

test('aplicarMarcadorPromiedos: de programado a terminado, con resultado', () => {
  const m = partido('ejcbefb', '2026-12-19T19:30:00-03:00', 'programado');
  const porId = new Map([['ejcbefb', [m]]]);
  const juego = (status, scores) => ({ games: [{ id: 'ejcbefb', status, scores, game_time_to_display: "67'" }] });
  let r = aplicarMarcadorPromiedos(juego({ enum: 2, name: '2T' }, [1, 0]), porId);
  assert.deepEqual([m.status, m.score, m.clock, r.cambios], ['en-juego', { home: 1, away: 0 }, "67'", true]);
  r = aplicarMarcadorPromiedos(juego({ enum: 3, name: 'Finalizado' }, [4, 0]), porId);
  assert.deepEqual([m.status, m.score, m.clock, r.cambios], ['finalizado', { home: 4, away: 0 }, undefined, true]);
  r = aplicarMarcadorPromiedos(juego({ enum: 3, name: 'Finalizado' }, [4, 0]), porId);
  assert.equal(r.cambios, false);
});

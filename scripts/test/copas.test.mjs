// Copas desde ESPN (scripts/providers/espn-copa.mjs) y los partidos de copa sumados a los del club
// (JavaScript/lib/copas.js), con respuestas armadas según las reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchCopaEspn } from '../providers/espn-copa.mjs';
import { validateData } from '../lib/validate.mjs';
import { writeIcs } from '../lib/output.mjs';
import { competenciaDe, rondaDe, soloLiga, sumarCopas } from '../../JavaScript/lib/copas.js';
import { vistaDelClub } from '../../JavaScript/lib/club.js';

const GOD = { id: '6756', displayName: 'Godoy Cruz Antonio Tomba' };
const BOC = { id: '5', displayName: 'Boca Juniors' };
const CHI = { id: '131651', displayName: 'Gimnasia Chivilcoy', abbreviation: 'GCH' };
const TBD = (lado) => ({ id: `13155${lado}`, displayName: lado ? 'TBD Home' : 'TBD Away' });

let n = 0;
const evento = (slug, date, home, away, { goles = null, timeValid = true } = {}) => ({
  id: String(n += 1),
  date,
  season: { year: Number(date.slice(0, 4)), slug },
  competitions: [{
    timeValid,
    status: { type: goles ? { name: 'STATUS_FULL_TIME', state: 'post', completed: true } : { name: 'STATUS_SCHEDULED', state: 'pre' } },
    competitors: [{ homeAway: 'home', team: home, score: goles?.[0] }, { homeAway: 'away', team: away, score: goles?.[1] }],
  }],
});

// ediciones: { [año]: eventos }. Registra las direcciones pedidas.
const cliente = (actual, ediciones, tabla = {}) => {
  const urls = [];
  return {
    urls,
    get: async (url) => {
      urls.push(url);
      if (url.includes('/standings')) return tabla;
      const anio = /dates=(\d+)/.exec(url)?.[1];
      return anio ? { events: ediciones[anio] ?? [] } : { leagues: [{ season: { year: actual } }] };
    },
  };
};
const COPA = { espn: { league: 'arg.copa', competitionName: 'Copa Argentina' } };

test('copa: un cruce con la fecha de relleno de ESPN va a sinFecha, no a los partidos', async () => {
  const c = cliente(2027, { 2027: [evento('round-of-64', '2027-01-20T20:00Z', GOD, CHI, { timeValid: false })] });
  const d = await fetchCopaEspn(c, COPA);
  assert.equal(d.fixtures.league.matches.length, 0);
  const [m] = d.fixtures.league.sinFecha;
  assert.equal(m.date, null);
  assert.equal(m.round, '32avos de final');
  assert.equal(m.home.id, 'godoy-cruz');
  assert.equal(d.meta.startsAt, null);
  assert.deepEqual(validateData(d), []);
});

test('copa: pide el año entero sin el corte de 100 partidos de ESPN', async () => {
  const c = cliente(2027, { 2027: [evento('final', '2027-11-20T20:00Z', GOD, BOC)] });
  await fetchCopaEspn(c, COPA);
  assert.ok(c.urls.some((u) => u.includes('dates=2027&limit=1000')));
});

test('copa: pasa a la edición siguiente solo cuando terminó la actual y la otra tiene partidos', async () => {
  const fin = evento('final', '2026-12-02T20:00Z', GOD, BOC, { goles: ['1', '0'] });
  const nueva = evento('round-of-64', '2027-02-01T20:00Z', GOD, CHI);
  assert.equal((await fetchCopaEspn(cliente(2026, { 2026: [fin], 2027: [nueva] }), COPA)).meta.season, 2027);
  assert.equal((await fetchCopaEspn(cliente(2026, { 2026: [fin] }), COPA)).meta.season, 2026);
  const sinTerminar = evento('final', '2026-12-02T20:00Z', GOD, BOC);
  assert.equal((await fetchCopaEspn(cliente(2026, { 2026: [sinTerminar], 2027: [nueva] }), COPA)).meta.season, 2026);
});

test('copa: ida y vuelta, fechas de grupos y equipos sin definir', async () => {
  const d = await fetchCopaEspn(cliente(2027, { 2027: [
    evento('group-stage', '2027-04-14T20:00Z', BOC, GOD),
    evento('group-stage', '2027-04-07T20:00Z', GOD, BOC),
    evento('round-of-16', '2027-08-18T20:00Z', BOC, GOD),
    evento('round-of-16', '2027-08-11T20:00Z', GOD, BOC),
    evento('quarterfinals', '2027-09-08T20:00Z', GOD, TBD(1)),
    evento('semifinals', '2027-10-08T20:00Z', TBD(0), TBD(1)),
  ] }), COPA);
  assert.deepEqual(d.fixtures.league.matches.map((m) => m.round),
    ['Grupos, fecha 1', 'Grupos, fecha 2', 'Octavos de final, ida', 'Octavos de final, vuelta', 'Cuartos de final']);
  assert.equal(d.fixtures.league.matches.at(-1).away.name, 'A definir');
  assert.deepEqual(validateData(d), []);
});

test('copa: sin partidos es un error (queda lo ya publicado)', async () => {
  await assert.rejects(fetchCopaEspn(cliente(2027, {}), COPA), /no trae partidos/);
});

// --- Sumadas al club ---

const equipo = (id, name) => ({ id, name, shortName: id.slice(0, 3).toUpperCase(), logo: null });
const [godoy, boca] = [equipo('godoy-cruz', 'Godoy Cruz'), equipo('boca-juniors', 'Boca Juniors')];
const partido = (id, date, home, away, extra = {}) => ({ id, round: 'Fecha 1', date, status: 'programado', home, away, score: null, venue: null, ...extra });
const club = { id: 'godoy-cruz', nombre: 'Godoy Cruz' };
const liga = () => vistaDelClub({
  meta: { season: 2027, competition: { name: 'Liga Profesional' }, team: null },
  fixtures: { matches: [], league: { matches: [partido('l1', '2027-02-07T17:00:00-03:00', godoy, boca)] } },
}, club);
const copa = (season, matches, sinFecha = []) => ({
  meta: { season, competition: { name: 'Copa Argentina' } },
  fixtures: { league: { matches, sinFecha } },
});

test('sumarCopas: el partido de copa entra en orden de fecha, con su copa y siendo el mismo objeto', () => {
  const m = partido('c1', '2027-02-03T21:00:00-03:00', boca, godoy, { round: '32avos de final' });
  const ajeno = partido('c2', '2027-02-01T21:00:00-03:00', boca, equipo('x', 'X'));
  const { fixtures } = sumarCopas(liga(), [copa(2027, [ajeno, m], [partido('c3', null, godoy, boca)])], club);
  assert.deepEqual(fixtures.matches.map((x) => x.id), ['c1', 'l1']);
  assert.equal(fixtures.matches[0], m, 'el marcador en vivo de la copa lo actualiza en el lugar');
  assert.equal(rondaDe(m), 'Copa Argentina · 32avos de final');
  assert.equal(competenciaDe(m, 'Liga'), 'Copa Argentina');
  assert.deepEqual(soloLiga(fixtures.matches).map((x) => x.id), ['l1']);
  assert.deepEqual(fixtures.sinFecha.map((x) => x.id), ['c3']);
});

test('sumarCopas: no mezcla temporadas ni suma nada sin club', () => {
  const vieja = copa(2026, [partido('c1', '2026-12-02T21:00:00-03:00', godoy, boca)]);
  assert.deepEqual(sumarCopas(liga(), [vieja], club).fixtures.matches.map((x) => x.id), ['l1']);
  const data = liga();
  assert.equal(sumarCopas(data, [vieja], null), data);
});

test('calendarios: con `clubes`, los rivales de copa no tienen el suyo y el partido dice la copa', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ics-copas-'));
  const m = partido('c1', '2027-02-03T21:00:00-03:00', godoy, equipo('gimnasia-chivilcoy', 'Gimnasia Chivilcoy'), { copa: 'Copa Argentina', round: '32avos de final' });
  writeIcs(dir, { meta: null, fixtures: { matches: [], league: { matches: [m] } } }, () => {}, { clubes: new Set(['godoy-cruz']) });
  assert.deepEqual(readdirSync(join(dir, 'calendarios')), ['godoy-cruz.ics']);
  assert.match(readFileSync(join(dir, 'calendarios', 'godoy-cruz.ics'), 'utf8'), /DESCRIPTION:Copa Argentina - 32avos de final/);
});

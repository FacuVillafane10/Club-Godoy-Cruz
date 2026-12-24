// Próximo partido de la portada cuando el club juega la liga pero el fixture todavía no salió
// (JavaScript/lib/club.js, vistaDelClub, y JavaScript/home/renderProximo.js, textoSinFixture).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estaEnTabla, vistaDelClub } from '../../JavaScript/lib/club.js';
import { textoSinFixture } from '../../JavaScript/home/renderProximo.js';

const fila = (id, name) => ({ team: { id, name }, played: 0 });
const tabla = (...ids) => ({ tables: [{ id: 'grupo-a', rows: ids.map((id) => fila(id, id)) }] });
const partido = (id, home, away) => ({ id, date: '2027-02-13T21:00:00-03:00', status: 'programado', home: { id: home, name: home }, away: { id: away, name: away } });

const liga = ({ standings, matches = [] }) => ({
  meta: { season: 2027, competition: { name: 'Liga Profesional', phase: 'Apertura 2027' }, team: null },
  standings,
  fixtures: { teamId: null, matches: [], league: { matches } },
  scorers: { league: [], team: [] },
});
const godoy = { id: 'godoy-cruz', nombre: 'Godoy Cruz' };

test('estaEnTabla busca al club en todas las tablas de la liga', () => {
  assert.equal(estaEnTabla(tabla('boca-juniors', 'godoy-cruz'), 'godoy-cruz'), true);
  assert.equal(estaEnTabla(tabla('boca-juniors'), 'godoy-cruz'), false);
  assert.equal(estaEnTabla(undefined, 'godoy-cruz'), false);
  assert.equal(estaEnTabla(tabla('godoy-cruz'), null), false);
});

test('sin fixture, el club que está en la tabla juega la liga (no sale "no juega")', () => {
  const v = vistaDelClub(liga({ standings: tabla('boca-juniors', 'godoy-cruz') }), godoy);
  assert.deepEqual(v.meta.team, { id: 'godoy-cruz', name: 'Godoy Cruz' });
  assert.equal(v.meta.notice, undefined);
  assert.deepEqual(v.fixtures.matches, []);
  assert.equal(v.fixtures.teamId, 'godoy-cruz');
});

test('sin fixture y fuera de la tabla, el club no juega la liga', () => {
  const v = vistaDelClub(liga({ standings: tabla('boca-juniors') }), godoy);
  assert.equal(v.meta.team, null);
  assert.equal(v.meta.notice, 'Godoy Cruz no juega la Liga Profesional 2027.');
});

test('con fixture, sus partidos siguen saliendo del fixture', () => {
  const v = vistaDelClub(liga({
    standings: tabla('boca-juniors', 'godoy-cruz'),
    matches: [partido('1', 'godoy-cruz', 'boca-juniors'), partido('2', 'river-plate', 'talleres')],
  }), godoy);
  assert.equal(v.meta.team.id, 'godoy-cruz');
  assert.deepEqual(v.fixtures.matches.map((m) => m.id), ['1']);
});

test('un ascendido que todavía no figura en la tabla pero tiene partidos juega la liga', () => {
  const v = vistaDelClub(liga({ standings: tabla('boca-juniors'), matches: [partido('1', 'godoy-cruz', 'boca-juniors')] }), godoy);
  assert.equal(v.meta.team.id, 'godoy-cruz');
});

test('texto del fixture sin publicar: torneo por su fase y fecha de inicio si se sabe', () => {
  const meta = { season: 2027, competition: { name: 'Liga Profesional', phase: 'Apertura 2027' }, startsAt: null };
  assert.deepEqual(textoSinFixture(meta, 'Godoy Cruz'), {
    titulo: 'El fixture del Apertura 2027 todavía no salió.',
    detalle: 'Apenas se publique, acá vas a ver el próximo partido de Godoy Cruz.',
  });
  const nacional = { season: 2027, competition: { name: 'Primera Nacional', phase: '2027' }, startsAt: '2027-02-13' };
  const t = textoSinFixture(nacional, 'Aldosivi', () => 'sábado 13 de febrero');
  assert.equal(t.titulo, 'El fixture de la Primera Nacional 2027 todavía no salió.');
  assert.equal(t.detalle, 'Apenas se publique, acá vas a ver el próximo partido de Aldosivi. El torneo empieza el sábado 13 de febrero.');
});

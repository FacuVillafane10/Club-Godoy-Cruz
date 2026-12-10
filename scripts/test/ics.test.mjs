import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendario, evento, escapar, horaAConfirmar, titulo } from '../../JavaScript/lib/ics.js';

const team = (name) => ({ id: name.toLowerCase(), name, shortName: name.slice(0, 3).toUpperCase(), logo: null });
const partido = (extra = {}) => ({
  id: '2027-fecha-9', round: 'Fecha 9', date: '2027-03-21T22:00:00-03:00', status: 'programado',
  home: team('Godoy Cruz'), away: team('Racing Club'), score: null, venue: 'Estadio Malvinas Argentinas', ...extra,
});

test('evento: hora argentina pasada a UTC y dos horas de duración', () => {
  const ev = evento(partido(), { competencia: 'Liga Profesional' });
  assert.ok(ev.includes('DTSTART:20270322T010000Z'));
  assert.ok(ev.includes('DTEND:20270322T030000Z'));
  assert.ok(ev.includes('SUMMARY:Godoy Cruz vs Racing Club'));
  assert.ok(ev.includes('UID:2027-fecha-9@clubgodoycruz.netlify.app'));
  assert.ok(ev.includes('DESCRIPTION:Liga Profesional - Fecha 9'));
});

test('evento: sin hora (00:00) queda como día completo y lo aclara', () => {
  const m = partido({ date: '2027-03-21T00:00:00-03:00' });
  assert.ok(horaAConfirmar(m.date));
  const ev = evento(m);
  assert.ok(ev.includes('DTSTART;VALUE=DATE:20270321'));
  assert.ok(ev.includes('DTEND;VALUE=DATE:20270322'));
  assert.ok(ev.some((l) => l.includes('Hora a confirmar')));
});

test('titulo: con resultado si terminó', () => {
  assert.equal(titulo(partido({ status: 'finalizado', score: { home: 2, away: 0 } })), 'Godoy Cruz 2-0 Racing Club');
});

test('evento: estados postergado y suspendido', () => {
  assert.ok(evento(partido({ status: 'postergado' })).includes('STATUS:TENTATIVE'));
  assert.ok(evento(partido({ status: 'suspendido' })).includes('STATUS:CANCELLED'));
});

test('escapar y calendario: CRLF, comas escapadas, líneas plegadas', () => {
  assert.equal(escapar('Estadio, Mendoza; AR'), 'Estadio\\, Mendoza\; AR');
  const largo = partido({ venue: 'Estadio Feliciano Gambarte de Godoy Cruz, Mendoza, Argentina, tribuna Popular Sur' });
  const ics = calendario([largo], { nombre: 'Godoy Cruz' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  assert.match(ics, /\r\n [^\r]/); // hay una línea continuada
});

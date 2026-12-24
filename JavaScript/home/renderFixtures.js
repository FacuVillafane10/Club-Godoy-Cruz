import { CONFIG } from './config.js';
import { el, escudo, esClub, message, formatDateTime } from './dom.js';
import { rondaDe } from '../lib/copas.js';
import { textoEnJuego } from '../lib/envivo.js';

const PLAYED = ['finalizado', 'en-juego'];

function outcome(match) {
  if (match.status !== 'finalizado' || !match.score) return null;
  const clubLocal = esClub(match.home);
  const own = clubLocal ? match.score.home : match.score.away;
  const rival = clubLocal ? match.score.away : match.score.home;
  if (own > rival) return { key: 'g', label: 'Ganado' };
  if (own < rival) return { key: 'p', label: 'Perdido' };
  return { key: 'e', label: 'Empatado' };
}

function teamCell(team, side) {
  return el('span', { class: `partido-equipo partido-equipo--${side}${esClub(team) ? ' es-club' : ''}` },
    escudo(team),
    el('span', { class: 'd-none d-sm-inline' }, team.name),
    el('abbr', { class: 'd-sm-none', title: team.name }, team.shortName ?? team.name));
}

function matchItem(match) {
  const res = outcome(match);
  const score = match.score
    ? el('span', { class: 'partido-marcador', 'aria-label': `${match.score.home} a ${match.score.away}` },
      `${match.score.home} - ${match.score.away}`)
    : el('span', { class: 'partido-marcador partido-marcador--vs' }, 'vs');

  return el('li', { class: `partido${res ? ` partido--${res.key}` : ''}` },
    el('div', { class: 'partido-info' },
      el('span', {}, rondaDe(match)),
      el('time', { datetime: match.date }, formatDateTime(match.date)),
      match.status === 'en-juego' ? el('span', { class: 'badge text-bg-danger', 'data-reloj': match.id }, textoEnJuego(match)) : null,
      match.status === 'postergado' ? el('span', { class: 'badge text-bg-warning' }, 'Postergado') : null),
    el('div', { class: 'partido-fila' }, teamCell(match.home, 'local'), score, teamCell(match.away, 'visitante')),
    res ? el('span', { class: 'visually-hidden' }, res.label) : null);
}

// nextContainer es opcional: en la portada el próximo partido va en el bloque destacado.
export function renderFixtures(nextContainer, lastContainer, fixtures) {
  nextContainer?.replaceChildren();
  lastContainer.replaceChildren();
  if (!fixtures) {
    lastContainer.append(message('No se pudieron cargar los partidos.', 'error'));
    return;
  }

  const byDate = [...fixtures.matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  const live = byDate.find((m) => m.status === 'en-juego');
  const next = live ?? byDate.find((m) => !PLAYED.includes(m.status) && m.status !== 'suspendido');
  const last = byDate.filter((m) => m.status === 'finalizado').slice(-CONFIG.lastResults).reverse();

  nextContainer?.append(next
    ? el('ul', { class: 'partidos partidos--proximo' }, matchItem(next))
    : message('No hay próximos partidos programados.'));

  lastContainer.append(last.length
    ? el('ul', { class: 'partidos' }, last.map(matchItem))
    : message('Todavía no se jugaron partidos.'));
}

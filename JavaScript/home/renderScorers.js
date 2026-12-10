import { CONFIG } from './config.js';
import { el, escudo, isTomba, message } from './dom.js';

function scorersTable(list, caption, showTeam) {
  // La columna PJ se muestra solo si algún jugador tiene el dato cargado.
  const showPlayed = list.some((s) => s.played !== null && s.played !== undefined);
  return el('div', { class: 'table-responsive' },
    el('table', { class: 'table table-sm table-hover align-middle mb-0' },
      el('caption', { class: 'visually-hidden' }, caption),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, el('abbr', { title: 'Posición' }, '#')),
        el('th', { scope: 'col' }, 'Jugador'),
        showTeam ? el('th', { scope: 'col', class: 'd-none d-sm-table-cell' }, 'Equipo') : null,
        showPlayed ? el('th', { scope: 'col', class: 'text-center d-none d-md-table-cell' }, el('abbr', { title: 'Partidos jugados' }, 'PJ')) : null,
        el('th', { scope: 'col', class: 'text-center' }, 'Goles'))),
      el('tbody', {}, list.map((s) => {
        const tomba = showTeam && isTomba(s.team);
        return el('tr', { class: tomba ? 'es-tomba' : null },
          el('td', { class: 'tabla-pos' }, s.rank),
          el('th', { scope: 'row' },
            s.player.name,
            s.penalties ? el('small', { class: 'text-body-secondary ms-1', title: 'Goles de penal' }, `(${s.penalties} p)`) : null,
            showTeam ? el('small', { class: 'd-block d-sm-none text-body-secondary' }, escudo(s.team), s.team.name) : null),
          showTeam ? el('td', { class: 'd-none d-sm-table-cell' }, escudo(s.team), s.team.name) : null,
          showPlayed ? el('td', { class: 'text-center d-none d-md-table-cell' }, s.played ?? '-') : null,
          el('td', { class: 'text-center fw-bold' }, s.goals));
      }))));
}

export function renderScorers(leagueContainer, teamContainer, scorers) {
  leagueContainer.replaceChildren();
  teamContainer.replaceChildren();
  if (!scorers) {
    leagueContainer.append(message('No se pudieron cargar los goleadores.', 'error'));
    return;
  }

  const league = scorers.league.slice(0, CONFIG.scorersLimit);
  leagueContainer.append(league.length
    ? scorersTable(league, 'Goleadores del torneo', true)
    : message('Todavía no hay goleadores.'));

  teamContainer.append(scorers.team.length
    ? scorersTable(scorers.team, 'Goleadores de Godoy Cruz', false)
    : message('Godoy Cruz todavía no convirtió goles en el torneo.'));
}

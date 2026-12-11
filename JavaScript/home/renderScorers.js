import { CONFIG } from './config.js';
import { botonVerMas, el, escudo, esClub, message } from './dom.js';

// En el celular, el torneo muestra el top 5 y el resto con "Ver todos".
const TOP_CELULAR = 5;

function scorersTable(list, caption, showTeam, recortar = false) {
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
      el('tbody', {}, list.map((s, i) => {
        const propio = showTeam && esClub(s.team);
        const extra = recortar && i >= TOP_CELULAR && !propio;
        return el('tr', { class: [propio ? 'es-club' : '', extra ? 'fila-extra' : ''].join(' ').trim() || null },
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

export function renderScorers(leagueContainer, teamContainer, scorers, nombreClub = 'tu club') {
  leagueContainer.replaceChildren();
  teamContainer.replaceChildren();
  if (!scorers) {
    leagueContainer.append(message('No se pudieron cargar los goleadores.', 'error'));
    return;
  }

  const league = scorers.league.slice(0, CONFIG.scorersLimit);
  const recortar = league.length > TOP_CELULAR + 1;
  leagueContainer.append(league.length
    ? el('div', { class: recortar ? 'recortada' : null },
      scorersTable(league, 'Goleadores del torneo', true, recortar),
      recortar ? botonVerMas('Ver todos los goleadores') : null)
    : message('Todavía no hay goleadores.'));

  // Los del club salen de los goles de cada partido (ESPN): nombres abreviados.
  teamContainer.append(scorers.team.length
    ? scorersTable(scorers.team, `Goleadores de ${nombreClub}`, false)
    : message(`${nombreClub} todavía no convirtió goles en la temporada.`));
}

// Goleador del torneo (o los empatados en el primer puesto): el bloque destacado
// de la cabecera, con el número de goles sobre las franjas del club.
export function renderLeader(container, scorers) {
  container.replaceChildren();
  const leaders = (scorers?.league ?? []).filter((s) => s.rank === 1);
  container.hidden = !leaders.length;
  if (!leaders.length) return;

  const goals = leaders[0].goals;
  container.append(
    el('div', { class: 'lider-bastones', 'aria-hidden': 'true' },
      el('span', { class: 'lider-numero' }, goals)),
    el('div', { class: 'lider-texto' },
      el('p', { class: 'lider-etiqueta' }, leaders.length > 1 ? 'Goleadores del torneo' : 'Goleador del torneo'),
      leaders.map((s) => el('p', { class: `lider-nombre${esClub(s.team) ? ' es-club' : ''}` },
        escudo(s.team), s.player.name, el('span', { class: 'lider-equipo' }, s.team.name))),
      el('p', { class: 'lider-goles' }, `${goals} ${goals === 1 ? 'gol' : 'goles'}`)));
}

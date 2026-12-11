import { loadAll } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderLeader, renderScorers } from './renderScorers.js';
import { renderProximo } from './renderProximo.js';
import { completarClub, vistaDelClub } from '../lib/club.js';
import { clubListo, pintarClub } from '../lib/sitio.js';

const $ = (id) => document.getElementById(id);

async function init() {
  const root = $('temporada');
  if (!root) return;

  const [datos] = await Promise.all([loadAll(), clubListo]);
  root.setAttribute('aria-busy', 'false');
  const club = completarClub(datos);
  pintarClub(club);
  // Partidos y goleadores del club elegido, sacados de los de toda la liga.
  const data = vistaDelClub(datos, club);

  if (data.meta?.season) $('temporada-titulo').textContent = `Temporada ${data.meta.season}`;
  if (data.meta?.team) $('goleadores-club-titulo').textContent = `Goleadores de ${data.meta.team.name}`;
  // Sin club (o el club no juega la temporada): se ocultan sus partidos y goleadores,
  // y la tabla y los goleadores del torneo quedan lado a lado.
  if (data.meta && data.meta.team === null) {
    $('col-partidos').hidden = true;
    $('col-goleadores-club').hidden = true;
    $('col-goleadores').className = 'col-lg-6';
    $('col-tabla').className = 'col-lg-6';
    // Sin goleadores cargados no se muestra una tarjeta vacía: la tabla ocupa todo el ancho.
    if (data.scorers && !data.scorers.league.length) {
      $('col-goleadores').hidden = true;
      $('col-tabla').className = 'col-12';
    }
  }

  // Si el club no juega, el aviso va en el bloque destacado de arriba y no se repite acá.
  renderMeta($('datos-meta'), data.meta, { aviso: data.meta?.team !== null });
  renderProximo($('proximo'), data.meta, data.fixtures);
  renderFixtures(null, $('datos-resultados'), data.fixtures);
  renderStandings($('datos-tabla'), data.standings);
  renderScorers($('datos-goleadores'), $('datos-goleadores-club'), data.scorers, data.meta?.team?.name);
  renderLeader($('datos-lider'), data.scorers);
}

init();

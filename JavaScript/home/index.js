import { loadAll } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { setTeamId } from './dom.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderLeader, renderScorers } from './renderScorers.js';
import { renderProximo } from './renderProximo.js';
import { renderEfemeride } from './renderEfemeride.js';
import { pintarRelojes, seguirEnVivo } from '../lib/envivo.js';

const $ = (id) => document.getElementById(id);

async function init() {
  const root = $('temporada');
  if (!root) return;
  // No depende de data/: se muestra aunque falle la carga.
  renderEfemeride($('efemeride'));

  const data = await loadAll();
  root.setAttribute('aria-busy', 'false');
  setTeamId(data.meta?.team?.id);

  if (data.meta?.season) $('temporada-titulo').textContent = `Temporada ${data.meta.season}`;
  // meta.team null: Godoy Cruz no juega este torneo. Se ocultan sus partidos y
  // goleadores, y la tabla y los goleadores del torneo quedan lado a lado.
  if (data.meta && data.meta.team === null) {
    $('col-partidos').hidden = true;
    $('col-goleadores-tomba').hidden = true;
    $('col-goleadores').className = 'col-lg-6';
    $('col-tabla').className = 'col-lg-6';
    // Sin goleadores cargados no se muestra una tarjeta vacía: la tabla ocupa todo el ancho.
    if (data.scorers && !data.scorers.league.length) {
      $('col-goleadores').hidden = true;
      $('col-tabla').className = 'col-12';
    }
  }

  // Sin el Tomba en el torneo, el aviso va en el bloque destacado de arriba y no se repite acá.
  renderMeta($('datos-meta'), data.meta, { aviso: data.meta?.team !== null });
  renderProximo($('proximo'), data.meta, data.fixtures);
  renderFixtures(null, $('datos-resultados'), data.fixtures);
  renderStandings($('datos-tabla'), data.standings);
  renderScorers($('datos-goleadores'), $('datos-goleadores-tomba'), data.scorers);
  renderLeader($('datos-lider'), data.scorers);

  // Mientras se juega un partido, el marcador se actualiza sin esperar a data/.
  seguirEnVivo({
    meta: data.meta,
    fixtures: data.fixtures,
    onCambio: ({ cambios }) => {
      if (cambios) {
        renderProximo($('proximo'), data.meta, data.fixtures);
        renderFixtures(null, $('datos-resultados'), data.fixtures);
      }
      pintarRelojes(document, data.fixtures.matches);
    },
  });
}

init();

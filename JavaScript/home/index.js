import { loadAll } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderScorers } from './renderScorers.js';

const $ = (id) => document.getElementById(id);

async function init() {
  const root = $('temporada');
  if (!root) return;

  const data = await loadAll();
  root.setAttribute('aria-busy', 'false');

  renderMeta($('datos-meta'), data.meta);
  renderFixtures($('datos-proximo'), $('datos-resultados'), data.fixtures);
  renderStandings($('datos-tabla'), data.standings);
  renderScorers($('datos-goleadores'), $('datos-goleadores-tomba'), data.scorers);
}

init();

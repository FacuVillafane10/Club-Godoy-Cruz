import { loadLigas } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { el } from './dom.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderLeader, renderScorers } from './renderScorers.js';
import { renderProximo } from './renderProximo.js';
import { renderTablero } from './renderTablero.js';
import { pintarRelojes, seguirEnVivo } from '../lib/envivo.js';
import { completarClub, vistaDelClub } from '../lib/club.js';
import { clubListo, pintarClub } from '../lib/sitio.js';

const $ = (id) => document.getElementById(id);

// Clases de las columnas tal como están en el HTML (con el club en el torneo).
const COLUMNAS = ['col-partidos', 'col-tabla', 'col-goleadores', 'col-goleadores-club'];
const clasesOriginales = Object.fromEntries(COLUMNAS.map((id) => [id, $(id)?.className]));

// Sección Temporada de una liga: tabla, goleadores y, si el club la juega, sus resultados
// y sus goleadores.
function renderTemporada(liga, club) {
  const { data } = liga;
  for (const id of COLUMNAS) {
    $(id).className = clasesOriginales[id];
    $(id).hidden = false;
  }
  $('temporada-titulo').textContent = data.meta?.season ? `Temporada ${data.meta.season}` : 'Temporada';
  if (data.meta?.team) $('goleadores-club-titulo').textContent = `Goleadores de ${data.meta.team.name}`;

  // meta.team null: el club no juega este torneo. Se ocultan sus partidos y goleadores,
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
  renderFixtures(null, $('datos-resultados'), data.fixtures);
  renderStandings($('datos-tabla'), data.standings);
  renderScorers($('datos-goleadores'), $('datos-goleadores-club'), data.scorers, data.meta?.team?.name ?? club?.nombre);
  renderLeader($('datos-lider'), data.scorers);
}

// Botones Primera / Nacional arriba de la temporada, con una línea que explica qué se está
// viendo: abre en la liga del club y la otra queda a un toque.
function selectorDeLigas(container, ligas, inicial, propia, club, onElegir) {
  container.replaceChildren();
  if (ligas.length < 2) return;
  const botones = ligas.map((l) => {
    const b = el('button', { type: 'button', class: 'nav-link', 'aria-pressed': 'false', 'aria-describedby': 'ligas-ayuda' }, l.nombre);
    b.addEventListener('click', () => elegir(l));
    return b;
  });
  const ayuda = el('p', { id: 'ligas-ayuda', class: 'ligas-ayuda' });
  function elegir(liga) {
    ligas.forEach((l, i) => {
      botones[i].classList.toggle('active', l === liga);
      botones[i].setAttribute('aria-pressed', String(l === liga));
    });
    ayuda.textContent = textoAyuda(liga, ligas, propia, club);
    onElegir(liga);
  }
  container.append(el('div', { class: 'nav nav-pills mb-2', role: 'group', 'aria-label': 'Elegir liga' }, botones), ayuda);
  elegir(inicial);
}

const torneo = (l) => l.data.meta?.competition?.name ?? l.nombre;

function textoAyuda(liga, ligas, propia, club) {
  if (!club) return 'Tocá una liga para ver su tabla y sus goleadores.';
  if (!propia) return `${club.nombre} no juega ninguno de estos torneos ahora. Tocá una liga para ver su tabla y sus goleadores.`;
  if (liga === propia) {
    const otras = ligas.filter((l) => l !== propia).map((l) => `«${l.nombre}» para ver la ${torneo(l)}`);
    return `Estás viendo la ${torneo(propia)}, la liga que juega ${club.nombre}. Tocá ${otras.join(' o ')}.`;
  }
  return `Estás viendo la ${torneo(liga)}, donde ${club.nombre} no juega. Tocá «${propia.nombre}» para volver a su liga.`;
}

async function init() {
  const root = $('temporada');
  if (!root) return;

  const [cargadas] = await Promise.all([loadLigas({ grupo: 'argentina' }), clubListo]);
  root.setAttribute('aria-busy', 'false');
  const club = completarClub(cargadas[0].data);
  pintarClub(club);
  // Cada liga se filtra por el club elegido: sus partidos y sus goleadores salen de los de la liga.
  const ligas = cargadas.map((l) => ({ ...l, data: vistaDelClub(l.data, club) }));
  const propia = ligas.find((l) => l.data.meta?.team) ?? null;
  const principal = propia ?? ligas[0];

  // Si en la liga del club ya no le quedan partidos (torneo terminado) y otra liga tiene un
  // aviso, el bloque muestra ese aviso.
  const quedanPartidos = (l) => (l?.data.fixtures?.matches ?? []).some((m) => !['finalizado', 'suspendido'].includes(m.status));
  // (Es el aviso cargado a mano de Godoy Cruz; en los demás clubes el aviso es solo el de cada liga.)
  const conAviso = club?.id === 'godoy-cruz' ? ligas.find((l) => l.data.meta?.notice) : null;
  // El partido en juego va en el tablero de la portada: el bloque de abajo muestra el siguiente.
  const dibujarProximo = () => {
    if (propia) renderTablero($('tablero'), propia.data.meta, propia.data.fixtures);
    if (propia && !quedanPartidos(propia) && conAviso) renderProximo($('proximo'), { ...conAviso.data.meta, team: null }, conAviso.data.fixtures);
    else renderProximo($('proximo'), principal.data.meta, principal.data.fixtures, { omitirEnJuego: Boolean(propia) });
  };
  dibujarProximo();

  let actual = principal;
  selectorDeLigas($('temporada-ligas'), ligas, principal, propia, club, (liga) => {
    actual = liga;
    renderTemporada(liga, club);
  });
  if (ligas.length < 2) renderTemporada(principal, club);

  // Mientras se juega un partido, el marcador se actualiza sin esperar a data/.
  for (const liga of ligas) {
    seguirEnVivo({
      meta: liga.data.meta,
      fixtures: liga.data.fixtures,
      onCambio: ({ cambios }) => {
        if (cambios) {
          if (liga === principal) dibujarProximo();
          if (liga === actual) renderFixtures(null, $('datos-resultados'), liga.data.fixtures);
        }
        pintarRelojes(document, liga.data.fixtures.matches);
      },
    });
  }
}

init();

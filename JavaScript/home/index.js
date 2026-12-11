import { ligaDelTomba, loadLigas } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { el, setTeamId } from './dom.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderLeader, renderScorers } from './renderScorers.js';
import { renderProximo } from './renderProximo.js';
import { renderEfemeride } from './renderEfemeride.js';
import { renderTablero } from './renderTablero.js';
import { pintarRelojes, seguirEnVivo } from '../lib/envivo.js';

const $ = (id) => document.getElementById(id);

// Clases de las columnas tal como están en el HTML (con el Tomba en el torneo).
const COLUMNAS = ['col-partidos', 'col-tabla', 'col-goleadores', 'col-goleadores-tomba'];
const clasesOriginales = Object.fromEntries(COLUMNAS.map((id) => [id, $(id)?.className]));

// Sección Temporada de una liga: tabla, goleadores y, si el Tomba la juega, sus resultados
// y sus goleadores.
function renderTemporada(liga) {
  const { data } = liga;
  for (const id of COLUMNAS) {
    $(id).className = clasesOriginales[id];
    $(id).hidden = false;
  }
  $('temporada-titulo').textContent = data.meta?.season ? `Temporada ${data.meta.season}` : 'Temporada';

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
  renderFixtures(null, $('datos-resultados'), data.fixtures);
  renderStandings($('datos-tabla'), data.standings);
  renderScorers($('datos-goleadores'), $('datos-goleadores-tomba'), data.scorers);
  renderLeader($('datos-lider'), data.scorers);
}

// Botones Primera / Nacional arriba de la temporada, con una línea que explica qué se está
// viendo: abre en la liga del Tomba y la otra queda a un toque.
function selectorDeLigas(container, ligas, inicial, tomba, onElegir) {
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
    ayuda.textContent = textoAyuda(liga, ligas, tomba);
    onElegir(liga);
  }
  container.append(el('div', { class: 'nav nav-pills mb-2', role: 'group', 'aria-label': 'Elegir liga' }, botones), ayuda);
  elegir(inicial);
}

const torneo = (l) => l.data.meta?.competition?.name ?? l.nombre;

function textoAyuda(liga, ligas, tomba) {
  if (!tomba) return 'Godoy Cruz no juega ninguno de estos torneos ahora. Tocá una liga para ver su tabla y sus goleadores.';
  if (liga === tomba) {
    const otras = ligas.filter((l) => l !== tomba).map((l) => `«${l.nombre}» para ver la ${torneo(l)}`);
    return `Estás viendo la ${torneo(tomba)}, la liga que juega el Tomba. Tocá ${otras.join(' o ')}.`;
  }
  return `Estás viendo la ${torneo(liga)}, donde el Tomba no juega. Tocá «${tomba.nombre}» para volver a su liga.`;
}

async function init() {
  const root = $('temporada');
  if (!root) return;
  // No depende de data/: se muestra aunque falle la carga.
  renderEfemeride($('efemeride'));

  const ligas = await loadLigas();
  root.setAttribute('aria-busy', 'false');
  // El Tomba (próximo partido) sale de la liga en la que juega; si no juega ninguna, el aviso
  // de la primera liga ocupa ese lugar.
  const tomba = ligaDelTomba(ligas);
  const principal = tomba ?? ligas[0];
  setTeamId(principal.data.meta?.team?.id);

  // Si en la liga del Tomba ya no le quedan partidos (torneo terminado) y otra liga tiene un
  // aviso (por ejemplo "vuelve a Primera en 2027"), el bloque muestra ese aviso.
  const quedanPartidos = (l) => (l?.data.fixtures?.matches ?? []).some((m) => !['finalizado', 'suspendido'].includes(m.status));
  const conAviso = ligas.find((l) => l.data.meta?.notice);
  // El partido en juego va en el tablero de la portada: el bloque de abajo muestra el siguiente.
  const dibujarProximo = () => {
    if (tomba) renderTablero($('tablero'), tomba.data.meta, tomba.data.fixtures);
    if (tomba && !quedanPartidos(tomba) && conAviso) renderProximo($('proximo'), { ...conAviso.data.meta, team: null }, conAviso.data.fixtures);
    else renderProximo($('proximo'), principal.data.meta, principal.data.fixtures, { omitirEnJuego: Boolean(tomba) });
  };
  dibujarProximo();

  let actual = principal;
  selectorDeLigas($('temporada-ligas'), ligas, principal, tomba, (liga) => {
    actual = liga;
    renderTemporada(liga);
  });
  if (ligas.length < 2) renderTemporada(principal);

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

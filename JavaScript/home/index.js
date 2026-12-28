import { CONFIG } from './config.js';
import { loadCopas, loadJson, loadLiga } from './dataService.js';
import { renderMeta } from './renderMeta.js';
import { el } from './dom.js';
import { renderStandings } from './renderStandings.js';
import { renderFixtures } from './renderFixtures.js';
import { renderLeader, renderScorers } from './renderScorers.js';
import { renderProximo } from './renderProximo.js';
import { renderTablero } from './renderTablero.js';
import { mostrarEnDuelo, renderDuelo, renderFecha } from './renderDuelo.js';
import { pintarRelojes, seguirEnVivo } from '../lib/envivo.js';
import { clubActual, completarClub, vistaDelClub } from '../lib/club.js';
import { sumarCopas } from '../lib/copas.js';
import { clubListo, pintarClub } from '../lib/sitio.js';
import { elegidoAntes, recordarLugar, volverAlLugar } from '../lib/lugar.js';
import { destinoDeLink } from '../lib/link-ficha.js';

const $ = (id) => document.getElementById(id);

const COLUMNAS = ['col-partidos', 'col-tabla', 'col-goleadores', 'col-goleadores-club'];

// Sección Temporada de una liga: tabla, goleadores y, si el club la juega, sus resultados
// y sus goleadores.
function renderTemporada(liga, club) {
  const { data } = liga;
  for (const id of COLUMNAS) $(id).hidden = false;
  // Distribución de la grilla (sass/partials/_datos.scss): 'club' con las cuatro tarjetas,
  // 'liga' con la tabla y los goleadores lado a lado, 'solo-tabla' a todo el ancho.
  let modo = 'club';
  $('temporada-titulo').textContent = data.meta?.season ? `Temporada ${data.meta.season}` : 'Temporada';
  if (data.meta?.team) $('goleadores-club-titulo').textContent = `Goleadores de ${data.meta.team.name}`;

  // meta.team null: el club no juega este torneo. Se ocultan sus partidos y goleadores,
  // y la tabla y los goleadores del torneo quedan lado a lado.
  if (data.meta && data.meta.team === null) {
    $('col-partidos').hidden = true;
    $('col-goleadores-club').hidden = true;
    modo = 'liga';
    // Sin goleadores cargados no se muestra una tarjeta vacía: la tabla ocupa todo el ancho.
    if (data.scorers && !data.scorers.league.length) {
      $('col-goleadores').hidden = true;
      modo = 'solo-tabla';
    }
  }
  $('temporada-grilla').dataset.modo = modo;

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

// Liga en la que conviene empezar: la primera cuya tabla tiene al club elegido (las tablas son
// chicas; los fixtures, sobre todo el de Nacional, no). Sin club, o si no aparece, la primera.
const ligaCandidata = (tablas, clubId) => Math.max(0, tablas.findIndex((st) =>
  Boolean(clubId) && (st?.tables ?? []).some((t) => t.rows.some((r) => r.team?.id === clubId))));

// Lo elegido dentro de la temporada: qué tabla (zona, anual…) y cuáles están enteras.
const botonesTabla = () => [...$('datos-tabla').querySelectorAll('.nav-pills button')];
const CON_VER_MAS = ['datos-tabla', 'datos-goleadores'];
const elegidoEnTemporada = () => ({
  tabla: botonesTabla().findIndex((b) => b.classList.contains('active')),
  enteras: CON_VER_MAS.filter((id) => $(id).querySelector('.recortada.abierta')),
});
function repetirElegido({ tabla = -1, enteras = [] }) {
  botonesTabla()[tabla]?.click();
  for (const id of enteras) $(id)?.querySelector('.recortada:not(.abierta) .tabla-mas')?.click();
}

// El link de una ficha (?partido=…) que quedó en la dirección del Inicio se abre en Partidos.
const destinoFicha = destinoDeLink(location.href, CONFIG.siteRoot);
if (destinoFicha) location.replace(destinoFicha);

async function init() {
  const root = $('temporada');
  if (!root || destinoFicha) return;

  // 1. Tablas de las ligas argentinas y la liga candidata entera: con eso se pinta todo.
  //    Las otras ligas se bajan después, sin apuro, para el selector Primera / Nacional.
  const pedidas = CONFIG.ligas.filter((l) => l.grupo === 'argentina' && !l.copa);
  // Con club elegido, también las copas: su próximo partido puede ser de copa.
  const pedidoCopas = clubActual() ? loadCopas() : Promise.resolve([]);
  const [tablas] = await Promise.all([
    Promise.all(pedidas.map((l) => loadJson(`${l.dir}standings.json`, { prioridad: 'high' }).catch(() => null))),
    clubListo,
  ]);
  let iCandidata = ligaCandidata(tablas, clubActual()?.id);
  const cargar = (i, prioridad) => loadLiga(pedidas[i], { prioridad, ya: tablas[i] ? { standings: tablas[i] } : {} });
  let primera = await cargar(iCandidata, 'high');
  // Una liga sin meta.json todavía no se publicó: se empieza por la primera, como antes.
  if (!primera.data.meta && iCandidata !== 0) {
    iCandidata = 0;
    primera = await cargar(0, 'high');
  }

  root.setAttribute('aria-busy', 'false');
  const club = completarClub(primera.data);
  pintarClub(club);
  // Cada liga se filtra por el club elegido: sus partidos y sus goleadores salen de los de la liga.
  const vista = (l) => ({ ...l, data: sumarCopas(vistaDelClub(l.data, club), copas, club) });

  const copas = await pedidoCopas;
  let ligas = [vista(primera)];
  let propia = ligas[0].data.meta?.team ? ligas[0] : null;
  let principal = propia ?? ligas[0];
  let actual = principal;
  recordarLugar(() => ({ liga: actual.clave, ...elegidoEnTemporada() }));

  // Si en la liga del club ya no le quedan partidos (torneo terminado) y otra liga tiene un
  // aviso, el bloque muestra ese aviso.
  const quedanPartidos = (l) => (l?.data.fixtures?.matches ?? []).some((m) => !['finalizado', 'suspendido'].includes(m.status));
  // Terminado: tuvo partidos y no le queda ninguno. Una liga sin fixture todavía no empezó.
  const terminado = (l) => Boolean(l?.data.fixtures?.matches?.length) && !quedanPartidos(l);
  // (Es el aviso cargado a mano de Godoy Cruz; en los demás clubes el aviso es solo el de cada liga.)
  const conAviso = () => (club?.id === 'godoy-cruz' ? ligas.find((l) => l.data.meta?.notice) : null);
  // El partido en juego va en el tablero de la portada: el bloque de abajo muestra el siguiente.
  const dibujarProximo = () => {
    const aviso = conAviso();
    // Celular: portada y fecha en dos colores. El prode es solo de Primera.
    const sinPartido = propia && terminado(propia) && aviso;
    renderDuelo($('duelo'), principal.data.meta, sinPartido ? null : principal.data.fixtures);
    renderFecha($('fecha'), principal.data.fixtures, { prode: principal.clave === 'primera' });
    if (propia) renderTablero($('tablero'), propia.data.meta, propia.data.fixtures, { onElegir: mostrarEnDuelo });
    if (sinPartido) renderProximo($('proximo'), { ...aviso.data.meta, team: null }, aviso.data.fixtures);
    else renderProximo($('proximo'), principal.data.meta, principal.data.fixtures, { omitirEnJuego: Boolean(propia) });
  };

  // Mientras se juega un partido, el marcador se actualiza sin esperar a data/.
  const seguir = (liga) => seguirEnVivo({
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

  dibujarProximo();
  renderTemporada(principal, club);
  // Si se vuelve y se estaba viendo la otra liga, se espera a que llegue (más abajo).
  const otraLiga = elegidoAntes.liga && elegidoAntes.liga !== principal.clave;
  if (!otraLiga) {
    repetirElegido(elegidoAntes);
    volverAlLugar();
  }
  seguir(ligas[0]);
  // Cada copa sigue los suyos: son los mismos objetos que ya están en los partidos del club.
  for (const { meta, fixtures } of copas) {
    seguirEnVivo({
      meta,
      fixtures: { matches: fixtures.league.matches.filter((m) => m.copa) },
      onCambio: ({ cambios }) => {
        if (cambios) {
          dibujarProximo();
          if (actual === propia) renderFixtures(null, $('datos-resultados'), actual.data.fixtures);
        }
        pintarRelojes(document, principal.data.fixtures.matches);
      },
    });
  }

  // 2. El resto de las ligas, en el orden de CONFIG. Una sin meta.json queda afuera.
  const resto = await Promise.all(pedidas.map((_, i) => (i === iCandidata ? null : cargar(i, 'low'))));
  const antes = { principal, aviso: conAviso() };
  const yaMostrada = ligas[0];
  ligas = pedidas
    .map((_, i) => (i === iCandidata ? yaMostrada : resto[i]?.data.meta ? vista(resto[i]) : null))
    .filter(Boolean);
  for (const l of ligas) if (l !== yaMostrada) seguir(l);

  // Si el club no estaba en ninguna tabla (por ejemplo, un ascendido) pero juega en otra liga,
  // la portada pasa a esa liga.
  propia = ligas.find((l) => l.data.meta?.team) ?? null;
  principal = propia ?? ligas.find((l) => l.clave === pedidas[0].clave) ?? ligas[0];
  if (principal !== antes.principal || conAviso() !== antes.aviso) dibujarProximo();
  if (principal !== antes.principal) {
    actual = principal;
    renderTemporada(principal, club);
  }

  const inicial = (otraLiga && ligas.find((l) => l.clave === elegidoAntes.liga)) || principal;
  selectorDeLigas($('temporada-ligas'), ligas, inicial, propia, club, (liga) => {
    if (liga === actual) return; // ya está en pantalla
    actual = liga;
    renderTemporada(liga, club);
  });
  if (otraLiga) {
    if (inicial !== principal) repetirElegido(elegidoAntes);
    volverAlLugar();
  }
}

init().catch((e) => {
  // Sin datos no hay partido para la portada del celular: se ve la de siempre.
  $('duelo').hidden = true;
  throw e;
});

// Plantel del club elegido: lee data/planteles/{club}.json (los genera el workflow "Planteles desde
// Promiedos") y arma las tarjetas, con el filtro por posición. Los botones llevan data-position
// ("all", "arquero", "defensor", "mediocampista" o "delantero").
import { loadJson } from './home/dataService.js';
import { CONFIG } from './home/config.js';
import { el, message, timeAgo } from './home/dom.js';
import { edad } from './lib/edad.js';
import { clubActual } from './lib/club.js';
import { abrirSelector, clubListo } from './lib/sitio.js';

const POSICION = { arquero: 'Arquero', defensor: 'Defensor', mediocampista: 'Mediocampista', delantero: 'Delantero' };
const PLURAL = { arquero: 'Arqueros', defensor: 'Defensores', mediocampista: 'Mediocampistas', delantero: 'Delanteros' };

const grid = document.getElementById('playersGrid');
const botones = document.querySelectorAll('.filter-btn[data-position]');

// Edad al día de hoy (en Mendoza), a partir de la fecha de nacimiento.
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timeZone }).format(new Date()); // AAAA-MM-DD

const iniciales = (nombre) => nombre.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

function fila(j) {
  const anios = edad(j.nacimiento, hoy);
  const datos = [
    j.puesto && j.puesto !== POSICION[j.posicion] ? j.puesto : null,
    anios !== null ? `${anios} años` : null,
    j.altura ? `${j.altura.toFixed(2).replace('.', ',')} m` : null,
    j.nacionalidad,
  ].filter(Boolean);
  return el('li', { class: 'jugador' },
    j.foto
      ? el('img', { src: new URL(j.foto, CONFIG.siteRoot).href, class: 'jugador-foto', loading: 'lazy', alt: '', width: 56, height: 56 })
      : el('span', { class: 'jugador-foto', 'aria-hidden': 'true' }, iniciales(j.nombre)),
    el('div', {},
      el('p', { class: 'jugador-nombre' }, j.nombre),
      datos.length ? el('p', { class: 'jugador-datos' }, datos.join(' · ')) : null));
}

const grupo = (posicion, jugadores) => el('section', { class: 'jugadores-grupo', 'data-position': posicion },
  el('h2', { class: 'plantel-subtitulo' }, PLURAL[posicion]),
  el('ul', { class: 'jugadores-lista' }, ...jugadores.map(fila)));

function filtrar(posicion) {
  for (const g of grid.querySelectorAll('.jugadores-grupo')) {
    g.hidden = !(posicion === 'all' || g.dataset.position === posicion);
  }
  for (const b of botones) {
    const activo = b.dataset.position === posicion;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', String(activo));
  }
}

// Sin plantel que mostrar: el mensaje, sin los filtros.
function sinPlantel(...contenido) {
  document.querySelector('.filter-section').hidden = true;
  grid.replaceChildren(...contenido);
  grid.setAttribute('aria-busy', 'false');
}

async function init() {
  await clubListo;
  const club = clubActual();
  if (!club) {
    const b = el('button', { type: 'button', class: 'prode-boton' }, 'Elegir club');
    b.addEventListener('click', abrirSelector);
    sinPlantel(message('Elegí tu club para ver su plantel.', 'info'), el('p', { class: 'text-center' }, b));
    return;
  }
  document.querySelector('.pagina-titulo').textContent = `Plantel de ${club.nombre}`;
  document.title = `Plantel de ${club.nombre} · Primera`;
  let plantel;
  try {
    plantel = await loadJson(`planteles/${encodeURIComponent(club.id)}.json`);
  } catch (e) {
    // 404: Promiedos no tiene el plantel de ese club, o el club no juega Primera ni Nacional.
    sinPlantel(/HTTP 404/.test(e.message)
      ? message(`Todavía no tenemos el plantel de ${club.nombre}.`, 'info')
      : message('No se pudo cargar el plantel. Probá recargar la página.', 'error'));
    return;
  }
  for (const b of botones) b.addEventListener('click', () => filtrar(b.dataset.position));
  const { jugadores } = plantel;
  const grupos = Object.keys(PLURAL).map((p) => [p, jugadores.filter((j) => j.posicion === p)]).filter(([, lista]) => lista.length);
  grid.replaceChildren(...grupos.map(([p, lista]) => grupo(p, lista)));
  grid.setAttribute('aria-busy', 'false');

  const dt = plantel.cuerpoTecnico.find((c) => /entrenador/i.test(c.rol));
  const info = document.getElementById('plantel-info');
  info.replaceChildren(
    dt ? el('p', { class: 'plantel-dt' }, 'Entrenador: ', el('strong', {}, dt.nombre)) : '',
    el('p', { class: 'plantel-fuente' }, `${jugadores.length} jugadores · datos de Promiedos, actualizados `,
      el('time', { datetime: plantel.actualizado }, timeAgo(plantel.actualizado)), '.'));
  filtrar('all');
}

init();

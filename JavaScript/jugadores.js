// Plantel: lee data/plantel.json (lo genera el workflow "Plantel desde Promiedos") y arma las
// tarjetas, con el filtro por posición. Los botones llevan data-position
// ("all", "arquero", "defensor", "mediocampista" o "delantero").
import { loadJson } from './home/dataService.js';
import { CONFIG } from './home/config.js';
import { el, message, timeAgo } from './home/dom.js';
import { edad } from './lib/edad.js';
import { clubActual } from './lib/club.js';
import { PLANTEL, clubListo } from './lib/sitio.js';

const POSICION = { arquero: 'Arquero', defensor: 'Defensor', mediocampista: 'Mediocampista', delantero: 'Delantero' };
const ORDEN = Object.keys(POSICION);

const grid = document.getElementById('playersGrid');
const botones = document.querySelectorAll('.filter-btn[data-position]');

// Edad al día de hoy (en Mendoza), a partir de la fecha de nacimiento.
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timeZone }).format(new Date()); // AAAA-MM-DD

const iniciales = (nombre) => nombre.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

function tarjeta(j) {
  const anios = edad(j.nacimiento, hoy);
  const imagen = j.foto
    ? el('img', { src: new URL(j.foto, CONFIG.siteRoot).href, class: 'card-img-top', loading: 'lazy', alt: j.nombre })
    : el('div', { class: 'player-sin-foto', 'aria-hidden': 'true' }, iniciales(j.nombre));
  const dato = (icono, texto) => (texto ? el('p', { class: 'mb-1' }, el('i', { class: `fa-solid ${icono} me-1`, 'aria-hidden': 'true' }), texto) : null);
  return el('div', { class: 'col-lg-3 col-md-4 col-sm-6 player-item', 'data-position': j.posicion },
    el('div', { class: 'card player-card' },
      el('div', { class: 'position-relative' },
        imagen,
        el('span', { class: `position-badge position-${j.posicion}` }, POSICION[j.posicion])),
      el('div', { class: 'card-body text-center' },
        el('h3', { class: 'card-title h5' }, j.nombre),
        el('div', { class: 'player-stats' },
          dato('fa-shirt', j.puesto && j.puesto !== POSICION[j.posicion] ? j.puesto : null),
          dato('fa-calendar', anios !== null ? `${anios} años` : null),
          dato('fa-ruler-vertical', j.altura ? `${j.altura.toFixed(2)} m` : null),
          dato('fa-flag', j.nacionalidad)))));
}

function filtrar(posicion) {
  for (const jugador of grid.querySelectorAll('.player-item')) {
    jugador.hidden = !(posicion === 'all' || jugador.dataset.position === posicion);
  }
  for (const b of botones) {
    const activo = b.dataset.position === posicion;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', String(activo));
  }
}

async function init() {
  await clubListo;
  if (clubActual()?.id !== PLANTEL) {
    grid.replaceChildren(message('El plantel solo está disponible para Godoy Cruz. Elegí ese club para verlo.', 'info'));
    grid.setAttribute('aria-busy', 'false');
    return;
  }
  for (const b of botones) b.addEventListener('click', () => filtrar(b.dataset.position));
  let plantel;
  try {
    plantel = await loadJson('plantel.json');
  } catch {
    grid.replaceChildren(message('No se pudo cargar el plantel. Probá recargar la página.', 'error'));
    grid.setAttribute('aria-busy', 'false');
    return;
  }
  const jugadores = [...plantel.jugadores].sort((a, b) => ORDEN.indexOf(a.posicion) - ORDEN.indexOf(b.posicion));
  grid.replaceChildren(...jugadores.map(tarjeta));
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

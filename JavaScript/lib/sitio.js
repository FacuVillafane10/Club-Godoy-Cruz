// Lo común a todas las páginas: el club elegido en el encabezado, el pie y la portada, y el
// selector de club (botones con data-elegir-club). Se carga en cada página como módulo.
import { CONFIG } from '../home/config.js';
import { loadJson } from '../home/dataService.js';
import { el } from '../home/dom.js';
import { CLUBES } from './clubes.js';
import { agruparClubes, clubActual, clubesDeLaLista, elegirClub, yaEligio } from './club.js';

export const SITIO = { nombre: 'Primera', nota: 'Sitio de un hincha', icono: 'fotos/icono-192.png' };

const url = (ruta) => new URL(ruta, CONFIG.siteRoot).href;

// Encabezado, pie y portada con el club elegido (o el nombre del sitio, sin club).
export function pintarClub(club = clubActual()) {
  const nombre = club?.nombre ?? SITIO.nombre;
  const logo = url(club?.logo ?? SITIO.icono);
  for (const img of document.querySelectorAll('.marca-escudo, .sitio-footer-escudo, .portada-escudo')) {
    img.src = logo;
    // La portada lo nombra; en el encabezado y el pie el nombre está al lado.
    if (img.classList.contains('portada-escudo')) img.alt = club ? `Escudo de ${club.nombre}` : '';
  }
  for (const n of document.querySelectorAll('.marca-nombre, .sitio-footer-nombre')) n.textContent = nombre;
  const titulo = document.getElementById('portada-titulo');
  if (titulo) {
    titulo.replaceChildren(club
      ? club.nombre
      : el('span', {}, 'Primera', el('span', { class: 'portada-titulo-sub' }, 'Liga Profesional')));
  }
  const bajada = document.querySelector('.portada-bajada');
  if (bajada) {
    bajada.textContent = club
      ? `Tabla, partidos y goleadores de ${club.nombre} y de toda la Primera.`
      : 'Tabla, partidos y goleadores de toda la Primera. Elegí tu club para seguirlo de cerca.';
  }
  for (const b of document.querySelectorAll('[data-elegir-club] .club-boton-texto')) {
    b.textContent = club ? 'Cambiar club' : 'Elegí tu club';
  }
  plantelSoloDelTomba(club);
}

// El plantel sale de Promiedos y solo se cargó para Godoy Cruz: el link aparece solo con ese club.
export const PLANTEL = 'godoy-cruz';

function plantelSoloDelTomba(club) {
  for (const a of document.querySelectorAll('[data-plantel]')) a.closest('li')?.remove();
  if (club?.id !== PLANTEL) return;
  const href = url('html/jugadores.html');
  const actual = location.pathname.endsWith('/jugadores.html');
  const sumar = (ul, html) => {
    const antes = ul.querySelector('[data-elegir-club]')?.closest('li') ?? null;
    ul.insertBefore(el('li', html.li, el('a', { href, 'data-plantel': '', ...html.a, ...(actual ? { 'aria-current': 'page' } : {}) }, ...html.hijos)), antes);
  };
  const menu = document.querySelector('#menuPrincipal .navbar-nav');
  if (menu) sumar(menu, { li: { class: 'nav-item' }, a: { class: 'nav-link' }, hijos: ['Plantel'] });
  const inferior = document.querySelector('.nav-inferior ul');
  if (inferior) {
    sumar(inferior, { li: {}, a: {}, hijos: [el('i', { class: 'fa-solid fa-shirt', 'aria-hidden': 'true' }), el('span', {}, 'Plantel')] });
  }
}

// ---------------------------------------------------------------------------
// Selector
// ---------------------------------------------------------------------------

// Equipos de cada liga (su tabla de posiciones), Primera arriba y Primera Nacional abajo. Si una
// liga no se puede leer se muestra la otra; si no se puede leer ninguna, la lista de temas.
const equiposDe = (standings) => (standings?.tables ?? []).flatMap((t) => t.rows.map((r) => r.team));

async function equiposDisponibles() {
  const [primera, nacional] = await Promise.allSettled([loadJson('standings.json'), loadJson('nacional/standings.json')]);
  const grupos = agruparClubes(
    equiposDe(primera.value),
    equiposDe(nacional.value),
  );
  return grupos.length ? grupos : clubesDeLaLista();
}

let dialogo = null;

function elegir(club) {
  elegirClub(club);
  // Todo el sitio depende del club: se vuelve a cargar la página con el tema nuevo.
  location.reload();
}

async function armarDialogo() {
  const actual = clubActual();
  const grupos = await equiposDisponibles();
  const opcion = (t) => {
    const b = el('button', { type: 'button', class: 'club-opcion', 'aria-pressed': String(actual?.id === t.id) },
      t.logo ? el('img', { src: url(t.logo), alt: '', width: 40, height: 40, loading: 'lazy' }) : null,
      el('span', {}, t.name));
    b.addEventListener('click', () => elegir({ id: t.id, nombre: t.name, logo: t.logo ?? null }));
    return b;
  };
  const ninguno = el('button', { type: 'button', class: 'club-ninguno', 'aria-pressed': String(yaEligio() && !actual) }, 'Sin club: solo la liga');
  ninguno.addEventListener('click', () => elegir(null));
  const cerrar = el('button', { type: 'button', class: 'club-cerrar', 'aria-label': 'Cerrar' }, '×');

  const d = el('dialog', { class: 'club-dialogo', 'aria-labelledby': 'club-dialogo-titulo' },
    el('div', { class: 'club-dialogo-cabecera' },
      el('h2', { id: 'club-dialogo-titulo', class: 'club-dialogo-titulo' }, '¿De qué club sos?'),
      cerrar),
    el('p', { class: 'club-dialogo-bajada' },
      'El sitio toma los colores de tu club y te muestra sus partidos y goleadores, además de toda la Primera. Lo podés cambiar cuando quieras.'),
    grupos.map((g) => el('section', { class: 'club-grupo', 'aria-labelledby': `club-grupo-${g.clave}` },
      el('h3', { id: `club-grupo-${g.clave}`, class: 'club-grupo-titulo' }, g.nombre),
      el('div', { class: 'club-grilla' }, g.equipos.map(opcion)))),
    ninguno);
  // Cerrar sin elegir: la primera vez cuenta como "sin club", para no volver a preguntar en cada página.
  const alCerrar = () => { if (!yaEligio()) elegirClub(null); };
  cerrar.addEventListener('click', () => d.close());
  d.addEventListener('close', alCerrar);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  return d;
}

export async function abrirSelector() {
  dialogo ??= await armarDialogo();
  if (!dialogo.open) dialogo.showModal();
  dialogo.querySelector('[aria-pressed="true"]')?.focus();
}

// Quien ya tenía instalado el sitio del Tomba (service worker con caché "tomba-v…", o la marca
// que deja sw.js al borrarla) sigue con Godoy Cruz sin que se le pregunte.
async function veniaDelTomba() {
  try {
    return 'caches' in window && (await caches.keys()).some((k) => k.startsWith('tomba-') || k === 'vino-del-tomba');
  } catch {
    return false;
  }
}

// Se resuelve cuando ya se sabe el club (las páginas lo esperan antes de mostrar datos).
export const clubListo = (async () => {
  if (!yaEligio() && await veniaDelTomba()) {
    const c = CLUBES['godoy-cruz'];
    elegirClub({ id: 'godoy-cruz', nombre: c.nombre, logo: `fotos/escudos/${c.codigo}.png` });
  }
})();

async function iniciar() {
  await clubListo;
  if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  for (const b of document.querySelectorAll('[data-elegir-club]')) b.addEventListener('click', abrirSelector);
  pintarClub();
  if (!yaEligio()) abrirSelector();
}

iniciar();

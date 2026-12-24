// Lo común a todas las páginas: el club elegido en el encabezado, el pie y la portada, y el
// selector de club (botones con data-elegir-club). Se carga en cada página como módulo.
import { CONFIG } from '../home/config.js';
import { loadJson } from '../home/dataService.js';
import { el, escudoChico, escudoGrande, icono, imagenEscudo } from '../home/dom.js';
import { CLUBES } from './clubes.js';
import { olvidarLugares } from './lugar.js';
import { agruparClubes, clubActual, clubesDeLaLista, clubesDescendidos, elegirClub, filtrarClubes, textoResultados, yaEligio } from './club.js';

export const SITIO = { nombre: 'Primera', nota: 'Sitio de un hincha', icono: 'fotos/icono-192.png', escudo: 'fotos/afa.webp' };

const url = (ruta) => new URL(ruta, CONFIG.siteRoot).href;

// Encabezado, pie y portada con el club elegido (o el nombre del sitio, sin club).
export function pintarClub(club = clubActual()) {
  const nombre = club?.nombre ?? SITIO.nombre;
  const logo = url(club ? club.logo ?? SITIO.icono : SITIO.escudo);
  for (const img of document.querySelectorAll('.marca-escudo, .sitio-footer-escudo, .portada-escudo')) {
    // En el pie y la portada pasa los 150 px reales del escudo común (se veía pixelado): va el de
    // 500 px y, si ese no está, el común.
    const src = img.classList.contains('marca-escudo') ? logo : escudoGrande(logo);
    img.onerror = src === logo ? null : () => { img.onerror = null; img.src = logo; };
    img.src = src;
    // La portada lo nombra; en el encabezado y el pie el nombre está al lado.
    if (img.classList.contains('portada-escudo')) img.alt = club ? `Escudo de ${club.nombre}` : 'Escudo de la AFA';
  }
  for (const n of document.querySelectorAll('.marca-nombre, .sitio-footer-nombre')) n.textContent = nombre;
  // Con el espacio después de "Primera": en escritorio las dos partes van en la misma línea
  // y sin él se leía (y se veía) "PrimeraLiga Profesional".
  const titulo = document.getElementById('portada-titulo');
  if (titulo) {
    titulo.replaceChildren(club
      ? club.nombre
      : el('span', {}, 'Primera ', el('span', { class: 'portada-titulo-sub' }, 'Liga Profesional')));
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
  // Celular: en la barra de abajo, el escudo del club (o el de la AFA, si eligió seguir sin club)
  // en lugar del ícono.
  const botonClub = document.querySelector('.nav-inferior [data-elegir-club]');
  if (botonClub && (club ? club.logo : yaEligio())) {
    const img = el('img', { class: club ? 'nav-escudo' : 'nav-escudo escudo-afa', src: logo, alt: '', width: 34, height: 34 });
    img.addEventListener('error', () => img.replaceWith(icono('shield-halved')), { once: true });
    botonClub.querySelector('.icono, .nav-escudo')?.replaceWith(img);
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
    sumar(inferior, { li: {}, a: {}, hijos: [icono('shirt'), el('span', {}, 'Plantel')] });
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
  const dePrimera = equiposDe(primera.value);
  const deNacional = equiposDe(nacional.value);
  if (!dePrimera.length && !deNacional.length) return clubesDeLaLista();
  // Solo con las dos tablas se sabe quién falta.
  const faltan = dePrimera.length && deNacional.length ? clubesDescendidos() : [];
  return agruparClubes(dePrimera, [...deNacional, ...faltan]);
}

let dialogo = null;
let buscador = null;

function elegir(club) {
  elegirClub(club);
  olvidarLugares();
  // Todo el sitio depende del club: se vuelve a cargar la página con el tema nuevo.
  location.reload();
}

async function armarDialogo() {
  const actual = clubActual();
  const grupos = await equiposDisponibles();
  const opciones = new Map(); // id del equipo -> su botón
  const opcion = (t) => {
    const b = el('button', { type: 'button', class: 'club-opcion', 'aria-pressed': String(actual?.id === t.id) },
      t.logo ? imagenEscudo(url(t.logo), escudoChico(url(t.logo)), { alt: '', width: 40, height: 40, loading: 'lazy' }) : null,
      el('span', {}, t.name));
    b.addEventListener('click', () => elegir({ id: t.id, nombre: t.name, logo: t.logo ?? null }));
    opciones.set(t.id, b);
    return b;
  };
  const ninguno = el('button', { type: 'button', class: 'club-ninguno', 'aria-pressed': String(yaEligio() && !actual) },
    el('img', { class: 'escudo-afa', src: url(SITIO.escudo), alt: '', width: 40, height: 40 }),
    el('span', {}, 'Selección Argentina', el('span', { class: 'club-ninguno-nota' }, 'Sin club: toda la liga')));
  ninguno.addEventListener('click', () => elegir(null));
  const cerrar = el('button', { type: 'button', class: 'club-cerrar', 'aria-label': 'Cerrar' }, '×');
  const secciones = grupos.map((g) => el('section', { class: 'club-grupo', 'aria-labelledby': `club-grupo-${g.clave}` },
    el('h3', { id: `club-grupo-${g.clave}`, class: 'club-grupo-titulo' }, g.nombre),
    el('div', { class: 'club-grilla' }, g.equipos.map(opcion))));
  buscador = armarBuscador(grupos, opciones, secciones);

  const d = el('dialog', { class: 'club-dialogo', 'aria-labelledby': 'club-dialogo-titulo' },
    el('div', { class: 'club-dialogo-cabecera' },
      el('h2', { id: 'club-dialogo-titulo', class: 'club-dialogo-titulo' }, '¿De qué club sos?'),
      cerrar),
    el('p', { class: 'club-dialogo-bajada' },
      'El sitio toma los colores de tu club y te muestra sus partidos y goleadores, además de toda la Primera. Lo podés cambiar cuando quieras.'),
    buscador.nodo,
    ninguno,
    el('div', { id: 'club-lista' }, secciones));
  // Cerrar sin elegir: la primera vez cuenta como "sin club", para no volver a preguntar en cada página.
  const alCerrar = () => { if (!yaEligio()) elegirClub(null); };
  cerrar.addEventListener('click', () => d.close());
  d.addEventListener('close', alCerrar);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  return d;
}

// Campo de búsqueda arriba de la grilla: filtra mientras se escribe (las funciones puras están en
// club.js), Enter elige el primer club que queda, flecha abajo pasa a la grilla y Escape borra la
// búsqueda antes de cerrar. El total de resultados se avisa en una región aria-live.
function armarBuscador(grupos, opciones, secciones) {
  const campo = el('input', {
    type: 'search',
    id: 'club-buscar',
    class: 'club-buscar-campo',
    placeholder: 'Por ejemplo: Güemes, Boca, River',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
    'aria-controls': 'club-lista',
    'aria-describedby': 'club-buscar-estado',
  });
  const estado = el('p', { id: 'club-buscar-estado', class: 'club-buscar-estado', role: 'status', 'aria-live': 'polite' });
  let visibles = grupos.flatMap((g) => g.equipos);
  let aviso = null;

  const filtrar = () => {
    const quedan = filtrarClubes(grupos, campo.value);
    visibles = quedan.flatMap((g) => g.equipos);
    const ids = new Set(visibles.map((t) => t.id));
    for (const [id, b] of opciones) b.hidden = !ids.has(id);
    const conEquipos = new Set(quedan.map((g) => g.clave));
    grupos.forEach((g, i) => { secciones[i].hidden = !conEquipos.has(g.clave); });
    // El aviso espera a que se deje de escribir, para no leer un número por cada letra.
    clearTimeout(aviso);
    const texto = textoResultados(visibles.length, campo.value);
    aviso = setTimeout(() => { estado.textContent = texto; }, texto && visibles.length ? 400 : 0);
  };

  campo.addEventListener('input', filtrar);
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (visibles.length) opciones.get(visibles[0].id)?.click();
    } else if (e.key === 'ArrowDown' && visibles.length) {
      e.preventDefault();
      opciones.get(visibles[0].id)?.focus();
    } else if (e.key === 'Escape' && campo.value) {
      // Primero borra; con el campo vacío, Escape cierra el diálogo como siempre.
      e.preventDefault();
      e.stopPropagation();
      campo.value = '';
      filtrar();
    }
  });

  const nodo = el('div', { class: 'club-buscar', role: 'search' },
    el('label', { for: 'club-buscar', class: 'club-buscar-etiqueta' }, 'Buscá tu club'),
    campo,
    estado);
  const limpiar = () => { campo.value = ''; filtrar(); estado.textContent = ''; clearTimeout(aviso); };
  return { nodo, campo, limpiar };
}

export async function abrirSelector() {
  dialogo ??= await armarDialogo();
  buscador.limpiar();
  if (!dialogo.open) dialogo.showModal();
  // Con un club elegido, el foco va a ese club. Si no, al buscador, salvo en pantallas táctiles,
  // donde abriría el teclado encima de la grilla antes de que se vea.
  const elegido = dialogo.querySelector('[aria-pressed="true"]');
  if (elegido) elegido.focus();
  else if (matchMedia('(pointer: fine)').matches) buscador.campo.focus();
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

// <body data-espera-contenido>: la página avisa con contenidoDibujado() cuando ya dibujó lo
// principal (Partidos), y recién ahí se abre solo el selector de la primera visita. Así sus
// escudos (unos 60) no se bajan antes que los partidos en un celular con red lenta. Si la página
// no avisa en 4 segundos, se abre igual.
let avisarDibujado;
const dibujado = new Promise((r) => { avisarDibujado = r; });
// Espera a que el navegador pinte lo que se acaba de agregar.
export function contenidoDibujado() {
  requestAnimationFrame(() => setTimeout(avisarDibujado, 0));
}

async function iniciar() {
  await clubListo;
  if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  for (const b of document.querySelectorAll('[data-elegir-club]')) b.addEventListener('click', abrirSelector);
  pintarClub();
  // <body data-sin-selector>: la página no lo abre sola (el prode: quien llega con una invitación
  // va directo a sumarse; el club se elige igual desde el menú).
  if (yaEligio() || 'sinSelector' in document.body.dataset) return;
  if ('esperaContenido' in document.body.dataset) await Promise.race([dibujado, new Promise((r) => setTimeout(r, 4000))]);
  abrirSelector();
}

iniciar();

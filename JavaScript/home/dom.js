import { CONFIG } from './config.js';

// Crea un elemento. Los textos siempre van por textContent: nunca innerHTML con datos.
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// Ícono del sprite fotos/iconos.svg (Font Awesome Free): icono('house'). Decorativo: el texto
// va al lado. `clase` suma clases (por ejemplo 'me-1').
const SVG = 'http://www.w3.org/2000/svg';
export function icono(nombre, clase = '') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', `icono${clase ? ` ${clase}` : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `${CONFIG.siteRoot}fotos/iconos.svg#i-${nombre}`);
  svg.append(use);
  return svg;
}

// true si el equipo es el club elegido (JavaScript/lib/club.js).
export { esClub } from '../lib/club.js';

// Dirección del escudo en 500 px (fotos/escudos/grandes/) a partir de la del de 150 px. Las que no
// son de fotos/escudos/ (ESPN, ícono del sitio) quedan igual.
export const escudoGrande = (href) => href.replace(/(\/fotos\/escudos\/)([^/]+\.png)$/, '$1grandes/$2');

// Los escudos de ESPN vienen en 500 px (de 15 a 100 KB cada uno) y acá se muestran a 20 o 40 px:
// se piden achicados al servicio de imágenes de ESPN ("combiner"). Con 80 px se ven nítidos en
// pantallas de alta densidad. Las demás direcciones quedan igual.
export function escudoChico(href, px = 80) {
  let u;
  try {
    u = new URL(href);
  } catch {
    return href;
  }
  if (u.hostname !== 'a.espncdn.com' || !/^\/i\/teamlogos\/[\w/.-]+\.png$/.test(u.pathname)) return href;
  return `https://a.espncdn.com/combiner/i?img=${u.pathname}&w=${px}&h=${px}`;
}

// Los escudos se piden recién después de que el navegador pinta lo que se acaba de agregar: así
// los textos (la lista de partidos, la tabla) salen primero y no esperan a decenas de imágenes.
// El lugar ya está reservado (width y height), así que no salta nada al llegar.
let pendientes = null;
function pedirDespuesDePintar(img, src) {
  if (typeof requestAnimationFrame !== 'function') {
    img.src = src;
    return;
  }
  if (!pendientes) {
    pendientes = [];
    requestAnimationFrame(() => setTimeout(() => {
      const lista = pendientes;
      pendientes = null;
      for (const [i, s] of lista) i.src = s;
    }, 0));
  }
  pendientes.push([img, src]);
}

// <img> de un escudo que, si la versión pedida (achicada o grande) no carga, prueba con la
// original, y si tampoco, se quita sin dejar el ícono de imagen rota.
export function imagenEscudo(original, pedido, attrs) {
  const img = el('img', attrs);
  const quitar = () => img.addEventListener('error', () => img.remove(), { once: true });
  if (pedido === original) quitar();
  else {
    img.addEventListener('error', () => {
      quitar();
      img.src = original;
    }, { once: true });
  }
  pedirDespuesDePintar(img, pedido);
  return img;
}

// Escudo chico junto al nombre. Decorativo (alt vacío): el nombre ya está al lado.
// `grande`: para mostrarlo a más de 72 px, el de 500 px (fotos/escudos/grandes/); si no está, el de siempre.
export function escudo(team, { grande = false } = {}) {
  if (!team?.logo) return null;
  let src;
  try {
    src = new URL(team.logo, CONFIG.siteRoot);
  } catch {
    return null;
  }
  if (src.protocol !== 'https:' && src.origin !== location.origin) return null;
  const original = src.href;
  const pedido = grande ? escudoGrande(original) : escudoChico(original);
  return imagenEscudo(original, pedido, { class: 'escudo', alt: '', width: 20, height: 20, loading: 'lazy', decoding: 'async' });
}

export function message(text, kind = 'info') {
  return el('p', { class: `datos-mensaje datos-mensaje--${kind}`, role: kind === 'error' ? 'alert' : null }, text);
}

const dateFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone,
});
const dayFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: CONFIG.timeZone,
});

export const formatDateTime = (iso) => dateFmt.format(new Date(iso));
export const formatDay = (iso) => dayFmt.format(new Date(iso.length === 10 ? `${iso}T12:00:00-03:00` : iso));

export function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'hace 1 día' : `hace ${d} días`;
}

// "Ver tabla completa" / "Ver menos": abre y cierra el contenedor `.recortada` más cercano.
// Solo se ve en el celular (en pantallas grandes la tabla ya está entera).
let recortadas = 0;
export function botonVerMas(texto) {
  const b = el('button', { type: 'button', class: 'tabla-mas', 'aria-expanded': 'false' }, texto);
  // aria-controls se completa cuando el botón ya está dentro de su .recortada.
  queueMicrotask(() => {
    const caja = b.closest('.recortada');
    if (!caja) return;
    caja.id ||= `recortada-${++recortadas}`;
    b.setAttribute('aria-controls', caja.id);
  });
  b.addEventListener('click', () => {
    const caja = b.closest('.recortada');
    const abierta = caja.classList.toggle('abierta');
    b.setAttribute('aria-expanded', String(abierta));
    b.textContent = abierta ? 'Ver menos' : texto;
    if (!abierta) caja.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  return b;
}

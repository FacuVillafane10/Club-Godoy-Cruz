// "Un día como hoy" en la portada; si hoy no hay, la próxima fecha para recordar.
import { CONFIG } from './config.js';
import { el } from './dom.js';
import { efemeride } from '../lib/efemerides.js';

const fechaFmt = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const diaMes = (iso) => fechaFmt.format(new Date(`${iso}T12:00:00Z`));
const anios = (n) => (n === 1 ? 'hace 1 año' : `hace ${n} años`);

export function renderEfemeride(container, ahora = new Date()) {
  const r = efemeride(ahora);
  container.replaceChildren();

  if (r.hoy) {
    container.append(
      el('h2', { id: 'efemeride-titulo', class: 'efemeride-titulo' }, 'Un día como hoy'),
      r.hoy.map((e) => el('div', { class: 'efemeride-item' },
        el('p', { class: 'efemeride-anio' }, e.fecha.slice(0, 4)),
        el('div', {},
          el('p', { class: 'efemeride-texto' }, e.texto),
          el('p', { class: 'efemeride-meta' }, `${diaMes(e.fecha)} de ${e.fecha.slice(0, 4)}, ${anios(e.anios)}.`)))),
      el('p', { class: 'efemeride-mas' }, el('a', { href: './html/historia.html' }, 'Más historia del Tomba')));
  } else {
    const e = r.proxima;
    container.append(
      el('h2', { id: 'efemeride-titulo', class: 'efemeride-titulo' }, 'Para recordar'),
      el('div', { class: 'efemeride-item' },
        el('p', { class: 'efemeride-anio' }, e.fecha.slice(0, 4)),
        el('div', {},
          el('p', { class: 'efemeride-texto' }, e.texto),
          el('p', { class: 'efemeride-meta' },
            `El ${diaMes(e.fecha)} se cumplen ${e.anios === 1 ? '1 año' : `${e.anios} años`}`,
            r.dias === 1 ? ' (mañana).' : ` (faltan ${r.dias} días).`))),
      el('p', { class: 'efemeride-mas' }, el('a', { href: './html/historia.html' }, 'Más historia del Tomba')));
  }
  container.hidden = false;
}

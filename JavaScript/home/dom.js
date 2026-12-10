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

let teamId = CONFIG.teamId;
// El id de Godoy Cruz depende del proveedor de datos: se toma de meta.json al iniciar.
export function setTeamId(id) {
  if (id) teamId = String(id);
}
export const isTomba = (team) => team?.id === teamId;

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

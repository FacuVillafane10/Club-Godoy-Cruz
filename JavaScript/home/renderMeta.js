import { el, formatDay, timeAgo } from './dom.js';

export function renderMeta(container, meta, { aviso = true } = {}) {
  container.replaceChildren();
  if (!meta) return;

  const title = [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' · ');
  container.append(el('p', { class: 'datos-torneo' }, title));

  if (aviso && (meta.status === 'ejemplo' || meta.notice)) {
    container.append(el('p', { class: 'datos-aviso', role: 'note' },
      el('i', { class: 'fa-solid fa-circle-info', 'aria-hidden': 'true' }), ' ', meta.notice ?? 'Datos de ejemplo.'));
  }

  const upd = el('time', { datetime: meta.updatedAt, title: new Date(meta.updatedAt).toLocaleString('es-AR') },
    timeAgo(meta.updatedAt));
  container.append(el('p', { class: 'datos-actualizado' }, 'Actualizado ', upd));

  if (meta.status === 'pretemporada' && meta.startsAt) {
    container.append(el('p', { class: 'datos-pretemporada' }, `El torneo comienza el ${formatDay(meta.startsAt)}.`));
  }
}

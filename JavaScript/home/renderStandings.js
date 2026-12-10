import { el, isTomba, message } from './dom.js';

const COLS = [
  ['played', 'PJ', 'Partidos jugados', true],
  ['won', 'G', 'Ganados', false],
  ['drawn', 'E', 'Empatados', false],
  ['lost', 'P', 'Perdidos', false],
  ['goalsFor', 'GF', 'Goles a favor', false],
  ['goalsAgainst', 'GC', 'Goles en contra', false],
  ['goalDiff', 'DIF', 'Diferencia de gol', true],
  ['points', 'PTS', 'Puntos', true],
];

const zoneFor = (table, pos) => (table.zones ?? []).find((z) => pos >= z.from && pos <= z.to);

function renderTable(table) {
  const head = el('tr', {},
    el('th', { scope: 'col' }, el('abbr', { title: 'Posición' }, '#')),
    el('th', { scope: 'col' }, 'Equipo'),
    COLS.map(([, abbr, title, always]) =>
      el('th', { scope: 'col', class: `text-center${always ? '' : ' d-none d-md-table-cell'}` },
        el('abbr', { title }, abbr))));

  const body = table.rows.map((r) => {
    const zone = zoneFor(table, r.position);
    const tomba = isTomba(r.team);
    return el('tr', { class: [tomba ? 'es-tomba' : '', zone ? `zona--${zone.type}` : ''].join(' ').trim() || null,
      'aria-current': tomba ? 'true' : null },
    el('td', { class: 'tabla-pos' }, r.position),
    el('th', { scope: 'row', class: 'tabla-equipo' },
      el('span', { class: 'd-none d-sm-inline' }, r.team.name),
      el('abbr', { class: 'd-sm-none', title: r.team.name }, r.team.shortName ?? r.team.name)),
    COLS.map(([key, , , always]) => {
      const v = key === 'goalDiff' && r[key] > 0 ? `+${r[key]}` : r[key];
      return el('td', { class: `text-center${always ? '' : ' d-none d-md-table-cell'}${key === 'points' ? ' fw-bold' : ''}` }, v);
    }));
  });

  const legend = (table.zones ?? []).map((z) =>
    el('li', { class: `zona--${z.type}` }, `${z.from === z.to ? `${z.from}°` : `${z.from}° a ${z.to}°`}: ${z.label}`));

  return el('div', { class: 'tabla-posiciones' },
    el('div', { class: 'table-responsive' },
      el('table', { class: 'table table-sm table-hover align-middle mb-2' },
        el('caption', { class: 'visually-hidden' }, `Tabla de posiciones: ${table.name}`),
        el('thead', {}, head),
        el('tbody', {}, body))),
    legend.length ? el('ul', { class: 'tabla-leyenda' }, legend) : null);
}

export function renderStandings(container, standings) {
  container.replaceChildren();
  const tables = standings?.tables ?? [];
  if (!standings) {
    container.append(message('No se pudo cargar la tabla de posiciones.', 'error'));
    return;
  }
  if (!tables.length) {
    container.append(message('La tabla se publica cuando empieza el torneo.'));
    return;
  }

  const panel = el('div', {});
  const show = (i) => {
    panel.replaceChildren(renderTable(tables[i]));
    tabs?.querySelectorAll('button').forEach((b, j) => {
      b.classList.toggle('active', i === j);
      b.setAttribute('aria-pressed', String(i === j));
    });
  };

  // Con una sola tabla no se muestran pestañas; con varias (zona, anual, promedios) sí.
  const tabs = tables.length > 1
    ? el('div', { class: 'nav nav-pills mb-3', role: 'group', 'aria-label': 'Elegir tabla' },
      tables.map((t, i) => {
        const b = el('button', { type: 'button', class: 'nav-link' }, t.name);
        b.addEventListener('click', () => show(i));
        return b;
      }))
    : el('h3', { class: 'datos-subtitulo' }, tables[0].name);

  container.append(tabs, panel);
  show(Math.max(0, tables.findIndex((t) => t.rows.some((r) => isTomba(r.team)))));
}

import { botonVerMas, el, escudo, esClub, message } from './dom.js';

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

// Franja de una fila. Un equipo que todavía no jugó no está en descenso: antes de la primera fecha
// los últimos lugares son solo el orden alfabético (o, en los promedios, los recién ascendidos).
export function zoneFor(table, row) {
  const zona = (table.zones ?? []).find((z) => row.position >= z.from && row.position <= z.to);
  return zona?.type === 'descenso' && !row.played ? undefined : zona;
}

// Última posición del bloque de zonas que arranca en el 1° sin huecos (1°, 2° a 8°… → 8).
// Sin zona en el 1°, se cortan los primeros 8.
export function corteDe(table) {
  const zonas = [...(table.zones ?? [])].sort((a, b) => a.from - b.from);
  let corte = 0;
  for (const z of zonas) {
    if (z.from > corte + 1) break;
    corte = Math.max(corte, z.to);
  }
  return corte || 8;
}

// Promedios: columnas propias (promedio, puntos, PJ y una columna por temporada).
function averagesRows(table) {
  const seasons = table.seasons ?? [];
  const head = el('tr', {},
    el('th', { scope: 'col' }, el('abbr', { title: 'Posición' }, '#')),
    el('th', { scope: 'col' }, 'Equipo'),
    el('th', { scope: 'col', class: 'text-center' }, el('abbr', { title: 'Promedio' }, 'PROM')),
    el('th', { scope: 'col', class: 'text-center d-none d-sm-table-cell' }, el('abbr', { title: 'Puntos' }, 'PTS')),
    el('th', { scope: 'col', class: 'text-center d-none d-sm-table-cell' }, el('abbr', { title: 'Partidos jugados' }, 'PJ')),
    seasons.map((y) => el('th', { scope: 'col', class: 'text-center d-none d-md-table-cell' },
      el('abbr', { title: `Puntos ${y}` }, String(y)))));
  const body = table.rows.map((r) => {
    const zone = zoneFor(table, r);
    const propio = esClub(r.team);
    return el('tr', { class: [propio ? 'es-club' : '', zone ? `zona--${zone.type}` : ''].join(' ').trim() || null,
      'aria-current': propio ? 'true' : null },
    el('td', { class: 'tabla-pos' }, r.position),
    teamHeader(r.team),
    el('td', { class: 'text-center fw-bold' }, r.average.toFixed(3)),
    el('td', { class: 'text-center d-none d-sm-table-cell' }, r.points),
    el('td', { class: 'text-center d-none d-sm-table-cell' }, r.played),
    r.seasonPoints.map((p) => el('td', { class: 'text-center d-none d-md-table-cell' }, p)));
  });
  return { head, body };
}

const teamHeader = (team) => el('th', { scope: 'row', class: 'tabla-equipo' },
  escudo(team),
  el('span', { class: 'd-none d-sm-inline' }, team.name),
  el('abbr', { class: 'd-sm-none', title: team.name }, team.shortName ?? team.name));

function renderTable(table) {
  const { head, body } = table.type === 'promedios' ? averagesRows(table) : standardRows(table);
  return wrapTable(table, head, body);
}

// En el celular se ven como mucho las primeras 8 (y el club elegido): el resto, con el botón. Una
// tabla corta (los grupos de 4 de una copa) se ve entera.
export const visibles = (table) => (table.rows.length <= 8 ? table.rows.length : Math.min(corteDe(table), 8));

function standardRows(table) {
  const corte = visibles(table);
  const head = el('tr', {},
    el('th', { scope: 'col' }, el('abbr', { title: 'Posición' }, '#')),
    el('th', { scope: 'col' }, 'Equipo'),
    COLS.map(([, abbr, title, always]) =>
      el('th', { scope: 'col', class: `text-center${always ? '' : ' d-none d-md-table-cell'}` },
        el('abbr', { title }, abbr))));

  const body = table.rows.map((r) => {
    const zone = zoneFor(table, r);
    const propio = esClub(r.team);
    // En el celular se muestran los primeros (y el club elegido); el resto con "Ver tabla completa".
    const extra = !propio && r.position > corte;
    return el('tr', { class: [propio ? 'es-club' : '', zone ? `zona--${zone.type}` : '', extra ? 'fila-extra' : ''].join(' ').trim() || null,
      'aria-current': propio ? 'true' : null },
    el('td', { class: 'tabla-pos' }, r.position),
    teamHeader(r.team),
    COLS.map(([key, , , always]) => {
      const v = key === 'goalDiff' && r[key] > 0 ? `+${r[key]}` : r[key];
      return el('td', { class: `text-center${always ? '' : ' d-none d-md-table-cell'}${key === 'points' ? ' fw-bold' : ''}` }, v);
    }));
  });
  return { head, body };
}

function wrapTable(table, head, body) {
  const legend = (table.zones ?? []).map((z) =>
    el('li', { class: `zona--${z.type}` }, `${z.from === z.to ? `${z.from}°` : `${z.from}° a ${z.to}°`}: ${z.label}`));

  const enDescenso = (table.zones ?? []).filter((z) => z.type === 'descenso').flatMap((z) => table.rows.slice(z.from - 1, z.to));
  if (enDescenso.some((r) => !r.played)) {
    legend.push(el('li', { class: 'tabla-nota' }, 'El descenso se marca cuando el equipo ya jugó.'));
  }

  const recortada = table.type !== 'promedios' && table.rows.some((r) => !esClub(r.team) && r.position > visibles(table));
  return el('div', { class: `tabla-posiciones${recortada ? ' recortada' : ''}` },
    el('div', { class: 'table-responsive' },
      el('table', { class: 'table table-sm table-hover align-middle mb-2' },
        el('caption', { class: 'visually-hidden' }, `Tabla de posiciones: ${table.name}`),
        el('thead', {}, head),
        el('tbody', {}, body))),
    legend.length ? el('ul', { class: 'tabla-leyenda' }, legend) : null,
    recortada ? botonVerMas('Ver tabla completa') : null);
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
    : el('h4', { class: 'datos-subtitulo' }, tables[0].name);

  container.append(tabs, panel);
  show(Math.max(0, tables.findIndex((t) => t.rows.some((r) => esClub(r.team)))));
}

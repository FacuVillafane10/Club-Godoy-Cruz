// Temporadas anteriores (html/temporadas.html): campeones, tablas, llaves, goleadores y el año del club.
// ?liga=nacional&anio=2025 abre una en particular. Los datos los lee ../lib/temporadas.js.
import { loadJson } from '../home/dataService.js';
import { el, escudo, esClub, message } from '../home/dom.js';
import { renderStandings } from '../home/renderStandings.js';
import { abrirFicha } from '../lib/abrir-ficha.js';
import { partidoPedido, sinPartido } from '../lib/link-ficha.js';
import { resumenCampania, resultadoDe } from '../lib/campania.js';
import { clubActual } from '../lib/club.js';
import { clubListo } from '../lib/sitio.js';
import { abrirTemporada, clubEnTemporada, elegirTemporada, llavesDe } from '../lib/temporadas.js';

const $ = (id) => document.getElementById(id);
const LIGA = { primera: 'Primera', nacional: 'Primera Nacional' };
const RESULTADO = { g: 'Ganado', e: 'Empatado', p: 'Perdido' };
const CORTO = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'America/Argentina/Mendoza' });

let indice = [];
let actual = null; // la temporada elegida, de index.json
const bajadas = new Map();

const equipo = (t) => el('span', { class: `temporadas-equipo${esClub(t) ? ' es-club' : ''}` }, escudo(t), el('span', {}, t.name));

// Un partido: la fila entera abre la ficha.
function partido(m, t, { ronda = false } = {}) {
  const res = clubActual() ? resultadoDe(m, esClub) : null;
  const marcador = m.score ? `${m.score.home} - ${m.score.away}` : 'Sin datos';
  const b = el('button', { type: 'button', class: `temporadas-partido${res && ronda ? ` temporadas-partido--${res}` : ''}` },
    el('span', { class: 'temporadas-info' }, [CORTO.format(new Date(m.date)), ronda ? m.round : null].filter(Boolean).join(' · ')),
    el('span', { class: 'temporadas-cruce' }, equipo(m.home), el('strong', { class: 'temporadas-marcador' }, marcador), equipo(m.away)),
    m.detail ? el('span', { class: 'temporadas-info' }, m.detail) : null,
    res && ronda ? el('span', { class: 'visually-hidden' }, RESULTADO[res]) : null);
  b.addEventListener('click', () => {
    // El link de la ficha lleva la temporada: si entró sin ?liga=&anio=, se suman ahora.
    guardarEnDireccion(actual);
    abrirFicha(m, metaFicha(t, m));
  });
  return el('li', {}, b);
}

const metaFicha = (t, m) => ({
  source: 'espn', competition: { id: `espn-${t.torneos[m.torneo].espn}`, name: `${t.nombre} ${t.anio}` },
});

const lista = (partidos, t, opciones) => el('ul', { class: 'temporadas-partidos' }, partidos.map((m) => partido(m, t, opciones)));

function pintarResumen(t) {
  const equipos = (nombre, l) => (l.length ? el('p', { class: 'temporadas-movimiento' }, el('strong', {}, `${nombre}: `), l.map((x) => x.name).join(', ')) : null);
  $('temporada-resumen').replaceChildren(
    el('ul', { class: 'temporadas-campeones' }, t.torneos.map((x) => el('li', { class: esClub(x.campeon) ? 'es-club' : null },
      escudo(x.campeon, { grande: true }),
      el('div', {},
        el('span', { class: 'temporadas-info' }, t.torneos.length > 1 ? `Campeón del ${x.nombre}`.replace('del Copa', 'de la Copa').replace('del Liga', 'de la Liga') : 'Campeón'),
        el('strong', { class: 'temporadas-campeon' }, x.campeon.name),
        el('span', { class: 'temporadas-info' }, `Segundo: ${x.subcampeon.name}`))))),
    ...[equipos('Ascendieron', t.ascensos), equipos('Descendieron', t.descensos)].filter(Boolean),
    ...(t.descensos.length ? [] : [el('p', { class: 'temporadas-movimiento' }, 'Ese año no hubo descensos.')]));
}

function pintarClub(t) {
  const club = clubActual();
  const caja = $('temporada-club');
  const tarjeta = caja.closest('article');
  tarjeta.hidden = !club;
  if (!club) return;
  $('club-titulo').textContent = `${club.nombre} en ${t.anio}`;
  const c = clubEnTemporada(t, club.id);
  if (!c) {
    const otra = indice.find((x) => x.anio === t.anio && x.clubes.includes(club.id));
    if (!otra) {
      caja.replaceChildren(el('p', {}, `${club.nombre} no jugó en Primera ni en la Primera Nacional ese año.`));
      return;
    }
    const b = el('button', { type: 'button', class: 'prode-boton' }, `Ver la ${LIGA[otra.liga]} ${otra.anio}`);
    b.addEventListener('click', () => { elegir(otra); $('club-titulo').focus(); });
    caja.replaceChildren(el('p', {}, `Ese año jugó en la ${LIGA[otra.liga]}.`), b);
    return;
  }
  const { total } = resumenCampania(c.partidos, esClub);
  const puesto = (p, pts) => `${p}° con ${pts} ${pts === 1 ? 'punto' : 'puntos'}`;
  caja.replaceChildren(
    c.ascendio ? el('p', { class: 'temporadas-logro' }, 'Ascendió a Primera') : '',
    c.descendio ? el('p', { class: 'temporadas-logro' }, 'Descendió') : '',
    el('ul', { class: 'temporadas-club' },
      c.torneos.map((x) => el('li', {},
        el('strong', {}, x.nombre),
        el('span', {}, `${puesto(x.posicion, x.puntos)}${x.tabla ? ` en la ${x.tabla}` : ''}`),
        x.llegada ? el('span', {}, /ampeón/.test(x.llegada) ? x.llegada : `Llegó a: ${x.llegada}`) : null)),
      c.anual ? el('li', {}, el('strong', {}, 'Tabla anual'), el('span', {}, puesto(c.anual.posicion, c.anual.puntos))) : null,
      el('li', {}, el('strong', {}, 'Todos los partidos'),
        el('span', {}, `${total.pj} jugados: ${total.g} ganados, ${total.e} empatados y ${total.p} perdidos`),
        el('span', {}, `${total.gf} goles a favor y ${total.gc} en contra`))),
    el('details', { class: 'temporadas-detalle' }, el('summary', {}, `Ver los ${c.partidos.length} partidos`), lista(c.partidos, t, { ronda: true })));
}

function pintarTablas(t) {
  const caja = $('temporada-tablas');
  const varios = t.torneos.length > 1;
  const tables = [
    ...t.torneos.flatMap((x) => x.tablas.map((z) => ({ ...z, name: !varios ? z.name : x.tablas.length > 1 ? `${x.nombre}, ${z.name}` : x.nombre }))),
    ...(t.anual ? [t.anual] : []),
  ];
  renderStandings(caja, { tables });
  caja.querySelector('h4')?.replaceWith(el('h3', { class: 'datos-subtitulo' }, tables[0].name));
}

function pintarLlaves(t) {
  const secciones = t.torneos.map((x, i) => ({ x, llaves: llavesDe(t, i) })).filter((s) => s.llaves.length);
  $('temporada-llaves').closest('article').hidden = !secciones.length;
  $('temporada-llaves').replaceChildren(...secciones.map(({ x, llaves }, i) => el('details', { class: 'temporadas-detalle', open: secciones.length === 1 || i === secciones.length - 1 },
    el('summary', {}, x.nombre),
    [...llaves].reverse().map((l) => el('section', {}, el('h3', { class: 'datos-subtitulo' }, l.ronda), lista(l.partidos, t))))));
}

function pintarGoleadores(t) {
  $('temporada-goleadores').replaceChildren(...t.torneos.filter((x) => x.goleadores.length).map((x) => el('section', {},
    t.torneos.length > 1 ? el('h3', { class: 'datos-subtitulo' }, x.nombre) : null,
    el('ol', { class: 'temporadas-goleadores' }, x.goleadores.map((g) => el('li', { class: g.equipo && esClub(g.equipo) ? 'es-club' : null },
      g.equipo ? escudo(g.equipo) : null,
      el('span', {}, g.nombre, g.equipo ? el('span', { class: 'temporadas-info' }, ` ${g.equipo.name}`) : null),
      el('strong', { 'aria-label': `${g.goles} goles` }, g.goles)))))));
}

async function mostrar(resumen) {
  const nombre = `${resumen.liga}-${resumen.anio}`;
  const seccion = document.querySelector('.temporadas');
  seccion.setAttribute('aria-busy', 'true');
  try {
    if (!bajadas.has(nombre)) bajadas.set(nombre, abrirTemporada(await loadJson(`archivo/${nombre}.json`)));
  } catch {
    if (actual === resumen) {
      $('temporada-error').replaceChildren(message('No se pudo cargar esa temporada. Probá de nuevo en un rato.', 'error'));
      $('temporada-contenido').hidden = true;
      seccion.setAttribute('aria-busy', 'false');
    }
    return;
  }
  if (actual !== resumen) return null; // mientras bajaba se eligió otra
  const t = bajadas.get(nombre);
  $('temporada-error').replaceChildren();
  $('temporada-contenido').hidden = false;
  $('resumen-titulo').textContent = `${LIGA[t.liga]} ${t.anio}`;
  document.title = `${LIGA[t.liga]} ${t.anio}: campeones, tablas y resultados · Primera`;
  for (const pintar of [pintarResumen, pintarClub, pintarTablas, pintarLlaves, pintarGoleadores]) pintar(t);
  seccion.setAttribute('aria-busy', 'false');
  return t;
}

function grupo(etiqueta, opciones) {
  return el('div', { class: 'nav nav-pills mb-3', role: 'group', 'aria-label': etiqueta }, opciones.map(({ texto, activa, alElegir }) => {
    const b = el('button', { type: 'button', class: `nav-link${activa ? ' active' : ''}`, 'aria-pressed': String(activa) }, texto);
    b.addEventListener('click', alElegir);
    return b;
  }));
}

function pintarSelector() {
  const caja = $('temporadas-selector');
  const foco = caja.contains(document.activeElement) ? document.activeElement.textContent : null;
  const de = (liga) => indice.filter((t) => t.liga === liga);
  const ligas = Object.keys(LIGA).filter((l) => de(l).length);
  caja.replaceChildren(
    grupo('Elegir liga', ligas.map((l) => ({
      texto: LIGA[l], activa: l === actual.liga, alElegir: () => elegir(de(l).find((t) => t.anio === actual.anio) ?? de(l)[0]),
    }))),
    grupo('Elegir año', de(actual.liga).map((t) => ({ texto: String(t.anio), activa: t === actual, alElegir: () => elegir(t) }))));
  if (foco) [...caja.querySelectorAll('button')].find((b) => b.textContent === foco)?.focus();
}

function guardarEnDireccion(resumen) {
  const url = new URL(location.href);
  url.searchParams.set('liga', resumen.liga);
  url.searchParams.set('anio', resumen.anio);
  history.replaceState(history.state, '', url);
}

function elegir(resumen, { guardar = true } = {}) {
  actual = resumen;
  if (guardar) guardarEnDireccion(resumen);
  pintarSelector();
  return mostrar(resumen);
}

// Todos los campeones, con lo que ya trae el índice.
function pintarCampeones() {
  $('todos-campeones').replaceChildren(...Object.entries(LIGA).map(([liga, nombre]) => el('section', {},
    el('h3', { class: 'datos-subtitulo' }, nombre),
    el('ul', { class: 'temporadas-historial' }, indice.filter((t) => t.liga === liga).flatMap((t) => t.campeones.slice().reverse().map((c) => el('li', {},
      el('span', { class: 'temporadas-info' }, t.campeones.length > 1 ? `${t.anio} · ${c.torneo}` : String(t.anio)), equipo(c.equipo))))))));
}

async function init() {
  const [datos] = await Promise.all([loadJson('archivo/index.json').catch(() => null), clubListo]);
  indice = datos?.temporadas ?? [];
  const pedida = new URLSearchParams(location.search);
  const inicial = elegirTemporada(indice, { liga: LIGA[pedida.get('liga')] ? pedida.get('liga') : null, anio: pedida.get('anio'), club: clubActual()?.id });
  if (!inicial) {
    $('temporada-error').replaceChildren(message('No se pudieron cargar las temporadas. Probá de nuevo en un rato.', 'error'));
    document.querySelector('.temporadas').setAttribute('aria-busy', 'false');
    return;
  }
  pintarCampeones();
  const t = await elegir(inicial, { guardar: false });
  // Link de una ficha (?partido=…, con la liga y el año): se abre sobre la temporada.
  const pedido = partidoPedido(location.href);
  if (!pedido) return;
  const m = t?.partidos.find((x) => String(x.id) === pedido);
  if (m) abrirFicha(m, metaFicha(t, m), { desdeDireccion: true });
  else history.replaceState(history.state, '', sinPartido(location.href));
}

init();

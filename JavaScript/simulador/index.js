// Simulador (html/simulador.html): se elige quién gana cada partido que falta y se ven las tablas y
// qué necesita el club. Los cálculos están en ../lib/simulador.js. Lo elegido queda en el navegador.
import { CONFIG } from '../home/config.js';
import { loadJson } from '../home/dataService.js';
import { el, escudo, esClub, message } from '../home/dom.js';
import { renderStandings } from '../home/renderStandings.js';
import { clubActual, estaEnTabla } from '../lib/club.js';
import { abrirSelector, clubListo } from '../lib/sitio.js';
import { FECHAS, claveDe, elegidosVigentes, partidosPendientes, queNecesita, simular } from '../lib/simulador.js';

const $ = (id) => document.getElementById(id);
const LIGAS = CONFIG.ligas.filter((l) => FECHAS[l.clave]);
const DEL_CLUB = 'club';

// Lo guardado vale solo para el mismo torneo (el Clausura no arrastra lo del Apertura).
const claveGuardado = (liga) => `simulador-${liga.clave}`;
const torneoDe = (meta) => `${meta?.season ?? ''} ${meta?.competition?.phase ?? ''}`.trim();
function leer(liga) {
  try {
    const g = JSON.parse(localStorage.getItem(claveGuardado(liga)));
    return g?.torneo === liga.torneo ? g.elegidos : {};
  } catch { return {}; }
}
function guardar(liga) {
  try { localStorage.setItem(claveGuardado(liga), JSON.stringify({ torneo: liga.torneo, elegidos: liga.elegidos })); } catch { /* modo privado: no se recuerda */ }
}

async function cargar(liga) {
  const [meta, standings, fixtures] = await Promise.all(['meta', 'standings', 'fixtures'].map((n) => loadJson(`${liga.dir}${n}.json`)));
  const pendientes = partidosPendientes(fixtures.league?.matches);
  const cargada = { ...liga, torneo: torneoDe(meta), standings, pendientes, vista: null };
  return { ...cargada, elegidos: elegidosVigentes(leer(cargada), pendientes) };
}

const ESTADOS = { asegurado: 'Asegurado', dentro: 'Por ahora sí', fuera: 'Por ahora no', imposible: 'Sin chances', pendiente: 'A definir' };

// Con partidos de diferencia (se cargaron solo los del club) las posiciones engañan.
const parejo = (table) => {
  const pj = table.rows.map((r) => r.played);
  return Math.max(...pj) - Math.min(...pj) <= 1;
};

function pintarNecesita(liga, tables, club) {
  const caja = $('simulador-necesita');
  $('necesita-titulo').textContent = club ? `¿Qué necesita ${club.nombre}?` : '¿Qué necesita mi club?';
  if (!club) {
    const b = el('button', { type: 'button', class: 'prode-boton' }, 'Elegir club');
    b.addEventListener('click', abrirSelector);
    caja.replaceChildren(el('p', {}, 'Elegí tu club para ver qué le falta para entrar a octavos, ir a las copas o salvarse.'), b);
    return;
  }
  if (!estaEnTabla(liga.standings, club.id)) {
    caja.replaceChildren(message(`${club.nombre} no juega este torneo.`));
    return;
  }
  const objetivos = queNecesita(tables, club.id, FECHAS[liga.clave]);
  const jugo = tables.some((t) => t.type !== 'promedios' && t.rows.some((r) => r.team.id === club.id && r.played));
  caja.replaceChildren(
    jugo ? '' : el('p', {}, 'El torneo todavía no empezó. Elegí resultados abajo y acá vas a ver cómo viene.'),
    parejo(tables[0]) ? '' : el('p', {}, 'Hay equipos con menos partidos que otros. Para comparar parejo, elegí la fecha completa.'),
    el('ul', { class: 'simulador-objetivos' }, objetivos.map((o) => el('li', { class: `simulador-objetivo simulador-objetivo--${o.estado}` },
      el('span', { class: 'simulador-objetivo-tabla' }, o.tabla),
      el('strong', {}, o.objetivo),
      el('span', { class: 'simulador-objetivo-estado' }, ESTADOS[o.estado]),
      el('span', {}, o.texto)))));
}

// Las tablas se dibujan de nuevo: se conserva cuál se estaba viendo y si estaba entera.
function pintarTablas(tables) {
  const caja = $('simulador-tablas');
  const botones = () => [...caja.querySelectorAll('.nav-pills button')];
  const activa = botones().findIndex((b) => b.classList.contains('active'));
  const entera = Boolean(caja.querySelector('.recortada.abierta'));
  renderStandings(caja, { tables });
  if (activa >= 0) botones()[activa]?.click();
  if (entera) caja.querySelector('.tabla-mas')?.click();
  // El título de la única tabla de una liga va debajo del h2 de la tarjeta.
  caja.querySelector('h4')?.replaceWith(el('h3', { class: 'datos-subtitulo' }, tables[0].name));
}

function recalcular(liga, club) {
  const tables = simular(liga.standings.tables, liga.pendientes, liga.elegidos);
  pintarNecesita(liga, tables, club);
  pintarTablas(tables);
  const mia = club && tables.flatMap((t) => (t.type === 'promedios' ? [] : t.rows)).find((r) => r.team.id === club.id);
  if (!mia) return Object.keys(liga.elegidos).length ? 'Tablas actualizadas.' : '';
  return mia.played ? `${club.nombre}: ${mia.position}° con ${mia.points} ${mia.points === 1 ? 'punto' : 'puntos'}` : '';
}

const cargados = (liga, partidos) => partidos.filter((m) => liga.elegidos[claveDe(m)]).length;

function pintarPartidos(liga, club) {
  const caja = $('simulador-partidos');
  if (!liga.pendientes.length) {
    caja.replaceChildren(message('No quedan partidos de la fase regular por jugar.'));
    return;
  }
  const delClub = liga.pendientes.filter((m) => esClub(m.home) || esClub(m.away));
  const fechas = [...new Set(liga.pendientes.map((m) => m.matchday))].sort((a, b) => a - b);
  const vistas = [
    ...(delClub.length ? [{ valor: DEL_CLUB, nombre: `Los de ${club.nombre}`, partidos: delClub }] : []),
    ...fechas.map((f) => ({ valor: String(f), nombre: `Fecha ${f}`, partidos: liga.pendientes.filter((m) => m.matchday === f) })),
  ];
  const texto = (v) => `${v.nombre} (${cargados(liga, v.partidos)} de ${v.partidos.length})`;
  let vista = vistas.find((v) => v.valor === liga.vista) ?? vistas[0];

  const select = el('select', { id: 'simulador-vista', class: 'form-select' },
    vistas.map((v) => el('option', { value: v.valor, selected: v === vista }, texto(v))));
  const borrar = el('button', { type: 'button', class: 'simulador-borrar' }, 'Borrar todo');
  const lista = el('ul', { class: 'simulador-partidos' });

  const alCambiar = () => {
    guardar(liga);
    vistas.forEach((v, i) => { select.options[i].textContent = texto(v); });
    borrar.disabled = !Object.keys(liga.elegidos).length;
    $('simulador-estado').textContent = recalcular(liga, club);
  };

  const fila = (m) => {
    const clave = claveDe(m);
    const opciones = [['L', m.home.shortName ?? m.home.name, `Gana ${m.home.name}`], ['E', 'Empate', 'Empate'], ['V', m.away.shortName ?? m.away.name, `Gana ${m.away.name}`]];
    const botones = opciones.map(([valor, corto, largo]) => {
      const b = el('button', { type: 'button', class: 'simulador-opcion', 'aria-label': corto === largo ? null : `${corto}: ${largo}`, 'aria-pressed': String(liga.elegidos[clave] === valor) },
        valor === 'E' ? null : escudo(valor === 'L' ? m.home : m.away), el('span', {}, corto));
      b.addEventListener('click', () => {
        // Tocar el elegido lo saca.
        if (liga.elegidos[clave] === valor) delete liga.elegidos[clave];
        else liga.elegidos[clave] = valor;
        botones.forEach((x, i) => x.setAttribute('aria-pressed', String(liga.elegidos[clave] === opciones[i][0])));
        alCambiar();
      });
      return b;
    });
    const nombre = `${m.home.name} - ${m.away.name}`;
    return el('li', {},
      el('p', { class: 'simulador-cruce' }, vista.valor === DEL_CLUB ? `Fecha ${m.matchday}: ${nombre}` : nombre),
      el('div', { class: 'simulador-opciones', role: 'group', 'aria-label': nombre }, botones));
  };

  const dibujarLista = () => lista.replaceChildren(...vista.partidos.map(fila));
  select.addEventListener('change', () => {
    vista = vistas[select.selectedIndex];
    liga.vista = vista.valor;
    dibujarLista();
  });
  borrar.addEventListener('click', () => {
    liga.elegidos = {};
    select.focus(); // el botón queda deshabilitado: el foco no se pierde
    dibujarLista();
    alCambiar();
  });
  borrar.disabled = !Object.keys(liga.elegidos).length;

  dibujarLista();
  caja.replaceChildren(
    el('div', { class: 'simulador-controles' }, el('label', { for: 'simulador-vista', class: 'visually-hidden' }, 'Ver partidos'), select, borrar),
    lista);
}

function mostrar(liga, club) {
  $('simulador-estado').textContent = recalcular(liga, club);
  pintarPartidos(liga, club);
}

async function init() {
  const [resultados] = await Promise.all([Promise.allSettled(LIGAS.map(cargar)), clubListo]);
  const ligas = resultados.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  document.querySelector('.simulador').setAttribute('aria-busy', 'false');
  if (!ligas.length) {
    for (const id of ['simulador-necesita', 'simulador-partidos', 'simulador-tablas']) $(id).replaceChildren(message('No se pudieron cargar los datos. Probá de nuevo en un rato.', 'error'));
    return;
  }
  const club = clubActual();
  const inicial = ligas.find((l) => estaEnTabla(l.standings, club?.id)) ?? ligas[0];
  if (ligas.length > 1) {
    const botones = ligas.map((l) => {
      const b = el('button', { type: 'button', class: `nav-link${l === inicial ? ' active' : ''}`, 'aria-pressed': String(l === inicial) }, l.nombre);
      b.addEventListener('click', () => {
        botones.forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        $('simulador-tablas').replaceChildren(); // otra liga: no se arrastra la tabla que se veía
        mostrar(l, club);
      });
      return b;
    });
    $('simulador-ligas').append(el('div', { class: 'nav nav-pills mb-3', role: 'group', 'aria-label': 'Elegir liga' }, botones));
  }
  mostrar(inicial, club);
}

init();

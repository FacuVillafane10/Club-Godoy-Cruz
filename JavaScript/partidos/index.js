// Página de Partidos: fixture, campaña y calendario del club elegido, y las ligas completas.
import { CONFIG } from '../home/config.js';
import { loadJson, loadLigas } from '../home/dataService.js';
import { el, escudo, esClub, icono, message } from '../home/dom.js';
import { cuentaRegresiva, elegirProximo } from '../home/renderProximo.js';
import { renderStandings } from '../home/renderStandings.js';
import { completarClub, vistaDelClub } from '../lib/club.js';
import { abrirSelector, clubListo, contenidoDibujado, pintarClub } from '../lib/sitio.js';
import { contar } from '../lib/visitas.js';
import { elegidoAntes, recordarLugar, volverAlLugar } from '../lib/lugar.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agendarPartido } from '../lib/agendar.js';
import { abrirFicha, tieneFicha } from '../lib/abrir-ficha.js';
import { buscarPartido, partidoPedido, sinPartido } from '../lib/link-ficha.js';
import { competenciaDe, rondaDe, soloLiga, sumarCopas } from '../lib/copas.js';
import { pintarRelojes, seguirEnVivo, textoEnJuego } from '../lib/envivo.js';
import {
  FILTROS, conteosFiltro, filtrarPartidos, normalizarFiltro, resultadoDe, resumenCampania,
} from '../lib/campania.js';
import {
  TOMBA, agruparLigas, dividirCarga, elegirVista, unirLigas,
} from '../lib/grupos-ligas.js';
import {
  agruparPorRonda, claveDia, diaInicial, diaVecino, diasConPartidos, esDiaValido, partidosDelDia,
  partidosEnVivo, proximoPartido,
} from '../lib/partidos-dia.js';
import { TODAS, agruparPorLiga, partidosDeLigas } from '../lib/todas-ligas.js';
import {
  cuotaVisible, formatoCuota, guardarVerCuotas, verCuotasGuardado,
} from '../lib/cuotas.js';

const JUGADOS = ['finalizado', 'en-juego'];
const $ = (id) => document.getElementById(id);

const diaFmt = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', timeZone: CONFIG.timeZone });
const mesFmt = new Intl.DateTimeFormat(CONFIG.locale, { month: 'short', timeZone: CONFIG.timeZone });
const semanaFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'long', timeZone: CONFIG.timeZone });
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone });

const ETIQUETAS = { g: 'Ganado', e: 'Empatado', p: 'Perdido' };

// Cuotas de data/cuotas.json (null si no hay). Se dibujan siempre en los partidos que las tienen
// (en los ya empezados, las de antes del inicio) y solo se ven con el interruptor "Ver cuotas"
// (clase ver-cuotas en la página).
let cuotas = null;

// Liga o copa de cada partido (id → meta.json): la ficha se pide a su fuente.
const metas = new Map();
function anotarMetas(ligas) {
  for (const { data: { meta, fixtures } } of ligas) {
    for (const m of [...fixtures.matches, ...(fixtures.league?.matches ?? [])]) metas.set(m.id, meta);
  }
}

// Link de una ficha (?partido=…): se abre sobre la página. Si el partido ya no está en los datos
// (o el link está mal), se saca de la dirección y queda la página de Partidos.
function abrirPedido(ligas, id) {
  const m = buscarPartido(ligas, id);
  if (m && tieneFicha(m, metas.get(m.id))) abrirFicha(m, metas.get(m.id), { desdeDireccion: true });
  else history.replaceState(history.state, '', sinPartido(location.href));
}

// El marcador (o la hora) de una fila. Si el partido tiene ficha es un botón que la abre, y toda la
// fila responde al toque (.abre-ficha en _partidos.scss).
function centroFila(m, cls, etiqueta, texto) {
  if (!tieneFicha(m, metas.get(m.id))) return el('span', { class: cls, 'aria-label': etiqueta }, texto);
  const b = el('button', {
    type: 'button', class: `${cls} abre-ficha`, 'data-ficha': m.id, 'aria-haspopup': 'dialog',
    'aria-label': `Ficha de ${m.home.name} ${etiqueta ?? 'contra'} ${m.away.name}`,
  }, texto);
  b.addEventListener('click', () => abrirFicha(m, metas.get(m.id)));
  return b;
}

function filaCuotas(m, cls) {
  const c = cuotaVisible(cuotas, m);
  if (!c) return null;
  const [l, e, v] = [c.l, c.e, c.v].map(formatoCuota);
  const celda = (marca, valor) => el('span', { class: 'cuota' }, el('span', { class: 'cuota-marca' }, marca), valor);
  return el('span', {
    class: `cuotas ${cls}`, role: 'note', 'aria-label': `${m.status === 'programado' ? 'Cuotas' : 'Cuotas antes del partido'}: gana ${m.home.name} ${l}, empate ${e}, gana ${m.away.name} ${v}`,
  }, celda('1', l), celda('X', e), celda('2', v));
}

// Ganado/empatado/perdido solo tiene sentido en partidos del club elegido.
function resultado(m) {
  const key = resultadoDe(m, esClub);
  return key ? { key, label: ETIQUETAS[key] } : null;
}

function equipo(team) {
  return el('span', { class: `fixture-equipo${esClub(team) ? ' es-club' : ''}` },
    escudo(team),
    el('span', { class: 'd-none d-sm-inline' }, team.name),
    el('abbr', { class: 'd-sm-none', title: team.name }, team.shortName ?? team.name));
}

function partido(m, competencia) {
  const res = resultado(m);
  const d = new Date(m.date);
  const sinHora = horaAConfirmar(m.date);
  const jugado = JUGADOS.includes(m.status) && m.score;
  const centro = jugado
    ? centroFila(m, 'fixture-marcador', `${m.score.home} a ${m.score.away}`, `${m.score.home} - ${m.score.away}`)
    : centroFila(m, 'fixture-marcador fixture-marcador--hora', null, sinHora ? 'A conf.' : horaFmt.format(d));

  const estado = {
    'en-juego': el('span', { class: 'fixture-estado fixture-estado--vivo', 'data-reloj': m.id }, textoEnJuego(m)),
    postergado: el('span', { class: 'fixture-estado' }, 'Postergado'),
    suspendido: el('span', { class: 'fixture-estado' }, 'Suspendido'),
  }[m.status] ?? null;

  const proximo = !JUGADOS.includes(m.status) && m.status !== 'suspendido';
  const boton = proximo
    ? el('button', { type: 'button', class: 'fixture-agendar', 'aria-label': `Agendar ${m.home.name} contra ${m.away.name}` }, 'Agendar')
    : null;
  boton?.addEventListener('click', () => agendarPartido(m, competenciaDe(m, competencia)));

  return el('li', { class: `fixture${res ? ` fixture--${res.key}` : ''}` },
    el('time', { class: 'fixture-fecha', datetime: m.date },
      el('span', { class: 'fixture-dia' }, diaFmt.format(d)),
      el('span', { class: 'fixture-mes' }, mesFmt.format(d).replace('.', ''))),
    el('div', { class: 'fixture-cuerpo' },
      el('p', { class: 'fixture-info' },
        el('span', {}, rondaDe(m)),
        el('span', {}, semanaFmt.format(d)),
        sinHora ? el('span', {}, 'Hora a confirmar') : null,
        estado,
        m.detail ? el('span', { class: 'fixture-detalle' }, m.detail) : null),
      el('div', { class: 'fixture-fila' }, equipo(m.home), centro, equipo(m.away),
        // Goleadores debajo de cada equipo (los de ESPN: inicial y apellido, minuto, penal o en contra).
        jugado && m.goals?.length ? el('span', { class: 'fixture-goles fixture-goles--local' }, golesDeLado(m.goals, 'home')) : null,
        jugado && m.goals?.length ? el('span', { class: 'fixture-goles fixture-goles--visitante' }, golesDeLado(m.goals, 'away')) : null),
      m.venue ? el('p', { class: 'fixture-cancha' }, m.venue) : null,
      filaCuotas(m, 'fixture-cuotas'),
      res ? el('span', { class: 'visually-hidden' }, res.label) : null),
    boton);
}

const goles = (l) => `${l.gf}-${l.gc}`;

// Campaña: los totales grandes y, abajo, la misma campaña separada en local y visitante.
// Solo la liga: los partidos de copa están en la lista, pero no suman en la tabla.
function campania(todos) {
  const matches = soloLiga(todos);
  const { total, local, visitante } = resumenCampania(matches, esClub);
  if (!total.pj) return null;
  const dato = (n, txt) => el('div', { class: 'campania-dato' }, el('dt', {}, txt), el('dd', {}, n));
  const celda = (n) => el('td', {}, n);
  const fila = (titulo, l) => el('tr', {},
    el('th', { scope: 'row' }, titulo), celda(l.pj), celda(l.g), celda(l.e), celda(l.p), celda(goles(l)));
  const columna = (abrev, titulo) => el('th', { scope: 'col' }, el('abbr', { title: titulo }, abrev));
  return el('section', { class: 'campania', 'aria-labelledby': 'campania-titulo' },
    el('h2', { id: 'campania-titulo', class: 'partidos-subtitulo' }, matches.length < todos.length ? 'Campaña en la liga' : 'Campaña'),
    el('dl', { class: 'campania-datos' },
      dato(total.pj, 'Jugados'), dato(total.g, 'Ganados'), dato(total.e, 'Empatados'), dato(total.p, 'Perdidos'),
      dato(goles(total), 'Goles')),
    el('table', { class: 'campania-condicion' },
      el('caption', { class: 'visually-hidden' }, 'Campaña de local y de visitante'),
      el('thead', {}, el('tr', {},
        el('td', {}), columna('PJ', 'Jugados'), columna('G', 'Ganados'), columna('E', 'Empatados'),
        columna('P', 'Perdidos'), el('th', { scope: 'col' }, 'Goles'))),
      el('tbody', {}, fila('Local', local), fila('Visitante', visitante))));
}

// webcal:// lo abren el calendario de iPhone/Mac y Outlook; en Android no hace nada, así que
// ahí el botón destacado es Google Calendar.
const esAndroid = () => /android/i.test(navigator.userAgentData?.platform ?? navigator.userAgent);

// Calendario del club: data/calendarios/{id}.ics (lo genera el workflow de datos).
function suscripcion(club) {
  const ics = new URL(`calendarios/${club.id}.ics`, CONFIG.dataPath);
  const webcal = `webcal://${ics.host}${ics.pathname}`;
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const android = esAndroid();
  const boton = (texto, attrs, lleno) => el('a', { class: `boton${lleno ? ' boton--lleno' : ''}`, ...attrs }, texto);
  const suscribirme = boton('Suscribirme', { href: webcal }, !android);
  const conGoogle = boton('Google Calendar', { href: google, target: '_blank', rel: 'noopener' }, android);
  const item = (titulo, texto) => el('li', {}, el('strong', {}, titulo), ` ${texto}`);
  return el('section', { id: 'calendario', class: 'suscripcion', 'aria-labelledby': 'suscripcion-titulo' },
    el('div', {},
      el('h2', { id: 'suscripcion-titulo', class: 'suscripcion-titulo' }, `Los partidos de ${club.nombre} en tu calendario`),
      el('p', {}, 'Suscribite una vez y los cambios de día y horario se actualizan solos.')),
    el('div', { class: 'suscripcion-acciones' },
      ...(android ? [conGoogle, suscribirme] : [suscribirme, conGoogle]),
      boton('Descargar .ics', { href: ics.href, download: `${club.id}-partidos.ics` })),
    el('details', { class: 'suscripcion-ayuda' },
      el('summary', {}, '¿Cuál elijo?'),
      el('ul', {},
        item('Suscribirme:', 'para el calendario de iPhone, iPad o Mac, y Outlook. Se actualiza solo.'),
        item('Google Calendar:', 'para Android o si usás Google. Se actualiza solo, aunque Google puede tardar hasta un día en mostrar un cambio de horario.'),
        item('Descargar .ics:', 'guarda los partidos como están hoy. No se actualiza si cambia un horario.'),
        item('Agendar', '(en cada partido): suma solo ese partido.'))));
}

function lista(titulo, id, matches, competencia) {
  return el('section', { class: 'fixture-seccion', 'aria-labelledby': id },
    el('h2', { id, class: 'partidos-subtitulo' }, titulo),
    el('ol', { class: 'fixture-lista' }, matches.map((m) => partido(m, competencia))));
}

// Filtros de Jugados: dónde jugó el club y cómo le fue. Se combinan, y quedan elegidos
// cuando la página se redibuja (marcador en vivo o datos nuevos).
let filtroJugados = normalizarFiltro(elegidoAntes.filtroJugados);

function jugadosConFiltros(matches, competencia) {
  const lista = el('ol', { class: 'fixture-lista' });
  const cuenta = el('p', { class: 'filtros-cuenta', 'aria-live': 'polite' });
  const botones = {};
  const grupo = (clave, titulo) => el('div', { class: 'filtros-grupo', role: 'group', 'aria-label': titulo },
    el('span', { class: 'filtros-titulo', 'aria-hidden': 'true' }, titulo),
    el('div', { class: 'filtros-opciones' }, FILTROS[clave].map(([valor, texto]) => {
      const cantidad = el('span', { class: 'filtro-cantidad' });
      const b = el('button', { type: 'button', class: 'filtro', 'aria-pressed': 'false' }, texto, ' ', cantidad);
      b.addEventListener('click', () => {
        filtroJugados = { ...filtroJugados, [clave]: valor };
        aplicar();
      });
      botones[`${clave}:${valor}`] = { b, cantidad };
      return b;
    })));

  function aplicar() {
    const conteos = conteosFiltro(matches, filtroJugados, esClub);
    for (const clave of Object.keys(FILTROS)) {
      for (const [valor] of FILTROS[clave]) {
        const { b, cantidad } = botones[`${clave}:${valor}`];
        b.setAttribute('aria-pressed', String(filtroJugados[clave] === valor));
        cantidad.textContent = conteos[clave][valor];
      }
    }
    const visibles = filtrarPartidos(matches, filtroJugados, esClub);
    const todos = visibles.length === matches.length;
    cuenta.textContent = todos
      ? `${matches.length} partidos jugados.`
      : `${visibles.length} de ${matches.length} partidos jugados.`;
    lista.replaceChildren(...(visibles.length
      ? visibles.map((m) => partido(m, competencia))
      : [el('li', { class: 'filtros-vacio' }, 'No hay partidos con estos filtros.')]));
  }

  const seccion = el('section', { class: 'fixture-seccion', 'aria-labelledby': 'jugados-titulo' },
    el('h2', { id: 'jugados-titulo', class: 'partidos-subtitulo' }, 'Jugados'),
    el('div', { class: 'filtros' }, grupo('lugar', 'Cancha'), grupo('resultado', 'Resultado')),
    cuenta,
    lista);
  aplicar();
  return seccion;
}

// Panel de cada liga (Primera, Nacional…): toda la liga, una fecha (o instancia de la fase final) a la vez,
// con los partidos agrupados por día, como las tablas de resultados de siempre.
const diaCortoFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: CONFIG.timeZone });
const diaClave = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timeZone });

// "Vie 30/10"
function diaCorto(d) {
  const p = Object.fromEntries(diaCortoFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const sem = (p.weekday ?? '').replace('.', '');
  return `${sem.charAt(0).toUpperCase()}${sem.slice(1)} ${p.day}/${p.month}`;
}

// Etapas: "Fecha 1" … "Fecha 16" y después las instancias de la fase final, en orden.
// Si las instancias son de un solo torneo ("Clausura · Semifinal") se nombran sin él; si son
// de varios (Primera Nacional: la final por el ascenso y el reducido) cada torneo va aparte.
function etapas(matches) {
  const mapa = new Map();
  for (const m of matches) {
    const partes = (m.round || 'Otros').split(' · ');
    const [clave, nombre, orden, torneo] = m.matchday
      ? [`fecha-${m.matchday}`, `Fecha ${m.matchday}`, m.matchday, '']
      : [`final-${m.round}`, partes[partes.length - 1], 1000, partes.length > 1 ? partes[0] : ''];
    if (!mapa.has(clave)) mapa.set(clave, { clave, nombre, orden, torneo, partidos: [] });
    mapa.get(clave).partidos.push(m);
  }
  const lista = [...mapa.values()];
  const finales = lista.filter((e) => e.orden >= 1000);
  const torneos = [...new Set(finales.map((e) => e.torneo))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0));
  for (const e of lista) {
    e.partidos.sort((a, b) => new Date(a.date) - new Date(b.date));
    if (e.orden < 1000) continue;
    // Primero las instancias sin torneo (la final por el ascenso), después cada torneo, por fecha.
    e.orden += (e.torneo ? 500 : 0) + new Date(e.partidos[0].date).getTime() / 1e13;
    e.boton = e.nombre;
    if (torneos.length > 1 && e.torneo) e.nombre = `${e.torneo} · ${e.nombre}`;
  }
  lista.grupos = torneos.length > 1 ? torneos : [null];
  return lista.sort((a, b) => a.orden - b.orden);
}

function estadoCorto(m) {
  if (!m.date) return 'A conf.';
  const d = new Date(m.date);
  return {
    finalizado: 'Final',
    'en-juego': textoEnJuego(m, true),
    postergado: 'Post.',
    suspendido: 'Susp.',
  }[m.status] ?? (horaAConfirmar(m.date) ? 'A conf.' : horaFmt.format(d));
}

// Goleadores de un lado, agrupados por jugador: "Ávila 29', 90'+5'" · "Rodríguez 60' (p)".
function golesDeLado(goals, lado) {
  const porJugador = new Map();
  for (const g of goals.filter((x) => x.team === lado)) {
    const nombre = g.player.replace(/^\p{Lu}\.\s*/u, '');
    const marca = g.ownGoal ? ' (e.c.)' : g.penalty ? ' (p)' : '';
    if (!porJugador.has(nombre)) porJugador.set(nombre, []);
    porJugador.get(nombre).push(`${g.minute}${marca}`);
  }
  return [...porJugador].map(([nombre, mins]) => el('span', { class: 'liga-gol' }, `${nombre} ${mins.join(', ')}`));
}

function filaLiga(m) {
  const jugado = JUGADOS.includes(m.status) && m.score;
  const propio = esClub(m.home) || esClub(m.away);
  const lado = (t, cls) => el('span', { class: `liga-equipo ${cls}${esClub(t) ? ' es-club' : ''}` },
    cls === 'liga-local' ? [el('span', { class: 'liga-nombre' }, t.name), escudo(t)] : [escudo(t), el('span', { class: 'liga-nombre' }, t.name)]);
  return el('li', { class: `liga-partido${propio ? ' liga-partido--tomba' : ''}${m.status === 'en-juego' ? ' liga-partido--vivo' : ''}` },
    el('span', { class: 'liga-estado', 'data-reloj': m.status === 'en-juego' ? m.id : null, 'data-reloj-corto': true }, estadoCorto(m)),
    lado(m.home, 'liga-local'),
    centroFila(m, 'liga-marcador', jugado ? `${m.score.home} a ${m.score.away}` : 'contra',
      jugado ? `${m.score.home} - ${m.score.away}` : '-'),
    lado(m.away, 'liga-visitante'),
    m.goals?.length ? el('span', { class: 'liga-goles liga-goles--local' }, golesDeLado(m.goals, 'home')) : null,
    m.goals?.length ? el('span', { class: 'liga-goles liga-goles--visitante' }, golesDeLado(m.goals, 'away')) : null,
    m.detail ? el('span', { class: 'liga-detalle' }, m.detail) : null,
    filaCuotas(m, 'liga-cuotas'));
}

function partidosDeEtapa(etapa) {
  const porDia = new Map();
  for (const m of etapa.partidos) {
    const k = diaClave.format(new Date(m.date));
    if (!porDia.has(k)) porDia.set(k, []);
    porDia.get(k).push(m);
  }
  return el('div', { class: 'liga-etapa' },
    [...porDia.values()].map((ms) => el('section', { class: 'liga-dia' },
      el('h3', { class: 'liga-dia-titulo' }, diaCorto(new Date(ms[0].date))),
      el('ol', { class: 'liga-lista' }, ms.map(filaLiga)))));
}

// Al redibujar por el marcador en vivo se mantiene la fecha que se estaba mirando en cada
// liga, y el listener del documento del render anterior se descarta.
const etapaElegida = { ...elegidoAntes.etapaElegida };
const listeners = {};

// Todo el torneo de una liga (clave: 'primera' o 'nacional'): una fecha a la vez.
function panelFechas(league, clave) {
  const lista = etapas(league.matches);
  // Se abre en la etapa del próximo partido (o del que se está jugando); si terminó todo, la última.
  const proxima = lista.findIndex((e) => e.partidos.some((m) => !['finalizado', 'suspendido'].includes(m.status)));
  const elegida = lista.findIndex((e) => e.clave === etapaElegida[clave]);
  let actual = elegida >= 0 ? elegida : (proxima >= 0 ? proxima : lista.length - 1);

  const anterior = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Fecha anterior' }, '‹');
  const siguiente = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Fecha siguiente' }, '›');
  // Selector propio (el de cada teléfono no sigue el estilo del sitio): grilla de fechas
  // y fila con las instancias de la fase final.
  const textoBoton = el('span', {});
  const selector = el('button', {
    type: 'button', class: 'liga-selector', 'aria-expanded': 'false', 'aria-controls': `liga-menu-${clave}`, 'aria-haspopup': 'true',
  }, textoBoton, el('span', { class: 'liga-selector-flecha', 'aria-hidden': 'true' }));
  const corto = (n) => n.replace(/ de final$/, '');
  const opcion = (e, i) => {
    const b = el('button', { type: 'button', class: `liga-opcion${e.orden < 1000 ? '' : ' liga-opcion--fase'}`, 'aria-label': e.nombre },
      e.orden < 1000 ? String(e.orden) : corto(e.boton));
    b.addEventListener('click', () => { mostrar(i); cerrar(true); });
    return b;
  };
  const regulares = lista.map((e, i) => [e, i]).filter(([e]) => e.orden < 1000);
  const finales = lista.map((e, i) => [e, i]).filter(([e]) => e.orden >= 1000);
  const opciones = [];
  const grupo = (titulo, items, cls) => {
    if (!items.length) return '';
    const bs = items.map(([e, i]) => { const b = opcion(e, i); opciones[i] = b; return b; });
    return el('div', { class: 'liga-menu-grupo' }, el('p', { class: 'liga-menu-titulo' }, titulo), el('div', { class: cls }, bs));
  };
  const menu = el('div', { id: `liga-menu-${clave}`, class: 'liga-menu', hidden: true },
    grupo('Fase regular', regulares, 'liga-menu-fechas'),
    ...lista.grupos.map((t) => grupo(t || (regulares.length ? 'Fase final' : 'Fases'), t === null ? finales : finales.filter(([e]) => e.torneo === t), 'liga-menu-fases')));
  const cuerpo = el('div', { class: 'liga-cuerpo', 'aria-live': 'polite' });

  const abierto = () => !menu.hidden;
  function cerrar(volverFoco = false) {
    menu.hidden = true;
    selector.setAttribute('aria-expanded', 'false');
    if (volverFoco) selector.focus();
  }
  function abrir() {
    menu.hidden = false;
    selector.setAttribute('aria-expanded', 'true');
    opciones[actual]?.focus();
  }
  selector.addEventListener('click', () => (abierto() ? cerrar() : abrir()));
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(true); });
  listeners[clave]?.abort();
  listeners[clave] = new AbortController();
  document.addEventListener('click', (e) => {
    if (abierto() && !menu.contains(e.target) && !selector.contains(e.target)) cerrar();
  }, { signal: listeners[clave].signal });

  function mostrar(i) {
    actual = Math.min(Math.max(i, 0), lista.length - 1);
    etapaElegida[clave] = lista[actual].clave;
    textoBoton.textContent = lista[actual].nombre;
    opciones.forEach((b, j) => b?.setAttribute('aria-current', j === actual ? 'true' : 'false'));
    anterior.disabled = actual === 0;
    siguiente.disabled = actual === lista.length - 1;
    cuerpo.replaceChildren(partidosDeEtapa(lista[actual]));
  }
  anterior.addEventListener('click', () => mostrar(actual - 1));
  siguiente.addEventListener('click', () => mostrar(actual + 1));
  mostrar(actual);

  return [el('div', { class: 'liga-navegacion' }, anterior, selector, siguiente), menu, cuerpo];
}

// Partidos por día (calendario): se abre en los de hoy; con flechas se pasa al día anterior o
// siguiente con partidos, y el campo de fecha busca un día puntual.
// Lo elegido en cada liga (modo y día) se mantiene al redibujar por el marcador en vivo. Si no se
// eligió un día, se vuelve a calcular en cada dibujo: pasada la medianoche, "hoy" es el día nuevo.
const modoLiga = { ...elegidoAntes.modoLiga };
const diaElegido = { ...elegidoAntes.diaElegido };

// Mediodía de Argentina del día 'AAAA-MM-DD' (Argentina no tiene horario de verano: -03:00).
const aFecha = (dia) => new Date(`${dia}T12:00:00-03:00`);

// "sábado 19/12" (con el año si no es el de hoy: "sábado 2/1/2027").
function diaLargo(dia, hoy) {
  const [anio, mes, d] = dia.split('-').map(Number);
  const anioTxt = hoy && anio !== Number(hoy.slice(0, 4)) ? `/${anio}` : '';
  return `${semanaFmt.format(aFecha(dia))} ${d}/${mes}${anioTxt}`;
}
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Partidos de un día de una liga, por ronda ("Fecha 17"), como las tablas de resultados de siempre.
const porRonda = (partidos) => agruparPorRonda(partidos).map(({ ronda, partidos: ms }) => el('section', { class: 'liga-dia' },
  el('h3', { class: 'liga-dia-titulo' }, ronda),
  el('ol', { class: 'liga-lista' }, ms.map(filaLiga))));

// Filtro "En vivo": vale para Todas y para cada liga, y queda elegido al cambiar de pestaña o al
// redibujar por el marcador en vivo.
let soloEnVivo = false;
// Las pestañas ya armadas (las ocultas también) se redibujan al cambiar el filtro; las que se
// arman después lo leen al armarse.
const pestaniasDia = new Set();

// `contenido(partidos)`: cómo dibujar los partidos del día elegido; por defecto, por ronda.
// "Todas" los separa por liga.
function panelDia(league, clave, nombre, { contenido: dibujarDia = porRonda } = {}) {
  const tz = CONFIG.timeZone;
  const dias = diasConPartidos(league.matches, tz);
  const hoy = claveDia(new Date(), tz);
  const inicial = diaInicial(dias, hoy);

  const anterior = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Día anterior con partidos' }, '‹');
  const siguiente = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Día siguiente con partidos' }, '›');
  // El día de la barra es también el buscador: el campo de fecha está encima, transparente, así el toque
  // abre el calendario propio de cada teléfono.
  const titulo = el('span', {});
  const campo = el('input', {
    type: 'date', id: `buscar-dia-${clave}`, class: 'liga-buscar-campo', min: dias[0], max: dias[dias.length - 1],
  });
  const ayuda = el('span', { class: 'visually-hidden' }, 'Cambiar el día: ');
  const flechita = el('span', { class: 'liga-selector-flecha', 'aria-hidden': 'true' });
  const selectorDia = el('label', { class: 'liga-dia-actual', for: campo.id }, ayuda, titulo, flechita, campo);
  // En la compu el campo solo abre el calendario desde su ícono, que acá no se ve.
  campo.addEventListener('click', () => { try { campo.showPicker(); } catch { /* navegador viejo: se escribe la fecha */ } });
  const volverHoy = el('button', { type: 'button', class: 'liga-buscar-hoy' }, 'Volver a hoy');
  const enVivo = partidosEnVivo(league.matches);
  const vivo = el('button', {
    type: 'button', class: 'liga-vivo', 'aria-pressed': 'false', 'aria-label': `Solo en vivo: ${enVivo.length} ${enVivo.length === 1 ? 'partido' : 'partidos'}`,
  }, el('span', { class: 'liga-vivo-punto', 'aria-hidden': 'true' }), 'En vivo', ' ', el('span', { class: 'liga-vivo-cantidad', 'aria-hidden': 'true' }, String(enVivo.length)));
  const botones = el('div', { class: 'liga-buscar' }, volverHoy, vivo);
  const conCalendario = (si) => { for (const n of [ayuda, flechita, campo]) n.hidden = !si; };
  const cuerpo = el('div', { class: 'liga-cuerpo', 'aria-live': 'polite' });

  const ir = (dia) => {
    diaElegido[clave] = dia;
    contar('cambiar de día');
    mostrar();
  };
  anterior.addEventListener('click', () => ir(diaVecino(dias, diaElegido[clave] ?? inicial.dia, -1)));
  siguiente.addEventListener('click', () => ir(diaVecino(dias, diaElegido[clave] ?? inicial.dia, 1)));
  campo.addEventListener('change', () => { if (esDiaValido(campo.value)) ir(campo.value); });
  volverHoy.addEventListener('click', () => {
    delete diaElegido[clave];
    mostrar();
    anterior.focus();
  });
  const cambiarVivo = (valor) => {
    soloEnVivo = valor;
    for (const otra of pestaniasDia) if (otra.isConnected()) otra.mostrar();
  };
  vivo.addEventListener('click', () => cambiarVivo(!soloEnVivo));

  // Botón para saltar a otro día con partidos (desde un día vacío).
  const saltar = (texto, dia) => {
    if (!dia) return '';
    const b = el('button', { type: 'button', class: 'liga-saltar' }, `${texto}: ${diaLargo(dia, hoy)}`);
    b.addEventListener('click', () => ir(dia));
    return b;
  };

  // Solo en vivo: los que se están jugando ahora, de cualquier día (uno que empezó antes de la
  // medianoche sigue acá). Sin ninguno, se avisa cuándo empieza el próximo.
  function mostrarEnVivo() {
    titulo.textContent = 'En vivo ahora';
    anterior.disabled = true;
    siguiente.disabled = true;
    conCalendario(false);
    volverHoy.hidden = true;
    if (enVivo.length) {
      cuerpo.replaceChildren(...dibujarDia(enVivo));
      return;
    }
    const proximo = proximoPartido(league.matches, new Date(), horaAConfirmar);
    const verHoy = el('button', { type: 'button', class: 'liga-saltar' }, 'Ver todos los partidos');
    verHoy.addEventListener('click', () => {
      cambiarVivo(false);
      (!vivo.hidden ? vivo : anterior.disabled ? siguiente : anterior).focus();
    });
    const diaProximo = proximo ? claveDia(proximo.date, tz) : null;
    const cuando = proximo
      ? `El próximo empieza ${diaProximo === hoy ? 'hoy' : `el ${diaLargo(diaProximo, hoy)}`} a las ${horaFmt.format(new Date(proximo.date))}: ${proximo.home.name} - ${proximo.away.name}${proximo.liga ? ` (${proximo.liga.nombre})` : ''}.`
      : '';
    cuerpo.replaceChildren(el('div', { class: 'liga-dia-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, `No hay partidos en vivo de ${nombre} en este momento.`),
      cuando ? el('p', {}, cuando) : '',
      el('div', { class: 'liga-saltar-fila' }, verHoy)));
  }

  function mostrar() {
    vivo.setAttribute('aria-pressed', String(soloEnVivo));
    // Sin partidos en juego el botón no se muestra, salvo con el filtro puesto (para poder sacarlo).
    vivo.hidden = !enVivo.length && !soloEnVivo;
    if (soloEnVivo) {
      mostrarEnVivo();
      return;
    }
    conCalendario(true);
    const elegido = diaElegido[clave] ?? null;
    const dia = elegido ?? inicial.dia;
    const anteriorDia = diaVecino(dias, dia, -1);
    const siguienteDia = diaVecino(dias, dia, 1);
    titulo.textContent = dia === hoy ? `Hoy, ${diaLargo(dia, hoy)}` : mayuscula(diaLargo(dia, hoy));
    campo.value = dia;
    anterior.disabled = !anteriorDia;
    siguiente.disabled = !siguienteDia;
    volverHoy.hidden = !elegido;

    // Sin un día elegido y sin partidos hoy, se muestran los próximos (o los últimos) y se avisa.
    let aviso = '';
    if (!elegido && inicial.motivo === 'proximo') aviso = `Hoy no hay partidos de ${nombre}. Estos son los próximos, del ${diaLargo(dia, hoy)}.`;
    if (!elegido && inicial.motivo === 'ultimo') aviso = `No quedan partidos programados de ${nombre}. Estos son los últimos, del ${diaLargo(dia, hoy)}.`;

    const partidos = partidosDelDia(league.matches, dia, tz);
    const contenido = partidos.length
      ? dibujarDia(partidos)
      : [el('div', { class: 'liga-dia-vacio' },
        el('p', { class: 'partidos-vacio-titulo' }, `No hay partidos de ${nombre} el ${diaLargo(dia, hoy)}.`),
        el('div', { class: 'liga-saltar-fila' }, saltar('Anteriores', anteriorDia), saltar('Próximos', siguienteDia)))];
    cuerpo.replaceChildren(
      aviso ? el('p', { class: 'liga-dia-aviso', role: 'note' }, aviso) : '',
      ...contenido,
    );
  }
  mostrar();
  pestaniasDia.add({ mostrar, isConnected: () => cuerpo.isConnected });

  return [el('div', { class: 'liga-navegacion' }, anterior, selectorDia, siguiente), botones, cuerpo];
}

// Cruces de copa ya sorteados que todavía no tienen día, por ronda.
function sinFecha(matches) {
  return el('section', { class: 'fixture-seccion sin-fecha', 'aria-labelledby': 'sin-fecha-titulo' },
    el('h2', { id: 'sin-fecha-titulo', class: 'partidos-subtitulo' }, 'Con día a confirmar'),
    agruparPorRonda(matches.map((m) => ({ ...m, round: rondaDe(m) }))).map(({ ronda, partidos: ms }) => el('section', { class: 'liga-dia' },
      el('h3', { class: 'liga-dia-titulo' }, ronda),
      el('ol', { class: 'liga-lista' }, ms.map(filaLiga)))));
}

// Pestaña de una liga: arriba se elige cómo verla. "Por día" (lo que se abre) muestra los partidos
// de hoy y permite buscar un día; "Todo el torneo" recorre la liga fecha por fecha.
function panelLiga(league, clave, nombre) {
  // Una copa recién sorteada: todos los cruces, ninguno con día.
  if (!league?.matches?.length && league?.sinFecha?.length) return [sinFecha(league.sinFecha)];
  if (!league?.matches?.length) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'Todavía no hay partidos del torneo.'),
      el('p', {}, 'Aparecen acá apenas se publique el fixture.'))];
  }
  const cuerpo = el('div', {});
  const botones = {};
  const modo = (valor, texto) => {
    const b = el('button', { type: 'button', class: 'liga-modo', 'aria-pressed': 'false' }, texto);
    b.addEventListener('click', () => {
      modoLiga[clave] = valor;
      pintar();
    });
    botones[valor] = b;
    return b;
  };
  const fila = el('div', { class: 'liga-modos', role: 'group', 'aria-label': `Cómo ver los partidos de ${nombre}` },
    modo('dia', 'Por día'), modo('torneo', 'Todo el torneo'));

  function pintar() {
    const actual = modoLiga[clave] ?? 'dia';
    for (const [valor, b] of Object.entries(botones)) b.setAttribute('aria-pressed', String(valor === actual));
    if (actual === 'torneo') {
      cuerpo.replaceChildren(...panelFechas(league, clave));
    } else {
      // El menú de fechas escucha clics en el documento: se descarta al salir de "Todo el torneo".
      listeners[clave]?.abort();
      cuerpo.replaceChildren(...panelDia(league, clave, nombre));
    }
  }
  pintar();
  return [fila, cuerpo, league.sinFecha?.length ? sinFecha(league.sinFecha) : ''].filter(Boolean);
}

// Pestaña "Todas" (la que se abre al entrar): los partidos de todas las ligas por día (hoy,
// flechas y buscador, como en "Por día" de cada liga), un bloque por liga con su nombre y su logo.
// Para ver una sola, su botón "Ver solo…" (o el grupo y la liga de arriba). No tiene "Todo el
// torneo": recorrer fecha por fecha solo tiene sentido dentro de una liga.
function panelTodas(ligas, irALiga) {
  const matches = partidosDeLigas(ligas, (l) => l.data.fixtures.league?.matches);
  if (!matches.length) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'Todavía no hay partidos.'),
      el('p', {}, 'Aparecen acá apenas se publique el fixture.'))];
  }
  const orden = ligas.map((l) => l.clave);
  const bloque = ({ liga, rondas }) => {
    // Corto ("Ver solo") para que quede al lado del nombre en todas las ligas; el nombre completo
    // va para lectores de pantalla.
    const solo = el('button', { type: 'button', class: 'liga-bloque-solo', 'aria-label': `Ver solo ${liga.nombre}` }, 'Ver solo');
    solo.addEventListener('click', () => irALiga(liga.clave));
    return el('section', { class: 'liga-bloque', 'aria-label': liga.nombre },
      el('div', { class: 'liga-bloque-cabecera' },
        // h2: en "Todas" no hay otro título entre el h1 de la página y cada liga.
        el('h2', { class: 'liga-bloque-titulo' }, escudoLiga(liga), el('span', {}, liga.nombre)),
        solo),
      rondas.map(({ ronda, partidos: ms }) => el('section', { class: 'liga-dia' },
        el('h3', { class: 'liga-dia-titulo' }, ronda),
        el('ol', { class: 'liga-lista' }, ms.map(filaLiga)))));
  };
  return panelDia({ matches }, TODAS, 'ninguna liga', {
    contenido: (partidos) => agruparPorLiga(partidos, orden).map(bloque),
  });
}

// Pestaña del club elegido: fixture, campaña y calendario.
function panelClub(meta, fixtures, competencia, club) {
  if (!club) {
    const elegir = el('button', { type: 'button', class: 'boton boton--lleno' }, 'Elegir mi club');
    elegir.addEventListener('click', abrirSelector);
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'Elegí tu club para ver su fixture.'),
      el('p', {}, 'Vas a ver sus partidos de la temporada, la campaña y el calendario para el celular.'),
      el('p', {}, elegir))];
  }
  if (meta.team === null) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, meta.notice ?? `${club.nombre} no juega este torneo.`),
      el('p', {}, `El fixture de ${club.nombre} aparece acá apenas se publique. Los partidos de cada liga están en los botones de arriba.`))];
  }
  if (!fixtures.matches.length) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'El fixture todavía no se publicó.'),
      el('p', {}, 'Los partidos aparecen acá apenas se carguen.'))];
  }
  const orden = [...fixtures.matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  const proximos = orden.filter((m) => !JUGADOS.includes(m.status) || m.status === 'en-juego');
  const jugados = orden.filter((m) => m.status === 'finalizado').reverse();
  return [
    meta.status === 'ejemplo' || meta.notice ? el('p', { class: 'datos-aviso', role: 'note' }, meta.notice ?? 'Datos de ejemplo.') : '',
    campania(orden) ?? '',
    suscripcion(club),
    fixtures.sinFecha?.length ? sinFecha(fixtures.sinFecha) : '',
    proximos.length ? lista('Próximos', 'proximos-titulo', proximos, competencia) : '',
    jugados.length ? jugadosConFiltros(jugados, competencia) : '',
  ];
}

// Escudo de la liga en su botón: la imagen de la configuración (solo del propio sitio) o, si no
// hay o no carga, la sigla en un círculo.
function escudoLiga(liga) {
  const sigla = el('span', { class: 'liga-chip-sigla', 'aria-hidden': 'true' }, liga.sigla ?? liga.nombre.slice(0, 3).toUpperCase());
  if (!liga.escudo) return sigla;
  let src;
  try {
    src = new URL(liga.escudo, CONFIG.siteRoot);
  } catch {
    return sigla;
  }
  if (src.origin !== location.origin) return sigla;
  const img = el('img', { class: 'liga-chip-escudo', src: src.href, alt: '', width: 30, height: 30, decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(sigla), { once: true });
  return img;
}

// Qué ver (Todas, el club, Primera, Nacional, Premier League…): un botón con la opción elegida y una
// flechita que despliega la lista, cada liga por separado con su nombre y su logo, bajo el título de
// su grupo (Argentina, Europa…). La vista queda en la dirección (#todas, #tomba, #primera…) para
// poder compartir el link. Entran todas las que haya sin ocupar más
// lugar en el celular. Escape o un clic afuera la cierran.
let listenerVista = null;

function selectorVista(items, onElegir) {
  // Como un campo de formulario: la etiqueta "Liga" arriba y, en el botón, el logo (si tiene) y el
  // nombre de lo elegido con la flechita.
  const iconoActual = el('span', { class: 'vista-icono', 'aria-hidden': 'true' });
  const textoActual = el('span', { class: 'vista-selector-texto' });
  const etiqueta = el('span', { id: 'vista-etiqueta', class: 'vista-etiqueta' }, 'Liga');
  const boton = el('button', {
    type: 'button', class: 'vista-selector', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'vista-menu',
    'aria-labelledby': 'vista-etiqueta vista-selector-texto',
  }, iconoActual, textoActual, el('span', { class: 'vista-selector-flecha', 'aria-hidden': 'true' }));
  textoActual.id = 'vista-selector-texto';
  // Un logo, o nada si la opción no tiene (Todas).
  const logo = (it) => it.icono?.() ?? null;
  const filas = [];
  const opciones = items.map((it, i) => {
    // El nombre primero y los logos a la derecha, así los nombres quedan alineados.
    const b = el('button', { type: 'button', class: 'vista-opcion', 'aria-current': 'false' },
      el('span', { class: 'vista-opcion-nombre' }, it.nombre), it.icono ? el('span', { class: 'vista-icono', 'aria-hidden': 'true' }, logo(it)) : null);
    b.addEventListener('click', () => { onElegir(i); cerrar(true); });
    // Título del grupo (Argentina, Europa…) antes de su primera liga.
    if (it.grupo && it.grupo !== items[i - 1]?.grupo) filas.push(el('p', { class: 'vista-menu-titulo', 'aria-hidden': 'true' }, it.grupo));
    filas.push(b);
    return b;
  });
  const menu = el('div', { id: 'vista-menu', class: 'vista-menu', hidden: true, role: 'group', 'aria-label': 'Qué partidos ver' }, filas);
  let actual = 0;

  const abierto = () => !menu.hidden;
  function cerrar(volverFoco = false) {
    menu.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (volverFoco) boton.focus();
  }
  function abrir() {
    menu.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    opciones[actual]?.focus();
  }
  boton.addEventListener('click', () => (abierto() ? cerrar() : abrir()));
  boton.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && !abierto()) { e.preventDefault(); abrir(); }
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { cerrar(true); return; }
    const i = opciones.indexOf(document.activeElement);
    const j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: opciones.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    opciones[(j + opciones.length) % opciones.length].focus();
  });
  listenerVista?.abort();
  listenerVista = new AbortController();
  document.addEventListener('click', (e) => {
    if (abierto() && !menu.contains(e.target) && !boton.contains(e.target)) cerrar();
  }, { signal: listenerVista.signal });

  function marcar(i) {
    actual = i;
    const ic = logo(items[i]);
    iconoActual.replaceChildren(...(ic ? [ic] : []));
    iconoActual.hidden = !ic;
    textoActual.textContent = items[i].nombre;
    opciones.forEach((b, j) => b.setAttribute('aria-current', String(i === j)));
  }
  return { nodo: el('div', { class: 'vista' }, etiqueta, boton, menu), boton, marcar };
}

// Logos de cada opción del selector ("Todas las ligas" va sin logo).
const iconoClub = (club) => () => escudo(club) ?? icono('shield-halved');

function navegacion({ grupos, contenidoTodas, contenidoClub, contenidoLiga, nombreClub, club }, vista) {
  pestaniasDia.clear();
  const ligas = grupos.flatMap((g) => g.ligas.map((l) => ({ ...l, nombreGrupo: g.nombre })));

  // "Ver solo…" de cada liga en Todas: abre esa liga.
  const irALiga = (clave) => {
    mostrar(Math.max(0, ids.indexOf(clave)));
    selector.nodo.scrollIntoView({ block: 'nearest' });
  };

  // Cada liga es una opción de la lista (con el nombre de su grupo como título arriba).
  const ids = [TODAS, TOMBA, ...ligas.map((l) => l.clave)];
  const items = [
    { nombre: 'Todas las ligas' },
    { nombre: nombreClub, icono: iconoClub(club) },
    ...ligas.map((l) => ({ nombre: l.nombre, icono: () => escudoLiga(l), grupo: l.nombreGrupo })),
  ];
  // Cada panel se arma la primera vez que se muestra: armar de entrada todas las ligas (con las
  // tablas de Europa) frenaba el celular cada vez que se redibuja, como cuando llega la segunda tanda.
  const seccion = (id, nombre) => el('div', { id: `panel-${id}`, class: 'partidos-panel', role: 'region', 'aria-label': nombre });
  const contenidos = [() => contenidoTodas(irALiga), () => contenidoClub(), ...ligas.map((l) => () => contenidoLiga(l))];
  const cuerpos = [
    seccion(TODAS, 'Todas las ligas'),
    seccion(TOMBA, nombreClub),
    ...ligas.map((l) => seccion(l.clave, l.nombre)),
  ];
  const armados = new Set();
  const selector = selectorVista(items, (i) => {
    mostrar(i);
    contar('liga', ids[i] === TOMBA ? 'mi club' : items[i].nombre);
  });
  function mostrar(i) {
    if (!armados.has(i)) {
      cuerpos[i].append(...contenidos[i]().filter((c) => c !== ''));
      armados.add(i);
    }
    selector.marcar(i);
    cuerpos.forEach((c, j) => { c.hidden = i !== j; });
    history.replaceState(null, '', `#${ids[i]}`);
  }
  // #argentina o #europa (links viejos) abren la primera liga del grupo.
  const abrir = vista.grupo === TODAS || vista.grupo === TOMBA ? vista.grupo : vista.liga;
  mostrar(Math.max(0, ids.indexOf(abrir)));
  return [selector.nodo, ...cuerpos];
}

// Arriba de todo, el partido del club (en juego o el próximo), sin tener que buscarlo entre las ligas.
// En la vista del club no se muestra (_partidos.scss): ahí ya está la lista completa. `verClub` abre esa
// vista. Tiene el mismo alto con partido o sin él, que es el que se reserva mientras cargan los datos.
function partidoDelClub(meta, matches, club, verClub) {
  const m = meta.team ? elegirProximo(matches) : null;
  const todos = el('button', { type: 'button', class: 'partido-club-todos' }, 'Ver todos');
  todos.setAttribute('aria-label', `Ver todos los partidos de ${club.nombre}`);
  todos.addEventListener('click', verClub);
  const enJuego = m?.status === 'en-juego';
  const cabecera = (titulo) => el('div', { class: 'partido-club-cabecera' },
    el('h2', { id: 'partido-club-titulo', class: 'partido-club-titulo' }, titulo), todos);
  if (!m) {
    return [cabecera(club.nombre), el('p', { class: 'partido-club-vacio' }, 'No tiene partidos programados por ahora.')];
  }
  const lado = (t) => el('span', { class: `partido-club-equipo${esClub(t) ? ' es-club' : ''}` }, escudo(t), el('span', {}, t.name));
  const d = new Date(m.date);
  const sinHora = horaAConfirmar(m.date);
  const cuando = enJuego
    ? el('span', { class: 'partido-club-vivo', 'data-reloj': m.id }, textoEnJuego(m))
    : m.status === 'postergado' ? 'Postergado' : cuentaRegresiva(m.date);
  return [
    cabecera(enJuego ? 'En juego' : 'Próximo partido'),
    el('div', { class: 'partido-club-fila' },
      lado(m.home),
      enJuego && m.score
        ? centroFila(m, 'partido-club-centro', `${m.score.home} a ${m.score.away}`, `${m.score.home} - ${m.score.away}`)
        : centroFila(m, 'partido-club-centro', sinHora ? 'vs' : `a las ${horaFmt.format(d)} contra`, sinHora ? 'vs' : horaFmt.format(d)),
      lado(m.away)),
    el('p', { class: 'partido-club-detalle' },
      el('time', { datetime: m.date }, `${diaCorto(d)}${sinHora ? ', hora a confirmar' : ''}`), ' · ', cuando,
      el('span', { class: 'partido-club-ronda' }, rondaDe(m))),
  ];
}

// Interruptor "Ver cuotas", debajo de los partidos: apagado salvo que el visitante lo prenda (queda
// guardado). Al prenderlo aparecen las cuotas y el aviso de que son solo informativas.
const horaCuotasFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone,
});

function interruptorCuotas(root) {
  const boton = el('button', { type: 'button', class: 'cuotas-interruptor', role: 'switch', 'aria-checked': 'false' },
    el('span', { class: 'cuotas-interruptor-pista', 'aria-hidden': 'true' }, el('span', { class: 'cuotas-interruptor-bola' })),
    'Ver cuotas');
  const actualizado = cuotas.actualizado ? ` · Actualizadas ${horaCuotasFmt.format(new Date(cuotas.actualizado))}` : '';
  const aviso = el('p', { class: 'cuotas-aviso', id: 'cuotas-aviso' },
    `Solo informativo · +18 · Jugá responsablemente${actualizado}`);
  boton.setAttribute('aria-describedby', aviso.id);
  const poner = (valor) => {
    boton.setAttribute('aria-checked', String(valor));
    root.classList.toggle('ver-cuotas', valor);
  };
  boton.addEventListener('click', () => {
    const valor = boton.getAttribute('aria-checked') !== 'true';
    guardarVerCuotas(valor);
    if (valor) contar('ver cuotas');
    poner(valor);
  });
  poner(verCuotasGuardado());
  return el('div', { class: 'cuotas-control' }, boton, aviso);
}

async function init() {
  const root = document.querySelector('.partidos-pagina');
  const cont = $('partidos-contenido');
  // Al volver sin nada en la dirección se abre la vista (Todas, el club, una liga) que se miraba.
  if (elegidoAntes.vista && !location.hash) history.replaceState(null, '', elegidoAntes.vista);
  // Primero Argentina (y lo que pida la dirección); Europa y las copas se bajan después de dibujar.
  // Si se abre en "Todas" (sin nada en la dirección) se espera a todas las ligas: dibujar primero
  // solo Argentina mostraba "no hay partidos" con la fecha equivocada y redibujaba todo al llegar
  // Europa. Los archivos ya vienen pedidos desde el <head> (npm run precarga).
  // Con el link de una ficha (?partido=…) también: el partido puede ser de cualquier liga.
  const pedido = partidoPedido(location.href);
  const enTodas = ['', '#todas'].includes(location.hash) || Boolean(pedido);
  const { inicial, resto } = enTodas ? { inicial: CONFIG.ligas, resto: [] } : dividirCarga(CONFIG.ligas, location.hash);
  const [cargadas, cuotasCargadas] = await Promise.all([loadLigas({ lista: inicial }), loadJson('cuotas.json').catch(() => null), clubListo]);
  if (Object.keys(cuotasCargadas?.partidos ?? {}).length) {
    cuotas = cuotasCargadas;
    $('partidos-cuotas').replaceChildren(interruptorCuotas(root));
  }
  const crudas = cargadas.filter((l) => l.data.meta && l.data.fixtures);
  root.setAttribute('aria-busy', 'false');
  cont.replaceChildren();

  if (!crudas.length) {
    cont.append(message('No se pudieron cargar los partidos. Probá recargar la página.', 'error'));
    return;
  }
  anotarMetas(crudas);
  const club = completarClub(crudas[0].data);
  pintarClub(club);
  // Cada liga se filtra por el club elegido; la pestaña del club sale de la liga en la que juega
  // (o, si no juega ninguna, de la primera, que muestra su aviso).
  const conClub = (l) => (l.porClub === false ? l : { ...l, data: vistaDelClub(l.data, club) });
  let ligas = crudas.map(conClub);
  const propia = ligas.find((l) => l.data.meta.team) ?? null;
  const copas = crudas.filter((l) => l.copa).map((l) => l.data);
  const { meta, fixtures } = sumarCopas((propia ?? ligas[0]).data, copas, club);
  const competencia = [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' ');
  $('partidos-torneo').textContent = competencia;

  // Las ligas agrupadas (Argentina, Europa, Copas). La vista abierta queda en la dirección
  // (#todas, #tomba, #primera…): al redibujar se conserva. #tomba es la pestaña del club
  // (se llama así por los links de cuando el sitio era solo de Godoy Cruz).
  let grupos = agruparLigas(CONFIG.grupos ?? [], ligas);
  const verClub = () => {
    history.replaceState(null, '', `#${TOMBA}`);
    dibujar();
    cont.querySelector('.vista-selector')?.focus();
  };
  const pintarPartidoDelClub = () => {
    const caja = $('partidos-club');
    caja.hidden = !club;
    if (club) caja.replaceChildren(...partidoDelClub(meta, fixtures.matches, club, verClub));
  };
  const dibujar = () => {
    pintarPartidoDelClub();
    // Sin nada en la dirección se abre "Todas"; #calendario (el link del inicio) abre el club.
    const porDefecto = location.hash === '#calendario' ? TOMBA : TODAS;
    const vista = elegirVista(location.hash, grupos, { porDefecto });
    cont.replaceChildren(...navegacion({
      grupos,
      nombreClub: club?.nombre ?? 'Tu club',
      club,
      contenidoTodas: (irALiga) => panelTodas(ligas, irALiga),
      contenidoClub: () => panelClub(meta, fixtures, competencia, club),
      contenidoLiga: (l) => {
        const partidos = panelLiga(l.data.fixtures.league, l.clave, l.nombre);
        if (l.porClub !== false) return partidos;
        // Ligas sin club propio (Europa): primero los partidos (los de hoy y los que se están
        // jugando) y abajo la tabla. Una copa sin tabla (Trofeo de Campeones) muestra solo los partidos.
        if (!l.data.standings?.tables?.length) return partidos;
        const tabla = el('div', { class: 'liga-tabla' });
        renderStandings(tabla, l.data.standings);
        return [...partidos, el('section', { class: 'liga-tabla-seccion', 'aria-label': 'Tabla de posiciones' }, tabla)];
      },
    }, vista));
  };
  const irAlCalendario = location.hash === '#calendario';
  dibujar();
  if (irAlCalendario) $('calendario')?.scrollIntoView();
  recordarLugar(() => ({ vista: location.hash, filtroJugados, etapaElegida, modoLiga, diaElegido }));
  volverAlLugar();
  if (pedido) abrirPedido(crudas, pedido);

  // Mientras se juega un partido, el marcador se actualiza sin esperar a data/. Si se está
  // eligiendo una fecha (menú abierto), el redibujo espera a la próxima consulta.
  let pendiente = false;
  const redibujar = () => {
    const menuAbierto = [...cont.querySelectorAll('.liga-menu, .vista-menu')].some((m) => !m.hidden);
    // Tampoco mientras se está buscando un día (el calendario del campo se cerraría).
    const buscando = document.activeElement?.matches?.('.liga-buscar-campo') ?? false;
    if (pendiente && !menuAbierto && !buscando) {
      dibujar();
      pendiente = false;
    }
  };
  const seguir = (lista) => {
    for (const liga of lista) {
      const { fixtures: f } = liga.data;
      seguirEnVivo({
        meta: liga.data.meta,
        fixtures: f,
        onCambio: ({ cambios }) => {
          pendiente ||= cambios;
          redibujar();
          pintarRelojes(root, [...f.matches, ...(f.league?.matches ?? [])]);
        },
      });
    }
  };
  seguir(ligas);

  // Segunda tanda: cuando el navegador está libre. Se suman al selector y a "Todas" al llegar;
  // si hay un menú abierto o se está buscando un día, se redibuja apenas se cierre.
  if (!resto.length) return;
  const cargarResto = async () => {
    const nuevas = (await loadLigas({ lista: resto }).catch(() => []))
      .filter((l) => l.data.meta && l.data.fixtures).map(conClub);
    if (!nuevas.length) return;
    anotarMetas(nuevas);
    ligas = unirLigas(CONFIG.ligas, ligas, nuevas);
    grupos = agruparLigas(CONFIG.grupos ?? [], ligas);
    pendiente = true;
    const intentar = () => { redibujar(); if (pendiente) setTimeout(intentar, 1000); };
    intentar();
    seguir(nuevas);
  };
  (window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1)))(cargarResto, { timeout: 2000 });
}

// Con lo principal ya dibujado (o el error), el selector de la primera visita puede abrirse.
init().finally(contenidoDibujado);

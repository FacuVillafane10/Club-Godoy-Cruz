// Página de Partidos: fixture, campaña y calendario del club elegido, y las ligas completas.
import { CONFIG } from '../home/config.js';
import { loadLigas } from '../home/dataService.js';
import { el, escudo, esClub, message } from '../home/dom.js';
import { renderStandings } from '../home/renderStandings.js';
import { completarClub, vistaDelClub } from '../lib/club.js';
import { abrirSelector, clubListo, pintarClub } from '../lib/sitio.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agendarPartido } from '../lib/agendar.js';
import { pintarRelojes, seguirEnVivo, textoEnJuego } from '../lib/envivo.js';
import {
  FILTROS, conteosFiltro, filtrarPartidos, normalizarFiltro, resultadoDe, resumenCampania,
} from '../lib/campania.js';
import {
  TOMBA, agruparLigas, elegirVista, hashDeVista, moverIndice,
} from '../lib/grupos-ligas.js';

const JUGADOS = ['finalizado', 'en-juego'];
const $ = (id) => document.getElementById(id);

const diaFmt = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', timeZone: CONFIG.timeZone });
const mesFmt = new Intl.DateTimeFormat(CONFIG.locale, { month: 'short', timeZone: CONFIG.timeZone });
const semanaFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'long', timeZone: CONFIG.timeZone });
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone });

const ETIQUETAS = { g: 'Ganado', e: 'Empatado', p: 'Perdido' };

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
    ? el('span', { class: 'fixture-marcador', 'aria-label': `${m.score.home} a ${m.score.away}` }, `${m.score.home} - ${m.score.away}`)
    : el('span', { class: 'fixture-marcador fixture-marcador--hora' }, sinHora ? 'A conf.' : horaFmt.format(d));

  const estado = {
    'en-juego': el('span', { class: 'fixture-estado fixture-estado--vivo', 'data-reloj': m.id }, textoEnJuego(m)),
    postergado: el('span', { class: 'fixture-estado' }, 'Postergado'),
    suspendido: el('span', { class: 'fixture-estado' }, 'Suspendido'),
  }[m.status] ?? null;

  const proximo = !JUGADOS.includes(m.status) && m.status !== 'suspendido';
  const boton = proximo
    ? el('button', { type: 'button', class: 'fixture-agendar', 'aria-label': `Agendar ${m.home.name} contra ${m.away.name}` }, 'Agendar')
    : null;
  boton?.addEventListener('click', () => agendarPartido(m, competencia));

  return el('li', { class: `fixture${res ? ` fixture--${res.key}` : ''}` },
    el('time', { class: 'fixture-fecha', datetime: m.date },
      el('span', { class: 'fixture-dia' }, diaFmt.format(d)),
      el('span', { class: 'fixture-mes' }, mesFmt.format(d).replace('.', ''))),
    el('div', { class: 'fixture-cuerpo' },
      el('p', { class: 'fixture-info' },
        el('span', {}, m.round),
        el('span', {}, semanaFmt.format(d)),
        sinHora ? el('span', {}, 'Hora a confirmar') : null,
        estado,
        m.detail ? el('span', { class: 'fixture-detalle' }, m.detail) : null),
      el('div', { class: 'fixture-fila' }, equipo(m.home), centro, equipo(m.away),
        // Goleadores debajo de cada equipo (los de ESPN: inicial y apellido, minuto, penal o en contra).
        jugado && m.goals?.length ? el('span', { class: 'fixture-goles fixture-goles--local' }, golesDeLado(m.goals, 'home')) : null,
        jugado && m.goals?.length ? el('span', { class: 'fixture-goles fixture-goles--visitante' }, golesDeLado(m.goals, 'away')) : null),
      m.venue ? el('p', { class: 'fixture-cancha' }, m.venue) : null,
      res ? el('span', { class: 'visually-hidden' }, res.label) : null),
    boton);
}

const goles = (l) => `${l.gf}-${l.gc}`;

// Campaña: los totales grandes y, abajo, la misma campaña separada en local y visitante.
function campania(matches) {
  const { total, local, visitante } = resumenCampania(matches, esClub);
  if (!total.pj) return null;
  const dato = (n, txt) => el('div', { class: 'campania-dato' }, el('dt', {}, txt), el('dd', {}, n));
  const celda = (n) => el('td', {}, n);
  const fila = (titulo, l) => el('tr', {},
    el('th', { scope: 'row' }, titulo), celda(l.pj), celda(l.g), celda(l.e), celda(l.p), celda(goles(l)));
  const columna = (abrev, titulo) => el('th', { scope: 'col' }, el('abbr', { title: titulo }, abrev));
  return el('section', { class: 'campania', 'aria-labelledby': 'campania-titulo' },
    el('h2', { id: 'campania-titulo', class: 'partidos-subtitulo' }, 'Campaña'),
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
let filtroJugados = normalizarFiltro();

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
    el('span', { class: 'liga-marcador', 'aria-label': jugado ? `${m.score.home} a ${m.score.away}` : 'contra' },
      jugado ? `${m.score.home} - ${m.score.away}` : '-'),
    lado(m.away, 'liga-visitante'),
    m.goals?.length ? el('span', { class: 'liga-goles liga-goles--local' }, golesDeLado(m.goals, 'home')) : null,
    m.goals?.length ? el('span', { class: 'liga-goles liga-goles--visitante' }, golesDeLado(m.goals, 'away')) : null,
    m.detail ? el('span', { class: 'liga-detalle' }, m.detail) : null);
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
const etapaElegida = {};
const listeners = {};

// Pestaña de una liga (clave: 'primera' o 'nacional'): todos sus partidos, una fecha a la vez.
function panelLiga(league, clave) {
  if (!league?.matches?.length) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'Todavía no hay partidos del torneo.'),
      el('p', {}, 'Aparecen acá apenas se publique el fixture.'))];
  }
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
    ...lista.grupos.map((t) => grupo(t || 'Fase final', t === null ? finales : finales.filter(([e]) => e.torneo === t), 'liga-menu-fases')));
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

// Fila de pestañas (role="tab"): clic o flechas del teclado para moverse.
function filaDePestanias(items, { etiqueta, clase, claseBoton, onElegir }) {
  const botones = items.map((it, i) => {
    const b = el('button', {
      type: 'button', role: 'tab', id: `tab-${it.id}`, class: claseBoton, 'aria-controls': `panel-${it.id}`, title: it.title ?? null,
    }, it.contenido);
    b.addEventListener('click', () => onElegir(i, true));
    b.addEventListener('keydown', (e) => {
      const j = moverIndice(i, items.length, e.key);
      if (j === i || j < 0) return;
      e.preventDefault();
      onElegir(j, true);
      botones[j].focus();
    });
    return b;
  });
  const marcar = (i) => botones.forEach((b, j) => {
    b.setAttribute('aria-selected', String(i === j));
    b.tabIndex = i === j ? 0 : -1;
  });
  return { fila: el('div', { class: clase, role: 'tablist', 'aria-label': etiqueta }, botones), botones, marcar };
}

// En el celular la fila de ligas se desliza de costado: lleva la elegida a la vista.
function centrar(fila, boton, suave) {
  requestAnimationFrame(() => {
    if (fila.scrollWidth <= fila.clientWidth) return;
    const destino = boton.offsetLeft - (fila.clientWidth - boton.offsetWidth) / 2;
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    fila.scrollTo({ left: Math.max(0, destino), behavior: suave && !quieto ? 'smooth' : 'auto' });
  });
}

const panel = (id, ...contenido) => el('div', { role: 'tabpanel', id: `panel-${id}`, class: 'partidos-panel', 'aria-labelledby': `tab-${id}` }, ...contenido);

// La última liga mirada en cada grupo: al volver al grupo (o al redibujar) se abre esa.
const ultimaLiga = {};

// Dos niveles: arriba el club elegido y los grupos (Argentina, Europa, Copas); abajo, las ligas del
// grupo elegido en una fila que se desliza de costado. La vista queda en la dirección
// (#tomba, #primera, #nacional…) para poder compartir el link.
function navegacion({ grupos, contenidoClub, contenidoLiga, nombreClub }, vista) {
  const elegirLiga = {};

  function panelGrupo(g) {
    const cuerpos = g.ligas.map((l) => panel(l.clave, ...contenidoLiga(l)));
    const items = g.ligas.map((l) => ({
      id: l.clave,
      title: l.data.meta?.competition?.name ?? null,
      contenido: [escudoLiga(l), el('span', { class: 'liga-chip-nombre' }, l.nombre)],
    }));
    const fila = filaDePestanias(items, {
      etiqueta: `Ligas de ${g.nombre}`, clase: 'ligas-chips', claseBoton: 'liga-chip', onElegir: (i, suave) => mostrar(i, suave),
    });
    function mostrar(i, suave = false) {
      fila.marcar(i);
      cuerpos.forEach((c, j) => { c.hidden = i !== j; });
      ultimaLiga[g.clave] = g.ligas[i].clave;
      centrar(fila.fila, fila.botones[i], suave);
      history.replaceState(null, '', hashDeVista({ grupo: g.clave, liga: g.ligas[i].clave }));
    }
    elegirLiga[g.clave] = (clave) => mostrar(Math.max(0, g.ligas.findIndex((l) => l.clave === clave)));
    return [fila.fila, ...cuerpos];
  }

  const ids = [TOMBA, ...grupos.map((g) => g.clave)];
  const cuerpos = [
    panel(TOMBA, ...contenidoClub()),
    ...grupos.map((g) => panel(`grupo-${g.clave}`, ...panelGrupo(g))),
  ];
  const fila = filaDePestanias(
    [{ id: TOMBA, contenido: nombreClub }, ...grupos.map((g) => ({ id: `grupo-${g.clave}`, contenido: g.nombre }))],
    { etiqueta: 'Partidos', clase: 'partidos-tabs', claseBoton: 'partidos-tab', onElegir: (i) => mostrar(i) },
  );
  function mostrar(i, liga = null) {
    fila.marcar(i);
    cuerpos.forEach((c, j) => { c.hidden = i !== j; });
    if (ids[i] === TOMBA) history.replaceState(null, '', hashDeVista({ grupo: TOMBA, liga: null }));
    else elegirLiga[ids[i]](liga ?? ultimaLiga[ids[i]]);
  }
  mostrar(Math.max(0, ids.indexOf(vista.grupo)), vista.liga);
  return [fila.fila, ...cuerpos];
}

async function init() {
  const root = document.querySelector('.partidos-pagina');
  const cont = $('partidos-contenido');
  const [cargadas] = await Promise.all([loadLigas(), clubListo]);
  const crudas = cargadas.filter((l) => l.data.meta && l.data.fixtures);
  root.setAttribute('aria-busy', 'false');
  cont.replaceChildren();

  if (!crudas.length) {
    cont.append(message('No se pudieron cargar los partidos. Probá recargar la página.', 'error'));
    return;
  }
  const club = completarClub(crudas[0].data);
  pintarClub(club);
  // Cada liga se filtra por el club elegido; la pestaña del club sale de la liga en la que juega
  // (o, si no juega ninguna, de la primera, que muestra su aviso).
  const ligas = crudas.map((l) => (l.porClub === false ? l : { ...l, data: vistaDelClub(l.data, club) }));
  const propia = ligas.find((l) => l.data.meta.team) ?? null;
  const { meta, fixtures } = (propia ?? ligas[0]).data;
  const competencia = [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' ');
  $('partidos-torneo').textContent = competencia;

  // Las ligas agrupadas (Argentina, Europa, Copas). La vista abierta queda en la dirección
  // (#tomba, #primera, #nacional…): al redibujar se conserva. #tomba es la pestaña del club
  // (se llama así por los links de cuando el sitio era solo de Godoy Cruz).
  const grupos = agruparLigas(CONFIG.grupos ?? [], ligas);
  const dibujar = () => {
    const vista = elegirVista(location.hash, grupos, { porDefecto: propia ? TOMBA : ligas[0].clave, ultimaLiga });
    cont.replaceChildren(...navegacion({
      grupos,
      nombreClub: club?.nombre ?? 'Tu club',
      contenidoClub: () => panelClub(meta, fixtures, competencia, club),
      contenidoLiga: (l) => {
        const partidos = panelLiga(l.data.fixtures.league, l.clave);
        if (l.porClub !== false) return partidos;
        // Ligas sin club propio (Europa): la tabla va arriba de los partidos. Una copa sin tabla
        // (Trofeo de Campeones) muestra solo los partidos.
        if (!l.data.standings?.tables?.length) return partidos;
        const tabla = el('div', { class: 'liga-tabla' });
        renderStandings(tabla, l.data.standings);
        return [tabla, el('h3', { class: 'datos-subtitulo' }, 'Partidos'), ...partidos];
      },
    }, vista));
  };
  const irAlCalendario = location.hash === '#calendario';
  dibujar();
  if (irAlCalendario) $('calendario')?.scrollIntoView();

  // Mientras se juega un partido, el marcador se actualiza sin esperar a data/. Si se está
  // eligiendo una fecha (menú abierto), el redibujo espera a la próxima consulta.
  let pendiente = false;
  for (const liga of ligas) {
    const { fixtures: f } = liga.data;
    seguirEnVivo({
      meta: liga.data.meta,
      fixtures: f,
      onCambio: ({ cambios }) => {
        pendiente ||= cambios;
        const menuAbierto = [...cont.querySelectorAll('.liga-menu')].some((m) => !m.hidden);
        if (pendiente && !menuAbierto) {
          dibujar();
          pendiente = false;
        }
        pintarRelojes(cont, [...f.matches, ...(f.league?.matches ?? [])]);
      },
    });
  }
}

init();

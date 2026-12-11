// Página de Partidos: fixture completo del club elegido (campaña y calendario) y todos
// los partidos de la Primera.
import { CONFIG } from '../home/config.js';
import { loadAll } from '../home/dataService.js';
import { el, escudo, esClub, message } from '../home/dom.js';
import { completarClub, vistaDelClub } from '../lib/club.js';
import { abrirSelector, clubListo, pintarClub } from '../lib/sitio.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agendarPartido } from '../lib/agendar.js';

const JUGADOS = ['finalizado', 'en-juego'];
const $ = (id) => document.getElementById(id);

const diaFmt = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', timeZone: CONFIG.timeZone });
const mesFmt = new Intl.DateTimeFormat(CONFIG.locale, { month: 'short', timeZone: CONFIG.timeZone });
const semanaFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'long', timeZone: CONFIG.timeZone });
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone });

function resultado(m) {
  if (m.status !== 'finalizado' || !m.score) return null;
  // Ganado/empatado/perdido solo tiene sentido en partidos del club elegido.
  if (!esClub(m.home) && !esClub(m.away)) return null;
  const local = esClub(m.home);
  const propio = local ? m.score.home : m.score.away;
  const rival = local ? m.score.away : m.score.home;
  if (propio > rival) return { key: 'g', label: 'Ganado' };
  if (propio < rival) return { key: 'p', label: 'Perdido' };
  return { key: 'e', label: 'Empatado' };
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
    'en-juego': el('span', { class: 'fixture-estado fixture-estado--vivo' }, 'En juego'),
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
      el('div', { class: 'fixture-fila' }, equipo(m.home), centro, equipo(m.away)),
      m.venue ? el('p', { class: 'fixture-cancha' }, m.venue) : null,
      res ? el('span', { class: 'visually-hidden' }, res.label) : null),
    boton);
}

function campania(matches) {
  const fin = matches.filter((m) => m.status === 'finalizado' && m.score);
  if (!fin.length) return null;
  const t = { g: 0, e: 0, p: 0, gf: 0, gc: 0 };
  for (const m of fin) {
    t[resultado(m).key] += 1;
    const local = esClub(m.home);
    t.gf += local ? m.score.home : m.score.away;
    t.gc += local ? m.score.away : m.score.home;
  }
  const dato = (n, txt) => el('div', { class: 'campania-dato' }, el('dt', {}, txt), el('dd', {}, n));
  return el('section', { class: 'campania', 'aria-labelledby': 'campania-titulo' },
    el('h2', { id: 'campania-titulo', class: 'partidos-subtitulo' }, 'Campaña'),
    el('dl', { class: 'campania-datos' },
      dato(fin.length, 'Jugados'), dato(t.g, 'Ganados'), dato(t.e, 'Empatados'), dato(t.p, 'Perdidos'),
      dato(`${t.gf}-${t.gc}`, 'Goles')));
}

// Calendario del club: data/calendarios/{id}.ics (lo genera el workflow de datos).
function suscripcion(club) {
  const ics = new URL(`calendarios/${club.id}.ics`, CONFIG.dataPath);
  const webcal = `webcal://${ics.host}${ics.pathname}`;
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  return el('section', { class: 'suscripcion', 'aria-labelledby': 'suscripcion-titulo' },
    el('div', {},
      el('h2', { id: 'suscripcion-titulo', class: 'suscripcion-titulo' }, `Los partidos de ${club.nombre} en tu calendario`),
      el('p', {}, 'Suscribite una vez y los cambios de día y horario se actualizan solos.')),
    el('div', { class: 'suscripcion-acciones' },
      el('a', { class: 'boton boton--lleno', href: webcal }, 'Suscribirme'),
      el('a', { class: 'boton', href: google, target: '_blank', rel: 'noopener' }, 'Google Calendar'),
      el('a', { class: 'boton', href: ics.href, download: `${club.id}-partidos.ics` }, 'Descargar .ics')));
}

function lista(titulo, id, matches, competencia) {
  return el('section', { class: 'fixture-seccion', 'aria-labelledby': id },
    el('h2', { id, class: 'partidos-subtitulo' }, titulo),
    el('ol', { class: 'fixture-lista' }, matches.map((m) => partido(m, competencia))));
}

// Pestaña Primera: toda la liga, una fecha (o instancia de la fase final) a la vez,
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
function etapas(matches) {
  const mapa = new Map();
  for (const m of matches) {
    const [clave, nombre, orden] = m.matchday
      ? [`fecha-${m.matchday}`, `Fecha ${m.matchday}`, m.matchday]
      : [`final-${m.round}`, m.round.split(' · ').pop() || m.round || 'Otros', 1000];
    if (!mapa.has(clave)) mapa.set(clave, { clave, nombre, orden, partidos: [] });
    mapa.get(clave).partidos.push(m);
  }
  const lista = [...mapa.values()];
  for (const e of lista) {
    e.partidos.sort((a, b) => new Date(a.date) - new Date(b.date));
    if (e.orden === 1000) e.orden += new Date(e.partidos[0].date).getTime() / 1e13;
  }
  return lista.sort((a, b) => a.orden - b.orden);
}

function estadoCorto(m) {
  const d = new Date(m.date);
  return {
    finalizado: 'Final',
    'en-juego': 'En juego',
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
  return el('li', { class: `liga-partido${propio ? ' liga-partido--club' : ''}${m.status === 'en-juego' ? ' liga-partido--vivo' : ''}` },
    el('span', { class: 'liga-estado' }, estadoCorto(m)),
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

function panelPrimera(league) {
  if (!league?.matches?.length) {
    return [el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'Todavía no hay partidos del torneo.'),
      el('p', {}, 'Aparecen acá apenas se publique el fixture.'))];
  }
  // Solo el torneo actual (league.matches tiene toda la temporada; cada partido, su torneo).
  const delTorneo = league.tournament ? league.matches.filter((m) => !m.tournament || m.tournament === league.tournament) : league.matches;
  const lista = etapas(delTorneo.length ? delTorneo : league.matches);
  // Se abre en la etapa del próximo partido (o del que se está jugando); si terminó todo, la última.
  const proxima = lista.findIndex((e) => e.partidos.some((m) => !['finalizado', 'suspendido'].includes(m.status)));
  let actual = proxima >= 0 ? proxima : lista.length - 1;

  const anterior = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Fecha anterior' }, '‹');
  const siguiente = el('button', { type: 'button', class: 'liga-flecha', 'aria-label': 'Fecha siguiente' }, '›');
  // Selector propio (el de cada teléfono no sigue el estilo del sitio): grilla de fechas
  // y fila con las instancias de la fase final.
  const textoBoton = el('span', {});
  const selector = el('button', {
    type: 'button', class: 'liga-selector', 'aria-expanded': 'false', 'aria-controls': 'liga-menu', 'aria-haspopup': 'true',
  }, textoBoton, el('span', { class: 'liga-selector-flecha', 'aria-hidden': 'true' }));
  const corto = (n) => n.replace(/ de final$/, '');
  const opcion = (e, i) => {
    const b = el('button', { type: 'button', class: `liga-opcion${e.orden < 1000 ? '' : ' liga-opcion--fase'}`, 'aria-label': e.nombre },
      e.orden < 1000 ? String(e.orden) : corto(e.nombre));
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
  const menu = el('div', { id: 'liga-menu', class: 'liga-menu', hidden: true },
    grupo('Fase regular', regulares, 'liga-menu-fechas'),
    grupo('Fase final', finales, 'liga-menu-fases'));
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
  document.addEventListener('click', (e) => {
    if (abierto() && !menu.contains(e.target) && !selector.contains(e.target)) cerrar();
  });

  function mostrar(i) {
    actual = Math.min(Math.max(i, 0), lista.length - 1);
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

// Pestaña del club: fixture, campaña y calendario del club elegido.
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
      el('p', {}, `El fixture de ${club.nombre} aparece acá apenas se publique. Los partidos de la liga están en la pestaña Primera.`))];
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
    jugados.length ? lista('Jugados', 'jugados-titulo', jugados, competencia) : '',
  ];
}

// Pestañas. Se recuerdan en la dirección (#club, #primera) para poder compartir el link.
function pestanias(paneles, inicial) {
  const botones = paneles.map(({ id, titulo }) => el('button', {
    type: 'button', role: 'tab', id: `tab-${id}`, class: 'partidos-tab', 'aria-controls': `panel-${id}`,
  }, titulo));
  const cuerpos = paneles.map(({ id, contenido }) => el('div', {
    role: 'tabpanel', id: `panel-${id}`, class: 'partidos-panel', 'aria-labelledby': `tab-${id}`,
  }, ...contenido));
  const mostrar = (i, foco = false) => {
    botones.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      cuerpos[j].hidden = i !== j;
    });
    if (foco) botones[i].focus();
    history.replaceState(null, '', `#${paneles[i].id}`);
  };
  botones.forEach((b, i) => {
    b.addEventListener('click', () => mostrar(i));
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') mostrar((i + (e.key === 'ArrowRight' ? 1 : -1) + botones.length) % botones.length, true);
    });
  });
  mostrar(Math.max(0, paneles.findIndex((p) => p.id === inicial)));
  return [el('div', { class: 'partidos-tabs', role: 'tablist', 'aria-label': 'Partidos' }, botones), ...cuerpos];
}

async function init() {
  const root = document.querySelector('.partidos-pagina');
  const cont = $('partidos-contenido');
  const [datos] = await Promise.all([loadAll(), clubListo]);
  const club = completarClub(datos);
  pintarClub(club);
  const { meta, fixtures } = vistaDelClub(datos, club);
  root.setAttribute('aria-busy', 'false');
  cont.replaceChildren();

  if (!meta || !fixtures) {
    cont.append(message('No se pudieron cargar los partidos. Probá recargar la página.', 'error'));
    return;
  }
  const competencia = [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' ');
  $('partidos-torneo').textContent = competencia;

  // #tomba: links de cuando el sitio era solo de Godoy Cruz.
  const pedida = location.hash.slice(1).replace(/^tomba$/, 'club');
  const inicial = ['club', 'primera'].includes(pedida) ? pedida : (meta.team === null ? 'primera' : 'club');
  cont.append(...pestanias([
    { id: 'club', titulo: club?.nombre ?? 'Tu club', contenido: panelClub(meta, fixtures, competencia, club) },
    { id: 'primera', titulo: 'Primera', contenido: panelPrimera(fixtures.league) },
  ], inicial));
}

init();

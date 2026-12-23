// Portada del celular: el partido partido en dos, cada mitad con el color de un equipo. Muestra el
// que se juega (el corte se corre hacia el que va perdiendo), el próximo o el último. En escritorio
// no se ve (sass/partials/_duelo.scss): ahí siguen el tablero y el bloque del próximo partido.
import { CONFIG } from './config.js';
import { el, escudo } from './dom.js';
import { agendarPartido } from '../lib/agendar.js';
import { coloresDuelo, diasHasta, partidosDuelo, rondaInicial, vaGanando } from '../lib/duelo.js';
import { textoEnJuego } from '../lib/envivo.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agruparPorRonda } from '../lib/partidos-dia.js';
import { clubActual } from '../lib/club.js';

const fmt = (opciones) => new Intl.DateTimeFormat(CONFIG.locale, { ...opciones, timeZone: CONFIG.timeZone });
const cortaFmt = fmt({ day: 'numeric', month: 'numeric' });
const largaFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const horaFmt = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const pintarLado = (nodo, { fondo, tinta }) => {
  nodo.style.setProperty('--fondo', fondo);
  nodo.style.setProperty('--tinta', tinta);
  return nodo;
};

const goles = (m, cual) => (m.goals ?? []).filter((g) => g.team === cual)
  .map((g) => `${g.player.replace(/^[A-ZÁÉÍÓÚÑ]\. /, '')} ${g.minute}${g.penalty ? ' (p)' : ''}${g.ownGoal ? ' (ec)' : ''}`)
  .join(', ');

const linea = (...texto) => el('span', { class: 'duelo-linea' }, ...texto);
const cuando = (texto, extra = {}) => el('strong', { class: 'duelo-cuando', ...extra }, texto);

function faltan(m) {
  const dias = diasHasta(m.date, new Date(), CONFIG.timeZone);
  if (dias > 1) return `Faltan ${dias} días`;
  return dias === 1 ? 'Es mañana' : 'Es hoy';
}

// Debajo de la franja: cuándo se juega (o cómo va) y de qué fecha es.
function pie(m) {
  if (m.status === 'en-juego') return [cuando(textoEnJuego(m), { class: 'duelo-cuando duelo-cuando--vivo', 'data-reloj': m.id }), linea(m.round)];
  if (m.status === 'finalizado') return [cuando('Final'), linea(m.round), m.detail ? linea(m.detail) : null];
  const d = new Date(m.date);
  const dia = largaFmt.format(d).replace(',', '').replace(/^./, (c) => c.toUpperCase());
  if (m.status === 'postergado') return [cuando('Postergado'), linea(m.round)];
  const aConfirmar = horaAConfirmar(m.date);
  return [
    cuando(aConfirmar ? dia : `${dia}, ${horaFmt.format(d)}`),
    linea(aConfirmar ? `${m.round}, hora a confirmar` : m.round),
    m.venue ? linea(m.venue) : null,
    linea(faltan(m)),
  ];
}

// Elección de la persona entre un dibujo y otro (el marcador en vivo vuelve a dibujar).
let vista = null; // 'primero' (en vivo o último), 'proximo' o el id de un partido de la racha
let ultimaLlamada = null;

if (typeof document !== 'undefined') {
  // Al volver a la pestaña puede haber cambiado el día: los "días faltan" se ponen al día.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ultimaLlamada) renderDuelo(...ultimaLlamada); });
}

export function renderDuelo(container, meta, fixtures) {
  ultimaLlamada = [container, meta, fixtures];
  const club = clubActual();
  // Sin club, la portada es el partido más cercano de la liga.
  const matches = club ? fixtures?.matches ?? [] : fixtures?.league?.matches ?? [];
  const { enJuego, ultimo, proximo } = partidosDuelo(matches);
  const primero = enJuego ?? (club ? ultimo : proximo ? null : ultimo);
  const elegido = matches.find((x) => x.id === vista) ?? null;
  const m = elegido
    ?? (vista === 'proximo' && proximo ? proximo : vista === 'primero' && primero ? primero : enJuego ?? proximo ?? ultimo);
  if (!m) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const conFoco = container.contains(document.activeElement) ? document.activeElement.dataset.vista ?? null : null;
  const { local, visita } = coloresDuelo(m.home.id, m.away.id);
  const conMarcador = m.score && ['en-juego', 'finalizado'].includes(m.status);

  const boton = (clave, texto, activo) => {
    const b = el('button', { type: 'button', 'data-vista': clave, 'aria-pressed': String(activo) }, texto);
    b.addEventListener('click', () => {
      vista = clave;
      renderDuelo(container, meta, fixtures);
    });
    return b;
  };
  const opciones = primero && proximo
    ? el('div', { class: 'duelo-vistas', role: 'group', 'aria-label': 'Qué partido ver' },
      boton('primero', enJuego ? 'En vivo' : 'Último', m === primero), boton('proximo', 'Próximo', m === proximo))
    : null;

  const lado = (t, cual, valor) => pintarLado(el('div', { class: `duelo-lado duelo-lado--${cual}` },
    el('div', { class: 'duelo-fila' }, escudo(t, { grande: true }),
      conMarcador ? el('span', { class: 'duelo-numero' }, String(valor)) : null),
    el('span', { class: 'duelo-nombre' }, t.name)), cual === 'local' ? local : visita);
  const golesLocal = conMarcador ? goles(m, 'home') : '';
  const golesVisita = conMarcador ? goles(m, 'away') : '';
  const porJugar = !conMarcador;
  const accion = porJugar
    ? el('button', { type: 'button', class: 'duelo-boton', 'data-vista': 'agendar' }, 'Agendar')
    : el('a', { class: 'duelo-boton', href: './html/partidos.html' }, 'Partidos');
  if (porJugar) {
    const competencia = [meta?.competition?.name, meta?.competition?.phase].filter(Boolean).join(' ');
    accion.addEventListener('click', () => agendarPartido(m, competencia));
  }

  const titulo = conMarcador
    ? `${m.home.name} ${m.score.home}, ${m.away.name} ${m.score.away}`
    : `${m.home.name} contra ${m.away.name}, ${largaFmt.format(new Date(m.date))}`;

  container.setAttribute('aria-busy', 'false');
  container.replaceChildren(
    el('h2', { class: 'visually-hidden', id: 'duelo-titulo' }, titulo),
    ...(opciones ? [opciones] : []),
    pintarLado(el('div', { class: 'duelo-franja', 'data-gana': (conMarcador && vaGanando(m.score)) || 'empate' },
      pintarLado(el('div', { class: 'duelo-corte', 'aria-hidden': 'true' }), visita),
      lado(m.home, 'local', m.score?.home), lado(m.away, 'visita', m.score?.away)), local),
    ...(golesLocal || golesVisita ? [el('div', { class: 'duelo-goles' }, el('p', {}, golesLocal), el('p', {}, golesVisita))] : []),
    el('div', { class: 'duelo-pie' }, el('p', {}, pie(m)), accion));
  for (const img of container.querySelectorAll('.escudo')) img.loading = 'eager';
  container.hidden = false;
  if (conFoco) container.querySelector(`[data-vista="${conFoco}"]`)?.focus({ preventScroll: true });
}

// Desde la racha (renderTablero.js): muestra ese partido en la portada.
export function mostrarEnDuelo(m) {
  if (!ultimaLlamada) return;
  vista = m.id;
  const [container] = ultimaLlamada;
  renderDuelo(...ultimaLlamada);
  if (container.offsetParent) container.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// ---------------------------------------------------------------------------
// La fecha: un renglón por partido, con el color de cada equipo en la punta
// ---------------------------------------------------------------------------

let ronda = null;
let todas = false;
// Partidos a la vista antes de "Ver los N partidos" (también en .tiras, _duelo.scss).
const A_LA_VISTA = 5;

function centro(m) {
  if (m.status === 'en-juego') {
    return [el('strong', {}, `${m.score?.home ?? 0} - ${m.score?.away ?? 0}`),
      el('span', { class: 'tira-vivo', 'data-reloj': m.id, 'data-reloj-corto': '' }, textoEnJuego(m, true))];
  }
  if (m.status === 'finalizado' && m.score) return [el('strong', {}, `${m.score.home} - ${m.score.away}`), el('span', {}, 'Final')];
  if (m.status === 'postergado') return [el('span', {}, 'Poster-'), el('span', {}, 'gado')];
  if (m.status === 'suspendido') return [el('span', {}, 'Suspen-'), el('span', {}, 'dido')];
  const d = new Date(m.date);
  return [el('strong', {}, cortaFmt.format(d)), horaAConfirmar(m.date) ? null : el('span', {}, horaFmt.format(d))];
}

function tira(m) {
  // Cada uno con su color principal (acá no se tocan: no hace falta el alternativo del visitante).
  const c = { local: coloresDuelo(m.home.id, m.away.id).local, visita: coloresDuelo(m.away.id, m.home.id).local };
  const lado = (t, cual) => pintarLado(el('span', { class: `tira-lado tira-lado--${cual}` },
    escudo(t), el('abbr', { title: t.name }, t.shortName ?? t.name)), c[cual]);
  return el('li', { class: 'tira', 'data-gana': m.score ? vaGanando(m.score) : null },
    lado(m.home, 'local'), el('span', { class: 'tira-centro' }, centro(m)), lado(m.away, 'visita'));
}

export function renderFecha(container, fixtures, { prode = false } = {}) {
  const orden = [...(fixtures?.league?.matches ?? [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  const rondas = agruparPorRonda(orden);
  container.hidden = !rondas.length;
  if (!rondas.length) {
    container.replaceChildren();
    return;
  }
  const clubId = clubActual()?.id;
  const guardada = rondas.findIndex((r) => r.ronda === ronda);
  const i = guardada >= 0 ? guardada : rondaInicial(rondas);
  const conFoco = container.contains(document.activeElement) ? document.activeElement.dataset.paso ?? null : null;
  const flecha = (paso, etiqueta) => {
    const destino = rondas[i + paso];
    const b = el('button', { type: 'button', class: 'fecha-flecha', 'data-paso': paso, 'aria-label': etiqueta, disabled: !destino }, paso < 0 ? '‹' : '›');
    b.addEventListener('click', () => {
      ronda = destino.ronda;
      renderFecha(container, fixtures, { prode });
    });
    return b;
  };
  const delClub = (m) => Boolean(clubId) && (m.home.id === clubId || m.away.id === clubId);
  const partidos = [...rondas[i].partidos].sort((a, b) => delClub(b) - delClub(a));
  container.replaceChildren(
    el('div', { class: 'fecha-cabecera' },
      el('h2', { class: 'fecha-titulo', id: 'fecha-titulo', 'aria-live': 'polite' }, rondas[i].ronda),
      flecha(-1, 'Fecha anterior'), flecha(1, 'Fecha siguiente')),
    el('ul', { class: 'tiras', 'aria-labelledby': 'fecha-titulo' }, partidos.map(tira)));
  const lista = container.querySelector('.tiras');
  const acciones = [];
  if (partidos.length > A_LA_VISTA) {
    const b = el('button', { type: 'button', 'data-paso': 'todas' });
    const pintar = () => {
      lista.classList.toggle('tiras--todas', todas);
      b.setAttribute('aria-expanded', String(todas));
      b.textContent = todas ? 'Ver menos' : `Ver los ${partidos.length} partidos`;
    };
    b.addEventListener('click', () => { todas = !todas; pintar(); });
    pintar();
    acciones.push(b);
  }
  if (prode) acciones.push(el('a', { href: './html/prode.html' }, 'Pronosticar en el Prode'));
  if (acciones.length) container.append(el('div', { class: 'fecha-acciones' }, acciones));
  if (conFoco) container.querySelector(`[data-paso="${conFoco}"]`)?.focus({ preventScroll: true });
}

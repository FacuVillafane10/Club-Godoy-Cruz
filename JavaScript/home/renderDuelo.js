// Portada del celular: el partido partido en dos, cada mitad con el color de un equipo. Muestra el
// que se juega (el corte se corre hacia el que va perdiendo), el próximo o el último. En escritorio
// no se ve (sass/partials/_duelo.scss): ahí siguen el tablero y el bloque del próximo partido.
import { CONFIG } from './config.js';
import { el, escudo } from './dom.js';
import { agendarPartido } from '../lib/agendar.js';
import { coloresDuelo, diasHasta, partidosDuelo, rondaInicial, vaGanando } from '../lib/duelo.js';
import { abrirFicha, tieneFicha } from '../lib/abrir-ficha.js';
import { competenciaDe, metaDe, rondaDe } from '../lib/copas.js';
import { textoEnJuego } from '../lib/envivo.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agruparPorRonda } from '../lib/partidos-dia.js';
import { clubActual } from '../lib/club.js';

const fmt = (opciones) => new Intl.DateTimeFormat(CONFIG.locale, { ...opciones, timeZone: CONFIG.timeZone });
const diaFmt = fmt({ day: 'numeric' });
const mesFmt = fmt({ month: 'long' });
const cortaFmt = fmt({ day: 'numeric', month: 'numeric' });
const largaFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const horaFmt = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const pintarLado = (nodo, { fondo, tinta }) => {
  nodo.style.setProperty('--fondo', fondo);
  nodo.style.setProperty('--tinta', tinta);
  return nodo;
};

const largo = (nombre) => (nombre.length <= 11 ? 'corto' : nombre.length <= 16 ? 'medio' : 'largo');

const goles = (m, cual) => (m.goals ?? []).filter((g) => g.team === cual)
  .map((g) => `${g.player.replace(/^[A-ZÁÉÍÓÚÑ]\. /, '')} ${g.minute}${g.penalty ? ' (p)' : ''}${g.ownGoal ? ' (ec)' : ''}`)
  .join(', ');

const dato = (grande, chico, clase = '') => el('p', { class: `duelo-dato${clase}` },
  el('span', { class: 'duelo-dato-grande' }, String(grande)), chico ? el('span', { class: 'duelo-dato-chico' }, chico) : null);

// "Faltan 33 días", con el número en grande.
const cuenta = (dias) => el('p', { class: 'duelo-dato duelo-dato--cuenta' },
  el('span', { class: 'duelo-dato-chico' }, 'Faltan'), el('span', { class: 'duelo-dato-grande' }, String(dias)),
  el('span', { class: 'duelo-dato-chico' }, 'días'));

// Antes del partido: la fecha arriba y cuánto falta abajo.
function datosPrevia(m) {
  const d = new Date(m.date);
  const hora = horaAConfirmar(m.date) ? null : horaFmt.format(d);
  const faltan = diasHasta(m.date, new Date(), CONFIG.timeZone);
  return [
    dato(diaFmt.format(d), `de ${mesFmt.format(d)}`),
    faltan > 1 ? cuenta(faltan) : dato(faltan ? 'Mañana' : 'Hoy', hora, ' duelo-dato--texto'),
  ];
}

function pie(m) {
  const ronda = rondaDe(m);
  if (m.status === 'en-juego') return el('span', { 'data-reloj': m.id }, textoEnJuego(m));
  if (m.status === 'finalizado') return el('span', {}, m.detail ? `${ronda}. ${m.detail}` : `${ronda}, final`);
  if (m.status === 'postergado') return el('span', {}, `${ronda}, postergado`);
  const hora = horaAConfirmar(m.date) ? 'hora a confirmar' : `${horaFmt.format(new Date(m.date))} h`;
  return el('span', {}, `${ronda}, ${hora}`, m.venue ? el('span', { class: 'duelo-cancha' }, m.venue) : null);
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
    document.documentElement.style.removeProperty('--barra');
    return;
  }

  const conFoco = container.contains(document.activeElement) ? document.activeElement.dataset.vista ?? null : null;
  const { local, visita } = coloresDuelo(m.home.id, m.away.id);
  const conMarcador = m.score && ['en-juego', 'finalizado'].includes(m.status);
  const [datoLocal, datoVisita] = conMarcador ? [dato(m.score.home), dato(m.score.away)] : datosPrevia(m);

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

  const nombre = (t) => el('span', { class: `duelo-nombre duelo-nombre--${largo(t.name)}` }, t.name);
  const golesDe = (cual) => {
    const texto = conMarcador ? goles(m, cual) : '';
    return texto ? el('p', { class: 'duelo-goles' }, texto) : null;
  };
  const porJugar = !conMarcador;
  // La ficha: el botón principal si ya se juega o terminó; si falta, un link al lado de Agendar.
  const botonFicha = (cls) => {
    const b = el('button', { type: 'button', class: cls, 'data-vista': 'ficha' }, 'Ver ficha');
    b.addEventListener('click', () => abrirFicha(m, metaDe(m, meta)));
    return b;
  };
  const conFicha = tieneFicha(m, metaDe(m, meta));
  const accion = porJugar
    ? el('button', { type: 'button', class: 'duelo-boton', 'data-vista': 'agendar' }, 'Agendar')
    : conFicha ? botonFicha('duelo-boton') : el('a', { class: 'duelo-boton', href: './html/partidos.html' }, 'Partidos');
  if (porJugar) {
    const competencia = competenciaDe(m, [meta?.competition?.name, meta?.competition?.phase].filter(Boolean).join(' '));
    accion.addEventListener('click', () => agendarPartido(m, competencia));
  }

  const titulo = conMarcador
    ? `${m.home.name} ${m.score.home}, ${m.away.name} ${m.score.away}`
    : `${m.home.name} contra ${m.away.name}, ${largaFmt.format(new Date(m.date))}`;

  container.dataset.gana = (conMarcador && vaGanando(m.score)) || 'empate';
  pintarLado(container, local);
  document.documentElement.style.setProperty('--barra', local.fondo);
  // En el celular la barra del sistema sigue el color de la mitad de arriba.
  if (matchMedia('(max-width: 767.98px)').matches) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', local.fondo);
  container.setAttribute('aria-busy', 'false');
  container.replaceChildren(
    el('h2', { class: 'visually-hidden', id: 'duelo-titulo' }, titulo),
    pintarLado(el('div', { class: 'duelo-corte', 'aria-hidden': 'true' }), visita),
    el('div', { class: 'duelo-local' },
      el('div', { class: 'duelo-cabecera' }, nombre(m.home), golesDe('home')),
      el('div', { class: 'duelo-fila' }, escudo(m.home, { grande: true }) ?? el('span'), datoLocal)),
    pintarLado(el('div', { class: 'duelo-visita' },
      el('div', { class: 'duelo-fila' }, datoVisita, escudo(m.away, { grande: true }) ?? el('span')),
      el('div', { class: 'duelo-cabecera' }, nombre(m.away), golesDe('away')),
      el('div', { class: 'duelo-pie' }, pie(m), porJugar && conFicha ? botonFicha('duelo-ficha') : null, accion)), visita));
  container.classList.toggle('duelo--con-vistas', Boolean(opciones));
  if (opciones) container.append(opciones);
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

// Con un grupo del prode en este navegador, el link dice cuántos pronósticos faltan. Sale de lo último
// que se vio del grupo (sin pedirle nada al servidor); sin grupos no se baja ni el módulo.
async function avisarFaltantes(link, partidos) {
  try {
    if (!localStorage.getItem('prode-grupos')) return;
    const [{ copiaDe, grupoActual }, { pendientes }] = await Promise.all([import('../prode/api.js'), import('../lib/prode.js')]);
    const grupo = grupoActual();
    const copia = grupo && copiaDe(grupo);
    const p = copia && pendientes(agruparPorRonda(partidos), copia.mios, Date.now(), copia.cierres);
    if (p?.faltan) link.textContent = `Prode: te ${p.faltan === 1 ? 'falta 1 pronóstico' : `faltan ${p.faltan} pronósticos`}`;
  } catch { /* queda el link de siempre */ }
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
  // Mientras el fixture es provisorio (de Promiedos) el servidor no acepta pronósticos.
  const sinAbrir = orden.every((m) => m.provisional);
  if (prode) {
    acciones.push(sinAbrir
      ? el('p', { class: 'fecha-nota' }, 'El ', el('a', { href: './html/prode.html' }, 'Prode'), ' abre cuando se confirmen los horarios')
      : el('a', { href: './html/prode.html' }, 'Pronosticar en el Prode'));
    if (!sinAbrir) avisarFaltantes(acciones.at(-1), orden.filter((m) => !m.provisional));
  }
  if (acciones.length) container.append(el('div', { class: 'fecha-acciones' }, acciones));
  if (conFoco) container.querySelector(`[data-paso="${conFoco}"]`)?.focus({ preventScroll: true });
}

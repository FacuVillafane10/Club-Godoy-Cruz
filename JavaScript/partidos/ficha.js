// Ventana con la ficha de un partido: marcador, canal, cancha, árbitro, incidencias, estadísticas,
// formaciones e historial. La abren Partidos e Inicio (lib/abrir-ficha.js); los datos salen de
// lib/ficha.js. Mientras el partido se juega, se actualiza sola. Clases con prefijo fp-: .ficha es de Plantel.
// Abierta, la dirección lleva ?partido=… (lib/link-ficha.js): Atrás la cierra y el link se puede pasar.
import { CONFIG } from '../home/config.js';
import { el, escudo, esClub, icono } from '../home/dom.js';
import { cargarFicha } from '../lib/ficha.js';
import { textoEnJuego } from '../lib/envivo.js';
import { horaAConfirmar } from '../lib/ics.js';
import {
  compartirLink, conPartido, linkParaCompartir, partidoPedido, sinPartido, textoCompartir,
} from '../lib/link-ficha.js';
import { contar } from '../lib/visitas.js';

const INTERVALO = 30 * 1000;
const EMPEZADO = ['en-juego', 'finalizado'];

const fechaFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: CONFIG.timeZone });
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone });
const cruceFmt = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: CONFIG.timeZone });

let dialogo = null;
let abierta = null; // { m, meta, ficha, timer }: la que se está viendo
let ultima = null; // { m, meta }: la última que se abrió (Adelante la vuelve a abrir)
// true si abrir la ficha sumó una entrada al historial (?partido=…): al cerrarla se vuelve atrás.
// Si llegó con el link (o con Adelante), la entrada ya estaba: al cerrar se saca el ?partido=.
let empujada = false;
let aviso = null; // texto para lectores de pantalla al compartir (role=status)

function armar() {
  const d = el('dialog', { class: 'fp', 'aria-labelledby': 'fp-titulo' });
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => {
    const id = abierta?.m.id;
    clearTimeout(abierta?.timer);
    clearTimeout(abierta?.copiado);
    abierta = null;
    if (id !== undefined && partidoPedido(location.href) === String(id)) {
      if (empujada) history.back();
      else history.replaceState(history.state, '', sinPartido(location.href));
    }
    empujada = false;
    // Si la lista se redibujó con la ficha abierta, el botón que la abrió ya no está: el foco va al nuevo.
    if (document.activeElement === document.body) {
      document.querySelector(`.partidos-panel:not([hidden]) [data-ficha="${CSS.escape(id ?? '')}"]`)?.focus({ preventScroll: true });
    }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && abierta?.pausada) actualizar(abierta); });
  // Atrás (o Adelante) cambió el ?partido= de la dirección: se cierra la ficha o se vuelve a abrir.
  window.addEventListener('popstate', () => {
    const pedido = partidoPedido(location.href);
    if (d.open) {
      if (pedido === String(abierta?.m.id)) return;
      empujada = false;
      d.close();
    } else if (ultima && pedido === String(ultima.m.id)) {
      mostrarFicha(ultima.m, ultima.meta, { desdeDireccion: true });
    }
  });
  aviso = el('p', { class: 'visually-hidden', role: 'status' });
  document.body.append(d);
  return d;
}

const seccion = (titulo, ...contenido) => el('section', { class: 'fp-seccion' },
  el('h3', { class: 'fp-subtitulo' }, titulo), ...contenido);

function cabecera(m, meta, estado) {
  const { status, score } = estado;
  const jugado = EMPEZADO.includes(status) && score;
  const d = new Date(m.date);
  const cerrar = el('button', { type: 'button', class: 'club-cerrar', 'aria-label': 'Cerrar' }, '×');
  cerrar.addEventListener('click', () => dialogo.close());
  const copiado = abierta?.copiado != null;
  const compartir = el('button', { type: 'button', class: 'fp-compartir' },
    icono('arrow-up-from-bracket'), el('span', {}, copiado ? 'Link copiado' : 'Compartir'));
  compartir.addEventListener('click', () => compartirFicha(abierta));
  const equipo = (t) => el('div', { class: `fp-equipo${esClub(t) ? ' es-club' : ''}` }, escudo(t), el('span', {}, t.name));
  const situacion = {
    'en-juego': () => textoEnJuego(estado),
    finalizado: () => m.detail ?? 'Final',
    postergado: () => 'Postergado',
    suspendido: () => 'Suspendido',
  }[status]?.();
  return [
    el('div', { class: 'fp-cabecera' },
      el('p', { class: 'fp-torneo' }, [meta.competition?.name, m.round].filter(Boolean).join(' · ')),
      el('div', { class: 'fp-acciones' }, compartir, cerrar)),
    el('h2', { id: 'fp-titulo', class: 'visually-hidden' }, jugado
      ? `${m.home.name} ${score.home}, ${m.away.name} ${score.away}` : `${m.home.name} contra ${m.away.name}`),
    el('div', { class: 'fp-marcador', 'aria-hidden': 'true' },
      equipo(m.home),
      el('p', { class: `fp-resultado${jugado ? '' : ' fp-resultado--hora'}` },
        jugado ? `${score.home} - ${score.away}` : horaAConfirmar(m.date) ? 'A conf.' : horaFmt.format(d)),
      equipo(m.away)),
    situacion ? el('p', { class: `fp-estado${status === 'en-juego' ? ' fp-estado--vivo' : ''}` }, situacion) : null,
  ];
}

function datos(m, ficha, estado) {
  const d = new Date(m.date);
  const hora = horaAConfirmar(m.date) ? 'hora a confirmar' : `${horaFmt.format(d)} h`;
  const terminado = estado.status === 'finalizado';
  const filas = [
    ['Cuándo', `${fechaFmt.format(d)}, ${hora}`],
    // Terminado el partido, el canal ya no sirve.
    ['Dónde verlo', terminado ? null : ficha?.canales.join(', ') || (ficha && !EMPEZADO.includes(estado.status) ? 'Canal a confirmar' : null)],
    ['Cancha', ficha?.estadio ?? m.venue],
    ['Árbitro', ficha?.arbitro],
  ].filter(([, valor]) => valor);
  return el('dl', { class: 'fp-datos' }, filas.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
}

const TEXTOS = {
  gol: 'Gol', 'gol-penal': 'Gol de penal', 'en-contra': 'Gol en contra', 'penal-errado': 'Penal errado',
  amarilla: 'Amarilla', roja: 'Roja', cambio: 'Cambio',
};
const ACLARACION = { 'gol-penal': ' (p)', 'en-contra': ' (e.c.)', 'penal-errado': ' (penal errado)' };

function marca(tipo) {
  const dibujo = ['gol', 'gol-penal', 'en-contra'].includes(tipo) ? icono('futbol')
    : el('span', { class: `fp-marca fp-marca--${tipo}`, 'aria-hidden': 'true' }, { cambio: '⇄', 'penal-errado': '×' }[tipo] ?? null);
  return [dibujo, el('span', { class: 'visually-hidden' }, `${TEXTOS[tipo]}: `)];
}

function incidencias(ficha, m) {
  // Con las formaciones a la vista, los cambios se leen ahí.
  const lista = ficha.formaciones ? ficha.incidencias.filter((i) => i.tipo !== 'cambio') : ficha.incidencias;
  if (!lista.length) return null;
  return seccion('Incidencias', el('ol', { class: 'fp-incidencias' }, lista.map((i) => el('li', { class: `fp-incidencia fp-incidencia--${i.lado}` },
    el('span', { class: 'fp-minuto' }, i.minuto),
    el('span', { class: 'fp-suceso' }, ...marca(i.tipo),
      el('span', {}, i.jugador, ACLARACION[i.tipo] ?? null,
        i.otro ? el('small', {}, i.tipo === 'cambio' ? ` por ${i.otro}` : ` (asistencia de ${i.otro})`) : null),
      el('span', { class: 'visually-hidden' }, `, ${m[i.lado].name}`))))));
}

function estadisticas(ficha, m) {
  if (!ficha.estadisticas.length) return null;
  return seccion('Estadísticas', el('table', { class: 'fp-estadisticas' },
    el('thead', { class: 'visually-hidden' }, el('tr', {},
      el('th', { scope: 'col' }, m.home.name), el('th', { scope: 'col' }, 'Dato'), el('th', { scope: 'col' }, m.away.name))),
    el('tbody', {}, ficha.estadisticas.map((e) => {
      const barra = el('span', { class: 'fp-barra', 'aria-hidden': 'true' }, el('span', {}));
      barra.firstChild.style.width = `${e.parte}%`;
      return el('tr', {}, el('td', {}, e.home), el('th', { scope: 'row' }, e.nombre, barra), el('td', {}, e.away));
    }))));
}

function jugador(j, propias) {
  const suyas = propias.filter((i) => i.jugador === j.nombre && !['cambio', 'penal-errado'].includes(i.tipo));
  const cambio = (clase, texto, minuto) => el('span', { class: `fp-cambio fp-cambio--${clase}` },
    el('span', { 'aria-hidden': 'true' }, clase === 'entra' ? '↑' : '↓'), el('span', { class: 'visually-hidden' }, texto), ` ${minuto}`);
  return el('li', {},
    el('span', { class: 'fp-numero' }, j.numero),
    el('span', { class: 'fp-jugador' }, j.nombre, ' ',
      ...suyas.flatMap((i) => [...marca(i.tipo), ACLARACION[i.tipo] ? `${ACLARACION[i.tipo]} ` : null]),
      j.entra !== null ? cambio('entra', 'Entró', j.entra) : null,
      j.sale !== null ? cambio('sale', 'Salió', j.sale) : null));
}

function formaciones(ficha, m) {
  if (!ficha.formaciones) return null;
  const lado = (cual) => {
    const f = ficha.formaciones[cual];
    // Un gol en contra suma para el otro equipo, pero va al lado del jugador que lo hizo.
    const propias = ficha.incidencias.filter((i) => (i.lado === cual) !== (i.tipo === 'en-contra'));
    const grupo = (titulo, js) => [el('h5', {}, titulo), el('ul', {}, js.map((j) => jugador(j, propias)))];
    return el('div', { class: 'fp-formacion' },
      el('h4', {}, m[cual].name, f?.esquema ? el('span', {}, ` ${f.esquema}`) : null),
      ...(f ? [...f.lineas.flatMap((l) => grupo(l.titulo, l.jugadores)), ...(f.suplentes.length ? grupo('Suplentes', f.suplentes) : [])]
        : [el('p', {}, 'Sin confirmar.')]));
  };
  return seccion('Formaciones', el('div', { class: 'fp-formaciones' }, lado('home'), lado('away')));
}

function historial(ficha, m) {
  const h = ficha.historial;
  if (!h) return null;
  const dato = (n, texto) => el('div', {}, el('dt', {}, texto), el('dd', {}, n));
  return seccion(h.cruces.length === 1 ? 'El último cruce' : `Los últimos ${h.cruces.length} cruces`,
    h.cruces.length > 1 ? el('dl', { class: 'fp-balance' },
      dato(h.home, `Ganó ${m.home.name}`), dato(h.empates, h.empates === 1 ? 'Empate' : 'Empates'), dato(h.away, `Ganó ${m.away.name}`)) : null,
    el('ol', { class: 'fp-cruces' }, h.cruces.map((c) => el('li', {},
      el('span', { class: 'fp-cruce-fecha' }, `${cruceFmt.format(new Date(`${c.fecha}T12:00:00-03:00`))} · ${c.torneo}`),
      el('span', {}, `${c.home} `, el('strong', {}, `${c.score.home} - ${c.score.away}`), ` ${c.away}`)))));
}

function dibujar({ m, meta, ficha, error }) {
  // Lo último que se sabe: lo de la ficha o, si no pidió a ESPN, lo del partido (que sigue el marcador en vivo).
  const estado = ficha?.estado ?? { status: m.status, score: m.score, clock: m.clock ?? null };
  const conFoco = dialogo.contains(document.activeElement);
  const lugar = dialogo.scrollTop;
  const cuerpo = [];
  if (error) {
    const reintentar = el('button', { type: 'button', class: 'fixture-agendar' }, 'Reintentar');
    reintentar.addEventListener('click', () => { abierta.error = false; dibujar(abierta); actualizar(abierta); });
    cuerpo.push(el('p', { class: 'fp-aviso', role: 'alert' }, 'No se pudo traer el detalle del partido.'), reintentar);
  } else if (!ficha) {
    cuerpo.push(el('p', { class: 'fp-aviso', role: 'status' }, 'Cargando el detalle…'));
  } else {
    cuerpo.push(incidencias(ficha, m), estadisticas(ficha, m), formaciones(ficha, m), historial(ficha, m));
    if (ficha.incompleta) cuerpo.push(el('p', { class: 'fp-aviso' }, 'Una parte del detalle no se pudo traer. Probá de nuevo en un rato.'));
    else if (!ficha.formaciones && estado.status === 'programado') {
      cuerpo.push(el('p', { class: 'fp-aviso' }, 'Las formaciones aparecen acá cerca de una hora antes del partido, si la liga las publica.'));
    }
  }
  const enfocado = document.activeElement?.classList.contains('fp-compartir') ? '.fp-compartir' : '.club-cerrar';
  dialogo.replaceChildren(...[...cabecera(m, meta, estado), datos(m, ficha, estado), ...cuerpo, aviso].filter(Boolean));
  dialogo.scrollTop = lugar;
  if (conFoco) dialogo.querySelector(enfocado).focus({ preventScroll: true });
}

async function actualizar(vista) {
  vista.pausada = false;
  clearTimeout(vista.timer);
  try {
    vista.ficha = await cargarFicha(vista.m, vista.meta, { previa: vista.ficha?.promiedos ?? null });
    vista.error = false;
  } catch (err) {
    console.warn('Ficha del partido:', err.message);
    // Con algo ya en pantalla se deja como está y se vuelve a intentar.
    vista.error = !vista.ficha;
  }
  if (abierta !== vista) return; // se cerró o se abrió otra mientras tanto
  dibujar(vista);
  const status = vista.ficha?.estado?.status ?? vista.m.status;
  if (status !== 'en-juego') return;
  vista.timer = setTimeout(() => {
    if (document.hidden) vista.pausada = true;
    else actualizar(vista);
  }, INTERVALO);
}

// Celular: el menú de compartir del teléfono. Compu: copia el link y el botón dice "Link copiado"
// un momento. Si no se puede copiar, el link queda a la vista para copiarlo a mano.
async function compartirFicha(vista) {
  const url = linkParaCompartir(location.href, vista.m.id, CONFIG.siteRoot);
  const resultado = await compartirLink({ url, titulo: document.title, texto: textoCompartir(vista.m) });
  if (resultado === 'compartido' || resultado === 'copiado') contar('compartir ficha');
  if (resultado === 'fallo') {
    window.prompt('Copiá el link del partido:', url);
    return;
  }
  if (resultado !== 'copiado' || abierta !== vista) return;
  clearTimeout(vista.copiado);
  vista.copiado = setTimeout(() => {
    vista.copiado = null;
    aviso.textContent = '';
    if (abierta === vista) dibujar(vista);
  }, 3000);
  dibujar(vista);
  aviso.textContent = 'Link del partido copiado.';
}

// La dirección pasa a llevar ?partido=… Con desdeDireccion (se abrió por el link o con Adelante)
// ya lo tiene.
function marcarDireccion(m, desdeDireccion) {
  if (desdeDireccion || partidoPedido(location.href) === String(m.id)) return;
  const url = conPartido(location.href, m.id);
  if (empujada) history.replaceState(history.state, '', url);
  else {
    history.pushState(history.state, '', url);
    empujada = true;
  }
}

export function mostrarFicha(m, meta, { desdeDireccion = false } = {}) {
  dialogo ??= armar();
  clearTimeout(abierta?.timer);
  clearTimeout(abierta?.copiado);
  if (aviso) aviso.textContent = '';
  abierta = { m, meta, ficha: null, error: false, timer: null, pausada: false, copiado: null };
  ultima = { m, meta };
  marcarDireccion(m, desdeDireccion);
  dibujar(abierta);
  if (!dialogo.open) {
    dialogo.showModal();
    // El foco arranca en Cerrar, como antes de sumar Compartir (Enter no abre el menú de compartir).
    dialogo.querySelector('.club-cerrar').focus({ preventScroll: true });
  }
  dialogo.scrollTop = 0;
  actualizar(abierta);
}

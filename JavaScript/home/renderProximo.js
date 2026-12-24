// Próximo partido destacado en la portada: rival, día, hora, cancha, cuenta regresiva y Agendar.
// Si no hay club o el club no juega la temporada, muestra el aviso (si hay).
import { CONFIG } from './config.js';
import { el, escudo, esClub } from './dom.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agendarPartido } from '../lib/agendar.js';
import { abrirFicha, tieneFicha } from '../lib/abrir-ficha.js';
import { competenciaDe, metaDe, rondaDe } from '../lib/copas.js';
import { textoEnJuego } from '../lib/envivo.js';

const fechaFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: CONFIG.timeZone,
});
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone,
});
const diaFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timeZone }); // AAAA-MM-DD

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// "Faltan 3 días y 4 horas", "Hoy, 22:00", "Mañana, 19:00".
export function cuentaRegresiva(iso, ahora = new Date()) {
  const d = new Date(iso);
  const hoy = diaFmt.format(ahora);
  const manana = diaFmt.format(new Date(ahora.getTime() + 86400000));
  const dia = diaFmt.format(d);
  const sinHora = horaAConfirmar(iso);
  if (dia === hoy) return sinHora ? 'Es hoy' : `Hoy, ${horaFmt.format(d)}`;
  if (dia === manana) return sinHora ? 'Es mañana' : `Mañana, ${horaFmt.format(d)}`;
  const min = Math.max(0, Math.round((d - ahora) / 60000));
  const dias = Math.floor(min / 1440);
  const horas = Math.floor((min % 1440) / 60);
  return horas && !sinHora
    ? `Faltan ${plural(dias, 'día', 'días')} y ${plural(horas, 'hora', 'horas')}`
    : `Faltan ${plural(dias, 'día', 'días')}`;
}

// El partido en juego o el próximo del club; null si no queda ninguno. Un postergado sin fecha nueva
// conserva la vieja: si ya pasó no es el próximo.
export function elegirProximo(matches, { omitirEnJuego = false, ahora = Date.now() } = {}) {
  const orden = [...matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  return (omitirEnJuego ? null : orden.find((m) => m.status === 'en-juego'))
    ?? orden.find((m) => !['finalizado', 'en-juego', 'suspendido'].includes(m.status)
      && !(m.status === 'postergado' && new Date(m.date) < ahora))
    ?? null;
}

function equipo(team) {
  return el('span', { class: `proximo-equipo${esClub(team) ? ' es-club' : ''}` },
    escudo(team), el('span', { class: 'proximo-nombre' }, team.name));
}

let reloj = null;
// La cuenta regresiva no se recalcula con la pestaña oculta; al volver se pone al día enseguida.
let alVolver = null;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) alVolver?.(); });
}

// "del Apertura 2027" (la fase con nombre) o "de la Primera Nacional 2027" (torneo anual, la
// fase es solo el año). Las ligas argentinas son femeninas: la Liga Profesional, la Nacional.
function delTorneo(meta) {
  const { name, phase } = meta.competition ?? {};
  if (phase && /\D/.test(phase)) return `del ${phase}`;
  return `de la ${[name ?? 'liga', phase ?? meta.season].filter(Boolean).join(' ')}`;
}

// Club que juega la liga, pero la liga todavía no tiene partidos cargados (el fixture no salió):
// el texto lo dice y, apenas el workflow baje el fixture, el bloque pasa a ser el partido.
export function textoSinFixture(meta, nombreClub, formatoDia = (d) => fechaFmt.format(new Date(`${d}T12:00:00-03:00`))) {
  const empieza = meta.startsAt ? ` El torneo empieza el ${formatoDia(meta.startsAt)}.` : '';
  return {
    titulo: `El fixture ${delTorneo(meta)} todavía no salió.`,
    detalle: `Apenas se publique, acá vas a ver el próximo partido de ${nombreClub}.${empieza}`,
  };
}

function bloqueAviso(container, textos, accion) {
  container.hidden = false;
  container.append(
    el('div', { class: 'proximo-bastones', 'aria-hidden': 'true' }),
    el('div', { class: 'proximo-cuerpo' },
      el('h2', { class: 'proximo-etiqueta' }, 'Próximo partido'),
      ...textos,
      el('p', { class: 'proximo-acciones' },
        el('a', { class: 'proximo-boton', href: accion.href }, accion.texto))));
}

// omitirEnJuego: el partido en juego ya está en el tablero de la portada; acá va el siguiente.
export function renderProximo(container, meta, fixtures, { omitirEnJuego = false } = {}) {
  container.replaceChildren();
  clearInterval(reloj);
  alVolver = null;
  container.hidden = true;
  if (!meta || !fixtures) return;

  // Sin club en la temporada: el aviso ocupa el lugar del partido.
  if (meta.team === null) {
    if (!meta.notice) return;
    bloqueAviso(container, [el('p', { class: 'proximo-aviso' }, meta.notice)],
      { href: './html/partidos.html#primera', texto: 'Ver los partidos de la Primera' });
    return;
  }

  // El club juega la liga, pero todavía no hay ningún partido cargado.
  if (!fixtures.matches.length && !(fixtures.league?.matches ?? []).length) {
    const { titulo, detalle } = textoSinFixture(meta, meta.team.name);
    bloqueAviso(container, [el('p', { class: 'proximo-aviso' }, titulo), el('p', { class: 'proximo-detalle-aviso' }, detalle)],
      { href: '#temporada', texto: `Ver la tabla de la ${meta.competition?.name ?? 'liga'}` });
    return;
  }

  const m = elegirProximo(fixtures.matches, { omitirEnJuego });
  if (!m) return;

  const enJuego = m.status === 'en-juego';
  const d = new Date(m.date);
  const sinHora = horaAConfirmar(m.date);
  const competencia = competenciaDe(m, [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' '));
  const centro = enJuego && m.score
    ? el('span', { class: 'proximo-marcador', 'aria-label': `${m.score.home} a ${m.score.away}` }, `${m.score.home} - ${m.score.away}`)
    : el('span', { class: 'proximo-vs', 'aria-label': 'contra' }, 'vs');

  // En juego, el minuto lo actualiza el marcador en vivo (data-reloj).
  const cuenta = el('p', { class: 'proximo-cuenta', 'data-reloj': enJuego ? m.id : null });
  const actualizar = () => {
    const texto = enJuego ? textoEnJuego(m) : cuentaRegresiva(m.date);
    if (texto === cuenta.textContent) return;
    // Cuando cambia (cada minuto que pasa una hora o un día), el texto entra desde arriba.
    if (cuenta.textContent) {
      cuenta.classList.remove('cambia');
      void cuenta.offsetWidth;
      cuenta.classList.add('cambia');
    }
    cuenta.textContent = texto;
  };
  actualizar();
  if (!enJuego) {
    alVolver = actualizar;
    reloj = setInterval(() => { if (!document.hidden) actualizar(); }, 60000);
  }

  const agendar = enJuego ? null : el('button', { type: 'button', class: 'proximo-boton proximo-boton--lleno' }, 'Agendar');
  agendar?.addEventListener('click', () => agendarPartido(m, competencia));

  const ficha = tieneFicha(m, metaDe(m, meta))
    ? el('button', { type: 'button', class: 'proximo-boton' }, 'Ver ficha') : null;
  ficha?.addEventListener('click', () => abrirFicha(m, metaDe(m, meta)));

  container.hidden = false;
  container.append(
    el('div', { class: 'proximo-bastones', 'aria-hidden': 'true' }),
    el('div', { class: 'proximo-cuerpo' },
      el('h2', { class: 'proximo-etiqueta' }, enJuego ? 'Partido en juego' : 'Próximo partido',
        el('span', { class: 'proximo-fecha-torneo' }, rondaDe(m))),
      el('div', { class: 'proximo-fila' }, equipo(m.home), centro, equipo(m.away)),
      el('p', { class: 'proximo-detalle' },
        el('time', { datetime: m.date }, fechaFmt.format(d), sinHora ? ', hora a confirmar' : `, ${horaFmt.format(d)}`),
        m.venue ? el('span', {}, m.venue) : null),
      cuenta,
      el('p', { class: 'proximo-acciones' },
        agendar,
        ficha,
        el('a', { class: 'proximo-boton', href: './html/partidos.html' }, 'Todos los partidos')),
      agendar ? el('p', { class: 'proximo-nota' }, 'Agendar suma solo este partido. Para tenerlos todos y que los cambios de horario se actualicen solos, ',
        el('a', { href: './html/partidos.html#calendario' }, 'suscribite al calendario'), '. También te podemos ',
        el('a', { href: './html/avisos.html' }, 'avisar una hora antes'), '.') : null));
}

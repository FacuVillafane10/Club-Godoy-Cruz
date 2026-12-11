// Página de Partidos: fixture completo de Godoy Cruz, campaña y calendario.
import { CONFIG } from '../home/config.js';
import { loadAll } from '../home/dataService.js';
import { el, escudo, isTomba, message, setTeamId } from '../home/dom.js';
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
  // Ganado/empatado/perdido solo tiene sentido en partidos del Tomba.
  if (!isTomba(m.home) && !isTomba(m.away)) return null;
  const local = isTomba(m.home);
  const propio = local ? m.score.home : m.score.away;
  const rival = local ? m.score.away : m.score.home;
  if (propio > rival) return { key: 'g', label: 'Ganado' };
  if (propio < rival) return { key: 'p', label: 'Perdido' };
  return { key: 'e', label: 'Empatado' };
}

function equipo(team) {
  return el('span', { class: `fixture-equipo${isTomba(team) ? ' es-tomba' : ''}` },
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
    const local = isTomba(m.home);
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

function suscripcion() {
  const ics = new URL('partidos.ics', CONFIG.dataPath);
  const webcal = `webcal://${ics.host}${ics.pathname}`;
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  return el('section', { class: 'suscripcion', 'aria-labelledby': 'suscripcion-titulo' },
    el('div', {},
      el('h2', { id: 'suscripcion-titulo', class: 'suscripcion-titulo' }, 'Los partidos en tu calendario'),
      el('p', {}, 'Suscribite una vez y los cambios de día y horario se actualizan solos.')),
    el('div', { class: 'suscripcion-acciones' },
      el('a', { class: 'boton boton--lleno', href: webcal }, 'Suscribirme'),
      el('a', { class: 'boton', href: google, target: '_blank', rel: 'noopener' }, 'Google Calendar'),
      el('a', { class: 'boton', href: ics.href, download: 'godoy-cruz-partidos.ics' }, 'Descargar .ics')));
}

function lista(titulo, id, matches, competencia) {
  return el('section', { class: 'fixture-seccion', 'aria-labelledby': id },
    el('h2', { id, class: 'partidos-subtitulo' }, titulo),
    el('ol', { class: 'fixture-lista' }, matches.map((m) => partido(m, competencia))));
}

// Partidos de toda la liga (cuando el Tomba no juega el torneo): fase final arriba y la
// fase regular de lo más nuevo a lo más viejo, con los anteriores plegados.
const VISIBLES = 15;
function resultadosLiga(league, competencia) {
  const orden = [...league.matches].sort((a, b) => new Date(b.date) - new Date(a.date));
  const final = orden.filter((m) => m.round.includes('·'));
  const regular = orden.filter((m) => !m.round.includes('·'));
  const items = (ms) => ms.map((m) => partido(m, competencia));
  const resto = regular.slice(VISIBLES);
  return [
    final.length ? lista('Fase final', 'fase-final-titulo', final, competencia) : '',
    regular.length ? el('section', { class: 'fixture-seccion', 'aria-labelledby': 'fase-regular-titulo' },
      el('h2', { id: 'fase-regular-titulo', class: 'partidos-subtitulo' }, 'Fase regular'),
      el('ol', { class: 'fixture-lista' }, items(regular.slice(0, VISIBLES))),
      resto.length ? el('details', { class: 'fixture-mas' },
        el('summary', {}, `Ver los ${resto.length} partidos anteriores`),
        el('ol', { class: 'fixture-lista' }, items(resto))) : '') : '',
  ];
}

async function init() {
  const root = document.querySelector('.partidos-pagina');
  const cont = $('partidos-contenido');
  const { meta, fixtures } = await loadAll();
  root.setAttribute('aria-busy', 'false');
  cont.replaceChildren();

  if (!meta || !fixtures) {
    cont.append(message('No se pudieron cargar los partidos. Probá recargar la página.', 'error'));
    return;
  }
  setTeamId(meta.team?.id);
  const competencia = [meta.competition?.name, meta.competition?.phase].filter(Boolean).join(' ');
  $('partidos-torneo').textContent = competencia;

  if (meta.team === null) {
    const liga = fixtures.league?.matches?.length ? fixtures.league : null;
    cont.append(el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, meta.notice ?? 'Godoy Cruz no juega este torneo.'),
      liga
        ? el('p', {}, `El fixture del Tomba aparece acá apenas se publique. Mientras tanto, estos son los resultados del ${liga.name}.`)
        : el('p', {}, 'El fixture del Tomba aparece acá apenas se publique. Mientras tanto, la tabla y los goleadores están en el ',
          el('a', { href: '../index.html#temporada' }, 'inicio'), '.')));
    if (liga) cont.append(...resultadosLiga(liga, competencia));
    return;
  }
  if (!fixtures.matches.length) {
    cont.append(el('div', { class: 'partidos-vacio' },
      el('p', { class: 'partidos-vacio-titulo' }, 'El fixture todavía no se publicó.'),
      el('p', {}, 'Los partidos aparecen acá apenas se carguen.')));
    return;
  }

  const orden = [...fixtures.matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  const proximos = orden.filter((m) => !JUGADOS.includes(m.status) || m.status === 'en-juego');
  const jugados = orden.filter((m) => m.status === 'finalizado').reverse();

  if (meta.status === 'ejemplo' || meta.notice) {
    cont.append(el('p', { class: 'datos-aviso', role: 'note' }, meta.notice ?? 'Datos de ejemplo.'));
  }
  cont.append(
    campania(orden) ?? '',
    suscripcion(),
    proximos.length ? lista('Próximos', 'proximos-titulo', proximos, competencia) : '',
    jugados.length ? lista('Jugados', 'jugados-titulo', jugados, competencia) : '',
  );
}

init();

// Tablero de la portada: el partido del Tomba en grande (en juego o el último jugado) y la
// racha de los últimos resultados. Tocar una ficha de la racha muestra ese partido en el tablero.
import { CONFIG } from './config.js';
import { el, escudo, esClub } from './dom.js';
import { competenciaDe, rondaDe } from '../lib/copas.js';
import { textoEnJuego } from '../lib/envivo.js';

const RACHA = 10;

const fechaFmt = new Intl.DateTimeFormat(CONFIG.locale, {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: CONFIG.timeZone,
});

const RESULTADO = {
  g: { letra: 'G', texto: 'ganado', plural: 'ganados' },
  e: { letra: 'E', texto: 'empatado', plural: 'empatados' },
  p: { letra: 'P', texto: 'perdido', plural: 'perdidos' },
};

// Ganado / empatado / perdido para el Tomba. En un empate definido por penales se toma el
// ganador del detalle (" 4-3 en los penales").
export function resultado(m) {
  if (m.status !== 'finalizado' || !m.score) return null;
  const local = esClub(m.home);
  const propios = local ? m.score.home : m.score.away;
  const rival = local ? m.score.away : m.score.home;
  if (propios > rival) return 'g';
  if (propios < rival) return 'p';
  const tomba = local ? m.home : m.away;
  const pen = /^(.+) ganó .* penales/.exec(m.detail ?? '');
  if (pen) return pen[1] === tomba.name ? 'g' : 'p';
  return 'e';
}

// Partido que abre el tablero: el que se está jugando o, si no, el último terminado.
export function partidoDestacado(matches) {
  const orden = [...matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  return orden.find((m) => m.status === 'en-juego')
    ?? orden.filter((m) => m.status === 'finalizado').at(-1)
    ?? null;
}

// Últimos partidos terminados, del más viejo al más nuevo.
export function racha(matches, n = RACHA) {
  return [...matches]
    .filter((m) => resultado(m))
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .slice(-n);
}

// "Burgos 12' (p), Rodríguez 32'": goles de un lado del partido.
function goleadores(m, lado) {
  const goles = (m.goals ?? []).filter((g) => g.team === lado);
  if (!goles.length) return null;
  return el('p', { class: 'tablero-goles' },
    goles.map((g) => `${g.player.replace(/^[A-ZÁÉÍÓÚÑ]\. /, '')} ${g.minute}${g.penalty ? ' (p)' : ''}${g.ownGoal ? ' (ec)' : ''}`).join(', '));
}

function lado(m, cual) {
  const team = m[cual];
  return el('div', { class: `tablero-lado tablero-lado--${cual}${esClub(team) ? ' es-club' : ''}` },
    el('div', { class: 'tablero-equipo' }, escudo(team), el('span', { class: 'tablero-nombre' }, team.name)),
    goleadores(m, cual));
}

function digito(valor) {
  return el('span', { class: 'tablero-digito' }, String(valor ?? '–'));
}

// Final del torneo ganada: el tablero lo dice.
function titulo(m, competencia) {
  if (!/^final$/i.test(m.round ?? '') || resultado(m) !== 'g') return null;
  return el('p', { class: 'tablero-titulo' }, `Campeón de la ${competencia}`);
}

function cabecera(m, competencia) {
  const enJuego = m.status === 'en-juego';
  return el('div', { class: 'tablero-cabecera' },
    el('span', { class: 'tablero-estado' + (enJuego ? ' tablero-estado--vivo' : ''), 'data-reloj': enJuego ? m.id : null },
      enJuego ? textoEnJuego(m) : m.round),
    el('span', { class: 'tablero-torneo' }, competencia),
    el('time', { class: 'tablero-fecha', datetime: m.date }, fechaFmt.format(new Date(m.date))));
}

function marcador(m) {
  const r = resultado(m);
  const etiqueta = `${m.home.name} ${m.score?.home ?? 0}, ${m.away.name} ${m.score?.away ?? 0}` + (r ? `, ${RESULTADO[r].texto}` : '');
  return el('div', { class: 'tablero-fila' },
    lado(m, 'home'),
    el('div', { class: 'tablero-marcador', role: 'img', 'aria-label': etiqueta },
      digito(m.score?.home), el('span', { class: 'tablero-guion', 'aria-hidden': 'true' }), digito(m.score?.away)),
    lado(m, 'away'));
}

function resumen(lista) {
  const cuenta = { g: 0, e: 0, p: 0 };
  lista.forEach((m) => { cuenta[resultado(m)] += 1; });
  return Object.entries(cuenta)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${n === 1 ? RESULTADO[k].texto : RESULTADO[k].plural}`)
    .join(', ');
}

// Entre una llamada y otra (el marcador en vivo vuelve a dibujar el tablero): el partido que
// eligió la persona en la racha y el último estado conocido de cada partido, para anunciar
// solo lo que cambió.
let elegidoId = null;
const vistos = new Map();

const marcadorTexto = (m) => `${m.home.name} ${m.score?.home ?? 0}, ${m.away.name} ${m.score?.away ?? 0}`;

// Texto para el lector de pantalla si el partido cambió desde la última vez; null si no.
export function cambioEnVivo(antes, m) {
  if (!antes) return null;
  if (antes.status !== 'finalizado' && m.status === 'finalizado') return `Terminó. ${marcadorTexto(m)}.`;
  if (m.status !== 'en-juego') return null;
  if (antes.status !== 'en-juego') return `Empezó ${m.home.name} contra ${m.away.name}.`;
  const goles = (s) => (s?.home ?? 0) + (s?.away ?? 0);
  if (goles(m.score) > goles(antes.score)) return `Gol. ${marcadorTexto(m)}.`;
  if (JSON.stringify(m.score) !== JSON.stringify(antes.score)) return `Marcador: ${marcadorTexto(m)}.`;
  return null;
}

function anunciar(matches) {
  const textos = [];
  for (const m of matches) {
    const texto = cambioEnVivo(vistos.get(m.id), m);
    if (texto) textos.push(texto);
    vistos.set(m.id, { status: m.status, score: m.score ? { ...m.score } : null });
  }
  const region = document.getElementById('anuncio');
  if (!textos.length || !region) return;
  // Se vacía y se escribe en el cuadro siguiente para que el mismo texto se anuncie otra vez.
  region.textContent = '';
  requestAnimationFrame(() => { region.textContent = textos.join(' '); });
}

// onElegir(partido): avisa qué ficha de la racha se tocó (la portada del celular muestra ese partido).
export function renderTablero(container, meta, fixtures, { onElegir } = {}) {
  // Si el foco estaba en una ficha de la racha, vuelve a la misma ficha después de redibujar.
  const fichaConFoco = container.contains(document.activeElement) ? document.activeElement.dataset?.id ?? null : null;
  container.replaceChildren();
  container.hidden = true;
  const matches = fixtures?.matches ?? [];
  anunciar(matches);
  const destacado = partidoDestacado(matches);
  if (!meta?.team || !destacado) return;
  const lista = racha(matches);
  // El partido en juego manda (y la elección anterior se olvida: al terminar se ve su resultado);
  // si no, el que se eligió en la racha, si sigue en ella.
  if (destacado.status === 'en-juego') elegidoId = null;
  const inicial = lista.find((m) => m.id === elegidoId) ?? destacado;

  const competencia = meta.competition?.name ?? '';
  const partido = el('div', { class: 'tablero-partido' });
  let actual = null;

  function mostrar(m, { animar = false } = {}) {
    actual = m;
    partido.replaceChildren(...[
      cabecera(m, competenciaDe(m, competencia)),
      marcador(m),
      titulo(m, competenciaDe(m, competencia)),
      m.detail ? el('p', { class: 'tablero-detalle' }, m.detail) : null,
      m.venue ? el('p', { class: 'tablero-cancha' }, m.venue) : null,
    ].filter(Boolean));
    if (animar) {
      partido.classList.remove('cambia');
      void partido.offsetWidth;
      partido.classList.add('cambia');
    }
    fichas.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === m.id)));
  }

  const fichas = lista.map((m) => {
    const r = resultado(m);
    const rival = esClub(m.home) ? m.away : m.home;
    const b = el('button', {
      type: 'button',
      class: `racha-ficha racha-ficha--${r}`,
      'data-id': m.id,
      'aria-pressed': 'false',
      'aria-label': `${rondaDe(m)}, contra ${rival.name}: ${m.score.home} a ${m.score.away}, ${RESULTADO[r].texto}`,
      title: `${rondaDe(m)}: ${m.home.name} ${m.score.home}-${m.score.away} ${m.away.name}`,
    }, RESULTADO[r].letra);
    b.addEventListener('click', () => {
      elegidoId = m.id;
      mostrar(m, { animar: actual !== m });
      onElegir?.(m);
    });
    return b;
  });

  const rachaBloque = lista.length > 1
    ? el('div', { class: 'racha' },
      el('h2', { class: 'racha-titulo', id: 'racha-titulo' }, `Últimos ${lista.length}: ${resumen(lista)}`),
      el('ul', { class: 'racha-lista', 'aria-labelledby': 'racha-titulo' }, fichas.map((b) => el('li', {}, b))),
      el('p', { class: 'racha-ayuda' }, 'Tocá una ficha para ver ese partido.'))
    : null;

  // append(null) escribiría "null" en la página (con un solo partido jugado no hay racha).
  container.append(...[partido, rachaBloque].filter(Boolean));
  mostrar(inicial);
  container.hidden = false;
  if (fichaConFoco) fichas.find((b) => b.dataset.id === fichaConFoco)?.focus({ preventScroll: true });
}

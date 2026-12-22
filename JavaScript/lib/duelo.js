// Duelo: un partido contado con los colores de los dos equipos (portada y fecha del Inicio en el
// celular, y los partidos del prode). Funciones puras, sin DOM: las prueba scripts/test/duelo.test.mjs.
import { contraste, datosClub } from './club.js';
import { claveDia } from './partidos-dia.js';
import { MAX_GOLES } from './prode.js';

const BLANCO = '#ffffff';
const NEGRO = '#101010';
// Distancia RGB desde la que dos colores se distinguen de un vistazo.
export const DISTANCIA_MINIMA = 120;

export function distancia(a, b) {
  const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export const tintaSobre = (fondo) => (contraste(fondo, BLANCO) >= contraste(fondo, NEGRO) ? BLANCO : NEGRO);

// Como en la cancha: el local va con su color y, si el del visitante se confunde, el visitante
// usa la alternativa: el color de su camiseta que más se distingue, o blanco si ninguno alcanza.
export function coloresDuelo(localId, visitaId) {
  const local = datosClub(localId).primario;
  const otro = datosClub(visitaId);
  const [alternativa] = [...otro.camiseta].sort((a, b) => distancia(local, b) - distancia(local, a));
  const visita = [otro.primario, alternativa].find((c) => distancia(local, c) >= DISTANCIA_MINIMA) ?? BLANCO;
  const lado = (fondo) => ({ fondo, tinta: tintaSobre(fondo) });
  return { local: lado(local), visita: lado(visita) };
}

// Quién va ganando: 'local', 'visita', 'empate' o null si no hay marcador.
export function vaGanando(score) {
  if (!Number.isInteger(score?.home) || !Number.isInteger(score?.away)) return null;
  if (score.home === score.away) return 'empate';
  return score.home > score.away ? 'local' : 'visita';
}

// Días de calendario que faltan para el partido (0 = es hoy).
export function diasHasta(iso, ahora, timeZone) {
  const dia = (d) => Date.parse(`${claveDia(d, timeZone)}T00:00:00Z`);
  return Math.max(0, Math.round((dia(iso) - dia(ahora)) / 86400000));
}

const terminado = (m) => ['finalizado', 'suspendido'].includes(m.status);
const porFecha = (a, b) => new Date(a.date) - new Date(b.date);

// Partidos que puede mostrar la portada: el que se juega (o el último terminado) y el próximo.
export function partidosDuelo(matches) {
  const orden = [...(matches ?? [])].sort(porFecha);
  return {
    enJuego: orden.find((m) => m.status === 'en-juego') ?? null,
    ultimo: orden.filter((m) => m.status === 'finalizado' && m.score).at(-1) ?? null,
    proximo: orden.find((m) => !terminado(m) && m.status !== 'en-juego') ?? null,
  };
}

// Fecha con la que abre la lista: la que tiene un partido en juego, si no la del próximo partido
// y, con el torneo terminado, la última. `rondas`: lo que devuelve agruparPorRonda.
export function rondaInicial(rondas) {
  const { enJuego, proximo } = partidosDuelo(rondas.flatMap((r) => r.partidos));
  const m = enJuego ?? proximo;
  const i = m ? rondas.findIndex((r) => r.partidos.includes(m)) : -1;
  return i >= 0 ? i : rondas.length - 1;
}

// Prode: marcador que queda al tocar un lado ('l', 'v') o el empate ('x'). El primer toque pone
// a ese lado ganando por uno; los siguientes le suman goles. El empate iguala al menor.
export function tocarPronostico({ l = null, v = null } = {}, lado) {
  const a = l ?? 0;
  const b = v ?? 0;
  if (lado === 'x') {
    if (l === null || v === null || a !== b) return { l: Math.min(a, b), v: Math.min(a, b) };
    const n = Math.min(MAX_GOLES, a + 1);
    return { l: n, v: n };
  }
  const [propio, rival] = lado === 'l' ? [a, b] : [b, a];
  const nuevo = Math.min(MAX_GOLES, propio > rival ? propio + 1 : rival + 1);
  const otro = Math.min(rival, MAX_GOLES - 1);
  return lado === 'l' ? { l: nuevo, v: otro } : { l: otro, v: nuevo };
}

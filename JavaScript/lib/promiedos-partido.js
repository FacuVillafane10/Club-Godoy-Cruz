// Lectura de un partido de la API de Promiedos (api.promiedos.com.ar), compartida por el workflow
// (scripts/providers/promiedos-copa.mjs) y el marcador en vivo del navegador (envivo.js), para que
// los dos lo interpreten igual. Sin DOM ni Node: corre en los dos.

// Estado según Promiedos: status.enum 1 = programado, 3 = terminado (incluye "Por penales" y
// "En Tiempo Extra"), el resto = en juego. Un partido aplazado o suspendido lo dice el nombre.
// Supuesto: el 2 es "en juego" (todavía no se vio un partido en vivo de muestra).
export function estadoDe(status) {
  const nombre = String(status?.name ?? '');
  if (/aplaz|posterg/i.test(nombre)) return 'postergado';
  if (/suspend|abandon/i.test(nombre)) return 'suspendido';
  if (status?.enum === 1) return 'programado';
  if (status?.enum === 3) return 'finalizado';
  return 'en-juego';
}

const entero = (n) => (n !== null && n !== undefined && Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : null);

// La parte del partido que cambia mientras se juega: { status, score, detail?, clock? }.
// home y away son los equipos del sitio (solo se usa el nombre del ganador de los penales).
export function estadoJuego(g, home, away) {
  const status = estadoDe(g.status);
  const [gl, gv] = [entero(g.scores?.[0]), entero(g.scores?.[1])];
  const out = {
    status,
    score: (status === 'finalizado' || status === 'en-juego') && gl !== null && gv !== null ? { home: gl, away: gv } : null,
  };
  // Definido por penales: mismo texto que ESPN (el tablero lee "X ganó 4-2 en los penales").
  const [pl, pv] = [entero(g.penalties?.[0]), entero(g.penalties?.[1])];
  if (status === 'finalizado' && pl !== null && pv !== null && pl !== pv) {
    out.detail = `${(pl > pv ? home : away).name} ganó ${Math.max(pl, pv)}-${Math.min(pl, pv)} en los penales`;
  } else if (status === 'finalizado' && /tiempo extra/i.test(g.status?.name ?? '')) {
    out.detail = 'Alargue';
  }
  const reloj = String(g.game_time_to_display ?? '').trim();
  if (status === 'en-juego' && reloj) out.clock = reloj;
  return out;
}

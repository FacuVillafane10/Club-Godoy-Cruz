// Marcador en vivo. data/ se actualiza una vez por hora (workflow "Datos desde ESPN"); mientras
// hay un partido en juego o por empezar, la página le pide el marcador directo a ESPN cada
// 30 segundos y actualiza en memoria el estado, el resultado, los goles y el minuto de esos
// partidos. No escribe nada: al recargar, la página vuelve a partir de data/.
//
// Si ESPN no responde, la página sigue con lo que tenía y lo vuelve a intentar.

import { estadoPartido } from './espn-partido.js';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const INTERVALO = 30 * 1000; // con un partido en la ventana
const REINTENTO = 60 * 1000; // después de un error de ESPN
const ESPERA_MAX = 60 * 60 * 1000; // sin partidos cerca: se vuelve a mirar como mucho a la hora
const ANTES = 10 * 60 * 1000; // se empieza a consultar 10 minutos antes del horario
const DESPUES = 4 * 60 * 60 * 1000; // y se deja 4 horas después (alargue, penales, demoras)

const sinHora = (iso) => /T00:00:00/.test(iso); // "hora a confirmar": no se sabe cuándo mirar

// "espn-arg.1" → "arg.1". null si los datos no salen de ESPN (carga manual).
export function ligaDe(meta) {
  if (meta?.source !== 'espn') return null;
  const m = /^espn-(.+)$/.exec(meta?.competition?.id ?? '');
  return m ? m[1] : null;
}

// Partidos que hay que seguir ahora: los en juego y los que empiezan o terminan cerca de ahora.
export function partidosEnVentana(matches, ahora = new Date()) {
  const t = ahora.getTime();
  return matches.filter((m) => {
    if (sinHora(m.date)) return false;
    const inicio = new Date(m.date).getTime();
    if (t < inicio - ANTES || t > inicio + DESPUES) return false;
    return m.status === 'en-juego' || m.status === 'programado' || m.status === 'postergado';
  });
}

// Milisegundos hasta que el próximo partido entre en la ventana (como mucho ESPERA_MAX).
export function esperaHastaProximo(matches, ahora = new Date()) {
  const t = ahora.getTime();
  const proximos = matches
    .filter((m) => m.status === 'programado' && !sinHora(m.date))
    .map((m) => new Date(m.date).getTime() - ANTES - t)
    .filter((ms) => ms > 0);
  return Math.min(ESPERA_MAX, ...proximos);
}

const lo = (m) => JSON.stringify([m.status, m.score, m.goals ?? null, m.detail ?? null]);

// Aplica a los partidos de data/ lo que trae el marcador de ESPN (por id de partido).
// Devuelve { cambios, reloj }: cambios si cambió estado, resultado o goles; reloj si solo el minuto.
export function aplicarMarcador(body, porId) {
  let cambios = false;
  let reloj = false;
  for (const e of body?.events ?? []) {
    const propios = porId.get(String(e.id));
    if (!propios) continue;
    const comp = e.competitions?.[0] ?? {};
    const idLocal = String(comp.competitors?.find((c) => c.homeAway === 'home')?.team?.id ?? '');
    for (const m of propios) {
      // Solo para el nombre del ganador en los penales: se usan los nombres del sitio.
      const mapTeam = (t) => (String(t?.id) === idLocal ? m.home : m.away);
      const nuevo = estadoPartido(e, mapTeam);
      const antes = lo(m);
      const relojAntes = m.clock ?? null;
      m.status = nuevo.status;
      m.score = nuevo.score;
      if (nuevo.goals) m.goals = nuevo.goals;
      else delete m.goals;
      if (nuevo.detail) m.detail = nuevo.detail;
      else delete m.detail;
      if (nuevo.clock) m.clock = nuevo.clock;
      else delete m.clock;
      if (lo(m) !== antes) cambios = true;
      else if ((m.clock ?? null) !== relojAntes) reloj = true;
    }
  }
  return { cambios, reloj };
}

// Texto del estado de un partido en juego: "En juego · 67'" o, corto, "67'".
export function textoEnJuego(m, corto = false) {
  if (!m.clock) return 'En juego';
  return corto ? m.clock : `En juego · ${m.clock}`;
}

// Pone el minuto en los elementos marcados con data-reloj="{id del partido}"
// (con data-reloj-corto, solo el minuto).
export function pintarRelojes(root, matches) {
  const porId = new Map(matches.map((m) => [m.id, m]));
  for (const nodo of root.querySelectorAll('[data-reloj]')) {
    const m = porId.get(nodo.dataset.reloj);
    if (m?.status === 'en-juego') nodo.textContent = textoEnJuego(m, 'relojCorto' in nodo.dataset);
  }
}

// Sigue los partidos de fixtures (los del Tomba y los de la liga). onCambio({ cambios, reloj })
// se llama cuando algo cambió. Devuelve una función para detenerlo.
export function seguirEnVivo({ meta, fixtures, onCambio, fetchImpl = fetch, ahora = () => new Date() }) {
  const liga = ligaDe(meta);
  if (!liga || !fixtures) return () => {};

  const todos = [...(fixtures.matches ?? []), ...(fixtures.league?.matches ?? [])];
  // Un partido del Tomba está en las dos listas (objetos distintos): se actualizan los dos.
  const porId = new Map();
  for (const m of todos) {
    if (!porId.has(m.id)) porId.set(m.id, []);
    porId.get(m.id).push(m);
  }

  let timer = null;
  let detenido = false;
  const programar = (ms) => {
    clearTimeout(timer);
    if (!detenido) timer = setTimeout(tick, ms);
  };

  async function tick() {
    if (detenido || document.hidden) return; // se retoma al volver a la pestaña
    const enVentana = partidosEnVentana(todos, ahora());
    if (!enVentana.length) {
      programar(esperaHastaProximo(todos, ahora()));
      return;
    }
    // Un pedido por día de partido (la fecha de data/ ya está en hora argentina).
    const dias = [...new Set(enVentana.map((m) => m.date.slice(0, 10).replace(/-/g, '')))];
    try {
      const bodies = await Promise.all(dias.map(async (d) => {
        const res = await fetchImpl(`${SITE}/${liga}/scoreboard?dates=${d}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`ESPN: HTTP ${res.status}`);
        return res.json();
      }));
      let cambios = false;
      let reloj = false;
      for (const b of bodies) {
        const r = aplicarMarcador(b, porId);
        cambios ||= r.cambios;
        reloj ||= r.reloj;
      }
      if (cambios || reloj) onCambio({ cambios, reloj });
      programar(INTERVALO);
    } catch (err) {
      console.warn('Marcador en vivo:', err.message);
      programar(REINTENTO);
    }
  }

  const alVolver = () => {
    if (!document.hidden) programar(0);
  };
  document.addEventListener('visibilitychange', alVolver);
  programar(0);

  return () => {
    detenido = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', alVolver);
  };
}

// Lectura del estado de un partido de ESPN (marcador, estado, goles, minuto). La usan el
// adaptador que genera data/ (scripts/providers/espn.mjs) y el marcador en vivo del sitio
// (JavaScript/lib/envivo.js), así los dos interpretan igual las respuestas de ESPN.
// Sin dependencias de Node: corre en el navegador.

export const toInt = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);

export function matchStatus(type) {
  const name = type?.name ?? '';
  if (/POSTPONED|DELAYED/.test(name)) return 'postergado';
  if (/CANCEL|SUSPEND|ABANDON|FORFEIT/.test(name)) return 'suspendido';
  if (type?.state === 'in') return 'en-juego';
  if (type?.state === 'post' || type?.completed) return 'finalizado';
  return 'programado';
}

const scoreOf = (c) => toInt(c?.score?.value ?? c?.score?.displayValue ?? c?.score);

// Detalle de un partido definido en el alargue o por penales.
function detalle(comp, status, mapTeam) {
  const name = comp.status?.type?.name ?? '';
  const pen = /(\d+)\s*-\s*(\d+) on penalties/i.exec((comp.notes ?? []).map((n) => n.headline ?? n.text ?? '').join(' '));
  if (pen) {
    const ganador = comp.competitors?.find((c) => c.winner);
    return ganador ? `${mapTeam(ganador.team).name} ganó ${pen[1]}-${pen[2]} en los penales` : `Penales ${pen[1]}-${pen[2]}`;
  }
  if (/PEN/.test(name) && status === 'finalizado') return 'Definido por penales';
  if (/AET|EXTRA/.test(name) && status === 'finalizado') return 'Alargue';
  return null;
}

// Goles del partido (sin los de una definición por penales). El equipo del detalle es el
// que suma el gol, también en los goles en contra.
function golesDe(comp, home, away) {
  const lado = { [home?.team?.id]: 'home', [away?.team?.id]: 'away' };
  return (comp.details ?? [])
    .filter((x) => x.scoringPlay && !x.shootout && lado[x.team?.id])
    .map((x) => {
      const a = x.athletesInvolved?.[0];
      const g = {
        team: lado[x.team.id],
        player: a?.shortName ?? a?.displayName ?? '?',
        minute: x.clock?.displayValue ?? '',
      };
      if (x.penaltyKick || /penalty/i.test(x.type?.text ?? '')) g.penalty = true;
      if (x.ownGoal || /own goal/i.test(x.type?.text ?? '')) g.ownGoal = true;
      return g;
    });
}

// Minuto de un partido en juego: "67'", "45'+2'" o "Entretiempo". null si no hay dato.
function relojDe(comp) {
  const st = comp.status ?? {};
  if (/HALFTIME/.test(st.type?.name ?? '')) return 'Entretiempo';
  const reloj = String(st.displayClock ?? '').trim();
  return reloj && reloj !== "0'" ? reloj : null;
}

// Parte del partido que cambia mientras se juega. mapTeam solo se usa para el nombre del
// ganador de una definición por penales.
export function estadoPartido(e, mapTeam) {
  const comp = e.competitions?.[0] ?? {};
  const status = matchStatus(comp.status?.type ?? e.status?.type);
  const home = comp.competitors?.find((c) => c.homeAway === 'home');
  const away = comp.competitors?.find((c) => c.homeAway === 'away');
  const sh = scoreOf(home);
  const sa = scoreOf(away);
  const out = {
    status,
    score: (status === 'finalizado' || status === 'en-juego') && sh !== null && sa !== null ? { home: sh, away: sa } : null,
  };
  const d = detalle(comp, status, mapTeam);
  if (d) out.detail = d;
  const goles = golesDe(comp, home, away);
  if (goles.length) out.goals = goles;
  if (status === 'en-juego') {
    const reloj = relojDe(comp);
    if (reloj) out.clock = reloj;
  }
  return out;
}

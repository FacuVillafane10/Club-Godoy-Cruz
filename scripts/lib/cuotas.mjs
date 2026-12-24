// Cuotas (1 X 2) de The Odds API cruzadas con los partidos de ESPN del sitio.
//
// The Odds API devuelve, por partido, las cuotas de varias casas de apuestas. El sitio muestra
// una sola por resultado: la mediana entre las casas, sin nombrar a ninguna. Los equipos se
// cruzan por nombre (sin tildes ni palabras como "FC" o "Club") y por fecha, porque los nombres
// de The Odds API no son los de ESPN ("Atletico Tucuman" / "Atlético Tucumán").

// Palabras que no ayudan a distinguir un equipo de otro.
const RELLENO = new Set([
  'fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'ca', 'cs', 'ud', 'sd', 'rc', 'rcd', 'ss', 'ssc', 'as', 'us', 'vfb', 'vfl', 'tsg', 'sv',
  'club', 'atletico', 'deportivo', 'de', 'del', 'la', 'el', 'y', 'the', 'and', '1', '04', '05', '1899', '1900', '1907', '1909', '1910',
]);

export function palabras(nombre) {
  return String(nombre ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((p) => p && !RELLENO.has(p));
}

// Nombres de ESPN que The Odds API escribe de otra forma: se comparan con estas palabras.
const OTROS_NOMBRES = {
  'Estudiantes (LP)': 'Estudiantes La Plata',
  'Estudiantes (RC)': 'Estudiantes Rio Cuarto',
  'Gimnasia y Esgrima (LP)': 'Gimnasia La Plata',
  'Gimnasia y Esgrima (Mendoza)': 'Gimnasia Mendoza',
  'Central Córdoba': 'Central Cordoba Santiago Estero SdE',
  'Unión': 'Union Santa Fe',
  'Internazionale': 'Inter Milan Internazionale',
  'FC Cologne': 'FC Koln Cologne',
  'Bayern Munich': 'Bayern Munchen Munich',
  'Paris Saint-Germain': 'Paris Saint Germain PSG',
  Deportivo: 'Deportivo La Coruna', // "Deportivo" solo queda vacío (es relleno)
};
const comoEspn = (nombre) => OTROS_NOMBRES[nombre] ?? nombre;

// Parecido entre dos nombres: `c` (0 a 1) cuántas palabras del más corto están en el otro, y `j`
// la proporción de palabras en común sobre todas (desempata "Independiente" entre "Independiente"
// e "Independiente Rivadavia"). Una palabra de 4 letras o más vale si una empieza con la otra
// ("Hamburg" / "Hamburger").
export function parecido(a, b) {
  const pa = [...new Set(palabras(a))];
  const pb = [...new Set(palabras(b))];
  if (!pa.length || !pb.length) return String(a).toLowerCase() === String(b).toLowerCase() ? { c: 1, j: 1 } : { c: 0, j: 0 };
  const igual = (p, q) => p === q || (p.length >= 4 && q.length >= 4 && (q.startsWith(p) || p.startsWith(q)));
  const comunes = pa.filter((p) => pb.some((q) => igual(p, q))).length;
  return { c: comunes / Math.min(pa.length, pb.length), j: comunes / (pa.length + pb.length - comunes) };
}

const mediana = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const redondo = (x) => Math.round(x * 100) / 100;

// Un partido de The Odds API → { l, e, v, casas } con la mediana de las casas que tienen las
// tres cuotas. null si ninguna las tiene.
export function cuotasDelEvento(evento) {
  const l = [];
  const e = [];
  const v = [];
  for (const casa of evento.bookmakers ?? []) {
    const h2h = (casa.markets ?? []).find((m) => m.key === 'h2h');
    if (!h2h) continue;
    const precio = (nombre) => h2h.outcomes?.find((o) => o.name === nombre)?.price;
    const [pl, pe, pv] = [precio(evento.home_team), precio('Draw'), precio(evento.away_team)];
    if (![pl, pe, pv].every((p) => Number.isFinite(p) && p > 1)) continue;
    l.push(pl);
    e.push(pe);
    v.push(pv);
  }
  if (!l.length) return null;
  return { l: redondo(mediana(l)), e: redondo(mediana(e)), v: redondo(mediana(v)), casas: l.length };
}

const HORAS = 3600 * 1000;
// Diferencia máxima de horario entre ESPN y The Odds API para el mismo partido.
const TOLERANCIA = 36 * HORAS;
// Cada equipo tiene que parecerse al menos esto.
const MINIMO = 0.5;

// Cruza los partidos de The Odds API con los de ESPN que todavía no empezaron.
// Devuelve { idDePartidoEspn: { l, e, v, casas } } y la lista de los que no se pudieron cruzar.
export function cruzarCuotas(eventos, partidos) {
  const pendientes = partidos.filter((m) => m.status === 'programado');
  const usados = new Set();
  const cuotas = {};
  const sinCruzar = [];
  for (const ev of eventos) {
    const t = Date.parse(ev.commence_time);
    let mejor = null;
    for (const m of pendientes) {
      if (usados.has(m.id)) continue;
      const dt = Math.abs(Date.parse(m.date) - t);
      if (!(dt <= TOLERANCIA)) continue;
      // Local y visitante como los tiene ESPN o, si ESPN los tiene al revés, invertidos.
      for (const invertido of [false, true]) {
        const [espnL, espnV] = invertido ? [m.away, m.home] : [m.home, m.away];
        const pl = parecido(ev.home_team, comoEspn(espnL.name));
        const pv = parecido(ev.away_team, comoEspn(espnV.name));
        if (pl.c < MINIMO || pv.c < MINIMO) continue;
        // A igual parecido, el de nombres más iguales y después el de horario más cercano.
        const puntaje = pl.c + pv.c + (pl.j + pv.j) / 10 - dt / TOLERANCIA / 100;
        if (!mejor || puntaje > mejor.puntaje) mejor = { m, puntaje, invertido };
      }
    }
    const c = cuotasDelEvento(ev);
    if (!mejor || !c) {
      if (c) sinCruzar.push(`${ev.home_team} - ${ev.away_team}`);
      continue;
    }
    usados.add(mejor.m.id);
    cuotas[mejor.m.id] = mejor.invertido ? { ...c, l: c.v, v: c.l } : c;
  }
  return { cuotas, sinCruzar };
}

// Junta las cuotas nuevas con las que ya estaban publicadas. Las de un partido que ya empezó
// (o terminó) quedan como estaban: son las de antes del inicio, y la página las sigue mostrando.
// Las nuevas solo pisan a las viejas en partidos por empezar. Se descartan las de partidos que ya
// no están en los datos de ESPN o de hace más de `diasGuardados` días. `partidos`: todos los de ESPN.
export function combinarCuotas(anteriores, nuevas, partidos, ahora = new Date(), diasGuardados = 60) {
  const porId = new Map(partidos.map((m) => [m.id, m]));
  const limite = ahora.getTime() - diasGuardados * 24 * HORAS;
  const porEmpezar = (m) => m.status === 'programado' && Date.parse(m.date) > ahora.getTime();
  const out = {};
  for (const [id, c] of Object.entries(anteriores ?? {})) {
    const m = porId.get(id);
    if (m && Date.parse(m.date) > limite) out[id] = c;
  }
  for (const [id, c] of Object.entries(nuevas)) {
    const m = porId.get(id);
    if (m && porEmpezar(m)) out[id] = { ...c, at: ahora.toISOString() };
  }
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => x.localeCompare(y)));
}

// ¿La liga tiene partidos por empezar en los próximos `dias` días? (para no gastar consultas).
export function tienePartidosPronto(partidos, dias, ahora = new Date()) {
  const desde = ahora.getTime();
  const hasta = desde + dias * 24 * HORAS;
  return partidos.some((m) => m.status === 'programado' && Date.parse(m.date) > desde && Date.parse(m.date) < hasta);
}

// ¿Pasaron `horas` desde la última consulta (ISO)? Sin consulta anterior, sí.
export function tocaConsultar(ultima, ahora = new Date(), horas = 20) {
  const t = Date.parse(ultima ?? '');
  return !(ahora.getTime() - t < horas * HORAS);
}

// Partidos de una liga por día (calendario): los de hoy, los de un día buscado y los días vecinos
// con partidos. Sin DOM: se prueba con node --test.
//
// Los días son textos 'AAAA-MM-DD' en la hora de Argentina (CONFIG.timeZone), así un partido de
// las 23 del sábado queda en el sábado aunque en UTC ya sea domingo.

const formatos = new Map();
function formatoDia(timeZone) {
  if (!formatos.has(timeZone)) {
    formatos.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  }
  return formatos.get(timeZone);
}

// 'AAAA-MM-DD' del momento `fecha` (Date, texto ISO o milisegundos) en la zona horaria dada.
export function claveDia(fecha, timeZone) {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(d.getTime())) return null;
  return formatoDia(timeZone).format(d);
}

// Un texto 'AAAA-MM-DD' que es un día que existe (el campo de fecha del navegador ya lo manda
// así; esto descarta lo vacío o lo escrito a mano mal).
export function esDiaValido(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto ?? ''));
  if (!m) return false;
  const [anio, mes, dia] = m.slice(1).map(Number);
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

// Los días que tienen al menos un partido, ordenados.
export function diasConPartidos(matches, timeZone) {
  const dias = new Set();
  for (const m of matches ?? []) {
    const k = claveDia(m.date, timeZone);
    if (k) dias.add(k);
  }
  return [...dias].sort();
}

// Los partidos de un día, por horario.
export function partidosDelDia(matches, dia, timeZone) {
  return (matches ?? [])
    .filter((m) => claveDia(m.date, timeZone) === dia)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

// Qué día mostrar al abrir la liga:
// - hoy, si hay partidos hoy (motivo 'hoy');
// - si no, el próximo día con partidos ('proximo');
// - si ya no quedan, el último que se jugó ('ultimo');
// - sin partidos cargados: { dia: null, motivo: 'vacio' }.
export function diaInicial(dias, hoy) {
  if (!dias?.length) return { dia: null, motivo: 'vacio' };
  if (dias.includes(hoy)) return { dia: hoy, motivo: 'hoy' };
  const proximo = dias.find((d) => d > hoy);
  if (proximo) return { dia: proximo, motivo: 'proximo' };
  return { dia: dias[dias.length - 1], motivo: 'ultimo' };
}

// El día con partidos anterior (paso -1) o siguiente (paso 1) a `dia`, aunque `dia` no tenga
// partidos (un día buscado). null si no hay.
export function diaVecino(dias, dia, paso) {
  if (!dias?.length || !dia) return null;
  if (paso > 0) return dias.find((d) => d > dia) ?? null;
  for (let i = dias.length - 1; i >= 0; i -= 1) if (dias[i] < dia) return dias[i];
  return null;
}

// Partidos del día agrupados por ronda ('Fecha 17', 'Clausura · Final'…), en el orden en que
// empieza cada ronda: un mismo día puede cerrar una fecha y abrir otra.
export function agruparPorRonda(partidos) {
  const grupos = new Map();
  for (const m of partidos) {
    const ronda = m.round || 'Partidos';
    if (!grupos.has(ronda)) grupos.set(ronda, []);
    grupos.get(ronda).push(m);
  }
  return [...grupos].map(([ronda, lista]) => ({ ronda, partidos: lista }));
}

// Filtro "En vivo": los partidos que se están jugando, por horario de inicio.
export function partidosEnVivo(matches) {
  return (matches ?? [])
    .filter((m) => m.status === 'en-juego')
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

// El próximo partido programado desde `ahora` (para avisar cuándo vuelve a haber uno en vivo).
// `sinHora(m.date)`, si se pasa, descarta los de hora a confirmar. null si no hay.
export function proximoPartido(matches, ahora, sinHora = () => false) {
  const t = new Date(ahora).getTime();
  return (matches ?? [])
    .filter((m) => m.status === 'programado' && new Date(m.date).getTime() >= t && !sinHora(m.date))
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0] ?? null;
}

// Calendario iCalendar (.ics) con los partidos de un club.
// Sin dependencias: lo usan la página de Partidos (un partido) y los generadores de data/
// (data/calendarios/{club}.ics, al que se suscriben los calendarios para recibir cambios de horario).

const DURACION_MIN = 120;
// Dominio fijo del UID: no cambia con el nombre del sitio, para que los calendarios ya suscriptos
// no dupliquen los partidos.
const DOMINIO = 'clubgodoycruz.netlify.app';

// Un partido cargado sin hora queda a las 00:00 hora argentina: se toma como "hora a confirmar".
export const horaAConfirmar = (iso) => /T00:00(:00)?(-03:00)?$/.test(iso ?? '');

const pad = (n) => String(n).padStart(2, '0');
const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`
  + `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const fecha = (iso) => iso.slice(0, 10).replace(/-/g, '');

// Escapa texto según RFC 5545 (barra, coma, punto y coma, saltos de línea).
export const escapar = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;')
  .replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Corta líneas de más de 75 bytes (RFC 5545 §3.1) sin partir caracteres UTF-8.
function plegar(linea) {
  const enc = new TextEncoder();
  if (enc.encode(linea).length <= 75) return linea;
  const partes = [];
  let actual = '';
  let bytes = 0;
  for (const ch of linea) {
    const b = enc.encode(ch).length;
    const max = partes.length ? 74 : 75; // las continuaciones empiezan con un espacio
    if (bytes + b > max) {
      partes.push(actual);
      actual = '';
      bytes = 0;
    }
    actual += ch;
    bytes += b;
  }
  partes.push(actual);
  return partes.join('\r\n ');
}

export function titulo(match) {
  const { home, away, score, status } = match;
  if (score && (status === 'finalizado' || status === 'en-juego')) {
    return `${home.name} ${score.home}-${score.away} ${away.name}`;
  }
  return `${home.name} vs ${away.name}`;
}

export function evento(match, { competencia = '' } = {}) {
  const inicio = new Date(match.date);
  const lineas = ['BEGIN:VEVENT', `UID:${match.id}@${DOMINIO}`, `DTSTAMP:${utc(inicio)}`];
  if (horaAConfirmar(match.date)) {
    const fin = new Date(inicio.getTime() + 36 * 3600 * 1000).toISOString();
    lineas.push(`DTSTART;VALUE=DATE:${fecha(match.date)}`, `DTEND;VALUE=DATE:${fecha(fin)}`);
  } else {
    lineas.push(`DTSTART:${utc(inicio)}`, `DTEND:${utc(new Date(inicio.getTime() + DURACION_MIN * 60000))}`);
  }
  lineas.push(`SUMMARY:${escapar(titulo(match))}`);
  if (match.venue) lineas.push(`LOCATION:${escapar(match.venue)}`);
  const desc = [match.copa ?? competencia, match.round, horaAConfirmar(match.date) ? 'Hora a confirmar' : ''].filter(Boolean).join(' - ');
  if (desc) lineas.push(`DESCRIPTION:${escapar(desc)}`);
  if (match.status === 'suspendido') lineas.push('STATUS:CANCELLED');
  else if (match.status === 'postergado') lineas.push('STATUS:TENTATIVE');
  else lineas.push('STATUS:CONFIRMED');
  lineas.push('END:VEVENT');
  return lineas;
}

export function calendario(matches, { nombre = 'Partidos', competencia = '' } = {}) {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sitio de un hincha//Partidos//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(nombre)}`,
    'X-WR-TIMEZONE:America/Argentina/Mendoza',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];
  const orden = [...matches].sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const m of orden) lineas.push(...evento(m, { competencia }));
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}

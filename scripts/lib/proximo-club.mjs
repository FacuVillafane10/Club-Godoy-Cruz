// Próximo partido de cada club para su página (club/{id}/): el texto que se ve y los datos
// estructurados de Google (JSON-LD, tipo SportsEvent), para que una búsqueda pueda mostrar el
// partido. Sale solo de data/, así que la página cambia cuando cambia el partido y no a cada hora.
//
// Google decide si muestra el partido en los resultados. Para eso pide, además del nombre y la
// fecha, la cancha (location): los partidos que la traen (ESPN) la llevan; el fixture provisorio
// de Promiedos no la tiene, y esos partidos quedan sin location hasta que ESPN los cargue.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { horaAConfirmar } from '../../JavaScript/lib/ics.js';
import { elegirProximo } from '../../JavaScript/home/renderProximo.js';

const ZONA = 'America/Argentina/Buenos_Aires';
const fechaFmt = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA });
const horaFmt = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
const diaFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }); // AAAA-MM-DD

const leer = (archivo) => (existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : null);

// Rival que todavía no se sabe (cruces de copa): ese partido no se muestra.
const sinRival = (t) => !t?.id || t.id === 'a-definir';

// "Liga Profesional · Apertura 2027" o "Copa Libertadores" (una fase que es solo el año no suma).
export function nombreTorneo(meta) {
  const { name, phase } = meta?.competition ?? {};
  return [name, phase && /\D/.test(phase) ? phase : null].filter(Boolean).join(' · ');
}

// Torneos con partidos de los clubes: las ligas argentinas (las de Europa no tienen calendarios:
// no son de los clubes del sitio) y las copas. `ahora`: la hora de los datos más nuevos, para que
// la página dependa solo de data/ (con la hora real, el control del CI fallaría solo).
export function torneosDeLosDatos(config, leerJson = leer) {
  const torneos = [
    ...config.ligas.filter((l) => l.calendarios !== false).map((l) => ({ ...l, argentina: true })),
    ...config.copas,
  ].map(({ dir, argentina }) => {
    const meta = leerJson(join(dir, 'meta.json'));
    return {
      nombre: nombreTorneo(meta),
      argentina: Boolean(argentina),
      actualizado: Date.parse(meta?.updatedAt ?? '') || 0,
      partidos: leerJson(join(dir, 'fixtures.json'))?.league?.matches ?? [],
    };
  });
  const ahora = Math.max(0, ...torneos.map((t) => t.actualizado)) || Date.now();
  return { torneos, ahora };
}

// El próximo partido del club que no empezó, con su torneo; null si no tiene ninguno cargado.
export function proximoDelClub(id, { torneos, ahora }) {
  const suyos = torneos.flatMap((t) => t.partidos
    .filter((m) => (m.home?.id === id || m.away?.id === id) && !sinRival(m.home) && !sinRival(m.away))
    .map((m) => ({ ...m, torneo: t.nombre, argentina: t.argentina })));
  return elegirProximo(suyos, { omitirEnJuego: true, ahora });
}

// Lo que se lee en la página: "domingo, 24 de enero de 2027 · 21:30 (hora de Argentina)".
export function textosPartido(m) {
  const d = new Date(m.date);
  const dia = fechaFmt.format(d);
  const hora = horaAConfirmar(m.date) ? 'hora a confirmar' : `${horaFmt.format(d)} (hora de Argentina)`;
  return {
    rivales: `${m.home.name} vs ${m.away.name}`,
    cuando: `${dia} · ${hora}`,
    torneo: [m.torneo, m.round].filter(Boolean).join(' · '),
    cancha: m.venue ?? null,
    aviso: m.status === 'postergado' ? 'Partido postergado: todavía no tiene fecha nueva.'
      : m.provisional ? 'Fecha provisoria: puede cambiar cuando se confirme el fixture.' : null,
  };
}

const equipo = (t) => ({ '@type': 'SportsTeam', name: t.name });

// SportsEvent de schema.org (https://developers.google.com/search/docs/appearance/structured-data/event).
// Sin hora confirmada va solo el día: una hora inventada sería un dato falso.
export function datosEstructurados(m, { url, imagen }) {
  const t = textosPartido(m);
  const datos = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: t.rivales,
    description: t.torneo ? `${t.rivales}, ${t.torneo}.` : `${t.rivales}.`,
    sport: 'Fútbol',
    startDate: horaAConfirmar(m.date) ? diaFmt.format(new Date(m.date)) : m.date,
    eventStatus: `https://schema.org/${m.status === 'postergado' ? 'EventPostponed' : 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    homeTeam: equipo(m.home),
    awayTeam: equipo(m.away),
    url,
    image: [imagen],
  };
  if (m.venue) {
    datos.location = { '@type': 'Place', name: m.venue };
    if (m.argentina) datos.location.address = { '@type': 'PostalAddress', addressCountry: 'AR' };
  }
  return datos;
}

// Para meter el JSON en un <script>: sin "<" que pueda cerrar la etiqueta.
export const jsonEnHtml = (datos) => JSON.stringify(datos, null, 2).replace(/</g, '\\u003c');

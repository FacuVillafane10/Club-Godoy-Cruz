// Copas de un solo cruce (Trofeo de Campeones, Supercopa…) desde Promiedos, para las que ESPN no
// tiene datos. Sale en el mismo formato de data/ que una liga (meta, standings, fixtures,
// scorers), sin tabla ni goleadores: solo los partidos, con el resultado.
//
// La página de la copa (www.promiedos.com.ar/league/…) trae las fases en `brackets` y la API
// (api.promiedos.com.ar/league/games/{id}/{clave}) los partidos de cada ronda. Los horarios
// vienen en la hora del servidor (3 horas menos que la argentina): ver horaDeServidor.
//
// Solo este archivo y promiedos.mjs conocen la forma de las respuestas de Promiedos.

import { EQUIPOS_ESPN, fechaLocal, slug } from './espn.mjs';
import { EQUIPOS_PROMIEDOS, horaDeServidor } from './promiedos.mjs';
import { seasonStatus } from '../lib/output.mjs';
import { estadoDe, estadoJuego } from '../../JavaScript/lib/promiedos-partido.js';

export { estadoDe };

// Código del sitio → nombre.
const NOMBRE_POR_CODIGO = new Map(Object.values(EQUIPOS_ESPN));

// Equipo de Promiedos → equipo del sitio, con el mismo id que en las ligas (slug del nombre)
// para que el club elegido se reconozca. Uno que no está en EQUIPOS_PROMIEDOS se muestra con el
// nombre de Promiedos y sin escudo.
export function makeMapperPromiedos(logos = new Set()) {
  return (t) => {
    const codigo = EQUIPOS_PROMIEDOS[t?.url_name];
    const nombre = (codigo && NOMBRE_POR_CODIGO.get(codigo)) ?? t?.name ?? '?';
    return {
      id: slug(nombre),
      name: nombre,
      shortName: codigo ?? t?.short_name ?? nombre.slice(0, 3).toUpperCase(),
      logo: codigo && logos.has(codigo) ? `fotos/escudos/${codigo}.png` : null,
    };
  };
}

// Un partido de la API (o del bracket de la página) → partido de data/.
export function juegoAPartido(g, mapTeam, ronda = '') {
  const [local, visitante] = g.teams ?? [];
  if (!local || !visitante || !g.id) throw new Error(`partido ${g.id ?? '?'} sin equipos`);
  const ms = horaDeServidor(g.start_time);
  if (Number.isNaN(ms)) throw new Error(`partido ${g.id}: hora ilegible (${g.start_time})`);
  const home = mapTeam(local);
  const away = mapTeam(visitante);
  // El minuto de juego solo lo usa el marcador en vivo: no va a data/.
  const { clock: _clock, ...estado } = estadoJuego(g, home, away);
  return { id: String(g.id), round: ronda, date: fechaLocal(new Date(ms).toISOString()), home, away, venue: null, ...estado };
}

const byDate = (a, b) => new Date(a.date) - new Date(b.date);

// Nombre de la fase de cada partido de la página ("Final"), por id de partido.
export function fasesDePagina(pagina) {
  const fases = new Map();
  for (const etapa of pagina?.brackets?.stages ?? []) {
    for (const grupo of etapa.groups ?? []) for (const g of grupo.games ?? []) fases.set(String(g.id), etapa.name ?? '');
  }
  return fases;
}

// pagina: datos de la página de la copa; rondas: respuestas de la API (una por filtro, con su
// nombre). Devuelve data/ de la copa.
export function normalizarCopa({ pagina, rondas, mapTeam, now = new Date() }) {
  const nombre = pagina?.league?.name;
  const id = pagina?.league?.id;
  if (!nombre || !id) throw new Error('la página de la copa no trae league.name / league.id (¿cambió la página?)');
  const fases = fasesDePagina(pagina);
  const porId = new Map();
  for (const { filtro, body } of rondas) {
    if (!Array.isArray(body?.games)) throw new Error(`${nombre}: la API no trae games (${filtro})`);
    for (const g of body.games) {
      if (porId.has(String(g.id))) continue;
      const ronda = fases.get(String(g.id)) ?? (filtro === 'Partidos actuales' ? '' : filtro);
      porId.set(String(g.id), juegoAPartido(g, mapTeam, ronda));
    }
  }
  const matches = [...porId.values()].sort(byDate);
  if (!matches.length) throw new Error(`${nombre}: no hay partidos`);
  const year = Number(matches[0].date.slice(0, 4));
  return {
    meta: {
      schemaVersion: 1,
      season: year,
      competition: { id: `promiedos-${id}`, name: nombre, phase: String(year) },
      team: null,
      status: seasonStatus(matches),
      startsAt: matches[0].date.slice(0, 10),
      source: 'promiedos',
      updatedAt: now.toISOString(),
    },
    standings: { schemaVersion: 1, tables: [] },
    fixtures: { schemaVersion: 1, teamId: null, matches: [], league: { name: `${nombre} ${year}`, matches } },
    scorers: { schemaVersion: 1, league: [], team: [] },
  };
}

// Descarga: la página de la copa y cada ronda de su API.
export async function fetchCopa(client, { promiedos }, { logos = new Set(), now = new Date() } = {}) {
  const pagina = await client.page(promiedos);
  const id = pagina?.league?.id;
  const filtros = pagina?.games?.filters;
  if (!id || !Array.isArray(filtros) || !filtros.length) throw new Error('la copa no trae games.filters (¿cambió la página?)');
  const rondas = [];
  for (const f of filtros) rondas.push({ filtro: f.name, body: await client.api(`league/games/${id}/${f.key}`) });
  return normalizarCopa({ pagina, rondas, mapTeam: makeMapperPromiedos(logos), now });
}

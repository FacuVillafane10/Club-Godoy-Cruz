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

// Estado del partido según Promiedos: status.enum 1 = programado, 3 = terminado (incluye
// "Por penales" y "En Tiempo Extra"), el resto = en juego. Un partido aplazado o suspendido lo
// dice el nombre. Supuesto: el 2 es "en juego" (no hay un partido en vivo de muestra).
export function estadoDe(status) {
  const nombre = String(status?.name ?? '');
  if (/aplaz|posterg/i.test(nombre)) return 'postergado';
  if (/suspend|abandon/i.test(nombre)) return 'suspendido';
  if (status?.enum === 1) return 'programado';
  if (status?.enum === 3) return 'finalizado';
  return 'en-juego';
}

const entero = (n) => (Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : null);

// Un partido de la API (o del bracket de la página) → partido de data/.
export function juegoAPartido(g, mapTeam, ronda = '') {
  const [local, visitante] = g.teams ?? [];
  if (!local || !visitante || !g.id) throw new Error(`partido ${g.id ?? '?'} sin equipos`);
  const ms = horaDeServidor(g.start_time);
  if (Number.isNaN(ms)) throw new Error(`partido ${g.id}: hora ilegible (${g.start_time})`);
  const estado = estadoDe(g.status);
  const home = mapTeam(local);
  const away = mapTeam(visitante);
  const [gl, gv] = [entero(g.scores?.[0]), entero(g.scores?.[1])];
  const m = {
    id: String(g.id),
    round: ronda,
    date: fechaLocal(new Date(ms).toISOString()),
    status: estado,
    home,
    away,
    score: (estado === 'finalizado' || estado === 'en-juego') && gl !== null && gv !== null ? { home: gl, away: gv } : null,
    venue: null,
  };
  // Definido por penales: mismo texto que ESPN (el tablero lee "X ganó 4-2 en los penales").
  const [pl, pv] = [entero(g.penalties?.[0]), entero(g.penalties?.[1])];
  if (estado === 'finalizado' && pl !== null && pv !== null && pl !== pv) {
    const gana = pl > pv ? home : away;
    m.detail = `${gana.name} ganó ${Math.max(pl, pv)}-${Math.min(pl, pv)} en los penales`;
  } else if (estado === 'finalizado' && /tiempo extra/i.test(g.status?.name ?? '')) {
    m.detail = 'Alargue';
  }
  return m;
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

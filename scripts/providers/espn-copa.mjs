// Copas desde ESPN (Copa Argentina, Libertadores, Sudamericana), en el mismo formato de data/ que
// una liga. A diferencia de las ligas, el marcador de una copa acepta el año entero en un solo
// pedido (dates=AAAA), así que no hace falta pedir día por día ni guardar un caché.
//
// Lo que ESPN todavía no sabe no se inventa:
// - Un cruce sorteado pero sin día trae una fecha de relleno (los 32 de la primera fase de la Copa
//   Argentina, todos el mismo día) y timeValid: false. Va aparte, en fixtures.league.sinFecha, con
//   date: null: así no aparece como próximo partido, ni en un día, ni en los calendarios.
// - Un equipo sin definir ("TBD Home") se llama "A definir".

import { asignarFechas, eventToMatch, makeTeamMapper, normalizeStandings } from './espn.mjs';
import { seasonStatus } from '../lib/output.mjs';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const STANDINGS = 'https://site.api.espn.com/apis/v2/sports/soccer';
// Sin limit ESPN corta en 100 partidos (la Libertadores tiene más de 150).
const LIMITE = 1000;

// Fase de ESPN (season.slug) → nombre del sitio.
const FASES = {
  'first-stage': 'Fase 1',
  'second-stage': 'Fase 2',
  'third-stage': 'Fase 3',
  'group-stage': 'Fase de grupos',
  'knockout-round-playoffs': 'Playoffs',
  'round-of-64': '32avos de final',
  'round-of-32': '16avos de final',
  'round-of-16': 'Octavos de final',
  quarterfinals: 'Cuartos de final',
  semifinals: 'Semifinal',
  final: 'Final',
};

const A_DEFINIR = { id: 'a-definir', name: 'A definir', shortName: '?', logo: null };
const sinDefinir = (t) => t.id === A_DEFINIR.id;

function mapperDeCopa(logos) {
  const mapTeam = makeTeamMapper(logos);
  return (t) => (/^TBD\b/i.test(t?.displayName ?? '') ? { ...A_DEFINIR } : mapTeam(t));
}

const byDate = (a, b) => new Date(a.date) - new Date(b.date);
const terminado = (m) => m.status === 'finalizado' || m.status === 'suspendido';

// Nombra la ronda de cada partido: "Grupos, fecha 3" y, en los cruces a dos partidos,
// "Octavos de final, ida" / "…, vuelta".
function nombrarRondas(matches) {
  const grupos = matches.filter((m) => m.round === FASES['group-stage']);
  const fechas = new Map(asignarFechas(grupos.map((m) => ({ ...m }))).map((m) => [m.id, m.matchday]));
  for (const m of grupos) m.round = `Grupos, fecha ${fechas.get(m.id)}`;

  const cruces = new Map();
  for (const m of matches) {
    if (grupos.includes(m) || sinDefinir(m.home) || sinDefinir(m.away)) continue;
    const clave = [m.round, ...[m.home.id, m.away.id].sort()].join('|');
    cruces.set(clave, [...(cruces.get(clave) ?? []), m]);
  }
  for (const [ida, vuelta, otro] of cruces.values()) {
    if (!vuelta || otro) continue;
    ida.round += ', ida';
    vuelta.round += ', vuelta';
  }
}

// Partidos de la respuesta de ESPN: { matches, sinFecha }.
export function partidosDeCopa(body, mapTeam) {
  const matches = [];
  const sinFecha = [];
  for (const e of body?.events ?? []) {
    const m = { ...eventToMatch(e, mapTeam), round: FASES[e.season?.slug] ?? '' };
    if (sinDefinir(m.home) && sinDefinir(m.away)) continue; // no dice nada
    const conHora = e.timeValid ?? e.competitions?.[0]?.timeValid;
    if (conHora === false && !terminado(m) && m.status !== 'en-juego') sinFecha.push({ ...m, date: null });
    else matches.push(m);
  }
  matches.sort(byDate);
  nombrarRondas(matches);
  return { matches, sinFecha };
}

// Descarga una copa. copa.espn: { league, competitionName, zonas }. La edición es la que ESPN tiene
// como actual o, si esa ya terminó y la del año siguiente tiene partidos, la siguiente.
export async function fetchCopaEspn(client, { espn }, { logos = new Set(), now = new Date() } = {}) {
  const { league, competitionName, zonas = [] } = espn;
  const mapTeam = mapperDeCopa(logos);
  const edicion = async (anio) => partidosDeCopa(await client.get(`${SITE}/${league}/scoreboard?dates=${anio}&limit=${LIMITE}`), mapTeam);
  const vacia = (x) => !x.matches.length && !x.sinFecha.length;

  const actual = await client.get(`${SITE}/${league}/scoreboard`);
  let year = actual?.leagues?.[0]?.season?.year;
  if (!year) throw new Error(`${competitionName}: ESPN no informa la temporada (¿cambió la respuesta?)`);
  let copa = await edicion(year);
  if (!copa.sinFecha.length && copa.matches.every(terminado)) {
    const siguiente = await edicion(year + 1);
    if (!vacia(siguiente)) {
      copa = siguiente;
      year += 1;
    }
  }
  if (vacia(copa)) throw new Error(`${competitionName} ${year}: ESPN no trae partidos`);

  // Antes de la fase de grupos (y en la Copa Argentina) no hay tablas.
  const tabla = await client.get(`${STANDINGS}/${league}/standings?season=${year}`);
  const standings = tabla?.season?.year === year
    ? normalizeStandings(tabla, mapTeam, zonas) : { schemaVersion: 1, tables: [] };

  const { matches, sinFecha } = copa;
  return {
    meta: {
      schemaVersion: 1,
      season: year,
      competition: { id: `espn-${league}`, name: competitionName, phase: String(year) },
      team: null,
      // Con cruces sin fecha la copa sigue, aunque lo ya programado haya terminado.
      status: sinFecha.length && matches.some(terminado) ? 'en-curso' : seasonStatus(matches),
      startsAt: matches[0]?.date.slice(0, 10) ?? null,
      source: 'espn',
      updatedAt: now.toISOString(),
    },
    standings,
    fixtures: {
      schemaVersion: 1,
      teamId: null,
      matches: [],
      league: { name: `${competitionName} ${year}`, matches, ...(sinFecha.length ? { sinFecha } : {}) },
    },
    scorers: { schemaVersion: 1, league: [], team: [] },
  };
}

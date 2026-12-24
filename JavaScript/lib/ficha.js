// Ficha de un partido: incidencias, estadísticas, formaciones, canal, árbitro e historial. Se pide
// al abrirla, directo desde el navegador; no se guarda nada en data/. Sin DOM: se prueba con node --test.
//
// - ESPN (summary): incidencias, estadísticas, formaciones y árbitro.
// - Promiedos (gamecenter): canal en Argentina, historial y, si ESPN no lo tiene, estadísticas y
//   árbitro. ESPN también trae canales, pero son los de Estados Unidos: no se usan.
//
// Las dos fuentes son independientes: si una falla, la ficha muestra lo de la otra.

import { idPromiedos } from './abrir-ficha.js';
import { ligaDe } from './envivo.js';
import { estadoPartido } from './espn-partido.js';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const PROMIEDOS = 'https://api.promiedos.com.ar';
// Sin este encabezado, games/ y gamecenter/ responden {}. El valor no importa.
const ENCABEZADO = { 'x-ver': '1' };
const ANTES = 2 * 60 * 60 * 1000; // ESPN publica las formaciones cerca de una hora antes
const LIMITE = 10 * 1000; // una fuente que no responde no deja la ficha cargando

// Liga de ESPN → id de la liga en Promiedos, para buscar ahí el mismo partido.
export const LIGAS_PROMIEDOS = {
  'arg.1': 'hc',
  'arg.2': 'ebj',
  'arg.copa': 'gea',
  'conmebol.libertadores': 'bac',
  'conmebol.sudamericana': 'dij',
  'eng.1': 'h',
  'esp.1': 'bb',
  'ita.1': 'bh',
  'ger.1': 'cf',
  'fra.1': 'df',
};

// --- Qué pedir ---

// Falta mucho para el partido: ESPN todavía no tiene nada.
export const esPrevia = (m, ahora = new Date()) => ['programado', 'postergado'].includes(m.status)
  && new Date(m.date) - ahora > ANTES;

// --- El mismo partido en Promiedos ---

// Nombres que las dos fuentes escriben distinto (los demás comparten alguna palabra).
const SINONIMOS = {
  psg: ['paris', 'saint', 'germain'], koln: ['cologne'], hamburger: ['hamburg'], internazionale: ['inter'], rennais: ['rennes'],
};

function palabras(...textos) {
  const todas = textos.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter((p) => p.length > 2);
  return new Set(todas.flatMap((p) => SINONIMOS[p] ?? [p]));
}

// Cuántas palabras del nombre más corto están en el otro (0 a 1) y, para desempatar, un poco más
// cuanto menos palabras sobran: "Independiente" es Independiente antes que Independiente Rivadavia.
function parecido(propio, ajeno) {
  const a = palabras(propio.name, propio.id);
  const b = palabras(ajeno?.name ?? '', ajeno?.url_name ?? '');
  const comunes = [...a].filter((p) => b.has(p)).length;
  return comunes ? comunes / Math.min(a.size, b.size) + comunes / (10 * new Set([...a, ...b]).size) : 0;
}

// El partido `m` entre los de su liga ese día (respuesta de games/DD-MM-AAAA). Tienen que coincidir
// los dos equipos, cada uno de su lado, y no puede haber dos candidatos iguales: ante la duda, null
// (mejor sin canal que con el de otro partido).
export function buscarJuego(body, m, ligaPromiedos) {
  const candidatos = (body?.leagues ?? []).filter((l) => l.id === ligaPromiedos).flatMap((l) => l.games ?? [])
    .map((g) => ({ id: g.id, local: parecido(m.home, g.teams?.[0]), visita: parecido(m.away, g.teams?.[1]) }))
    .filter((c) => c.local && c.visita)
    .map((c) => ({ id: c.id, puntos: c.local + c.visita }))
    .sort((a, b) => b.puntos - a.puntos);
  return candidatos.length && candidatos[0].puntos !== candidatos[1]?.puntos ? candidatos[0].id : null;
}

// --- Lectura de ESPN ---

function tipoDe(k) {
  const t = k.type?.type ?? '';
  if (k.scoringPlay) {
    if (/own/.test(t)) return 'en-contra';
    return /penalty/.test(t) ? 'gol-penal' : 'gol';
  }
  if (/^penalty/.test(t)) return 'penal-errado';
  return { 'yellow-card': 'amarilla', 'red-card': 'roja', substitution: 'cambio' }[t] ?? null;
}

// Lo que pasó en el partido, en orden: { tipo, lado, minuto, jugador, otro? }. En un cambio,
// `jugador` entra y `otro` sale; en un gol, `otro` es la asistencia. Sin la definición por penales
// (el resultado de la tanda ya está en el detalle del partido).
function incidencias(keyEvents, lados) {
  return (keyEvents ?? []).flatMap((k) => {
    const tipo = tipoDe(k);
    const lado = lados[k.team?.id];
    const [jugador, otro] = (k.participants ?? []).map((p) => p.athlete?.displayName);
    if (!tipo || !lado || !jugador || k.shootout) return [];
    const i = { tipo, lado, minuto: k.clock?.displayValue ?? '', jugador };
    if (otro && ['cambio', 'gol'].includes(tipo)) i.otro = otro;
    return [i];
  });
}

const PUESTOS = ['Arquero', 'Defensores', 'Mediocampistas', 'Delanteros'];
function puestoDe(abrev = '') {
  if (abrev === 'G') return 0;
  if (/^(CD|LB|RB|SW|LWB|RWB)/.test(abrev)) return 1;
  if (/M/.test(abrev)) return 2;
  return 3;
}

function formacion(r, propias) {
  const minuto = (campo, nombre) => propias.find((i) => i.tipo === 'cambio' && i[campo] === nombre)?.minuto ?? null;
  const jugadores = (r.roster ?? []).filter((p) => p.athlete?.displayName).map((p) => {
    const nombre = p.athlete.displayName;
    return {
      nombre,
      numero: p.jersey ?? '',
      titular: Boolean(p.starter),
      puesto: puestoDe(p.position?.abbreviation),
      entra: p.subbedIn ? minuto('jugador', nombre) ?? '' : null,
      sale: p.subbedOut ? minuto('otro', nombre) ?? '' : null,
    };
  });
  const titulares = jugadores.filter((j) => j.titular);
  // Con menos de 11 todavía no está confirmada.
  if (titulares.length < 11) return null;
  return {
    esquema: r.formation ?? null,
    lineas: PUESTOS.map((titulo, i) => ({ titulo, jugadores: titulares.filter((j) => j.puesto === i) }))
      .filter((l) => l.jugadores.length),
    suplentes: jugadores.filter((j) => !j.titular).sort((a, b) => (b.entra !== null) - (a.entra !== null)),
  };
}

const ESTADISTICAS = [
  ['possessionPct', 'Posesión', '%'], ['totalShots', 'Remates'], ['shotsOnTarget', 'Remates al arco'],
  ['wonCorners', 'Córners'], ['foulsCommitted', 'Faltas'], ['offsides', 'Fuera de juego'],
  ['saves', 'Atajadas'], ['accuratePasses', 'Pases bien dados'],
];

// Fila de estadística con el ancho de cada barra (0 a 100). null si falta un lado.
function estadistica(nombre, home, away, unidad = '') {
  const [h, a] = [home, away].map((v) => Number.parseFloat(v));
  if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
  const parte = h + a ? Math.round((h / (h + a)) * 100) : 50;
  // Los porcentajes se muestran enteros y suman 100.
  if (unidad) return { nombre, home: `${parte}${unidad}`, away: `${100 - parte}${unidad}`, parte };
  return { nombre, home: String(h), away: String(a), parte };
}

export function fichaDeEspn(body, m) {
  const comp = body?.header?.competitions?.[0] ?? {};
  const lados = Object.fromEntries((comp.competitors ?? []).map((c) => [c.team?.id ?? c.id, c.homeAway]));
  const idLocal = Object.keys(lados).find((id) => lados[id] === 'home');
  // El encabezado no trae los goles ni la nota de los penales: esos quedan los del partido.
  const { status, score, clock } = estadoPartido({ competitions: [comp] }, (t) => (String(t?.id) === idLocal ? m.home : m.away));
  const empezo = Boolean(score);
  const sucesos = incidencias(body?.keyEvents, lados);
  const porLado = (lado) => {
    const r = (body?.rosters ?? []).find((x) => x.homeAway === lado);
    return r ? formacion(r, sucesos.filter((i) => i.lado === lado)) : null;
  };
  const equipos = body?.boxscore?.teams ?? [];
  const valor = (lado, nombre) => equipos.find((t) => (t.homeAway ?? lados[t.team?.id]) === lado)
    ?.statistics?.find((s) => s.name === nombre)?.displayValue;
  const formaciones = { home: porLado('home'), away: porLado('away') };
  return {
    estado: comp.status ? { status, score, clock: clock ?? null } : null,
    incidencias: sucesos,
    // Antes de empezar, ESPN manda los promedios de la temporada: no son de este partido.
    estadisticas: empezo
      ? ESTADISTICAS.map(([n, texto, u]) => estadistica(texto, valor('home', n), valor('away', n), u)).filter(Boolean) : [],
    formaciones: formaciones.home || formaciones.away ? formaciones : null,
    arbitro: body?.gameInfo?.officials?.[0]?.displayName ?? null,
  };
}

// --- Lectura de Promiedos ---

// Señales de afuera que Promiedos mezcla con las argentinas.
const DE_AFUERA = ['Sportdigital'];
const NOMBRES = {
  'Total Remates': 'Remates', 'Saques de Esquina': 'Córners', 'Fueras de Juego': 'Fuera de juego',
};
const MOSTRAR = ['Posesión', 'Remates', 'Remates al arco', 'Córners', 'Faltas', 'Fuera de juego'];

export function fichaDePromiedos(body) {
  const g = body?.game;
  if (!g) return null;
  const info = (nombre) => (g.game_info ?? []).find((i) => i.name === nombre)?.value ?? null;
  const local = g.teams?.[0]?.id;
  const cruces = (g.head_to_head?.games ?? []).filter((x) => x.id !== g.id && x.scores?.length >= 2).map((x) => ({
    fecha: String(x.start_time ?? '').slice(0, 10).split('-').reverse().join('-'),
    torneo: x.league?.name ?? '',
    home: x.teams?.[0]?.name ?? '',
    away: x.teams?.[1]?.name ?? '',
    score: { home: Math.trunc(x.scores[0]), away: Math.trunc(x.scores[1]) },
    localEsLocal: x.teams?.[0]?.id === local,
  }));
  // Quién ganó más, desde el local de este partido. Un cruce definido por penales cuenta como empate.
  const total = { home: 0, away: 0, empates: 0 };
  for (const { score: s, localEsLocal } of cruces) {
    if (s.home === s.away) total.empates += 1;
    else total[(s.home > s.away) === localEsLocal ? 'home' : 'away'] += 1;
  }
  return {
    canales: [...new Set(String(info('Arg TV') ?? '').split(',').map((c) => c.trim()).filter(Boolean))].filter((c) => !DE_AFUERA.includes(c)),
    arbitro: info('Árbitro'),
    estadio: info('Estadio'),
    estadisticas: (g.statistics ?? []).map((s) => ({ ...s, name: NOMBRES[s.name] ?? s.name }))
      .filter((s) => MOSTRAR.includes(s.name))
      .sort((a, b) => MOSTRAR.indexOf(a.name) - MOSTRAR.indexOf(b.name))
      .map((s) => estadistica(s.name, s.values?.[0], s.values?.[1], /%/.test(s.values?.[0]) ? '%' : '')).filter(Boolean),
    historial: cruces.length ? { ...total, cruces: cruces.map(({ localEsLocal, ...c }) => c) } : null,
  };
}

// --- Pedidos ---

async function pedir(fetchImpl, url, headers) {
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(LIMITE) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function dePromiedos(m, meta, fetchImpl) {
  let id = idPromiedos(m, meta);
  if (!id) {
    const liga = LIGAS_PROMIEDOS[ligaDe(meta)];
    if (!liga) return null;
    const dia = m.date.slice(0, 10).split('-').reverse().join('-');
    id = buscarJuego(await pedir(fetchImpl, `${PROMIEDOS}/games/${dia}?country_id=AR`, ENCABEZADO), m, liga);
    if (!id) return null;
  }
  return fichaDePromiedos(await pedir(fetchImpl, `${PROMIEDOS}/gamecenter/${id}?country_id=AR`, ENCABEZADO));
}

// La ficha completa. `previa`: lo de Promiedos ya bajado, para no volver a pedirlo en cada
// actualización de un partido en juego. Rechaza solo si fallaron todas las fuentes que se pidieron.
export async function cargarFicha(m, meta, { fetchImpl = fetch, ahora = new Date(), previa = null } = {}) {
  const conEspn = !idPromiedos(m, meta) && !esPrevia(m, ahora);
  const [espn, promiedos] = await Promise.allSettled([
    conEspn ? pedir(fetchImpl, `${SITE}/${ligaDe(meta)}/summary?event=${m.id}`).then((b) => fichaDeEspn(b, m)) : null,
    previa ?? dePromiedos(m, meta, fetchImpl),
  ]);
  if (promiedos.status === 'rejected' && (!conEspn || espn.status === 'rejected')) throw promiedos.reason;
  const e = espn.value ?? null;
  const p = promiedos.value ?? null;
  return {
    estado: e?.estado ?? null,
    incidencias: e?.incidencias ?? [],
    estadisticas: e?.estadisticas?.length ? e.estadisticas : p?.estadisticas ?? [],
    formaciones: e?.formaciones ?? null,
    arbitro: e?.arbitro ?? p?.arbitro ?? null,
    estadio: m.venue ?? p?.estadio ?? null,
    canales: p?.canales ?? [],
    historial: p?.historial ?? null,
    // Para la próxima actualización; null si falló, así se vuelve a pedir.
    promiedos: promiedos.status === 'rejected' ? null : p ?? {},
    // Alguna fuente falló: la ficha lo avisa en vez de dar a entender que no hay más datos.
    incompleta: espn.status === 'rejected' || promiedos.status === 'rejected',
  };
}

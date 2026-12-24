// Cuotas 1 X 2 de The Odds API (the-odds-api.com) en data/cuotas.json. Se consultan para los partidos
// por jugar; las de un partido que ya empezó quedan guardadas como estaban (las de antes del inicio).
//
// Uso: ODDS_API_KEY=... node scripts/fetch-cuotas.mjs [--todas] [--dry-run]
//   --todas    consulta también las ligas de Europa aunque ya se hayan consultado hoy
//   --dry-run  baja y cruza, pero no escribe el archivo
//
// Plan gratis: 500 consultas por mes; cada liga es 1 consulta (mercado h2h, región eu). Por eso:
// - Argentina, en cada corrida (el workflow corre cada 3 horas): hasta 240 por mes.
// - Europa (5 ligas), cada una si pasaron 20 horas desde la última consulta: hasta 175 por mes. No depende
//   de la hora: GitHub atrasa o saltea corridas y una hora fija podía no tocar nunca.
// - Una liga sin partidos en los próximos días no se consulta.
// Sin ODDS_API_KEY no hace nada (sale bien): el sitio no muestra el interruptor de cuotas.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { combinarCuotas, cruzarCuotas, tienePartidosPronto, tocaConsultar } from './lib/cuotas.mjs';

const API = 'https://api.the-odds-api.com/v4/sports';
const SALIDA = 'data/cuotas.json';
// Si quedan menos consultas que esto en el mes, no se gasta más.
const RESERVA = 10;

// Liga del sitio (clave de JavaScript/home/config.js) → sus partidos y su deporte en The Odds API.
// La Primera Nacional no está en The Odds API.
export const LIGAS = [
  { clave: 'primera', fixtures: 'data/fixtures.json', deporte: 'soccer_argentina_primera_division', europa: false },
  { clave: 'premier', fixtures: 'data/europa/premier/fixtures.json', deporte: 'soccer_epl', europa: true },
  { clave: 'laliga', fixtures: 'data/europa/laliga/fixtures.json', deporte: 'soccer_spain_la_liga', europa: true },
  { clave: 'serie-a', fixtures: 'data/europa/serie-a/fixtures.json', deporte: 'soccer_italy_serie_a', europa: true },
  { clave: 'bundesliga', fixtures: 'data/europa/bundesliga/fixtures.json', deporte: 'soccer_germany_bundesliga', europa: true },
  { clave: 'ligue-1', fixtures: 'data/europa/ligue-1/fixtures.json', deporte: 'soccer_france_ligue_one', europa: true },
];

const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const partidosDe = (ruta) => (existsSync(ruta) ? leer(ruta).league?.matches ?? [] : []);

async function main() {
  const args = new Set(process.argv.slice(2));
  const key = process.env.ODDS_API_KEY;
  if (!key) {
    console.log('Falta ODDS_API_KEY (se configura en GitHub Secrets): no se bajan cuotas.');
    return;
  }
  const ahora = new Date();
  const anterior = existsSync(SALIDA) ? leer(SALIDA) : null;

  const todos = [];
  const nuevas = {};
  // Última consulta de cada liga de Europa. Si falla no se anota: se prueba de nuevo en la próxima corrida.
  const consultas = { ...anterior?.consultas };
  let restantes = Infinity;
  let fallas = 0;
  for (const liga of LIGAS) {
    const partidos = partidosDe(liga.fixtures);
    todos.push(...partidos);
    if (liga.europa && !args.has('--todas') && !tocaConsultar(consultas[liga.clave], ahora)) {
      console.log(`  ${liga.clave}: ya se consultó en las últimas 20 horas`);
      continue;
    }
    if (!tienePartidosPronto(partidos, liga.europa ? 3 : 4, ahora)) {
      console.log(`  ${liga.clave}: sin partidos en los próximos días, no se consulta`);
      continue;
    }
    if (restantes < RESERVA) {
      console.log(`  ${liga.clave}: quedan ${restantes} consultas este mes, no se consulta`);
      continue;
    }
    const url = new URL(`${API}/${liga.deporte}/odds`);
    url.search = new URLSearchParams({ regions: 'eu', markets: 'h2h', oddsFormat: 'decimal', dateFormat: 'iso' }).toString();
    url.searchParams.set('apiKey', key);
    const res = await fetch(url);
    const quedan = Number(res.headers.get('x-requests-remaining'));
    if (Number.isFinite(quedan)) restantes = quedan;
    if (!res.ok) {
      fallas += 1;
      console.error(`✗ ${liga.clave}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      continue;
    }
    const eventos = await res.json();
    if (liga.europa) consultas[liga.clave] = ahora.toISOString();
    const { cuotas, sinCruzar } = cruzarCuotas(eventos, partidos);
    Object.assign(nuevas, cuotas);
    console.log(`  ${liga.clave}: ${eventos.length} partidos en The Odds API, ${Object.keys(cuotas).length} cruzados con ESPN`);
    if (sinCruzar.length) console.log(`    sin cruzar: ${sinCruzar.slice(0, 8).join(', ')}${sinCruzar.length > 8 ? '…' : ''}`);
  }
  if (Number.isFinite(restantes)) console.log(`Consultas que quedan este mes: ${restantes}`);

  const partidos = combinarCuotas(anterior?.partidos, nuevas, todos, ahora);
  const sinCambios = anterior && JSON.stringify([anterior.partidos, anterior.consultas ?? {}]) === JSON.stringify([partidos, consultas]);
  if (args.has('--dry-run')) {
    console.log(`(dry-run) ${Object.keys(partidos).length} partidos con cuotas; no se escribe ${SALIDA}.`);
  } else if (sinCambios) {
    console.log(`Sin cambios en ${SALIDA}.`);
  } else {
    writeFileSync(SALIDA, `${JSON.stringify({ schemaVersion: 1, actualizado: ahora.toISOString(), consultas, partidos }, null, 2)}\n`);
    console.log(`✓ ${SALIDA}: ${Object.keys(partidos).length} partidos con cuotas.`);
  }
  if (fallas) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main();

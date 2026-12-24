// Resumen de Lighthouse CI para el PR: arma una tabla con el puntaje de rendimiento y las métricas
// de la corrida del medio de cada página, y marca en el PR las que quedan por debajo de 90.
// Lee .lighthouseci/informes/manifest.json (lo escribe `lhci autorun` con target "filesystem").
import { readFile, appendFile } from 'node:fs/promises';

const MINIMO = 90;
const DIR = new URL('../../.lighthouseci/informes/', import.meta.url);
const NOMBRES = { '/': 'Inicio', '/html/partidos.html': 'Partidos' };

const segundos = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const METRICAS = [
  ['first-contentful-paint', 'Primer dibujo', segundos],
  ['largest-contentful-paint', 'Dibujo principal (LCP)', segundos],
  ['total-blocking-time', 'Bloqueo (TBT)', (ms) => `${Math.round(ms)} ms`],
  ['cumulative-layout-shift', 'Saltos (CLS)', (v) => v.toFixed(3).replace('.', ',')],
  ['speed-index', 'Speed Index', segundos],
];

let manifest;
try {
  manifest = JSON.parse(await readFile(new URL('manifest.json', DIR), 'utf8'));
} catch {
  console.log('No hay informes de Lighthouse (¿falló antes de medir?).');
  process.exit(0);
}

const filas = [];
const anotaciones = [];
for (const corrida of manifest.filter((m) => m.isRepresentativeRun)) {
  const ruta = new URL(corrida.url).pathname;
  const nombre = NOMBRES[ruta] ?? ruta;
  const informe = JSON.parse(await readFile(corrida.jsonPath, 'utf8'));
  const puntaje = Math.round((informe.categories.performance.score ?? 0) * 100);
  const valores = METRICAS.map(([id, , formato]) => {
    const auditoria = informe.audits[id];
    return auditoria?.numericValue == null ? '-' : formato(auditoria.numericValue);
  });
  filas.push(`| ${nombre} | **${puntaje}**${puntaje < MINIMO ? ' ❌' : ''} | ${valores.join(' | ')} |`);

  if (puntaje < MINIMO) {
    // Lo que más le resta: las oportunidades con más ahorro estimado.
    const peores = Object.values(informe.audits)
      .filter((a) => a.details?.type === 'opportunity' && (a.details.overallSavingsMs ?? 0) >= 100)
      .sort((a, b) => b.details.overallSavingsMs - a.details.overallSavingsMs)
      .slice(0, 3)
      .map((a) => `${a.title} (~${segundos(a.details.overallSavingsMs)})`);
    const detalle = peores.length ? ` Lo que más resta: ${peores.join('; ')}.` : '';
    anotaciones.push(`::error title=Rendimiento de ${nombre}::Puntaje ${puntaje}, el mínimo es ${MINIMO}.${detalle}`);
  }
}

const tabla = [
  `### Lighthouse (celular, corrida del medio de 3)`,
  '',
  `| Página | Rendimiento | ${METRICAS.map(([, titulo]) => titulo).join(' | ')} |`,
  `| --- | --- | ${METRICAS.map(() => '---').join(' | ')} |`,
  ...filas,
  '',
  `Mínimo: ${MINIMO}. Los informes completos están en el artefacto "lighthouse" de esta corrida.`,
].join('\n');

console.log(tabla);
for (const linea of anotaciones) console.log(linea);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${tabla}\n`);

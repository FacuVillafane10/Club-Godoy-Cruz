// Resumen de Lighthouse CI para el PR: arma una tabla con el puntaje de rendimiento y las métricas
// de la corrida del medio de cada página, y marca en el PR las que quedan por debajo de su mínimo.
// Lee .lighthouseci/informes/manifest.json (lo escribe `lhci autorun` con target "filesystem").
import { readFile, appendFile } from 'node:fs/promises';

// Mínimos por página, los mismos de lighthouserc.cjs.
const MINIMOS = { '/': 90, '/html/partidos.html': 85 };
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

const TITULOS = {
  'first-contentful-paint': 'primer dibujo',
  'largest-contentful-paint': 'dibujo principal (LCP)',
  'total-blocking-time': 'bloqueo (TBT)',
  'cumulative-layout-shift': 'saltos de la página (CLS)',
  'speed-index': 'Speed Index',
};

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
  const MINIMO = MINIMOS[ruta] ?? 90;
  const informe = JSON.parse(await readFile(corrida.jsonPath, 'utf8'));
  const puntaje = Math.round((informe.categories.performance.score ?? 0) * 100);
  const valores = METRICAS.map(([id, , formato]) => {
    const auditoria = informe.audits[id];
    return auditoria?.numericValue == null ? '-' : formato(auditoria.numericValue);
  });
  filas.push(`| ${nombre} | **${puntaje}**${puntaje < MINIMO ? ' ❌' : ''} | ${valores.join(' | ')} |`);

  // Puntos que pierde cada métrica (peso de Lighthouse × lo que le falta para 1).
  const perdidas = informe.categories.performance.auditRefs
    .filter((ref) => ref.weight > 0 && informe.audits[ref.id])
    .map((ref) => ({ ref, auditoria: informe.audits[ref.id] }))
    .map(({ ref, auditoria }) => ({ titulo: TITULOS[ref.id] ?? auditoria.title, puntos: Math.round(ref.weight * (1 - (auditoria.score ?? 0))) }))
    .filter((p) => p.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos);

  // Detalle para el log: qué elemento es el dibujo principal y qué elementos saltan.
  console.log(`\n## ${nombre}: ${puntaje}`);
  console.log(`Pierde: ${perdidas.map((p) => `${p.titulo} -${p.puntos}`).join(', ') || 'nada'}`);
  const lcp = informe.audits['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node;
  if (lcp) console.log(`Dibujo principal: ${lcp.selector} «${(lcp.nodeLabel ?? '').slice(0, 80)}»`);
  const saltos = informe.audits['layout-shifts']?.details?.items ?? [];
  for (const salto of saltos.slice(0, 8)) {
    const causas = (salto.subItems?.items ?? []).map((c) => c.cause ?? c.extra?.value ?? '').filter(Boolean);
    console.log(`Salto ${salto.score?.toFixed(3)}: ${salto.node?.selector ?? '?'} «${(salto.node?.nodeLabel ?? '').slice(0, 60)}»${causas.length ? ` (causa: ${causas.join('; ')})` : ''}`);
  }

  if (puntaje < MINIMO) {
    const detalle = perdidas.length ? ` Lo que más resta: ${perdidas.slice(0, 3).map((p) => `${p.titulo} (-${p.puntos})`).join(', ')}.` : '';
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
  `Mínimos: Inicio ${MINIMOS['/']}, Partidos ${MINIMOS['/html/partidos.html']}. Los informes completos están en el artefacto "lighthouse" de esta corrida.`,
].join('\n');

console.log(tabla);
for (const linea of anotaciones) console.log(linea);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${tabla}\n`);

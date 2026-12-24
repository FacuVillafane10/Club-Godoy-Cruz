// TEMPORAL: vuelca datos del informe de Lighthouse para diagnosticar (se borra antes del merge).
import { readFile } from 'node:fs/promises';
const dir = '.lighthouseci/informes/';
const manifest = JSON.parse(await readFile(dir + 'manifest.json', 'utf8'));
for (const c of manifest.filter((m) => m.isRepresentativeRun)) {
  const r = JSON.parse(await readFile(c.jsonPath, 'utf8'));
  const nombre = new URL(c.url).pathname;
  console.log(`=== ${nombre}`);
  console.log('UA', r.environment?.networkUserAgent, 'screen', JSON.stringify(r.configSettings?.screenEmulation));
  console.log('layout-shifts', JSON.stringify(r.audits['layout-shifts']?.details?.items?.map((i) => ({ score: i.score, sel: i.node?.selector, rect: i.node?.boundingRect, snippet: i.node?.snippet?.slice(0, 200), sub: i.subItems })), null, 0));
  console.log('lcp-el', String(JSON.stringify(r.audits['largest-contentful-paint-element']?.details ?? r.audits['lcp-breakdown-insight']?.details ?? null)).slice(0, 1500)); console.log('cls-insight', String(JSON.stringify(r.audits['cls-culprits-insight']?.details ?? null)).slice(0, 3000));
  const thumbs = r.audits['screenshot-thumbnails']?.details?.items ?? [];
  thumbs.forEach((t, i) => console.log(`THUMB ${nombre} ${i} ${t.timing} ${t.data}`));
  const fin = r.fullPageScreenshot?.screenshot;
  if (fin) console.log(`FULL ${nombre} ${fin.width}x${fin.height} ${fin.data.length}`);
  console.log('final', `FINAL ${nombre} ${r.audits['final-screenshot']?.details?.data}`);
}

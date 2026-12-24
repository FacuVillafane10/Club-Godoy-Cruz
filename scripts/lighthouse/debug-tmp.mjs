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
  // thumbs
  const fin = r.fullPageScreenshot?.screenshot;
  if (fin) console.log(`FULL ${nombre} ${fin.width}x${fin.height} ${fin.data.length}`);
  console.log('final', `FINAL ${nombre} ${r.audits['final-screenshot']?.details?.data}`);
}
for (const c of manifest.filter((m) => m.isRepresentativeRun)) {
  const r = JSON.parse(await readFile(c.jsonPath, 'utf8'));
  const met = r.audits.metrics?.details?.items?.[0] ?? {};
  const lcp = met.observedLargestContentfulPaint;
  const t0 = met.observedNavigationStart ?? 0;
  console.log(`=== REQS ${new URL(c.url).pathname} observedLCP=${lcp} fcp=${met.observedFirstContentfulPaint} lcpSim=${met.largestContentfulPaint}`);
  const items = r.audits['network-requests']?.details?.items ?? [];
  for (const i of items.filter((x) => x.networkRequestTime <= lcp + 50)) console.log(`REQ ${Math.round(i.networkRequestTime)} ${Math.round(i.networkEndTime)} ${i.statusCode} ${i.resourceType} ${i.priority} ${i.transferSize} ${i.url.replace(/^http:\/\/localhost:\d+/, '').slice(0, 90)}`);
  console.log('REQ total', items.length);
}
for (const c of manifest.filter((m) => m.isRepresentativeRun)) {
  const r = JSON.parse(await readFile(c.jsonPath, 'utf8'));
  console.log(`=== TBT ${new URL(c.url).pathname}`);
  for (const t of (r.audits['long-tasks']?.details?.items ?? []).slice(0, 10)) console.log(`LARGA ${Math.round(t.startTime)} ${Math.round(t.duration)} ${String(t.url).replace(/^http:\/\/localhost:\d+/, '')}`);
  for (const b of (r.audits['bootup-time']?.details?.items ?? []).slice(0, 8)) console.log(`BOOT ${Math.round(b.total)} script=${Math.round(b.scripting)} ${String(b.url).replace(/^http:\/\/localhost:\d+/, '')}`);
  for (const m of (r.audits['mainthread-work-breakdown']?.details?.items ?? []).slice(0, 6)) console.log(`HILO ${m.group} ${Math.round(m.duration)}`);
}

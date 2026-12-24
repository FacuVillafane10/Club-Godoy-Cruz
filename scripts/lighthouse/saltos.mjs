// Diagnóstico para cuando el trabajo `rendimiento` marca algo: abre Inicio y Partidos en un
// celular como el que emula Lighthouse (con "Sin club", como lighthouserc.cjs) y lista cada salto (CLS) con lo
// que se movió y cuándo, los candidatos a dibujo principal (LCP) y las tareas largas (bloqueo).
// Lighthouse simula una red y un procesador lentos; acá todo va a velocidad real, así que los
// tiempos son más cortos, pero el orden de las cosas es el mismo.
//
// Correrlo: npm run saltos (usa el Chrome instalado; si no hay, el Chromium de Playwright).
import { chromium } from 'playwright';
import { levantarServidor } from '../a11y/servidor.mjs';

const PAGINAS = [
  { nombre: 'Inicio', ruta: '?equipo=' },
  { nombre: 'Partidos', ruta: 'html/partidos.html?equipo=' },
];
// Lo mismo que bloquea lighthouserc.cjs: el marcador en vivo.
const BLOQUEADOS = ['site.api.espn.com', 'api.promiedos.com.ar'];

function observar() {
  const describir = (n) => {
    if (!n || n.nodeType !== 1) return n?.nodeName ?? '?';
    const partes = [];
    for (let e = n; e && e.nodeType === 1 && partes.length < 4; e = e.parentElement) {
      partes.unshift(e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + [...e.classList].slice(0, 2).map((c) => `.${c}`).join(''));
      if (e.id) break;
    }
    return partes.join(' > ');
  };
  const caja = (r) => `y=${Math.round(r.y)} alto=${Math.round(r.height)}`;
  window.__saltos = [];
  window.__lcp = [];
  window.__largas = [];
  new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__saltos.push({
        valor: e.value,
        ms: Math.round(e.startTime),
        fuentes: e.sources.map((s) => `${describir(s.node)} (${caja(s.previousRect)} → ${caja(s.currentRect)})`),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) window.__lcp.push({ ms: Math.round(e.startTime), elemento: describir(e.element), tam: e.size });
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) window.__largas.push(`${Math.round(e.startTime)} ms (${Math.round(e.duration)} ms)`);
  }).observe({ type: 'longtask', buffered: true });
}

const servidor = await levantarServidor();
let navegador;
try {
  navegador = await chromium.launch({ channel: 'chrome' });
} catch {
  navegador = await chromium.launch();
}

try {
  for (const pagina of PAGINAS) {
    const contexto = await navegador.newContext({
      viewport: { width: 412, height: 823 },
      deviceScaleFactor: 1.75,
      isMobile: true,
      hasTouch: true,
      // El mismo teléfono que emula Lighthouse (Android): el sitio cambia algunas cosas en Android.
      userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    });
    await contexto.route('**/*', (ruta) => {
      const host = new URL(ruta.request().url()).hostname;
      return BLOQUEADOS.includes(host) ? ruta.abort() : ruta.continue();
    });
    await contexto.addInitScript(observar);
    const p = await contexto.newPage();
    await p.goto(servidor.url + pagina.ruta, { waitUntil: 'load' });
    await p.waitForTimeout(8000);
    const { saltos, lcp, largas } = await p.evaluate(() => ({ saltos: window.__saltos, lcp: window.__lcp, largas: window.__largas }));
    const total = saltos.reduce((s, x) => s + x.valor, 0);
    console.log(`\n## ${pagina.nombre}: CLS total ${total.toFixed(3)}`);
    for (const s of saltos.filter((x) => x.valor >= 0.001)) {
      console.log(`- salto de ${s.valor.toFixed(3)} a los ${s.ms} ms`);
      for (const f of s.fuentes) console.log(`    ${f}`);
    }
    for (const x of lcp) console.log(`- dibujo principal: ${x.elemento} (${x.tam} px²) a los ${x.ms} ms`);
    console.log(`- tareas largas: ${largas.length ? largas.join(', ') : 'ninguna'}`);
    await contexto.close();
  }
} finally {
  await navegador.close();
  await servidor.cerrar();
}

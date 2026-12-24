// Diagnóstico de saltos (CLS) y del dibujo principal (LCP) en celular, primera visita, como los ve
// Lighthouse: lista cada salto con el elemento que se movió, cuánto y cuándo. Sirve para encontrar
// qué los causa cuando el trabajo `rendimiento` marca CLS alto.
//
// Correrlo: npm run saltos (usa el Chrome instalado; si no hay, el Chromium de Playwright).
import { chromium } from 'playwright';
import { levantarServidor } from '../a11y/servidor.mjs';

const PAGINAS = [
  { nombre: 'Inicio', ruta: '' },
  { nombre: 'Partidos', ruta: 'html/partidos.html' },
];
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
  window.__pos = [];
  window.__textos = [];
  const t0 = performance.now();
  const mirar = () => {
    const f = document.querySelector('footer');
    const c = document.querySelector('main');
    const d = document.querySelector('dialog[open]');
    if (f) {
      const r = `pie=${Math.round(f.getBoundingClientRect().top)} main=${Math.round(c?.getBoundingClientRect().height ?? -1)} dialogo=${d ? 'abierto' : 'no'} scroll=${Math.round(scrollY)}`;
      if (window.__pos.at(-1)?.r !== r) {
        void 0;
        const hijos = [...(c?.children ?? [])].map((h) => {
          const b = h.getBoundingClientRect();
          return `${h.tagName.toLowerCase()}${h.id ? '#' + h.id : '.' + (h.classList[0] ?? '')}:${Math.round(b.top)}+${Math.round(b.height)}`;
        }).filter((x) => !x.endsWith(':0+0')).join(' ');
        window.__pos.push({ ms: Math.round(performance.now() - t0), r: r, hijos });
      }
    }
    const aviso = document.querySelector('#partidos-contenido .partidos-panel:not([hidden]) .liga-cuerpo, #partidos-contenido .partidos-vacio');
    if (aviso) {
      const b = aviso.getBoundingClientRect();
      const t = `${Math.round(b.width)}x${Math.round(b.height)} «${aviso.innerText.slice(0, 120).replace(/\s+/g, ' ')}»`;
      if (window.__textos.at(-1)?.t !== t) window.__textos.push({ ms: Math.round(performance.now() - t0), t });
    }
    if (performance.now() - t0 < 10000) requestAnimationFrame(mirar);
  };
  requestAnimationFrame(mirar);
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
  window.__largas = [];
  new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) window.__largas.push(`${Math.round(e.startTime)}+${Math.round(e.duration)}`);
  }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) {
      window.__lcp.push({ ms: Math.round(e.startTime), elemento: describir(e.element), url: e.url || '', tam: e.size });
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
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
    await p.waitForTimeout(12000);
    const { saltos, lcp, pos, textos, largas } = await p.evaluate(() => ({ saltos: window.__saltos, lcp: window.__lcp, pos: window.__pos, textos: window.__textos, largas: window.__largas }));
    if (process.env.SALTOS_POSICIONES) console.log(`  tareas largas: ${largas.join(' ')}`);
    if (process.env.SALTOS_POSICIONES) for (const x of textos.slice(0, 20)) console.log(`  texto [${x.ms} ms] ${x.t}`);
    if (process.env.SALTOS_POSICIONES) for (const x of pos.slice(0, 40)) console.log(`  [${x.ms} ms] ${x.r}\n      ${x.hijos}`);
    const total = saltos.reduce((s, x) => s + x.valor, 0);
    console.log(`\n## ${pagina.nombre}: CLS total ${total.toFixed(3)}`);
    for (const s of saltos.filter((x) => x.valor >= 0.001)) {
      console.log(`- ${s.valor.toFixed(3)} a los ${s.ms} ms`);
      for (const f of s.fuentes) console.log(`    ${f}`);
    }
    for (const x of lcp) console.log(`LCP candidato: ${x.elemento} (${x.tam} px²) a los ${x.ms} ms ${x.url}`);
    await contexto.close();
  }
} finally {
  await navegador.close();
  await servidor.cerrar();
}

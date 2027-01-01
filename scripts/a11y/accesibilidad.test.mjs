// Control automático de accesibilidad con axe-core sobre Inicio, Partidos y Prode, en un
// Chromium real (Playwright), en celular y escritorio, sin club, con club y en la primera visita
// (con el selector "¿De qué club sos?" abierto), en modo claro y en modo oscuro (el del sistema).
//
// Qué hace fallar el test: cualquier problema que axe marque contra WCAG 2.0, 2.1 o 2.2 nivel A
// o AA (contraste, nombres de botones y links, roles ARIA, idioma, etc.). Lo que axe marca solo
// como "buena práctica" (orden de títulos, regiones) se muestra como aviso y no corta el PR.
//
// Correrlo: npm install, npx playwright install chromium, npm run test:a11y.
// Necesita red para las fuentes de Google y Bootstrap (CDN), como el sitio publicado.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { levantarServidor } from './servidor.mjs';

const PAGINAS = [
  { nombre: 'Inicio', ruta: '' },
  { nombre: 'Partidos', ruta: 'html/partidos.html' },
  { nombre: 'Prode', ruta: 'html/prode.html' },
  { nombre: 'Simulador', ruta: 'html/simulador.html' },
  { nombre: 'Plantel', ruta: 'html/jugadores.html' },
  { nombre: 'Temporadas', ruta: 'html/temporadas.html' },
  { nombre: 'Avisos', ruta: 'html/avisos.html' },
];

const CELULAR = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 800 };

// equipo: undefined = primera visita (no eligió nada); '' = "Sin club"; id = ese club.
const ESCENARIOS = [
  { nombre: 'primera visita, celular', equipo: undefined, pantalla: CELULAR },
  { nombre: 'sin club, celular', equipo: '', pantalla: CELULAR },
  { nombre: 'sin club, escritorio', equipo: '', pantalla: ESCRITORIO },
  { nombre: 'Godoy Cruz, celular', equipo: 'godoy-cruz', pantalla: CELULAR },
  { nombre: 'Godoy Cruz, escritorio', equipo: 'godoy-cruz', pantalla: ESCRITORIO },
  // Modo oscuro: el sistema lo pide (prefers-color-scheme) y el sitio lo sigue (JavaScript/lib/tema.js).
  { nombre: 'oscuro, primera visita, celular', equipo: undefined, pantalla: CELULAR, oscuro: true },
  { nombre: 'oscuro, sin club, escritorio', equipo: '', pantalla: ESCRITORIO, oscuro: true },
  { nombre: 'oscuro, Godoy Cruz, celular', equipo: 'godoy-cruz', pantalla: CELULAR, oscuro: true },
  { nombre: 'oscuro, Godoy Cruz, escritorio', equipo: 'godoy-cruz', pantalla: ESCRITORIO, oscuro: true },
];

const WCAG = new Set(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']);
export const esFalla = (violacion) => violacion.tags.some((t) => WCAG.has(t));

// Lo que no es del sitio no se carga (el marcador en vivo o cualquier otro servicio haría que
// el resultado cambie de una corrida a otra). Las fuentes y Bootstrap sí, porque cambian
// colores y tamaños.
const PERMITIDOS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

let navegador;
let servidor;
const anotadas = new Set();

before(async () => {
  servidor = await levantarServidor();
  navegador = await chromium.launch();
});

after(async () => {
  await navegador?.close();
  await servidor?.cerrar();
});

// En GitHub Actions, cada problema queda como anotación en el PR (el workflow imprime el archivo).
async function anotar(nivel, pagina, v) {
  const destino = process.env.A11Y_ANOTACIONES;
  const clave = `${nivel}|${pagina}|${v.id}`;
  if (!destino || anotadas.has(clave)) return;
  anotadas.add(clave);
  const donde = v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ');
  const detalle = v.nodes[0]?.failureSummary?.split('\n').slice(1).join(' ').trim() ?? '';
  const texto = `${v.id}: ${v.help}. Elementos (${v.nodes.length}): ${donde}. ${detalle} ${v.helpUrl}`.replace(/\r?\n/g, ' ');
  await appendFile(destino, `::${nivel} title=Accesibilidad en ${pagina}::${texto}\n`);
}

function resumen(violaciones) {
  return violaciones.map((v) => {
    const nodos = v.nodes.slice(0, 5).map((n) => `      ${n.target.join(' ')}\n        ${n.failureSummary?.split('\n').slice(1).join(' ').trim() ?? ''}`);
    const mas = v.nodes.length > 5 ? `\n      … y ${v.nodes.length - 5} más` : '';
    return `  - ${v.id} (${v.impact}): ${v.help}\n${nodos.join('\n')}${mas}`;
  }).join('\n');
}

async function revisar(pagina, escenario) {
  const contexto = await navegador.newContext({
    viewport: escenario.pantalla,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    reducedMotion: 'reduce',
    colorScheme: escenario.oscuro ? 'dark' : 'light',
    serviceWorkers: 'block',
  });
  try {
    // Sin la animación de entrada de la portada: axe mediría el contraste a mitad de camino.
    await contexto.addInitScript(() => { try { sessionStorage.setItem('portada', '1'); } catch { /* nada */ } });
    await contexto.route('**/*', (ruta) => {
      const { hostname } = new URL(ruta.request().url());
      return hostname === '127.0.0.1' || PERMITIDOS.includes(hostname) ? ruta.continue() : ruta.abort();
    });
    const page = await contexto.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));

    const url = new URL(pagina.ruta, servidor.url);
    if (escenario.equipo !== undefined) url.searchParams.set('equipo', escenario.equipo);
    await page.goto(url.href, { waitUntil: 'networkidle' });
    if (escenario.equipo === undefined && pagina.nombre !== 'Prode') {
      // La primera visita abre el selector de club (el prode no, ver sitio.js).
      await page.waitForSelector('dialog.club-dialogo[open]');
    }
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
    await page.waitForTimeout(200);

    assert.deepEqual(errores, [], `Errores de JavaScript en ${pagina.nombre}`);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), escenario.oscuro ? 'oscuro' : 'claro');
    const { violations } = await new AxeBuilder({ page }).analyze();
    const fallas = violations.filter(esFalla);
    const avisos = violations.filter((v) => !esFalla(v));
    for (const v of fallas) await anotar('error', pagina.nombre, v);
    for (const v of avisos) await anotar('warning', pagina.nombre, v);
    if (avisos.length) console.log(`Avisos (buenas prácticas) en ${pagina.nombre}, ${escenario.nombre}:\n${resumen(avisos)}`);
    assert.equal(fallas.length, 0, `Problemas de accesibilidad (WCAG A/AA) en ${pagina.nombre}, ${escenario.nombre}:\n${resumen(fallas)}`);
  } finally {
    await contexto.close();
  }
}

for (const pagina of PAGINAS) {
  for (const escenario of ESCENARIOS) {
    // El prode no abre el selector en la primera visita: es igual a "sin club".
    if (pagina.nombre === 'Prode' && escenario.equipo === undefined) continue;
    test(`${pagina.nombre}: ${escenario.nombre}`, { timeout: 60_000 }, () => revisar(pagina, escenario));
  }
}

// axe no controla espacios entre palabras: el título de la portada se leía "PrimeraLiga Profesional"
// en escritorio, donde las dos partes van en la misma línea.
for (const pantalla of [CELULAR, ESCRITORIO]) {
  test(`Inicio: el título se lee "Primera Liga Profesional" (${pantalla.width} px)`, { timeout: 60_000 }, async () => {
    const contexto = await navegador.newContext({ viewport: pantalla, serviceWorkers: 'block' });
    try {
      await contexto.route('**/*', (ruta) => (new URL(ruta.request().url()).hostname === '127.0.0.1' ? ruta.continue() : ruta.abort()));
      const page = await contexto.newPage();
      await page.goto(new URL('?equipo=', servidor.url).href, { waitUntil: 'networkidle' });
      const titulo = page.locator('#portada-titulo');
      await titulo.locator('.portada-titulo-sub').waitFor();
      const nombre = (await titulo.evaluate((h) => h.innerText)).replace(/\s+/g, ' ').trim();
      assert.equal(nombre, 'Primera Liga Profesional');
    } finally {
      await contexto.close();
    }
  });
}

// La ficha del partido, con respuestas armadas: ESPN rechaza al Chrome automatizado.
const jugadores = (equipo) => ['G', 'CD', 'CD', 'LB', 'RB', 'CM', 'LM', 'RM', 'F', 'LF', 'RF', 'SUB'].map((abbreviation, i) => ({
  starter: i < 11, jersey: String(i + 1), athlete: { displayName: `${equipo} ${i + 1}` }, position: { abbreviation }, subbedIn: i === 11, subbedOut: i === 10,
}));
const suceso = (type, id, ...nombres) => ({
  type: { type }, team: { id }, clock: { displayValue: "90'+4'" }, scoringPlay: type === 'goal', participants: nombres.map((displayName) => ({ athlete: { displayName } })),
});
const ESPN = {
  header: { competitions: [{
    status: { type: { state: 'post', completed: true } },
    competitors: [{ homeAway: 'home', team: { id: '1' }, score: '2' }, { homeAway: 'away', team: { id: '2' }, score: '1' }],
  }] },
  boxscore: { teams: ['home', 'away'].map((homeAway) => ({ homeAway, statistics: [{ name: 'totalShots', displayValue: '5' }] })) },
  rosters: [['home', 'Local'], ['away', 'Visitante']].map(([homeAway, e]) => ({ homeAway, formation: '4-3-3', roster: jugadores(e) })),
  keyEvents: [suceso('goal', '1', 'Local 9'), suceso('yellow-card', '2', 'Visitante 2'), suceso('red-card', '2', 'Visitante 3'), suceso('substitution', '1', 'Local 12', 'Local 11')],
};

for (const [pantalla, oscuro] of [[CELULAR, false], [ESCRITORIO, false], [CELULAR, true]]) {
  test(`Partidos: la ficha se abre, no tiene problemas y al cerrar devuelve el foco (${pantalla.width} px${oscuro ? ', oscuro' : ''})`, { timeout: 60_000 }, async () => {
    const contexto = await navegador.newContext({ viewport: pantalla, serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: oscuro ? 'dark' : 'light' });
    try {
      await contexto.route('**/*', (ruta) => {
        const url = new URL(ruta.request().url());
        if (url.pathname.endsWith('/summary')) return ruta.fulfill({ json: ESPN });
        return url.hostname === '127.0.0.1' || PERMITIDOS.includes(url.hostname) ? ruta.continue() : ruta.abort();
      });
      const page = await contexto.newPage();
      await page.goto(new URL('html/partidos.html?equipo=#premier', servidor.url).href, { waitUntil: 'networkidle' });
      // El primer partido del torneo: ya jugado, así pide las dos fuentes.
      const campo = page.locator('.liga-buscar-campo:visible');
      await campo.fill(await campo.getAttribute('min'));
      const boton = page.locator('.abre-ficha:visible').first();
      const id = await boton.getAttribute('data-ficha');
      await boton.click();
      const ficha = page.locator('dialog.fp');
      await ficha.getByRole('heading', { name: 'Formaciones' }).waitFor();
      const { violations } = await new AxeBuilder({ page }).include('dialog.fp').analyze();
      const fallas = violations.filter(esFalla);
      assert.equal(fallas.length, 0, resumen(fallas));
      assert.equal(await ficha.evaluate((d) => d.scrollWidth - d.clientWidth), 0, 'no se desborda a lo ancho');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.ficha), id);
    } finally {
      await contexto.close();
    }
  });
}

// Link propio de la ficha (?partido=…, JavaScript/lib/link-ficha.js): Compartir copia el link (en la
// compu), Atrás cierra la ficha y el link la abre directo.
test('Partidos: la ficha tiene link propio, Compartir lo copia y Atrás la cierra', { timeout: 60_000 }, async () => {
  const contexto = await navegador.newContext({ viewport: ESCRITORIO, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await contexto.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.copiado = t; } } });
    });
    await contexto.route('**/*', (ruta) => {
      const url = new URL(ruta.request().url());
      if (url.pathname.endsWith('/summary')) return ruta.fulfill({ json: ESPN });
      return url.hostname === '127.0.0.1' || PERMITIDOS.includes(url.hostname) ? ruta.continue() : ruta.abort();
    });
    const page = await contexto.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(new URL('html/partidos.html?equipo=#premier', servidor.url).href, { waitUntil: 'networkidle' });
    const campo = page.locator('.liga-buscar-campo:visible');
    await campo.fill(await campo.getAttribute('min'));
    const boton = page.locator('.abre-ficha:visible').first();
    const id = await boton.getAttribute('data-ficha');
    await boton.click();
    const ficha = page.locator('dialog.fp');
    await ficha.getByRole('heading', { name: 'Formaciones' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('partido'), id);

    await ficha.getByRole('button', { name: 'Compartir' }).click();
    await ficha.getByRole('button', { name: 'Link copiado' }).waitFor();
    const link = await page.evaluate(() => window.copiado);
    assert.equal(link, new URL(`html/partidos.html?partido=${id}`, servidor.url).href);

    await page.goBack();
    await ficha.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).searchParams.has('partido'), false, 'Atrás saca el ?partido=');
    assert.equal(new URL(page.url()).hash, '#premier');

    await page.goto(link, { waitUntil: 'networkidle' });
    await ficha.getByRole('heading', { name: 'Formaciones' }).waitFor();
    await page.keyboard.press('Escape');
    await ficha.waitFor({ state: 'hidden' });
    // El evento close del diálogo llega en una tarea aparte, después de que se oculta: se espera
    // a que saque el ?partido= en vez de leer la dirección enseguida.
    const sinPartido = await page.waitForFunction(() => !new URL(location.href).searchParams.has('partido'), null, { timeout: 3000 })
      .then(() => true, () => false);
    assert.ok(sinPartido, 'al cerrar, la dirección queda sin ?partido=');
    assert.deepEqual(errores, []);
  } finally {
    await contexto.close();
  }
});

// Botón de modo claro u oscuro (JavaScript/lib/tema.js): cambia sin recargar, la elección queda
// guardada entre páginas y, si se vuelve a lo que dice el sistema, se borra y lo sigue de nuevo.
test('Modo oscuro: el botón lo cambia, lo recuerda y vuelve a seguir al sistema', { timeout: 60_000 }, async () => {
  const contexto = await navegador.newContext({ viewport: CELULAR, serviceWorkers: 'block', colorScheme: 'light' });
  try {
    await contexto.route('**/*', (ruta) => (new URL(ruta.request().url()).hostname === '127.0.0.1' ? ruta.continue() : ruta.abort()));
    const page = await contexto.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    const tema = () => page.evaluate(() => [document.documentElement.dataset.tema, document.documentElement.dataset.bsTheme, localStorage.getItem('tema')]);
    await page.goto(new URL('?equipo=', servidor.url).href, { waitUntil: 'networkidle' });
    assert.deepEqual(await tema(), ['claro', 'light', null]);
    const boton = page.getByRole('button', { name: 'Modo oscuro' });
    assert.equal(await boton.getAttribute('aria-pressed'), 'false');

    await boton.click();
    assert.deepEqual(await tema(), ['oscuro', 'dark', 'oscuro']);
    assert.equal(await boton.getAttribute('aria-pressed'), 'true');
    const fondo = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(fondo, 'rgb(255, 255, 255)', 'el fondo cambia');

    // Otra página arranca ya en oscuro (el script del <head>, antes de pintar).
    await page.goto(new URL('html/partidos.html', servidor.url).href, { waitUntil: 'domcontentloaded' });
    assert.equal((await tema())[0], 'oscuro');

    // Volver al claro (lo mismo que el sistema): se borra la elección y sigue al sistema.
    await page.getByRole('button', { name: 'Modo oscuro' }).click();
    assert.deepEqual(await tema(), ['claro', 'light', null]);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.dataset.tema === 'oscuro');
    assert.deepEqual(errores, []);
  } finally {
    await contexto.close();
  }
});

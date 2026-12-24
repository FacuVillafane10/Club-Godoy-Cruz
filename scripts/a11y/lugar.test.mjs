// Al volver a una sección se sigue donde se estaba (JavaScript/lib/lugar.js), en un Chromium real.
// Corre con npm run test:a11y. Usa los datos publicados, sin red externa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { levantarServidor } from './servidor.mjs';

let navegador;
let servidor;
before(async () => {
  servidor = await levantarServidor();
  navegador = await chromium.launch();
});
after(async () => {
  await navegador?.close();
  await servidor?.cerrar();
});

async function abrir(t) {
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  t.after(() => contexto.close());
  await contexto.route('**/*', (ruta) => (new URL(ruta.request().url()).hostname === '127.0.0.1' ? ruta.continue() : ruta.abort()));
  const page = await contexto.newPage();
  await page.goto(new URL('?equipo=', servidor.url).href);
  await listo(page);
  return page;
}
const listo = async (page) => {
  await page.waitForFunction(() => document.readyState === 'complete' && !document.querySelector('main[aria-busy=true], main [aria-busy=true]')
    && !document.documentElement.classList.contains('volviendo')
    && (!document.getElementById('temporada-ligas') || document.querySelector('#temporada-ligas button')));
  await page.waitForTimeout(200);
};
const menu = async (page, texto) => {
  await Promise.all([page.waitForEvent('framenavigated'), page.locator('.nav-inferior a', { hasText: texto }).click()]);
  await page.waitForLoadState();
  await listo(page);
};
const arriba = (page, selector) => page.locator(selector).first().evaluate((e) => Math.round(e.getBoundingClientRect().top));
const cerca = (a, b, texto) => assert.ok(Math.abs(a - b) <= 3, `${texto}: ${a} en lugar de ${b}`);

test('Inicio: vuelve a la tabla, con la liga elegida y la tabla entera', { timeout: 30_000 }, async (t) => {
  const page = await abrir(t);
  await page.click('#temporada-ligas button:has-text("Nacional")');
  await page.click('#datos-tabla .tabla-mas');
  await page.evaluate(() => scrollTo(0, document.getElementById('tabla').getBoundingClientRect().top + scrollY + 150));
  const antes = await arriba(page, '#tabla');
  for (const otra of ['Partidos', 'Prode']) {
    await menu(page, otra);
    assert.equal(await page.evaluate(() => scrollY), 0, `${otra} se abre desde arriba la primera vez`);
    await menu(page, 'Inicio');
    cerca(await arriba(page, '#tabla'), antes, 'la tabla');
    assert.equal(await page.textContent('#temporada-ligas [aria-pressed=true]'), 'Nacional');
    assert.equal(await page.locator('#datos-tabla .recortada.abierta').count(), 1);
  }
  // Con Atrás también.
  await menu(page, 'Partidos');
  await page.goBack();
  await listo(page);
  cerca(await arriba(page, '#tabla'), antes, 'la tabla, con Atrás');
  // La sección en la que ya se está se abre desde arriba.
  await menu(page, 'Inicio');
  assert.equal(await page.evaluate(() => scrollY), 0);
});

test('Partidos: vuelve a la liga que se miraba, pero un link puntual abre lo que pide', { timeout: 30_000 }, async (t) => {
  const page = await abrir(t);
  await menu(page, 'Partidos');
  await page.click('.vista-selector');
  await page.click('.vista-opcion:has-text("Premier League")');
  await page.click('#panel-premier .liga-modo:has-text("Todo el torneo")');
  await page.evaluate(() => scrollTo(0, 400));
  const antes = await arriba(page, '#panel-premier');
  await menu(page, 'Inicio');
  await menu(page, 'Partidos');
  assert.equal(new URL(page.url()).hash, '#premier');
  assert.equal(await page.getAttribute('#panel-premier .liga-modo:has-text("Todo el torneo")', 'aria-pressed'), 'true');
  cerca(await arriba(page, '#panel-premier'), antes, 'la liga');
  await page.goto(new URL('html/partidos.html#nacional', servidor.url).href);
  await page.reload();
  await listo(page);
  await menu(page, 'Inicio');
  await page.goto(new URL('html/partidos.html#primera', servidor.url).href);
  await listo(page);
  assert.equal(new URL(page.url()).hash, '#primera');
  assert.equal(await page.evaluate(() => scrollY), 0);
});

test('cambiar de club empieza de nuevo', { timeout: 30_000 }, async (t) => {
  const page = await abrir(t);
  await page.evaluate(() => scrollTo(0, 900));
  await menu(page, 'Partidos');
  await page.click('.nav-inferior [data-elegir-club]');
  await page.fill('#club-buscar', 'river');
  await Promise.all([page.waitForEvent('framenavigated'), page.press('#club-buscar', 'Enter')]);
  await page.waitForLoadState();
  await listo(page);
  await menu(page, 'Inicio');
  assert.equal(await page.evaluate(() => scrollY), 0);
});

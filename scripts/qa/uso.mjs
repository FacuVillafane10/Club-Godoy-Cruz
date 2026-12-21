// Prueba de uso y de seguridad en un navegador real (Chromium con Playwright). No mira estilos:
// abre las páginas, usa el sitio y le da datos hostiles o rotos para detectar errores de JavaScript,
// pedidos fallidos, XSS y páginas que quedan en blanco.
//
//   node scripts/qa/uso.mjs              todos los escenarios
//   node scripts/qa/uso.mjs datos mono   solo los que contengan esas palabras
//   QA_VER=1 node scripts/qa/uso.mjs     muestra el navegador
//
// Necesita Playwright instalado (no es una dependencia del sitio: `npm i -D playwright` si hace falta).
// No sale a internet: sirve el sitio desde esta carpeta y corta los pedidos a otros dominios.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.ics': 'text/calendar', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain' };

// Servidor estático mínimo. Rechaza salir de la carpeta del sitio (también se prueba).
// Cabeceras de _headers, como las aplica Netlify: por cada regla cuya ruta coincide, se suman.
const reglas = [];
for (const linea of (await readFile(join(RAIZ, '_headers'), 'utf8').catch(() => '')).split('\n')) {
  if (!linea.trim() || linea.trim().startsWith('#')) continue;
  if (!/^\s/.test(linea)) reglas.push({ ruta: new RegExp(`^${linea.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`), cab: {} });
  else { const [k, ...v] = linea.trim().split(':'); const r = reglas.at(-1); r.cab[k] = r.cab[k] ? `${r.cab[k]}, ${v.join(':').trim()}` : v.join(':').trim(); }
}
const cabecerasDe = (ruta) => reglas.filter((r) => r.ruta.test(ruta)).reduce((a, r) => {
  for (const [k, v] of Object.entries(r.cab)) a[k] = a[k] ? `${a[k]}, ${v}` : v;
  return a;
}, {});

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let ruta = normalize(decodeURIComponent(url.pathname));
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = join(RAIZ, ruta);
  if (!archivo.startsWith(RAIZ)) { res.writeHead(403).end(); return; }
  try {
    const cuerpo = await readFile(archivo);
    res.writeHead(200, { ...cabecerasDe(url.pathname), 'Content-Type': TIPOS[extname(archivo)] ?? 'application/octet-stream' }).end(cuerpo);
  } catch {
    const noEncontrada = await readFile(join(RAIZ, '404.html')).catch(() => 'no encontrado');
    res.writeHead(404, { ...cabecerasDe('/404.html'), 'Content-Type': 'text/html; charset=utf-8' }).end(noEncontrada);
  }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${servidor.address().port}`;
const navegador = await chromium.launch({ headless: !process.env.QA_VER });

const PAYLOAD = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
const leerDatos = async (ruta) => JSON.parse(await readFile(join(RAIZ, 'data', ruta), 'utf8'));
const CLUB = { club: 'godoy-cruz', 'club-info': JSON.stringify({ id: 'godoy-cruz', nombre: 'Godoy Cruz', logo: 'fotos/escudos/GOD.png' }) };

// Una sesión limpia (contexto propio: su propio localStorage) que anota todo lo que sale mal.
async function sesion({ storage = CLUB, datos = null, ruta = null, sw = 'block' } = {}) {
  const contexto = await navegador.newContext({ serviceWorkers: sw, viewport: { width: 390, height: 844 } });
  const problemas = [];
  const pagina = await contexto.newPage();
  const donde = () => { try { return new URL(pagina.url()).pathname; } catch { return '?'; } };
  pagina.on('pageerror', (e) => problemas.push(`${donde()}: error de JavaScript: ${e.message}`));
  pagina.on('console', (m) => { // Los estilos de terceros se contestan vacíos (sin internet), así que su SRI falla: es lo esperado.
    if (m.type() === 'error' && !/Failed to load resource|valid digest|integrity/i.test(m.text())) problemas.push(`console.error: ${m.text().slice(0, 200)}`); });
  pagina.on('dialog', (d) => { problemas.push(`diálogo del navegador (${d.type()}): ${d.message()}`); d.dismiss(); });
  pagina.on('response', (r) => {
    if (r.url().startsWith(BASE) && r.status() >= 400 && !/favicon/.test(r.url())) problemas.push(`HTTP ${r.status()} ${r.url().replace(BASE, '')}`);
  });
  // Nada sale a internet: los estilos y fuentes de terceros se contestan vacíos.
  await contexto.route((u) => !u.href.startsWith(BASE), (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  if (datos) {
    await contexto.route(`${BASE}/data/**/*.json*`, async (r) => {
      const nombre = new URL(r.request().url()).pathname.replace(/^\/data\//, '');
      const original = await leerDatos(nombre).catch(() => null);
      const salida = await datos(nombre, original);
      if (salida === undefined) return r.continue();
      if (salida instanceof Error) return r.abort();
      if (typeof salida === 'object' && salida && 'status' in salida && 'body' in salida) return r.fulfill({ contentType: 'application/json', ...salida });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify(salida) });
    });
  }
  if (storage) {
    await contexto.addInitScript((s) => {
      if (sessionStorage.getItem('qa-sembrado')) return;
      sessionStorage.setItem('qa-sembrado', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }, storage);
  }
  const ir = async (destino = '/') => {
    await pagina.goto(BASE + destino, { waitUntil: 'networkidle' });
    await pagina.waitForTimeout(250);
  };
  return { contexto, pagina, problemas, ir, cerrar: () => contexto.close() };
}

const hay = (cond, msg, problemas) => { if (!cond) problemas.push(msg); };
const PAGINAS = ['/', '/html/partidos.html', '/html/jugadores.html', '/html/apoyar.html', '/html/sugerencias.html', '/404.html'];

// ---------------------------------------------------------------------------
// Escenarios: cada uno devuelve la lista de problemas que encontró (vacía = bien)
// ---------------------------------------------------------------------------

const ESCENARIOS = {
  async 'paginas: cada página abre sin errores (con club y sin club)'() {
    const todos = [];
    for (const storage of [CLUB, {}]) {
      const s = await sesion({ storage });
      for (const p of PAGINAS) {
        await s.ir(p);
        const texto = (await s.pagina.locator('body').innerText()).trim();
        hay(texto.length > 40, `${p}: la página quedó casi vacía`, s.problemas);
      }
      todos.push(...s.problemas.map((x) => `${storage.club ? 'con club' : 'sin club'}: ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'club: elegir, buscar, cambiar y volver a "sin club"'() {
    const s = await sesion({ storage: {} });
    await s.ir('/');
    const dialogo = s.pagina.locator('dialog.club-dialogo');
    hay(await dialogo.isVisible(), 'la primera visita no abre el selector de club', s.problemas);
    await s.pagina.fill('#club-buscar', 'boca');
    await s.pagina.waitForTimeout(500);
    const visibles = await s.pagina.locator('.club-opcion:visible').allInnerTexts();
    hay(visibles.length >= 1 && visibles.every((t) => /boca/i.test(t)), `la búsqueda "boca" devolvió: ${visibles.join(', ') || 'nada'}`, s.problemas);
    await s.pagina.fill('#club-buscar', 'zzzz-no-existe');
    await s.pagina.waitForTimeout(500);
    hay((await s.pagina.locator('.club-opcion:visible').count()) === 0, 'la búsqueda sin resultados muestra clubes igual', s.problemas);
    await s.pagina.fill('#club-buscar', '<img src=x onerror=window.__xss=1>');
    await s.pagina.fill('#club-buscar', 'boca');
    await s.pagina.keyboard.press('Enter');
    await s.pagina.waitForURL(() => true).catch(() => {});
    await s.pagina.waitForTimeout(1200);
    await s.pagina.waitForLoadState('networkidle');
    hay((await s.pagina.evaluate(() => localStorage.getItem('club'))) === 'boca-juniors', 'Enter en la búsqueda no eligió a Boca', s.problemas);
    const primario = await s.pagina.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--club-primario').trim());
    hay(primario === '#103f79', `el tema de Boca no se aplicó (--club-primario = "${primario}")`, s.problemas);
    await s.pagina.reload({ waitUntil: 'networkidle' });
    hay((await s.pagina.evaluate(() => localStorage.getItem('club'))) === 'boca-juniors', 'el club no se recuerda al recargar', s.problemas);
    await s.pagina.locator('[data-elegir-club]:visible').first().click();
    await s.pagina.locator('.club-ninguno').click();
    await s.pagina.waitForTimeout(1200);
    await s.pagina.waitForLoadState('networkidle');
    hay((await s.pagina.evaluate(() => localStorage.getItem('club'))) === '', '"Sin club" no quedó guardado', s.problemas);
    hay(!(await s.pagina.locator('dialog.club-dialogo[open]').count()), 'después de "Sin club" vuelve a preguntar', s.problemas);
    const xss = await s.pagina.evaluate(() => window.__xss);
    hay(xss === undefined, 'XSS: se ejecutó el texto escrito en el buscador', s.problemas);
    const r = [...s.problemas];
    await s.cerrar();
    return r;
  },

  async 'direccion: ?equipo= y #hash hostiles no rompen ni ejecutan nada (y no dejan el sitio roto)'() {
    const todos = [];
    const pedidos = [
      '/?equipo=constructor', '/?equipo=__proto__', '/?equipo=toString', '/?equipo=', `/?equipo=${encodeURIComponent(PAYLOAD)}`,
      `/?equipo=${'a'.repeat(4000)}`, '/?equipo=boca-juniors&equipo=river-plate', '/#equipo=constructor',
      `/html/partidos.html#${encodeURIComponent(PAYLOAD)}`, '/html/partidos.html#constructor', '/html/partidos.html#__proto__',
      '/html/partidos.html#tomba', '/html/partidos.html#todas', '/html/partidos.html#%E0%A4%A', '/html/partidos.html?equipo=constructor#calendario',
    ];
    for (const pedido of pedidos) {
      const s = await sesion({ storage: {} });
      await s.ir(pedido);
      // Segunda visita, ya con lo que se guardó: un valor hostil guardado no puede dejar el sitio roto.
      await s.ir('/');
      await s.ir('/html/partidos.html');
      hay((await s.pagina.evaluate(() => window.__xss)) === undefined, 'XSS: se ejecutó código de la dirección', s.problemas);
      hay((await s.pagina.locator('body').innerText()).trim().length > 40, 'la página quedó vacía después de la visita', s.problemas);
      todos.push(...s.problemas.map((x) => `${pedido.slice(0, 70)} → ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'localStorage: valores corruptos o hostiles no dejan la página rota'() {
    const todos = [];
    const casos = {
      'club inexistente': { club: 'constructor', 'club-info': '{"id":"constructor","nombre":"x","logo":null}', 'club-tema': '{}' },
      'info que no es JSON': { club: 'godoy-cruz', 'club-info': '{no es json', 'club-tema': 'null' },
      'tema con tipos raros': { club: 'godoy-cruz', 'club-info': '[]', 'club-tema': '[1,2,3]' },
      'tema con CSS externo': { club: 'godoy-cruz', 'club-info': JSON.stringify({ id: 'godoy-cruz', nombre: 'GC', logo: 'fotos/escudos/GOD.png' }), 'club-tema': JSON.stringify({ v: { '--club-primario': 'url(http://evil.test/x)' }, p: '"><script>window.__xss=1</script>' }) },
      'escudo con javascript:': { club: 'godoy-cruz', 'club-info': JSON.stringify({ id: 'godoy-cruz', nombre: PAYLOAD, logo: 'javascript:window.__xss=1' }) },
      'escudo en otro dominio': { club: 'godoy-cruz', 'club-info': JSON.stringify({ id: 'godoy-cruz', nombre: 'GC', logo: 'https://evil.test/espia.png' }) },
      'valores enormes': { club: 'godoy-cruz', 'club-info': JSON.stringify({ id: 'godoy-cruz', nombre: 'N'.repeat(200000), logo: null }) },
      'cuotas con basura': { club: 'godoy-cruz', cuotas: '{"x":1}', 'sugerencia-ultima': 'NaN' },
    };
    for (const [nombre, storage] of Object.entries(casos)) {
      const s = await sesion({ storage });
      for (const p of ['/', '/html/partidos.html']) await s.ir(p);
      hay((await s.pagina.evaluate(() => window.__xss)) === undefined, 'XSS: se ejecutó código guardado', s.problemas);
      // Que la CSP bloquee la imagen hostil es lo esperado: es la defensa funcionando.
      todos.push(...s.problemas.filter((x) => !/violates the following Content Security Policy/.test(x)).map((x) => `${nombre} → ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'datos hostiles: textos con HTML/scripts en data/*.json se muestran como texto'() {
    const envenenar = (v, clave = '') => {
      if (typeof v === 'string') {
        if (/^(name|shortName|player|detail|venue|round|tournament)$/.test(clave)) return `${PAYLOAD}${v}`;
        if (clave === 'logo') return 'javascript:window.__xss=1';
        return v;
      }
      if (Array.isArray(v)) return v.map((x) => envenenar(x, clave));
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, envenenar(x, k)]));
      return v;
    };
    const todos = [];
    for (const club of ['godoy-cruz', 'boca-juniors']) {
      const s = await sesion({
        storage: { club, 'club-info': JSON.stringify({ id: club, nombre: club, logo: null }) },
        datos: (nombre, original) => (original ? envenenar(original) : undefined),
      });
      for (const p of ['/', '/html/partidos.html', '/html/jugadores.html']) {
        await s.ir(p);
        for (const boton of await s.pagina.locator('main button:visible').all()) {
          await boton.click({ timeout: 1500 }).catch(() => {});
        }
        hay((await s.pagina.evaluate(() => window.__xss)) === undefined, `XSS en ${p}: se ejecutó código que venía en los datos`, s.problemas);
        const creadas = await s.pagina.evaluate(() => document.querySelectorAll('img[onerror]').length
          + [...document.scripts].filter((x) => x.textContent.includes('__xss')).length);
        hay(creadas === 0, `${p}: los datos crearon etiquetas <img onerror>/<script> en el DOM`, s.problemas);
        hay(/<img src=x onerror/.test(await s.pagina.locator('body').innerText()) || p === '/html/jugadores.html', `${p}: el texto con HTML no se ve como texto (¿se perdió?)`, s.problemas);
      }
      todos.push(...s.problemas.filter((x) => !/violates the following Content Security Policy/.test(x)).map((x) => `${club} → ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'datos rotos: errores de red, JSON inválido y formas inesperadas no dejan la página en blanco'() {
    const todos = [];
    const fallas = {
      'HTTP 500': () => ({ status: 500, body: 'error' }),
      'JSON inválido': () => ({ status: 200, body: '{"tables": [' }),
      'cuerpo vacío': () => ({ status: 200, body: '' }),
      'null': () => null,
      'arreglo vacío': () => [],
      'sin conexión': () => new Error('offline'),
      'partidos que no son lista': (n, o) => (n.endsWith('fixtures.json') ? { ...o, matches: 'no', league: { name: 'x', matches: { a: 1 } } } : undefined),
      'partidos con null': (n, o) => (n.endsWith('fixtures.json') ? { ...o, matches: [null, 5, 'x', {}], league: { ...o.league, matches: [null, {}] } } : undefined),
      'tabla con filas rotas': (n, o) => (n.endsWith('standings.json') ? { ...o, tables: [{ id: 'a', name: 'A', rows: [null, {}, { team: null }] }, null] } : undefined),
      'goleadores rotos': (n, o) => (n.endsWith('scorers.json') ? { ...o, league: [null, {}, { player: null }], team: 'no' } : undefined),
      'fechas inválidas': (n, o) => (n.endsWith('fixtures.json') ? { ...o, matches: (o.matches ?? []).map((m) => ({ ...m, date: 'no es fecha' })), league: { ...o.league, matches: (o.league?.matches ?? []).map((m) => ({ ...m, date: null })) } } : undefined),
      'marcadores absurdos': (n, o) => (n.endsWith('fixtures.json') ? { ...o, league: { ...o.league, matches: (o.league?.matches ?? []).map((m) => ({ ...m, status: 'finalizado', score: { home: -5, away: 1e9 } })) } } : undefined),
    };
    for (const [nombre, falla] of Object.entries(fallas)) {
      const s = await sesion({ datos: falla });
      for (const p of ['/', '/html/partidos.html', '/html/jugadores.html']) {
        await s.ir(p);
        hay((await s.pagina.locator('body').innerText()).trim().length > 40, `${p}: página en blanco`, s.problemas);
      }
      // Los pedidos que falla a propósito no cuentan como problema; sí los errores de JavaScript sin atajar.
      todos.push(...s.problemas.filter((x) => !/^HTTP (4|5)\d\d \/data\//.test(x)).map((x) => `${nombre} → ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'sugerencias: validación, envío, freno de reenvío y fallo del servidor'() {
    const s = await sesion();
    const posts = [];
    let respuesta = 200;
    await s.contexto.route(`${BASE}/html/sugerencias.html`, (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      posts.push(r.request().postData());
      return r.fulfill({ status: respuesta, body: 'ok' });
    });
    await s.ir('/html/sugerencias.html');
    const enviar = () => s.pagina.locator('form[data-sugerencias] button[type=submit]').click();
    const estado = () => s.pagina.locator('[data-sugerencias-estado]').innerText();
    await enviar();
    hay(posts.length === 0, 'se envió el formulario con el mensaje vacío', s.problemas);
    await s.pagina.fill('#sug-mensaje', 'abc');
    await enviar();
    hay(posts.length === 0, 'se envió un mensaje de menos de 5 caracteres', s.problemas);
    await s.pagina.fill('#sug-email', 'esto-no-es-un-email');
    await s.pagina.fill('#sug-mensaje', 'Mensaje de prueba válido');
    await enviar();
    hay(posts.length === 0, 'se envió con un email inválido', s.problemas);
    await s.pagina.fill('#sug-email', '');
    respuesta = 500;
    await enviar();
    await s.pagina.waitForTimeout(300);
    hay(/No se pudo enviar/.test(await estado()), `con el servidor caído el aviso fue: "${await estado()}"`, s.problemas);
    hay(!(await s.pagina.locator('form[data-sugerencias] button[type=submit]').isDisabled()), 'el botón queda bloqueado después de un error', s.problemas);
    hay((await s.pagina.inputValue('#sug-mensaje')) !== '', 'se borró lo escrito después de un error', s.problemas);
    respuesta = 200;
    await s.pagina.fill('#sug-mensaje', `${PAYLOAD} & "comillas" y ñandú`);
    await enviar();
    await s.pagina.waitForTimeout(300);
    hay(/Gracias/.test(await estado()), `el envío correcto avisó: "${await estado()}"`, s.problemas);
    const cuerpo = posts.at(-1) ?? '';
    hay(cuerpo.includes('form-name=sugerencias') && !cuerpo.includes('<img'), 'el cuerpo enviado no está codificado como formulario', s.problemas);
    const antes = posts.length;
    await s.pagina.fill('#sug-mensaje', 'Segundo mensaje enseguida');
    await enviar();
    await s.pagina.waitForTimeout(300);
    hay(posts.length === antes, 'el freno de 2 minutos no frenó un segundo envío', s.problemas);
    hay(/Ya mandaste/.test(await estado()), `el aviso del freno fue: "${await estado()}"`, s.problemas);
    hay((await s.pagina.inputValue('#sug-mensaje')) === 'Segundo mensaje enseguida', 'el freno borró lo que se estaba escribiendo', s.problemas);
    hay((await s.pagina.evaluate(() => window.__xss)) === undefined, 'XSS desde el formulario', s.problemas);
    const campoTrampa = s.pagina.locator('input[name="bot-field"]');
    const caja = await campoTrampa.boundingBox();
    hay(!caja || caja.x + caja.width < 0, 'el campo trampa anti-bots queda a la vista (una persona lo completaría)', s.problemas);
    const r = s.problemas.filter((x) => x !== 'HTTP 500 /html/sugerencias.html'); // el 500 lo provoca la prueba
    await s.cerrar();
    return r;
  },

  async 'servidor: no sirve archivos fuera del sitio ni expone el repositorio'() {
    const problemas = [];
    for (const ruta of ['/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc/passwd']) {
      const r = await fetch(`${BASE}${ruta}`).catch(() => null);
      const texto = r ? await r.text() : '';
      hay(!r || !/root:/.test(texto), `${ruta} devolvió contenido del sistema`, problemas);
    }
    for (const ruta of ['/package.json', '/scripts/config.mjs', '/.github/workflows/espn.yml']) {
      const r = await fetch(`${BASE}${ruta}`);
      if (r.status === 200) problemas.push(`AVISO publicado: ${ruta} se sirve públicamente (en Netlify se publica todo el repositorio)`);
    }
    return problemas;
  },

  async 'mono: clicks y tipeo al azar durante la navegación (semilla fija)'() {
    let semilla = 20261221;
    const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };
    const todos = [];
    for (const [pagina, storage] of [['/', CLUB], ['/html/partidos.html', CLUB], ['/html/partidos.html', {}], ['/html/jugadores.html', CLUB]]) {
      const s = await sesion({ storage });
      await s.ir(pagina);
      for (let i = 0; i < 70; i += 1) {
        const objetivos = await s.pagina.locator('button:visible, [role=tab]:visible, [role=switch]:visible, summary:visible, a[href^="#"]:visible, input:visible, select:visible').all();
        if (!objetivos.length) break;
        const o = objetivos[Math.floor(azar() * objetivos.length)];
        try {
          const tag = await o.evaluate((e) => e.tagName + (e.type ? `:${e.type}` : ''));
          if (/^INPUT:(text|search)$/.test(tag) || tag === 'INPUT') await o.fill(['', '%', '<b>', 'ñ'.repeat(50), '\\', 'null'][Math.floor(azar() * 6)], { timeout: 1000 });
          else if (tag.startsWith('SELECT')) await o.selectOption({ index: Math.floor(azar() * 3) }, { timeout: 1000 });
          else await o.click({ timeout: 1000, noWaitAfter: true });
        } catch { /* un elemento que desaparece o se tapa no es un error del sitio */ }
        if (azar() < 0.1) await s.pagina.keyboard.press(['Escape', 'ArrowDown', 'ArrowRight', 'Home', 'End', 'Tab'][Math.floor(azar() * 6)]);
        if (!s.pagina.url().startsWith(BASE)) await s.ir(pagina);
        await s.pagina.waitForLoadState('domcontentloaded');
      }
      todos.push(...s.problemas.map((x) => `${pagina} ${storage.club ? 'con club' : 'sin club'} → ${x}`));
      await s.cerrar();
    }
    return todos;
  },

  async 'sin conexión: el service worker muestra lo último descargado'() {
    const s = await sesion({ sw: 'allow' });
    await s.ir('/');
    await s.pagina.evaluate(async () => { await navigator.serviceWorker.ready; });
    await s.pagina.reload({ waitUntil: 'networkidle' });
    await s.pagina.waitForTimeout(800);
    await s.contexto.setOffline(true);
    const sinRed = [];
    for (const p of ['/', '/html/partidos.html']) {
      const r = await s.pagina.goto(BASE + p).catch((e) => ({ error: e.message }));
      hay(!r?.error, `${p}: sin conexión no abrió (${r?.error ?? ''})`, sinRed);
      if (!r?.error) hay((await s.pagina.locator('body').innerText()).trim().length > 40, `${p}: sin conexión quedó en blanco`, sinRed);
    }
    await s.contexto.setOffline(false);
    await s.cerrar();
    return [...sinRed, ...s.problemas.filter((x) => !/^(HTTP|console)/.test(x))];
  },
};

// ---------------------------------------------------------------------------

const filtro = process.argv.slice(2).map((t) => t.toLowerCase());
let fallidos = 0;
for (const [nombre, escenario] of Object.entries(ESCENARIOS)) {
  if (filtro.length && !filtro.some((t) => nombre.toLowerCase().includes(t))) continue;
  let problemas;
  try {
    problemas = await escenario();
  } catch (e) {
    problemas = [`el escenario falló: ${e.message.split('\n')[0]}`];
  }
  const unicos = [...new Set(problemas)];
  const avisos = unicos.filter((p) => p.includes('AVISO'));
  const errores = unicos.filter((p) => !p.includes('AVISO'));
  console.log(`${errores.length ? '✗' : '✓'} ${nombre}`);
  for (const p of errores.slice(0, 12)) console.log(`    - ${p}`);
  if (errores.length > 12) console.log(`    … y ${errores.length - 12} más`);
  for (const p of avisos) console.log(`    ! ${p.replace('AVISO ', '')}`);
  if (errores.length) fallidos += 1;
}
await navegador.close();
servidor.close();
console.log(fallidos ? `\n${fallidos} escenario(s) con problemas` : '\nTodos los escenarios sin problemas');
process.exit(fallidos ? 1 : 0);

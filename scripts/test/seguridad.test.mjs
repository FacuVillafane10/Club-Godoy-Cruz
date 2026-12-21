// Pruebas de seguridad y de robustez ante datos hostiles o corruptos. No miran estilos: miran
// qué pasa cuando entra algo inesperado (dirección, localStorage, respuestas de ESPN/Promiedos,
// data/*.json) y que no se vuelvan a introducir patrones peligrosos en el código.
// Se corren con `npm test`. La prueba de uso en el navegador está en scripts/qa/uso.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { datosClub, pedidoDeLaDireccion, tema } from '../../JavaScript/lib/club.js';
import { NEUTRO } from '../../JavaScript/lib/clubes.js';
import { escapar, evento } from '../../JavaScript/lib/ics.js';
import { aplicarMarcador } from '../../JavaScript/lib/envivo.js';
import { loadDir, validateData } from '../lib/validate.mjs';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

function archivos(dir, ext, salida = []) {
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre === '.git') continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) archivos(ruta, ext, salida);
    else if (ext.some((e) => nombre.endsWith(e))) salida.push(ruta);
  }
  return salida;
}
const rel = (ruta) => relative(RAIZ, ruta);

// ---------------------------------------------------------------------------
// Club elegido: lo que llega por la dirección y por localStorage lo controla quien manda el link
// ---------------------------------------------------------------------------

const IDS_HOSTILES = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'prototype', '__defineGetter__'];

test('club: un id con nombre de propiedad de Object no rompe el tema (?equipo=constructor)', () => {
  for (const id of IDS_HOSTILES) {
    assert.doesNotThrow(() => tema(id), `tema(${id}) no debe lanzar`);
    assert.equal(datosClub(id), NEUTRO, `datosClub(${id}) debe ser el tema neutro`);
  }
});

test('club: ids que no son un club conocido caen al tema neutro', () => {
  for (const id of ['', null, undefined, 'no-existe', '<script>alert(1)</script>', 'a'.repeat(5000), '../../etc/passwd']) {
    assert.equal(datosClub(id), NEUTRO);
    assert.doesNotThrow(() => tema(id));
  }
});

test('club: ?equipo= y #equipo= hostiles se leen como texto y salen de la dirección', () => {
  for (const crudo of ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', 'javascript:alert(1)', '%00', '\u202e', 'A'.repeat(3000)]) {
    const p = pedidoDeLaDireccion(`https://sitio.test/?equipo=${encodeURIComponent(crudo)}#x`);
    assert.equal(typeof p.id, 'string');
    assert.ok(!p.href.includes('equipo='), 'el pedido se quita de la dirección');
    const h = pedidoDeLaDireccion(`https://sitio.test/#equipo=${encodeURIComponent(crudo)}`);
    assert.equal(typeof h.id, 'string');
    assert.equal(h.href.includes('equipo'), false);
  }
});

test('club: un pedido sin equipo no cambia nada', () => {
  assert.equal(pedidoDeLaDireccion('https://sitio.test/?otro=1#seccion'), null);
});

// ---------------------------------------------------------------------------
// ICS: los nombres vienen de ESPN; no pueden meter líneas ni campos en el calendario
// ---------------------------------------------------------------------------

test('ics.escapar: barra, coma, punto y coma y todo tipo de salto de línea', () => {
  assert.equal(escapar('a;b'), 'a\\;b', 'el punto y coma se escapa con barra');
  assert.equal(escapar('a,b'), 'a\\,b');
  assert.equal(escapar('a\\b'), 'a\\\\b');
  for (const salto of ['\n', '\r\n', '\r']) assert.equal(escapar(`a${salto}b`), 'a\\nb', `salto ${JSON.stringify(salto)}`);
});

test('ics.evento: un nombre con saltos de línea no inyecta eventos ni campos', () => {
  const base = { id: '1', date: '2027-03-21T22:00:00-03:00', status: 'programado', away: { name: 'B' } };
  for (const nombre of ['A\r\nEND:VEVENT\r\nBEGIN:VEVENT', 'A\rEND:VEVENT\rBEGIN:VEVENT', 'A\nATTENDEE:mailto:x@y.z', 'A;X-EVIL=1']) {
    const texto = evento({ ...base, home: { name: nombre }, venue: nombre }).join('\r\n');
    const lineas = texto.split(/\r\n|\r|\n/);
    assert.equal(lineas.filter((l) => l.startsWith('BEGIN:VEVENT')).length, 1, JSON.stringify(nombre));
    assert.equal(lineas.filter((l) => l.startsWith('END:VEVENT')).length, 1, JSON.stringify(nombre));
    assert.equal(lineas.filter((l) => l.startsWith('ATTENDEE')).length, 0, JSON.stringify(nombre));
  }
});

// ---------------------------------------------------------------------------
// Validación de data/: lo que pasa el validador se publica y el navegador lo muestra
// ---------------------------------------------------------------------------

const datosReales = () => {
  const { data, errors } = loadDir(join(RAIZ, 'data'));
  assert.deepEqual(errors, [], 'data/ debe poder leerse');
  return structuredClone(data);
};
const conLogo = (logo) => {
  const d = datosReales();
  d.standings.tables[0].rows[0].team.logo = logo;
  return validateData(d);
};

test('validate: data/ real pasa sin errores', () => {
  assert.deepEqual(validateData(datosReales()), []);
});

test('validate: rechaza escudos con esquemas peligrosos, http o recorridos de carpeta', () => {
  const malos = [
    'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'http://sitio.test/x.png', '//sitio.test/x.png',
    'file:///etc/passwd', 'fotos/escudos/../../admin/config.yml', 'https://sitio.test/../x.png', 'fotos/escudos/a b.png',
    'https://sitio.test/x.png"onerror="alert(1)', 'https://sitio.test/x.png?a=<b>',
  ];
  for (const logo of malos) assert.notDeepEqual(conLogo(logo), [], `debería rechazar ${logo}`);
});

test('validate: acepta escudos válidos', () => {
  for (const logo of [null, 'fotos/escudos/GOD.png', 'https://a.espncdn.com/i/teamlogos/soccer/500/1.png']) {
    assert.deepEqual(conLogo(logo), [], String(logo));
  }
});

test('validate: tipos equivocados no lanzan, se informan', () => {
  const rarezas = [null, 0, 'texto', [], {}, { matches: 'no' }, { matches: [null] }, { matches: [{}] }, { matches: [{ id: {}, date: 1, home: 'x', away: [] }] }];
  for (const fixtures of rarezas) {
    const d = datosReales();
    d.fixtures = fixtures;
    assert.doesNotThrow(() => validateData(d), JSON.stringify(fixtures));
  }
});

test('validate: marcadores imposibles (negativos, decimales, texto) se rechazan', () => {
  for (const score of [{ home: -1, away: 0 }, { home: 1.5, away: 0 }, { home: '2', away: 0 }, { home: null, away: 0 }]) {
    const d = datosReales();
    const m = d.fixtures.league?.matches?.find((x) => x.status === 'finalizado') ?? d.fixtures.matches.find((x) => x.status === 'finalizado');
    if (!m) return;
    m.score = score;
    assert.notDeepEqual(validateData(d), [], JSON.stringify(score));
  }
});

// ---------------------------------------------------------------------------
// Datos publicados: nada de lo que está en data/ puede traer caracteres de control, etiquetas ni
// escudos fuera de política
// ---------------------------------------------------------------------------

test('data/*.json publicados: sin caracteres de control ni etiquetas HTML en los textos', () => {
  const problemas = [];
  const recorrer = (valor, ruta, archivo) => {
    if (typeof valor === 'string') {
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(valor)) problemas.push(`${archivo} ${ruta}: carácter de control o de dirección`);
      if (/<\s*\/?\s*[a-z!]/i.test(valor)) problemas.push(`${archivo} ${ruta}: parece HTML`);
      if (/^\s*(javascript|data|vbscript):/i.test(valor)) problemas.push(`${archivo} ${ruta}: esquema peligroso`);
      if (valor.length > 500) problemas.push(`${archivo} ${ruta}: texto de ${valor.length} caracteres`);
    } else if (Array.isArray(valor)) valor.forEach((v, i) => recorrer(v, `${ruta}[${i}]`, archivo));
    else if (valor && typeof valor === 'object') {
      for (const [k, v] of Object.entries(valor)) {
        if (['__proto__', 'constructor', 'prototype'].includes(k)) problemas.push(`${archivo} ${ruta}: clave ${k}`);
        recorrer(v, `${ruta}.${k}`, archivo);
      }
    }
  };
  const lista = archivos(join(RAIZ, 'data'), ['.json']).filter((f) => !f.includes(`${join('data', 'cache')}`));
  assert.ok(lista.length > 5, 'se esperaban varios JSON en data/');
  for (const f of lista) recorrer(JSON.parse(readFileSync(f, 'utf8')), '$', rel(f));
  assert.deepEqual(problemas, []);
});

test('data/*.json publicados: un mismo id de partido no se repite dentro de una lista', () => {
  const repetidos = [];
  for (const f of archivos(join(RAIZ, 'data'), ['fixtures.json'])) {
    const doc = JSON.parse(readFileSync(f, 'utf8'));
    for (const [nombre, lista] of [['matches', doc.matches], ['league.matches', doc.league?.matches]]) {
      const vistos = new Set();
      for (const m of lista ?? []) {
        if (vistos.has(m.id)) repetidos.push(`${rel(f)} ${nombre}: ${m.id}`);
        vistos.add(m.id);
      }
    }
  }
  assert.deepEqual(repetidos, []);
});

// ---------------------------------------------------------------------------
// Marcador en vivo: ESPN y Promiedos son externos; una respuesta rara no puede romper la página
// ---------------------------------------------------------------------------

const partidoVivo = () => ({ id: '10', status: 'en-juego', score: { home: 0, away: 0 }, home: { id: 'a', name: 'A' }, away: { id: 'b', name: 'B' } });

test('envivo.aplicarMarcador: cuerpos vacíos o con basura no lanzan', () => {
  for (const body of [null, undefined, {}, { events: null }, { events: [] }, { events: [null, undefined, 5, 'x', []] }, { events: [{ id: '10', competitions: [null] }] }, { events: [{ id: '10' }] }]) {
    const m = partidoVivo();
    assert.doesNotThrow(() => aplicarMarcador(body, new Map([['10', [m]]])), JSON.stringify(body));
  }
});

test('envivo.aplicarMarcador: un evento roto no impide actualizar los demás', () => {
  const m = partidoVivo();
  const bueno = {
    id: '10',
    status: { type: { state: 'post', completed: true, name: 'STATUS_FULL_TIME' } },
    competitions: [{
      status: { type: { state: 'post', completed: true, name: 'STATUS_FULL_TIME' } },
      competitors: [{ homeAway: 'home', team: { id: '1' }, score: '2' }, { homeAway: 'away', team: { id: '2' }, score: '1' }],
    }],
  };
  aplicarMarcador({ events: [null, bueno] }, new Map([['10', [m]]]));
  assert.equal(m.status, 'finalizado');
  assert.deepEqual(m.score, { home: 2, away: 1 });
});

test('envivo.aplicarMarcador: un id "__proto__" no toca el mapa de partidos', () => {
  const m = partidoVivo();
  const porId = new Map([['10', [m]]]);
  assert.doesNotThrow(() => aplicarMarcador({ events: [{ id: '__proto__' }, { id: 'constructor' }] }, porId));
  assert.equal(m.status, 'en-juego');
});

// ---------------------------------------------------------------------------
// Código: patrones que abren la puerta a XSS o a inyección en los workflows
// ---------------------------------------------------------------------------

const PELIGROSOS = [
  [/\.innerHTML\s*[+]?=/, 'innerHTML'], [/\.outerHTML\s*[+]?=/, 'outerHTML'], [/insertAdjacentHTML\s*\(/, 'insertAdjacentHTML'],
  [/document\.write(ln)?\s*\(/, 'document.write'], [/(^|[^.\w])eval\s*\(/, 'eval'], [/new\s+Function\s*\(/, 'new Function'],
  [/set(Timeout|Interval)\s*\(\s*['"`]/, 'setTimeout con texto'], [/\.setAttribute\s*\(\s*['"]on\w+['"]/i, 'setAttribute on*'],
  [/createContextualFragment\s*\(/, 'createContextualFragment'], [/\.srcdoc\s*=/, 'srcdoc'],
];

test('código del sitio: sin sinks de HTML ni ejecución de texto (los datos van por textContent)', () => {
  const hallazgos = [];
  for (const f of [...archivos(join(RAIZ, 'JavaScript'), ['.js']), join(RAIZ, 'sw.js')]) {
    readFileSync(f, 'utf8').split('\n').forEach((linea, i) => {
      const sinComentario = linea.replace(/\/\/.*$/, '');
      for (const [re, nombre] of PELIGROSOS) if (re.test(sinComentario)) hallazgos.push(`${rel(f)}:${i + 1} ${nombre}`);
    });
  }
  assert.deepEqual(hallazgos, []);
});

test('páginas: sin atributos on*= ni javascript: en el HTML', () => {
  const hallazgos = [];
  const paginas = [...archivos(RAIZ, ['.html'])].filter((f) => !rel(f).startsWith('club/') && !rel(f).startsWith('archivo/'));
  for (const f of paginas) {
    const html = readFileSync(f, 'utf8');
    if (/<[^>]+\son[a-z]+\s*=/i.test(html)) hallazgos.push(`${rel(f)}: atributo on*=`);
    if (/(href|src|action)\s*=\s*["']\s*javascript:/i.test(html)) hallazgos.push(`${rel(f)}: javascript:`);
  }
  assert.deepEqual(hallazgos, []);
});

test('páginas: todo link con target="_blank" lleva rel="noopener"', () => {
  const hallazgos = [];
  for (const f of archivos(RAIZ, ['.html']).filter((x) => !rel(x).startsWith('club/'))) {
    for (const [etiqueta] of readFileSync(f, 'utf8').matchAll(/<a\b[^>]*target\s*=\s*["']_blank["'][^>]*>/gi)) {
      if (!/rel\s*=\s*["'][^"']*(noopener|noreferrer)/i.test(etiqueta)) hallazgos.push(`${rel(f)}: ${etiqueta.slice(0, 90)}`);
    }
  }
  const js = archivos(join(RAIZ, 'JavaScript'), ['.js']).flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .map((l, i) => [f, i, l]).filter(([, , l]) => /target:\s*['"]_blank['"]/.test(l) && !/noopener/.test(l)).map(([ff, i]) => `${rel(ff)}:${i + 1}: target _blank sin rel`));
  assert.deepEqual([...hallazgos, ...js], []);
});

test('workflows: ningún dato externo se interpola directo en un run: (inyección de comandos)', () => {
  const hallazgos = [];
  const EXTERNO = /\$\{\{\s*(github\.event|github\.head_ref|inputs\.|steps\.[\w-]+\.outputs)[^}]*\}\}/g;
  for (const f of archivos(join(RAIZ, '.github', 'workflows'), ['.yml'])) {
    const texto = readFileSync(f, 'utf8');
    // `inputs.x && '--flag' || ''` con x booleano solo puede dar '--flag' o '': no inyecta nada.
    const seguro = (expr) => {
      const m = /^\$\{\{\s*inputs\.(\w+)\s*&&\s*'[\w -]*'\s*\|\|\s*''\s*\}\}$/.exec(expr);
      return Boolean(m) && new RegExp(`\\b${m[1]}:\\s*\\n(\\s+.*\\n)*?\\s+type:\\s*boolean`).test(texto);
    };
    let sangriaRun = -1;
    texto.split('\n').forEach((linea, i) => {
      const sangria = linea.length - linea.trimStart().length;
      if (sangriaRun >= 0 && linea.trim() && sangria <= sangriaRun) sangriaRun = -1;
      const enRun = /^\s*(-\s+)?run:/.test(linea);
      if (enRun) sangriaRun = /run:\s*[|>][-+]?\s*$/.test(linea) ? sangria : -1;
      if (!enRun && sangriaRun < 0) return;
      for (const [expr] of linea.matchAll(EXTERNO)) if (!seguro(expr)) hallazgos.push(`${rel(f)}:${i + 1} ${expr}`);
    });
  }
  assert.deepEqual(hallazgos, [], 'pasar estos valores por env: y usar "$VAR" entre comillas');
});

test('workflows: ninguno usa pull_request_target ni pasa secretos a un PR', () => {
  const hallazgos = [];
  for (const f of archivos(join(RAIZ, '.github', 'workflows'), ['.yml'])) {
    const t = readFileSync(f, 'utf8');
    if (/pull_request_target/.test(t)) hallazgos.push(`${rel(f)}: pull_request_target`);
  }
  assert.deepEqual(hallazgos, []);
});

test('repositorio: no hay claves ni tokens escritos en archivos versionados', () => {
  const patrones = [
    [/ghp_[A-Za-z0-9]{30,}/, 'token de GitHub'], [/github_pat_[A-Za-z0-9_]{30,}/, 'token de GitHub'],
    [/AKIA[0-9A-Z]{16}/, 'clave de AWS'], [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'clave privada'],
    [/(api[_-]?key|secret|token)["']?\s*[:=]\s*["'][A-Za-z0-9_\-]{24,}["']/i, 'clave asignada'],
  ];
  const hallazgos = [];
  for (const f of archivos(RAIZ, ['.js', '.mjs', '.json', '.html', '.yml', '.yaml', '.md', '.toml', '.scss', '.webmanifest'])) {
    if (f.endsWith('package-lock.json') || rel(f).startsWith(join('data', 'cache'))) continue;
    const t = readFileSync(f, 'utf8');
    for (const [re, nombre] of patrones) if (re.test(t)) hallazgos.push(`${rel(f)}: ${nombre}`);
  }
  assert.deepEqual(hallazgos, []);
});

// ---------------------------------------------------------------------------
// Cabeceras (_headers): la CSP de las páginas fija los scripts en línea por hash
// ---------------------------------------------------------------------------

test('_headers: cada script en línea de las páginas tiene su hash en la CSP (si se edita uno, cambia el hash)', () => {
  const cabeceras = readFileSync(join(RAIZ, '_headers'), 'utf8');
  const csp = cabeceras.split('\n').filter((l) => l.includes('Content-Security-Policy') && l.includes('sha256-'));
  assert.ok(csp.length >= 4, 'las páginas principales deben llevar CSP con hashes');
  const faltan = [];
  const paginas = archivos(RAIZ, ['.html']).filter((f) => !rel(f).startsWith('club/') && !rel(f).startsWith('archivo/') && !rel(f).startsWith('admin/'));
  for (const f of paginas) {
    for (const [, atributos, cuerpo] of readFileSync(f, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc=/.test(atributos)) continue;
      const hash = `sha256-${createHash('sha256').update(cuerpo).digest('base64')}`;
      if (!csp.every((l) => l.includes(`'${hash}'`))) faltan.push(`${rel(f)}: agregar '${hash}' a la CSP de _headers`);
    }
  }
  assert.deepEqual(faltan, []);
  for (const l of csp) assert.ok(!/script-src[^;]*unsafe-inline/.test(l), 'las páginas principales no deben permitir unsafe-inline en script-src');
});

test('_headers: todas las rutas llevan nosniff, anti-iframe y referrer; ninguna CSP permite eval', () => {
  const t = readFileSync(join(RAIZ, '_headers'), 'utf8');
  assert.match(t, /^\/\*\n(\s+.*\n)*?\s+X-Content-Type-Options: nosniff/m);
  assert.match(t, /X-Frame-Options: DENY/);
  assert.match(t, /Referrer-Policy: /);
  assert.ok(!/unsafe-eval/.test(t));
});

test('páginas: todo script o estilo de jsdelivr/unpkg lleva integrity (SRI) y crossorigin', () => {
  const faltan = [];
  for (const f of archivos(RAIZ, ['.html']).filter((x) => !rel(x).startsWith('club/'))) {
    const t = readFileSync(f, 'utf8');
    for (const [etiqueta] of t.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']https?:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)[^>]*>/gi)) {
      if (!/\bintegrity\s*=\s*["']sha(256|384|512)-/.test(etiqueta) || !/\bcrossorigin/.test(etiqueta)) faltan.push(`${rel(f)}: ${etiqueta.replace(/\s+/g, ' ').slice(0, 110)}`);
    }
  }
  assert.deepEqual(faltan, []);
});

// ---------------------------------------------------------------------------
// Formulario de sugerencias (Netlify Forms): lo que sí se puede controlar desde el repositorio
// ---------------------------------------------------------------------------

test('sugerencias: el formulario conserva la trampa anti-bots, los límites y el envío a su propio sitio', () => {
  const html = readFileSync(join(RAIZ, 'html', 'sugerencias.html'), 'utf8');
  const form = /<form\b[^>]*name="sugerencias"[^>]*>[\s\S]*?<\/form>/.exec(html)?.[0] ?? '';
  assert.ok(form, 'falta el formulario "sugerencias"');
  assert.match(form, /data-netlify="true"/, 'Netlify lo detecta por data-netlify');
  assert.match(form, /method="POST"/i);
  assert.match(form, /action="\.\/sugerencias\.html"/, 'envía a su propia página (form-action \'self\' de la CSP)');
  assert.match(form, /name="form-name"\s+value="sugerencias"/);
  const trampa = /netlify-honeypot="([^"]+)"/.exec(form)?.[1];
  assert.ok(trampa, 'falta netlify-honeypot');
  assert.match(form, new RegExp(`<input[^>]*name="${trampa}"[^>]*tabindex="-1"`), 'el campo trampa debe existir y no recibir foco con Tab');
  assert.match(form, /<textarea[^>]*required[^>]*maxlength="2000"/);
  assert.match(form, /<input[^>]*type="email"[^>]*maxlength="200"/);
  assert.ok(!/<form[^>]*\saction="https?:/i.test(form), 'no debe enviar a otro dominio');
});

test('sugerencias: el campo trampa sigue fuera de pantalla en el CSS', () => {
  const css = readFileSync(join(RAIZ, 'css', 'estilos.css'), 'utf8');
  assert.match(/\.sugerencias-trampa\s*\{[^}]*\}/.exec(css)?.[0] ?? '', /left:\s*-\d{4,}px/);
});

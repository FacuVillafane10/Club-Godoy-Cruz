// Servidor local para Lighthouse, parecido a Netlify: HTTP/2 con TLS y archivos de texto
// comprimidos (brotli). Con el servidor de Lighthouse CI (HTTP/1.1, 6 conexiones) cada uno de los
// ~50 pedidos de Partidos (módulos, datos, escudos) hacía cola, cosa que en el sitio publicado no
// pasa, y el puntaje medía eso más que la página.
//
// Necesita un certificado (cualquiera; Chrome corre con --ignore-certificate-errors):
//   openssl req -x509 -newkey rsa:2048 -nodes -keyout clave.pem -out cert.pem -days 1 -subj /CN=localhost
//   LH_CLAVE=clave.pem LH_CERT=cert.pem node scripts/lighthouse/servidor.mjs
// Sirve como scripts/a11y/servidor.mjs: la raíz del repo sin build y /api/ con 404.
import { createSecureServer } from 'node:http2';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { archivo } from '../a11y/servidor.mjs';

const PUERTO = Number(process.env.LH_PUERTO ?? 8443);
const TEXTO = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.ics', '.txt', '.xml']);

function responder(res, estado, { cuerpo, tipo }, ruta, aceptaBr) {
  const cabeceras = { 'content-type': tipo, 'cache-control': 'no-store' };
  let datos = cuerpo;
  if (aceptaBr && TEXTO.has(extname(ruta))) {
    datos = brotliCompressSync(cuerpo, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
    cabeceras['content-encoding'] = 'br';
  }
  res.writeHead(estado, cabeceras);
  res.end(datos);
}

const servidor = createSecureServer({
  key: readFileSync(process.env.LH_CLAVE ?? 'clave.pem'),
  cert: readFileSync(process.env.LH_CERT ?? 'cert.pem'),
  allowHTTP1: true,
}, async (req, res) => {
  const { pathname } = new URL(req.url, 'https://localhost');
  const aceptaBr = /\bbr\b/.test(String(req.headers['accept-encoding'] ?? ''));
  if (pathname.startsWith('/api/')) {
    responder(res, 404, { cuerpo: Buffer.from('{"error":"Sin API en las mediciones"}'), tipo: 'application/json' }, '.json', aceptaBr);
    return;
  }
  const encontrado = await archivo(pathname);
  if (encontrado) {
    const ruta = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    responder(res, 200, encontrado, ruta, aceptaBr);
    return;
  }
  const pagina404 = await archivo('/404.html');
  responder(res, 404, { cuerpo: pagina404?.cuerpo ?? Buffer.from('No encontrado'), tipo: 'text/html; charset=utf-8' }, '/404.html', aceptaBr);
});

servidor.listen(PUERTO, '127.0.0.1', () => console.log(`Sirviendo en https://localhost:${PUERTO}/`));

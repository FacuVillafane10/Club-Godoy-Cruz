// Servidor estático mínimo para los tests de accesibilidad: sirve la raíz del repo como la
// publica Netlify (sin build). La API del prode (/api/...) responde 404: las páginas tienen que
// seguir siendo accesibles aunque la función no esté.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

export const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.ics': 'text/calendar; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};

export async function archivo(ruta) {
  let destino = normalize(join(RAIZ, decodeURIComponent(ruta)));
  if (destino !== RAIZ && !destino.startsWith(RAIZ.endsWith(sep) ? RAIZ : RAIZ + sep)) return null;
  try {
    if ((await stat(destino)).isDirectory()) destino = join(destino, 'index.html');
    return { cuerpo: await readFile(destino), tipo: TIPOS[extname(destino)] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

// Devuelve { url, cerrar }. Puerto 0 = el que esté libre.
export async function levantarServidor() {
  const servidor = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end('{"error":"Sin API en los tests"}');
      return;
    }
    const encontrado = await archivo(pathname);
    if (encontrado) {
      res.writeHead(200, { 'Content-Type': encontrado.tipo, 'Cache-Control': 'no-store' });
      res.end(encontrado.cuerpo);
      return;
    }
    const pagina404 = await archivo('/404.html');
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(pagina404?.cuerpo ?? 'No encontrado');
  });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address();
  return {
    url: `http://127.0.0.1:${port}/`,
    cerrar: () => new Promise((resolver) => servidor.close(resolver)),
  };
}

// Link propio de cada ficha de partido (?partido=…) y el botón Compartir de la ficha. Las funciones
// de direcciones no tocan el DOM: las prueba scripts/test/link-ficha.test.mjs.
export const PARAM = 'partido';

// Páginas que abren una ficha desde la dirección: Partidos (todas las ligas y copas de ahora) y
// Temporadas (la del año de ?liga=&anio=). Desde las demás (Inicio) el link va a Partidos.
const PROPIAS = /\/html\/(partidos|temporadas)(\.html)?$/;
export const abreFichas = (href) => PROPIAS.test(new URL(href).pathname);

// El id del partido pedido en la dirección, o null.
export function partidoPedido(href) {
  const id = new URL(href).searchParams.get(PARAM)?.trim();
  return id || null;
}

export function conPartido(href, id) {
  const u = new URL(href);
  u.searchParams.set(PARAM, String(id));
  return u.href;
}

export function sinPartido(href) {
  const u = new URL(href);
  u.searchParams.delete(PARAM);
  return u.href;
}

// El link que se comparte: el de esta página si la abre (sin el #, que es la vista de cada uno, ni
// ?equipo=, que le cambiaría el club a quien lo abre) y, si no, el de Partidos.
// siteRoot: la raíz del sitio (CONFIG.siteRoot).
export function linkParaCompartir(href, id, siteRoot) {
  const u = new URL(href);
  u.hash = '';
  u.searchParams.delete('equipo');
  return abreFichas(u.href) ? conPartido(u.href, id) : conPartido(new URL('html/partidos.html', siteRoot).href, id);
}

// Desde una página que no abre fichas, adónde ir con un ?partido= en la dirección (null si no hay).
export function destinoDeLink(href, siteRoot) {
  const id = partidoPedido(href);
  return id && !abreFichas(href) ? linkParaCompartir(href, id, siteRoot) : null;
}

export const textoCompartir = (m) => `${m.home.name} contra ${m.away.name}`;

// Celular: el menú de compartir del teléfono (WhatsApp y demás). Compu: copia el link.
// Devuelve 'compartido', 'cancelado' (cerró el menú), 'copiado' o 'fallo' (no se pudo copiar).
export async function compartirLink({ url, titulo, texto }, {
  nav = globalThis.navigator,
  tactil = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches),
} = {}) {
  if (tactil && typeof nav?.share === 'function') {
    try {
      await nav.share({ title: titulo, text: texto, url });
      return 'compartido';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelado';
      // Otro error (no lo deja compartir): se copia el link.
    }
  }
  try {
    await nav.clipboard.writeText(url);
    return 'copiado';
  } catch {
    return 'fallo';
  }
}

// El partido de id `id` (texto, como viene en la dirección) en ligas de dataService ([{ data: { fixtures } }]):
// los de la vista del club y los de la liga entera. null si no está.
export function buscarPartido(ligas, id) {
  for (const { data } of ligas) {
    const f = data?.fixtures;
    const m = [...(f?.matches ?? []), ...(f?.league?.matches ?? [])].find((x) => String(x.id) === id);
    if (m) return m;
  }
  return null;
}

// Nombre del botón que abre la ficha. Incluye lo que se ve en el botón (WCAG 2.5.3, "nombre en la
// etiqueta"): quien usa control por voz dice "1 - 2" o "21:00". Un texto sin letras ni números ("-")
// no hace falta.
export function nombreDeFicha(m, etiqueta, texto) {
  const nombre = `Ficha de ${m.home.name} ${etiqueta ?? 'contra'} ${m.away.name}`;
  if (!/[\p{L}\p{N}]/u.test(texto ?? '') || nombre.includes(texto)) return nombre;
  return /^\d+ - \d+$/.test(texto) ? `Ficha de ${m.home.name} ${texto} ${m.away.name}` : `${nombre}, ${texto}`;
}

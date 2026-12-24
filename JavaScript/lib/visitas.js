// Visitas y toques, sin cookies ni datos de quién entra, en GoatCounter (goatcounter.com). No se carga
// ningún script de afuera: es un pedido por visita y uno por toque, y si falla no pasa nada.
// Solo cuenta en producción. Para no contar las visitas propias, entrar una vez en cada navegador con
// #no-contarme al final de la dirección (otra vez, vuelve a contar).

// Código del sitio en GoatCounter: xxxx en xxxx.goatcounter.com. Vacío = no se cuenta nada.
export const CODIGO = 'hinchadeprimera';
const DOMINIO = 'hinchadeprimera.netlify.app';
const CLAVE = 'no-contarme';

// La dirección a la que se avisa. De la página de la que se viene va solo el dominio, y solo si es otro sitio.
export function direccion(codigo, { ruta, titulo, evento = false, desde = '', ancho }) {
  const datos = new URLSearchParams({ p: ruta, t: titulo });
  if (evento) datos.set('e', 'true');
  let origen = null;
  try { origen = new URL(desde); } catch { /* entró directo */ }
  if (!evento && origen && origen.hostname !== DOMINIO) datos.set('r', origen.origin);
  if (ancho) datos.set('s', String(ancho));
  datos.set('rnd', Math.random().toString(36).slice(2, 7));
  return `https://${codigo}.goatcounter.com/count?${datos}`;
}

function activo() {
  if (!CODIGO || typeof document === 'undefined' || location.hostname !== DOMINIO || navigator.webdriver) return false;
  try { return !localStorage.getItem(CLAVE); } catch { return true; }
}

function mandar(datos) {
  try { navigator.sendBeacon(direccion(CODIGO, { ...datos, ancho: screen.width })); } catch { /* bloqueado: no se cuenta */ }
}

// Un toque: contar('ficha'). El nombre no lleva nunca datos de la persona (apodo, grupo, código).
export function contar(nombre, detalle = '') {
  if (!activo()) return;
  const evento = detalle ? `${nombre}: ${detalle}` : nombre;
  mandar({ ruta: evento, titulo: evento, evento: true });
}

// La visita a la página. La ruta sale de su dirección canónica, sin parámetros: el código de un grupo del
// prode (?g=) no se manda. Las páginas que no la tienen son la 404 y la de sin conexión.
function visita() {
  if (!activo()) return;
  const canonica = document.querySelector('link[rel="canonical"]')?.href;
  mandar({ ruta: canonica ? new URL(canonica).pathname : '/404', titulo: document.title, desde: document.referrer });
}

export function contarVisita() {
  if (location.hash === `#${CLAVE}`) {
    try {
      const sacar = localStorage.getItem(CLAVE);
      if (sacar) localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, '1');
      alert(sacar ? 'Las visitas de este navegador se vuelven a contar.' : 'Las visitas de este navegador ya no se cuentan.');
    } catch { /* sin localStorage */ }
  }
  // Una página armada de antemano (registrar-sw.js) cuenta recién cuando se abre de verdad.
  if (document.prerendering) document.addEventListener('prerenderingchange', visita, { once: true });
  else visita();
}

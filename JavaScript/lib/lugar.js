// Al volver a una sección (Inicio, Partidos, Prode) se sigue donde se estaba: el mismo lugar de la
// página y lo que se había elegido (liga, día, pestaña). Dura lo que dura la pestaña del navegador.
//
// - Quién vuelve lo decide el script corto del <head> de cada página (deja lo guardado en
//   window.lugar y esconde el contenido hasta ubicarlo): entrar desde el menú o con Atrás. Un link
//   que pide algo puntual (#tabla, #primera, ?g=…) abre eso, y al recargar decide el navegador.
// - Tocar en el menú la sección en la que ya se está la abre desde arriba, como nueva.
const PREFIJO = 'lugar:';
const CLAVE = PREFIJO + location.pathname.replace(/(index)?\.html$/, '');
const BORDE = 90; // px: debajo del encabezado fijo
const ACOMODAR = 1500; // ms: mientras llegan datos e imágenes el contenido puede cambiar de alto

// Lo elegido la última vez, si se está volviendo ({} si no).
export const elegidoAntes = window.lugar?.elegido ?? {};

// Posición en la página sin contar animaciones (getBoundingClientRect sí las cuenta, y lo que recién
// aparece todavía se está moviendo).
function arribaDe(e) {
  let y = 0;
  for (let n = e; n; n = n.offsetParent) y += n.offsetTop;
  return y;
}

// El último elemento con id que empieza arriba del borde: sirve de referencia aunque lo de más
// arriba haya cambiado de alto.
function dondeEsta() {
  const y = Math.round(scrollY);
  let ancla = null;
  if (y > 0) {
    for (const e of document.querySelectorAll('main [id]')) {
      if (!(e instanceof HTMLElement) || !e.getClientRects().length) continue;
      const dy = arribaDe(e) - y;
      if (dy <= BORDE) ancla = { id: e.id, dy };
    }
  }
  return { y, ancla };
}

let empezarDeNuevo = false;

// `elegido()`: lo que la página quiere encontrar en `elegidoAntes` al volver (se guarda como JSON).
export function recordarLugar(elegido = () => ({})) {
  addEventListener('pagehide', () => {
    try {
      if (empezarDeNuevo) sessionStorage.removeItem(CLAVE);
      else sessionStorage.setItem(CLAVE, JSON.stringify({ ...dondeEsta(), elegido: elegido() }));
    } catch {
      // sin sessionStorage: se abre desde arriba, como siempre
    }
    empezarDeNuevo = false;
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('a[aria-current="page"]')) empezarDeNuevo = !(e.ctrlKey || e.metaKey || e.shiftKey);
  });
}

// La página ya dibujó: va al lugar guardado y lo mantiene mientras termina de cargar, salvo que el
// visitante se mueva antes.
export function volverAlLugar() {
  const guardado = window.lugar;
  window.lugar = null;
  const mostrar = () => document.documentElement.classList.remove('volviendo');
  if (!guardado?.y) {
    mostrar();
    return;
  }
  const { y, ancla } = guardado;
  const ir = () => {
    const e = ancla && document.getElementById(ancla.id);
    const top = e?.getClientRects().length ? arribaDe(e) - ancla.dy : y;
    if (Math.abs(top - scrollY) > 1) scrollTo({ top, behavior: 'instant' });
  };
  ir();
  mostrar();
  const cambios = new ResizeObserver(ir);
  cambios.observe(document.querySelector('main'));
  const fin = new AbortController();
  const soltar = () => { cambios.disconnect(); fin.abort(); };
  for (const tipo of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    addEventListener(tipo, soltar, { signal: fin.signal, passive: true });
  }
  // Armada de antemano (registrar-sw.js): el plazo corre desde que se la ve.
  if (document.prerendering) {
    document.addEventListener('prerenderingchange', () => { ir(); setTimeout(soltar, ACOMODAR); }, { once: true, signal: fin.signal });
  } else setTimeout(soltar, ACOMODAR);
}

// Con otro club cambia lo que muestra cada sección: se empieza de nuevo en todas.
export function olvidarLugares() {
  empezarDeNuevo = true;
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIJO)) sessionStorage.removeItem(k);
  } catch {
    // nada que borrar
  }
}

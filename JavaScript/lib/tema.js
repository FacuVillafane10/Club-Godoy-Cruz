// Modo claro u oscuro. Sin elección sigue al sistema (prefers-color-scheme) y cambia con él; el botón
// del encabezado (data-cambiar-tema) lo cambia a mano y la elección queda guardada en el navegador
// (localStorage 'tema'). Si se elige lo mismo que dice el sistema, se borra: vuelve a seguirlo.
//
// El script del <head> de cada página hace lo mismo que aplicarTema() antes de pintar, para que no
// aparezca un instante el modo equivocado. Los colores de cada modo: sass/partials/_variables.scss.

export const CLAVE = 'tema';
const SISTEMA = '(prefers-color-scheme: dark)';

// Lo que se ve: lo guardado, si es válido, o lo que dice el sistema.
export const temaVisible = (guardado, sistemaOscuro) =>
  (guardado === 'claro' || guardado === 'oscuro' ? guardado : sistemaOscuro ? 'oscuro' : 'claro');

// Lo que queda guardado al tocar el botón: nada si coincide con el sistema.
export function alCambiar(actual, sistemaOscuro) {
  const nuevo = actual === 'oscuro' ? 'claro' : 'oscuro';
  return { tema: nuevo, guardar: nuevo === (sistemaOscuro ? 'oscuro' : 'claro') ? null : nuevo };
}

// Lo que anuncia y muestra el botón.
export const textoBoton = (tema) => (tema === 'oscuro' ? 'Pasar a modo claro' : 'Pasar a modo oscuro');

const leer = () => { try { return localStorage.getItem(CLAVE); } catch { return null; } };
const sistemaOscuro = () => globalThis.matchMedia?.(SISTEMA).matches ?? false;

export function aplicarTema(tema = temaVisible(leer(), sistemaOscuro())) {
  const raiz = document.documentElement;
  raiz.dataset.tema = tema;
  raiz.dataset.bsTheme = tema === 'oscuro' ? 'dark' : 'light';
  for (const b of document.querySelectorAll('[data-cambiar-tema]')) {
    b.setAttribute('aria-pressed', String(tema === 'oscuro'));
    b.title = textoBoton(tema);
  }
  return tema;
}

// Botones y cambios del sistema (por ejemplo, el celular pasa solo a oscuro de noche).
export function iniciarTema() {
  aplicarTema();
  for (const b of document.querySelectorAll('[data-cambiar-tema]')) {
    b.addEventListener('click', () => {
      const { tema, guardar } = alCambiar(document.documentElement.dataset.tema, sistemaOscuro());
      try {
        if (guardar) localStorage.setItem(CLAVE, guardar);
        else localStorage.removeItem(CLAVE);
      } catch { /* sin almacenamiento: vale para esta página */ }
      aplicarTema(tema);
    });
  }
  globalThis.matchMedia?.(SISTEMA).addEventListener?.('change', () => { if (!leer()) aplicarTema(); });
  // Otra pestaña cambió el modo.
  addEventListener('storage', (e) => { if (e.key === CLAVE || e.key === null) aplicarTema(); });
}

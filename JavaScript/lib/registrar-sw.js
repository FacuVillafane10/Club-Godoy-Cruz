// Registra el service worker (sw.js, en la raíz del sitio) para instalar el sitio
// y verlo sin señal. Las rutas salen de este archivo, así funciona en cualquier subcarpeta.
// También carga la invitación a instalarlo (tarjeta del inicio y link del pie).
import './instalar.js';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const raiz = new URL('../../', import.meta.url);
    navigator.serviceWorker.register(new URL('sw.js', raiz), { scope: raiz.pathname }).catch(() => {
      // Sin service worker el sitio funciona igual, solo que no se ve sin señal.
    });
  });
}

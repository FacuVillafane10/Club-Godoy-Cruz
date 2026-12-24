// Registra el service worker (sw.js, en la raíz del sitio) para instalar el sitio, cambiar de
// página sin esperar a la red y verlo sin señal. Las rutas salen de este archivo, así funciona en
// cualquier subcarpeta. También carga la invitación a instalarlo (tarjeta del inicio y link del pie)
// y cuenta la visita.
import './instalar.js';
import { contarVisita } from './visitas.js';

contarVisita();

const raiz = new URL('../../', import.meta.url);
const cuandoEsteLibre = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1000));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register(new URL('sw.js', raiz), { scope: raiz.pathname });
      // Con la página ya lista, se bajan de fondo los datos de las otras (sw.js, calentar).
      const { active } = await navigator.serviceWorker.ready;
      cuandoEsteLibre(() => active?.postMessage('calentar'));
      // Con los avisos activados, el servidor se entera si cambió el club o un grupo del prode.
      if (localStorage.getItem('avisos')) cuandoEsteLibre(() => import('./avisos.js').then((m) => m.sincronizar()).catch(() => {}));
    } catch {
      // Sin service worker el sitio funciona igual, solo que no se ve sin señal.
    }
  });
}

// Chrome y Edge: al apuntar o tocar un link a Inicio o Partidos, la página se arma de antemano y al
// abrirla ya está lista. Los demás navegadores ignoran esto. El prode queda afuera porque al abrirse
// consulta la API, y los links a la página actual también (volverían a cargar lo que ya se ve).
if (globalThis.HTMLScriptElement?.supports?.('speculationrules')) {
  const reglas = document.createElement('script');
  reglas.type = 'speculationrules';
  reglas.textContent = JSON.stringify({
    prerender: [{
      where: {
        and: [
          { href_matches: ['', 'index.html', 'html/partidos.html'].map((r) => ({ pathname: raiz.pathname + r })) },
          { not: { selector_matches: '[aria-current="page"]' } },
        ],
      },
      eagerness: 'moderate',
    }],
  });
  document.head.append(reglas);
}

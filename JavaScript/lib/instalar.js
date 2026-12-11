// Invitación a instalar el sitio como app: tarjeta en el inicio (#instalar) y link "Instalar
// la app" en el pie de cada página ([data-instalar]).
//
// - Android, y Chrome/Edge en general: el navegador avisa que se puede instalar
//   (beforeinstallprompt) y el botón abre su propia ventana de instalación.
// - iPhone/iPad: no hay forma de instalar desde la página; se muestran los pasos
//   (Compartir → Agregar a inicio).
// - Ya instalada, o en un navegador que no la puede instalar (Firefox, WhatsApp,
//   Instagram): no se muestra nada.
//
// La tarjeta aparece desde la segunda visita, solo en pantallas táctiles, y "Ahora no" la
// oculta para siempre. El link del pie queda para quien cambie de idea.

const CLAVE_VISITAS = 'tomba-visitas';
const CLAVE_CERRADA = 'tomba-instalar-cerrada';

const guardado = {
  leer(clave) { try { return localStorage.getItem(clave); } catch { return null; } },
  escribir(clave, valor) { try { localStorage.setItem(clave, valor); } catch { /* modo privado */ } },
};

const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const ua = navigator.userAgent;
// iPadOS se presenta como Mac: se distingue por la pantalla táctil.
const esIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
// Navegadores dentro de otras apps: no ofrecen "Agregar a inicio".
const enOtraApp = /FBAN|FBAV|Instagram|Line\/|GSA\//.test(ua);
const pasosIOS = esIOS && !enOtraApp;

let pedido = null; // evento beforeinstallprompt guardado para usarlo al tocar Instalar

// Una visita por sesión del navegador, no una por página.
function contarVisita() {
  try {
    if (sessionStorage.getItem(CLAVE_VISITAS)) return Number(guardado.leer(CLAVE_VISITAS) ?? 1);
    sessionStorage.setItem(CLAVE_VISITAS, '1');
  } catch { return 1; }
  const n = Number(guardado.leer(CLAVE_VISITAS) ?? 0) + 1;
  guardado.escribir(CLAVE_VISITAS, String(n));
  return n;
}
const visitas = contarVisita();

function crear(tag, attrs = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...hijos);
  return n;
}
const icono = (clase) => crear('i', { class: `fa-solid ${clase}`, 'aria-hidden': 'true' });

// Pasos para iPhone/iPad, en un <dialog> que se crea la primera vez.
let dialogo = null;
function mostrarPasos() {
  if (!dialogo) {
    const cerrar = crear('button', { type: 'button', class: 'proximo-boton proximo-boton--lleno' }, 'Listo');
    dialogo = crear('dialog', { class: 'instalar-dialogo', 'aria-labelledby': 'instalar-dialogo-titulo' },
      crear('h2', { id: 'instalar-dialogo-titulo', class: 'instalar-titulo' }, 'Instalar en el iPhone o iPad'),
      crear('ol', { class: 'instalar-pasos' },
        crear('li', {}, 'Tocá ', crear('strong', {}, 'Compartir '), icono('fa-arrow-up-from-bracket'),
          ' (abajo en Safari; arriba, en la barra de direcciones, en Chrome).'),
        crear('li', {}, 'Elegí ', crear('strong', {}, 'Agregar a inicio'), '. Si no aparece, bajá o tocá ', crear('strong', {}, 'Ver más'), '.'),
        crear('li', {}, 'Tocá ', crear('strong', {}, 'Agregar'), '. El escudo del Tomba queda en tu pantalla de inicio.')),
      cerrar);
    cerrar.addEventListener('click', () => dialogo.close());
    // Tocar fuera del cuadro también lo cierra.
    dialogo.addEventListener('click', (e) => { if (e.target === dialogo) dialogo.close(); });
    document.body.append(dialogo);
  }
  dialogo.showModal();
}

async function instalar() {
  if (pedido) {
    const p = pedido;
    pedido = null; // el navegador permite usarlo una sola vez
    await p.prompt();
    const { outcome } = await p.userChoice;
    if (outcome === 'accepted') ocultarTodo(true);
    else actualizar();
  } else if (pasosIOS) {
    mostrarPasos();
  }
}

const sePuede = () => !instalada() && (pedido !== null || pasosIOS);

function ocultarTodo(instaladaRecien = false) {
  if (instaladaRecien) guardado.escribir(CLAVE_CERRADA, '1');
  document.getElementById('instalar')?.setAttribute('hidden', '');
  document.querySelectorAll('[data-instalar]').forEach((n) => { n.hidden = true; });
}

function tarjeta(cont) {
  const boton = crear('button', { type: 'button', class: 'proximo-boton proximo-boton--lleno' }, pasosIOS ? 'Cómo instalarla' : 'Instalar');
  const ahoraNo = crear('button', { type: 'button', class: 'proximo-boton' }, 'Ahora no');
  boton.addEventListener('click', instalar);
  ahoraNo.addEventListener('click', () => {
    guardado.escribir(CLAVE_CERRADA, '1');
    cont.hidden = true;
  });
  cont.replaceChildren(
    crear('span', { class: 'instalar-icono', 'aria-hidden': 'true' }, icono('fa-mobile-screen-button')),
    crear('div', { class: 'instalar-cuerpo' },
      crear('h2', { id: 'instalar-titulo', class: 'instalar-titulo' }, 'Tené al Tomba en el celular'),
      crear('p', { class: 'instalar-texto' }, 'Instalá el sitio como app: abre directo desde la pantalla de inicio y se ve aunque no tengas señal, con lo último que cargaste.'),
      crear('p', { class: 'instalar-acciones' }, boton, ahoraNo)));
}

function actualizar() {
  const puede = sePuede();
  document.querySelectorAll('[data-instalar]').forEach((n) => { n.hidden = !puede; });

  const cont = document.getElementById('instalar');
  if (!cont) return;
  const mostrar = puede
    && visitas >= 2
    && !guardado.leer(CLAVE_CERRADA)
    && matchMedia('(pointer: coarse)').matches;
  if (mostrar && !cont.childElementCount) tarjeta(cont);
  cont.hidden = !mostrar;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // en lugar de la barra del navegador, la tarjeta y el link del pie
  pedido = e;
  actualizar();
});
window.addEventListener('appinstalled', () => ocultarTodo(true));

function iniciar() {
  document.querySelectorAll('[data-instalar] button').forEach((b) => b.addEventListener('click', instalar));
  actualizar();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();

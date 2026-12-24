// Avisos al celular (html/avisos.html): elegir cuáles, activarlos, probarlos y sacarlos.
import { el, message } from '../home/dom.js';
import { activar, desactivar, elegidos, pedirClave, probar, soporte } from '../lib/avisos.js';
import { clubActual } from '../lib/club.js';
import { abrirSelector, clubListo } from '../lib/sitio.js';
import { contar } from '../lib/visitas.js';
import { gruposGuardados } from '../prode/api.js';

const caja = document.getElementById('avisos');
const estado = document.getElementById('avisos-estado');
let publica = null;

const decir = (texto, malo = false) => {
  estado.textContent = texto;
  estado.classList.toggle('avisos-estado--error', malo);
  estado.scrollIntoView({ block: 'nearest' });
};
const textoError = (e) => (e?.status !== undefined ? e.message : 'No se pudo. Probá de nuevo en un rato.');

function opcion(id, { titulo, texto, disponible, marcada, extra }) {
  const input = el('input', { type: 'checkbox', id, class: 'form-check-input', 'aria-describedby': `${id}-texto`, disabled: !disponible, checked: disponible && marcada });
  return { input, nodo: el('div', { class: 'avisos-opcion' }, input, el('div', {},
    el('label', { for: id }, titulo), el('p', { id: `${id}-texto` }, texto), extra)) };
}

// Un botón que trabaja: se deshabilita mientras tanto y dice cómo salió.
function boton(texto, clase, hacer) {
  const b = el('button', { type: 'button', class: clase }, texto);
  b.addEventListener('click', async () => {
    b.disabled = true;
    decir('Un momento…');
    try {
      await hacer();
    } catch (e) {
      console.warn('Avisos:', e);
      decir(textoError(e), true);
    }
    b.disabled = false;
  });
  return b;
}

function pintar() {
  const puede = soporte();
  if (puede === 'instalar') {
    caja.replaceChildren(
      el('p', {}, 'En el iPhone y el iPad los avisos llegan solo si el sitio está en la pantalla de inicio (iOS 16.4 o más nuevo):'),
      el('ol', { class: 'avisos-pasos' },
        el('li', {}, 'En Safari, tocá ', el('strong', {}, 'Compartir'), ' y después ', el('strong', {}, 'Agregar a inicio'), '.'),
        el('li', {}, 'Abrí el sitio desde el ícono nuevo y elegí tu club.'),
        el('li', {}, 'Volvé a esta página desde ahí.')),
      el('p', {}, 'Si jugás al prode, entrá al grupo con tu código: la app no ve lo que tenías guardado en Safari.'));
    return;
  }
  if (puede === 'no') {
    caja.replaceChildren(message('Este navegador no puede recibir avisos. Abrí el sitio en Chrome, Edge, Firefox o Safari, no desde adentro de otra app.'));
    return;
  }
  if (puede === 'bloqueados') {
    caja.replaceChildren(message('Los avisos de este sitio están bloqueados. Permitilos en la configuración del navegador (Notificaciones) y volvé a cargar la página.'));
    return;
  }

  const activos = elegidos();
  const club = clubActual();
  const grupos = gruposGuardados();
  const elegirClub = club ? null : el('button', { type: 'button', class: 'prode-boton prode-boton--chico' }, 'Elegir club');
  elegirClub?.addEventListener('click', abrirSelector);
  const partido = opcion('aviso-partido', {
    titulo: club ? `Juega ${club.nombre}` : 'Juega tu club',
    texto: club ? 'Una hora antes de cada partido, de liga o de copa.' : 'Primero elegí tu club.',
    disponible: Boolean(club), marcada: activos?.partido ?? true, extra: elegirClub,
  });
  const prode = opcion('aviso-prode', {
    titulo: 'Cierra el prode',
    texto: grupos.length ? 'Tres horas antes del primer partido del día, solo si te faltan pronósticos.' : 'Primero creá un grupo o sumate a uno.',
    disponible: grupos.length > 0, marcada: activos?.prode ?? true,
    extra: grupos.length ? null : el('a', { href: './prode.html' }, 'Ir al prode'),
  });

  const guardar = boton(activos ? 'Guardar cambios' : 'Activar avisos', 'prode-boton', async () => {
    // Una opción que hoy no se puede usar conserva lo elegido: se activa sola cuando haya club o grupo.
    const opciones = {
      partido: partido.input.disabled ? activos?.partido ?? true : partido.input.checked,
      prode: prode.input.disabled ? activos?.prode ?? true : prode.input.checked,
    };
    if (!partido.input.checked && !prode.input.checked) {
      decir(activos ? 'Para no recibir ninguno, tocá "Desactivar".' : 'Elegí al menos un aviso.', true);
      return;
    }
    if (!publica) throw Object.assign(new Error('Todavía no se pudo conectar. Esperá unos segundos y probá de nuevo.'), { status: 0 });
    await activar(opciones, publica);
    if (!activos) contar('activar avisos');
    pintar();
    decir(activos ? 'Cambios guardados.' : 'Listo, avisos activados en este dispositivo.');
    document.getElementById('avisos-probar')?.focus();
  });
  const otros = activos ? [
    boton('Mandame uno de prueba', 'prode-boton prode-boton--chico', async () => { await probar(); decir('Enviado. Tiene que llegar en unos segundos.'); }),
    boton('Desactivar', 'prode-peligro', async () => { await desactivar(); pintar(); decir('Avisos desactivados.'); }),
  ] : [];
  otros[0]?.setAttribute('id', 'avisos-probar');
  const nada = partido.input.disabled && prode.input.disabled;
  guardar.disabled = nada;
  caja.replaceChildren(
    activos ? el('p', { class: 'avisos-activos' }, 'Los avisos están activados en este dispositivo.') : '',
    partido.nodo, prode.nodo,
    el('div', { class: 'avisos-botones' }, guardar, otros));
}

async function init() {
  await clubListo;
  pintar();
  caja.setAttribute('aria-busy', 'false');
  if (soporte() !== 'si') return;
  try {
    publica = await pedirClave();
  } catch (e) {
    decir(textoError(e), true);
  }
}

init();

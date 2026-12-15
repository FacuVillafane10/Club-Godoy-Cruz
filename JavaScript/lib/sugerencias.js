// Formulario de sugerencias (html/sugerencias.html). Lo recibe Netlify Forms (form "sugerencias"):
// las respuestas quedan en el panel de Netlify y, si se activó el aviso por email en
// Forms > Form notifications, también le llegan a quien mantiene el sitio. El email no está en el código.
const form = document.querySelector('[data-sugerencias]');
const estado = document.querySelector('[data-sugerencias-estado]');

// Freno contra envíos repetidos: una sugerencia cada ESPERA_MS por navegador.
// Es solo del lado del cliente (no frena un POST directo), pero evita el spam casual.
const CLAVE_ULTIMO = 'sugerencia-ultima';
const ESPERA_MS = 2 * 60 * 1000;

function segundosDeEspera() {
  try {
    const ultimo = Number(localStorage.getItem(CLAVE_ULTIMO));
    if (!ultimo) return 0;
    const falta = ESPERA_MS - (Date.now() - ultimo);
    return falta > 0 ? Math.ceil(falta / 1000) : 0;
  } catch {
    return 0;
  }
}

if (form && estado) {
  const aviso = (texto, error = false) => {
    estado.textContent = texto;
    estado.classList.toggle('sugerencias-estado--error', error);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const espera = segundosDeEspera();
    if (espera) {
      aviso(`Ya mandaste una hace poco. Probá de nuevo en ${espera} s.`, true);
      return;
    }
    const boton = form.querySelector('button[type="submit"]');
    boton.disabled = true;
    aviso('Enviando…');
    try {
      const res = await fetch(form.getAttribute('action'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(form)).toString(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      form.reset();
      try {
        localStorage.setItem(CLAVE_ULTIMO, String(Date.now()));
      } catch {
        // sin localStorage: no hay freno, pero el envío ya salió
      }
      aviso('¡Gracias! Recibí tu sugerencia.');
    } catch {
      aviso('No se pudo enviar. Probá de nuevo en un rato.', true);
    } finally {
      boton.disabled = false;
    }
  });
}

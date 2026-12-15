// Formulario de sugerencias (html/sugerencias.html). Lo recibe Netlify Forms (form "sugerencias"):
// las respuestas quedan en el panel de Netlify y, si se activó el aviso por email en
// Forms > Form notifications, también le llegan a quien mantiene el sitio. El email no está en el código.
const form = document.querySelector('[data-sugerencias]');
const estado = document.querySelector('[data-sugerencias-estado]');

if (form && estado) {
  const aviso = (texto, error = false) => {
    estado.textContent = texto;
    estado.classList.toggle('sugerencias-estado--error', error);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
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
      aviso('¡Gracias! Recibí tu sugerencia.');
    } catch {
      aviso('No se pudo enviar. Probá de nuevo en un rato.', true);
    } finally {
      boton.disabled = false;
    }
  });
}

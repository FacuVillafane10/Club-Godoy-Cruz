// Filtro del plantel por posición. Los botones llevan data-position
// ("all", "arquero", "defensor", "mediocampista" o "delantero").
const botones = document.querySelectorAll('.filter-btn[data-position]');

function filtrar(posicion) {
  for (const jugador of document.querySelectorAll('.player-item')) {
    const propia = (jugador.dataset.position ?? '').toLowerCase();
    jugador.hidden = !(posicion === 'all' || propia === posicion);
  }
  for (const b of botones) {
    const activo = b.dataset.position === posicion;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', String(activo));
  }
}

for (const b of botones) b.addEventListener('click', () => filtrar(b.dataset.position));

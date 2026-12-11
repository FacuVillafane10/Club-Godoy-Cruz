// Edad cumplida en `dia` (AAAA-MM-DD) para una fecha de nacimiento AAAA-MM-DD. null si no hay fecha.
export function edad(nacimiento, dia) {
  if (!nacimiento) return null;
  const [a, m, d] = nacimiento.split('-').map(Number);
  const [ha, hm, hd] = dia.split('-').map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

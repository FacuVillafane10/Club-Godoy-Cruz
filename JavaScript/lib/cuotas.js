// Cuotas 1 X 2 de los partidos por jugar (data/cuotas.json, lo genera el workflow "Cuotas").
// Solo informativas: apagadas salvo que el visitante elija verlas, sin casas de apuestas ni links.

const CLAVE = 'ver-cuotas';

// La cuota de un partido, solo si todavía no empezó: una vez que arranca, la del archivo ya no
// sirve (se actualiza cada unas horas).
export function cuotaVisible(cuotas, m, ahora = new Date()) {
  const c = cuotas?.partidos?.[m.id];
  if (!c || m.status !== 'programado' || Date.parse(m.date) <= ahora.getTime()) return null;
  return c;
}

// 1.7 → "1,70"
export const formatoCuota = (x) => x.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Si el visitante eligió verlas (queda guardado en el navegador).
export function verCuotasGuardado() {
  try {
    return localStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

export function guardarVerCuotas(valor) {
  try {
    if (valor) localStorage.setItem(CLAVE, '1');
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento (modo privado): vale hasta recargar.
  }
}

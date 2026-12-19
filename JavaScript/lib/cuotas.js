// Cuotas 1 X 2 de los partidos por jugar (data/cuotas.json, lo genera el workflow "Cuotas").
// Solo informativas: apagadas salvo que el visitante elija verlas, sin casas de apuestas ni links.
// En los partidos que ya empezaron quedan las de antes del inicio (el workflow no las pisa).

const CLAVE = 'ver-cuotas';

// La cuota de un partido: la última antes del inicio, también si ya empezó o terminó.
// Un partido postergado o suspendido no muestra (se juega otro día, con otras cuotas).
export function cuotaVisible(cuotas, m) {
  const c = cuotas?.partidos?.[m.id];
  if (!c || ['postergado', 'suspendido'].includes(m.status)) return null;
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

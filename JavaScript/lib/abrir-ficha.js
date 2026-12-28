// Acceso a la ficha de un partido. El código de la ficha se baja recién al abrir la primera: así no
// pesa en la carga de Inicio ni de Partidos.
import { copaDe, ligaDe } from './envivo.js';
import { contar } from './visitas.js';

// Id del partido en Promiedos, si salió de ahí: los del fixture provisorio ("promiedos-ejcigec") y
// los de las copas que no están en ESPN. null si es de ESPN.
export function idPromiedos(m, meta) {
  const provisorio = /^promiedos-(.+)$/.exec(m.id);
  if (provisorio) return provisorio[1];
  return copaDe(meta) ? String(m.id) : null;
}

// Un cruce sin día no tiene nada para mostrar; los cargados a mano no están en las fuentes.
export const tieneFicha = (m, meta) => Boolean(m?.date && (idPromiedos(m, meta) || ligaDe(meta)));

// meta: la de la liga o copa del partido. opciones.desdeDireccion: se abre por un link ?partido=….
export async function abrirFicha(m, meta, opciones) {
  try {
    const { mostrarFicha } = await import('../partidos/ficha.js');
    mostrarFicha(m, meta, opciones);
    contar('ficha');
  } catch (err) {
    console.warn('Ficha del partido:', err.message);
  }
}

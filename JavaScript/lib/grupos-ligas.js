// Ligas agrupadas para la página de Partidos (Argentina, Europa, Copas…). Sin DOM: se prueba
// con node --test.
//
// Arriba van los grupos (más la pestaña Godoy Cruz) y abajo las ligas del grupo elegido.
// Un grupo sin ligas publicadas no se muestra, así el visitante nunca ve una pestaña vacía.

import { TODAS } from './todas-ligas.js';

export const TOMBA = 'tomba';

// Grupos con sus ligas, en el orden de la configuración. `grupos`: [{ clave, nombre }];
// `ligas`: las ligas cargadas, cada una con `grupo` (la clave de su grupo). Una liga cuyo grupo
// no está en la lista va a un grupo "Otras" al final, para que no desaparezca por un error de
// tipeo en la configuración.
export function agruparLigas(grupos, ligas) {
  const lista = grupos.map((g) => ({ ...g, ligas: [] }));
  const porClave = new Map(lista.map((g) => [g.clave, g]));
  let otras = null;
  for (const liga of ligas) {
    let grupo = porClave.get(liga.grupo);
    if (!grupo) {
      otras ??= { clave: 'otras', nombre: 'Otras', ligas: [] };
      grupo = otras;
    }
    grupo.ligas.push(liga);
  }
  if (otras) lista.push(otras);
  return lista.filter((g) => g.ligas.length);
}

// Carga en dos tandas (página de Partidos): primero el grupo `primero` (Argentina), las copas (la
// pestaña del club suma sus partidos) y la liga o el
// grupo que nombre la dirección (#premier, #europa: así un link compartido abre lo que pide);
// el resto (Europa) se baja después de dibujar. Devuelve { inicial, resto } en el orden de `ligas`.
export function dividirCarga(ligas, hash, { primero = 'argentina' } = {}) {
  const pedida = String(hash ?? '').replace(/^#/, '');
  const ya = (l) => l.grupo === primero || Boolean(l.copa) || (pedida !== '' && (l.clave === pedida || l.grupo === pedida));
  return { inicial: ligas.filter(ya), resto: ligas.filter((l) => !ya(l)) };
}

// Junta ligas cargadas en tandas, en el orden de `orden` (CONFIG.ligas) y sin repetir.
export function unirLigas(orden, ...tandas) {
  const porClave = new Map(tandas.flat().map((l) => [l.clave, l]));
  return orden.map((l) => porClave.get(l.clave)).filter(Boolean);
}

// Qué abrir según la dirección (#tomba, #argentina, #primera…) y lo que se eligió antes.
// - '#todas' abre la pestaña con todas las ligas juntas.
// - '#tomba' abre la pestaña del club elegido.
// - Vacío o algo desconocido abre `porDefecto`.
// - '#<liga>' abre esa liga dentro de su grupo (así siguen andando los links #primera y #nacional).
// - '#<grupo>' abre el grupo en la liga que se miró por última vez, o en la primera.
// `porDefecto`: qué abrir si la dirección no dice nada ('todas', 'tomba' o una clave de liga).
// Devuelve { grupo, liga }: grupo es 'todas', 'tomba' o la clave del grupo; liga, la clave de la
// liga (null en Todas y en el club).
export function elegirVista(hash, grupos, { porDefecto = TOMBA, ultimaLiga = {} } = {}) {
  const pedida = String(hash ?? '').replace(/^#/, '');
  const enGrupo = (g, clave) => {
    const liga = g.ligas.find((l) => l.clave === clave) ?? g.ligas[0];
    return { grupo: g.clave, liga: liga.clave };
  };
  const buscar = (clave) => {
    if (!clave) return null;
    if (clave === TOMBA || clave === TODAS) return { grupo: clave, liga: null };
    const deLiga = grupos.find((g) => g.ligas.some((l) => l.clave === clave));
    if (deLiga) return enGrupo(deLiga, clave);
    const grupo = grupos.find((g) => g.clave === clave);
    if (grupo) return enGrupo(grupo, ultimaLiga[grupo.clave]);
    return null;
  };
  return buscar(pedida) ?? buscar(porDefecto) ?? (grupos[0] ? enGrupo(grupos[0]) : { grupo: TOMBA, liga: null });
}

// Lo que se escribe en la dirección para poder compartir el link: la liga si hay una, si no
// el grupo.
export const hashDeVista = ({ grupo, liga }) => `#${liga ?? grupo}`;

// Índice siguiente al moverse con las flechas del teclado en una fila de pestañas (da la vuelta).
export function moverIndice(actual, total, tecla) {
  if (!total) return -1;
  const paso = { ArrowRight: 1, ArrowLeft: -1 }[tecla];
  if (tecla === 'Home') return 0;
  if (tecla === 'End') return total - 1;
  if (!paso) return actual;
  return (actual + paso + total) % total;
}

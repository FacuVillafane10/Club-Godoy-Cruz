// Pedidos a la API del prode (netlify/lib/prode-api.mjs) y los grupos guardados en este navegador.
import { CONFIG } from '../home/config.js';

const BASE = new URL('api/prode/', CONFIG.siteRoot);
const CLAVE_GRUPOS = 'prode-grupos';
const CLAVE_ACTUAL = 'prode-actual';

// 429 sin mensaje de la API: lo corta el rate limit de Netlify (netlify/functions/prode.mjs).
export const DEMASIADOS_PEDIDOS = 'Demasiados pedidos seguidos. Esperá un minuto y probá de nuevo.';

export class ErrorApi extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

async function pedir(metodo, ruta, { cuerpo, clave } = {}) {
  let res;
  try {
    res = await fetch(new URL(ruta, BASE), {
      method: metodo,
      headers: {
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(clave ? { Authorization: `Bearer ${clave}` } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ErrorApi('Sin conexión. Probá de nuevo en un rato.', 0);
  }
  const datos = await res.json().catch(() => null);
  if (!res.ok) {
    const generico = res.status === 429 ? DEMASIADOS_PEDIDOS : `Algo falló (HTTP ${res.status}).`;
    throw new ErrorApi(typeof datos?.error === 'string' ? datos.error : generico, res.status);
  }
  return datos;
}

export const crearGrupo = (nombre, apodo) => pedir('POST', 'grupos', { cuerpo: { nombre, apodo } });
export const verGrupo = (id, clave) => pedir('GET', `grupos/${id}`, { clave });
export const unirse = (id, apodo) => pedir('POST', `grupos/${id}/unirse`, { cuerpo: { apodo } });
export const recuperar = (id, clave) => pedir('POST', `grupos/${id}/recuperar`, { cuerpo: { clave } });
export const salirDelGrupo = (id, clave) => pedir('POST', `grupos/${id}/salir`, { clave });
export const borrarGrupo = (id, clave) => pedir('DELETE', `grupos/${id}`, { clave });
export const guardarPronosticos = (id, clave, pronosticos) => pedir('PUT', `grupos/${id}/pronosticos`, { cuerpo: pronosticos, clave });

// Grupos de este navegador: [{ id, nombre, jugador: { id, apodo }, clave }].
export function gruposGuardados() {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_GRUPOS));
    return Array.isArray(lista) ? lista.filter((g) => g?.id && g?.clave) : [];
  } catch {
    return [];
  }
}

export function guardarGrupo({ grupo, jugador, clave }) {
  const lista = gruposGuardados().filter((g) => g.id !== grupo.id);
  lista.unshift({ id: grupo.id, nombre: grupo.nombre, jugador, clave });
  try {
    localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(lista));
    localStorage.setItem(CLAVE_ACTUAL, grupo.id);
  } catch {
    // sin localStorage: el grupo sirve mientras la página siga abierta
  }
  return lista[0];
}

export function olvidarGrupo(id) {
  try {
    localStorage.removeItem(claveCopia(id));
    localStorage.setItem(CLAVE_GRUPOS, JSON.stringify(gruposGuardados().filter((g) => g.id !== id)));
    if (localStorage.getItem(CLAVE_ACTUAL) === id) localStorage.removeItem(CLAVE_ACTUAL);
  } catch {
    // nada que borrar
  }
}

// Lo último que respondió el servidor sobre cada grupo, para mostrarlo al entrar sin esperarlo.
const claveCopia = (id) => `prode-copia-${id}`;
const VERSION_COPIA = 1; // subir si cambia la respuesta de verGrupo

export function guardarCopia(id, datos) {
  try {
    localStorage.setItem(claveCopia(id), JSON.stringify({ v: VERSION_COPIA, datos }));
  } catch {
    // sin localStorage o sin espacio: la próxima vez se espera al servidor
  }
}

// La copia del grupo, o null si no hay o es de otro jugador (salió y volvió a entrar con otro apodo).
export function copiaDe({ id, jugador }) {
  try {
    const copia = JSON.parse(localStorage.getItem(claveCopia(id)));
    return copia?.v === VERSION_COPIA && copia.datos?.yo?.id === jugador?.id ? copia.datos : null;
  } catch {
    return null;
  }
}

export function grupoActual() {
  const lista = gruposGuardados();
  let id = null;
  try {
    id = localStorage.getItem(CLAVE_ACTUAL);
  } catch {
    // sin localStorage
  }
  return lista.find((g) => g.id === id) ?? lista[0] ?? null;
}

export function marcarActual(id) {
  try {
    localStorage.setItem(CLAVE_ACTUAL, id);
  } catch {
    // sin localStorage
  }
}

export const linkDeGrupo = (id) => {
  const u = new URL('html/prode.html', CONFIG.siteRoot);
  u.searchParams.set('g', id);
  return u.href;
};

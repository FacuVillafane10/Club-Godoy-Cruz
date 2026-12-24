// Avisos al celular (html/avisos.html): suscripción de este navegador. El servidor está en
// netlify/lib/avisos.mjs. Lo elegido queda en localStorage "avisos": { partido, prode, firma, endpoint }.
import { CONFIG } from '../home/config.js';
import { ErrorApi, gruposGuardados } from '../prode/api.js';
import { clubActual } from './club.js';

const API = new URL('api/avisos', CONFIG.siteRoot).href;
const CLAVE = 'avisos';

export function elegidos() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE));
    return g?.endpoint ? g : null;
  } catch {
    return null;
  }
}
const recordar = (datos) => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* modo privado */ } };
const olvidar = () => { try { localStorage.removeItem(CLAVE); } catch { /* nada que borrar */ } };

const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// 'si', 'instalar' (iPhone: solo con el sitio en la pantalla de inicio), 'bloqueados' o 'no'.
export function soporte() {
  if (esIOS() && !instalada()) return 'instalar';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'no';
  return Notification.permission === 'denied' ? 'bloqueados' : 'si';
}

async function pedir(metodo, ruta = '', cuerpo) {
  let res;
  try {
    res = await fetch(API + ruta, {
      method: metodo, cache: 'no-store',
      ...(cuerpo ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : {}),
    });
  } catch {
    throw new ErrorApi('Sin conexión. Probá de nuevo en un rato.', 0);
  }
  const datos = await res.json().catch(() => null);
  if (!res.ok) throw new ErrorApi(datos?.error ?? (res.status === 429 ? 'Demasiados pedidos seguidos. Esperá un minuto.' : `Algo falló (HTTP ${res.status}).`), res.status);
  return datos;
}

export const pedirClave = async () => (await pedir('GET')).publica;

// Lo que tiene que saber el servidor. La firma dice si cambió desde la última vez.
export function pedidoDe({ partido, prode }, club, grupos) {
  return { club: partido ? club?.id ?? null : null, grupos: prode ? grupos.map(({ id, clave }) => ({ id, clave })) : [] };
}
export const firmaDe = (endpoint, { club, grupos }) => JSON.stringify([endpoint, club, grupos.map((g) => g.id).sort()]);

async function mandar(sub, opciones) {
  const pedido = pedidoDe(opciones, clubActual(), gruposGuardados());
  await pedir('PUT', '', { ...pedido, sub: sub.toJSON(), anterior: elegidos()?.endpoint ?? null });
  recordar({ partido: opciones.partido, prode: opciones.prode, endpoint: sub.endpoint, firma: firmaDe(sub.endpoint, pedido) });
}

const enBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const iguales = (buffer, bytes) => {
  const a = new Uint8Array(buffer ?? 0);
  return a.length === bytes.length && a.every((x, i) => x === bytes[i]);
};

// Se llama directo desde el toque del botón: el iPhone exige que el permiso se pida ahí. Por eso la clave
// se pide antes, al abrir la página.
export async function activar(opciones, publica) {
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new ErrorApi(permiso === 'denied' ? 'Bloqueaste los avisos de este sitio.' : 'Sin tu permiso no te podemos avisar.', 0);
  const { pushManager } = await navigator.serviceWorker.ready;
  const clave = enBytes(publica);
  let sub = await pushManager.getSubscription();
  // Suscripto con otra clave: no serviría.
  if (sub && sub.options?.applicationServerKey && !iguales(sub.options.applicationServerKey, clave)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
  await mandar(sub, opciones);
}

export async function desactivar() {
  const { pushManager } = await navigator.serviceWorker.ready;
  const sub = await pushManager.getSubscription();
  const endpoint = sub?.endpoint ?? elegidos()?.endpoint;
  if (endpoint) await pedir('DELETE', '', { endpoint });
  await sub?.unsubscribe();
  olvidar();
}

export const probar = () => pedir('POST', '/prueba', { endpoint: elegidos()?.endpoint });

// En cada visita: si cambió el club, se sumó a un grupo o el navegador renovó la dirección de envío, el
// servidor se entera. Si no cambió nada, no pide nada. La llama registrar-sw.js.
export async function sincronizar() {
  const guardado = elegidos();
  if (!guardado || !('serviceWorker' in navigator)) return;
  const { pushManager } = await navigator.serviceWorker.ready;
  const sub = await pushManager?.getSubscription();
  if (!sub) {
    olvidar(); // sacó el permiso desde el navegador
    return;
  }
  const pedido = pedidoDe(guardado, clubActual(), gruposGuardados());
  if (firmaDe(sub.endpoint, pedido) === guardado.firma) return;
  // Ya no queda nada para avisar (sin club y sin grupos): se da de baja en el servidor, pero lo elegido
  // queda, así vuelve solo cuando elija un club o entre a un grupo.
  if (!pedido.club && !pedido.grupos.length) {
    await pedir('DELETE', '', { endpoint: sub.endpoint });
    recordar({ ...guardado, endpoint: sub.endpoint, firma: firmaDe(sub.endpoint, pedido) });
    return;
  }
  await mandar(sub, guardado);
}

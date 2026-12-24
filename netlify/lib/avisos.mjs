// Avisos al celular (Web Push), sin dependencias: las funciones de netlify/functions/ le pasan los stores de
// Netlify Blobs y el envío (web-push); los tests, unos en memoria (scripts/test/avisos.test.mjs).
//
//   GET    /api/avisos          { publica }   clave pública para suscribirse
//   PUT    /api/avisos          { sub, club, grupos: [{ id, clave }], anterior }   crea o cambia
//   DELETE /api/avisos          { endpoint }
//   POST   /api/avisos/prueba   { endpoint }  manda uno de prueba
//
// No hay usuarios: quien tiene la dirección de envío (endpoint), que es secreta, maneja esa suscripción.
// Store "avisos":
//   vapid          { publica, privada }  claves de envío. Se generan solas la primera vez. Si se borran,
//                  todas las suscripciones dejan de andar.
//   subs/<hash>    { sub, club, grupos: [{ id, jugador }], creada, enviados: { [aviso]: iso }, prueba }
//   limites/<día>/<hash>   suscripciones nuevas de ese día desde una IP (la IP no se guarda)
import { ID_GRUPO, golesValidos } from '../../JavaScript/lib/prode.js';
import { error, json, jugadorConClave, leerCuerpo, leerGrupo, reservarCupo, sha256 } from './prode-api.mjs';

const MINUTO = 60 * 1000;
const DIA = 24 * 60 * MINUTO;
// La función corre cada 15 minutos: se avisa entre 60 y 75 minutos antes del partido, y entre 3 h y 3 h 15
// antes del primer cierre del prode. Si una corrida falla, la siguiente llega igual a tiempo.
const ANTES_PARTIDO = 75 * MINUTO;
const ANTES_PRODE = 195 * MINUTO;
const MAX_NUEVAS_POR_DIA = 20;
const MAX_GRUPOS = 20;
const A_LA_VEZ = 20;
// Netlify corta la función a los 30 s: lo que no entró sale en la corrida siguiente.
const PRESUPUESTO = 20 * 1000;

const ID_CLUB = /^[a-z0-9-]{2,60}$/;
const BASE64URL = /^[A-Za-z0-9_-]+=*$/;
// Solo los servicios de los navegadores: sin esto, cualquiera haría que el servidor le pegue a otra dirección.
const SERVICIOS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function suscripcionValida(sub) {
  const { endpoint, keys } = sub ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || !SERVICIOS.some((re) => re.test(url.hostname))) return null;
  const clave = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max && BASE64URL.test(v);
  if (!clave(keys?.p256dh, 80, 100) || !clave(keys?.auth, 16, 40)) return null;
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

const claveSub = async (endpoint) => `subs/${await sha256(endpoint)}`;

export async function clavesVapid(s, generar) {
  const guardadas = await s.get('vapid', { type: 'json' });
  if (guardadas) return guardadas;
  const { modified } = await s.setJSON('vapid', generar(), { onlyIfNew: true });
  if (!modified) console.log('Las claves ya las generó otro pedido.');
  return s.get('vapid', { type: 'json' });
}

// Cambia un registro sin pisar a otro proceso: relee y prueba de nuevo si alguien lo tocó. `cambiar` devuelve
// el registro nuevo o null para no hacer nada. true si escribió.
async function cambiarRegistro(s, clave, cambiar) {
  for (let intento = 0; intento < 5; intento += 1) {
    const r = await s.getWithMetadata(clave, { type: 'json' });
    const nuevo = cambiar(r?.data ?? null);
    if (!nuevo) return false;
    const { modified } = await s.setJSON(clave, nuevo, r ? { onlyIfMatch: r.etag } : { onlyIfNew: true });
    if (modified) return true;
  }
  throw new Error('No se pudo guardar la suscripción (mucha concurrencia).');
}

// `enviar(sub, mensaje, { claves, ttl })`: rechaza con statusCode si el servicio contesta un error.
export function crearApiAvisos({ store, storeProde, generar, enviar, ahora = Date.now, ip = () => null }) {
  async function guardar(req, s) {
    const cuerpo = await leerCuerpo(req);
    const sub = suscripcionValida(cuerpo?.sub);
    if (!sub) return error(400, 'Este navegador no dio una suscripción válida.');
    const club = typeof cuerpo.club === 'string' && ID_CLUB.test(cuerpo.club) ? cuerpo.club : null;
    // La clave de cada grupo prueba que es suyo; se guarda solo qué jugador es.
    const pedidos = (Array.isArray(cuerpo.grupos) ? cuerpo.grupos : []).slice(0, MAX_GRUPOS).filter((g) => ID_GRUPO.test(g?.id ?? '') && typeof g.clave === 'string');
    const grupos = (await Promise.all(pedidos.map(async ({ id, clave }) => {
      const { grupo } = await leerGrupo(storeProde(), id);
      const yo = grupo && await jugadorConClave(grupo, clave);
      return yo ? { id, jugador: yo.id } : null;
    }))).filter(Boolean);
    if (!club && !grupos.length) return error(400, 'Elegí al menos un aviso.');

    const clave = await claveSub(sub.endpoint);
    if (!await s.get(clave, { type: 'json' })) {
      const cupo = await reservarCupo(s, ip(req), ahora(), { maximo: MAX_NUEVAS_POR_DIA, campo: 'avisos' });
      if (cupo === false) return error(429, 'Hoy ya se activaron muchos avisos desde esta conexión. Probá mañana.');
      if (cupo === null) return error(503, 'No se pudo activar. Probá de nuevo.');
    }
    await cambiarRegistro(s, clave, (viejo) => ({ creada: new Date(ahora()).toISOString(), enviados: {}, ...viejo, sub, club, grupos }));
    // El navegador puede cambiar la dirección de envío: la vieja se borra para no avisar dos veces.
    if (typeof cuerpo.anterior === 'string' && cuerpo.anterior !== sub.endpoint) await s.delete(await claveSub(cuerpo.anterior));
    return json(200, { club, grupos: grupos.map((g) => g.id) });
  }

  async function borrar(req, s) {
    const { endpoint } = await leerCuerpo(req) ?? {};
    if (typeof endpoint !== 'string') return error(400, 'Falta la suscripción.');
    await s.delete(await claveSub(endpoint));
    return json(200, { ok: true });
  }

  async function probar(req, s) {
    const { endpoint } = await leerCuerpo(req) ?? {};
    const clave = typeof endpoint === 'string' ? await claveSub(endpoint) : null;
    const registro = clave && await s.get(clave, { type: 'json' });
    if (!registro) return error(404, 'Los avisos no están activados en este navegador.');
    const t = ahora();
    const reservado = await cambiarRegistro(s, clave, (r) => (!r || t - Date.parse(r.prueba ?? 0) < MINUTO ? null : { ...r, prueba: new Date(t).toISOString() }));
    if (!reservado) return error(429, 'Esperá un minuto para pedir otra prueba.');
    try {
      await enviar(registro.sub, { titulo: 'Los avisos funcionan', texto: 'Así te van a llegar. Tocá para ver los partidos.', tag: 'prueba', url: 'html/partidos.html' }, { claves: await clavesVapid(s, generar), ttl: 300 });
    } catch (e) {
      if (vencida(e)) {
        await s.delete(clave);
        return error(410, 'La suscripción venció. Activá los avisos de nuevo.');
      }
      console.error('Aviso de prueba:', e.statusCode ?? '', e.message);
      return error(502, 'El servicio de avisos del navegador no respondió. Probá en un rato.');
    }
    return json(200, { ok: true });
  }

  return async (req) => {
    const ruta = new URL(req.url).pathname.replace(/^\/api\/avisos\/?/, '');
    try {
      const s = store();
      switch (`${req.method} ${ruta}`) {
        case 'GET ': return json(200, { publica: (await clavesVapid(s, generar)).publica });
        case 'PUT ': return await guardar(req, s);
        case 'DELETE ': return await borrar(req, s);
        case 'POST prueba': return await probar(req, s);
        default: return error(404, 'No existe.');
      }
    } catch (e) {
      console.error(e);
      return error(500, 'Algo falló. Probá de nuevo en un rato.');
    }
  };
}

// 404 y 410: el navegador dio de baja la suscripción.
const vencida = (e) => e?.statusCode === 404 || e?.statusCode === 410;

// ---------------------------------------------------------------------------
// Qué avisar
// ---------------------------------------------------------------------------

const zona = { timeZone: 'America/Argentina/Mendoza' };
const horaFmt = new Intl.DateTimeFormat('es-AR', { ...zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaFmt = new Intl.DateTimeFormat('en-CA', zona);
const aLas = (t) => { const h = horaFmt.format(t); return `${h.startsWith('01:') ? 'a la' : 'a las'} ${h}`; };

// agenda: data/agenda.json → [{ id, inicio, local, visitante, torneo, prode }] con los que todavía no empezaron.
export function porJugar(agenda, t) {
  return (agenda?.partidos ?? [])
    .map(([id, fecha, local, visitante, torneo, prode]) => ({ id, inicio: Date.parse(fecha), local, visitante, torneo, prode: Boolean(prode) }))
    .filter((p) => p.inicio > t);
}

// "Juega Godoy Cruz a las 19:30". null si no juega en la próxima hora.
export function avisoPartido(partidos, equipos, club, t) {
  const p = partidos.find((x) => (x.local === club || x.visitante === club) && x.inicio - t <= ANTES_PARTIDO);
  return p ? {
    clave: `partido-${p.id}`,
    vence: p.inicio,
    mensaje: {
      titulo: `Juega ${equipos[club]} ${aLas(p.inicio)}`,
      texto: `${equipos[p.local]} - ${equipos[p.visitante]} · ${p.torneo}`,
      tag: `partido-${p.id}`,
      url: 'html/partidos.html',
    },
  } : null;
}

// Uno por día, antes del primer partido del día sin pronóstico. grupos: [{ id, nombre, pronosticos }].
export function avisoProde(partidos, grupos, t) {
  const delProde = partidos.filter((p) => p.prode);
  const falta = (g, p) => golesValidos(g.pronosticos?.[p.id]?.l) === null || golesValidos(g.pronosticos?.[p.id]?.v) === null;
  const primero = delProde.find((p) => p.inicio - t <= ANTES_PRODE && grupos.some((g) => falta(g, p)));
  if (!primero) return null;
  const dia = diaFmt.format(primero.inicio);
  const delDia = delProde.filter((p) => diaFmt.format(p.inicio) === dia);
  const conFaltas = grupos.map((g) => ({ g, n: delDia.filter((p) => falta(g, p)).length })).filter((x) => x.n);
  const [{ g, n }] = conFaltas;
  return {
    clave: `prode-${dia}`,
    vence: primero.inicio,
    mensaje: {
      titulo: `El prode cierra ${aLas(primero.inicio)}`,
      texto: conFaltas.length > 1 ? `Te faltan pronósticos de hoy en ${conFaltas.length} grupos.` : `Te ${n === 1 ? 'falta 1 pronóstico' : `faltan ${n} pronósticos`} de hoy en ${g.nombre}.`,
      tag: `prode-${dia}`,
      url: `html/prode.html?g=${g.id}`,
    },
  };
}

// Manda lo que toca ahora. Si no hay ningún partido cerca no lee ninguna suscripción. Lee todas las que hay
// cuando sí: con miles conviene separarlas por club.
export async function enviarAvisos({ store: s, storeProde, agenda, generar, enviar, ahora = Date.now }) {
  const inicio = ahora();
  const partidos = porJugar(agenda, inicio).sort((a, b) => a.inicio - b.inicio);
  const cuenta = { enviados: 0, vencidas: 0, errores: 0, pendientes: 0 };
  const cerca = partidos.some((p) => p.inicio - inicio <= (p.prode ? ANTES_PRODE : ANTES_PARTIDO));
  if (!cerca) return cuenta;

  const claves = await clavesVapid(s, generar);
  const cola = (await s.list({ prefix: 'subs/' })).blobs.map((b) => b.key);
  const leidos = new Map(); // cada grupo se lee una vez por corrida
  const grupoDe = (id) => {
    if (!leidos.has(id)) leidos.set(id, leerGrupo(storeProde, id).then((r) => r.grupo));
    return leidos.get(id);
  };

  async function avisosDe(r) {
    const lista = [];
    if (r.club && agenda.equipos[r.club]) lista.push(avisoPartido(partidos, agenda.equipos, r.club, inicio));
    if (r.grupos?.length && partidos.some((p) => p.prode && p.inicio - inicio <= ANTES_PRODE)) {
      const suyos = await Promise.all(r.grupos.map(async ({ id, jugador }) => {
        const grupo = await grupoDe(id);
        // Salió del grupo, o el grupo se borró.
        if (!grupo?.miembros.some((m) => m.id === jugador)) return null;
        return { id, nombre: grupo.nombre, pronosticos: await storeProde.get(`pron/${id}/${jugador}`, { type: 'json' }) };
      }));
      lista.push(avisoProde(partidos, suyos.filter(Boolean), inicio));
    }
    return lista.filter((a) => a && !r.enviados?.[a.clave]);
  }

  async function atender(clave) {
    const registro = await s.get(clave, { type: 'json' });
    if (!registro) return;
    for (const aviso of await avisosDe(registro)) {
      // Se anota antes de mandar: dos corridas a la vez no avisan dos veces.
      const reservado = await cambiarRegistro(s, clave, (r) => {
        if (!r || r.enviados?.[aviso.clave]) return null;
        const recientes = Object.entries(r.enviados ?? {}).filter(([, iso]) => inicio - Date.parse(iso) < 7 * DIA);
        return { ...r, enviados: { ...Object.fromEntries(recientes), [aviso.clave]: new Date(inicio).toISOString() } };
      });
      if (!reservado) continue;
      try {
        await enviar(registro.sub, aviso.mensaje, { claves, ttl: Math.max(60, Math.round((aviso.vence - ahora()) / 1000)) });
        cuenta.enviados += 1;
      } catch (e) {
        if (vencida(e)) {
          await s.delete(clave);
          cuenta.vencidas += 1;
          return;
        }
        cuenta.errores += 1;
        console.error('Aviso:', e.statusCode ?? '', e.message);
        // Se borra la anotación para volver a probar en la próxima corrida.
        await cambiarRegistro(s, clave, (r) => {
          if (!r) return null;
          const { [aviso.clave]: _, ...enviados } = r.enviados ?? {};
          return { ...r, enviados };
        });
      }
    }
  }

  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
    while (cola.length && ahora() - inicio < PRESUPUESTO) {
      const clave = cola.shift();
      try {
        await atender(clave);
      } catch (e) {
        cuenta.errores += 1;
        console.error('Suscripción:', e.message);
      }
    }
  }));
  cuenta.pendientes = cola.length;
  return cuenta;
}

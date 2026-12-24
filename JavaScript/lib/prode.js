// Reglas del prode (html/prode.html): puntaje, bloqueo, tabla y validaciones.
// Sin DOM ni red: lo usan la página, la función de Netlify (netlify/functions/prode.mjs) y los
// tests (scripts/test/prode.test.mjs), para que el navegador y el servidor cuenten igual.

export const PUNTOS_EXACTO = 3;
export const PUNTOS_ACIERTO = 1;
export const MAX_GOLES = 20;
export const MAX_MIEMBROS = 30;
export const APODO_MIN = 2;
export const APODO_MAX = 20;
export const NOMBRE_MAX = 40;
// Grupos que se pueden crear por día (de Argentina) desde una misma IP.
export const MAX_GRUPOS_POR_DIA = 5;

// Estados en los que todavía se puede pronosticar (si no llegó la hora). Un postergado vuelve a
// 'programado' cuando ESPN le pone fecha nueva.
const ABIERTOS = new Set(['programado', 'postergado']);

// El partido ya no admite pronósticos: empezó (por hora o por estado). Un partido con la hora a
// confirmar (00:00) se cierra a las 00:00 de ese día: mejor temprano que después del inicio.
// Bloqueado = visible: desde ahí los pronósticos de todos se muestran en el grupo.
export function bloqueado(partido, ahora = Date.now()) {
  if (!partido) return true;
  if (!ABIERTOS.has(partido.status)) return true;
  const inicio = Date.parse(partido.date);
  if (Number.isNaN(inicio)) return true;
  return ahora >= inicio;
}

// Cerrado para siempre: el servidor registra la primera vez que ve un partido bloqueado
// (`cierres`: { [matchId]: iso }) y desde ahí no se reabre aunque ESPN lo reprograme.
export function cerrado(partido, ahora = Date.now(), cierres = {}) {
  return Boolean(partido && cierres?.[partido.id]) || bloqueado(partido, ahora);
}

const signo = (a, b) => Math.sign(a - b);

// Puntos de un pronóstico { l, v } contra el resultado { home, away }. null si no hay pronóstico
// o el partido no terminó (no suma ni resta).
export function puntos(pron, resultado) {
  if (!pron || !resultado) return null;
  if (pron.l === resultado.home && pron.v === resultado.away) return PUNTOS_EXACTO;
  return signo(pron.l, pron.v) === signo(resultado.home, resultado.away) ? PUNTOS_ACIERTO : 0;
}

// Resultado final de un partido de fixtures.json, o null si no terminó.
export function resultadoFinal(partido) {
  if (partido?.status !== 'finalizado') return null;
  const { home, away } = partido.score ?? {};
  return Number.isInteger(home) && Number.isInteger(away) ? { home, away } : null;
}

// Tabla del grupo. `pronosticos`: { [jugadorId]: { [matchId]: { l, v } } }.
// `resultados`: { [matchId]: { home, away } } (solo terminados).
// Orden: puntos, exactos, aciertos (sin contar exactos), y el apodo para que no baile.
export function armarTabla(miembros, pronosticos, resultados) {
  const filas = miembros.map((m) => {
    const fila = { id: m.id, apodo: m.apodo, pts: 0, exactos: 0, aciertos: 0, jugados: 0 };
    for (const [matchId, pron] of Object.entries(pronosticos[m.id] ?? {})) {
      const p = puntos(pron, resultados[matchId]);
      if (p === null) continue;
      fila.jugados += 1;
      fila.pts += p;
      if (p === PUNTOS_EXACTO) fila.exactos += 1;
      else if (p === PUNTOS_ACIERTO) fila.aciertos += 1;
    }
    return fila;
  });
  filas.sort((a, b) => b.pts - a.pts || b.exactos - a.exactos || b.aciertos - a.aciertos
    || a.apodo.localeCompare(b.apodo, 'es'));
  // Posición compartida en empate total (mismos puntos, exactos y aciertos).
  filas.forEach((f, i) => {
    const prev = filas[i - 1];
    f.pos = prev && prev.pts === f.pts && prev.exactos === f.exactos && prev.aciertos === f.aciertos
      ? prev.pos : i + 1;
  });
  return filas;
}

// Pronósticos de partidos ya cerrados, que se pueden mostrar a todo el grupo:
// { [matchId]: { [jugadorId]: { l, v } } }. `cierres`: los cierres registrados (ver `cerrado`),
// también los de partidos que ya no están en el fixture.
export function pronosticosVisibles(pronosticos, partidos, ahora = Date.now(), cierres = {}) {
  const cerrados = new Set([
    ...partidos.filter((p) => bloqueado(p, ahora)).map((p) => p.id),
    ...Object.keys(cierres ?? {}),
  ]);
  const out = {};
  for (const [jugador, suyos] of Object.entries(pronosticos)) {
    for (const [matchId, pron] of Object.entries(suyos ?? {})) {
      if (!cerrados.has(matchId)) continue;
      (out[matchId] ??= {})[jugador] = { l: pron.l, v: pron.v };
    }
  }
  return out;
}

// --- Por fecha. `visibles` y `resultados` son los de la respuesta del servidor; `rondas`, las de
// agruparPorRonda (partidos-dia.js) en orden.

// { [matchId]: { [jugadorId]: pron } } → { [jugadorId]: { [matchId]: pron } }, lo que pide armarTabla.
function porJugador(visibles) {
  const out = {};
  for (const [matchId, prons] of Object.entries(visibles ?? {})) {
    for (const [id, pron] of Object.entries(prons)) (out[id] ??= {})[matchId] = pron;
  }
  return out;
}

// Una fecha: su tabla, cuántos partidos terminaron y quién va primero (varios si empatan en puntos,
// exactos y aciertos; nadie si no sumó ninguno). Un partido postergado la deja sin terminar.
export function resumenFecha(miembros, visibles, partidos, resultados) {
  const suyos = Object.fromEntries(partidos.filter((p) => resultados?.[p.id]).map((p) => [p.id, resultados[p.id]]));
  const tabla = armarTabla(miembros, porJugador(visibles), suyos);
  const jugados = Object.keys(suyos).length;
  return {
    tabla,
    jugados,
    faltan: partidos.length - jugados,
    primeros: tabla.filter((f) => f.pos === 1 && f.pts > 0),
  };
}

// Posición de cada uno en la tabla general después de cada fecha con resultados:
// [{ ronda, posiciones: { [jugadorId]: pos } }]. Arranca con los puntos de torneos anteriores (partidos
// que ya no están en el fixture), así la última coincide con la tabla del grupo.
export function evolucion(miembros, visibles, rondas, resultados) {
  const prons = porJugador(visibles);
  const deEstas = new Set(rondas.flatMap((r) => r.partidos.map((p) => p.id)));
  const acumulado = Object.fromEntries(Object.entries(resultados ?? {}).filter(([id]) => !deEstas.has(id)));
  const out = [];
  for (const { ronda, partidos } of rondas) {
    const terminados = partidos.filter((p) => resultados?.[p.id]);
    if (!terminados.length) continue;
    for (const p of terminados) acumulado[p.id] = resultados[p.id];
    out.push({ ronda, posiciones: Object.fromEntries(armarTabla(miembros, prons, acumulado).map((f) => [f.id, f.pos])) });
  }
  return out;
}

// Lo que falta pronosticar en la fecha del próximo partido abierto (no en la primera con abiertos: un
// postergado de una fecha vieja taparía la que viene): { ronda, faltan, cierra } (cierra: el partido
// sin pronóstico que empieza antes), o null si no hay partidos abiertos.
export function pendientes(rondas, mios, ahora = Date.now(), cierres = {}) {
  const inicio = (p) => Date.parse(p.date);
  const abiertas = rondas
    .map(({ ronda, partidos }) => ({ ronda, abiertos: partidos.filter((p) => !cerrado(p, ahora, cierres)).sort((a, b) => inicio(a) - inicio(b)) }))
    .filter((r) => r.abiertos.length)
    .sort((a, b) => inicio(a.abiertos[0]) - inicio(b.abiertos[0]));
  if (!abiertas.length) return null;
  const { ronda, abiertos } = abiertas[0];
  const sin = abiertos.filter((p) => !mios?.[p.id]);
  return { ronda, faltan: sin.length, cierra: sin[0] ?? null };
}

const pts = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
const partidosTexto = (n) => `${n} ${n === 1 ? 'partido' : 'partidos'}`;
const lista = (nombres) => (nombres.length < 2 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`);

// "Ganó la fecha: Ana, con 7 puntos." / "Va ganando la fecha: … Falta 1 partido."
export function textoFecha({ primeros, jugados, faltan }) {
  if (!jugados) return null;
  const quedan = faltan ? ` ${faltan === 1 ? 'Falta' : 'Faltan'} ${partidosTexto(faltan)}.` : '';
  if (!primeros.length) return faltan ? `Nadie sumó todavía.${quedan}` : 'Nadie sumó en esta fecha.';
  const varios = primeros.length > 1;
  const verbo = faltan ? (varios ? 'Van ganando' : 'Va ganando') : (varios ? 'Ganaron' : 'Ganó');
  return `${verbo} la fecha: ${lista(primeros.map((f) => f.apodo))}, con ${pts(primeros[0].pts)}.${quedan}`;
}

// Resumen para mandar al grupo de WhatsApp (los *asteriscos* son la negrita de WhatsApp).
export function textoResumen({ nombre, tabla, ronda, fecha }) {
  const linea = fecha && textoFecha(fecha);
  return [
    `*Prode ${nombre}*`,
    linea ? `${ronda}: ${linea}` : null,
    '',
    '*Tabla*',
    ...tabla.map((f) => `${f.pos}. ${f.apodo}: ${pts(f.pts)}`),
  ].filter((l) => l !== null).join('\n');
}

// Validaciones. Devuelven el valor limpio o null.
export function golesValidos(n) {
  return Number.isInteger(n) && n >= 0 && n <= MAX_GOLES ? n : null;
}

const espacios = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();

export function limpiarApodo(s) {
  const a = espacios(s);
  return a.length >= APODO_MIN && a.length <= APODO_MAX ? a : null;
}

export function limpiarNombre(s) {
  const a = espacios(s);
  return a.length >= 1 && a.length <= NOMBRE_MAX ? a : null;
}

// Mismo apodo sin importar mayúsculas ni tildes ("Facu" = "facú").
export const claveApodo = (s) => espacios(s).toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');

// Id de grupo a partir de lo que pega el usuario: el link entero o solo el código.
export const ID_GRUPO = /^[a-z0-9]{8}$/;
export function idDeGrupo(texto) {
  const t = String(texto ?? '').trim();
  try {
    const g = new URL(t).searchParams.get('g');
    if (g && ID_GRUPO.test(g)) return g;
  } catch {
    // no es un link: puede ser el código solo
  }
  const solo = t.toLowerCase();
  return ID_GRUPO.test(solo) ? solo : null;
}

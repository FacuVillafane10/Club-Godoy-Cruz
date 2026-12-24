// Cálculos del simulador (html/simulador.html): cómo quedan las tablas con los resultados elegidos y
// qué necesita un club para entrar o salvarse. Sin DOM: los prueba scripts/test/simulador.test.mjs.
//
// Un resultado elegido es 'L' (gana el local), 'E' o 'V'. Suma como 1-0, 0-0 o 0-1: la diferencia de
// gol de los partidos simulados es solo orientativa.

// Partidos de cada equipo en el torneo en curso y en todo el año (tabla anual y promedios); los
// playoffs no suman. En Primera, formato 2027: con unos rivales se juega en el Apertura y con los
// otros en el Clausura, 15 y 15. Revisar cada temporada.
export const FECHAS = { primera: { torneo: 15, anio: 30 }, nacional: { torneo: 36, anio: 36 } };

// Desde cuántos partidos jugados se estima el corte: antes, el ritmo no dice nada.
const MIN_PARA_ESTIMAR = 5;

const PENDIENTE = new Set(['programado', 'postergado']);

// Cada cruce se juega una vez por torneo con esa localía. No se usa el id del partido: cambia cuando
// ESPN publica el fixture que hoy viene de Promiedos.
export const claveDe = (m) => `${m.home.id}|${m.away.id}`;

// Partidos de la fase regular que faltan (los de playoffs no tienen número de fecha).
export const partidosPendientes = (matches) => (matches ?? []).filter((m) => m.matchday && PENDIENTE.has(m.status));

// Resultados guardados que todavía sirven: los de partidos que siguen pendientes.
export function elegidosVigentes(elegidos, pendientes) {
  const claves = new Set(pendientes.map(claveDe));
  return Object.fromEntries(Object.entries(elegidos ?? {}).filter(([k, v]) => claves.has(k) && 'LEV'.includes(v) && v.length === 1));
}

const esDescenso = (z) => z.type === 'descenso';
const ultimo = (t) => t?.rows.at(-1);

// El último puede ser el mismo en las dos tablas: baja por promedios y el otro descenso pasa al
// anteúltimo de la anual (Estatuto AFA, art. 93; igual que marcarDescensos en
// scripts/providers/promiedos.mjs).
function mismoUltimo(tablas) {
  const [a, p] = ['tabla-anual', 'promedios'].map((id) => tablas.find((t) => t.id === id));
  const [ua, up] = [ultimo(a), ultimo(p)];
  return Boolean(ua?.played && up?.played && ua.team.id === up.team.id && p.zones?.some(esDescenso));
}
// Cuántos bajan por la anual sin contar ese lugar corrido.
function cupoAnual(tablas) {
  const zona = tablas.find((t) => t.id === 'tabla-anual')?.zones?.find(esDescenso);
  if (!zona) return 0;
  const ancho = zona.to - zona.from + 1;
  return ancho > 1 && mismoUltimo(tablas) ? ancho - 1 : ancho;
}

function ajustarDescensos(tablas, originales) {
  const anual = tablas.find((t) => t.id === 'tabla-anual');
  const zona = anual?.zones.find(esDescenso);
  if (zona) zona.from = anual.rows.length - cupoAnual(originales) + 1 - (mismoUltimo(tablas) ? 1 : 0);
}

// Tablas con los resultados elegidos sumados. Sin ninguno devuelve las mismas, en su orden oficial.
export function simular(tables, pendientes, elegidos) {
  const jugados = pendientes.filter((m) => elegidos[claveDe(m)]);
  if (!jugados.length) return tables;
  const suma = new Map(); // equipo → { played, won, drawn, lost, goalsFor, goalsAgainst, points }
  const anotar = (id, gf, gc) => {
    const s = suma.get(id) ?? { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
    s.played += 1;
    s.goalsFor += gf;
    s.goalsAgainst += gc;
    if (gf > gc) { s.won += 1; s.points += 3; } else if (gf === gc) { s.drawn += 1; s.points += 1; } else s.lost += 1;
    suma.set(id, s);
  };
  for (const m of jugados) {
    const r = elegidos[claveDe(m)];
    const [gl, gv] = r === 'L' ? [1, 0] : r === 'V' ? [0, 1] : [0, 0];
    anotar(m.home.id, gl, gv);
    anotar(m.away.id, gv, gl);
  }

  const nuevas = tables.map((t) => {
    const promedios = t.type === 'promedios';
    const rows = t.rows.map((r) => {
      const s = suma.get(r.team.id);
      if (!s) return { ...r };
      if (promedios) {
        const points = r.points + s.points;
        const played = r.played + s.played;
        return { ...r, points, played, average: points / played, seasonPoints: r.seasonPoints.map((p, i, l) => (i === l.length - 1 ? p + s.points : p)) };
      }
      const fila = { ...r };
      for (const k of Object.keys(s)) fila[k] = r[k] + s[k];
      fila.goalDiff = fila.goalsFor - fila.goalsAgainst;
      return fila;
    });
    // Empates: diferencia de gol, goles a favor y, si siguen iguales, el orden que ya tenían (el
    // reglamento sigue con los partidos entre ellos y el Fair Play, que acá no se cuentan).
    const exacto = (r) => (r.played ? r.points / r.played : 0);
    rows.sort((a, b) => (promedios
      ? exacto(b) - exacto(a)
      : b.points - a.points || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor) || a.position - b.position);
    return { ...t, zones: (t.zones ?? []).map((z) => ({ ...z })), rows: rows.map((r, i) => ({ ...r, position: i + 1 })) };
  });
  ajustarDescensos(nuevas, tables);
  return nuevas;
}

// ---------------------------------------------------------------------------
// ¿Qué necesita mi club?
// ---------------------------------------------------------------------------

const puntos = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
const partidos = (n) => `${n} ${n === 1 ? 'partido' : 'partidos'}`;
// "Campeón de Liga - Copa Libertadores 2028 - …" → "Campeón de Liga"; "Copa Sudamericana (Group Stage)" → "Copa Sudamericana".
const nombreZona = (z) => z.label.split(' - ')[0].replace(/\s*\(.*\)\s*$/, '');

// Entrar entre los `cupo` primeros. `faltan(id)`: partidos que le quedan a cada equipo. `seCorre`: los
// cupos a las copas bajan un lugar cuando un campeón ya clasificó (reglamento LPF 2026, art. 27): por
// la tabla se puede dar por adentro, pero no por afuera.
function paraEntrar(table, mia, cupo, faltan, seCorre) {
  const afuera = (texto) => (seCorre
    ? { estado: 'fuera', texto: `Por la tabla ya no llega al ${cupo}°: depende de que se corran los cupos o de ganar un torneo.` }
    : { estado: 'imposible', texto });
  const otros = table.rows.filter((r) => r.team.id !== mia.team.id);
  const maximo = (r) => r.points + 3 * faltan(r.team.id);
  const quedan = faltan(mia.team.id);
  if (cupo > otros.length) return null;
  // Con empate en puntos decide la diferencia de gol: para darlo por asegurado tiene que quedar arriba.
  if (otros.filter((r) => maximo(r) >= mia.points).length < cupo) return { estado: 'asegurado', texto: 'Ya está asegurado.' };
  if (otros.filter((r) => r.points > maximo(mia)).length >= cupo) return afuera('Ya no llega, aunque gane todo lo que le queda.');
  const dentro = mia.position <= cupo;
  // Sin partidos por jugar y en una igualdad que se define por diferencia de gol.
  if (!quedan && otros.every((r) => !faltan(r.team.id))) {
    return dentro ? { estado: 'asegurado', texto: 'Terminó adentro.' } : afuera('Terminó afuera.');
  }
  const rival = dentro ? table.rows[cupo] : table.rows[cupo - 1];
  const distancia = Math.abs(mia.points - rival.points);
  let texto;
  if (dentro) texto = distancia ? `Entra, con ${puntos(distancia)} sobre el ${cupo + 1}°.` : `Entra, igualado en puntos con el ${cupo + 1}°.`;
  else texto = distancia ? `Está a ${puntos(distancia)} del ${cupo}°.` : `Está afuera, igualado en puntos con el ${cupo}°.`;

  // Estimación: el ritmo del rival por ese lugar (el último que entra o, si el club ya está adentro,
  // el primero que queda afuera), llevado a todos los partidos.
  const borde = rival;
  if (mia.played >= MIN_PARA_ESTIMAR && borde.played >= MIN_PARA_ESTIMAR && quedan) {
    const corte = Math.ceil((borde.points / borde.played) * (borde.played + faltan(borde.team.id)) - 1e-9);
    const necesita = corte - mia.points;
    if (necesita <= 0) texto += ` A este ritmo se entraría con unos ${corte}, y ya los tiene.`;
    else if (necesita > 3 * quedan) texto += ` A este ritmo se entraría con unos ${corte}: necesita que los de arriba aflojen.`;
    else texto += ` A este ritmo se entraría con unos ${corte}: le faltan ${necesita} en ${partidos(quedan)}.`;
  }
  return { estado: dentro ? 'dentro' : 'fuera', texto };
}

// No terminar entre los `cupo` últimos. En la anual ese cupo se puede correr un lugar según quién sea
// último en los promedios: `minimo` y `maximo` son los extremos, para no dar nada por seguro antes.
function paraSalvarse(table, mia, cupo, faltan, { minimo = cupo, maximo = cupo } = {}) {
  const promedios = table.type === 'promedios';
  const n = table.rows.length;
  const quedan = faltan(mia.team.id);
  const otros = table.rows.filter((r) => r.team.id !== mia.team.id);
  const valor = (r) => (promedios ? (r.played ? r.points / r.played : 0) : r.points);
  const mejor = (r) => (promedios ? (r.points + 3 * faltan(r.team.id)) / Math.max(1, r.played + faltan(r.team.id)) : r.points + 3 * faltan(r.team.id));
  const peor = (r) => (promedios ? r.points / Math.max(1, r.played + faltan(r.team.id)) : r.points);
  if (!mia.played) return { estado: 'pendiente', texto: 'Se calcula cuando juegue su primer partido.' };
  if (otros.filter((r) => mejor(r) < peor(mia)).length >= maximo) return { estado: 'asegurado', texto: 'Ya está salvado.' };
  if (otros.filter((r) => peor(r) > mejor(mia)).length >= n - minimo) return { estado: 'imposible', texto: 'Ya no se puede salvar por esta tabla.' };
  const enZona = mia.position > n - cupo;
  if (!quedan && otros.every((r) => !faltan(r.team.id))) {
    // Una igualdad que define el descenso no va por diferencia de gol (Reglamento General AFA, art. 111).
    if (valor(table.rows[n - cupo - 1]) === valor(table.rows[n - cupo]) && valor(mia) === valor(table.rows[n - cupo])) {
      return { estado: 'pendiente', texto: 'Terminó igualado: se define con un partido desempate.' };
    }
    return enZona ? { estado: 'imposible', texto: 'Terminó en zona de descenso.' } : { estado: 'asegurado', texto: 'Terminó afuera del descenso.' };
  }
  const rival = enZona ? table.rows[n - cupo - 1] : table.rows[n - cupo];
  const diferencia = Math.abs(valor(mia) - valor(rival));
  // En promedios, la diferencia pasada a puntos con los partidos que lleva jugados.
  const distancia = promedios ? Math.ceil(diferencia * mia.played - 1e-9) : diferencia;
  const unos = promedios ? 'unos ' : '';
  let texto;
  if (enZona) texto = distancia ? `Desciende: está a ${unos}${puntos(distancia)} de salir.` : 'Igualado con el que se salva: si termina así, hay partido desempate.';
  else texto = distancia ? `Se salva, con ${unos}${puntos(distancia)} de margen.` : 'Igualado con el que desciende: si termina así, hay partido desempate.';
  return { estado: enZona ? 'fuera' : 'dentro', texto };
}

// Objetivos del club en cada tabla donde está: [{ tabla, objetivo, estado, texto }].
// `fechas`: las de FECHAS. Lo que falta sale de ahí menos lo jugado según la tabla, y no del fixture:
// un partido en juego, o uno que el fixture todavía no trae, también puede cambiar las cosas.
export function queNecesita(tables, clubId, fechas) {
  const anual = tables.find((t) => t.id === 'tabla-anual');
  const jugadosEnElAnio = new Map((anual?.rows ?? []).map((r) => [r.team.id, r.played]));
  const enElAnio = (id) => Math.max(0, fechas.anio - (jugadosEnElAnio.get(id) ?? 0));
  const base = cupoAnual(tables);
  const seCorre = tables.some((t) => t.type === 'promedios' && t.zones?.some(esDescenso));
  const out = [];
  for (const table of tables) {
    const mia = table.rows.find((r) => r.team.id === clubId);
    if (!mia || (table.type === 'promedios' && !anual)) continue;
    const deTodoElAnio = table.id === 'tabla-anual' || table.type === 'promedios';
    const jugados = new Map(table.rows.map((r) => [r.team.id, r.played]));
    const faltan = deTodoElAnio ? enElAnio : (id) => Math.max(0, fechas.torneo - jugados.get(id));
    for (const z of table.zones ?? []) {
      const r = esDescenso(z)
        ? paraSalvarse(table, mia, z.to - z.from + 1, faltan, table.id === 'tabla-anual' && seCorre ? { minimo: base, maximo: base + 1 } : {})
        : mia.played ? paraEntrar(table, mia, z.to, faltan, table.id === 'tabla-anual' && z.from > 1) : null;
      if (r) out.push({ tabla: table.name, objetivo: esDescenso(z) ? 'Salvarse del descenso' : nombreZona(z), ...r });
    }
  }
  return out;
}

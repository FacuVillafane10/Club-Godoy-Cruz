// Relación entre los códigos de equipo de la carga manual y los equipos de API-Football.
// Se usa solo para bajar los escudos una vez (npm run data:logos).
//
// Por cada código: nombres posibles en la API (se comparan normalizados, completos)
// y, opcionalmente, `id` de API-Football para fijarlo cuando el nombre no alcanza.
// Nunca se adivina: si un nombre coincide con más de un equipo, o con ninguno,
// el código queda sin escudo y se informa en el log.

export const ESCUDOS = {
  ALD: { nombres: ['Aldosivi'] },
  ARG: { nombres: ['Argentinos JRS', 'Argentinos Juniors'] },
  ATU: { nombres: ['Atletico Tucuman'] },
  BAN: { nombres: ['Banfield'] },
  BAR: { nombres: ['Barracas Central'] },
  BEL: { nombres: ['Belgrano Cordoba', 'Belgrano'] },
  BOC: { nombres: ['Boca Juniors'] },
  CCO: { nombres: ['Central Cordoba de Santiago', 'Central Cordoba SdE', 'Central Cordoba Santiago del Estero'] },
  CEN: { nombres: ['Rosario Central'] },
  // Ascenso 2026: el segundo lugar se define entre Colón y Deportivo Madryn.
  COL: { nombres: ['Colon Santa Fe', 'Colon de Santa Fe', 'Colon'] },
  DMA: { nombres: ['Deportivo Madryn', 'Dep. Madryn'] },
  DYJ: { nombres: ['Defensa Y Justicia'] },
  ERC: { nombres: ['Estudiantes Rio Cuarto', 'Estudiantes de Rio Cuarto', 'Estudiantes RC'] },
  EST: { nombres: ['Estudiantes L.P.', 'Estudiantes de La Plata', 'Estudiantes La Plata'] },
  GLP: { nombres: ['Gimnasia L.P.', 'Gimnasia La Plata', 'Gimnasia y Esgrima La Plata'] },
  GMZ: { nombres: ['Gimnasia Mendoza', 'Gimnasia y Esgrima Mendoza', 'Gimnasia M.'] },
  GOD: { nombres: ['Godoy Cruz'], id: 439 },
  HUR: { nombres: ['Huracan'] },
  IND: { nombres: ['Independiente'] },
  INS: { nombres: ['Instituto Cordoba', 'Instituto'] },
  IRV: { nombres: ['Independ. Rivadavia', 'Independiente Rivadavia'] },
  LAN: { nombres: ['Lanus'] },
  NOB: { nombres: ['Newells Old Boys', "Newell's Old Boys"] },
  PLA: { nombres: ['Platense'] },
  RAC: { nombres: ['Racing Club'] },
  RIE: { nombres: ['Deportivo Riestra', 'Riestra'] },
  RIV: { nombres: ['River Plate'] },
  SAR: { nombres: ['Sarmiento Junin', 'Sarmiento'] },
  SLO: { nombres: ['San Lorenzo'] },
  TAL: { nombres: ['Talleres Cordoba'] },
  TIG: { nombres: ['Tigre'] },
  UNI: { nombres: ['Union Santa Fe'] },
  VEL: { nombres: ['Velez Sarsfield', 'Velez'] },
};

export const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Reservas, femenino y juveniles comparten nombre base: se descartan.
const NO_PRIMERA = /\b(ii|w|women|femenino|reserve|reserves|res|u\d{2})\b/;

// teams: respuesta de /teams (array de { team }). codes: códigos a resolver.
// Devuelve { found: {CODIGO: {id, name, logo}}, missing: [{code, reason, candidates}] }.
export function matchTeams(teams, codes, map = ESCUDOS) {
  const list = teams.map((t) => t.team ?? t)
    .filter((t) => t && !t.national && t.logo && !NO_PRIMERA.test(norm(t.name)));
  const byId = new Map(list.map((t) => [t.id, t]));
  const found = {};
  const missing = [];

  for (const code of codes) {
    const conf = map[code];
    if (!conf) {
      missing.push({ code, reason: 'sin entrada en scripts/lib/escudos.mjs', candidates: [] });
      continue;
    }
    if (conf.id !== undefined) {
      const t = byId.get(conf.id);
      if (t) found[code] = { id: t.id, name: t.name, logo: t.logo };
      else missing.push({ code, reason: `id ${conf.id} no está en la respuesta`, candidates: [] });
      continue;
    }
    let hit = null;
    let reason = 'ningún nombre coincide';
    for (const n of conf.nombres) {
      const matches = list.filter((t) => norm(t.name) === norm(n));
      if (matches.length === 1) { hit = matches[0]; break; }
      if (matches.length > 1) { reason = `"${n}" coincide con varios (${matches.map((t) => t.id).join(', ')})`; break; }
    }
    if (hit) {
      found[code] = { id: hit.id, name: hit.name, logo: hit.logo };
    } else {
      // Sugerencias: equipos que comparten la primera palabra del primer nombre.
      const key = norm(conf.nombres[0]).split(' ')[0];
      const candidates = list.filter((t) => norm(t.name).split(' ').includes(key))
        .map((t) => `${t.id} ${t.name}`).slice(0, 10);
      missing.push({ code, reason, candidates });
    }
  }

  // Dos códigos no pueden quedar con el mismo equipo.
  const seen = new Map();
  for (const [code, t] of Object.entries(found)) {
    if (seen.has(t.id)) {
      missing.push({ code, reason: `mismo equipo que ${seen.get(t.id)} (${t.id} ${t.name})`, candidates: [] });
      delete found[code];
    } else seen.set(t.id, code);
  }
  return { found, missing };
}

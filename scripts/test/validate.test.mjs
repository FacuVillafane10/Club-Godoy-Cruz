// Validación de los datos antes de publicarlos (scripts/lib/validate.mjs) y el informe de lo que no se
// publicó (scripts/lib/informe-datos.mjs), con datos chicos armados como los de ESPN y Promiedos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { problemaDeTexto, validateData, validatePlantel } from '../lib/validate.mjs';
import { archivoDeInforme, crearInforme, textoDelInforme } from '../lib/informe-datos.mjs';
import { main as plantelMain } from '../fetch-plantel.mjs';
import { normalizarPlantel } from '../providers/promiedos.mjs';

const AHORA = Date.parse('2026-12-30T12:00:00Z');
const equipo = (id, name = id) => ({ id, name, logo: null });
const fila = (position, team, extra = {}) => ({
  position, team, played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 2, goalsAgainst: 0, goalDiff: 2, points: 3, ...extra,
});
const partido = (id, home, away, extra = {}) => ({ id, date: '2027-01-24T22:00:00Z', status: 'programado', home, away, ...extra });

// Una liga chica y válida, como la que arma fetch-data con ESPN y Promiedos.
function liga() {
  const godoy = equipo('godoy-cruz', 'Godoy Cruz');
  const racing = equipo('racing', 'Racing');
  return {
    meta: { schemaVersion: 1, season: 2027, status: 'pretemporada', updatedAt: '2026-12-30T11:00:00Z', team: null, competition: { name: 'Liga Profesional' } },
    standings: { schemaVersion: 1, tables: [{ id: 'apertura', name: 'Apertura', rows: [fila(1, godoy), fila(2, racing, { won: 0, lost: 1, goalsFor: 0, goalsAgainst: 2, goalDiff: -2, points: 0 })] }] },
    fixtures: { schemaVersion: 1, matches: [], league: { name: 'Liga Profesional 2027', matches: [
      partido('1', racing, godoy),
      partido('2', godoy, racing, { date: '2027-02-01T22:00:00Z', status: 'finalizado', score: { home: 2, away: 0 }, goals: [{ team: 'home', player: 'Martín Pino' }] }),
    ] } },
    scorers: { schemaVersion: 1, league: [{ player: { name: 'Martín Pino' }, team: godoy, goals: 1 }], team: [] },
  };
}
const errores = (data) => validateData(data, { now: AHORA });

test('problemaDeTexto: deja pasar nombres reales y frena los rotos', () => {
  for (const ok of ['Godoy Cruz', 'Gimnasia (M)', "Newell's Old Boys", 'Atlético Tucumán', 'Nicolas Claa', 'Defensa y Justicia']) {
    assert.equal(problemaDeTexto(ok), null, ok);
  }
  assert.equal(problemaDeTexto(''), 'vacío');
  assert.equal(problemaDeTexto(' Tomás Attis'), 'con espacios al principio o al final');
  assert.equal(problemaDeTexto('Juan  Pérez'), 'con espacios de más');
  assert.equal(problemaDeTexto('undefined'), 'con un dato que faltó');
  assert.equal(problemaDeTexto('Equipo null'), 'con un dato que faltó');
  assert.equal(problemaDeTexto('[object Object]'), 'con un dato que faltó');
  assert.equal(problemaDeTexto('Hurac&aacute;n'), 'con restos de HTML');
  assert.equal(problemaDeTexto('<b>Boca</b>'), 'con restos de HTML');
  assert.equal(problemaDeTexto('Col\ufffdn'), 'con caracteres rotos');
  assert.equal(problemaDeTexto(12), 'vacío');
});

test('validateData: una liga bien armada pasa', () => {
  assert.deepEqual(errores(liga()), []);
});

test('validateData: nombres rotos de equipos, torneos y jugadores', () => {
  const d = liga();
  d.standings.tables[0].rows[1].team = equipo('racing', 'Racing ');
  d.meta.competition.name = 'undefined';
  d.scorers.league[0].player.name = ' Martín Pino';
  d.fixtures.league.matches[1].goals[0].player = 'Mart&iacute;n Pino';
  const e = errores(d).join('\n');
  assert.match(e, /rows\[1\]: team.name con espacios al principio o al final/);
  assert.match(e, /competition.name con un dato que faltó/);
  assert.match(e, /player.name con espacios/);
  assert.match(e, /goals.player con restos de HTML/);
});

test('validateData: un mismo equipo con dos nombres distintos', () => {
  const d = liga();
  d.fixtures.league.matches[0].home = equipo('racing', 'Racing Club');
  assert.match(errores(d).join('\n'), /el equipo racing se llama "Racing Club" y en otro lado "Racing"/);
});

test('validateData: equipos y partidos repetidos, y un equipo contra sí mismo', () => {
  const d = liga();
  d.standings.tables[0].rows[1].team = equipo('godoy-cruz', 'Godoy Cruz');
  d.fixtures.league.matches.push({ ...d.fixtures.league.matches[0] });
  d.fixtures.league.matches[0] = partido('1', equipo('racing', 'Racing'), equipo('racing', 'Racing'));
  const e = errores(d).join('\n');
  assert.match(e, /godoy-cruz aparece dos veces/);
  assert.match(e, /el partido 1 está dos veces/);
  assert.match(e, /racing juega contra sí mismo/);
});

test('validateData: fechas fuera de la temporada o en el futuro', () => {
  const d = liga();
  d.fixtures.league.matches[0].date = '1970-01-01T00:00:00Z';
  d.meta.updatedAt = '2027-03-01T00:00:00Z';
  const e = errores(d).join('\n');
  assert.match(e, /date 1970-01-01T00:00:00Z no es de la temporada 2027/);
  assert.match(e, /updatedAt está en el futuro/);
  // Europa: temporada 2026 que termina en mayo de 2027.
  const europa = liga();
  europa.meta.season = 2026;
  europa.fixtures.league.matches[0].date = '2027-05-30T15:00:00Z';
  assert.deepEqual(errores(europa), []);
});

test('validateData: más goles anotados que el resultado', () => {
  const d = liga();
  d.fixtures.league.matches[1].goals.push({ team: 'away', player: 'Adrián Martínez' });
  assert.match(errores(d).join('\n'), /1 goles de away y el resultado dice 0/);
});

test('validateData: solo goleadores y tablas (lo de Promiedos) se valida sin meta ni partidos', () => {
  const { standings, scorers } = liga();
  assert.deepEqual(validateData({ standings, scorers }), []);
});

const PROPS = {
  menuData: { categories: [{ icon_url: 'https://api.promiedos.com.ar/images/country/ba/1', name: 'Argentina' }] },
  data: { competitor: { name: 'Patronato' }, squad: { groups: [
    { name: 'Dirección', rows: [{ entity: { object: { name: 'Walter  Otta ', formation_position: ' Entrenador', country_id: 'ba', is_staff: true } } }] },
    { name: 'Delanteros', rows: [{ entity: { object: { name: ' Tomás Attis', formation_position: 'Centro Delantero ', country_id: 'ba', birthdate: '10/03/2002', height: '1.80' } } }] },
  ] } },
};

test('normalizarPlantel: saca los espacios de más que trae Promiedos', () => {
  const p = normalizarPlantel(PROPS);
  assert.deepEqual(p.cuerpoTecnico, [{ nombre: 'Walter Otta', nacionalidad: 'Argentina', rol: 'Entrenador' }]);
  assert.deepEqual([p.jugadores[0].id, p.jugadores[0].nombre, p.jugadores[0].puesto], ['tomas-attis', 'Tomás Attis', 'Centro Delantero']);
  assert.deepEqual(validatePlantel(p, { now: new Date(AHORA) }), []);
});

test('validatePlantel: nombres rotos, nacimiento imposible y foto que no está en el repo', () => {
  const p = normalizarPlantel(PROPS);
  const malo = { ...p, jugadores: [
    { ...p.jugadores[0], nombre: ' Tomás Attis' },
    { ...p.jugadores[0], id: 'nene', nacimiento: '2020-01-01' },
    { ...p.jugadores[0], id: 'abuelo', nacimiento: '1900-01-01' },
    { ...p.jugadores[0], id: 'claa', foto: 'fotos/jugadores/claa.jpg' },
  ] };
  const e = validatePlantel(malo, { fotos: new Set(['fotos/jugadores/lucas-arce.jpeg']), now: new Date(AHORA) }).join('\n');
  assert.match(e, /jugadores\[0\]: nombre con espacios/);
  assert.match(e, /jugadores\[1\]: nacimiento 2020-01-01 no es posible/);
  assert.match(e, /jugadores\[2\]: nacimiento 1900-01-01 no es posible/);
  assert.match(e, /la foto fotos\/jugadores\/claa.jpg no está en el repo/);
  // Sin la lista de fotos (fetch-plantel arma la ruta solo con las que hay) no se revisa.
  assert.doesNotMatch(validatePlantel(malo, { now: new Date(AHORA) }).join('\n'), /no está en el repo/);
});

test('informe: rechazos, corrida incompleta o todo bien', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'informe-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const archivo = join(dir, 'informe.md');
  const ahora = new Date(AHORA);

  const conRechazo = crearInforme();
  conRechazo.marcarIncompleto();
  conRechazo.rechazar('data/nacional/', Array.from({ length: 12 }, (_, i) => `error ${i + 1}`));
  assert.equal(conRechazo.escribir(archivo, { ahora }), 'rechazos');
  const texto = readFileSync(archivo, 'utf8');
  assert.match(texto, /\*\*no se publicaron\*\*/);
  assert.match(texto, /### data\/nacional\/\n\n- error 1\n/);
  assert.match(texto, /- error 10\n- … y 2 más/);
  assert.doesNotMatch(texto, /error 11/);
  assert.match(texto, /Revisado: 2026-12-30 12:00 UTC/);

  const incompleta = crearInforme();
  incompleta.marcarIncompleto();
  assert.equal(incompleta.escribir(archivo, { ahora }), 'incompleto');
  assert.ok(!existsSync(archivo) && existsSync(`${archivo}.incompleto`));

  assert.equal(crearInforme().escribir(archivo, { ahora }), 'limpio');
  assert.ok(!existsSync(archivo) && !existsSync(`${archivo}.incompleto`));

  assert.equal(archivoDeInforme(['node', 'x', '--dry-run', '--informe', '/tmp/a.md']), '/tmp/a.md');
  assert.equal(archivoDeInforme(['node', 'x', '--informe']), null);
  assert.match(textoDelInforme([{ origen: 'a', errores: ['b'] }], { ahora }), /### a\n\n- b\n/);
});

test('fetch-plantel: un plantel roto no se publica y queda en el informe', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'planteles-informe-'));
  t.after(() => rmSync(dir, { recursive: true }));
  t.mock.method(console, 'log', () => {});
  const salida = join(dir, 'planteles');
  const archivoInforme = join(dir, 'informe.md');
  const roto = structuredClone(PROPS);
  roto.data.squad.groups[1].rows[0].entity.object.birthdate = '01/01/1890';
  const client = {
    page: async () => ({ tables_groups: [{ tables: [{ table: { rows: [
      { entity: { object: { id: 'a1', name: 'Patronato', url_name: 'patronato' } } },
    ] } }] }] }),
    props: async () => roto,
  };
  const r = await plantelMain({
    dryRun: false, client, salida, archivoInforme, now: new Date(AHORA),
    ligas: [{ clave: 'x', dir: 'x', promiedos: 'x' }], equiposDe: () => new Map([['patronato', { id: 'patronato', name: 'Patronato' }]]),
  });
  assert.equal(r.estado, 'rechazos');
  assert.equal(r.bien, 0);
  assert.ok(!existsSync(join(salida, 'patronato.json')));
  assert.match(readFileSync(archivoInforme, 'utf8'), /### .*patronato\.json\n\n- plantel jugadores\[0\]: nacimiento 1890-01-01 no es posible/);
});

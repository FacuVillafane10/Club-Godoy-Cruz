// Link propio de la ficha de un partido y botón Compartir (JavaScript/lib/link-ficha.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buscarPartido, compartirLink, conPartido, destinoDeLink, linkParaCompartir, nombreDeFicha, partidoPedido, sinPartido,
} from '../../JavaScript/lib/link-ficha.js';

const RAIZ = 'https://hinchadeprimera.netlify.app/';

test('la dirección suma y saca ?partido= sin tocar lo demás', () => {
  const temporadas = `${RAIZ}html/temporadas.html?liga=primera&anio=2025#club`;
  const con = conPartido(temporadas, 401234);
  assert.equal(con, `${RAIZ}html/temporadas.html?liga=primera&anio=2025&partido=401234#club`);
  assert.equal(partidoPedido(con), '401234');
  assert.equal(sinPartido(con), temporadas);
  assert.equal(partidoPedido(`${RAIZ}html/partidos.html?partido=`), null);
  // Los ids de Promiedos tienen letras y guiones.
  assert.equal(partidoPedido(conPartido(`${RAIZ}html/partidos.html#todas`, 'promiedos-ejcigec')), 'promiedos-ejcigec');
});

test('el link que se comparte: el de Partidos o Temporadas sin el #; desde el Inicio, el de Partidos', () => {
  assert.equal(linkParaCompartir(`${RAIZ}html/partidos.html#primera`, 7, RAIZ), `${RAIZ}html/partidos.html?partido=7`);
  assert.equal(linkParaCompartir(`${RAIZ}html/partidos?partido=7`, 7, RAIZ), `${RAIZ}html/partidos?partido=7`);
  assert.equal(linkParaCompartir(`${RAIZ}html/partidos.html?equipo=boca-juniors`, 7, RAIZ), `${RAIZ}html/partidos.html?partido=7`);
  assert.equal(linkParaCompartir(`${RAIZ}html/temporadas.html?liga=nacional&anio=2024`, 9, RAIZ),
    `${RAIZ}html/temporadas.html?liga=nacional&anio=2024&partido=9`);
  assert.equal(linkParaCompartir(`${RAIZ}?partido=7#equipo=godoy-cruz`, 7, RAIZ), `${RAIZ}html/partidos.html?partido=7`);
  assert.equal(linkParaCompartir(`${RAIZ}club/godoy-cruz/`, 7, RAIZ), `${RAIZ}html/partidos.html?partido=7`);
});

test('el Inicio manda a Partidos solo si la dirección tiene ?partido=', () => {
  assert.equal(destinoDeLink(`${RAIZ}?partido=55`, RAIZ), `${RAIZ}html/partidos.html?partido=55`);
  assert.equal(destinoDeLink(`${RAIZ}index.html?equipo=boca-juniors`, RAIZ), null);
  assert.equal(destinoDeLink(`${RAIZ}html/partidos.html?partido=55`, RAIZ), null);
});

test('busca el partido en la vista del club y en la liga entera', () => {
  const ligas = [
    { data: { fixtures: { matches: [{ id: 1 }], league: { matches: [{ id: 1 }, { id: 2 }] } } } },
    { data: { meta: null, fixtures: null } },
    { data: { fixtures: { matches: [{ id: 'promiedos-abc' }] } } },
  ];
  assert.deepEqual(buscarPartido(ligas, '2'), { id: 2 });
  assert.deepEqual(buscarPartido(ligas, 'promiedos-abc'), { id: 'promiedos-abc' });
  assert.equal(buscarPartido(ligas, '3'), null);
});

test('compartir: en el celular abre el menú; en la compu copia el link', async () => {
  const dato = { url: `${RAIZ}html/partidos.html?partido=7`, titulo: 'Partidos', texto: 'Boca contra River' };
  const pasos = [];
  const nav = {
    share: async (d) => { pasos.push(['share', d.url]); },
    clipboard: { writeText: async (u) => { pasos.push(['copia', u]); } },
  };
  assert.equal(await compartirLink(dato, { nav, tactil: true }), 'compartido');
  assert.equal(await compartirLink(dato, { nav, tactil: false }), 'copiado');
  assert.deepEqual(pasos, [['share', dato.url], ['copia', dato.url]]);

  const cancela = { ...nav, share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } };
  assert.equal(await compartirLink(dato, { nav: cancela, tactil: true }), 'cancelado');
  // Si el teléfono no deja compartir, se copia.
  const noDeja = { ...nav, share: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } };
  assert.equal(await compartirLink(dato, { nav: noDeja, tactil: true }), 'copiado');
  // Sin menú ni portapapeles: queda a la vista para copiar a mano.
  assert.equal(await compartirLink(dato, { nav: {}, tactil: true }), 'fallo');
});

test('nombreDeFicha: el nombre del botón incluye lo que se ve (marcador u hora)', () => {
  const m = { home: { name: 'Coventry City' }, away: { name: 'Brentford' } };
  assert.equal(nombreDeFicha(m, '1 a 2', '1 - 2'), 'Ficha de Coventry City 1 - 2 Brentford');
  assert.equal(nombreDeFicha(m, 'contra', '-'), 'Ficha de Coventry City contra Brentford');
  assert.equal(nombreDeFicha(m, 'vs', 'vs'), 'Ficha de Coventry City vs Brentford');
  assert.equal(nombreDeFicha(m, 'a las 21:00 contra', '21:00'), 'Ficha de Coventry City a las 21:00 contra Brentford');
  assert.equal(nombreDeFicha(m, null, '21:00'), 'Ficha de Coventry City contra Brentford, 21:00');
  assert.equal(nombreDeFicha(m, null, 'A conf.'), 'Ficha de Coventry City contra Brentford, A conf.');
});

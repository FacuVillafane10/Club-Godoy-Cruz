// Escudos de ESPN achicados (JavaScript/home/dom.js, escudoChico): se muestran a 20-40 px y los
// originales pesan de 15 a 100 KB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escudoChico } from '../../JavaScript/home/dom.js';

test('escudoChico: pide el escudo de ESPN achicado', () => {
  assert.equal(escudoChico('https://a.espncdn.com/i/teamlogos/soccer/500/2.png'),
    'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/2.png&w=80&h=80');
  assert.equal(escudoChico('https://a.espncdn.com/i/teamlogos/soccer/500/2.png', 40),
    'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/2.png&w=40&h=40');
});

test('escudoChico: los del sitio, otros dominios y direcciones raras quedan igual', () => {
  for (const href of [
    'https://hinchadeprimera.netlify.app/fotos/escudos/BOC.png',
    'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/2.png&w=80&h=80',
    'https://a.espncdn.com/i/teamlogos/soccer/500/2.png&x=<b>.png',
    'https://otro.example/i/teamlogos/soccer/500/2.png',
    'no es una dirección',
  ]) assert.equal(escudoChico(href), href);
});

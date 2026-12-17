// Tarjeta de 1200 × 630 para la vista previa de un club al compartir (WhatsApp, redes):
// el fondo con el dibujo de su camiseta (los mismos patrones que el sitio, ver
// sass/partials/_variables.scss) y el escudo en un círculo blanco con el borde del color del club.
// Sin texto: el nombre del club va en el título de la vista previa (og:title).
// Devuelve { ancho, alto, rgb } para scripts/lib/png.mjs.

export const ANCHO = 1200;
export const ALTO = 630;
const CX = ANCHO / 2;
const CY = ALTO / 2;
const RADIO = 222; // círculo blanco
const BORDE = 12; // aro del color del club
const ESCUDO = 300; // caja del escudo, en píxeles
const BASTON = 75; // ancho de cada bastón (16 en la tarjeta)
const SUB = 3; // submuestras por lado para suavizar los bordes del dibujo

const BLANCO = [255, 255, 255];
export const hexARgb = (hex) => {
  const h = hex.replace('#', '');
  const n = Number.parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

// Degradé lineal de CSS con cortes netos: angulo en grados (0 = hacia arriba, 90 = a la derecha)
// y cortes [[hasta (0 a 1), color], …]. Devuelve el color en (x, y) de la tarjeta.
function degradado(angulo, cortes) {
  const a = (angulo * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const largo = Math.abs(ANCHO * dx) + Math.abs(ALTO * dy);
  return (x, y) => {
    const t = ((x - CX) * dx + (y - CY) * dy) / largo + 0.5;
    for (const [hasta, color] of cortes) if (t < hasta) return color;
    return cortes.at(-1)[1];
  };
}

// Los mismos dibujos que el mixin bastones del Sass.
export function dibujo(patron, c1, c2) {
  switch (patron) {
    case 'franja': return degradado(180, [[0.34, c1], [0.66, c2], [1, c1]]);
    case 'banda': return degradado(120, [[0.42, c1], [0.58, c2], [1, c1]]);
    case 'mitad': return degradado(90, [[0.5, c1], [1, c2]]);
    case 'liso': return () => c1;
    default: return (x) => (Math.floor(x / BASTON) % 2 ? c2 : c1); // bastones
  }
}

const mezclar = (fondo, color, alfa) => fondo.map((c, i) => c + (color[i] - c) * alfa);
// Cuánto de un píxel cubre un círculo de radio r (borde suavizado de un píxel).
const cubre = (x, y, r) => Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x + 0.5 - CX, y + 0.5 - CY)));

// Escudo escalado para entrar en lado × lado (sin deformar), con alfa premultiplicado y
// 4 × 4 muestras bilineales por píxel: sirve para agrandar (escudos de 150 px) y achicar (ESPN, 500 px).
export function escalar({ ancho, alto, rgba }, lado) {
  const k = Math.min(lado / ancho, lado / alto);
  const w = Math.max(1, Math.round(ancho * k));
  const h = Math.max(1, Math.round(alto * k));
  const sal = new Float32Array(w * h * 4); // premultiplicado, 0 a 1
  const px = (x, y, c) => rgba[(Math.min(alto - 1, Math.max(0, y)) * ancho + Math.min(ancho - 1, Math.max(0, x))) * 4 + c];
  const muestra = (sx, sy, acc) => {
    const x0 = Math.floor(sx - 0.5);
    const y0 = Math.floor(sy - 0.5);
    const fx = sx - 0.5 - x0;
    const fy = sy - 0.5 - y0;
    for (const [xx, yy, p] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) {
      const al = px(xx, yy, 3) / 255;
      acc[0] += (px(xx, yy, 0) / 255) * al * p;
      acc[1] += (px(xx, yy, 1) / 255) * al * p;
      acc[2] += (px(xx, yy, 2) / 255) * al * p;
      acc[3] += al * p;
    }
  };
  const N = 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const acc = [0, 0, 0, 0];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) muestra((x + (i + 0.5) / N) / k, (y + (j + 0.5) / N) / k, acc);
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) sal[o + c] = acc[c] / (N * N);
    }
  }
  return { ancho: w, alto: h, rgba: sal };
}

// club: { primario, camiseta: [c1, c2], patron } (JavaScript/lib/clubes.js).
// escudo: { ancho, alto, rgba } (scripts/lib/png.mjs) o null (sin escudo: un disco del color del club).
export function tarjeta(club, escudo) {
  const primario = hexARgb(club.primario);
  const fondo = dibujo(club.patron, hexARgb(club.camiseta[0]), hexARgb(club.camiseta[1]));
  const chico = escudo && escalar(escudo, ESCUDO);
  const ex = chico && Math.round(CX - chico.ancho / 2);
  const ey = chico && Math.round(CY - chico.alto / 2);
  const rgb = new Uint8Array(ANCHO * ALTO * 3);

  for (let y = 0; y < ALTO; y++) {
    for (let x = 0; x < ANCHO; x++) {
      let color;
      const lejos = Math.hypot(x + 0.5 - CX, y + 0.5 - CY) > RADIO + BORDE + 1;
      // El dibujo de fondo solo hace falta fuera del círculo.
      if (lejos || cubre(x, y, RADIO + BORDE) < 1) {
        const s = [0, 0, 0];
        for (let j = 0; j < SUB; j++) {
          for (let i = 0; i < SUB; i++) {
            const c = fondo(x + (i + 0.5) / SUB, y + (j + 0.5) / SUB);
            s[0] += c[0]; s[1] += c[1]; s[2] += c[2];
          }
        }
        color = s.map((v) => v / (SUB * SUB));
      } else color = primario;
      if (!lejos) {
        color = mezclar(color, primario, cubre(x, y, RADIO + BORDE));
        color = mezclar(color, BLANCO, cubre(x, y, RADIO));
        if (chico) {
          const lx = x - ex;
          const ly = y - ey;
          if (lx >= 0 && ly >= 0 && lx < chico.ancho && ly < chico.alto) {
            const o = (ly * chico.ancho + lx) * 4;
            const al = chico.rgba[o + 3];
            // Premultiplicado: resultado = escudo + fondo × (1 − alfa).
            color = color.map((c, i) => chico.rgba[o + i] * 255 + c * (1 - al));
          }
        } else {
          color = mezclar(color, primario, cubre(x, y, RADIO * 0.45));
        }
      }
      const o = (y * ANCHO + x) * 3;
      rgb[o] = Math.round(color[0]);
      rgb[o + 1] = Math.round(color[1]);
      rgb[o + 2] = Math.round(color[2]);
    }
  }
  return { ancho: ANCHO, alto: ALTO, rgb };
}

// PNG mínimo, sin dependencias: lee los escudos (8 bits por canal, sin entrelazado) y escribe
// las tarjetas para compartir (RGB). Lo usa scripts/build-compartir.mjs.
import { deflateSync, inflateSync } from 'node:zlib';

const FIRMA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const td = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([largo, td, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

// Canales por tipo de color: 0 gris, 2 RGB, 3 paleta, 4 gris+alfa, 6 RGBA.
const CANALES = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

// Devuelve { ancho, alto, rgba } (Uint8Array, 4 bytes por píxel). Lanza un error si el
// formato no está soportado (16 bits, menos de 8 bits o entrelazado).
export function leerPng(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (!buf.subarray(0, 8).equals(FIRMA)) throw new Error('no es un PNG');
  let pos = 8;
  let ihdr = null;
  let paleta = null;
  let trns = null;
  const idat = [];
  while (pos < buf.length) {
    const largo = buf.readUInt32BE(pos);
    const tipo = buf.toString('ascii', pos + 4, pos + 8);
    const datos = buf.subarray(pos + 8, pos + 8 + largo);
    if (tipo === 'IHDR') {
      ihdr = { ancho: datos.readUInt32BE(0), alto: datos.readUInt32BE(4), bits: datos[8], color: datos[9], entrelazado: datos[12] };
    } else if (tipo === 'PLTE') paleta = datos;
    else if (tipo === 'tRNS') trns = datos;
    else if (tipo === 'IDAT') idat.push(datos);
    else if (tipo === 'IEND') break;
    pos += 12 + largo;
  }
  if (!ihdr) throw new Error('PNG sin IHDR');
  const { ancho, alto, bits, color, entrelazado } = ihdr;
  const canales = CANALES[color];
  if (!canales || bits !== 8 || entrelazado) throw new Error(`PNG no soportado (color ${color}, ${bits} bits${entrelazado ? ', entrelazado' : ''})`);

  const crudo = inflateSync(Buffer.concat(idat));
  const fila = ancho * canales;
  const px = Buffer.alloc(fila * alto);
  for (let y = 0; y < alto; y++) {
    const filtro = crudo[y * (fila + 1)];
    const ent = crudo.subarray(y * (fila + 1) + 1, (y + 1) * (fila + 1));
    const sal = px.subarray(y * fila, (y + 1) * fila);
    const prev = y ? px.subarray((y - 1) * fila, y * fila) : null;
    for (let i = 0; i < fila; i++) {
      const a = i >= canales ? sal[i - canales] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= canales ? prev[i - canales] : 0;
      const x = ent[i];
      sal[i] = filtro === 0 ? x
        : filtro === 1 ? x + a
          : filtro === 2 ? x + b
            : filtro === 3 ? x + ((a + b) >> 1)
              : filtro === 4 ? x + paeth(a, b, c)
                : (() => { throw new Error(`filtro PNG ${filtro} desconocido`); })();
    }
  }

  const rgba = new Uint8Array(ancho * alto * 4);
  for (let p = 0; p < ancho * alto; p++) {
    const o = p * 4;
    const s = p * canales;
    if (color === 3) {
      const idx = px[s];
      rgba[o] = paleta[idx * 3];
      rgba[o + 1] = paleta[idx * 3 + 1];
      rgba[o + 2] = paleta[idx * 3 + 2];
      rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
    } else if (color === 0 || color === 4) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = px[s];
      rgba[o + 3] = color === 4 ? px[s + 1] : trns && trns.readUInt16BE(0) === px[s] ? 0 : 255;
    } else {
      rgba[o] = px[s];
      rgba[o + 1] = px[s + 1];
      rgba[o + 2] = px[s + 2];
      rgba[o + 3] = color === 6 ? px[s + 3]
        : trns && trns.readUInt16BE(0) === px[s] && trns.readUInt16BE(2) === px[s + 1] && trns.readUInt16BE(4) === px[s + 2] ? 0 : 255;
    }
  }
  return { ancho, alto, rgba };
}

// rgb: Uint8Array de ancho × alto × 3. Elige por fila el filtro que mejor comprime.
export function escribirPng({ ancho, alto, rgb }) {
  const fila = ancho * 3;
  const salida = Buffer.alloc((fila + 1) * alto);
  const prueba = Buffer.alloc(fila);
  for (let y = 0; y < alto; y++) {
    const act = rgb.subarray(y * fila, (y + 1) * fila);
    const prev = y ? rgb.subarray((y - 1) * fila, y * fila) : null;
    let mejor = -1;
    let mejorSuma = Infinity;
    for (let f = 0; f <= 4; f++) {
      let suma = 0;
      for (let i = 0; i < fila; i++) {
        const a = i >= 3 ? act[i - 3] : 0;
        const b = prev ? prev[i] : 0;
        const c = prev && i >= 3 ? prev[i - 3] : 0;
        const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (act[i] - pred) & 255;
        prueba[i] = v;
        suma += v < 128 ? v : 256 - v;
      }
      if (suma < mejorSuma) {
        mejorSuma = suma;
        mejor = f;
        salida[y * (fila + 1)] = f;
        prueba.copy(salida, y * (fila + 1) + 1);
      }
    }
    if (mejor < 0) throw new Error('no se pudo filtrar la fila');
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    FIRMA,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(salida, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

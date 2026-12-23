# Achica los escudos de fotos/escudos/ (los baja npm run data:logos desde API-Football).
# Los originales son PNG de 150×150 a color completo (~90 KB); el sitio los muestra a
# 20-72 px. Pasados a paleta de 256 colores con transparencia quedan en ~5 KB sin
# diferencia visible. El nombre y la extensión no cambian: data/*.json sigue igual.
#
# También los de 500×500 de fotos/escudos/grandes/ (npm run data:escudos-grandes).
#
# Uso: python3 scripts/optimizar-escudos.py   (requiere Pillow: pip install pillow)
# Se puede correr siempre: los que ya están en paleta se saltean.

import glob
import io
import os

from PIL import Image

DIR = 'fotos/escudos'

antes = despues = cambiados = 0
for ruta in sorted(glob.glob(os.path.join(DIR, '**', '*.png'), recursive=True)):
    tam = os.path.getsize(ruta)
    with Image.open(ruta) as im:
        if im.mode == 'P':  # ya optimizado
            continue
        q = im.convert('RGBA').quantize(256, method=Image.Quantize.FASTOCTREE,
                                        dither=Image.Dither.FLOYDSTEINBERG)
    buf = io.BytesIO()
    q.save(buf, format='PNG', optimize=True)
    if buf.tell() >= tam:
        continue
    with open(ruta, 'wb') as f:
        f.write(buf.getvalue())
    antes += tam
    despues += buf.tell()
    cambiados += 1
    print(f'  {os.path.basename(ruta)}: {tam // 1024} KB -> {buf.tell() // 1024} KB')

print(f'{cambiados} escudo(s) optimizado(s): {antes // 1024} KB -> {despues // 1024} KB.')

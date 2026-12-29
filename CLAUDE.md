# CLAUDE.md

Sitio estático de fútbol argentino con los colores del club de cada visitante. Publicado en Netlify desde la raíz de `main`: https://hinchadeprimera.netlify.app/

Este archivo es el resumen para trabajar. El detalle está en `README.md` (qué hace cada página) y `docs/MANTENIMIENTO.md` (fuentes de datos, Prode, avisos, rendimiento). Leer ahí solo la sección que toca la tarea.

## Stack

- HTML, Sass y JavaScript con módulos ES, sin frameworks ni bundler. Bootstrap 5 y las fuentes vienen de CDN.
- Node 22 para scripts, tests y funciones de Netlify (`netlify/`), que guardan en Netlify Blobs.
- Textos, comentarios, commits y PRs en español de Argentina.

## Dónde está cada cosa

- `index.html`, `html/`: páginas. `JavaScript/<página>/`: su código. `JavaScript/lib/`: lógica compartida.
- `sass/partials/`: estilos. `css/estilos.css` es compilado.
- `JavaScript/lib/clubes.js`: clubes y colores.
- `scripts/config.mjs`: ligas, copas y correcciones de datos. `scripts/providers/`: ESPN y Promiedos.
- `netlify/functions/` son handlers finos; la lógica va en `netlify/lib/`.
- `scripts/test/`: tests. `scripts/a11y/`: accesibilidad con Playwright.
- `archivo/tomba/`: el sitio anterior, archivado.

## Archivos generados: no editar a mano

| Archivo | Cómo se genera |
|---|---|
| `css/estilos.css` | `npm run sass:compile` |
| `VERSION` en `sw.js` | `npm run sw` |
| Bloque `modulepreload` de `index.html` y `html/partidos.html` | `npm run precarga` |
| `club/`, `fotos/vista-previa/` y sus reglas en `_redirects` | `npm run compartir` |
| `data/` (salvo `data/manual/`) | Workflows de GitHub Actions |

Los workflows hacen commits de datos en `main` varias veces por día: traer `origin/main` antes de empezar y antes de abrir el PR. Un dato mal cargado por la fuente se corrige en `scripts/config.mjs`, no en `data/`.

## Antes de cada commit

Con `npm ci` hecho (sin dependencias falla el test de avisos), en este orden:

```bash
npm run sass:compile     # si cambió sass/
npm run precarga         # si cambió un import
npm run sw               # si cambiaron páginas, estilos, scripts o íconos; siempre al final
npm test
npm run validate:data
npm run compartir:check
```

Si se agrega una página o un módulo que tiene que andar sin señal, sumarlo a la lista `BASE` de `sw.js`.

## Cambios visuales

- Servir con `python3 -m http.server 8000`; con `file://` no cargan los datos. Ese servidor no corre las funciones de Netlify (Prode, avisos).
- Revisar con capturas en celular (375 px) y escritorio (1280 px), y mostrarlas antes de dar el cambio por terminado.
- Abrir con `?equipo=godoy-cruz` para probar con club, o `?equipo=` para probar sin club. Sin ese parámetro, el selector de club tapa la página.
- Usar las variables del club (`$azul`, `$azul-noche`, `$azul-claro` o `--club-*`), no colores fijos.
- El CI exige WCAG A/AA sin fallas y Lighthouse en celular de al menos 90 en Inicio y 85 en Partidos.

## PRs

- Juntar en un solo PR los ajustes de un mismo pedido, en vez de uno por retoque.
- Mergear solo cuando el autor lo pide, con squash y con todos los trabajos del CI terminados en verde: `tests`, `accesibilidad` y `rendimiento`. Tardan unos 2 minutos y `main` se publica sola.
- No saltear ni desactivar tests para que pase el CI.

## Cuidado con

- Prode y avisos guardan datos reales de usuarios en producción. No cambiar el formato de lo guardado sin contemplar lo que ya existe.
- No borrar `vapid` del store `avisos`: todas las suscripciones dejarían de funcionar.
- ESPN y Promiedos no tienen API documentada: si falla una fuente, conservar el último dato bueno. No inventar resultados, jugadores ni fixture.
- El repo es público y se publica su raíz: nada de claves ni datos personales, tampoco en este archivo.

# Archivo: páginas de Godoy Cruz

Contenido escrito a mano solo para el Tomba, que se sacó del sitio cuando pasó a tener tema por club.
No se publica en el menú, en `sitemap.xml` ni en el service worker, y las páginas llevan `noindex`.

| Archivo | Era |
|---|---|
| `html/historia.html`, `html/estadio.html`, `html/jugadores.html`, `html/contacto.html` | Páginas Historia, Estadio, Plantel y Contacto |
| `JavaScript/lib/efemerides.js`, `JavaScript/home/renderEfemeride.js` | "Un día como hoy" de la portada |
| `JavaScript/jugadores.js` | Filtro por posición del plantel |
| `sass/partials/_historia.scss`, `_jugadores.scss` | Estilos de Historia y Plantel (los de Estadio y Contacto siguen en `sass/partials/_contacto.scss`, que usan 404 y Apoyar) |
| `fotos/jugadores/`, `fotos/imagenes/` | Fotos del plantel y del estadio |
| `scripts/test/efemerides.test.mjs` | Tests de las efemérides |

## Cómo volver

- **El sitio entero como era:** el tag `tomba-v1` apunta al último commit solo del Tomba (`git checkout tomba-v1`).
- **Una página suelta:** moverla con su JS, estilos y fotos a la misma ruta sin `archivo/tomba/`, volver a sumar el parcial a `sass/estilos.scss`, el link al menú y la ruta a `BASE` en `sw.js`, y sacarle el `noindex`.

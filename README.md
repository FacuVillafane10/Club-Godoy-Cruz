# Godoy Cruz Antonio Tomba · Sitio de práctica

Sitio web hecho como práctica de maquetación, inspirado en el Club Deportivo Godoy Cruz Antonio Tomba de Mendoza, el club del que soy hincha.

**Ver sitio:** https://facuvillafane10.github.io/Club-Godoy-Cruz/

> Proyecto personal de aprendizaje, **sin relación oficial con el club**. Los nombres, escudos e imágenes pertenecen a sus respectivos dueños.

## Páginas

- **Inicio**: presentación del club y sección *Temporada 2027*: próximo partido, últimos resultados, tabla de posiciones y goleadores, con Godoy Cruz destacado.
- **Jugadores**: plantel con filtro por posición.
- **Estadio**: historia del estadio Feliciano Gambarte.
- **Tienda**: catálogo de indumentaria con carrito de compras que se guarda en `localStorage`.
- **Contacto**: formulario y redes.

## Tecnologías

- HTML5 y CSS3, con estilos escritos en **Sass** y organizados en parciales (`sass/partials/`).
- **Bootstrap 5** para la grilla y los componentes.
- **JavaScript** sin frameworks para el filtro de jugadores y el carrito.
- Diseño adaptable con media queries.
- Publicado con GitHub Pages.

## Cómo correrlo

La página principal lee los datos de `data/*.json` con `fetch`, que no funciona al abrir el archivo con doble clic (`file://`). Hay que servirlo con un servidor local:

```bash
python3 -m http.server 8000   # y abrir http://localhost:8000
```

También sirve la extensión *Live Server* de VS Code. En GitHub Pages funciona sin cambios.

Para modificar los estilos hay que compilar Sass:

```bash
npm install
npm run sass:watch   # compila sass/estilos.scss en css/estilos.css
```

## Datos de la temporada

Los datos viven en `data/` con un formato propio, independiente de la fuente:

| Archivo | Contenido |
|---|---|
| `meta.json` | Temporada, torneo, estado (`ejemplo`, `pretemporada`, `en-curso`, `finalizado`) y fecha de actualización |
| `standings.json` | Una o más tablas (zona, anual, promedios). Con más de una, se muestran pestañas |
| `fixtures.json` | Partidos de Godoy Cruz: programados y finalizados |
| `scorers.json` | `league`: goleadores del torneo; `team`: goleadores del plantel |

Godoy Cruz se identifica por `team.id` (configurado en `JavaScript/home/config.js`), no por nombre.

Antes de publicar cambios en los datos:

```bash
npm run validate:data
```

Por ahora los datos son **de ejemplo** (el torneo 2027 todavía no empezó). En la siguiente fase un workflow de GitHub Actions los va a actualizar automáticamente desde una API.

### Estructura del código

```
JavaScript/home/
  config.js          id del equipo, ruta de los datos, zona horaria
  dataService.js     lectura de los JSON (si uno falla, el resto se muestra igual)
  dom.js             helpers de DOM y formato de fechas
  render*.js         un módulo por bloque de la sección
  index.js           punto de entrada
scripts/validate-data.mjs   validación del formato y coherencia de los datos
sass/partials/_datos.scss   estilos de la sección
```

# Primera · Sitio de práctica

Sitio web hecho como práctica de maquetación: tabla, partidos y goleadores de la Primera argentina, **con los colores del club de quien lo visita**. Empezó como el sitio de Godoy Cruz Antonio Tomba, el club del que soy hincha (lo de esa época está en `archivo/tomba/` y en el tag `tomba-v1`).

**Ver sitio:** https://hinchadeprimera.netlify.app/

<p align="center">
  <img src="docs/captura-escritorio.png" alt="Inicio en una computadora, con Godoy Cruz elegido: escudo, accesos y el próximo partido contra Racing" width="64%" />
  <img src="docs/captura-celular.png" alt="Inicio en un celular: el próximo partido del club con la cuenta regresiva y la fecha 1 del torneo" width="17%" />
  <img src="docs/captura-partidos.png" alt="Partidos en un celular: selector de liga, día con flechas y los partidos de cada liga" width="17%" />
</p>

<p align="center"><sub>Capturas con Godoy Cruz elegido. Cada visitante ve el sitio con los colores de su club.</sub></p>

> Proyecto personal de aprendizaje, **sin relación oficial con los clubes ni con la Liga**. Los nombres, escudos y colores pertenecen a sus respectivos dueños.

## Páginas

- **Inicio**: portada con el escudo y los colores del club elegido, accesos rápidos, próximo partido del club (con cuenta regresiva y Agendar) y sección *Temporada* (últimos resultados del club, tabla de posiciones, goleadores del torneo y del club, con el club destacado). Sin club, se ve la liga sola.
- **Ficha del partido**: al tocar un partido, canal, árbitro, incidencias, estadísticas, formaciones e historial.
- **Partidos**: pestaña del club (fixture de la temporada con sus partidos de Copa Argentina, Libertadores y Sudamericana, campaña y suscripción al calendario) y pestaña *Primera* (todos los partidos del torneo actual, por fecha, con goleadores).
- **Prode**: grupos de amigos que pronostican los partidos de Primera (exacto 3 pts, ganador/empate 1 pt) y comparten una tabla. Aparte de los datos reales. Ver *Prode* más abajo.
- **Avisos al celular** (`html/avisos.html`): una hora antes de que juegue tu club y antes de que cierre el prode si te faltan pronósticos. En iPhone, solo con el sitio en la pantalla de inicio.
- **Simulador** (`html/simulador.html`): qué necesita el club para entrar a octavos, ir a las copas o salvarse, y cómo quedan la tabla, la anual y los promedios con los resultados que se elijan. Los cálculos están en `JavaScript/lib/simulador.js`; las fechas del torneo y del año (`FECHAS`) se revisan cada temporada.
- **Temporadas anteriores** (`html/temporadas.html`): campeones, tablas, eliminatorias, goleadores y resultados de Primera y de la Primera Nacional desde 2023, con el año del club elegido. Cada partido abre su ficha.
- **Apoyá el sitio**: donación por Mercado Pago para quien hace el sitio (el link está en `html/apoyar.html`).

## Club elegido

- La primera visita abre un selector con los escudos de la temporada (botón *Tu club* / *Cambiar club* en el menú para cambiarlo). También se puede elegir *Selección Argentina* (sin club).
- Se guarda en el navegador (`localStorage`): no hay usuarios ni servidor. Un link con `?equipo=<id>` (por ejemplo `?equipo=boca-juniors`) elige el club y queda guardado; sirve para compartir.
- **Página de cada club**: `club/<id>/` (por ejemplo `/club/boca-juniors/`), con el escudo y los colores del club para la vista previa en WhatsApp y redes, y su próximo partido con datos estructurados de Google (`SportsEvent`), para que una búsqueda pueda mostrarlo. Los links `?equipo=<id>` llegan ahí solos (reglas de Netlify en `_redirects`) y abren el sitio con ese club enseguida; entrando directo (desde Google) se ve el partido y un botón al sitio. Las páginas, las imágenes (`fotos/vista-previa/`), las reglas y el sitemap los arma `scripts/build-compartir.mjs`, que corre la corrida de datos de cada hora y el workflow *Vista previa por club* al cambiar los clubes o los escudos.
- Quien tenía instalado el sitio del Tomba sigue con Godoy Cruz sin que se le pregunte (lo detecta por la caché vieja del service worker).
- Colores: `JavaScript/lib/clubes.js` (color principal, dos colores de camiseta y el dibujo de las franjas: bastones, franja, banda, mitad o liso). Son aproximados: si un club se ve raro, se corrige ahí. `npm test` controla que todos se lean bien (contraste AA). Un club que no está en la lista (un ascendido) usa el tema neutro y el escudo de ESPN. La corrida de datos de cada hora lo detecta y abre un issue con la línea para sumarlo (`scripts/clubes-sin-tema.mjs`).
- Los estilos usan variables CSS (`--club-primario`, `--club-oscuro`, `--club-claro`, `--club-c1`, `--club-c2`) a través de `$azul`, `$azul-noche` y `$azul-claro` en `sass/partials/_variables.scss`. Un script corto en el `<head>` de cada página las aplica antes de pintar.

## Tecnologías

- HTML5 y CSS3, con estilos escritos en **Sass** y organizados en parciales (`sass/partials/`).
- **Bootstrap 5** para la grilla y los componentes.
- **JavaScript** sin frameworks (módulos ES).
- Diseño adaptable con media queries.
- Publicado en **Netlify** (sitio estático, más una función para el Prode).

## Cómo correrlo

La página principal lee los datos de `data/*.json` con `fetch`, que no funciona al abrir el archivo con doble clic (`file://`). Hay que servirlo con un servidor local:

```bash
python3 -m http.server 8000   # y abrir http://localhost:8000
```

También sirve la extensión *Live Server* de VS Code. El Prode usa una función de Netlify (ver *Prode* más abajo), que un servidor local como este no corre.

Para modificar los estilos hay que compilar Sass:

```bash
npm install
npm run sass:watch   # compila sass/estilos.scss en css/estilos.css
```

## Datos de la temporada

La página lee `data/*.json` (Primera) y `data/nacional/*.json` (Primera Nacional). Esos archivos no se editan a mano: los generan los workflows de GitHub Actions, que bajan la tabla y los partidos de ESPN y los goleadores de Promiedos, validan y publican solo si algo cambió. Gratis y sin clave.

- **Club elegido**: no hay equipo propio en los datos. El navegador filtra de `fixtures.league.matches` los partidos del club elegido (`JavaScript/lib/club.js`, `vistaDelClub`) y de ahí salen su próximo partido, el tablero con la racha, la campaña, el fixture y sus goleadores. Godoy Cruz conserva además los goleadores de Promiedos en la liga en la que juega.
- **Calendarios**: cada corrida de ESPN genera `data/calendarios/{club}.ics` para todos los clubes (y `data/partidos.ics`, el de siempre, para Godoy Cruz).
- **En vivo**: mientras se juega un partido de cualquiera de las ligas, el navegador consulta el marcador cada 30 segundos.
- **Plantel**: el del club elegido, de Primera o de la Primera Nacional (`data/planteles/`, de Promiedos). Con fotos, solo Godoy Cruz. Historia, estadio y contacto del Tomba están archivados en `archivo/tomba/`.
- **Cuotas** (solo informativas): en Partidos, el interruptor "Ver cuotas", debajo de la lista (apagado por defecto) muestra 1 X 2 de los partidos de Primera y Europa (en los ya empezados o jugados, las de antes del inicio). Las baja el workflow *Cuotas* cada 3 horas de [The Odds API](https://the-odds-api.com/) (plan gratis, secreto `ODDS_API_KEY`) y guarda la mediana entre casas en `data/cuotas.json`, sin nombrar casas ni poner links (`scripts/fetch-cuotas.mjs`).

## Prode

- Es la única parte con servidor: una función de Netlify (`netlify/functions/prode.mjs`, lógica en `netlify/lib/prode-api.mjs`) que guarda grupos y pronósticos en **Netlify Blobs** (store `prode`). Sin login ni claves externas.
- Quien crea un grupo recibe un link (`/html/prode.html?g=<código>`) para mandar por WhatsApp; cada amigo entra con un apodo. Su navegador guarda una clave secreta (en el servidor queda solo el hash) y la página le muestra un código para entrar desde otro celular.
- Al entrar muestra lo último que se vio del grupo (queda en el navegador) y lo actualiza cuando responde el servidor.
- Solo Primera (`data/fixtures.json`). El servidor no acepta pronósticos de partidos empezados y recién ahí muestra los de todos. Los resultados terminados se archivan para no perder puntos cuando el fixture pasa al torneo siguiente.
- Con cada fecha muestra quién la ganó, los pronósticos que faltan (también en el Inicio del celular), cuánto subió o bajó cada uno y un resumen para compartir. Se arma en el navegador con lo que ya manda el servidor.
- Reglas compartidas por la página, la función y los tests: `JavaScript/lib/prode.js`.

Cómo funciona cada fuente, cómo cargar la temporada a mano desde `/admin/` y cómo está organizado el código: [docs/MANTENIMIENTO.md](docs/MANTENIMIENTO.md).

## Autor

Hecho por [Facundo Villafañe](https://github.com/FacuVillafane10).

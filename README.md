# Primera · Sitio de práctica

Sitio web hecho como práctica de maquetación: tabla, partidos y goleadores de la Primera argentina, **con los colores del club de quien lo visita**. Empezó como el sitio de Godoy Cruz Antonio Tomba, el club del que soy hincha (lo de esa época está en `archivo/tomba/` y en el tag `tomba-v1`).

**Ver sitio:** https://clubgodoycruz.netlify.app/

> Proyecto personal de aprendizaje, **sin relación oficial con los clubes ni con la Liga**. Los nombres, escudos y colores pertenecen a sus respectivos dueños.

## Páginas

- **Inicio**: portada con el escudo y los colores del club elegido, accesos rápidos, próximo partido del club (con cuenta regresiva y Agendar) y sección *Temporada* (últimos resultados del club, tabla de posiciones, goleadores del torneo y del club, con el club destacado). Sin club, se ve la liga sola.
- **Partidos**: pestaña del club (fixture de la temporada, campaña y suscripción al calendario) y pestaña *Primera* (todos los partidos del torneo actual, por fecha, con goleadores).
- **Apoyá el sitio**: donación por Mercado Pago para quien hace el sitio (el link está en `html/apoyar.html`).

## Club elegido

- La primera visita abre un selector con los escudos de la temporada (botón *Tu club* / *Cambiar club* en el menú para cambiarlo). También se puede elegir *Sin club*.
- Se guarda en el navegador (`localStorage`): no hay usuarios ni servidor. Un link con `?equipo=<id>` (por ejemplo `?equipo=boca-juniors`) elige el club y queda guardado; sirve para compartir.
- Quien tenía instalado el sitio del Tomba sigue con Godoy Cruz sin que se le pregunte (lo detecta por la caché vieja del service worker).
- Colores: `JavaScript/lib/clubes.js` (color principal, dos colores de camiseta y el dibujo de las franjas: bastones, franja, banda, mitad o liso). Son aproximados: si un club se ve raro, se corrige ahí. `npm test` controla que todos se lean bien (contraste AA). Un club que no está en la lista (un ascendido) usa el tema neutro y el escudo de ESPN.
- Los estilos usan variables CSS (`--club-primario`, `--club-oscuro`, `--club-claro`, `--club-c1`, `--club-c2`) a través de `$azul`, `$azul-noche` y `$azul-claro` en `sass/partials/_variables.scss`. Un script corto en el `<head>` de cada página las aplica antes de pintar.

## Tecnologías

- HTML5 y CSS3, con estilos escritos en **Sass** y organizados en parciales (`sass/partials/`).
- **Bootstrap 5** para la grilla y los componentes.
- **JavaScript** sin frameworks (módulos ES).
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

La página lee `data/meta.json`, `standings.json`, `fixtures.json` y `scorers.json`, y ofrece `data/calendarios/{club}.ics`. Esos archivos no se editan a mano: los genera la **fuente activa**, que se elige en `scripts/config.mjs` (`source`).

### Fuente automática: ESPN (activa)

El workflow **Datos desde ESPN** corre cada hora, baja de la fuente pública de ESPN la tabla por grupos y todos los partidos de la liga en el año, valida y publica solo si algo cambió. Gratis y sin clave. No hay equipo propio: el sitio filtra en el navegador los partidos del club elegido.

**Partidos de la liga.** Se bajan todos los partidos de la temporada (`fixtures.league.matches`, cada uno con su `tournament`: `apertura`, `clausura`…; `fixtures.league.tournament` es el actual). De ahí salen el fixture, la campaña y los goleadores de cada club (contados con los goles de cada partido, sin los en contra) y la pestaña *Primera* (solo el torneo actual). ESPN no acepta rangos de fechas, así que se piden día por día; los días terminados quedan en `data/cache/espn-liga.json` y no se vuelven a pedir (cada hora solo se consultan los días recientes y los que vienen). La primera corrida de cada año baja todo (unos 150 pedidos).

**Goleadores: a mano.** Los del torneo de ESPN no coinciden con los reales, así que salen de la carga manual del año (`data/manual/temporada-AAAA.json`, sección `goleadores`), que se edita desde el panel `/admin/` copiando de Promiedos. Al guardar, el workflow corre enseguida y los publica en 1 o 2 minutos. Si el archivo del año no existe o tiene `"ejemplo": true`, la sección queda vacía. Para volver a los de ESPN: `goleadores: 'espn'` en `scripts/config.mjs`.

- Es una fuente **no oficial ni documentada**: ESPN la puede cambiar sin aviso. Si pasa, el workflow falla (GitHub avisa por mail) y el sitio sigue con los últimos datos. Mientras tanto se puede pasar a la carga manual con `source: 'manual'`.
- No hay tabla anual ni promedios.
- Configuración en `scripts/config.mjs` → `espn`: liga, franjas de la tabla (ESPN no las informa: revisarlas al empezar cada torneo) y el aviso de cada año. La temporada la toma de ESPN; para forzar una, `season`.
- Equipos: `EQUIPOS_ESPN` en `scripts/providers/espn.mjs` relaciona el id de ESPN con el código y nombre del sitio (y su escudo en `fotos/escudos/`). Un equipo que no está ahí (por ejemplo un ascendido) se muestra igual, con el nombre y el escudo de ESPN.
- Probar sin publicar: Actions → *Datos desde ESPN* → *Run workflow* → `dry-run`. Cada PR que toca el adaptador hace esa prueba sola.

### Carga manual (respaldo)

Con `source: 'manual'`, todos los datos salen de un archivo por temporada, por ejemplo `data/manual/temporada-2027.json` (el activo se elige con `manualFile`). Con ESPN activo, de la carga manual solo se publican los goleadores.

### Cómo actualizar la carga manual después de cada fecha

**Desde el panel de carga (pensado para el celular):** <https://clubgodoycruz.netlify.app/admin/>

Es [Sveltia CMS](https://sveltiacms.app/), gratis: un formulario que edita `data/manual/` y guarda con un commit en `main`. Configuración en `admin/config.yml`.

1. *Primera vez:* crear un token en GitHub → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*. En *Repository access* elegir solo `Club-Godoy-Cruz`; en *Permissions* → *Contents*: *Read and write*. Ponerle vencimiento (por ejemplo un año). El token no se comparte con nadie ni se pega en ningún chat: va solo en el panel.
2. Abrir el panel, tocar *Sign In Using Access Token* y pegar el token. Queda guardado en ese navegador. Para verlo en español: menú de la cuenta (arriba a la derecha) → *Settings* → *Language* → *Español*.
3. *Temporadas* → la temporada → *Partidos del Tomba*: abrir el partido, poner el resultado (por ejemplo `2-1`) y tocar *Guardar*. Lo mismo con la tabla y los goleadores.
4. En uno o dos minutos el workflow *Generar datos de la temporada* valida y publica. Si algo está mal, el workflow falla (GitHub avisa por mail), el detalle está en *Actions* y el sitio sigue con los datos anteriores.

Si se pierde el celular o se filtra el token, se revoca en la misma página de GitHub donde se creó.

**Desde la web de GitHub:**

1. Abrir `data/manual/temporada-2027.json` en GitHub y tocar el lápiz (*Edit*).
2. Hacer los cambios (ver abajo) y confirmar con *Commit changes* directo en `main`.
3. El workflow *Generar datos de la temporada* valida la carga y publica los datos en uno o dos minutos. Si hay un error, el workflow falla (aparece una cruz roja en el commit), el detalle está en *Actions* y el sitio sigue mostrando los datos anteriores.

**Desde la computadora:**

```bash
npm run data:build     # valida y genera data/
```

### Qué cargar

> La carga manual es de cuando el sitio era solo del Tomba: tiene un equipo propio (`equipoPropio`) y sus partidos. Con `source: 'manual'` el sitio muestra tabla y goleadores del torneo, y el fixture solo para el club de `equipoPropio`; los demás clubes ven un aviso. Con ESPN (lo normal) solo se usan los `goleadores`.

| Sección | Qué es | Ejemplo |
|---|---|---|
| `equipos` | Código de 3 letras → nombre. Los códigos se usan en el resto del archivo | `"GOD": "Godoy Cruz"` |
| `tablas` | Una o más tablas (zona, anual, promedios), **en el orden oficial**. Los puntos se calculan (3 por ganado, 1 por empate); para una quita de puntos agregar `"pts"` | `{ "equipo": "GOD", "pj": 8, "g": 4, "e": 3, "p": 1, "gf": 12, "gc": 6 }` |
| `tablas` (promedios) | Tabla de promedios: `"tipo": "promedios"`, `"temporadas"` con los años y, en cada fila, los puntos de cada temporada en ese orden y los partidos jugados en total. Puntos totales y promedio se calculan (3 decimales, redondeo al par como las tablas publicadas). La última temporada se controla contra la tabla anual | `{ "equipo": "BOC", "pj": 105, "puntos": [67, 62, 63] }` |
| `tablas[].zonas` | Franjas de colores: `clasifica`, `descenso` u `otro` | `{ "desde": 1, "hasta": 8, "tipo": "clasifica", "texto": "Clasifica a octavos" }` |
| `partidos` | Solo los de Godoy Cruz. `dia` en hora argentina; `resultado` en `null` hasta que se juegue. Para casos especiales, `"estado"`: `postergado`, `suspendido` o `en-juego` | `{ "fecha": "Fecha 9", "dia": "2027-03-21 22:00", "local": "GOD", "visitante": "RAC", "resultado": "2-1", "estadio": "Malvinas Argentinas" }` |
| `goleadores` | Goleadores del torneo; los de Godoy Cruz se destacan solos | `{ "jugador": "Agustín Auzmendi", "equipo": "GOD", "goles": 5, "penales": 1, "pj": 8 }` |
| `goleadoresTomba` | Goleadores del plantel | `{ "jugador": "Santino Andino", "goles": 3, "pj": 8 }` |
| `equipoPropio` | Código de Godoy Cruz en `equipos`. **`null` si Godoy Cruz no juega el torneo**: la página muestra solo tablas y goleadores, y `partidos` y `goleadoresTomba` quedan vacíos | `"equipoPropio": "GOD"` |
| `estado` | Opcional: `pretemporada`, `en-curso` o `finalizado`. Si no se pone, se deduce de los partidos; con `equipoPropio: null` es obligatorio | `"estado": "finalizado"` |
| `ejemplo` / `aviso` | `ejemplo: true` marca los datos como de ejemplo (**borrarlo al cargar datos reales**). `aviso` muestra un cartel con el texto que se escriba | `"aviso": "Godoy Cruz no participó de este torneo"` |

El orden de los goleadores no importa: se ordenan por goles y los empatados comparten puesto.

### Controles automáticos

- **Errores** (no se publica nada): un código de equipo que no está en `equipos`, un resultado o un día mal escritos, una fecha repetida, un partido que no es de Godoy Cruz, números que no cierran (G+E+P distinto de PJ).
- **Advertencias** (se publica igual): la fila de Godoy Cruz no coincide con sus partidos cargados, o un equipo tiene más puntos que el de arriba.
- Errores comunes de JSON: una coma de más después del último elemento de una lista, o una coma de menos entre dos elementos.

### API-Football (inactivo)

`scripts/fetch-data.mjs` puede descargar los mismos datos desde [API-Football](https://www.api-football.com/), pero el plan gratuito solo permite las temporadas 2022 a 2024. Con un plan pago alcanza con cargar el secret `API_FOOTBALL_KEY` y volver a activar el `schedule` en `.github/workflows/update-data.yml`. El workflow se puede correr a mano en modo `probe` para ver qué cubre la cuenta.

```bash
npm test               # tests de la carga manual y del adaptador de la API (sin red)
npm run validate:data  # valida data/
```

### Partidos y calendario

`html/partidos.html` muestra el fixture completo del club elegido (próximos y jugados), la campaña y cada partido con su cancha. Cada corrida de datos genera `data/calendarios/{club}.ics` para cada equipo de la temporada: la página ofrece suscribirse (los cambios de horario se actualizan solos en el calendario del celular) o agendar un partido suelto. `data/partidos.ics` se sigue generando con los partidos de Godoy Cruz para quien se suscribió cuando el sitio era solo del Tomba. Un partido cargado sin hora (`"dia": "AAAA-MM-DD"`) se muestra como "Hora a confirmar".

### Instalable y sin señal

El sitio se puede instalar en el celular (`manifest.webmanifest`, íconos en `fotos/icono-*.png`) y se ve sin conexión gracias a `sw.js`: páginas, datos, CSS y JS se piden primero a la red y, si no hay señal, se usa la última copia guardada; imágenes y fuentes salen de la copia guardada. Si se agrega un archivo JS o una página nueva, sumarlo a la lista `BASE` de `sw.js`.

Si se cambian estilos o scripts, subir `VERSION` en `sw.js` para que quien tiene el sitio instalado reciba lo nuevo.

### Celular y animaciones

En pantallas de menos de 768 px aparece una barra fija abajo con Inicio, Partidos y el selector de club (`.nav-inferior`, en cada página antes del pie). Las animaciones son pocas: entrada de la portada una vez por visita, fundido al cambiar de página (View Transitions, donde el navegador lo soporta), esqueletos mientras cargan los datos y respuesta al tocar botones. Con "reducir movimiento" activado en el teléfono no se anima nada.

### Escudos

Los escudos están en `fotos/escudos/{CÓDIGO}.png` (el código de `equipos` en la carga manual). Se bajan una sola vez desde API-Football con el workflow **Bajar escudos** (Actions → Run workflow): usa 1 consulta del plan gratuito, guarda los que faltan, regenera `data/` y publica el commit. Si entra un equipo nuevo, se vuelve a correr.

**Temporada 2027:** descendieron Aldosivi y Estudiantes de Río Cuarto; ascienden Godoy Cruz (`GOD`) y el ganador entre Colón (`COL`) y Deportivo Madryn (`DMA`), que todavía no se definió. Tabla y partidos los trae ESPN (el ascendido aparece solo, con nombre y escudo de ESPN). `temporada-2027.json` tiene los 29 equipos confirmados y está vacío para cargar los goleadores: si un goleador es del ascendido, agregar antes su código en `equipos` (por ejemplo `"COL": "Colón"`).

La relación código → equipo de la API está en `scripts/lib/escudos.mjs` (nombres posibles o `id`). Si un nombre no coincide o coincide con más de uno, ese equipo queda sin escudo y el log del workflow muestra candidatos; se corrige ahí y se vuelve a correr. Un equipo sin escudo se muestra solo con el nombre.

### Estructura del código

```
JavaScript/home/
  config.js          ruta de los datos, zona horaria
  dataService.js     lectura de los JSON (si uno falla, el resto se muestra igual)
  dom.js             helpers de DOM y formato de fechas
  render*.js         un módulo por bloque de la sección
  index.js           punto de entrada
JavaScript/lib/
  clubes.js          colores de cada club
  club.js            club elegido (localStorage, ?equipo=), tema y datos del club
  sitio.js           encabezado, pie y selector de club (en todas las páginas)
scripts/
  config.mjs                archivo de carga manual y configuración de la API
  build-data.mjs            carga manual → valida → escribe data/
  fetch-data.mjs            API-Football → valida → escribe data/ (inactivo)
  fetch-logos.mjs           baja escudos a fotos/escudos/ (workflow manual)
  providers/manual.mjs      convierte el formato de carga al de data/
  providers/apiFootball.mjs único archivo que conoce el formato de la API
  lib/                      validación y escritura compartidas
  test/                     tests (sin red ni API key)
```

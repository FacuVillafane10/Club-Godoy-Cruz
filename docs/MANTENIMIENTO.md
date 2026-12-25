# Mantenimiento del sitio

Guía de cómo se actualizan los datos, cómo se carga la temporada a mano y cómo está organizado el código. La presentación del proyecto está en el [README](../README.md).

## Datos de la temporada

La página lee `data/meta.json`, `standings.json`, `fixtures.json` y `scorers.json` (y `partidos.ics` cuando juega el Tomba). Esos archivos no se editan a mano: los genera la **fuente activa**, que se elige en `scripts/config.mjs` (`source`).

### Fuente automática: ESPN (activa)

El workflow **Datos desde ESPN** corre cada hora, baja de la fuente pública de ESPN la tabla por grupos y los partidos de Godoy Cruz del año, valida y publica solo si algo cambió. Gratis y sin clave.

**Europa (solo tabla y partidos).** Premier League, LaLiga, Serie A, Bundesliga y Ligue 1 se bajan de ESPN a `data/europa/{liga}/` (`scripts/config.mjs`, `teamId: null`: sin fixture de equipo, goleadores ni calendario). El sitio las muestra en Partidos, grupo «Europa»: tabla arriba y partidos por fecha; no entran al Inicio ni se filtran por club. La primera corrida baja la temporada entera (~150 consultas por liga, el timeout del workflow es de 20 min); después el caché por día deja unas 5 por liga y hora. Las franjas de la tabla (Champions, descenso) no se informan. Para probar una: `DATA_LIGAS=premier node scripts/fetch-data.mjs --dry-run`.

**Dos ligas argentinas.** Se publican la Liga Profesional (`data/`) y la Primera Nacional (`data/nacional/`), con los mismos archivos; la lista está en `scripts/config.mjs` → `ligas` (liga de ESPN, página de Promiedos, franjas y avisos de cada una). Cada liga se baja por separado: si una falla, la otra se publica igual y la corrida queda en rojo. El sitio muestra las dos: en el inicio, un selector Primera / Nacional arriba de la temporada (abre en la liga del Tomba), y en Partidos una pestaña por liga. El próximo partido, los resultados del Tomba y el calendario `data/partidos.ics` salen de la liga en la que juega (la dirección del calendario no cambia aunque cambie de liga). Para bajar una sola: `DATA_LIGAS=nacional node scripts/fetch-data.mjs --dry-run`.

**Copas (ESPN).** Copa Argentina, Libertadores y Sudamericana se bajan de ESPN (`scripts/providers/espn-copa.mjs`) a `data/copas/{copa}/`: un pedido trae el año entero, sin caché por día. Se configuran en `scripts/config.mjs` → `copas` (con `espn`; `zonas` son las franjas de cada grupo, revisarlas cada año) y en `JavaScript/home/config.js` (`copa: true`). Cuando una edición termina y ESPN ya tiene la siguiente, pasa sola.

- **Los partidos de copa se suman a los del club** (`JavaScript/lib/copas.js`): portada, racha, pestaña del club y calendario. La campaña y los goleadores cuentan solo la liga. Solo se suman copas de la misma temporada que la liga.
- **Cruces sin día:** ESPN les pone una fecha de relleno (`timeValid: false`). Van aparte, en `fixtures.league.sinFecha` con `date: null`, y se ven como «Con día a confirmar»; nunca como próximo partido ni en el calendario.

**Sin club: la Selección.** Sin club elegido el sitio usa `SELECCION` (`JavaScript/lib/clubes.js`): celeste, blanco y dorado, con el emblema de la AFA (`fotos/afa.webp`, sacado del logo de la Primera Nacional en ESPN). Si se cambian los colores, cambiar también los de respaldo de `_variables.scss`, el `theme-color` de las páginas y `manifest.webmanifest`: lo controla `scripts/test/clubes.test.mjs`. Un club sin tema sigue con el neutro gris.

**Promiedos: hora y respuestas incompletas.** La API da la hora del país de quien pide, así que se le pide siempre con `country_id=AR` (`createClient` en `promiedos.mjs`). Además, por momentos contesta con fechas vacías o a medias: `descargarRondas` junta varias vueltas. Si igual faltan partidos, en la Primera Nacional se guardan los números de fecha confirmados y el resto se completa en la corrida siguiente; en el fixture provisorio de la Liga Profesional queda el ya publicado.

**Copas (Promiedos).** El Trofeo de Campeones no está en ESPN: se baja de Promiedos (`scripts/providers/promiedos-copa.mjs`) a `data/copas/trofeo-de-campeones/`, con los mismos archivos que una liga pero sin tabla ni goleadores. Se configura en `scripts/config.mjs` → `copas` (página de la copa en Promiedos) y en `JavaScript/home/config.js` (grupo `copas`). Se corre en el mismo workflow, cada hora: si falla, las ligas se publican igual. Las ligas de cada fase salen de `games.filters` de la página; los horarios de Promiedos vienen 3 horas atrás y se convierten a hora argentina. Estados: `status.enum` 1 = programado, 3 = terminado, otro = en juego (el 2 no se pudo comprobar con un partido en vivo: revisarlo en la primera corrida con uno). No tiene marcador en vivo cada 30 s (eso es solo de ESPN): se actualiza con la corrida horaria. Para sumar otra copa: agregarla a `copas` y a `CONFIG.ligas`. Probar: `NODE_USE_ENV_PROXY=1 DATA_LIGAS=trofeo-campeones node scripts/fetch-data.mjs --dry-run`.

**Marcador en vivo.** `data/` se actualiza una vez por hora, pero mientras hay un partido en juego (o desde 10 minutos antes del horario y hasta 4 horas después) la página le pide el marcador directo a ESPN cada 30 segundos, desde el navegador: resultado, goles, estado y minuto, en el inicio y en Partidos. No escribe nada ni hace commits; si ESPN no responde, queda lo de `data/`. Código en `JavaScript/lib/envivo.js`; la lectura de cada partido de ESPN está en `JavaScript/lib/espn-partido.js`, compartida con el workflow para que los dos la interpreten igual. Solo con datos de ESPN (no con la carga manual).

**Partidos de la liga.** Además de los del Tomba, se bajan todos los partidos del torneo actual (`fixtures.league`): la página de Partidos los muestra cuando el Tomba no juega. ESPN no acepta rangos de fechas, así que se piden día por día; los días terminados quedan en `data/cache/espn-liga.json` y no se vuelven a pedir (cada hora solo se consultan los días recientes y los que vienen). La Primera Nacional es un torneo anual (`anual: true` en `scripts/config.mjs`): se baja toda la temporada (fase regular, final por el ascenso y reducido), no solo la etapa en curso. ESPN no informa el número de fecha: en la Liga Profesional se calcula por el orden de los partidos; en la Nacional, donde los postergados confunden ese cálculo, se toma de Promiedos (la página de la liga lista las fechas y su API, `api.promiedos.com.ar`, da los partidos de cada una; los equipos que se llaman distinto en cada fuente se cruzan por los partidos). Las fechas quedan en el caché y solo se vuelven a pedir si aparece un partido nuevo. Si Promiedos falla, se calculan por orden y la corrida muestra un aviso.

**Descensos.** Promiedos marca el de los promedios pero no el de la tabla anual: lo agrega `marcarDescensos` (`promiedos.mjs`) con `descensoAnual` de `scripts/config.mjs` (1 en 2027; revisar el reglamento cada temporada). Si el último es el mismo en las dos tablas, baja por promedios y el otro descenso pasa al anteúltimo de la anual (Estatuto AFA, art. 93). El sitio no pinta el descenso en un equipo con 0 partidos.

**Goleadores, tabla anual y promedios: desde Promiedos.** La tabla anual y los promedios (con sus franjas: copas y descenso) salen de la página de la liga y se agregan a las tablas de ESPN; si la página de la liga no las tiene (por ejemplo en la Primera Nacional), no se agregan. Los goleadores: Los de ESPN no coinciden con los reales, así que en la misma corrida de cada hora se bajan de Promiedos (`scripts/providers/promiedos.mjs`): los del torneo, de la página de la liga, y los del Tomba, de la página del equipo (solo si juega el torneo). No hay API documentada: se lee el JSON que la página trae adentro (`__NEXT_DATA__`). Los penales no están en la tabla de goleadores de Promiedos: se cuentan de los goles de penal que marcan los partidos de ESPN (`fixtures.json` de la liga), cruzando por jugador ("Ronaldo Martínez" = "R. Martínez"), incluso si cambió de club en el torneo. Si no se puede cruzar con seguridad (por ejemplo, los partidos de ESPN cubren menos goles que los de Promiedos), ese goleador queda sin penales y la corrida lo lista. Si Promiedos falla o cambia la página, la tabla y los partidos se actualizan igual, quedan los goleadores, la tabla anual y los promedios ya publicados, y la corrida muestra un aviso (*warning*) en Actions; en los PR la prueba falla. Configuración en `scripts/config.mjs`: `espn.goleadores` (`'promiedos'`, `'manual'` o `'espn'`), la página de Promiedos de cada liga en `ligas` y la del Tomba en `promiedos.equipo`. La carga manual del panel `/admin/` queda como respaldo: para volver a ella, `goleadores: 'manual'`.

**Goles mal asignados.** Si ESPN o Promiedos le dan un gol al jugador equivocado, se corrige en `scripts/config.mjs` → `ligas[].correcciones` (partido de ESPN, minuto, de quién a quién y cuántos goles tienen los dos en Promiedos con el error). Cada corrida lo aplica a los partidos y a los goleadores, sin tocar la caché. Si Promiedos cambia esos números (por ejemplo, lo corrigió), esa corrección no se aplica y la corrida muestra un aviso para borrarla. Código en `scripts/lib/correcciones.mjs`.

- Es una fuente **no oficial ni documentada**: ESPN la puede cambiar sin aviso. Si pasa, el workflow falla (GitHub avisa por mail) y el sitio sigue con los últimos datos. Mientras tanto se puede pasar a la carga manual con `source: 'manual'`.
- ESPN no tiene tabla anual ni promedios: salen de Promiedos (ver *Goleadores, tabla anual y promedios*).
- Configuración en `scripts/config.mjs` → `espn`: liga, id de Godoy Cruz en ESPN, franjas de la tabla (ESPN no las informa: revisarlas al empezar cada torneo) y el aviso de cada año. La temporada la toma de ESPN; para forzar una, `season`.
- Cambio de temporada: cuando pasaron dos días del último partido del calendario, cada corrida le pregunta a ESPN por el año siguiente (`temporadaSiguiente` en `scripts/providers/espn.mjs`). Si ya tiene partidos, publica esa temporada aunque el marcador de ESPN siga en la anterior; si no, queda la actual. No hay que tocar nada, salvo revisar las franjas (`zonas`).
- Equipos: `EQUIPOS_ESPN` en `scripts/providers/espn.mjs` relaciona el id de ESPN con el código y nombre del sitio (y su escudo en `fotos/escudos/`). Un equipo que no está ahí (por ejemplo un ascendido) se muestra igual, con el nombre y el escudo de ESPN.
- Probar sin publicar: Actions → *Datos desde ESPN* → *Run workflow* → `dry-run`. Cada PR que toca el adaptador hace esa prueba sola.

### Temporadas anteriores: desde ESPN

`scripts/archivar-temporadas.mjs` guarda cada temporada terminada en `data/archivo/{liga}-{año}.json` (formato en `scripts/lib/archivo.mjs`) y el resumen en `data/archivo/index.json`. Corre dentro de **Datos desde ESPN**: cuando `meta.json` pasa a un año nuevo, archiva el anterior una sola vez. Para rehacer una: `node scripts/archivar-temporadas.mjs primera 2025`.

- Las tablas se calculan con los partidos y se comparan con las de ESPN; si no coinciden, esa temporada no se guarda y la corrida avisa. En el Apertura no hay con qué comparar: ESPN solo guarda la última tabla del año.
- Las quitas de puntos salen de la diferencia entre los puntos ganados y los de la tabla. El dato `deductions` de ESPN no se usa: trae quitas anuladas y le faltan otras.
- Ascensos y descensos salen de en qué categoría está cada club al año siguiente.
- Una fase con un nombre nuevo en ESPN corta con "fase desconocida": sumarla en `faseDe`.

### Plantel: desde Promiedos

El workflow **Planteles desde Promiedos** corre una vez por día y baja el plantel de cada club de Primera y de la Primera Nacional de su página en Promiedos (`scripts/fetch-plantel.mjs`) a `data/planteles/{club}.json`: jugadores con posición, puesto, fecha de nacimiento (la edad se calcula en la página), altura y nacionalidad, y el cuerpo técnico. Publica solo los que cambiaron. Promiedos no tiene números de camiseta ni fotos: una foto de `fotos/jugadores/` (solo Godoy Cruz) se usa si se llama como el jugador (`lucas-arce.jpeg`) o como su apellido (`claa.jpg`); sin foto, la lista muestra sus iniciales. Si un club falla, no tiene plantel en Promiedos o llega con menos de la mitad de los jugadores que había, queda lo ya publicado y la corrida muestra un aviso. Un club de la Nacional que Promiedos y ESPN escriben distinto va en `ID_DEL_SITIO` (`promiedos.mjs`). Para probar sin escribir: `npm run data:plantel -- --dry-run`.

### Carga manual (respaldo)

Con `source: 'manual'`, todos los datos salen de un archivo por temporada, por ejemplo `data/manual/temporada-2027.json` (el activo se elige con `manualFile`). Con ESPN activo, de la carga manual solo se publican los goleadores.

### Cómo actualizar la carga manual después de cada fecha

**Desde el panel de carga (pensado para el celular):** <https://hinchadeprimera.netlify.app/admin/>

Es [Sveltia CMS](https://sveltiacms.app/), gratis: un formulario que edita `data/manual/` y guarda con un commit en `main`. Configuración en `admin/config.yml`. Como el panel guarda un token que escribe en el repo, está protegido: `admin/index.html` carga una versión fija con `integrity` (si unpkg sirve otro archivo, el navegador no lo ejecuta) y `_headers` le pone una CSP que solo deja correr ese script y hablar con GitHub (además, todo el sitio lleva `nosniff`, `Referrer-Policy` y `X-Frame-Options`). **Para actualizar Sveltia:** cambiar la versión en la URL y recalcular el hash con `curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A`; si una versión nueva necesita otro dominio, sumarlo a la CSP de `/admin/*` en `_headers` (lo prueba `scripts/test/headers.test.mjs`).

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

### Accesibilidad

En cada PR, el trabajo `accesibilidad` de `.github/workflows/ci.yml` abre Inicio, Partidos y Prode en Chromium (celular y escritorio; sin club, con Godoy Cruz y en la primera visita con el selector de club abierto) y las revisa con [axe-core](https://github.com/dequelabs/axe-core). Falla con cualquier problema de WCAG 2.x nivel A o AA (contraste, botones o links sin nombre, ARIA, etc.); lo que axe marca solo como buena práctica (orden de títulos, regiones) aparece como aviso en el PR. También controla que el título de la portada diga "Primera Liga Profesional". Para correrlo en la compu:

```bash
npm install
npx playwright install chromium
npm run test:a11y      # scripts/a11y/, levanta un servidor local; necesita red para fuentes y Bootstrap
```

### Rendimiento

En cada PR, el trabajo `rendimiento` de `.github/workflows/ci.yml` mide Inicio y Partidos con [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) (configuración en `lighthouserc.cjs`): celular con conexión lenta simulada, con "Sin club" elegido (`?equipo=`, así no se abre el selector de la primera visita, que hacía variar el puntaje), cinco corridas por página, y toma la del medio. Falla si el puntaje de rendimiento queda por debajo de 90 en Inicio o de 85 en Partidos (Partidos da entre 85 y 92 de una corrida a otra, porque su lista espera a los datos; los mínimos están en `lighthouserc.cjs` y en `scripts/lighthouse/resumen.mjs`). El resumen de la corrida muestra una tabla con el puntaje y las métricas (primer dibujo, LCP, bloqueo, saltos) y, si una página no llega, una anotación con la métrica que más le resta; los informes completos quedan en el artefacto `lighthouse` durante 14 días, y el paso "Detalle de saltos y dibujo principal" (`npm run saltos`) dice qué elemento salta, cuál es el dibujo principal y qué tareas largas hay. El marcador en vivo (ESPN y Promiedos) no se carga en la medición porque cambia según haya partidos. Las páginas se sirven con `scripts/lighthouse/servidor.mjs`, que como Netlify usa HTTP/2 y comprime (con el servidor común de HTTP/1.1 los ~50 pedidos de Partidos hacían cola y el puntaje medía eso). Para correrlo en la compu (necesita Chrome instalado):

```bash
npm install
openssl req -x509 -newkey rsa:2048 -nodes -keyout clave.pem -out cert.pem -days 1 -subj /CN=localhost
LH_CLAVE=clave.pem LH_CERT=cert.pem npm run test:lighthouse   # informes en .lighthouseci/informes/
node scripts/lighthouse/resumen.mjs  # tabla de puntajes
npm run saltos                       # qué salta y qué tarda
```

Lo que lo mantiene arriba del mínimo (si se toca, volver a mirar el puntaje):

- **Sin saltos al cargar.** En el Inicio del celular el duelo y la portada ocupan el mismo alto (`.portada-zona`, 440 px); sin club guardado arranca con la portada y el duelo aparece si hay partido. Mientras cargan los datos, Temporada queda debajo de la primera pantalla: la fecha que aparece antes la empujaba a la vista. El renglón de los botones de liga de Temporada queda reservado. En Partidos la bajada, el partido del club (si hay uno elegido) y la lista (una pantalla) reservan su lugar mientras cargan.
- **Lo principal no arranca transparente.** Lo que entra con una animación desde opacidad 0 no cuenta como dibujado: la portada (`escudo-entra`, `sube`) y los paneles de Partidos (`asoma`) arrancan en 0,3.
- **Módulos y datos de entrada.** `index.html` y `html/partidos.html` tienen un bloque `<link rel="modulepreload">` con todos los módulos que importan (y Partidos, los datos de la primera tanda). Lo arma `npm run precarga` (`scripts/precarga-modulos.mjs`) y `npm test` avisa si quedó viejo: correrlo al sumar o sacar un import.
- **Partidos arma cada panel al mostrarlo**, no todas las ligas de entrada. Si abre en "Todas" espera a todas las ligas (precargadas desde el `<head>`) y dibuja una sola vez; con una liga o el club en la dirección sigue cargando en dos tandas.
- **El selector de la primera visita espera.** En Partidos (`<body data-espera-contenido>`) se abre después de que se dibujan los partidos (`contenidoDibujado()` en `JavaScript/lib/sitio.js`), así sus escudos no se bajan antes.
- **Escudos de ESPN achicados.** Los de 500 px se piden a 80 px al servicio de imágenes de ESPN (`escudoChico` en `JavaScript/home/dom.js`); si no carga, se usa el original.

### Partidos y calendario

`html/partidos.html` muestra el fixture completo de Godoy Cruz (próximos y jugados), la campaña y cada partido con su cancha. `npm run data:build` genera además `data/partidos.ics` cuando el Tomba juega el torneo: la página ofrece suscribirse (los cambios de horario se actualizan solos en el calendario del celular) o agendar un partido suelto. Un partido cargado sin hora (`"dia": "AAAA-MM-DD"`) se muestra como "Hora a confirmar".

### Ficha del partido

Tocar un partido en Partidos (o "Ver ficha" en Inicio) abre una ventana con canal, cancha, árbitro, incidencias, estadísticas, formaciones e historial. No guarda nada en `data/`: el navegador lo pide al abrirla (`JavaScript/lib/ficha.js`; la ventana es `JavaScript/partidos/ficha.js`, que se baja recién ahí). En juego se actualiza cada 30 segundos.

- **ESPN** (`summary`): incidencias, estadísticas, formaciones y árbitro. Se pide desde 2 horas antes. Sus canales son los de Estados Unidos y no se usan.
- **Promiedos** (`games/DD-MM-AAAA` y `gamecenter/{id}`): canal en Argentina e historial. Exige el encabezado `x-ver` (con cualquier valor). El partido se busca por liga (`LIGAS_PROMIEDOS`), día y los dos equipos; ante la duda no se muestra el canal. Si un club se escribe muy distinto en cada fuente, sumarlo a `SINONIMOS`. Al agregar una liga, sumar su id a `LIGAS_PROMIEDOS`.
- Si una fuente falla se muestra lo de la otra, con un aviso.
- ESPN rechaza al Chrome automatizado (403): en las pruebas las respuestas van armadas.

### Instalable y sin señal

El sitio se puede instalar en el celular (`manifest.webmanifest`, íconos en `fotos/icono-*.png`) y se ve sin conexión gracias a `sw.js`, que también hace que cambiar de página no espere a la red:

- **El sitio** (la lista `BASE`: páginas, CSS, JS e íconos) sale siempre de la copia guardada. Cada versión se baja entera al instalarse y reemplaza a la anterior; se ve desde la siguiente página que se abre.
- **Los datos** (`data/*.json`) salen de la copia si tiene menos de 5 minutos; hasta los 30 minutos también, y se actualizan de fondo; más viejos, o si se recarga la página, se piden a la red y se usa la copia solo si no hay señal o tarda más de 4 segundos (`ESPERA_RED`). El marcador en vivo no pasa por acá.
- **Los datos de las otras páginas** (lista `DATOS`, unos 80 KB comprimidos) se bajan de fondo cuando la primera ya está lista.
- Imágenes y fuentes salen de la copia guardada. Una página sin copia y sin señal muestra `offline.html`, no la 404.

En Chrome y Edge, además, al apuntar o tocar un link a Inicio o Partidos la página se arma de antemano (`speculationrules` en `JavaScript/lib/registrar-sw.js`). El prode queda afuera porque al abrirse consulta la API.

Si se agrega un archivo JS o una página nueva, sumarlo a `BASE`.

**Carga de Partidos en dos tandas.** Si abre en "Todas" (sin nada en la dirección o `#todas`) espera a todas las ligas y dibuja una vez. Con otra vista, `html/partidos.html` dibuja primero con las ligas de Argentina y las copas (y la liga o el grupo que nombre la dirección, como `#premier` o `#europa`, así un link compartido abre lo que pide) y baja Europa cuando el navegador queda libre; al llegar se suman al selector y a "Todas" sin perder la vista elegida. La división está en `dividirCarga` / `unirLigas` (`JavaScript/lib/grupos-ligas.js`).

**Al cambiar páginas, estilos, scripts o íconos, correr `npm run sw`** (después de `npm run precarga`, si hizo falta): reescribe `VERSION` en `sw.js` a partir del contenido de esos archivos. Sin eso los visitantes seguirían viendo lo viejo, así que `npm test` falla si no está al día. Los cambios de `data/` no lo necesitan.

### Volver a donde se estaba

Al volver a Inicio, Partidos o Prode desde el menú o con Atrás se sigue en el mismo lugar, con la liga, el día o la pestaña que se había elegido (`JavaScript/lib/lugar.js`, en `sessionStorage`: dura lo que dura la pestaña). Un link a algo puntual (`#tabla`, `#primera`) abre eso; tocar en el menú la sección en la que ya se está la abre desde arriba; cambiar de club borra lo guardado. Lo prueba `scripts/a11y/lugar.test.mjs`.

### Celular y animaciones

**Duelo (portada del celular).** Debajo de 768 px el Inicio abre con el partido partido en dos, cada mitad con el color de un equipo. Debajo van la fecha en una lista sin fondo (5 partidos y «Ver los N partidos») y la temporada sin cajas; las tarjetas que todavía no tienen datos no se muestran (`JavaScript/home/renderDuelo.js`, estilos en `sass/partials/_duelo.scss`). En escritorio siguen el tablero y el bloque del próximo partido. Los colores salen de `coloresDuelo` (`JavaScript/lib/duelo.js`): el local va con su `primario` de `clubes.js` y, si el del visitante se confunde, el visitante usa el color de su camiseta que más se distingue, o blanco. `scripts/test/duelo.test.mjs` controla contraste y distancia en todos los cruces. En el prode los partidos van como en la fecha (renglones sin fondo) y tocar un equipo lo pone ganando y le suma goles (`tocarPronostico`); el puntaje no cambia. Los escudos de la portada son los de 500 px de `fotos/escudos/grandes/` (ESPN, `npm run data:escudos-grandes`, también en el workflow *Bajar escudos*); si falta uno se usa el de 150 px.

En pantallas de menos de 768 px aparece una barra fija abajo con Inicio, Partidos, Estadio, Plantel e Historia (`.nav-inferior`, en cada página antes del pie). Las animaciones son pocas: entrada de la portada una vez por visita, fundido al cambiar de página (View Transitions, donde el navegador lo soporta), esqueletos mientras cargan los datos y respuesta al tocar botones. Con "reducir movimiento" activado en el teléfono no se anima nada.

### Efemérides

"Un día como hoy" de la portada sale de `JavaScript/lib/efemerides.js` (las fechas de Historia). Si hoy no hay ninguna, muestra la próxima. Para sumar una, agregar `{ fecha, texto }` a la lista.

### Escudos

Los escudos están en `fotos/escudos/{CÓDIGO}.png` (el código de `equipos` en la carga manual). Se bajan una sola vez desde API-Football con el workflow **Bajar escudos** (Actions → Run workflow): usa 1 consulta del plan gratuito, guarda los que faltan, regenera `data/` y publica el commit. Si entra un equipo nuevo, se vuelve a correr. Antes de publicar, el workflow los achica con `scripts/optimizar-escudos.py` (paleta de 256 colores: de ~90 KB a ~5 KB, mismo nombre); para hacerlo a mano: `pip install pillow && python3 scripts/optimizar-escudos.py`.

**Temporada 2027:** descendieron Aldosivi y Estudiantes de Río Cuarto; ascienden Godoy Cruz (`GOD`) y Deportivo Madryn (`DMA`, ganó la final del reducido a Colón). Primera ya tiene el Apertura 2027 (tabla única, 15 fechas, los 16 primeros a octavos). La Primera Nacional sigue con 2026 hasta que ESPN publique sus partidos; mientras tanto Aldosivi y Estudiantes (RC) no tienen partidos ni calendario; el campo `liga` de `JavaScript/lib/clubes.js` ya refleja las categorías 2027. `temporada-2027.json` tiene los 30 equipos confirmados y está vacío para cargar los goleadores.

La relación código → equipo de la API está en `scripts/lib/escudos.mjs` (nombres posibles o `id`). Si un nombre no coincide o coincide con más de uno, ese equipo queda sin escudo y el log del workflow muestra candidatos; se corrige ahí y se vuelve a correr. Un equipo sin escudo se muestra solo con el nombre.

### Vista previa por club al compartir

WhatsApp y las redes no ejecutan JavaScript: arman la vista previa con las etiquetas Open Graph del HTML tal como llega. Como el club se elige en el navegador, un link `?equipo=boca-juniors` mostraría la vista previa general. Por eso cada club de `JavaScript/lib/clubes.js` tiene:

- **Una página**, `club/{id}/index.html`: título, descripción e imagen del club para la vista previa, el próximo partido del club y un botón al sitio con el club elegido (`/#equipo={id}`; `JavaScript/lib/club.js` lee `#equipo=` igual que `?equipo=`). Si se llega con `?equipo=` en la dirección (los links de siempre, por la regla de abajo), un script corto abre el sitio enseguida; entrando directo, como desde Google, la página se queda. Ver *Próximo partido en Google y sitemap*.
- **Una imagen** de 1200 × 630, `fotos/vista-previa/{id}.png`: el dibujo de su camiseta (los mismos patrones que el sitio) con el escudo en un círculo blanco. Sin texto: el nombre va en el título de la vista previa.
- **Dos reglas en `_redirects`** (Netlify): `/?equipo={id}` y `/index.html?equipo={id}` van con un 302 a `/club/{id}/?equipo={id}`, así los links de siempre también tienen su vista previa y siguen abriendo el sitio con el club. Un id que no está en la lista (o `?equipo=` vacío) sigue yendo al inicio como antes.

Todo lo arma `scripts/build-compartir.mjs` (`npm run compartir`), sin dependencias: el PNG se escribe con `scripts/lib/png.mjs` y la tarjeta se dibuja en `scripts/lib/tarjeta-club.mjs`. El escudo es el de `fotos/escudos/` y, si el club no tiene uno propio, el de ESPN que trae `data/`. Una imagen se vuelve a dibujar solo si cambió algo del club (la huella está en `fotos/vista-previa/indice.json`); para redibujar todas, `--todos` o subir `VERSION_TARJETA`. Las reglas van entre las marcas del bloque de `_redirects`: lo de afuera se puede editar a mano.

El workflow **Vista previa por club** lo corre solo al cambiar en main `clubes.js`, los escudos o el generador, y publica el commit; también se puede correr a mano. El CI avisa si algo quedó desactualizado (por ejemplo, un color cambiado desde la web de GitHub) y falla solo si una regla lleva a una página que no existe. La dirección del sitio sale del `<link rel="canonical">` de `index.html`: si cambia el nombre en Netlify, se cambia ahí (y en el resto de las páginas) y se vuelve a correr.

**Clubes nuevos en las tablas.** Con cada temporada entran y salen clubes (ascensos y descensos) y los trae solo la corrida de datos de cada hora, que publica con el bot y no corre los tests. Por eso `npm test` no lee las tablas de `data/`: prueba con datos fijos. Un club sin colores en `JavaScript/lib/clubes.js` usa el tema neutro; después de publicar, *Datos desde ESPN* corre `scripts/clubes-sin-tema.mjs` y abre (o actualiza) el issue «Clubes sin colores en clubes.js» con la línea para sumar cada uno, y lo cierra cuando ya no falta ninguno. La misma corrida regenera la vista previa por club en su commit, porque las imágenes usan los escudos de ESPN de las tablas. Un club que dejó las dos ligas queda en `clubes.js` con `liga: 'otra'`, para que sus links `?equipo=` sigan andando. Nacional 2027: entraron Arsenal (Sarandí), Cipolletti, Excursionistas y San Martín (Formosa); salieron Acassuso, Güemes, Nueva Chicago y San Miguel.

WhatsApp y las redes guardan la vista previa de cada link por un tiempo. La dirección de la imagen lleva su huella (`?v=`), así un cambio no queda tapado por la imagen vieja, pero un link ya compartido puede seguir mostrando la vista previa anterior.

### Próximo partido en Google y sitemap

Para que una búsqueda pueda mostrar el próximo partido de un club («Racing Club vs Godoy Cruz, 24 de enero»), la página de cada club (`club/{id}/`) lo muestra en el HTML y lo describe con datos estructurados de Google: un bloque `<script type="application/ld+json">` de tipo [`SportsEvent`](https://developers.google.com/search/docs/appearance/structured-data/event) con los dos equipos, la fecha (solo el día si la hora no está confirmada: no se inventa una), el estado (programado o postergado) y la cancha cuando se sabe. El partido es el próximo del club que no empezó, de las ligas argentinas y las copas (`scripts/lib/proximo-club.mjs`, con `elegirProximo` de la portada). Para que la página dependa solo de `data/`, la hora de referencia es la de los datos más nuevos y no el reloj: así el control del CI no falla solo cuando pasa un partido. Las páginas llevan `<link rel="canonical">` y ya no `noindex`.

Google decide si muestra el partido como resultado especial; para eso pide también la cancha (`location`). Los partidos de ESPN la traen; el fixture provisorio de Promiedos (Apertura 2027 hasta que ESPN lo cargue) no, y esos partidos salen sin cancha. Para probar una página: [Prueba de resultados enriquecidos](https://search.google.com/test/rich-results) con `https://hinchadeprimera.netlify.app/club/godoy-cruz/`.

`sitemap.xml` (al que apunta `robots.txt`) también lo arma `scripts/build-compartir.mjs` (`scripts/lib/sitemap.mjs`): el inicio, cada `html/*.html` sin `noindex` y la página de cada club. Una sección nueva entra sola la próxima vez que corre el script (el workflow *Vista previa por club* corre al cambiar `html/*.html`). Las páginas y el sitemap se regeneran en cada corrida de *Datos desde ESPN* (en el mismo commit que los datos) y en *Vista previa por club*. Si los datos cambian por otro camino (por ejemplo, el workflow manual de API-Football), `npm test` avisa que las páginas no están al día hasta la próxima corrida de cada hora, o hasta correr `npm run compartir`.

Para que Google las encuentre antes, se puede agregar el sitio en [Google Search Console](https://search.google.com/search-console) y enviar el sitemap; no hace falta para que funcione.

### Estructura del código

```
JavaScript/home/
  config.js          id del equipo, ruta de los datos, zona horaria
  dataService.js     lectura de los JSON (si uno falla, el resto se muestra igual)
  dom.js             helpers de DOM y formato de fechas
  render*.js         un módulo por bloque de la sección
  index.js           punto de entrada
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

## Prode

- **Dónde está:** página `html/prode.html` + `JavaScript/prode/`; API `netlify/functions/prode.mjs` → `netlify/lib/prode-api.mjs`; reglas (puntaje, bloqueo, tabla) en `JavaScript/lib/prode.js`. Tests: `scripts/test/prode.test.mjs` (la API se prueba con un store en memoria, sin Netlify).
- **Datos (Netlify → Blobs → store `prode`):** `grupos/<id>` (nombre y jugadores con el hash de su clave), `pron/<grupo>/<jugador>` (pronósticos), `resultados` (archivo de partidos terminados), `cierres` (`{ [matchId]: fecha }`: cuándo se cerró cada partido) y `limites/<día>/<hash>` (grupos creados ese día desde una IP; el hash es SHA-256 de día + IP, la IP no se guarda). Los `limites/` de días pasados no sirven más: se pueden borrar desde el panel cuando se quiera. Los stores anteriores sin `cierres` ni `limites/` andan igual (arrancan vacíos, sin migración). Solo producción usa ese store; cualquier otro deploy (vistas previas de PR, deploys de rama, Preview Server, `netlify dev`) usa uno propio de su deploy (`storeDelProde`), así no escriben grupos ni resultados de producción. Quien creó el grupo lo borra desde la página (*Borrar grupo*: se van el grupo y todos los `pron/<id>/…`); el resto puede *Salir del grupo* (se borran el jugador y sus pronósticos). A mano, desde el panel: borrar `grupos/<id>` y las claves `pron/<id>/…`.
- **Bloqueo:** el servidor lee `/data/fixtures.json` del mismo deploy (lo cachea 1 minuto). Un partido se cierra a su hora de inicio o si su estado deja de ser `programado`/`postergado`; los de hora a confirmar (00:00) se cierran al empezar ese día. **El cierre es definitivo:** la primera vez que el servidor ve un partido cerrado (al abrir cualquier grupo o al guardar) lo anota en `cierres`, y desde ahí no se puede pronosticar y sus pronósticos siguen a la vista aunque ESPN después lo pase a `programado`/`postergado` con fecha nueva. Para reabrir uno a mano (por ejemplo, si se cerró por un dato erróneo), borrar su entrada de `cierres` en el panel.
- **Límites del plan gratis de Netlify:** 125.000 invocaciones de funciones por mes. Cada visita al grupo es 1 invocación; guardar es otra. Frenos contra abuso:
  - **Rate limit de Netlify** (`config.rateLimit` en `netlify/functions/prode.mjs`): 120 pedidos por minuto por IP y dominio (`windowLimit: 120`, `windowSize: 60`, `aggregateBy: ['ip', 'domain']`). Pasado el límite, Netlify responde 429 sin invocar la función y la página muestra *"Demasiados pedidos seguidos. Esperá un minuto y probá de nuevo."*. La página no consulta sola (no hay polling), así que un jugador normal no llega ni cerca; el margen es para varios que comparten IP (wifi, CGNAT de las telefónicas). Netlify aplica el límite con hasta ~10 s de demora, así que una ráfaga corta puede pasar algunos pedidos de más.
  - **Tope de grupos:** 5 grupos nuevos por IP por día (día de Argentina, `MAX_GRUPOS_POR_DIA` en `JavaScript/lib/prode.js`); el sexto recibe 429 *"Ya se crearon 5 grupos desde esta conexión hoy. Probá de nuevo mañana."*. Si Netlify no informa la IP, no se frena.
  - **Tamaños:** 30 jugadores por grupo, apodo de 2 a 20 caracteres.
- **Probar local:** `npx netlify-cli dev` (sirve el sitio y las funciones con Blobs local).
- `@netlify/blobs` 11 pide Node 22.12+ (`netlify.toml`, `NODE_VERSION = "22"`). El sitio sigue sin build.

## Avisos al celular

- **Dónde está:** página `html/avisos.html` + `JavaScript/avisos/` y `JavaScript/lib/avisos.js`; API `netlify/functions/avisos.mjs`; envío `netlify/functions/enviar-avisos.mjs` (programada cada 15 minutos); lógica de las dos en `netlify/lib/avisos.mjs`; recepción en `sw.js` (`push`, `notificationclick`). Tests: `scripts/test/avisos.test.mjs`.
- **Qué avisa:** *juega tu club* (entre 60 y 75 minutos antes, liga o copa) y *cierra el prode* (entre 3 h y 3 h 15 antes del primer partido del día sin pronóstico, uno por día). Los partidos sin hora confirmada no se avisan.
- **De dónde salen los partidos:** `data/agenda.json`, que arma `scripts/build-agenda.mjs` en el workflow *Datos desde ESPN*. Si ese workflow no corre, los avisos salen con la última hora conocida.
- **Datos (Netlify → Blobs → store `avisos`):** `vapid` (claves de envío: se generan solas la primera vez; **no borrarlas**, todas las suscripciones dejan de andar hasta que cada uno vuelva a activarlas), `subs/<hash>` (dirección de envío del navegador, club, grupos y avisos ya mandados) y `limites/<día>/<hash>` (20 suscripciones nuevas por IP por día; la IP no se guarda). Las vistas previas usan un store propio y Netlify no corre ahí la función programada: se puede probar con *Mandame uno de prueba*.
- **Consumo:** la función programada son unas 2.900 invocaciones por mes, haya o no suscriptos. Las suscripciones se leen solo si hay un partido cerca.
- **Si no llegan:** Netlify → Functions → `enviar-avisos` muestra en cada corrida `{ enviados, vencidas, errores, pendientes }`. `pendientes` mayor que 0: no alcanzaron los 20 segundos y siguen en la corrida siguiente.

## Estadísticas de visitas

- **Dónde se ven:** `https://<código>.goatcounter.com`, con la cuenta de GoatCounter. El código está en `CODIGO` (`JavaScript/lib/visitas.js`); vacío, no se cuenta nada.
- **Qué se cuenta:** cada página (sin parámetros: el código de un grupo del prode no se manda) y los toques: abrir una ficha, elegir liga, cambiar de día, prender *Ver cuotas*, activar avisos y crear un grupo del prode. Para sumar otro: `contar('nombre')`, nunca con datos de la persona.
- **Solo en producción:** ni las vistas previas ni la compu de desarrollo cuentan. Para no contar las visitas propias, abrir el sitio una vez en cada navegador con `#no-contarme` al final de la dirección.
- Los bloqueadores de publicidad pueden frenarlo: los números sirven para comparar secciones, no como total exacto.

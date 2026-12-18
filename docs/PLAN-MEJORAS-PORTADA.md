# Tarea: mejoras de rendimiento, accesibilidad y diseño en la portada (Primera · Sitio de un hincha)

> Plan de implementación pensado para que lo ejecute otro desarrollador o un modelo de IA, paso por paso.
> Hallazgos confirmados sobre el código de `main` a diciembre de 2026: los dos bugs del bloque 0 se ven en `css/estilos.css`.
> Implementado en el PR #60 (FacuVillafane10/Club-Godoy-Cruz). El paso 16 está escrito como quedó, no como se propuso al principio: ver ahí el porqué.

## Contexto y reglas
- Sitio estático: HTML + Sass (compilado a `css/estilos.css`, que se commitea) + JS en módulos ES sin frameworks. Se publica en Netlify.
- Compilá los estilos con `npm run sass:compile` y commiteá `css/estilos.css` y `.map`.
- Mantené el estilo del código: nombres y comentarios en español rioplatense; textos siempre con `textContent` vía `el()` de `JavaScript/home/dom.js`, nunca `innerHTML` con datos.
- Los colores del club son variables CSS (`--club-*`): Sass no puede operar con ellas. Nada de `rgba()`, `darken()` ni `mix()` sobre `$azul`, `$azul-noche` o `$azul-claro`. Si hace falta una transparencia, usá `color-mix()`.
- Después de cada bloque corré `npm test`, que tiene que pasar. Para probar, levantá `python3 -m http.server 8000` y mirá `/` sin club, con `?equipo=godoy-cruz` y con `?equipo=boca-juniors`, en 375 px y 1280 px.
- Hacé un commit por paso, con el mensaje en español.

## Bloque 0: bugs (hacer primero)
1. `sass/partials/_main.scss`: la regla `.proximo-nota { … }` y su `a` quedaron anidadas dentro de `.proximo-acciones` porque falta una `}`. En `renderProximo.js` la nota es hermana de las acciones, no hija, así que hoy el selector compilado `.proximo-acciones .proximo-nota` no toca nada. Sacala al nivel raíz como `.proximo-nota`.
2. `_main.scss`, `.tablero-digito`: cambiá `box-shadow: inset 0 -0.5em 0 rgba($azul, 0.07)` por `inset 0 -0.5em 0 color-mix(in srgb, #{$azul} 7%, transparent)`. Hoy compila a CSS inválido y la sombra no se ve.
3. `_headerfooter.scss`, `.sitio-footer`: mové `:focus-visible { … }` debajo de las declaraciones `background`, `color` y `&::before`. Evita el aviso `mixed-decls` de Sass, sin cambio visual.

## Bloque 1: rendimiento
4. **Sacar Bootstrap JS.** En el celular, `.nav-inferior` ya tiene las mismas secciones que el menú hamburguesa.
   - En `index.html`, `html/*.html` y `404.html`: borrá el `<button class="navbar-toggler" …>` y el `<script src="…bootstrap.bundle.min.js">`.
   - Dejá `#menuPrincipal` con `class="collapse navbar-collapse"`: en ≥768 px `navbar-expand-md` lo muestra sin JS, y en el celular `.collapse:not(.show)` lo oculta.
   - `_headerfooter.scss`: borrá las reglas de `.sitio-header .navbar-toggler` y el bloque `@media (max-width: 767.98px) { .sitio-header .navbar-nav … }`, que ya no se usan.
   - No toques `club/*/index.html`: los genera `scripts/build-compartir.mjs`. Verificá con `npm run compartir:check`.
   - Para aceptar: en 375 px el encabezado muestra solo la marca y la barra de abajo sigue andando. En 1024 px el menú se ve entero.
5. **Font Awesome a un sprite SVG propio.**
   - Creá `fotos/iconos.svg` con un `<symbol id="i-NOMBRE" viewBox="…">` por ícono, con los paths de Font Awesome Free 6 (licencia CC BY 4.0: dejá un comentario de atribución arriba del archivo).
   - Íconos que se usan hoy: house, calendar, calendar-days, futbol, table-list, shield, shield-halved, user-shield, users, shirt, running (person-running), ruler-vertical, flag, circle-info, mobile-screen-button, arrow-up-from-bracket y github (brands).
   - Confirmá la lista con `grep -rhoE "fa-[a-z0-9-]+" index.html html 404.html JavaScript`.
   - En `JavaScript/home/dom.js`, agregá y exportá `icono(nombre)`. Devuelve un `<svg class="icono" aria-hidden="true" focusable="false"><use href="{CONFIG.siteRoot}fotos/iconos.svg#i-{nombre}"></use></svg>`, creado con `document.createElementNS('http://www.w3.org/2000/svg', …)`.
   - Cambiá cada `<i class="fa-… fa-X" aria-hidden="true"></i>`: en el HTML por el `<svg>` literal y en el JS por `icono('X')`. Buscalos en `index.html`, `html/*.html`, `404.html`, `JavaScript/lib/instalar.js`, `JavaScript/lib/sitio.js`, `JavaScript/partidos/index.js` y `JavaScript/jugadores.js`.
   - `_headerfooter.scss`: agregá `.icono { width: 1em; height: 1em; fill: currentColor; vertical-align: -0.125em; flex: none; }`. Revisá los selectores que apuntan a `i` (`.acceso i`, `.nav-inferior a i`, `.instalar-pasos .fa-solid`, `.datos-aviso i`) y pasalos a `.icono`.
   - Borrá el `<script src="https://kit.fontawesome.com/…">` de todas las páginas.
   - `sw.js`: sacá `kit.fontawesome.com` y `ka-f.fontawesome.com` de `EXTERNOS`, sumá `'fotos/iconos.svg'` a `BASE` y subí `VERSION` a `'primera-v2'` (el prefijo tiene que seguir siendo `primera-`).
6. **Pintar primero la liga del club.**
   - Hoy `init()` en `JavaScript/home/index.js` espera a `loadLigas()`, que baja los `fixtures.json` de todas las ligas (Nacional pesa 670 KB) antes de mostrar nada.
   - En `JavaScript/home/dataService.js`, agregá `loadLiga(liga, { prioridad })`. Hace lo mismo que `loadAll(l.dir, l)` y le pasa a `fetch` la opción `{ priority: prioridad }` (`'high'` o `'low'`): sumá un segundo parámetro opcional a `loadJson(name, opciones)`.
   - En `init()`:
     - Primero bajá solo `standings.json` de cada liga de `grupo: 'argentina'` (son chicos y el selector de club ya los pide, así que salen de la caché HTTP).
     - Elegí la liga «candidata»: la primera cuyas tablas tengan una fila con `team.id === clubActual()?.id`. Si no hay ninguna, usá `ligas[0]`.
     - Cargá esa liga completa con `prioridad: 'high'` y ejecutá ya todo lo que hoy depende de `principal`: `completarClub`, `pintarClub`, `vistaDelClub`, `dibujarProximo`, `renderTemporada` y `aria-busy="false"`.
     - Después cargá las otras ligas con `prioridad: 'low'`. Cuando lleguen, armá recién ahí `selectorDeLigas(...)` y `seguirEnVivo` para cada una.
     - Si `vistaDelClub` muestra que la candidata no era la del club (`meta.team` es `null` pero el club sí aparece en otra), cambiá a esa liga cuando llegue, sin volver a dibujar si no cambió.
   - Para aceptar: con Godoy Cruz elegido y la red en «Fast 4G» en DevTools, la tabla de Primera aparece antes de que termine de bajar `data/nacional/fixtures.json`.
7. **Imagen principal (LCP) sin parpadeo.**
   - En `index.html`, justo después de `<img … class="portada-escudo" …>`, agregá un `<script>` en línea que lea `localStorage['club-info']`. Si tiene `logo`, que ponga `src = new URL(logo, location.href)` y `alt = 'Escudo de ' + nombre`, todo dentro de `try/catch`, como el script del `<head>`.
   - Agregá `fetchpriority="high"` a esa `<img>`.
   - Con esto `pintarClub()` encuentra el mismo `src` y no vuelve a pintar el escudo genérico.
8. **Cuenta regresiva:** en `renderProximo.js`, ejecutá `actualizar()` dentro del `setInterval` solo si `!document.hidden`. Sumá un único `document.addEventListener('visibilitychange', …)` a nivel módulo que llame a la última `actualizar` registrada cuando la pestaña vuelve a verse.

## Bloque 2: accesibilidad
9. **Link para saltar al contenido y encabezado fijo.**
   - En cada página, como primer hijo de `<body>`: `<a class="saltar" href="#contenido">Saltar al contenido</a>`, y `<main id="contenido" tabindex="-1">`.
   - `_headerfooter.scss`: `.saltar` oculto con la técnica de `visually-hidden` y visible en `:focus`, con `position: fixed; top: .5rem; left: .5rem; z-index: 1100`, fondo `#fff`, color `$tinta`, borde `2px solid $azul` y relleno `.5rem 1rem`.
   - Agregá `html { scroll-padding-top: 5rem; }`, que es más o menos el alto del encabezado fijo con la franja. Así el acceso «Tabla» (`#temporada`) no queda tapado.
10. **Regiones `aria-live`.**
    - `index.html`: sacá `aria-live="polite"` de `<section id="proximo">`. La cuenta regresiva no tiene que anunciarse.
    - `renderTablero.js`: sacá `'aria-live': 'polite'` de `.tablero-partido`.
    - En `index.html`, dentro de `<main>`, agregá `<p id="anuncio" class="visually-hidden" role="status"></p>`.
    - En `renderTablero`, cuando un partido en vivo cambia de resultado, escribí ahí un texto corto: `Gol. ${home} ${n}, ${away} ${m}` o `Terminó. …` si pasa a `finalizado`. No escribas nada al cargar la página ni cuando el usuario toca una ficha.
11. **El tablero no se reinicia con el vivo.** En `renderTablero.js`:
    - Guardá a nivel módulo el `id` del partido que eligió el usuario (`elegidoId`).
    - En cada llamada, si ese partido todavía está en la racha, abrí el tablero con él en lugar de `partidoDestacado()`. Si hay un partido `en-juego`, ese tiene prioridad.
    - Antes de `replaceChildren`, si el foco estaba en una `.racha-ficha` (`container.contains(document.activeElement)`), guardá su `data-id` y devolvele el foco a la ficha nueva con ese mismo `data-id`.
12. **Orden de títulos.** En `renderStandings.js`, el título de una sola tabla (`el('h3', { class: 'datos-subtitulo' }, …)`) cuelga del `h3` de la tarjeta: pasalo a `h4`. El estilo va por clase, así que no hace falta cambiar el Sass.
13. **Controles con contexto.**
    - `botonVerMas()` en `dom.js`: dale un `id` al contenedor `.recortada` (por ejemplo, `recortada-${contador++}`) y ponele `aria-controls` al botón.
    - En el pie, al link de GitHub con `target="_blank"`, agregale `<span class="visually-hidden"> (se abre en otra pestaña)</span>`.
14. **Contraste.** `#c9d6ea` se usa como texto sobre `--club-oscuro` en `.tablero-cabecera`, `.tablero-goles`, `.tablero-detalle` y `.racha-ayuda`, y hoy no lo controla ningún test. En `scripts/test/clubes.test.mjs`, dentro del bucle por club, agregá `assert.ok(contraste(v['--club-oscuro'], '#c9d6ea') >= 4.5, …)`. Si algún club falla, no cambies el color del club: subí el texto a `#dbe4f2` en el token del paso 15.

## Bloque 3: diseño visual
15. **Juntar los colores sueltos en `_variables.scss`** y reemplazar los valores fijos:
    - `$sobre-oscuro: #c9d6ea`: el texto secundario sobre `$azul-noche` en `_main.scss`.
    - `$ganado: #2e8b57; $empatado: #6b7891; $perdido: #c8102e`. Hoy `_main.scss` y `_datos.scss` los definen dos veces, con dos grises distintos para el empate (`#6b7891` y `#8a94a6`); unificá en `#6b7891`.
    - `$borde-suave: #e3e7ee; $borde-control: #c5ccd8`.
    - `$velo: rgb(10 18 32 / 0.55)`, para los dos `::backdrop`. Hoy `.instalar-dialogo` usa `rgba(6, 42, 87, .6)`, el azul viejo del Tomba.
    - `$radio: 6px`. La identidad del sitio son bloques rectos: dejá `border-radius: 999px` solo en `.acceso` y `.club-ninguno`, y usá `$radio` en `.club-dialogo`, `.club-opcion` e `.instalar-dialogo`, que hoy tiene `0`.
16. **Grilla de «Temporada» sin huecos en escritorio.**
    - Antes había dos filas de Bootstrap con columnas cruzadas (5/7 y después 7/5). Cada fila medía lo que la tarjeta más alta, y quedaban ~400 px vacíos al lado de «Últimos resultados» y de «Goleadores del club».
    - `index.html`: `<div class="row g-4">` pasa a `<div id="temporada-grilla" class="temporada-grilla" data-modo="club">`, y los cuatro `div#col-*` quedan sin clase `col-*`.
    - `_datos.scss`, dentro de `main .temporada`:
      - `.temporada-grilla { display: grid; gap: 1.5rem; align-items: start; }` y `> [hidden] { display: none; }`.
      - En el celular, una sola columna con el orden del HTML (resultados, tabla, goleadores del torneo, goleadores del club).
      - Desde 992 px:
        - `[data-modo='club']`: columnas `1fr 1fr`, áreas `'resultados tabla' 'goleadores tabla' 'goleadores club'`. Es una grilla escalonada: cada tarjeta ocupa las filas que necesita.
        - `[data-modo='liga']`: `1fr 1fr`, `'tabla goleadores'`.
        - `[data-modo='solo-tabla']`: `'tabla'`.
        - Los `grid-area` de `#col-partidos` (resultados), `#col-tabla` (tabla), `#col-goleadores` (goleadores) y `#col-goleadores-club` (club) van **dentro** del media query. Sin `grid-template-areas` (celular), un área con nombre que no existe hace que el navegador cree columnas implícitas de más.
      - No hace falta tocar `.datos-card`: cada tarjeta es la única hija de su `div#col-*`, así que `:last-child` ya le saca el margen de abajo.
    - `JavaScript/home/index.js`: en `renderTemporada` ya no se guardan ni se cambian clases (`clasesOriginales`). Se asigna `$('temporada-grilla').dataset.modo`: `'club'` por defecto, `'liga'` si `meta.team === null` y `'solo-tabla'` si además no hay goleadores. Los `hidden` quedan como estaban.
    - **Por qué no quedó como se propuso al principio.** El plan original era `5fr 7fr` con las áreas `"resultados tabla" "club tabla" "goleadores goleadores"`. Lo medimos en 1280 px antes de cambiar nada:
      - Con «Goleadores del torneo» a todo el ancho, la sección quedaba más alta que antes (~1850 px contra ~1720 con Godoy Cruz).
      - En la columna angosta (`5fr`, ~455 px), los nombres de los goleadores ocupan dos renglones y esa tarjeta pasa de 895 a 1186 px: con Boca, la sección crecía de ~1580 a ~1616 px.
      - Con dos columnas iguales (~546 px) ninguna tabla se corta ni se desborda.
    - Resultado medido en 1280 px: con Godoy Cruz, de ~1720 a ~1344 px de alto; con Boca, de ~1580 a ~1325 px. Sin club y en el celular no cambia nada.
    - Para aceptar: en 1280 px, con un club elegido, «Goleadores del torneo» queda debajo de «Últimos resultados» y «Goleadores del club» debajo de la tabla, sin huecos grandes. Sin club, la tabla y los goleadores quedan lado a lado. En 375 px, el orden es el mismo de antes. Ninguna `.table-responsive` tiene desplazamiento horizontal.

## Fuera de alcance (no hacer)
- No cambies `scripts/` ni el formato de `data/*.json`, salvo el test del paso 14.
- No cambies los colores de `JavaScript/lib/clubes.js`.
- No agregues dependencias de npm.

## Control final
- `npm test`, `npm run validate:data` y `npm run compartir:check` en verde.
- En Lighthouse (móvil), Accessibility tiene que quedar ≥ 95 y Performance no puede bajar respecto de `main`. Anotá los dos valores, antes y después, en la descripción del PR.
- Recorré la página con el teclado, de punta a punta, con Godoy Cruz elegido: link para saltar, menú, accesos, fichas de la racha, Agendar, selector de liga, pestañas de la tabla y «Ver tabla completa».

## Riesgos
- **Paso 4:** en el celular desaparece el menú hamburguesa. «Apoyar» y «Sugerencias» quedan solo en el pie, igual que hoy con el menú cerrado.
- **Paso 5:** subir `VERSION` en `sw.js` borra la caché de quienes tienen la app instalada. La detección de usuarios del sitio viejo del Tomba sigue funcionando porque se mantiene el prefijo `primera-`.
- **Paso 6:** es el cambio de lógica más delicado. Si la liga candidata sale mal (por ejemplo, un club ascendido que todavía no figura en ninguna tabla), la portada cae a la liga que muestra hoy. Probalo con Godoy Cruz, Boca, un club de Nacional y «Sin club».

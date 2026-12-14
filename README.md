# Godoy Cruz Antonio Tomba · Sitio de un hincha

[![CI](https://github.com/FacuVillafane10/Club-Godoy-Cruz/actions/workflows/ci.yml/badge.svg)](https://github.com/FacuVillafane10/Club-Godoy-Cruz/actions/workflows/ci.yml)

Sitio no oficial sobre el club del que soy hincha, con la temporada del Tomba actualizada sola: resultados, tabla, goleadores, plantel y el marcador en vivo cuando juega. Se puede instalar en el celular como una app y se ve sin señal.

**Ver sitio:** https://clubgodoycruz.netlify.app/

<p align="center">
  <img src="docs/captura-escritorio.png" alt="Inicio del sitio en una computadora: escudo, nombre del club y el último partido" width="68%" />
  <img src="docs/captura-celular.png" alt="Inicio del sitio en un celular, con la barra de navegación abajo" width="26%" />
</p>

> Proyecto personal, **sin relación oficial con el club**. Los nombres, escudos e imágenes pertenecen a sus respectivos dueños.

## Qué tiene

- **Datos que se actualizan solos.** Un workflow de GitHub Actions corre cada hora, baja la tabla y los partidos de ESPN y los goleadores y el plantel de Promiedos, los valida y publica solo si algo cambió. Si una fuente falla, el sitio sigue con los últimos datos buenos.
- **Marcador en vivo.** Mientras juega el Tomba, la página consulta el resultado cada 30 segundos desde el navegador.
- **App instalable que funciona sin señal.** Manifest y service worker propios: las páginas y los datos se piden primero a la red y, sin conexión, se muestra la última copia guardada.
- **Calendario.** Los partidos se pueden agendar o suscribir desde el celular (archivo `.ics` que se regenera con cada cambio de horario).
- **Pensado primero para el celular.** Barra de navegación abajo, tablas que muestran lo importante con un botón para ver el resto y animaciones que respetan "reducir movimiento".
- **Accesible y listo para compartir.** HTML semántico, textos alternativos, foco visible, y en cada página título, descripción e imagen para la vista previa en WhatsApp y redes.

## Desafíos que resolví

- **Dos fuentes que no coinciden.** ESPN y Promiedos escriben distinto los nombres ("Ronaldo Martínez" y "R. Martínez") y a veces asignan mal un gol. Los datos se cruzan por jugador y partido, y las correcciones se cargan en un solo lugar sin tocar la caché.
- **Una API sin rangos de fechas.** ESPN no acepta pedir varios días juntos, así que se pide día por día y los días terminados quedan en caché para no volver a pedirlos.
- **Que nada roto llegue al sitio.** Cada corrida valida los datos antes de publicar, y los tests del adaptador corren en CI en cada pull request.

## Tecnologías

- HTML5, CSS3 con **Sass** (parciales en `sass/partials/`) y **Bootstrap 5**.
- **JavaScript** sin frameworks, con módulos ES (`JavaScript/`).
- **Node.js** para los scripts de datos y los tests (`node --test`, sin dependencias).
- **GitHub Actions** para actualizar los datos y correr los tests.
- **Netlify** para publicar: cada push a `main` sale solo y cada PR tiene su vista previa.

## Páginas

- **Inicio:** el último partido en grande, la racha de resultados, el próximo partido con cuenta regresiva, tabla y goleadores.
- **Partidos:** fixture completo por liga, campaña y suscripción al calendario.
- **Estadio:** historia del Feliciano Gambarte y cómo llegar.
- **Plantel:** jugadores con filtro por posición.
- **Historia**, **Contacto** y **Apoyá el sitio**.

## Cómo correrlo

La página lee los datos de `data/*.json` con `fetch`, que no funciona al abrir el archivo con doble clic. Hay que servirlo con un servidor local:

```bash
python3 -m http.server 8000   # y abrir http://localhost:8000
```

Para modificar los estilos hay que compilar Sass:

```bash
npm install
npm run sass:watch   # compila sass/estilos.scss en css/estilos.css
```

Tests y validación de datos:

```bash
npm test
npm run validate:data
```

## Mantenimiento

Cómo funciona cada fuente de datos, cómo cargar la temporada a mano desde el panel `/admin/` y cómo está organizado el código: [docs/MANTENIMIENTO.md](docs/MANTENIMIENTO.md).

## Autor

Hecho por [Facundo Villafañe](https://github.com/FacuVillafane10).

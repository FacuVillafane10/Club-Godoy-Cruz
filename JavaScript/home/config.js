// Configuración de la sección de datos del inicio.
export const CONFIG = {
  // Valor por defecto: el id real se toma de data/meta.json (team.id), que escribe el workflow.
  teamId: 'godoy-cruz',
  // Relativo a este archivo, así funciona desde index.html y desde html/*.html.
  dataPath: new URL('../../data/', import.meta.url).href,
  // Raíz del sitio: las rutas de escudos (fotos/escudos/...) se resuelven desde acá.
  siteRoot: new URL('../../', import.meta.url).href,
  timeZone: 'America/Argentina/Mendoza',
  locale: 'es-AR',
  lastResults: 3,
  scorersLimit: 25,
  // Grupos de la página de Partidos: arriba van estos botones (más Godoy Cruz) y, al elegir
  // uno, abajo aparecen sus ligas. Un grupo sin ligas publicadas no se muestra.
  grupos: [
    { clave: 'argentina', nombre: 'Argentina' },
    { clave: 'europa', nombre: 'Europa' },
    { clave: 'copas', nombre: 'Copas' },
  ],
  // Ligas que se muestran, cada una con sus archivos en data/{dir}. La primera es la de
  // siempre; el Tomba sale de la liga en la que juega (meta.team).
  // - grupo: la clave de su grupo en `grupos`.
  // - sigla: lo que va en el círculo del botón si no hay escudo (o si no carga).
  // - escudo (opcional): imagen de la liga, relativa a la raíz del sitio (fotos/ligas/…).
  // Una liga cuyo meta.json todavía no existe no aparece: se puede agregar acá antes de que el
  // workflow publique sus datos.
  ligas: [
    { clave: 'primera', nombre: 'Primera', dir: '', grupo: 'argentina', sigla: 'LPF', escudo: 'fotos/ligas/primera.webp' },
    { clave: 'nacional', nombre: 'Nacional', dir: 'nacional/', grupo: 'argentina', sigla: 'PN', escudo: 'fotos/ligas/nacional.webp' },
  ],
};

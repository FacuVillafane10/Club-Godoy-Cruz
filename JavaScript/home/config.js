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
  // Ligas que se muestran, cada una con sus archivos en data/{dir}. La primera es la de
  // siempre; el Tomba sale de la liga en la que juega (meta.team).
  ligas: [
    { clave: 'primera', nombre: 'Primera', dir: '' },
    { clave: 'nacional', nombre: 'Nacional', dir: 'nacional/' },
  ],
};

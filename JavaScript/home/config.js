// Configuración de la sección de datos del inicio.
export const CONFIG = {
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
    { clave: 'copas', nombre: 'Copas' },
    { clave: 'europa', nombre: 'Europa' },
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
    // Copas: sin goleadores, y con tablas solo si hay fase de grupos. `copa: true` las deja afuera de
    // la Temporada del Inicio (Primera / Nacional) y suma sus partidos a los del club elegido
    // (JavaScript/lib/copas.js). Son las mismas que DATA_CONFIG.copas (scripts/config.mjs).
    { clave: 'trofeo-campeones', nombre: 'Trofeo de Campeones', dir: 'copas/trofeo-de-campeones/', grupo: 'argentina', copa: true, sigla: 'TC', escudo: 'fotos/ligas/trofeo-campeones.webp', porClub: false, sinGoleadores: true },
    { clave: 'copa-argentina', nombre: 'Copa Argentina', dir: 'copas/copa-argentina/', grupo: 'argentina', copa: true, sigla: 'CA', porClub: false, sinGoleadores: true },
    { clave: 'libertadores', nombre: 'Copa Libertadores', dir: 'copas/libertadores/', grupo: 'copas', copa: true, sigla: 'CL', porClub: false, sinGoleadores: true },
    { clave: 'sudamericana', nombre: 'Copa Sudamericana', dir: 'copas/sudamericana/', grupo: 'copas', copa: true, sigla: 'CS', porClub: false, sinGoleadores: true },
    // Europa: solo tabla y partidos. `porClub: false` = no se filtran por el club elegido.
    // `sinGoleadores`: no tienen goleadores, así que no se pide scorers.json.
    ...[
      ['premier', 'Premier League', 'PL'],
      ['laliga', 'La Liga', 'LL'],
      ['serie-a', 'Serie A', 'SA'],
      ['bundesliga', 'Bundesliga', 'BL'],
      ['ligue-1', 'Ligue 1', 'L1'],
    ].map(([clave, nombre, sigla]) => ({ clave, nombre, dir: `europa/${clave}/`, grupo: 'europa', sigla, escudo: `fotos/ligas/${clave}.webp`, porClub: false, sinGoleadores: true })),
  ],
};

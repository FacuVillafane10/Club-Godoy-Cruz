// Configuración de la sección de datos del inicio.
// Fase 1: teamId pasará a ser el id del proveedor (como string) al conectar la API.
export const CONFIG = {
  teamId: 'godoy-cruz',
  // Relativo a este archivo, así funciona desde index.html y desde html/*.html.
  dataPath: new URL('../../data/', import.meta.url).href,
  timeZone: 'America/Argentina/Mendoza',
  locale: 'es-AR',
  lastResults: 3,
  scorersLimit: 10,
};

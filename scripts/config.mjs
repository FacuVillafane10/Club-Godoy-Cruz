// Configuración de las fuentes de datos. Las variables de entorno permiten probar otra
// liga o temporada sin tocar el archivo (por ejemplo en el workflow de PR).

const envInt = (name) => (process.env[name] ? Number.parseInt(process.env[name], 10) : null);

export const DATA_CONFIG = {
  // Fuente activa: carga manual (data/manual). El adaptador de API-Football
  // queda disponible para cuando haya un plan que cubra la temporada en curso.
  manualFile: process.env.DATA_MANUAL_FILE ?? 'data/manual/temporada-2027.json',

  provider: 'api-football',

  // API-Football: 128 = Liga Profesional Argentina, 129 = Primera Nacional.
  // Verificar con `--probe` antes de cambiar de temporada.
  leagueId: envInt('DATA_LEAGUE_ID') ?? 128,
  season: envInt('DATA_SEASON') ?? 2027,

  // Id de Godoy Cruz en API-Football (confirmado con --probe). Si queda en null,
  // se busca por nombre con una llamada más por corrida.
  teamId: process.env.DATA_TEAM_ID ?? '439',
  teamName: 'Godoy Cruz',
  // Abreviatura propia: tiene prioridad sobre la que se deriva del nombre.
  teamShortName: 'GOD',

  timeZone: 'America/Argentina/Mendoza',
  scorersLimit: 20,
  // Tope de páginas de /players para no gastar la cuota diaria (20 jugadores por página).
  maxPlayerPages: 4,
};

// Configuración de las fuentes de datos. Las variables de entorno permiten probar otra
// liga o temporada sin tocar el archivo (por ejemplo en el workflow de PR).

const envInt = (name) => (process.env[name] ? Number.parseInt(process.env[name], 10) : null);

export const DATA_CONFIG = {
  // Fuente activa de data/:
  // - 'espn': automática, la baja el workflow "Datos desde ESPN" cada hora (gratis, no oficial).
  // - 'manual': data/manual/ (panel /admin/ o GitHub). Es el respaldo si ESPN deja de andar.
  // Con 'espn', build-data solo valida la carga manual y no escribe data/.
  source: process.env.DATA_SOURCE ?? 'espn',

  manualFile: process.env.DATA_MANUAL_FILE ?? 'data/manual/temporada-2026.json',

  espn: {
    league: process.env.DATA_ESPN_LEAGUE ?? 'arg.1', // arg.1 = Liga Profesional, arg.2 = Primera Nacional
    competitionName: 'Liga Profesional',
    teamId: '6756', // Godoy Cruz en ESPN
    // null = la temporada que ESPN tenga como actual. Fijar un año solo para forzar otra.
    season: envInt('DATA_SEASON'),
    scorersLimit: 25,
    // De dónde salen los goleadores (los de ESPN no coinciden con los reales):
    // - 'promiedos': automáticos desde Promiedos (ver `promiedos` abajo). Si Promiedos falla,
    //   quedan los ya publicados.
    // - 'manual': la carga manual del año (panel /admin/).
    // - 'espn': los de ESPN.
    goleadores: process.env.DATA_GOLEADORES ?? 'promiedos',
    // Franjas de las tablas por grupo (formato 2026: los 8 primeros de cada grupo a octavos).
    // ESPN no las informa: revisar al empezar cada torneo.
    zonas: [{ from: 1, to: 8, type: 'clasifica', label: 'Octavos de final' }],
    // Aviso arriba de la temporada, por año.
    avisos: {
      2026: 'Godoy Cruz no jugó la Liga Profesional 2026: vuelve a Primera en 2027.',
    },
  },

  // Páginas de Promiedos para los goleadores (rutas de www.promiedos.com.ar). Tienen que ser
  // de la misma liga que espn.league: Liga Profesional = league/liga-profesional/hc,
  // Primera Nacional = league/primera-nacional/ebj.
  promiedos: {
    liga: process.env.DATA_PROMIEDOS_LIGA ?? 'league/liga-profesional/hc',
    equipo: 'team/godoy-cruz/ihd',
  },

  // API-Football (sin uso: el plan gratuito no cubre la temporada en curso).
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

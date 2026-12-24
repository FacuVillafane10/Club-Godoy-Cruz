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

  // Lo común a las ligas que se bajan de ESPN.
  espn: {
    teamId: '6756', // Godoy Cruz en ESPN
    // null = la temporada que ESPN tenga como actual. Fijar un año solo para forzar otra.
    season: envInt('DATA_SEASON'),
    scorersLimit: 25,
    // De dónde salen los goleadores (los de ESPN no coinciden con los reales):
    // - 'promiedos': automáticos desde Promiedos (con la tabla anual y los promedios). Si
    //   Promiedos falla, quedan los ya publicados.
    // - 'manual': la carga manual del año (panel /admin/); solo para la Liga Profesional.
    // - 'espn': los de ESPN.
    goleadores: process.env.DATA_GOLEADORES ?? 'promiedos',
  },

  // Página del Tomba en Promiedos (goleadores del Tomba, si juega el torneo).
  promiedos: {
    equipo: 'team/godoy-cruz/ihd',
  },

  // Ligas que se publican, cada una en su carpeta. El sitio muestra las dos; el Tomba (próximo
  // partido, sus resultados y el calendario data/partidos.ics) sale de la liga en la que juega.
  // DATA_LIGAS=nacional (o primera) baja solo esa, por ejemplo para una prueba.
  // Las franjas (zonas) ESPN no las informa: revisarlas al empezar cada torneo.
  ligas: [
    {
      clave: 'primera',
      dir: 'data',
      cache: 'data/cache/espn-liga.json',
      espn: {
        league: 'arg.1',
        competitionName: 'Liga Profesional',
        // Formato 2027: sin zonas, todos contra todos (15 fechas); los 16 primeros a octavos.
        nombreTabla: 'Tabla de posiciones',
        // Desciende el último de la tabla anual, además del último de los promedios (reglamento
        // 2027): Promiedos no trae esa franja. Revisar cada temporada; 0 = la anual no desciende.
        descensoAnual: 1,
        zonas: [{ from: 1, to: 16, type: 'clasifica', label: 'Octavos de final' }],
        // Aviso arriba de la temporada, por año.
        avisos: {
          2026: 'Godoy Cruz no jugó la Liga Profesional 2026: vuelve a Primera en 2027.',
        },
      },
      promiedos: 'league/liga-profesional/hc',
    },
    {
      clave: 'nacional',
      dir: 'data/nacional',
      cache: 'data/cache/espn-liga-nacional.json',
      espn: {
        league: 'arg.2',
        competitionName: 'Primera Nacional',
        // Torneo anual: en Partidos va toda la temporada (fase regular, final y reducido).
        anual: true,
        // Formato 2026 (dos zonas de 18): el 1° de cada zona juega la final por el ascenso,
        // del 2° al 8° el reducido y los dos últimos descienden.
        zonas: [
          { from: 1, to: 1, type: 'clasifica', label: 'Final por el ascenso' },
          { from: 2, to: 8, type: 'otro', label: 'Reducido por el segundo ascenso' },
          { from: 17, to: 18, type: 'descenso', label: 'Descenso' },
        ],
        avisos: {},
      },
      promiedos: 'league/primera-nacional/ebj',
      // Goles mal asignados por ESPN y Promiedos (ver scripts/lib/correcciones.mjs). Los goles
      // de "de" y "a" son los que da Promiedos con el error: si cambian, no se aplica y avisa.
      correcciones: [
        {
          partido: '401843625', // Fecha 1: Godoy Cruz - Ciudad de Bolívar
          minuto: "86'",
          de: { espn: 'M. Pino', promiedos: 'Martín Pino', goles: 21 },
          a: { espn: 'V. Poggi', promiedos: 'Vicente Poggi', goles: 7 },
          motivo: 'El gol fue de Poggi; Promiedos y ESPN se lo dan a Pino.',
        },
      ],
    },
    // Las 5 grandes ligas de Europa: solo tabla y partidos (sin teamId no se piden fixture de un
    // equipo ni goleadores), sin calendario .ics ni club propio. Temporada completa (anual).
    ...[
      ['premier', 'eng.1', 'Premier League', 'Inglaterra'],
      ['laliga', 'esp.1', 'La Liga', 'España'],
      ['serie-a', 'ita.1', 'Serie A', 'Italia'],
      ['bundesliga', 'ger.1', 'Bundesliga', 'Alemania'],
      ['ligue-1', 'fra.1', 'Ligue 1', 'Francia'],
    ].map(([clave, league, competitionName, pais]) => ({
      clave,
      dir: `data/europa/${clave}`,
      cache: `data/cache/espn-liga-${clave}.json`,
      calendarios: false,
      espn: { league, teamId: null, competitionName, nombreTabla: `${pais}: ${competitionName}`, anual: true, sinFases: true, goleadores: 'ninguno', zonas: [], avisos: {} },
    })),
  ].filter((l) => !process.env.DATA_LIGAS || process.env.DATA_LIGAS.split(',').includes(l.clave)),

  // Copas (sin goleadores). Con `espn` se bajan de ESPN (scripts/providers/espn-copa.mjs): partidos y,
  // si hay fase de grupos, tablas; `zonas` son las franjas de cada grupo (revisarlas cada año).
  // Con `promiedos` (la página de la copa), las de un solo cruce que ESPN no tiene: solo partidos.
  // DATA_LIGAS=libertadores baja solo esa.
  copas: [
    {
      clave: 'trofeo-campeones',
      dir: 'data/copas/trofeo-de-campeones',
      promiedos: 'league/trofeo-de-campeones/hcif',
    },
    {
      clave: 'copa-argentina',
      dir: 'data/copas/copa-argentina',
      espn: { league: 'arg.copa', competitionName: 'Copa Argentina' },
    },
    {
      clave: 'libertadores',
      dir: 'data/copas/libertadores',
      espn: {
        league: 'conmebol.libertadores',
        competitionName: 'Copa Libertadores',
        zonas: [
          { from: 1, to: 2, type: 'clasifica', label: 'Octavos de final' },
          { from: 3, to: 3, type: 'otro', label: 'Playoffs de la Sudamericana' },
        ],
      },
    },
    {
      clave: 'sudamericana',
      dir: 'data/copas/sudamericana',
      espn: {
        league: 'conmebol.sudamericana',
        competitionName: 'Copa Sudamericana',
        zonas: [
          { from: 1, to: 1, type: 'clasifica', label: 'Octavos de final' },
          { from: 2, to: 2, type: 'otro', label: 'Playoffs' },
        ],
      },
    },
  ].filter((c) => !process.env.DATA_LIGAS || process.env.DATA_LIGAS.split(',').includes(c.clave)),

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

// Lighthouse CI: mide el rendimiento de Inicio y Partidos en cada PR (trabajo `rendimiento` de
// .github/workflows/ci.yml). Ver docs/MANTENIMIENTO.md, "Rendimiento".
//
// - Sirve la raíz del repo (sin build, como Netlify) con scripts/lighthouse/servidor.mjs: HTTP/2
//   y comprimido, como el sitio publicado. Necesita LH_CLAVE y LH_CERT (los crea el workflow).
// - Celular con conexión lenta simulada (lo mismo que muestra PageSpeed Insights primero).
// - Cinco corridas por página; se toma la del medio para que una corrida mala no corte el PR.
// - Falla si el puntaje de rendimiento queda por debajo de 90 en Inicio o de 85 en Partidos
//   (Partidos varía entre 85 y 92 de una corrida a otra: sus partidos dependen de los datos).
// - El marcador en vivo (ESPN y Promiedos) no se carga: depende de si hay partidos y cambia de una
//   corrida a otra. Las fuentes de Google y Bootstrap sí, porque frenan el primer dibujo como en
//   el sitio publicado.
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node scripts/lighthouse/servidor.mjs',
      startServerReadyPattern: 'Sirviendo en',
      // Con ?equipo= (vacío: "Sin club") no se abre el selector de la primera visita: esa ventana
      // tapa la página y, según en qué momento se dibuja, Chrome la cuenta o no como dibujo
      // principal, así que el puntaje saltaba de una corrida a otra.
      url: ['https://localhost:8443/?equipo=', 'https://localhost:8443/html/partidos.html?equipo='],
      numberOfRuns: 5,
      settings: {
        onlyCategories: ['performance'],
        // El certificado del servidor local es de prueba.
        chromeFlags: '--ignore-certificate-errors',
        blockedUrlPatterns: ['*site.api.espn.com*', '*api.promiedos.com.ar*'],
      },
    },
    // Mínimos por página (los mismos que muestra scripts/lighthouse/resumen.mjs).
    assert: {
      assertMatrix: [
        {
          matchingUrlPattern: '/html/partidos\\.html',
          assertions: { 'categories:performance': ['error', { minScore: 0.85, aggregationMethod: 'median-run' }] },
        },
        {
          matchingUrlPattern: '^https://localhost:\\d+/(\\?.*)?$',
          assertions: { 'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }] },
        },
      ],
    },
    upload: {
      // Los informes quedan como artefacto del workflow (no se publican en ningún servicio).
      target: 'filesystem',
      outputDir: '.lighthouseci/informes',
    },
  },
};

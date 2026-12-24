// Lighthouse CI: mide el rendimiento de Inicio y Partidos en cada PR (trabajo `rendimiento` de
// .github/workflows/ci.yml). Ver docs/MANTENIMIENTO.md, "Rendimiento".
//
// - Sirve la raíz del repo con el servidor de Lighthouse CI (sin build, como Netlify).
// - Celular con conexión lenta simulada (lo mismo que muestra PageSpeed Insights primero).
// - Cinco corridas por página; se toma la del medio para que una corrida mala no corte el PR.
// - Falla si el puntaje de rendimiento queda por debajo de 90.
// - El marcador en vivo (ESPN y Promiedos) no se carga: depende de si hay partidos y cambia de una
//   corrida a otra. Las fuentes de Google y Bootstrap sí, porque frenan el primer dibujo como en
//   el sitio publicado.
module.exports = {
  ci: {
    collect: {
      staticDistDir: '.',
      // Con ?equipo= (vacío: "Sin club") no se abre el selector de la primera visita: esa ventana
      // tapa la página y, según en qué momento se dibuja, Chrome la cuenta o no como dibujo
      // principal, así que el puntaje saltaba de una corrida a otra.
      url: ['/?equipo=', '/html/partidos.html?equipo='],
      numberOfRuns: 5,
      settings: {
        onlyCategories: ['performance'],
        blockedUrlPatterns: ['*site.api.espn.com*', '*api.promiedos.com.ar*'],
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }],
      },
    },
    upload: {
      // Los informes quedan como artefacto del workflow (no se publican en ningún servicio).
      target: 'filesystem',
      outputDir: '.lighthouseci/informes',
    },
  },
};

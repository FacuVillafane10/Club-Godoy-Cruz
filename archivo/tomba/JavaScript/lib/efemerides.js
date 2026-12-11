// Efemérides del Tomba (las mismas fechas de html/historia.html).
// fecha: "AAAA-MM-DD". Para sumar una, agregarla a la lista.

export const EFEMERIDES = [
  { fecha: '1921-06-01', texto: 'Un grupo de amigos funda el Club Sportivo Godoy Cruz en el Bar Victoria, frente a la plaza departamental.' },
  { fecha: '1986-10-03', texto: 'El «Estadio Nuevo» pasa a llamarse Estadio Feliciano Gambarte.' },
  { fecha: '1994-06-12', texto: 'Godoy Cruz 1-0 Guaraní Antonio Franco, ida de la final del Torneo del Interior, con gol de Hipólito Naves ante 18.000 personas en el Gambarte.' },
  { fecha: '1994-06-19', texto: 'Con el 0-0 en Misiones, el Tomba gana la final del Torneo del Interior y asciende al Nacional B.' },
  { fecha: '2002-04-09', texto: 'Godoy Cruz 1-0 Independiente Rivadavia, con gol de Alejandro Abaurre: el clásico que mandó a la Lepra al Argentino A.' },
  { fecha: '2005-12-03', texto: 'Godoy Cruz le gana 1-0 a Ben Hur con gol de Mauro Poy y es campeón del Apertura de la Primera B Nacional.' },
  { fecha: '2006-05-16', texto: 'Ida de la final por el ascenso en Mataderos: Nueva Chicago 1-1 Godoy Cruz.' },
  { fecha: '2006-05-20', texto: 'Godoy Cruz 3-1 Nueva Chicago en el alargue ante 40.000 hinchas en el Malvinas Argentinas: primer ascenso a Primera División.' },
  { fecha: '2011-02-17', texto: 'Debut en la Copa Libertadores: Godoy Cruz 2-1 Liga de Quito en Mendoza.' },
  { fecha: '2012-03-08', texto: 'Godoy Cruz 4-4 Atlético Nacional por la Copa Libertadores, con triplete de Leandro Caruso.' },
  { fecha: '2018-02-18', texto: 'River Plate 1-2 Godoy Cruz en el Monumental, con goles del Morro García y Juan Garro.' },
  { fecha: '2025-07-05', texto: 'Se reinaugura el Feliciano Gambarte, después de las obras de remodelación de 2022 a 2025.' },
  { fecha: '2025-07-19', texto: 'Godoy Cruz vuelve a jugar oficialmente en el Feliciano Gambarte, ante Sarmiento, después de 20 años.' },
  { fecha: '2026-11-15', texto: 'Godoy Cruz 3-1 Tristán Suárez en Córdoba: campeón de la Primera Nacional y de vuelta en Primera.' },
];

const ZONA = 'America/Argentina/Mendoza';
const mesDia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, month: '2-digit', day: '2-digit' }).format(d); // MM-DD
const anioDe = (d) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric' }).format(d));

// Devuelve { hoy: [...] } con las efemérides del día, o { proxima, dias } con la siguiente.
export function efemeride(ahora = new Date(), lista = EFEMERIDES) {
  const hoyMD = mesDia(ahora);
  const anio = anioDe(ahora);
  const conAnios = (e) => ({ ...e, anios: anio - Number(e.fecha.slice(0, 4)) });
  const hoy = lista.filter((e) => e.fecha.slice(5) === hoyMD && Number(e.fecha.slice(0, 4)) < anio).map(conAnios);
  if (hoy.length) return { hoy };

  // Próxima: la primera fecha del calendario después de hoy (si no hay, la primera del año que viene).
  const orden = [...lista].sort((a, b) => a.fecha.slice(5).localeCompare(b.fecha.slice(5)));
  const proxima = orden.find((e) => e.fecha.slice(5) > hoyMD) ?? orden[0];
  const anioProx = proxima.fecha.slice(5) > hoyMD ? anio : anio + 1;
  const hoy0 = Date.UTC(anio, Number(hoyMD.slice(0, 2)) - 1, Number(hoyMD.slice(3)));
  const prox0 = Date.UTC(anioProx, Number(proxima.fecha.slice(5, 7)) - 1, Number(proxima.fecha.slice(8)));
  return { proxima: { ...proxima, anios: anioProx - Number(proxima.fecha.slice(0, 4)) }, dias: Math.round((prox0 - hoy0) / 86400000) };
}

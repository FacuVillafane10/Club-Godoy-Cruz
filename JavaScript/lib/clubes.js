// Colores de cada club de Primera y de Primera Nacional para el tema del sitio. La clave es el id de los equipos en
// data/*.json (el nombre en minúsculas y con guiones, como lo arma scripts/providers/espn.mjs).
//
// - primario: color de títulos, bordes y fondos con texto blanco. Tiene que contrastar con el
//   blanco (AA): por eso en clubes celestes o amarillos es una versión más oscura.
//   Los tonos claros y oscuros del sitio se derivan de este (JavaScript/lib/club.js).
// - camiseta: los dos colores de la camiseta, para las franjas decorativas (sin texto encima).
// - patron: cómo se dibujan esas franjas.
//     bastones  verticales, como Godoy Cruz o Racing
//     franja    una franja horizontal al medio, como Boca
//     banda     una banda diagonal, como River
//     mitad     mitad y mitad, como Newell's
//     liso      un solo color
//     seleccion bastones con filete dorado: solo para SELECCION, abajo
// - codigo: el del escudo en fotos/escudos/{codigo}.png (null = sin escudo propio: se usa el de ESPN).
// - liga: 'primera' (si no se pone) o 'nacional' (los de la temporada 2027). Es solo el respaldo para armar el selector sin
//   datos: cuando se pueden leer, manda la tabla de posiciones de cada liga (JavaScript/lib/club.js).
//   'otra': ya no juega ninguna de las dos (se queda para que los links ?equipo= viejos sigan con sus colores).
//
// Un club nuevo en las tablas de data/ sin tema acá usa el tema neutro. La corrida de datos de cada hora
// lo detecta (scripts/clubes-sin-tema.mjs) y abre un issue en GitHub con la línea a sumar.
//
// Son aproximaciones de los colores de cada camiseta: revisarlas si un club se ve raro.
// scripts/test/clubes.test.mjs controla el contraste de todos.

export const CLUBES = {
  'aldosivi': { nombre: 'Aldosivi', codigo: 'ALD', primario: '#00663a', camiseta: ['#00843d', '#ffd200'], patron: 'bastones', liga: 'nacional' },
  'argentinos-juniors': { nombre: 'Argentinos Juniors', codigo: 'ARG', primario: '#c8102e', camiseta: ['#e1251b', '#ffffff'], patron: 'liso' },
  'atletico-tucuman': { nombre: 'Atlético Tucumán', codigo: 'ATU', primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones' },
  'banfield': { nombre: 'Banfield', codigo: 'BAN', primario: '#00693e', camiseta: ['#00843d', '#ffffff'], patron: 'bastones' },
  'barracas-central': { nombre: 'Barracas Central', codigo: 'BAR', primario: '#c8102e', camiseta: ['#d50032', '#ffffff'], patron: 'bastones' },
  'belgrano': { nombre: 'Belgrano', codigo: 'BEL', primario: '#1d5f99', camiseta: ['#5eb3e4', '#ffffff'], patron: 'liso' },
  'boca-juniors': { nombre: 'Boca Juniors', codigo: 'BOC', primario: '#103f79', camiseta: ['#103f79', '#f3b229'], patron: 'franja' },
  'central-cordoba': { nombre: 'Central Córdoba', codigo: 'CCO', primario: '#1f1f1f', camiseta: ['#1f1f1f', '#ffffff'], patron: 'bastones' },
  'colon': { nombre: 'Colón', codigo: 'COL', primario: '#b5121b', camiseta: ['#d0021b', '#151515'], patron: 'mitad', liga: 'nacional' },
  'defensa-y-justicia': { nombre: 'Defensa y Justicia', codigo: 'DYJ', primario: '#00693e', camiseta: ['#ffd200', '#00843d'], patron: 'franja' },
  'deportivo-madryn': { nombre: 'Deportivo Madryn', codigo: 'DMA', primario: '#1f1f1f', camiseta: ['#151515', '#f2c300'], patron: 'franja' },
  'deportivo-riestra': { nombre: 'Deportivo Riestra', codigo: 'RIE', primario: '#1f1f1f', camiseta: ['#151515', '#ffffff'], patron: 'liso' },
  'estudiantes-lp': { nombre: 'Estudiantes (LP)', codigo: 'EST', primario: '#c8102e', camiseta: ['#d50032', '#ffffff'], patron: 'bastones' },
  'estudiantes-rc': { nombre: 'Estudiantes (RC)', codigo: 'ERC', primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'gimnasia-y-esgrima-lp': { nombre: 'Gimnasia y Esgrima (LP)', codigo: 'GLP', primario: '#1c2c5b', camiseta: ['#ffffff', '#1c2c5b'], patron: 'franja' },
  'gimnasia-y-esgrima-mendoza': { nombre: 'Gimnasia y Esgrima (Mendoza)', codigo: 'GMZ', primario: '#1f1f1f', camiseta: ['#ffffff', '#151515'], patron: 'franja' },
  'godoy-cruz': { nombre: 'Godoy Cruz', codigo: 'GOD', primario: '#0a4d9e', camiseta: ['#0a4d9e', '#ffffff'], patron: 'bastones' },
  'huracan': { nombre: 'Huracán', codigo: 'HUR', primario: '#c4161c', camiseta: ['#ffffff', '#e30613'], patron: 'franja' },
  'independiente': { nombre: 'Independiente', codigo: 'IND', primario: '#b3001b', camiseta: ['#d0021b', '#ffffff'], patron: 'liso' },
  'independiente-rivadavia': { nombre: 'Independiente Rivadavia', codigo: 'IRV', primario: '#0d2a7a', camiseta: ['#0d2a7a', '#ffffff'], patron: 'liso' },
  'instituto': { nombre: 'Instituto', codigo: 'INS', primario: '#c8102e', camiseta: ['#d71920', '#ffffff'], patron: 'bastones' },
  'lanus': { nombre: 'Lanús', codigo: 'LAN', primario: '#7a1f2b', camiseta: ['#7a1f2b', '#ffffff'], patron: 'liso' },
  'newell-s-old-boys': { nombre: "Newell's Old Boys", codigo: 'NOB', primario: '#b5121b', camiseta: ['#d7182a', '#151515'], patron: 'mitad' },
  'platense': { nombre: 'Platense', codigo: 'PLA', primario: '#5c3317', camiseta: ['#ffffff', '#5c3317'], patron: 'franja' },
  'racing-club': { nombre: 'Racing Club', codigo: 'RAC', primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones' },
  'river-plate': { nombre: 'River Plate', codigo: 'RIV', primario: '#c8102e', camiseta: ['#ffffff', '#e1251b'], patron: 'banda' },
  'rosario-central': { nombre: 'Rosario Central', codigo: 'CEN', primario: '#003a8c', camiseta: ['#003a8c', '#ffd100'], patron: 'bastones' },
  'san-lorenzo': { nombre: 'San Lorenzo', codigo: 'SLO', primario: '#1b3f8f', camiseta: ['#1b3f8f', '#d0021b'], patron: 'bastones' },
  'sarmiento': { nombre: 'Sarmiento', codigo: 'SAR', primario: '#00693e', camiseta: ['#00843d', '#ffffff'], patron: 'liso' },
  'talleres': { nombre: 'Talleres', codigo: 'TAL', primario: '#002f6c', camiseta: ['#002f6c', '#ffffff'], patron: 'bastones' },
  'tigre': { nombre: 'Tigre', codigo: 'TIG', primario: '#0b2a6b', camiseta: ['#0b2a6b', '#d0021b'], patron: 'franja' },
  'union': { nombre: 'Unión', codigo: 'UNI', primario: '#c8102e', camiseta: ['#d50032', '#ffffff'], patron: 'bastones' },
  'velez-sarsfield': { nombre: 'Vélez Sarsfield', codigo: 'VEL', primario: '#0047ab', camiseta: ['#ffffff', '#0047ab'], patron: 'banda' },
  // Primera Nacional. Sin escudo propio (el de ESPN). Los de color neutro están a confirmar:
  // se les pone el color de su camiseta cuando se verifique (el test de contraste los controla).
  'acassuso': { nombre: 'Acassuso', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'otra' },
  'agropecuario': { nombre: 'Agropecuario', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'all-boys': { nombre: 'All Boys', codigo: null, primario: '#1f1f1f', camiseta: ['#ffffff', '#151515'], patron: 'franja', liga: 'nacional' },
  'almagro': { nombre: 'Almagro', codigo: null, primario: '#0d2a7a', camiseta: ['#0d2a7a', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'almirante-brown': { nombre: 'Almirante Brown', codigo: null, primario: '#1f1f1f', camiseta: ['#ffd200', '#151515'], patron: 'bastones', liga: 'nacional' },
  'arsenal-sarandi': { nombre: 'Arsenal (Sarandí)', codigo: null, primario: '#1d5f99', camiseta: ['#6cace4', '#d50032'], patron: 'banda', liga: 'nacional' },
  'atlanta': { nombre: 'Atlanta', codigo: null, primario: '#0b2a6b', camiseta: ['#0b2a6b', '#ffd200'], patron: 'bastones', liga: 'nacional' },
  'atletico-rafaela': { nombre: 'Atlético Rafaela', codigo: null, primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'central-norte': { nombre: 'Central Norte', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'chacarita-juniors': { nombre: 'Chacarita Juniors', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'chaco-for-ever': { nombre: 'Chaco For Ever', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'cipolletti': { nombre: 'Cipolletti', codigo: null, primario: '#1f1f1f', camiseta: ['#ffffff', '#151515'], patron: 'bastones', liga: 'nacional' },
  'ciudad-de-bolivar': { nombre: 'Ciudad de Bolívar', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'colegiales': { nombre: 'Colegiales', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'defensores-de-belgrano': { nombre: 'Defensores de Belgrano', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'deportivo-maipu': { nombre: 'Deportivo Maipú', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'deportivo-moron': { nombre: 'Deportivo Morón', codigo: null, primario: '#c8102e', camiseta: ['#ffffff', '#d50032'], patron: 'franja', liga: 'nacional' },
  'estudiantes-buenos-aires': { nombre: 'Estudiantes (Buenos Aires)', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'excursionistas': { nombre: 'Excursionistas', codigo: null, primario: '#00693e', camiseta: ['#00843d', '#ffffff'], patron: 'franja', liga: 'nacional' },
  'ferro-carril-oeste': { nombre: 'Ferro Carril Oeste', codigo: null, primario: '#00693e', camiseta: ['#00843d', '#ffffff'], patron: 'liso', liga: 'nacional' },
  'gimnasia-y-esgrima-jujuy': { nombre: 'Gimnasia y Esgrima (Jujuy)', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'gimnasia-y-tiro-salta': { nombre: 'Gimnasia y Tiro (Salta)', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'guemes': { nombre: 'Güemes', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'otra' },
  'los-andes': { nombre: 'Los Andes', codigo: null, primario: '#c8102e', camiseta: ['#d50032', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'midland': { nombre: 'Midland', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'mitre-santiago-del-estero': { nombre: 'Mitre (Santiago del Estero)', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'nueva-chicago': { nombre: 'Nueva Chicago', codigo: null, primario: '#00693e', camiseta: ['#00843d', '#151515'], patron: 'bastones', liga: 'otra' },
  'patronato': { nombre: 'Patronato', codigo: null, primario: '#1f1f1f', camiseta: ['#151515', '#d50032'], patron: 'bastones', liga: 'nacional' },
  'quilmes': { nombre: 'Quilmes', codigo: null, primario: '#1d5f99', camiseta: ['#ffffff', '#6cace4'], patron: 'bastones', liga: 'nacional' },
  'racing-cordoba': { nombre: 'Racing (Córdoba)', codigo: null, primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'san-martin-de-formosa': { nombre: 'San Martín (Formosa)', codigo: null, primario: '#1c2c5b', camiseta: ['#ffffff', '#1c2c5b'], patron: 'franja', liga: 'nacional' },
  'san-martin-san-juan': { nombre: 'San Martín (San Juan)', codigo: null, primario: '#00693e', camiseta: ['#00843d', '#151515'], patron: 'bastones', liga: 'nacional' },
  'san-martin-tucuman': { nombre: 'San Martín (Tucumán)', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'san-miguel': { nombre: 'San Miguel', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'otra' },
  'san-telmo': { nombre: 'San Telmo', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'temperley': { nombre: 'Temperley', codigo: null, primario: '#1d5f99', camiseta: ['#6cace4', '#ffffff'], patron: 'bastones', liga: 'nacional' },
  'tristan-suarez': { nombre: 'Tristán Suárez', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones', liga: 'nacional' },
};

// Sin club elegido: los colores de la Selección (celeste, blanco y el dorado del sol), con el emblema
// de la AFA (fotos/afa.webp). Los mismos valores están como respaldo en sass/partials/_variables.scss
// y en el theme-color de las páginas.
export const SELECCION = { nombre: '', codigo: null, primario: '#14508c', camiseta: ['#74acdf', '#ffffff'], patron: 'seleccion' };

// Un club que no está en la lista: un tema neutro.
export const NEUTRO = { nombre: '', codigo: null, primario: '#2b3a55', camiseta: ['#2b3a55', '#ffffff'], patron: 'bastones' };

export const PATRONES = ['bastones', 'franja', 'banda', 'mitad', 'liso', 'seleccion'];

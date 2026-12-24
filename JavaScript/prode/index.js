// Página del prode (html/prode.html): grupos de amigos que pronostican los partidos de Primera.
// Aparte de los datos reales: solo lee data/fixtures.json. Grupos y pronósticos están en la API
// (netlify/lib/prode-api.mjs); en este navegador queda la clave de cada grupo (JavaScript/prode/api.js).
import { CONFIG } from '../home/config.js';
import { loadJson } from '../home/dataService.js';
import { el, escudo, icono } from '../home/dom.js';
import { elegidoAntes, recordarLugar, volverAlLugar } from '../lib/lugar.js';
import { contar } from '../lib/visitas.js';
import { horaAConfirmar } from '../lib/ics.js';
import { agruparPorRonda } from '../lib/partidos-dia.js';
import { coloresDuelo, tocarPronostico, vaGanando } from '../lib/duelo.js';
import {
  APODO_MAX, APODO_MIN, MAX_GOLES, NOMBRE_MAX, cerrado, evolucion, idDeGrupo, pendientes, puntos, resultadoFinal,
  resumenFecha, textoFecha, textoResumen,
} from '../lib/prode.js';
import {
  ErrorApi, borrarGrupo, copiaDe, crearGrupo, grupoActual, gruposGuardados, guardarCopia, guardarGrupo, guardarPronosticos, linkDeGrupo,
  marcarActual, olvidarGrupo, recuperar, salirDelGrupo, unirse, verGrupo,
} from './api.js';

const raiz = document.getElementById('prode-contenido');
const main = document.getElementById('contenido');

const fechaFmt = new Intl.DateTimeFormat(CONFIG.locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: CONFIG.timeZone });
const horaFmt = new Intl.DateTimeFormat(CONFIG.locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: CONFIG.timeZone });

// Estado de la vista del grupo.
const estado = {
  grupo: null, // el guardado: { id, nombre, jugador, clave }
  datos: null, // respuesta de verGrupo
  partidos: [],
  provisorio: false, // hay partidos del fixture de respaldo (no se pronostican)
  ronda: null,
  pestana: 'pronosticos',
};

function pintar(...hijos) {
  // replaceChildren escribe "null" si le llega un null (a diferencia de el()): se filtran.
  raiz.replaceChildren(...hijos.filter((h) => h !== null && h !== undefined && h !== false));
  main.setAttribute('aria-busy', 'false');
  volverAlLugar(); // solo la primera vez hace algo
}

const aviso = (texto, error = false) => el('p', { class: `prode-aviso${error ? ' prode-aviso--error' : ''}`, role: error ? 'alert' : 'status' }, texto);
const textoError = (e) => (e instanceof ErrorApi ? e.message : 'Algo falló. Probá de nuevo en un rato.');
// Cerrado por hora/estado o porque el servidor ya lo registró cerrado (no se reabre si lo reprograman).
const estaCerrado = (p, ahora = Date.now()) => cerrado(p, ahora, estado.datos?.cierres);

function campo(id, etiqueta, attrs) {
  return el('div', { class: 'prode-campo' },
    el('label', { for: id }, etiqueta),
    el('input', { id, ...attrs }));
}

// Formulario con botón y línea de estado. `enviar(form)` devuelve una promesa; si falla, el error
// se muestra debajo y el botón vuelve a estar disponible.
function formulario(clase, campos, textoBoton, enviar) {
  const estadoLinea = el('p', { class: 'prode-estado', role: 'status', 'aria-live': 'polite' });
  const boton = el('button', { type: 'submit', class: 'prode-boton' }, textoBoton);
  const form = el('form', { class: `prode-form ${clase}`, novalidate: true }, ...campos, boton, estadoLinea);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    boton.disabled = true;
    estadoLinea.textContent = 'Un momento…';
    estadoLinea.classList.remove('prode-estado--error');
    try {
      await enviar(form);
    } catch (err) {
      estadoLinea.textContent = textoError(err);
      estadoLinea.classList.add('prode-estado--error');
      boton.disabled = false;
    }
  });
  return form;
}

const apodoAttrs = { name: 'apodo', required: true, minlength: APODO_MIN, maxlength: APODO_MAX, autocomplete: 'nickname' };

function irAlGrupo(id) {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('g', id);
  history.replaceState(null, '', u);
  iniciar();
}

// --- Sin grupo: crear o entrar ------------------------------------------------------------------

function vistaInicio() {
  const guardados = gruposGuardados();
  const tuyos = guardados.length
    ? el('section', { class: 'prode-tarjeta' },
      el('h2', { class: 'prode-subtitulo' }, 'Tus grupos'),
      el('ul', { class: 'prode-lista-grupos' }, guardados.map((g) => el('li', {},
        el('a', { href: linkDeGrupo(g.id), class: 'prode-grupo-link' },
          el('strong', {}, g.nombre), el('span', {}, ` · como ${g.jugador.apodo}`))))))
    : null;

  const crear = formulario('prode-crear', [
    campo('prode-nombre', 'Nombre del grupo', { name: 'nombre', required: true, maxlength: NOMBRE_MAX, placeholder: 'Los del asado' }),
    campo('prode-apodo', 'Tu apodo', { ...apodoAttrs, placeholder: 'Como te conocen' }),
  ], 'Crear grupo', async (form) => {
    const r = await crearGrupo(form.nombre.value, form.apodo.value);
    contar('crear grupo del prode');
    guardarGrupo(r);
    irAlGrupo(r.grupo.id);
  });

  const entrar = formulario('prode-entrar', [
    campo('prode-link', 'Link o código del grupo', { name: 'link', required: true, placeholder: 'Pegá el link que te mandaron', autocomplete: 'off' }),
  ], 'Entrar', async (form) => {
    const id = idDeGrupo(form.link.value);
    if (!id) throw new ErrorApi('Ese link o código no parece de un grupo.', 400);
    irAlGrupo(id);
  });

  pintar(
    el('p', { class: 'prode-intro' }, 'Armá un grupo con amigos, pronosticá los resultados de la Primera y fijate quién acierta más. Es un juego aparte: no cambia nada de lo que muestra el sitio.'),
    reglas(),
    tuyos,
    el('div', { class: 'prode-columnas' },
      el('section', { class: 'prode-tarjeta' }, el('h2', { class: 'prode-subtitulo' }, 'Crear un grupo'), crear),
      el('section', { class: 'prode-tarjeta' }, el('h2', { class: 'prode-subtitulo' }, 'Me invitaron'), entrar)),
  );
}

function reglas() {
  return el('details', { class: 'prode-reglas' },
    el('summary', {}, 'Cómo se juega'),
    el('ul', {},
      el('li', {}, 'Pronosticás el resultado de cada partido de la Primera.'),
      el('li', {}, el('strong', {}, '3 puntos'), ' si acertás el resultado exacto, ', el('strong', {}, '1 punto'), ' si acertás quién gana (o el empate).'),
      el('li', {}, 'Podés cambiarlo hasta que empieza el partido. Ahí se cierra y se ven los pronósticos de todos. Si después lo reprograman, queda cerrado.'),
      el('li', {}, 'Si hay empate en puntos, va primero el que tiene más exactos.'),
      el('li', {}, 'No hay usuarios: tu lugar en el grupo queda en este navegador. Guardá tu código para entrar desde otro celular.')));
}

// --- Invitación: unirse o volver a entrar ---------------------------------------------------------

async function vistaInvitacion(id) {
  let datos;
  try {
    datos = await verGrupo(id);
  } catch (e) {
    pintar(aviso(e.status === 404 ? 'Ese grupo no existe. Revisá el link que te mandaron.' : textoError(e), true),
      el('p', {}, el('a', { href: './prode.html', class: 'prode-link' }, 'Ir al prode')));
    return;
  }
  const unirseForm = formulario('prode-unirse', [campo('prode-apodo', 'Tu apodo', apodoAttrs)], 'Sumarme al grupo', async (form) => {
    guardarGrupo(await unirse(id, form.apodo.value));
    iniciar();
  });
  const volverForm = formulario('prode-recuperar', [
    campo('prode-codigo', 'Tu código', { name: 'codigo', required: true, minlength: 24, maxlength: 24, autocomplete: 'off', spellcheck: 'false' }),
  ], 'Entrar', async (form) => {
    guardarGrupo(await recuperar(id, form.codigo.value.trim()));
    iniciar();
  });

  pintar(
    el('section', { class: 'prode-tarjeta prode-invitacion' },
      el('p', { class: 'prode-invitacion-texto' }, 'Te invitaron al grupo'),
      el('h2', { class: 'prode-grupo-nombre' }, datos.grupo.nombre),
      el('p', { class: 'prode-miembros' }, `${datos.miembros.length} ${datos.miembros.length === 1 ? 'jugador' : 'jugadores'}: ${datos.miembros.map((m) => m.apodo).join(', ')}`),
      unirseForm,
      el('details', { class: 'prode-ya-estoy' },
        el('summary', {}, 'Ya estoy en el grupo (otro celular o navegador)'),
        volverForm)),
    reglas(),
  );
}

// --- Grupo --------------------------------------------------------------------------------------

// Cuenta las veces que se abrió un grupo o se guardó: una respuesta pedida antes ya no vale.
let vigente = 0;

async function vistaGrupo(guardado) {
  estado.grupo = guardado;
  marcarActual(guardado.id);
  vigente += 1;
  const pedido = vigente;
  const pedidoGrupo = verGrupo(guardado.id, guardado.clave);
  const pedidoFixture = loadJson('fixtures.json');
  pedidoGrupo.catch(() => {}); // se maneja más abajo, después de mostrar la copia

  // Lo último que se vio del grupo, enseguida; el servidor lo actualiza al responder.
  let copia = copiaDe(guardado);
  if (copia) {
    try {
      ponerPartidos(await pedidoFixture);
      if (pedido !== vigente) return;
      estado.datos = copia;
      estado.ronda = rondaAlEntrar();
      pintarGrupo();
    } catch {
      copia = null; // sin fixture no hay qué mostrar: sigue como si no hubiera copia
    }
  }

  let datos;
  try {
    const [d, fixtures] = await Promise.all([pedidoGrupo, pedidoFixture]);
    datos = d;
    if (pedido !== vigente) return;
    if (!copia) ponerPartidos(fixtures);
  } catch (e) {
    if (pedido !== vigente) return;
    if (e.status === 404) {
      olvidarGrupo(guardado.id);
      pintar(aviso('Ese grupo ya no existe.', true), el('p', {}, el('a', { href: './prode.html', class: 'prode-link' }, 'Ir al prode')));
      return;
    }
    if (copia) raiz.prepend(aviso(`${textoError(e)} Estás viendo lo último guardado en este navegador.`, true));
    else pintar(aviso(textoError(e), true));
    return;
  }
  if (!datos.yo) {
    // La clave guardada ya no sirve: se pide entrar de nuevo.
    olvidarGrupo(guardado.id);
    vistaInvitacion(guardado.id);
    return;
  }
  guardarCopia(guardado.id, datos);
  estado.datos = datos;
  if (!copia) {
    estado.ronda = rondaAlEntrar();
    pintarGrupo();
  } else if (JSON.stringify(datos) !== JSON.stringify(copia)) {
    redibujarAlSoltar(pedido);
  }
}

function ponerPartidos(fixtures) {
  const todos = fixtures?.league?.matches ?? [];
  // Los provisorios (fixture de Promiedos hasta que lo cargue ESPN) cambian de id: no se pronostican.
  estado.partidos = todos.filter((m) => !m.provisional).sort((a, b) => new Date(a.date) - new Date(b.date));
  estado.provisorio = todos.some((m) => m.provisional);
}

// Con lo nuevo del servidor se vuelve a dibujar, pero no mientras se está pronosticando (se perdería
// lo que no se guardó) ni con algo desplegado: se espera a que termine. Cambiar de fecha o de
// pestaña ya dibuja con lo nuevo.
function redibujarAlSoltar(pedido) {
  if (pedido !== vigente) return;
  const sinGuardar = [...raiz.querySelectorAll('.prode-gol')].some((i) => i.value !== i.defaultValue);
  if (sinGuardar || document.activeElement?.matches('.prode-gol') || raiz.querySelector('details[open]')) {
    setTimeout(() => redibujarAlSoltar(pedido), 1000);
    return;
  }
  pintarGrupo();
}

function rondaInicial(partidos) {
  const rondas = agruparPorRonda(partidos);
  return pendientes(rondas, {}, Date.now(), estado.datos?.cierres)?.ronda ?? rondas.at(-1)?.ronda ?? null;
}

// Al volver al mismo grupo, la fecha y la pestaña que se estaban mirando.
let volviendo = elegidoAntes.grupo ? elegidoAntes : null;
function rondaAlEntrar() {
  const antes = volviendo?.grupo === estado.grupo.id ? volviendo : null;
  volviendo = null;
  if (antes?.pestana) estado.pestana = antes.pestana;
  return estado.partidos.some((p) => p.round === antes?.ronda) ? antes.ronda : rondaInicial(estado.partidos);
}

function pintarGrupo() {
  const { grupo, datos } = estado;
  const pestanas = el('div', { class: 'prode-pestanas', role: 'group', 'aria-label': 'Secciones del grupo' },
    [['pronosticos', 'Pronósticos'], ['tabla', 'Tabla']].map(([clave, texto]) => {
      const b = el('button', { type: 'button', class: 'filtro', 'aria-pressed': String(estado.pestana === clave) }, texto);
      b.addEventListener('click', () => {
        estado.pestana = clave;
        pintarGrupo();
      });
      return b;
    }));

  pintar(
    cabeceraGrupo(grupo, datos),
    pestanas,
    estado.pestana === 'tabla' ? vistaTabla() : vistaPronosticos(),
  );
}

// Abre el menú de compartir del celular; si no hay, copia. `linea` muestra cómo salió.
async function compartir(texto, url, linea) {
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Prode', text: texto, url });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${texto}${texto.includes('\n') ? '\n\n' : ' '}${url}`);
    linea.textContent = 'Copiado. Pegalo en el grupo de WhatsApp.';
  } catch {
    linea.textContent = url;
  }
}

function cabeceraGrupo(grupo, datos) {
  const invitar = el('button', { type: 'button', class: 'prode-boton prode-boton--chico' }, icono('arrow-up-from-bracket', 'me-1'), 'Invitar');
  const estadoInvitar = el('span', { class: 'prode-estado-inline', role: 'status', 'aria-live': 'polite' });
  invitar.addEventListener('click', () => compartir(`Sumate a "${datos.grupo.nombre}" en el prode de la Primera:`, linkDeGrupo(grupo.id), estadoInvitar));

  const otros = gruposGuardados().filter((g) => g.id !== grupo.id);
  return el('section', { class: 'prode-cabecera' },
    el('div', { class: 'prode-cabecera-fila' },
      el('div', {},
        el('h2', { class: 'prode-grupo-nombre' }, datos.grupo.nombre),
        el('p', { class: 'prode-miembros' }, `Jugás como `, el('strong', {}, datos.yo.apodo), ` · ${datos.miembros.length} ${datos.miembros.length === 1 ? 'jugador' : 'jugadores'}`)),
      el('div', { class: 'prode-acciones' }, invitar, estadoInvitar)),
    el('details', { class: 'prode-codigo' },
      el('summary', {}, 'Tu código para entrar desde otro celular'),
      el('p', {}, 'Guardalo y no lo compartas: con él cualquiera juega por vos.'),
      el('code', { class: 'prode-codigo-valor' }, grupo.clave)),
    el('p', { class: 'prode-otros' }, el('a', { href: './avisos.html', class: 'prode-link' }, 'Avisame en el celular cuando esté por cerrar')),
    el('p', { class: 'prode-otros' },
      otros.length ? [`Otros grupos: `, ...otros.flatMap((g, i) => [i ? ' · ' : '', el('a', { href: linkDeGrupo(g.id), class: 'prode-link' }, g.nombre)]), ' · '] : null,
      el('a', { href: './prode.html?nuevo', class: 'prode-link' }, 'Crear o entrar a otro grupo')),
    botonIrse(grupo, datos));
}

// Quien creó el grupo lo borra (con todos los pronósticos); el resto sale (se borran los suyos).
function botonIrse(grupo, datos) {
  const esCreador = datos.yo.id === datos.grupo.creador;
  const texto = esCreador ? 'Borrar grupo' : 'Salir del grupo';
  const pregunta = esCreador
    ? `¿Borrar "${datos.grupo.nombre}"? Se borran el grupo, la tabla y los pronósticos de todos. No se puede deshacer.`
    : `¿Salir de "${datos.grupo.nombre}"? Se borran tus pronósticos y dejás de aparecer en la tabla. No se puede deshacer.`;
  const boton = el('button', { type: 'button', class: 'prode-peligro' }, texto);
  const linea = el('span', { class: 'prode-estado prode-estado--error', role: 'status', 'aria-live': 'polite' });
  boton.addEventListener('click', async () => {
    if (!confirm(pregunta)) return;
    boton.disabled = true;
    linea.textContent = '';
    try {
      await (esCreador ? borrarGrupo : salirDelGrupo)(grupo.id, grupo.clave);
      olvidarGrupo(grupo.id);
      const u = new URL(location.href);
      u.search = '';
      history.replaceState(null, '', u);
      iniciar();
    } catch (e) {
      linea.textContent = textoError(e);
      boton.disabled = false;
    }
  });
  return el('p', { class: 'prode-irse' }, boton, ' ', linea);
}

// --- Pronósticos ----------------------------------------------------------------------------------

const resumenDe = (r) => resumenFecha(estado.datos.miembros, estado.datos.visibles, r.partidos, estado.datos.resultados);

function textoFalta({ ronda, faltan, cierra }) {
  if (!faltan) return `${ronda}: ya pronosticaste todos los partidos abiertos.`;
  return `${ronda}: te ${faltan === 1 ? 'falta 1 pronóstico' : `faltan ${faltan} pronósticos`}. El primero cierra ${cuandoEs(cierra)}.`;
}

function vistaPronosticos() {
  const rondas = agruparPorRonda(estado.partidos);
  if (!rondas.length) {
    return el('div', { class: 'prode-panel' }, aviso(estado.provisorio
      ? 'El fixture ya salió. Los partidos se van a poder pronosticar cuando se carguen sus horarios: aparecen acá solos.'
      : 'El fixture todavía no está publicado. Cuando salga, los partidos aparecen acá.'));
  }
  const i = Math.max(0, rondas.findIndex((r) => r.ronda === estado.ronda));
  const { ronda, partidos } = rondas[i];
  const flecha = (dir, nombre, etiqueta) => {
    const destino = rondas[i + dir];
    const b = el('button', { type: 'button', class: 'prode-flecha', 'aria-label': etiqueta, disabled: !destino }, dir < 0 ? '‹' : '›');
    b.addEventListener('click', () => {
      estado.ronda = destino.ronda;
      pintarGrupo();
    });
    return b;
  };

  const ahora = Date.now();
  const mios = estado.datos.mios ?? {};
  const filas = partidos.map((p, n) => filaPartido(p, mios[p.id], ahora, n > 0 && mismoHorario(p, partidos[n - 1])));
  const abiertos = partidos.filter((p) => !estaCerrado(p, ahora));
  const estadoLinea = el('p', { class: 'prode-estado', role: 'status', 'aria-live': 'polite' });
  const guardar = abiertos.length
    ? el('button', { type: 'submit', class: 'prode-boton' }, 'Guardar pronósticos')
    : null;

  const fecha = textoFecha(resumenDe(rondas[i]));
  const falta = el('p', { class: 'prode-falta' });
  const pintarFalta = () => {
    const p = pendientes(rondas, estado.datos.mios, Date.now(), estado.datos.cierres);
    falta.hidden = !p;
    if (p) falta.textContent = textoFalta(p);
  };
  pintarFalta();

  const form = el('form', { class: 'prode-panel', novalidate: true },
    falta,
    el('div', { class: 'prode-ronda' },
      flecha(-1, 'anterior', 'Fecha anterior'),
      el('h3', { class: 'prode-ronda-titulo' }, ronda),
      flecha(1, 'siguiente', 'Fecha siguiente')),
    fecha ? el('p', { class: 'prode-fecha-ganador' }, fecha) : null,
    abiertos.length ? el('p', { class: 'prode-ayuda' }, 'Tocá el equipo que gana: cada toque le suma un gol. También podés escribir el resultado.') : null,
    el('ul', { class: 'prode-partidos' }, filas),
    guardar ? el('div', { class: 'prode-guardar' }, guardar, estadoLinea) : null);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cambios = {};
    let incompletos = 0;
    for (const p of abiertos) {
      const l = form.elements[`l-${p.id}`]?.value;
      const v = form.elements[`v-${p.id}`]?.value;
      if (l === '' && v === '') continue;
      const nl = Number(l);
      const nv = Number(v);
      if (l === '' || v === '' || !Number.isInteger(nl) || !Number.isInteger(nv) || nl < 0 || nv < 0 || nl > MAX_GOLES || nv > MAX_GOLES) {
        incompletos += 1;
        continue;
      }
      if (mios[p.id]?.l === nl && mios[p.id]?.v === nv) continue;
      cambios[p.id] = { l: nl, v: nv };
    }
    estadoLinea.classList.remove('prode-estado--error');
    if (!Object.keys(cambios).length) {
      estadoLinea.textContent = incompletos ? `Completá los dos goles (0 a ${MAX_GOLES}) en cada partido.` : 'No hay cambios para guardar.';
      estadoLinea.classList.toggle('prode-estado--error', incompletos > 0);
      return;
    }
    guardar.disabled = true;
    estadoLinea.textContent = 'Guardando…';
    try {
      vigente += 1; // una actualización en camino no trae lo que se está guardando
      const r = await guardarPronosticos(estado.grupo.id, estado.grupo.clave, cambios);
      for (const id of r.guardados) mios[id] = cambios[id];
      // Sobre lo último del servidor, que pudo llegar después de dibujar este formulario.
      estado.datos.mios = { ...estado.datos.mios, ...Object.fromEntries(r.guardados.map((id) => [id, cambios[id]])) };
      guardarCopia(estado.grupo.id, estado.datos);
      pintarFalta();
      const partes = [`Guardado${r.guardados.length === 1 ? '' : 's'}: ${r.guardados.length}.`];
      if (r.rechazados.length) partes.push(`${r.rechazados.length} no se guardaron porque el partido ya empezó.`);
      if (incompletos) partes.push(`${incompletos} quedaron incompletos.`);
      estadoLinea.textContent = partes.join(' ');
      if (r.rechazados.length) setTimeout(() => vistaGrupo(estado.grupo), 1500);
    } catch (err) {
      estadoLinea.textContent = textoError(err);
      estadoLinea.classList.add('prode-estado--error');
    } finally {
      guardar.disabled = false;
    }
  });
  return form;
}

// Con `alTocar`, el equipo es un botón que lo pone ganando (tocarPronostico).
function equipo(team, lado, color, alTocar = null) {
  const nodo = el(alTocar ? 'button' : 'span', {
    class: `prode-equipo prode-equipo--${lado}`,
    ...(alTocar ? { type: 'button', 'aria-label': `Gana ${team.name}: sumar un gol` } : {}),
  },
    escudo(team),
    el('span', { class: 'd-none d-sm-inline' }, team.name),
    el('abbr', { class: 'd-sm-none', title: team.name }, team.shortName ?? team.name));
  nodo.style.setProperty('--color-club', color);
  if (alTocar) nodo.addEventListener('click', alTocar);
  return nodo;
}

function entradaGoles(nombre, valor, etiqueta) {
  return el('input', {
    class: 'prode-gol', name: nombre, type: 'number', inputmode: 'numeric', min: 0, max: MAX_GOLES, step: 1,
    value: valor ?? '', 'aria-label': etiqueta, autocomplete: 'off',
  });
}

function cuandoEs(p) {
  const d = new Date(p.date);
  const dia = fechaFmt.format(d);
  return horaAConfirmar(p.date) ? `${dia} · a conf.` : `${dia} · ${horaFmt.format(d)}`;
}

// Partidos seguidos con el mismo día y hora: en el celular la fecha se ve una sola vez.
const mismoHorario = (p, anterior) => cuandoEs(p) === cuandoEs(anterior)
  && !['en-juego', 'postergado', 'suspendido'].includes(p.status);

const PUNTOS_TEXTO = { 3: 'Exacto +3', 1: 'Acierto +1', 0: '0' };

function filaPartido(p, mio, ahora, repetida = false) {
  const cerrado = estaCerrado(p, ahora);
  const final = resultadoFinal(p);
  const info = el('span', { class: `prode-partido-info${repetida ? ' prode-partido-info--repetida' : ''}` }, cuandoEs(p),
    p.status === 'en-juego' ? el('span', { class: 'prode-vivo' }, ' · En juego') : null,
    p.status === 'postergado' ? ' · Postergado' : null,
    p.status === 'suspendido' ? ' · Suspendido' : null);

  const fila = el('div', { class: 'prode-partido-fila' });
  let centro;
  let tocar = () => null;
  if (!cerrado) {
    const goles = [
      entradaGoles(`l-${p.id}`, mio?.l, `Goles de ${p.home.name}`),
      entradaGoles(`v-${p.id}`, mio?.v, `Goles de ${p.away.name}`),
    ];
    const leer = (i) => (i.value === '' ? null : Number(i.value));
    // El lado que gana se agranda (celular).
    const marcar = () => { fila.dataset.gana = vaGanando({ home: leer(goles[0]), away: leer(goles[1]) }) ?? ''; };
    tocar = (lado) => () => {
      const r = tocarPronostico({ l: leer(goles[0]), v: leer(goles[1]) }, lado);
      goles[0].value = r.l;
      goles[1].value = r.v;
      marcar();
    };
    for (const i of goles) i.addEventListener('input', marcar);
    marcar();
    const empate = el('button', { type: 'button', class: 'prode-empate', 'aria-label': `Empate entre ${p.home.name} y ${p.away.name}` }, 'Empate');
    empate.addEventListener('click', tocar('x'));
    centro = el('span', { class: 'prode-marcador' },
      goles[0], el('span', { 'aria-hidden': 'true' }, '-'), goles[1], empate);
  } else {
    if (mio) fila.dataset.gana = vaGanando({ home: mio.l, away: mio.v });
    centro = el('span', { class: 'prode-marcador prode-marcador--cerrado' },
      el('span', { class: 'prode-mio', 'aria-label': mio ? `Tu pronóstico: ${mio.l} a ${mio.v}` : 'Sin pronóstico' }, mio ? `${mio.l} - ${mio.v}` : '–'));
  }

  // Cada uno con su color principal, como en la fecha del Inicio.
  const color = (t, otro) => coloresDuelo(t.id, otro.id).local.fondo;
  fila.append(equipo(p.home, 'local', color(p.home, p.away), tocar('l')), centro, equipo(p.away, 'visitante', color(p.away, p.home), tocar('v')));

  const pts = puntos(mio, final);
  const real = p.score && ['finalizado', 'en-juego'].includes(p.status)
    ? el('span', { class: 'prode-real' }, `Resultado: ${p.score.home} - ${p.score.away}`)
    : null;
  const chip = pts !== null ? el('span', { class: `prode-pts prode-pts--${pts}` }, PUNTOS_TEXTO[pts]) : null;

  return el('li', { class: `prode-partido${cerrado ? ' prode-partido--cerrado' : ''}` },
    info,
    fila,
    real || chip ? el('div', { class: 'prode-partido-pie' }, real, chip) : null,
    cerrado ? delGrupo(p, final) : null);
}

// Pronósticos de todos en un partido cerrado.
function delGrupo(p, final) {
  const visibles = estado.datos.visibles?.[p.id];
  if (!visibles) return null;
  const apodos = new Map(estado.datos.miembros.map((m) => [m.id, m.apodo]));
  const filas = Object.entries(visibles)
    .map(([id, pron]) => ({ apodo: apodos.get(id) ?? '?', pron, pts: puntos(pron, final) }))
    .sort((a, b) => (b.pts ?? -1) - (a.pts ?? -1) || a.apodo.localeCompare(b.apodo, 'es'));
  return el('details', { class: 'prode-del-grupo' },
    el('summary', {}, `Pronósticos del grupo (${filas.length})`),
    el('ul', {}, filas.map((f) => el('li', { class: f.pts !== null ? `prode-del-grupo--${f.pts}` : '' },
      el('span', {}, f.apodo), el('span', {}, `${f.pron.l} - ${f.pron.v}${f.pts !== null ? ` · ${f.pts} pts` : ''}`)))));
}

// --- Tabla ----------------------------------------------------------------------------------------

function vistaTabla() {
  const { tabla, yo } = estado.datos;
  const algunoJugado = tabla.some((f) => f.jugados > 0);
  const conResultados = agruparPorRonda(estado.partidos).filter((r) => r.partidos.some((p) => estado.datos.resultados?.[p.id]));
  const pasos = evolucion(estado.datos.miembros, estado.datos.visibles, conResultados, estado.datos.resultados);
  const antes = pasos.at(-2)?.posiciones;
  return el('div', { class: 'prode-panel' },
    algunoJugado ? null : aviso('Todavía no terminó ningún partido pronosticado. La tabla se llena a medida que se juegan.'),
    el('div', { class: 'table-responsive' },
      el('table', { class: 'prode-tabla' },
        el('caption', { class: 'visually-hidden' }, `Tabla del grupo ${estado.datos.grupo.nombre}`),
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col' }, el('abbr', { title: 'Posición' }, '#')),
          el('th', { scope: 'col', class: 'prode-tabla-nombre' }, 'Jugador'),
          el('th', { scope: 'col' }, el('abbr', { title: 'Puntos' }, 'Pts')),
          el('th', { scope: 'col' }, el('abbr', { title: 'Resultados exactos (3 pts)' }, 'Ex')),
          el('th', { scope: 'col' }, el('abbr', { title: 'Aciertos de ganador o empate (1 pt)' }, 'Ac')),
          el('th', { scope: 'col' }, el('abbr', { title: 'Partidos pronosticados ya jugados' }, 'PJ')))),
        el('tbody', {}, tabla.map((f) => el('tr', { class: f.id === yo.id ? 'prode-tabla-yo' : '' },
          el('td', {}, f.pos, antes ? movimiento(antes[f.id] - f.pos) : null),
          el('th', { scope: 'row', class: 'prode-tabla-nombre' }, f.apodo, f.id === yo.id ? el('span', { class: 'visually-hidden' }, ' (vos)') : null),
          el('td', { class: 'prode-tabla-pts' }, f.pts),
          el('td', {}, f.exactos),
          el('td', {}, f.aciertos),
          el('td', {}, f.jugados))))),
    ),
    algunoJugado ? botonResumen(tabla, conResultados.at(-1)) : null,
    conResultados.length ? ganadoresPorFecha(conResultados) : null,
    pasos.length > 1 ? tablaEvolucion(tabla, pasos) : null);
}

// Puestos que subió o bajó con la última fecha.
function movimiento(n) {
  if (!n) return null;
  const puestos = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'puesto' : 'puestos'}`;
  return el('span', { class: `prode-mov prode-mov--${n > 0 ? 'sube' : 'baja'}` },
    el('span', { 'aria-hidden': 'true' }, `${n > 0 ? '▲' : '▼'}${Math.abs(n)}`),
    el('span', { class: 'visually-hidden' }, ` ${n > 0 ? 'subió' : 'bajó'} ${puestos}`));
}

function botonResumen(tabla, ultima) {
  const linea = el('span', { class: 'prode-estado-inline', role: 'status', 'aria-live': 'polite' });
  const b = el('button', { type: 'button', class: 'prode-boton prode-boton--chico' }, icono('arrow-up-from-bracket', 'me-1'), 'Compartir la tabla');
  b.addEventListener('click', () => compartir(textoResumen({
    nombre: estado.datos.grupo.nombre, tabla, ronda: ultima?.ronda, fecha: ultima ? resumenDe(ultima) : null,
  }), linkDeGrupo(estado.grupo.id), linea));
  return el('p', { class: 'prode-resumen' }, b, ' ', linea);
}

const ganadoresPorFecha = (rondas) => el('section', { class: 'prode-fechas' },
  el('h3', { class: 'prode-subtitulo' }, 'Fecha por fecha'),
  el('ul', {}, [...rondas].reverse().map((r) => el('li', {}, el('strong', {}, r.ronda), el('span', {}, textoFecha(resumenDe(r)))))));

function tablaEvolucion(tabla, pasos) {
  const caja = el('div', { class: 'table-responsive', tabindex: 0, role: 'region', 'aria-label': 'Posiciones después de cada fecha' },
    el('table', { class: 'prode-tabla prode-evolucion' },
      el('caption', { class: 'visually-hidden' }, 'Posición de cada jugador después de cada fecha'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', class: 'prode-tabla-nombre' }, 'Jugador'),
        pasos.map((p) => el('th', { scope: 'col' }, el('abbr', { title: p.ronda }, p.ronda.replace(/^Fecha /, 'F')))))),
      el('tbody', {}, tabla.map((f) => el('tr', { class: f.id === estado.datos.yo.id ? 'prode-tabla-yo' : '' },
        el('th', { scope: 'row', class: 'prode-tabla-nombre' }, f.apodo),
        pasos.map((p) => el('td', { class: p.posiciones[f.id] === 1 ? 'prode-tabla-pts' : null }, `${p.posiciones[f.id]}°`)))))));
  return el('details', { class: 'prode-evolucion-caja' }, el('summary', {}, 'Cómo cambiaron las posiciones'), caja);
}

// --- Arranque -------------------------------------------------------------------------------------

function iniciar() {
  vigente += 1; // lo que se haya pedido para la vista anterior ya no se dibuja
  main.setAttribute('aria-busy', 'true');
  const params = new URLSearchParams(location.search);
  if (params.has('nuevo')) {
    vistaInicio();
    return;
  }
  const id = idDeGrupo(params.get('g') ?? '');
  if (id) {
    const guardado = gruposGuardados().find((g) => g.id === id);
    if (guardado) vistaGrupo(guardado);
    else vistaInvitacion(id);
    return;
  }
  const actual = grupoActual();
  if (actual) vistaGrupo(actual);
  else vistaInicio();
}

recordarLugar(() => ({ grupo: estado.datos && estado.grupo.id, pestana: estado.pestana, ronda: estado.ronda }));
iniciar();

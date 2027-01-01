// Informe de los datos que no se publicaron porque no pasaron la validación (los usan
// fetch-data.mjs y fetch-plantel.mjs con --informe ARCHIVO). El workflow lo usa para abrir o
// actualizar un issue, y lo cierra cuando una corrida completa vuelve a dar todo bien.
//
// Al terminar, escribir() deja una de tres cosas:
//   ARCHIVO              (markdown) hubo datos rechazados: abrir o actualizar el issue
//   ARCHIVO.incompleto   no hubo rechazos, pero algo no se pudo bajar: no se sabe si ya está bien
//   nada                 todo se bajó y pasó la validación: cerrar el issue si estaba abierto

import { existsSync, rmSync, writeFileSync } from 'node:fs';

// Errores que se muestran por origen (el resto se cuenta).
const MAX_ERRORES = 10;

export function textoDelInforme(rechazos, { ahora = new Date() } = {}) {
  const partes = [
    'Estos datos llegaron rotos de la fuente y **no se publicaron**. El sitio sigue mostrando lo último que estaba bien.',
    'El issue se actualiza en cada corrida y se cierra solo cuando los datos vuelven a pasar la validación.',
  ];
  for (const { origen, errores } of rechazos) {
    const lista = errores.slice(0, MAX_ERRORES).map((e) => `- ${e}`);
    if (errores.length > MAX_ERRORES) lista.push(`- … y ${errores.length - MAX_ERRORES} más`);
    partes.push(`### ${origen}\n\n${lista.join('\n')}`);
  }
  partes.push(`Revisado: ${ahora.toISOString().replace('T', ' ').slice(0, 16)} UTC.`);
  return `${partes.join('\n\n')}\n`;
}

export function crearInforme() {
  const rechazos = [];
  let incompleto = false;
  return {
    rechazar(origen, errores) { rechazos.push({ origen, errores: [...errores] }); },
    marcarIncompleto() { incompleto = true; },
    get rechazos() { return rechazos; },
    escribir(archivo, { ahora = new Date() } = {}) {
      for (const f of [archivo, `${archivo}.incompleto`]) if (existsSync(f)) rmSync(f);
      if (rechazos.length) {
        writeFileSync(archivo, textoDelInforme(rechazos, { ahora }));
        return 'rechazos';
      }
      if (incompleto) {
        writeFileSync(`${archivo}.incompleto`, '');
        return 'incompleto';
      }
      return 'limpio';
    },
  };
}

// Valor de --informe ARCHIVO en los argumentos, o null.
export function archivoDeInforme(argv) {
  const i = argv.indexOf('--informe');
  return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
}

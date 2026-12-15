// Descarga un .ics con un partido, para agregarlo al calendario del celular.
import { calendario } from './ics.js';

export function agendarPartido(match, competencia = '') {
  const blob = new Blob([calendario([match], { nombre: 'Partidos', competencia })], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `partido-${match.id}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

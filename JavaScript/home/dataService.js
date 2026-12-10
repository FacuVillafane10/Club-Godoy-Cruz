import { CONFIG } from './config.js';

// Lee un JSON de data/. Agrega un parámetro con la hora para que el navegador
// no muestre una copia vieja después de cada actualización del workflow.
export async function loadJson(name) {
  const bust = Math.floor(Date.now() / (5 * 60 * 1000)); // cambia cada 5 minutos
  const res = await fetch(new URL(`${name}?v=${bust}`, CONFIG.dataPath));
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json();
}

// Carga todos los archivos en paralelo; si uno falla, los demás se muestran igual.
export async function loadAll() {
  const names = ['meta', 'standings', 'fixtures', 'scorers'];
  const results = await Promise.allSettled(names.map((n) => loadJson(`${n}.json`)));
  return Object.fromEntries(
    names.map((n, i) => [n, results[i].status === 'fulfilled' ? results[i].value : null]),
  );
}

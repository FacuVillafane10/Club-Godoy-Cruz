// Función programada: cada 15 minutos manda los avisos que tocan. Netlify la corre solo en producción.
import { getStore, getDeployStore } from '@netlify/blobs';
import { enviarAvisos } from '../lib/avisos.mjs';
import { storeDelProde, storeDelSitio } from '../lib/prode-api.mjs';
import { enviar, generar } from '../lib/web-push.mjs';

export const config = { schedule: '*/15 * * * *' };

export default async (_req, context) => {
  const sitio = context?.site?.url ?? process.env.URL;
  const res = await fetch(new URL('/data/agenda.json', sitio), { headers: { 'Cache-Control': 'no-cache' } });
  if (!res.ok) throw new Error(`agenda.json: HTTP ${res.status}`);
  const stores = { getStore, getDeployStore };
  const cuenta = await enviarAvisos({
    store: storeDelSitio('avisos', context, stores), storeProde: storeDelProde(context, stores), agenda: await res.json(), generar, enviar,
  });
  console.log(`Avisos: ${JSON.stringify(cuenta)}`);
};

// Función de Netlify de los avisos al celular: /api/avisos. La lógica está en netlify/lib/avisos.mjs.
import { getStore, getDeployStore } from '@netlify/blobs';
import { crearApiAvisos } from '../lib/avisos.mjs';
import { storeDelProde, storeDelSitio } from '../lib/prode-api.mjs';
import { enviar, generar } from '../lib/web-push.mjs';

// El límite tiene que ser literal (ver netlify/functions/prode.mjs). La página pide de a uno por acción.
export const config = {
  path: ['/api/avisos', '/api/avisos/*'],
  rateLimit: {
    windowLimit: 30,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

export default (req, context) => crearApiAvisos({
  store: () => storeDelSitio('avisos', context, { getStore, getDeployStore }),
  storeProde: () => storeDelProde(context, { getStore, getDeployStore }),
  generar,
  enviar,
  ip: () => context?.ip,
})(req);

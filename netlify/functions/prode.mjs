// Función de Netlify del prode: /api/prode/*. La lógica está en netlify/lib/prode-api.mjs.
import { getStore, getDeployStore } from '@netlify/blobs';
import { crearApi, storeDelProde } from '../lib/prode-api.mjs';

export const config = { path: '/api/prode/*' };

// El store depende del deploy que atiende el pedido (producción o vista previa): se elige por pedido.
export default (req, context) => crearApi({ store: () => storeDelProde(context, { getStore, getDeployStore }) })(req);

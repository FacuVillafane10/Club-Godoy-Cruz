// Función de Netlify del prode: /api/prode/*. La lógica está en netlify/lib/prode-api.mjs.
import { getStore } from '@netlify/blobs';
import { crearApi } from '../lib/prode-api.mjs';

export const config = { path: '/api/prode/*' };

export default crearApi({ store: () => getStore({ name: 'prode', consistency: 'strong' }) });

// Función de Netlify del prode: /api/prode/*. La lógica está en netlify/lib/prode-api.mjs.
import { getStore, getDeployStore } from '@netlify/blobs';
import { crearApi, storeDelProde } from '../lib/prode-api.mjs';

// Rate limit de Netlify por IP (y dominio): pasado el límite, Netlify responde 429 sin llamar a la
// función (la página muestra "Demasiados pedidos seguidos…"). Tiene que ser literal: Netlify lo lee
// sin ejecutar el archivo. La página no consulta sola (no hay polling): cada pedido sale de una acción
// (abrir el grupo, sumarse, guardar, salir); un jugador normal hace menos de 10 por minuto. 120 por
// minuto deja margen para varios que comparten IP (wifi de la cancha, CGNAT de las telefónicas) y
// corta igual a un script que llena grupos. Netlify aplica el límite con hasta ~10 s de demora.
export const config = {
  path: '/api/prode/*',
  rateLimit: {
    windowLimit: 120,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

// El store depende del deploy que atiende el pedido (producción o vista previa): se elige por pedido.
// `context.ip`: la IP del cliente, para el tope de grupos por día (se guarda solo su hash).
export default (req, context) => crearApi({
  store: () => storeDelProde(context, { getStore, getDeployStore }),
  ip: () => context?.ip,
})(req);

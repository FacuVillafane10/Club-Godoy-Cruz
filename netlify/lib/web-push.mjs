// Envío de los avisos con web-push (cifrado del mensaje y firma VAPID).
import webpush from 'web-push';

export const generar = () => {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  return { publica: publicKey, privada: privateKey };
};

// Contacto que piden los servicios de envío: la dirección del sitio.
const CONTACTO = 'https://hinchadeprimera.netlify.app';

export const enviar = (sub, mensaje, { claves, ttl }) => webpush.sendNotification(sub, JSON.stringify(mensaje), {
  vapidDetails: { subject: CONTACTO, publicKey: claves.publica, privateKey: claves.privada },
  TTL: ttl,
  urgency: 'high',
  timeout: 5000,
});

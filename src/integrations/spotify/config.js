/**
 * Configuración pública de la integración con Spotify (Web API + Authorization Code con PKCE).
 * Sin backend ni secretos: el Client ID es público y llega por variable de entorno en el build.
 * Si falta, el módulo queda inerte y la app se comporta exactamente igual que sin integración.
 */
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export const SPOTIFY_CLIENT_ID = String(env.VITE_SPOTIFY_CLIENT_ID || '').trim();

/** Origen https de producción (Netlify). Si se define, es el único origen web admitido. */
export const SPOTIFY_WEB_ORIGIN = String(env.VITE_SPOTIFY_WEB_ORIGIN || '').trim().replace(/\/+$/, '');

export const SPOTIFY_SCOPES = ['user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing'];

export const CALLBACK_PATH = '/callback';

/**
 * El launcher (.exe) y Vite en desarrollo sirven la app en localhost:3040 y ahí vive el localStorage.
 * Spotify no admite "localhost" como redirect URI, así que se registra la IP de loopback y el
 * servidor rebota (302) de 127.0.0.1:3040/callback a localhost:3040/callback conservando la query.
 */
export const LAUNCHER_ORIGIN = 'http://localhost:3040';
export const LAUNCHER_REDIRECT_URI = 'http://127.0.0.1:3040/callback';

/** redirect_uri que corresponde a un origen, o null si desde ese origen no se puede conectar. */
export function redirectUriFor(origin, webOrigin = SPOTIFY_WEB_ORIGIN) {
  if (typeof origin !== 'string') return null;
  if (origin === LAUNCHER_ORIGIN) return LAUNCHER_REDIRECT_URI;
  if (!/^https:\/\/[^/?#]+$/.test(origin)) return null;
  if (webOrigin && origin !== webOrigin) return null;
  return origin + CALLBACK_PATH;
}

export function isSpotifyAvailable(origin, clientId = SPOTIFY_CLIENT_ID, webOrigin = SPOTIFY_WEB_ORIGIN) {
  return !!clientId && redirectUriFor(origin, webOrigin) !== null;
}

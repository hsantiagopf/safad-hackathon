/**
 * Arranque de la integración, llamado desde main.jsx antes de renderizar.
 * Nada de lo que ocurre aquí puede impedir que la app se renderice: main.jsx lo envuelve en try/catch
 * y el intercambio del código se lanza sin esperar.
 */
import { CALLBACK_PATH, LAUNCHER_ORIGIN } from './config.js';
import { AUTH_STORAGE_KEY, spotifyAuth } from './auth.js';
import { setSpotifyState } from './store.js';
import { SETTINGS_STORAGE_KEY, initSpotifySettings } from './settings.js';

let callbackHandled = false;

/**
 * Intercepta /callback.
 *  - En 127.0.0.1:3040 (un .exe antiguo sin el rebote 302) redirige a localhost:3040 sin renderizar,
 *    para no escribir nada en el localStorage del origen equivocado. Devuelve 'bounced'.
 *  - En el origen correcto limpia la URL al momento y lanza el intercambio en segundo plano. Devuelve 'handled'.
 *  - En cualquier otra ruta devuelve 'none'.
 */
export function interceptSpotifyCallback(loc = window.location, hist = window.history, auth = spotifyAuth) {
  if (loc.pathname !== CALLBACK_PATH) return 'none';

  if (loc.hostname === '127.0.0.1' && loc.port === '3040') {
    loc.replace(LAUNCHER_ORIGIN + loc.pathname + loc.search);
    return 'bounced';
  }

  const params = new URLSearchParams(loc.search);
  hist.replaceState(null, '', '/');

  if (!callbackHandled) {
    callbackHandled = true;
    void auth
      .handleCallback({
        code: params.get('code'),
        state: params.get('state'),
        error: params.get('error'),
      })
      .catch(() => {});
  }
  return 'handled';
}

/** Estado inicial y sincronización entre pestañas (conectar/desconectar en otra pestaña). */
export function initSpotify(auth = spotifyAuth) {
  initSpotifySettings();
  setSpotifyState({ status: auth.currentStatus() });
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === AUTH_STORAGE_KEY) setSpotifyState({ status: auth.currentStatus() });
    if (e.key === null || e.key === SETTINGS_STORAGE_KEY) initSpotifySettings();
  });
}

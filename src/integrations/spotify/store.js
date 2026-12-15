/**
 * Estado observable de la integración (sin React: lo consume useSpotifyState).
 * status:   'unavailable' | 'disconnected' | 'connecting' | 'connected'
 * notice:   null | 'denied' | 'auth_failed' | 'exchange_failed' | 'revoked'
 * settings: ajustes persistidos (ver settings.js); null hasta que se cargan
 * lastCommandAt: marca de tiempo del último play/pause que lanzó Safad (refresca "Ahora suena")
 */
let state = { status: 'unavailable', notice: null, settings: null, lastCommandAt: 0 };
const listeners = new Set();

export function getSpotifyState() {
  return state;
}

export function setSpotifyState(patch) {
  const next = { ...state, ...patch };
  const changed = Object.keys(next).some((k) => next[k] !== state[k]);
  if (!changed) return;
  state = next;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* un suscriptor roto no afecta al resto */
    }
  });
}

export function subscribeSpotify(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

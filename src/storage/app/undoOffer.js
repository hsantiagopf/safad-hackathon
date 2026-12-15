/** Oferta de «Deshacer» que sobrevive a la recarga posterior a una restauración. */
const KEY = 'safad_undo_offer';
export const UNDO_MS = 30000;

const session = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
};

export function rememberUndo({ id = null, message }, storage = session(), now = Date.now()) {
  const offer = { id, message, expiresAt: now + UNDO_MS };
  try {
    storage?.setItem(KEY, JSON.stringify(offer));
  } catch {
    /* sin sessionStorage: no habrá aviso tras recargar; el punto de restauración existe igual */
  }
  return offer;
}

export function readUndo(storage = session(), now = Date.now()) {
  try {
    const offer = JSON.parse(storage?.getItem(KEY));
    return offer && offer.expiresAt > now ? offer : null;
  } catch {
    return null;
  }
}

export function clearUndo(storage = session()) {
  try {
    storage?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

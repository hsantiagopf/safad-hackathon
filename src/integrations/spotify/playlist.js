/**
 * Normaliza lo que pega el usuario a un URI de playlist de Spotify, o null si no es válido.
 * Acepta:
 *   spotify:playlist:<id>
 *   https://open.spotify.com/playlist/<id>?si=…
 *   https://open.spotify.com/intl-es/playlist/<id>
 */
const ID = '([A-Za-z0-9]{22})';

export function parsePlaylistUri(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;

  const uri = new RegExp(`^spotify:playlist:${ID}$`).exec(text);
  if (uri) return `spotify:playlist:${uri[1]}`;

  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return null;
  const path = new RegExp(`^/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?playlist/${ID}/?$`, 'i').exec(url.pathname);
  return path ? `spotify:playlist:${path[1]}` : null;
}

/** URL pública de una playlist a partir de su URI (para enlazarla desde los ajustes). */
export function playlistUrlFromUri(uri) {
  const m = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(String(uri ?? ''));
  return m ? `https://open.spotify.com/playlist/${m[1]}` : null;
}

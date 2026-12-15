/**
 * "Ahora suena": normalización de la respuesta de Spotify y sondeo eficiente.
 *
 * El sondeo solo corre mientras alguien lo arranca (Modo Zen abierto, conectado y pestaña visible).
 * Próxima consulta:
 *   sonando  → lo que falta de la canción + 1,5 s, entre 3 s y 30 s (el tope recoge saltos manuales)
 *   en pausa, nada sonando o anuncio → 30 s
 *   429      → cuando termine el bloqueo del cliente (mínimo 5 s)
 *   red/5xx  → 30 s, conservando lo último que se mostró
 *   sin sesión → se detiene
 */
import { spotifyClient } from './client.js';

export const MIN_POLL_MS = 3000;
export const IDLE_POLL_MS = 30000;
export const TRACK_END_MARGIN_MS = 1500;
export const RATE_LIMIT_MIN_MS = 5000;

/** Imagen más pequeña que siga viéndose nítida a ~40 px (Spotify las da de mayor a menor). */
function pickImage(images) {
  if (!Array.isArray(images) || images.length === 0) return null;
  const sorted = images.filter((img) => img?.url).sort((a, b) => (a.width || 0) - (b.width || 0));
  return (sorted.find((img) => (img.width || 0) >= 64) || sorted[sorted.length - 1])?.url || null;
}

/** Respuesta de /me/player/currently-playing → modelo para la UI, o null si no suena nada. */
export function normalizeNowPlaying(data, fetchedAt) {
  if (!data || typeof data !== 'object') return null;
  const isPlaying = !!data.is_playing;
  const progressMs = Number(data.progress_ms) || 0;
  const type = data.currently_playing_type;
  const item = data.item;

  if (type === 'ad') {
    return { kind: 'ad', title: 'Anuncio', subtitle: 'Spotify', imageUrl: null, url: null, durationMs: 0, progressMs: 0, isPlaying, fetchedAt };
  }
  if (!item || typeof item !== 'object') return null;

  const durationMs = Number(item.duration_ms) || 0;
  const url = typeof item.external_urls?.spotify === 'string' ? item.external_urls.spotify : null;

  if (item.type === 'episode' || type === 'episode') {
    return {
      kind: 'episode',
      title: String(item.name || 'Episodio'),
      subtitle: String(item.show?.name || 'Podcast'),
      imageUrl: pickImage(item.images) || pickImage(item.show?.images),
      url,
      durationMs,
      progressMs,
      isPlaying,
      fetchedAt,
    };
  }

  const artists = Array.isArray(item.artists) ? item.artists.map((a) => a?.name).filter(Boolean).join(', ') : '';
  return {
    kind: 'track',
    title: String(item.name || 'Canción'),
    subtitle: artists || String(item.album?.name || ''),
    imageUrl: pickImage(item.album?.images),
    url,
    durationMs,
    progressMs,
    isPlaying,
    fetchedAt,
  };
}

export function nextPollDelay(nowPlaying) {
  if (!nowPlaying || !nowPlaying.isPlaying || nowPlaying.kind === 'ad' || !(nowPlaying.durationMs > 0)) return IDLE_POLL_MS;
  const remaining = nowPlaying.durationMs - nowPlaying.progressMs + TRACK_END_MARGIN_MS;
  return Math.min(IDLE_POLL_MS, Math.max(MIN_POLL_MS, remaining));
}

/** Progreso estimado ahora mismo sin llamar a la API. */
export function estimateProgressMs(nowPlaying, now) {
  if (!nowPlaying) return 0;
  const base = nowPlaying.progressMs || 0;
  const elapsed = nowPlaying.isPlaying ? Math.max(0, now - (nowPlaying.fetchedAt || now)) : 0;
  return nowPlaying.durationMs > 0 ? Math.min(nowPlaying.durationMs, base + elapsed) : base + elapsed;
}

export function createNowPlayingPoller(overrides = {}) {
  const d = {
    client: spotifyClient,
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id),
    onUpdate: () => {},
    ...overrides,
  };
  let running = false;
  let timer = null;
  let tickSeq = 0;

  function schedule(ms) {
    if (timer !== null) d.clearTimer(timer);
    timer = d.setTimer(tick, ms);
  }

  async function tick() {
    timer = null;
    if (!running) return;
    const id = ++tickSeq;
    let res;
    try {
      res = await d.client.getCurrentlyPlaying();
    } catch {
      res = { ok: false, reason: 'network' };
    }
    // Se detuvo o empezó otra consulta más nueva mientras tanto: descartar esta respuesta
    if (!running || id !== tickSeq) return;

    if (res?.ok) {
      const np = normalizeNowPlaying(res.data, d.now());
      safeUpdate(np);
      schedule(nextPollDelay(np));
    } else if (res?.reason === 'no_token' || res?.reason === 'unauthorized') {
      safeUpdate(null);
      running = false;
    } else if (res?.reason === 'rate_limited') {
      const until = Number(d.client.rateLimitedUntil?.()) || 0;
      schedule(Math.max(RATE_LIMIT_MIN_MS, until - d.now() + 500));
    } else {
      schedule(IDLE_POLL_MS);
    }
  }

  function safeUpdate(np) {
    try {
      d.onUpdate(np);
    } catch {
      /* la UI nunca rompe el sondeo */
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      schedule(0);
    },
    stop() {
      running = false;
      tickSeq += 1;
      if (timer !== null) d.clearTimer(timer);
      timer = null;
    },
    /** Tras un comando propio (play/pause) o al volver a la pestaña. */
    refreshSoon(ms = 1000) {
      if (running) schedule(ms);
    },
    isRunning: () => running,
  };
}

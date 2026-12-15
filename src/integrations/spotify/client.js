/**
 * Cliente mínimo de la Spotify Web API para Safad.
 *
 * Garantías (fail-silent):
 *  - Nunca lanza: devuelve siempre { ok, status, reason, data }.
 *  - Timeout de 5 s por petición.
 *  - 401 → un refresh forzado y un único reintento; si sigue en 401, la sesión se da por caducada.
 *  - 429 → respeta Retry-After con un bloqueo global; mientras dura, no sale ninguna petición.
 *
 * reason: 'ok' | 'no_token' | 'network' | 'rate_limited' | 'unauthorized' | 'NO_ACTIVE_DEVICE' |
 *         'PREMIUM_REQUIRED' | 'not_allowlisted' | otra `reason` de Spotify | 'http_<status>'
 */
import { spotifyAuth } from './auth.js';

export const API_BASE = 'https://api.spotify.com/v1';
const REQUEST_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_AFTER_S = 10;

function reasonFrom(status, data) {
  const err = data?.error;
  if (err && typeof err.reason === 'string' && err.reason) return err.reason;
  if (status === 403 && typeof err?.message === 'string' && /not registered|not been registered/i.test(err.message)) {
    return 'not_allowlisted';
  }
  if (status === 404 && typeof err?.message === 'string' && /no active device/i.test(err.message)) {
    return 'NO_ACTIVE_DEVICE';
  }
  return `http_${status}`;
}

export function createSpotifyClient(overrides = {}) {
  const d = {
    auth: spotifyAuth,
    fetchImpl: (...args) => globalThis.fetch(...args),
    now: () => Date.now(),
    ...overrides,
  };
  let blockedUntil = 0;

  async function send(method, url, token, body) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await d.fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller?.signal,
      });
      let data = null;
      if (res.status !== 204) {
        try {
          data = await res.json();
        } catch {
          data = null;
        }
      }
      const retryAfter = Number(res.headers?.get?.('Retry-After'));
      return { status: res.status, ok: res.ok, data, retryAfter };
    } catch {
      return { status: 0, ok: false, data: null, retryAfter: NaN };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function request(method, path, { query, body } = {}) {
    try {
      if (d.now() < blockedUntil) return { ok: false, status: 429, reason: 'rate_limited', data: null };

      let token = await d.auth.getValidAccessToken();
      if (!token) return { ok: false, status: 0, reason: 'no_token', data: null };

      const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null)).toString() : '';
      const url = `${API_BASE}${path}${qs ? `?${qs}` : ''}`;

      let res = await send(method, url, token, body);
      if (res.status === 401) {
        token = await d.auth.getValidAccessToken({ forceRefresh: true });
        if (!token) return { ok: false, status: 401, reason: 'unauthorized', data: null };
        res = await send(method, url, token, body);
        if (res.status === 401) {
          d.auth.expireSession?.();
          return { ok: false, status: 401, reason: 'unauthorized', data: null };
        }
      }

      if (res.status === 429) {
        const seconds = res.retryAfter > 0 ? res.retryAfter : DEFAULT_RETRY_AFTER_S;
        blockedUntil = d.now() + seconds * 1000;
        return { ok: false, status: 429, reason: 'rate_limited', data: null };
      }
      if (res.status === 0) return { ok: false, status: 0, reason: 'network', data: null };
      if (res.ok) return { ok: true, status: res.status, reason: 'ok', data: res.data };
      return { ok: false, status: res.status, reason: reasonFrom(res.status, res.data), data: res.data };
    } catch {
      return { ok: false, status: 0, reason: 'network', data: null };
    }
  }

  return {
    /** 200 con el estado o 204 (data null) si no hay ningún dispositivo activo. */
    getPlaybackState: () => request('GET', '/me/player', { query: { additional_types: 'episode' } }),
    getCurrentlyPlaying: () => request('GET', '/me/player/currently-playing', { query: { additional_types: 'episode' } }),
    getDevices: () => request('GET', '/me/player/devices'),
    /** Sin contextUri reanuda lo que hubiera; con él empieza esa playlist. */
    play: ({ contextUri, deviceId } = {}) =>
      request('PUT', '/me/player/play', { query: { device_id: deviceId }, body: contextUri ? { context_uri: contextUri } : undefined }),
    pause: ({ deviceId } = {}) => request('PUT', '/me/player/pause', { query: { device_id: deviceId } }),
    isRateLimited: () => d.now() < blockedUntil,
    rateLimitedUntil: () => blockedUntil,
  };
}

export const spotifyClient = createSpotifyClient();

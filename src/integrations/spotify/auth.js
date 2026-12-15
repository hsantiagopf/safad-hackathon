/**
 * Autenticación con Spotify: Authorization Code con PKCE, sin backend.
 *
 * Garantías:
 *  - Nada aquí lanza excepciones hacia el llamador: los fallos se devuelven como { ok:false, reason }.
 *  - Solo usa sus propias claves de almacenamiento; nunca toca los datos de exámenes ni del Pomodoro.
 *  - Un único refresh en vuelo; antes de renovar relee el almacenamiento por si otra pestaña ya lo hizo.
 */
import { SPOTIFY_CLIENT_ID, SPOTIFY_SCOPES, SPOTIFY_WEB_ORIGIN, redirectUriFor } from './config.js';
import { challengeFromVerifier, generateVerifier, randomState } from './pkce.js';
import { setSpotifyState } from './store.js';
import { updateSpotifySettings } from './settings.js';

export const AUTH_STORAGE_KEY = 'safad_spotify_auth_v1';
export const PKCE_STORAGE_KEY = 'safad_spotify_pkce';
export const PKCE_TTL_MS = 10 * 60 * 1000;
export const REFRESH_MARGIN_MS = 60 * 1000;
export const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
export const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const TOKEN_TIMEOUT_MS = 8000;

function safeParse(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function defaultDeps() {
  return {
    fetchImpl: (...args) => globalThis.fetch(...args),
    storage: globalThis.localStorage,
    session: globalThis.sessionStorage,
    cryptoImpl: globalThis.crypto,
    now: () => Date.now(),
    clientId: SPOTIFY_CLIENT_ID,
    webOrigin: SPOTIFY_WEB_ORIGIN,
    getOrigin: () => globalThis.location?.origin,
    navigate: (url) => globalThis.location.assign(url),
    onChange: setSpotifyState,
    // Al (re)conectar puede ser otra cuenta: se vuelve a averiguar si permite controlar la reproducción
    onConnected: () => updateSpotifySettings({ control: 'unknown' }),
  };
}

export function createSpotifyAuth(overrides = {}) {
  const d = { ...defaultDeps(), ...overrides };
  let inflightRefresh = null;

  const storageGet = (store, key) => {
    try {
      return store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const storageSet = (store, key, value) => {
    try {
      store?.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  };
  const storageRemove = (store, key) => {
    try {
      store?.removeItem(key);
    } catch {
      /* almacenamiento bloqueado: no hay nada que borrar */
    }
  };

  function readTokens() {
    const t = safeParse(storageGet(d.storage, AUTH_STORAGE_KEY));
    if (!t || typeof t.accessToken !== 'string' || typeof t.refreshToken !== 'string' || !Number.isFinite(t.expiresAt)) {
      return null;
    }
    return t;
  }

  function writeTokens(tokens) {
    return storageSet(d.storage, AUTH_STORAGE_KEY, JSON.stringify(tokens));
  }

  function clearTokens() {
    storageRemove(d.storage, AUTH_STORAGE_KEY);
  }

  async function postToken(params) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), TOKEN_TIMEOUT_MS) : null;
    try {
      const res = await d.fetchImpl(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
        signal: controller?.signal,
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data };
    } catch {
      return { ok: false, status: 0, data: null };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function tokensFromResponse(data, previous) {
    if (!data || typeof data.access_token !== 'string') return null;
    const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token : previous?.refreshToken;
    if (!refreshToken) return null;
    const expiresIn = Number(data.expires_in) > 0 ? Number(data.expires_in) : 3600;
    return {
      accessToken: data.access_token,
      refreshToken,
      expiresAt: d.now() + expiresIn * 1000,
      scope: typeof data.scope === 'string' ? data.scope : previous?.scope || '',
    };
  }

  function getRedirectUri() {
    return redirectUriFor(d.getOrigin(), d.webOrigin);
  }

  function isAvailable() {
    return !!d.clientId && getRedirectUri() !== null;
  }

  function isConnected() {
    return readTokens() !== null;
  }

  /** Estado inicial a partir de lo guardado (no hace llamadas de red). */
  function currentStatus() {
    if (!isAvailable()) return 'unavailable';
    return isConnected() ? 'connected' : 'disconnected';
  }

  async function beginLogin() {
    try {
      const redirectUri = getRedirectUri();
      if (!d.clientId || !redirectUri) return { ok: false, reason: 'unavailable' };

      const verifier = generateVerifier(d.cryptoImpl);
      const state = randomState(d.cryptoImpl);
      const challenge = await challengeFromVerifier(verifier, d.cryptoImpl);

      const saved = storageSet(
        d.session,
        PKCE_STORAGE_KEY,
        JSON.stringify({ verifier, state, redirectUri, createdAt: d.now() })
      );
      if (!saved) return { ok: false, reason: 'storage_unavailable' };

      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: d.clientId,
        scope: SPOTIFY_SCOPES.join(' '),
        redirect_uri: redirectUri,
        state,
        code_challenge_method: 'S256',
        code_challenge: challenge,
      }).toString();

      d.navigate(url.toString());
      return { ok: true, url: url.toString() };
    } catch {
      return { ok: false, reason: 'unexpected' };
    }
  }

  /**
   * Completa el login con los parámetros del callback. La entrada PKCE se borra siempre (un solo uso).
   * La validación de `state` (anti-CSRF) se hace antes de cualquier llamada de red.
   */
  async function handleCallback({ code, state, error }) {
    const pending = safeParse(storageGet(d.session, PKCE_STORAGE_KEY));
    storageRemove(d.session, PKCE_STORAGE_KEY);

    const fail = (reason, notice = 'auth_failed') => {
      d.onChange({ status: currentStatus(), notice });
      return { ok: false, reason };
    };

    if (error) return fail(error === 'access_denied' ? 'denied' : 'authorize_error', error === 'access_denied' ? 'denied' : 'auth_failed');
    if (!pending || typeof pending.verifier !== 'string' || typeof pending.state !== 'string') return fail('no_pending_login');
    if (!Number.isFinite(pending.createdAt) || d.now() - pending.createdAt > PKCE_TTL_MS) return fail('expired');
    if (!state || state !== pending.state) return fail('state_mismatch');
    if (!code) return fail('missing_code');
    if (!d.clientId) return fail('unavailable');

    d.onChange({ status: 'connecting', notice: null });
    const res = await postToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      client_id: d.clientId,
      code_verifier: pending.verifier,
    });
    const tokens = res.ok ? tokensFromResponse(res.data, null) : null;
    if (!tokens || !writeTokens(tokens)) return fail('exchange_failed', 'exchange_failed');

    try {
      d.onConnected?.();
    } catch {
      /* no crítico */
    }
    d.onChange({ status: 'connected', notice: null });
    return { ok: true };
  }

  async function refresh(staleAccessToken, force) {
    const latest = readTokens();
    if (!latest) return null;
    // Otra pestaña (o una llamada anterior) ya renovó
    if (!force && latest.expiresAt - d.now() > REFRESH_MARGIN_MS) return latest.accessToken;
    if (force && latest.accessToken !== staleAccessToken) return latest.accessToken;

    const res = await postToken({
      grant_type: 'refresh_token',
      refresh_token: latest.refreshToken,
      client_id: d.clientId,
    });

    if (res.ok) {
      const tokens = tokensFromResponse(res.data, latest);
      if (tokens && writeTokens(tokens)) return tokens.accessToken;
      return null;
    }

    if (res.status === 400 && res.data?.error === 'invalid_grant') {
      // ¿Rotó el refresh token otra pestaña mientras tanto?
      const again = readTokens();
      if (again && again.refreshToken !== latest.refreshToken) return again.accessToken;
      clearTokens();
      d.onChange({ status: 'disconnected', notice: 'revoked' });
      return null;
    }

    // Error transitorio (red, 5xx, 429): se conservan los tokens y se reintentará más tarde
    return null;
  }

  /** Access token válido (renovándolo si caduca en < 60 s), o null. Nunca lanza. */
  async function getValidAccessToken({ forceRefresh = false } = {}) {
    const tokens = readTokens();
    if (!tokens) return null;
    if (!forceRefresh && tokens.expiresAt - d.now() > REFRESH_MARGIN_MS) return tokens.accessToken;
    if (!inflightRefresh) {
      inflightRefresh = refresh(tokens.accessToken, forceRefresh)
        .catch(() => null)
        .finally(() => {
          inflightRefresh = null;
        });
    }
    return inflightRefresh;
  }

  function disconnect() {
    clearTokens();
    storageRemove(d.session, PKCE_STORAGE_KEY);
    d.onChange({ status: isAvailable() ? 'disconnected' : 'unavailable', notice: null });
  }

  /** La API rechaza el token incluso recién renovado: la sesión ya no sirve. */
  function expireSession() {
    clearTokens();
    d.onChange({ status: isAvailable() ? 'disconnected' : 'unavailable', notice: 'revoked' });
  }

  return {
    isAvailable,
    expireSession,
    isConnected,
    currentStatus,
    beginLogin,
    handleCallback,
    getValidAccessToken,
    disconnect,
    readTokens,
  };
}

/** Instancia de la app (usa window, localStorage y fetch reales). */
export const spotifyAuth = createSpotifyAuth();

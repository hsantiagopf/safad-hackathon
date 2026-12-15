/**
 * Ajustes persistidos de la integración, en su propia clave de localStorage.
 *
 * control: lo que sabemos de la capacidad de controlar la reproducción
 *   'unknown'          aún no se ha intentado
 *   'ok'               un comando de control funcionó
 *   'premium_required' Spotify respondió PREMIUM_REQUIRED (cuenta Free): no se envían más comandos
 *   'not_allowlisted'  la cuenta no está en la lista de usuarios de la app (modo desarrollo)
 *
 * zenCardMode: qué hace la tarjeta "Ahora suena" del Modo Zen tras unos segundos sin actividad
 *   'hide'   se desvanece por completo
 *   'shrink' se reduce a la carátula
 *   'dim'    queda con poca opacidad
 */
import { getSpotifyState, setSpotifyState } from './store.js';

export const SETTINGS_STORAGE_KEY = 'safad_spotify_settings_v1';
export const CONTROL_STATES = ['unknown', 'ok', 'premium_required', 'not_allowlisted'];
export const ZEN_CARD_MODES = ['hide', 'shrink', 'dim'];

export const DEFAULT_SETTINGS = Object.freeze({
  playlistUri: null,
  autoPlay: true,
  autoPause: true,
  control: 'unknown',
  zenCardMode: 'hide',
});

export function normalizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    playlistUri: typeof s.playlistUri === 'string' && s.playlistUri.startsWith('spotify:playlist:') ? s.playlistUri : null,
    autoPlay: s.autoPlay !== false,
    autoPause: s.autoPause !== false,
    control: CONTROL_STATES.includes(s.control) ? s.control : 'unknown',
    zenCardMode: ZEN_CARD_MODES.includes(s.zenCardMode) ? s.zenCardMode : DEFAULT_SETTINGS.zenCardMode,
  };
}

export function loadSpotifySettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SETTINGS_STORAGE_KEY);
    return normalizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function getSpotifySettings() {
  return getSpotifyState().settings || { ...DEFAULT_SETTINGS };
}

/** Fusiona y guarda. Si el almacenamiento falla, el cambio se mantiene en memoria para esta sesión. */
export function updateSpotifySettings(partial, storage = globalThis.localStorage) {
  const next = normalizeSettings({ ...getSpotifySettings(), ...partial });
  try {
    storage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* sin persistencia: no es crítico */
  }
  setSpotifyState({ settings: next });
  return next;
}

export function initSpotifySettings(storage = globalThis.localStorage) {
  setSpotifyState({ settings: loadSpotifySettings(storage) });
}

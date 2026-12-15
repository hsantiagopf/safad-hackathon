/**
 * Pomodoro → Spotify. El Pomodoro no conoce este módulo: el hook observa (mode, isRunning) y aquí se
 * decide y ejecuta el comando. Todo es asíncrono, en segundo plano y sin lanzar excepciones.
 */
import { spotifyClient } from './client.js';
import { getSpotifySettings, updateSpotifySettings } from './settings.js';
import { setSpotifyState } from './store.js';

export const NO_DEVICE_NOTICE_COOLDOWN_MS = 10 * 60 * 1000;

const isBreak = (mode) => mode === 'shortBreak' || mode === 'longBreak';

/**
 * Acción para una transición de estado del Pomodoro.
 *  - La primera observación (carga de la app) no dispara nada.
 *  - Entrar en foco en marcha (inicio o reanudación) → 'ensurePlaying'.
 *  - Pasar de foco a un descanso → 'pause'.
 *  - El modo simulación nunca dispara nada.
 */
export function decideAction(prev, next) {
  if (!prev || !next || next.isSimulationMode) return null;
  const wasFocusRunning = prev.mode === 'focus' && !!prev.isRunning;
  const isFocusRunning = next.mode === 'focus' && !!next.isRunning;
  if (isFocusRunning && !wasFocusRunning) return 'ensurePlaying';
  if (prev.mode === 'focus' && isBreak(next.mode)) return 'pause';
  return null;
}

/** Dispositivo al que mandar la reproducción cuando no hay ninguno activo. */
export function pickDevice(devices) {
  if (!Array.isArray(devices)) return null;
  const usable = devices.filter((dev) => dev && dev.id && !dev.is_restricted);
  return usable.find((dev) => dev.is_active) || usable.find((dev) => dev.type === 'Computer') || usable[0] || null;
}

const BLOCKED_CONTROL = new Set(['premium_required', 'not_allowlisted']);

export function createPomodoroSync(overrides = {}) {
  const d = {
    client: spotifyClient,
    getSettings: getSpotifySettings,
    setControl: (control) => updateSpotifySettings({ control }),
    notify: () => {},
    now: () => Date.now(),
    onCommandDone: (at) => setSpotifyState({ lastCommandAt: at }),
    ...overrides,
  };
  let queue = Promise.resolve();
  let latestId = 0;
  let lastNoDeviceNoticeAt = -Infinity;

  /** Actualiza lo que sabemos de la cuenta según la respuesta a un comando de control. */
  function learnFrom(res) {
    if (res.ok) {
      if (d.getSettings().control !== 'ok') d.setControl('ok');
      try {
        d.onCommandDone(d.now());
      } catch {
        /* no crítico */
      }
    } else if (res.reason === 'PREMIUM_REQUIRED') {
      d.setControl('premium_required');
    } else if (res.reason === 'not_allowlisted') {
      d.setControl('not_allowlisted');
    }
  }

  function noticeNoDevice() {
    const t = d.now();
    if (t - lastNoDeviceNoticeAt < NO_DEVICE_NOTICE_COOLDOWN_MS) return;
    lastNoDeviceNoticeAt = t;
    d.notify('no_device');
  }

  async function ensurePlaying() {
    const s = d.getSettings();
    if (!s.autoPlay || !s.playlistUri || BLOCKED_CONTROL.has(s.control)) return 'skipped';

    const state = await d.client.getPlaybackState();
    if (!state.ok) {
      learnFrom(state);
      return `state_${state.reason}`;
    }
    const playback = state.data; // null si 204: no hay dispositivo activo
    // Respetar lo que el usuario ya esté escuchando (otra playlist, un podcast…)
    if (playback?.is_playing) return 'already_playing';

    let res = null;
    if (playback?.device?.id) {
      const sameContext = playback.context?.uri === s.playlistUri;
      res = await d.client.play(sameContext ? {} : { contextUri: s.playlistUri });
      learnFrom(res);
      if (res.ok) return sameContext ? 'resumed' : 'started';
      if (res.reason !== 'NO_ACTIVE_DEVICE') return `play_${res.reason}`;
    }

    // Sin dispositivo activo: probar con uno disponible (Spotify abierto pero inactivo)
    const devices = await d.client.getDevices();
    if (!devices.ok) learnFrom(devices);
    const target = devices.ok ? pickDevice(devices.data?.devices) : null;
    if (!target) {
      if (devices.ok || devices.reason === 'NO_ACTIVE_DEVICE') noticeNoDevice();
      return 'no_device';
    }
    res = await d.client.play({ contextUri: s.playlistUri, deviceId: target.id });
    learnFrom(res);
    if (res.ok) return 'started_on_device';
    if (res.reason === 'NO_ACTIVE_DEVICE') {
      noticeNoDevice();
      return 'no_device';
    }
    return `play_${res.reason}`;
  }

  async function pause() {
    const s = d.getSettings();
    if (!s.autoPause || BLOCKED_CONTROL.has(s.control)) return 'skipped';
    const state = await d.client.getPlaybackState();
    if (!state.ok || !state.data?.is_playing) return 'not_playing';
    const res = await d.client.pause();
    learnFrom(res);
    return res.ok ? 'paused' : `pause_${res.reason}`;
  }

  /**
   * Encola una acción. Las acciones se ejecutan de una en una y, si llega otra antes de que empiece,
   * la anterior se descarta (gana la última intención: play y pause nunca se cruzan).
   */
  function dispatch(action) {
    const id = ++latestId;
    queue = queue
      .then(async () => {
        if (id !== latestId) return 'superseded';
        if (action === 'ensurePlaying') return ensurePlaying();
        if (action === 'pause') return pause();
        return 'unknown_action';
      })
      .catch(() => 'error');
    return queue;
  }

  return { dispatch };
}

let notifier = null;

export const spotifySync = createPomodoroSync({
  notify: (kind) => notifier?.(kind),
});

/** El hook registra aquí la función de toasts de la app. */
export function setSpotifyNotifier(fn) {
  notifier = typeof fn === 'function' ? fn : null;
}

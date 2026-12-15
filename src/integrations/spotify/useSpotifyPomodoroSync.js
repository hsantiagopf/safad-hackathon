import { useEffect, useRef } from 'react';
import { getSpotifyState } from './store.js';
import { decideAction, setSpotifyNotifier, spotifySync } from './sync.js';

const NOTICE_TEXT = {
  no_device: '🎧 Spotify: abre la app de Spotify en algún dispositivo para que suene tu playlist de foco.',
};

/**
 * Observa el Pomodoro y lanza los comandos de Spotify en segundo plano.
 * No modifica el Pomodoro ni espera nada: un fallo de Spotify no puede afectar al temporizador.
 */
export function useSpotifyPomodoroSync(pomodoro, showToast) {
  const { mode, isRunning, isSimulationMode } = pomodoro;
  const prevRef = useRef(null);
  const toastRef = useRef(showToast);
  toastRef.current = showToast;

  useEffect(() => {
    setSpotifyNotifier((kind) => {
      const text = NOTICE_TEXT[kind];
      if (text) toastRef.current?.(text);
    });
    return () => setSpotifyNotifier(null);
  }, []);

  useEffect(() => {
    const next = { mode, isRunning, isSimulationMode };
    const prev = prevRef.current;
    prevRef.current = next;
    try {
      if (getSpotifyState().status !== 'connected') return;
      const action = decideAction(prev, next);
      if (action) void spotifySync.dispatch(action).catch(() => {});
    } catch {
      /* fail-silent */
    }
  }, [mode, isRunning, isSimulationMode]);
}

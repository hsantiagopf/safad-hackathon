import { useEffect, useRef, useState } from 'react';
import { createNowPlayingPoller } from './nowPlaying.js';
import { useSpotifyState } from './useSpotifyState.js';

const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

/**
 * Lo que suena en Spotify mientras `active` sea true, haya sesión y la pestaña esté visible.
 * Con la pestaña oculta no se hace ninguna petición; al volver se consulta enseguida.
 */
export function useNowPlaying(active) {
  const { status, lastCommandAt } = useSpotifyState();
  const [nowPlaying, setNowPlaying] = useState(null);
  const [visible, setVisible] = useState(isVisible);
  const pollerRef = useRef(null);
  if (!pollerRef.current) pollerRef.current = createNowPlayingPoller({ onUpdate: setNowPlaying });

  useEffect(() => {
    const onVisibility = () => setVisible(isVisible());
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const enabled = !!active && status === 'connected' && visible;

  useEffect(() => {
    const poller = pollerRef.current;
    if (enabled) poller.start();
    else poller.stop();
    return () => poller.stop();
  }, [enabled]);

  // Tras un play/pause lanzado por Safad, refrescar al momento en vez de esperar al siguiente ciclo
  useEffect(() => {
    if (enabled && lastCommandAt) pollerRef.current.refreshSoon(1000);
  }, [enabled, lastCommandAt]);

  useEffect(() => {
    if (status !== 'connected') setNowPlaying(null);
  }, [status]);

  return nowPlaying;
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Music2, Mic } from 'lucide-react';
import { useNowPlaying } from '../../integrations/spotify/useNowPlaying';
import { useSpotifyState } from '../../integrations/spotify/useSpotifyState';
import { estimateProgressMs } from '../../integrations/spotify/nowPlaying';
import { DEFAULT_SETTINGS } from '../../integrations/spotify/settings';

const SPOTIFY_GREEN = '#1ed760';
const IDLE_MS = 5000;

/**
 * Despierta la tarjeta al montarse, cuando cambia `eventKey` (otra canción, play/pausa), al mover el puntero,
 * al tocar la pantalla o al pulsar Tab; se duerme tras IDLE_MS sin nada de eso. Con el puntero encima o el foco
 * dentro no se duerme.
 */
function useIdleWake(eventKey) {
  const [awake, setAwake] = useState(true);
  const timerRef = useRef(null);
  const heldRef = useRef({ hover: false, focus: false });

  const schedule = useCallback(() => {
    clearTimeout(timerRef.current);
    const { hover, focus } = heldRef.current;
    if (!hover && !focus) timerRef.current = setTimeout(() => setAwake(false), IDLE_MS);
  }, []);

  const wake = useCallback(() => {
    setAwake(true);
    schedule();
  }, [schedule]);

  useEffect(() => {
    wake();
  }, [eventKey, wake]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Tab' && wake();
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', onKey);
      clearTimeout(timerRef.current);
    };
  }, [wake]);

  const hold = (key, value) => () => {
    heldRef.current[key] = value;
    if (value) {
      clearTimeout(timerRef.current);
      setAwake(true);
    } else {
      schedule();
    }
  };

  const bind = {
    onPointerEnter: hold('hover', true),
    onPointerLeave: hold('hover', false),
    onFocus: hold('focus', true),
    onBlur: hold('focus', false),
  };

  return { awake, bind };
}

/**
 * "Ahora suena" del Modo Zen: compacto y discreto, enlaza al contenido en Spotify.
 * No se muestra si no hay sesión o no suena nada. La barra de progreso avanza en local, sin peticiones.
 * Tras unos segundos sin actividad se oculta, se encoge o se atenúa según el ajuste `zenCardMode`.
 */
export function SpotifyNowPlaying({ active = true }) {
  const np = useNowPlaying(active);
  const { settings } = useSpotifyState();
  const mode = settings?.zenCardMode || DEFAULT_SETTINGS.zenCardMode;
  const eventKey = np ? `${np.kind}|${np.title}|${np.subtitle}|${np.isPlaying}` : '';
  const { awake, bind } = useIdleWake(eventKey);
  const [now, setNow] = useState(() => Date.now());

  const hidden = !awake && mode === 'hide';
  const collapsed = !awake && mode === 'shrink';
  const dimmed = !awake && mode === 'dim';
  const showsProgress = !hidden && !collapsed;

  useEffect(() => {
    if (!showsProgress || !np?.isPlaying || !(np.durationMs > 0)) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [np, showsProgress]);

  if (!np) return null;

  const progress = np.durationMs > 0 ? Math.min(1, estimateProgressMs(np, now) / np.durationMs) : 0;
  const label = np.isPlaying ? 'Ahora suena' : 'En pausa';
  const Fallback = np.kind === 'episode' ? Mic : Music2;
  const Wrapper = np.url ? 'a' : 'div';
  const linkProps = np.url
    ? { href: np.url, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir en Spotify' }
    : {};

  const baseOpacity = np.isPlaying ? 1 : 0.7;
  const opacity = hidden ? 0 : dimmed ? 0.25 : baseOpacity;

  return (
    // El hueco conserva el ancho completo para que el pie del Zen no se mueva al encoger u ocultar la tarjeta
    <div className="flex justify-center w-full max-w-[min(92vw,20rem)]">
      <Wrapper
        {...linkProps}
        {...bind}
        inert={hidden}
        data-zen-card-state={awake ? 'awake' : mode}
        aria-label={`${label}: ${np.title}${np.subtitle ? ` · ${np.subtitle}` : ''}`}
        className={`group relative flex items-center gap-3 w-full overflow-hidden py-2 rounded-xl border ease-out transition-[opacity,max-width,padding,background-color] motion-reduce:transition-none hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)] ${
          awake ? 'duration-300' : 'duration-700'
        } ${collapsed ? 'px-2' : 'pl-2 pr-3.5'}`}
        style={{
          background: 'rgba(255,255,255,0.03)',
          borderColor: 'var(--flow-line)',
          opacity,
          maxWidth: collapsed ? '3.5rem' : '20rem',
        }}
      >
        <span className="relative shrink-0">
          {np.imageUrl ? (
            <img src={np.imageUrl} alt="" width="40" height="40" referrerPolicy="no-referrer" className="w-10 h-10 rounded-md object-cover" draggable="false" />
          ) : (
            <span className="w-10 h-10 rounded-md flex items-center justify-center" style={{ background: 'var(--flow-subtle)', color: 'var(--flow-fg-3)' }} aria-hidden="true">
              <Fallback className="w-4 h-4" />
            </span>
          )}
          {collapsed && np.isPlaying && (
            <span
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full motion-safe:animate-pulse"
              style={{ background: SPOTIFY_GREEN, boxShadow: '0 0 0 2px #070a10' }}
              aria-hidden="true"
            />
          )}
        </span>
        <span
          className={`min-w-0 flex-1 flex flex-col gap-0.5 text-left transition-opacity motion-reduce:transition-none ${awake ? 'duration-300' : 'duration-500'}`}
          style={{ opacity: collapsed ? 0 : 1 }}
        >
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] whitespace-nowrap" style={{ color: np.isPlaying ? SPOTIFY_GREEN : 'var(--flow-fg-3)' }}>
            {np.isPlaying && (
              <span className="relative flex w-1.5 h-1.5" aria-hidden="true">
                <span className="absolute inset-0 rounded-full motion-safe:animate-ping opacity-60" style={{ background: SPOTIFY_GREEN }} />
                <span className="relative w-1.5 h-1.5 rounded-full" style={{ background: SPOTIFY_GREEN }} />
              </span>
            )}
            {label}
          </span>
          <span className="text-sm font-semibold truncate" style={{ color: 'var(--flow-fg)' }}>
            {np.title}
          </span>
          {np.subtitle && (
            <span className="text-xs truncate" style={{ color: 'var(--flow-fg-3)' }}>
              {np.subtitle}
            </span>
          )}
          {np.durationMs > 0 && (
            <span className="mt-1 block h-[2px] w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }} aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{ width: `${progress * 100}%`, background: np.isPlaying ? SPOTIFY_GREEN : 'var(--flow-fg-3)', transition: 'width 1s linear' }}
              />
            </span>
          )}
        </span>
      </Wrapper>
    </div>
  );
}

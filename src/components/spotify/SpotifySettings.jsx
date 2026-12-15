import React, { useEffect, useState } from 'react';
import { Music2, LogOut, Loader2, ExternalLink, Check, RotateCcw } from 'lucide-react';
import { spotifyAuth } from '../../integrations/spotify/auth';
import { useSpotifyState } from '../../integrations/spotify/useSpotifyState';
import { parsePlaylistUri, playlistUrlFromUri } from '../../integrations/spotify/playlist';
import { DEFAULT_SETTINGS, updateSpotifySettings } from '../../integrations/spotify/settings';
import { Toggle } from '../pomodoro/Toggle';

const NOTICES = {
  denied: 'Cancelaste el permiso en Spotify. Puedes volver a intentarlo cuando quieras.',
  auth_failed: 'No se pudo completar la conexión (el enlace caducó o no coincidía). Vuelve a intentarlo.',
  exchange_failed: 'Spotify no aceptó la conexión. Comprueba que tu cuenta esté añadida en la app del Dashboard.',
  revoked: 'Spotify revocó el acceso o la sesión caducó. Reconecta para seguir usando la integración.',
  storage_unavailable: 'El navegador bloquea el almacenamiento de esta pestaña; no se puede iniciar la conexión.',
  unexpected: 'No se pudo iniciar la conexión. Vuelve a intentarlo.',
};

const CONTROL_NOTICES = {
  premium_required: 'Tu cuenta de Spotify es Free: controlar la reproducción requiere Premium. Safad no intentará poner ni pausar música; "Ahora suena" seguirá funcionando.',
  not_allowlisted: 'Tu cuenta no está habilitada en la app de Spotify (modo desarrollo). Añádela en User Management del Dashboard.',
};

const ZEN_CARD_OPTIONS = [
  { id: 'hide', label: 'Ocultar', description: 'Desaparece tras 5 segundos sin actividad.' },
  { id: 'shrink', label: 'Encoger', description: 'Tras 5 segundos sin actividad queda solo la carátula.' },
  { id: 'dim', label: 'Atenuar', description: 'Tras 5 segundos sin actividad se queda casi transparente.' },
];

const inputStyle ={ background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)', color: 'var(--flow-fg)' };

function PlaylistField({ playlistUri }) {
  const savedUrl = playlistUrlFromUri(playlistUri) || '';
  const [draft, setDraft] = useState(savedUrl);
  const [error, setError] = useState(null);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setDraft(savedUrl);
  }, [savedUrl]);

  useEffect(() => {
    if (!justSaved) return undefined;
    const t = setTimeout(() => setJustSaved(false), 2000);
    return () => clearTimeout(t);
  }, [justSaved]);

  const commit = () => {
    const text = draft.trim();
    if (!text) {
      setError(null);
      if (playlistUri) {
        updateSpotifySettings({ playlistUri: null });
        setJustSaved(true);
      }
      return;
    }
    const uri = parsePlaylistUri(text);
    if (!uri) {
      setError('Pega el enlace de una playlist (open.spotify.com/playlist/…) o su URI spotify:playlist:…');
      return;
    }
    setError(null);
    if (uri !== playlistUri) {
      updateSpotifySettings({ playlistUri: uri });
      setJustSaved(true);
    }
    setDraft(playlistUrlFromUri(uri));
  };

  return (
    <form
      className="flex flex-col gap-2 py-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
    >
      <label htmlFor="spotify-playlist" className="text-sm font-semibold">
        Playlist de foco
      </label>
      <div className="flex gap-2">
        <input
          id="spotify-playlist"
          type="url"
          inputMode="url"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onBlur={commit}
          placeholder="https://open.spotify.com/playlist/…"
          aria-invalid={!!error}
          aria-describedby="spotify-playlist-help"
          className="flex-1 min-w-0 h-10 px-3 rounded-lg text-sm border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
          style={inputStyle}
        />
        <button type="submit" className="flow-btn flow-btn-ghost px-3.5 h-10 text-sm">
          {justSaved ? <Check className="w-4 h-4" /> : 'Guardar'}
        </button>
      </div>
      <p id="spotify-playlist-help" className="text-xs leading-relaxed" style={{ color: error ? 'var(--flow-amber-soft)' : 'var(--flow-fg-3)' }}>
        {error || 'En Spotify: ⋯ de la playlist → Compartir → Copiar enlace. Si al empezar el foco ya está sonando algo, Safad no lo cambia.'}
      </p>
      {savedUrl && !error && (
        <a href={savedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-4 self-start" style={{ color: 'var(--flow-fg-3)' }}>
          Abrir la playlist en Spotify
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </form>
  );
}

/**
 * Sección "Spotify" de los ajustes del Pomodoro: conexión, playlist de foco y automatismos.
 * Es opcional: si la integración no está disponible, SettingsSheet ni siquiera muestra la pestaña.
 */
export function SpotifySettings() {
  const { status, notice, settings: storedSettings } = useSpotifyState();
  const settings = storedSettings || DEFAULT_SETTINGS;
  const [localNotice, setLocalNotice] = useState(null);
  const [isStarting, setIsStarting] = useState(false);

  const handleConnect = async () => {
    setLocalNotice(null);
    setIsStarting(true);
    const res = await spotifyAuth.beginLogin();
    // Si todo va bien, el navegador ya está saliendo hacia Spotify
    if (!res.ok) {
      setIsStarting(false);
      setLocalNotice(res.reason);
    }
  };

  const message = NOTICES[localNotice] || NOTICES[notice] || null;
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || isStarting;
  const controlNotice = CONTROL_NOTICES[settings.control];

  return (
    <div className="flex flex-col gap-4 py-1">
      <div className="flow-panel-sunken p-4 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ background: isConnected ? 'rgba(30,215,96,0.16)' : 'var(--flow-base)', color: isConnected ? '#1ed760' : 'var(--flow-fg-3)' }}
            aria-hidden="true"
          >
            <Music2 className="w-5 h-5" />
          </span>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-semibold">Spotify</span>
            <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }} role="status" aria-live="polite">
              {status === 'connecting' ? 'Conectando…' : isConnected ? 'Conectado' : 'Sin conectar'}
            </span>
          </div>
        </div>

        {!isConnected && (
          <p className="text-xs leading-relaxed" style={{ color: 'var(--flow-fg-2)' }}>
            Conecta tu cuenta para que Safad pueda poner tu playlist de foco al empezar un bloque, pausarla en los descansos y
            mostrar lo que suena en el Modo Zen. Controlar la reproducción requiere Spotify Premium.
          </p>
        )}

        {message && (
          <p className="text-xs leading-relaxed" style={{ color: 'var(--flow-amber-soft)' }}>
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {isConnected ? (
            <button type="button" onClick={() => spotifyAuth.disconnect()} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm">
              <LogOut className="w-4 h-4" />
              Desconectar
            </button>
          ) : (
            <button type="button" onClick={handleConnect} disabled={isBusy} className="flow-btn flow-btn-primary px-3.5 py-2 text-sm">
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music2 className="w-4 h-4" />}
              {isBusy ? 'Conectando…' : 'Conectar con Spotify'}
            </button>
          )}
        </div>

        {isConnected && (
          <a
            href="https://www.spotify.com/account/apps/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs underline underline-offset-4 self-start"
            style={{ color: 'var(--flow-fg-3)' }}
          >
            Desconectar solo borra la sesión en este navegador. Para revocar el acceso por completo, hazlo en tu cuenta de Spotify
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        )}
      </div>

      {isConnected && (
        <div className="flex flex-col">
          {controlNotice && (
            <div className="flow-panel-sunken p-3.5 flex flex-col gap-2 mb-1">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--flow-amber-soft)' }}>
                {controlNotice}
              </p>
              <button type="button" onClick={() => updateSpotifySettings({ control: 'unknown' })} className="flow-btn flow-btn-ghost self-start px-3 py-1.5 text-xs">
                <RotateCcw className="w-3.5 h-3.5" />
                Volver a intentarlo
              </button>
            </div>
          )}

          <PlaylistField playlistUri={settings.playlistUri} />

          <Toggle
            id="spotify-autoplay"
            checked={settings.autoPlay}
            onChange={(e) => updateSpotifySettings({ autoPlay: e.target.checked })}
            label="Poner la playlist al empezar el foco"
            description="Al iniciar o reanudar un bloque de foco. Si Spotify está pausado en esta misma playlist, continúa donde se quedó."
          />
          <Toggle
            id="spotify-autopause"
            checked={settings.autoPause}
            onChange={(e) => updateSpotifySettings({ autoPause: e.target.checked })}
            label="Pausar la música en los descansos"
            description="Los sonidos de Safad siguen sonando igual."
          />

          <div className="flex flex-col gap-2 py-3.5">
            <span id="spotify-zen-card-label" className="text-sm font-semibold">
              Tarjeta "Ahora suena" en el Modo Zen
            </span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="spotify-zen-card-label">
              {ZEN_CARD_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.zenCardMode === o.id}
                  onClick={() => updateSpotifySettings({ zenCardMode: o.id })}
                  className={`flow-chip ${settings.zenCardMode === o.id ? 'is-on' : ''}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--flow-fg-3)' }}>
              {ZEN_CARD_OPTIONS.find((o) => o.id === settings.zenCardMode)?.description} Vuelve a verse al cambiar de canción, al pausar o
              reanudar y al mover el ratón o tocar la pantalla.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { 
  Headphones, 
  Play, 
  Pause, 
  Volume2, 
  X, 
  Waves, 
  CloudRain, 
  Sparkles, 
  Coffee, 
  Wind, 
  Flame, 
  Compass, 
  Moon, 
  Sliders, 
  Info 
} from 'lucide-react';
import { 
  FOCUS_SOUND_PRESETS, 
  startFocusSound, 
  stopFocusSound, 
  setFocusVolume, 
  getFocusSoundState,
  subscribeFocusAudio,
  isPomodoroSyncEnabled,
  setPomodoroSyncEnabled
} from '../utils/audio';

const ICON_MAP = {
  Waves: Waves,
  CloudRain: CloudRain,
  Sparkles: Sparkles,
  Coffee: Coffee,
  Wind: Wind,
  Flame: Flame,
  Compass: Compass,
  Moon: Moon,
};

export function FocusAudioControl({ isZenMode = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(() => getFocusSoundState().isPlaying);
  const [activePreset, setActivePreset] = useState(() => getFocusSoundState().activePresetId || 'brown_noise');
  const [volume, setVolume] = useState(() => getFocusSoundState().volume ?? 0.50);
  const [isSyncEnabled, setIsSyncEnabled] = useState(() => isPomodoroSyncEnabled());

  useEffect(() => {
    const syncState = () => {
      const state = getFocusSoundState();
      setIsPlaying(state.isPlaying);
      if (state.activePresetId) {
        setActivePreset(state.activePresetId);
      }
      setVolume(state.volume);
      setIsSyncEnabled(isPomodoroSyncEnabled());
    };

    syncState();
    const unsubscribe = subscribeFocusAudio(syncState);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        e.stopImmediatePropagation();
        setIsOpen(false);
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown, true);
      return () => window.removeEventListener('keydown', handleKeyDown, true);
    }
  }, [isOpen]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopFocusSound(true);
    } else {
      startFocusSound(activePreset, volume);
    }
  };

  const handleSelectPreset = (presetId) => {
    setActivePreset(presetId);
    startFocusSound(presetId, volume);
  };

  const handleVolumeChange = (e) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    setFocusVolume(val);
  };

  const handleToggleSync = () => {
    const next = !isSyncEnabled;
    setIsSyncEnabled(next);
    setPomodoroSyncEnabled(next);
  };

  const currentPresetData = FOCUS_SOUND_PRESETS.find((p) => p.id === activePreset) || FOCUS_SOUND_PRESETS[0];

  return (
    <div className="relative">
      
      {/* Botón Principal en la Barra */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title="Paisajes sonoros científicos para estudio y concentración profunda"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base active:scale-[0.98] ${
          isPlaying
            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40 shadow-sm ring-1 ring-indigo-500/20'
            : 'bg-surface-card hover:bg-surface-subtle text-slate-300 hover:text-white border-subtle'
        }`}
      >
        <Headphones className={`w-3.5 h-3.5 ${isPlaying ? 'text-indigo-400 animate-pulse' : 'text-text-secondary'}`} />
        <span>
          {isPlaying ? (
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              <span className="truncate max-w-[110px] sm:max-w-none">{currentPresetData.name}</span>
            </span>
          ) : (
            <>
              <span className="hidden sm:inline">Sonidos de Estudio</span>
              <span className="sm:hidden">Sonidos</span>
            </>
          )}
        </span>
      </button>

      {/* Menú Desplegable Flotante */}
      {isOpen && (
        <>
          <div 
            className="fixed inset-0 z-40 bg-black/60 fade-enter" 
            aria-hidden="true"
            onClick={() => setIsOpen(false)} 
          />
          <div 
            role="dialog"
            aria-label="Panel de ambientes acústicos de estudio"
            className={`${
              isZenMode
                ? 'fixed top-16 sm:top-20 right-4 sm:right-6 md:right-8'
                : 'absolute right-0 mt-2'
            } w-80 sm:w-96 rounded-2xl bg-surface-elevated p-4 sm:p-5 shadow-elevated border border-subtle z-50 pop-in`}
          >
            
            {/* Cabecera */}
            <div className="flex items-center justify-between pb-3 border-b border-subtle">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  <Headphones className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    Ambiente & Concentración
                  </h4>
                  <p className="text-xs text-text-secondary font-normal">
                    Acústica procedural 2.0 anti-fatiga con variación infinita
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-text-secondary hover:text-white hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated active:scale-[0.98]"
                title="Cerrar panel"
                aria-label="Cerrar panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Play/Pause y Volumen Normalizado */}
            <div className="my-3 p-3 rounded-xl bg-surface-subtle border border-subtle flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-150 cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-subtle active:scale-[0.98] ${
                  isPlaying
                    ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/30'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Silenciar' : 'Reproducir'}</span>
              </button>

              <div className="flex items-center gap-2 flex-1 max-w-[160px]">
                <Volume2 className="w-3.5 h-3.5 text-text-secondary shrink-0" />
                <input
                  type="range"
                  min="0.05"
                  max="1.0"
                  step="0.01"
                  value={volume}
                  onChange={handleVolumeChange}
                  className="w-full accent-indigo-500 h-1.5 bg-slate-900 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1 focus-visible:ring-offset-surface-subtle"
                  title={`Volumen: ${Math.round(volume * 100)}%`}
                />
                <span className="text-xs tabular text-slate-200 w-8 text-right shrink-0">
                  {Math.round(volume * 100)}%
                </span>
              </div>
            </div>

            {/* Sincronización Inteligente con Pomodoro */}
            <div className="my-2.5 p-2.5 rounded-xl bg-surface-subtle border border-subtle flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg border transition-colors duration-150 ${
                  isSyncEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-surface-card text-text-secondary border-subtle'
                }`}>
                  <Sliders className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <span>Sincronizar con Pomodoro</span>
                  </div>
                  <p className="text-xs text-text-secondary leading-snug">
                    Inicia al estudiar y pausa en los descansos
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleSync}
                role="switch"
                aria-checked={isSyncEnabled}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-subtle ${
                  isSyncEnabled ? 'bg-indigo-600' : 'bg-slate-800'
                }`}
                title={isSyncEnabled ? 'Desactivar auto-reproducción' : 'Activar auto-reproducción con Pomodoro'}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    isSyncEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Lista de los 8 Ambientes Científicos */}
            <div className="space-y-2 my-2 max-h-72 sm:max-h-80 overflow-y-auto pr-1">
              {FOCUS_SOUND_PRESETS.map((preset) => {
                const IconComponent = ICON_MAP[preset.icon] || Headphones;
                const isSelected = activePreset === preset.id;
                const isCurrentPlaying = isSelected && isPlaying;

                return (
                  <div
                    key={preset.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectPreset(preset.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectPreset(preset.id);
                      }
                    }}
                    className={`p-3 rounded-xl border transition-colors duration-150 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-elevated ${
                      isSelected
                        ? 'bg-surface-subtle border-indigo-500/50 shadow-sm ring-1 ring-indigo-500/30'
                        : 'bg-surface-card/60 border-subtle hover:bg-surface-subtle hover:border-slate-700/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <div className={`p-1.5 rounded-lg border ${preset.badge}`}>
                          <IconComponent className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-bold text-white">
                          {preset.name}
                        </span>
                      </div>

                      {isCurrentPlaying ? (
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                      ) : (
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${preset.badge}`}>
                          {preset.label}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 leading-snug mb-1">
                      {preset.desc}
                    </p>

                    <p className="text-xs text-text-secondary flex items-start gap-1 leading-normal italic">
                      <Info className="w-3 h-3 shrink-0 mt-0.5 text-text-secondary" />
                      <span>{preset.science}</span>
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 text-center text-xs text-text-secondary border-t border-subtle">
              🌿 DSP estéreo anti-fatiga con limitador dinámico para largas jornadas
            </div>

          </div>
        </>
      )}

    </div>
  );
}

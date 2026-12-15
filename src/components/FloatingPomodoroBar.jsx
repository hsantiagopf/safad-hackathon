import React from 'react';
import { Play, Pause, Flame, Brain, Coffee, ArrowUpRight } from 'lucide-react';
import { getPhaseTheme, getPhaseCssVars } from './ui/tokens';

/**
 * Píldora flotante con el Pomodoro en curso mientras el estudiante está en otra vista.
 * Lenguaje visual v3.1 (icono del modo, etiqueta, dígitos y combo del legacy);
 * en móvil se apoya sobre la barra de pestañas inferior.
 */
export function FloatingPomodoroBar({
  isVisible,
  mode, // 'focus' | 'shortBreak' | 'longBreak'
  formattedTime,
  isRunning,
  isOvertime,
  comboCount,
  onToggleRun,
  onOpenPomodoroView,
}) {
  if (!isVisible) return null;

  const isFocus = mode === 'focus';
  const theme = getPhaseTheme(mode, 'deep_flow', isOvertime);
  const label = isOvertime ? 'Tiempo extra' : isFocus ? 'Enfoque activo' : mode === 'longBreak' ? 'Pausa larga NSDR' : 'Pausa corta';
  const ModeIcon = isFocus ? Brain : Coffee;

  return (
    <div
      className="flow fixed z-40 left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] md:bottom-6 enter"
      style={getPhaseCssVars(theme)}
    >
      <div
        className="relative flex items-center gap-3 pl-2 pr-2 py-2 rounded-2xl border overflow-hidden"
        style={{
          background: 'rgba(22, 30, 49, 0.88)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderColor: 'color-mix(in srgb, var(--phase) 45%, transparent)',
          boxShadow: '0 16px 36px -10px rgba(0,0,0,0.65), 0 0 26px color-mix(in srgb, var(--phase) 22%, transparent)',
        }}
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px]" style={{ background: 'linear-gradient(90deg, var(--phase-from), var(--phase-2))' }} />
        <button
          type="button"
          onClick={onOpenPomodoroView}
          title="Volver al temporizador"
          className="group flex items-center gap-3 pr-1 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
        >
          <span
            className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center border ${isRunning ? 'urgency-pulse' : ''}`}
            style={{
              color: 'var(--phase-soft)',
              background: 'color-mix(in srgb, var(--phase) 20%, transparent)',
              borderColor: 'color-mix(in srgb, var(--phase) 45%, transparent)',
              '--u': 'var(--phase)',
            }}
            aria-hidden="true"
          >
            <ModeIcon className="w-4 h-4" />
          </span>
          <span className="flex flex-col items-start text-left">
            <span className="flex items-center gap-1.5">
              <span className="flow-eyebrow text-[10px] transition-colors group-hover:text-white" style={{ color: 'var(--flow-fg-3)' }}>
                {label}
              </span>
              {comboCount > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold" style={{ color: 'var(--flow-amber-soft)' }}>
                  <Flame className="w-3 h-3" />
                  {comboCount}x
                </span>
              )}
            </span>
            <span className="flex items-center gap-1 flow-num text-lg leading-tight">
              {isOvertime ? `+${formattedTime}` : formattedTime}
              <ArrowUpRight className="w-3.5 h-3.5 transition-colors group-hover:text-white" style={{ color: 'var(--flow-fg-3)' }} />
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleRun}
          aria-label={isRunning ? 'Pausar temporizador' : 'Reanudar temporizador'}
          title={isRunning ? 'Pausar temporizador' : 'Reanudar temporizador'}
          className={`flow-btn ${isRunning ? 'flow-btn-ghost' : 'flow-btn-phase'} w-10 h-10 rounded-xl`}
        >
          {isRunning ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
        </button>
      </div>
    </div>
  );
}

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Play, Pause, Gift, Lock, Minimize2, Target } from 'lucide-react';
import { FocusAudioControl } from '../FocusAudioControl';
import { PomodoroAlertToggle } from '../PomodoroAlertToggle';
import { OvertimeGraceCountdownCard } from '../OvertimeGraceCountdownCard';
import { ComboChip } from './ComboChip';
import { formatNumber, getPhaseCssVars } from '../ui/tokens';
import { SpotifyErrorBoundary } from '../spotify/SpotifyErrorBoundary';
import { SpotifyNowPlaying } from '../spotify/SpotifyNowPlaying';

/**
 * Modo Zen v3.1: la composición del legacy subida de nivel.
 * Dígitos gigantes con el halo de la fase, píldora de fase, explicación científica,
 * la micro-meta activa, cofre y una barra de progreso fina en el borde inferior.
 * Esc sale (lo gestiona PomodoroSection); Espacio pausa o reanuda.
 */
export function ZenMode({ ctx, isOpen, isClosing, onClose }) {
  const { pomodoro, theme, progressRatio, cognitivePhase, comboInfo, activeProfileObj, currentBreakTip } = ctx;
  const {
    config,
    rewards,
    mode,
    isRunning,
    elapsedSeconds,
    blockIntegrity,
    isOvertime,
    isSimulationMode,
    overtimeGraceState,
    skipOvertimeGrace,
    formattedTime,
    cycleBlockIndex,
    blockIntention,
    microTasks,
    toggleRun,
    finalizeFocusBlock,
  } = pomodoro;
  const graceActive = !!overtimeGraceState?.active;

  // Espacio: pausar / reanudar (la cortesía de overtime tiene sus propios atajos)
  useEffect(() => {
    if (!isOpen || graceActive) return;
    const onKey = (e) => {
      if (e.code !== 'Space') return;
      const el = document.activeElement;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'button' || el?.isContentEditable) return;
      e.preventDefault();
      toggleRun();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, graceActive, toggleRun]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isFocus = mode === 'focus';
  const activeGoal = microTasks.find((t) => !t.completed);
  const pillText = isFocus
    ? isOvertime
      ? cognitivePhase.shortLabel
      : cognitivePhase.name
    : mode === 'longBreak'
    ? 'Restauración profunda NSDR'
    : 'Descanso neuro-restaurador';
  const primaryLabel = isRunning ? 'Pausar' : elapsedSeconds > 0 ? 'Continuar' : isFocus ? 'Iniciar enfoque Flow' : 'Iniciar pausa';

  const claim = () => {
    if (finalizeFocusBlock()) onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modo Zen"
      style={getPhaseCssVars(theme)}
      className={`flow fixed inset-0 z-[100] flex flex-col select-none overflow-hidden transition-[opacity,transform] duration-250 ease-out ${
        isClosing ? 'opacity-0 scale-[0.99] pointer-events-none' : 'opacity-100 zen-enter'
      }`}
    >
      {/* Fondo: base oscura del legacy con el halo de la fase */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(55% 60% at 50% 46%, color-mix(in srgb, var(--phase) 14%, transparent), transparent 72%), #070a10',
          transition: 'background 0.8s',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ background: 'linear-gradient(90deg, var(--phase-from), var(--phase-2))', boxShadow: '0 0 22px var(--phase)', transition: 'background 0.8s' }}
      />

      {/* Cabecera: perfil y combo · sonidos, alerta y salir.
          z-20 (por encima de main/footer, z-10): los paneles flotantes de sonidos y alerta viven dentro
          de este contexto de apilamiento; con z-10 el <main> posterior los tapaba y se tragaba los clics. */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 sm:px-10 pt-6">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span
            className="flow-eyebrow px-3.5 py-1.5 rounded-full border truncate max-w-[60vw]"
            style={{ color: 'var(--flow-indigo-soft)', borderColor: 'rgba(99,102,241,0.45)', background: 'rgba(99,102,241,0.12)' }}
          >
            {activeProfileObj.name}
          </span>
          <ComboChip comboInfo={comboInfo} compact />
        </div>
        <div className="flex items-center gap-2">
          <FocusAudioControl isZenMode={true} />
          <PomodoroAlertToggle isZenMode={true} />
          <button type="button" onClick={onClose} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm">
            <Minimize2 className="w-4 h-4" />
            Salir Zen
          </button>
        </div>
      </header>

      {/* Centro */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center gap-6 px-5 py-6 overflow-y-auto text-center">
        <span className="flow-pill-phase max-w-[92vw] truncate text-[11px] sm:text-xs">{pillText}</span>

        <span
          role="timer"
          aria-live="off"
          className="flow-digits text-[clamp(5rem,17vw,11rem)] leading-[0.95] tracking-[-0.05em]"
          style={{ textShadow: '0 0 60px color-mix(in srgb, var(--phase) 38%, transparent)' }}
        >
          {isOvertime ? `+${formattedTime}` : formattedTime}
        </span>

        <p className="max-w-2xl text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--flow-fg-2)' }}>
          {isFocus ? cognitivePhase.description : currentBreakTip.desc}
        </p>

        {isFocus && (activeGoal || blockIntention) && (
          <div className="flow-panel-sunken inline-flex items-center gap-3 px-4 py-2.5 max-w-[92vw]">
            <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--phase-soft)' }} aria-hidden="true" />
            <span className="flow-eyebrow shrink-0" style={{ color: 'var(--flow-fg-3)' }}>
              {activeGoal ? 'Ahora' : 'Intención'}
            </span>
            <span className="text-sm font-semibold truncate">{activeGoal ? activeGoal.text : blockIntention}</span>
          </div>
        )}

        <div className="w-full max-w-md empty:hidden">
          <OvertimeGraceCountdownCard
            isActive={graceActive}
            secondsRemaining={overtimeGraceState?.secondsRemaining ?? 10}
            totalSeconds={overtimeGraceState?.totalSeconds ?? 10}
            isRunning={isRunning}
            isSimulation={isSimulationMode}
            onClaimRest={claim}
            onContinueNow={skipOvertimeGrace}
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={toggleRun}
            className={`flow-btn ${isRunning || !isFocus ? 'flow-btn-phase' : 'flow-btn-primary'} px-7 py-4 text-base rounded-2xl`}
          >
            {isRunning ? <Pause className="w-5 h-5" fill="currentColor" /> : <Play className="w-5 h-5" fill="currentColor" />}
            {primaryLabel}
          </button>
          {isFocus &&
            !graceActive &&
            (blockIntegrity.isValid ? (
              <button type="button" onClick={claim} className="flow-btn flow-btn-reward flow-claim-pulse px-5 py-4 rounded-2xl text-sm">
                <Gift className="w-4 h-4" />
                Reclamar cofre
              </button>
            ) : (
              <span
                className="flow-panel-sunken inline-flex items-center gap-2.5 px-4 py-3.5 text-sm font-semibold"
                style={{ color: 'var(--flow-fg-2)' }}
                title={blockIntegrity.reason}
              >
                <Lock className="w-4 h-4" style={{ color: 'var(--flow-amber)' }} aria-hidden="true" />
                Cofre bloqueado
                <span className="flow-num">{blockIntegrity.completionPct}%</span>
              </span>
            ))}
        </div>
      </main>

      {/* Pie */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 sm:px-10 pb-6 pb-safe text-xs" style={{ color: 'var(--flow-fg-3)' }}>
        <span>
          Bloque {cycleBlockIndex} de {config.sessionsBeforeLongBreak} · <span className="flow-num">{formatNumber(rewards.coins)}</span> 💎
        </span>
        <SpotifyErrorBoundary>
          <SpotifyNowPlaying active={!isClosing} />
        </SpotifyErrorBoundary>
        <span className="hidden sm:inline-flex items-center gap-1.5">
          <kbd className="flow-num px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--flow-line-strong)', background: 'var(--flow-subtle)' }}>
            Espacio
          </kbd>
          pausa ·
          <kbd className="flow-num px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--flow-line-strong)', background: 'var(--flow-subtle)' }}>
            Esc
          </kbd>
          salir
        </span>
      </footer>

      {/* Progreso del bloque en el borde inferior */}
      <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: 'rgba(255,255,255,0.05)' }} aria-hidden="true">
        <div
          className="h-full"
          style={{
            width: `${Math.min(1, Math.max(0, progressRatio)) * 100}%`,
            background: 'linear-gradient(90deg, var(--phase-from), var(--phase-2))',
            boxShadow: '0 0 12px var(--phase)',
            transition: 'width 1s linear',
          }}
        />
      </div>
    </div>,
    document.body
  );
}

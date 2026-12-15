import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Maximize2,
  Gift,
  Lock,
  SkipForward,
  Volume2,
  VolumeX,
  FlaskConical,
} from 'lucide-react';
import { PomodoroAlertToggle } from '../PomodoroAlertToggle';
import { OvertimeGraceCountdownCard } from '../OvertimeGraceCountdownCard';
import { FlowDial } from './FlowDial';
import { PhaseMonitor, IntentionPanel, QuestsPanel } from './SidePanels';

const MODES = [
  { id: 'focus', label: 'Enfoque', key: 'focusMinutes' },
  { id: 'shortBreak', label: 'Pausa', key: 'shortBreakMinutes' },
  { id: 'longBreak', label: 'NSDR', key: 'longBreakMinutes' },
];

/** Texto del botón principal: siempre dice lo que hace */
function getPrimaryLabel({ isRunning, elapsedSeconds, mode }) {
  if (isRunning) return 'Pausar';
  if (elapsedSeconds > 0) return mode === 'focus' ? 'Continuar' : 'Continuar pausa';
  if (mode === 'focus') return 'Iniciar enfoque Flow';
  return mode === 'longBreak' ? 'Iniciar NSDR' : 'Iniciar pausa';
}

/** Escenario del reloj: modos, anillo, controles con texto, cofre y fases */
function TimerStage({ ctx }) {
  const { pomodoro, progressRatio, cognitivePhase, onOpenZen } = ctx;
  const {
    config,
    mode,
    isRunning,
    elapsedSeconds,
    blockIntegrity,
    isOvertime,
    isSimulationMode,
    cancelSimulation,
    overtimeGraceState,
    skipOvertimeGrace,
    formattedTime,
    cycleBlockIndex,
    updateConfig,
    switchMode,
    toggleRun,
    extendLiveTime,
    resetCurrentBlock,
    finalizeFocusBlock,
    finishEarly,
  } = pomodoro;

  const graceActive = !!overtimeGraceState?.active;
  const isFocus = mode === 'focus';
  const totalBlocks = Math.min(12, Math.max(1, config.sessionsBeforeLongBreak));
  const pillText = isFocus
    ? cognitivePhase.shortLabel
    : mode === 'longBreak'
      ? 'Restauración profunda NSDR'
      : 'Descanso neuro-restaurador';

  return (
    <section
      aria-label="Temporizador Pomodoro"
      className="flow-stage flow-topbar-phase px-4 pt-5 pb-5 sm:px-6 flex flex-col items-center gap-5"
    >
      {/* Modos y herramientas */}
      <div className="timer-toolbar w-full flex flex-wrap items-center justify-center sm:justify-between">
        <div className="flow-segmented" role="group" aria-label="Modo del temporizador">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => switchMode(m.id, false)}
              aria-pressed={mode === m.id}
              className={`flow-segment ${mode === m.id ? 'is-on' : ''}`}
            >
              {m.label}
              <span className="flow-num ml-1 font-semibold opacity-75">{config[m.key]}m</span>
            </button>
          ))}
        </div>
        <div className="timer-tools flex flex-wrap items-center justify-center">
          <PomodoroAlertToggle />
          <button
            type="button"
            onClick={() => updateConfig({ soundEnabled: !config.soundEnabled })}
            aria-pressed={!!config.soundEnabled}
            title={config.soundEnabled ? 'Silenciar los efectos de sonido' : 'Activar los efectos de sonido'}
            className="flow-btn flow-btn-ghost px-2.5 py-1.5 text-xs"
          >
            {config.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{config.soundEnabled ? 'Sonido' : 'Silencio'}</span>
          </button>
          <button
            type="button"
            data-tour="flow-zen"
            onClick={onOpenZen}
            aria-label="Abrir Modo Zen"
            title="Temporizador a pantalla completa (Esc para salir)"
            className="flow-btn flow-btn-ghost px-2.5 py-1.5 text-xs"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Modo Zen
          </button>
        </div>
      </div>

      {/* Anillo */}
      <FlowDial
        progress={progressRatio}
        className={isOvertime ? 'clock overtime' : 'clock'}
      >
        <span className="flow-pill-phase max-w-[86%] truncate text-[10px] sm:text-[11px] tracking-[0.08em] sm:tracking-[0.12em]">
          {pillText}
        </span>
        <span
          role="timer"
          aria-live="off"
          className="flow-digits flow-digits-glow mt-3 text-[clamp(3.5rem,14vw,5.5rem)]"
        >
          {isOvertime ? `+${formattedTime}` : formattedTime}
        </span>
        <span className="mt-3 flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: totalBlocks }).map((_, idx) => {
            const n = idx + 1;
            const isCurrent = n === cycleBlockIndex;
            const isDone = n < cycleBlockIndex;
            return (
              <span
                key={n}
                className="h-[5px] w-[18px] rounded-full transition-colors duration-300"
                style={{
                  background: isCurrent
                    ? 'var(--phase)'
                    : isDone
                      ? 'var(--flow-indigo)'
                      : 'rgba(255,255,255,0.12)',
                  boxShadow: isDone ? '0 0 8px var(--flow-indigo)' : undefined,
                }}
              />
            );
          })}
        </span>
        <span className="mt-1.5 text-xs" style={{ color: 'var(--flow-fg-3)' }}>
          Bloque {cycleBlockIndex} de {config.sessionsBeforeLongBreak}
        </span>
      </FlowDial>

      {/* Extender (sin opción de restar tiempo) */}
      {isFocus && (
        <div className="flex gap-2 extensions">
          <button
            type="button"
            onClick={() => extendLiveTime(60)}
            title="Añadir 1 minuto al compromiso de este bloque"
            className="flow-btn flow-btn-ghost px-3 py-1 text-xs flow-num"
          >
            +1 min
          </button>
          <button
            type="button"
            onClick={() => extendLiveTime(300)}
            title="Extender 5 minutos más de estado de Flow"
            className="flow-btn flow-btn-ghost px-3 py-1 text-xs flow-num"
            style={{ color: 'var(--flow-indigo-soft)', borderColor: 'rgba(99,102,241,0.4)' }}
          >
            +5 min Flow
          </button>
        </div>
      )}

      {/* Cortesía de overtime (gestiona su propia entrada y salida) */}
      <div className="w-full max-w-lg empty:hidden">
        <OvertimeGraceCountdownCard
          isActive={graceActive}
          secondsRemaining={overtimeGraceState?.secondsRemaining ?? 10}
          totalSeconds={overtimeGraceState?.totalSeconds ?? 10}
          isRunning={isRunning}
          isSimulation={isSimulationMode}
          onClaimRest={finalizeFocusBlock}
          onContinueNow={skipOvertimeGrace}
        />
      </div>

      {/* Controles principales */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 controls" data-tour="flow-controls">
        <button
          type="button"
          onClick={toggleRun}
          className={`flow-btn ${isRunning || !isFocus ? 'flow-btn-phase' : 'flow-btn-primary'} px-6 py-3.5 text-[15px] rounded-[14px]`}
        >
          {isRunning ? (
            <Pause className="w-4 h-4" fill="currentColor" />
          ) : (
            <Play className="w-4 h-4" fill="currentColor" />
          )}
          {getPrimaryLabel({ isRunning, elapsedSeconds, mode })}
        </button>

        {!graceActive &&
          (isFocus ? (
            blockIntegrity.isValid ? (
              <button
                type="button"
                onClick={finalizeFocusBlock}
                title="Has cumplido el 100 % del bloque"
                className="flow-btn flow-btn-reward flow-claim-pulse px-5 py-3.5 rounded-[14px] text-sm"
              >
                <Gift className="w-4 h-4" />
                Reclamar cofre
              </button>
            ) : (
              <div
                className="chest-status flow-panel-sunken inline-flex items-center gap-2.5 px-3.5 py-3 text-[13px] font-semibold"
                style={{ color: 'var(--flow-fg-2)' }}
                title={blockIntegrity.reason}
              >
                <Lock className="w-3.5 h-3.5" style={{ color: 'var(--flow-amber)' }} aria-hidden="true" />
                Cofre protegido
                <span className="flow-bar w-14 block" style={{ height: 5 }} aria-hidden="true">
                  <span className="flow-fill-amber" style={{ width: `${blockIntegrity.completionPct}%` }} />
                </span>
                <span className="flow-num">{blockIntegrity.completionPct}%</span>
              </div>
            )
          ) : (
            <button
              type="button"
              onClick={() => switchMode('focus', false)}
              className="flow-btn flow-btn-ghost px-4 py-3 text-[13px] rounded-[14px]"
            >
              <SkipForward className="w-4 h-4" />
              Volver al enfoque
            </button>
          ))}

        {isFocus && elapsedSeconds >= 60 && !graceActive && (
          <button
            type="button"
            onClick={() => finishEarly?.()}
            title="Guarda los minutos efectivos sin recompensa y abre el cierre"
            className="flow-btn flow-btn-ghost px-4 py-3 text-[13px] rounded-[14px]"
          >
            Terminar antes
          </button>
        )}

        <button
          type="button"
          onClick={resetCurrentBlock}
          aria-label="Reiniciar bloque"
          title="Reiniciar el bloque actual (perderás el avance y tu combo si ya habías empezado)"
          className="flow-btn flow-btn-ghost w-11 h-11 rounded-xl"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {isSimulationMode && (
        <p
          className="inline-flex flex-wrap items-center justify-center gap-2 text-sm font-semibold"
          style={{ color: 'var(--flow-amber-soft)' }}
        >
          <FlaskConical className="w-4 h-4" />
          Modo simulación: 0 XP y 0 cristales
          <button
            type="button"
            onClick={cancelSimulation || resetCurrentBlock}
            className="underline underline-offset-4 cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-[color:var(--flow-amber-soft)]"
          >
            Salir de la prueba
          </button>
        </p>
      )}
    </section>
  );
}

export function TimerTab({ ctx }) {
  const { dailyQuests, pomodoro } = ctx;
  const completed = dailyQuests.filter((q) => q.completed).length;
  const available = dailyQuests.some((q) => q.completed && !q.claimed);
  return (
    <div className="cockpit" data-mode={pomodoro.mode}>
      <TimerStage ctx={ctx} />
      <aside className="flex flex-col" aria-label="Panel del bloque">
        <IntentionPanel ctx={ctx} />
        <PhaseMonitor ctx={ctx} />
        <details className="missions flow-panel">
          <summary>
            <Gift size={17} />
            Misiones de hoy {available && <em>Premio disponible</em>}
            <span>
              {completed}/{dailyQuests.length}
            </span>
          </summary>
          <QuestsPanel ctx={ctx} />
        </details>
      </aside>
    </div>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { Gift, FastForward, Pause, ShieldCheck } from 'lucide-react';

/**
 * Tarjeta discreta e interactiva con cuenta atrás de cortesía (10s por defecto)
 * previa al inicio automático del Overtime tras cumplir un bloque de enfoque Pomodoro.
 *
 * Cumple estrictamente con las reglas de runtime-verification:
 * - Diseño discreto y estilizado (no intrusivo, integrado bajo el reloj)
 * - Ciclo de vida con desvanecimiento suave (sin desmontaje abrupto del DOM)
 * - Aislamiento estricto de temporizadores de animación de salida
 * - Desacoplamiento determinista de lógica de negocio (onClaimRest / onContinueNow)
 */
export function OvertimeGraceCountdownCard({
  isActive = false,
  secondsRemaining = 10,
  totalSeconds = 10,
  isRunning = true,
  isSimulation = false,
  onClaimRest,
  onContinueNow,
}) {
  const [isVisible, setIsVisible] = useState(isActive);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef(null);

  // Sincronización del ciclo de vida visual con fade-in y fade-out armónico
  useEffect(() => {
    if (isActive) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsVisible(true);
      setIsClosing(false);
    } else if (isVisible && !isClosing) {
      setIsClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setIsVisible(false);
        setIsClosing(false);
      }, 260);
    }
  }, [isActive, isVisible, isClosing]);

  // Aislamiento estricto de limpieza de timer al desmontar el componente
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  if (!isVisible) return null;

  const safeTotal = Math.max(1, totalSeconds);
  const safeRem = Math.max(0, Math.min(safeTotal, secondsRemaining));
  const progressPct = Math.round((safeRem / safeTotal) * 100);

  // Mini anillo de cuenta atrás
  const r = 15;
  const c = 2 * Math.PI * r;

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Cuenta atrás para inicio de tiempo extra"
      className={`transition-[opacity,transform] duration-250 ease-out ${
        isClosing ? 'opacity-0 translate-y-1 pointer-events-none' : 'opacity-100 enter'
      }`}
    >
      <div
        className="relative w-full rounded-2xl border px-4 py-3.5 flex flex-col items-stretch gap-3 text-left overflow-hidden"
        style={{
          borderColor: 'rgba(217, 70, 239, 0.45)',
          background: 'linear-gradient(135deg, rgba(217,70,239,0.14), rgba(168,85,247,0.06) 60%), var(--flow-elevated, #1b243b)',
          boxShadow: '0 0 32px rgba(217, 70, 239, 0.22)',
        }}
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px]" style={{ background: 'linear-gradient(90deg, #d946ef, #a855f7)' }} />
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="relative w-10 h-10 shrink-0" aria-hidden="true">
            <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
              <circle cx="18" cy="18" r={r} fill="none" stroke="#1e293b" strokeWidth="3" />
              <circle
                cx="18"
                cy="18"
                r={r}
                fill="none"
                stroke="#d946ef"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={c * (1 - progressPct / 100)}
                style={{ transition: 'stroke-dashoffset 1s linear', filter: 'drop-shadow(0 0 4px #d946ef)' }}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center flow-num text-sm text-fuchsia-200">
              {safeRem}
            </span>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">¡Bloque cumplido! Cofre desbloqueado</p>
            <p className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: 'var(--flow-fg-2, #a9b5c8)' }}>
              <span>Tiempo extra en {safeRem} s</span>
              {!isRunning && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Pause className="w-3 h-3" /> en pausa
                </span>
              )}
              {isSimulation && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <ShieldCheck className="w-3 h-3" /> demo
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 w-full">
          <button
            type="button"
            onClick={onClaimRest}
            title={isSimulation ? 'Ver cofre demo y salir de la simulación (Enter)' : 'Detener ahora, reclamar cofre y descansar (Enter)'}
            className="flow-btn flow-btn-reward px-3 py-2 text-sm rounded-lg"
          >
            <Gift className="w-4 h-4" />
            {isSimulation ? 'Cofre demo' : 'Reclamar y descansar'}
            <kbd className="hidden sm:inline ml-1 px-1 rounded border border-black/20 text-xs font-sans font-semibold opacity-70">↵</kbd>
          </button>
          <button
            type="button"
            onClick={onContinueNow}
            title="Continuar al tiempo extra de inmediato (Espacio)"
            className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm rounded-lg"
          >
            <FastForward className="w-4 h-4 text-fuchsia-300" />
            Tiempo extra
            <kbd className="hidden sm:inline ml-0.5 px-1 rounded border border-white/15 text-[10px] font-sans font-semibold opacity-70">Espacio</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

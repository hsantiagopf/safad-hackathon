import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Minimize2 } from 'lucide-react';
import { calculateCountdown, formatDateTimeFullSpanish, useLiveTime, getUrgencyLevel } from '../utils/time';
import { getColorConfig } from '../types/exam';
import { FocusAudioControl } from './FocusAudioControl';
import { PomodoroAlertToggle } from './PomodoroAlertToggle';
import { getSubjectTone, pad2 } from './ui/tokens';

/**
 * Modo Zen de un examen (zona de luz): cuenta atrás a pantalla completa con el halo
 * del color de la materia. Ciclo de cierre suave y Escape: lógica de v2.12.7.
 */
export function FocusModeModal({ exam, isOpen, onClose }) {
  const [isClosing, setIsClosing] = useState(false);
  const [renderedExam, setRenderedExam] = useState(exam);
  const closeTimerRef = useRef(null);

  useEffect(() => {
    if (isOpen && exam) {
      setRenderedExam(exam);
      setIsClosing(false);
    }
  }, [isOpen, exam]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 250);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !isClosing) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isClosing]);

  const currentExam = exam || renderedExam;
  const now = useLiveTime(1000, (isOpen || isClosing) && !!currentExam);

  if ((!isOpen && !isClosing) || !currentExam) return null;

  const countdown = calculateCountdown(currentExam.targetDate, now);
  const colorCfg = getColorConfig(currentExam.color);

  const tone = getSubjectTone(colorCfg.id);
  const isCritical = !currentExam.completed && getUrgencyLevel(currentExam.targetDate, now).level === 'critical';
  const glow = isCritical ? '#e5636a' : tone.hex;

  const units = [
    ...(countdown.days > 0 ? [{ v: pad2(countdown.days), l: countdown.days === 1 ? 'día' : 'días' }] : []),
    { v: pad2(countdown.hours), l: 'horas' },
    { v: pad2(countdown.minutes), l: 'min' },
    { v: pad2(countdown.seconds), l: 'seg', dim: true },
  ];

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Modo Zen: ${currentExam.title}`}
      className={`fixed inset-0 z-[100] bg-surface-base text-text-primary flex flex-col select-none overflow-hidden transition-[opacity,transform] duration-250 ease-out ${
        isClosing ? 'opacity-0 scale-[0.99] pointer-events-none' : 'opacity-100 zen-enter'
      }`}
    >
      {/* Luz: acento superior + halo ambiental de la materia */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ background: `linear-gradient(90deg, transparent, ${tone.hex}, transparent)`, boxShadow: `0 0 22px ${tone.hex}` }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none halo-breath"
        style={{ background: `radial-gradient(45% 40% at 50% 50%, ${glow}33, ${glow}0d 55%, transparent 75%)` }}
      />

      {/* Cabecera */}
      <header className="relative z-10 flex items-center justify-between gap-3 px-5 sm:px-10 pt-6">
        <span className="inline-flex items-center gap-2 text-sm text-text-secondary min-w-0">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tone.hex }} />
          <span className="truncate">{currentExam.subject}</span>
          {currentExam.classroom && <span className="hidden sm:inline text-text-muted">· {currentExam.classroom}</span>}
        </span>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Salir de Modo Zen (Escape)"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-border-strong text-text-secondary hover:text-text-primary hover:bg-surface-card transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          <Minimize2 className="w-4 h-4" />
          Salir
        </button>
      </header>

      {/* Centro */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center gap-6 px-5 text-center">
        <div className="flex flex-col gap-2 max-w-3xl">
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-text-primary text-balance">{currentExam.title}</h1>
          <p className="text-sm sm:text-base text-text-muted first-letter:uppercase">{formatDateTimeFullSpanish(currentExam.targetDate)}</p>
        </div>

        {!countdown.isPast ? (
          <div
            role="timer"
            aria-label={`Faltan ${countdown.days} días, ${countdown.hours} horas y ${countdown.minutes} minutos`}
            className="flex items-start justify-center gap-[clamp(0.5rem,2.5vw,2rem)]"
            style={{ textShadow: `0 0 48px ${glow}59` }}
          >
            {units.map((u, i) => (
              <React.Fragment key={u.l}>
                {i > 0 && (
                  <span aria-hidden="true" className="font-digits font-bold leading-none text-[clamp(3rem,13vw,9rem)] text-border-strong">
                    :
                  </span>
                )}
                <span className="flex flex-col items-center gap-3">
                  <span
                    className={`font-digits font-bold leading-none text-[clamp(3rem,13vw,9rem)] ${
                      u.dim && !isCritical ? 'text-text-secondary' : isCritical ? 'text-[#fde8e9]' : 'text-text-primary'
                    }`}
                  >
                    {u.v}
                  </span>
                  <span className="text-xs sm:text-sm text-text-muted">{u.l}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-3xl sm:text-5xl font-bold text-text-primary">Llegó el momento</p>
            <p className="text-sm text-text-secondary">El examen está en curso o ya terminó.</p>
          </div>
        )}
      </main>

      {/* Pie: audio en píldora */}
      <footer className="relative z-10 flex flex-col items-center gap-3 px-5 pb-6 pb-safe">
        <div className="flex items-center gap-2 p-1.5 rounded-full bg-surface-card/90 border border-subtle">
          <FocusAudioControl isZenMode={true} />
          <PomodoroAlertToggle isZenMode={true} />
        </div>
        <p className="text-xs text-text-muted">
          <kbd className="px-1.5 py-0.5 rounded border border-border-strong font-sans">Esc</kbd> para volver
        </p>
      </footer>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

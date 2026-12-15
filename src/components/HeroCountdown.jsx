import React, { useState, useEffect, useRef } from 'react';
import { Maximize2, MoreHorizontal, Plus, Edit3, CheckCircle2, CalendarPlus, Share2, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import { calculateCountdown, getUrgencyLevel, calculateTimeProgress, downloadIcsCalendar, useLiveTime } from '../utils/time';
import { getColorConfig } from '../types/exam';
import { playSuccessChime } from '../utils/audio';
import { getSubjectTone, getUrgencyTone, pad2 } from './ui/tokens';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Estado de urgencia en palabras (el color sale de URGENCY_TONES) */
const URGENCY_TEXT = {
  critical: 'Menos de 24 horas',
  warning: 'Menos de 3 días',
  soon: 'Esta semana',
  relaxed: 'Con tiempo',
  past: 'Finalizado',
};

const shortDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** Hoja de calendario: mes, día, día de la semana y hora del examen */
function CalendarSheet({ date }) {
  return (
    <div
      aria-hidden="true"
      className="shrink-0 w-full sm:w-28 rounded-xl border overflow-hidden grid grid-cols-[auto_auto_1fr_auto] items-center sm:block sm:text-center"
      style={{ borderColor: '#273141' }}
    >
      <div className="px-3 py-2.5 sm:px-0 sm:py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ background: '#1c2430' }}>
        {MONTHS[date.getMonth()]}
      </div>
      <div className="pl-3 sm:pl-0 sm:pt-3 sm:pb-0.5 text-[26px] sm:text-[44px] font-semibold leading-none tracking-tight tabular-nums">
        {date.getDate()}
      </div>
      <div className="pl-2 sm:pl-0 text-xs text-text-secondary">{WEEKDAYS[date.getDay()]}</div>
      <div
        className="px-3 sm:px-0 sm:mt-2.5 sm:py-1.5 sm:border-t font-digits text-[13px] text-text-secondary"
        style={{ borderColor: '#1c2430', letterSpacing: 0 }}
      >
        {pad2(date.getHours())}:{pad2(date.getMinutes())}
      </div>
    </div>
  );
}

/**
 * Protagonista de la pantalla Cuentas atrás: el examen más urgente (o el fijado).
 * Diseño Safad (opción C): hoja de calendario con la fecha, una frase con lo que falta,
 * y una escala discreta de verde a rojo entre el día en que se registró y el día del examen.
 * Sin panel de temas ni brillos.
 */
export function HeroCountdown({
  exam,
  onOpenFocusMode,
  onOpenDetails,
  onOpenTools,
  onToggleComplete,
  onEditExam,
  onOpenNewExam,
}) {
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const now = useLiveTime(1000, !!exam);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    const onPointer = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  if (!exam) {
    return (
      <section className="rounded-2xl border border-subtle bg-surface-card px-6 py-14 sm:py-16 text-center enter">
        <h2 className="text-xl sm:text-2xl font-semibold text-text-primary">Tu próxima cuenta atrás empieza aquí</h2>
        <p className="mt-2 text-sm text-text-secondary max-w-md mx-auto leading-relaxed">
          Añade tu primer examen y verás cuánto falta, segundo a segundo.
        </p>
        {onOpenNewExam && (
          <button
            type="button"
            onClick={onOpenNewExam}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-[13.5px] font-semibold bg-accent hover:bg-indigo-500 text-white transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base"
          >
            <Plus className="w-4 h-4" />
            Añadir mi primer examen
          </button>
        )}
      </section>
    );
  }

  const target = new Date(exam.targetDate);
  const created = new Date(exam.createdAt || exam.targetDate);
  const countdown = calculateCountdown(exam.targetDate, now);
  const urgency = getUrgencyLevel(exam.targetDate, now);
  const tone = getSubjectTone(getColorConfig(exam.color).id);
  const urgencyTone = getUrgencyTone(urgency.level);
  const progressPercent = Math.max(0, Math.min(100, calculateTimeProgress(exam.createdAt, exam.targetDate, now)));
  const isCritical = urgency.level === 'critical' && !exam.completed;

  const handleShare = async () => {
    const textToCopy = `Faltan ${countdown.days} días, ${countdown.hours} horas y ${countdown.minutes} minutos para el examen de ${exam.subject} (${exam.title}).`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(textToCopy);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Sin portapapeles disponible
    }
  };

  const handleCelebrate = () => {
    if (!exam.completed) {
      playSuccessChime();
      confetti({ particleCount: 90, spread: 65, origin: { y: 0.6 } });
    }
    onToggleComplete(exam.id);
  };

  const menuItem =
    'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-left text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:bg-surface-subtle';
  const iconBtn =
    'w-[34px] h-[34px] rounded-[9px] border flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-[#1c2430] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';

  return (
    <section
      key={exam.id}
      aria-label={`Cuenta atrás de ${exam.subject}`}
      className="rounded-2xl border border-subtle bg-surface-card px-[18px] pt-[22px] pb-5 sm:px-8 sm:pt-7 sm:pb-[26px] flex flex-col gap-6 enter-slow"
    >
      <div className="grid gap-[18px] sm:gap-7 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <CalendarSheet date={target} />

        <div className="flex flex-col gap-3 min-w-0">
          {/* Materia y examen · estado · acciones */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-text-secondary min-w-0">
              <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: tone.hex }} />
              <span className="truncate">{exam.subject}</span>
              <span className="text-text-muted">·</span>
              <span className="truncate text-[15px] font-semibold text-text-primary">{exam.title}</span>
            </span>
            <div className="flex items-center gap-2">
              <span className="mr-1.5 text-[13px] font-semibold" style={{ color: urgencyTone.hex }}>
                {exam.completed ? 'Completado' : URGENCY_TEXT[urgency.level] || urgencyTone.label}
              </span>
              <button
                type="button"
                onClick={() => onOpenFocusMode(exam)}
                title="Modo Zen en pantalla completa"
                aria-label="Modo Zen en pantalla completa"
                className={iconBtn}
                style={{ borderColor: '#273141' }}
              >
                <Maximize2 className="w-[15px] h-[15px]" />
              </button>
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Más acciones"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className={iconBtn}
                  style={{ borderColor: '#273141' }}
                >
                  <MoreHorizontal className="w-[15px] h-[15px]" />
                </button>
                {menuOpen && (
                  <div role="menu" className="absolute right-0 mt-2 w-60 rounded-xl bg-surface-elevated border border-border-strong p-1.5 shadow-elevated z-30 pop-in">
                    {onEditExam && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onEditExam(exam);
                        }}
                        className={menuItem}
                      >
                        <Edit3 className="w-4 h-4 text-text-secondary" />
                        Editar
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        handleCelebrate();
                      }}
                      className={menuItem}
                    >
                      <CheckCircle2 className="w-4 h-4 text-text-secondary" />
                      {exam.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        downloadIcsCalendar(exam);
                      }}
                      className={menuItem}
                    >
                      <CalendarPlus className="w-4 h-4 text-text-secondary" />
                      Añadir al calendario (.ics)
                    </button>
                    <button type="button" role="menuitem" onClick={handleShare} className={menuItem}>
                      {copied ? <Check className="w-4 h-4 text-urgency-relaxed" /> : <Share2 className="w-4 h-4 text-text-secondary" />}
                      {copied ? 'Copiado' : 'Copiar resumen'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Lo que falta, en una frase */}
          {!countdown.isPast ? (
            <p
              role="timer"
              aria-label={`Faltan ${countdown.days} días, ${countdown.hours} horas y ${countdown.minutes} minutos`}
              className="text-[clamp(1.875rem,5.5vw,2.875rem)] font-medium tracking-[-0.02em] leading-[1.1] tabular-nums"
            >
              {countdown.days > 0 ? (
                <>
                  Faltan {countdown.days} {countdown.days === 1 ? 'día' : 'días'} <span className="font-normal text-text-muted">y</span>{' '}
                  {countdown.hours} h
                </>
              ) : (
                <>
                  Faltan {countdown.hours} h <span className="font-normal text-text-muted">y</span> {countdown.minutes} min
                </>
              )}
              <span className="ml-1.5 text-[0.55em] font-normal" style={{ color: isCritical ? urgencyTone.hex : 'var(--color-text-muted)' }}>
                {countdown.days > 0 ? `${pad2(countdown.minutes)} min` : `${pad2(countdown.seconds)} s`}
              </span>
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="text-[clamp(1.75rem,5vw,2.5rem)] font-medium tracking-[-0.02em] leading-tight">
                {exam.completed ? 'Examen completado' : 'Ha llegado el día'}
              </p>
              <p className="text-sm text-text-secondary">
                {exam.completed
                  ? 'Ya está en tu registro. Puedes fijar otro examen como principal.'
                  : 'La fecha ya pasó. Márcalo como completado para registrarlo.'}
              </p>
            </div>
          )}

          {(exam.classroom || exam.weight) && (
            <p className="text-[13px] text-text-secondary">
              {exam.classroom}
              {exam.classroom && exam.weight && <span className="mx-1.5 text-text-muted">·</span>}
              {exam.weight && <>Vale {exam.weight}</>}
            </p>
          )}
        </div>
      </div>

      {/* Escala discreta: verde a rojo hasta hoy, gris lo que falta */}
      {!countdown.isPast && (
        <div className="flex flex-col gap-[7px]">
          <div
            className="relative h-[2px] rounded-full"
            role="progressbar"
            aria-label="Cercanía del examen"
            aria-valuenow={Math.round(progressPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              background:
                'linear-gradient(90deg, var(--color-urgency-relaxed), var(--color-urgency-soon) 45%, var(--color-urgency-warning) 72%, var(--color-urgency-critical))',
              opacity: 0.7,
            }}
          >
            <div className="absolute inset-y-0 right-0" style={{ left: `${progressPercent}%`, background: '#1c2430' }} />
            <div
              className="absolute top-1/2 w-[7px] h-[7px] rounded-full -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${progressPercent}%`, background: urgencyTone.hex }}
            />
          </div>
          <div className="flex justify-between gap-3 text-xs text-text-muted">
            <span>
              Registrado el <span className="font-medium text-text-secondary">{shortDate(created)}</span>
            </span>
            <span className="tabular-nums">{Math.round(progressPercent)} % del plazo</span>
            <span>
              Examen el <span className="font-medium text-text-secondary">{shortDate(target)}</span>
            </span>
          </div>
        </div>
      )}

      {/* Acciones */}
      <div className="flex flex-wrap items-center gap-2.5">
        {countdown.isPast && !exam.completed ? (
          <button
            type="button"
            onClick={handleCelebrate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-[13.5px] font-semibold bg-urgency-relaxed hover:brightness-110 text-[#06210f] transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            <CheckCircle2 className="w-4 h-4" />
            Marcar como completado
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenTools && onOpenTools(exam)}
            className="px-4 py-2.5 rounded-[10px] text-[13.5px] font-semibold bg-accent hover:bg-[#575ae6] text-white transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
          >
            Preparar este examen
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenDetails(exam, 'checklist')}
          className="px-1 py-2.5 text-[13.5px] font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          Ver temario
        </button>
      </div>
    </section>
  );
}

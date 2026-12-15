import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Check, Flame, ListPlus } from 'lucide-react';
import { calculateCrossSubjectPlan } from '../utils/calculator';
import { MAX_DAILY_HOURS } from '../domain/scope';
import { getColorConfig } from '../types/exam';
import { useLiveTime } from '../utils/time';
import { getSubjectTone, URGENCY_TONES } from './ui/tokens';

// Temas marcados hoy desde este widget (solo memoria de la sesión, no se persiste).
// Vive a nivel de módulo para sobrevivir al cambio de vista sin tocar localStorage.
const doneToday = { day: '', items: [] };
const todayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const PRIORITY_TONE = {
  urgent: URGENCY_TONES.critical,
  normal: URGENCY_TONES.warning,
  relaxed: URGENCY_TONES.relaxed,
};

const formatHours = (h) => `${String(h).replace('.', ',')} h`;

/**
 * Protagonista de la pantalla Estrategia: "¿Qué estudiar hoy?".
 * Un tema por materia activa, priorizado por carga ponderada / días restantes. Los exámenes sin
 * alcance definido aparecen como "Definir el alcance" con un presupuesto estimado.
 */
export function TodayPlan({ exams = [], onToggleTopic, onFocusTopic, onOpenScope, hoursPerTopic = 2 }) {
  const now = useLiveTime(60000);
  const [, forceRender] = useState(0);
  const [completing, setCompleting] = useState(null); // id del item que se está animando
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  if (doneToday.day !== todayKey(now)) {
    doneToday.day = todayKey(now);
    doneToday.items = [];
  }

  const activeExams = useMemo(() => exams.filter((e) => !e.archived), [exams]);
  const plan = useMemo(
    () => calculateCrossSubjectPlan(activeExams, now, hoursPerTopic),
    [activeExams, now, hoursPerTopic]
  );

  // Descartar de "hecho hoy" los temas que se desmarcaron desde otro sitio
  const stillDone = doneToday.items.filter((d) => {
    const exam = exams.find((e) => e.id === d.examId);
    const unit = exam?.units?.find((u) => u.id === d.topicId);
    return unit?.status === 'covered';
  });
  doneToday.items = stillDone;

  const pending = plan.todayPlan.filter((item) => item.kind === 'study' && item.nextTopicId);
  const captures = plan.todayPlan.filter((item) => item.kind === 'capture');
  const totalToday = pending.length + stillDone.length;

  const handleCheck = (item) => {
    if (!onToggleTopic || completing) return;
    setCompleting(item.examId);
    timerRef.current = setTimeout(() => {
      const outcome = onToggleTopic(item.examId, item.nextTopicId);
      doneToday.items = [
        ...doneToday.items,
        {
          examId: item.examId,
          topicId: item.nextTopicId,
          text: item.nextTopic,
          subject: item.subject,
          color: item.color,
          // Si fue un repaso, deshacer restaura el coveredAt anterior en vez de desmarcar
          prevCoveredAt: outcome?.result === 'reviewed' ? outcome.prevCoveredAt : undefined,
        },
      ];
      setCompleting(null);
    }, 420);
  };

  const handleUndo = (done) => {
    if (!onToggleTopic) return;
    doneToday.items = doneToday.items.filter((d) => d.topicId !== done.topicId);
    onToggleTopic(
      done.examId,
      done.topicId,
      done.prevCoveredAt !== undefined ? { restoreCoveredAt: done.prevCoveredAt } : undefined
    );
    forceRender((n) => n + 1);
  };

  // Estados vacíos
  let emptyText = null;
  if (plan.activeExamsCount === 0) {
    emptyText = 'No tienes exámenes pendientes. Cuando añadas uno, aquí verás qué estudiar cada día.';
  } else if (pending.length === 0 && stillDone.length === 0 && captures.length === 0) {
    emptyText = 'Estás al día: no quedan temas pendientes en tus exámenes.';
  }

  return (
    <section
      aria-labelledby="today-title"
      className="rounded-2xl bg-surface-card border border-subtle px-5 py-7 sm:px-9 sm:py-9 flex flex-col gap-7 enter-slow"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 id="today-title" className="text-base font-medium text-text-secondary">
            ¿Qué estudiar hoy?
          </h2>
          {pending.length > 0 || captures.length > 0 ? (
            <p className="text-[clamp(1.875rem,5vw,2.75rem)] font-bold tracking-tight leading-tight text-text-primary">
              {pending.length > 0 ? `${pending.length} ${pending.length === 1 ? 'tema' : 'temas'}` : 'Plan estimado'}
              <span className="font-medium text-text-secondary"> · {formatHours(plan.totalHoursToday)}</span>
              {captures.length > 0 && (
                <span className="block text-base font-medium text-text-muted tracking-normal" data-testid="capture-count">
                  incluye {captures.length} {captures.length === 1 ? 'examen' : 'exámenes'} por definir
                </span>
              )}
            </p>
          ) : stillDone.length > 0 ? (
            <p className="text-[clamp(1.875rem,5vw,2.75rem)] font-bold tracking-tight leading-tight text-text-primary">
              Plan de hoy completado
            </p>
          ) : null}
        </div>
        {totalToday > 0 && (
          <span className="text-sm text-text-secondary tabular">
            {stillDone.length} de {totalToday} hecho{totalToday === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {emptyText ? (
        <p className="text-sm text-text-secondary max-w-lg leading-relaxed">{emptyText}</p>
      ) : (
        <ul className="flex flex-col">
          {pending.map((item, idx) => {
            const tone = getSubjectTone(getColorConfig(item.color).id);
            const pTone = PRIORITY_TONE[item.priority] || PRIORITY_TONE.normal;
            const isCompleting = completing === item.examId;
            return (
              <li
                key={`${item.examId}-${item.nextTopicId}`}
                className={`grid grid-cols-[auto_1fr_auto] items-center gap-4 py-4 border-t border-subtle transition-opacity duration-300 enter ${
                  isCompleting ? 'opacity-60' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleCheck(item)}
                  disabled={!onToggleTopic}
                  aria-label={`Marcar como estudiado: ${item.nextTopic}`}
                  title="Marcar como estudiado"
                  className={`w-6 h-6 rounded-full border-[1.5px] flex items-center justify-center transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                    isCompleting
                      ? 'bg-urgency-relaxed border-urgency-relaxed text-[#06210f] check-pop'
                      : 'border-text-muted hover:border-urgency-relaxed hover:bg-urgency-relaxed/10'
                  }`}
                >
                  {isCompleting && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>

                <div className="min-w-0">
                  <p
                    className={`font-medium leading-snug transition-colors duration-300 ${
                      isCompleting ? 'text-text-muted line-through decoration-text-muted' : 'text-text-primary'
                    }`}
                  >
                    {item.nextTopic}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-text-muted">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tone.hex }} />
                    <span className="truncate">{item.subject}</span>
                    <span className="shrink-0">· {formatHours(item.suggestedHoursToday)}</span>
                    {item.isReview && <span className="shrink-0 text-text-secondary">· repaso</span>}
                    {item.conflict && <span className="shrink-0 text-urgency-warning">· pistas en conflicto</span>}
                    {item.overcommitted && (
                      <span className="shrink-0" title={`No cabe todo a ${MAX_DAILY_HOURS} h/día: se aplazan los temas de menor peso`}>
                        · {item.deferredCount} aplazado{item.deferredCount === 1 ? '' : 's'}
                      </span>
                    )}
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: pTone.hex }}
                      title={`${item.priorityLabel} · ${item.diffDays} días restantes`}
                      aria-label={`Prioridad ${item.priorityLabel.toLowerCase()}`}
                      role="img"
                    />
                  </p>
                </div>

                {onFocusTopic && (
                  <button
                    type="button"
                    onClick={() => onFocusTopic(item.examId, item.nextTopic)}
                    title="Empezar un bloque de enfoque con este tema"
                    className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-semibold transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
                      idx === 0
                        ? 'bg-gradient-to-br from-flow-from to-flow-to text-[#1a0f02] hover:brightness-110 shadow-[0_0_18px_rgba(139,92,246,0.3)]'
                        : 'border border-border-strong text-text-primary hover:bg-surface-subtle'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Enfocarme</span>
                  </button>
                )}
              </li>
            );
          })}

          {captures.map((item) => {
            const tone = getSubjectTone(getColorConfig(item.color).id);
            return (
              <li
                key={`capture-${item.examId}`}
                data-testid="capture-item"
                className="grid grid-cols-[auto_1fr_auto] items-center gap-4 py-4 border-t border-subtle enter"
              >
                <span className="w-6 h-6 rounded-full border-[1.5px] border-dashed border-text-muted" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium leading-snug text-text-primary">{item.nextTopic}</p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-text-muted">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tone.hex }} />
                    <span className="truncate">{item.subject}</span>
                    <span className="shrink-0">· ~{formatHours(item.suggestedHoursToday)} estimadas</span>
                  </p>
                </div>
                {onOpenScope && (
                  <button
                    type="button"
                    onClick={() => onOpenScope(item.examId)}
                    title="Añadir temas o pistas sobre lo que entra"
                    className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Definir</span>
                  </button>
                )}
              </li>
            );
          })}

          {stillDone.map((done) => {
            const tone = getSubjectTone(getColorConfig(done.color).id);
            return (
              <li
                key={`done-${done.topicId}`}
                className="grid grid-cols-[auto_1fr] items-center gap-4 py-4 border-t border-subtle enter"
              >
                <button
                  type="button"
                  onClick={() => handleUndo(done)}
                  aria-label={`Desmarcar: ${done.text}`}
                  title="Desmarcar"
                  className="w-6 h-6 rounded-full bg-urgency-relaxed text-[#06210f] flex items-center justify-center transition duration-150 cursor-pointer hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={3} />
                </button>
                <div className="min-w-0">
                  <p className="font-medium leading-snug text-text-muted line-through decoration-text-muted">{done.text}</p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-text-muted">
                    <span className="w-2 h-2 rounded-full shrink-0 opacity-60" style={{ background: tone.hex }} />
                    <span className="truncate">{done.subject} · hecho</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

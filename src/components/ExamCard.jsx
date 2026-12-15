import React, { useState, useEffect, useRef } from 'react';
import {
  MoreHorizontal,
  Pin,
  PinOff,
  Edit3,
  CheckCircle2,
  CalendarPlus,
  Archive,
  ArchiveRestore,
  Trash2,
  Maximize2,
  ArrowRight,
  Check,
} from 'lucide-react';
import {
  calculateCountdown,
  getUrgencyLevel,
  formatDateTimeSpanish,
  downloadIcsCalendar,
  useLiveTime,
} from '../utils/time';
import { getColorConfig, isExamFinalized } from '../types/exam';
import { unitProgress } from '../domain/scope';
import { getSubjectTone, getUrgencyTone, formatCompactCountdown } from './ui/tokens';

/**
 * ExamCard v3
 * Compacta: materia (tono en el borde), nombre, cuenta atrás y punto de urgencia.
 * Expandida (clic): fecha, aula, peso, temas y 3 acciones. El resto en el menú ···.
 * viewMode 'grid' | 'list' cambia solo la disposición, no el contenido.
 */
export function ExamCard({
  exam,
  isPinned,
  onPinExam,
  onSelectExam,
  onOpenTools,
  onEditExam,
  onDeleteExam,
  onToggleComplete,
  onOpenFocusMode,
  onArchiveExam,
  onUnarchiveExam,
  viewMode = 'grid',
}) {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const now = useLiveTime(1000);
  const countdown = calculateCountdown(exam.targetDate, now);
  const urgency = getUrgencyLevel(exam.targetDate, now);
  const colorCfg = getColorConfig(exam.color);
  const tone = getSubjectTone(colorCfg.id);
  const urgencyTone = getUrgencyTone(exam.completed ? 'past' : urgency.level);
  const finalized = isExamFinalized(exam, now);

  const progress = unitProgress(exam, now);
  const completedTopicsCount = progress.done;
  const totalTopicsCount = progress.total;
  const topicsPercent = progress.percent;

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

  const statusText = exam.completed ? 'Completado' : countdown.isPast ? 'Finalizado' : formatCompactCountdown(countdown);
  const isList = viewMode === 'list';
  const dim = exam.completed || exam.archived || finalized;

  const runAndClose = (fn) => () => {
    setMenuOpen(false);
    fn();
  };

  const menuItem =
    'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-left text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer';

  const countdownBlock = (
    <div className={`flex items-center gap-3 shrink-0 ${isList ? '' : 'justify-between'}`}>
      <span
        className={
          exam.completed || countdown.isPast
            ? 'text-sm font-semibold text-text-secondary inline-flex items-center gap-1.5'
            : `font-digits font-semibold leading-none text-text-primary ${isList ? 'text-xl' : 'text-[28px]'}`
        }
      >
        {exam.completed && <Check className="w-4 h-4 text-urgency-relaxed" />}
        {statusText}
      </span>
      {!exam.completed && !countdown.isPast && (
        <span
          role="img"
          aria-label={urgencyTone.label}
          title={urgencyTone.label}
          style={{ '--u': urgencyTone.hex }}
          className={`urgency-dot ${urgency.level === 'critical' ? 'urgency-pulse' : ''}`}
        />
      )}
    </div>
  );

  return (
    <article
      style={{ '--tone': tone.hex }}
      className={`group relative rounded-2xl bg-surface-card border transition-colors duration-200 enter ${
        expanded ? 'border-border-strong' : 'border-subtle hover:border-border-strong'
      } ${menuOpen ? 'z-20' : ''} ${dim && !expanded && !menuOpen ? 'opacity-70 hover:opacity-100' : ''}`}
    >
      {/* Acento de materia */}
      <span
        aria-hidden="true"
        className="absolute -left-px top-4 bottom-4 w-[3px] rounded-r-full"
        style={{ background: tone.hex }}
      />

      <div className={`pl-6 pr-4 ${isList ? 'py-4' : 'py-5'}`}>
        <div className={isList ? 'flex items-center gap-4' : 'flex flex-col gap-3.5'}>
          <div className="min-w-0 flex-1 flex flex-col gap-1.5">
            {/* Materia + estado */}
            <div className="flex items-center justify-between gap-2 min-h-7">
              <span className="flex items-center gap-2 min-w-0 text-sm font-medium text-text-secondary">
                <span className="truncate">{exam.subject}</span>
                {isPinned && <Pin className="w-3.5 h-3.5 text-accent shrink-0" aria-label="Fijado como principal" />}
                {exam.archived && <span className="text-xs text-text-muted shrink-0">· Archivado</span>}
              </span>

              {/* Menú ··· */}
              <div className="relative z-10 shrink-0" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label={`Más acciones para ${exam.title}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className={`w-7 h-7 rounded-md flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface-subtle transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 ${
                    menuOpen || expanded ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1 w-56 rounded-xl bg-surface-elevated border border-border-strong p-1.5 shadow-elevated z-30 pop-in"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={runAndClose(() => onPinExam(exam.id))}
                      aria-pressed={isPinned}
                      className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                    >
                      {isPinned ? (
                        <PinOff className="w-4 h-4 text-text-secondary" />
                      ) : (
                        <Pin className="w-4 h-4 text-text-secondary" />
                      )}
                      {isPinned ? 'Desfijar de la cabecera' : 'Fijar como principal'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={runAndClose(() => onEditExam(exam))}
                      className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                    >
                      <Edit3 className="w-4 h-4 text-text-secondary" />
                      Editar
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={runAndClose(() => onToggleComplete(exam.id))}
                      className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                    >
                      <CheckCircle2 className="w-4 h-4 text-text-secondary" />
                      {exam.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={runAndClose(() => downloadIcsCalendar(exam))}
                      className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                    >
                      <CalendarPlus className="w-4 h-4 text-text-secondary" />
                      Añadir al calendario (.ics)
                    </button>
                    <div className="my-1 border-t border-subtle" />
                    {exam.archived
                      ? onUnarchiveExam && (
                          <button
                            type="button"
                            role="menuitem"
                            data-action="unarchive"
                            onClick={runAndClose(() => onUnarchiveExam(exam.id))}
                            aria-label={`Restaurar examen de archivados: ${exam.title}`}
                            className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                          >
                            <ArchiveRestore className="w-4 h-4 text-text-secondary" />
                            Desarchivar
                          </button>
                        )
                      : onArchiveExam && (
                          <button
                            type="button"
                            role="menuitem"
                            data-action="archive"
                            onClick={runAndClose(() => onArchiveExam(exam.id))}
                            aria-label={finalized ? `Archivar examen concluido: ${exam.title}` : `Archivar examen: ${exam.title}`}
                            className={menuItem + ' focus-visible:outline-none focus-visible:bg-surface-subtle'}
                          >
                            <Archive className="w-4 h-4 text-text-secondary" />
                            Archivar
                          </button>
                        )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={runAndClose(() => onDeleteExam(exam.id))}
                      className={menuItem + ' text-urgency-critical hover:bg-urgency-critical/10 focus-visible:outline-none focus-visible:bg-urgency-critical/10'}
                    >
                      <Trash2 className="w-4 h-4" />
                      Eliminar
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Nombre: alterna la vista expandida */}
            <h3 className="text-base font-semibold leading-snug text-text-primary">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                title={expanded ? 'Contraer' : 'Ver fecha, aula y acciones'}
                className="text-left w-full cursor-pointer rounded-sm transition-colors duration-150 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 after:absolute after:inset-0 after:content-[''] after:rounded-2xl"
              >
                {exam.title}
              </button>
            </h3>
          </div>

          {countdownBlock}
        </div>

        {/* Vista expandida */}
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          <div className="overflow-hidden">
            <div className="mt-4 pt-4 border-t border-subtle flex flex-col gap-4 relative z-10">
              <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-text-secondary">
                <div>
                  <dt className="sr-only">Fecha</dt>
                  <dd className="first-letter:uppercase">{formatDateTimeSpanish(exam.targetDate)}</dd>
                </div>
                {exam.classroom && (
                  <div>
                    <dt className="sr-only">Aula</dt>
                    <dd>{exam.classroom}</dd>
                  </div>
                )}
                {exam.weight && (
                  <div className="flex gap-1.5">
                    <dt>Peso</dt>
                    <dd className="font-medium text-text-primary tabular">{exam.weight}</dd>
                  </div>
                )}
              </dl>

              {totalTopicsCount > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-text-secondary">Temas</span>
                    <span className="text-text-secondary tabular">
                      <strong className="font-semibold text-text-primary">{completedTopicsCount}</strong> de {totalTopicsCount}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full bg-border-strong overflow-hidden"
                    role="progressbar"
                    aria-valuenow={topicsPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Temas estudiados"
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-500 ease-out"
                      style={{ width: `${topicsPercent}%`, background: tone.hex }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSelectExam(exam, 'checklist')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-accent hover:bg-indigo-500 text-white transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
                >
                  Detalles
                </button>
                {onOpenTools && (
                  <button
                    type="button"
                    onClick={() => onOpenTools(exam)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    Plan de estudio
                    <ArrowRight className="w-3.5 h-3.5 text-text-secondary" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenFocusMode(exam)}
                  title="Modo Zen en pantalla completa"
                  aria-label="Abrir Modo Zen para este examen"
                  className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  <Maximize2 className="w-4 h-4 text-text-secondary" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

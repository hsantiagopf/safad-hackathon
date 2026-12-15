import React, { useState, useEffect } from 'react';
import { X, Pin, PinOff, Share2, Check, CalendarPlus, Edit3, Archive, ArchiveRestore, CheckCircle2 } from 'lucide-react';
import confetti from 'canvas-confetti';
import { calculateCountdown, formatDateTimeFullSpanish, downloadIcsCalendar, useLiveTime, getUrgencyLevel } from '../utils/time';
import { getColorConfig } from '../types/exam';
import { playSuccessChime } from '../utils/audio';
import { StudyPaceSection } from './StudyPaceSection';
import { ScopePanel } from './ScopePanel';
import { unitProgress } from '../domain/scope';
import { GradeSimulatorSection } from './GradeSimulatorSection';
import { Modal } from './ui/Modal';
import { getSubjectTone, getUrgencyTone, pad2 } from './ui/tokens';

const TABS = [
  { id: 'checklist', label: 'Temario' },
  { id: 'pace', label: 'Ritmo' },
  { id: 'grade', label: 'Simulador' },
];

/**
 * Detalles del examen (v3): cuenta atrás compacta, metadatos y pestañas
 * Temario / Ritmo / Simulador. Handlers y cálculos son los de v2.12.7.
 */
export function ExamDetailsModal({
  exam,
  isOpen,
  onClose,
  onToggleTopic,
  onAddTopic,
  onUpdateScope,
  onEditExam,
  onToggleComplete,
  onPinExam,
  isPinned,
  onSaveSimulation,
  onArchiveExam,
  onUnarchiveExam,
  allExams = [],
  initialTab = 'checklist'
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [copied, setCopied] = useState(false);

  // Sincronizar tab si se abre con pestaña específica
  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen]);

  const now = useLiveTime(1000, isOpen && !!exam);

  if (!isOpen || !exam) return null;

  const countdown = calculateCountdown(exam.targetDate, now);
  const colorCfg = getColorConfig(exam.color);

  const { done: completedTopics, total: totalTopics } = unitProgress(exam, now);

  const handleCopy = async () => {
    const text = `¡Faltan ${countdown.days}d ${countdown.hours}h ${countdown.minutes}m para el examen de ${exam.subject}! (${exam.title}). Fecha: ${formatDateTimeFullSpanish(exam.targetDate)}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // fallback
    }
  };

  const handleCelebrate = () => {
    playSuccessChime();
    confetti({
      particleCount: 80,
      spread: 60,
      origin: { y: 0.5 },
    });
    onToggleComplete(exam.id);
  };

  const tone = getSubjectTone(colorCfg.id);
  const urgencyTone = getUrgencyTone(exam.completed ? 'past' : getUrgencyLevel(exam.targetDate, now).level);

  const iconBtn =
    'w-9 h-9 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer';
  const footBtn =
    'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors duration-150 cursor-pointer';

  return (
    <Modal isOpen={isOpen} onClose={onClose} labelledBy="exam-details-title" size="lg">
      {/* Acento de materia */}
      <span aria-hidden="true" className="absolute left-0 top-6 bottom-6 w-[3px] rounded-r-full" style={{ background: tone.hex }} />

      {/* Cabecera */}
      <div className="px-5 sm:px-8 pt-6 flex items-start justify-between gap-4">
        <div className="min-w-0 flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
            <span className="w-2 h-2 rounded-full" style={{ background: tone.hex }} />
            {exam.subject}
            {exam.weight && <span className="text-text-muted tabular">· Peso {exam.weight}</span>}
            {exam.archived && <span className="text-text-muted">· Archivado</span>}
            {exam.completed && <span className="text-urgency-relaxed">· Completado</span>}
          </span>
          <h2 id="exam-details-title" className="text-xl sm:text-2xl font-semibold text-text-primary leading-snug">
            {exam.title}
          </h2>
          <p className="text-sm text-text-muted first-letter:uppercase">
            {formatDateTimeFullSpanish(exam.targetDate)}
            {exam.classroom ? ` · ${exam.classroom}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onPinExam(exam.id)}
            aria-pressed={isPinned}
            aria-label={isPinned ? 'Desfijar de la cabecera' : 'Fijar como principal'}
            title={isPinned ? 'Desfijar' : 'Fijar como examen principal'}
            className={`${iconBtn} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${isPinned ? 'text-accent' : ''}`}
          >
            {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className={`${iconBtn} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cuenta atrás compacta */}
      <div className="px-5 sm:px-8 pt-5 flex flex-wrap items-center justify-between gap-4">
        {!countdown.isPast ? (
          <span className="flex items-center gap-3">
            <span
              className="font-digits text-3xl sm:text-4xl font-semibold leading-none text-text-primary"
              style={{ textShadow: `0 0 24px ${tone.hex}40` }}
            >
              {countdown.days > 0 ? `${countdown.days}d ` : ''}
              {pad2(countdown.hours)}:{pad2(countdown.minutes)}:<span className="text-text-secondary">{pad2(countdown.seconds)}</span>
            </span>
            <span
              role="img"
              aria-label={urgencyTone.label}
              title={urgencyTone.label}
              className="urgency-dot"
              style={{ '--u': urgencyTone.hex }}
            />
          </span>
        ) : (
          <span className="text-lg font-semibold text-text-primary">
            {exam.completed ? 'Examen completado' : 'La fecha ya pasó'}
          </span>
        )}
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            {copied ? <Check className="w-4 h-4 text-urgency-relaxed" /> : <Share2 className="w-4 h-4" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button
            type="button"
            onClick={() => downloadIcsCalendar(exam)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            <CalendarPlus className="w-4 h-4" />
            Calendario
          </button>
        </span>
      </div>

      {/* Pestañas */}
      <div className="px-5 sm:px-8 pt-6">
        <div className="flex gap-6 border-b border-subtle" role="tablist" aria-label="Detalles del examen">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`-mb-px pb-3 text-sm font-medium border-b-2 transition-colors duration-200 cursor-pointer rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                activeTab === tab.id ? 'border-accent text-text-primary' : 'border-transparent text-text-muted hover:text-text-secondary'
              }`}
            >
              {tab.label}
              {tab.id === 'checklist' && totalTopics > 0 && (
                <span className="ml-1.5 text-text-muted tabular">
                  {completedTopics}/{totalTopics}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 sm:px-8 py-6">
        {activeTab === 'checklist' && (
          <div key="checklist" className="flex flex-col gap-4 enter">
            <ScopePanel
              exam={exam}
              now={now}
              tone={tone}
              onToggleTopic={onToggleTopic}
              onAddTopic={onAddTopic}
              onUpdateScope={onUpdateScope}
            />

            {exam.notes && (
              <div className="mt-2 pt-4 border-t border-subtle flex flex-col gap-1.5">
                <span className="text-sm font-medium text-text-primary">Notas</span>
                <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">{exam.notes}</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'pace' && (
          <div key="pace" className="enter">
            <StudyPaceSection exam={exam} allExams={allExams} onToggleTopic={onToggleTopic} view="single" />
          </div>
        )}

        {activeTab === 'grade' && (
          <div key={`grade-${exam.id}`} className="enter">
            <GradeSimulatorSection exam={exam} onSaveSimulation={onSaveSimulation} />
          </div>
        )}
      </div>

      {/* Acciones */}
      <div className="flex flex-wrap items-center gap-2 px-5 sm:px-8 py-4 border-t border-subtle">
        <button
          type="button"
          onClick={handleCelebrate}
          className={`${footBtn} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/70 ${
            exam.completed
              ? 'text-urgency-relaxed bg-urgency-relaxed/10 hover:bg-urgency-relaxed/15'
              : 'text-[#06210f] bg-urgency-relaxed hover:brightness-110'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {exam.completed ? 'Completado' : 'Marcar como completado'}
        </button>
        {exam.archived
          ? onUnarchiveExam && (
              <button
                type="button"
                onClick={() => onUnarchiveExam(exam.id)}
                className={`${footBtn} text-text-secondary hover:text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70`}
              >
                <ArchiveRestore className="w-4 h-4" />
                Desarchivar
              </button>
            )
          : onArchiveExam && (
              <button
                type="button"
                onClick={() => onArchiveExam(exam.id)}
                className={`${footBtn} text-text-secondary hover:text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70`}
              >
                <Archive className="w-4 h-4" />
                Archivar
              </button>
            )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => {
            onClose();
            onEditExam(exam);
          }}
          className={`${footBtn} border border-border-strong text-text-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70`}
        >
          <Edit3 className="w-4 h-4" />
          Editar
        </button>
      </div>
    </Modal>
  );
}

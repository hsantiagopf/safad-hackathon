import React, { useState, useEffect, useMemo } from 'react';
import { StudyPaceSection } from './StudyPaceSection';
import { GradeSimulatorSection } from './GradeSimulatorSection';
import { getColorConfig } from '../types/exam';
import { getSubjectTone } from './ui/tokens';

const TABS = [
  { id: 'pace', label: 'Ritmo del semestre' },
  { id: 'grade', label: 'Simulador de nota' },
];

/**
 * Pantalla Estrategia.
 * Bloque 1 (protagonista): ¿Qué estudiar hoy?
 * Bloque 2: contenedor con pestañas → Ritmo del semestre | Simulador de nota,
 *           con un selector de alcance (todas las materias o un examen).
 */
export function AcademicToolsSection({
  exams,
  activeExam,
  onSaveSimulation,
  onToggleTopic,
  activeToolTab = 'pace', // 'pace' | 'grade'
  onToolTabChange,
  sectionRef,
  focusExamId = null,
  onFocusTopic,
  onOpenScope,
}) {
  const visibleExams = useMemo(() => exams.filter((e) => !e.archived), [exams]);

  // Alcance: 'all' (todas las materias) o el id de un examen
  const [scope, setScope] = useState(() => focusExamId || 'all');
  const [currentTab, setCurrentTab] = useState(activeToolTab === 'both' ? 'pace' : activeToolTab);
  const [hoursPerTopic, setHoursPerTopic] = useState(2);

  // Si llega un examen desde "Preparar este examen", enfocarlo
  useEffect(() => {
    if (focusExamId) setScope(focusExamId);
  }, [focusExamId]);

  useEffect(() => {
    if (activeToolTab) setCurrentTab(activeToolTab === 'both' ? 'pace' : activeToolTab);
  }, [activeToolTab]);

  const scopedExam = scope !== 'all' ? visibleExams.find((e) => e.id === scope) : null;
  // El simulador siempre necesita un examen concreto
  const simulatorExam = scopedExam || activeExam || visibleExams[0] || null;

  const handleTabClick = (tab) => {
    setCurrentTab(tab);
    if (onToolTabChange) onToolTabChange(tab);
  };

  if (visibleExams.length === 0) {
    return (
      <section
        ref={sectionRef}
        id="seccion-herramientas"
        data-tour="materias-tools"
        className="rounded-2xl border border-dashed border-border-strong px-6 py-14 text-center enter"
      >
        <h2 className="text-xl font-semibold text-text-primary">Aún no hay nada que planificar</h2>
        <p className="mt-2 text-sm text-text-secondary max-w-md mx-auto leading-relaxed">
          Añade tus exámenes con su fecha y sus temas. Aquí verás qué estudiar cada día y qué nota necesitas para aprobar.
        </p>
      </section>
    );
  }

  const chip = (active) =>
    `inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-sm font-medium border whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
      active
        ? 'bg-accent-soft border-indigo-500/40 text-text-primary'
        : 'border-subtle text-text-secondary hover:text-text-primary hover:border-border-strong'
    }`;

  const showAllChip = currentTab === 'pace';
  const activeScope = currentTab === 'grade' ? simulatorExam?.id : scope;

  return (
    <section ref={sectionRef} id="seccion-herramientas" data-tour="materias-tools" className="flex flex-col gap-10 sm:gap-12">
      {/* Ritmo y simulador (la recomendación de hoy vive en Hoy) */}
      <div className="rounded-2xl bg-surface-card border border-subtle px-5 py-6 sm:px-8 sm:py-8 flex flex-col gap-7 enter-slow">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-subtle">
          <div className="flex gap-6" role="tablist" aria-label="Herramientas de estrategia">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={currentTab === tab.id}
                onClick={() => handleTabClick(tab.id)}
                className={`-mb-px pb-3 text-sm sm:text-base font-medium border-b-2 transition-colors duration-200 cursor-pointer rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                  currentTab === tab.id
                    ? 'border-accent text-text-primary'
                    : 'border-transparent text-text-muted hover:text-text-secondary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {currentTab === 'pace' && (
            <div className="flex items-center gap-2 pb-2.5">
              <span className="text-xs text-text-muted">Horas por tema</span>
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-subtle">
                {[1, 2, 3, 4].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHoursPerTopic(h)}
                    aria-pressed={hoursPerTopic === h}
                    aria-label={`${h} horas por tema`}
                    className={`px-2 py-1 rounded-md text-xs font-semibold tabular transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                      hoursPerTopic === h ? 'bg-surface-elevated text-text-primary' : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Alcance */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5" aria-label="Examen a analizar">
          {showAllChip && (
            <button type="button" onClick={() => setScope('all')} aria-pressed={scope === 'all'} className={`focus-visible:ring-2 ${chip(scope === 'all')}`}>
              Todas las materias
            </button>
          )}
          {visibleExams.map((exam) => {
            const tone = getSubjectTone(getColorConfig(exam.color).id);
            const active = activeScope === exam.id;
            return (
              <button
                key={exam.id}
                type="button"
                onClick={() => setScope(exam.id)}
                aria-pressed={active}
                title={exam.title}
                className={`focus-visible:ring-2 ${chip(active)}`}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: tone.hex }} />
                {exam.subject}
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        {currentTab === 'pace' && (
          <div key={`pace-${scope}`} className="enter">
            {scopedExam && <p className="-mt-2 mb-5 text-sm text-text-secondary">{scopedExam.title}</p>}
            <StudyPaceSection
              exam={scopedExam || simulatorExam}
              allExams={visibleExams}
              onToggleTopic={onToggleTopic}
              view={scopedExam ? 'single' : 'cross'}
              hoursPerTopic={hoursPerTopic}
              onHoursPerTopicChange={setHoursPerTopic}
            />
          </div>
        )}

        {currentTab === 'grade' && simulatorExam && (
          <div key={`grade-${simulatorExam.id}`} className="enter">
            <p className="-mt-2 mb-5 text-sm text-text-secondary">{simulatorExam.title}</p>
            <GradeSimulatorSection exam={simulatorExam} onSaveSimulation={onSaveSimulation} />
          </div>
        )}
      </div>
    </section>
  );
}

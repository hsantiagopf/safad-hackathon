import React, { useState, useMemo } from 'react';
import { Check, ChevronDown, AlertTriangle } from 'lucide-react';
import { calculateStudyPace, calculateCrossSubjectPlan } from '../utils/calculator';
import { getColorConfig } from '../types/exam';
import { getSubjectTone, URGENCY_TONES } from './ui/tokens';
import { SCOPE_STATES, DEFAULT_UNIT_GUESS, MAX_DAILY_HOURS } from '../domain/scope';

const LOAD_TONE = {
  low: URGENCY_TONES.relaxed.hex,
  medium: URGENCY_TONES.warning.hex,
  high: URGENCY_TONES.critical.hex,
};

const fmt = (n) => String(n).replace('.', ',');

function CheckCircle({ checked = false, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-5 h-5 rounded-full border-[1.5px] shrink-0 flex items-center justify-center transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
        checked
          ? 'bg-urgency-relaxed border-urgency-relaxed text-[#06210f] check-pop'
          : 'border-text-muted hover:border-urgency-relaxed hover:bg-urgency-relaxed/10'
      }`}
    >
      {checked && <Check className="w-3 h-3" strokeWidth={3} />}
    </button>
  );
}

function SubjectDot({ color }) {
  const tone = getSubjectTone(getColorConfig(color).id);
  return <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tone.hex }} aria-hidden="true" />;
}

/**
 * Ritmo de estudio.
 * - view="cross": semana de 7 días + timeline unificado de todas las materias.
 * - view="single": ritmo, horas diarias y cronograma de un examen.
 * Si no se pasa `view`, muestra su propio selector (uso dentro del modal de detalles).
 * `hoursPerTopic` puede controlarse desde fuera; si no, se gestiona aquí.
 */
export function StudyPaceSection({
  exam,
  allExams = [],
  onToggleTopic,
  view,
  hoursPerTopic: hoursPerTopicProp,
  onHoursPerTopicChange,
}) {
  const [hoursPerTopicLocal, setHoursPerTopicLocal] = useState(2);
  const hoursPerTopic = hoursPerTopicProp ?? hoursPerTopicLocal;
  const setHoursPerTopic = onHoursPerTopicChange || setHoursPerTopicLocal;

  const effectiveExams = allExams && allExams.length > 0 ? allExams : exam ? [exam] : [];
  const hasMultipleExams = effectiveExams.length > 1;

  const [paceViewLocal, setPaceView] = useState(hasMultipleExams ? 'cross' : 'single');
  const paceView = view || paceViewLocal;

  const [showTimeline, setShowTimeline] = useState(false);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const pace = useMemo(() => calculateStudyPace(exam, new Date(), hoursPerTopic), [exam, hoursPerTopic]);
  const crossPlan = useMemo(
    () => calculateCrossSubjectPlan(effectiveExams, new Date(), hoursPerTopic),
    [effectiveExams, hoursPerTopic]
  );

  if (!exam && !hasMultipleExams) return null;

  const segBtn = (active) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
      active ? 'bg-surface-elevated text-text-primary' : 'text-text-secondary hover:text-text-primary'
    }`;

  const maxHours = Math.max(1, ...crossPlan.heatmapDays.map((d) => d.hours));
  const timelineItems = timelineExpanded ? crossPlan.unifiedTimeline : crossPlan.unifiedTimeline.slice(0, 6);

  return (
    <div className="flex flex-col gap-7">
      {/* Selector propio (solo si no lo controla el contenedor) */}
      {!view && hasMultipleExams && (
        <div className="flex items-center gap-1 p-1 rounded-xl border border-subtle self-start">
          <button type="button" onClick={() => setPaceView('cross')} className={segBtn(paceView === 'cross')}>
            Todas las materias
          </button>
          <button type="button" onClick={() => setPaceView('single')} className={segBtn(paceView === 'single')}>
            Solo {exam?.subject || 'este examen'}
          </button>
        </div>
      )}

      {/* ===================== VISTA CRUZADA ===================== */}
      {paceView === 'cross' && (
        <div className="flex flex-col gap-7 enter">
          {crossPlan.activeExamsCount === 0 ? (
            <p className="text-sm text-text-secondary">No hay exámenes pendientes para planificar.</p>
          ) : (
            <>
              {/* Semana de 7 días */}
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="text-sm font-semibold text-text-primary">Tu semana</h4>
                  <span className="text-xs text-text-muted">Horas de estudio sugeridas por día</span>
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {crossPlan.heatmapDays.map((day) => {
                    const tone = LOAD_TONE[day.loadLevel] || LOAD_TONE.low;
                    const isToday = day.dayIndex === 0;
                    return (
                      <div
                        key={day.dayIndex}
                        title={
                          day.contributingExams.length
                            ? day.contributingExams.map((c) => `${c.subject}: ${fmt(c.hours)} h`).join('\n')
                            : 'Sin carga'
                        }
                        className={`rounded-xl px-1 py-3 flex flex-col items-center gap-2 bg-surface-subtle ${
                          isToday ? 'shadow-[inset_0_0_0_1px_var(--color-accent)]' : ''
                        }`}
                      >
                        <span className={`inline-block text-xs first-letter:uppercase ${isToday ? 'text-text-primary font-semibold' : 'text-text-muted'}`}>
                          {day.dayName}
                        </span>
                        <span className="text-sm font-semibold text-text-primary tabular">{fmt(day.hours)}h</span>
                        <span className="w-full max-w-10 h-1 rounded-full bg-border-strong overflow-hidden">
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${Math.max(8, (day.hours / maxHours) * 100)}%`, background: tone }}
                          />
                        </span>
                        <span className="h-2 flex items-center gap-1" aria-label={day.hasExam ? 'Día de examen' : undefined}>
                          {day.examsOnThisDay.map((e) => (
                            <SubjectDot key={e.id} color={e.color} />
                          ))}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-text-muted">
                  Un punto de color marca el día de un examen.{' '}
                  <span className="tabular">
                    Llevas {crossPlan.completedTopicsAcrossExams} de {crossPlan.totalTopicsAcrossExams} temas
                    {crossPlan.savedHours > 0 ? ` · ~${fmt(crossPlan.savedHours)} h ya ganadas` : ''}.
                  </span>
                </p>
              </div>

              {crossPlan.overloadAlert && (
                <p className="flex items-start gap-3 text-sm text-text-secondary leading-relaxed border-l-2 border-urgency-critical pl-4">
                  <AlertTriangle className="w-4 h-4 mt-0.5 text-urgency-critical shrink-0" />
                  <span>{crossPlan.overloadAlert.advice}</span>
                </p>
              )}

              {/* Timeline unificado (bajo demanda) */}
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => setShowTimeline((v) => !v)}
                  aria-expanded={showTimeline}
                  className="self-start inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-left text-sm font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  <span className="whitespace-nowrap">{showTimeline ? 'Ocultar timeline' : 'Ver timeline completo'}</span>
                  <span className="text-text-muted tabular whitespace-nowrap">· {crossPlan.unifiedTimeline.length} temas pendientes</span>
                  <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${showTimeline ? 'rotate-180' : ''}`} />
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    showTimeline ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                  inert={!showTimeline}
                >
                  <div className="overflow-hidden">
                    {crossPlan.unifiedTimeline.length === 0 ? (
                      <p className="pt-4 text-sm text-text-muted">No hay temas pendientes en tus materias.</p>
                    ) : (
                      <ul className="pt-3">
                        {timelineItems.map((item) => (
                          <li key={item.id} className="flex items-center gap-3 py-3 border-t border-subtle">
                            <CheckCircle
                              onClick={() => onToggleTopic && item.topicId && onToggleTopic(item.examId, item.topicId)}
                              label={`Marcar como estudiado: ${item.topicText}`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-text-primary leading-snug">{item.topicText}</p>
                              <p className="mt-0.5 flex items-center gap-2 text-xs text-text-muted">
                                <SubjectDot color={item.color} />
                                <span className="truncate">{item.subject}</span>
                              </p>
                            </div>
                            <span className="text-xs text-text-muted shrink-0 text-right inline-block first-letter:uppercase">{item.dateLabel}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {crossPlan.unifiedTimeline.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setTimelineExpanded((v) => !v)}
                        className="mt-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                      >
                        {timelineExpanded ? 'Mostrar menos' : `Ver los ${crossPlan.unifiedTimeline.length} temas`}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================== VISTA INDIVIDUAL ===================== */}
      {paceView === 'single' && pace && (
        <div className="flex flex-col gap-7 enter">
          {pace.estimated ? (
            <div className="flex flex-col gap-1.5" data-testid="pace-estimated">
              <p className="text-2xl font-bold text-text-primary">{SCOPE_STATES.unknown}</p>
              <p className="text-sm text-text-secondary max-w-lg leading-relaxed">
                Mientras no haya temas, reservo ~{fmt(pace.totalStudyHoursNeeded)} h ({DEFAULT_UNIT_GUESS} temas estimados) ·{' '}
                {fmt(pace.hoursPerDay)} h al día. Añade temas o pistas en la pestaña Temario para afinarlo.
              </p>
            </div>
          ) : pace.pendingTopicsCount === 0 ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-2xl font-bold text-text-primary">Temario completo</p>
              <p className="text-sm text-text-secondary">
                Has estudiado los {pace.totalTopics} temas de {exam.subject}. Toca repasar.
              </p>
            </div>
          ) : (
            <>
              {/* Tres cifras, sin cajas */}
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-text-secondary">Ritmo</dt>
                  <dd className="text-3xl font-bold tracking-tight text-text-primary tabular">
                    {pace.topicsPerDay >= 1 ? `${fmt(pace.topicsPerDay)} temas` : '1 tema'}
                  </dd>
                  <dd className="text-sm text-text-muted">
                    {pace.topicsPerDay >= 1 ? 'al día' : `cada ${fmt(pace.daysPerTopic)} días`} · {pace.pendingTopicsCount} {pace.pendingTopicsCount === 1 ? 'pendiente' : 'pendientes'}
                  </dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-text-secondary">Dedicación</dt>
                  <dd className="text-3xl font-bold tracking-tight text-text-primary tabular">{fmt(pace.hoursPerDay)} h</dd>
                  <dd className="text-sm text-text-muted">al día · ~{fmt(pace.totalStudyHoursNeeded)} h en total</dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-text-secondary">Presión</dt>
                  <dd
                    className="text-3xl font-bold tracking-tight"
                    style={{
                      color:
                        pace.hoursPerDay > 4
                          ? URGENCY_TONES.critical.hex
                          : pace.hoursPerDay > 2
                          ? URGENCY_TONES.warning.hex
                          : URGENCY_TONES.relaxed.hex,
                    }}
                  >
                    {pace.hoursPerDay > 4 ? 'Alta' : pace.hoursPerDay > 2 ? 'Constante' : 'Cómoda'}
                  </dd>
                  <dd className="text-sm text-text-muted">
                    {pace.hoursPerDay > 4
                      ? 'Empieza hoy mismo'
                      : pace.hoursPerDay > 2
                      ? 'Sesiones diarias repartidas'
                      : 'Vas bien si no lo dejas'}{' '}
                    · {fmt(pace.diffDays)} días
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-text-muted" data-testid="pace-scope-line">
                {SCOPE_STATES[pace.scopeState]}
                {pace.conflicts > 0 && ` · ${pace.conflicts} en conflicto`}
                {pace.reviewCount > 0 && ` · ${pace.reviewCount} para repasar`}
                {pace.excludedCount > 0 && ` · ${pace.excludedCount} fuera del examen`}
                {pace.overcommitted &&
                  ` · ${pace.deferredCount} aplazado${pace.deferredCount === 1 ? '' : 's'} (no cabe todo a ${MAX_DAILY_HOURS} h/día)`}
              </p>

              {/* Horas por tema (si el contenedor no lo controla) */}
              {!onHoursPerTopicChange && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-text-secondary">Horas por tema</span>
                  <div className="flex items-center gap-1 p-1 rounded-xl border border-subtle">
                    {[1, 2, 3, 4].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setHoursPerTopic(h)}
                        aria-pressed={hoursPerTopic === h}
                        className={`${segBtn(hoursPerTopic === h)} tabular px-3`}
                      >
                        {h}h
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Cronograma por tema */}
              {pace.schedulePlan && pace.schedulePlan.length > 0 && (
                <div className="flex flex-col">
                  <h4 className="text-sm font-semibold text-text-primary pb-2">Cronograma sugerido</h4>
                  <ul>
                    {pace.schedulePlan.map((item, idx) => (
                      <li key={item.id || idx} className="flex items-center gap-3 py-3 border-t border-subtle">
                        <CheckCircle
                          onClick={() => onToggleTopic && item.id && onToggleTopic(exam.id, item.id)}
                          label={`Marcar como estudiado: ${item.topic}`}
                        />
                        <span className={`flex-1 min-w-0 text-sm leading-snug ${item.deferred ? 'text-text-muted' : 'text-text-primary'}`}>
                          {item.topic}
                          {item.isReview && <span className="text-text-muted"> · repaso</span>}
                          {item.conflict && <span className="text-urgency-warning"> · en conflicto</span>}
                        </span>
                        <span className="text-xs text-text-muted shrink-0 inline-block first-letter:uppercase">{item.suggestedDate}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {/* Temas ya estudiados */}
          {pace.completedTopics > 0 && (
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                aria-expanded={showCompleted}
                className="self-start inline-flex items-center gap-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                Temas ya estudiados <span className="text-text-muted tabular">({pace.completedTopics})</span>
                <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${showCompleted ? 'rotate-180' : ''}`} />
              </button>
              {showCompleted && (
                <ul className="pt-2 enter">
                  {(exam.units || [])
                    .filter((u) => u.status === 'covered')
                    .map((u) => (
                      <li key={u.id} className="flex items-center gap-3 py-2.5 border-t border-subtle">
                        <CheckCircle
                          checked
                          onClick={() => onToggleTopic && onToggleTopic(exam.id, u.id, { uncover: true })}
                          label={`Desmarcar: ${u.label}`}
                        />
                        <span className="text-sm text-text-muted line-through decoration-text-muted">{u.label}</span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

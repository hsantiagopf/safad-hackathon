import React, { useState, useMemo } from 'react';
import { Plus, Trash2, Save, Check, ChevronDown, AlertTriangle } from 'lucide-react';
import {
  GRADE_SCALES,
  ACTIVITY_TEMPLATES,
  calculateActivitiesSummary,
  calculateNeededGrade
} from '../utils/calculator';
import { URGENCY_TONES } from './ui/tokens';

/**
 * Simulador de nota v3.
 * Orden de lectura: 1) cuánto necesitas (protagonista), 2) datos de este examen,
 * 3) lo que ya llevas. La lógica de estado, validación y guardado es la de v2.12.7.
 */
export function GradeSimulatorSection({ exam, onSaveSimulation }) {
  // Extraer número de peso si exam.weight tiene formato "25%"
  const initialWeight = () => {
    if (exam && exam.weight) {
      const num = parseFloat(exam.weight.replace(/[^0-9.]/g, ''));
      if (!isNaN(num) && num > 0) return num;
    }
    return 30;
  };

  const savedSim = exam?.gradeSimulation || {};

  const [mode, setMode] = useState(savedSim.mode || 'detailed'); // 'detailed' | 'quick'
  const [selectedScaleId, setSelectedScaleId] = useState(savedSim.scaleId || '0-5');
  const activeScale = GRADE_SCALES.find((s) => s.id === selectedScaleId) || GRADE_SCALES[0];

  const [passingGrade, setPassingGrade] = useState(
    savedSim.passingGrade !== undefined ? savedSim.passingGrade : activeScale.defaultPassing
  );
  const [examWeight, setExamWeight] = useState(
    savedSim.examWeight !== undefined ? savedSim.examWeight : initialWeight()
  );
  const [targetGrade, setTargetGrade] = useState(
    savedSim.targetGrade !== undefined ? savedSim.targetGrade : ''
  );

  // Actividades previas para Modo Detallado
  const [activities, setActivities] = useState(() => {
    if (Array.isArray(savedSim.activities) && savedSim.activities.length > 0) {
      return savedSim.activities;
    }
    // Si viene de datos guardados previamente en formato consolidado
    if (savedSim.previousWeight && savedSim.previousGrade) {
      return [
        {
          id: 'act-legacy-1',
          name: 'Evaluaciones previas acumuladas',
          weight: savedSim.previousWeight,
          grade: savedSim.previousGrade,
        },
      ];
    }
    // Estado inicial por defecto
    return [];
  });

  // Variables para Modo Rápido (Consolidado)
  const [quickPreviousWeight, setQuickPreviousWeight] = useState(
    savedSim.quickPreviousWeight !== undefined
      ? savedSim.quickPreviousWeight
      : (savedSim.previousWeight !== undefined ? savedSim.previousWeight : 30)
  );
  const [quickPreviousGrade, setQuickPreviousGrade] = useState(
    savedSim.quickPreviousGrade !== undefined
      ? savedSim.quickPreviousGrade
      : (savedSim.previousGrade !== undefined ? savedSim.previousGrade : Math.round(activeScale.max * 0.6 * 10) / 10)
  );

  const [isSavedNotice, setIsSavedNotice] = useState(false);

  // Evita caracteres negativos o notación exponencial no deseada
  const preventNegativeKeys = (e) => {
    if (e.key === '-' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
    }
  };

  // Al cambiar la escala, actualizar los valores por defecto
  const handleScaleChange = (scaleId) => {
    setSelectedScaleId(scaleId);
    const newScale = GRADE_SCALES.find((s) => s.id === scaleId) || GRADE_SCALES[0];
    setPassingGrade(newScale.defaultPassing);
    setQuickPreviousGrade(Math.round(newScale.max * 0.6 * 10) / 10);
    setTargetGrade('');
  };

  // Operaciones de actividades
  const handleAddTemplate = (template) => {
    const existingSame = activities.filter((a) =>
      a.name.toLowerCase().includes(template.defaultName.toLowerCase())
    );
    const nextNum = existingSame.length + 1;
    const newAct = {
      id: 'act-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      name: `${template.defaultName} ${nextNum > 1 ? `#${nextNum}` : ''}`.trim(),
      weight: template.defaultWeight,
      grade: '',
    };
    setActivities([...activities, newAct]);
  };

  const handleAddCustomActivity = () => {
    const newAct = {
      id: 'act-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      name: '',
      weight: 10,
      grade: '',
    };
    setActivities([...activities, newAct]);
  };

  const handleUpdateActivity = (id, field, value) => {
    let sanitized = value;
    if (field === 'weight') {
      if (value !== '') {
        const num = parseFloat(value);
        if (!isNaN(num)) sanitized = Math.min(100, Math.max(0, num));
      }
    } else if (field === 'grade') {
      if (value !== '') {
        const num = parseFloat(value);
        if (!isNaN(num)) sanitized = Math.min(activeScale.max, Math.max(0, num));
      }
    }
    setActivities((prev) =>
      prev.map((act) => {
        if (act.id !== id) return act;
        return { ...act, [field]: sanitized };
      })
    );
  };

  const handleRemoveActivity = (id) => {
    setActivities((prev) => prev.filter((act) => act.id !== id));
  };

  const handleClearActivities = () => {
    if (activities.length === 0) return;
    if (window.confirm('¿Deseas vaciar todas las actividades previas registradas para este examen?')) {
      setActivities([]);
    }
  };

  // Resumen en vivo de las actividades optimizado con useMemo
  const activitiesSummary = useMemo(
    () => calculateActivitiesSummary(activities, activeScale.max),
    [activities, activeScale.max]
  );

  // Cálculo principal de la simulación optimizado con useMemo
  const simulation = useMemo(
    () =>
      calculateNeededGrade({
        maxGrade: activeScale.max,
        passingGrade: Number(passingGrade),
        examWeight: Number(examWeight),
        previousGrade: Number(quickPreviousGrade),
        previousWeight: Number(quickPreviousWeight),
        activities,
        mode,
        targetGrade: targetGrade ? Number(targetGrade) : null,
      }),
    [
      activeScale.max,
      passingGrade,
      examWeight,
      quickPreviousGrade,
      quickPreviousWeight,
      activities,
      mode,
      targetGrade,
    ]
  );

  const handleSave = () => {
    if (activitiesSummary.isWeightOver100 && mode === 'detailed') {
      alert('No puedes guardar la simulación si el peso total evaluado supera el 100%. Por favor corrige las ponderaciones.');
      return;
    }
    if (onSaveSimulation && exam) {
      onSaveSimulation(exam.id, {
        mode,
        scaleId: selectedScaleId,
        passingGrade: Number(passingGrade),
        examWeight: Number(examWeight),
        targetGrade: targetGrade ? Number(targetGrade) : null,
        activities,
        quickPreviousWeight: Number(quickPreviousWeight),
        quickPreviousGrade: Number(quickPreviousGrade),
        // Compatibilidad para otros módulos que leen acumulado directo
        previousWeight: simulation.effectivePrevWeight,
        previousGrade: simulation.effectivePrevGrade,
      });
      setIsSavedNotice(true);
      setTimeout(() => setIsSavedNotice(false), 2500);
    }
  };

  // Porcentaje para la barra gráfica de dificultad
  const gradePct = Math.min(100, Math.max(0, (simulation.neededGrade / activeScale.max) * 100));

  const statusTone =
    simulation.status === 'already_passed' || simulation.status === 'easy'
      ? URGENCY_TONES.relaxed.hex
      : simulation.status === 'moderate'
      ? URGENCY_TONES.warning.hex
      : URGENCY_TONES.critical.hex;

  const statusLabel = {
    already_passed: 'Ya aprobado',
    easy: 'Muy alcanzable',
    moderate: 'Moderado',
    demanding: 'Exigente',
    impossible: 'Supera la nota máxima',
  }[simulation.status];

  // Mismo formato decimal que los mensajes de calculateNeededGrade (punto)
  const fmt = (n) => String(n);
  const missingPoints = Math.max(0, Math.round((simulation.target - simulation.currentAccumulated) * 100) / 100);
  const weightOver = mode === 'detailed' && activitiesSummary.isWeightOver100;

  const fieldLabel = 'text-sm text-text-secondary';
  const inputClass =
    'w-full h-10 px-3 rounded-lg bg-surface-base border border-subtle text-text-primary text-sm tabular transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 placeholder:text-text-muted';
  const segBtn = (active) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
      active ? 'bg-surface-elevated text-text-primary' : 'text-text-secondary hover:text-text-primary'
    }`;

  return (
    <div className="flex flex-col gap-9">
      {/* ===== 1. Resultado (protagonista) ===== */}
      <div
        className="rounded-2xl px-5 py-6 sm:px-7 sm:py-7 flex flex-col gap-5 border"
        style={{
          borderColor: `color-mix(in srgb, ${statusTone} 35%, transparent)`,
          background: `radial-gradient(90% 120% at 0% 0%, color-mix(in srgb, ${statusTone} 10%, transparent), transparent 60%), var(--color-surface-subtle)`,
        }}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-text-secondary">
              {simulation.status === 'already_passed'
                ? `Ya alcanzas tu meta de ${fmt(simulation.target)}`
                : `Necesitas en este examen para llegar a ${fmt(simulation.target)}`}
            </span>
            <span className="flex items-baseline gap-2">
              <span className="text-[clamp(2.75rem,8vw,4rem)] font-bold tracking-tight leading-none text-text-primary tabular">
                {fmt(simulation.neededGrade)}
              </span>
              <span className="text-xl font-semibold text-text-muted tabular">/ {fmt(activeScale.max)}</span>
            </span>
          </div>
          <span
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold"
            style={{ color: statusTone, background: `color-mix(in srgb, ${statusTone} 14%, transparent)` }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: statusTone }} />
            {statusLabel}
          </span>
        </div>

        <div
          className="h-2 rounded-full bg-border-strong overflow-hidden"
          role="progressbar"
          aria-valuenow={Math.round(gradePct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Porcentaje de la nota máxima que necesitas"
        >
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{ width: `${gradePct}%`, background: statusTone, boxShadow: `0 0 12px ${statusTone}` }}
          />
        </div>

        <p className="text-sm text-text-secondary leading-relaxed max-w-2xl">{simulation.message}</p>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-subtle text-sm">
          <div>
            <dt className="text-text-muted">Asegurado</dt>
            <dd className="font-semibold text-text-primary tabular">{fmt(simulation.currentAccumulated)} pts</dd>
          </div>
          <div>
            <dt className="text-text-muted">Te falta</dt>
            <dd className="font-semibold text-text-primary tabular">{fmt(missingPoints)} pts</dd>
          </div>
          <div>
            <dt className="text-text-muted">Este examen da hasta</dt>
            <dd className="font-semibold text-text-primary tabular">+{fmt(simulation.examMaxContribution)} pts</dd>
          </div>
          <div>
            <dt className="text-text-muted">Peso aún libre</dt>
            <dd className="font-semibold text-text-primary tabular">{fmt(simulation.remainingWeightAfterExam)}%</dd>
          </div>
        </dl>
      </div>

      {/* ===== 2. Este examen y tu meta ===== */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-base font-semibold text-text-primary">Este examen</h4>
          <div className="relative">
            <select
              value={selectedScaleId}
              onChange={(e) => handleScaleChange(e.target.value)}
              aria-label="Escala de notas"
              className="h-9 pl-3 pr-8 rounded-lg bg-surface-base border border-subtle text-sm text-text-primary appearance-none cursor-pointer transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            >
              {GRADE_SCALES.map((scale) => (
                <option key={scale.id} value={scale.id}>
                  {scale.name}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Peso del examen (%)</span>
            <input
              type="number"
              min="1"
              max="100"
              value={examWeight}
              onKeyDown={preventNegativeKeys}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setExamWeight('');
                } else {
                  const num = parseFloat(val);
                  setExamWeight(isNaN(num) ? 1 : Math.min(100, Math.max(1, num)));
                }
              }}
              className={inputClass}
            />
            {simulation.effectivePrevWeight > 0 && simulation.effectivePrevWeight < 100 && (
              <button
                type="button"
                onClick={() => setExamWeight(Math.max(1, 100 - simulation.effectivePrevWeight))}
                title="Ajustar el peso de este examen a lo que falta para completar el 100% de la materia"
                className="self-start text-xs font-medium text-accent hover:text-indigo-300 transition-colors duration-150 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                Usar el {fmt(100 - simulation.effectivePrevWeight)}% restante
              </button>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Nota para aprobar (/ {fmt(activeScale.max)})</span>
            <input
              type="number"
              step={activeScale.step}
              min="0"
              max={activeScale.max}
              value={passingGrade}
              onKeyDown={preventNegativeKeys}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setPassingGrade('');
                } else {
                  const num = parseFloat(val);
                  setPassingGrade(isNaN(num) ? 0 : Math.min(activeScale.max, Math.max(0, num)));
                }
              }}
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Meta más alta (opcional)</span>
            <input
              type="number"
              step={activeScale.step}
              min="0"
              max={activeScale.max}
              value={targetGrade}
              onKeyDown={preventNegativeKeys}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setTargetGrade('');
                } else {
                  const num = parseFloat(val);
                  setTargetGrade(isNaN(num) ? '' : Math.min(activeScale.max, Math.max(0, num)));
                }
              }}
              placeholder={`ej. ${(activeScale.max * 0.8).toFixed(1)}`}
              className={inputClass}
            />
          </label>
        </div>
      </div>

      {/* ===== 3. Lo que ya llevas ===== */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-base font-semibold text-text-primary">Lo que ya llevas</h4>
          <div className="flex items-center gap-1 p-1 rounded-xl border border-subtle" role="group" aria-label="Modo de cálculo">
            <button type="button" onClick={() => setMode('detailed')} aria-pressed={mode === 'detailed'} className={segBtn(mode === 'detailed')}>
              Por actividades
            </button>
            <button type="button" onClick={() => setMode('quick')} aria-pressed={mode === 'quick'} className={segBtn(mode === 'quick')}>
              Rápido
            </button>
          </div>
        </div>

        {mode === 'detailed' ? (
          <div className="flex flex-col gap-4 enter">
            {/* Plantillas */}
            <div className="flex flex-wrap gap-2">
              {ACTIVITY_TEMPLATES.map((tmpl) => (
                <button
                  key={tmpl.label}
                  type="button"
                  onClick={() => handleAddTemplate(tmpl)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border border-subtle text-text-secondary hover:text-text-primary hover:border-border-strong transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tmpl.label}
                  <span className="text-text-muted tabular">{tmpl.defaultWeight}%</span>
                </button>
              ))}
              <button
                type="button"
                onClick={handleAddCustomActivity}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border border-dashed border-border-strong text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                <Plus className="w-3.5 h-3.5" />
                Otra
              </button>
            </div>

            {activities.length > 0 ? (
              <ul className="flex flex-col">
                <li className="hidden sm:grid grid-cols-[1fr_7rem_9rem_2rem] gap-3 pb-2 text-xs text-text-muted">
                  <span>Actividad</span>
                  <span>Peso</span>
                  <span>Nota</span>
                  <span />
                </li>
                {activities.map((act) => {
                  const w = parseFloat(act.weight) || 0;
                  const g = parseFloat(act.grade);
                  const hasGrade = !isNaN(g) && g >= 0;
                  const contribution = hasGrade ? (w * Math.min(activeScale.max, g)) / 100 : 0;
                  return (
                    <li
                      key={act.id}
                      className="grid grid-cols-[1fr_1fr_2rem] sm:grid-cols-[1fr_7rem_9rem_2rem] items-center gap-x-3 gap-y-2 py-3 border-t border-subtle enter"
                    >
                      <input
                        type="text"
                        value={act.name}
                        onChange={(e) => handleUpdateActivity(act.id, 'name', e.target.value)}
                        placeholder="ej. Taller 1"
                        aria-label="Nombre de la actividad"
                        className={`${inputClass} col-span-2 sm:col-span-1`}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveActivity(act.id)}
                        aria-label={`Eliminar ${act.name || 'actividad'}`}
                        title="Eliminar actividad"
                        className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto sm:order-last w-8 h-8 rounded-lg flex items-center justify-center text-text-muted hover:text-urgency-critical hover:bg-urgency-critical/10 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={act.weight}
                          onKeyDown={preventNegativeKeys}
                          onChange={(e) => handleUpdateActivity(act.id, 'weight', e.target.value)}
                          placeholder="15"
                          aria-label="Peso de la actividad en porcentaje"
                          className={`${inputClass} pr-7`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-text-muted pointer-events-none">%</span>
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                        <input
                          type="number"
                          step={activeScale.step}
                          min="0"
                          max={activeScale.max}
                          value={act.grade}
                          onKeyDown={preventNegativeKeys}
                          onChange={(e) => handleUpdateActivity(act.id, 'grade', e.target.value)}
                          placeholder={`0 - ${activeScale.max}`}
                          aria-label="Nota obtenida"
                          className={inputClass}
                        />
                        {hasGrade && contribution > 0 && (
                          <span
                            className="text-xs font-semibold text-urgency-relaxed tabular shrink-0"
                            title={`Aporta +${contribution.toFixed(2)} pts a tu nota definitiva`}
                          >
                            +{fmt(contribution.toFixed(2))}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">
                Añade tus talleres, quices o entregas con los botones de arriba. El promedio se calcula solo.
              </p>
            )}

            {activities.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-text-secondary tabular">
                  Evaluado{' '}
                  <strong className={`font-semibold ${activitiesSummary.isWeightOver100 ? 'text-urgency-critical' : 'text-text-primary'}`}>
                    {fmt(activitiesSummary.totalWeight)}%
                  </strong>{' '}
                  · promedio <strong className="font-semibold text-text-primary">{fmt(activitiesSummary.averageGrade)}</strong> · asegurado{' '}
                  <strong className="font-semibold text-text-primary">{fmt(activitiesSummary.securedPoints)} pts</strong>
                </p>
                <button
                  type="button"
                  onClick={handleClearActivities}
                  className="text-sm text-text-muted hover:text-urgency-critical transition-colors duration-150 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  Vaciar todo
                </button>
              </div>
            )}

            {activitiesSummary.isWeightOver100 && (
              <p className="flex items-start gap-3 text-sm text-text-secondary border-l-2 border-urgency-critical pl-4">
                <AlertTriangle className="w-4 h-4 mt-0.5 text-urgency-critical shrink-0" />
                La suma de pesos ({fmt(activitiesSummary.totalWeight)}%) supera el 100%. Revisa las ponderaciones.
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 enter">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>% ya evaluado</span>
              <input
                type="number"
                min="0"
                max="100"
                value={quickPreviousWeight}
                onKeyDown={preventNegativeKeys}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '') {
                    setQuickPreviousWeight('');
                  } else {
                    const num = parseFloat(val);
                    setQuickPreviousWeight(isNaN(num) ? 0 : Math.min(100, Math.max(0, num)));
                  }
                }}
                className={inputClass}
              />
              <span className="text-xs text-text-muted">Suma del peso de quices, talleres y exámenes previos</span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Promedio en ese % (/ {fmt(activeScale.max)})</span>
              <input
                type="number"
                step={activeScale.step}
                min="0"
                max={activeScale.max}
                value={quickPreviousGrade}
                onKeyDown={preventNegativeKeys}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '') {
                    setQuickPreviousGrade('');
                  } else {
                    const num = parseFloat(val);
                    setQuickPreviousGrade(isNaN(num) ? 0 : Math.min(activeScale.max, Math.max(0, num)));
                  }
                }}
                className={inputClass}
              />
              <span className="text-xs text-text-muted">Útil si tu plataforma ya te da un acumulado</span>
            </label>
          </div>
        )}
      </div>

      {/* ===== Guardar ===== */}
      {onSaveSimulation && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-5 border-t border-subtle">
          <span className={`text-sm ${isSavedNotice ? 'text-urgency-relaxed' : 'text-text-muted'}`} aria-live="polite">
            {isSavedNotice ? 'Simulación guardada en este examen' : 'Guárdala para tener tu balance siempre a mano'}
          </span>
          <button
            type="button"
            onClick={handleSave}
            disabled={weightOver}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card ${
              weightOver
                ? 'bg-surface-subtle text-text-muted cursor-not-allowed'
                : 'bg-accent hover:bg-indigo-500 text-white cursor-pointer'
            }`}
          >
            {isSavedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {weightOver ? 'Los pesos superan el 100%' : 'Guardar simulación'}
          </button>
        </div>
      )}
    </div>
  );
}

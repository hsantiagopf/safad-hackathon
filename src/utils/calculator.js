/**
 * Utilidades para Ritmo de Estudio Diario y Simulador de Nota Mínima
 *
 * El planificador consume el dominio de alcance (src/domain/scope.js): unidades activas con peso,
 * conflictos, repasos (needsReview) y estado del alcance. Sin unidades, el examen se planifica con
 * un presupuesto estimado (DEFAULT_UNIT_GUESS) y un ítem de "definir alcance".
 */
import {
  deriveScope,
  planUnits,
  MAX_DAILY_HOURS,
  DEFAULT_UNIT_GUESS,
  UNCERTAINTY_FACTOR,
} from '../domain/scope.js';

// Formateadores de fecha reutilizables para optimizar el rendimiento en bucles
const shortDateFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const longWeekdayFormatter = new Intl.DateTimeFormat('es-ES', { weekday: 'long' });
const shortWeekdayFormatter = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
const dayMonthFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

export const GRADE_SCALES = [
  { id: '0-5', name: 'Escala 0.0 a 5.0 (Colombia, etc.)', max: 5.0, defaultPassing: 3.0, step: 0.1 },
  { id: '0-10', name: 'Escala 0 a 10 (España, Argentina, México)', max: 10.0, defaultPassing: 6.0, step: 0.1 },
  { id: '0-20', name: 'Escala 0 a 20 (Perú, Venezuela)', max: 20.0, defaultPassing: 11.0, step: 0.5 },
  { id: '0-100', name: 'Escala 0 a 100 (Porcentual)', max: 100.0, defaultPassing: 60.0, step: 1.0 },
];

export const CAPTURE_LABEL = 'Definir el alcance del examen';

const toPlanTopic = (u) => ({
  id: u.id,
  text: u.label,
  completed: !!u.covered,
  weight: u.weight,
  isReview: !!u.isReview,
  conflict: !!u.conflict,
  deferred: !!u.deferred,
});

/**
 * Calcula el ritmo diario necesario para terminar las unidades pendientes de un examen
 */
export function calculateStudyPace(exam, now = new Date(), hoursPerTopic = 2, options = {}) {
  if (!exam || !exam.targetDate) return null;
  const maxDailyHours = options.maxDailyHours ?? MAX_DAILY_HOURS;

  const targetDate = new Date(exam.targetDate);
  if (isNaN(targetDate.getTime())) return null;

  const diffMs = targetDate.getTime() - now.getTime();
  const diffDays = Math.max(0, diffMs / (1000 * 3600 * 24));
  const diffHours = Math.max(0, diffMs / (1000 * 3600));

  const scope = deriveScope(exam, now);
  const available = diffDays > 0.05 ? diffDays * maxDailyHours : Infinity;
  const plan = planUnits(scope, hoursPerTopic, available);
  const estimated = scope.scopeState === 'unknown';

  const totalTopics = scope.activeUnits.length;
  const completedTopics = scope.activeUnits.filter((u) => u.covered).length;
  const pendingCount = plan.items.length;
  const scheduledCount = plan.scheduled.length;

  const totalStudyHoursNeeded = estimated
    ? DEFAULT_UNIT_GUESS * hoursPerTopic
    : plan.scheduled.reduce((acc, it) => acc + it.hours, 0);
  const hoursPerDay = diffDays > 0.05 ? (totalStudyHoursNeeded / diffDays) : totalStudyHoursNeeded;
  const topicsPerDay = diffDays > 0.05 ? (scheduledCount / diffDays) : scheduledCount;
  const daysPerTopic = scheduledCount > 0 ? (diffDays / scheduledCount) : 0;

  // Plan sugerido de fechas para estudiar cada unidad (las aplazadas van al final)
  const extra = (u) => ({ weight: u.weight, isReview: !!u.isReview, conflict: !!u.conflict, deferred: !!u.deferred });
  const schedulePlan = plan.items.map((u, index) => {
    if (u.deferred) {
      return { id: u.id, topic: u.label, completed: !!u.covered, suggestedDate: 'Aplazado', ...extra(u) };
    }
    if (diffDays <= 0) {
      return {
        id: u.id,
        topic: u.label,
        completed: !!u.covered,
        suggestedDate: '¡Examen inminente!',
        ...extra(u),
      };
    }
    const daysToAdd = (index + 0.5) * (diffDays / scheduledCount);
    const suggestedTime = new Date(now.getTime() + daysToAdd * 24 * 3600 * 1000);
    return {
      id: u.id,
      topic: u.label,
      completed: !!u.covered,
      suggestedDate: shortDateFormatter.format(suggestedTime),
      ...extra(u),
    };
  });

  return {
    diffDays: Math.round(diffDays * 10) / 10,
    diffHours: Math.round(diffHours),
    totalTopics,
    completedTopics,
    pendingTopicsCount: pendingCount,
    totalStudyHoursNeeded,
    hoursPerDay: Math.round(hoursPerDay * 10) / 10,
    topicsPerDay: Math.round(topicsPerDay * 10) / 10,
    daysPerTopic: Math.round(daysPerTopic * 10) / 10,
    schedulePlan,
    isUrgent: diffDays < 2 && pendingCount > 2,
    scopeState: scope.scopeState,
    estimated,
    overcommitted: plan.overcommitted,
    deferredCount: plan.deferred.length,
    reviewCount: plan.items.filter((u) => u.isReview).length,
    conflicts: scope.conflicts,
    excludedCount: scope.units.length - scope.activeUnits.length,
  };
}

/**
 * Analiza la carga cruzada y priorización entre todas las materias activas
 * Genera:
 * 1. Semáforo de carga diaria (Heatmap de los próximos 7 días)
 * 2. Widget "¿Qué debería estudiar hoy?" (Priorización por carga ponderada / días)
 * 3. Timeline unificado multi-materia
 */
export function calculateCrossSubjectPlan(exams = [], now = new Date(), defaultHoursPerTopic = 2, options = {}) {
  const maxDailyHours = options.maxDailyHours ?? MAX_DAILY_HOURS;
  const activeExams = (exams || []).filter((e) => {
    if (!e || e.completed) return false;
    const diff = new Date(e.targetDate).getTime() - now.getTime();
    return diff > 0;
  });

  if (activeExams.length === 0) {
    return {
      activeExamsCount: 0,
      todayPlan: [],
      totalHoursToday: 0,
      heatmapDays: [],
      unifiedTimeline: [],
      overloadAlert: null,
    };
  }

  // 1. Métricas individuales por materia
  const examMetrics = activeExams.map((exam) => {
    const targetDate = new Date(exam.targetDate);
    const diffMs = targetDate.getTime() - now.getTime();
    const diffDays = Math.max(0.05, diffMs / (1000 * 3600 * 24));
    const scope = deriveScope(exam, now);
    const plan = planUnits(scope, defaultHoursPerTopic, diffDays * maxDailyHours);
    const estimated = scope.scopeState === 'unknown';

    const pendingTopics = plan.scheduled.map(toPlanTopic);
    const pendingCount = plan.items.length;
    const studyHoursNeeded = estimated
      ? DEFAULT_UNIT_GUESS * defaultHoursPerTopic
      : plan.scheduled.reduce((acc, it) => acc + it.hours, 0);
    const hoursPerDay = diffDays > 0.05 ? (studyHoursNeeded / diffDays) : studyHoursNeeded;
    // Urgencia = carga ponderada (unidades × peso) / días restantes
    const weightedLoad = estimated
      ? DEFAULT_UNIT_GUESS
      : plan.items.reduce((acc, it) => acc + it.hours, 0) / defaultHoursPerTopic;
    const urgencyScore = weightedLoad > 0 ? (weightedLoad / diffDays) : 0;
    const roundedUrgency = Math.round(urgencyScore * 100) / 100;

    return {
      exam,
      diffDays: Math.round(diffDays * 10) / 10,
      diffHours: Math.round(diffMs / (1000 * 3600)),
      pendingTopics,
      firstItem: plan.items[0] ? toPlanTopic(plan.items[0]) : null,
      pendingCount,
      studyHoursNeeded,
      hoursPerDay: Math.round(hoursPerDay * 10) / 10,
      urgencyScore: roundedUrgency,
      // El factor de incertidumbre solo afecta al orden entre materias, no a los umbrales
      sortScore: roundedUrgency * (scope.isUncertain ? UNCERTAINTY_FACTOR : 1),
      targetDate,
      scope,
      estimated,
      hasWork: pendingCount > 0 || estimated,
      overcommitted: plan.overcommitted,
      deferredCount: plan.deferred.length,
    };
  });

  // Ordenar por urgencia (ajustada por incertidumbre) descendente
  examMetrics.sort((a, b) => b.sortScore - a.sortScore);

  // 2. Plan para hoy ("¿Qué debería estudiar hoy?")
  const todayPlan = examMetrics
    .filter((m) => m.hasWork)
    .map((m) => {
      let priority = 'normal';
      let priorityLabel = 'Moderado';
      let badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';

      if (m.diffDays <= 2.5 || m.urgencyScore >= 1.2) {
        priority = 'urgent';
        priorityLabel = 'Urgente';
        badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
      } else if (m.diffDays > 7 && m.urgencyScore < 0.4) {
        priority = 'relaxed';
        priorityLabel = 'Holgado';
        badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      }

      const first = m.firstItem;
      const nextTopic = m.estimated ? CAPTURE_LABEL : first?.text || 'Repaso de temario';
      const nextTopicId = m.estimated ? undefined : first?.id;
      const suggestedHoursToday = Math.max(0.5, Math.round(m.hoursPerDay * 2) / 2);

      return {
        examId: m.exam.id,
        subject: m.exam.subject,
        title: m.exam.title,
        color: m.exam.color,
        classroom: m.exam.classroom,
        diffDays: m.diffDays,
        pendingCount: m.pendingCount,
        urgencyScore: m.urgencyScore,
        priority,
        priorityLabel,
        badgeColor,
        suggestedHoursToday,
        nextTopicId,
        nextTopic,
        kind: m.estimated ? 'capture' : 'study',
        isReview: !!first?.isReview && !m.estimated,
        conflict: !!first?.conflict && !m.estimated,
        scopeState: m.scope.scopeState,
        overcommitted: m.overcommitted,
        deferredCount: m.deferredCount,
      };
    });

  const totalHoursToday = Math.round(todayPlan.reduce((acc, p) => acc + p.suggestedHoursToday, 0) * 10) / 10;

  // 3. Semáforo de Carga Diaria (Heatmap de los próximos 7 días)
  const heatmapDays = [];
  let overloadedDay = null;

  for (let d = 0; d < 7; d++) {
    const dayDate = new Date(now.getTime() + d * 24 * 3600 * 1000);
    const dayStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate()).getTime();
    const dayEnd = dayStart + 24 * 3600 * 1000;

    let dayHours = 0;
    const contributingExams = [];
    const examsOnThisDay = [];

    examMetrics.forEach((m) => {
      const examTime = m.targetDate.getTime();
      const isExamToday = examTime >= dayStart && examTime < dayEnd;
      if (isExamToday) {
        examsOnThisDay.push(m.exam);
      }

      // Si el examen aún no ha concluido y tiene trabajo pendiente (o alcance por estimar)
      if (examTime > dayStart && m.hasWork) {
        dayHours += m.hoursPerDay;
        contributingExams.push({
          subject: m.exam.subject,
          color: m.exam.color,
          hours: m.hoursPerDay,
        });
      }
    });

    const roundedHours = Math.round(dayHours * 10) / 10;
    let loadLevel = 'low'; // low | medium | high
    let statusClass = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

    if (roundedHours > 4.5 || examsOnThisDay.length >= 2) {
      loadLevel = 'high';
      statusClass = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
      if (!overloadedDay && d > 0) {
        overloadedDay = {
          dayIndex: d,
          dayName: d === 1 ? 'Mañana' : longWeekdayFormatter.format(dayDate),
          hours: roundedHours,
          exams: contributingExams.map((c) => c.subject),
        };
      }
    } else if (roundedHours >= 2.5 || examsOnThisDay.length === 1) {
      loadLevel = 'medium';
      statusClass = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }

    const dayName = d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : shortWeekdayFormatter.format(dayDate);
    const formattedDate = dayMonthFormatter.format(dayDate);

    heatmapDays.push({
      dayIndex: d,
      dayName,
      formattedDate,
      hours: roundedHours,
      loadLevel,
      statusClass,
      contributingExams,
      examsOnThisDay,
      hasExam: examsOnThisDay.length > 0,
    });
  }

  // 4. Timeline Unificado Multi-Materia (entrelazado, solo unidades programadas)
  const unifiedTimeline = [];

  examMetrics.forEach((m) => {
    const scheduled = m.pendingTopics;
    if (scheduled.length === 0) return;
    const diffDays = m.diffDays;
    scheduled.forEach((topic, idx) => {
      const daysToAdd = diffDays <= 0 ? 0 : (idx + 0.5) * (diffDays / scheduled.length);
      const targetTime = new Date(now.getTime() + daysToAdd * 24 * 3600 * 1000);
      unifiedTimeline.push({
        id: `${m.exam.id}-${topic.id || idx}`,
        topicId: topic.id,
        examId: m.exam.id,
        subject: m.exam.subject,
        examTitle: m.exam.title,
        color: m.exam.color,
        topicText: topic.text,
        completed: !!topic.completed,
        isReview: topic.isReview,
        conflict: topic.conflict,
        daysToAdd,
        targetTime,
        dateLabel: shortDateFormatter.format(targetTime),
        relativeLabel: daysToAdd < 0.8 ? 'Hoy / Mañana' : `En ~${Math.round(daysToAdd)}d`,
      });
    });
  });

  // Ordenar cronológicamente
  unifiedTimeline.sort((a, b) => a.targetTime.getTime() - b.targetTime.getTime());

  // Mensaje inteligente de alerta de sobrecarga
  let overloadAlert = null;
  if (overloadedDay) {
    const uniqueSubs = Array.from(new Set(overloadedDay.exams));
    overloadAlert = {
      dayName: overloadedDay.dayName,
      hours: overloadedDay.hours,
      subjects: uniqueSubs.join(' y '),
      advice: `El ${overloadedDay.dayName} tienes ${overloadedDay.hours}h de estudio acumuladas (${uniqueSubs.join(' y ')}). Te recomendamos adelantar 1 tema hoy para aliviar ese día.`,
    };
  }

  // Métricas de tiempo liberado por unidades cubiertas (las excluidas no cuentan)
  let totalTopicsAcrossExams = 0;
  let completedTopicsAcrossExams = 0;
  examMetrics.forEach((m) => {
    totalTopicsAcrossExams += m.scope.activeUnits.length;
    completedTopicsAcrossExams += m.scope.activeUnits.filter((u) => u.covered).length;
  });
  const savedHours = Math.round(completedTopicsAcrossExams * defaultHoursPerTopic * 10) / 10;

  return {
    activeExamsCount: activeExams.length,
    todayPlan,
    totalHoursToday,
    heatmapDays,
    unifiedTimeline,
    overloadAlert,
    totalTopicsAcrossExams,
    completedTopicsAcrossExams,
    savedHours,
  };
}

export const ACTIVITY_TEMPLATES = [
  { label: 'Taller', defaultName: 'Taller', defaultWeight: 15 },
  { label: 'Quiz', defaultName: 'Quiz', defaultWeight: 10 },
  { label: 'Examen Previo', defaultName: 'Examen 1', defaultWeight: 20 },
  { label: 'Laboratorio', defaultName: 'Laboratorio', defaultWeight: 15 },
  { label: 'Proyecto', defaultName: 'Proyecto / Entrega', defaultWeight: 20 },
  { label: 'Tareas / Controles', defaultName: 'Tareas y Controles', defaultWeight: 5 },
];

/**
 * Calcula el resumen consolidado de una lista de actividades evaluadas
 * @param {Array} activities - Lista de { id, name, weight, grade }
 * @param {number} maxGrade - Nota máxima de la escala activa
 */
export function calculateActivitiesSummary(activities = [], maxGrade = 5.0) {
  let totalWeight = 0;
  let securedPoints = 0;
  let validCount = 0;
  const safeMax = Math.max(0.1, Number(maxGrade) || 5.0);

  activities.forEach((act) => {
    const w = parseFloat(act.weight);
    const g = parseFloat(act.grade);

    if (!isNaN(w) && w > 0) {
      const clampedWeight = Math.min(100, Math.max(0, w));
      totalWeight += clampedWeight;
      if (!isNaN(g) && g >= 0) {
        // Limitar la nota al rango [0, maxGrade] para evitar distorsiones
        const clampedGrade = Math.min(safeMax, Math.max(0, g));
        securedPoints += (clampedWeight / 100) * clampedGrade;
        validCount++;
      }
    }
  });

  const averageGrade = totalWeight > 0 ? (securedPoints / (totalWeight / 100)) : 0;

  return {
    totalWeight: Math.round(totalWeight * 10) / 10,
    securedPoints: Math.round(securedPoints * 100) / 100,
    averageGrade: Math.round(averageGrade * 100) / 100,
    validActivitiesCount: validCount,
    totalActivitiesCount: activities.length,
    isWeightOver100: totalWeight > 100,
    remainingWeightBeforeExam: Math.max(0, 100 - totalWeight),
  };
}

/**
 * Simulador de Nota Mínima Requerida para Aprobar
 * Soporta tanto Modo Detallado (lista de actividades) como Modo Rápido (consolidado).
 * @param {Object} params
 * @param {number} params.maxGrade - Nota máxima de la escala (ej. 5.0)
 * @param {number} params.passingGrade - Nota mínima para aprobar (ej. 3.0)
 * @param {number} params.examWeight - Porcentaje del examen actual (ej. 30 para 30%)
 * @param {number} [params.previousGrade] - Nota promedio acumulada (Modo Rápido)
 * @param {number} [params.previousWeight] - Porcentaje acumulado (Modo Rápido)
 * @param {Array} [params.activities] - Lista de actividades evaluadas (Modo Detallado)
 * @param {string} [params.mode] - 'detailed' | 'quick'
 * @param {number} [params.targetGrade] - Nota objetivo opcional
 */
export function calculateNeededGrade({
  maxGrade = 5.0,
  passingGrade = 3.0,
  examWeight = 30,
  previousGrade = 0,
  previousWeight = 0,
  activities = [],
  mode = 'detailed',
  targetGrade = null,
}) {
  const safeMaxGrade = Math.max(0.1, Number(maxGrade) || 5.0);
  const safePassing = Math.max(0, Math.min(safeMaxGrade, Number(passingGrade) || 0));
  const safeExamWeight = Math.max(1, Math.min(100, Number(examWeight) || 1));
  const safeTarget = targetGrade !== null && !isNaN(Number(targetGrade)) && Number(targetGrade) > 0
    ? Math.max(0, Math.min(safeMaxGrade, Number(targetGrade)))
    : safePassing;
  const target = safeTarget;
  const currentExamPct = safeExamWeight / 100;

  let effectivePrevWeight = Math.max(0, Math.min(100, Number(previousWeight) || 0));
  let effectivePrevGrade = Math.max(0, Math.min(safeMaxGrade, Number(previousGrade) || 0));
  let securedPoints = 0;

  if (mode === 'detailed' && Array.isArray(activities) && activities.length > 0) {
    const summary = calculateActivitiesSummary(activities, safeMaxGrade);
    effectivePrevWeight = summary.totalWeight;
    effectivePrevGrade = summary.averageGrade;
    securedPoints = summary.securedPoints;
  } else {
    const prevPct = effectivePrevWeight / 100;
    securedPoints = effectivePrevGrade * prevPct;
  }

  const currentAccumulated = Math.round(securedPoints * 100) / 100;
  const neededFromExam = safeTarget - currentAccumulated;
  const neededGradeRaw = neededFromExam / currentExamPct;
  const neededGrade = Math.round(neededGradeRaw * 100) / 100;

  const totalWeightScheduled = Math.round((effectivePrevWeight + safeExamWeight) * 10) / 10;
  const remainingWeightAfterExam = Math.max(0, Math.round((100 - totalWeightScheduled) * 10) / 10);
  const examMaxContribution = Math.round((safeExamWeight * safeMaxGrade / 100) * 100) / 100;

  let status = 'achievable';
  let message = '';
  let badgeColor = '';

  if (neededGrade <= 0) {
    status = 'already_passed';
    message = `¡Ya estás aprobado matemáticamente! Llevas ${currentAccumulated} puntos asegurados (tu meta era ${target}). Incluso sacando 0 en este examen ya superas el mínimo.`;
    badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  } else if (neededGrade <= safeMaxGrade * 0.5) {
    status = 'easy';
    message = `Muy alcanzable: necesitas sacar un ${neededGrade} sobre ${safeMaxGrade} (${safeExamWeight}%). Ya tienes asegurados ${currentAccumulated} pts.`;
    badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  } else if (neededGrade <= safeMaxGrade * 0.75) {
    status = 'moderate';
    message = `Objetivo moderado: necesitas sacar ${neededGrade} sobre ${safeMaxGrade}. Con un repaso constante de tus temas lo logras sin problema.`;
    badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  } else if (neededGrade <= safeMaxGrade) {
    status = 'demanding';
    message = `Exigente: necesitas sacar ${neededGrade} sobre ${safeMaxGrade}. ¡Enfócate al máximo en el temario de este examen!`;
    badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  } else {
    status = 'impossible';
    if (remainingWeightAfterExam > 0) {
      message = `Este examen solo aporta hasta ${examMaxContribution} pts. Para llegar al ${target} solo con este examen requerirías ${neededGrade} (supera el ${safeMaxGrade}), pero aún queda un ${remainingWeightAfterExam}% restante en el semestre para sumar puntos.`;
    } else {
      message = `Se requeriría sacar ${neededGrade} sobre ${safeMaxGrade}, lo cual supera la nota máxima posible. Consulta opciones de recuperatorio o revisión con el docente.`;
    }
    badgeColor = 'bg-red-500/30 text-red-300 border-red-500/60';
  }

  return {
    neededGrade: Math.max(0, neededGrade),
    rawNeededGrade: neededGrade,
    currentAccumulated,
    effectivePrevWeight,
    effectivePrevGrade,
    target,
    maxGrade: safeMaxGrade,
    examWeight: safeExamWeight,
    examMaxContribution,
    totalWeightScheduled,
    remainingWeightAfterExam,
    status,
    message,
    badgeColor,
    isOver100: totalWeightScheduled > 100,
  };
}

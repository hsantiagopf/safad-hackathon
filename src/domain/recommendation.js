import { dayKey } from './agenda.js';
import { deriveScope } from './scope.js';
import { canonical } from './academic.js';

/**
 * Selector determinista de la siguiente actividad (fases 1 y 3).
 *
 * Ponderación documentada (sin nota ficticia para «Sin evaluar»):
 *  - proximidad del parcial: hasta +30 (0 días) decreciendo hasta 30 días;
 *    sin fecha de examen aporta un neutro de +10.
 *  - peso del tema en el examen (deriveScope): +8 por punto sobre 1 (tope 3).
 *  - dominio declarado: sin evaluar +12 (prioridad intermedia provisional),
 *    no lo entiendo +22, tengo dudas +18, lo domino −25.
 *  - dificultad declarada (1..3, neutra 2 si falta): ±4 por punto.
 *  - lo que desbloquea: +6 por dependiente directo (tope +18).
 *  - repaso vencido: +10. Prerrequisito sin cubrir: −15 al dependiente.
 * Desempate estable: puntuación, fecha del parcial, materia, tema e id.
 */
export const WEIGHTS = { urgencyMax: 30, weightPerPoint: 8, mastery: { 'sin-evaluar': 12, 'no-lo-entiendo': 22, 'tengo-dudas': 18, 'lo-domino': -25 }, difficultyPerPoint: 4, unlockEach: 6, unlockMax: 18, reviewDue: 10, prereqUnmet: -15 };

export function masteryOf(unit) {
  return ['no-lo-entiendo', 'tengo-dudas', 'lo-domino'].includes(unit?.mastery) ? unit.mastery : 'sin-evaluar';
}

const masteryText = {
  'sin-evaluar': 'aún no lo has valorado',
  'no-lo-entiendo': 'marcaste que no lo entiendes',
  'tengo-dudas': 'marcaste que tienes dudas',
  'lo-domino': 'marcaste que lo dominas',
};

function cycleNodes(units) {
  const byId = new Map(units.map((u) => [u.id, u]));
  const state = new Map(); // 1=en curso, 2=hecho
  const inCycle = new Set();
  const stack = [];
  const visit = (id) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      for (let i = stack.indexOf(id); i >= 0 && i < stack.length; i++) inCycle.add(stack[i]);
      return;
    }
    const u = byId.get(id);
    if (!u) return;
    state.set(id, 1);
    stack.push(id);
    for (const dep of u.after || []) if (byId.has(dep)) visit(dep);
    stack.pop();
    state.set(id, 2);
  };
  units.forEach((u) => visit(u.id));
  return inCycle;
}

export function recommendActivity({ academic, exams = [], now = new Date(), focusMinutes = 25 }) {
  if (!academic?.subjects?.length) return { activity: null, alternatives: [], reason: '', dominant: null };
  const today = dayKey(now);
  const nowMs = now.getTime();
  const dayMs = 86400000;

  // Vínculo por unidad: examen activo más próximo donde el tema no está excluido.
  const linkByUnit = new Map();
  for (const exam of exams) {
    if (exam.archived || exam.completed) continue;
    const deadlineMs = new Date(exam.targetDate).getTime();
    if (!Number.isFinite(deadlineMs) || deadlineMs <= nowMs) continue;
    const link = (academic.links || []).find((l) => l.exam === exam.id);
    if (!link) continue;
    const derived = new Map(deriveScope(exam, now).units.map((u) => [u.id, u]));
    for (const m of link.map || []) {
      const local = derived.get(m.local);
      if (!local || local.excluded) continue;
      const prev = linkByUnit.get(m.unit);
      if (!prev || deadlineMs < prev.deadlineMs)
        linkByUnit.set(m.unit, { examId: exam.id, examTitle: exam.title || exam.subject, deadlineMs, deadline: dayKey(new Date(deadlineMs)), weight: local.weight ?? 1, needsReview: !!local.needsReview });
    }
  }

  const candidates = [];
  for (const subject of academic.subjects) {
    if (subject.archived) continue;
    const units = subject.units || [];
    const byId = new Map(units.map((u) => [u.id, u]));
    const cycles = cycleNodes(units);
    const dependents = new Map();
    for (const u of units) for (const dep of u.after || []) dependents.set(dep, (dependents.get(dep) || 0) + 1);
    const satisfied = (id) => { const p = byId.get(id); return !p || p.status === 'covered' || masteryOf(p) === 'lo-domino'; };

    for (const unit of units) {
      if (unit.excluded) continue;
      const link = linkByUnit.get(unit.id);
      const reviewDue = Boolean(unit.review && unit.review <= today) || Boolean(link?.needsReview);
      const mastery = masteryOf(unit);
      const practiceish = mastery === 'tengo-dudas' || mastery === 'no-lo-entiendo' || unit.practice;
      if (unit.status === 'covered' && !reviewDue && !practiceish) continue;
      const prereqUnmet = (unit.after || []).filter((id) => byId.has(id) && !satisfied(id));
      const days = link ? Math.max(0, Math.ceil((link.deadlineMs - nowMs) / dayMs)) : null;
      const parts = {
        urgencia: link ? Math.max(0, WEIGHTS.urgencyMax - Math.min(days, WEIGHTS.urgencyMax)) : 10,
        peso: (Math.min(3, Math.max(0.5, link?.weight ?? 1)) - 1) * WEIGHTS.weightPerPoint,
        dominio: WEIGHTS.mastery[mastery],
        dificultad: ((Number.isFinite(unit.difficulty) ? Math.min(3, Math.max(1, unit.difficulty)) : 2) - 2) * WEIGHTS.difficultyPerPoint,
        desbloquea: Math.min(WEIGHTS.unlockMax, (dependents.get(unit.id) || 0) * WEIGHTS.unlockEach),
        repaso: reviewDue && unit.status === 'covered' ? WEIGHTS.reviewDue : 0,
        prerrequisito: prereqUnmet.length ? WEIGHTS.prereqUnmet : 0,
      };
      const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 10) / 10;
      const dominantKey = Object.entries(parts).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const dominant = {
        urgencia: link ? `tu parcial de ${subject.name} es el ${new Date(link.deadline + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : 'no tienes un parcial próximo con este tema',
        peso: `«${unit.label}» pesa especialmente en ese parcial`,
        dominio: mastery === 'sin-evaluar' ? `aún no has valorado «${unit.label}»` : `marcaste que ${mastery === 'lo-domino' ? 'lo dominas' : mastery === 'tengo-dudas' ? 'tienes dudas con' : 'no entiendes'} «${unit.label}»`,
        dificultad: `es un tema de dificultad alta para ti`,
        desbloquea: `desbloquea ${dependents.get(unit.id)} tema(s) posterior(es)`,
        repaso: 'toca repasarlo',
        prerrequisito: 'depende de un tema previo',
      }[dominantKey] || 'es tu siguiente tema pendiente';
      const reason = `Porque ${dominant} (${masteryText[mastery]}).`;
      candidates.push({
        unitId: unit.id, subjectId: subject.id, subject: subject.name, label: unit.label,
        objective: unit.objective || 'Explica el concepto y resuelve un ejemplo con tus palabras.',
        examId: link?.examId || null, examTitle: link?.examTitle || null, deadline: link?.deadline || null,
        deadlineMs: link?.deadlineMs ?? null, weight: link?.weight ?? 1, mastery, score, parts, dominant: dominantKey,
        reason, review: reviewDue, prereqUnmet: prereqUnmet.map((id) => byId.get(id)?.label).filter(Boolean),
        inCycle: cycles.has(unit.id), minutes: focusMinutes,
      });
    }
  }

  candidates.sort((a, b) =>
    b.score - a.score ||
    (a.deadlineMs ?? Infinity) - (b.deadlineMs ?? Infinity) ||
    canonical(a.subject).localeCompare(canonical(b.subject)) ||
    canonical(a.label).localeCompare(canonical(b.label)) ||
    (a.unitId < b.unitId ? -1 : a.unitId > b.unitId ? 1 : 0));
  const [activity = null, ...alternatives] = candidates;
  return { activity, alternatives, reason: activity?.reason || '', dominant: activity?.dominant || null };
}

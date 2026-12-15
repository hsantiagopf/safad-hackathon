import { dayKey, plusDays } from './agenda.js';
function updateUnit(a, id, fn) {
  return {
    ...a,
    subjects: a.subjects.map((s) =>
      s.units.some((u) => u.id === id) ? { ...s, units: s.units.map((u) => (u.id === id ? fn(u) : u)) } : s,
    ),
  };
}
export function credit(state, block) {
  const { unitId, subjectId, blockId, seconds, time } = block;
  const unit = state.subjects.find((s) => s.id === subjectId)?.units.find((u) => u.id === unitId);
  if (
    !unit ||
    !blockId ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    !Number.isFinite(time) ||
    state.credits.some((c) => c.blockId === blockId)
  )
    return state;
  const before = {
    status: unit.status,
    coveredAt: unit.coveredAt,
    stage: unit.stage || 0,
    review: unit.review || null,
    practice: !!unit.practice,
    mastery: unit.mastery || null,
    masteryAt: unit.masteryAt || null,
  };
  const c = { ...block, label: unit.label, date: dayKey(new Date(time)), before };
  const remaining = Math.max(0, (unit.remaining ?? unit.minutes ?? 25) - seconds / 60);
  return updateUnit(
    {
      ...state,
      credits: [...state.credits, c],
      reservations: state.reservations.filter((r) => r.unitId !== unitId),
    },
    unitId,
    (u) => ({ ...u, remaining }),
  );
}
export const MASTERY_VALUES = ['sin-evaluar', 'no-lo-entiendo', 'tengo-dudas', 'lo-domino'];
export const MASTERY_LABELS = {
  'sin-evaluar': 'Sin evaluar',
  'no-lo-entiendo': 'No lo entiendo',
  'tengo-dudas': 'Tengo dudas',
  'lo-domino': 'Lo domino',
};

/** Valoración declarada por tema, separada de cobertura (status) y repaso (review). */
export function setMastery(state, unitId, mastery, time = Date.now()) {
  if (!MASTERY_VALUES.includes(mastery)) return state;
  return updateUnit(state, unitId, (u) => ({ ...u, mastery: mastery === 'sin-evaluar' ? null : mastery, masteryAt: mastery === 'sin-evaluar' ? null : new Date(time).toISOString() }));
}

export function feedback(state, id, decision) {
  const c = state.credits.find((x) => x.blockId === id);
  if (!c || state.credits.findLast((x) => x.unitId === c.unitId) !== c) return state;
  const date = new Date(c.time);
  const stage = c.before.stage;
  const interval = [3, 7, 14][stage];
  const normalized = { understood: 'lo-domino', practice: 'tengo-dudas' }[decision] || decision;
  const mastery = MASTERY_VALUES.includes(normalized) && normalized !== 'sin-evaluar' ? normalized : null;
  const applyMastery = (u) => (mastery ? { ...u, mastery, masteryAt: date.toISOString() } : u);
  const change =
    normalized === 'lo-domino'
      ? {
          status: 'covered',
          coveredAt: date.toISOString(),
          practice: false,
          stage: stage + 1,
          review: interval ? dayKey(plusDays(date, interval)) : null,
        }
      : normalized === 'tengo-dudas' || normalized === 'no-lo-entiendo'
        ? { practice: true, stage: 0, review: dayKey(plusDays(date, 1)) }
        : {};
  return updateUnit(
    { ...state, credits: state.credits.map((x) => (x === c ? { ...x, decision } : x)) },
    c.unitId,
    (u) => applyMastery({ ...u, ...c.before, ...change }),
  );
}

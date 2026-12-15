/**
 * Dominio de alcance de exámenes (schemaVersion 3).
 *
 * El temario oficial deja de ser la única fuente: cada examen guarda
 *   - units:   unidades flexibles de estudio ({ id, label, status, coveredAt, manualWeight, createdAt })
 *   - signals: pistas inmutables sobre el alcance ({ id, at, kind, effect, unitIds, text, reliability })
 * y todo lo demás (peso, exclusión, conflicto, repaso, estado del alcance) se DERIVA aquí con funciones puras.
 */

export const SCHEMA_VERSION = 3;
export const MAX_DAILY_HOURS = 4;
export const DEFAULT_UNIT_GUESS = 4;
export const UNCERTAINTY_FACTOR = 1.25;
export const REVIEW_FACTOR = 0.5;
export const CONFLICT_WEIGHT = 0.5;
export const VOLATILE_WINDOW_HOURS = 36;
export const VOLATILE_MIN_SIGNALS = 2;
export const CONFLICT_WINDOW_HOURS = 24;

const HOUR_MS = 3600 * 1000;

export const RELIABILITY_FACTOR = { high: 1, medium: 0.6, low: 0.3 };

export const SIGNAL_KINDS = {
  syllabus: { label: 'Temario oficial', reliability: 'medium' },
  professor: { label: 'Profesor', reliability: 'high' },
  past_exam: { label: 'Examen anterior', reliability: 'medium' },
  peer: { label: 'Compañeros', reliability: 'low' },
  self: { label: 'Yo', reliability: 'low' },
};

export const SIGNAL_EFFECTS = {
  include: 'Entra',
  emphasize: 'Entra con más peso',
  deemphasize: 'Pesa menos',
  exclude: 'No entra',
};

export const SCOPE_STATES = {
  unknown: 'Alcance sin definir',
  provisional: 'Alcance provisional',
  confirmed: 'Alcance confirmado',
  volatile: 'Alcance cambiante',
};

const POSITIVE = new Set(['include', 'emphasize']);

const toMs = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
};

const rOf = (signal) => RELIABILITY_FACTOR[signal.reliability] ?? RELIABILITY_FACTOR.low;

export function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Normalizador idempotente: convierte un examen v2 (`topics[]`) en v3 (`units[]` + `signals[]`).
 * Un examen ya en v3 se devuelve tal cual (misma referencia).
 */
export function normalizeExam(exam) {
  if (!exam || typeof exam !== 'object') return exam;
  if (exam.schemaVersion >= SCHEMA_VERSION && Array.isArray(exam.units) && Array.isArray(exam.signals)) {
    return exam;
  }

  const legacyAt = exam.createdAt && toMs(exam.createdAt) ? exam.createdAt : new Date(0).toISOString();
  const topics = Array.isArray(exam.topics) ? exam.topics.filter((t) => t && typeof t === 'object') : [];

  const units = Array.isArray(exam.units)
    ? exam.units
    : topics.map((t, i) => ({
        id: t.id || `unit-legacy-${exam.id || 'x'}-${i}`,
        label: String(t.text ?? t.label ?? ''),
        status: t.completed ? 'covered' : 'pending',
        coveredAt: t.completed ? legacyAt : null,
        manualWeight: null,
        createdAt: legacyAt,
      }));

  const signals = Array.isArray(exam.signals)
    ? exam.signals
    : units.length > 0
    ? [
        {
          id: `sig-legacy-${exam.id || 'x'}`,
          at: legacyAt,
          kind: 'syllabus',
          effect: 'include',
          unitIds: units.map((u) => u.id),
          text: '',
          reliability: SIGNAL_KINDS.syllabus.reliability,
        },
      ]
    : [];

  // eslint-disable-next-line no-unused-vars
  const { topics: _legacyTopics, ...rest } = exam;
  return { ...rest, units, signals, schemaVersion: SCHEMA_VERSION };
}

export function normalizeExams(list) {
  return Array.isArray(list) ? list.map(normalizeExam) : [];
}

/** Crea una señal con fiabilidad por defecto según su tipo. */
export function createSignal({ kind = 'self', effect = 'include', unitIds = [], text = '', reliability, at } = {}) {
  return {
    id: makeId('sig'),
    at: at || new Date().toISOString(),
    kind: SIGNAL_KINDS[kind] ? kind : 'self',
    effect: SIGNAL_EFFECTS[effect] ? effect : 'include',
    unitIds: Array.isArray(unitIds) ? unitIds : [],
    text: String(text || ''),
    reliability: RELIABILITY_FACTOR[reliability] !== undefined ? reliability : (SIGNAL_KINDS[kind] || SIGNAL_KINDS.self).reliability,
  };
}

export function createUnit(label, at) {
  const now = at || new Date().toISOString();
  return { id: makeId('unit'), label: String(label || '').trim(), status: 'pending', coveredAt: null, manualWeight: null, createdAt: now };
}

const normLabel = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Registra una señal sobre un examen: cada línea de `lines` coincide con una unidad
 * existente (por label normalizado) o crea una nueva. Devuelve el examen actualizado.
 */
export function addSignalToExam(exam, { kind, effect, lines = [], unitIds = [], text = '', reliability, at } = {}) {
  const base = normalizeExam(exam);
  const units = [...base.units];
  const ids = new Set(unitIds);
  const stamp = at || new Date().toISOString();

  lines
    .map((l) => String(l || '').trim())
    .filter(Boolean)
    .forEach((line) => {
      const existing = units.find((u) => normLabel(u.label) === normLabel(line));
      if (existing) {
        ids.add(existing.id);
      } else {
        const unit = createUnit(line, stamp);
        units.push(unit);
        ids.add(unit.id);
      }
    });

  const signal = createSignal({ kind, effect, unitIds: [...ids], text, reliability, at: stamp });
  return { ...base, units, signals: [...base.signals, signal] };
}

/** Progreso sobre unidades activas (las excluidas no cuentan). */
export function unitProgress(exam, now = new Date()) {
  const { activeUnits } = deriveScope(exam, now);
  const done = activeUnits.filter((u) => u.covered).length;
  return { done, total: activeUnits.length, percent: activeUnits.length ? Math.round((done / activeUnits.length) * 100) : 0 };
}

/** Añade una unidad sin señal asociada (entrada manual del usuario). */
export function addUnitToExam(exam, label, at) {
  const base = normalizeExam(exam);
  const clean = String(label || '').trim();
  if (!clean) return base;
  return { ...base, units: [...base.units, createUnit(clean, at)] };
}

/** Elimina una unidad (las señales históricas que la referencian se conservan; se ignoran al derivar). */
export function removeUnitFromExam(exam, unitId) {
  const base = normalizeExam(exam);
  return { ...base, units: base.units.filter((u) => u.id !== unitId) };
}

/** Fija (1..3) o limpia (null) el peso manual de una unidad. */
export function setUnitManualWeight(exam, unitId, weight) {
  const base = normalizeExam(exam);
  const w = weight == null ? null : Math.min(3, Math.max(0.5, Number(weight)));
  return { ...base, units: base.units.map((u) => (u.id === unitId ? { ...u, manualWeight: w } : u)) };
}

/**
 * Excluye o reincluye una unidad por decisión propia: señal `self` de fiabilidad alta
 * (inmutable, deja rastro y resuelve conflictos previos).
 */
export function setUnitExcluded(exam, unitId, excluded, at) {
  return addSignalToExam(exam, {
    kind: 'self',
    effect: excluded ? 'exclude' : 'include',
    unitIds: [unitId],
    reliability: 'high',
    at,
  });
}

/**
 * Marca/desmarca una unidad. Reglas:
 *  - cubierta con needsReview => repaso hecho: sigue cubierta, coveredAt = ahora ('reviewed')
 *  - cubierta                 => vuelve a pendiente ('uncovered')
 *  - pendiente                => cubierta ('covered')
 *  - restoreCoveredAt         => deshace un repaso devolviendo el coveredAt anterior ('restored')
 *  - uncover                  => fuerza volver a pendiente aunque necesite repaso ('uncovered')
 */
export function toggleUnitInExam(exam, unitId, now = new Date(), { restoreCoveredAt, uncover = false } = {}) {
  const base = normalizeExam(exam);
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
  const derived = deriveScope(base, now).units.find((u) => u.id === unitId);
  if (!derived) return { exam: base, result: 'missing', label: '', prevCoveredAt: null };

  let result;
  let patch;
  if (restoreCoveredAt !== undefined && derived.covered) {
    result = 'restored';
    patch = { coveredAt: restoreCoveredAt };
  } else if (derived.covered && derived.needsReview && !uncover) {
    result = 'reviewed';
    patch = { coveredAt: nowIso };
  } else if (derived.covered) {
    result = 'uncovered';
    patch = { status: 'pending', coveredAt: null };
  } else {
    result = 'covered';
    patch = { status: 'covered', coveredAt: nowIso };
  }

  return {
    exam: { ...base, units: base.units.map((u) => (u.id === unitId ? { ...u, ...patch } : u)) },
    result,
    label: derived.label,
    prevCoveredAt: derived.coveredAt ?? null,
  };
}

/** Evalúa una unidad contra las señales (R1–R5). */
function deriveUnit(unit, signals) {
  const own = signals
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => Array.isArray(s.unitIds) && s.unitIds.includes(unit.id))
    .sort((a, b) => toMs(a.s.at) - toMs(b.s.at) || a.idx - b.idx)
    .map(({ s }) => s);

  // R2: peso por señales (include solo admite en el alcance; no suma peso)
  let weight = 1;
  own.forEach((s) => {
    if (s.effect === 'emphasize') weight += rOf(s);
    if (s.effect === 'deemphasize') weight -= 0.5 * rOf(s);
  });
  weight = Math.min(3, Math.max(0.5, weight));

  // R3/R4: exclusión y conflicto entre la última señal positiva y la última exclusión
  const lastExclude = [...own].reverse().find((s) => s.effect === 'exclude');
  const lastPositive = [...own].reverse().find((s) => POSITIVE.has(s.effect));
  let excluded = false;
  let conflict = false;
  let conflictSignalAt = 0;

  if (lastExclude && !lastPositive) {
    excluded = true;
  } else if (lastExclude && lastPositive) {
    const excludeIsLater = toMs(lastExclude.at) >= toMs(lastPositive.at);
    const later = excludeIsLater ? lastExclude : lastPositive;
    const earlier = excludeIsLater ? lastPositive : lastExclude;
    const laterWins = rOf(later) >= rOf(earlier);
    const winner = laterWins ? later : earlier;
    excluded = winner.effect === 'exclude';
    const closeTie = rOf(later) === rOf(earlier) && toMs(later.at) - toMs(earlier.at) < CONFLICT_WINDOW_HOURS * HOUR_MS;
    conflict = !laterWins || closeTie;
    conflictSignalAt = toMs(later.at);
  }

  if (unit.manualWeight != null && Number.isFinite(Number(unit.manualWeight))) {
    weight = Math.min(3, Math.max(0.5, Number(unit.manualWeight)));
  } else if (conflict) {
    weight = CONFLICT_WEIGHT;
  }

  // R5 (ajustado): cubierta + señal posterior que la enfatiza o contradice => needsReview, sin perder progreso
  const covered = unit.status === 'covered';
  const coveredMs = covered ? toMs(unit.coveredAt) : 0;
  const needsReview =
    covered &&
    !excluded &&
    (own.some((s) => POSITIVE.has(s.effect) && toMs(s.at) > coveredMs) || (conflict && conflictSignalAt > coveredMs));

  return {
    ...unit,
    weight: Math.round(weight * 100) / 100,
    excluded,
    conflict,
    needsReview,
    covered,
  };
}

/**
 * Deriva el alcance completo de un examen en `now`.
 */
export function deriveScope(exam, now = new Date()) {
  const e = normalizeExam(exam) || { units: [], signals: [] };
  const signals = Array.isArray(e.signals) ? e.signals : [];
  const units = (Array.isArray(e.units) ? e.units : []).map((u) => deriveUnit(u, signals));
  const activeUnits = units.filter((u) => !u.excluded);
  const nowMs = now instanceof Date ? now.getTime() : toMs(now);

  // R6: estado del alcance
  const recent = signals.filter((s) => {
    const t = toMs(s.at);
    return t <= nowMs && nowMs - t <= VOLATILE_WINDOW_HOURS * HOUR_MS;
  });
  const hasHigh = signals.some((s) => s.reliability === 'high' && (s.unitIds || []).length > 0);

  let scopeState = 'provisional';
  if (activeUnits.length === 0) scopeState = 'unknown';
  else if (recent.length >= VOLATILE_MIN_SIGNALS) scopeState = 'volatile';
  else if (hasHigh) scopeState = 'confirmed';

  return {
    units,
    activeUnits,
    scopeState,
    conflicts: units.filter((u) => u.conflict).length,
    reviewCount: activeUnits.filter((u) => u.needsReview).length,
    isUncertain: scopeState === 'unknown' || scopeState === 'provisional',
  };
}

/**
 * Unidades que el planificador debe programar, ordenadas y con horas.
 * Orden: conflicto primero, luego peso desc, luego orden original.
 * Si no caben en `availableHours`, las de menor peso se marcan `deferred`.
 */
export function planUnits(scope, hoursPerUnit, availableHours = Infinity) {
  const items = scope.activeUnits
    .map((u, idx) => ({ u, idx }))
    .filter(({ u }) => !u.covered || u.needsReview)
    .map(({ u, idx }) => ({
      ...u,
      idx,
      isReview: u.covered && u.needsReview,
      hours: hoursPerUnit * u.weight * (u.covered && u.needsReview ? REVIEW_FACTOR : 1),
      deferred: false,
    }))
    .sort((a, b) => Number(b.conflict) - Number(a.conflict) || b.weight - a.weight || a.idx - b.idx);

  let total = items.reduce((acc, it) => acc + it.hours, 0);
  if (total > availableHours) {
    const byLowest = [...items].sort((a, b) => a.weight - b.weight || b.idx - a.idx);
    for (const it of byLowest) {
      if (total <= availableHours) break;
      if (it.conflict) continue;
      it.deferred = true;
      total -= it.hours;
    }
  }

  const scheduled = items.filter((it) => !it.deferred);
  const deferred = items.filter((it) => it.deferred);
  return { items: [...scheduled, ...deferred], scheduled, deferred, overcommitted: deferred.length > 0 };
}

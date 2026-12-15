import { makeId, createUnit } from './scope.js';

export const canonical = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
export const emptyAcademic = () => ({
  version: 1,
  subjects: [],
  links: [],
  availability: [60, 60, 60, 60, 60, 60, 0],
  reservations: [],
  credits: [],
  pending: [],
  active: null,
});
export function validAcademic(x) {
  return (
    x?.version === 1 &&
    Array.isArray(x.subjects) &&
    x.subjects.every(
      (s) =>
        typeof s?.id === 'string' &&
        typeof s.name === 'string' &&
        Array.isArray(s.units) &&
        s.units.every(
          (u) =>
            typeof u?.id === 'string' &&
            typeof u.label === 'string' &&
            (!u.after || Array.isArray(u.after)) &&
            (!u.source || typeof u.source === 'string') &&
            (!u.objective || typeof u.objective === 'string') &&
            (u.minutes == null || Number.isFinite(u.minutes)),
        ),
    ) &&
    Array.isArray(x.availability) &&
    x.availability.length === 7 &&
    x.availability.every((n) => Number.isFinite(n) && n >= 0 && n <= 1440) &&
    ['links', 'reservations', 'credits', 'pending'].every(
      (k) => Array.isArray(x[k]) && x[k].every((v) => v && typeof v === 'object'),
    ) &&
    x.links.every(
      (l) => Array.isArray(l.map) && l.map.every((m) => m?.local != null && typeof m.unit === 'string'),
    ) &&
    x.credits.every(
      (c) =>
        typeof c.blockId === 'string' &&
        Number.isFinite(c.seconds) &&
        Number.isFinite(c.time) &&
        typeof c.label === 'string' &&
        c.before,
    ) &&
    x.reservations.every((r) => typeof r.unitId === 'string' && typeof r.date === 'string')
  );
}
export function normalizeAcademic(raw, exams = []) {
  let state = validAcademic(raw) ? raw : emptyAcademic();
  for (const e of exams) {
    if (state.links.some((l) => l.exam === e.id)) continue;
    state = joinExam(state, e, e.subjectId || 'legacy-' + e.id);
  }
  return state;
}

// El identificador local del examen se conserva para las señales históricas.
export function joinExam(state, exam, subjectId, previous) {
  let subjects = [...state.subjects];
  const old = state.links.find((l) => l.exam === exam.id);
  const links = state.links.filter((l) => l !== old);
  const id = subjectId || old?.subject || makeId('course');
  let s = subjects.find((x) => x.id === id) || {
    id,
    name: exam.subject || exam.title || 'Materia',
    units: [],
    legacy: id.startsWith('legacy-'),
  };
  const units = [...s.units],
    map = [];
  for (const u of exam.units || []) {
    const ref = old?.subject === id && old.map.find((m) => m.local === u.id)?.unit;
    let pos = units.findIndex((x) => x.id === (ref || u.academicId));
    if (pos < 0) pos = units.findIndex((x) => canonical(x.label) === canonical(u.label));
    const prev = previous?.units.find((x) => x.id === u.id);
    if (pos < 0) {
      pos = units.length;
      units.push({
        ...createUnit(u.label),
        id: id + '-' + u.id,
        status: u.status,
        coveredAt: u.coveredAt,
        source: 'Examen',
        minutes: 25,
      });
    } else if (
      (prev && (u.status !== prev.status || u.coveredAt !== prev.coveredAt)) ||
      (!prev && u.status === 'covered' && (!units[pos].coveredAt || u.coveredAt > units[pos].coveredAt))
    ) {
      units[pos] = { ...units[pos], status: u.status, coveredAt: u.coveredAt, review: null, remaining: undefined };
    }
    map.push({ local: u.id, unit: units[pos].id });
  }
  if (old && old.subject !== id && !links.some((l) => l.subject === old.subject)) {
    const former = subjects.find((x) => x.id === old.subject);
    if (former?.legacy && former.units.every((u) => old.map.some((m) => m.unit === u.id))) {
      const redirect = new Map(old.map.map((m) => [m.unit, map.find((x) => x.local === m.local)?.unit]));
      if (former.units.every((u) => redirect.get(u.id))) {
        for (const src of former.units) {
          const target = units.findIndex((u) => u.id === redirect.get(src.id));
          const last = (id) => state.credits.findLast((c) => c.unitId === id)?.time ?? 0;
          const dest = units[target];
          if (
            last(src.id) >= last(dest.id) &&
            (!dest.coveredAt || src.coveredAt >= dest.coveredAt || src.review)
          ) {
            units[target] = {
              ...src,
              id: dest.id,
              after: (src.after || []).map((x) => redirect.get(x)).filter(Boolean),
            };
          }
        }
        const remap = (x) =>
          redirect.has(x.unitId) ? { ...x, unitId: redirect.get(x.unitId), subjectId: id } : x;
        state = {
          ...state,
          credits: state.credits.map((x) =>
            redirect.has(x.unitId) ? { ...x, unitId: redirect.get(x.unitId), subjectId: id } : x,
          ),
          reservations: state.reservations.map(remap),
        };
        subjects = subjects.filter((x) => x !== former);
      }
    }
  }
  return {
    ...state,
    subjects: [...subjects.filter((x) => x.id !== id), { ...s, units }],
    links: [...links, { exam: exam.id, subject: id, map }],
  };
}
export function projectExams(state, exams) {
  return exams.map((e) => {
    const link = state.links.find((l) => l.exam === e.id);
    const s = state.subjects.find((x) => x.id === link?.subject);
    if (!s) return e;
    return {
      ...e,
      subject: s.name,
      subjectId: s.id,
      units: e.units.map((u) => {
        const unit = s.units.find((x) => x.id === link.map.find((m) => m.local === u.id)?.unit);
        return unit
          ? { ...u, academicId: unit.id, label: unit.label, status: unit.status, coveredAt: unit.coveredAt }
          : u;
      }),
    };
  });
}
export function applyAcademic(state, c) {
  if (c.type === 'rename')
    return { ...state, subjects: state.subjects.map((s) => (s.id === c.id ? { ...s, name: c.name } : s)) };
  if (c.type === 'subject')
    return {
      ...state,
      subjects: state.subjects.some((s) => s.id === c.value.id)
        ? state.subjects.map((s) => (s.id === c.value.id ? c.value : s))
        : [...state.subjects, c.value],
    };
  throw new Error('Operación académica desconocida');
}

export function syncExams(state, previous, next) {
  let updated = { ...state, links: state.links.filter((l) => next.some((e) => e.id === l.exam)) };
  for (const exam of next) {
    const prev = previous.find((e) => e.id === exam.id);
    if (prev === exam) continue;
    const course = state.subjects.find((s) => s.id === exam.subjectId);
    const same = course && canonical(course.name) === canonical(exam.subject);
    const match = state.subjects.find((s) => canonical(s.name) === canonical(exam.subject));
    updated = joinExam(updated, exam, same ? course.id : match?.id || 'course-' + exam.id, prev);
  }
  return updated;
}

// Compatibilidad con temas vinculados antes del cambio de nombre.
export function sourceLabel(source) {
  return source === 'Parcial' ? 'Examen' : source;
}

import { sourceLabel } from './academic.js';
import { deriveScope } from './scope.js';
export const dayKey = (date) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(
    '-',
  );
export function plusDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
}
export function planWeek({ academic, exams, now = new Date(), profile = {}, activeBlock = academic.active }) {
  const {
    focusMinutes: focus = 25,
    shortBreakMinutes: pause = 5,
    longBreakMinutes: long = 15,
    sessionsBeforeLongBreak: cycle = 4,
  } = profile;
  const today = dayKey(now);
  const byUnit = new Map(),
    load = new Map(),
    jobs = [];
  const breaks = (count) => (count % cycle === 0 ? long : pause);
  const deadlines = exams
    .filter((e) => !e.archived && !e.completed && new Date(e.targetDate) > now)
    .sort((a, b) => new Date(a.targetDate) - new Date(b.targetDate));
  for (const e of deadlines) {
    const link = academic.links.find((l) => l.exam === e.id);
    for (const u of deriveScope(e, now).units) {
      const id = link?.map.find((m) => m.local === u.id)?.unit;
      if (!id || u.excluded) continue;
      if (!byUnit.has(id))
        byUnit.set(id, {
          examId: e.id,
          deadline: dayKey(new Date(e.targetDate)),
          deadlineMs: new Date(e.targetDate).getTime(),
          weight: u.weight,
        });
      if (u.needsReview) byUnit.get(id).needsReview = true;
    }
  }
  for (const c of academic.credits) {
    const prior = load.get(c.subjectId) || 0;
    load.set(c.subjectId, Math.max(prior, c.time));
  }
  for (const s of academic.subjects) {
    if (s.archived) continue;
    for (const u of s.units) {
      const due = byUnit.get(u.id);
      if (
        u.excluded ||
        (!due &&
          sourceLabel(u.source) === 'Examen' &&
          academic.links.some((l) => exams.some((e) => e.id === l.exam) && l.map.some((m) => m.unit === u.id)))
      )
        continue;
      const reserved = academic.reservations.find((r) => r.unitId === u.id && r.date >= today)?.date;
      if (u.status === 'covered' && !u.review && !due?.needsReview && !reserved) continue;
      const review = u.status === 'covered' || u.practice;
      const minutes = review ? focus : Math.max(1, u.remaining ?? u.minutes ?? focus);
      jobs.push({
        unitId: u.id,
        subjectId: s.id,
        subject: s.name,
        label: u.label,
        objective: u.objective || 'Explica el concepto y resuelve un ejemplo con tus palabras.',
        source: sourceLabel(u.source),
        review,
        reserved,
        after: (u.after || []).filter((id) => s.units.find((x) => x.id === id)?.status !== 'covered'),
        ready: due?.needsReview ? today : u.review || today,
        ...due,
        blocks: Math.ceil(minutes / focus),
        active: activeBlock?.unitId === u.id,
      });
    }
  }
  // Una base hereda la urgencia del tema que depende de ella.
  const index = new Map(jobs.map((j) => [j.unitId, j]));
  function inherit(j, seen = new Set()) {
    if (seen.has(j) || !j.deadline) return;
    seen.add(j);
    for (const id of j.after) {
      const base = index.get(id);
      if (base && (!base.deadline || base.deadline > j.deadline)) {
        base.deadline = j.deadline;
        base.deadlineMs = j.deadlineMs;
        inherit(base, seen);
      }
    }
  }
  jobs.forEach((j) => inherit(j));
  for (const j of jobs) {
    if (j.review && j.deadline && j.ready >= j.deadline) {
      const last = plusDays(new Date(j.deadline + 'T12:00'), -1);
      for (let offset = 0; offset < 7; offset++) {
        const d = plusDays(last, -offset);
        if (dayKey(d) <= today || academic.availability[(d.getDay() + 6) % 7] >= focus) {
          j.ready = dayKey(d) < today ? today : dayKey(d);
          break;
        }
      }
    }
  }
  const days = [],
    changes = [];
  if (jobs.length && Math.max(...academic.availability) < focus)
    changes.push(
      'Ningún día admite el enfoque de ' + focus + ' min. Cambia el perfil de Flow o aumenta la disponibilidad.',
    );
  const horizon = Math.max(
    7,
    ...jobs
      .filter((j) => j.deadline)
      .map((j) => Math.min(366, Math.ceil((new Date(j.deadline + 'T12:00') - now) / 86400000) + 1)),
  );
  for (let i = 0; i < horizon; i++) {
    const date = plusDays(now, i),
      key = dayKey(date);
    const credits = academic.credits.filter((c) => c.date === key);
    const capacity = academic.availability[(date.getDay() + 6) % 7];
    const used = credits.reduce((sum, c, n) => sum + Math.ceil(c.seconds / 60) + (n ? breaks(n) : 0), 0);
    const day = { date, key, capacity, used, items: [], credits };
    if (i < 7) days.push(day);
    if (i >= 7 && !jobs.some((j) => j.blocks && j.deadline)) break;
    while (true) {
      const count = day.items.length + credits.length;
      const cost = focus + (count ? breaks(count) : 0);
      const available = jobs.filter(
        (j) =>
          j.blocks > 0 &&
          ((j.active && !i) ||
            ((!j.deadline ||
              key < j.deadline ||
              (!i && now.getTime() + (day.used - used + cost) * 60000 <= j.deadlineMs)) &&
              (!j.reserved || key >= j.reserved) &&
              (j.ready <= key || j.reserved === key) &&
              j.after.every((id) => !index.get(id)?.blocks))),
      );
      const rank = (j) => (j.active ? -3 : j.reserved === key ? -2 : j.deadline ? 0 : j.review ? 1 : 2);
      available.sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (a.deadline || '').localeCompare(b.deadline || '') ||
          Number(b.review) - Number(a.review) ||
          (load.get(a.subjectId) || 0) - (load.get(b.subjectId) || 0) ||
          (b.weight || 0) - (a.weight || 0),
      );
      const job = available[0];
      if (!job || (!job.active && day.used + cost > capacity)) break;
      if (job.reserved && key > job.reserved)
        changes.push(job.label + ' se mueve al ' + key + ' por disponibilidad.');
      day.items.push({ ...job, date: key, minutes: focus });
      day.used += cost;
      load.set(job.subjectId, date.getTime() + count);
      job.blocks--;
      job.active = false;
      job.reserved = null;
    }
  }
  for (const r of academic.reservations) {
    const job = index.get(r.unitId);
    if (job && r.date >= today && r.date <= days[6].key && job.reserved)
      changes.push('Sin espacio para la reserva de ' + job.label + '. Revisa la fecha y sus prerrequisitos.');
  }
  return {
    days,
    changes,
    shortfalls: jobs.filter((j) => j.blocks > 0 && j.deadline).map((j) => ({ ...j, missingBlocks: j.blocks })),
  };
}

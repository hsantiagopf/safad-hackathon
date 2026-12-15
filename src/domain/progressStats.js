import { dayKey, plusDays } from './agenda.js';
import { countsAsBlock } from '../utils/pomodoro.js';
import { masteryOf } from './recommendation.js';

/** Estadísticas de Progreso desde el historial completo (fuente: sesiones persistidas). */
export function summarizeProgress(rows = [], { now = new Date() } = {}) {
  const cur = Array.from({ length: 7 }, (_, i) => dayKey(plusDays(now, i - 6)));
  const prev = Array.from({ length: 7 }, (_, i) => dayKey(plusDays(now, i - 13)));
  const bucket = (days) => ({ from: days[0], to: days[6], minutes: 0, completedBlocks: 0, activeDays: new Set(), sessions: 0 });
  const current = bucket(cur), previous = bucket(prev);
  const bySubject = new Map(); let freeMinutes = 0, totalMinutes = 0, completedBlocks = 0;
  for (const r of rows) {
    const minutes = Math.max(0, Number(r.minutes) || 0);
    const ts = new Date(r.timestamp);
    if (!(minutes > 0) || Number.isNaN(ts.getTime()) || ts > now) continue;
    const day = dayKey(ts);
    const done = countsAsBlock(r);
    totalMinutes += minutes; if (done) completedBlocks++;
    const subjId = r.objective?.subjectId || null;
    if (subjId) bySubject.set(subjId, (bySubject.get(subjId) || 0) + minutes); else freeMinutes += minutes;
    const target = cur.includes(day) ? current : prev.includes(day) ? previous : null;
    if (target) { target.minutes += minutes; if (done) target.completedBlocks++; target.activeDays.add(day); target.sessions++; }
  }
  const finish = (b) => ({ from: b.from, to: b.to, minutes: b.minutes, completedBlocks: b.completedBlocks, activeDays: b.activeDays.size, sessions: b.sessions });
  const curF = finish(current), prevF = finish(previous);
  return {
    totalMinutes, completedBlocks, freeMinutes,
    current: curF, previous: prevF,
    showComparison: curF.sessions > 0 && prevF.sessions > 0,
    bySubject: [...bySubject.entries()].map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes),
  };
}

/** Cobertura y dominio declarado por materia: valores distintos, sin deducir aprendizaje del tiempo. */
export function masteryCoverage(academic) {
  return (academic?.subjects || []).filter((s) => !s.archived).map((s) => {
    const units = s.units || [];
    const evaluated = units.filter((u) => masteryOf(u) !== 'sin-evaluar').length;
    const mastered = units.filter((u) => masteryOf(u) === 'lo-domino').length;
    const covered = units.filter((u) => u.status === 'covered').length;
    return { subjectId: s.id, name: s.name, total: units.length, evaluated, mastered, covered };
  });
}

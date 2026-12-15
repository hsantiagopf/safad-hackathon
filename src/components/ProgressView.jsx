import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { summarizeProgress, masteryCoverage } from '../domain/progressStats.js';
import { dayKey, plusDays } from '../domain/agenda.js';
import { MASTERY_LABELS } from '../domain/flow.js';
import { masteryOf } from '../domain/recommendation.js';

/** Progreso (fase 4): dominio, tiempo y constancia primero; recompensas secundarias. */
export function ProgressView({ persistence, academic, rewards, onGoFlow, aiSlot }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const now = new Date();
    const from = dayKey(plusDays(now, -13)), to = dayKey(now);
    Promise.resolve(persistence?.studyRange?.(from, to) || [])
      .then((rows) => { if (alive) setSummary(summarizeProgress(rows, { now })); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [persistence, rewards?.sessionHistory?.[0]?.id]);

  const coverage = masteryCoverage(academic);
  const fmtDate = (d) => new Date(d + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

  return (
    <div className="flex flex-col gap-6 enter">
      <section aria-label="Resumen de estudio" data-tour="progress-summary" className="rounded-2xl bg-surface-card border border-subtle px-5 py-6">
        <h2 className="text-xl font-bold mb-4">Tu estudio</h2>
        {error ? (
          <p className="text-text-secondary">No se pudo leer el historial. Vuelve a abrir esta vista.</p>
        ) : !summary ? (
          <p className="text-text-muted">Cargando…</p>
        ) : summary.totalMinutes === 0 && !(rewards?.totalMinutesStudied > 0) ? (
          <div className="flex flex-col gap-3">
            <p className="text-text-secondary">Todavía no hay sesiones registradas. Empieza un bloque en Flow y aquí verás tu tiempo, bloques y constancia.</p>
            <button type="button" onClick={onGoFlow} className="inline-flex items-center gap-2 self-start px-4 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-br from-flow-from to-flow-to text-[#1a0f02] hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
              <Play className="w-4 h-4" fill="currentColor" /> Empezar en Flow
            </button>
          </div>
        ) : (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              ['Minutos efectivos', `${summary.totalMinutes} min`],
              ['Bloques completos', `${summary.completedBlocks}`],
              ['Días activos (14 días)', `${summary.current.activeDays + summary.previous.activeDays}`],
              ['Estudio libre', `${summary.freeMinutes} min`],
            ].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-text-muted uppercase tracking-wide">{k}</dt><dd className="text-xl font-bold mt-1">{v}</dd></div>
            ))}
          </dl>
        )}
        {summary?.showComparison && (
          <div className="mt-6">
            <h3 className="font-semibold mb-2">Comparación por semana</h3>
            <p className="text-sm text-text-muted mb-2">{fmtDate(summary.previous.from)} – {fmtDate(summary.previous.to)} frente a {fmtDate(summary.current.from)} – {fmtDate(summary.current.to)} (hora local)</p>
            <table className="w-full text-sm text-right tabular-nums">
              <thead className="text-text-muted text-xs"><tr><th className="text-left">Periodo</th><th>Minutos</th><th>Bloques completos</th><th>Días activos</th></tr></thead>
              <tbody>
                {[['Anteriores 7 días', summary.previous], ['Últimos 7 días', summary.current]].map(([label, p]) => (
                  <tr key={label} className="border-t border-subtle"><td className="text-left py-2">{label}</td><td>{p.minutes}</td><td>{p.completedBlocks}</td><td>{p.activeDays}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {summary && summary.totalMinutes > 0 && !summary.showComparison && (
        <p className="text-sm text-text-muted">La comparativa por semanas aparecerá cuando haya registros en los dos periodos.</p>
      )}

      <section aria-label="Dominio por materia" data-tour="progress-mastery" className="rounded-2xl bg-surface-card border border-subtle px-5 py-6">
        <h3 className="font-semibold mb-3">Dominio declarado por materia</h3>
        {coverage.length === 0 ? (
          <p className="text-text-secondary">Aún no tienes materias. Añade una en Materias y valora tus temas.</p>
        ) : (
          <ul className="flex flex-col">
            {coverage.map((c) => (
              <li key={c.subjectId} className="border-t border-subtle first:border-t-0 py-3 flex flex-wrap justify-between gap-2">
                <span className="font-medium">{c.name}</span>
                <span className="text-sm text-text-muted">{c.evaluated} de {c.total} evaluados · {c.mastered} dominados · {c.covered} cubiertos en el temario</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-text-muted mt-3">«Evaluados» cuenta tus valoraciones (sin contar «Sin evaluar»); no es un porcentaje de dominio. El tiempo estudiado tampoco implica aprendizaje.</p>
        {academic?.subjects?.flatMap((s) => (s.units || []).filter((u) => masteryOf(u) !== 'sin-evaluar').slice(0, 0)).length === 0 && coverage.some((c) => c.total > 0) && (
          <p className="text-sm text-text-secondary mt-2">Valora un tema al terminar una sesión o desde Materias para ver aquí tu dominio declarado.</p>
        )}
      </section>

      {aiSlot}

      <details className="rounded-2xl bg-surface-card border border-subtle px-5 py-4" data-tour="progress-rewards">
        <summary className="font-semibold cursor-pointer">Recompensas y niveles (secundario)</summary>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-3 text-sm text-text-secondary">
          <span>Nivel {Math.floor((rewards?.xp || 0) / 100) + 1} · {(rewards?.coins || 0)} cristales</span>
          <span>Racha diaria: {rewards?.dailyStreak || 0} días</span>
          <span>Combo actual: {rewards?.currentCombo || 0}</span>
          <button type="button" onClick={onGoFlow} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-strong text-sm font-semibold hover:bg-surface-subtle cursor-pointer">Ver colección en Flow</button>
        </div>
        <p className="text-xs text-text-muted mt-2">Estados de valoración disponibles: {Object.values(MASTERY_LABELS).join(' · ')}.</p>
      </details>
    </div>
  );
}

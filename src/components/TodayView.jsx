import React, { useMemo, useState } from 'react';
import { Play, RefreshCw, BookOpen, Flame } from 'lucide-react';
import { recommendActivity } from '../domain/recommendation';

/** Hoy (fases 1 y 3): una actividad recomendada, su motivo, Empezar/Cambiar y próximos parciales. */
export function TodayView({ academic, exams = [], focusMinutes = 25, pomodoroRunning = false, pomodoroElapsed = 0, onStart, onOpenFlow, onRegisterSubject, onOpenExam }) {
  const rec = useMemo(() => recommendActivity({ academic, exams, focusMinutes }), [academic, exams, focusMinutes]);
  const signature = [rec.activity?.unitId, ...rec.alternatives.map((a) => a.unitId)].join('|');
  const [seenSig, setSeenSig] = useState(signature);
  const [offset, setOffset] = useState(0);
  if (signature !== seenSig) { setSeenSig(signature); setOffset(0); }
  const options = rec.activity ? [rec.activity, ...rec.alternatives] : [];
  const current = options[offset % Math.max(1, options.length)] || null;
  const examsSoon = [...exams].filter((e) => !e.archived && !e.completed && new Date(e.targetDate) > new Date())
    .sort((a, b) => new Date(a.targetDate) - new Date(b.targetDate)).slice(0, 3);
  const inSession = pomodoroRunning || pomodoroElapsed > 0;

  return (
    <div className="flex flex-col gap-6 enter">
      <section aria-labelledby="today-recommendation" data-tour="hoy-recommendation" className="rounded-2xl bg-surface-card border border-subtle px-5 py-7 sm:px-8 flex flex-col gap-4">
        <p className="text-sm font-medium text-text-secondary">¿Qué estudiar ahora?</p>
        {current ? (
          <>
            <h2 id="today-recommendation" className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary">
              {current.subject} · {current.label}
            </h2>
            <p className="text-text-secondary max-w-xl leading-relaxed">{current.reason}</p>
            {current.objective && <p className="text-sm text-text-muted max-w-xl">Objetivo: {current.objective}</p>}
            <div className="flex flex-wrap gap-2.5 mt-1">
              {inSession ? (
                <button type="button" data-tour="hoy-start" onClick={onOpenFlow} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-gradient-to-br from-flow-from to-flow-to text-[#1a0f02] hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
                  <Flame className="w-4 h-4" /> Volver a Flow
                </button>
              ) : (
                <button type="button" data-tour="hoy-start" onClick={() => onStart?.(current)} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-gradient-to-br from-flow-from to-flow-to text-[#1a0f02] hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
                  <Play className="w-4 h-4" fill="currentColor" /> Empezar a estudiar ({focusMinutes} min)
                </button>
              )}
              {options.length > 1 && !inSession && (
                <button type="button" data-tour="hoy-change" onClick={() => setOffset((o) => (o + 1) % options.length)} className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70" aria-label="Cambiar actividad recomendada">
                  <RefreshCw className="w-4 h-4" /> Cambiar actividad
                </button>
              )}
            </div>
            {options.length > 1 && <p className="text-xs text-text-muted">La actividad anterior queda pendiente en Materias.</p>}
          </>
        ) : (
          <>
            <h2 id="today-recommendation" className="text-2xl font-bold tracking-tight text-text-primary">
              {academic?.subjects?.length ? 'Todo al día por ahora' : 'Empieza con tu primera materia'}
            </h2>
            <p className="text-text-secondary max-w-xl leading-relaxed">
              {academic?.subjects?.length
                ? 'No quedan temas pendientes de valorar o repasar. Puedes repasar en Flow libre o añadir temas nuevos.'
                : 'Registra una materia y sus temas, o abre Flow libre para empezar ya.'}
            </p>
            <div className="flex flex-wrap gap-2.5 mt-1">
              {!academic?.subjects?.length && (
                <button type="button" data-tour="hoy-start" onClick={onRegisterSubject} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-gradient-to-br from-flow-from to-flow-to text-[#1a0f02] hover:brightness-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
                  <BookOpen className="w-4 h-4" /> Registrar una materia
                </button>
              )}
              <button type="button" data-tour="hoy-start" onClick={onOpenFlow} className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
                <Play className="w-4 h-4" /> Abrir Flow libre
              </button>
            </div>
          </>
        )}
      </section>

      {examsSoon.length > 0 && (
        <section aria-label="Próximos parciales" className="rounded-2xl bg-surface-card border border-subtle px-5 py-5">
          <h3 className="font-semibold mb-3">Próximos parciales</h3>
          <ul className="flex flex-col">
            {examsSoon.map((e) => (
              <li key={e.id} className="border-t border-subtle first:border-t-0">
                <button type="button" onClick={() => onOpenExam?.(e)} className="w-full flex items-center justify-between gap-3 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 rounded-lg">
                  <span><b>{e.subject}</b> · {e.title}</span>
                  <span className="text-sm text-text-muted shrink-0">{new Date(e.targetDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

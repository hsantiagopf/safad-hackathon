import React from 'react';
import { isExamFinalized } from '../types/exam';
import { useLiveTime } from '../utils/time';
import { unitProgress } from '../domain/scope';

const DAY_MS = 24 * 3600 * 1000;

function upcomingExams(exams, now) {
  return (exams || [])
    .filter((e) => !e.archived && !isExamFinalized(e, now))
    .sort((a, b) => new Date(a.targetDate).getTime() - new Date(b.targetDate).getTime());
}

/**
 * Sustituye las 4 métricas del antiguo banner por UNA frase contextual:
 * "Tienes 2 exámenes esta semana. Cálculo III es el más urgente."
 */
export function StatsBanner({ exams, onSelectExam }) {
  const now = useLiveTime(60000);
  if (!exams || exams.filter((e) => !e.archived).length === 0) return null;

  const upcoming = upcomingExams(exams, now);
  const nowMs = now.getTime();
  const thisWeek = upcoming.filter((e) => new Date(e.targetDate).getTime() - nowMs <= 7 * DAY_MS);
  const nearest = upcoming[0];

  const renderSubject = (exam) =>
    onSelectExam ? (
      <button
        type="button"
        onClick={() => onSelectExam(exam)}
        className="font-semibold text-text-primary underline decoration-border-strong decoration-1 underline-offset-4 hover:decoration-text-secondary transition-colors duration-150 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
      >
        {exam.subject}
      </button>
    ) : (
      <strong className="font-semibold text-text-primary">{exam.subject}</strong>
    );

  let sentence;
  if (!nearest) {
    sentence = <>No tienes exámenes pendientes. Buen momento para planificar el siguiente.</>;
  } else {
    const msLeft = new Date(nearest.targetDate).getTime() - nowMs;
    if (thisWeek.length > 0) {
      const plural = thisWeek.length === 1 ? 'examen' : 'exámenes';
      sentence = (
        <>
          Tienes <strong className="font-semibold text-text-primary">{thisWeek.length} {plural} esta semana</strong>.{' '}
          {msLeft <= DAY_MS ? (
            <>
              {renderSubject(nearest)} es en menos de 24 horas.
            </>
          ) : thisWeek.length === 1 ? (
            <>
              Es {renderSubject(nearest)}.
            </>
          ) : (
            <>
              {renderSubject(nearest)} es el más urgente.
            </>
          )}
        </>
      );
    } else {
      const days = Math.max(1, Math.round(msLeft / DAY_MS));
      sentence = (
        <>
          Esta semana está despejada. Tu próximo examen es {renderSubject(nearest)}, en {days} días.
        </>
      );
    }
  }

  return <p className="text-base text-text-secondary leading-relaxed enter">{sentence}</p>;
}

/**
 * Frase de cierre al final de la lista: avance de temas en los exámenes activos.
 */
export function ClosingLine({ exams }) {
  const now = useLiveTime(60000);
  const active = upcomingExams(exams, now);
  if (active.length === 0) return null;

  let total = 0;
  let done = 0;
  active.forEach((e) => {
    const p = unitProgress(e, now);
    total += p.total;
    done += p.done;
  });

  let text;
  if (total === 0) {
    text = <>Añade los temas de cada examen y verás aquí cuánto llevas.</>;
  } else {
    const ratio = done / total;
    const tail =
      ratio >= 1
        ? 'Todo cubierto. Ahora toca repasar lo difícil.'
        : ratio >= 0.7
        ? 'Vas muy bien. Repasa lo que más te cuesta.'
        : ratio >= 0.3
        ? 'Hoy toca uno más.'
        : 'Hoy es buen día para empezar uno.';
    text = (
      <>
        Llevas{' '}
        <strong className="font-semibold text-text-secondary tabular">
          {done} de {total} temas
        </strong>{' '}
        cubiertos en tus exámenes activos. {tail}
      </>
    );
  }

  return <p className="text-center text-sm text-text-muted leading-relaxed">{text}</p>;
}

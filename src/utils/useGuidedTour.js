import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { visibleTourSteps, tourIndexAfter } from '../domain/tour.js';

const keyFor = (identity) => `safad.tour.v1.${identity || 'guest'}`;
const readStatus = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeStatus = (key, value) => { try { localStorage.setItem(key, value); } catch { /* sin almacenamiento: el tour no bloquea la app */ } };

/**
 * Estado del tour guiado.
 * - Primera visita sin datos: se abre solo.
 * - Usuario con datos previos y sin marca: se marca como visto en silencio (no interrumpir).
 * - ?tour=1 lo fuerza; ?tour=skip lo desactiva y persiste.
 * - Omitir/Terminar persisten por invitado o por cuenta (sub de Cognito).
 */
export function useGuidedTour({ identity = 'guest', hasExistingData = false, hasAccountButton = false, hasExams = true, setView }) {
  const steps = useMemo(() => visibleTourSteps({ hasAccountButton, hasExams }), [hasAccountButton, hasExams]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const key = keyFor(identity);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const forced = params.get('tour');
    if (forced === 'skip') { writeStatus(key, 'skipped'); return; }
    if (forced === '1') { setIndex(0); setOpen(true); return; }
    if (readStatus(key)) return;
    if (hasExistingData) { writeStatus(key, 'done'); return; }
    const timer = setTimeout(() => { setIndex(0); setOpen(true); }, 700);
    return () => clearTimeout(timer);
    // Solo al montar (identidad/datos iniciales ya vienen resueltos de la persistencia)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = steps[Math.min(index, steps.length - 1)] || null;

  useEffect(() => {
    if (!open || !step?.view) return;
    setView?.(step.view);
    window.scrollTo({ top: 0 });
  }, [open, step, setView]);

  const go = useCallback((delta) => setIndex((i) => tourIndexAfter(steps, i, delta)), [steps]);
  const skip = useCallback(() => { writeStatus(key, 'skipped'); setOpen(false); }, [key]);
  const finish = useCallback(() => { writeStatus(key, 'done'); setOpen(false); }, [key]);
  const replay = useCallback(() => { setIndex(0); setOpen(true); }, []);
  const next = useCallback(() => {
    if (index >= steps.length - 1) finish();
    else go(1);
  }, [index, steps.length, finish, go]);

  return { open, steps, step, index, next, back: () => go(-1), skip, finish, replay, setOpen };
}

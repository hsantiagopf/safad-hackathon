import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

function findVisible(selector) {
  if (!selector) return null;
  const els = [...document.querySelectorAll(selector)];
  return els.find((el) => el.getClientRects().length && el.getBoundingClientRect().width > 0) || null;
}

/**
 * Overlay del tour: resalta el destino (con recorte oscuro), tarjeta breve y
 * controles Atrás/Siguiente/Omitir siempre visibles. En móvil, tarjeta abajo.
 * El resaltado no intercepta clics: la app sigue usable detrás de la tarjeta.
 */
export function GuidedTour({ open, step, steps, index, onNext, onBack, onSkip, onFinish }) {
  const [rect, setRect] = useState(null);
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const isLast = index >= steps.length - 1;
  const isFirst = index === 0;

  useLayoutEffect(() => {
    if (!open || !step) return undefined;
    let raf = 0;
    let tries = 0;
    const measure = () => {
      const el = findVisible(step.target);
      if (!el) {
        if (tries++ < 25) raf = requestAnimationFrame(measure);
        else setRect(null);
        return;
      }
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [open, step]);

  useEffect(() => {
    if (open) nextRef.current?.focus();
  }, [open, step]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') onSkip();
      else if (e.key === 'ArrowRight') onNext();
      else if (e.key === 'ArrowLeft' && !isFirst) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onSkip, onNext, onBack, isFirst]);

  if (!open || !step) return null;

  const pad = 8;
  const mobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const cardBelow = !mobile && rect ? rect.top + rect.height + 220 < window.innerHeight : true;
  const cardStyle = mobile || !rect
    ? { position: 'fixed', left: 12, right: 12, bottom: 12, zIndex: 91 }
    : {
        position: 'fixed', zIndex: 91, width: 360, maxWidth: 'calc(100vw - 24px)',
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
        ...(cardBelow ? { top: rect.top + rect.height + 16 } : { bottom: Math.max(12, window.innerHeight - rect.top + 16) }),
      };

  return (
    <>
      {rect && step.target && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed', zIndex: 90, pointerEvents: 'none',
            top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2,
            borderRadius: 14, boxShadow: '0 0 0 9999px rgba(4,6,12,0.72), 0 0 0 2px rgba(129,140,248,0.95)',
            transition: 'all 0.25s ease',
          }}
        />
      )}
      {!rect && (
        <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(4,6,12,0.72)', pointerEvents: 'none' }} />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Tour guiado de Safad"
        className="rounded-2xl border border-border-strong bg-surface-elevated text-text-primary shadow-elevated pop-in"
        style={cardStyle}
      >
        <div className="p-5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Tour guiado · Paso {index + 1} de {steps.length}
              </p>
              <h2 className="text-lg font-bold mt-1">{step.title}</h2>
            </div>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Omitir tour y no volver a mostrarlo"
              className="shrink-0 w-8 h-8 rounded-lg border border-subtle text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            >
              ×
            </button>
          </div>
          <p aria-live="polite" className="text-sm text-text-secondary leading-relaxed">{step.body}</p>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={onSkip}
              className="px-3 py-2 rounded-lg text-sm font-semibold text-text-secondary hover:text-text-primary border border-subtle hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            >
              Omitir tour
            </button>
            <span className="flex-1" />
            {!isFirst && (
              <button
                type="button"
                onClick={onBack}
                className="px-3.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                Atrás
              </button>
            )}
            {isLast ? (
              <button
                ref={nextRef}
                type="button"
                onClick={onFinish}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                Terminar
              </button>
            ) : (
              <button
                ref={nextRef}
                type="button"
                onClick={onNext}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                Siguiente
              </button>
            )}
          </div>
          <div className="flex gap-1.5" aria-hidden="true">
            {steps.map((s, i) => (
              <span key={s.id} className={`h-1.5 flex-1 rounded-full ${i <= index ? 'bg-indigo-400' : 'bg-surface-subtle'}`} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

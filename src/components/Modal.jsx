import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/** Ventana modal sencilla (Esc o clic fuera para cerrar). */
export function Modal({ title, icon: Icon, subtitle, onClose, children, testId }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm fade-enter"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-surface-card border border-border-strong shadow-elevated zen-enter">
        <div className="flex items-start gap-3 px-6 pt-6 pb-3">
          {Icon && <Icon className="w-5 h-5 mt-0.5 text-accent shrink-0" />}
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-text-primary leading-snug">{title}</h3>
            {subtitle && <p className="text-xs text-text-muted leading-relaxed mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            title="Cerrar (Esc)"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 pb-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

import React from 'react';

/**
 * Estado vacío reutilizable para listas (sin exámenes, sin resultados, sin archivados).
 */
export function EmptyState({ title, description, actionLabel, onAction, hint }) {
  return (
    <div className="rounded-2xl border border-dashed border-border-strong px-6 py-12 text-center enter">
      <h4 className="text-base font-semibold text-text-primary">{title}</h4>
      {description && (
        <p className="mt-1.5 text-sm text-text-secondary max-w-md mx-auto leading-relaxed">{description}</p>
      )}
      {hint && <p className="mt-2 text-sm text-text-muted">{hint}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

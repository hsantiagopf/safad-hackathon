import React from 'react';
import { RotateCcw, X, Download } from 'lucide-react';

/** Aviso con una acción. Va aparte del aviso normal para que otro mensaje no lo tape. */
export function ActionToast({ message, actionLabel, icon: Icon, onAction, onClose, testId }) {
  return (
    <div
      role="status"
      data-testid={testId}
      className="fixed z-[106] left-4 right-4 bottom-24 md:left-auto md:right-6 md:bottom-24 md:max-w-sm flex items-center gap-3 pl-4 pr-2 py-2.5 rounded-xl bg-surface-elevated border border-border-strong shadow-elevated text-sm text-text-primary enter"
    >
      <span className="flex-1 leading-snug">{message}</span>
      {actionLabel && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-accent hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          {Icon && <Icon className="w-4 h-4" />}
          {actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar aviso"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** «Deshacer» tras importar o borrar. */
export function UndoToast({ offer, onUndo, onClose }) {
  if (!offer) return null;
  return (
    <ActionToast
      testId="undo-toast"
      message={offer.message}
      actionLabel={offer.id ? 'Deshacer' : null}
      icon={RotateCcw}
      onAction={onUndo}
      onClose={onClose}
    />
  );
}

/** Recordatorio de respaldo (como mucho uno al día, nunca durante un bloque). */
export function BackupNudge({ message, onExport, onClose }) {
  if (!message) return null;
  return (
    <ActionToast
      testId="backup-nudge"
      message={message}
      actionLabel="Guardar copia"
      icon={Download}
      onAction={onExport}
      onClose={onClose}
    />
  );
}

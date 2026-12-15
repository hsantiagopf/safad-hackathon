import React from 'react';
import { AlertTriangle, PauseCircle } from 'lucide-react';

/** Riesgos que no son un fallo de guardado: modo básico y posible borrado por el navegador. */
export function RiskBanner({ degraded, eviction, onExport }) {
  if (!degraded && !eviction) return null;
  return (
    <div role="status" data-testid="risk-banner" className="w-full border-b border-urgency-warning/60 bg-surface-elevated">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center gap-3 text-sm text-text-primary">
        <AlertTriangle className="w-4 h-4 shrink-0 text-urgency-warning" />
        <p className="flex-1 min-w-[14rem] leading-snug">
          {degraded
            ? 'Safad está en modo básico porque el navegador no deja usar su base de datos: no hay historial completo ni puntos de restauración.'
            : 'Safari puede borrar tus datos si pasas días sin abrir Safad, y hace más de dos semanas que no guardas una copia.'}
        </p>
        <button type="button" onClick={onExport} className="font-semibold text-accent cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70">
          Guardar copia
        </button>
      </div>
    </div>
  );
}

const CHIPS = {
  paused: { id: 'backup-paused', text: 'Respaldo en disco en pausa · Reanudar', resume: true },
  missing: { id: 'backup-relink', text: 'No se encuentra el archivo de respaldo · Volver a vincular' },
  denied: { id: 'backup-relink', text: 'Sin permiso sobre el archivo de respaldo · Volver a vincular' },
};

/**
 * El respaldo en disco necesita al usuario: el permiso caduca entre sesiones (se reanuda con un clic) o el archivo
 * ya no está disponible (hay que volver a vincular).
 */
export function BackupChip({ problem, onResume, onRelink }) {
  const chip = CHIPS[problem];
  if (!chip) return null;
  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-3 flex justify-end">
      <button
        type="button"
        data-testid={chip.id}
        onClick={chip.resume ? onResume : onRelink}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border border-urgency-warning/60 text-text-primary hover:bg-surface-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
      >
        <PauseCircle className="w-4 h-4 text-urgency-warning" />
        {chip.text}
      </button>
    </div>
  );
}

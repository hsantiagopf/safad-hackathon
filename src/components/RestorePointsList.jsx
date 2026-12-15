import React, { useEffect, useState } from 'react';
import { downloadBlob } from '../storage/download';

const KIND_LABELS = {
  daily: 'Punto diario',
  'pre-import': 'Antes de importar o restaurar',
  'pre-delete-all': 'Antes de borrar todo',
  'pre-schema-upgrade': 'Antes de actualizar Safad',
  'pre-migration': 'Antes del cambio de sistema de guardado',
};

const when = (iso) => new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);

function detail(point) {
  if (!point.summary) return 'Copia original de tus datos';
  const { exams, sessions, totalBlocks } = point.summary;
  return [
    count(exams, 'examen', 'exámenes'),
    count(totalBlocks, 'bloque', 'bloques'),
    count(sessions, 'sesión', 'sesiones'),
    Math.max(1, Math.round(point.size / 1024)) + ' KB',
  ].join(' · ');
}

const button =
  'px-3 py-1.5 rounded-lg text-xs font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';

/** Lista de puntos de restauración locales. `onRestore(id)` aplica uno (y recarga la app). */
export function RestorePointsList({ backup, onRestore }) {
  const [points, setPoints] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    backup.listCheckpoints().then(
      (list) => alive && setPoints(list),
      (err) => alive && setError('No se pudieron leer los puntos: ' + err.message)
    );
    return () => {
      alive = false;
    };
  }, [backup]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const restore = (point) => {
    const question =
      '¿Restaurar «' + (KIND_LABELS[point.kind] || point.kind) + '» del ' + when(point.createdAt) +
      '?\n\nReemplaza tus datos actuales (antes se guarda otro punto para poder deshacer).';
    if (!window.confirm(question)) return;
    run(() => onRestore(point.id));
  };

  const download = (point) =>
    run(async () => {
      const file = await backup.checkpointFile(point.id);
      downloadBlob(file.blob, file.name);
    });

  return (
    <div className="flex flex-col gap-2.5">
      {error && <p className="text-sm text-urgency-critical">{error}</p>}
      {points === null && !error && <p className="text-sm text-text-muted">Cargando…</p>}
      {points?.length === 0 && (
        <p className="text-sm text-text-muted">Todavía no hay puntos. Se crea uno al día cuando tienes datos.</p>
      )}
      {points?.length > 0 && (
        <ul className="flex flex-col gap-2" data-testid="restore-points">
          {points.map((point) => (
            <li key={point.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-subtle px-4 py-3">
              <div className="flex-1 min-w-[12rem]">
                <p className="text-sm font-medium text-text-primary">{KIND_LABELS[point.kind] || point.kind}</p>
                <p className="text-xs text-text-muted tabular">{when(point.createdAt)}</p>
                <p className="text-xs text-text-muted tabular">{detail(point)}</p>
              </div>
              <button type="button" className={button} disabled={busy} onClick={() => download(point)}>
                Descargar
              </button>
              <button type="button" className={button} disabled={busy} onClick={() => restore(point)}>
                Restaurar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { downloadText } from '../storage/download';
import { readLegacyData, buildLegacyBackup, migrateFromLocalStorage } from '../storage/migration/fromLocalStorage';
import { createBackupService } from '../storage/backup/service';
import { createLinkedFile } from '../storage/backup/linkedFile';
import { jsonToImportable } from '../storage/backup/format';
import { describeSummary } from '../storage/backup/deliver';
import { RestorePointsList } from './RestorePointsList';

const primary =
  'px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-500 hover:brightness-110 text-white cursor-pointer disabled:opacity-50';
const secondary =
  'px-4 py-2.5 rounded-xl text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer disabled:opacity-50';

/**
 * Se muestra cuando los datos ya vivían en IndexedDB y la base no abre o está vacía. Mientras está en pantalla no
 * se escribe nada: cualquier cambio requiere una acción explícita del usuario.
 */
export function RecoveryScreen({ boot, storage, appVersion, reload = () => window.location.reload() }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hasPrevious] = useState(() => !readLegacyData(storage).isFresh);
  const canWrite = Boolean(boot.store);
  const [backup] = useState(() => (boot.store ? createBackupService({ store: boot.store, appVersion }) : null));
  const [hasPoints, setHasPoints] = useState(false);
  const [linkedFile] = useState(() => (backup ? createLinkedFile({ store: boot.store, service: backup }) : null));
  const [linkedName, setLinkedName] = useState('');

  useEffect(() => {
    backup?.listCheckpoints().then(
      (list) => setHasPoints(list.length > 0),
      () => {}
    );
    // Si la referencia al archivo vinculado sobrevivió, se puede recuperar desde él
    linkedFile?.load().then(
      (state) => setLinkedName(state.linked ? state.name : ''),
      () => {}
    );
  }, [backup, linkedFile]);

  const restoreFrom = async (file) => {
    const importable = (await backup.isBackupFile(file))
      ? await backup.read(file)
      : jsonToImportable(JSON.parse(await file.text()));
    if (!window.confirm('¿Restaurar este respaldo?\n\nContiene ' + describeSummary(importable.summary) + '.')) {
      throw new Error('Importación cancelada.');
    }
    await backup.apply(importable);
  };

  const importFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    run(() => restoreFrom(file));
  };

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      reload();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const download = () => {
    const stamp = new Date().toISOString().split('T')[0];
    downloadText(JSON.stringify(buildLegacyBackup(storage), null, 2), 'safad_recuperacion_' + stamp + '.json');
  };

  const restore = () => {
    if (!window.confirm('¿Restaurar los datos de antes del cambio de sistema de guardado? No incluyen lo que hiciste después.')) return;
    run(() => migrateFromLocalStorage({ store: boot.store, storage }));
  };

  const startEmpty = () => {
    if (!window.confirm('¿Empezar sin datos? Podrás importar un backup después.')) return;
    run(() =>
      boot.store.importSnapshot({}, { meta: { schema: 1, migration: { from: 'reset', at: new Date().toISOString() } } })
    );
  };

  return (
    <main data-testid="recovery-screen" className="min-h-screen bg-surface-base text-text-primary flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-surface-card border border-border-strong rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 text-urgency-warning shrink-0" />
          <h1 className="text-lg font-semibold">No se pudieron abrir tus datos</h1>
        </div>
        <p className="text-sm text-text-secondary leading-relaxed">
          {boot.reason === 'empty'
            ? 'La base de datos de Safad está vacía, aunque antes tenía tus datos: puede que el navegador la haya borrado. No se ha escrito nada.'
            : 'El navegador no deja abrir la base de datos ahora mismo. No se ha borrado ni escrito nada. Cierra otras pestañas de Safad y reintenta.'}
        </p>
        {hasPrevious && (
          <p className="text-sm text-text-secondary leading-relaxed">
            Queda una copia de antes del cambio de sistema de guardado. <strong>No incluye lo que hiciste después.</strong>
            {' '}Si tienes un backup más reciente, empieza sin datos e impórtalo.
          </p>
        )}
        {error && <p className="text-sm text-urgency-critical">{error}</p>}
        <div className="flex flex-col gap-2.5">
          <button type="button" className={primary} disabled={busy} onClick={reload}>
            Reintentar
          </button>
          {hasPrevious && (
            <button type="button" className={secondary} disabled={busy} onClick={download}>
              Descargar la copia anterior (.json)
            </button>
          )}
          {canWrite && hasPrevious && (
            <button type="button" className={secondary} disabled={busy} onClick={restore}>
              Restaurar la copia anterior
            </button>
          )}
          {linkedName && (
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={() => run(async () => restoreFrom(await linkedFile.openLinked()))}
            >
              Restaurar desde el archivo vinculado ({linkedName})
            </button>
          )}
          {canWrite && (
            <label className={secondary + ' text-center focus-within:ring-2 focus-within:ring-indigo-400/70'}>
              Importar un respaldo (.safad.gz o .json)
              <input
                type="file"
                accept=".json,.gz,.ndjson,application/json,application/gzip"
                className="sr-only"
                disabled={busy}
                onChange={importFile}
              />
            </label>
          )}
          {canWrite && (
            <button type="button" className={secondary} disabled={busy} onClick={startEmpty}>
              Empezar sin datos
            </button>
          )}
        </div>
        {canWrite && hasPoints && (
          <section className="flex flex-col gap-2.5 pt-3 border-t border-subtle">
            <h2 className="text-sm font-semibold">Puntos de restauración</h2>
            <RestorePointsList
              backup={backup}
              onRestore={async (id) => {
                await backup.restoreCheckpoint(id);
                reload();
              }}
            />
          </section>
        )}
      </div>
    </main>
  );
}

import React, { useState } from 'react';
import { HardDrive, Download, History } from 'lucide-react';
import { Modal } from './Modal';
import { inspectHandle, needsConfirmation } from '../storage/backup/linkedFile';
import { describeSummary } from '../storage/backup/deliver';
import { rememberUndo } from '../storage/app/undoOffer';

const primary =
  'px-3.5 py-2 rounded-lg text-sm font-semibold bg-indigo-500 hover:brightness-110 text-white cursor-pointer disabled:opacity-50';
const secondary =
  'px-3.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle cursor-pointer disabled:opacity-50';
const danger =
  'px-3.5 py-2 rounded-lg text-sm font-semibold bg-urgency-critical hover:brightness-110 text-white cursor-pointer disabled:opacity-50';

export const HEALTH_DOT = {
  green: 'bg-urgency-relaxed',
  amber: 'bg-urgency-warning',
  red: 'bg-urgency-critical',
  neutral: 'bg-border-strong',
};

const when = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : 'nunca');
const size = (bytes) =>
  bytes > 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : bytes > 1e6 ? (bytes / 1e6).toFixed(1) + ' MB' : Math.ceil(bytes / 1e3) + ' KB';

function Section({ title, children }) {
  return (
    <section className="flex flex-col gap-2.5 pt-4 mt-1 border-t border-subtle">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-text-muted">{title}</h4>
      {children}
    </section>
  );
}

/** Por qué hace falta confirmar antes de usar el archivo elegido. */
function Conflict({ pending, busy, onChoose }) {
  const { inspection, local, handle, otherOrigin } = pending;
  return (
    <div className="flex flex-col gap-3" data-testid="link-conflict">
      <p className="text-sm text-text-primary font-medium">«{handle.name}» ya tiene contenido</p>
      {inspection.state === 'safad' && (
        <>
          <p className="text-sm text-text-secondary">En el archivo: {describeSummary(inspection.summary)}.</p>
          <p className="text-sm text-text-secondary">Aquí: {describeSummary({ ...local, exportedAt: null })}.</p>
          {otherOrigin && (
            <p className="text-sm text-text-secondary">Lo guardó otro navegador u otra dirección de Safad.</p>
          )}
        </>
      )}
      {inspection.state === 'foreign' && <p className="text-sm text-text-secondary">No es un respaldo de Safad.</p>}
      {inspection.state === 'unreadable' && (
        <p className="text-sm text-text-secondary">No se puede leer como respaldo: {inspection.error}</p>
      )}
      <div className="flex flex-wrap gap-2.5">
        {inspection.state === 'safad' && (
          <button type="button" className={primary} disabled={busy} onClick={() => onChoose('restore')}>
            Restaurar desde este archivo y vincular
          </button>
        )}
        <button type="button" className={danger} disabled={busy} onClick={() => onChoose('overwrite')}>
          Sobrescribir archivo
        </button>
        <button type="button" className={secondary} disabled={busy} onClick={() => onChoose('cancel')}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Estado del respaldo, archivo vinculado y almacenamiento del navegador. */
export function BackupPanel({ persistence, state, health, onClose, onExport, onOpenRestorePoints, showToast }) {
  const { backup, linkedFile, monitor } = persistence;
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const link = state.link;
  const status = state.status;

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

  const finishLink = async (handle) => {
    await linkedFile.link(handle);
    await linkedFile.askToWrite(handle);
    const result = await linkedFile.write({ force: true });
    await monitor.refresh();
    showToast(
      result.status === 'written'
        ? 'Archivo vinculado: tu respaldo se guardará solo'
        : 'Archivo vinculado, pero aún no se pudo escribir'
    );
  };

  const startLink = (kind) =>
    run(async () => {
      const handle = kind === 'existing' ? await linkedFile.pickExisting() : await linkedFile.pickNew();
      if (!handle) return;
      const inspection = await inspectHandle(handle, backup);
      const originId = await backup.originId();
      const local = await backup.summarize();
      if (needsConfirmation(inspection, local, originId)) {
        const other = inspection.summary?.originId;
        setPending({ handle, inspection, local, otherOrigin: Boolean(other) && other !== originId });
        return;
      }
      await finishLink(handle);
    });

  const choose = (choice) => {
    const { handle, inspection } = pending;
    if (choice === 'cancel') {
      setPending(null);
      return;
    }
    run(async () => {
      if (choice === 'overwrite') {
        await finishLink(handle);
        setPending(null);
        return;
      }
      await linkedFile.askToWrite(handle); // mientras dura el gesto del usuario
      const undoId = await persistence.replaceEverything(async () => {
        const id = await backup.apply(inspection.importable);
        await linkedFile.link(handle);
        await linkedFile.write({ force: true });
        return id;
      });
      // Chrome olvida este permiso al recargar: decirlo, en vez de que parezca que algo falló
      rememberUndo({
        id: undoId,
        message: 'Restaurado y vinculado. Si el respaldo queda en pausa, pulsa «Reanudar».',
      });
      window.location.reload();
    });
  };

  const linkButtons = (
    <>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className={primary} disabled={busy} onClick={() => startLink('existing')}>
          Elegir un respaldo que ya tengo
        </button>
        <button type="button" className={secondary} disabled={busy} onClick={() => startLink('new')}>
          Crear un archivo nuevo
        </button>
      </div>
      <p className="text-xs text-text-muted leading-relaxed">
        Al crear uno nuevo usa un nombre que no exista: si eliges un archivo existente, el navegador lo vacía.
      </p>
    </>
  );

  return (
    <Modal title="Respaldo en disco" icon={HardDrive} onClose={onClose} testId="backup-panel">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className={'w-2.5 h-2.5 rounded-full shrink-0 ' + HEALTH_DOT[health.level]} data-level={health.level} />
          <p className="text-sm text-text-primary" data-testid="backup-health">{health.label}</p>
        </div>
        <p className="text-xs text-text-muted tabular">
          Último respaldo: {when(status.lastBackupAt)}
          {status.lastFileWriteAt ? ' · Archivo: ' + when(status.lastFileWriteAt) : ''}
        </p>
        {error && <p className="text-sm text-urgency-critical">{error}</p>}
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={secondary} disabled={busy} onClick={onExport}>
            <Download className="inline w-4 h-4 mr-1.5 align-[-2px]" />
            Exportar ahora
          </button>
          <button type="button" className={secondary} disabled={busy} onClick={onOpenRestorePoints}>
            <History className="inline w-4 h-4 mr-1.5 align-[-2px]" />
            Puntos de restauración
          </button>
        </div>

        <Section title="Archivo vinculado">
          {!link.supported && (
            <p className="text-sm text-text-secondary leading-relaxed">
              Este navegador no permite vincular un archivo (usa Chrome o Edge de escritorio). Exporta una copia de vez
              en cuando.
            </p>
          )}
          {link.supported && pending && <Conflict pending={pending} busy={busy} onChoose={choose} />}
          {link.supported && !pending && !link.linked && (
            <>
              <p className="text-sm text-text-secondary leading-relaxed">
                Safad guardará solo una copia en un archivo de tu equipo cada vez que haya cambios.
              </p>
              {linkButtons}
            </>
          )}
          {link.supported && !pending && link.linked && (
            <>
              <p className="text-sm text-text-primary break-all">{link.name}</p>
              <div className="flex flex-wrap gap-2.5">
                {link.problem === 'paused' ? (
                  <button type="button" className={primary} disabled={busy} onClick={() => run(async () => {
                    await linkedFile.resume();
                    await monitor.refresh();
                  })}>
                    Reanudar
                  </button>
                ) : (
                  <button type="button" className={secondary} disabled={busy} onClick={() => run(() => monitor.writeNow())}>
                    Guardar ahora
                  </button>
                )}
                <button type="button" className={secondary} disabled={busy} onClick={() => run(async () => {
                  await linkedFile.unlink();
                  await monitor.refresh();
                })}>
                  Desvincular
                </button>
              </div>
              {['missing', 'denied', 'conflict', 'empty'].includes(link.problem) && (
                <>
                  <p className="text-sm text-text-secondary">Vuelve a vincular para decidir qué hacer:</p>
                  {linkButtons}
                </>
              )}
            </>
          )}
        </Section>

        <Section title="Almacenamiento del navegador">
          <p className="text-sm text-text-secondary leading-relaxed">
            {state.persisted === true && 'Protegido: el navegador no borrará estos datos por falta de espacio.'}
            {state.persisted === false &&
              'Sin protección: el navegador podría borrar estos datos si falta espacio. Mantén un respaldo.'}
            {state.persisted === null && 'El navegador no informa sobre la protección de los datos.'}
          </p>
          {state.quota > 0 && (
            <p className="text-xs text-text-muted tabular">
              {size(state.usage || 0)} usados de {size(state.quota)}
            </p>
          )}
        </Section>
      </div>
    </Modal>
  );
}

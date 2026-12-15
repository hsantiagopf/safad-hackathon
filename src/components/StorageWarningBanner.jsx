import React from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Aviso PERSISTENTE de riesgo real para los datos. Se queda mientras siga siendo cierto.
 *  - sections: partes que no se guardan porque se cargaron dañadas y no hubo espacio para copiarlas.
 *  - status: { writeFailing, outdated, legacyTabWriting }
 */
export function StorageWarningBanner({ sections = [], status = {}, onExport, onReload = () => window.location.reload() }) {
  const messages = [];
  const action = (label, onClick) => (
    <button
      type="button"
      onClick={onClick}
      className="self-start font-semibold text-accent cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
    >
      {label}
    </button>
  );
  if (sections.length) {
    messages.push(
      <p key="blocked">
        Los cambios en <strong>{sections.join(', ')}</strong> no se están guardando: había datos dañados y no hubo
        espacio para copiarlos. El original sigue intacto, así que <strong>no borres los datos del sitio</strong>.
        Libera espacio y recarga la página, o importa un backup.
      </p>
    );
  }
  if (status.writeFailing) {
    messages.push(
      <p key="failing">
        Algunos cambios <strong>no se están guardando</strong>. Exporta un backup desde el menú antes de cerrar.
      </p>
    );
  }
  if (status.outdated) {
    messages.push(
      <p key="outdated">
        Safad se actualizó en otra pestaña. <strong>Recarga la página</strong> para seguir guardando.
      </p>
    );
  }
  if (status.legacyTabWriting) {
    messages.push(
      <p key="legacy">
        Otra pestaña tiene una versión anterior de Safad: lo que cambies allí no aparecerá aquí.{' '}
        <strong>Ciérrala o recárgala.</strong>
      </p>
    );
  }
  if (!messages.length) return null;
  return (
    <div role="alert" data-testid="storage-warning" className="sticky top-16 z-30 w-full border-b border-urgency-warning bg-surface-elevated">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-start gap-3 text-sm text-text-primary">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-urgency-warning" />
        <div className="flex flex-col gap-1.5 leading-snug">
          {messages}
          {onExport && (sections.length > 0 || status.writeFailing) && action('Exportar ahora', onExport)}
          {status.outdated && action('Recargar', onReload)}
        </div>
      </div>
    </div>
  );
}

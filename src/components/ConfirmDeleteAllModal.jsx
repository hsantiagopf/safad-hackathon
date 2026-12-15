import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, Trash2, X, Download } from 'lucide-react';
import {cloud} from '../cloudSync';

/**
 * Confirmación para eliminar todos los datos (v3). Ciclo de cierre, Escape y
 * confirmación: lógica de v2.12.7.
 */
export function ConfirmDeleteAllModal({
  isOpen,
  onClose,
  onConfirm,
  totalExams = 0,
  onExportBackup,
  exportLabel = 'Descargar backup (.json)',
}) {
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setIsClosing(false);
    }
  }, [isOpen]);

  // Limpiar temporizador únicamente al desmontar el componente
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 200);
  };

  const handleConfirm = () => {
    if (onConfirm) {
      onConfirm();
    }
    handleClose();
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !isClosing) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isClosing]);

  if (!isOpen && !isClosing) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      className={`fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm transition-opacity duration-200 ${
        isClosing ? 'opacity-0' : 'opacity-100 fade-enter'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className={`relative w-full max-w-md rounded-2xl bg-surface-card border border-urgency-critical/30 shadow-elevated transition-[opacity,transform] duration-200 ${
          isClosing ? 'opacity-0 scale-[0.98]' : 'zen-enter'
        }`}
      >
        <button
          type="button"
          onClick={handleClose}
          title="Cerrar (Esc)"
          aria-label="Cerrar modal"
          className="absolute top-4 right-4 w-9 h-9 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="px-6 pt-7 pb-6 flex flex-col gap-5">
          <span className="w-11 h-11 rounded-xl flex items-center justify-center bg-urgency-critical/10 text-urgency-critical">
            <Trash2 className="w-5 h-5" />
          </span>
          <div className="flex flex-col gap-2 pr-8">
            <h3 id="confirm-delete-title" className="text-lg font-semibold text-text-primary leading-snug">
              ¿Eliminar todos los datos?
            </h3>
            <p className="text-sm text-text-secondary leading-relaxed">
              Se borrarán de forma <strong className="font-semibold text-text-primary">irreversible</strong> todos tus exámenes
              {totalExams > 0 ? (
                <span className="tabular">
                  {' '}
                  ({totalExams} {totalExams === 1 ? 'examen' : 'exámenes'})
                </span>
              ) : null}
              , con sus temarios y simulaciones de nota, y tu progreso de Pomodoro.
              {cloud.user && <strong className="block mt-2 text-rose-300">El borrado se sincronizará con AWS y los demás dispositivos de esta cuenta.</strong>}
            </p>
          </div>

          <div className="flex items-start gap-3 rounded-xl bg-surface-subtle px-4 py-3.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 text-urgency-warning shrink-0" />
            <div className="flex flex-col gap-2 text-sm">
              <span className="text-text-primary font-medium">¿Quieres guardar una copia antes?</span>
              <span className="text-text-muted text-xs leading-relaxed">Podrás restaurarla después desde el menú.</span>
              {onExportBackup && (
                <button
                  type="button"
                  onClick={() => {
                    onExportBackup();
                  }}
                  className="self-start inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-indigo-300 transition-colors duration-150 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                >
                  <Download className="w-4 h-4" />
                  {exportLabel}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 px-6 py-4 border-t border-subtle">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-urgency-critical hover:brightness-110 text-white transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
          >
            <Trash2 className="w-4 h-4" />
            Eliminar todos los datos
          </button>
        </div>
      </div>
    </div>
  );
}

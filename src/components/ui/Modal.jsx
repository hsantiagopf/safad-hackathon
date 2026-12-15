import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

const SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
};

/**
 * Contenedor de modal v3: fondo oscurecido (único blur permitido junto al Navbar),
 * tarjeta con un solo borde y entrada fade + escala.
 */
export function Modal({ isOpen, onClose, labelledBy, size = 'lg', closeOnEscape = true, closeOnBackdrop = true, className = '', children }) {
  useEffect(() => {
    if (!isOpen || !closeOnEscape) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleBackdrop = (e) => {
    if (closeOnBackdrop && e.target === e.currentTarget) onClose?.();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-[80] overflow-y-auto bg-black/70 backdrop-blur-sm fade-enter"
      onMouseDown={handleBackdrop}
    >
      <div className="min-h-full flex items-start sm:items-center justify-center p-3 sm:p-6" onMouseDown={handleBackdrop}>
        <div
          className={`relative w-full ${SIZES[size] || SIZES.lg} my-4 rounded-2xl bg-surface-card border border-border-strong shadow-elevated zen-enter ${className}`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

import React from 'react';
import { CheckCircle2 } from 'lucide-react';

/**
 * Aviso flotante breve. En móvil aparece arriba, bajo el Navbar, para no tapar la barra inferior ni el Pomodoro flotante.
 */
export function Toast({ message }) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-[105] left-4 right-4 top-[76px] md:top-auto md:left-auto md:right-6 md:bottom-6 md:max-w-sm flex items-start gap-3 px-4 py-3 rounded-xl bg-surface-elevated border border-border-strong shadow-elevated text-sm text-text-primary enter"
    >
      <CheckCircle2 className="w-4 h-4 mt-0.5 text-urgency-relaxed shrink-0" />
      <span className="leading-snug">{message}</span>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  isTransitionAlertEnabled,
  setTransitionAlertEnabled,
  subscribeTransitionAlert,
  playZenBowlTransitionChime,
} from '../utils/audio';

export function PomodoroAlertToggle({ isZenMode = false }) {
  const [isEnabled, setIsEnabled] = useState(() => isTransitionAlertEnabled());

  useEffect(() => {
    setIsEnabled(isTransitionAlertEnabled());
    const unsubscribe = subscribeTransitionAlert((enabled) => {
      setIsEnabled(enabled);
    });
    return () => unsubscribe();
  }, []);

  const handleToggle = () => {
    const next = !isEnabled;
    setTransitionAlertEnabled(next);
    if (next) {
      // Reproducir una muestra muy suave (volumen bajo calibrado) de vista previa
      playZenBowlTransitionChime(0.08);
      // Disparar destello visual perimetral de prueba
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pomodoro:transition-alert', {
            detail: { preview: true, phase: 'overtime' },
          })
        );
      }
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={
        isEnabled
          ? 'Mini-alerta de fin de bloque: Activada (Cuenco Zen suave y pulso visual perimetral a 00:00). Clic para silenciar.'
          : 'Mini-alerta de fin de bloque: Silenciada. Clic para activar.'
      }
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base active:scale-[0.98] ${
        isEnabled
          ? 'bg-amber-500/15 hover:bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm ring-1 ring-amber-500/20'
          : 'bg-surface-card hover:bg-surface-subtle text-slate-300 hover:text-white border-subtle'
      }`}
      aria-label="Conmutador de mini-alerta de fin de bloque de estudio"
      aria-pressed={isEnabled}
    >
      {isEnabled ? (
        <>
          <Bell className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">Alerta Zen</span>
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
        </>
      ) : (
        <>
          <BellOff className="w-3.5 h-3.5 text-text-secondary" />
          <span className="hidden sm:inline">Alerta Off</span>
        </>
      )}
    </button>
  );
}

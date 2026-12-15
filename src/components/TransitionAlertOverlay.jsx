import React, { useState, useEffect, useRef } from 'react';

/**
 * Superposición perimetral visual ultra-discreta y armónica para transiciones de Pomodoro y Modo Zen.
 * No intercepta clics ni eventos de ratón (pointer-events: none).
 * Diseñada con desvanecimiento suave y armónico (curva de respiración orgánica de 2.2s),
 * sincronizada con la campana zen de 528 Hz sin cortes abruptos.
 */
export function TransitionAlertOverlay() {
  const [activeAlert, setActiveAlert] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const handleAlert = (event) => {
      const alertPhase = event?.detail?.phase || 'overtime';
      // Asignar un timestamp único como id para reiniciar la animación limpiamente si se vuelve a disparar
      setActiveAlert({
        id: Date.now(),
        phase: alertPhase,
      });

      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      // Tiempo de seguridad que garantiza el desmontaje limpio tras finalizar la disolución suave
      timerRef.current = setTimeout(() => {
        setActiveAlert(null);
      }, 2400);
    };

    window.addEventListener('pomodoro:transition-alert', handleAlert);
    return () => {
      window.removeEventListener('pomodoro:transition-alert', handleAlert);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!activeAlert) return null;

  const isBreak = activeAlert.phase === 'break';

  return (
    <div
      key={activeAlert.id}
      aria-hidden="true"
      onAnimationEnd={() => setActiveAlert(null)}
      className="pointer-events-none fixed inset-0 z-[9999] animate-zen-alert"
      style={{
        boxShadow: isBreak
          ? 'inset 0 0 120px 30px rgba(16, 185, 129, 0.35), inset 0 0 50px 15px rgba(20, 184, 166, 0.25)'
          : 'inset 0 0 120px 30px rgba(245, 158, 11, 0.35), inset 0 0 50px 15px rgba(99, 102, 241, 0.30)',
      }}
    />
  );
}

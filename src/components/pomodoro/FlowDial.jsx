import React, { useId } from 'react';

const RADIUS = 132;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Anillo del temporizador v3.1: arco continuo con el gradiente de la fase y halo que respira.
 * Los colores llegan por las variables --phase* del contenedor .flow.
 */
export function FlowDial({ progress = 0, className = '', children }) {
  const gradientId = 'flow-dial-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clamped = Math.min(1, Math.max(0, progress));

  return (
    <div className={`relative aspect-square max-w-full ${className}`}>
      <div
        aria-hidden="true"
        className="absolute inset-[10%] rounded-full pointer-events-none halo-breath"
        style={{
          background: 'radial-gradient(circle, color-mix(in srgb, var(--phase) 32%, transparent), transparent 70%)',
          filter: 'blur(26px)',
          transition: 'background 0.8s',
        }}
      />
      <svg viewBox="0 0 300 300" className="relative w-full h-full -rotate-90 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--phase-from)', transition: 'stop-color 0.8s ease' }} />
            <stop offset="1" style={{ stopColor: 'var(--phase-2)', transition: 'stop-color 0.8s ease' }} />
          </linearGradient>
        </defs>
        <circle cx="150" cy="150" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
        <circle
          cx="150"
          cy="150"
          r={RADIUS}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - clamped)}
          style={{
            transition: 'stroke-dashoffset 1s linear',
            filter: 'drop-shadow(0 0 8px color-mix(in srgb, var(--phase) 80%, transparent))',
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-[12%]">{children}</div>
    </div>
  );
}

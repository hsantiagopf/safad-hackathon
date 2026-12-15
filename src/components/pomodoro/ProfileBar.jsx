import React from 'react';
import { Settings2 } from 'lucide-react';
import { SCIENTIFIC_TIMER_PROFILES } from '../../utils/pomodoro';
import { getProfileContent } from './profileContent';

/**
 * Chips de perfiles científicos (frase al pasar el ratón o con foco)
 * y botón a la hoja con todos los perfiles y ajustes.
 */
export function ProfileChips({ ctx, onOpenSettings, onSelect }) {
  const { pomodoro } = ctx;
  const { config, customProfiles } = pomodoro;
  const scientific = SCIENTIFIC_TIMER_PROFILES.filter((p) => p.id !== 'custom');
  const profiles = [...scientific, ...customProfiles];

  return (
    <div
      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:overflow-visible lg:flex-wrap lg:justify-end py-1 -my-1"
      role="group"
      aria-label="Perfiles con base científica"
    >
      {profiles.map((p) => {
        const content = getProfileContent(p);
        const active = config.profileId === p.id;
        const tipId = `flow-tip-${p.id}`;
        return (
          <span key={p.id} className="flow-tip-host shrink-0">
            <button
              type="button"
              onClick={() => onSelect(p)}
              aria-pressed={active}
              aria-describedby={tipId}
              className={`flow-chip ${active ? 'is-on' : ''}`}
            >
              {content.chip}
              <b className="flow-num text-[11px]" style={{ color: active ? 'var(--flow-indigo-soft)' : 'var(--flow-fg-3)' }}>
                {p.focusMinutes}/{p.shortBreakMinutes}
              </b>
            </button>
            <span id={tipId} role="tooltip" className="flow-tip hidden lg:block">
              <strong className="block mb-0.5" style={{ color: 'var(--flow-fg)' }}>
                {p.name}
              </strong>
              {content.tip}
            </span>
          </span>
        );
      })}
      <button
        type="button"
        onClick={onOpenSettings}
        className="flow-chip shrink-0"
        title="Ver todos los perfiles, su ciencia y los ajustes del temporizador"
      >
        <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
        Perfiles y ajustes
      </button>
    </div>
  );
}

/** Línea «por qué funciona» del perfil activo, con su tipo de evidencia */
export function ProfileWhyLine({ ctx, onOpenSettings }) {
  const { activeProfileObj } = ctx;
  const content = getProfileContent(activeProfileObj);
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px]" style={{ color: 'var(--flow-fg-3)' }}>
      <span className="min-w-0">
        <strong className="font-bold" style={{ color: 'var(--flow-fg-2)' }}>
          {activeProfileObj.name}:
        </strong>{' '}
        {content.why}
      </span>
      <span className={`flow-ev ${content.evidenceKind.className}`} title={content.evidenceKind.help}>
        {content.evidenceKind.label}
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="font-bold cursor-pointer rounded-sm hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
        style={{ color: 'var(--flow-indigo-soft)' }}
      >
        Ver la ciencia →
      </button>
    </p>
  );
}

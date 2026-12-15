import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, Flame, Zap, Brain, BookOpen, Rocket, Sliders, FlaskConical, Check } from 'lucide-react';
import { ANTI_CHEAT_LIMITS, clampFocusMinutes } from '../../utils/pomodoro';
import { getPhaseCssVars } from '../ui/tokens';
import { EVIDENCE_KINDS, getProfileContent } from './profileContent';
import { Toggle } from './Toggle';
import { SpotifySettings } from '../spotify/SpotifySettings';
import { useSpotifyState } from '../../integrations/spotify/useSpotifyState';

const PROFILE_ICONS = { Flame, Zap, Brain, BookOpen, Rocket, Sliders };

const inputStyle = { background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)', color: 'var(--flow-fg)' };
const numberInput =
  'w-20 h-9 px-2.5 rounded-lg text-sm text-center flow-num border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]';

/** Tarjeta completa de un perfil: tiempos, multiplicador, evidencia y la ciencia del legacy */
function ProfileCard({ prof, isSelected, onSelect, onDelete }) {
  const Icon = PROFILE_ICONS[prof.icon] || Brain;
  const content = getProfileContent(prof);
  const ev = content.evidenceKind;
  return (
    <li
      className="flow-panel-subtle p-3.5 flex flex-col gap-2.5"
      style={
        isSelected
          ? {
              borderColor: 'rgba(99,102,241,0.65)',
              background: 'linear-gradient(160deg, rgba(99,102,241,0.14), transparent 70%), var(--flow-subtle)',
              boxShadow: '0 10px 28px -14px rgba(99,102,241,0.7)',
            }
          : undefined
      }
    >
      <div className="flex items-start gap-3">
        <span
          className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center"
          style={{ background: isSelected ? 'rgba(99,102,241,0.25)' : 'var(--flow-sunken)', color: isSelected ? '#fff' : 'var(--flow-fg-3)' }}
          aria-hidden="true"
        >
          <Icon className="w-4 h-4" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="text-[15px] font-extrabold">{prof.name}</h4>
            {prof.xpBonusMultiplier && <span className="flow-badge flow-badge-xp">{prof.xpBonusMultiplier}x XP</span>}
          </div>
          <p className="flow-num text-xs mt-0.5" style={{ color: 'var(--flow-indigo-soft)' }}>
            {prof.focusMinutes}m enfoque · {prof.shortBreakMinutes}m pausa · {prof.longBreakMinutes}m larga ({prof.sessionsBeforeLongBreak})
          </p>
        </div>
        {prof.isUserCustom && (
          <button
            type="button"
            onClick={() => onDelete(prof.id)}
            aria-label={`Eliminar perfil ${prof.name}`}
            title="Eliminar perfil personalizado"
            className="p-1.5 rounded-md cursor-pointer hover:text-rose-400 focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
            style={{ color: 'var(--flow-fg-3)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* La etiqueta de evidencia sustituye a los sellos del legacy ("Top 10 %", "Neurociencia Huberman"), que exageraban */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`flow-ev ${ev.className}`} title={ev.help}>
          {ev.label}
        </span>
      </div>

      {prof.bestFor && (
        <p className="text-[13px] leading-relaxed" style={{ color: 'var(--flow-fg-2)' }}>
          <strong style={{ color: 'var(--flow-fg)' }}>Ideal para:</strong> {prof.bestFor}
        </p>
      )}

      {prof.scienceSummary && (
        <details className="text-[13px] group">
          <summary className="cursor-pointer list-none font-bold text-xs inline-flex items-center gap-1" style={{ color: 'var(--flow-indigo-soft)' }}>
            <span className="transition-transform duration-150 group-open:rotate-90">▸</span> Ver la ciencia
          </summary>
          <div className="mt-2 flex flex-col gap-1.5">
            <p className="leading-relaxed" style={{ color: 'var(--flow-fg-2)' }}>
              {prof.scienceSummary}
            </p>
            {prof.scientist && (
              <p className="text-xs italic" style={{ color: 'var(--flow-fg-3)' }}>
                {prof.scientist}
              </p>
            )}
            <p className="text-xs pl-2 border-l-2" style={{ color: 'var(--flow-fg-3)', borderColor: 'var(--flow-line-strong)' }}>
              {content.evidenceNote}
            </p>
          </div>
        </details>
      )}

      <button
        type="button"
        onClick={() => onSelect(prof)}
        disabled={isSelected}
        aria-pressed={isSelected}
        className={`flow-btn self-start px-3.5 py-1.5 text-xs ${isSelected ? 'flow-btn-ghost is-on' : 'flow-btn-ghost'}`}
        style={isSelected ? { opacity: 1, filter: 'none', cursor: 'default' } : undefined}
      >
        {isSelected ? (
          <>
            <Check className="w-3.5 h-3.5" /> Perfil activo
          </>
        ) : (
          'Usar este perfil'
        )}
      </button>
    </li>
  );
}

/**
 * Hoja lateral (escritorio) / inferior (móvil) con los perfiles con base científica
 * (tarjetas completas con su tipo de evidencia) y la personalización del temporizador.
 * Toda la lógica (updateConfig, selectProfile, saveCustomProfile…) es la del hook.
 */
export function SettingsSheet({ isOpen, onClose, ctx }) {
  const { pomodoro, theme, allProfiles, customProfileName, setCustomProfileName, handleSaveCustomProfileSubmit } = ctx;
  const { config, isSimulationMode, cancelSimulation, triggerTestOvertimeGrace, resetCurrentBlock, selectProfile, updateConfig, deleteCustomProfile } = pomodoro;
  const [section, setSection] = useState('profiles');
  const spotifyAvailable = useSpotifyState().status !== 'unavailable';

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="flow fixed inset-0 z-[70] flex items-end md:items-stretch md:justify-end"
      style={getPhaseCssVars(theme)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pomo-settings-title"
    >
      <div className="absolute inset-0 bg-black/65 fade-enter" onClick={onClose} aria-hidden="true" />
      <div
        className="relative w-full md:w-[32rem] max-h-[90vh] md:max-h-none md:h-full flex flex-col rounded-t-3xl md:rounded-none md:rounded-l-3xl border-t md:border-t-0 md:border-l enter flow-topbar"
        style={{ background: 'var(--flow-card)', borderColor: 'var(--flow-line-strong)', boxShadow: '0 20px 60px -10px rgba(0,0,0,0.7)' }}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4">
          <div>
            <h2 id="pomo-settings-title" className="text-lg font-extrabold">
              Perfiles y ajustes
            </h2>
            <p className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
              Perfiles con base científica · el tipo de evidencia indica lo sólida que es
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar ajustes" className="flow-btn flow-btn-ghost w-9 h-9">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 pb-4">
          <div className="flow-segmented w-full" role="tablist">
            <button type="button" role="tab" aria-selected={section === 'profiles'} onClick={() => setSection('profiles')} className={`flow-segment flex-1 ${section === 'profiles' ? 'is-on' : ''}`}>
              Perfiles
            </button>
            <button type="button" role="tab" aria-selected={section === 'custom'} onClick={() => setSection('custom')} className={`flow-segment flex-1 ${section === 'custom' ? 'is-on' : ''}`}>
              Personalizar
            </button>
            {spotifyAvailable && (
              <button type="button" role="tab" aria-selected={section === 'spotify'} onClick={() => setSection('spotify')} className={`flow-segment flex-1 ${section === 'spotify' ? 'is-on' : ''}`}>
                Spotify
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-8 pb-safe">
          {section === 'spotify' && spotifyAvailable ? (
            <SpotifySettings />
          ) : section === 'profiles' || section === 'spotify' ? (
            <div className="flex flex-col gap-4">
              <ul className="flex flex-col gap-2.5">
                {allProfiles.map((prof) => (
                  <ProfileCard key={prof.id} prof={prof} isSelected={config.profileId === prof.id} onSelect={selectProfile} onDelete={deleteCustomProfile} />
                ))}
              </ul>
              <div className="flow-panel-sunken p-3.5 flex flex-col gap-2.5">
                <span className="flow-eyebrow" style={{ color: 'var(--flow-fg-2)' }}>
                  Tipos de evidencia
                </span>
                <dl className="flex flex-col gap-2">
                  {Object.values(EVIDENCE_KINDS)
                    .filter((k) => k.className !== 'flow-ev-custom')
                    .map((k) => (
                      <div key={k.label} className="flex flex-col gap-0.5">
                        <dt>
                          <span className={`flow-ev ${k.className}`}>{k.label}</span>
                        </dt>
                        <dd className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
                          {k.help}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Enfoque */}
              <div className="flex flex-col gap-2 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="cfg-focus" className="text-sm font-semibold">
                    Enfoque <span className="font-normal" style={{ color: 'var(--flow-fg-3)' }}>(mín. {ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES} min)</span>
                  </label>
                  <input
                    id="cfg-focus"
                    type="number"
                    min={ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES}
                    max={ANTI_CHEAT_LIMITS.MAX_FOCUS_MINUTES}
                    value={config.focusMinutes}
                    onChange={(e) => updateConfig({ profileId: 'custom', focusMinutes: clampFocusMinutes(e.target.value) })}
                    className={numberInput}
                    style={inputStyle}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Duración del enfoque"
                  min={ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES}
                  max="120"
                  step="1"
                  value={Math.min(120, Math.max(ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES, config.focusMinutes))}
                  onChange={(e) => updateConfig({ profileId: 'custom', focusMinutes: clampFocusMinutes(e.target.value) })}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
                <div className="flex justify-between text-xs flow-num" style={{ color: 'var(--flow-fg-3)' }}>
                  <span>15 sprint</span>
                  <span>25 clásico</span>
                  <span>52 flow</span>
                  <span>90 ultradiano</span>
                </div>
              </div>

              {/* Pausa corta */}
              <div className="flex flex-col gap-2 py-3.5 border-t" style={{ borderColor: 'var(--flow-line)' }}>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="cfg-short" className="text-sm font-semibold">
                    Pausa corta (min)
                  </label>
                  <input
                    id="cfg-short"
                    type="number"
                    min="1"
                    max="60"
                    value={config.shortBreakMinutes}
                    onChange={(e) => updateConfig({ profileId: 'custom', shortBreakMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })}
                    className={numberInput}
                    style={inputStyle}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Duración de la pausa corta"
                  min="1"
                  max="30"
                  step="1"
                  value={Math.min(30, config.shortBreakMinutes)}
                  onChange={(e) => updateConfig({ profileId: 'custom', shortBreakMinutes: Number(e.target.value) })}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>

              {/* Pausa larga y ciclo */}
              <div className="grid grid-cols-2 gap-4 py-3.5 border-t" style={{ borderColor: 'var(--flow-line)' }}>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Pausa larga NSDR</span>
                  <input
                    type="number"
                    min="5"
                    max="90"
                    value={config.longBreakMinutes}
                    onChange={(e) => updateConfig({ profileId: 'custom', longBreakMinutes: Math.max(5, Math.min(90, Number(e.target.value) || 20)) })}
                    className={numberInput + ' w-full'}
                    style={inputStyle}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Bloques por ciclo</span>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={config.sessionsBeforeLongBreak}
                    onChange={(e) => updateConfig({ profileId: 'custom', sessionsBeforeLongBreak: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })}
                    className={numberInput + ' w-full'}
                    style={inputStyle}
                  />
                </label>
              </div>

              {/* Escudo de flow y cortesía */}
              <Toggle
                id="cfg-shield"
                checked={!!config.flowShieldEnabled}
                onChange={(e) => updateConfig({ flowShieldEnabled: e.target.checked })}
                label="Escudo de flow (tiempo extra tras 00:00)"
                description="Al llegar a 00:00 se desbloquea el cofre y el reloj sigue sumando tiempo extra (cuenta hasta 30 min) hasta que lo reclames."
              />
              <Toggle
                id="cfg-grace"
                checked={config.overtimeGraceCountdownEnabled !== false}
                onChange={(e) => {
                  const isChecked = e.target.checked;
                  updateConfig({
                    overtimeGraceCountdownEnabled: isChecked,
                    // Si se activa la cortesía, asegurar que el Escudo de Flow esté activo
                    ...(isChecked && !config.flowShieldEnabled ? { flowShieldEnabled: true } : {}),
                  });
                }}
                label="Cuenta atrás de cortesía"
                description="Pausa el reloj en 00:00 y te deja unos segundos para decidir si descansas antes de empezar el tiempo extra."
              />
              {!config.flowShieldEnabled && (
                <p className="flex flex-wrap items-center gap-2 pb-3 text-xs" style={{ color: 'var(--flow-amber-soft)' }}>
                  El escudo de flow está apagado: el tiempo extra no continuará tras la cortesía.
                  <button type="button" onClick={() => updateConfig({ flowShieldEnabled: true })} className="underline underline-offset-4 cursor-pointer rounded-sm font-bold">
                    Activar escudo
                  </button>
                </p>
              )}
              {config.overtimeGraceCountdownEnabled !== false && (
                <div className="flex items-center justify-between gap-3 pb-3.5">
                  <span className="text-sm" style={{ color: 'var(--flow-fg-2)' }}>
                    Tiempo de espera
                  </span>
                  <div className="flow-segmented">
                    {[5, 10, 15].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => updateConfig({ overtimeGraceSeconds: sec })}
                        aria-pressed={(Number(config.overtimeGraceSeconds) || 10) === sec}
                        className={`flow-segment flow-num py-1 px-3 text-xs ${(Number(config.overtimeGraceSeconds) || 10) === sec ? 'is-on' : ''}`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {triggerTestOvertimeGrace && (
                <div className="pb-3.5">
                  {isSimulationMode ? (
                    <button type="button" onClick={cancelSimulation || resetCurrentBlock} className="flow-btn flow-btn-alert px-3.5 py-2 text-sm">
                      <FlaskConical className="w-4 h-4" />
                      Cancelar simulación en curso
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerTestOvertimeGrace();
                        onClose();
                      }}
                      title="Simula la llegada a 00:00 para probar la cuenta atrás y el cofre de demostración sin alterar tu XP ni tus cristales"
                      className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm"
                    >
                      <FlaskConical className="w-4 h-4" />
                      Probar simulación ({config.overtimeGraceSeconds || 10}s · 0 XP / 0 cristales)
                    </button>
                  )}
                </div>
              )}

              <Toggle id="cfg-autobreak" checked={!!config.autoStartBreaks} onChange={(e) => updateConfig({ autoStartBreaks: e.target.checked })} label="Iniciar descansos automáticamente" description="La pausa empieza en cuanto cierras el cofre." />
              <Toggle id="cfg-autofocus" checked={!!config.autoStartFocus} onChange={(e) => updateConfig({ autoStartFocus: e.target.checked })} label="Iniciar el siguiente enfoque automáticamente" description="El próximo bloque arranca al terminar la pausa." />
              <Toggle id="cfg-sound" checked={!!config.soundEnabled} onChange={(e) => updateConfig({ soundEnabled: e.target.checked })} label="Efectos de sonido" />

              {/* Guardar como perfil */}
              <form onSubmit={handleSaveCustomProfileSubmit} className="flex flex-col gap-2 pt-4 border-t" style={{ borderColor: 'var(--flow-line)' }}>
                <label htmlFor="cfg-profile-name" className="text-sm font-semibold">
                  Guardar esta configuración como perfil
                </label>
                <div className="flex gap-2">
                  <input
                    id="cfg-profile-name"
                    type="text"
                    value={customProfileName}
                    onChange={(e) => setCustomProfileName(e.target.value)}
                    placeholder="Ej: Mi rutina de Cálculo 40/10"
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg text-sm border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
                    style={inputStyle}
                  />
                  <button type="submit" className="flow-btn flow-btn-primary px-4 h-10 text-sm">
                    Guardar
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

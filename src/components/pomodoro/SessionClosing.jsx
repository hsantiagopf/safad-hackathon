import React, { useState } from 'react';

/** Pantalla única de cierre (fase 2): tiempo efectivo, valoración si hay tema y recompensa discreta. */
export function SessionClosing({ closing, subjects = [], onAssess, onLink, onClose }) {
  const [unitId, setUnitId] = useState('');
  const [assessed, setAssessed] = useState(false);
  if (!closing) return null;
  const units = subjects.flatMap((s) => (s.units || []).map((u) => ({ ...u, subjectId: s.id, subjectName: s.name })));
  const assess = (decision) => { onAssess?.(decision, unitId || null); setAssessed(true); };
  return (
    <section aria-label="Cierre de la sesión" className="flow-panel p-5 flex flex-col gap-4">
      <div>
        <h3 className="font-semibold text-base">{closing.completed ? 'Bloque completado' : 'Sesión registrada'}</h3>
        <p className="text-sm mt-1" style={{ color: 'var(--flow-fg-3)' }}>
          {closing.minutes} min efectivos{closing.completed ? '' : ' · bloque incompleto, sin recompensas ni combo'}
        </p>
        {closing.completed && closing.reward && (
          <p className="text-sm mt-1" style={{ color: 'var(--flow-amber-soft)' }}>
            {closing.simulation ? 'Simulación de demostración: ' : ''}Recompensa: +{closing.reward.totalCoinsEarned || 0} cristales · +{closing.reward.totalXpEarned || 0} XP{closing.reward.chest ? ` · Cofre ${closing.reward.chest.rarity}` : ''}
          </p>
        )}
      </div>

      {!closing.objective && (
        <label className="text-sm flex flex-col gap-1">
          Vincular a un tema (opcional)
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="flow-btn flow-btn-ghost px-3 py-2 text-sm text-left">
            <option value="">Sin vincular (estudio libre)</option>
            {units.map((u) => <option key={u.unitId || u.id} value={u.id}>{u.subjectName} · {u.label}</option>)}
          </select>
        </label>
      )}

      {(closing.objective || unitId) && !assessed && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">¿Cómo te fue con este tema?</p>
          <div className="flex flex-wrap gap-2">
            {[['no-lo-entiendo', 'No lo entiendo'], ['tengo-dudas', 'Tengo dudas'], ['lo-domino', 'Lo domino']].map(([id, label]) => (
              <button key={id} type="button" onClick={() => assess(id)} disabled={!closing.objective && !unitId} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm disabled:opacity-40">
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>Puedes omitir la valoración: el tiempo ya quedó guardado.</p>
        </div>
      )}
      {assessed && <p className="text-sm" role="status">Valoración guardada.</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onClose('rest')} className="flow-btn flow-btn-primary px-4 py-2.5 text-sm">Descansar</button>
        <button type="button" onClick={() => onClose('today')} className="flow-btn flow-btn-ghost px-4 py-2.5 text-sm">Terminar por hoy</button>
      </div>
      {unitId && !closing.objective && !assessed && (
        <button type="button" onClick={() => onLink?.(unitId)} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm self-start">Guardar vínculo sin valorar</button>
      )}
    </section>
  );
}

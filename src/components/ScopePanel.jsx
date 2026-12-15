import React, { useState } from 'react';
import { Check, Plus, ChevronDown, MessageSquarePlus } from 'lucide-react';
import {
  deriveScope,
  unitProgress,
  addSignalToExam,
  setUnitExcluded,
  setUnitManualWeight,
  SIGNAL_KINDS,
  SIGNAL_EFFECTS,
  SCOPE_STATES,
} from '../domain/scope';

const fmt = (n) => String(n).replace('.', ',');
const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';
const inputCls = `w-full min-w-0 px-3.5 rounded-xl bg-surface-base border border-subtle text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 hover:border-border-strong ${ring}`;
const chip = (active) =>
  `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer ${ring} ${
    active ? 'bg-surface-elevated text-text-primary' : 'text-text-secondary hover:text-text-primary'
  }`;
const smallBtn = `px-2 py-1 rounded-md text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer ${ring}`;

const WEIGHT_CYCLE = [null, 1, 2, 3];

/** Panel expandible en flujo (sin capas superpuestas ni desmontaje abrupto). */
function InFlow({ open, children, id }) {
  return (
    <div
      id={id}
      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
      }`}
      inert={!open}
    >
      <div className="overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * Pestaña Temario (v3): unidades flexibles + pistas sobre el alcance.
 * El temario oficial es una pista más (kind "syllabus"). Toda la lógica vive en src/domain/scope.js.
 */
export function ScopePanel({ exam, now, tone, onToggleTopic, onAddTopic, onUpdateScope }) {
  const [newTopic, setNewTopic] = useState('');
  const [signalOpen, setSignalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [kind, setKind] = useState('professor');
  const [effect, setEffect] = useState('include');
  const [lines, setLines] = useState('');
  const [note, setNote] = useState('');

  const scope = deriveScope(exam, now);
  const progress = unitProgress(exam, now);
  const signals = [...(exam.signals || [])].reverse();

  const handleAddTopicSubmit = (e) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    onAddTopic(exam.id, newTopic.trim());
    setNewTopic('');
  };

  const handleSignalSubmit = (e) => {
    e.preventDefault();
    const list = lines.split('\n').map((l) => l.trim()).filter(Boolean);
    if (list.length === 0 && !note.trim()) return;
    const updated = addSignalToExam(exam, { kind, effect, lines: list, text: note.trim() });
    onUpdateScope(updated, list.length ? `Pista registrada sobre ${list.length} tema${list.length === 1 ? '' : 's'}` : 'Nota de alcance registrada');
    setLines('');
    setNote('');
    setSignalOpen(false);
  };

  const cycleWeight = (u) => {
    const idx = WEIGHT_CYCLE.indexOf(u.manualWeight ?? null);
    const next = WEIGHT_CYCLE[(idx + 1) % WEIGHT_CYCLE.length];
    onUpdateScope(setUnitManualWeight(exam, u.id, next));
  };

  const toggleExcluded = (u) => {
    onUpdateScope(
      setUnitExcluded(exam, u.id, !u.excluded),
      u.excluded ? `"${u.label}" vuelve a entrar` : `"${u.label}" marcado como fuera del examen`
    );
  };

  const unitsSorted = [...scope.units].sort((a, b) => Number(a.excluded) - Number(b.excluded));

  return (
    <div className="flex flex-col gap-4">
      {progress.total > 0 && (
        <div className="flex items-center gap-3">
          <div
            className="flex-1 h-1.5 rounded-full bg-border-strong overflow-hidden"
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Temas estudiados"
          >
            <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${progress.percent}%`, background: tone.hex }} />
          </div>
          <span className="text-sm text-text-secondary tabular">{progress.percent}%</span>
        </div>
      )}

      <p className="text-xs text-text-muted" data-testid="scope-state">
        <span className={scope.scopeState === 'volatile' ? 'text-urgency-warning' : ''}>{SCOPE_STATES[scope.scopeState]}</span>
        {scope.conflicts > 0 && <span className="text-urgency-warning"> · {scope.conflicts} en conflicto</span>}
        {scope.reviewCount > 0 && ` · ${scope.reviewCount} para repasar`}
        {` · ${(exam.signals || []).length} pista${(exam.signals || []).length === 1 ? '' : 's'}`}
      </p>

      <form onSubmit={handleAddTopicSubmit} className="flex gap-2">
        <input
          type="text"
          value={newTopic}
          onChange={(e) => setNewTopic(e.target.value)}
          placeholder="Añadir un tema o capítulo"
          aria-label="Nuevo tema"
          className={`${inputCls} flex-1 h-10`}
        />
        <button
          type="submit"
          className={`inline-flex items-center gap-1.5 px-4 h-10 rounded-xl text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer ${ring}`}
        >
          <Plus className="w-4 h-4" />
          Añadir
        </button>
      </form>

      {/* Registrar pista */}
      <div className="flex flex-col">
        <button
          type="button"
          onClick={() => setSignalOpen((v) => !v)}
          aria-expanded={signalOpen}
          aria-controls="scope-signal-form"
          className={`self-start inline-flex items-center gap-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md ${ring}`}
        >
          <MessageSquarePlus className="w-4 h-4" />
          Añadir pista sobre lo que entra
          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${signalOpen ? 'rotate-180' : ''}`} />
        </button>
        <InFlow open={signalOpen} id="scope-signal-form">
          <form onSubmit={handleSignalSubmit} className="flex flex-col gap-3 pt-3" data-testid="signal-form">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-text-muted">Fuente</span>
              <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-subtle self-start" role="group" aria-label="Fuente de la pista">
                {Object.entries(SIGNAL_KINDS).map(([id, k]) => (
                  <button key={id} type="button" onClick={() => setKind(id)} aria-pressed={kind === id} className={chip(kind === id)}>
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-text-muted">Qué dice</span>
              <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-subtle self-start" role="group" aria-label="Efecto de la pista">
                {Object.entries(SIGNAL_EFFECTS).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setEffect(id)} aria-pressed={effect === id} className={chip(effect === id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={lines}
              onChange={(e) => setLines(e.target.value)}
              rows={3}
              placeholder={'Un tema por línea (los que no existan se crean)'}
              aria-label="Temas afectados, uno por línea"
              className={`${inputCls} py-2.5 resize-y`}
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nota tal cual la oíste (opcional)"
              aria-label="Nota de la pista"
              className={`${inputCls} h-10`}
            />
            <button
              type="submit"
              className={`self-start inline-flex items-center gap-1.5 px-4 h-10 rounded-xl text-sm font-semibold bg-accent text-white hover:brightness-110 transition duration-150 cursor-pointer ${ring}`}
            >
              Registrar pista
            </button>
          </form>
        </InFlow>
      </div>

      {scope.units.length === 0 ? (
        <p className="text-sm text-text-muted">
          Aún no hay temas. Puedes empezar sin temario: añade temas sueltos o una pista y el plan se ajusta.
        </p>
      ) : (
        <ul className="max-h-80 overflow-y-auto" data-testid="unit-list">
          {unitsSorted.map((u) => (
            <li key={u.id} className="border-t border-subtle flex items-center gap-2" data-unit-id={u.id}>
              <button
                type="button"
                onClick={() => onToggleTopic(exam.id, u.id)}
                aria-pressed={u.covered}
                disabled={u.excluded}
                title={u.needsReview ? 'Marcar como repasado' : u.covered ? 'Desmarcar' : 'Marcar como estudiado'}
                className={`flex-1 min-w-0 flex items-center gap-3 py-3 text-left cursor-pointer rounded-md transition-colors duration-150 hover:bg-surface-subtle/50 disabled:cursor-default ${ring}`}
              >
                <span
                  className={`w-5 h-5 rounded-full border-[1.5px] shrink-0 flex items-center justify-center transition-colors duration-200 ${
                    u.covered && !u.needsReview
                      ? 'bg-urgency-relaxed border-urgency-relaxed text-[#06210f] check-pop'
                      : u.needsReview
                      ? 'border-urgency-relaxed text-urgency-relaxed'
                      : 'border-text-muted'
                  }`}
                >
                  {u.covered && <Check className="w-3 h-3" strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span
                    className={`text-sm ${
                      u.excluded ? 'text-text-muted line-through' : u.covered && !u.needsReview ? 'text-text-muted line-through' : 'text-text-primary'
                    }`}
                  >
                    {u.label}
                  </span>
                  <span className="block text-xs text-text-muted">
                    {u.excluded ? 'Fuera del examen' : `Peso ${fmt(u.weight)}${u.manualWeight != null ? ' (manual)' : ''}`}
                    {u.needsReview && <span className="text-urgency-relaxed"> · repasar</span>}
                    {u.conflict && <span className="text-urgency-warning"> · pistas en conflicto</span>}
                  </span>
                </span>
              </button>
              {!u.excluded && (
                <button type="button" onClick={() => cycleWeight(u)} className={smallBtn} title="Cambiar peso (auto, 1, 2, 3)">
                  {u.manualWeight != null ? `×${u.manualWeight}` : 'Auto'}
                </button>
              )}
              <button type="button" onClick={() => toggleExcluded(u)} className={smallBtn}>
                {u.excluded ? 'Incluir' : 'No entra'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {signals.length > 0 && (
        <div className="flex flex-col">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            className={`self-start inline-flex items-center gap-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors duration-150 cursor-pointer rounded-md ${ring}`}
          >
            Historial de pistas <span className="text-text-muted tabular">({signals.length})</span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${historyOpen ? 'rotate-180' : ''}`} />
          </button>
          <InFlow open={historyOpen}>
            <ul className="pt-2">
              {signals.map((s) => {
                const names = (s.unitIds || [])
                  .map((id) => (exam.units || []).find((u) => u.id === id)?.label)
                  .filter(Boolean);
                return (
                  <li key={s.id} className="py-2.5 border-t border-subtle text-sm">
                    <span className="text-text-primary">{SIGNAL_KINDS[s.kind]?.label || s.kind}</span>
                    <span className="text-text-secondary"> · {SIGNAL_EFFECTS[s.effect] || s.effect}</span>
                    <span className="text-text-muted"> · {dateFmt.format(new Date(s.at))}</span>
                    {names.length > 0 && <span className="block text-xs text-text-muted truncate">{names.join(', ')}</span>}
                    {s.text && <span className="block text-xs text-text-secondary">“{s.text}”</span>}
                  </li>
                );
              })}
            </ul>
          </InFlow>
        </div>
      )}
    </div>
  );
}

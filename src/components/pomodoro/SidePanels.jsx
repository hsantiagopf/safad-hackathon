import React from 'react';
import {
  Brain,
  Crosshair,
  PencilLine,
  X,
  Activity,
  ChevronDown,
  BookOpen,
  Coffee,
  Moon,
  Plus,
  Trash2,
  Check,
  ArrowRight,
  Gift,
} from 'lucide-react';
import { FLOW_PHASE_SEGMENTS, getPhaseTheme } from '../ui/tokens';
import { ANTI_CHEAT_LIMITS } from '../../utils/pomodoro';

/** Rango y clave científica de cada fase (getCognitiveFlowPhase usa 22 % y 82 %) */
const PHASE_META = {
  warmup_friction: { range: '0–22 % del bloque', tag: 'Norepinefrina · atención selectiva' },
  deep_flow: { range: '22–82 % del bloque', tag: 'Hipofrontalidad transitoria · absorción' },
  consolidation_sprint: { range: '82–100 % del bloque', tag: 'Consolidación · recta final' },
  overtime_flow: { range: 'Tiempo extra', tag: 'Cofre desbloqueado · bonus por minuto' },
};

function PhaseTrack({ ctx }) {
  const {
    pomodoro: { mode, isOvertime },
    progressRatio,
    cognitivePhase,
  } = ctx;
  const percent = Math.round(progressRatio * 100);
  return (
    <div className="phase-track" role="group" aria-label={'Progreso del bloque ' + percent + '%'}>
      {mode !== 'focus' ? (
        <div className="flow-bar">
          <span className="flow-fill-phase" style={{ width: percent + '%' }} />
        </div>
      ) : (
        <>
          {' '}
          <div className="grid grid-cols-[22fr_60fr_18fr] gap-1" aria-hidden="true">
            {FLOW_PHASE_SEGMENTS.map((seg) => {
              const fill = isOvertime
                ? 1
                : Math.min(1, Math.max(0, (progressRatio - seg.start) / (seg.end - seg.start)));
              const t = getPhaseTheme('focus', seg.id, false);
              return (
                <span key={seg.id} className="flow-bar block" style={{ height: 8 }}>
                  <span
                    style={{ width: `${fill * 100}%`, background: `linear-gradient(90deg, ${t.from}, ${t.to})` }}
                  />
                </span>
              );
            })}
          </div>
          <div className="phase-labels">
            {FLOW_PHASE_SEGMENTS.map((seg) => {
              const active = !isOvertime && cognitivePhase.id === seg.id;
              return (
                <span
                  key={seg.id}
                  aria-current={active ? 'step' : undefined}
                  style={{ color: active ? 'var(--phase-soft)' : 'var(--flow-fg-3)' }}
                >
                  {seg.label}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
export function PhaseMonitor({ ctx }) {
  const { pomodoro, cognitivePhase, theme, currentBreakTip: tip } = ctx;
  const focus = pomodoro.mode === 'focus';
  const Icon = focus ? Activity : pomodoro.mode === 'shortBreak' ? Coffee : Moon;
  const id = pomodoro.isOvertime ? 'overtime_flow' : cognitivePhase.id;
  const meta = PHASE_META[id];
  const hints = {
    warmup_friction: pomodoro.microTasks.some((task) => !task.completed)
      ? 'Empieza por una micro-meta y deja las demás para después.'
      : 'Empieza con una tarea pequeña para entrar en ritmo.',
    deep_flow: 'Sigue con la tarea actual. Anota las ideas que quieras retomar después.',
    consolidation_sprint: 'Revisa lo que terminaste y deja una pista para el próximo bloque.',
    overtime_flow: 'Ya puedes reclamar el cofre o continuar en tiempo extra.',
  };
  return (
    <section className="monitor flow-panel" aria-label={focus ? 'Monitor de fase' : 'Guía de descanso'}>
      <div className="cap">
        <Icon size={18} />
        {focus ? 'Monitor de fase' : 'Guía de descanso'}
        <span>{focus ? meta.range : Math.round(ctx.progressRatio * 100) + '%'}</span>
      </div>
      <h4 aria-live="polite">{focus ? theme.label : tip.title}</h4>
      <p>{focus ? hints[id] : tip.desc}</p>
      <PhaseTrack ctx={ctx} />
      {focus ? (
        <details className="science">
          <summary>
            <BookOpen size={16} /> Ciencia del bloque <ChevronDown size={15} />
          </summary>
          <h5>{cognitivePhase.name}</h5>
          <p>{cognitivePhase.description}</p>
          <small>
            <Brain size={15} />
            {meta.tag}
          </small>
          <button className="explain" onClick={ctx.onOpenSettings}>
            Ver la ciencia del perfil <ArrowRight size={14} />
          </button>
        </details>
      ) : (
        <div className="tip-actions">
          <small>{tip.tag}</small>
          <button className="add-task" onClick={() => ctx.setBreakTipIndex((v) => v + 1)}>
            Otro consejo <ArrowRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
export function IntentionPanel({ ctx }) {
  const { pomodoro, newMicroTaskText: text, setNewMicroTaskText: setText, handleAddMicroTaskSubmit: submit } = ctx;
  const [editing, edit] = React.useState(false),
    [adding, add] = React.useState(false);
  const [draft, setDraft] = React.useState(''),
    target = React.useRef(),
    newButton = React.useRef();
  const tasks = pomodoro.microTasks,
    count = tasks.filter((t) => t.completed).length,
    bonus = pomodoro.pendingMicroTaskBonus;
  const closeEdit = () => {
    edit(false);
    requestAnimationFrame(() => target.current?.focus());
  };
  const closeAdd = () => {
    add(false);
    setText('');
    requestAnimationFrame(() => newButton.current?.focus());
  };
  const first = tasks.find((t) => !t.completed);
  return (
    <section className="block-plan flow-panel" aria-label="Intención del bloque">
      <div className="cap">
        <Crosshair size={18} />
        Intención del bloque
      </div>
      {editing ? (
        <form
          className="inline-edit"
          onSubmit={(e) => {
            e.preventDefault();
            pomodoro.setBlockIntention(draft.trim());
            closeEdit();
          }}
        >
          <input
            autoFocus
            id="flow-block-intention"
            aria-label="Intención del bloque"
            value={draft}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeEdit();
            }}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button aria-label="Guardar intención">
            <Check size={18} />
          </button>
          <button type="button" aria-label="Cancelar edición" onClick={closeEdit}>
            <X size={16} />
          </button>
        </form>
      ) : (
        <button
          ref={target}
          id="flow-block-intention"
          value={pomodoro.blockIntention}
          className="intention"
          title="Editar intención del bloque"
          onClick={() => {
            setDraft(pomodoro.blockIntention);
            edit(true);
          }}
        >
          <span>{pomodoro.blockIntention || '¿Qué quieres lograr?'}</span>
          <PencilLine size={17} />
        </button>
      )}
      <div className="subhead">
        Micro-metas{' '}
        <span>
          {count} de {tasks.length}
        </span>
      </div>
      {tasks.map((t) => (
        <div
          key={t.id}
          className={
            'micro-task' +
            (t.completed ? ' done' : '') +
            (pomodoro.isRunning && pomodoro.mode === 'focus' && first === t ? ' current' : '')
          }
        >
          <button
            role="checkbox"
            aria-label={(t.completed ? 'Desmarcar: ' : 'Completar: ') + t.text}
            aria-checked={t.completed}
            onClick={() => pomodoro.toggleMicroTask(t.id)}
          >
            <i>{t.completed && <Check size={14} strokeWidth={3} />}</i>
            <span>{t.text}</span>
          </button>
          <button
            className="remove"
            title="Eliminar micro-meta"
            aria-label={'Eliminar micro-meta: ' + t.text}
            onClick={() => pomodoro.deleteMicroTask(t.id)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      {adding ? (
        <form
          className="inline-edit"
          onSubmit={(e) => {
            submit(e);
            if (text.trim()) closeAdd();
          }}
        >
          <input
            autoFocus
            aria-label="Nueva micro-meta"
            placeholder="Nueva micro-meta"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeAdd();
            }}
          />
          <button disabled={!text.trim()}>Añadir</button>
          <button type="button" aria-label="Cancelar" onClick={closeAdd}>
            <X size={16} />
          </button>
        </form>
      ) : (
        <button ref={newButton} className="add-task" onClick={() => add(true)}>
          <Plus size={16} />
          Añadir micro-meta
        </button>
      )}
      {(bonus.coins > 0 || bonus.xp > 0) && (
        <small
          className="bonus"
          role="status"
          title={
            'Hasta ' + ANTI_CHEAT_LIMITS.MAX_REWARDED_MICRO_TASKS_PER_BLOCK + ' micro-metas con bono por bloque'
          }
        >
          <Gift size={15} />
          Al llegar a 00:00 · +{bonus.coins} cristales y +{bonus.xp} XP
        </small>
      )}
    </section>
  );
}

/** Misiones del día junto al reloj, con «Reclamar» cuando están listas */
export function QuestsPanel({ ctx }) {
  const { pomodoro, dailyQuests, onGoTab } = ctx;
  const { claimDailyQuest } = pomodoro;

  return (
    <section className="quest-body" aria-label="Misiones de hoy">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onGoTab('progress')}
          className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer rounded-sm hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
          style={{ color: 'var(--flow-fg-3)' }}
        >
          Reinician a las 00:00
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {dailyQuests.map((q) => (
          <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
            <span className="text-[13px] min-w-0">
              <span className="font-semibold" style={{ color: q.claimed ? 'var(--flow-fg-3)' : 'var(--flow-fg)' }}>
                {q.icon} {q.title}
              </span>
              <span className="block text-xs truncate" style={{ color: 'var(--flow-fg-3)' }}>
                {q.desc}
              </span>
            </span>
            {q.claimed ? (
              <span
                className="text-xs font-bold inline-flex items-center gap-1"
                style={{ color: 'var(--flow-emerald-soft)' }}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Reclamada
              </span>
            ) : q.completed ? (
              <button
                type="button"
                onClick={() => claimDailyQuest(q.id)}
                className="flow-btn flow-btn-reward flow-claim-pulse px-2.5 py-1 text-xs rounded-lg"
              >
                <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                Reclamar +{q.rewardCoins}
              </button>
            ) : (
              <span className="flow-num text-xs" style={{ color: 'var(--flow-fg-3)' }}>
                {q.current}/{q.target}
              </span>
            )}
            <span className="col-span-2 flow-bar block" style={{ height: 5 }} aria-hidden="true">
              <span
                className={q.completed ? 'flow-fill-goal' : 'flow-fill-brand'}
                style={{ width: `${q.progressPct}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

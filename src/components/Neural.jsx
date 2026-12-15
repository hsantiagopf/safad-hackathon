import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Plus,
  Play,
  SlidersHorizontal,
  ChevronRight,
  X,
  Flag,
  BookOpen,
  Orbit,
  CodeXml,
  Grid2X2,
  FunctionSquare,
  CalendarDays,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { applyAcademic, canonical, joinExam, sourceLabel } from '../domain/academic';
import { credit, feedback, setMastery, MASTERY_LABELS } from '../domain/flow';
import { planWeek } from '../domain/agenda';
import { makeId } from '../domain/scope';
import { StudyGraph } from './StudyGraph';
import { PlanDraft } from './PlanDraft';
import './neural.css';

const colors = ['#b19bff', '#66c9fa', '#65daba', '#ffb978', '#f6a7cc'];
const icons = [FunctionSquare, Orbit, Grid2X2, CodeXml, BookOpen];
const dateLabel = (d) => new Date(d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
const progress = (s) =>
  Math.round((100 * s.units.filter((u) => u.status === 'covered').length) / (s.units.length || 1));
function Sheet({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className="nn nn-dialog" onCancel={close} aria-label={title}>
      <div className="nn-line mb-4">
        <h2>{title}</h2>
        <button className="nn-btn" aria-label="Cerrar" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Feedback({ academic, update, onDone, entry }) {
  const c =
    entry ||
    academic.credits.findLast((x) => !x.decision && academic.credits.findLast((y) => y.unitId === x.unitId) === x);
  if (!c) return null;
  const subject = academic.subjects.find((s) => s.id === c.subjectId);
  const unit = subject?.units.find((u) => u.id === c.unitId);
  if (!unit) return null;
  return (
    <section className="nn nn-card mb-4">
      <h3>¿Cómo te fue con {unit.label}?</h3>
      <p className="mt-1">
        {subject.name} · {Math.round(c.seconds / 60)} min de estudio
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          ['understood', 'Lo entendí'],
          ['practice', 'Necesito practicar'],
          ['later', 'Continuar después'],
          ['skip', 'Omitir'],
        ].map(([id, label]) => (
          <button
            key={id}
            className="nn-btn"
            onClick={() => {
              update((a) => feedback(a, c.blockId, id));
              onDone(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
function Availability({ values, save }) {
  const [days, set] = useState(values);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(days);
      }}
    >
      <p>Minutos disponibles para todas las materias, incluidas las pausas. Escribe 0 para dejar el día libre.</p>
      {['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((d, i) => (
        <label key={d} className="!grid grid-cols-2 items-center">
          {d}
          <input
            type="number"
            min="0"
            max="1440"
            required
            value={days[i]}
            onChange={(e) => set(days.map((n, j) => (i === j ? +e.target.value : n)))}
          />
        </label>
      ))}
      <button className="nn-main">Guardar disponibilidad</button>
    </form>
  );
}
export function Neural({
  academic: a,
  update,
  exams,
  profile,
  active,
  start,
  openExam,
  openScope,
  toast,
  compact = false,
}) {
  const [modal, M] = useState(null),
    [day, D] = useState(0),
    [now, N] = useState(() => new Date()),
    [undo, U] = useState(null);
  useEffect(() => {
    const id = setInterval(() => N(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const { days, shortfalls, changes } = useMemo(
    () => planWeek({ academic: a, exams, profile, now, activeBlock: active }),
    [a, exams, profile, now, active],
  );
  const selected = days[day],
    first = selected.items[0];
  const subjects = a.subjects.filter((s) => !s.archived);
  const upcoming = exams
    .filter((e) => !e.archived && !e.completed && new Date(e.targetDate) > now)
    .sort((x, y) => new Date(x.targetDate) - new Date(y.targetDate));
  const s = a.subjects.find((x) => x.id === modal?.subjectId);
  const u = s?.units.find((x) => x.id === modal?.unitId);
  const close = () => M(null);
  const course = (x) => M({ type: 'course', subjectId: x.id });
  const detail = (x) => M({ ...x, type: 'task' });
  const save = (x) => update((state) => applyAcademic(state, { type: 'subject', value: x }));
  const ink = (id) =>
    colors[
      Math.max(
        0,
        a.subjects.findIndex((x) => x.id === id),
      ) % colors.length
    ];
  const icon = (x) =>
    /cálculo|calculo/i.test(x.name)
      ? FunctionSquare
      : /program/i.test(x.name)
        ? CodeXml
        : /física|fisica/i.test(x.name)
          ? Orbit
          : icons[(a.subjects.indexOf(x) + 4) % icons.length];
  const reserve = (id, date) => {
    U(a.reservations);
    update((state) => ({
      ...state,
      reservations: [
        ...state.reservations.filter((r) => r.unitId !== id),
        ...(date ? [{ unitId: id, date }] : []),
      ],
    }));
    close();
    toast(date ? 'Bloque reservado. Revisa la agenda actualizada.' : 'Reserva eliminada.');
  };
  function row(x, i) {
    const owner = a.subjects.find((z) => z.id === x.subjectId);
    if (!owner) return null;
    const Icon = icon(owner);
    return (
      <button className="nn-row" key={i} style={{ '--ink': ink(owner.id) }} onClick={() => detail(x)}>
        <span className="nn-icon">
          <Icon size={19} />
        </span>
        <div className="flex-1">
          <b>{x.label}</b>
          <small>
            {owner.name}
            {x.review ? ' · Repaso' : ''}
          </small>
        </div>
        <small>{x.minutes} min</small>
        <ChevronRight size={15} />
      </button>
    );
  }
  const startNow = (x) => {
    close();
    start(x);
  };
  const agenda = (
    <>
      {first ? (
        <div className="nn-hero" data-testid="neural-objective">
          {/cálculo|calculo|física|fisica|álgebra/i.test(first.subject) && <StudyGraph />}
          <div className="flex items-center gap-2 text-indigo-300 text-sm font-semibold">
            <BookOpen size={17} />
            {first.subject} · {first.minutes} min
          </div>
          <h2>{first.label}</h2>
          <p>{first.objective}</p>
          <small className="mt-2">
            {first.review
              ? 'Repaso pendiente'
              : first.deadline
                ? 'Examen del ' + dateLabel(first.deadline + 'T12:00')
                : 'Siguiente tema'}{' '}
            · {first.source}
          </small>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              title="Empezar un bloque de enfoque con este tema"
              className="nn-main"
              onClick={() => startNow(first)}
            >
              <Play size={15} fill="currentColor" />
              {first.active ? 'Volver a Flow' : 'Iniciar Flow'}
            </button>
            <button className="nn-btn !bg-transparent !border-transparent" onClick={() => detail(first)}>
              Ver objetivo <ArrowRight size={15} />
            </button>
          </div>
        </div>
      ) : (
        <div className="nn-hero">
          <h2>
            {!subjects.length
              ? '¿Qué vas a estudiar?'
              : !selected.capacity
                ? 'Día libre'
                : selected.credits.length
                  ? 'Bloques del día terminados'
                  : 'Sin bloques programados'}
          </h2>
          <p>
            {!subjects.length
              ? 'Añade el syllabus, tus apuntes o solo el nombre de la materia. Puedes empezar sin tener un examen.'
              : 'Revisa tu semana o ajusta los minutos disponibles para estudiar.'}
          </p>
          <button className="nn-main mt-5" onClick={() => M({ type: subjects.length ? 'settings' : 'draft' })}>
            {subjects.length ? 'Ajustar disponibilidad' : 'Crear mi primer plan'}
          </button>
        </div>
      )}
      <div className="nn-line mt-6 mb-3">
        <h2>Agenda del día</h2>
        <button className="nn-btn" onClick={() => M({ type: 'settings' })}>
          <SlidersHorizontal size={15} />
          Ajustar
        </button>
      </div>
      <div className="nn-line">
        <small>
          {selected.credits.length} de {selected.items.length + selected.credits.length} bloques registrados
        </small>
        <small>
          {selected.used} / {selected.capacity} min con pausas
        </small>
      </div>
      <progress
        aria-label="Bloques registrados"
        max={selected.items.length + selected.credits.length || 1}
        value={selected.credits.length}
      />
      {selected.items.slice(1).map(row)}
      {selected.credits.map((c) => (
        <button className="nn-row" key={c.blockId} onClick={() => M({ type: 'history', entry: c })}>
          <CheckCircle2 size={17} className="text-emerald-300" />
          <div className="flex-1">
            {c.label}
            <small>
              {c.decision === 'practice'
                ? 'Necesito practicar'
                : c.decision === 'understood'
                  ? 'Estudiado'
                  : 'Tiempo registrado'}
            </small>
          </div>
          <small>{Math.round(c.seconds / 60)} min</small>
        </button>
      ))}
      {undo && (
        <button
          className="nn-btn"
          onClick={() => {
            update((state) => ({ ...state, reservations: undo }));
            U(null);
          }}
        >
          Deshacer reserva
        </button>
      )}
      <ul>
        {upcoming
          .filter((e) => !e.units.length)
          .map((e) => (
            <li key={e.id} data-testid="capture-item">
              <button
                className="nn-row"
                title="Añadir temas o pistas sobre lo que entra"
                onClick={() => openScope(e)}
              >
                <div>
                  <b>{e.subject}</b>
                  <small>Definir el alcance del examen</small>
                </div>
                <ChevronRight size={16} />
              </button>
            </li>
          ))}
      </ul>
      {shortfalls.map((x) => (
        <p key={x.unitId} className="mt-3 !text-amber-300">
          Faltan {x.missingBlocks} bloques de {x.label} antes del {dateLabel(x.deadline + 'T12:00')}. Amplía tu
          disponibilidad o ajusta el temario.
        </p>
      ))}
      {changes.map((c, i) => (
        <p key={i}>{c}</p>
      ))}
    </>
  );
  return (
    <div className="nn" data-tour="materias-root">
      <div className="nn-line mb-6">
        <div>
          <h1 id="today-title">{compact ? 'Semana de estudio' : day ? 'Tu plan de estudio' : 'Tu plan de hoy'}</h1>
          <p className="mt-1 first-letter:uppercase">
            {selected.date.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <button className="nn-btn shrink-0" data-tour="materias-new" onClick={() => M({ type: 'draft' })}>
          <Plus size={16} />
          Nueva materia
        </button>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.92fr)_minmax(0,1fr)]">
        <section className="min-w-0">{agenda}</section>
        <aside className="min-w-0 space-y-5">
          <section className="nn-card">
            <div className="nn-line">
              <h3>Esta semana</h3>
              <CalendarDays size={18} />
            </div>
            <div className="grid grid-cols-7 gap-1 my-4">
              {days.map((d, i) => (
                <button
                  key={d.key}
                  className="nn-day"
                  aria-label={d.key + ' · ' + d.items.length + ' bloques'}
                  aria-pressed={i === day}
                  onClick={() => D(i)}
                >
                  {'DLMXJVS'[d.date.getDay()]}
                  <b>{d.date.getDate()}</b>
                  <i style={{ opacity: d.items.length ? 1 : 0 }} />
                </button>
              ))}
            </div>
            {upcoming[0] && (
              <button
                className="nn-row !pb-0 border-t border-slate-700 text-amber-300"
                onClick={() => openExam(null, upcoming[0])}
              >
                <Flag size={15} />
                <span className="flex-1">
                  {upcoming[0].subject} · {upcoming[0].title}
                </span>
                <small>{dateLabel(upcoming[0].targetDate)}</small>
              </button>
            )}
          </section>
          <section className="nn-card">
            <div className="nn-line mb-2">
              <h3>Mis materias</h3>
              <button className="p-2" aria-label="Añadir materia" onClick={() => M({ type: 'draft' })}>
                <Plus size={18} />
              </button>
            </div>
            {subjects.map((x) => {
              const Icon = icon(x);
              return (
                <button
                  key={x.id}
                  className="nn-course w-full py-2 text-left"
                  style={{ '--ink': ink(x.id) }}
                  onClick={() => course(x)}
                >
                  <span className="nn-line">
                    <span className="flex gap-2 items-center font-semibold">
                      <Icon size={17} color={ink(x.id)} />
                      {x.name}
                    </span>
                    <small>{progress(x)}%</small>
                  </span>
                  <progress aria-label={x.name} max={100} value={progress(x)} />
                </button>
              );
            })}
            {!subjects.length && <p>Las materias de tus exámenes aparecerán aquí.</p>}
            {a.subjects
              .filter((x) => x.archived)
              .map((x) => (
                <button className="nn-row" key={x.id} onClick={() => save({ ...x, archived: false })}>
                  Recuperar {x.name}
                </button>
              ))}
          </section>
        </aside>
      </div>
      {modal && (
        <Sheet
          key={modal.type}
          title={
            {
              draft: s ? 'Ampliar temario' : 'Nueva materia',
              course: s?.name,
              task: u?.label,
              settings: 'Disponibilidad semanal',
              rename: 'Editar materia',
              history: 'Registro de estudio',
              edit: 'Editar objetivo',
            }[modal.type] || 'Neural'
          }
          close={close}
        >
          {modal.type === 'settings' && (
            <Availability
              values={a.availability}
              save={(availability) => {
                update((state) => ({ ...state, availability }));
                close();
              }}
            />
          )}
          {modal.type === 'draft' && (
            <PlanDraft
              subject={s}
              subjects={a.subjects}
              onExisting={course}
              onSave={(x, availability) => {
                update((state) =>
                  applyAcademic(availability ? { ...state, availability } : state, { type: 'subject', value: x }),
                );
                course(x);
              }}
            />
          )}
          {modal.type === 'history' &&
            (a.credits.findLast((x) => x.unitId === modal.entry.unitId) === modal.entry ? (
              <Feedback academic={a} update={update} entry={modal.entry} onDone={close} />
            ) : (
              <p>Hay una sesión posterior de este tema. Corrige la más reciente.</p>
            ))}
          {modal.type === 'course' && s && (
            <>
              <div className="nn-line">
                <small>Avance del curso · {progress(s)}%</small>
                <button className="nn-btn" onClick={() => M({ ...modal, type: 'rename' })}>
                  Renombrar
                </button>
              </div>
              <progress max={100} value={progress(s)} aria-label="Avance" />
              <div className="nn-line mt-5">
                <h3>Exámenes</h3>
                <button
                  className="nn-btn"
                  onClick={() => {
                    close();
                    openExam(s);
                  }}
                >
                  <Plus size={16} />
                  Nuevo examen
                </button>
              </div>
              {exams
                .filter((e) => e.subjectId === s.id)
                .map((e) => (
                  <button
                    className="nn-row"
                    key={e.id}
                    onClick={() => {
                      close();
                      openExam(s, e);
                    }}
                  >
                    <Flag size={16} />
                    {e.title}
                    <small>
                      {dateLabel(e.targetDate)} · {e.units.filter((t) => t.status === 'covered').length}/
                      {e.units.length} temas
                    </small>
                    <ChevronRight size={16} />
                  </button>
                ))}
              <div className="nn-line mt-6">
                <h3>Plan de estudio</h3>
                <button className="nn-btn" onClick={() => M({ ...modal, type: 'draft' })}>
                  <Plus size={16} />
                  Temas
                </button>
              </div>
              {s.units.map((x) => (
                <button className="nn-row" key={x.id} onClick={() => detail({ subjectId: s.id, unitId: x.id })}>
                  <div>
                    <b>{x.label}</b>
                    <small>
                      {x.review ? 'Próximo repaso · ' + x.review : x.status === 'covered' ? 'Estudiado' : sourceLabel(x.source)}{' '}
                      · {Math.ceil(x.remaining ?? x.minutes)} min · {MASTERY_LABELS[x.mastery] || MASTERY_LABELS['sin-evaluar']}
                    </small>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))}
              <h3 className="mt-5 mb-2">Tu valoración por tema (opcional)</h3>
              <p className="text-sm mb-2">Sin valorar queda «Sin evaluar», con prioridad intermedia. Puedes cambiarlo cuando quieras.</p>
              {s.units.map((x) => (
                <label key={'m-' + x.id} className="!grid grid-cols-2 items-center">
                  {x.label}
                  <select
                    aria-label={`Valoración de ${x.label}`}
                    value={x.mastery || 'sin-evaluar'}
                    onChange={(e) => update((state) => setMastery(state, x.id, e.target.value))}
                  >
                    {Object.entries(MASTERY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
              ))}
              {s.legacy &&
                subjects
                  .filter((x) => x.id !== s.id)
                  .map((x) => (
                    <button
                      className="nn-row"
                      key={x.id}
                      onClick={() => {
                        if (
                          !confirm(
                            'Vincular los exámenes de ' +
                              s.name +
                              ' a ' +
                              x.name +
                              ' y compartir los temas del mismo nombre. ¿Continuar?',
                          )
                        )
                          return;
                        update((state) =>
                          exams
                            .filter((e) => e.subjectId === s.id)
                            .reduce((acc, e) => joinExam(acc, e, x.id), state),
                        );
                        course(x);
                      }}
                    >
                      Vincular a {x.name}
                    </button>
                  ))}
              <button
                className="nn-btn mt-5"
                onClick={() => {
                  save({ ...s, archived: !s.archived });
                  close();
                }}
              >
                {s.archived ? 'Recuperar' : 'Archivar materia'}
              </button>
            </>
          )}
          {modal.type === 'rename' && s && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = e.target.titleField.value.trim();
                if (!name || a.subjects.some((x) => x.id !== s.id && canonical(x.name) === canonical(name)))
                  return alert('Escribe un nombre distinto.');
                save({ ...s, name });
                course(s);
              }}
            >
              <label>
                Nombre
                <input name="titleField" defaultValue={s.name} maxLength={100} required />
              </label>
              <p>El nombre también cambia en Exámenes y Flow.</p>
              <button className="nn-main mt-4">Guardar cambios</button>
            </form>
          )}
          {modal.type === 'task' && u && (
            <>
              <p>{u.objective || 'Estudia este tema y explica un ejemplo.'}</p>
              <small className="my-3">
                {s.name} · {sourceLabel(u.source)}
              </small>
              {!!u.after?.length && (
                <p className="mb-3">
                  Antes de estudiar este tema, revisa{' '}
                  {u.after
                    .map((id) => s.units.find((x) => x.id === id)?.label)
                    .filter(Boolean)
                    .join(', ')}
                  .
                </p>
              )}
              <div className="flex gap-2 flex-wrap">
                <button
                  className="nn-main"
                  onClick={() => startNow({ ...modal, subject: s.name, label: u.label })}
                >
                  Iniciar Flow
                </button>
                <button className="nn-btn" onClick={() => M({ ...modal, type: 'edit' })}>
                  Editar objetivo
                </button>
              </div>
              <label>
                Reservar o mover a
                <select
                  value={a.reservations.find((r) => r.unitId === u.id)?.date || ''}
                  onChange={(e) => reserve(u.id, e.target.value)}
                >
                  <option value="">Automático</option>
                  {days.map((d) => (
                    <option key={d.key} value={d.key} disabled={!d.capacity || d.key >= modal.deadline}>
                      {dateLabel(d.date)}
                    </option>
                  ))}
                </select>
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const block = {
                    unitId: u.id,
                    subjectId: s.id,
                    label: u.label,
                    seconds: Number(e.target.minutes.value) * 60,
                    time: Date.now(),
                    external: true,
                    blockId: makeId('external'),
                  };
                  update((state) => credit(state, block));
                  close();
                  D(0);
                }}
              >
                <label>
                  Minutos estudiados fuera de Flow
                  <input
                    type="number"
                    name="minutes"
                    required
                    min={1}
                    max={1440}
                    defaultValue={profile.focusMinutes}
                  />
                </label>
                <button className="nn-btn">Registrar estudio sin recompensas</button>
              </form>
              <button className="nn-row" onClick={() => course(s)}>
                Ver materia
                <ChevronRight size={16} />
              </button>
            </>
          )}
          {modal.type === 'edit' && u && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.target;
                const label = f.topic.value.trim();
                if (!label || s.units.some((x) => x.id !== u.id && canonical(x.label) === canonical(label)))
                  return alert('Usa un nombre de tema único.');
                save({
                  ...s,
                  units: s.units.map((x) =>
                    x === u
                      ? {
                          ...u,
                          label,
                          objective: f.actionText.value,
                          minutes: +f.duration.value,
                          remaining: +f.duration.value,
                          excluded: f.exclude.checked,
                        }
                      : x,
                  ),
                });
                course(s);
              }}
            >
              <label>
                Tema
                <input name="topic" defaultValue={u.label} required maxLength={160} />
              </label>
              <label>
                Objetivo
                <textarea name="actionText" defaultValue={u.objective} required maxLength={420} />
              </label>
              <label>
                Minutos pendientes
                <input
                  name="duration"
                  type="number"
                  min={5}
                  max={600}
                  required
                  defaultValue={u.remaining || u.minutes}
                />
              </label>
              <label>
                <input type="checkbox" name="exclude" defaultChecked={u.excluded} /> Excluir de la agenda
              </label>
              <button className="nn-main">Guardar objetivo</button>
            </form>
          )}
        </Sheet>
      )}
    </div>
  );
}

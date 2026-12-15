import React, { useState } from 'react';
import { Upload, ListPlus, Sparkles, ArrowUp, Trash2 } from 'lucide-react';
import { canonical } from '../domain/academic';
import { createUnit, makeId } from '../domain/scope';
import { draftSyllabus, validatePlan } from '../domain/syllabus';
import { extractMaterials } from '../domain/materials';

const ai = typeof __REVIEW__ !== 'undefined' && __REVIEW__;
export function PlanDraft({ subject, subjects, onSave, onExisting }) {
  const [name, N] = useState(subject?.name || ''),
    [level, L] = useState(subject?.level || 'Universidad');
  const [text, T] = useState(''),
    [parts, P] = useState([]),
    [mode, M] = useState(0);
  const [error, E] = useState(''),
    [busy, B] = useState(false),
    [draft, D] = useState(null);
  const [saved, stash] = useState(null);
  const [availability, setAvailability] = useState(60);
  const [notice, A] = useState('');
  const existing = subjects.find((s) => canonical(s.name) === canonical(name));
  const fragments = [
    ...parts.filter((p) => p.selected),
    ...(text.trim() ? [{ text: text.trim(), source: 'Temario propio' }] : []),
  ];
  const size = fragments.reduce((sum, p) => sum + p.text.length, 0);
  const duplicate = !subject && existing;
  async function load(files) {
    B(true);
    try {
      const { valid, errors } = await extractMaterials(Array.from(files));
      if (valid.length) P(valid.map((x) => ({ ...x, selected: true })));
      E(errors.join(' '));
    } finally {
      B(false);
    }
  }
  async function propose(remote) {
    B(true);
    E('');
    A('');
    try {
      let units;
      if (remote) {
        const response = await fetch('/api/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic: name.trim(), level, fragments: fragments.map((f) => f.text) }),
          signal: AbortSignal.timeout(50000),
        });
        if (response.status === 429) return E('Hay mucha actividad. Inténtalo más tarde o usa el borrador local.');
        if (response.status === 413) return E('Selecciona menos texto para generar tu plan.');
        if (response.ok) A('Plan personalizado con Qwen. Revisa los temas y ajusta el tiempo antes de guardarlo.');
        if (!response.ok) throw Error();
        units = validatePlan(await response.json(), fragments.length).map((u) => ({
          ...u,
          source: fragments[u.source]?.source || 'Sugerencia de Neural',
        }));
      } else {
        const result = draftSyllabus({ name, level, fragments });
        units = result.units;
        A(
          result.provisional
            ? 'Plan provisional. Personaliza estos temas o usa IA para obtener un programa específico.'
            : fragments.length
              ? 'Borrador por líneas. Se omitieron ' +
                result.skipped +
                ' líneas vacías, duplicadas o de más de 160 caracteres.'
              : 'Plan estándar editable.',
        );
      }
      if (!units.length) return E('Pega un tema por línea, de hasta 160 caracteres.');
      if (units.length > 120)
        return E('Se detectaron más de 120 líneas. Selecciona menos páginas o resume los temas.');
      const ids = units.map(
        (u) => subject?.units.find((x) => canonical(x.label) === canonical(u.label))?.id || makeId('unit'),
      );
      D(units.map((u, i) => ({ ...u, id: ids[i], after: u.after.map((n) => ids[n]) })));
    } catch {
      E(
        'No se pudo generar el plan. Conservamos los datos para que puedas volver a intentar o preparar el borrador local.',
      );
    } finally {
      B(false);
    }
  }
  function save() {
    const known = subject?.units || [];
    const added = draft.filter((u) => !known.some((x) => canonical(x.label) === canonical(u.label)));
    if (
      !added.length ||
      added.some((u) => !u.label.trim() || !u.objective.trim() || u.minutes < 5 || u.minutes > 600) ||
      new Set(added.map((u) => canonical(u.label))).size !== added.length
    )
      return E('Añade temas distintos con una acción y entre 5 y 600 minutos.');
    const ids = new Set(known.map((u) => u.id));
    const units = added.map((u) => {
      const id = ids.has(u.id) ? makeId('unit') : u.id;
      const after = u.after.filter((x) => ids.has(x));
      ids.add(id);
      return { ...createUnit(u.label), ...u, id, after, label: u.label.trim() };
    });
    onSave(
      { ...subject, id: subject?.id || makeId('course'), name: name.trim(), level, units: [...known, ...units] },
      subjects.length
        ? null
        : [availability, availability, availability, availability, availability, availability, 0],
    );
  }
  const update = (i, patch) => D(draft.map((u, j) => (i === j ? { ...u, ...patch } : u)));
  return (
    <div className="space-y-4">
      {!draft ? (
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          {saved && (
            <button
              className="nn-btn"
              onClick={() => {
                D(saved.units);
                N(saved.name);
                L(saved.level);
                A(saved.notice);
                E('');
              }}
            >
              Retomar borrador · {saved.name}
            </button>
          )}
          <label>
            Materia
            <input
              maxLength={100}
              readOnly={!!subject}
              placeholder="Ej. Cálculo diferencial"
              value={name}
              onChange={(e) => {
                N(e.target.value);
              }}
            />
          </label>
          {duplicate ? (
            <button className="nn-row" onClick={() => onExisting(existing)}>
              Abrir {existing.name} · Ya está en tus materias
            </button>
          ) : (
            <>
              <label>
                Nivel
                <select
                  value={level}
                  onChange={(e) => {
                    L(e.target.value);
                  }}
                >
                  {['Universidad', 'Secundaria', 'Técnico', 'Posgrado', 'Otro'].map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              {!subjects.length && (
                <label>
                  Minutos al día de lunes a sábado
                  <select value={availability} onChange={(e) => setAvailability(+e.target.value)}>
                    {[30, 60, 90, 120, 180, 240].map((n) => (
                      <option key={n} value={n}>
                        {n} min
                      </option>
                    ))}
                  </select>
                  <small>El domingo queda libre. Puedes personalizar cada día en Ajustar.</small>
                </label>
              )}
              <p>¿Tienes el syllabus o apuntes de clase?</p>
              <div className="flex flex-wrap gap-2">
                {[Upload, ListPlus, Sparkles].map((Icon, i) => (
                  <button key={i} aria-pressed={mode === i} className="nn-btn" onClick={() => M(i)}>
                    <Icon size={16} />
                    {['Material', 'Escribir temas', 'Sin archivos'][i]}
                  </button>
                ))}
              </div>
              {mode === 0 && (
                <label>
                  PDF, PPTX, DOCX o TXT · hasta 5 archivos y 20 MB
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.pptx,.docx,.txt"
                    onChange={(e) => load(e.target.files)}
                  />
                </label>
              )}
              {mode === 2 && !size && <p>Usa el nombre de la materia para preparar un programa editable.</p>}
              {parts.length > 0 && (
                <div className="max-h-52 overflow-auto">
                  {parts.map((p, i) => (
                    <div key={i}>
                      <label>
                        <input
                          type="checkbox"
                          checked={p.selected}
                          onChange={() => {
                            P(parts.map((x, j) => (i === j ? { ...x, selected: !x.selected } : x)));
                          }}
                        />{' '}
                        {p.source}
                      </label>
                      <details>
                        <summary>Ver texto</summary>
                        <p className="whitespace-pre-wrap">{p.text}</p>
                      </details>
                    </div>
                  ))}
                </div>
              )}
              {(mode === 1 || text) && (
                <label>
                  Un tema por línea
                  <textarea
                    value={text}
                    rows={4}
                    onChange={(e) => {
                      T(e.target.value);
                    }}
                  />
                </label>
              )}
              {size > 0 && (
                <p>
                  {fragments.length} fragmentos · {size} caracteres{' '}
                  <button
                    className="text-indigo-300"
                    onClick={() => {
                      T('');
                      P([]);
                    }}
                  >
                    Quitar material
                  </button>
                </p>
              )}
              {ai && (
                <div className="space-y-3">
                  <small>
                    {size
                      ? 'Al crear el plan, Qwen recibirá la materia, el nivel y el texto seleccionado. Los archivos originales se quedan en tu dispositivo.'
                      : 'Qwen usará la materia y el nivel para preparar un plan personalizado.'}
                  </small>
                  {(size > 30000 || fragments.length > 300) && <p>Selecciona hasta 300 fragmentos y 30 000 caracteres.</p>}
                  <button disabled={!name.trim() || size > 30000 || fragments.length > 300}
                    className="nn-main w-full" onClick={() => propose(true)}>
                    <Sparkles size={17}/> Crear plan con IA
                  </button>
                </div>
              )}
              <button disabled={!name.trim()} className={ai ? 'nn-btn w-full' : 'nn-main'} onClick={() => propose(false)}>
                {ai ? 'Preparar borrador sin IA' : size ? 'Preparar borrador local' : 'Crear plan estándar'}
              </button>
            </>
          )}
        </fieldset>
      ) : (
        <>
          <h3>{name} · Revisa tu plan</h3>
          <p>{notice} Los temas existentes conservan su progreso y sus ajustes.</p>
          {draft.map((u, i) => (
            <div className="nn-card space-y-2" key={u.id}>
              <small>
                {u.source}{' '}
                {subject?.units.some((x) => canonical(x.label) === canonical(u.label)) ? '· Ya existe' : '· Nuevo'}
              </small>
              <input
                aria-label="Tema"
                maxLength={160}
                value={u.label}
                onChange={(e) => update(i, { label: e.target.value })}
              />
              <textarea
                aria-label="Objetivo"
                maxLength={420}
                value={u.objective}
                onChange={(e) => update(i, { objective: e.target.value })}
              />
              <label>
                Minutos
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={u.minutes}
                  onChange={(e) => update(i, { minutes: Number(e.target.value) })}
                />
              </label>
              <label>
                Tu valoración (opcional)
                <select
                  aria-label={`Valoración inicial de ${u.label || 'tema'}`}
                  value={u.mastery || 'sin-evaluar'}
                  onChange={(e) => update(i, { mastery: e.target.value === 'sin-evaluar' ? null : e.target.value })}
                >
                  <option value="sin-evaluar">Sin evaluar</option>
                  <option value="no-lo-entiendo">No lo entiendo</option>
                  <option value="tengo-dudas">Tengo dudas</option>
                  <option value="lo-domino">Lo domino</option>
                </select>
              </label>
              <div className="flex gap-2">
                <button
                  className="nn-btn"
                  aria-label="Subir"
                  disabled={!i}
                  onClick={() => {
                    const a = draft.slice();
                    a.splice(i - 1, 0, ...a.splice(i, 1));
                    D(a);
                  }}
                >
                  <ArrowUp size={16} />
                </button>
                <button className="nn-btn" aria-label="Quitar" onClick={() => D(draft.filter((x) => x !== u))}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <div className="flex gap-2 flex-wrap">
            <button
              className="nn-btn"
              onClick={() => {
                stash({ name, level, notice, units: draft });
                D(null);
                E('');
              }}
            >
              Volver
            </button>
            <button
              className="nn-btn"
              onClick={() =>
                D([
                  ...draft,
                  { id: makeId('unit'), label: '', objective: '', minutes: 25, source: 'Manual', after: [] },
                ])
              }
            >
              Añadir tema
            </button>
            <button className="nn-main" onClick={save}>
              Guardar plan
            </button>
          </div>
        </>
      )}
      {busy && <p role="status">Preparando el temario…</p>}
      {error && (
        <p role="alert" className="text-amber-300">
          {error}
        </p>
      )}
    </div>
  );
}

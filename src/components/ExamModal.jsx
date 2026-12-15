import React, { useState, useEffect } from 'react';
import { canonical } from '../domain/academic';
import { X, Plus, Trash2, Check } from 'lucide-react';
import { normalizeExam, createUnit, SCHEMA_VERSION } from '../domain/scope';
import { COLOR_PALETTES } from '../types/exam';
import { DateTimePicker } from './DateTimePicker';
import { Modal } from './ui/Modal';
import { getSubjectTone } from './ui/tokens';

const PRESET_EXAMENES = [
  'Primer Examen',
  'Segundo Examen',
  'Tercer Examen',
  'Examen Final',
  'Examen Práctico',
  'Recuperatorio',
  'Quiz / Control',
];

/**
 * Crear / editar examen (v3). Validación, valores por defecto y forma de guardado
 * son los de v2.12.7; solo cambia la presentación.
 */
export function ExamModal({ isOpen, onClose, onSave, editingExam, courses = [], preset }) {
  const [subject, setSubject] = useState('');
  const [courseId,setCourseId]=useState('');
  const matches=courses.filter(s=>canonical(s.name)===canonical(subject));
  const course=matches.find(s=>s.id===courseId)||(matches.length===1?matches[0]:null);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [classroom, setClassroom] = useState('');
  const [weight, setWeight] = useState('');
  const [color, setColor] = useState('indigo');
  const [notes, setNotes] = useState('');
  const [topics, setTopics] = useState([]);
  const [newTopicText, setNewTopicText] = useState('');
  const [error, setError] = useState('');

  // Helper para convertir fecha a formato datetime-local (YYYY-MM-DDTHH:mm)
  const toLocalISOString = (date) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  useEffect(() => {
    setCourseId(editingExam?.subjectId||preset?.id||'');
    if (editingExam) {
      setSubject(editingExam.subject || '');
      setTitle(editingExam.title || '');
      if (editingExam.targetDate) {
        const d = new Date(editingExam.targetDate);
        setTargetDate(toLocalISOString(d));
      }
      setClassroom(editingExam.classroom || '');
      // Extraer únicamente los dígitos numéricos o decimales de la ponderación guardada (ej. '15%' -> '15')
      setWeight(editingExam.weight ? String(editingExam.weight).replace(/[^0-9.]/g, '').trim() : '');
      setColor(editingExam.color || 'indigo');
      setNotes(editingExam.notes || '');
      setTopics([...normalizeExam(editingExam).units]);
    } else {
      // Valores por defecto para un nuevo examen: dentro de 7 días a las 09:00
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 7);
      defaultDate.setHours(9, 0, 0, 0);

      setSubject(preset?.name||'');
      setTitle('');
      setTargetDate(toLocalISOString(defaultDate));
      setClassroom('');
      // Porcentaje por defecto: 25% (la UI muestra el '%' integrado automáticamente)
      setWeight('25');
      setColor('indigo');
      setNotes('');
      setTopics([]);
    }
    setError('');
    setNewTopicText('');
  }, [editingExam, isOpen]);

  if (!isOpen) return null;

  // Atajos para sumar días a la fecha
  const handleAddDays = (days) => {
    const base = targetDate ? new Date(targetDate) : new Date();
    base.setDate(base.getDate() + days);
    setTargetDate(toLocalISOString(base));
  };

  // Agregar un tema a la lista de estudio
  const handleAddTopic = () => {
    if (!newTopicText.trim()) return;
    // Unidad sin señal: el usuario la añade a mano (el temario oficial es opcional)
    setTopics([...topics, createUnit(newTopicText.trim())]);
    setNewTopicText('');
  };

  const handleRemoveTopic = (id) => {
    setTopics(topics.filter((t) => t.id !== id));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!subject.trim()) {
      setError('Por favor indica la materia.');
      return;
    }
    if(matches.length>1&&!course){setError('Selecciona la materia correspondiente.');return;}
    if (!title.trim()) {
      setError('Por favor indica el nombre del examen (ej. Primer Examen).');
      return;
    }
    if (!targetDate) {
      setError('Por favor selecciona la fecha y hora del examen.');
      return;
    }

    // Normalizar la ponderación: si se especificó número, formatear como porcentaje (ej. 15 -> '15%')
    const cleanWeight = weight ? String(weight).replace(/[^0-9.]/g, '').trim() : '';
    const formattedWeight = cleanWeight ? `${cleanWeight}%` : '';

    const examData = {
      // Al editar, conservar los campos que este formulario no gestiona
      // (gradeSimulation, archived, archivedAt…) para no perderlos al guardar
      ...(editingExam || {}),
      id: editingExam ? editingExam.id : `exam-${Date.now()}`,
      subject: course?.name||subject.trim(),
      subjectId: course?.id,
      title: title.trim(),
      targetDate: new Date(targetDate).toISOString(),
      createdAt: editingExam ? editingExam.createdAt : new Date().toISOString(),
      classroom: classroom.trim(),
      weight: formattedWeight,
      color,
      notes: notes.trim(),
      units: topics,
      signals: editingExam ? normalizeExam(editingExam).signals : [],
      schemaVersion: SCHEMA_VERSION,
      completed: editingExam ? editingExam.completed : false,
    };
    delete examData.topics;

    onSave(examData);
    onClose();
  };

  const label = 'text-sm font-medium text-text-primary';
  const input =
    'w-full h-11 px-3.5 rounded-xl bg-surface-base border border-subtle text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';
  const chip = (active = false) =>
    `px-3 py-1 rounded-full text-xs font-medium border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
      active ? 'bg-accent-soft border-indigo-500/40 text-text-primary' : 'border-subtle text-text-secondary hover:text-text-primary hover:border-border-strong'
    }`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} labelledBy="exam-modal-title" size="lg" closeOnBackdrop={false} closeOnEscape={false}>
      <form onSubmit={handleSubmit} className="flex flex-col">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 pt-6 pb-5 border-b border-subtle">
          <div>
            <h3 id="exam-modal-title" className="text-xl font-semibold text-text-primary">
              {editingExam ? 'Editar examen' : 'Nuevo examen'}
            </h3>
            <p className="mt-1 text-sm text-text-secondary">Solo la materia, el nombre y la fecha son obligatorios.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 sm:px-7 py-6 flex flex-col gap-8">
          {error && (
            <p role="alert" className="text-sm text-text-primary border-l-2 border-urgency-critical pl-3.5 py-1 enter">
              {error}
            </p>
          )}

          {/* ===== Lo esencial ===== */}
          <section className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label htmlFor="exam-subject" className={label}>
                Materia
              </label>
              <input
                id="exam-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ej. Cálculo II, Física Mecánica, Algoritmos"
                required
                className={input}
              />
              {courses.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {courses.map((s,i) => (
                    <button type="button" key={s.id} onClick={() => {setSubject(s.name);setCourseId(s.id)}} className={chip(course?.id===s.id)}>
                      {s.name}{courses.filter(x=>canonical(x.name)===canonical(s.name)).length>1?' · '+(i+1):''}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="exam-title" className={label}>
                Nombre del examen
              </label>
              <input
                id="exam-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Primer Examen: Límites y Continuidad"
                required
                className={input}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {PRESET_EXAMENES.map((preset) => (
                  <button type="button" key={preset} onClick={() => setTitle(preset)} className={chip(title === preset)}>
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className={label}>Fecha y hora</span>
              <DateTimePicker value={targetDate} onChange={setTargetDate} required />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-text-muted mr-1">Mover</span>
                {[
                  [1, '+1 día'],
                  [3, '+3 días'],
                  [7, '+1 semana'],
                  [14, '+2 semanas'],
                  [30, '+1 mes'],
                ].map(([days, text]) => (
                  <button key={days} type="button" onClick={() => handleAddDays(days)} className={chip()}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* ===== Detalles ===== */}
          <section className="flex flex-col gap-5 pt-6 border-t border-subtle">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="exam-classroom" className={label}>
                  Aula o lugar
                </label>
                <input
                  id="exam-classroom"
                  type="text"
                  value={classroom}
                  onChange={(e) => setClassroom(e.target.value)}
                  placeholder="Ej. Aula 204, Laboratorio 3, Zoom"
                  className={input}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="exam-weight" className={label}>
                  Peso en la nota final
                </label>
                <div className="relative">
                  <input
                    id="exam-weight"
                    type="text"
                    inputMode="decimal"
                    value={weight}
                    onChange={(e) => {
                      const val = e.target.value;
                      // Limpiar cualquier caracter que no sea dígito o punto
                      const clean = val.replace(/[^0-9.]/g, '');
                      // Permitir a lo sumo un punto decimal
                      const parts = clean.split('.');
                      const sanitized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : clean;
                      // Clampeo a máximo 100%
                      if (sanitized !== '' && parseFloat(sanitized) > 100) {
                        setWeight('100');
                      } else {
                        setWeight(sanitized);
                      }
                    }}
                    placeholder="25"
                    className={`${input} pr-9 tabular`}
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-text-muted pointer-events-none">%</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['10', '15', '20', '25', '30', '35', '40'].map((pct) => (
                    <button type="button" key={pct} onClick={() => setWeight(pct)} className={`${chip(weight === pct)} tabular`}>
                      {pct}%
                    </button>
                  ))}
                  {weight && (
                    <button type="button" onClick={() => setWeight('')} title="Limpiar ponderación" className={chip()}>
                      Sin peso
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className={label}>Color de la materia</span>
              <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Color de la materia">
                {COLOR_PALETTES.map((col) => {
                  const tone = getSubjectTone(col.id);
                  const active = color === col.id;
                  return (
                    <button
                      type="button"
                      key={col.id}
                      role="radio"
                      aria-checked={active}
                      aria-label={tone.name}
                      title={tone.name}
                      onClick={() => setColor(col.id)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                        active ? 'scale-110' : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{
                        background: tone.hex,
                        boxShadow: active ? `0 0 0 2px var(--color-surface-card), 0 0 0 4px ${tone.hex}` : undefined,
                      }}
                    >
                      {active && <Check className="w-4 h-4 text-[#0b0f16]" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {!!course?.units.length && <div className="flex flex-wrap gap-2">
            <p className="w-full text-sm">Selecciona los temas de {course.name}</p>
            {course.units.map(unit=>{
              const selected=topics.find(t=>canonical(t.label)===canonical(unit.label));
              return <button key={unit.id} type="button" aria-pressed={!!selected} className={chip(!!selected)}
                onClick={()=>selected?handleRemoveTopic(selected.id):setTopics([...topics,{...createUnit(unit.label),academicId:unit.id,status:unit.status,coveredAt:unit.coveredAt}])}>
                {selected?'✓ ':''}{unit.label}</button>
            })}
          </div>}
          {/* ===== Temario ===== */}
          <section className="flex flex-col gap-3 pt-6 border-t border-subtle">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="exam-new-topic" className={label}>
                Temas <span className="font-normal text-text-muted">(opcional)</span>
              </label>
              <span className="text-xs text-text-muted tabular">
                {topics.length} {topics.length === 1 ? 'tema' : 'temas'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                id="exam-new-topic"
                type="text"
                value={newTopicText}
                onChange={(e) => setNewTopicText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTopic();
                  }
                }}
                placeholder="Escribe un tema y pulsa Enter"
                className={`${input} flex-1 min-w-0`}
              />
              <button
                type="button"
                onClick={handleAddTopic}
                className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                <Plus className="w-4 h-4" />
                Añadir
              </button>
            </div>
            {topics.length > 0 && (
              <ol className="max-h-56 overflow-y-auto">
                {topics.map((t, idx) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5 border-t border-subtle enter">
                    <span className="w-6 text-xs text-text-muted tabular text-right shrink-0">{idx + 1}</span>
                    <span className="flex-1 min-w-0 text-sm text-text-primary">{t.label}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTopic(t.id)}
                      aria-label={`Quitar tema: ${t.label}`}
                      className="p-1.5 rounded-md text-text-muted hover:text-urgency-critical transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* ===== Notas ===== */}
          <section className="flex flex-col gap-2 pt-6 border-t border-subtle">
            <label htmlFor="exam-notes" className={label}>
              Notas <span className="font-normal text-text-muted">(material permitido, recordatorios…)</span>
            </label>
            <textarea
              id="exam-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Calculadora científica permitida, llevar DNI"
              className="w-full px-3.5 py-3 rounded-xl bg-surface-base border border-subtle text-sm text-text-primary placeholder:text-text-muted resize-y transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            />
          </section>
        </div>

        {/* Acciones */}
        <div className="sticky bottom-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 px-5 sm:px-7 py-4 border-t border-subtle bg-surface-card rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-accent hover:bg-indigo-500 text-white transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
          >
            {editingExam ? 'Guardar cambios' : 'Crear examen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

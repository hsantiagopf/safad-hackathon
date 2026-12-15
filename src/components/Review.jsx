import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, Network, CircleCheck, CircleAlert, Circle, Sparkles, BookOpen } from 'lucide-react';
import { sample, recommend, validateMap, parent } from '../domain/neural';

const enabled = typeof __REVIEW__ !== 'undefined' && __REVIEW__;
const action = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 py-3 rounded-control bg-linear-to-r from-flow-from to-flow-to font-bold text-surface-base enabled:hover:brightness-110 disabled:opacity-60';
const input = 'mt-2 block min-h-11 w-full rounded-control border border-border-control bg-surface-base px-3 text-base';
const panel = 'min-w-0 rounded-card border border-border-strong bg-surface-card p-4 sm:p-6';
const layout = 'grid items-center gap-5 @min-[800px]:grid-cols-2 @min-[800px]:gap-10';
export function Review({ units, standalone = false }) {
  const [start, setStart] = useState(0);
  const [nodes, setNodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [id, setId] = useState('');
  const [access, setAccess] = useState('');
  const [custom, setCustom] = useState('');
  const selected = units.find(u => String(u.id) === id) || units.find(u => u.needsReview) || units[0];
  const topic = selected?.label || custom.trim();
  async function generate() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch('/api/review', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Safad-Key': access.trim() },
        body: JSON.stringify({ topic }), signal: AbortSignal.timeout(50000),
      });
      if (res.status === 403) return setError('Clave de acceso incorrecta.');
      if (!res.ok) throw new Error();
      setNodes(validateMap(await res.json()));
    } catch { setError('No se pudo crear el mapa. Vuelve a intentarlo o prueba el ejemplo local.'); }
    finally { setBusy(false); }
  }
  function openExample(index) {
    setStart(index);
    setNodes(sample);
    setError(false);
  }

  return <section aria-label="Safad Neural" className={'@container text-sm text-text-primary [overflow-wrap:anywhere] [&_button:enabled]:cursor-pointer [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-indigo-300 ' + (standalone ? '' : 'rounded-card border border-border-strong bg-surface-base p-3')}>
    {!standalone && <h3 className="mb-4 flex items-center gap-2 font-bold"><Network size={18} className="text-indigo-300" />Safad Neural</h3>}
    {nodes ? <MapPractice nodes={nodes} start={start} close={() => { setNodes(null); setStart(0); }} /> : <>
      <div className={layout}>
        <div className="space-y-4">
          <h2 className="text-2xl font-bold tracking-tight @min-[800px]:text-4xl">¿Qué necesitas repasar?</h2>
          <p className="max-w-md leading-relaxed text-text-secondary @min-[800px]:text-base">Responde cinco preguntas sobre la regla de la cadena y descubre qué concepto practicar en tu próximo Pomodoro.</p>
          <button type="button" disabled={busy} className={action} onClick={() => openExample(0)}>Probar con cálculo <ArrowRight size={17} /></button>
        </div>
        <ConceptMap nodes={sample} select={openExample} busy={busy} />
      </div>
      {enabled && <form className={panel + ' mt-6 space-y-4'} onSubmit={e => { e.preventDefault(); if (!busy && topic && topic.length <= 160 && (!import.meta.env.PROD || access.trim())) generate(); }}>
        <h3 className="flex items-center gap-2 text-base font-bold"><Sparkles size={18} className="text-indigo-300" />Crea tu propio mapa</h3>
        <div className="grid gap-4 @min-[640px]:grid-cols-2">
          <label>Tema del mapa
            {selected ? <select className={input} value={selected.id} disabled={busy} onChange={e => setId(e.target.value)}>
              {units.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select> : <input className={input} maxLength={160} disabled={busy}
              placeholder="Ej. Funciones compuestas" value={custom} onChange={e => setCustom(e.target.value)} />}
          </label>
          {import.meta.env.PROD && <label>Clave de acceso a Neural
            <input type="password" autoComplete="off" disabled={busy} className={input} value={access} onChange={e => setAccess(e.target.value)} />
          </label>}
        </div>
        <p className="text-sm text-text-secondary">Solo se envía el título a Amazon Bedrock. Puede generar cargos. Las respuestas quedan en esta vista.</p>
        {topic.length > 160 ? <p>Elige un título de hasta 160 caracteres.</p> :
          <button type="submit" className={action} disabled={busy || !topic || (import.meta.env.PROD && !access.trim())}>{busy ? 'Creando mapa…' : 'Generar mapa con IA'}</button>}
        {error && <p role="alert" className="text-rose-300">{error}</p>}
      </form>}
    </>}
  </section>;
}

const states = [
  [Circle, 'Por explorar', 'text-text-secondary'],
  [CircleCheck, 'Acierto', 'text-emerald-300'],
  [CircleAlert, 'Repasar', 'text-amber-300'],
];

function ConceptMap({ nodes, select, index, answers = {}, busy }) {
  const preview = index == null;
  return <div className="min-w-0">
    <div className="mb-4 flex items-center gap-2 font-semibold">
      <Network size={17} className="text-indigo-300" />Mapa de conceptos
      <span className="ml-auto text-xs font-normal text-text-secondary">{nodes === sample ? 'Ejemplo local' : 'Generado con IA'}</span>
    </div>
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 rounded-card border border-border-strong bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.18),transparent_75%)] p-3 @min-[460px]:gap-x-5 @min-[460px]:p-6">
      {nodes.map((n,i) => {
        const [Icon, label, color] = states[answers[i] == null ? 0 : answers[i] === n.correct ? 1 : 2];
        const active = i === index || (preview && !i);
        return <div className={'relative flex min-w-0 ' + (i === 0 ? 'col-span-2 w-2/3 justify-self-center' : '')} key={i}>
          {i > 0 && <span aria-hidden="true" className={'absolute border-indigo-400/60 ' + (i === 1 ? 'left-1/2 w-[calc(50%+0.75rem)] -top-3 h-3 rounded-tl-xl border-t border-l' : i === 2 ? 'right-1/2 w-[calc(50%+0.75rem)] -top-3 h-3 rounded-tr-xl border-t border-r' : 'left-1/2 -top-6 h-6 border-l')} />}
          <button type="button" disabled={busy} aria-pressed={preview ? undefined : i === index}
            className={'relative w-full rounded-control border px-1.5 py-3 text-[13px] font-semibold hover:border-indigo-300 @min-[460px]:py-4 @min-[460px]:text-sm ' +
              (active ? 'border-indigo-400 bg-indigo-950 ring-2 ring-indigo-400/20' : 'border-border-control bg-surface-subtle')}
            onClick={() => select(i)}>
            {i === 0 && <span aria-hidden='true' className='absolute top-full left-1/2 h-3.5 border-l border-indigo-400/60' />}{n.label}
            <span className={'mt-1 flex items-center justify-center gap-1 text-xs font-normal ' + (preview ? 'text-indigo-300' : color)}>
              {preview ? <>Explorar <ArrowRight size={13} /></> : <><Icon size={13} />{label}</>}
            </span>
          </button>
        </div>;
      })}
    </div>
  </div>;
}

function MapPractice({ nodes, start, close }) {
  const [index, select] = useState(start);
  const [answers, setAnswers] = useState({});
  const next = recommend(nodes, answers);
  const node = nodes[index];
  const count = Object.keys(answers).length;
  const answered = answers[index] != null;
  const correct = answers[index] === node.correct;
  const question = React.useRef(null);
  const feedback = React.useRef(null);
  React.useEffect(() => {
    question.current.focus({ preventScroll: true });
    question.current.parentElement.scrollIntoView({ block: 'nearest' });
  }, [index]);
  React.useEffect(() => {
    if (answered) feedback.current.scrollIntoView({ block: 'nearest' });
  }, [answered, index]);

  return <>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4">
      <button type="button" className="flex min-h-11 items-center gap-2 text-text-secondary hover:text-white" onClick={close}><ArrowLeft size={16} />Cerrar mapa</button>
      <div className="flex items-center gap-3 text-xs text-text-secondary" role="status">
        {count} de 5 explorados
        <span className="flex gap-1" aria-hidden="true">{nodes.map((_,i) => <span key={i} className={'h-1.5 w-4 rounded-full ' + (i < count ? 'bg-flow-from' : 'bg-border-control')} />)}</span>
      </div>
    </div>
    <div className={layout}>
      <ConceptMap nodes={nodes} answers={answers} index={index} select={select} />
      <div className={panel + ' scroll-mt-20 scroll-mb-16 space-y-4'}>
        <div ref={question} tabIndex={-1} className="outline-none!">
          <p className="mb-2 text-xs font-medium text-indigo-300">{index ? 'Base de ' + nodes[parent[index]].label : 'Tema central'} · {node.label}</p>
          <h3 className="text-lg font-bold tracking-tight @min-[800px]:text-xl">{node.question}</h3>
        </div>
        <div className="space-y-2">
          {node.choices.map((choice,i) => {
            const right = answered && i === node.correct;
            const wrong = !right && answers[index] === i;
            const Icon = right ? CircleCheck : wrong ? CircleAlert : Circle;
            return <button type="button" key={i} disabled={answered}
              aria-label={(right ? 'Correcta, ' : wrong ? 'Incorrecta, ' : '') + (answers[index] === i ? 'tu respuesta, ' : '') + choice}
              className={'flex min-h-12 w-full items-center gap-3 rounded-control border px-4 py-3 text-left font-medium ' +
                (right ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-200' : wrong ? 'border-amber-400/50 bg-amber-400/10 text-amber-200' : 'border-border-strong bg-surface-subtle enabled:hover:border-indigo-400 enabled:hover:bg-surface-elevated disabled:text-text-secondary')}
              onClick={() => setAnswers({ ...answers, [index]: i })}>
              <Icon className="shrink-0" size={17} />{choice}
            </button>;
          })}
        </div>
        <div ref={feedback} role="status" className="scroll-mb-16 space-y-3 leading-relaxed empty:hidden">
          {answered && <>
            <p><strong className={correct ? 'text-emerald-300' : 'text-amber-300'}>{correct ? '¡Correcto! ' : 'Revisa este paso. '}</strong>{node.explanation}</p>
            {next.index < 0 ? <p>¡Cinco aciertos! Intenta explicarlo mañana sin mirar tus apuntes.</p> :
              next.review ? <p className="rounded-control bg-surface-elevated p-3">Para tu próximo Pomodoro, practica <strong>{nodes[next.index].label}</strong> con dos ejercicios nuevos. Después vuelve al tema central.</p> :
              <button type="button" className={action + ' w-full min-w-0'} onClick={() => select(next.index)}><span className="min-w-0">Explorar {nodes[next.index].label}</span><ArrowRight className="shrink-0" size={16} /></button>}
          </>}
        </div>
      </div>
    </div>
    <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-text-secondary"><BookOpen size={16} className="shrink-0" />Contrasta las respuestas con tus apuntes. Al cerrar el mapa se descarta el diagnóstico.</p>
  </>;
}



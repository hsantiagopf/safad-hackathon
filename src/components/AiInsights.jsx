import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { analyze } from './cloudApi.mjs';
import { fingerprint, shouldAnalyze, validateAiResponse } from '../domain/aiAnalysis.js';

/**
 * Análisis IA automático y cacheado (fase 5). Solo para cuentas registradas;
 * si tarda o falla, la recomendación local sigue disponible y no se toca nada.
 */
export function AiInsights({ enabled, cacheKey = 'anon', type, payload, validIds, title, newSessions = 0, onApplyOrganization }) {
  const [result, setResult] = useState(null);
  const [note, setNote] = useState('');
  const fp = useMemo(() => fingerprint(type, payload), [type, payload]);
  const runningFor = useRef(null);
  const localKey = `safad.ai.${cacheKey}.${type}`;

  useEffect(() => {
    if (!enabled) return undefined;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(localKey) || 'null'); } catch { cached = null; }
    if (cached?.fingerprint === fp && cached?.result) { setResult(cached.result); return undefined; }
    const decision = shouldAnalyze({ type, fp, cachedFingerprint: cached?.fingerprint, newSessions });
    if (!decision.run || runningFor.current === fp) return undefined;
    runningFor.current = fp;
    let alive = true;
    analyze(type, payload, fp)
      .then((data) => {
        if (!alive) return;
        const valid = validateAiResponse(type, data, { unitIds: validIds?.unitIds || new Set(), subjectIds: validIds?.subjectIds || new Set() });
        if (!valid) { setNote('La sugerencia de IA no superó la validación local; se conserva tu plan actual.'); return; }
        setResult(valid);
        try { localStorage.setItem(localKey, JSON.stringify({ fingerprint: fp, result: valid, at: Date.now() })); } catch { /* sin caché local */ }
      })
      .catch(() => { if (alive) setNote('La IA no respondió; tu recomendación local sigue activa.'); })
      .finally(() => { runningFor.current = null; });
    return () => { alive = false; };
    // payload se resume en fp; no repetir por identidad de objeto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fp, type]);

  if (!enabled) return null;
  const text = result?.text || result?.reason || (result?.suggestions ? result.suggestions.map((s) => s.label).join(' · ') : '');
  if (!text && !note) return null;
  return (
    <section aria-label={title} className="rounded-2xl border border-indigo-400/25 bg-gradient-to-r from-indigo-500/10 to-transparent px-5 py-4">
      <p className="flex items-center gap-2 font-semibold text-sm text-indigo-200"><Sparkles size={16} /> {title}</p>
      {text && <p className="text-sm text-text-secondary mt-2 leading-relaxed">{text}</p>}
      {note && <p className="text-xs text-text-muted mt-2">{note}</p>}
      {result?.suggestions && onApplyOrganization && (
        <button type="button" onClick={() => onApplyOrganization(result.suggestions)} className="mt-3 px-3.5 py-2 rounded-lg border border-indigo-400/30 text-sm font-semibold text-indigo-200 hover:bg-indigo-400/10 cursor-pointer">
          Revisar sugerencia en el temario
        </button>
      )}
      <p className="text-[11px] text-text-muted mt-2">Sugerencia automática de IA, comprobada localmente. No modifica tus datos por sí sola.</p>
    </section>
  );
}

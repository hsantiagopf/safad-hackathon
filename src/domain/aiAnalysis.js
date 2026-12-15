/**
 * Contrato de análisis con IA (fase 5): tipos, huella estable y validación local.
 * La IA nunca califica al estudiante ni se aplica sin validar referencias.
 */
export const AI_TYPES = ['organization', 'habits', 'conflicts'];
export const AI_CONTRACT_VERSION = 1;

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

export function fingerprint(type, payload) {
  const text = stableStringify({ v: AI_CONTRACT_VERSION, type, payload });
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return `${type}:v${AI_CONTRACT_VERSION}:${h.toString(16)}:${text.length}`;
}

/** ¿Hay que analizar? Sin cambios relevantes reutiliza; hábitos exige sesiones nuevas suficientes. */
export function shouldAnalyze({ type, fp, cachedFingerprint, newSessions = 0 }) {
  if (!AI_TYPES.includes(type)) return { run: false, reason: 'tipo-no-valido' };
  if (cachedFingerprint && cachedFingerprint === fp) return { run: false, reason: 'sin-cambios' };
  if (type === 'habits' && newSessions < 5) return { run: false, reason: 'datos-insuficientes' };
  return { run: true, reason: 'cambios' };
}

const str = (v, n) => typeof v === 'string' && v.trim() && v.length <= n ? v.trim() : null;

/** Valida la respuesta antes de mostrarla/aplicarla. Devuelve null si no es utilizable. */
export function validateAiResponse(type, data, { unitIds = new Set(), subjectIds = new Set() } = {}) {
  if (!data || typeof data !== 'object') return null;
  if (type === 'habits') {
    const text = str(data.text, 300);
    return text ? { text } : null;
  }
  if (type === 'conflicts') {
    if (!unitIds.has(data.unitId) || !str(data.reason, 200)) return null;
    return { unitId: data.unitId, reason: str(data.reason, 200) };
  }
  if (type === 'organization') {
    if (!Array.isArray(data.suggestions) || !data.suggestions.length || data.suggestions.length > 20) return null;
    const suggestions = [];
    for (const s of data.suggestions) {
      const label = str(s?.label, 160);
      if (!label) continue;
      const after = Array.isArray(s.after) ? s.after.filter((id) => unitIds.has(id)).slice(0, 5) : [];
      suggestions.push({ label, objective: str(s.objective, 420) || `Estudia «${label}» y resuelve un ejemplo.`, after, source: subjectIds.has(s.subjectId) ? s.subjectId : null });
    }
    return suggestions.length ? { suggestions } : null;
  }
  return null;
}

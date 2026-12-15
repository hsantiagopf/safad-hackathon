/**
 * Tokens de presentación v3 (solo capa visual).
 *
 * Los ids de color de materia son los mismos que COLOR_PALETTES en src/types/exam.js,
 * así que los datos guardados siguen siendo válidos. Aquí solo se traduce cada id a
 * un tono suave para usarlo como acento (borde, punto, barra), nunca como fondo.
 */

export const SUBJECT_TONES = {
  indigo: { hex: '#8b92f0', name: 'Índigo' },
  emerald: { hex: '#6dc0a0', name: 'Salvia' },
  amber: { hex: '#d6a85e', name: 'Arena' },
  rose: { hex: '#df8a93', name: 'Coral' },
  sky: { hex: '#6fa9d9', name: 'Acero' },
  purple: { hex: '#a993de', name: 'Lavanda' },
  cyan: { hex: '#62b5bd', name: 'Laguna' },
};

export function getSubjectTone(colorId) {
  return SUBJECT_TONES[colorId] || SUBJECT_TONES.indigo;
}

/** Semáforo de urgencia, indexado por getUrgencyLevel().level */
export const URGENCY_TONES = {
  relaxed: { hex: '#5fbf8f', label: 'Con tiempo' },
  soon: { hex: '#c8c25e', label: 'Esta semana' },
  warning: { hex: '#e39a52', label: 'Menos de 3 días' },
  critical: { hex: '#e5636a', label: 'Menos de 24 horas' },
  past: { hex: '#64748b', label: 'Finalizado' },
};

export function getUrgencyTone(level) {
  return URGENCY_TONES[level] || URGENCY_TONES.relaxed;
}

export const pad2 = (n) => String(Math.max(0, n || 0)).padStart(2, '0');

/**
 * Cuenta atrás compacta para tarjetas:
 *   > 1 día  → "6d 14h"
 *   > 1 hora → "18h 42m"
 *   resto    → "42m 10s"
 */
export function formatCompactCountdown(countdown) {
  if (!countdown || countdown.isPast) return '';
  if (countdown.days > 0) return `${countdown.days}d ${pad2(countdown.hours)}h`;
  if (countdown.hours > 0) return `${countdown.hours}h ${pad2(countdown.minutes)}m`;
  return `${countdown.minutes}m ${pad2(countdown.seconds)}s`;
}

/** Vistas principales (fase 4): Hoy · Materias · Flow · Progreso */
export const APP_VIEWS = [
  { id: 'hoy', label: 'Hoy', short: 'Hoy' },
  { id: 'materias', label: 'Materias', short: 'Materias' },
  { id: 'pomodoro', label: 'Flow', short: 'Flow' },
  { id: 'progreso', label: 'Progreso', short: 'Progreso' },
];

/** Accesos heredados equivalentes (Cuentas atrás→Hoy/Materias, Estrategia/Neural→Materias). */
export const VIEW_ALIASES = { countdowns: 'hoy', tools: 'materias', neural: 'materias' };
export function resolveViewId(id) {
  return VIEW_ALIASES[id] || id || 'hoy';
}

/* ---------------------------------------------------------------------------
   POMODORO · ZONA DE LUZ
   --------------------------------------------------------------------------- */

/**
 * Tema visual del temporizador según modo y fase cognitiva
 * (ids de getCognitiveFlowPhase en utils/pomodoro.js).
 * from/to: gradiente del anillo · glow: halo y brillo · text: etiqueta de fase ·
 * ink: color del texto sobre el gradiente (botón con el color de la fase).
 * v3.1: el enfoque se identifica con el índigo-violeta del legacy; sus 3 fases son tonos
 * del mismo color. Las pausas van en verde azulado y azul cielo; el tiempo extra en fucsia.
 */
const PHASE_THEMES = {
  warmup_friction: { from: '#6366f1', to: '#818cf8', glow: '#6366f1', text: '#a5b4fc', ink: '#ffffff', label: 'Calentamiento' },
  deep_flow: { from: '#7c3aed', to: '#a78bfa', glow: '#7c3aed', text: '#c4b5fd', ink: '#ffffff', label: 'Inmersión' },
  consolidation_sprint: { from: '#8b5cf6', to: '#c4b5fd', glow: '#a78bfa', text: '#ddd6fe', ink: '#1e1036', label: 'Sprint' },
  overtime_flow: { from: '#d946ef', to: '#a855f7', glow: '#d946ef', text: '#f0abfc', ink: '#ffffff', label: 'Tiempo extra' },
  shortBreak: { from: '#2dd4bf', to: '#62b5bd', glow: '#2dd4bf', text: '#8ee6d8', ink: '#04211d', label: 'Pausa' },
  longBreak: { from: '#38bdf8', to: '#7dd3fc', glow: '#38bdf8', text: '#bae6fd', ink: '#062030', label: 'NSDR' },
};

export function getPhaseTheme(mode, phaseId, isOvertime) {
  if (mode === 'shortBreak') return PHASE_THEMES.shortBreak;
  if (mode === 'longBreak') return PHASE_THEMES.longBreak;
  if (isOvertime) return PHASE_THEMES.overtime_flow;
  return PHASE_THEMES[phaseId] || PHASE_THEMES.deep_flow;
}

/**
 * Variables CSS de la fase para el sistema visual .flow (index.css):
 * se aplican como style inline en la raíz que deba teñirse con la fase.
 */
export function getPhaseCssVars(theme) {
  const t = theme || PHASE_THEMES.deep_flow;
  return {
    '--phase': t.glow,
    '--phase-2': t.to,
    '--phase-from': t.from,
    '--phase-soft': t.text,
    '--phase-ink': t.ink || '#160d02',
  };
}

/** Fronteras de las 3 fases cognitivas del bloque (getCognitiveFlowPhase usa 22 % y 82 %) */
export const FLOW_PHASE_SEGMENTS = [
  { id: 'warmup_friction', label: 'Calentamiento', start: 0, end: 0.22 },
  { id: 'deep_flow', label: 'Inmersión y Flow', start: 0.22, end: 0.82 },
  { id: 'consolidation_sprint', label: 'Sprint', start: 0.82, end: 1 },
];

/** Rarezas (campo `rarity` de cofres y artefactos) */
export const RARITY_TONES = {
  'Común': { c1: '#86b8ea', c2: '#9aa2f5', rank: 0 },
  'Raro': { c1: '#34d399', c2: '#2dd4bf', rank: 1 },
  'Épico': { c1: '#e879f9', c2: '#8b5cf6', rank: 2 },
  'Legendario': { c1: '#fcd34d', c2: '#f97316', rank: 3 },
};

export function getRarityTone(rarity) {
  return RARITY_TONES[rarity] || RARITY_TONES['Común'];
}

/** Color de la llama según el tier de getComboMultiplier */
export const COMBO_TIER_COLORS = {
  Base: '#94a3b8',
  Calentando: '#fbbf24',
  'En Racha': '#fb923c',
  Imparable: '#fb7185',
  Hiperfoco: '#e879f9',
  'Flow Divino': '#a78bfa',
};

export const formatNumber = (n) => Number(n || 0).toLocaleString('es-ES');

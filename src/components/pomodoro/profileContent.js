/**
 * Contenido de presentación de los perfiles científicos (SCIENTIFIC_TIMER_PROFILES en utils/pomodoro.js).
 * Tres niveles de detalle acordados para el rework v3.1:
 *   1. chip + tip   → vista principal (frase al pasar el ratón o con foco)
 *   2. why          → línea «por qué funciona» del perfil activo
 *   3. evidence     → tarjeta completa en la hoja de ajustes (con el texto científico del legacy)
 * Los textos científicos completos (scienceSummary, scientist, bestFor) siguen en utils/pomodoro.js.
 */

/** Tipos de evidencia: clase CSS (.flow-ev-*) y explicación breve */
export const EVIDENCE_KINDS = {
  strong: {
    className: 'flow-ev-strong',
    label: 'Investigación sobre pausas',
    help: 'Estudios sobre descansos, atención sostenida y consolidación de memoria.',
  },
  observational: {
    className: 'flow-ev-observational',
    label: 'Estudio observacional',
    help: 'Datos reales de uso. Muestra correlación, no causa.',
  },
  practice: {
    className: 'flow-ev-practice',
    label: 'Práctica validada',
    help: 'Técnica muy usada y respaldada por principios conductuales.',
  },
  extrapolated: {
    className: 'flow-ev-extrapolated',
    label: 'Modelo extrapolado',
    help: 'Ritmo descrito en otro contexto (sueño) y aplicado al estudio.',
  },
  custom: {
    className: 'flow-ev-custom',
    label: 'A tu medida',
    help: 'Sin protocolo fijo: tú decides los tiempos.',
  },
};

export const PROFILE_CONTENT = {
  classic_25_5: {
    chip: 'Clásico',
    tip: 'Para arrancar cuando cuesta concentrarse o para repasos cortos.',
    why: 'bloques cortos que bajan la barrera para empezar y mantienen una urgencia positiva.',
    evidence: 'practice',
    evidenceNote: 'Técnica muy extendida. Los estudios sobre pausas la respaldan en general, no el número 25 en concreto.',
  },
  desktime_52_17: {
    chip: 'Flow Óptimo',
    tip: 'Para problemas largos: unos 34 min de Flow después del calentamiento.',
    why: 'supera el calentamiento inicial, deja unos 34 min de Flow y una pausa larga para recargar.',
    evidence: 'observational',
    evidenceNote: 'Sale del patrón de los usuarios más productivos de una app. Es una correlación, no un experimento.',
  },
  ultradian_90_20: {
    chip: 'Ultradiano',
    tip: 'Para inmersión profunda y simulacros de examen.',
    why: 'sigue el ritmo de unos 90 min de actividad y descanso del cuerpo, con 20 min de NSDR.',
    evidence: 'extrapolated',
    evidenceNote: 'El ciclo de 90 min se describió en el sueño. Su efecto en la concentración despierta tiene apoyo limitado.',
  },
  academic_45_15: {
    chip: 'Académico',
    tip: 'Para lectura densa, memorizar y flashcards.',
    why: 'evita saturar la memoria de trabajo y deja una pausa para consolidar lo aprendido.',
    evidence: 'strong',
    evidenceNote: 'El descanso tras aprender mejora la retención en varios estudios. Es la base más sólida de los seis.',
  },
  micro_sprint_15_3: {
    chip: 'Micro-Sprint',
    tip: 'Para días de bloqueo o fatiga: comprometerte solo 15 min.',
    why: 'reduce el compromiso al mínimo; una vez en marcha, seguir cuesta menos.',
    evidence: 'practice',
    evidenceNote: 'Se apoya en la activación conductual: empezar con algo pequeño reduce la evitación.',
  },
  custom: {
    chip: 'Personalizado',
    tip: 'Tus propios tiempos (mínimo 15 min de enfoque).',
    why: 'tus propios tiempos, ajustados a tu cronotipo y a tu nivel de energía.',
    evidence: 'custom',
    evidenceNote: 'Sin protocolo fijo: tú decides los tiempos.',
  },
};

/** Contenido de un perfil; los perfiles guardados por el usuario usan el de «Personalizado» */
export function getProfileContent(profile) {
  const base = PROFILE_CONTENT[profile?.id] || PROFILE_CONTENT.custom;
  const evidence = EVIDENCE_KINDS[base.evidence] || EVIDENCE_KINDS.custom;
  return {
    ...base,
    chip: PROFILE_CONTENT[profile?.id] ? base.chip : profile?.name || base.chip,
    evidenceKind: evidence,
  };
}

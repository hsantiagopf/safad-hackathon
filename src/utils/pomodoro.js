/**
 * Motor Científico de Temporizador Pomodoro, Estado de Flow y Sistema de Recompensas (Neuro-Gamificación)
 * Con Arquitectura Blindada Anti-Trampas (Strict Anti-Cheat & Proof-of-Focus)
 *
 * Fundamentado en:
 * 1. Técnica Pomodoro (Francesco Cirillo, 1987) & Efecto Zeigarnik — Reducción de fricción de activación.
 * 2. Regla 52/17 (Estudio empírico de Draugiem Group / DeskTime) — Equilibrio óptimo de ultraproductividad.
 * 3. Ciclos Ultradianos BRAC 90/20 (Nathaniel Kleitman & protocolos neurobiológicos de Andrew Huberman).
 * 4. Psicología del Estado de Flow (Mihaly Csikszentmihalyi) — Rampa de carga cognitiva de 15-20 min.
 * 5. Condicionamiento Operante y Programas de Refuerzo de Razón Variable (B.F. Skinner) — Retención de hábitos.
 */

export const POMODORO_STORAGE_KEYS = {
  CONFIG: 'safad_pomodoro_flow_config_v2',
  CUSTOM_PROFILES: 'safad_pomodoro_flow_custom_profiles_v2',
  REWARDS_STATE: 'safad_pomodoro_flow_rewards_v2',
};

/**
 * Límites estrictos de integridad (Anti-Cheat)
 */
export const ANTI_CHEAT_LIMITS = {
  MIN_FOCUS_MINUTES: 15, // Mínimo absoluto científico (Micro-Sprint de 15m) para evitar farmeo con bloques de 1 min
  MAX_FOCUS_MINUTES: 180,
  MIN_SHORT_BREAK_MINUTES: 1,
  MAX_SHORT_BREAK_MINUTES: 60,
  MIN_LONG_BREAK_MINUTES: 5,
  MAX_LONG_BREAK_MINUTES: 90,
  MIN_CUSTOM_REWARD_COST: 80, // Costo mínimo de auto-premios para impedir bucles de canje gratuitos
  MAX_REWARDED_MICRO_TASKS_PER_BLOCK: 3, // Máximo de micro-metas bonificadas por bloque completado
  MICRO_TASK_BONUS_COINS: 2,
  MICRO_TASK_BONUS_XP: 8,
};

/**
 * Economía de Cristales v2 (Pomodoro Flow v3.1).
 * Ancla: 1 hora de estudio real ≈ 100 Cristales, para que cada precio se lea en horas de esfuerzo.
 * La v1 (v2.12.7 / v3.0.0) pagaba ~360-510 Cristales por hora y premiaba más los bloques cortos.
 */
export const REWARD_ECONOMY = {
  VERSION: 2,
  CRYSTALS_PER_STUDY_HOUR: 100,
  CRYSTALS_PER_FOCUS_MINUTE: 1, // Sin bono fijo por bloque: una hora vale lo mismo en bloques cortos o largos
  CRYSTALS_PER_OVERTIME_MINUTE: 1, // El tiempo extra cuenta igual que el normal (no incentiva saltarse la pausa)
  MAX_REWARDED_OVERTIME_MINUTES: 30,
  STUDY_HOURS_PER_LEISURE_HOUR: 2, // Precio del tiempo libre: 1 h de ocio = 2 h de estudio
  ARTIFACT_COIN_BONUS_CAP_PCT: 25, // Los artefactos no pueden subir los Cristales más de un +25 % en total
  LEGENDARY_PITY_BLOCKS: 15,
  LEGACY_BALANCE_CONVERSION: 0.25, // Conversión única del saldo de la economía v1
  EXAM_LOCK_DAYS: 3, // Los premios de tiempo libre se bloquean si hay un examen en menos de 3 días
};

/**
 * Tipos de premio real. Cada tipo fija un rango de precio para que el usuario,
 * que es a la vez quien juega y quien pone los precios, no pueda abaratar sus premios.
 */
export const REWARD_TIERS = [
  { id: 'quick', label: 'Gusto rápido', min: 80, max: 200, examples: 'Café, snack, un dulce', cooldownHours: 0, examLock: false },
  { id: 'short_leisure', label: 'Ocio corto', min: 150, max: 400, examples: 'Un episodio, una partida', cooldownHours: 0, examLock: false },
  { id: 'long_leisure', label: 'Ocio largo', min: 400, max: 900, examples: 'Una película, una salida', cooldownHours: 0, examLock: false },
  { id: 'special', label: 'Premio especial', min: 600, max: 1500, examples: 'Comida favorita, una compra pequeña', cooldownHours: 0, examLock: false },
  {
    id: 'free_time',
    label: 'Tiempo libre',
    min: 200,
    max: 1600,
    minHours: 1,
    maxHours: 8,
    durationBased: true,
    examples: 'Tarde o noche sin estudiar',
    cooldownHours: 48,
    examLock: true,
  },
  { id: 'day_off', label: 'Día libre', min: 2000, max: 4000, examples: 'Un día entero sin estudiar', cooldownHours: 168, examLock: true },
];

export function getRewardTier(tierId) {
  return REWARD_TIERS.find((t) => t.id === tierId) || null;
}

/** Precio del tiempo libre según su duración (1 h de ocio = 2 h de estudio ≈ 200 Cristales) */
export function getLeisureCost(hours) {
  const tier = getRewardTier('free_time');
  const safeHours = Math.max(tier.minHours, Math.min(tier.maxHours, Number(hours) || tier.minHours));
  return Math.round(safeHours * REWARD_ECONOMY.STUDY_HOURS_PER_LEISURE_HOUR * REWARD_ECONOMY.CRYSTALS_PER_STUDY_HOUR);
}

/** Horas de estudio equivalentes a un precio en Cristales */
export function studyHoursForCost(cost) {
  return Math.max(0, Number(cost) || 0) / REWARD_ECONOMY.CRYSTALS_PER_STUDY_HOUR;
}

const normalizeText = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/**
 * Propone el tipo de premio a partir del nombre ("día sin estudio" → Día libre).
 * Devuelve null si el nombre no da pistas.
 */
export function suggestRewardTier(title) {
  const t = normalizeText(title);
  if (!t.trim()) return null;
  if (/\b(dia|jornada)\b.*\b(libre|sin estudi\w*|de descanso|off)\b|\bfin(de)? ?de semana\b|\bfinde\b|\bsin estudiar (todo|un) dia\b/.test(t)) {
    return 'day_off';
  }
  if (/\b(noche|tarde|manana|mediodia|rato|horas?)\b.*\b(libre|sin estudi\w*|off)\b|\bsin estudiar\b|\btiempo libre\b|\bdescanso total\b/.test(t)) {
    return 'free_time';
  }
  return null;
}

/** Tipo cuyo rango contiene el precio (o el más cercano). Se usa cuando el nombre no da pistas. */
export function inferTierFromCost(cost) {
  const value = Math.max(0, Math.round(Number(cost) || 0));
  const priced = REWARD_TIERS.filter((t) => !t.durationBased && t.id !== 'day_off');
  const inside = priced.find((t) => value >= t.min && value <= t.max);
  if (inside) return inside.id;
  if (value > priced[priced.length - 1].max) return priced[priced.length - 1].id;
  return priced[0].id;
}

/** Ajusta un precio al rango de su tipo */
export function clampRewardCost(tierId, cost) {
  const tier = getRewardTier(tierId) || REWARD_TIERS[0];
  const value = Math.round(Number(cost) || tier.min);
  return Math.max(tier.min, Math.min(tier.max, value));
}

/**
 * Normaliza un premio del catálogo: asigna tipo y ajusta el precio a su rango.
 * Los premios de tiempo libre con duración se recalculan con la proporción 2:1.
 */
export function normalizeCustomReward(reward = {}) {
  const tierId = getRewardTier(reward.tier)
    ? reward.tier
    : suggestRewardTier(reward.title) || inferTierFromCost(reward.cost);
  const tier = getRewardTier(tierId);
  const normalized = { ...reward, tier: tierId };
  if (tier.durationBased) {
    const hours = Number(reward.hours);
    if (hours > 0) {
      normalized.hours = Math.max(tier.minHours, Math.min(tier.maxHours, hours));
      normalized.cost = getLeisureCost(normalized.hours);
      return normalized;
    }
  }
  normalized.cost = clampRewardCost(tierId, reward.cost);
  return normalized;
}

/**
 * Indica si un premio se puede canjear ahora: tiempo de espera de su tipo
 * y bloqueo de tiempo libre si hay un examen pendiente en menos de EXAM_LOCK_DAYS días.
 */
export function getRewardAvailability(reward, { claimedRewardsHistory = [], exams = [], now = new Date() } = {}) {
  const tier = getRewardTier(reward?.tier) || getRewardTier(normalizeCustomReward(reward || {}).tier);
  const nowMs = now.getTime();

  if (tier?.examLock && Array.isArray(exams)) {
    const limitMs = nowMs + REWARD_ECONOMY.EXAM_LOCK_DAYS * 24 * 3600 * 1000;
    const blocking = exams
      .filter((e) => e && !e.archived && e.targetDate)
      .map((e) => ({ exam: e, at: new Date(e.targetDate).getTime() }))
      .filter(({ at }) => !isNaN(at) && at > nowMs && at <= limitMs)
      .sort((a, b) => a.at - b.at)[0];
    if (blocking) {
      return {
        available: false,
        reason: 'exam',
        blockingExam: blocking.exam,
        unlocksAt: new Date(blocking.at).toISOString(),
      };
    }
  }

  if (tier?.cooldownHours > 0 && Array.isArray(claimedRewardsHistory)) {
    const lastSameTier = claimedRewardsHistory
      .filter((h) => h && h.tier === tier.id && h.claimedAt)
      .map((h) => new Date(h.claimedAt).getTime())
      .filter((t) => !isNaN(t))
      .sort((a, b) => b - a)[0];
    if (lastSameTier) {
      const unlocksAtMs = lastSameTier + tier.cooldownHours * 3600 * 1000;
      if (unlocksAtMs > nowMs) {
        return { available: false, reason: 'cooldown', unlocksAt: new Date(unlocksAtMs).toISOString() };
      }
    }
  }

  return { available: true, reason: null };
}

/** Mensaje para el usuario cuando un premio no se puede canjear */
export function describeRewardLock(availability, now = new Date()) {
  if (!availability || availability.available) return '';
  const unlocks = availability.unlocksAt ? new Date(availability.unlocksAt) : null;
  const hoursLeft = unlocks ? Math.max(1, Math.ceil((unlocks.getTime() - now.getTime()) / 3600000)) : 0;
  const wait = hoursLeft >= 48 ? `${Math.ceil(hoursLeft / 24)} días` : `${hoursLeft} h`;
  if (availability.reason === 'exam') {
    const exam = availability.blockingExam || {};
    const name = exam.subject || exam.title || 'un examen';
    return `📚 Tu examen de ${name} es en ${wait}: guarda este premio para después.`;
  }
  if (availability.reason === 'cooldown') {
    return `⏳ Ya canjeaste un premio de este tipo hace poco. Vuelve a estar disponible en ${wait}.`;
  }
  return '🔒 Este premio no está disponible ahora.';
}

/**
 * Sanitiza los minutos de enfoque dentro del rango científico permitido [15, 180]
 */
export function clampFocusMinutes(mins) {
  const num = Math.round(Number(mins) || 25);
  return Math.max(
    ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES,
    Math.min(ANTI_CHEAT_LIMITS.MAX_FOCUS_MINUTES, num)
  );
}

/**
 * Perfiles de temporizador científicamente comprobados
 */
export const SCIENTIFIC_TIMER_PROFILES = [
  {
    id: 'classic_25_5',
    name: 'Pomodoro Clásico',
    subtitle: '25 min Enfoque • 5 min Pausa',
    badge: 'Anti-Procrastinación',
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    sessionsBeforeLongBreak: 4,
    color: 'indigo',
    icon: 'Flame',
    scientist: 'Francesco Cirillo (1987) & Efecto Zeigarnik',
    scienceSummary:
      'Reduce la barrera psicológica de activación (ínsula anterior). Ideal para vencer la resistencia a empezar y mantener urgencia positiva.',
    bestFor: 'Empezar a estudiar, repasar apuntes, ejercicios cortos o cuando cuesta concentrarse.',
    flowRating: 4,
    xpBonusMultiplier: 1.0,
  },
  {
    id: 'desktime_52_17',
    name: 'Regla 52/17 (Flow Óptimo)',
    subtitle: '52 min Enfoque • 17 min Pausa',
    badge: 'Top 10% Productividad',
    focusMinutes: 52,
    shortBreakMinutes: 17,
    longBreakMinutes: 25,
    sessionsBeforeLongBreak: 3,
    color: 'emerald',
    icon: 'Zap',
    scientist: 'Draugiem Group / Estudio Empírico DeskTime',
    scienceSummary:
      'Supera los ~18 min de calentamiento sináptico y ofrece 34 min de Estado de Flow puro, seguidos de 17 min de desconexión real para recargar glucógeno.',
    bestFor: 'Resolución de problemas matemáticos, programación, talleres y comprensión profunda.',
    flowRating: 5,
    xpBonusMultiplier: 1.15,
  },
  {
    id: 'ultradian_90_20',
    name: 'Ciclo Ultradiano 90/20',
    subtitle: '90 min Enfoque • 20 min NSDR',
    badge: 'Neurociencia Huberman',
    focusMinutes: 90,
    shortBreakMinutes: 20,
    longBreakMinutes: 30,
    sessionsBeforeLongBreak: 2,
    color: 'violet',
    icon: 'Brain',
    scientist: 'Nathaniel Kleitman (BRAC) & Dr. Andrew Huberman',
    scienceSummary:
      'Alineado con el Ciclo Básico de Descanso-Actividad humano (90 min). Maximiza la liberación sostenida de acetilcolina y dopamina en la corteza prefrontal.',
    bestFor: 'Dominar temas complejos desde cero, simulacros de examen e inmersión profunda.',
    flowRating: 5,
    xpBonusMultiplier: 1.3,
  },
  {
    id: 'academic_45_15',
    name: 'Bloque Académico 45/15',
    subtitle: '45 min Enfoque • 15 min Pausa',
    badge: 'Consolidación de Memoria',
    focusMinutes: 45,
    shortBreakMinutes: 15,
    longBreakMinutes: 25,
    sessionsBeforeLongBreak: 4,
    color: 'amber',
    icon: 'BookOpen',
    scientist: 'Mihaly Csikszentmihalyi & Neurobiología Hipocampal',
    scienceSummary:
      'Evita la saturación de la memoria de trabajo y otorga 15 minutos clave para que el hipocampo reproduzca y consolide lo aprendido a velocidad 20x.',
    bestFor: 'Lectura densa, memorización activa (Active Recall), flashcards y síntesis teórica.',
    flowRating: 4,
    xpBonusMultiplier: 1.1,
  },
  {
    id: 'micro_sprint_15_3',
    name: 'Micro-Sprint de Arranque',
    subtitle: '15 min Enfoque • 3 min Pausa',
    badge: 'Cero Fricción Mental',
    focusMinutes: 15,
    shortBreakMinutes: 3,
    longBreakMinutes: 10,
    sessionsBeforeLongBreak: 6,
    color: 'cyan',
    icon: 'Rocket',
    scientist: 'Psicología Conductual & Inercia Cognitiva',
    scienceSummary:
      'Engaña a la amígdala reduciendo el compromiso al mínimo científico (15 min). Una vez en movimiento, la inercia cognitiva facilita continuar.',
    bestFor: 'Días de fatiga extrema, bloqueo mental severo o procrastinación aguda.',
    flowRating: 3,
    xpBonusMultiplier: 0.95,
  },
  {
    id: 'custom',
    name: 'Personalizado a Medida',
    subtitle: 'Configuración Libre (Mín. 15m)',
    badge: 'Tu Propio Ritmo',
    focusMinutes: 35,
    shortBreakMinutes: 7,
    longBreakMinutes: 20,
    sessionsBeforeLongBreak: 4,
    color: 'rose',
    icon: 'Sliders',
    scientist: 'Adaptación Cronobiológica Individual',
    scienceSummary:
      'Tu cronotipo y nivel de fatiga cambian según la hora del día. Ajusta cada parámetro (mínimo 15 min de enfoque verificado) o guarda tus perfiles.',
    bestFor: 'Rutinas personalizadas, bloques híbridos y ajustes a medida.',
    flowRating: 5,
    xpBonusMultiplier: 1.05,
  },
];

/**
 * Niveles y Rangos Académicos del Sistema de Recompensas
 */
export const FLOW_LEVELS = [
  { level: 1, title: 'Iniciado del Enfoque', minXp: 0, icon: '🌱', badgeColor: 'from-slate-500 to-slate-600' },
  { level: 2, title: 'Aprendiz de la Atención', minXp: 150, icon: '🕯️', badgeColor: 'from-sky-500 to-blue-600' },
  { level: 3, title: 'Caminante del Tiempo', minXp: 380, icon: '🧭', badgeColor: 'from-cyan-500 to-teal-600' },
  { level: 4, title: 'Guardián de la Concentración', minXp: 700, icon: '🛡️', badgeColor: 'from-emerald-500 to-green-600' },
  { level: 5, title: 'Forjador de Hábitos', minXp: 1150, icon: '⚒️', badgeColor: 'from-teal-500 to-emerald-600' },
  { level: 6, title: 'Estratega Cognitivo', minXp: 1750, icon: '♟️', badgeColor: 'from-indigo-500 to-blue-600' },
  { level: 7, title: 'Domador de Dopamina', minXp: 2500, icon: '⚡', badgeColor: 'from-violet-500 to-indigo-600' },
  { level: 8, title: 'Alquimista Sináptico', minXp: 3450, icon: '⚗️', badgeColor: 'from-purple-500 to-violet-600' },
  { level: 9, title: 'Navegante de Ondas Alfa', minXp: 4600, icon: '🌊', badgeColor: 'from-blue-500 to-indigo-600' },
  { level: 10, title: 'Maestro del Ciclo Ultradiano', minXp: 6000, icon: '🧠', badgeColor: 'from-fuchsia-500 to-purple-600' },
  { level: 11, title: 'Arquitecto del Flow', minXp: 7700, icon: '🏛️', badgeColor: 'from-amber-500 to-orange-600' },
  { level: 12, title: 'Sabio de la Hiperfijación', minXp: 9700, icon: '📜', badgeColor: 'from-orange-500 to-red-600' },
  { level: 13, title: 'Oráculo de la Disciplina', minXp: 12000, icon: '🔮', badgeColor: 'from-rose-500 to-pink-600' },
  { level: 14, title: 'Soberano del Tiempo Profundo', minXp: 14800, icon: '👑', badgeColor: 'from-amber-400 to-yellow-600' },
  { level: 15, title: 'Leyenda Neurocognitiva', minXp: 18200, icon: '🌌', badgeColor: 'from-indigo-400 via-purple-500 to-pink-500' },
];

/**
 * Artefactos y Compañeros Coleccionables en la Tienda (Otorgan bonificaciones pasivas reales)
 */
export const COLLECTIBLE_ARTIFACTS = [
  {
    id: 'owl_minerva',
    name: 'Búho de Minerva',
    emoji: '🦉',
    rarity: 'Común',
    cost: 400,
    bonusType: 'xp_pct',
    bonusValue: 5,
    bonusLabel: '+5% XP en cada bloque completado',
    desc: 'Símbolo clásico de la sabiduría filosófica. Vigila tus sesiones nocturnas y agudiza tu comprensión.',
  },
  {
    id: 'quantum_hourglass',
    name: 'Reloj de Arena Cuántico',
    emoji: '⏳',
    rarity: 'Común',
    cost: 500,
    bonusType: 'coins_pct',
    bonusValue: 8,
    bonusLabel: '+8% Cristales de Flow',
    desc: 'Dilata subjetivamente el tiempo cuando entras en inmersión profunda, cristalizando cada minuto.',
  },
  {
    id: 'dopamine_compass',
    name: 'Brújula de Dopamina',
    emoji: '🧭',
    rarity: 'Raro',
    cost: 900,
    bonusType: 'luck_boost',
    bonusValue: 5,
    bonusLabel: '+5% suerte en Cofres de Estudio',
    desc: 'Aumenta la probabilidad de encontrar recompensas Raras, Épicas y Legendarias al terminar un bloque.',
  },
  {
    id: 'zen_bonsai',
    name: 'Bonsái Neuro-Zen',
    emoji: '🎍',
    rarity: 'Raro',
    cost: 1100,
    bonusType: 'deep_xp_pct',
    bonusValue: 12,
    bonusLabel: '+12% XP en bloques de 45+ min',
    desc: 'Florece con la paciencia. Premia los bloques de estudio largos y sin interrupciones.',
  },
  {
    id: 'synaptic_lantern',
    name: 'Linterna Sináptica',
    emoji: '🏮',
    rarity: 'Raro',
    cost: 1300,
    bonusType: 'coins_pct',
    bonusValue: 12,
    bonusLabel: '+12% Cristales de Flow',
    desc: 'Ilumina las conexiones entre conceptos difíciles durante la fase de consolidación.',
  },
  {
    id: 'cyber_cortex',
    name: 'Córtex Cristalizado',
    emoji: '💎',
    rarity: 'Épico',
    cost: 2000,
    bonusType: 'xp_pct',
    bonusValue: 15,
    bonusLabel: '+15% XP global en todo estudio',
    desc: 'Red neuronal de alta densidad que acelera tu ascenso de rango académico.',
  },
  {
    id: 'ultradian_phoenix',
    name: 'Fénix Ultradiano',
    emoji: '🔥',
    rarity: 'Épico',
    cost: 2600,
    bonusType: 'combo_boost',
    bonusValue: 15,
    bonusLabel: '+15% Cristales & XP cuando estás en Racha',
    desc: 'Renace tras cada descanso. Potencia tus recompensas cuando encadenas 2 o más bloques seguidos.',
  },
  {
    id: 'flow_dragon',
    name: 'Dragón del Flow Absoluto',
    emoji: '🐉',
    rarity: 'Legendario',
    cost: 4500,
    bonusType: 'all_pct',
    bonusValue: 20,
    bonusLabel: '+20% a TODAS las ganancias (XP y Cristales)',
    desc: 'El guardián supremo de la concentración. Solo los estudiantes más disciplinados logran invocarlo.',
  },
];

/**
 * Auto-recompensas de la vida real predeterminadas (economía v2: precio según su tipo, ~100 Cristales por hora de estudio).
 * El usuario puede agregar las suyas; su precio queda dentro del rango de su tipo (REWARD_TIERS).
 */
export const DEFAULT_CUSTOM_REWARDS = [
  {
    id: 'reward_coffee',
    title: 'Café / Bebida o Snack Favorito',
    emoji: '☕',
    cost: 100,
    tier: 'quick',
    category: 'Gusto rápido',
  },
  {
    id: 'reward_episode',
    title: 'Ver 1 Episodio de mi Serie sin Culpa',
    emoji: '🎬',
    cost: 150,
    tier: 'short_leisure',
    category: 'Ocio corto',
  },
  {
    id: 'reward_gaming',
    title: '45 min de Videojuegos / Hobby Libre',
    emoji: '🎮',
    cost: 150,
    tier: 'short_leisure',
    category: 'Ocio corto',
  },
  {
    id: 'reward_meal',
    title: 'Pedir mi Comida o Postre Favorito',
    emoji: '🍕',
    cost: 700,
    tier: 'special',
    category: 'Premio especial',
  },
  {
    id: 'reward_free_night',
    title: 'Noche Libre Total de Estudio',
    emoji: '🌟',
    cost: 1000,
    hours: 5,
    tier: 'free_time',
    category: 'Tiempo libre',
  },
  {
    id: 'reward_day_off',
    title: 'Día Libre Completo sin Estudiar',
    emoji: '🏖️',
    cost: 2000,
    tier: 'day_off',
    category: 'Día libre',
  },
];

/**
 * Medallero de Logros Desbloqueables (Achievements)
 * Todos exigen bloques reales completados verificados
 */
export const STUDY_ACHIEVEMENTS = [
  {
    id: 'first_block',
    title: 'Ignición Sináptica',
    desc: 'Completa tu primer bloque de estudio enfocado hasta 00:00.',
    icon: '⚡',
    rewardCoins: 10,
    rewardXp: 40,
  },
  {
    id: 'five_blocks',
    title: 'Ritmo Constante',
    desc: 'Completa 5 bloques de estudio íntegros en total.',
    icon: '🎯',
    rewardCoins: 20,
    rewardXp: 80,
  },
  {
    id: 'fifteen_blocks',
    title: 'Máquina de Estudio',
    desc: 'Completa 15 bloques de estudio íntegros en total.',
    icon: '⚙️',
    rewardCoins: 45,
    rewardXp: 200,
  },
  {
    id: 'combo_3x',
    title: 'En Llamas (Flow Imparable)',
    desc: 'Alcanza una racha de 3 bloques seguidos completados sin abandonar.',
    icon: '🔥',
    rewardCoins: 30,
    rewardXp: 120,
  },
  {
    id: 'combo_5x',
    title: 'Hiperfoco Trascendental',
    desc: 'Encadena 5 bloques seguidos completados sin rendirte.',
    icon: '☄️',
    rewardCoins: 60,
    rewardXp: 300,
  },
  {
    id: 'deep_50m',
    title: 'Inmersión Profunda',
    desc: 'Completa un bloque individual de al menos 50 minutos (ej. 52/17).',
    icon: '🌊',
    rewardCoins: 25,
    rewardXp: 100,
  },
  {
    id: 'ultradian_master',
    title: 'Guerrero Ultradiano',
    desc: 'Completa un bloque íntegro de 90 minutos o más de enfoque continuo.',
    icon: '🧠',
    rewardCoins: 45,
    rewardXp: 220,
  },
  {
    id: 'total_2h',
    title: 'Club de las 2 Horas',
    desc: 'Acumula 120 minutos verificados de estudio en bloques completados.',
    icon: '⏱️',
    rewardCoins: 25,
    rewardXp: 120,
  },
  {
    id: 'total_10h',
    title: 'Erudito de Hierro (10 Horas)',
    desc: 'Acumula 600 minutos (10 horas) verificados de estudio enfocado.',
    icon: '🏛️',
    rewardCoins: 100,
    rewardXp: 500,
  },
  {
    id: 'collector_3',
    title: 'Coleccionista del Santuario',
    desc: 'Desbloquea 3 artefactos o compañeros en la tienda con Cristales ganados.',
    icon: '🦉',
    rewardCoins: 30,
    rewardXp: 150,
  },
  {
    id: 'lucky_epic',
    title: 'Bendecido por la Dopamina',
    desc: 'Obtén un Cofre Épico o Legendario al terminar un bloque de estudio.',
    icon: '🎁',
    rewardCoins: 25,
    rewardXp: 130,
  },
  {
    id: 'self_reward_1',
    title: 'Recompensa Merecida',
    desc: 'Completa bloques de estudio y canjea tus Cristales por tu primer premio personal.',
    icon: '🎉',
    rewardCoins: 0, // 0 monedas de reembolso para evitar cualquier bucle de compra gratuita
    rewardXp: 80,
  },
];

/**
 * Recomendaciones científicas para los descansos (evitar agotamiento de dopamina)
 */
export const SCIENTIFIC_BREAK_TIPS = [
  {
    title: 'Mirada Panorámica Lejana (Protocolo Huberman)',
    desc: 'Mira por la ventana a más de 6 metros sin fijar la vista durante 60 segundos. Desactiva el modo de alerta simpático y relaja el tronco encefálico.',
    tag: 'Neurobiología Visual',
  },
  {
    title: '¡Cero Redes Sociales en el Descanso!',
    desc: 'Hacer scroll en TikTok, Instagram o X durante la pausa consume dopamina basal y satura la memoria de trabajo, haciendo el siguiente bloque el doble de difícil.',
    tag: 'Higiene Dopaminérgica',
  },
  {
    title: 'Micro-Reposo Ojos Cerrados (NSDR)',
    desc: 'Cerrar los ojos 2 minutos en silencio permite que el hipocampo reproduzca las conexiones neuronales recién estudiadas a 20 veces la velocidad normal.',
    tag: 'Consolidación Sináptica',
  },
  {
    title: 'Hidratación + Movimiento Articular',
    desc: 'Una deshidratación de apenas el 1.5% reduce la atención sostenida en un 12%. Bebe agua y estira cuello y hombros.',
    tag: 'Fisiología Cognitiva',
  },
  {
    title: 'Suspiro Fisiológico Doble',
    desc: 'Inhala profundamente por la nariz, haz una segunda inhalación corta al final, y exhala largo por la boca. Reduce el cortisol en 15 segundos.',
    tag: 'Regulación Vagal',
  },
];

/**
 * Obtiene la clave de fecha local YYYY-MM-DD para rachas y misiones diarias
 */
export function getTodayDateKey(dateObj = new Date()) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Compara una fecha YYYY-MM-DD con la fecha local de hoy a nivel de días calendario (medianoche a medianoche).
 * Retorna: 'today' | 'yesterday' | 'older' | 'future'
 */
export function getDayDistanceToToday(dateStr, now = new Date()) {
  if (!dateStr || typeof dateStr !== 'string') return 'older';
  const todayKey = getTodayDateKey(now);
  if (dateStr === todayKey) return 'today';

  const parts = dateStr.split('-');
  if (parts.length !== 3) return 'older';
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);

  if (isNaN(year) || isNaN(month) || isNaN(day)) return 'older';

  // Medianoches locales para evitar distorsiones por horas/minutos o cambio de horario
  const targetMidnight = new Date(year, month, day).getTime();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const diffMs = todayMidnight - targetMidnight;
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays > 1) return 'older';
  return 'future';
}

/**
 * Migración a la economía v2 (idempotente):
 * - Datos de la economía v1 (sin economyVersion): el saldo se convierte una sola vez (×0,25),
 *   los premios por defecto toman sus precios nuevos y se añade el "Día libre".
 * - Siempre: cada premio del catálogo queda con tipo y precio dentro del rango de su tipo.
 * Los artefactos desbloqueados, la XP y las estadísticas no cambian.
 */
export function migrateRewardsEconomy(merged, rawRewards = {}) {
  const next = { ...merged };
  const fromVersion = Math.floor(Number(rawRewards?.economyVersion) || 1);
  const catalog = Array.isArray(next.customRewardsCatalog) ? next.customRewardsCatalog : DEFAULT_CUSTOM_REWARDS;

  if (fromVersion < REWARD_ECONOMY.VERSION) {
    next.coins = Math.floor(Math.max(0, Number(next.coins) || 0) * REWARD_ECONOMY.LEGACY_BALANCE_CONVERSION);
    const defaultsById = new Map(DEFAULT_CUSTOM_REWARDS.map((r) => [r.id, r]));
    const migrated = catalog.map((r) => (defaultsById.has(r.id) ? { ...r, ...defaultsById.get(r.id) } : r));
    const hasDayOff = migrated.some((r) => r.id === 'reward_day_off');
    next.customRewardsCatalog = hasDayOff ? migrated : [...migrated, defaultsById.get('reward_day_off')];
  } else {
    next.customRewardsCatalog = catalog;
  }

  next.customRewardsCatalog = next.customRewardsCatalog.filter(Boolean).map(normalizeCustomReward);
  next.economyVersion = REWARD_ECONOMY.VERSION;
  return next;
}

/**
 * Sanitiza y sincroniza el estado de recompensas con el ciclo de 24 horas y reglas de racha diaria.
 * Garantiza que el Combo Flow y las métricas de hoy se reinicien al cambiar de día,
 * y que la racha diaria no permanezca congelada si el usuario dejó de estudiar.
 */
export function sanitizeRewardsState(rawRewards = {}, now = new Date()) {
  const base = getInitialRewardsState();
  const merged = migrateRewardsEconomy({ ...base, ...rawRewards }, rawRewards);

  const totalBlocks = Math.max(0, Math.floor(Number(merged.totalBlocksCompleted) || 0));
  if (totalBlocks <= 0) {
    merged.xp = 0;
    merged.coins = 0;
    merged.unlockedAchievements = [];
    merged.unlockedArtifacts = [];
    merged.currentCombo = 0;
    merged.dailyStreak = 0;
    // Los minutos de hoy pueden venir de cierres anticipados (sin bloques completos): se conservan.
    merged.todayMinutes = Math.max(0, Math.floor(Number(merged.todayMinutes) || 0));
    merged.todayBlocks = 0;
    merged.maxComboToday = 0;
    merged.claimedDailyQuests = [];
    return merged;
  }

  const dayRelation = getDayDistanceToToday(merged.lastStudyDate, now);

  if (dayRelation === 'today') {
    merged.todayMinutes = Math.max(0, Math.floor(Number(merged.todayMinutes) || 0));
    merged.todayBlocks = Math.max(0, Math.floor(Number(merged.todayBlocks) || 0));
    merged.maxComboToday = Math.max(0, Math.floor(Number(merged.maxComboToday) || 0));
    merged.claimedDailyQuests = Array.isArray(merged.claimedDailyQuests) ? merged.claimedDailyQuests : [];
    // Sanear currentCombo para no exceder los bloques de hoy (evitar combo fantasma arrastrado)
    merged.currentCombo = Math.max(0, Math.min(Number(merged.currentCombo) || 0, merged.todayBlocks));
    merged.dailyStreak = Math.max(1, Math.floor(Number(merged.dailyStreak) || 1));
  } else if (dayRelation === 'yesterday') {
    // Es un nuevo día consecutivo: contadores diarios y combo se reinician a 0
    merged.todayMinutes = 0;
    merged.todayBlocks = 0;
    merged.maxComboToday = 0;
    merged.claimedDailyQuests = [];
    merged.currentCombo = 0;
    // Racha conservada intacta porque estudió ayer (esperando el bloque de hoy para sumar +1)
    merged.dailyStreak = Math.max(1, Math.floor(Number(merged.dailyStreak) || 1));
  } else {
    // Han pasado 2 o más días sin estudiar (o fecha futura/inválida):
    merged.todayMinutes = 0;
    merged.todayBlocks = 0;
    merged.maxComboToday = 0;
    merged.claimedDailyQuests = [];
    merged.currentCombo = 0;
    // Racha rota estrictamente
    merged.dailyStreak = 0;
  }

  return merged;
}

/**
 * Valida estrictamente si un bloque de estudio cumple con el 100% de los requisitos para entregar recompensas.
 * Impide reclamar recompensas antes de tiempo o mediante manipulación de duración.
 */
export function verifyBlockCompletionIntegrity({
  mode,
  secondsLeft,
  verifiedElapsedSeconds,
  lockedTargetSeconds,
  alreadyClaimed = false,
  isSimulation = false,
}) {
  if (isSimulation) {
    return {
      isValid: false,
      isSimulation: true,
      reason: 'Sesión en Modo Simulación: Las recompensas reales están bloqueadas por el sistema anti-trampas.',
      remainingSecondsToUnlock: 0,
      completionPct: 100,
    };
  }
  const minRequiredSeconds = ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES * 60;
  const targetSec = Math.max(minRequiredSeconds, Number(lockedTargetSeconds) || minRequiredSeconds);
  const elapsedSec = Math.max(0, Math.floor(Number(verifiedElapsedSeconds) || 0));
  const remSec = Number(secondsLeft);

  if (alreadyClaimed) {
    return {
      isValid: false,
      reason: 'Este bloque ya fue reclamado.',
      remainingSecondsToUnlock: 0,
      completionPct: 100,
    };
  }

  if (mode !== 'focus') {
    return {
      isValid: false,
      reason: 'Solo los bloques de Enfoque otorgan recompensas.',
      remainingSecondsToUnlock: targetSec,
      completionPct: 0,
    };
  }

  // Debe haber llegado a 00:00 (secondsLeft <= 0) Y haber transcurrido al menos el tiempo objetivo completo
  if (remSec > 0 || elapsedSec < targetSec) {
    const remaining = Math.max(remSec > 0 ? remSec : 0, targetSec - elapsedSec);
    const pct = Math.min(99, Math.max(0, Math.floor((elapsedSec / targetSec) * 100)));
    return {
      isValid: false,
      reason: `Debes completar el 100% del temporizador hasta 00:00 para desbloquear la recompensa (faltan ${Math.ceil(
        remaining / 60
      )} min).`,
      remainingSecondsToUnlock: remaining,
      completionPct: pct,
    };
  }

  return {
    isValid: true,
    reason: 'Bloque completado íntegramente.',
    remainingSecondsToUnlock: 0,
    completionPct: 100,
  };
}

/**
 * Determina la fase neurocognitiva actual dentro de un bloque de enfoque
 * @param {number} elapsedSeconds Segundos transcurridos en el bloque actual
 * @param {number} totalSeconds Duración total configurada del bloque en segundos
 */
export function getCognitiveFlowPhase(elapsedSeconds, totalSeconds) {
  const safeTotal = Math.max(60, Number(totalSeconds) || 1500);
  const safeElapsed = Math.max(0, Number(elapsedSeconds) || 0);
  const progressPct = Math.min(100, Math.round((safeElapsed / safeTotal) * 100));

  if (safeElapsed > safeTotal) {
    return {
      id: 'overtime_flow',
      name: 'Hiper-Flow Extendido (Overtime)',
      shortLabel: '¡100% Cumplido! Tiempo Extra Activo',
      description:
        '¡Ya cumpliste el 100% del bloque! Tu Cofre de Recompensa está desbloqueado. Cada minuto extra suma bonificación adicional.',
      color: 'fuchsia',
      badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
      progressPct: 100,
    };
  }

  if (progressPct < 22) {
    return {
      id: 'warmup_friction',
      name: 'Fase 1: Calentamiento & Fricción Neural',
      shortLabel: 'Superando inercia inicial',
      description:
        'Tu cerebro libera norepinefrina para enfocar la atención. Es normal sentir inquietud los primeros minutos: mantén el foco hasta el final.',
      color: 'amber',
      badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      progressPct,
    };
  }

  if (progressPct < 82) {
    return {
      id: 'deep_flow',
      name: 'Fase 2: Inmersión & Estado de Flow',
      shortLabel: 'Sincronía Alfa/Gamma activa',
      description:
        'La corteza prefrontal silencia distracciones (hipofrontalidad transitoria). Máxima absorción y plasticidad sináptica.',
      color: 'indigo',
      badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
      progressPct,
    };
  }

  return {
    id: 'consolidation_sprint',
    name: 'Fase 3: Sprint de Cierre & Anclaje',
    shortLabel: 'Recta final para abrir Cofre',
    description:
      'El cerebro acelera al percibir el final del bloque. Mantén la concentración hasta llegar a 00:00 para desbloquear tu recompensa.',
    color: 'emerald',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    progressPct,
  };
}

/**
 * Calcula el nivel actual, título y porcentaje hacia el siguiente nivel según el XP total
 */
export function calculateLevelStatus(totalXp = 0) {
  const safeXp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let currentLevelObj = FLOW_LEVELS[0];
  let nextLevelObj = FLOW_LEVELS[1] || null;

  for (let i = 0; i < FLOW_LEVELS.length; i++) {
    if (safeXp >= FLOW_LEVELS[i].minXp) {
      currentLevelObj = FLOW_LEVELS[i];
      nextLevelObj = FLOW_LEVELS[i + 1] || null;
    } else {
      break;
    }
  }

  if (!nextLevelObj) {
    return {
      level: currentLevelObj.level,
      title: currentLevelObj.title,
      icon: currentLevelObj.icon,
      badgeColor: currentLevelObj.badgeColor,
      currentXp: safeXp,
      xpIntoLevel: safeXp - currentLevelObj.minXp,
      xpNeededForNext: 0,
      progressPct: 100,
      nextLevelTitle: 'Nivel Máximo Alcanzado',
      isMaxLevel: true,
    };
  }

  const xpIntoLevel = safeXp - currentLevelObj.minXp;
  const levelSpan = Math.max(1, nextLevelObj.minXp - currentLevelObj.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round((xpIntoLevel / levelSpan) * 100)));

  return {
    level: currentLevelObj.level,
    title: currentLevelObj.title,
    icon: currentLevelObj.icon,
    badgeColor: currentLevelObj.badgeColor,
    currentXp: safeXp,
    xpIntoLevel,
    xpNeededForNext: nextLevelObj.minXp - safeXp,
    levelSpan,
    progressPct,
    nextLevelTitle: nextLevelObj.title,
    nextLevelIcon: nextLevelObj.icon,
    isMaxLevel: false,
  };
}

/**
 * Calcula el multiplicador de combo según los bloques consecutivos completados
 */
export function getComboMultiplier(comboCount = 0) {
  const safeCombo = Math.max(0, Math.floor(Number(comboCount) || 0));
  // Economía v2: +5 % por bloque encadenado, máximo ×1,25 (antes llegaba a ×2,75 y dominaba toda la economía)
  if (safeCombo <= 0) return { multiplier: 1.0, label: '1.0x', tier: 'Base', flameColor: 'text-slate-400' };
  if (safeCombo === 1) return { multiplier: 1.05, label: '1.05x', tier: 'Calentando', flameColor: 'text-amber-400' };
  if (safeCombo === 2) return { multiplier: 1.1, label: '1.1x', tier: 'En Racha', flameColor: 'text-orange-400' };
  if (safeCombo === 3) return { multiplier: 1.15, label: '1.15x', tier: 'Imparable', flameColor: 'text-rose-400' };
  if (safeCombo === 4) return { multiplier: 1.2, label: '1.2x', tier: 'Hiperfoco', flameColor: 'text-fuchsia-400' };
  return { multiplier: 1.25, label: '1.25x MAX', tier: 'Flow Divino', flameColor: 'text-indigo-400' };
}

/**
 * Calcula las bonificaciones pasivas totales de los artefactos desbloqueados
 */
export function getArtifactBonuses(unlockedArtifacts = []) {
  const safeList = Array.isArray(unlockedArtifacts) ? unlockedArtifacts : [];
  let xpBonusPct = 0;
  let coinsBonusPct = 0;
  let deepXpBonusPct = 0;
  let comboBoostPct = 0;
  let luckBoost = 0;

  COLLECTIBLE_ARTIFACTS.forEach((art) => {
    if (safeList.includes(art.id)) {
      if (art.bonusType === 'xp_pct') xpBonusPct += art.bonusValue;
      if (art.bonusType === 'coins_pct') coinsBonusPct += art.bonusValue;
      if (art.bonusType === 'deep_xp_pct') deepXpBonusPct += art.bonusValue;
      if (art.bonusType === 'combo_boost') comboBoostPct += art.bonusValue;
      if (art.bonusType === 'luck_boost') luckBoost += art.bonusValue;
      if (art.bonusType === 'all_pct') {
        xpBonusPct += art.bonusValue;
        coinsBonusPct += art.bonusValue;
      }
    }
  });

  return {
    xpBonusPct,
    coinsBonusPct,
    deepXpBonusPct,
    comboBoostPct,
    luckBoost,
  };
}

/**
 * Multiplicador efectivo de Cristales por artefactos, con tope de +25 % en total.
 * Sin tope, los artefactos que dan Cristales se pagan solos y la economía se infla.
 */
export function getArtifactCoinMultiplier(bonuses, isInStreak = false) {
  const safe = bonuses || {};
  const raw = (1 + (safe.coinsBonusPct || 0) / 100) * (isInStreak ? 1 + (safe.comboBoostPct || 0) / 100 : 1);
  return Math.min(1 + REWARD_ECONOMY.ARTIFACT_COIN_BONUS_CAP_PCT / 100, raw);
}

/** Bonus de Cristales del cofre como % del bloque (economía v2) */
export const CHEST_COIN_BONUS_PCT = { 'Común': 0.08, Raro: 0.25, 'Épico': 0.5, Legendario: 1.0 };

/** Probabilidades base del cofre sin suerte extra (se muestran en la interfaz) */
export const CHEST_BASE_ODDS_PCT = { Legendario: 3, 'Épico': 10, Raro: 27, 'Común': 60 };

/** Suerte extra por duración del bloque: los bloques largos suben la probabilidad de botín raro */
export function getDurationLuckBonus(studiedMinutes) {
  return studiedMinutes >= 50 ? 6 : studiedMinutes >= 35 ? 3 : 0;
}

/** Probabilidades del cofre (en %) con una suerte efectiva dada; la misma fórmula que calculateSessionReward */
export function getChestOddsPct(effectiveLuck = 0) {
  const luck = Math.max(0, Number(effectiveLuck) || 0);
  const legendary = CHEST_BASE_ODDS_PCT.Legendario + luck * 0.4;
  const epic = CHEST_BASE_ODDS_PCT['Épico'] + luck * 0.6;
  const rare = CHEST_BASE_ODDS_PCT.Raro + luck * 0.5;
  return { Legendario: legendary, 'Épico': epic, Raro: rare, 'Común': Math.max(0, 100 - legendary - epic - rare) };
}

/**
 * Calcula la recompensa exacta al completar un bloque de estudio 100% verificado.
 * Incluye escalado proporcional por duración para evitar abuso de bloques cortos
 * y refuerzo de razón variable (Cofre de Dopamina / Loot Drop).
 */
export function calculateSessionReward({
  focusMinutes = 25,
  overtimeMinutes = 0,
  comboCount = 0,
  profileId = 'classic_25_5',
  unlockedArtifacts = [],
  pityCounter = 0,
  completedMicroTasksCount = 0,
  randomRoll = Math.random(),
  isSimulation = false,
}) {
  // BLINDAJE ANTI-TRAMPAS: En modo simulación las ganancias son forzadas a cero absoluto
  if (isSimulation) {
    return {
      isSimulation: true,
      studiedMinutes: 0,
      baseXpEarned: 0,
      baseCoinsEarned: 0,
      totalXpEarned: 0,
      totalCoinsEarned: 0,
      newComboCount: Number(comboCount) || 0,
      comboMultiplierLabel: '1.0x',
      chest: {
        rarity: 'Común',
        title: 'Cofre de Demostración 🧪',
        message: 'Demostración de cofre en modo simulación (las ganancias reales están protegidas contra trampas).',
        bonusCoins: 0,
        bonusXp: 0,
        color: 'from-amber-500/20 to-purple-600/20',
        badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        emoji: '🧪',
      },
      nextPityCounter: Number(pityCounter) || 0,
    };
  }
  const safeMinutes = clampFocusMinutes(focusMinutes);
  const safeOvertime = Math.max(0, Math.min(120, Math.floor(Number(overtimeMinutes) || 0)));
  const totalStudiedMinutes = safeMinutes + safeOvertime;

  // Factor proporcional para que bloques de 15m no otorguen el mismo bono fijo que uno de 25m+
  const durationScale = Math.min(1.5, safeMinutes / 25);

  const profile = SCIENTIFIC_TIMER_PROFILES.find((p) => p.id === profileId) || SCIENTIFIC_TIMER_PROFILES[0];
  const profileMult = profile.xpBonusMultiplier || 1.0;

  const newComboCount = Math.max(1, (Number(comboCount) || 0) + 1);
  const comboInfo = getComboMultiplier(newComboCount - 1);
  const bonuses = getArtifactBonuses(unlockedArtifacts);

  // Bono de micro-metas completadas durante el bloque (máx 3 micro-metas por bloque, solo pagadas al terminar el bloque)
  const cappedMicroTasks = Math.max(
    0,
    Math.min(ANTI_CHEAT_LIMITS.MAX_REWARDED_MICRO_TASKS_PER_BLOCK, Math.floor(Number(completedMicroTasksCount) || 0))
  );
  const microTaskCoins = cappedMicroTasks * ANTI_CHEAT_LIMITS.MICRO_TASK_BONUS_COINS;
  const microTaskXp = cappedMicroTasks * ANTI_CHEAT_LIMITS.MICRO_TASK_BONUS_XP;

  // XP: proporcional al tiempo real estudiado (mide progreso; no se gasta)
  const rawXp = totalStudiedMinutes * 3 + Math.round(20 * durationScale) + safeOvertime * 2 + microTaskXp;

  // Cristales (economía v2): 1 por minuto de enfoque, sin bono fijo por bloque.
  // El tiempo extra paga lo mismo que el normal y solo cuenta hasta 30 min.
  const rewardedOvertime = Math.min(REWARD_ECONOMY.MAX_REWARDED_OVERTIME_MINUTES, safeOvertime);
  const rawCoins =
    safeMinutes * REWARD_ECONOMY.CRYSTALS_PER_FOCUS_MINUTE +
    rewardedOvertime * REWARD_ECONOMY.CRYSTALS_PER_OVERTIME_MINUTE +
    microTaskCoins;

  // XP: perfil, combo y artefactos. Cristales: solo combo y artefactos (con tope);
  // el perfil se elige por la tarea, no por lo que paga.
  let totalXpMult = profileMult * comboInfo.multiplier * (1 + bonuses.xpBonusPct / 100);
  const totalCoinsMult = comboInfo.multiplier * getArtifactCoinMultiplier(bonuses, newComboCount >= 2);

  if (totalStudiedMinutes >= 45 && bonuses.deepXpBonusPct > 0) {
    totalXpMult *= 1 + bonuses.deepXpBonusPct / 100;
  }

  if (newComboCount >= 2 && bonuses.comboBoostPct > 0) {
    totalXpMult *= 1 + bonuses.comboBoostPct / 100;
  }

  const baseXpEarned = Math.round(rawXp * totalXpMult);
  const baseCoinsEarned = Math.round(rawCoins * totalCoinsMult);

  // Refuerzo de Razón Variable: Cofre de Dopamina.
  // El bonus de Cristales es un % del bloque, para que la sorpresa sea proporcional al esfuerzo.
  const effectiveLuck = bonuses.luckBoost + getDurationLuckBonus(totalStudiedMinutes);
  const odds = getChestOddsPct(effectiveLuck);
  const rollPct = Math.max(0, Math.min(99.9, randomRoll * 100));

  let chestRarity = 'Común';
  let chestTitle = 'Cofre de Enfoque Sólido';
  let chestEmoji = '📦';
  let chestColor = 'from-sky-500 to-indigo-600';
  let chestBadge = 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  let chestBonusCoins = 0;
  let chestBonusXp = Math.round(25 * durationScale);
  let chestMessage = '¡La constancia construye mielina! Suministros de estudio asegurados.';
  let nextPityCounter = (Number(pityCounter) || 0) + 1;

  const legendaryThreshold = odds.Legendario;
  const epicThreshold = legendaryThreshold + odds['Épico'];
  const rareThreshold = epicThreshold + odds.Raro;

  if (nextPityCounter >= REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS || rollPct < legendaryThreshold) {
    chestRarity = 'Legendario';
    chestTitle = '¡Reliquia de Dopamina Legendaria!';
    chestEmoji = '👑';
    chestColor = 'from-amber-400 via-yellow-500 to-orange-500';
    chestBadge = 'bg-amber-500/20 text-amber-200 border-amber-400/60';
    chestBonusCoins = Math.round(baseCoinsEarned * CHEST_COIN_BONUS_PCT.Legendario);
    chestBonusXp = Math.round(250 * Math.max(0.75, durationScale));
    chestMessage = '¡JACKPOT NEUROCOGNITIVO! Obtuviste el botín más raro del sistema por tu disciplina.';
    nextPityCounter = 0;
  } else if (rollPct < epicThreshold) {
    chestRarity = 'Épico';
    chestTitle = 'Cofre Sináptico Épico';
    chestEmoji = '🔮';
    chestColor = 'from-fuchsia-500 via-purple-500 to-indigo-600';
    chestBadge = 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/50';
    chestBonusCoins = Math.round(baseCoinsEarned * CHEST_COIN_BONUS_PCT['Épico']);
    chestBonusXp = Math.round(130 * Math.max(0.75, durationScale));
    chestMessage = '¡Recompensa Épica! Tu estado de concentración desbloqueó una reserva extra de cristales.';
  } else if (rollPct < rareThreshold) {
    chestRarity = 'Raro';
    chestTitle = 'Cofre de Flow Raro';
    chestEmoji = '💎';
    chestColor = 'from-emerald-500 to-teal-600';
    chestBadge = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    chestBonusCoins = Math.round(baseCoinsEarned * CHEST_COIN_BONUS_PCT.Raro);
    chestBonusXp = Math.round(65 * Math.max(0.75, durationScale));
    chestMessage = '¡Botín Raro encontrado! Excelente sesión de enfoque ininterrumpido.';
  } else {
    chestBonusCoins = Math.round(baseCoinsEarned * CHEST_COIN_BONUS_PCT['Común']);
    chestBonusXp = Math.round(20 * durationScale + totalStudiedMinutes * 0.5);
  }

  const totalXpEarned = baseXpEarned + chestBonusXp;
  const totalCoinsEarned = baseCoinsEarned + chestBonusCoins;

  return {
    studiedMinutes: totalStudiedMinutes,
    baseXpEarned,
    baseCoinsEarned,
    microTaskCoins,
    microTaskXp,
    chest: {
      rarity: chestRarity,
      title: chestTitle,
      emoji: chestEmoji,
      color: chestColor,
      badge: chestBadge,
      bonusCoins: chestBonusCoins,
      bonusXp: chestBonusXp,
      message: chestMessage,
    },
    totalXpEarned,
    totalCoinsEarned,
    newComboCount,
    comboMultiplierLabel: comboInfo.label,
    nextPityCounter,
  };
}

/**
 * Genera las 3 Misiones Diarias (Daily Quests) para incentivar estudio diario constante
 * Solo avanzan con bloques 100% completados hasta 00:00
 */
export function getDailyQuestsStatus(rewardsState = {}) {
  const todayKey = getTodayDateKey();
  const isToday = rewardsState.lastStudyDate === todayKey;
  const todayMinutes = isToday ? Number(rewardsState.todayMinutes) || 0 : 0;
  const todayBlocks = isToday ? Number(rewardsState.todayBlocks) || 0 : 0;
  const maxComboToday = isToday ? Number(rewardsState.maxComboToday) || 0 : 0;
  const claimedQuests =
    isToday && Array.isArray(rewardsState.claimedDailyQuests) ? rewardsState.claimedDailyQuests : [];

  const quests = [
    {
      id: 'daily_blocks_2',
      title: 'Arranque Disciplinado',
      desc: 'Completa 2 bloques íntegros de enfoque hoy',
      current: Math.min(2, todayBlocks),
      target: 2,
      rewardCoins: 15,
      rewardXp: 75,
      icon: '🎯',
    },
    {
      id: 'daily_minutes_60',
      title: 'Hora de Inmersión',
      desc: 'Completa 60 minutos verificados de estudio hoy',
      current: Math.min(60, todayMinutes),
      target: 60,
      rewardCoins: 20,
      rewardXp: 110,
      icon: '⏱️',
    },
    {
      id: 'daily_combo_2',
      title: 'Doble Cadena de Flow',
      desc: 'Encadena 2 bloques seguidos hasta 00:00 sin abandonar hoy',
      current: Math.min(2, maxComboToday),
      target: 2,
      rewardCoins: 15,
      rewardXp: 90,
      icon: '🔥',
    },
  ];

  return quests.map((q) => ({
    ...q,
    completed: q.current >= q.target,
    claimed: claimedQuests.includes(q.id),
    progressPct: Math.min(100, Math.round((q.current / q.target) * 100)),
  }));
}

/**
 * Evalúa qué logros nuevos se han desbloqueado según las estadísticas verificadas
 * Todos los logros exigen haber completado al menos 1 bloque real (totalBlocks >= 1)
 */
export function evaluateNewAchievements(state) {
  const unlocked = new Set(Array.isArray(state.unlockedAchievements) ? state.unlockedAchievements : []);
  const newlyUnlocked = [];

  const totalBlocks = Number(state.totalBlocksCompleted) || 0;
  const totalMinutes = Number(state.totalMinutesStudied) || 0;
  const bestCombo = Number(state.bestComboEver) || 0;
  const longestBlock = Number(state.longestBlockMinutes) || 0;
  const artifactsCount = Array.isArray(state.unlockedArtifacts) ? state.unlockedArtifacts.length : 0;
  const epicOrLegendaryCount = Number(state.epicOrLegendaryChestsOpened) || 0;
  const customRewardsClaimed = Number(state.customRewardsClaimedCount) || 0;

  const check = (id, condition) => {
    if (!unlocked.has(id) && totalBlocks >= 1 && condition) {
      const found = STUDY_ACHIEVEMENTS.find((a) => a.id === id);
      if (found) {
        unlocked.add(id);
        newlyUnlocked.push(found);
      }
    }
  };

  check('first_block', totalBlocks >= 1);
  check('five_blocks', totalBlocks >= 5 && totalMinutes >= 75);
  check('fifteen_blocks', totalBlocks >= 15 && totalMinutes >= 225);
  check('combo_3x', bestCombo >= 3 && totalBlocks >= 3);
  check('combo_5x', bestCombo >= 5 && totalBlocks >= 5);
  check('deep_50m', longestBlock >= 50);
  check('ultradian_master', longestBlock >= 90);
  check('total_2h', totalMinutes >= 120);
  check('total_10h', totalMinutes >= 600);
  check('collector_3', artifactsCount >= 3);
  check('lucky_epic', epicOrLegendaryCount >= 1);
  check('self_reward_1', customRewardsClaimed >= 1 && totalBlocks >= 1);

  return {
    allUnlockedIds: Array.from(unlocked),
    newlyUnlocked,
  };
}

/**
 * Estado inicial por defecto para el sistema de recompensas (Cero monedas gratuitas iniciales para evitar abusos)
 */
export function getInitialRewardsState() {
  return {
    xp: 0,
    coins: 0, // Todo cristal debe ganarse completando bloques de estudio reales
    totalMinutesStudied: 0,
    totalBlocksCompleted: 0,
    currentCombo: 0,
    bestComboEver: 0,
    dailyStreak: 0,
    lastStudyDate: null,
    todayMinutes: 0,
    todayBlocks: 0,
    maxComboToday: 0,
    dailyGoalMinutes: 90,
    longestBlockMinutes: 0,
    pityCounter: 0,
    epicOrLegendaryChestsOpened: 0,
    customRewardsClaimedCount: 0,
    unlockedArtifacts: [],
    unlockedAchievements: [],
    claimedDailyQuests: [],
    customRewardsCatalog: DEFAULT_CUSTOM_REWARDS,
    claimedRewardsHistory: [],
    sessionHistory: [],
    economyVersion: REWARD_ECONOMY.VERSION,
  };
}

/**
 * Configuración inicial por defecto del temporizador
 */
export function getInitialTimerConfig() {
  return {
    profileId: 'desktime_52_17',
    focusMinutes: 52,
    shortBreakMinutes: 17,
    longBreakMinutes: 25,
    sessionsBeforeLongBreak: 3,
    autoStartBreaks: false,
    autoStartFocus: false,
    soundEnabled: true,
    flowShieldEnabled: true, // Permite extender el bloque después de llegar a 00:00 si estás en estado de Flow
    overtimeGraceCountdownEnabled: true, // Cuenta atrás de cortesía (10s por defecto) antes de iniciar Overtime
    overtimeGraceSeconds: 10, // Duración en segundos de la cortesía (5, 10 ó 15s)
  };
}

/**
 * Sanitiza la configuración del temporizador leída del almacenamiento (rango de enfoque y descansos).
 * Extraída tal cual de los inicializadores de usePomodoroSystem para compartirla con la capa de persistencia.
 */
export function sanitizeTimerConfig(parsed) {
  const merged = { ...getInitialTimerConfig(), ...parsed };
  merged.focusMinutes = clampFocusMinutes(merged.focusMinutes);
  merged.shortBreakMinutes = Math.max(
    ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES,
    Math.min(ANTI_CHEAT_LIMITS.MAX_SHORT_BREAK_MINUTES, Number(merged.shortBreakMinutes) || 5)
  );
  merged.longBreakMinutes = Math.max(
    ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES,
    Math.min(ANTI_CHEAT_LIMITS.MAX_LONG_BREAK_MINUTES, Number(merged.longBreakMinutes) || 20)
  );
  return merged;
}

/**
 * Sanitiza los perfiles personalizados leídos del almacenamiento (mínimo de enfoque anti-trampas).
 */
export function sanitizeCustomProfiles(parsed) {
  if (!Array.isArray(parsed)) return [];
  return parsed.map((p) => ({
    ...p,
    focusMinutes: clampFocusMinutes(p.focusMinutes),
  }));
}

/**
 * Hidrata y sanea el estado de recompensas leído del almacenamiento: integridad con 0 bloques,
 * costo mínimo de premios propios, ciclo de 24 h y migración de economía.
 * `comboHotfixApplied === false` aplica la migración única que reinicia combos inflados por el bug previo.
 * Pura: la bandera de esa migración la gestiona quien llama.
 */
export function hydrateRewardsState(parsed, { comboHotfixApplied = true } = {}) {
  const base = getInitialRewardsState();
  // economyVersion viene solo de lo guardado: sin ella son datos de la economía v1 y se migran
  const merged = { ...base, ...parsed, economyVersion: parsed.economyVersion };

  // Integridad: Si tiene 0 bloques completados, no puede tener XP, monedas ni logros
  if ((Number(merged.totalBlocksCompleted) || 0) <= 0) {
    merged.xp = 0;
    merged.coins = 0;
    merged.unlockedAchievements = [];
    merged.unlockedArtifacts = [];
    merged.currentCombo = 0;
  }

  // Sanitizar catálogo de premios personalizados al costo mínimo anti-trampas
  if (Array.isArray(merged.customRewardsCatalog)) {
    merged.customRewardsCatalog = merged.customRewardsCatalog.map((r) => ({
      ...r,
      cost: Math.max(ANTI_CHEAT_LIMITS.MIN_CUSTOM_REWARD_COST, Math.round(Number(r.cost) || 100)),
    }));
  }

  // Saneamiento de ciclo de 24 horas y rebalanceo de combo/racha
  const sanitized = sanitizeRewardsState(merged);

  // Migración única: sanear combos inflados por el bug previo
  if (!comboHotfixApplied) {
    sanitized.currentCombo = 0;
  }
  return sanitized;
}

/**
 * Calcula una firma determinista de integridad (Checksum FNV-1a dual) sobre el progreso del Pomodoro
 * para detectar manipulaciones manuales del archivo JSON de backup.
 */
export function computePomodoroSignature(rewards = {}, config = {}, customProfiles = []) {
  const canonical = JSON.stringify({
    s: 'POMODORO_FLOW_GUARD_V2_SALT_9941',
    xp: Math.max(0, Math.floor(Number(rewards.xp) || 0)),
    coins: Math.max(0, Math.floor(Number(rewards.coins) || 0)),
    mins: Math.max(0, Math.floor(Number(rewards.totalMinutesStudied) || 0)),
    blocks: Math.max(0, Math.floor(Number(rewards.totalBlocksCompleted) || 0)),
    combo: Math.max(0, Math.floor(Number(rewards.currentCombo) || 0)),
    bestCombo: Math.max(0, Math.floor(Number(rewards.bestComboEver) || 0)),
    streak: Math.max(0, Math.floor(Number(rewards.dailyStreak) || 0)),
    longest: Math.max(0, Math.floor(Number(rewards.longestBlockMinutes) || 0)),
    pity: Math.max(0, Math.floor(Number(rewards.pityCounter) || 0)),
    epicCount: Math.max(0, Math.floor(Number(rewards.epicOrLegendaryChestsOpened) || 0)),
    claimedCount: Math.max(0, Math.floor(Number(rewards.customRewardsClaimedCount) || 0)),
    arts: Array.isArray(rewards.unlockedArtifacts) ? [...rewards.unlockedArtifacts].sort() : [],
    achs: Array.isArray(rewards.unlockedAchievements) ? [...rewards.unlockedAchievements].sort() : [],
    focusCfg: clampFocusMinutes(config.focusMinutes),
    profCount: Array.isArray(customProfiles) ? customProfiles.length : 0,
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch * (i + 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }

  return `pfv2-${h1.toString(16).padStart(8, '0')}-${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Construye el paquete completo de Backup del Pomodoro con firma de integridad
 */
export function createPomodoroBackupPayload({
  config = getInitialTimerConfig(),
  customProfiles = [],
  rewards = getInitialRewardsState(),
  microTasks = [],
  blockIntention = '',
  cycleBlockIndex = 1,
}) {
  const safeConfig = {
    ...getInitialTimerConfig(),
    ...config,
    focusMinutes: clampFocusMinutes(config.focusMinutes),
    overtimeGraceCountdownEnabled:
      config.overtimeGraceCountdownEnabled !== undefined
        ? Boolean(config.overtimeGraceCountdownEnabled)
        : true,
    overtimeGraceSeconds: [5, 10, 15].includes(Number(config.overtimeGraceSeconds))
      ? Number(config.overtimeGraceSeconds)
      : 10,
  };

  const safeCustomProfiles = Array.isArray(customProfiles)
    ? customProfiles.map((p) => ({
        ...p,
        focusMinutes: clampFocusMinutes(p.focusMinutes),
      }))
    : [];

  const safeRewards = {
    ...getInitialRewardsState(),
    ...rewards,
  };

  const integritySignature = computePomodoroSignature(
    safeRewards,
    safeConfig,
    safeCustomProfiles
  );

  return {
    version: 2,
    config: safeConfig,
    customProfiles: safeCustomProfiles,
    rewards: safeRewards,
    microTasks: Array.isArray(microTasks)
      ? microTasks.map((t) => ({ id: t.id, text: t.text, completed: !!t.completed }))
      : [],
    blockIntention: typeof blockIntention === 'string' ? blockIntention : '',
    cycleBlockIndex: Math.max(1, Math.min(12, Math.floor(Number(cycleBlockIndex) || 1))),
    integritySignature,
  };
}

/**
 * Valida y sanitiza un backup de Pomodoro al restaurarlo, verificando la firma anti-trampas
 * y las reglas de consistencia matemática.
 */
export function validateAndSanitizePomodoroBackup(rawPomodoro) {
  if (!rawPomodoro || typeof rawPomodoro !== 'object') {
    return {
      isValid: false,
      error: 'El archivo no contiene datos válidos de Pomodoro.',
    };
  }

  const rawConfig = rawPomodoro.config || {};
  const rawProfiles = Array.isArray(rawPomodoro.customProfiles) ? rawPomodoro.customProfiles : [];
  const rawRewards = rawPomodoro.rewards || {};

  // 1. Verificar firma de integridad contra edición manual del JSON
  const expectedSig = computePomodoroSignature(rawRewards, rawConfig, rawProfiles);
  if (!rawPomodoro.integritySignature || rawPomodoro.integritySignature !== expectedSig) {
    return {
      isValid: false,
      error:
        '🔒 Anti-Trampas: La firma de integridad del progreso Pomodoro no coincide (el archivo JSON fue editado manualmente).',
    };
  }

  // 2. Verificar consistencia matemática de bloques y minutos
  const totalBlocks = Math.max(0, Math.floor(Number(rawRewards.totalBlocksCompleted) || 0));
  const totalMinutes = Math.max(0, Math.floor(Number(rawRewards.totalMinutesStudied) || 0));

  if (totalBlocks === 0 && ((Number(rawRewards.xp) || 0) > 0 || (Number(rawRewards.coins) || 0) > 0)) {
    return {
      isValid: false,
      error: '🔒 Anti-Trampas: Inconsistencia detectada (recompensas presentes con 0 bloques completados).',
    };
  }

  if (totalBlocks > 0 && totalMinutes < totalBlocks * ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES) {
    return {
      isValid: false,
      error: '🔒 Anti-Trampas: Los minutos totales estudiados son menores al mínimo requerido por bloque (15m).',
    };
  }

  // 3. Sanitizar configuración y perfiles personalizados
  const sanitizedConfig = {
    ...getInitialTimerConfig(),
    ...rawConfig,
    focusMinutes: clampFocusMinutes(rawConfig.focusMinutes),
    shortBreakMinutes: Math.max(
      ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES,
      Math.min(ANTI_CHEAT_LIMITS.MAX_SHORT_BREAK_MINUTES, Math.round(Number(rawConfig.shortBreakMinutes) || 5))
    ),
    longBreakMinutes: Math.max(
      ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES,
      Math.min(ANTI_CHEAT_LIMITS.MAX_LONG_BREAK_MINUTES, Math.round(Number(rawConfig.longBreakMinutes) || 20))
    ),
    sessionsBeforeLongBreak: Math.max(
      1,
      Math.min(12, Math.round(Number(rawConfig.sessionsBeforeLongBreak) || 4))
    ),
    overtimeGraceCountdownEnabled:
      rawConfig.overtimeGraceCountdownEnabled !== undefined
        ? Boolean(rawConfig.overtimeGraceCountdownEnabled)
        : true,
    overtimeGraceSeconds: [5, 10, 15].includes(Number(rawConfig.overtimeGraceSeconds))
      ? Number(rawConfig.overtimeGraceSeconds)
      : 10,
  };

  const sanitizedProfiles = rawProfiles.map((p) => ({
    ...p,
    focusMinutes: clampFocusMinutes(p.focusMinutes),
    shortBreakMinutes: Math.max(
      ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES,
      Math.min(ANTI_CHEAT_LIMITS.MAX_SHORT_BREAK_MINUTES, Math.round(Number(p.shortBreakMinutes) || 5))
    ),
    longBreakMinutes: Math.max(
      ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES,
      Math.min(ANTI_CHEAT_LIMITS.MAX_LONG_BREAK_MINUTES, Math.round(Number(p.longBreakMinutes) || 20))
    ),
    sessionsBeforeLongBreak: Math.max(
      1,
      Math.min(12, Math.round(Number(p.sessionsBeforeLongBreak) || 4))
    ),
  }));

  // 4. Sanitizar recompensas y re-evaluar logros legítimos
  const baseRewards = getInitialRewardsState();
  const rawMergedRewards = {
    ...baseRewards,
    ...rawRewards,
    xp: totalBlocks > 0 ? Math.max(0, Math.floor(Number(rawRewards.xp) || 0)) : 0,
    coins: totalBlocks > 0 ? Math.max(0, Math.floor(Number(rawRewards.coins) || 0)) : 0,
    totalMinutesStudied: totalMinutes,
    totalBlocksCompleted: totalBlocks,
    // Conserva la versión del backup: los backups de la economía v1 se convierten al restaurarlos
    economyVersion: rawRewards.economyVersion,
    customRewardsCatalog: Array.isArray(rawRewards.customRewardsCatalog)
      ? rawRewards.customRewardsCatalog.map((r) => ({
          ...r,
          cost: Math.max(ANTI_CHEAT_LIMITS.MIN_CUSTOM_REWARD_COST, Math.round(Number(r.cost) || 100)),
        }))
      : baseRewards.customRewardsCatalog,
  };

  const mergedRewards = sanitizeRewardsState(rawMergedRewards);

  // Re-evaluar logros desde cero para garantizar que solo estén desbloqueados los que cumplen requisitos
  const validAchEval = evaluateNewAchievements({
    ...mergedRewards,
    unlockedAchievements: [],
  });
  mergedRewards.unlockedAchievements = validAchEval.allUnlockedIds;

  return {
    isValid: true,
    sanitized: {
      config: sanitizedConfig,
      customProfiles: sanitizedProfiles,
      rewards: mergedRewards,
      microTasks: Array.isArray(rawPomodoro.microTasks)
        ? rawPomodoro.microTasks.map((t) => ({
            id: t.id || `mt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            text: String(t.text || '').trim(),
            completed: false, // Al restaurar, las micro-tareas inician desmarcadas para el nuevo bloque
          }))
        : [],
      blockIntention: typeof rawPomodoro.blockIntention === 'string' ? rawPomodoro.blockIntention : '',
      cycleBlockIndex: Math.max(
        1,
        Math.min(sanitizedConfig.sessionsBeforeLongBreak, Math.floor(Number(rawPomodoro.cycleBlockIndex) || 1))
      ),
    },
  };
}


/**
 * Cierre de un bloque de enfoque ya verificado: aplica recompensa, racha, logros e historial sobre `prev`.
 * PURA (la tirada y la hora vienen de fuera): se puede aplicar al estado más fresco del disco dentro de una
 * transacción. Devuelve { next, sessionEntry, reward } — `reward` es lo que muestra el cofre.
 */
export function applyFocusBlockCompletion(
  prev,
  {
    focusMinutes,
    overtimeMinutes = 0,
    profileId,
    completedMicroTasksCount = 0,
    intention = '',
    objective = null,
    attemptId = null,
    randomRoll = Math.random(),
    now = new Date(),
  }
) {
  if(objective?.blockId){
    const duplicate=prev.sessionHistory?.find(s=>s.objective?.blockId===objective.blockId);
    if(duplicate)return {next:prev,sessionEntry:duplicate,reward:null};
  }
  const todayKey = getTodayDateKey(now);
  const prevLevelInfo = calculateLevelStatus(prev.xp);

  const dayRelation = getDayDistanceToToday(prev.lastStudyDate, now);
  const isNewDay = dayRelation !== 'today';

  let newDailyStreak = prev.dailyStreak || 0;
  const todayMinutes = !isNewDay ? Math.max(0, Number(prev.todayMinutes) || 0) : 0;
  const todayBlocks = !isNewDay ? Math.max(0, Number(prev.todayBlocks) || 0) : 0;
  const maxComboToday = !isNewDay ? Math.max(0, Number(prev.maxComboToday) || 0) : 0;
  const claimedDailyQuests = !isNewDay && Array.isArray(prev.claimedDailyQuests) ? prev.claimedDailyQuests : [];

  // Racha Diaria (dailyStreak)
  if (isNewDay) {
    newDailyStreak = dayRelation === 'yesterday' ? Math.max(1, newDailyStreak + 1) : 1;
  } else if (newDailyStreak === 0) {
    newDailyStreak = 1;
  }

  // Combo Flow: si es un nuevo día, el combo previo no se traslada; arranca en 0 (1.0x Base)
  const comboCountForReward = isNewDay ? 0 : Math.max(0, Number(prev.currentCombo) || 0);

  const rewardOutcome = calculateSessionReward({
    focusMinutes,
    overtimeMinutes,
    comboCount: comboCountForReward,
    profileId,
    unlockedArtifacts: prev.unlockedArtifacts || [],
    pityCounter: prev.pityCounter || 0,
    completedMicroTasksCount,
    randomRoll,
  });

  const nextTotalBlocks = (prev.totalBlocksCompleted || 0) + 1;
  const nextTotalMinutes = (prev.totalMinutesStudied || 0) + rewardOutcome.studiedMinutes;
  const nextBestCombo = Math.max(prev.bestComboEver || 0, rewardOutcome.newComboCount);
  const nextLongestBlock = Math.max(prev.longestBlockMinutes || 0, rewardOutcome.studiedMinutes);
  const isEpicOrLeg = rewardOutcome.chest.rarity === 'Épico' || rewardOutcome.chest.rarity === 'Legendario';
  const nextEpicCount = (prev.epicOrLegendaryChestsOpened || 0) + (isEpicOrLeg ? 1 : 0);

  const achEval = evaluateNewAchievements({
    ...prev,
    totalBlocksCompleted: nextTotalBlocks,
    totalMinutesStudied: nextTotalMinutes,
    bestComboEver: nextBestCombo,
    longestBlockMinutes: nextLongestBlock,
    epicOrLegendaryChestsOpened: nextEpicCount,
  });
  const achBonusCoins = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardCoins || 0), 0);
  const achBonusXp = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardXp || 0), 0);

  const finalXp = (prev.xp || 0) + rewardOutcome.totalXpEarned + achBonusXp;
  const finalCoins = (prev.coins || 0) + rewardOutcome.totalCoinsEarned + achBonusCoins;
  const newLevelInfo = calculateLevelStatus(finalXp);

  const sessionEntry = {
    id: objective?.blockId ? 'ses-' + objective.blockId : attemptId ? 'ses-' + attemptId : 'ses-' + now.getTime(),
    completed: true,
    ...(objective?{objective}:{}),
    timestamp: now.toISOString(),
    minutes: rewardOutcome.studiedMinutes,
    profileName: SCIENTIFIC_TIMER_PROFILES.find((p) => p.id === profileId)?.name || 'Personalizado',
    intention: String(intention).trim() || 'Sesión de Enfoque Verificada',
    xpEarned: rewardOutcome.totalXpEarned + achBonusXp,
    coinsEarned: rewardOutcome.totalCoinsEarned + achBonusCoins,
    chestRarity: rewardOutcome.chest.rarity,
    combo: rewardOutcome.newComboCount,
  };

  const next = {
    ...prev,
    xp: finalXp,
    coins: finalCoins,
    totalMinutesStudied: nextTotalMinutes,
    totalBlocksCompleted: nextTotalBlocks,
    currentCombo: rewardOutcome.newComboCount,
    bestComboEver: nextBestCombo,
    dailyStreak: newDailyStreak,
    lastStudyDate: todayKey,
    todayMinutes: todayMinutes + rewardOutcome.studiedMinutes,
    todayBlocks: todayBlocks + 1,
    maxComboToday: Math.max(maxComboToday, rewardOutcome.newComboCount),
    longestBlockMinutes: nextLongestBlock,
    pityCounter: rewardOutcome.nextPityCounter,
    epicOrLegendaryChestsOpened: nextEpicCount,
    unlockedAchievements: achEval.allUnlockedIds,
    claimedDailyQuests,
    sessionHistory: [sessionEntry, ...(prev.sessionHistory || []).slice(0, 29)],
  };

  const reward = {
    ...rewardOutcome,
    totalXpEarned: rewardOutcome.totalXpEarned + achBonusXp,
    totalCoinsEarned: rewardOutcome.totalCoinsEarned + achBonusCoins,
    leveledUp: newLevelInfo.level > prevLevelInfo.level,
    newLevelInfo,
    newlyUnlockedAchievements: achEval.newlyUnlocked,
  };

  return { next, sessionEntry, reward };
}

/**
 * ¿Una fila del historial cuenta como bloque completo? Las filas antiguas
 * (sin `completed`) se interpretan según su contrato previo: eran bloques
 * completados. Una parcial explícita (`completed:false` o `partial:true`) nunca cuenta.
 */
export function countsAsBlock(record) {
  if (!record) return false;
  if (record.completed === false || record.partial === true) return false;
  return Boolean(record.completed) || record.completed === undefined;
}

/** Minutos efectivos para mostrar desde segundos, sin acumular el resto en el total. */
export function effectiveMinutes(seconds) {
  return Math.max(0, Math.round((Number(seconds) || 0) / 60));
}

/**
 * Cierre anticipado (fase 2): registra minutos efectivos, cero recompensas,
 * cero bloques y sin aumento de combo. Idempotente por id de sesión.
 * PURA: devuelve { next, sessionEntry } (sessionEntry null si ya estaba registrada).
 */
export function applyPartialSession(prev, { seconds = 0, objective = null, attemptId = null, intention = '', profileId, now = new Date() } = {}) {
  const minutes = effectiveMinutes(seconds);
  const id = objective?.blockId ? 'ses-' + objective.blockId : attemptId ? 'ses-' + attemptId : 'ses-' + now.getTime();
  const existing = (prev.sessionHistory || []).find((s) => s.id === id || s.objective?.blockId === objective?.blockId);
  if (existing) return { next: prev, sessionEntry: null, duplicate: existing };
  const todayKey = getTodayDateKey(now);
  const isNewDay = getDayDistanceToToday(prev.lastStudyDate, now) !== 'today';
  const sessionEntry = {
    id,
    completed: false,
    partial: true,
    ...(objective ? { objective: { ...objective, seconds: Math.floor(Number(seconds) || 0), time: now.getTime() } } : {}),
    timestamp: now.toISOString(),
    minutes,
    profileName: SCIENTIFIC_TIMER_PROFILES.find((p) => p.id === profileId)?.name || 'Personalizado',
    intention: String(intention).trim() || objective?.label || 'Sesión de enfoque (terminada antes)',
    xpEarned: 0,
    coinsEarned: 0,
    chestRarity: null,
    combo: 0,
  };
  const next = {
    ...prev,
    totalMinutesStudied: (prev.totalMinutesStudied || 0) + minutes,
    todayMinutes: (isNewDay ? 0 : Math.max(0, Number(prev.todayMinutes) || 0)) + minutes,
    lastStudyDate: todayKey,
    sessionHistory: [sessionEntry, ...(prev.sessionHistory || []).slice(0, 29)],
  };
  return { next, sessionEntry };
}

const RESTORE_MAX_AGE_MS = 24 * 3600 * 1000;

/**
 * Valida la instantánea guardada del bloque en curso antes de restaurarla (EN PAUSA: el tiempo con la pestaña
 * cerrada no cuenta). Las simulaciones no se guardan; un bloque ya reclamado, de más de 24 h o incoherente no
 * restaura progreso (solo el ciclo, la intención y las micro-metas). Devuelve null si no hay instantánea.
 */
export function restoreActiveBlock(snapshot, now = new Date()) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const cycle = Math.floor(Number(snapshot.cycleBlockIndex));
  const result = {
    cycleBlockIndex: cycle >= 1 && cycle <= 12 ? cycle : 1,
    blockIntention: typeof snapshot.blockIntention === 'string' ? snapshot.blockIntention : '',
    microTasks: Array.isArray(snapshot.microTasks)
      ? snapshot.microTasks
          .filter((t) => t && t.id && typeof t.text === 'string')
          .map((t) => ({ id: String(t.id), text: t.text, completed: Boolean(t.completed) }))
      : null,
    block: null,
  };
  const { mode, lockedTargetSeconds: target, elapsedSeconds: elapsed, secondsLeft, claimed, savedAt } = snapshot;
  if (claimed || !['focus', 'shortBreak', 'longBreak'].includes(mode)) return result;
  const age = now.getTime() - Number(savedAt);
  if (!(age >= -60_000 && age <= RESTORE_MAX_AGE_MS)) return result;
  if (![target, elapsed, secondsLeft].every(Number.isFinite)) return result;
  const minTarget = mode === 'focus' ? ANTI_CHEAT_LIMITS.MIN_FOCUS_MINUTES * 60 : 60;
  if (target < minTarget || target > 6 * 3600 || elapsed <= 0 || elapsed > target + 4 * 3600) return result;
  if (Math.abs(target - elapsed - secondsLeft) > 2) return result;
  return { ...result, objective:snapshot.objective, attemptId: typeof snapshot.attemptId==='string'?snapshot.attemptId:null, block: { mode, lockedTargetSeconds: target, elapsedSeconds: elapsed, secondsLeft } };
}

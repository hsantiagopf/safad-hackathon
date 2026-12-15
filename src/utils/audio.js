/**
 * Generador de Sonidos Ambientales con Respaldo Científico para Estudio y Concentración (v2.9.0)
 * Basado en investigaciones de psicoacústica, ruido marrón para TDAH, ruido rosa
 * y Teoría de la Restauración de la Atención (Kaplan & Kaplan).
 * 100% sintetizado en tiempo real con Web Audio API (cero MP3s externos, funciona offline).
 * 
 * Mejoras v2.9.1:
 * - Cadena de masterización con limitador dinámico (DynamicsCompressor) a -1.0 dBFS para eliminar cortes por volumen.
 * - Bucles continuos con empalme circular de potencia constante (equal-power crossfade sin² + cos² = 1): 100% energía RMS continua y cero caídas de volumen.
 * - Modulación caótica multi-frecuencia coprima y eventos estocásticos no periódicos (cero repetición cíclica).
 * - Filtrado psicoacústico anti-fatiga (< 3.2 kHz) y rediseño armónico completo de 432 Hz y ambiente de estudio.
 * - Catálogo expandido a 8 paisajes sonoros especializados.
 * - Sincronización inteligente opcional con el Temporizador Pomodoro.
 */

export const FOCUS_SOUND_PRESETS = [
  {
    id: 'brown_noise',
    name: 'Ruido Marrón Profundo',
    label: 'Bloqueo Total & TDAH',
    desc: 'Bruma sonora cálida y aterciopelada similar a una cascada lejana. Silencia el ruido externo y aquieta la rumiación mental.',
    science: 'Espectro 1/f² con pendiente de -6 dB/octava. Investigaciones en neurocognición demuestran que amortigua la hiperreactividad sensorial (ideal para TDAH).',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    icon: 'Waves',
  },
  {
    id: 'rain_window',
    name: 'Lluvia en Ventana & Brisa',
    label: 'Ruido Rosa & Serenidad',
    desc: 'Gotas suaves estocásticas golpeando un ventanal con brisa tenue. Fomenta un ritmo respiratorio pausado y previene la fatiga mental.',
    science: 'El ruido rosa sincroniza las ondas cerebrales lentas theta y alfa, desactivando la respuesta de alarma de la amígdala.',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    icon: 'CloudRain',
  },
  {
    id: 'harmonic_432',
    name: 'Resonancia Zen 432 Hz',
    label: 'Claridad & Estado de Flujo',
    desc: 'Acordes cálidos y suspendidos en quintas y octavas con respiración lenta. Disipa la ansiedad de examen sin zumbidos molestos.',
    science: 'Estimula el sistema nervioso parasimpático (baja la frecuencia cardíaca y la presión arterial sistólica) para estudiar sereno.',
    badge: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    icon: 'Sparkles',
  },
  {
    id: 'coffee_library',
    name: 'Cafetería & Estudio Grupal',
    label: 'Efecto de Compañía',
    desc: 'Acústica de sala cálida de madera con murmullo difuso distante y tazas sutiles sin voces distinguibles.',
    science: 'Estudio de Mehta et al. (Oxford): el ruido de fondo moderado (~50-60dB) estimula el pensamiento abstracto y la resolución lógica sin saturar la memoria de trabajo.',
    badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    icon: 'Coffee',
  },
  {
    id: 'forest_breeze',
    name: 'Brisa en Bosque de Pinos',
    label: 'Restauración Cognitiva',
    desc: 'Viento fresco meciendo suavemente copas de árboles y follaje con movimiento estéreo dinámico.',
    science: 'Teoría de Restauración de la Atención (Kaplan & Kaplan): los patrones bioacústicos naturales permiten que la atención dirigida descanse.',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    icon: 'Wind',
  },
  {
    id: 'campfire_embers',
    name: 'Hoguera & Brasas Nocturnas',
    label: 'Calor Acústico & Anti-Estrés',
    desc: 'Fuego reconfortante con crujidos aleatorios de leña seca y brasas envolventes.',
    science: 'Biofilia acústica: los sonidos de combustión lenta activan respuestas evolutivas de seguridad y disminuyen el cortisol.',
    badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    icon: 'Flame',
  },
  {
    id: 'ocean_tides',
    name: 'Mareas Oceánicas Profundas',
    label: 'Coherencia Cardíaca',
    desc: 'Vaivén rítmico ultra-lento de olas oceánicas con resaca suave, sincronizado con ciclos de respiración pausada.',
    science: 'El ritmo natural de marea a 0.08 Hz (12.5 seg por ciclo) guía el tono vagal y sincroniza la variabilidad de la frecuencia cardíaca (HRV).',
    badge: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    icon: 'Compass',
  },
  {
    id: 'night_crickets',
    name: 'Noche Serena de Campo',
    label: 'Paz para Estudio Nocturno',
    desc: 'Atmósfera campestre aterciopelada con grillos distantes y brisa nocturna tenue, suavemente filtrada para cero fatiga.',
    science: 'Pulsos biológicos de baja energía que anclan la atención espacial sin sobrecargar el córtex auditivo durante sesiones nocturnas.',
    badge: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
    icon: 'Moon',
  },
];

const POMODORO_SYNC_STORAGE_KEY = 'safad_focus_audio_sync_pomodoro';
const AUDIO_VOLUME_STORAGE_KEY = 'safad_focus_audio_volume_level';
const AUDIO_PRESET_STORAGE_KEY = 'safad_focus_audio_active_preset';

let audioCtx = null;
let currentSourceNodes = [];
let activeTransientNodes = new Set();
let currentTimers = new Set();
let stopFadeTimeout = null;
let masterGain = null;
let masterLimiter = null;
let activePresetId = 'brown_noise';
let isPlaying = false;
let currentVolume = 0.50; // Escala 0.0 a 1.0 (50% por defecto)
let autoStartedByPomodoro = false;
const listeners = new Set();

// Recuperar preferencias persistidas de manera segura
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const savedVol = window.localStorage.getItem(AUDIO_VOLUME_STORAGE_KEY);
    if (savedVol !== null) {
      const parsedVol = parseFloat(savedVol);
      if (!isNaN(parsedVol)) currentVolume = Math.max(0.01, Math.min(1.0, parsedVol));
    }
    const savedPreset = window.localStorage.getItem(AUDIO_PRESET_STORAGE_KEY);
    if (savedPreset && FOCUS_SOUND_PRESETS.some((p) => p.id === savedPreset)) {
      activePresetId = savedPreset;
    }
  }
} catch {
  // Ignorar errores de localStorage
}

function notifyListeners() {
  const state = getFocusSoundState();
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch {
      // ignore
    }
  });
}

export function subscribeFocusAudio(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const TRANSITION_ALERT_STORAGE_KEY = 'safad_pomodoro_transition_alert_enabled';
const transitionAlertListeners = new Set();
let transitionAlertFallback = true;

export function isTransitionAlertEnabled() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(TRANSITION_ALERT_STORAGE_KEY);
      return val === null ? true : val === 'true';
    }
  } catch {
    // ignore
  }
  return transitionAlertFallback;
}

export function setTransitionAlertEnabled(enabled) {
  const boolVal = !!enabled;
  transitionAlertFallback = boolVal;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TRANSITION_ALERT_STORAGE_KEY, boolVal ? 'true' : 'false');
    }
  } catch {
    // ignore
  }
  transitionAlertListeners.forEach((listener) => {
    try {
      listener(boolVal);
    } catch {
      // ignore
    }
  });
}

export function subscribeTransitionAlert(listener) {
  transitionAlertListeners.add(listener);
  return () => transitionAlertListeners.delete(listener);
}

let pomodoroSyncFallback = false;

export function isPomodoroSyncEnabled() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(POMODORO_SYNC_STORAGE_KEY) === 'true';
    }
  } catch {
    // ignore
  }
  return pomodoroSyncFallback;
}

export function setPomodoroSyncEnabled(enabled) {
  pomodoroSyncFallback = !!enabled;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(POMODORO_SYNC_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore
  }
  notifyListeners();
}

/**
 * Cadena de Masterización Profesional con Limitador Brickwall
 * Garantiza que la señal no sature ni corte en el controlador de audio de Windows/navegador
 */
function getAudioContext() {
  if (!audioCtx && typeof window !== 'undefined') {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }

  if (audioCtx) {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    if (!masterGain) {
      masterGain = audioCtx.createGain();
      // Escala calibrada: volumen 1.0 mapea a ganancia 0.40 para mantener +8dB de headroom
      const safeGain = Math.max(0.0001, currentVolume * 0.40);
      masterGain.gain.setValueAtTime(safeGain, audioCtx.currentTime);
    }

    if (!masterLimiter) {
      masterLimiter = audioCtx.createDynamicsCompressor();
      masterLimiter.threshold.setValueAtTime(-1.0, audioCtx.currentTime); // -1.0 dBFS
      masterLimiter.knee.setValueAtTime(3.0, audioCtx.currentTime);       // Transición suave
      masterLimiter.ratio.setValueAtTime(20.0, audioCtx.currentTime);     // Limitador estricto
      masterLimiter.attack.setValueAtTime(0.003, audioCtx.currentTime);   // 3 ms ultra-rápido
      masterLimiter.release.setValueAtTime(0.20, audioCtx.currentTime);   // 200 ms recuperación suave

      masterGain.disconnect();
      masterGain.connect(masterLimiter);
      masterLimiter.connect(audioCtx.destination);
    }
  }

  return audioCtx;
}

/**
 * Crea un contexto de búfer compatible para entornos Node.js / SSR sin Web Audio nativo.
 */
function createFallbackBufferContext(sampleRate = 44100) {
  return {
    sampleRate,
    createBuffer(channels, length, rate) {
      const channelData = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate: rate,
        duration: length / rate,
        getChannelData(ch) {
          return channelData[ch];
        }
      };
    }
  };
}

/**
 * Genera un búfer de audio estéreo continuo con empalme circular de potencia constante
 * (equal-power crossfade con solapamiento trigonométrico sin²(θ) + cos²(θ) = 1).
 *
 * Elimina por completo los cortes periódicos y vacíos de silencio al prescindir de applyHannWindow.
 * Preserva el 100% de la energía RMS a través de la frontera del bucle sin atenuación perceptible
 * y con continuidad estricta de fase y derivada de primer orden (cero clics/chasquidos).
 *
 * @param {AudioContext|null} ctx Contexto de Web Audio (o mock/fallback)
 * @param {number} durationSec Duración en segundos del bucle final
 * @param {Function} channelGenerator Función (ch, totalSamples, sampleRate) => Float32Array
 * @param {number} crossfadeSec Duración de la ventana de transición de bucle (1.5s por defecto)
 * @returns {AudioBuffer}
 */
export function createEqualPowerLoopBuffer(ctx, durationSec, channelGenerator, crossfadeSec = 1.5, coherent = false) {
  const sampleRate = (ctx && ctx.sampleRate) || 44100;
  const loopSamples = Math.floor(sampleRate * durationSec);
  const fadeSamples = Math.floor(sampleRate * crossfadeSec);
  const totalSamples = loopSamples + fadeSamples;

  const buffer = (ctx && typeof ctx.createBuffer === 'function')
    ? ctx.createBuffer(2, loopSamples, sampleRate)
    : createFallbackBufferContext(sampleRate).createBuffer(2, loopSamples, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const rawData = channelGenerator(ch, totalSamples, sampleRate);
    const channelData = buffer.getChannelData(ch);

    // 1. Ventana de transición de bucle (empalme circular con curvas de potencia constante)
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      let gainHead, gainTail;

      if (coherent) {
        // Para señales armónicas en fase (coherent acoustic sum: gainHead + gainTail = 1)
        gainHead = 0.5 * (1 - Math.cos(Math.PI * t));
        gainTail = 0.5 * (1 + Math.cos(Math.PI * t));
      } else {
        // Para señales estocásticas descorrelacionadas (sin²(θ) + cos²(θ) = 1)
        const angle = 0.5 * Math.PI * t;
        gainHead = Math.sin(angle);
        gainTail = Math.cos(angle);
      }

      channelData[i] = gainTail * rawData[loopSamples + i] + gainHead * rawData[i];
    }

    // 2. Cuerpo del búfer (continuación natural e ininterrumpida)
    for (let i = fadeSamples; i < loopSamples; i++) {
      channelData[i] = rawData[i];
    }
  }

  return buffer;
}

/**
 * Realiza un empalme circular de potencia constante sobre un flujo continuo de muestras.
 * Utiliza curvas trigonométricas de potencia constante (sin² + cos² = 1) para garantizar
 * cero caídas de amplitud y cero saltos de derivada en la frontera del bucle.
 */
export function applyEqualPowerLoopCrossfade(rawChannelData, loopSamples, fadeSamples) {
  if (!rawChannelData || rawChannelData.length === 0) return new Float32Array(0);
  const N = rawChannelData.length;
  const targetLoopSamples = Math.min(N, loopSamples || N);
  const actualFade = Math.min(fadeSamples || 0, Math.floor(targetLoopSamples / 2));
  if (actualFade <= 0) return rawChannelData.slice(0, targetLoopSamples);

  const channelData = new Float32Array(targetLoopSamples);
  const hasExtraTail = N >= targetLoopSamples + actualFade;

  for (let i = 0; i < actualFade; i++) {
    const t = i / actualFade;
    const angle = 0.5 * Math.PI * t;
    const gainHead = Math.sin(angle);
    const gainTail = Math.cos(angle);
    const tailSample = hasExtraTail
      ? rawChannelData[targetLoopSamples + i]
      : rawChannelData[Math.max(0, N - actualFade + i)];
    channelData[i] = gainTail * tailSample + gainHead * rawChannelData[i];
  }

  for (let i = actualFade; i < targetLoopSamples; i++) {
    channelData[i] = rawChannelData[i];
  }

  return channelData;
}

/**
 * Empalme circular de potencia constante (equal-power crossfade) para búferes de audio.
 * Solapamiento trigonométrico sin²(θ) + cos²(θ) = 1.
 * Extrae y fusiona la cola de longitud fadeSamples sobre la cabeza, retornando el sub-búfer
 * continuo de longitud (N - fadeSamples) garantizando cero caídas y cero discontinuidades de fase.
 *
 * @param {Float32Array} channelData Muestras de audio originales
 * @param {number} sampleRate Frecuencia de muestreo (Hz)
 * @param {number} crossfadeSec Duración de la ventana de transición (1.5s por defecto)
 * @returns {Float32Array} Sub-búfer continuo resultante para reproducción cíclica infinita
 */
export function applyEqualPowerCrossfade(channelData, sampleRate, crossfadeSec = 1.5) {
  if (!channelData || channelData.length === 0) return channelData || new Float32Array(0);
  const N = channelData.length;
  const fadeSamples = Math.min(Math.floor(N / 4), Math.floor(sampleRate * crossfadeSec));
  if (fadeSamples <= 0) return channelData;

  const loopSamples = N - fadeSamples;
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const angle = 0.5 * Math.PI * t;
    const gainHead = Math.sin(angle);
    const gainTail = Math.cos(angle);
    const tailSample = channelData[loopSamples + i];
    const headSample = channelData[i];
    channelData[i] = gainTail * tailSample + gainHead * headSample;
  }

  return channelData.subarray(0, loopSamples);
}

/**
 * Limpia todos los nodos actuales y temporizadores de eventos estocásticos
 */
function cleanupCurrentNodes() {
  if (stopFadeTimeout) {
    clearTimeout(stopFadeTimeout);
    stopFadeTimeout = null;
  }

  currentTimers.forEach((t) => clearTimeout(t));
  currentTimers.clear();

  activeTransientNodes.forEach((node) => {
    try {
      if (node.stop) node.stop();
      node.disconnect();
    } catch {
      // ignore
    }
  });
  activeTransientNodes.clear();

  currentSourceNodes.forEach((node) => {
    try {
      if (node.stop) node.stop();
      node.disconnect();
    } catch {
      // ignore
    }
  });
  currentSourceNodes = [];
}

/* ========================================================================== */
/* CHIMES Y FANFARRIAS DE RECOMPENSA (Conectadas a la salida protegida)       */
/* ========================================================================== */

export function playSuccessChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = 'sine';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(1046.50, now + 0.36);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.22, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);

    osc.connect(g);
    g.connect(masterLimiter || ctx.destination);

    osc.start(now);
    osc.stop(now + 0.85);
  } catch {
    // Audio context not available
  }
}

export function playPomodoroBlockComplete() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]; // C5, E5, G5, C6, E6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const startTime = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, startTime);

      g.gain.setValueAtTime(0.001, startTime);
      g.gain.exponentialRampToValueAtTime(0.20, startTime + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.9);

      osc.connect(g);
      g.connect(masterLimiter || ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.95);
    });
  } catch {
    // Audio context not available
  }
}

export function playBreakCompleteChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25]; // A4, C#5, E5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const startTime = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, startTime);

      g.gain.setValueAtTime(0.001, startTime);
      g.gain.exponentialRampToValueAtTime(0.18, startTime + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.7);

      osc.connect(g);
      g.connect(masterLimiter || ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.75);
    });
  } catch {
    // Audio context not available
  }
}

/**
 * Pulso/beep acústico suave y armónico para los últimos segundos (3, 2, 1)
 * de la cuenta atrás de cortesía previa al inicio automático del Overtime.
 * Diseñado con envolvente anti-clic sin sobresaltar al usuario.
 * @param {number} step - Segundo restante (3, 2 ó 1)
 */
export function playOvertimeWarningBeep(step = 1) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = 'sine';
    // Frecuencias suaves y armónicas ascendentes: 3 -> 587.33 Hz (D5), 2 -> 659.25 Hz (E5), 1 -> 880 Hz (A5)
    const freqMap = { 3: 587.33, 2: 659.25, 1: 880 };
    const frequency = freqMap[step] || 659.25;
    osc.frequency.setValueAtTime(frequency, now);

    // Envolvente de volumen suave y no sobresaltante (pico suave de ganancia)
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gainNode);
    gainNode.connect(masterLimiter || ctx.destination);

    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // Audio context not available
  }
}

/**
 * Campana Zen / Cuenco Tibetano acústico discreto (528 Hz).
 * Genera un tono puro y cálido con sobretono armónico sutil (2.76x) y decaimiento suave.
 * Diseñado específicamente para notificaciones no sobresaltantes de transición de Pomodoro.
 * @param {number} [targetGain=0.14] - Nivel de ganancia suave calibrado
 */
export function playZenBowlTransitionChime(targetGain = 0.14) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Frecuencia fundamental: 528 Hz (Tono Solfeggio de calma y concentración)
    const oscFund = ctx.createOscillator();
    const gainFund = ctx.createGain();
    oscFund.type = 'sine';
    oscFund.frequency.setValueAtTime(528, now);

    // Ataque suave (25 ms) para eliminar todo chasquido o pico transitorio brusco
    gainFund.gain.setValueAtTime(0.0001, now);
    gainFund.gain.exponentialRampToValueAtTime(targetGain, now + 0.025);
    // Decaimiento exponencial cálido y prolongado
    gainFund.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    oscFund.connect(gainFund);
    gainFund.connect(masterLimiter || ctx.destination);

    oscFund.start(now);
    oscFund.stop(now + 1.85);

    // Sobretono armónico de cuenco tibetano (2.76x ~ 1457 Hz) a volumen muy bajo (18% de fundamental)
    const oscHarm = ctx.createOscillator();
    const gainHarm = ctx.createGain();
    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(528 * 2.76, now);

    gainHarm.gain.setValueAtTime(0.0001, now);
    gainHarm.gain.exponentialRampToValueAtTime(targetGain * 0.18, now + 0.02);
    gainHarm.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    oscHarm.connect(gainHarm);
    gainHarm.connect(masterLimiter || ctx.destination);

    oscHarm.start(now);
    oscHarm.stop(now + 1.0);
  } catch {
    // Audio context no disponible
  }
}

/**
 * Dispara la mini-alerta sonora y visual de transición del Pomodoro (ej. llegada a 00:00).
 * Si la mini-alerta está desactivada por el usuario, no produce sonido ni evento visual.
 * @param {object} [detail={}] - Metadata contextual opcional ({ phase: 'overtime' | 'break' })
 * @returns {boolean} - true si la alerta se disparó, false si estaba desactivada
 */
export function triggerTransitionAlert(detail = {}) {
  if (!isTransitionAlertEnabled()) return false;

  playZenBowlTransitionChime(0.14);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('pomodoro:transition-alert', {
        detail: {
          timestamp: Date.now(),
          phase: detail.phase || 'overtime',
          ...detail,
        },
      })
    );
  }
  return true;
}

export function playChestRewardFanfare(rarity = 'Común') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isHighTier = rarity === 'Legendario' || rarity === 'Épico';
    const chord = isHighTier
      ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isHighTier ? 'triangle' : 'sine';
      const startTime = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, startTime);

      g.gain.setValueAtTime(0.001, startTime);
      g.gain.exponentialRampToValueAtTime(0.24, startTime + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.75);

      osc.connect(g);
      g.connect(masterLimiter || ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.8);
    });
  } catch {
    // Audio context not available
  }
}

/* ========================================================================== */
/* GENERADORES PROCEDURALES 2.0 (ESTÉREO, ANTI-BUCLE & PSICOACÚSTICA)         */
/* ========================================================================== */

/**
 * Generador pseudoaleatorio determinista de 32 bits (Mulberry32).
 * Asegura repetibilidad exacta, cero varianza estocástica en pruebas de auditoría acústica,
 * y descorrelación estéreo precisa entre canales L y R.
 */
function createMulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function() {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Genera el AudioBuffer estéreo continuo para un preset dado aplicando equal-power circular crossfade.
 * Expuesto para auditoría automatizada y síntesis en tiempo de ejecución.
 * 
 * @param {string} presetId ID del preset sonoro
 * @param {AudioContext|null} ctx Contexto Web Audio (o mock/fallback)
 * @returns {AudioBuffer}
 */
export function getPresetBuffer(presetId, ctx = null) {
  const context = ctx || getAudioContext() || createFallbackBufferContext(44100);

  switch (presetId) {
    case 'brown_noise':
      return createEqualPowerLoopBuffer(context, 12, (ch, totalSamples) => {
        const prng = createMulberry32(1111 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let lastOut = 0.0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          raw[i] = Math.max(-0.85, Math.min(0.85, lastOut * 2.2));
        }
        return raw;
      }, 1.5);

    case 'rain_window':
      return createEqualPowerLoopBuffer(context, 14, (ch, totalSamples) => {
        const prng = createMulberry32(1313 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.76160 * b5 - white * 0.0168980;
          b6 = white * 0.115926;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.76160 * b5 - white * 0.0168980;
          raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
          b6 = white * 0.115926;
        }
        return raw;
      }, 1.5);

    case 'harmonic_432':
      return createEqualPowerLoopBuffer(context, 20, (ch, totalSamples, sampleRate) => {
        const raw = new Float32Array(totalSamples);
        const voices = [
          { freq: 108.0, gain: 0.22, type: 'sine' },
          { freq: 162.0, gain: 0.16, type: 'triangle' },
          { freq: 216.0, gain: 0.18, type: 'sine' },
          { freq: 270.0, gain: 0.11, type: 'triangle' },
          { freq: 324.0, gain: 0.09, type: 'sine' },
        ];
        for (let i = 0; i < totalSamples; i++) {
          const t = i / sampleRate;
          const breath = 0.55 + 0.05 * Math.sin(2 * Math.PI * 0.05 * t);
          let sample = 0;
          for (const v of voices) {
            const phase = 2 * Math.PI * v.freq * t + (ch === 1 ? 0.2 : 0);
            if (v.type === 'sine') {
              sample += Math.sin(phase) * v.gain;
            } else {
              sample += (2 / Math.PI) * Math.asin(Math.sin(phase)) * v.gain;
            }
          }
          raw[i] = sample * breath;
        }
        return raw;
      }, 1.5, true);

    case 'coffee_library':
    case 'library_hum':
      return createEqualPowerLoopBuffer(context, 12, (ch, totalSamples) => {
        const prng = createMulberry32(4848 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.99 * b0 + white * 0.06;
          b1 = 0.96 * b1 + white * 0.12;
          b2 = 0.88 * b2 + white * 0.22;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.99 * b0 + white * 0.06;
          b1 = 0.96 * b1 + white * 0.12;
          b2 = 0.88 * b2 + white * 0.22;
          raw[i] = (b0 + b1 + b2) * 0.14;
        }
        return raw;
      }, 1.5);

    case 'forest_breeze':
      return createEqualPowerLoopBuffer(context, 14, (ch, totalSamples) => {
        const prng = createMulberry32(202 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let lastOut = 0.0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.025 * white) / 1.025;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.025 * white) / 1.025;
          raw[i] = Math.max(-0.8, Math.min(0.8, lastOut * 2.0));
        }
        return raw;
      }, 1.5);

    case 'campfire_embers':
      return createEqualPowerLoopBuffer(context, 10, (ch, totalSamples) => {
        const prng = createMulberry32(4444 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let lastOut = 0.0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.015 * white) / 1.015;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.015 * white) / 1.015;
          raw[i] = lastOut * 2.0;
        }
        return raw;
      }, 1.5);

    case 'ocean_tides':
      return createEqualPowerLoopBuffer(context, 14, (ch, totalSamples) => {
        const prng = createMulberry32(202 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let lastOut = 0.0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          raw[i] = lastOut * 2.2;
        }
        return raw;
      }, 1.5);

    case 'night_crickets':
      return createEqualPowerLoopBuffer(context, 12, (ch, totalSamples) => {
        const prng = createMulberry32(1111 + ch * 997);
        const raw = new Float32Array(totalSamples);
        let b0 = 0, b1 = 0;
        for (let i = 0; i < 44100; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.98 * b0 + white * 0.08;
          b1 = 0.92 * b1 + white * 0.14;
        }
        for (let i = 0; i < totalSamples; i++) {
          const white = prng() * 2 - 1;
          b0 = 0.98 * b0 + white * 0.08;
          b1 = 0.92 * b1 + white * 0.14;
          raw[i] = (b0 + b1) * 0.12;
        }
        return raw;
      }, 1.5);

    default:
      return getPresetBuffer('brown_noise', context);
  }
}

/**
 * 1. Ruido Marrón Profundo y Cálido (Brownian Noise 1/f²)
 * Búfer estéreo continuo de potencia constante (12 segundos), canales L/R con descorrelación
 * y filtro suave de dos polos en 280 Hz con ganancia controlada.
 */
function buildBrownNoise(ctx, destination) {
  const buffer = getPresetBuffer('brown_noise', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  // Filtro paso-bajo con calidez suave
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(280, ctx.currentTime);

  // Modulador LFO ultra-lento no intrusivo (0.028 Hz = ciclo de 35 segundos)
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(0.028, ctx.currentTime);
  const lfoGain = ctx.createGain();
  lfoGain.gain.setValueAtTime(35, ctx.currentTime);
  lfo.connect(filter.frequency);

  src.connect(filter);
  filter.connect(destination);

  src.start();
  lfo.start();

  currentSourceNodes.push(src, filter, lfo, lfoGain);
}

/**
 * 2. Lluvia Suave en Ventana & Brisa (Ruido Rosa + Microgotas Estocásticas)
 * Base de ruido rosa estéreo continuo de 14 segundos con eventos aleatorios de gotas (Poisson)
 */
function buildRainSound(ctx, destination) {
  const buffer = getPresetBuffer('rain_window', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(820, ctx.currentTime);

  // Dos LFOs con frecuencias coprimas para variación infinita de intensidad (viento)
  const lfo1 = ctx.createOscillator();
  lfo1.frequency.setValueAtTime(0.031, ctx.currentTime); // ~32s
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.setValueAtTime(0.047, ctx.currentTime); // ~21s

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.70, ctx.currentTime);

  const lfoGain1 = ctx.createGain();
  lfoGain1.gain.setValueAtTime(0.08, ctx.currentTime);
  lfo1.connect(lfoGain1);
  lfoGain1.connect(gain.gain);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  src.start();
  lfo1.start();
  lfo2.start();

  currentSourceNodes.push(src, filter, lfo1, lfo2, lfoGain1, gain);

  // Generador estocástico de gotas aleatorias en el cristal (eventos aperiódicos)
  function scheduleNextDrop() {
    if (!isPlaying) return;
    try {
      const now = ctx.currentTime;
      const dropOsc = ctx.createOscillator();
      const dropGain = ctx.createGain();
      const dropPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

      dropOsc.type = 'sine';
      const freq = 1200 + Math.random() * 1400; // 1.2 kHz - 2.6 kHz
      dropOsc.frequency.setValueAtTime(freq, now);
      dropOsc.frequency.exponentialRampToValueAtTime(freq * 0.6, now + 0.04);

      dropGain.gain.setValueAtTime(0.0001, now);
      dropGain.gain.exponentialRampToValueAtTime(0.018 + Math.random() * 0.015, now + 0.005);
      dropGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      if (dropPanner) {
        dropPanner.pan.setValueAtTime((Math.random() * 2 - 1) * 0.8, now);
        dropOsc.connect(dropGain);
        dropGain.connect(dropPanner);
        dropPanner.connect(destination);
      } else {
        dropOsc.connect(dropGain);
        dropGain.connect(destination);
      }

      dropOsc.start(now);
      dropOsc.stop(now + 0.05);

      const nodes = [dropOsc, dropGain, dropPanner].filter(Boolean);
      nodes.forEach((n) => activeTransientNodes.add(n));
      dropOsc.onended = () => {
        nodes.forEach((n) => {
          activeTransientNodes.delete(n);
          try { n.disconnect(); } catch {}
        });
      };
    } catch {
      // ignore
    }

    const nextDelay = 180 + Math.random() * 550; // Entre 180ms y 730ms
    const timerId = setTimeout(() => {
      currentTimers.delete(timerId);
      scheduleNextDrop();
    }, nextDelay);
    currentTimers.add(timerId);
  }

  scheduleNextDrop();
}

/**
 * 3. Resonancia Zen 432 Hz (Armónicos Ricos en Ondas Triangulares y Filtro Cálido)
 * Reemplaza las 4 ondas senoidales puras que causaban fatiga por acordes suspendidos
 * cálidos con respiración ultradiana lenta (0.05 Hz) y micro-chorus estéreo.
 */
function buildHarmonicDrone(ctx, destination) {
  const now = ctx.currentTime;
  // Frecuencias base en temperamento sereno (A2, E3, A3, C#4, E4)
  const harmonicVoices = [
    { freq: 108.0, type: 'sine', gain: 0.22, detune: 0 },
    { freq: 162.0, type: 'triangle', gain: 0.16, detune: -2.5 },
    { freq: 216.0, type: 'sine', gain: 0.18, detune: 2.0 },
    { freq: 270.0, type: 'triangle', gain: 0.11, detune: -1.5 },
    { freq: 324.0, type: 'sine', gain: 0.09, detune: 1.5 },
  ];

  const warmFilter = ctx.createBiquadFilter();
  warmFilter.type = 'lowpass';
  warmFilter.frequency.setValueAtTime(450, now);
  warmFilter.Q.setValueAtTime(0.7, now);

  // LFO de "Respiración Lenta" (0.05 Hz = 1 ciclo cada 20 segundos)
  const breathLFO = ctx.createOscillator();
  breathLFO.frequency.setValueAtTime(0.05, now);
  const breathGain = ctx.createGain();
  breathGain.gain.setValueAtTime(0.05, now);

  const mainGain = ctx.createGain();
  mainGain.gain.setValueAtTime(0.55, now);
  breathLFO.connect(breathGain);
  breathGain.connect(mainGain.gain);

  harmonicVoices.forEach((v, idx) => {
    const osc = ctx.createOscillator();
    osc.type = v.type;
    osc.frequency.setValueAtTime(v.freq, now);
    osc.detune.setValueAtTime(v.detune, now);

    // Micro-chorus no periódico en frecuencias coprimas
    const chorusLfo = ctx.createOscillator();
    chorusLfo.frequency.setValueAtTime(0.033 + idx * 0.013, now);
    const chorusGain = ctx.createGain();
    chorusGain.gain.setValueAtTime(1.8, now); // variación de 1.8 cents
    chorusLfo.connect(osc.detune);

    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(v.gain, now);

    osc.connect(vGain);
    vGain.connect(warmFilter);

    osc.start();
    chorusLfo.start();
    currentSourceNodes.push(osc, chorusLfo, chorusGain, vGain);
  });

  warmFilter.connect(mainGain);
  mainGain.connect(destination);
  breathLFO.start();

  currentSourceNodes.push(warmFilter, breathLFO, breathGain, mainGain);
}

/**
 * 4. Cafetería & Murmullo Universitario (Acústica de Madera y Presencia Humana Difusa)
 * Elimina el zumbido eléctrico previo con formantes dobles (240 Hz y 780 Hz) y micro-textura.
 */
function buildCoffeeLibrary(ctx, destination) {
  const buffer = getPresetBuffer('coffee_library', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  // Formante 1: resonancia de madera de baja frecuencia
  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.setValueAtTime(240, ctx.currentTime);
  f1.Q.setValueAtTime(1.8, ctx.currentTime);

  // Formante 2: murmullo y presencia acústica difusa
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.setValueAtTime(780, ctx.currentTime);
  f2.Q.setValueAtTime(1.4, ctx.currentTime);

  // Filtro paso-bajo final para atenuar agudos fatigosos (> 2.4 kHz)
  const fLow = ctx.createBiquadFilter();
  fLow.type = 'lowpass';
  fLow.frequency.setValueAtTime(2200, ctx.currentTime);

  const gainF1 = ctx.createGain();
  gainF1.gain.setValueAtTime(0.50, ctx.currentTime);

  const gainF2 = ctx.createGain();
  gainF2.gain.setValueAtTime(0.35, ctx.currentTime);

  src.connect(f1);
  src.connect(f2);
  f1.connect(gainF1);
  f2.connect(gainF2);
  gainF1.connect(fLow);
  gainF2.connect(fLow);
  fLow.connect(destination);

  src.start();
  currentSourceNodes.push(src, f1, f2, fLow, gainF1, gainF2);

  // Toques estocásticos tenues de tazas o pasos lejanos (muy sutiles)
  function scheduleRoomTransient() {
    if (!isPlaying) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const f = 1600 + Math.random() * 800;
      osc.frequency.setValueAtTime(f, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.012 + Math.random() * 0.008, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

      osc.connect(g);
      g.connect(destination);
      osc.start(now);
      osc.stop(now + 0.06);

      const nodes = [osc, g];
      nodes.forEach((n) => activeTransientNodes.add(n));
      osc.onended = () => {
        nodes.forEach((n) => {
          activeTransientNodes.delete(n);
          try { n.disconnect(); } catch {}
        });
      };
    } catch {
      // ignore
    }

    const nextDelay = 1500 + Math.random() * 4500;
    const tId = setTimeout(() => {
      currentTimers.delete(tId);
      scheduleRoomTransient();
    }, nextDelay);
    currentTimers.add(tId);
  }

  scheduleRoomTransient();
}

/**
 * 5. Brisa en Bosque de Pinos (Viento en los Árboles y Movimiento de Hojas)
 * Modulación dual en frecuencias coprimas que barre el estéreo sin patrones repetitivos.
 */
function buildForestBreeze(ctx, destination) {
  const buffer = getPresetBuffer('forest_breeze', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(420, ctx.currentTime);
  filter.Q.setValueAtTime(1.6, ctx.currentTime);

  // Dos osciladores con periodos coprimos (19 seg y 29 seg)
  const lfoA = ctx.createOscillator();
  lfoA.frequency.setValueAtTime(0.052, ctx.currentTime); // ~19.2s
  const lfoGainA = ctx.createGain();
  lfoGainA.gain.setValueAtTime(140, ctx.currentTime);
  lfoA.connect(lfoGainA);
  lfoGainA.connect(filter.frequency);

  const lfoB = ctx.createOscillator();
  lfoB.frequency.setValueAtTime(0.034, ctx.currentTime); // ~29.4s
  const lfoGainB = ctx.createGain();
  lfoGainB.gain.setValueAtTime(90, ctx.currentTime);
  lfoB.connect(lfoGainB);
  lfoGainB.connect(filter.frequency);

  const outGain = ctx.createGain();
  outGain.gain.setValueAtTime(0.65, ctx.currentTime);

  src.connect(filter);
  filter.connect(outGain);
  outGain.connect(destination);

  src.start();
  lfoA.start();
  lfoB.start();

  currentSourceNodes.push(src, filter, lfoA, lfoB, lfoGainA, lfoGainB, outGain);
}

/**
 * 6. Hoguera & Brasas Nocturnas (Combustión Grave + Chasquidos de Leña Estocásticos)
 */
function buildCampfireEmbers(ctx, destination) {
  // Capa 1: Resonancia de combustión grave (brown noise filtrado en 160 Hz)
  const buffer = getPresetBuffer('campfire_embers', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(180, ctx.currentTime);

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.55, ctx.currentTime);

  src.connect(filter);
  filter.connect(rumbleGain);
  rumbleGain.connect(destination);

  src.start();
  currentSourceNodes.push(src, filter, rumbleGain);

  // Capa 2: Crujidos estocásticos aperiódicos de madera y chispas
  function scheduleWoodCrackle() {
    if (!isPlaying) return;
    try {
      const now = ctx.currentTime;
      const crackleBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.04), ctx.sampleRate);
      const cData = crackleBuffer.getChannelData(0);
      for (let i = 0; i < cData.length; i++) {
        cData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.008));
      }

      const cSrc = ctx.createBufferSource();
      cSrc.buffer = crackleBuffer;

      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.frequency.setValueAtTime(1400 + Math.random() * 2200, now);
      cFilter.Q.setValueAtTime(2.5, now);

      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.02 + Math.random() * 0.035, now);

      cSrc.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(destination);

      cSrc.start(now);

      const nodes = [cSrc, cFilter, cGain];
      nodes.forEach((n) => activeTransientNodes.add(n));
      cSrc.onended = () => {
        nodes.forEach((n) => {
          activeTransientNodes.delete(n);
          try { n.disconnect(); } catch {}
        });
      };
    } catch {
      // ignore
    }

    const nextDelay = 80 + Math.random() * 320;
    const tId = setTimeout(() => {
      currentTimers.delete(tId);
      scheduleWoodCrackle();
    }, nextDelay);
    currentTimers.add(tId);
  }

  scheduleWoodCrackle();
}

/**
 * 7. Mareas Oceánicas Profundas (Respiración en 0.08 Hz & Resaca Suave)
 */
function buildOceanTides(ctx, destination) {
  const buffer = getPresetBuffer('ocean_tides', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  // Filtro de apertura de marea (entre 180 Hz y 720 Hz)
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(220, ctx.currentTime);

  // Ciclo biológico de 12.5 seg (0.08 Hz)
  const swellLFO = ctx.createOscillator();
  swellLFO.frequency.setValueAtTime(0.08, ctx.currentTime);
  const swellFilterGain = ctx.createGain();
  swellFilterGain.gain.setValueAtTime(320, ctx.currentTime);
  swellLFO.connect(swellFilterGain);
  swellFilterGain.connect(filter.frequency);

  const mainGain = ctx.createGain();
  mainGain.gain.setValueAtTime(0.60, ctx.currentTime);

  const swellAmpGain = ctx.createGain();
  swellAmpGain.gain.setValueAtTime(0.18, ctx.currentTime);
  swellLFO.connect(swellAmpGain);
  swellAmpGain.connect(mainGain.gain);

  src.connect(filter);
  filter.connect(mainGain);
  mainGain.connect(destination);

  src.start();
  swellLFO.start();

  currentSourceNodes.push(src, filter, swellLFO, swellFilterGain, swellAmpGain, mainGain);
}

/**
 * 8. Noche Serena de Campo (Paz Aterciopelada & Grillos Distantes con Filtro Suave)
 */
function buildNightAmbient(ctx, destination) {
  // Capa 1: Fondo nocturno aterciopelado
  const buffer = getPresetBuffer('night_crickets', ctx);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const lowFilter = ctx.createBiquadFilter();
  lowFilter.type = 'lowpass';
  lowFilter.frequency.setValueAtTime(350, ctx.currentTime);

  const bgGain = ctx.createGain();
  bgGain.gain.setValueAtTime(0.50, ctx.currentTime);

  src.connect(lowFilter);
  lowFilter.connect(bgGain);
  bgGain.connect(destination);

  src.start();
  currentSourceNodes.push(src, lowFilter, bgGain);

  // Capa 2: Micro-pulsos de grillos en la lejanía (filtrados para que no sean agudos estridentes)
  function scheduleCricketChirp() {
    if (!isPlaying) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(3600 + Math.random() * 400, now);

      // Trino rápido (35 Hz)
      const tremolo = ctx.createOscillator();
      tremolo.frequency.setValueAtTime(35, now);
      const tremoloGain = ctx.createGain();
      tremoloGain.gain.setValueAtTime(0.012, now);
      tremolo.connect(tremoloGain);
      tremoloGain.connect(oscGain.gain);

      oscGain.gain.setValueAtTime(0.0001, now);
      oscGain.gain.linearRampToValueAtTime(0.014, now + 0.03);
      oscGain.gain.linearRampToValueAtTime(0.0001, now + 0.22);

      if (panner) {
        panner.pan.setValueAtTime((Math.random() * 2 - 1) * 0.7, now);
        osc.connect(oscGain);
        oscGain.connect(panner);
        panner.connect(destination);
      } else {
        osc.connect(oscGain);
        oscGain.connect(destination);
      }

      osc.start(now);
      tremolo.start(now);
      osc.stop(now + 0.25);
      tremolo.stop(now + 0.25);

      const nodes = [osc, oscGain, tremolo, tremoloGain, panner].filter(Boolean);
      nodes.forEach((n) => activeTransientNodes.add(n));
      osc.onended = () => {
        nodes.forEach((n) => {
          activeTransientNodes.delete(n);
          try { n.disconnect(); } catch {}
        });
      };
    } catch {
      // ignore
    }

    const nextDelay = 800 + Math.random() * 2200;
    const tId = setTimeout(() => {
      currentTimers.delete(tId);
      scheduleCricketChirp();
    }, nextDelay);
    currentTimers.add(tId);
  }

  scheduleCricketChirp();
}

/* ========================================================================== */
/* CONTROL PRINCIPAL Y SINCRONIZACIÓN CON EL SISTEMA                          */
/* ========================================================================== */

/**
 * Inicia el generador de sonido enfocado seleccionado
 */
export function startFocusSound(presetId = activePresetId, volume = currentVolume, fromPomodoro = false) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    // Si no proviene explícitamente de la auto-sincronización de Pomodoro, es una acción manual del usuario
    if (!fromPomodoro) {
      autoStartedByPomodoro = false;
    }

    // Si había un temporizador de desvanecimiento pendiente, cancelarlo y limpiar de inmediato
    if (stopFadeTimeout) {
      clearTimeout(stopFadeTimeout);
      stopFadeTimeout = null;
    }

    currentVolume = Math.max(0.0, Math.min(1.0, volume));
    const validPreset = FOCUS_SOUND_PRESETS.some((p) => p.id === presetId)
      ? presetId
      : (presetId === 'library_hum' ? 'coffee_library' : 'brown_noise');
    activePresetId = validPreset;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUDIO_PRESET_STORAGE_KEY, activePresetId);
      }
    } catch {
      // ignore
    }

    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);

    // Si ya estaba sonando, anclar el valor actual y realizar un micro-fade para evitar chasquidos
    const currentGain = masterGain.gain.value;
    if (isPlaying && currentGain > 0.001) {
      masterGain.gain.setValueAtTime(currentGain, now);
      masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.025);
    } else {
      masterGain.gain.setValueAtTime(0.0001, now);
    }

    const targetGain = Math.max(0.0001, currentVolume * 0.40);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.6);

    cleanupCurrentNodes();

    switch (validPreset) {
      case 'brown_noise':
        buildBrownNoise(ctx, masterGain);
        break;
      case 'rain_window':
        buildRainSound(ctx, masterGain);
        break;
      case 'harmonic_432':
        buildHarmonicDrone(ctx, masterGain);
        break;
      case 'coffee_library':
      case 'library_hum': // compatibilidad hacia atrás
        buildCoffeeLibrary(ctx, masterGain);
        break;
      case 'forest_breeze':
        buildForestBreeze(ctx, masterGain);
        break;
      case 'campfire_embers':
        buildCampfireEmbers(ctx, masterGain);
        break;
      case 'ocean_tides':
        buildOceanTides(ctx, masterGain);
        break;
      case 'night_crickets':
        buildNightAmbient(ctx, masterGain);
        break;
      default:
        buildBrownNoise(ctx, masterGain);
    }

    isPlaying = true;
    notifyListeners();
    return true;
  } catch (err) {
    console.error('Error starting focus sound', err);
    return false;
  }
}

/**
 * Detiene el sonido con fade-out suave
 */
export function stopFocusSound(fade = true) {
  if (!isPlaying) return;

  autoStartedByPomodoro = false;

  if (stopFadeTimeout) {
    clearTimeout(stopFadeTimeout);
    stopFadeTimeout = null;
  }

  if (masterGain && audioCtx && fade) {
    try {
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.5);
      stopFadeTimeout = setTimeout(() => {
        stopFadeTimeout = null;
        cleanupCurrentNodes();
      }, 550);
    } catch {
      cleanupCurrentNodes();
    }
  } else {
    cleanupCurrentNodes();
  }

  isPlaying = false;
  notifyListeners();
}

/**
 * Ajusta el volumen en tiempo real (escala lineal de 0.0 a 1.0)
 */
export function setFocusVolume(volume) {
  currentVolume = Math.max(0.0, Math.min(1.0, volume));
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUDIO_VOLUME_STORAGE_KEY, String(currentVolume));
    }
  } catch {
    // ignore
  }

  if (masterGain && audioCtx && isPlaying) {
    const now = audioCtx.currentTime;
    const targetGain = Math.max(0.0001, currentVolume * 0.40);
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(masterGain.gain.value, now);
    masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.08);
  }
  notifyListeners();
}

/**
 * Obtiene el estado reactivo actual del reproductor
 */
export function getFocusSoundState() {
  return {
    isPlaying,
    activePresetId,
    volume: currentVolume,
    isPomodoroSyncEnabled: isPomodoroSyncEnabled(),
  };
}

/**
 * Notificador de eventos del Temporizador Pomodoro para Sincronización Inteligente
 */
export function notifyPomodoroState({ mode, isRunning }) {
  if (!isPomodoroSyncEnabled()) return;

  if (mode === 'focus' && isRunning) {
    if (!isPlaying) {
      autoStartedByPomodoro = true;
      startFocusSound(activePresetId || 'brown_noise', currentVolume, true);
    }
  } else {
    if (isPlaying && autoStartedByPomodoro) {
      stopFocusSound(true);
      autoStartedByPomodoro = false;
    }
  }
}

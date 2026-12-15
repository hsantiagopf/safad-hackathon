import { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  ANTI_CHEAT_LIMITS,
  SCIENTIFIC_TIMER_PROFILES,
  COLLECTIBLE_ARTIFACTS,
  clampFocusMinutes,
  verifyBlockCompletionIntegrity,
  getInitialRewardsState,
  getInitialTimerConfig,
  getTodayDateKey,
  getDayDistanceToToday,
  sanitizeRewardsState,
  calculateLevelStatus,
  calculateSessionReward,
  applyFocusBlockCompletion,
  applyPartialSession,
  effectiveMinutes,
  restoreActiveBlock,
  getDailyQuestsStatus,
  evaluateNewAchievements,
  createPomodoroBackupPayload,
  validateAndSanitizePomodoroBackup,
  normalizeCustomReward,
  suggestRewardTier,
  getRewardTier,
  getRewardAvailability,
  describeRewardLock,
} from './pomodoro';
import {
  playPomodoroBlockComplete,
  playBreakCompleteChime,
  playSuccessChime,
  playOvertimeWarningBeep,
  playChestRewardFanfare,
  notifyPomodoroState,
  triggerTransitionAlert,
} from './audio';
import { ensureIds, withRewardIds } from '../storage/ids';

export function usePomodoroSystem(showToast, { exams = [], persistence, onPartial } = {}) {
  // Exámenes vigentes: bloquean los premios de tiempo libre si hay uno en menos de 3 días
  const examsRef = useRef(exams);
  examsRef.current = exams;

  // El estado inicial ya viene cargado y saneado por el adaptador de persistencia (ver storage/app)
  // 1. Configuración del Temporizador (Sanitizada contra duraciones menores a 15 min)
  const [config, setConfig] = useState(persistence.initial.config);

  // 2. Perfiles Personalizados Guardados por el Usuario (Sanitizados a mín. 15m)
  const [customProfiles, setCustomProfiles] = useState(persistence.initial.customProfiles);

  // 3. Estado del Sistema de Recompensas y Estadísticas (Sanitizado contra recompensas sin bloques)
  const [rewards, setRewards] = useState(persistence.initial.rewards);
  const rewardsRef = useRef(rewards);
  rewardsRef.current = rewards;

  // Comandos de recompensas (completar bloque, canjear, comprar…): `updater` puro aplicado al estado más fresco.
  // En IndexedDB es una transacción atómica, así que dos pestañas no se pisan.
  // `updater` debe ser puro y determinista: se aplica al instante en pantalla y de nuevo sobre el disco.
  const commandsInFlight = useRef(0);
  const commitRewards = useCallback(
    (updater, options) => {
      setRewards(updater);
      commandsInFlight.current += 1;
      return persistence.commandRewards(updater, options).then((stored) => {
        commandsInFlight.current -= 1;
        // El disco manda (puede traer cambios de otra pestaña), salvo que haya otro comando en camino
        if (stored && commandsInFlight.current === 0) setRewards(stored);
        return stored;
      });
    },
    [persistence]
  );

  // 4. Estado en Vivo del Temporizador y Variables de Integridad Anti-Trampas
  // Bloque en curso guardado: se restaura EN PAUSA (el tiempo con la pestaña cerrada no cuenta)
  const [restored] = useState(() => restoreActiveBlock(persistence.initial.activeBlock));
  const [mode, setMode] = useState(restored?.block?.mode ?? 'focus'); // 'focus' | 'shortBreak' | 'longBreak'
  const [isRunning, setIsRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(
    () => restored?.block?.secondsLeft ?? clampFocusMinutes(config.focusMinutes) * 60
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(restored?.block?.elapsedSeconds ?? 0);
  const [lockedTargetSeconds, setLockedTargetSeconds] = useState(
    () => restored?.block?.lockedTargetSeconds ?? clampFocusMinutes(config.focusMinutes) * 60
  );
  const [hasClaimedCurrentBlock, setHasClaimedCurrentBlock] = useState(false);
  const [cycleBlockIndex, setCycleBlockIndex] = useState(restored?.cycleBlockIndex ?? 1);
  const objective=useRef(restored?.objective||null);
  const attemptIdRef=useRef(restored?.attemptId||null);
  const [closingSession,setClosingSession]=useState(null);
  const [blockIntention, setBlockIntention] = useState(restored?.blockIntention ?? '');
  const [microTasks, setMicroTasks] = useState(
    () =>
      restored?.microTasks ?? [
        { id: 'mt-1', text: 'Despejar escritorio y silenciar notificaciones del móvil', completed: false },
        { id: 'mt-2', text: 'Definir el objetivo concreto de este bloque de estudio', completed: false },
      ]
  );
  const [pendingChestReward, setPendingChestReward] = useState(null);

  // Blindaje Anti-Trampas: Bandera de sesión en Modo Simulación / Prueba
  const [isSimulationMode, setIsSimulationMode] = useState(false);
  const isSimulationRef = useRef(false);

  // Estado y sincronización de la cuenta atrás de cortesía antes del Overtime (10s por defecto)
  const defaultGraceSec = Number(config.overtimeGraceSeconds) || 10;
  const [overtimeGraceState, setOvertimeGraceState] = useState({
    active: false,
    secondsRemaining: defaultGraceSec,
    totalSeconds: defaultGraceSec,
  });
  const overtimeGraceRef = useRef({
    active: false,
    remaining: defaultGraceSec,
    total: defaultGraceSec,
  });

  // Mantener actualizado el total configurado cuando cambie en opciones si no está corriendo la cortesía
  useEffect(() => {
    if (!overtimeGraceRef.current.active) {
      const dur = Number(config.overtimeGraceSeconds) || 10;
      overtimeGraceRef.current.total = dur;
      overtimeGraceRef.current.remaining = dur;
    }
  }, [config.overtimeGraceSeconds]);

  // Refs sincrónicos para verificación estricta en el cierre del bloque
  const verifiedElapsedRef = useRef(elapsedSeconds);
  const secondsLeftRef = useRef(secondsLeft);
  const lockedTargetRef = useRef(lockedTargetSeconds);
  const blockClaimedRef = useRef(false);
  const modeRef = useRef(mode);

  useEffect(() => {
    secondsLeftRef.current = secondsLeft;
  }, [secondsLeft]);

  useEffect(() => {
    lockedTargetRef.current = lockedTargetSeconds;
  }, [lockedTargetSeconds]);

  useEffect(() => {
    blockClaimedRef.current = hasClaimedCurrentBlock;
  }, [hasClaimedCurrentBlock]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  // Persistencia: el adaptador decide el motor (IndexedDB o, si no sirve, localStorage)
  useEffect(() => {
    persistence.saveConfig(config);
  }, [config]);

  useEffect(() => {
    persistence.saveProfiles(customProfiles);
  }, [customProfiles]);

  useEffect(() => {
    persistence.saveRewards(rewards);
  }, [rewards]);

  // Detección reactiva en tiempo real del cambio de fecha a medianoche (24 horas)
  const lastCheckedDateKeyRef = useRef(getTodayDateKey());
  const isRunningRef = useRef(isRunning);
  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  const checkAndApplyDayRollover = useCallback(() => {
    const todayKey = getTodayDateKey();
    if (todayKey === lastCheckedDateKeyRef.current) {
      return;
    }

    // Transición no disruptiva: Si hay un bloque de enfoque corriendo a medianoche,
    // se mantiene la sesión activa sin interrupción; al completarse se acredita al nuevo día.
    if (isRunningRef.current && modeRef.current === 'focus') {
      return;
    }

    lastCheckedDateKeyRef.current = todayKey;

    commitRewards((prev) => {
      const sanitized = sanitizeRewardsState(prev);
      return sanitized;
    });

    if (showToast) {
      showToast('🌅 ¡Nuevo día! Meta diaria y Combo Flow reiniciados. ¡A por tu racha!');
    }
  }, [showToast, commitRewards]);

  // Listener reactivo en vivo de cambio de día (cada 30s + visibilitychange + focus)
  useEffect(() => {
    const handleCheck = () => checkAndApplyDayRollover();
    window.addEventListener('focus', handleCheck);
    document.addEventListener('visibilitychange', handleCheck);
    const interval = setInterval(handleCheck, 30000);
    return () => {
      window.removeEventListener('focus', handleCheck);
      document.removeEventListener('visibilitychange', handleCheck);
      clearInterval(interval);
    };
  }, [checkAndApplyDayRollover]);

  // Duración total en segundos del modo indicado
  const getTotalSecondsForMode = useCallback(
    (targetMode = mode, cfg = config) => {
      if (targetMode === 'shortBreak') {
        return Math.max(ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES, cfg.shortBreakMinutes) * 60;
      }
      if (targetMode === 'longBreak') {
        return Math.max(ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES, cfg.longBreakMinutes) * 60;
      }
      return clampFocusMinutes(cfg.focusMinutes) * 60;
    },
    [mode, config]
  );

  // Estado de integridad en vivo del bloque actual
  const blockIntegrity = verifyBlockCompletionIntegrity({
    mode,
    secondsLeft,
    verifiedElapsedSeconds: elapsedSeconds,
    lockedTargetSeconds,
    alreadyClaimed: hasClaimedCurrentBlock,
  });

  // Bono pendiente de micro-metas (solo se acredita si el bloque llega al 100% hasta 00:00)
  const completedMicroTasksCount = Math.min(
    ANTI_CHEAT_LIMITS.MAX_REWARDED_MICRO_TASKS_PER_BLOCK,
    microTasks.filter((t) => t.completed).length
  );
  const pendingMicroTaskBonus = {
    count: completedMicroTasksCount,
    coins: completedMicroTasksCount * ANTI_CHEAT_LIMITS.MICRO_TASK_BONUS_COINS,
    xp: completedMicroTasksCount * ANTI_CHEAT_LIMITS.MICRO_TASK_BONUS_XP,
  };

  // Formateo MM:SS
  const isOvertime =
    mode === 'focus' &&
    secondsLeft <= 0 &&
    elapsedSeconds >= lockedTargetSeconds &&
    !overtimeGraceState.active;
  const absSeconds = Math.abs(secondsLeft);
  const displayMinutes = String(Math.floor(absSeconds / 60)).padStart(2, '0');
  const displaySeconds = String(absSeconds % 60).padStart(2, '0');
  const formattedTime = `${displayMinutes}:${displaySeconds}`;

  // Actualizar título de pestaña sutilmente cuando está corriendo
  useEffect(() => {
    const defaultTitle = 'Safad';
    if (isRunning) {
      if (overtimeGraceState.active) {
        document.title = `(⏳ ${overtimeGraceState.secondsRemaining}s) ¡100% Cumplido! | ${defaultTitle}`;
      } else {
        const prefix = isOvertime
          ? `+${formattedTime} 🔥`
          : `${formattedTime} ${mode === 'focus' ? '🧠' : '☕'}`;
        document.title = `(${prefix}) ${defaultTitle}`;
      }
    } else {
      document.title = defaultTitle;
    }
    return () => {
      document.title = defaultTitle;
    };
  }, [isRunning, formattedTime, mode, isOvertime, overtimeGraceState]);

  // Sincronización inteligente del sonido ambiental con los estados del Pomodoro
  useEffect(() => {
    notifyPomodoroState({ mode, isRunning });
  }, [mode, isRunning]);

  // Función blindada que procesa la finalización del bloque SOLO si cumplió el 100% del tiempo
  const finalizeFocusBlock = useCallback(() => {
    // Si el bloque lo lleva otra pestaña, no se reclama aquí (evita contarlo dos veces)
    if (persistence.timer.state() === 'other') return false;
    // Si la cortesía de Overtime estaba activa, cerrarla limpiamente
    if (overtimeGraceRef.current.active) {
      overtimeGraceRef.current = {
        active: false,
        remaining: 0,
        total: overtimeGraceRef.current.total,
      };
      setOvertimeGraceState({
        active: false,
        secondsRemaining: 0,
        totalSeconds: overtimeGraceRef.current.total,
      });
    }

    // BLINDAJE ANTI-TRAMPAS ESTRICTO:
    // Si la sesión proviene de una prueba o simulación, queda en un sandbox absoluto
    // donde NUNCA se alteran recompensas, XP, monedas, racha, ni historial.
    if (isSimulationRef.current) {
      isSimulationRef.current = false;
      setIsSimulationMode(false);
      blockClaimedRef.current = true;
      setHasClaimedCurrentBlock(true);
      setIsRunning(false);

      if (config.soundEnabled) {
        playPomodoroBlockComplete();
      }

      // Recompensa simulada (sandbox) con 0 XP y 0 Cristales
      const simulatedChest = calculateSessionReward({
        focusMinutes: 25,
        overtimeMinutes: 0,
        comboCount: rewards.currentCombo || 0,
        profileId: config.profileId,
        unlockedArtifacts: rewards.unlockedArtifacts || [],
        pityCounter: rewards.pityCounter || 0,
        completedMicroTasksCount: 0,
        isSimulation: true,
      });

      setPendingChestReward({
        ...simulatedChest,
        leveledUp: false,
        newLevelInfo: calculateLevelStatus(rewards.xp),
        newlyUnlockedAchievements: [],
      });
      setClosingSession({ completed: true, minutes: 25, seconds: lockedTargetRef.current, objective: null, blockId: attemptIdRef.current, sessionId: null, reward: simulatedChest, simulation: true });

      if (showToast) {
        showToast('🛡️ Anti-Trampas: Simulación completada. Cero XP y cero Cristales acreditados.');
      }
      return true;
    }

    const check = verifyBlockCompletionIntegrity({
      mode: modeRef.current,
      secondsLeft: secondsLeftRef.current,
      verifiedElapsedSeconds: verifiedElapsedRef.current,
      lockedTargetSeconds: lockedTargetRef.current,
      alreadyClaimed: blockClaimedRef.current,
      isSimulation: isSimulationRef.current,
    });

    if (!check.isValid) {
      if (showToast) {
        showToast(`🔒 Anti-Trampas: ${check.reason}`);
      }
      return false;
    }

    // Bloquear inmediatamente para evitar doble reclamo
    blockClaimedRef.current = true;
    setHasClaimedCurrentBlock(true);
    setIsRunning(false);

    const baseFocusMinutes = clampFocusMinutes(Math.round(lockedTargetRef.current / 60));
    const totalVerifiedMinutes = Math.max(
      baseFocusMinutes,
      Math.floor(verifiedElapsedRef.current / 60)
    );
    const overtimeMins = Math.max(0, totalVerifiedMinutes - baseFocusMinutes);

    if (config.soundEnabled) {
      playPomodoroBlockComplete();
    }

    const doneMicroTasks = Math.min(
      ANTI_CHEAT_LIMITS.MAX_REWARDED_MICRO_TASKS_PER_BLOCK,
      microTasks.filter((t) => t.completed).length
    );

    const input = {
      focusMinutes: baseFocusMinutes,
      overtimeMinutes: overtimeMins,
      profileId: config.profileId,
      completedMicroTasksCount: doneMicroTasks,
      intention: blockIntention,
      objective: objective.current?{...objective.current,seconds:verifiedElapsedRef.current,time:Date.now()}:null,
      attemptId: attemptIdRef.current,
      randomRoll: Math.random(),
      now: new Date(),
    };
    lastCheckedDateKeyRef.current = getTodayDateKey(input.now);

    // El cofre se muestra al instante con lo que hay en memoria; el comando atómico lo aplica al estado más fresco
    // (en IndexedDB, en la misma transacción que el historial). Solo si difieren (otra pestaña) se corrige el cofre.
    const shown = applyFocusBlockCompletion(rewardsRef.current, input).reward;
    setPendingChestReward(shown);
    const finishedObjective = objective.current;
    objective.current=null;
    const sessionId = 'ses-' + (input.objective?.blockId||attemptIdRef.current||input.now.getTime());
    setClosingSession({ completed: true, minutes: Math.max(baseFocusMinutes, Math.floor(verifiedElapsedRef.current / 60)), seconds: Math.floor(verifiedElapsedRef.current), objective: finishedObjective, blockId: input.objective?.blockId || attemptIdRef.current, sessionId, reward: shown });
    commitRewards((prev) => applyFocusBlockCompletion(prev, input).next, { clearActiveBlock: true, sessionId:input.objective?sessionId:undefined }).then((stored) => {
      const entry = stored?.sessionHistory?.find((s) => s.id === sessionId);
      if (entry && shown && (entry.coinsEarned !== shown.totalCoinsEarned || entry.xpEarned !== shown.totalXpEarned)) {
        setPendingChestReward((c) => (c ? { ...c, totalCoinsEarned: entry.coinsEarned, totalXpEarned: entry.xpEarned } : c));
      }
    });

    return true;
  }, [config, blockIntention, microTasks, showToast, commitRewards]);

  const finalizeRef = useRef(finalizeFocusBlock);
  useEffect(() => {
    finalizeRef.current = finalizeFocusBlock;
  }, [finalizeFocusBlock]);

  // Saltar inmediatamente la cuenta atrás de cortesía y arrancar el Overtime
  const skipOvertimeGrace = useCallback(() => {
    if (!overtimeGraceRef.current.active) return;
    const total = overtimeGraceRef.current.total;
    overtimeGraceRef.current = {
      active: false,
      remaining: 0,
      total,
    };
    setOvertimeGraceState({
      active: false,
      secondsRemaining: 0,
      totalSeconds: total,
    });
    // Iniciar Overtime inmediatamente decrementando 1 segundo a negativo
    secondsLeftRef.current = -1;
    setSecondsLeft(-1);
    verifiedElapsedRef.current = Math.max(verifiedElapsedRef.current, lockedTargetRef.current + 1);
    setElapsedSeconds(verifiedElapsedRef.current);
  }, []);

  // Función de prueba/simulación instantánea para verificar la cuenta atrás de cortesía (Modo Sandbox Seguro)
  const triggerTestOvertimeGrace = useCallback(() => {
    // Si hay una sesión real de estudio activa con progreso significativo, pedir confirmación para no anularla accidentalmente
    if (isRunning && mode === 'focus' && elapsedSeconds >= 30 && !isSimulationRef.current) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const proceed = window.confirm(
          'Tienes una sesión de estudio real en curso. Si activas la simulación de prueba, esta sesión pasará a modo de demostración y NO otorgará XP ni monedas. ¿Deseas continuar?'
        );
        if (!proceed) return;
      }
    }

    const graceDuration = Number(config.overtimeGraceSeconds) || 10;
    // Si el Escudo de Flow estaba apagado, activarlo para permitir la prueba
    if (!config.flowShieldEnabled) {
      setConfig((prev) => ({ ...prev, flowShieldEnabled: true }));
    }

    // BLINDAJE ANTI-TRAMPAS: Marcar activamente la sesión en Modo Simulación
    objective.current=null;
    isSimulationRef.current = true;
    setIsSimulationMode(true);

    setMode('focus');
    modeRef.current = 'focus';
    setIsRunning(true);
    setSecondsLeft(0);
    secondsLeftRef.current = 0;
    verifiedElapsedRef.current = lockedTargetRef.current;
    setElapsedSeconds(lockedTargetRef.current);
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);

    overtimeGraceRef.current = {
      active: true,
      remaining: graceDuration,
      total: graceDuration,
    };
    setOvertimeGraceState({
      active: true,
      secondsRemaining: graceDuration,
      totalSeconds: graceDuration,
    });

    if (config.soundEnabled) {
      playSuccessChime();
    }
    if (showToast) {
      showToast(`🧪 Modo Simulación: Probando cuenta atrás (${graceDuration}s) sin alterar estadísticas reales.`);
    }
  }, [config, isRunning, mode, elapsedSeconds, showToast]);

  // Cancela explícitamente el modo simulación y restaura el estado limpio
  const cancelSimulation = useCallback(() => {
    isSimulationRef.current = false;
    setIsSimulationMode(false);
    resetBlockCounters('focus', config);
    if (showToast) {
      showToast('🧪 Simulación cancelada. Temporizador restablecido a modo normal.');
    }
  }, [config, showToast]);

  // Terminar antes: registra los minutos efectivos una sola vez, sin recompensa ni combo.
  const finishEarly = useCallback((linkObjective = null) => {
    if (persistence.timer.state() === 'other') { showToast?.('Hay un temporizador activo en otra pestaña.'); return false; }
    if (isSimulationRef.current) { showToast?.('La simulación no registra sesiones reales.'); return false; }
    if (modeRef.current !== 'focus' || blockClaimedRef.current) return false;
    const seconds = Math.floor(verifiedElapsedRef.current);
    if (seconds < 60) { showToast?.('Aún no hay un minuto efectivo para registrar. Descarta el intento si fue accidental.'); return false; }
    const objectiveNow = linkObjective || objective.current;
    const blockId = objectiveNow?.blockId || attemptIdRef.current || 'attempt-' + Date.now();
    const objectiveForCredit = objectiveNow ? { ...objectiveNow, blockId, seconds, time: Date.now() } : null;
    const now = new Date();
    blockClaimedRef.current = true;
    setHasClaimedCurrentBlock(true);
    setIsRunning(false);
    objective.current = null;
    const sessionId = 'ses-' + blockId;
    commitRewards((prev) => applyPartialSession(prev, { seconds, objective: objectiveForCredit, attemptId: blockId, intention: blockIntention, profileId: config.profileId, now }).next, { clearActiveBlock: true, sessionId });
    setClosingSession({ completed: false, minutes: effectiveMinutes(seconds), objective: objectiveForCredit, blockId, sessionId, seconds });
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    return true;
  }, [blockIntention, config.profileId, commitRewards, showToast]);

  const closeSession = useCallback((action) => {
    setClosingSession(null);
    if (action === 'rest') {
      if (pendingChestReward) handleStartBreakFromModal();
      else { setMode('shortBreak'); modeRef.current = 'shortBreak'; const totalSec = getTotalSecondsForMode('shortBreak', config); verifiedElapsedRef.current = 0; setElapsedSeconds(0); setLockedTargetSeconds(totalSec); lockedTargetRef.current = totalSec; setSecondsLeft(totalSec); secondsLeftRef.current = totalSec; setIsRunning(!!config.autoStartBreaks); }
    } else {
      setPendingChestReward(null);
      resetBlockCounters('focus', config);
    }
  }, [pendingChestReward, config]);

  // Exponer helper global en window para pruebas rápidas desde la consola del navegador
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__testOvertimeGrace = triggerTestOvertimeGrace;
    }
    return () => {
      if (typeof window !== 'undefined') {
        delete window.__testOvertimeGrace;
      }
    };
  }, [triggerTestOvertimeGrace]);

  // Loop de 1 segundo del Temporizador con verificación monotónica
  useEffect(() => {
    if (!isRunning) return;

    let lastTickPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const interval = setInterval(() => {
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const deltaMs = nowPerf - lastTickPerf;
      lastTickPerf = nowPerf;

      // Avance monotónico verificado (1 segundo por tick real, máximo 2s si la pestaña en segundo plano tuvo throttling)
      const verifiedStep = deltaMs >= 1800 ? Math.min(2, Math.round(deltaMs / 1000)) : 1;

      // 1. Manejo de la cuenta atrás de cortesía de 10s antes del Overtime
      if (overtimeGraceRef.current.active) {
        const nextRemaining = Math.max(0, overtimeGraceRef.current.remaining - verifiedStep);
        overtimeGraceRef.current.remaining = nextRemaining;

        // Beeps armónicos suaves en los últimos 3 segundos (3, 2, 1)
        if (config.soundEnabled && nextRemaining <= 3 && nextRemaining >= 1) {
          playOvertimeWarningBeep(nextRemaining);
        }

        if (nextRemaining <= 0) {
          // Concluye la cortesía y pasa fluidamente al conteo de Overtime
          overtimeGraceRef.current.active = false;
          setOvertimeGraceState({
            active: false,
            secondsRemaining: 0,
            totalSeconds: overtimeGraceRef.current.total,
          });
          // A partir del siguiente segundo el cronómetro avanzará con +00:01
        } else {
          setOvertimeGraceState({
            active: true,
            secondsRemaining: nextRemaining,
            totalSeconds: overtimeGraceRef.current.total,
          });
        }

        // Durante la cortesía de 10s el reloj se mantiene pausado en 00:00 y no suma tiempo extra aún
        return;
      }

      verifiedElapsedRef.current += verifiedStep;
      setElapsedSeconds(verifiedElapsedRef.current);

      setSecondsLeft((prevSec) => {
        const nextSec = prevSec - verifiedStep;
        secondsLeftRef.current = nextSec;

        if (prevSec > 0 && nextSec <= 0) {
          if (modeRef.current === 'focus') {
            const alertFired = triggerTransitionAlert({
              phase: config.flowShieldEnabled ? 'overtime' : 'break',
            });

            if (config.flowShieldEnabled) {
              if (!alertFired && config.soundEnabled) {
                playSuccessChime();
              }

              // Si la cuenta atrás de cortesía está habilitada (por defecto 10 segundos)
              const isGraceEnabled = config.overtimeGraceCountdownEnabled !== false;
              if (isGraceEnabled) {
                const graceDuration = Math.max(3, Math.min(60, Number(config.overtimeGraceSeconds) || 10));
                overtimeGraceRef.current = {
                  active: true,
                  remaining: graceDuration,
                  total: graceDuration,
                };
                setOvertimeGraceState({
                  active: true,
                  secondsRemaining: graceDuration,
                  totalSeconds: graceDuration,
                });
                // Pausar el reloj en 00:00 y sincronizar el tiempo verificado en 100%
                verifiedElapsedRef.current = lockedTargetRef.current;
                setElapsedSeconds(lockedTargetRef.current);
                secondsLeftRef.current = 0;
                return 0;
              }

              if (showToast) {
                showToast(
                  '🔓 ¡100% del bloque completado! Tu Cofre está desbloqueado: reclámalo cuando quieras o sigue en Extra Flow.'
                );
              }
              return nextSec;
            } else {
              // Asegurar que el tiempo verificado cubra el objetivo al cruzar 00:00
              if (verifiedElapsedRef.current >= lockedTargetRef.current) {
                setTimeout(() => finalizeRef.current(), 40);
              }
              return 0;
            }
          } else {
            // Fin de descanso corto o largo
            if (config.soundEnabled) {
              playBreakCompleteChime();
            }
            if (showToast) {
              showToast('⚡ ¡Descanso terminado! Tu corteza prefrontal está lista para el siguiente bloque.');
            }
            setTimeout(() => {
              const nextFocusSec = clampFocusMinutes(config.focusMinutes) * 60;
              setMode('focus');
              modeRef.current = 'focus';
              verifiedElapsedRef.current = 0;
              setElapsedSeconds(0);
              setLockedTargetSeconds(nextFocusSec);
              lockedTargetRef.current = nextFocusSec;
              setSecondsLeft(nextFocusSec);
              secondsLeftRef.current = nextFocusSec;
              blockClaimedRef.current = false;
              setHasClaimedCurrentBlock(false);
              setIsRunning(!!config.autoStartFocus);
            }, 40);
            return 0;
          }
        }

        return nextSec;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, config, showToast]);

  // Verifica si el usuario intenta abandonar un bloque de enfoque en progreso
  const confirmAbandonActiveFocusBlock = (actionLabel = 'cambiar la configuración') => {
    if (mode === 'focus' && elapsedSeconds >= 30 && secondsLeft > 0) {
      const comboWarning =
        rewards.currentCombo > 0
          ? ` Además, tu racha actual de ${rewards.currentCombo}x volverá a 0x.`
          : '';
      const ok = window.confirm(
        `⚠️ Bloque de estudio en curso: Si decides ${actionLabel} antes de que el temporizador llegue a 00:00, este intento se descartará sin registrar minutos ni recompensa.${comboWarning} ¿Deseas descartarlo? Usa «Terminar antes» si quieres guardar el tiempo.`
      );
      if (!ok) return false;
      if (rewards.currentCombo > 0) {
        commitRewards((prev) => ({ ...prev, currentCombo: 0 }));
      }
      if (showToast) {
        showToast('Intento descartado sin registrar (sin recompensa)');
      }
    }
    return true;
  };

  // Reinicia los contadores del bloque de forma limpia
  function closeObjective(){
    // Cambiar de modo/perfil o reiniciar descarta el intento sin registrar sesión:
    // el registro con minutos (y sin recompensa) solo ocurre al terminar antes explícitamente.
    objective.current=null;
  }
  const resetBlockCounters = (targetMode, cfg) => {
    closeObjective();
    attemptIdRef.current = 'attempt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    isSimulationRef.current = false;
    setIsSimulationMode(false);
    const totalSec = getTotalSecondsForMode(targetMode, cfg);
    setIsRunning(false);
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    setLockedTargetSeconds(totalSec);
    lockedTargetRef.current = totalSec;
    setSecondsLeft(totalSec);
    secondsLeftRef.current = totalSec;
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);
    if (overtimeGraceRef.current.active) {
      overtimeGraceRef.current = {
        active: false,
        remaining: 0,
        total: overtimeGraceRef.current.total,
      };
      setOvertimeGraceState({
        active: false,
        secondsRemaining: 0,
        totalSeconds: overtimeGraceRef.current.total,
      });
    }
  };

  // Selección de Perfil Científico
  const selectProfile = (profile) => {
    if (!confirmAbandonActiveFocusBlock('cambiar de perfil')) return;

    const safeFocus = clampFocusMinutes(profile.focusMinutes);
    const updated = {
      ...config,
      profileId: profile.id,
      focusMinutes: safeFocus,
      shortBreakMinutes: Math.max(ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES, profile.shortBreakMinutes),
      longBreakMinutes: Math.max(ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES, profile.longBreakMinutes),
      sessionsBeforeLongBreak: Math.max(1, Math.min(12, profile.sessionsBeforeLongBreak)),
    };
    setConfig(updated);
    resetBlockCounters(mode, updated);

    if (showToast) {
      showToast(`Perfil activado: ${profile.name} (${safeFocus}/${updated.shortBreakMinutes} min)`);
    }
  };

  // Actualización de Configuración (Solo permite cambiar duraciones si el reloj no está en mitad de un bloque sin confirmar)
  const updateConfig = (partial) => {
    const isChangingDuration =
      partial.focusMinutes !== undefined ||
      partial.shortBreakMinutes !== undefined ||
      partial.longBreakMinutes !== undefined;

    if (isChangingDuration && (isRunning || (mode === 'focus' && elapsedSeconds >= 30 && secondsLeft > 0))) {
      if (!confirmAbandonActiveFocusBlock('modificar la duración del temporizador')) {
        return;
      }
    }

    setConfig((prev) => {
      const next = { ...prev, ...partial };
      if (next.focusMinutes !== undefined) {
        next.focusMinutes = clampFocusMinutes(next.focusMinutes);
      }
      if (next.shortBreakMinutes !== undefined) {
        next.shortBreakMinutes = Math.max(
          ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES,
          Math.min(ANTI_CHEAT_LIMITS.MAX_SHORT_BREAK_MINUTES, Math.round(Number(next.shortBreakMinutes) || 5))
        );
      }
      if (next.longBreakMinutes !== undefined) {
        next.longBreakMinutes = Math.max(
          ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES,
          Math.min(ANTI_CHEAT_LIMITS.MAX_LONG_BREAK_MINUTES, Math.round(Number(next.longBreakMinutes) || 20))
        );
      }

      if (isChangingDuration) {
        resetBlockCounters(mode, next);
      }
      return next;
    });
  };

  const saveCustomProfile = (name) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return false;
    const safeFocus = clampFocusMinutes(config.focusMinutes);
    const newProf = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      subtitle: `${safeFocus}m Enfoque • ${config.shortBreakMinutes}m Pausa`,
      badge: 'Mi Perfil',
      focusMinutes: safeFocus,
      shortBreakMinutes: config.shortBreakMinutes,
      longBreakMinutes: config.longBreakMinutes,
      sessionsBeforeLongBreak: config.sessionsBeforeLongBreak,
      color: 'rose',
      icon: 'Sliders',
      scientist: 'Configuración Personalizada del Usuario (Mín. 15m Verificado)',
      scienceSummary: 'Perfil adaptado a tu propio ritmo cognitivo y carga académica.',
      bestFor: 'Tu rutina personal de estudio.',
      flowRating: 5,
      xpBonusMultiplier: 1.05,
      isUserCustom: true,
    };
    setCustomProfiles((prev) => [newProf, ...prev]);
    setConfig((prev) => ({ ...prev, profileId: newProf.id, focusMinutes: safeFocus }));
    if (showToast) showToast(`✓ Perfil "${trimmed}" (${safeFocus}m) guardado en tus perfiles`);
    return true;
  };

  const deleteCustomProfile = (id) => {
    setCustomProfiles((prev) => prev.filter((p) => p.id !== id));
    if (config.profileId === id) {
      selectProfile(SCIENTIFIC_TIMER_PROFILES[0]);
    }
    if (showToast) showToast('Perfil personalizado eliminado');
  };

  const switchMode = (newMode, autoRun = false) => {
    if (newMode !== mode && !confirmAbandonActiveFocusBlock('cambiar a modo descanso')) {
      return;
    }
    isSimulationRef.current = false;
    setIsSimulationMode(false);
    if (overtimeGraceRef.current.active) {
      overtimeGraceRef.current = {
        active: false,
        remaining: 0,
        total: overtimeGraceRef.current.total,
      };
      setOvertimeGraceState({
        active: false,
        secondsRemaining: 0,
        totalSeconds: overtimeGraceRef.current.total,
      });
    }
    closeObjective();
    setMode(newMode);
    modeRef.current = newMode;
    const totalSec = getTotalSecondsForMode(newMode, config);
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    setLockedTargetSeconds(totalSec);
    lockedTargetRef.current = totalSec;
    setSecondsLeft(totalSec);
    secondsLeftRef.current = totalSec;
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);
    setIsRunning(autoRun);
  };

  const toggleRun = () => {
    if (timerOwner === 'other') {
      showToast?.('Hay un temporizador activo en otra pestaña. Usa «Continuar aquí».');
      return;
    }
    if (!attemptIdRef.current) attemptIdRef.current = 'attempt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    setIsRunning((prev) => !prev);
  };

  // Solo permite EXTENDER el tiempo (NUNCA restar tiempo para adelantar el reloj)
  const extendLiveTime = (positiveSeconds) => {
    const addSec = Math.max(60, Math.round(Number(positiveSeconds) || 60));
    setSecondsLeft((prev) => {
      const next = prev + addSec;
      secondsLeftRef.current = next;
      return next;
    });
    setLockedTargetSeconds((prevTarget) => {
      const nextTarget = prevTarget + addSec;
      lockedTargetRef.current = nextTarget;
      return nextTarget;
    });
    if (showToast) {
      showToast(`⏱️ Se añadieron +${Math.round(addSec / 60)} min al objetivo de este bloque.`);
    }
  };

  const resetCurrentBlock = () => {
    if (!confirmAbandonActiveFocusBlock('reiniciar el bloque')) {
      return;
    }
    resetBlockCounters(mode, config);
  };

  // Transición post-cofre hacia descanso o nuevo bloque
  const handleStartBreakFromModal = () => {
    const isSim = !!pendingChestReward?.isSimulation;
    setPendingChestReward(null);
    // Desmarcar micro-tareas para el próximo bloque
    setMicroTasks((prev) => prev.map((t) => ({ ...t, completed: false })));

    // Si venía de una simulación, NO avanzar el contador de bloques del ciclo
    const isLongBreakNext = cycleBlockIndex >= config.sessionsBeforeLongBreak;
    const nextMode = isLongBreakNext ? 'longBreak' : 'shortBreak';
    if (!isSim) {
      setCycleBlockIndex((prev) => (isLongBreakNext ? 1 : prev + 1));
    }

    // Asegurarse de limpiar banderas de simulación
    isSimulationRef.current = false;
    setIsSimulationMode(false);

    setMode(nextMode);
    modeRef.current = nextMode;
    const totalSec = getTotalSecondsForMode(nextMode, config);
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    setLockedTargetSeconds(totalSec);
    lockedTargetRef.current = totalSec;
    setSecondsLeft(totalSec);
    secondsLeftRef.current = totalSec;
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);
    setIsRunning(!!config.autoStartBreaks);
  };

  const handleStartNextFocusFromModal = () => {
    const isSim = !!pendingChestReward?.isSimulation;
    setPendingChestReward(null);
    setMicroTasks((prev) => prev.map((t) => ({ ...t, completed: false })));

    // Si venía de una simulación, NO avanzar el contador de bloques del ciclo
    if (!isSim) {
      setCycleBlockIndex((prev) => (prev >= config.sessionsBeforeLongBreak ? 1 : prev + 1));
    }

    // Asegurarse de limpiar banderas de simulación
    isSimulationRef.current = false;
    setIsSimulationMode(false);

    setMode('focus');
    modeRef.current = 'focus';
    const totalSec = getTotalSecondsForMode('focus', config);
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    setLockedTargetSeconds(totalSec);
    lockedTargetRef.current = totalSec;
    setSecondsLeft(totalSec);
    secondsLeftRef.current = totalSec;
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);
    setIsRunning(true);
  };

  // Reclamar Misión Diaria (solo si completed === true y no ha sido reclamada)
  const claimDailyQuest = (questId) => {
    const quests = getDailyQuestsStatus(rewards);
    const target = quests.find((q) => q.id === questId);
    if (!target || !target.completed || target.claimed) {
      if (showToast) {
        showToast('🔒 Debes completar los bloques requeridos antes de reclamar esta misión.');
      }
      return;
    }

    if (config.soundEnabled) playChestRewardFanfare('Raro');
    try {
      confetti({ particleCount: 55, spread: 60, origin: { y: 0.7 } });
    } catch {
      // ignore
    }

    commitRewards((prev) => {
      const todayKey = getTodayDateKey();
      const prevClaimed =
        prev.lastStudyDate === todayKey && Array.isArray(prev.claimedDailyQuests)
          ? prev.claimedDailyQuests
          : [];
      if (prevClaimed.includes(questId)) return prev;

      return {
        ...prev,
        xp: (prev.xp || 0) + target.rewardXp,
        coins: (prev.coins || 0) + target.rewardCoins,
        claimedDailyQuests: [...prevClaimed, questId],
      };
    });

    if (showToast) {
      showToast(`🎁 ¡Misión "${target.title}" reclamada! +${target.rewardCoins} 🪙 y +${target.rewardXp} ⚡`);
    }
  };

  // Comprar Artefacto Coleccionable (Solo con Cristales ganados estudiando, no otorga XP gratis)
  const buyArtifact = (artifactId) => {
    const art = COLLECTIBLE_ARTIFACTS.find((a) => a.id === artifactId);
    if (!art) return;
    if ((rewards.unlockedArtifacts || []).includes(artifactId)) return;
    if ((rewards.totalBlocksCompleted || 0) < 1 || (rewards.coins || 0) < art.cost) {
      if (showToast) {
        showToast(`🔒 Necesitas reunir ${art.cost} 🪙 estudiando para desbloquear este artefacto.`);
      }
      return;
    }

    if (config.soundEnabled) playChestRewardFanfare(art.rarity);
    try {
      confetti({ particleCount: 70, spread: 75, origin: { y: 0.65 } });
    } catch {
      // ignore
    }

    commitRewards((prev) => {
      if ((prev.coins || 0) < art.cost || (prev.unlockedArtifacts || []).includes(artifactId)) {
        return prev;
      }
      const nextUnlocked = [...(prev.unlockedArtifacts || []), artifactId];
      const candidate = { ...prev, unlockedArtifacts: nextUnlocked };
      const achEval = evaluateNewAchievements(candidate);
      const achCoins = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardCoins || 0), 0);
      const achXp = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardXp || 0), 0);

      return {
        ...prev,
        coins: (prev.coins || 0) - art.cost + achCoins,
        xp: (prev.xp || 0) + achXp,
        unlockedArtifacts: nextUnlocked,
        unlockedAchievements: achEval.allUnlockedIds,
      };
    });

    if (showToast) {
      showToast(`${art.emoji} ¡Desbloqueaste "${art.name}"! (${art.bonusLabel})`);
    }
  };

  // Canjear Premio Personal de la Vida Real (Requiere bloques reales completados y Cristales suficientes, 0 XP gratis)
  const redeemCustomReward = (rewardId) => {
    const item = (rewards.customRewardsCatalog || []).find((r) => r.id === rewardId);
    if (!item) return;

    if ((rewards.totalBlocksCompleted || 0) < 1) {
      if (showToast) {
        showToast('🔒 Debes completar al menos 1 bloque de estudio hasta 00:00 antes de canjear premios.');
      }
      return;
    }

    const normalizedItem = normalizeCustomReward(item);
    const availability = getRewardAvailability(normalizedItem, {
      claimedRewardsHistory: rewards.claimedRewardsHistory,
      exams: examsRef.current,
    });
    if (!availability.available) {
      if (showToast) showToast(describeRewardLock(availability));
      return;
    }

    const safeCost = Math.max(ANTI_CHEAT_LIMITS.MIN_CUSTOM_REWARD_COST, normalizedItem.cost);
    if ((rewards.coins || 0) < safeCost) {
      if (showToast) {
        showToast(`🔒 Te faltan ${safeCost - (rewards.coins || 0)} 🪙 Cristales. ¡Completa otro bloque de estudio!`);
      }
      return;
    }

    if (config.soundEnabled) playSuccessChime();
    try {
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.65 } });
    } catch {
      // ignore
    }

    // id y hora fijados fuera: el updater se aplica en pantalla y en disco y debe dar lo mismo
    const claimedAt = new Date();
    commitRewards((prev) => {
      if ((prev.coins || 0) < safeCost || (prev.totalBlocksCompleted || 0) < 1) return prev;

      const nextCount = (prev.customRewardsClaimedCount || 0) + 1;
      const candidate = { ...prev, customRewardsClaimedCount: nextCount };
      const achEval = evaluateNewAchievements(candidate);
      const achCoins = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardCoins || 0), 0);
      const achXp = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardXp || 0), 0);

      const historyItem = {
        id: `claim-${claimedAt.getTime()}`,
        rewardId: item.id,
        tier: normalizedItem.tier,
        title: item.title,
        emoji: item.emoji,
        cost: safeCost,
        claimedAt: claimedAt.toISOString(),
      };

      return {
        ...prev,
        coins: (prev.coins || 0) - safeCost + achCoins,
        xp: (prev.xp || 0) + achXp,
        customRewardsClaimedCount: nextCount,
        unlockedAchievements: achEval.allUnlockedIds,
        claimedRewardsHistory: [historyItem, ...(prev.claimedRewardsHistory || []).slice(0, 19)],
      };
    });

    if (showToast) {
      showToast(`${item.emoji} ¡Premio canjeado: "${item.title}"! Te lo ganaste estudiando.`);
    }
  };

  // Crear premio propio: su tipo (elegido o deducido del nombre) fija el rango de precio.
  // El tiempo libre se calcula por duración (1 h de ocio = 2 h de estudio).
  const addCustomReward = ({ title, emoji = '🎁', cost = 150, category, tier, hours }) => {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle) return null;
    const normalized = normalizeCustomReward({
      title: cleanTitle,
      cost: Math.round(Number(cost) || 150),
      tier: tier || suggestRewardTier(cleanTitle) || undefined,
      hours,
    });
    const tierInfo = getRewardTier(normalized.tier);
    const newReward = {
      id: `custom-rew-${Date.now()}`,
      title: cleanTitle,
      emoji: emoji || '🎁',
      cost: normalized.cost,
      tier: normalized.tier,
      ...(normalized.hours ? { hours: normalized.hours } : {}),
      category: category || tierInfo.label,
    };
    commitRewards((prev) => ({
      ...prev,
      customRewardsCatalog: [newReward, ...(prev.customRewardsCatalog || [])],
    }));
    if (showToast) {
      const adjusted = normalized.cost !== Math.round(Number(cost) || 150);
      showToast(
        adjusted
          ? `Premio "${cleanTitle}" añadido como ${tierInfo.label}: ${normalized.cost} 🪙 (precio ajustado a su tipo)`
          : `Premio "${cleanTitle}" (${normalized.cost} 🪙) añadido a tu Tienda de Recompensas`
      );
    }
    return newReward;
  };

  // Estado de canje de un premio (tiempo de espera y bloqueo por exámenes cercanos) para la interfaz
  const getCustomRewardStatus = (rewardId) => {
    const item = (rewards.customRewardsCatalog || []).find((r) => r.id === rewardId);
    if (!item) return { available: false, reason: 'missing' };
    return getRewardAvailability(normalizeCustomReward(item), {
      claimedRewardsHistory: rewards.claimedRewardsHistory,
      exams: examsRef.current,
    });
  };

  const deleteCustomReward = (rewardId) => {
    commitRewards((prev) => ({
      ...prev,
      customRewardsCatalog: (prev.customRewardsCatalog || []).filter((r) => r.id !== rewardId),
    }));
  };

  // Micro-tareas de sesión: NO entregan monedas al instante (para impedir farmeo);
  // su bono se acumula en pendingMicroTaskBonus y SOLO se acredita al completar el bloque a 00:00
  const addMicroTask = (text) => {
    const clean = (text || '').trim();
    if (!clean) return;
    setMicroTasks((prev) => [
      ...prev,
      { id: `mt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: clean, completed: false },
    ]);
  };

  const toggleMicroTask = (id) => {
    setMicroTasks((prev) =>
      prev.map((t) => {
        if (t.id === id) {
          return { ...t, completed: !t.completed };
        }
        return t;
      })
    );
  };

  const deleteMicroTask = (id) => {
    setMicroTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const setDailyGoalMinutes = (mins) => {
    commitRewards((prev) => ({
      ...prev,
      dailyGoalMinutes: Math.max(45, Number(mins) || 90),
    }));
  };

  // Exportar todo el estado del Pomodoro con firma de integridad
  const exportPomodoroBackup = () => {
    return createPomodoroBackupPayload({
      config,
      customProfiles,
      rewards,
      microTasks,
      blockIntention,
      cycleBlockIndex,
    });
  };

  // Restaurar y verificar todo el estado del Pomodoro desde un backup
  const restorePomodoroBackup = (rawPomodoro) => {
    const validation = validateAndSanitizePomodoroBackup(rawPomodoro);
    if (!validation.isValid) {
      return validation;
    }

    const { sanitized } = validation;
    // Restaurar reemplaza a propósito. Ids garantizados: IndexedDB guarda por id
    const restoredRewards = withRewardIds(sanitized.rewards);
    persistence.replacePomodoro(restoredRewards);
    setIsRunning(false);
    setPendingChestReward(null);
    setConfig(sanitized.config);
    setCustomProfiles(ensureIds(sanitized.customProfiles, 'custom'));
    setRewards(restoredRewards);
    setMicroTasks(
      sanitized.microTasks.length > 0
        ? sanitized.microTasks
        : [
            { id: 'mt-1', text: 'Despejar escritorio y silenciar notificaciones del móvil', completed: false },
            { id: 'mt-2', text: 'Definir el objetivo concreto de este bloque de estudio', completed: false },
          ]
    );
    setBlockIntention(sanitized.blockIntention);
    setCycleBlockIndex(sanitized.cycleBlockIndex);

    // Reiniciar el reloj con la configuración restaurada y limpiar banderas de prueba
    isSimulationRef.current = false;
    setIsSimulationMode(false);
    setMode('focus');
    modeRef.current = 'focus';
    const focusSec = clampFocusMinutes(sanitized.config.focusMinutes) * 60;
    verifiedElapsedRef.current = 0;
    setElapsedSeconds(0);
    setLockedTargetSeconds(focusSec);
    lockedTargetRef.current = focusSec;
    setSecondsLeft(focusSec);
    secondsLeftRef.current = focusSec;
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);

    return { isValid: true };
  };

  // Reiniciar datos de Pomodoro a su estado inicial limpio
  // Destructivo: solo lo usa "Eliminar todos los datos" (confirmado por el usuario)
  const resetPomodoroData = () => {
    objective.current=null;
    const initCfg = getInitialTimerConfig();
    const initRew = getInitialRewardsState();
    persistence.replacePomodoro(initRew);
    setIsRunning(false);
    setPendingChestReward(null);
    setConfig(initCfg);
    setCustomProfiles([]);
    setRewards(initRew);
    setBlockIntention('');
    setCycleBlockIndex(1);
    resetBlockCounters('focus', initCfg);
  };

  // ---------------------------------------------------------------------------------------------
  // Bloque en curso y varias pestañas: se guarda una instantánea y solo la pestaña dueña corre el reloj
  // ---------------------------------------------------------------------------------------------
  const timerLock = persistence.timer;
  const [timerOwner, setTimerOwner] = useState(() => timerLock.state());
  const timerActive = !isSimulationMode && (isRunning || (elapsedSeconds > 0 && !hasClaimedCurrentBlock));
  const timerActiveRef = useRef(timerActive);
  timerActiveRef.current = timerActive;
  const configRef = useRef(config);
  configRef.current = config;
  const snapshotRef = useRef(null);
  const transitionRef = useRef(null);
  const handingOverRef = useRef(false); // cediendo o recibiendo el bloque: ni guardar ni soltar el lock
  const ownerRef = useRef(timerOwner);

  const discardLocalBlock = () => { objective.current=null;resetBlockCounters(modeRef.current, configRef.current); };

  const applyRestoredBlock = (shared) => {
    if (shared) {
      setCycleBlockIndex(shared.cycleBlockIndex);
      setBlockIntention(shared.blockIntention);
      if (shared.microTasks) setMicroTasks(shared.microTasks);
    }
    objective.current=shared?.objective||null;
    attemptIdRef.current=shared?.attemptId||shared?.objective?.blockId||attemptIdRef.current;
    const block = shared?.block;
    if (!block) {
      discardLocalBlock();
      return false;
    }
    setIsRunning(false);
    setMode(block.mode);
    modeRef.current = block.mode;
    verifiedElapsedRef.current = block.elapsedSeconds;
    setElapsedSeconds(block.elapsedSeconds);
    lockedTargetRef.current = block.lockedTargetSeconds;
    setLockedTargetSeconds(block.lockedTargetSeconds);
    secondsLeftRef.current = block.secondsLeft;
    setSecondsLeft(block.secondsLeft);
    blockClaimedRef.current = false;
    setHasClaimedCurrentBlock(false);
    return true;
  };
  const loadSharedBlock = async () => applyRestoredBlock(restoreActiveBlock(await persistence.loadActiveBlock()));

  // Guardar: al instante en cada transición; con el reloj en marcha, como mucho cada 5 s
  useEffect(() => {
    if (handingOverRef.current) return;
    if (isSimulationRef.current) {
      // Una simulación anula el bloque real: que no quede nada que restaurar
      if (timerLock.state() !== 'other' && snapshotRef.current && !snapshotRef.current.claimed) {
        snapshotRef.current = { ...snapshotRef.current, claimed: true, savedAt: Date.now() };
        persistence.saveActiveBlock(snapshotRef.current, { immediate: true });
      }
      return;
    }
    const snapshot = { objective:objective.current, mode, secondsLeft, elapsedSeconds, lockedTargetSeconds, cycleBlockIndex, blockIntention, microTasks, claimed: hasClaimedCurrentBlock, savedAt: Date.now() };
    snapshot.attemptId = attemptIdRef.current;
    snapshotRef.current = snapshot;
    const owner = timerLock.state();
    if (timerActive ? owner !== 'mine' : owner !== 'free' && owner !== 'mine') return;
    const key = [mode, isRunning, lockedTargetSeconds, cycleBlockIndex, hasClaimedCurrentBlock, microTasks, timerActive];
    const immediate = !transitionRef.current || key.some((v, i) => v !== transitionRef.current[i]);
    transitionRef.current = key;
    persistence.saveActiveBlock(snapshot, { immediate });
  }, [mode, isRunning, secondsLeft, elapsedSeconds, lockedTargetSeconds, cycleBlockIndex, blockIntention, microTasks, hasClaimedCurrentBlock, timerOwner]);

  useEffect(() => {
    const unsubscribe = timerLock.subscribe((owner) => {
      // Al liberarse el de otra pestaña, primero se lee lo que dejó antes de guardar nada
      if (ownerRef.current === 'other' && owner === 'free') handingOverRef.current = true;
      else if (owner === 'other') handingOverRef.current = false;
      setTimerOwner(owner);
    });
    setTimerOwner(timerLock.state());
    timerLock.refresh().then((owner) => {
      if (owner !== 'other' && restored?.block) showToast?.('⏸️ Tu bloque en curso se restauró en pausa');
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const was = ownerRef.current;
    ownerRef.current = timerOwner;
    if (was === 'other' && timerOwner === 'free') {
      loadSharedBlock().finally(() => {
        handingOverRef.current = false;
        transitionRef.current = null;
      });
    }
  }, [timerOwner]);

  // La pestaña con un bloque activo (corriendo o en pausa con progreso) tiene el lock
  useEffect(() => {
    if (handingOverRef.current || timerOwner === 'unknown') return;
    if (timerActive) {
      if (timerOwner !== 'mine') timerLock.acquire().then((ok) => ok || discardLocalBlock());
    } else if (timerOwner === 'mine') {
      timerLock.release();
    }
  }, [timerActive, timerOwner]);

  useEffect(() => {
    timerLock.setYieldHandler(async ({ stolen }) => {
      handingOverRef.current = true;
      setIsRunning(false);
      if (!stolen && snapshotRef.current) {
        await persistence.saveActiveBlock({ ...snapshotRef.current, savedAt: Date.now() }, { immediate: true });
      }
      discardLocalBlock();
      showToast?.('⏯️ El temporizador continúa en otra pestaña');
    });
  }, []);

  // Al ocultar o cerrar la pestaña, guardar el último segundo verificado
  useEffect(() => {
    const flushBlock = () => {
      if (!isSimulationRef.current && timerActiveRef.current && timerLock.state() === 'mine' && snapshotRef.current) {
        persistence.saveActiveBlock({ ...snapshotRef.current, savedAt: Date.now() }, { immediate: true });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushBlock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushBlock);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushBlock);
    };
  }, []);

  const takeOverTimer = async () => {
    handingOverRef.current = true;
    try {
      if (!(await timerLock.takeOver())) return;
      if (!(await loadSharedBlock())) timerLock.release();
      showToast?.('⏯️ Temporizador traído a esta pestaña, en pausa');
    } finally {
      handingOverRef.current = false;
      transitionRef.current = null;
    }
  };

  // Cambios de otra pestaña (ajustes, perfiles, progreso)
  const applyRemoteRef = useRef(null);
  applyRemoteRef.current = (patch) => {
    if (patch.config) {
      setConfig(patch.config);
      if (!timerActiveRef.current) resetBlockCounters(modeRef.current, patch.config);
    }
    if (patch.customProfiles) setCustomProfiles(patch.customProfiles);
    if (patch.rewards && commandsInFlight.current === 0) setRewards(patch.rewards);
  };
  const applyRemote = useCallback((patch) => applyRemoteRef.current(patch), []);

  return {
    config,
    customProfiles,
    rewards,
    mode,
    isRunning,
    secondsLeft,
    elapsedSeconds,
    lockedTargetSeconds,
    blockIntegrity,
    pendingMicroTaskBonus,
    isOvertime,
    isSimulationMode,
    cancelSimulation,
    overtimeGraceState,
    skipOvertimeGrace,
    triggerTestOvertimeGrace,
    formattedTime,
    cycleBlockIndex,
    timerOwner,
    takeOverTimer,
    applyRemote,
    // Historial completo (más allá de la ventana de 30 en memoria)
    loadOlderSessions: persistence.loadOlderSessions,
    countSessions: persistence.countSessions,
    blockIntention,
    setBlockIntention,
    microTasks,
    pendingChestReward,
    setPendingChestReward,
    selectProfile,
    updateConfig,
    saveCustomProfile,
    deleteCustomProfile,
    switchMode,
    toggleRun,
    objective:objective.current,
    startObjective(item){
      if(timerOwner==='other'||timerActive||isSimulationMode||pendingChestReward||mode!=='focus')return false;
      resetBlockCounters('focus',config);
      objective.current=item;
      attemptIdRef.current=item.blockId||attemptIdRef.current;
      setBlockIntention(item.label);
      setIsRunning(true);
      return true;
    },
    extendLiveTime,
    resetCurrentBlock,
    finalizeFocusBlock,
    finishEarly,
    closingSession,
    setClosingSession,
    closeSession,
    handleStartBreakFromModal,
    handleStartNextFocusFromModal,
    claimDailyQuest,
    buyArtifact,
    redeemCustomReward,
    addCustomReward,
    deleteCustomReward,
    getCustomRewardStatus,
    addMicroTask,
    toggleMicroTask,
    deleteMicroTask,
    setDailyGoalMinutes,
    getTotalSecondsForMode,
    exportPomodoroBackup,
    restorePomodoroBackup,
    resetPomodoroData,
  };
}

import React, { useState, useEffect, useRef } from 'react';
import { Timer, ChartNoAxesCombined, Boxes, ChevronDown, Zap, Settings2 } from 'lucide-react';
import { getProfileContent } from './pomodoro/profileContent';
import './pomodoro/flow.css';
import {
  ANTI_CHEAT_LIMITS,
  SCIENTIFIC_TIMER_PROFILES,
  SCIENTIFIC_BREAK_TIPS,
  getCognitiveFlowPhase,
  calculateLevelStatus,
  getComboMultiplier,
  getArtifactBonuses,
  getDailyQuestsStatus,
} from '../utils/pomodoro';
import { SessionClosing } from './pomodoro/SessionClosing';
import { TimerTab } from './pomodoro/TimerTab';
import { ProgressTab } from './pomodoro/ProgressTab';
import { CollectionTab } from './pomodoro/CollectionTab';
import { SettingsSheet } from './pomodoro/SettingsSheet';
import { ZenMode } from './pomodoro/ZenMode';
import { RpgBar } from './pomodoro/RpgBar';
import { ProfileChips, ProfileWhyLine } from './pomodoro/ProfileBar';
import { getPhaseTheme, getPhaseCssVars } from './ui/tokens';

const POMODORO_TABS = [
  { id: 'timer', label: 'Temporizador', icon: Timer },
  { id: 'progress', label: 'Progreso', icon: ChartNoAxesCombined },
  { id: 'collection', label: 'Colección', icon: Boxes },
];

/**
 * Pomodoro Flow v3.
 * La lógica de estado, atajos de teclado (Esc, Espacio, Enter) y handlers es la de v2.12.7;
 * la interfaz se reparte en tres pestañas y piezas en ./pomodoro/.
 */
export function PomodoroSection({ pomodoro, onExportData, onImportData, subjects = [], onAssessClosing, onLinkClosing, onFinishToday }) {
  const {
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
    extendLiveTime,
    resetCurrentBlock,
    finalizeFocusBlock,
    handleStartBreakFromModal,
    handleStartNextFocusFromModal,
    claimDailyQuest,
    buyArtifact,
    redeemCustomReward,
    addCustomReward,
    deleteCustomReward,
    addMicroTask,
    toggleMicroTask,
    deleteMicroTask,
    setDailyGoalMinutes,
    getTotalSecondsForMode,
  } = pomodoro;

  // Modo Zen Pantalla Completa exclusivo del Pomodoro con transiciones suaves
  const [isZenOpen, setIsZenOpen] = useState(false);
  const [isZenClosing, setIsZenClosing] = useState(false);
  const zenCloseTimerRef = useRef(null);

  const handleOpenZen = () => {
    if (zenCloseTimerRef.current) clearTimeout(zenCloseTimerRef.current);
    setIsZenClosing(false);
    setIsZenOpen(true);
  };

  const handleCloseZen = () => {
    if (isZenClosing || !isZenOpen) return;
    setIsZenClosing(true);
    zenCloseTimerRef.current = setTimeout(() => {
      setIsZenOpen(false);
      setIsZenClosing(false);
    }, 250);
  };

  // Atajo de teclado Escape para salir de Modo Zen de forma ergonómica y fluida
  useEffect(() => {
    if (!isZenOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleCloseZen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenOpen, isZenClosing]);

  // Limpieza del temporizador zen al desmontar el componente
  useEffect(() => {
    return () => {
      if (zenCloseTimerRef.current) clearTimeout(zenCloseTimerRef.current);
    };
  }, []);

  // Atajos de teclado ergonómicos durante la cuenta atrás de cortesía de 10s previa al Overtime
  useEffect(() => {
    if (!overtimeGraceState?.active) return;

    const handleGraceKeyDown = (e) => {
      // Ignorar eventos si el foco se encuentra en un campo de texto editable
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        skipOvertimeGrace();
      } else if (e.code === 'Enter') {
        e.preventDefault();
        if (finalizeFocusBlock() && isZenOpen) {
          handleCloseZen();
        }
      }
    };

    window.addEventListener('keydown', handleGraceKeyDown);
    return () => window.removeEventListener('keydown', handleGraceKeyDown);
  }, [overtimeGraceState?.active, skipOvertimeGrace, finalizeFocusBlock, isZenOpen]);
  // Índice de consejo de descanso científico
  const [breakTipIndex, setBreakTipIndex] = useState(0);

  // Inputs de formularios locales
  const [newMicroTaskText, setNewMicroTaskText] = useState('');
  const [customProfileName, setCustomProfileName] = useState('');
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardEmoji, setNewRewardEmoji] = useState('🍨');
  const [newRewardCost, setNewRewardCost] = useState(200);

  // Cálculos derivados en tiempo real
  const totalSecondsForCurrentMode =
    mode === 'focus' ? Math.max(lockedTargetSeconds, getTotalSecondsForMode(mode, config)) : getTotalSecondsForMode(mode, config);
  const progressRatio = isOvertime
    ? 1
    : Math.min(
        1,
        Math.max(0, (totalSecondsForCurrentMode - secondsLeft) / Math.max(1, totalSecondsForCurrentMode))
      );

  const cognitivePhase = getCognitiveFlowPhase(elapsedSeconds, totalSecondsForCurrentMode);
  const levelInfo = calculateLevelStatus(rewards.xp);
  const comboInfo = getComboMultiplier(rewards.currentCombo);
  const artifactBonuses = getArtifactBonuses(rewards.unlockedArtifacts);
  const dailyQuests = getDailyQuestsStatus(rewards);

  const allProfiles = [...customProfiles, ...SCIENTIFIC_TIMER_PROFILES];
  const activeProfileObj =
    allProfiles.find((p) => p.id === config.profileId) || SCIENTIFIC_TIMER_PROFILES[0];

  const dailyGoalPct = Math.min(
    100,
    Math.round(((rewards.todayMinutes || 0) / Math.max(45, rewards.dailyGoalMinutes || 90)) * 100)
  );

  // Parámetros del anillo SVG
  const circleRadius = 126;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset = circleCircumference * (1 - progressRatio);

  const currentBreakTip =
    SCIENTIFIC_BREAK_TIPS[breakTipIndex % SCIENTIFIC_BREAK_TIPS.length] || SCIENTIFIC_BREAK_TIPS[0];

  const handleAddMicroTaskSubmit = (e) => {
    e.preventDefault();
    if (!newMicroTaskText.trim()) return;
    addMicroTask(newMicroTaskText);
    setNewMicroTaskText('');
  };

  const handleSaveCustomProfileSubmit = (e) => {
    e.preventDefault();
    if (saveCustomProfile(customProfileName)) {
      setCustomProfileName('');
    }
  };

  const handleCreateCustomRewardSubmit = (e) => {
    e.preventDefault();
    if (!newRewardTitle.trim()) return;
    addCustomReward({
      title: newRewardTitle,
      emoji: newRewardEmoji || '🎁',
      cost: Math.max(ANTI_CHEAT_LIMITS.MIN_CUSTOM_REWARD_COST, Number(newRewardCost) || 150),
      category: 'Mi Premio',
    });
    setNewRewardTitle('');
  };

  // ===================== v3: shell con pestañas =====================
  const [activeTab, setActiveTab] = useState('timer'); // 'timer' | 'progress' | 'collection'
  const [profilesOpen, setProfilesOpen] = useState(false);
  const profileButton = useRef(null);
  const goTab = (id) => {
    setProfilesOpen(false);
    setActiveTab(id);
  };
  const handleSelectProfile = (profile) => {
    selectProfile(profile);
    setProfilesOpen(false);
    profileButton.current?.focus();
  };
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const theme = getPhaseTheme(mode, cognitivePhase.id, isOvertime);

  const ctx = {
    pomodoro,
    theme,
    progressRatio,
    cognitivePhase,
    levelInfo,
    comboInfo,
    artifactBonuses,
    dailyQuests,
    dailyGoalPct,
    allProfiles,
    activeProfileObj,
    currentBreakTip,
    setBreakTipIndex,
    newMicroTaskText,
    setNewMicroTaskText,
    handleAddMicroTaskSubmit,
    customProfileName,
    setCustomProfileName,
    handleSaveCustomProfileSubmit,
    newRewardTitle,
    setNewRewardTitle,
    newRewardEmoji,
    setNewRewardEmoji,
    newRewardCost,
    setNewRewardCost,
    handleCreateCustomRewardSubmit,
    onExportData,
    onImportData,
    onOpenZen: handleOpenZen,
    onGoTab: goTab,
    onOpenSettings: () => setIsSettingsOpen(true),
  };

  const claimableQuests = dailyQuests.filter((q) => q.completed && !q.claimed).length;

  return (
    <div key="pomodoro" className="flow flow-dashboard flex flex-col enter" style={getPhaseCssVars(theme)}>
      {pomodoro.timerOwner === 'other' && (
        <div role="status" data-testid="timer-elsewhere" className="flow-panel p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold">Temporizador activo en otra pestaña</p>
          <button type="button" onClick={pomodoro.takeOverTimer} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm">
            Continuar aquí
          </button>
        </div>
      )}
      {/* Cabecera: pestañas del Pomodoro y perfiles científicos */}
      <div className="flow-header">
        <div className="flow-segmented self-start shrink-0" role="tablist" aria-label="Pomodoro Flow">
          {POMODORO_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-tour={`flow-tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => goTab(tab.id)}
              className={`flow-segment is-brand relative inline-flex items-center gap-2 whitespace-nowrap ${activeTab === tab.id ? 'is-on' : ''}`}
            >
              <tab.icon size={17} aria-hidden="true" /> {tab.label}
              {tab.id === 'progress' && claimableQuests > 0 && (
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: 'var(--flow-amber)', boxShadow: '0 0 8px var(--flow-amber)' }}
                  aria-label={`${claimableQuests} misiones listas para reclamar`}
                />
              )}
            </button>
          ))}
        </div>
        {activeTab === 'timer' && (
          <div className="prefs">
            <button type="button" data-tour="flow-profile" className="flow-btn flow-btn-ghost" ref={profileButton}
              aria-expanded={profilesOpen} aria-controls="flow-profiles"
              onClick={() => setProfilesOpen(open => !open)}>
              <Zap size={16} /><span>{getProfileContent(activeProfileObj).chip}</span>
              <b>{config.focusMinutes}/{config.shortBreakMinutes}</b><ChevronDown size={15} />
            </button>
            <button type="button" data-tour="flow-settings" className="flow-btn flow-btn-ghost" onClick={ctx.onOpenSettings}>
              <Settings2 size={16} /> Ajustes
            </button>
          </div>
        )}
      </div>

      {activeTab === 'timer' && profilesOpen && (
        <div id="flow-profiles" className="chooser flow-panel">
          <ProfileChips ctx={ctx} onSelect={handleSelectProfile} onOpenSettings={ctx.onOpenSettings} />
          <ProfileWhyLine ctx={ctx} onOpenSettings={ctx.onOpenSettings} />
        </div>
      )}

      {/* Barra RPG: siempre visible */}
      <RpgBar ctx={ctx} />

      {activeTab === 'timer' && (
        <div key="tab-timer" className="enter">
          <TimerTab ctx={ctx} />
        </div>
      )}
      {activeTab === 'progress' && (
        <div key="tab-progress" className="enter">
          <ProgressTab ctx={ctx} />
        </div>
      )}
      {activeTab === 'collection' && (
        <div key="tab-collection" className="enter">
          <CollectionTab ctx={ctx} />
        </div>
      )}

      {/* Cierre único de la sesión (sin modales encadenados) */}
      {pomodoro.closingSession && (
        <SessionClosing
          closing={pomodoro.closingSession}
          subjects={subjects}
          onAssess={(decision, unitId) => onAssessClosing?.(decision, unitId)}
          onLink={(unitId) => onLinkClosing?.(unitId)}
          onClose={(action) => { pomodoro.closeSession(action); if (action === 'today') onFinishToday?.(); }}
        />
      )}

      <ZenMode ctx={ctx} isOpen={isZenOpen} isClosing={isZenClosing} onClose={handleCloseZen} />

      <SettingsSheet isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} ctx={ctx} />
    </div>
  );
}

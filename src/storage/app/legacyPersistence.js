import {
  STORAGE_KEY,
  PINNED_STORAGE_KEY,
  HIDE_FINALIZED_KEY,
  loadExamsSafe,
  loadPomodoroStateSafe,
  isStillDefault,
  createWriteGuard,
} from '../../domain/persistence.js';
import { POMODORO_STORAGE_KEYS, getInitialTimerConfig, getInitialRewardsState } from '../../utils/pomodoro.js';
import { createStorageStatus } from './status.js';
import { createSoloTimerLock } from './timerLock.js';

const LABELS = {
  exams: 'exámenes',
  config: 'ajustes del Pomodoro',
  profiles: 'perfiles del Pomodoro',
  rewards: 'progreso del Pomodoro',
};

/**
 * Motor anterior (localStorage) detrás de la misma interfaz que el de IndexedDB. Se usa solo cuando IndexedDB no
 * sirve y aún no se ha migrado. Conserva el comportamiento fail-closed: una clave dañada no se pisa sin copia.
 * Cargar tiene efectos (copias de cuarentena), así que se crea UNA vez, fuera de React.
 */
export function createLegacyPersistence({ storage, status = createStorageStatus() }) {
  const exams = loadExamsSafe(storage);
  const pomodoro = loadPomodoroStateSafe(storage);

  const read = (key) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
      status.report(key, true);
    } catch (error) {
      status.report(key, false, error);
    }
  };

  let academic = null;
  try { academic = JSON.parse(read('safad_academic')); } catch { academic = { damaged:true }; }
  const branch = (field) =>
    createWriteGuard({
      corrupt: pomodoro.corrupt[field],
      copyFailed: pomodoro.corrupt[field] && pomodoro.quarantine[field] === null,
    });
  const guards = {
    exams: createWriteGuard({ corrupt: exams.status === 'corrupt', copyFailed: exams.quarantineFailed }),
    config: branch('config'),
    profiles: branch('profiles'),
    rewards: branch('rewards'),
  };
  const damaged = Object.keys(guards).filter((k) => (k === 'exams' ? exams.status === 'corrupt' : pomodoro.corrupt[k]));

  const copied = damaged.filter((k) => guards[k].state !== 'blocked').map((k) => LABELS[k]);

  return {
    engine: 'legacy',
    status,
    initial: {
      academic,
      exams: exams.exams,
      pinnedExamId: read(PINNED_STORAGE_KEY) || null,
      hideFinalized: read(HIDE_FINALIZED_KEY) === 'true',
      config: pomodoro.config,
      customProfiles: pomodoro.customProfiles,
      rewards: pomodoro.rewards,
      activeBlock: null,
    },
    // Sin IndexedDB no hay respaldo comprimido ni puntos de restauración: la UI usa el JSON de siempre
    backup: null,
    linkedFile: null,
    monitor: null,
    // Modo de respaldo: sin instantánea del bloque ni coordinación entre pestañas, como antes
    timer: createSoloTimerLock(),
    saveActiveBlock: async () => {},
    loadActiveBlock: async () => null,
    subscribeRemote: () => () => {},
    damagedNotice: () =>
      copied.length
        ? '⚠️ Datos dañados detectados (' + copied.join(', ') + '). Se guardó una copia y no se sobrescribieron.'
        : null,
    unsavedSections: () => Object.keys(guards).filter((k) => guards[k].state === 'blocked').map((k) => LABELS[k]),

    saveExams(list) {
      if (guards.exams.shouldWrite(() => list.length === 0)) write(STORAGE_KEY, JSON.stringify(list));
    },
    saveAcademic: value => write('safad_academic',JSON.stringify(value)),
    savePinned: (id) => write(PINNED_STORAGE_KEY, id || null),
    saveHideFinalized: (value) => write(HIDE_FINALIZED_KEY, String(value)),
    saveConfig(config) {
      if (guards.config.shouldWrite(() => isStillDefault(config, getInitialTimerConfig()))) {
        write(POMODORO_STORAGE_KEYS.CONFIG, JSON.stringify(config));
      }
    },
    saveProfiles(list) {
      if (guards.profiles.shouldWrite(() => list.length === 0)) {
        write(POMODORO_STORAGE_KEYS.CUSTOM_PROFILES, JSON.stringify(list));
      }
    },
    // En este modo manda el estado de la UI (ya aplicó el comando); se guarda por saveRewards, como siempre
    commandRewards: async () => null,
    // En este modo solo existe la ventana que guarda localStorage
    loadOlderSessions: async () => ({ items: [], next: null }),
    countSessions: async () => null,
    saveRewards(rewards) {
      if (guards.rewards.shouldWrite(() => isStillDefault(rewards, getInitialRewardsState()))) {
        write(POMODORO_STORAGE_KEYS.REWARDS_STATE, JSON.stringify(rewards));
      }
    },
    /** Antes de borrar o restaurar el Pomodoro: el usuario reemplaza a propósito, haya o no copia. */
    replacePomodoro() {
      for (const guard of [guards.config, guards.profiles, guards.rewards]) guard.discard();
    },
    onReplaceExams: () => guards.exams.discard(),
    onDeleteAll: () => guards.exams.discard(),
    flush: async () => {},
  };
}

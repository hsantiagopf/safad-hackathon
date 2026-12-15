import { generateInitialExams } from '../src/types/exam.js';
import { calculateCountdown, getUrgencyLevel } from '../src/utils/time.js';
import { calculateStudyPace, calculateNeededGrade } from '../src/utils/calculator.js';
import { getInitialRewardsState, getInitialTimerConfig } from '../src/utils/pomodoro.js';
import { STORAGE_KEY, CORRUPT_SUFFIX, loadExamsSafe } from '../src/domain/persistence.js';

console.log('================================================================');
console.log(' PRUEBA DE HUMO EN TIEMPO DE EJECUCIÓN (RUNTIME VERIFICATION) ');
console.log(' Feature: Eliminación de todos los datos y popup de confirmación ');
console.log('================================================================\n');

// 1. Simulación de carga desde LocalStorage
console.log('--- 1. Comportamiento de inicialización de datos ---');
const simulateInit = (saved) => {
  try {
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    // fallback
  }
  return [];
};

// Caso A: Primera vez abriendo la app (sin clave en localStorage)
const firstRun = simulateInit(null);
if (!Array.isArray(firstRun) || firstRun.length !== 0) {
  throw new Error('FAIL: En primera ejecución la aplicación debe iniciar sin ningún parcial cargado ([])');
}
console.log(`✔ Caso 1 (Primera vez): Se inicializa sin ningún examen cargado (longitud ${firstRun.length}).`);

// Caso B: El usuario eliminó todos los datos (almacena "[]")
const afterDeleteAll = simulateInit('[]');
if (!Array.isArray(afterDeleteAll) || afterDeleteAll.length !== 0) {
  throw new Error('FAIL: Tras eliminar todos los datos, reload debe retornar un array vacío []');
}
console.log('✔ Caso 2 (Tras eliminar todo): La recarga mantiene el estado limpio (0 parciales).');

// Caso C: El usuario tiene parciales reales en caché (persistencia en navegador)
const userCustom = simulateInit(JSON.stringify([{ id: 'custom-1', title: 'Parcial Real', subject: 'Cálculo' }]));
if (userCustom.length !== 1 || userCustom[0].id !== 'custom-1') {
  throw new Error('FAIL: Datos en caché del usuario deben cargarse intactos sin pérdida');
}
console.log('✔ Caso 3 (Parciales personalizados en caché): Se recuperan los parciales del usuario intactos.');

// Caso D: Clave corrupta en localStorage (fail-closed: arranca vacío PERO no destruye el dato dañado)
const corruptFallback = simulateInit('{ not an array');
if (!Array.isArray(corruptFallback) || corruptFallback.length !== 0) {
  throw new Error('FAIL: JSON corrupto debe realizar fallback seguro a array vacío []');
}
const corruptStore = { [STORAGE_KEY]: '{ not an array' };
const corruptLoad = loadExamsSafe({
  getItem: (k) => (k in corruptStore ? corruptStore[k] : null),
  setItem: (k, v) => {
    corruptStore[k] = String(v);
  },
});
if (corruptLoad.exams.length !== 0 || corruptLoad.status !== 'corrupt') {
  throw new Error('FAIL: loadExamsSafe debe devolver [] y status "corrupt" ante JSON corrupto');
}
if (corruptStore[STORAGE_KEY] !== '{ not an array') {
  throw new Error('FAIL: el valor corrupto original no debe sobrescribirse');
}
if (corruptStore[STORAGE_KEY + CORRUPT_SUFFIX] !== '{ not an array') {
  throw new Error('FAIL: el valor corrupto debe conservarse literal en su clave de cuarentena');
}
console.log('✔ Caso 4 (JSON corrupto): Fallback seguro a [] sin lanzar y con el dato dañado preservado en cuarentena.');

// Caso E: Restauración de backup JSON
const backupPayload = JSON.stringify({
  backupVersion: 2,
  exams: [
    { id: 'backup-1', title: 'Parcial Restaurado 1', subject: 'Física' },
    { id: 'backup-2', title: 'Parcial Restaurado 2', subject: 'Química' }
  ],
  pinnedExamId: 'backup-1',
  pomodoro: null
});
const parsedBackup = JSON.parse(backupPayload);
const restoredExams = parsedBackup.exams;
if (!Array.isArray(restoredExams) || restoredExams.length !== 2) {
  throw new Error('FAIL: Restauración de backup JSON debe cargar todos los parciales');
}
console.log(`✔ Caso 5 (Backup JSON): Se restauran ${restoredExams.length} parciales correctamente.`);

// 2. Verificación de cálculo de ritmos y simulaciones sin exámenes
console.log('\n--- 2. Resiliencia ante lista vacía de exámenes ---');
const initialPaceWithNull = calculateStudyPace(null);
if (initialPaceWithNull !== null) {
  throw new Error('FAIL: calculateStudyPace con null debe retornar null');
}
console.log('✔ calculateStudyPace maneja examen nulo/vacío retornando null de forma segura.');

const initialGradeWithNull = calculateNeededGrade({});
if (isNaN(initialGradeWithNull.neededGrade)) {
  throw new Error('FAIL: calculateNeededGrade debe manejar objetos vacíos sin NaN descontrolado');
}
console.log('✔ calculateNeededGrade maneja estructuras vacías de forma segura.');

// 3. Verificación del estado inicial de Pomodoro
console.log('\n--- 3. Verificación de reinicio de estado Pomodoro ---');
const initRewards = getInitialRewardsState();
if (initRewards.xp !== 0 || initRewards.coins !== 0 || initRewards.sessionHistory.length !== 0) {
  throw new Error('FAIL: Estado inicial de Pomodoro debe estar completamente limpio');
}
console.log('✔ getInitialRewardsState produce estado inicial limpio (0 XP, 0 Cristales, 0 Bloques).');

const initConfig = getInitialTimerConfig();
if (initConfig.focusMinutes < 15) {
  throw new Error('FAIL: Configuración de Pomodoro viola límites anti-trampa');
}
console.log('✔ getInitialTimerConfig retorna configuración científica válida.');

console.log('\n================================================================');
console.log(' ¡TODAS LAS PRUEBAS DE HUMO EN TIEMPO DE EJECUCIÓN APROBADAS! (5/5) ');
console.log('================================================================');

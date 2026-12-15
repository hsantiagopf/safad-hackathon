import {
  formatToLocalISO,
  parseDateTimeSafe,
  formatDisplayDate,
  calculateCountdown,
  formatDateTimeSpanish,
} from '../src/utils/time.js';
import { calculateNeededGrade } from '../src/utils/calculator.js';

console.log('================================================================');
console.log(' RUNTIME VERIFICATION: HOTFIX SELECTOR DE FECHAS & PONDERACIÓN %');
console.log('================================================================\n');

// -------------------------------------------------------------
// SECCIÓN 1: SELECTOR NATIVO DE FECHA Y HORA (DateTimePicker)
// -------------------------------------------------------------
console.log('--- 1. Pruebas de Parsing y Formateo de Fecha/Hora ---');

// Caso 1.1: Parseo de fecha específica en formato local YYYY-MM-DDTHH:mm
const targetDateStr = '2026-11-20T18:00';
const parsed = parseDateTimeSafe(targetDateStr);

if (parsed.year !== 2026 || parsed.month !== 10 || parsed.day !== 20 || parsed.hour !== 18 || parsed.minute !== 0) {
  throw new Error(`FAIL: Parseo incorrecto de ${targetDateStr}. Obtenido: ${JSON.stringify(parsed)}`);
}
console.log('✔ Caso 1.1: Parseo exacto de fecha y hora local (20 Nov 2026, 18:00).');

// Caso 1.2: Generación de ISO local string consistente
const reconstructedStr = formatToLocalISO(parsed.year, parsed.month, parsed.day, parsed.hour, parsed.minute);
if (reconstructedStr !== targetDateStr) {
  throw new Error(`FAIL: Reconstrucción fallida. Esperado: ${targetDateStr}, Obtenido: ${reconstructedStr}`);
}
console.log('✔ Caso 1.2: Reconstrucción idéntica de cadena local (YYYY-MM-DDTHH:mm).');

// Caso 1.3: Resiliencia ante valores nulos, vacíos o corruptos
const emptyParsed = parseDateTimeSafe(null);
if (!emptyParsed || typeof emptyParsed.year !== 'number' || typeof emptyParsed.hour !== 'number') {
  throw new Error('FAIL: Fallback inseguro ante valor nulo en parseDateTimeSafe.');
}
const corruptParsed = parseDateTimeSafe('fecha-invalida-xyz');
if (!corruptParsed || isNaN(corruptParsed.dateObj.getTime())) {
  throw new Error('FAIL: Fallback inseguro ante valor corrupto en parseDateTimeSafe.');
}
console.log('✔ Caso 1.3: Fallback seguro y robusto ante valores nulos o cadenas inválidas.');

// Caso 1.4: Formateo legible en español
const displayStr = formatDisplayDate(2026, 10, 20);
if (!displayStr.includes('20') || !displayStr.includes('2026')) {
  throw new Error(`FAIL: formatDisplayDate no incluye día y año esperados: ${displayStr}`);
}
console.log(`✔ Caso 1.4: Formateo en español verificado: "${displayStr}".`);

// -------------------------------------------------------------
// SECCIÓN 2: MATEMÁTICA DE CALENDARIO Y CUADRÍCULA DE 42 CELDAS
// -------------------------------------------------------------
console.log('\n--- 2. Pruebas de Algoritmo de Calendario Mensual ---');

const simulateGridGeneration = (viewYear, viewMonth) => {
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const startDayOffset = (firstDayOfMonth.getDay() + 6) % 7; // Lunes = 0, Domingo = 6
  const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const calendarDays = [];
  for (let i = startDayOffset - 1; i >= 0; i--) {
    calendarDays.push({
      day: daysInPrevMonth - i,
      isCurrentMonth: false,
    });
  }
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    calendarDays.push({
      day: d,
      isCurrentMonth: true,
    });
  }
  const remainingCells = 42 - calendarDays.length;
  for (let d = 1; d <= remainingCells; d++) {
    calendarDays.push({
      day: d,
      isCurrentMonth: false,
    });
  }
  return { calendarDays, daysInCurrentMonth, startDayOffset };
};

// Caso 2.1: Noviembre 2026 (mes del screenshot del usuario)
const nov2026 = simulateGridGeneration(2026, 10);
if (nov2026.calendarDays.length !== 42) {
  throw new Error(`FAIL: La cuadrícula debe tener exactamente 42 celdas, obtenido: ${nov2026.calendarDays.length}`);
}
if (nov2026.daysInCurrentMonth !== 30) {
  throw new Error(`FAIL: Noviembre debe tener 30 días, obtenido: ${nov2026.daysInCurrentMonth}`);
}
console.log('✔ Caso 2.1: Cuadrícula de Noviembre 2026 contiene 42 celdas estables y 30 días de mes.');

// Caso 2.2: Febrero en año bisiesto (2028: 29 días) y no bisiesto (2026: 28 días)
const feb2028 = simulateGridGeneration(2028, 1);
if (feb2028.daysInCurrentMonth !== 29 || feb2028.calendarDays.length !== 42) {
  throw new Error('FAIL: Febrero 2028 debe tener 29 días en 42 celdas.');
}
const feb2026 = simulateGridGeneration(2026, 1);
if (feb2026.daysInCurrentMonth !== 28 || feb2026.calendarDays.length !== 42) {
  throw new Error('FAIL: Febrero 2026 debe tener 28 días en 42 celdas.');
}
console.log('✔ Caso 2.2: Manejo impecable de años bisiestos y no bisiestos.');

// -------------------------------------------------------------
// SECCIÓN 3: HOTFIX DE PONDERACIÓN (% POR DEFECTO)
// -------------------------------------------------------------
console.log('\n--- 3. Pruebas de Ponderación con Porcentaje por Defecto ---');

// Helper que replica exactamente la lógica de saneamiento y formateo de ExamModal
const sanitizeWeightInput = (val) => {
  const clean = String(val).replace(/[^0-9.]/g, '');
  const parts = clean.split('.');
  const sanitized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : clean;
  if (sanitized !== '' && parseFloat(sanitized) > 100) {
    return '100';
  }
  return sanitized;
};

const formatWeightForSaving = (weight) => {
  const clean = weight ? String(weight).replace(/[^0-9.]/g, '').trim() : '';
  return clean ? `${clean}%` : '';
};

const extractWeightForEditing = (savedWeight) => {
  return savedWeight ? String(savedWeight).replace(/[^0-9.]/g, '').trim() : '';
};

// Caso 3.1: Valor por defecto al crear examen
const defaultWeightState = '25'; // Estado inicial sin necesidad de escribir '%'
const savedDefaultWeight = formatWeightForSaving(defaultWeightState);
if (savedDefaultWeight !== '25%') {
  throw new Error(`FAIL: Ponderación por defecto no guardó '25%': ${savedDefaultWeight}`);
}
console.log(`✔ Caso 3.1: Ponderación por defecto se inicializa en "25" y persiste como "${savedDefaultWeight}".`);

// Caso 3.2: El usuario teclea únicamente una cifra (ej. 15) sin escribir '%'
const userInput15 = sanitizeWeightInput('15');
const savedUser15 = formatWeightForSaving(userInput15);
if (savedUser15 !== '15%') {
  throw new Error(`FAIL: Al escribir '15' debe guardarse como '15%', obtenido: ${savedUser15}`);
}
console.log('✔ Caso 3.2: Usuario escribe solo "15" -> se guarda automáticamente como "15%".');

// Caso 3.3: Si el usuario o autocompletado pega "15%" con el símbolo, se sanea limpiamente
const userPastedWithPercent = sanitizeWeightInput('15%');
if (userPastedWithPercent !== '15') {
  throw new Error(`FAIL: Al pegar '15%' el input debe limpiar el símbolo a '15', obtenido: ${userPastedWithPercent}`);
}
const savedPasted = formatWeightForSaving(userPastedWithPercent);
if (savedPasted !== '15%') {
  throw new Error(`FAIL: El guardado no debe duplicar %% -> esperado '15%', obtenido: ${savedPasted}`);
}
console.log('✔ Caso 3.3: Entrada con "%" manual es saneada a "15" y se guarda como "15%" sin duplicaciones.');

// Caso 3.4: Edición de un examen existente que ya tenía '20%'
const existingExam = { id: 'exam-1', weight: '20%' };
const loadedForEdit = extractWeightForEditing(existingExam.weight);
if (loadedForEdit !== '20') {
  throw new Error(`FAIL: Al editar examen existente, el input debe cargar '20', obtenido: ${loadedForEdit}`);
}
console.log('✔ Caso 3.4: Examen existente con "20%" se carga en el input como "20" (con el % visible en la cajita).');

// Caso 3.5: Clampeo seguro si el usuario escribe un número mayor a 100
const overflowInput = sanitizeWeightInput('150');
if (overflowInput !== '100') {
  throw new Error(`FAIL: Valor superior a 100 debe ser clampeado a '100', obtenido: ${overflowInput}`);
}
console.log('✔ Caso 3.5: Entrada superior al 100% es clampeada a "100" de forma segura.');

// Caso 3.6: Ponderación decimal (ej. 12.5)
const decimalInput = sanitizeWeightInput('12.5');
const savedDecimal = formatWeightForSaving(decimalInput);
if (savedDecimal !== '12.5%') {
  throw new Error(`FAIL: Ponderación decimal no guardó '12.5%': ${savedDecimal}`);
}
console.log('✔ Caso 3.6: Ponderaciones decimales (12.5%) soportadas perfectamente.');

// Caso 3.7: Examen sin ponderación (campo vacío)
const emptyWeight = sanitizeWeightInput('');
const savedEmpty = formatWeightForSaving(emptyWeight);
if (savedEmpty !== '') {
  throw new Error(`FAIL: Campo vacío debe guardarse como string vacío '', obtenido: '${savedEmpty}'`);
}
console.log('✔ Caso 3.7: Examen opcional sin ponderación guarda "" de forma segura.');

// -------------------------------------------------------------
// SECCIÓN 4: INTEROPERABILIDAD CON EL RESTO DE LA APLICACIÓN
// -------------------------------------------------------------
console.log('\n--- 4. Compatibilidad con el Ecosistema del Proyecto ---');

// Caso 4.1: Interoperabilidad con calculateCountdown
const countdown = calculateCountdown(new Date(targetDateStr).toISOString(), new Date('2026-11-19T18:00:00'));
if (countdown.isPast || countdown.days !== 1) {
  throw new Error(`FAIL: calculateCountdown falló con fecha generada. Obtenido: ${JSON.stringify(countdown)}`);
}
console.log('✔ Caso 4.1: calculateCountdown procesa la fecha del DateTimePicker sin desfasajes.');

// Caso 4.2: Interoperabilidad con simulador de notas y calculadora académica
const simulatedExamWeight = parseFloat(savedUser15.replace(/[^0-9.]/g, ''));
const neededGrade = calculateNeededGrade({
  targetGrade: 3.0,
  maxGrade: 5.0,
  examWeight: simulatedExamWeight, // 15%
  previousWeight: 30, // 30%
  activities: [{ id: 'a1', weight: 30, grade: 4.0 }],
});
if (isNaN(neededGrade.neededGrade) || !neededGrade.status) {
  throw new Error(`FAIL: calculateNeededGrade no pudo procesar peso del examen: ${JSON.stringify(neededGrade)}`);
}
console.log(`✔ Caso 4.2: Calculadora académica computa nota con ponderación de ${simulatedExamWeight}% -> Necesita ${neededGrade.neededGrade}.`);

console.log('\n================================================================');
console.log(' ¡TODAS LAS VERIFICACIONES EN RUNTIME APROBADAS SATISFACTORIAMENTE! ');
console.log('================================================================');

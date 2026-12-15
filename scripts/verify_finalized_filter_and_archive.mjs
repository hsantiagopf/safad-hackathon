import { isExamFinalized, isExamPending } from '../src/types/exam.js';

console.log('================================================================');
console.log(' VERIFICACIÓN EN TIEMPO DE EJECUCIÓN (RUNTIME VERIFICATION) ');
console.log(' Hotfix: Filtro de Parciales Finalizados y Opción de Archivado');
console.log('================================================================\n');

// 1. Verificación matemática y lógica de isExamFinalized e isExamPending
console.log('--- 1. Pruebas Unitarias de isExamFinalized e isExamPending ---');

const now = new Date('2026-11-04T12:00:00Z');

// Caso A: Parcial en el futuro, no completado
const futureExam = { id: 'f1', targetDate: '2026-11-20T18:00:00Z', completed: false };
if (!isExamFinalized(futureExam, now) && isExamPending(futureExam, now)) {
  console.log('✔ Caso A: Parcial futuro no completado -> Pendiente (no finalizado).');
} else {
  throw new Error('Fallo Caso A');
}

// Caso B: Parcial en el pasado, no completado
const pastExam = { id: 'p1', targetDate: '2026-10-29T16:00:00Z', completed: false };
if (isExamFinalized(pastExam, now) && !isExamPending(pastExam, now)) {
  console.log('✔ Caso B: Parcial pasado no completado -> Finalizado por fecha vencida.');
} else {
  throw new Error('Fallo Caso B');
}

// Caso C: Parcial futuro pero completado/aprobado por adelantado
const futureCompletedExam = { id: 'fc1', targetDate: '2026-11-20T18:00:00Z', completed: true };
if (isExamFinalized(futureCompletedExam, now) && !isExamPending(futureCompletedExam, now)) {
  console.log('✔ Caso C: Parcial futuro marcado como completado -> Finalizado.');
} else {
  throw new Error('Fallo Caso C');
}

// Caso D: Parcial pasado y completado (caso exacto de las tarjetas 2, 3, 4, 5 del usuario)
const userPastCompleted = { id: 'upc1', targetDate: '2026-10-22T09:00:00Z', completed: true };
if (isExamFinalized(userPastCompleted, now) && !isExamPending(userPastCompleted, now)) {
  console.log('✔ Caso D: Parcial pasado y completado -> Finalizado.');
} else {
  throw new Error('Fallo Caso D');
}

// Caso E: Valores borde o inválidos
if (!isExamFinalized(null, now) && !isExamFinalized(undefined, now) && !isExamFinalized({}, now)) {
  console.log('✔ Caso E: Entradas nulas, indefinidas o vacías manejadas sin excepciones.');
} else {
  throw new Error('Fallo Caso E');
}

// 2. Simulación de la estructura de datos del usuario
console.log('\n--- 2. Simulación del Escenario Exacto del Usuario (1 Pendiente, 4 Concluidos) ---');

const userExams = [
  { id: '1', subject: 'ESTRUCTURAS', title: 'Examen Final', targetDate: '2026-11-20T18:00:00Z', completed: false, archived: false },
  { id: '2', subject: 'OPTIMIZACIÓN', title: 'Optimización Lineal Entera', targetDate: '2026-10-29T16:00:00Z', completed: true, archived: false },
  { id: '3', subject: 'BASES DE DATOS', title: 'Segundo Parcial', targetDate: '2026-10-22T09:00:00Z', completed: true, archived: false },
  { id: '4', subject: 'ESTRUCTURAS', title: 'Árboles - Segundo Parcial', targetDate: '2026-10-16T18:00:00Z', completed: true, archived: false },
  { id: '5', subject: 'MICROECONOMÍA', title: 'Segundo Parcial', targetDate: '2026-10-14T07:00:00Z', completed: true, archived: false },
];

// Cálculo de conteos
function computeCounts(exams, nowRef) {
  const activeExams = exams.filter((e) => !e.archived);
  const archivedExams = exams.filter((e) => Boolean(e.archived));
  return {
    all: activeExams.length,
    pending: activeExams.filter((e) => !isExamFinalized(e, nowRef)).length,
    finalized: activeExams.filter((e) => isExamFinalized(e, nowRef)).length,
    completed: activeExams.filter((e) => e.completed).length,
    archived: archivedExams.length,
  };
}

let counts = computeCounts(userExams, now);
console.log('Conteos calculados:', counts);
if (counts.all === 5 && counts.pending === 1 && counts.finalized === 4 && counts.archived === 0) {
  console.log('✔ Los conteos coinciden al 100% con la captura del usuario: 5 totales, 1 pendiente, 4 finalizados.');
} else {
  throw new Error(`Conteos incorrectos: ${JSON.stringify(counts)}`);
}

// 3. Simulación de Filtrado
console.log('\n--- 3. Verificación de Filtrado y Ocultamiento de Finalizados ---');

function filterExams(exams, activeFilter, hideFinalized, nowRef) {
  let result = exams.filter((e) => activeFilter === 'archived' ? Boolean(e.archived) : !e.archived);
  if (activeFilter === 'pending') {
    result = result.filter((e) => !isExamFinalized(e, nowRef));
  } else if (activeFilter === 'finalized') {
    result = result.filter((e) => isExamFinalized(e, nowRef));
  }
  if (hideFinalized && activeFilter !== 'finalized' && activeFilter !== 'archived') {
    result = result.filter((e) => !isExamFinalized(e, nowRef));
  }
  return result;
}

// Test filtro 'all' con hideFinalized=false (estado por defecto)
const allExams = filterExams(userExams, 'all', false, now);
if (allExams.length === 5) {
  console.log('✔ Filtro "Todos" muestra los 5 parciales activos.');
} else {
  throw new Error('Fallo filtro all');
}

// Test filtro 'pending' (NUEVO FILTRO)
const pendingExams = filterExams(userExams, 'pending', false, now);
if (pendingExams.length === 1 && pendingExams[0].id === '1') {
  console.log('✔ Nuevo filtro "Pendientes" filtra y muestra ÚNICAMENTE el examen pendiente (oculta los 4 finalizados).');
} else {
  throw new Error('Fallo nuevo filtro pending');
}

// Test filtro 'finalized' (NUEVO FILTRO)
const finalizedExams = filterExams(userExams, 'finalized', false, now);
if (finalizedExams.length === 4 && finalizedExams.every((e) => ['2', '3', '4', '5'].includes(e.id))) {
  console.log('✔ Nuevo filtro "Finalizados" muestra únicamente los 4 parciales concluidos.');
} else {
  throw new Error('Fallo nuevo filtro finalized');
}

// Test toggle hideFinalized = true en vista 'all'
const hiddenFinalizedAll = filterExams(userExams, 'all', true, now);
if (hiddenFinalizedAll.length === 1 && hiddenFinalizedAll[0].id === '1') {
  console.log('✔ Toggle "Ocultar finalizados" activo en vista "Todos": oculta con éxito los 4 finalizados.');
} else {
  throw new Error('Fallo toggle hideFinalized en all');
}

// 4. Verificación del Sistema Independiente de Archivado
console.log('\n--- 4. Verificación de Acciones de Archivado y Restauración ---');

let currentExams = [...userExams];

// Archivar un parcial individual (ej. id: '2' Optimización Lineal)
currentExams = currentExams.map((e) => e.id === '2' ? { ...e, archived: true, archivedAt: now.toISOString() } : e);
counts = computeCounts(currentExams, now);
if (counts.all === 4 && counts.archived === 1 && counts.pending === 1 && counts.finalized === 3) {
  console.log('✔ Archivar examen individual actualiza conteos: 4 activos, 1 archivado.');
} else {
  throw new Error(`Fallo archivar individual: ${JSON.stringify(counts)}`);
}

// El examen archivado NO aparece en 'all' ni en 'pending'
const activeListAfterArchive = filterExams(currentExams, 'all', false, now);
if (activeListAfterArchive.length === 4 && !activeListAfterArchive.find((e) => e.id === '2')) {
  console.log('✔ El parcial archivado queda totalmente fuera de la lista activa.');
} else {
  throw new Error('Parcial archivado sigue en lista activa');
}

// El examen archivado SÍ aparece en la vista 'archived'
const archivedList = filterExams(currentExams, 'archived', false, now);
if (archivedList.length === 1 && archivedList[0].id === '2') {
  console.log('✔ La vista de "Archivados" muestra el parcial archivado correctamente.');
} else {
  throw new Error('Fallo vista archived');
}

// Desarchivar el parcial individual
currentExams = currentExams.map((e) => e.id === '2' ? { ...e, archived: false, archivedAt: null } : e);
counts = computeCounts(currentExams, now);
if (counts.all === 5 && counts.archived === 0) {
  console.log('✔ Desarchivar el parcial restaura su presencia en la lista activa.');
} else {
  throw new Error('Fallo desarchivar');
}

// Archivar TODOS los concluidos en lote
currentExams = currentExams.map((e) => {
  if (!e.archived && isExamFinalized(e, now)) {
    return { ...e, archived: true, archivedAt: now.toISOString() };
  }
  return e;
});
counts = computeCounts(currentExams, now);
if (counts.all === 1 && counts.pending === 1 && counts.finalized === 0 && counts.archived === 4) {
  console.log('✔ Acción por lote "Archivar concluidos" archiva los 4 finalizados y deja solo el pendiente en la lista activa.');
} else {
  throw new Error(`Fallo archivar en lote: ${JSON.stringify(counts)}`);
}

// Restaurar todos los archivados
currentExams = currentExams.map((e) => e.archived ? { ...e, archived: false, archivedAt: null } : e);
counts = computeCounts(currentExams, now);
if (counts.all === 5 && counts.archived === 0 && counts.pending === 1 && counts.finalized === 4) {
  console.log('✔ Acción por lote "Desarchivar todos" restaura los 5 parciales con éxito.');
} else {
  throw new Error('Fallo restaurar en lote');
}

console.log('\n================================================================');
console.log(' ¡TODAS LAS PRUEBAS DE HUMO EN TIEMPO DE EJECUCIÓN APROBADAS! ');
console.log('================================================================');

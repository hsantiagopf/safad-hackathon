// Paletas de colores disponibles para las materias
export const COLOR_PALETTES = [
  {
    id: 'indigo',
    name: 'Índigo Real',
    accent: '#6366f1',
    border: 'border-indigo-500/40',
    bgBadge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    glow: 'from-indigo-600/20 to-purple-600/10',
    gradient: 'from-indigo-500 to-violet-600',
    ring: 'focus:ring-indigo-500',
  },
  {
    id: 'emerald',
    name: 'Esmeralda',
    accent: '#10b981',
    border: 'border-emerald-500/40',
    bgBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    glow: 'from-emerald-600/20 to-teal-600/10',
    gradient: 'from-emerald-500 to-teal-600',
    ring: 'focus:ring-emerald-500',
  },
  {
    id: 'amber',
    name: 'Ámbar Cálido',
    accent: '#f59e0b',
    border: 'border-amber-500/40',
    bgBadge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    glow: 'from-amber-600/20 to-orange-600/10',
    gradient: 'from-amber-500 to-orange-600',
    ring: 'focus:ring-amber-500',
  },
  {
    id: 'rose',
    name: 'Rosa Neón',
    accent: '#f43f5e',
    border: 'border-rose-500/40',
    bgBadge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    glow: 'from-rose-600/20 to-pink-600/10',
    gradient: 'from-rose-500 to-pink-600',
    ring: 'focus:ring-rose-500',
  },
  {
    id: 'sky',
    name: 'Cielo Digital',
    accent: '#0ea5e9',
    border: 'border-sky-500/40',
    bgBadge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    glow: 'from-sky-600/20 to-blue-600/10',
    gradient: 'from-sky-500 to-blue-600',
    ring: 'focus:ring-sky-500',
  },
  {
    id: 'purple',
    name: 'Púrpura Místico',
    accent: '#a855f7',
    border: 'border-purple-500/40',
    bgBadge: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    glow: 'from-purple-600/20 to-fuchsia-600/10',
    gradient: 'from-purple-500 to-fuchsia-600',
    ring: 'focus:ring-purple-500',
  },
  {
    id: 'cyan',
    name: 'Cian Cuántico',
    accent: '#06b6d4',
    border: 'border-cyan-500/40',
    bgBadge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    glow: 'from-cyan-600/20 to-teal-600/10',
    gradient: 'from-cyan-500 to-teal-500',
    ring: 'focus:ring-cyan-500',
  },
];

/**
 * Determina si un examen ya ha finalizado o concluido
 * Un examen se considera finalizado si:
 * 1. Ha sido marcado explícitamente como completado (exam.completed === true)
 * 2. Su fecha u hora programada ya ha transcurrido respecto al momento actual
 */
export function isExamFinalized(exam, now = new Date()) {
  if (!exam) return false;
  if (exam.completed) return true;
  if (!exam.targetDate) return false;
  const targetTime = new Date(exam.targetDate).getTime();
  if (isNaN(targetTime)) return false;
  const currentTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return targetTime <= currentTime;
}

/**
 * Determina si un examen sigue pendiente (en curso / no finalizado)
 */
export function isExamPending(exam, now = new Date()) {
  return !isExamFinalized(exam, now);
}

export function getColorConfig(colorId) {
  return COLOR_PALETTES.find((c) => c.id === colorId) || COLOR_PALETTES[0];
}

// Genera datos de muestra iniciales realistas relativos a hoy
export function generateInitialExams() {
  const now = new Date();

  // Fecha 1: Dentro de 2 días y 6 horas (urgente)
  const d1 = new Date(now.getTime() + (2 * 24 + 6) * 3600 * 1000);
  // Fecha 2: Dentro de 6 días y 14 horas
  const d2 = new Date(now.getTime() + (6 * 24 + 14) * 3600 * 1000);
  // Fecha 3: Dentro de 14 días y 9 horas
  const d3 = new Date(now.getTime() + (14 * 24 + 9) * 3600 * 1000);
  // Fecha 4: Dentro de 24 días
  const d4 = new Date(now.getTime() + (24 * 24 + 4) * 3600 * 1000);

  return [
    {
      id: 'exam-sample-1',
      subject: 'Cálculo Multivariable',
      title: 'Primer Examen: Integrales Dobles y Triples',
      targetDate: d1.toISOString(),
      createdAt: new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString(),
      color: 'indigo',
      classroom: 'Aula Magna 302',
      weight: '25%',
      notes: 'Permitida calculadora científica (no programable) y tabla de derivadas e integrales oficial.',
      topics: [
        { id: 't-1-1', text: 'Integrales dobles en coordenadas polares', completed: true },
        { id: 't-1-2', text: 'Cambio de variables y Jacobiano', completed: true },
        { id: 't-1-3', text: 'Integrales triples en coordenadas esféricas y cilíndricas', completed: false },
        { id: 't-1-4', text: 'Aplicaciones: centros de masa y momentos de inercia', completed: false },
      ],
      gradeSimulation: {
        mode: 'detailed',
        scaleId: '0-5',
        passingGrade: 3.0,
        examWeight: 25,
        targetGrade: 3.5,
        activities: [
          { id: 'act-1-1', name: 'Taller 1: Coordenadas Polares', weight: 15, grade: 4.2 },
          { id: 'act-1-2', name: 'Quiz de Repaso: Curvas', weight: 10, grade: 3.5 },
        ],
      },
      completed: false,
      archived: false,
    },
    {
      id: 'exam-sample-2',
      subject: 'Estructuras de Datos y Algoritmos',
      title: 'Examen Práctico: Grafos y Árboles AVL',
      targetDate: d2.toISOString(),
      createdAt: new Date(now.getTime() - 10 * 24 * 3600 * 1000).toISOString(),
      color: 'emerald',
      classroom: 'Laboratorio de Cómputo 4',
      weight: '30%',
      notes: 'Examen en computadora individual. Entorno con compilador C++ / Java / Python configurado.',
      topics: [
        { id: 't-2-1', text: 'Balanceo y rotaciones en árboles AVL', completed: true },
        { id: 't-2-2', text: 'Árboles B y B+', completed: true },
        { id: 't-2-3', text: 'Algoritmos de Dijkstra y Floyd-Warshall', completed: true },
        { id: 't-2-4', text: 'Árbol recubridor mínimo (Kruskal y Prim)', completed: false },
        { id: 't-2-5', text: 'Recorridos BFS y DFS con matriz y lista de adyacencia', completed: false },
      ],
      gradeSimulation: {
        mode: 'detailed',
        scaleId: '0-5',
        passingGrade: 3.0,
        examWeight: 30,
        targetGrade: 3.8,
        activities: [
          { id: 'act-2-1', name: 'Laboratorio 1: Árboles Binarios', weight: 15, grade: 4.5 },
          { id: 'act-2-2', name: 'Quiz de Grafos y BFS/DFS', weight: 10, grade: 3.8 },
        ],
      },
      completed: false,
      archived: false,
    },
    {
      id: 'exam-sample-3',
      subject: 'Física II: Electromagnetismo',
      title: 'Segundo Examen: Ley de Faraday e Inducción',
      targetDate: d3.toISOString(),
      createdAt: new Date(now.getTime() - 5 * 24 * 3600 * 1000).toISOString(),
      color: 'amber',
      classroom: 'Aula 108 - Bloque B',
      weight: '20%',
      notes: 'Revisar ejercicios de la guía práctica #4 y teoremas de simetría.',
      topics: [
        { id: 't-3-1', text: 'Flujo magnético y Ley de Faraday', completed: true },
        { id: 't-3-2', text: 'Ley de Lenz y fem inducida', completed: false },
        { id: 't-3-3', text: 'Autoinductancia e inductancia mutua', completed: false },
        { id: 't-3-4', text: 'Circuitos RL, LC y RLC en corriente alterna', completed: false },
      ],
      gradeSimulation: {
        mode: 'detailed',
        scaleId: '0-5',
        passingGrade: 3.0,
        examWeight: 20,
        targetGrade: 3.0,
        activities: [
          { id: 'act-3-1', name: 'Taller Práctico de Campo Magnético', weight: 15, grade: 3.0 },
          { id: 'act-3-2', name: 'Informe Laboratorio de Inducción', weight: 15, grade: 3.9 },
        ],
      },
      completed: false,
      archived: false,
    },
    {
      id: 'exam-sample-4',
      subject: 'Bases de Datos Relacionales',
      title: 'Examen de Normalización y SQL Avanzado',
      targetDate: d4.toISOString(),
      createdAt: new Date(now.getTime() - 3 * 24 * 3600 * 1000).toISOString(),
      color: 'purple',
      classroom: 'Aula Virtual / Moodle',
      weight: '35%',
      notes: 'Incluye modelado entidad-relación y consultas complejas con Window Functions.',
      topics: [
        { id: 't-4-1', text: 'Formas normales: 1FN, 2FN, 3FN y BCNF', completed: true },
        { id: 't-4-2', text: 'Subconsultas correlacionadas y CTEs', completed: false },
        { id: 't-4-3', text: 'Índices B-Tree, particionamiento y planes de ejecución (EXPLAIN)', completed: false },
        { id: 't-4-4', text: 'Transacciones y niveles de aislamiento ACID', completed: false },
      ],
      gradeSimulation: {
        mode: 'detailed',
        scaleId: '0-5',
        passingGrade: 3.0,
        examWeight: 35,
        targetGrade: 4.0,
        activities: [
          { id: 'act-4-1', name: 'Proyecto Fase 1: Diagrama E-R', weight: 20, grade: 4.6 },
          { id: 'act-4-2', name: 'Control de Lectura: Normalización', weight: 10, grade: 4.0 },
        ],
      },
      completed: false,
      archived: false,
    },
  ];
}

const catalog = [
  [
    /calculo|derivada/,
    ['Funciones', 'Límites', 'Continuidad', 'Reglas de derivación', 'Regla de la cadena', 'Optimización'],
  ],
  [
    /algebra lineal/,
    [
      'Sistemas lineales',
      'Matrices',
      'Determinantes',
      'Espacios vectoriales',
      'Transformaciones lineales',
      'Valores propios',
    ],
  ],
  [
    /estadistica/,
    [
      'Variables y datos',
      'Medidas de tendencia central',
      'Dispersión',
      'Probabilidad',
      'Distribuciones',
      'Inferencia',
    ],
  ],
  [
    /fisica|mecanica/,
    ['Vectores', 'Cinemática', 'Leyes de Newton', 'Trabajo y energía', 'Cantidad de movimiento'],
  ],
  [
    /programacion|python|javascript/,
    ['Variables y tipos', 'Condicionales', 'Ciclos', 'Funciones', 'Estructuras de datos', 'Pruebas'],
  ],
];
export function draftSyllabus({ name, level = '', fragments = [] }) {
  const template = catalog.find(([re]) =>
    re.test(
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, ''),
    ),
  );
  const provisional = !fragments.length && !template;
  const source = provisional ? 'Plan provisional' : 'Plan estándar';
  const lines = fragments.length
    ? fragments.flatMap((f) => f.text.split(/\n+/).map((label) => ({ label: label.trim(), source: f.source })))
    : (
        template?.[1] || [
          'Fundamentos de ' + name,
          'Conceptos centrales',
          'Análisis de ejemplos',
          'Práctica aplicada',
          'Síntesis',
        ]
      ).map((label) => ({ label, source }));
  const seen = new Set();
  const units = [];
  for (const { label, source } of lines) {
    if (!label || label.length > 160 || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    units.push({
      label,
      source,
      objective: 'Explica «' + label + '» con tus palabras y desarrolla un ejemplo.',
      minutes: level === 'Universidad' ? 50 : 25,
      after: !fragments.length && units.length ? [units.length - 1] : [],
    });
  }
  return { units, provisional, skipped: lines.length - units.length };
}
export function validatePlan(data, fragments) {
  if (!Array.isArray(data) || !data.length || data.length > 50) throw Error('Temario inválido');
  const text = (s, n) => typeof s === 'string' && s.trim() && s.length <= n;
  const seen = new Set();
  return data.map(({ label, objective, minutes, after, source }, i) => {
    if (
      !text(label, 160) ||
      seen.has(label.trim().toLowerCase()) ||
      !text(objective, 420) ||
      !Number.isInteger(minutes) ||
      minutes < 5 ||
      minutes > 600 ||
      !Array.isArray(after) ||
      after.some((j) => !Number.isInteger(j) || j < 0 || j >= i) ||
      (source != null && (!Number.isInteger(source) || source < 0 || source >= fragments))
    )
      throw Error('Tema inválido');
    seen.add(label.trim().toLowerCase());
    return { label: label.trim(), objective: objective.trim(), minutes, after, source };
  });
}

// Árbol en orden fijo. Cada concepto apunta al que permite comprender.
export const parent = [null, 0, 0, 1, 2];

export function validateMap(data) {
  const fits = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit;
  if (!Array.isArray(data) || data.length !== 5 || new Set(data.map(n => n.label)).size !== 5)
    throw new Error('Mapa incompleto');
  return data.map(({ label, question, choices, correct, explanation }) => {
    // Se piden 36 caracteres por legibilidad, pero un título válido puede ocupar varias líneas.
    if (!fits(label, 160) || !fits(question, 320) || !fits(explanation, 420)
      || !Array.isArray(choices) || choices.length !== 3 || new Set(choices).size !== 3
      || !choices.every(c => fits(c, 160)) || ![0, 1, 2].includes(correct))
      throw new Error('Pregunta inválida');
    return { label, question, choices, correct, explanation };
  });
}

export function recommend(nodes, answers) {
  const wrong = i => answers[i] != null && answers[i] !== nodes[i].correct;
  // Si un diagnóstico falla, comprueba primero las bases de esa rama.
  for (const i of [3, 4, 1, 2, 0]) {
    if (!wrong(i)) continue;
    const child = parent.findIndex((p, j) => p === i && answers[j] == null);
    return { index: child < 0 ? i : child, review: child < 0 };
  }
  return { index: nodes.findIndex((_, i) => answers[i] == null), review: false };
}

export const sample = validateMap([
  { label: 'Regla de la cadena', question: '¿Cuál es la derivada de (3x + 1)²?', choices: ['2(3x + 1)', '6(3x + 1)', '6x'], correct: 1, explanation: 'Deriva el cuadrado y multiplica por la derivada interior, 3. Así obtienes 2(3x + 1) · 3.' },
  { label: 'Composición', question: 'En (3x + 1)², ¿qué función se aplica primero?', choices: ['3x + 1', 'x²', '3x²'], correct: 0, explanation: 'Calculas primero 3x + 1. El cuadrado actúa sobre ese resultado.' },
  { label: 'Derivada lineal', question: '¿Cuánto vale la derivada de 3x + 1?', choices: ['1', '3x', '3'], correct: 2, explanation: 'La recta tiene pendiente constante 3. Sumar 1 desplaza la recta sin cambiar su pendiente.' },
  { label: 'Evaluar funciones', question: 'Si f(x) = 3x + 1, ¿cuánto vale f(2)?', choices: ['7', '9', '6'], correct: 0, explanation: 'Sustituye x por 2. Primero multiplica 3 por 2 y después suma 1.' },
  { label: 'Pendiente', question: 'Una recta pasa por (0, 1) y (2, 7). ¿Cuál es su pendiente?', choices: ['6', '3', '2'], correct: 1, explanation: 'Divide el cambio vertical por el horizontal. (7 − 1) / (2 − 0) = 3.' },
]);

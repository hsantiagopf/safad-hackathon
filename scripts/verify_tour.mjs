import assert from 'node:assert/strict';
import { TOUR_STEPS, visibleTourSteps, tourIndexAfter } from '../src/domain/tour.js';

const all = visibleTourSteps({ hasAccountButton: true });
assert.equal(all[0].id, 'welcome');
assert.equal(all.at(-1).id, 'finish');
assert.ok(all.some((s) => s.id === 'account'), 'con botón de cuenta se incluye el paso de cuenta');
assert.ok(!visibleTourSteps({ hasAccountButton: false }).some((s) => s.id === 'account'), 'sin cuenta el paso se omite');
assert.ok(!visibleTourSteps({ hasExams: false }).some((s) => s.id === 'materias-exams'), 'sin exámenes se omite el paso de parciales');
assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, TOUR_STEPS.length, 'ids únicos');
for (const s of TOUR_STEPS) {
  assert.ok(s.title && s.body, `paso ${s.id} con texto`);
  assert.ok(s.body.length <= 280, `paso ${s.id} breve (${s.body.length})`);
  if (s.target) assert.match(s.target, /^\[data-tour="[\w-]+"\]$/, `ancla válida en ${s.id}`);
}
// Cobertura de funciones clave
const bodies = TOUR_STEPS.map((s) => s.title + ' ' + s.body).join(' ');
for (const term of ['Cambiar actividad', 'PDF', 'señales', 'simulador', 'Terminar antes', 'Lo domino', 'Spotify', 'Modo Zen', 'cofre', 'respaldo', 'puntos de restauración']) {
  assert.ok(bodies.includes(term), 'el tour menciona: ' + term);
}
assert.equal(tourIndexAfter(TOUR_STEPS, 0, -1), 0);
assert.equal(tourIndexAfter(TOUR_STEPS, TOUR_STEPS.length - 1, 1), TOUR_STEPS.length - 1);
assert.equal(tourIndexAfter(TOUR_STEPS, 3, 1), 4);
console.log('OK tour: cobertura, filtrado por cuenta y navegación acotada');

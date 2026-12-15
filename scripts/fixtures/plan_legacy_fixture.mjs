/** Fixture determinista de parciales v2 (topics) para el golden test del planificador. */
export const FIXTURE_NOW = new Date('2026-11-19T12:00:00Z');
const at = (hours) => new Date(FIXTURE_NOW.getTime() + hours * 3600 * 1000).toISOString();
const topics = (prefix, flags) => flags.map((c, i) => ({ id: `${prefix}-${i}`, text: `${prefix} tema ${i}`, completed: c }));

export const LEGACY_EXAMS = [
  { id: 'g1', subject: 'Cálculo', title: 'P1', color: 'indigo', targetDate: at(54), createdAt: at(-168), topics: topics('g1', [true, true, false, false]), completed: false },
  { id: 'g2', subject: 'Estructuras', title: 'P2', color: 'emerald', targetDate: at(158), createdAt: at(-240), topics: topics('g2', [true, true, true, false, false]), completed: false },
  { id: 'g3', subject: 'Física', title: 'P3', color: 'amber', targetDate: at(345), createdAt: at(-120), topics: topics('g3', [true, false, false, false]), completed: false },
  { id: 'g4', subject: 'Bases', title: 'P4', color: 'purple', targetDate: at(580), createdAt: at(-72), topics: topics('g4', [true, false, false, false]), completed: false },
  { id: 'g5', subject: 'Química', title: 'P5', color: 'rose', targetDate: at(30), createdAt: at(-72), topics: topics('g5', [false, false, false]), completed: false },
  { id: 'g6', subject: 'Historia', title: 'Todo hecho', color: 'sky', targetDate: at(100), createdAt: at(-72), topics: topics('g6', [true, true]), completed: false },
  { id: 'g7', subject: 'Arte', title: 'Pasado', color: 'cyan', targetDate: at(-5), createdAt: at(-300), topics: topics('g7', [false]), completed: false },
  { id: 'g8', subject: 'Ética', title: 'Rendido', color: 'cyan', targetDate: at(40), createdAt: at(-300), topics: topics('g8', [false]), completed: true },
];

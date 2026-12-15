import assert from 'node:assert/strict';
import { credit, feedback } from '../src/domain/flow.js';
import { normalizeAcademic } from '../src/domain/academic.js';
import { applyFocusBlockCompletion, getInitialRewardsState } from '../src/utils/pomodoro.js';
let a = normalizeAcademic(null, [
  { id: 'e', subject: 'A', units: [{ id: 'u', label: 'tema', status: 'pending' }] },
]);
const s = a.subjects[0],
  u = s.units[0],
  block = {
    subjectId: s.id,
    unitId: u.id,
    blockId: 'a',
    seconds: 1500,
    time: new Date(2026, 11, 14, 12).getTime(),
  };
a = credit(credit(a, block), block);
assert.equal(a.credits.length, 1);
assert.equal(a.credits[0].seconds, 1500);
a = feedback(a, 'a', 'understood');
assert.equal(a.subjects[0].units[0].review, '2026-12-17');
a = feedback(a, 'a', 'practice');
assert.equal(a.subjects[0].units[0].review, '2026-12-15');
const input = { focusMinutes: 25, objective: block, profileId: 'classic' };
const done = applyFocusBlockCompletion(getInitialRewardsState(), input);
assert.equal(done.sessionEntry.objective.blockId, 'a');
assert.equal(applyFocusBlockCompletion(done.next, input).next.coins, done.next.coins);
console.log('OK crédito único, corrección, repaso y recompensa idempotente');
import 'fake-indexeddb/auto';
import { createStudyStore } from '../src/storage/index.js';
const store = createStudyStore({ backend: 'idb', name: 'neural-retry', tabSync: false });
await store.init();
const complete = (i) =>
  store.rewards.update(
    (prev) =>
      applyFocusBlockCompletion(prev, {
        ...input,
        now: new Date(block.time + i * 1000),
        objective: { ...block, blockId: 'b' + i },
      }).next,
    { sessionIds: ['ses-b' + i] },
  );
for (let i = 0; i <= 30; i++) await complete(i);
const before = (await store.rewards.get()).rewards;
const again = await store.rewards.update(
  (prev, existing) =>
    existing?.has('ses-b0')
      ? prev
      : applyFocusBlockCompletion(prev, { ...input, objective: { ...block, blockId: 'b0' } }).next,
  { sessionIds: ['ses-b0'] },
);
assert.equal(again.rewards.totalBlocksCompleted, before.totalBlocksCompleted);
await store.close();

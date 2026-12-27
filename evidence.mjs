// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {analyze} from './model.mjs';

export const cases = ['serialchain', 'forkjoin', 'tiedfinish'];
const metrics = ['beforeMs','afterMs','floorMs','savedMs','maxSavingMs','kneeMs'];

// Check both the question and the retrieved object. All three bundles are
// valid against the same image, so a successful CLI check alone is insufficient.
export function matchReceipt(record, id, hit) {
  assert.equal(record.query, id, 'wrong question');
  assert.equal(record.hitCount, 1);
  assert.equal(record.imageId, hit.imageId);
  assert.equal(record.stateRoot, hit.stateRoot);
  assert.equal(record.queryResult.planRoot, hit.planRoot);
  assert.equal(record.queryResult.resultRoot, hit.resultRoot);
  assert.deepEqual(record.queryResult.hits, [{objectId: hit.objectId, kind: 'chunk'}]);
}

export function readCard(text, id) {
  const match = /\x60{3}json\n([^\n]+)\n\x60{3}/u.exec(text);
  assert(match, 'expected a compact JSON example');
  const card = JSON.parse(match[1]);
  assert.equal(card.id, id);
  const result = analyze(card.input);
  const actual = Object.fromEntries(metrics.map(k => [k, result[k]]));
  assert.deepEqual(actual, card.expected, 'the arithmetic disagrees with the pinned example');
  assert(text.includes('Decision: report ' + result.savedMs + ' ms saved under these assumptions.'));
  return {id, input: card.input, result};
}

export function compareCards(entries) {
  assert.deepEqual(entries.map(c => c.id), cases);
  const timings = c => [c.input.target, c.input.reducedMs,
    ...c.input.stages.map(({id, ms}) => [id, ms])];
  for (const c of entries) assert.deepEqual(timings(c), timings(entries[0]));
  assert.deepEqual(entries.map(c => c.result.savedMs), [60, 15, 0]);
}

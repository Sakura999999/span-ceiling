// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cases, compareCards, readCard, matchReceipt} from './evidence.mjs';
import {analyze} from './model.mjs';

const source = id => readFileSync(new URL('./cards/' + id + '/SKILL.md', import.meta.url), 'utf8');
const examples = cases.map(id => readCard(source(id),id));
const load = id => JSON.parse(readFileSync(new URL('./proof/' + id + '.receipt.json',import.meta.url),'utf8')).receipt;

test('hold all four durations constant across dependency graphs', () => {
  compareCards(examples);
  for(let x = 0; x <= 80; x++) {
    const saved = examples.map(({input}) => analyze({...input, reducedMs:x}).savedMs);
    assert.deepEqual(saved, [80-x, Math.min(15, 80-x), 0]);
  }
});

test('changing the graph alone invalidates the published result', () => {
  const original = source('forkjoin');
  const serial = original.replace('"fetch","ms":65,"after":["parse"]',
    '"fetch","ms":65,"after":["rank"]');
  assert.notEqual(serial, original);
  assert.throws(() => readCard(serial,'forkjoin'), /arithmetic disagrees/);
  assert.throws(() => readCard(original.replace('report 15 ms','report 60 ms'),'forkjoin'));
});

test('one good receipt cannot be used for a different question', () => {
  const a = load('forkjoin');
  const b = load('tiedfinish');
  assert.equal(a.stateRoot,b.stateRoot);
  const hit = {...a.queryResult.hits[0], imageId:a.imageId, stateRoot:a.stateRoot,
    planRoot:a.queryResult.planRoot, resultRoot:a.queryResult.resultRoot};
  matchReceipt(a,'forkjoin',hit);
  assert.throws(() => matchReceipt(b,'forkjoin',hit), /wrong question/);
  assert.throws(() => matchReceipt(a,'forkjoin',{...hit,objectId:b.queryResult.hits[0].objectId}));
});

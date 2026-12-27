// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze} from './model.mjs';

const stage = (id, ms, ...after) => ({id, ms, after});
const example = {target: 'rank', reducedMs: 20, stages: [
  stage('parse', 10), stage('rank', 80, 'parse'), stage('fetch', 65, 'parse'),
  stage('send', 5, 'rank', 'fetch')
]};

test('parallel work limits savings', () => {
  assert.deepEqual(analyze(example), {
    beforeMs: 95, afterMs: 80, floorMs: 80, savedMs: 15, maxSavingMs: 15, kneeMs: 65,
    beforePath: ['parse', 'rank', 'send'], afterPath: ['parse', 'fetch', 'send'],
    rows: [
      {id: 'parse', startMs: 0, endMs: 10, newStartMs: 0, newEndMs: 10},
      {id: 'rank', startMs: 10, endMs: 90, newStartMs: 10, newEndMs: 30},
      {id: 'fetch', startMs: 10, endMs: 75, newStartMs: 10, newEndMs: 75},
      {id: 'send', startMs: 90, endMs: 95, newStartMs: 75, newEndMs: 80}
    ]
  });
});

test('unordered zero-cost ties compare whole sequences', () => {
  const stages = [stage('end', 0, 'b', 'z'), stage('b', 0, 'root'),
    stage('z', 0, 'a'), stage('root', 0), stage('a', 0, 'root')];
  const r = analyze({stages, target: 'b', reducedMs: 0});
  assert.deepEqual(r.beforePath, ['root', 'a', 'z', 'end']);
  assert.deepEqual(r.rows.map(x => x.id), stages.map(x => x.id));
});

test('independent longer chain hides the entire reduction', () => {
  const r = analyze({target: 'x', reducedMs: 0, stages: [
    stage('x', 7), stage('y', 5), stage('z', 4, 'y')
  ]});
  assert.deepEqual([r.floorMs, r.kneeMs, r.maxSavingMs], [9, 7, 0]);
});

test('invalid inputs and resource limits', () => {
  const invalid = patch => assert.throws(() => analyze({...example, ...patch}), TypeError);
  for (const reducedMs of [81, -1, 0.5, Infinity, NaN, '1', null]) invalid({reducedMs});
  for (const ms of [-1, 1.5, 1_000_000_001, NaN]) invalid({stages: [stage('rank', ms)]});
  for (const id of ['__proto__', 'prototype', 'constructor', '', 'a'.repeat(129)])
    invalid({stages: [...example.stages, stage(id, 1)]});
  invalid({target: 'missing'});
  invalid({stages: []});
  invalid({stages: [...example.stages, stage('rank', 20)]});
  invalid({stages: [...example.stages, stage('x', 0, 'missing')]});
  invalid({stages: [...example.stages, stage('x', 0, 'rank', 'rank')]});
  invalid({stages: [...example.stages, stage('x', 0, 'y'), stage('y', 0, 'x')]});
  invalid({stages: [...example.stages, ...Array.from({length: 4093}, (_, i) => stage(String(i), 0))]});
  invalid({stages: [...example.stages, ...Array.from({length: 257}, (_, i) =>
    stage(String(i), 0, ...Array.from({length: i}, (_, j) => String(j))))]});
});

// Enumerate every source-to-sink path and every allowed target duration.
function oracle({stages, target, reducedMs}) {
  const original = stages.find(s => s.id === target).ms;
  function run(ms) {
    const times = new Map();
    const paths = [];
    function visit(s, start, prefix) {
      const end = start + (s.id === target ? ms : s.ms);
      const path = [...prefix, s.id];
      if (!times.has(s.id) || times.get(s.id).start < start) times.set(s.id, {start, end});
      const children = stages.filter(c => c.after.includes(s.id));
      if (!children.length) paths.push({end, path});
      for (const child of children) visit(child, end, path);
    }
    for (const s of stages) if (!s.after.length) visit(s, 0, []);
    // Generated IDs are single letters.
    paths.sort((a, b) => b.end - a.end || (a.path.join('') < b.path.join('') ? -1 : 1));
    return {...paths[0], times};
  }
  const runs = Array.from({length: original + 1}, (_, i) => run(i));
  const a = runs[original], b = runs[reducedMs], floorMs = runs[0].end;
  return {beforeMs: a.end, afterMs: b.end, floorMs, savedMs: a.end - b.end,
    maxSavingMs: a.end - floorMs, kneeMs: runs.findLastIndex(r => r.end === floorMs),
    beforePath: a.path, afterPath: b.path, rows: stages.map(({id}) => ({
      id, startMs: a.times.get(id).start, endMs: a.times.get(id).end,
      newStartMs: b.times.get(id).start, newEndMs: b.times.get(id).end
    }))};
}

test('all 64 ordered four-node DAGs with every target and reduction', () => {
  const ids = [...'dbac'];
  for (let mask = 0; mask < 64; mask++) {
    let bit = 0;
    const stages = ids.map((id, i) => stage(id, (mask + i) % 4,
      ...ids.slice(0, i).filter(() => mask & (1 << bit++)))).reverse();
    for (const {id: target, ms} of stages) {
      for (let reducedMs = 0; reducedMs <= ms; reducedMs++) {
        const spec = {stages, target, reducedMs};
        assert.deepEqual(analyze(spec), oracle(spec));
      }
    }
  }
});

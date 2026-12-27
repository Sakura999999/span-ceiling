// SPDX-License-Identifier: Apache-2.0

const forbidden = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);

function check(ok, message) {
  if (!ok) throw new TypeError(message);
}

function record(value, keys) {
  check(value && typeof value === 'object' &&
    [null, Object.prototype].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value')),
    'Expected a plain data record with fields ' + keys.join(', '));
}

function identifier(id) {
  check(typeof id === 'string' && id.length > 0 && id.length <= 128 &&
    id.trim() === id && !forbidden.has(id), 'Invalid stage ID');
}

function duration(ms) {
  check(Number.isInteger(ms) && ms >= 0 && ms <= 1_000_000_000, 'Invalid milliseconds');
}

/**
 * Schedule all stages with unlimited workers. reducedMs is the replacement
 * duration. IDs compare by UTF-16 code units. Input is decoded JS data, so
 * duplicate JSON field names must be rejected by the caller before decoding.
 * At most 4096 stages and 32768 edges. Time and space are O(V + E).
 */
export function analyze(spec) {
  record(spec, ['target', 'reducedMs', 'stages']);
  const {target, reducedMs, stages} = spec;
  identifier(target);
  duration(reducedMs);
  check(Array.isArray(stages) && stages.length > 0 && stages.length <= 4096,
    'Expected 1 to 4096 stages');
  const nodes = new Map();
  let edges = 0;
  for (const stage of stages) {
    record(stage, ['id', 'ms', 'after']);
    const {id, ms, after} = stage;
    identifier(id);
    duration(ms);
    check(!nodes.has(id), 'Duplicate stage');
    check(Array.isArray(after) && after.length < stages.length &&
      (edges += after.length) <= 32768, 'Invalid or excessive dependencies');
    nodes.set(id, {id, ms, next: [], pending: after.length, source: !after.length});
  }
  const focus = nodes.get(target);
  check(focus && reducedMs <= focus.ms, 'Unknown target or increased duration');
  const order = [];
  for (const {id, after} of stages) {
    const node = nodes.get(id);
    if (node.source) order.push(node);
    const seen = new Set();
    for (const key of after) {
      identifier(key);
      check(nodes.has(key) && !seen.has(key), 'Unknown or duplicate predecessor');
      seen.add(key);
      nodes.get(key).next.push(node);
    }
  }
  for (const node of order) {
    for (const child of node.next) if (--child.pending === 0) order.push(child);
  }
  check(order.length === nodes.size, 'Dependency cycle');

  function schedule(ms) {
    for (const node of order) node.start = 0;
    for (const node of order) {
      node.end = node.start + (node === focus ? ms : node.ms);
      for (const child of node.next) child.start = Math.max(child.start, node.end);
    }
  }

  // Distinct successors have distinct first IDs, so comparing tied suffixes
  // only needs one ID comparison, even for zero-duration stages.
  function better(a, b) {
    return !b || a.span > b.span || (a.span === b.span && a.id < b.id);
  }
  function critical(ms) {
    let root;
    for (let i = order.length - 1; i >= 0; i--) {
      const node = order[i];
      let best;
      for (const child of node.next) if (better(child, best)) best = child;
      node.link = best;
      node.span = (node === focus ? ms : node.ms) + (best?.span ?? 0);
      if (node.source && better(node, root)) root = node;
    }
    const path = [];
    for (let p = root; p; p = p.link) path.push(p.id);
    return {span: root.span, path};
  }

  schedule(focus.ms);
  const rows = Array.from(nodes.values(), n => ({id: n.id, startMs: n.start, endMs: n.end}));
  const {span: beforeMs, path: beforePath} = critical(focus.ms);
  // Every path through the target gains exactly x when its duration rises
  // from zero to x. All other paths stay constant.
  const throughZero = focus.start + (focus.link?.span ?? 0);
  const floorMs = critical(0).span;
  const kneeMs = Math.max(0, Math.min(focus.ms, floorMs - throughZero));
  schedule(reducedMs);
  const {span: afterMs, path: afterPath} = critical(reducedMs);
  for (const row of rows) {
    const node = nodes.get(row.id);
    row.newStartMs = node.start;
    row.newEndMs = node.end;
  }
  return {beforeMs, afterMs, floorMs, savedMs: beforeMs - afterMs,
    maxSavingMs: beforeMs - floorMs, kneeMs, beforePath, afterPath, rows};
}

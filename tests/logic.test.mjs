// Run with: node --test tests/logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route, incident, INCIDENT } from '../assets/js/logic.js';

// a square with a shortcut:  0 - 1 - 3  is short,  0 - 2 - 3  is the long way round
const nodes = [[0, 0], [10, 1], [10, 30], [20, 0]], links = [[0, 1], [1, 3], [0, 2], [2, 3]];

test('takes the shortest route', () => assert.deepEqual(route(nodes, links, new Set(), 0, 3), [0, 1, 3]));
test('goes round a node that is down', () => assert.deepEqual(route(nodes, links, new Set([1]), 0, 3), [0, 2, 3]));
test('returns null when nothing is left', () => assert.equal(route(nodes, links, new Set([1, 2]), 0, 3), null));
test('returns null when the start or the goal is down', () => {
  assert.equal(route(nodes, links, new Set([0]), 0, 3), null);
  assert.equal(route(nodes, links, new Set([3]), 0, 3), null);
});

test('the simulated incident only moves forward and recovers in 30 to 90 seconds, as the page says', () => {
  let last = { done: -1, clock: 0 };
  for (let t = 0; t < 20; t += .05) {
    const now = incident(t);
    assert.ok(now.done >= last.done && now.clock >= last.clock, `went back at ${t}`);
    last = now;
  }
  assert.equal(last.done, INCIDENT.length - 1);
  assert.ok(last.clock >= 30 && last.clock <= 90);
});
test('waits the full 30 second confirmation window', () => assert.ok(INCIDENT[1].clock - INCIDENT[0].clock >= 30));

const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const file = path.join(__dirname, '..', 'control-rehearsal.js');
const fixtures = vm.runInNewContext(readFileSync(file, 'utf8') +
  '\n({newRehearsal, decisions, recordReview, canEnterShadow, reviewStep})');
test('only two distinct accepted outcomes for the current notice can qualify a workflow', () => {
  const state = fixtures.newRehearsal();
  fixtures.recordReview(state, fixtures.decisions[0]);
  fixtures.recordReview(state, fixtures.decisions[0]);
  assert.equal(fixtures.canEnterShadow(state), false);
  fixtures.recordReview(state, fixtures.decisions[1]);
  assert.equal(fixtures.canEnterShadow(state), true);
  state.revision++;
  assert.equal(fixtures.canEnterShadow(state), false);
});
test('the guided run pauses on correction; Back and Replay restore their original evidence', () => {
  assert.equal(fixtures.reviewStep(1).shadow, false);
  assert.equal(fixtures.reviewStep(2).shadow, true);
  const corrected = fixtures.reviewStep(3);
  assert.equal(corrected.held, true);
  assert.equal(corrected.shadow, false);
  assert.equal(fixtures.canEnterShadow(corrected), false);
  assert.equal(fixtures.reviewStep(2).revision, 1);
  assert.equal(fixtures.reviewStep(0).ratings.size, 0);
});
test('a conflicting observation pauses shadow mode until human review', () => {
  const state = fixtures.reviewStep(2);
  fixtures.recordReview(state, {...fixtures.decisions[1], observed:'Hold'});
  assert.equal(state.shadow, false);
  assert.equal(state.held, true);
  fixtures.recordReview(state, fixtures.decisions[1]);
  assert.equal(fixtures.canEnterShadow(state), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtTarget } from '../js/views/library.js';
import { durationOf } from '../js/views/session.js';

test('exercise targets are written in plain French', () => {
  assert.equal(fmtTarget({ sets: 3, reps: '12-15', unit: 'reps' }), '3 × 12-15');
  assert.equal(fmtTarget({ sets: 3, reps: '30', unit: 's', perSide: true }), '3 × 30 s par côté');
  assert.equal(fmtTarget({ sets: 1, reps: '100', unit: 'passes' }), '100 passes');
});

test('timed exercises get a chrono duration', () => {
  assert.equal(durationOf({ reps: '30', unit: 's' }), 30);
  assert.equal(durationOf({ reps: '25-35', unit: 'min' }), 1500);
  assert.equal(durationOf({ reps: '15', unit: 'reps' }), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { painAlerts, painSummary } from '../js/pain-rules.js';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const TODAY = '2026-12-20';
const pain = (date, intensity, extra = {}) => ({
  date, time: '21:00', zone: 'Cheville', side: 'D', moment: 'fin', intensity, ...extra,
});

test('no alert for a single mild pain', () => {
  assert.deepEqual(painAlerts([pain('2026-12-18', 3)], TODAY), []);
});

test('alert when the same pain comes back 3 times in 14 days', () => {
  const alerts = painAlerts([pain('2026-12-10', 3), pain('2026-12-14', 3), pain('2026-12-19', 3)], TODAY);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].reasons[0], /3 fois/);
});

test('other side or old entries are counted apart', () => {
  const alerts = painAlerts([
    pain('2026-11-01', 3), pain('2026-12-14', 3), pain('2026-12-19', 3, { side: 'G' }),
  ], TODAY);
  assert.deepEqual(alerts, []);
});

test('alert when intensity goes up by 2 or is 7+', () => {
  assert.equal(painAlerts([pain('2026-12-15', 2), pain('2026-12-19', 4)], TODAY).length, 1);
  assert.equal(painAlerts([pain('2026-12-19', 7)], TODAY).length, 1);
});

test('summary lists each pain and contains no diagnosis', () => {
  const data = structuredClone({
    ...defaults,
    weeks: {},
    logs: { sessions: [], weights: [], cardio: [], pains: [pain('2026-12-15', 4, { note: 'après sprints' })] },
  });
  const text = painSummary(data, TODAY);
  assert.match(text, /Cheville côté droit : 1 fois/);
  assert.match(text, /après sprints/);
  assert.match(text, /pas des diagnostics/);
});

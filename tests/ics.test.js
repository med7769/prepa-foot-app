import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planWeek } from '../js/planner.js';
import { buildWeekICS } from '../js/ics.js';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const WEEK = '2026-12-07';

test('calendar export contains trainings with an alarm, bedtimes and Sunday reminders', () => {
  const data = structuredClone({ ...defaults, weeks: {} });
  const ics = buildWeekICS(planWeek(WEEK, data), data.settings);
  assert.match(ics, /^BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261208T200000\r\nDTEND:20261208T213000\r\nSUMMARY:Entraînement/);
  assert.match(ics, /DTSTART:20261210T200000\r\nDTEND:20261210T213000\r\nSUMMARY:Entraînement/);
  assert.match(ics, /TRIGGER:-PT60M/);
  assert.match(ics, /SUMMARY:Préparer les affaires de la semaine/);
  assert.equal((ics.match(/SUMMARY:Coucher/g) || []).length, 7);
  assert.equal((ics.match(/SUMMARY:Bilan du soir/g) || []).length, 7);
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
});

test('skipped tasks are not exported', () => {
  const data = structuredClone({ ...defaults, weeks: { [WEEK]: { status: { 'tue-training': { state: 'skipped' } } } } });
  const ics = buildWeekICS(planWeek(WEEK, data), data.settings);
  assert.doesNotMatch(ics, /20261208-tue-training/);
});

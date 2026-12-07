// Run with: npm test (uses the test runner built into Node, no dependency).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planWeek, checkCondition, checklistFor } from '../js/planner.js';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const WEEK = '2026-12-07'; // a Monday
const PREV = '2026-11-30';

function makeData(weeks = {}, settingsPatch = (s) => s) {
  const data = structuredClone({ ...defaults, weeks });
  settingsPatch(data.settings);
  return data;
}
const ids = (day) => day.tasks.map((t) => t.id);

test('conditions: name, negation and list', () => {
  const ctx = { u20Match: true, seniorsMatch: false };
  assert.equal(checkCondition('u20Match', ctx), true);
  assert.equal(checkCondition('!seniorsMatch', ctx), true);
  assert.equal(checkCondition(['u20Match', 'seniorsMatch'], ctx), false);
  assert.equal(checkCondition(undefined, ctx), true);
});

test('normal week: rest on Monday, training on Tuesday and Thursday at 20:00', () => {
  const days = planWeek(WEEK, makeData());
  assert.deepEqual(ids(days[0]), ['mon-repos']);
  assert.equal(days[0].dayType, 'rest');
  for (const day of [days[1], days[3]]) {
    const training = day.tasks.find((t) => t.type === 'football');
    assert.equal(training.time, '20:00');
    assert.equal(training.end, '21:30');
  }
});

test('seniors match the Sunday before: light Monday', () => {
  const [mon] = planWeek(WEEK, makeData({ [PREV]: { toggles: { seniorsMatch: true } } }));
  assert.deepEqual(ids(mon), ['mon-recup']);
  assert.equal(mon.dayType, 'recovery');
});

test('U20 match on Saturday: early night on Friday, recovery on Sunday', () => {
  const days = planWeek(WEEK, makeData());
  const fri = days[4];
  const sun = days[6];
  assert.ok(ids(fri).includes('fri-coucher'));
  assert.equal(fri.bedtime, defaults.settings.sleep.bedtimeBeforeMatch);
  assert.ok(ids(sun).includes('sun-recup'));
});

test('no match at all: Sunday is full rest', () => {
  const days = planWeek(WEEK, makeData({ [WEEK]: { toggles: { u20Match: false } } }));
  assert.deepEqual(ids(days[6]), ['sun-repos']);
  assert.ok(!ids(days[4]).includes('fri-coucher'));
});

test('bedtime is never before the "not before" time', () => {
  const data = makeData({}, (s) => { s.sleep.notBefore = '23:10'; });
  const days = planWeek(WEEK, data);
  assert.equal(days[2].bedtime, '23:10');
});

test('skipped training: no extra water target, no longer a training day', () => {
  const data = makeData({ [WEEK]: { status: { 'tue-training': { state: 'skipped', reason: 'transport' } } } });
  const tue = planWeek(WEEK, data)[1];
  assert.equal(tue.training, false);
  assert.equal(tue.waterTargetMl, defaults.settings.water.baseMl);
});

test('training day: water bonus', () => {
  const tue = planWeek(WEEK, makeData())[1];
  assert.equal(tue.waterTargetMl, defaults.settings.water.baseMl + defaults.settings.water.activeDayBonusMl);
});

test('warning only when getting home after the start of training', () => {
  const days = planWeek(WEEK, makeData());
  assert.deepEqual(days.flatMap((d) => d.warnings), []);
  const late = planWeek(WEEK, makeData({}, (s) => { s.days.tue.transports[0].home = '19:50'; }));
  assert.equal(late[1].warnings.length, 1);
});

test('Wednesday transport can be switched for the week', () => {
  const days = planWeek(WEEK, makeData({ [WEEK]: { transport: { wed: 1 } } }));
  assert.equal(days[2].transport.home, '13:00');
});

test('internship weeks: no U20 match or seniors training by default', () => {
  const days = planWeek('2027-01-18', makeData());
  assert.equal(days[0].stage, true);
  assert.ok(!ids(days[5]).includes('sat-match'));
  assert.ok(ids(days[1]).includes('tue-recup'));
});

test('checklist: snack before training only on training days', () => {
  const data = makeData();
  const days = planWeek(WEEK, data);
  const tue = checklistFor(days[1], data.settings).map((i) => i.id);
  const wed = checklistFor(days[2], data.settings).map((i) => i.id);
  assert.ok(tue.includes('collation'));
  assert.ok(!wed.includes('collation'));
});

// Evening check-in: next-day adaptation, statistics, weekly recap, day closing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planWeek } from '../js/planner.js';
import { sleepMinutes, adaptationFor, closePastDays } from '../js/adapt.js';
import { weekSummary, nextWeekFocus } from '../js/stats.js';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const WEEK = '2026-12-07';
const TUE = '2026-12-08';
const WED = '2026-12-09';

function makeData(days = {}) {
  return structuredClone({
    ...defaults, weeks: {}, days, logs: { sessions: [], weights: [], cardio: [], pains: [] },
  });
}

test('sleep duration across midnight', () => {
  assert.equal(sleepMinutes('22:00', '05:00'), 420);
  assert.equal(sleepMinutes('00:30', '05:00'), 270);
  assert.equal(sleepMinutes('', '05:00'), null);
});

test('tired evening: next day lighter, optional heavy sessions replaced by stretching, earlier bedtime', () => {
  const normal = planWeek(WEEK, makeData())[2];
  const data = makeData({ [TUE]: { evening: { fatigue: 9, soreness: 0, mood: 2 } } });
  const wed = planWeek(WEEK, data)[2];
  assert.equal(wed.adaptation.light, true);
  assert.ok(!wed.tasks.some((t) => t.id === 'wed-circuit-a'));
  assert.ok(wed.tasks.some((t) => t.id === 'wed-proprio')); // prevention is kept
  assert.ok(wed.tasks.some((t) => t.id === 'wed-adapt-recup'));
  assert.ok(wed.bedtime < normal.bedtime);
});

test('strong soreness also lightens the day; training gets a note', () => {
  const data = makeData({ '2026-12-09': { evening: { fatigue: 5, soreness: 3, mood: 3 } } });
  const thu = planWeek(WEEK, data)[3];
  const training = thu.tasks.find((t) => t.type === 'football');
  assert.match(training.note, /écoute ton corps/);
});

test('good evening: no change, a note suggests an optional session', () => {
  const data = makeData({ [TUE]: { evening: { fatigue: 3, soreness: 0, mood: 3 } } });
  const wed = planWeek(WEEK, data)[2];
  assert.equal(wed.adaptation.light, false);
  assert.ok(wed.tasks.some((t) => t.id === 'wed-circuit-a'));
  assert.match(wed.adaptation.notes[0], /en forme/);
});

test('short night: earlier bedtime the same day', () => {
  const data = makeData({ [WED]: { bedtime: '00:30', wake: '05:00' } });
  assert.equal(adaptationFor(WED, data).earlierBedtime, true);
});

test('weekly recap counts check-ins, sleep and water, and suggests a focus', () => {
  const data = makeData({
    [TUE]: { evening: { fatigue: 8 }, bedtime: '00:00', wake: '05:00', waterMl: 1000 },
    [WED]: { evening: { fatigue: 6 }, bedtime: '23:30', wake: '05:00', waterMl: 2500 },
  });
  data.weeks[WEEK] = { status: { 'tue-training': { state: 'done', type: 'football', date: TUE } } };
  const s = weekSummary(WEEK, data);
  assert.equal(s.trainings, 1);
  assert.equal(s.eveningsLogged, 2);
  assert.equal(s.fatigue, 7);
  assert.equal(s.shortNights, 2);
  assert.match(s.lines.join(' '), /Sommeil moyen/);
  assert.ok(nextWeekFocus(s).length >= 1);
});

test('closing past days marks them saved, today stays open', () => {
  const data = makeData({ [TUE]: { evening: { fatigue: 5 } }, [WED]: {} });
  closePastDays(data, WED);
  assert.equal(data.days[TUE].closedAt, 'auto');
  assert.equal(data.days[TUE].evening.savedAt, 'auto');
  assert.equal(data.days[WED].closedAt, undefined);
});

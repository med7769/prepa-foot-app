// Tests of the prépa generator (js/prepa.js). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPrepa, needsPrepa, waterMl, sleepHours, findTime, pickDays } from '../js/prepa.js';
import { planWeek, weekToggles } from '../js/planner.js';
import { DAY_KEYS } from '../js/dates.js';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const TODAY = new Date('2026-12-08T12:00:00');
const WEEK = '2026-12-07'; // a Monday

const school = { cours: { start: '08:00', end: '17:00' } };
const base = {
  birthYear: 2007, heightCm: 178, weightKg: 70, level: 'intermediaire', wake: '06:30', travelMin: 30,
  week: { mon: school, tue: school, wed: { cours: { start: '08:00', end: '12:00' } }, thu: school, fri: school,
    sat: { travail: { start: '09:00', end: '13:00' } } },
};
const foot = {
  ...base, sport: 'foot', goals: ['endurance', 'explosivite'], sessionsPerWeek: 3, place: 'maison', clubTravelMin: 15,
  club: { trainings: [{ day: 'tue', start: '19:00', end: '20:30' }, { day: 'thu', start: '19:00', end: '20:30' }],
    match: { day: 'sat', start: '15:00', end: '17:00' } },
};
const gym = { ...base, sport: 'salle', goals: ['muscle'], sessionsPerWeek: 3 };
const run = { ...base, sport: 'course', goals: ['10k'], sessionsPerWeek: 3 };

const sessionsOf = (template) => DAY_KEYS.flatMap((k) => template[k]
  .filter((t) => ['strength', 'cardio', 'prevention', 'gym', 'run'].includes(t.type) && !t.optional)
  .map((t) => ({ ...t, day: k })));
const asData = (plan) => ({ ...structuredClone(plan), weeks: {}, days: {}, logs: {}, work: { shifts: [] } });

test('water and sleep come from weight and age', () => {
  assert.equal(waterMl(70), 2250);
  assert.equal(waterMl(30), 1500);
  assert.equal(waterMl(150), 3500);
  assert.equal(sleepHours(15), 8.5);
  assert.equal(sleepHours(20), 8);
  assert.equal(sleepHours(40), 7.5);
});

test('foot: club trainings and match in the week, sessions on other days', () => {
  const plan = buildPrepa(foot, defaults, TODAY);
  assert.deepEqual(Object.keys(plan.settings.football).sort(), ['match', 'training-1', 'training-2']);
  assert.ok(plan.template.tue.some((t) => t.type === 'football'));
  assert.ok(plan.template.sat.some((t) => t.type === 'match' && t.if === 'match'));
  const sessions = sessionsOf(plan.template);
  assert.equal(sessions.length, 3);
  for (const s of sessions) assert.ok(!['tue', 'thu', 'sat'].includes(s.day), `${s.circuit} on ${s.day}`);
  // Every circuit used by the week exists.
  const ids = new Set(plan.circuits.map((c) => c.id));
  for (const k of DAY_KEYS) for (const t of plan.template[k]) if (t.circuit) assert.ok(ids.has(t.circuit), t.circuit);
});

test('no heavy session the day before a match', () => {
  for (const n of [1, 2, 3, 4]) {
    const plan = buildPrepa({ ...foot, sessionsPerWeek: n }, defaults, TODAY);
    const friday = plan.template.fri.filter((t) => ['strength', 'cardio', 'gym', 'run'].includes(t.type));
    assert.equal(friday.length, 0, `${n} sessions: ${friday.map((t) => t.circuit)}`);
  }
});

test('sessions are placed when the person is free', () => {
  const plan = buildPrepa(gym, defaults, TODAY);
  for (const s of sessionsOf(plan.template)) {
    if (!s.time || !plan.settings.days[s.day].busy) continue;
    // Classes end at 17:00 with 30 min of travel: nothing before 17:30 on those days.
    if (['mon', 'tue', 'thu', 'fri'].includes(s.day)) assert.ok(s.time >= '17:30', `${s.day} ${s.time}`);
  }
});

test('gym: full body sessions with sets and reps from the goal', () => {
  const plan = buildPrepa(gym, defaults, TODAY);
  const sessions = sessionsOf(plan.template);
  assert.equal(sessions.length, 3);
  assert.ok(sessions.every((s) => s.type === 'gym'));
  const full = plan.circuits.find((c) => c.id === 'salle-full-a');
  const lift = full.exercises.find((e) => e.unit === 'reps');
  assert.equal(lift.reps, '8-12');
  const four = buildPrepa({ ...gym, sessionsPerWeek: 4 }, defaults, TODAY);
  assert.ok(four.circuits.some((c) => c.id === 'salle-haut-a'));
});

test('gym: no heavy loads for the youngest', () => {
  const plan = buildPrepa({ ...gym, goals: ['force'], birthYear: 2012 }, defaults, TODAY);
  const lift = plan.circuits.find((c) => c.id === 'salle-full-a').exercises.find((e) => e.unit === 'reps');
  assert.notEqual(lift.reps, '4-6');
  assert.ok(lift.note);
});

test('running: one long run, on the freest day, and optional strength', () => {
  const plan = buildPrepa(run, defaults, TODAY);
  const sessions = sessionsOf(plan.template);
  assert.equal(sessions.filter((s) => s.circuit === 'sortie-longue').length, 1);
  assert.equal(sessions.find((s) => s.circuit === 'sortie-longue').day, 'sun');
  assert.ok(DAY_KEYS.some((k) => plan.template[k].some((t) => t.circuit === 'renfo-coureur' && t.optional)));
  const beginner = buildPrepa({ ...run, goals: ['debuter'] }, defaults, TODAY);
  assert.ok(sessionsOf(beginner.template).every((s) => s.circuit === 'course-marche'));
});

test('days with nothing planned are rest days', () => {
  for (const answers of [foot, gym, run]) {
    const plan = buildPrepa(answers, defaults, TODAY);
    for (const k of DAY_KEYS) assert.ok(plan.template[k].length > 0, `${answers.sport} ${k}`);
  }
});

test('a generated prépa works with the planner', () => {
  const data = asData(buildPrepa(foot, defaults, TODAY));
  assert.deepEqual(weekToggles(WEEK, data), { match: true, stage: false });
  const days = planWeek(WEEK, data);
  assert.equal(days.length, 7);
  assert.equal(days[5].dayType, 'match');
  assert.ok(days[4].matchTomorrow);
  assert.equal(days[0].busy[0].kind, 'cours');
  // Without a match, Saturday becomes a rest day.
  data.weeks[WEEK] = { toggles: { match: false } };
  assert.equal(planWeek(WEEK, data)[5].dayType, 'rest');
});

test('findTime and pickDays', () => {
  assert.equal(findTime('mon', 30, base, '22:30'), '17:30');
  assert.equal(findTime('sun', 30, base, '22:30'), '10:00');
  assert.equal(findTime('mon', 30, { ...base, week: { mon: { cours: { start: '07:00', end: '22:00' } } } }, '22:30'), null);
  const three = pickDays(3, DAY_KEYS).map((d) => DAY_KEYS.indexOf(d));
  // No two sessions on following days (Sunday and Monday follow each other).
  three.forEach((d, i) => three.slice(i + 1).forEach((o) => assert.ok(Math.min(Math.abs(d - o), 7 - Math.abs(d - o)) >= 2)));
  // Club on Tuesday and Thursday: one session away from both is at the weekend.
  assert.ok(['sat', 'sun'].includes(pickDays(1, ['mon', 'wed', 'fri', 'sat', 'sun'], { busy: ['tue', 'thu'] })[0]));
});

test('needsPrepa: only for data never used', () => {
  assert.equal(needsPrepa({ weeks: {}, days: {}, logs: { pains: [] }, settings: {} }), true);
  assert.equal(needsPrepa({ weeks: { [WEEK]: {} }, days: {}, logs: {}, settings: {} }), false);
  assert.equal(needsPrepa({ weeks: {}, days: {}, logs: { weights: [{}] }, settings: {} }), false);
  assert.equal(needsPrepa({ weeks: {}, days: {}, logs: {}, settings: { prepa: { skipped: true } } }), false);
});

test('first version data keeps its week switches', () => {
  const data = { ...structuredClone(defaults), weeks: {} };
  delete data.settings.switches;
  assert.deepEqual(weekToggles(WEEK, data), { u20Match: true, seniorsMatch: false, tuesdayTraining: true, stage: false });
});

test('loading a generated prépa does not bring back the example days', async () => {
  const saved = {};
  globalThis.localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
  const store = await import('../js/storage.js');
  const plan = buildPrepa(gym, defaults, TODAY);
  saved['foot-app-v1'] = JSON.stringify({ ...asData(plan), version: 1 });
  const data = store.load(defaults);
  assert.deepEqual(data.settings.days, plan.settings.days);
  assert.deepEqual(data.settings.football, {});
  assert.ok(data.settings.water.baseMl);
  delete globalThis.localStorage;
});

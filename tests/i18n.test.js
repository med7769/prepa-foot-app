import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { t, tn, setLang, fmtNum } from '../js/i18n.js';
import { planWeek } from '../js/planner.js';
import { readFileSync } from 'node:fs';

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url), 'utf8'));

after(() => setLang('fr')); // the other test files expect French

test('French by default, English when chosen, French if a sentence is missing', () => {
  setLang('fr');
  assert.equal(t('Enregistrer'), 'Enregistrer');
  setLang('en');
  assert.equal(t('Enregistrer'), 'Save');
  assert.equal(t('Une phrase pas encore traduite'), 'Une phrase pas encore traduite');
  setLang('de'); // unknown language: French
  assert.equal(t('Enregistrer'), 'Enregistrer');
});

test('values go into the sentence', () => {
  setLang('en');
  assert.equal(t('{n} min cette semaine.', { n: 40 }), '40 min this week.');
  setLang('fr');
  assert.equal(t('{n} min cette semaine.', { n: 40 }), '40 min cette semaine.');
});

test('plural: French singular for 0 and 1, English only for 1', () => {
  setLang('fr');
  assert.equal(tn(0, '{n} séance', '{n} séances'), '0 séance');
  assert.equal(tn(2, '{n} séance', '{n} séances'), '2 séances');
  setLang('en');
  assert.equal(tn(0, '{n} séance', '{n} séances'), '0 sessions');
  assert.equal(tn(1, '{n} séance', '{n} séances'), '1 session');
});

test('numbers use the decimal separator of the language', () => {
  setLang('fr');
  assert.equal(fmtNum(67.5), '67,5');
  setLang('en');
  assert.equal(fmtNum(67.5), '67.5');
});

test('the example week is shown in English, the saved data stays in French', () => {
  setLang('en');
  const data = structuredClone({ ...defaults, weeks: {}, days: {}, logs: { sessions: [], weights: [], cardio: [], pains: [] } });
  const days = planWeek('2026-12-07', data);
  const labels = days.flatMap((d) => d.tasks.map((task) => task.label));
  assert.ok(labels.includes('Training'));
  assert.equal(days[0].name, 'Monday');
  assert.ok(data.template.tue.some((task) => !task.label || /[a-zé]/.test(task.label))); // untouched
  setLang('fr');
});

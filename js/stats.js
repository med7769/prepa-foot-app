// Statistics and the weekly recap, computed from what was logged each day.
// Pure functions, no DOM.

import { addDays } from './dates.js';
import { planWeek, progressOf } from './planner.js';
import { sleepMinutes, fmtDuration } from './adapt.js';
import { t, tn, fmtNum } from './i18n.js';

const average = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const fmt1 = (n) => fmtNum(n, 1);

const SKIP_LABELS = { fatigue: 'fatigue', transport: 'transport', douleur: 'douleur', taff: 'taff ou cours', autre: 'autre' };

/** Everything about one week (Monday `weekStart`), plus a few plain sentences. */
export function weekSummary(weekStart, data) {
  const days = planWeek(weekStart, data);
  const dates = days.map((d) => d.date);
  const logs = dates.map((date) => data.days?.[date] || {});
  const inWeek = (entry) => entry.date >= weekStart && entry.date <= addDays(weekStart, 6);

  const progress = progressOf(days);
  const tasks = days.flatMap((d) => d.tasks);
  const done = (type) => tasks.filter((t) => t.type === type && t.status === 'done').length;
  const skipped = tasks.filter((t) => t.status === 'skipped');

  const evenings = logs.map((l) => l.evening).filter((e) => e?.fatigue);
  const sleeps = logs.map((l) => sleepMinutes(l.bedtime, l.wake)).filter((m) => m !== null);
  const targetSleep = (data.settings.sleep.targetHours ?? 7) * 60;
  const water = days
    .map((d, i) => ({ ml: logs[i].waterMl || 0, target: d.waterTargetMl }))
    .filter((w) => w.ml > 0);
  const pains = data.logs.pains.filter(inWeek);
  const weights = data.logs.weights.filter(inWeek).sort((a, b) => a.date.localeCompare(b.date));

  const summary = {
    weekStart,
    progress,
    trainings: done('football'),
    matches: done('match'),
    homeSessions: tasks.filter((t) => ['strength', 'prevention', 'technique', 'recovery', 'gym', 'run'].includes(t.type) && t.status === 'done').length,
    skipped: skipped.map((task) => t(SKIP_LABELS[task.reason] || task.reason || 'sans raison')),
    eveningsLogged: evenings.length,
    fatigue: average(evenings.map((e) => e.fatigue)),
    sorenessDays: evenings.filter((e) => e.soreness >= 2).length,
    lowMoodDays: evenings.filter((e) => e.mood === 1).length,
    sleepAvg: average(sleeps),
    shortNights: sleeps.filter((m) => m < targetSleep).length,
    waterAvgPct: average(water.map((w) => (w.ml / w.target) * 100)),
    waterDaysOk: water.filter((w) => w.ml >= w.target).length,
    pains: pains.length,
    painZones: [...new Set(pains.map((p) => t(p.zone)))],
    weightStart: weights[0]?.kg,
    weightEnd: weights.at(-1)?.kg,
  };
  summary.lines = summaryLines(summary);
  return summary;
}

function summaryLines(s) {
  const lines = [];
  lines.push(t('{done} sur {total} : {trainings}, {matches}, {home}.', {
    done: tn(s.progress.done, '{n} tâche faite', '{n} tâches faites'),
    total: s.progress.total,
    trainings: tn(s.trainings, '{n} entraînement', '{n} entraînements'),
    matches: tn(s.matches, '{n} match', '{n} matchs'),
    home: tn(s.homeSessions, '{n} séance perso', '{n} séances perso'),
  }));
  if (s.skipped.length) lines.push(`${tn(s.skipped.length, '{n} sautée', '{n} sautées')} (${s.skipped.join(', ')}).`);
  if (s.fatigue !== null) {
    lines.push(t('Fatigue moyenne le soir : {avg}/10 sur {count}.', {
      avg: fmt1(s.fatigue), count: tn(s.eveningsLogged, '{n} bilan', '{n} bilans') })
      + (s.sorenessDays ? ` ${tn(s.sorenessDays, 'Courbatures marquées {n} soir.', 'Courbatures marquées {n} soirs.')}` : ''));
  } else {
    lines.push(t('Aucun bilan du soir cette semaine.'));
  }
  if (s.sleepAvg !== null) {
    lines.push(t('Sommeil moyen : {duration}', { duration: fmtDuration(Math.round(s.sleepAvg)) })
      + (s.shortNights ? `, ${tn(s.shortNights, '{n} nuit trop courte', '{n} nuits trop courtes')}` : '') + '.');
  }
  if (s.waterAvgPct !== null) {
    lines.push(t('Eau : {pct} % de l\'objectif en moyenne, objectif atteint {days}.', {
      pct: Math.round(s.waterAvgPct), days: tn(s.waterDaysOk, '{n} jour', '{n} jours') }));
  }
  if (s.pains) lines.push(`${tn(s.pains, '{n} douleur notée', '{n} douleurs notées')} (${s.painZones.join(', ')}).`);
  if (s.weightEnd !== undefined) {
    const diff = s.weightEnd - s.weightStart;
    lines.push(t('Poids : {kg} kg', { kg: fmt1(s.weightEnd) })
      + (diff ? ` ${t('({diff} kg dans la semaine)', { diff: `${diff > 0 ? '+' : ''}${fmt1(diff)}` })}` : '') + '.');
  }
  return lines;
}

/** One or two things to focus on next week, from the weakest point of this one. */
export function nextWeekFocus(s) {
  const focus = [];
  if (s.shortNights >= 3) focus.push(t('Le sommeil : vise ton heure de coucher au moins 5 soirs.'));
  if (s.waterAvgPct !== null && s.waterAvgPct < 80) focus.push(t('L\'eau : une gourde pleine dans le sac avant le bus.'));
  if (s.fatigue !== null && s.fatigue >= 7) focus.push(t('La récup : garde les étirements après chaque entraînement.'));
  if (s.eveningsLogged < 4) focus.push(t('Le bilan du soir : il permet d\'adapter le lendemain, essaie de le faire chaque soir.'));
  if (s.progress.total && s.progress.done / s.progress.total >= 0.8 && !focus.length) {
    focus.push(t('Continue comme ça, la semaine était solide.'));
  }
  return focus.slice(0, 2);
}

/** Evening fatigue and sleep over the last `n` days, for the charts. */
export function dailySeries(data, today, n = 30) {
  const fatigue = [];
  const sleep = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const log = data.days?.[date];
    if (log?.evening?.fatigue) fatigue.push({ date, value: log.evening.fatigue });
    const slept = sleepMinutes(log?.bedtime, log?.wake);
    if (slept !== null) sleep.push({ date, value: Math.round((slept / 60) * 10) / 10 });
  }
  return { fatigue, sleep };
}


// Statistics and the weekly recap, computed from what was logged each day.
// Pure functions, no DOM.

import { addDays } from './dates.js';
import { planWeek, progressOf } from './planner.js';
import { sleepMinutes, fmtDuration } from './adapt.js';

const average = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const fmt1 = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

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
    homeSessions: tasks.filter((t) => ['strength', 'prevention', 'technique', 'recovery'].includes(t.type) && t.status === 'done').length,
    skipped: skipped.map((t) => SKIP_LABELS[t.reason] || t.reason || 'sans raison'),
    eveningsLogged: evenings.length,
    fatigue: average(evenings.map((e) => e.fatigue)),
    sorenessDays: evenings.filter((e) => e.soreness >= 2).length,
    lowMoodDays: evenings.filter((e) => e.mood === 1).length,
    sleepAvg: average(sleeps),
    shortNights: sleeps.filter((m) => m < targetSleep).length,
    waterAvgPct: average(water.map((w) => (w.ml / w.target) * 100)),
    waterDaysOk: water.filter((w) => w.ml >= w.target).length,
    pains: pains.length,
    painZones: [...new Set(pains.map((p) => p.zone))],
    weightStart: weights[0]?.kg,
    weightEnd: weights.at(-1)?.kg,
  };
  summary.lines = summaryLines(summary);
  return summary;
}

function summaryLines(s) {
  const lines = [];
  lines.push(`${s.progress.done} tâche${s.progress.done > 1 ? "s" : ""} faite${s.progress.done > 1 ? "s" : ""} sur ${s.progress.total} : ${s.trainings} entraînement${s.trainings > 1 ? 's' : ''}, `
    + `${s.matches} match${s.matches > 1 ? 's' : ''}, ${s.homeSessions} séance${s.homeSessions > 1 ? 's' : ''} à la maison.`);
  if (s.skipped.length) lines.push(`${s.skipped.length} sautée${s.skipped.length > 1 ? 's' : ''} (${s.skipped.join(', ')}).`);
  if (s.fatigue !== null) {
    lines.push(`Fatigue moyenne le soir : ${fmt1(s.fatigue)}/10 sur ${s.eveningsLogged} bilan${s.eveningsLogged > 1 ? 's' : ''}.`
      + `${s.sorenessDays ? ` Courbatures marquées ${s.sorenessDays} soir${s.sorenessDays > 1 ? 's' : ''}.` : ''}`);
  } else {
    lines.push('Aucun bilan du soir cette semaine.');
  }
  if (s.sleepAvg !== null) {
    lines.push(`Sommeil moyen : ${fmtDuration(Math.round(s.sleepAvg))}`
      + `${s.shortNights ? `, ${s.shortNights} nuit${s.shortNights > 1 ? 's' : ''} trop courte${s.shortNights > 1 ? 's' : ''}` : ''}.`);
  }
  if (s.waterAvgPct !== null) {
    lines.push(`Eau : ${Math.round(s.waterAvgPct)} % de l'objectif en moyenne, objectif atteint ${s.waterDaysOk} jour${s.waterDaysOk > 1 ? 's' : ''}.`);
  }
  if (s.pains) lines.push(`${s.pains} douleur${s.pains > 1 ? 's' : ''} notée${s.pains > 1 ? 's' : ''} (${s.painZones.join(', ')}).`);
  if (s.weightEnd !== undefined) {
    const diff = s.weightEnd - s.weightStart;
    lines.push(`Poids : ${fmt1(s.weightEnd)} kg${diff ? ` (${diff > 0 ? '+' : ''}${fmt1(diff)} kg dans la semaine)` : ''}.`);
  }
  return lines;
}

/** One or two things to focus on next week, from the weakest point of this one. */
export function nextWeekFocus(s) {
  const focus = [];
  if (s.shortNights >= 3) focus.push('Le sommeil : vise ton heure de coucher au moins 5 soirs.');
  if (s.waterAvgPct !== null && s.waterAvgPct < 80) focus.push('L\'eau : une gourde pleine dans le sac avant le bus.');
  if (s.fatigue !== null && s.fatigue >= 7) focus.push('La récup : garde les étirements après chaque entraînement.');
  if (s.eveningsLogged < 4) focus.push('Le bilan du soir : il permet d\'adapter le lendemain, essaie de le faire chaque soir.');
  if (s.progress.total && s.progress.done / s.progress.total >= 0.8 && !focus.length) {
    focus.push('Continue comme ça, la semaine était solide.');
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


// Adapts a day from what was logged the evening before (evening check-in,
// last night's sleep, water). Pure functions: easy to test, easy to change.
// The rules stay general (rest more, go easy) and never give medical advice.

import { addDays, toMin } from './dates.js';
import { t, fmtNum } from './i18n.js';

export const SORENESS_LABELS = ['Aucune', 'Légères', 'Moyennes', 'Fortes'];
export const MOOD_LABELS = { 1: 'Bas', 2: 'Moyen', 3: 'Bon' };

/** Minutes slept between a bedtime and a wake time ("23:30" -> "05:00" = 330). */
export function sleepMinutes(bedtime, wake) {
  if (!bedtime || !wake) return null;
  return (toMin(wake) - toMin(bedtime) + 1440) % 1440;
}

export function fmtDuration(min) {
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

/**
 * What changes today because of yesterday evening.
 * Returns { light, earlierBedtime, notes: [..] }.
 */
export function adaptationFor(date, data) {
  const settings = data.settings;
  const yesterday = data.days?.[addDays(date, -1)] || {};
  const today = data.days?.[date] || {};
  const evening = yesterday.evening;
  const notes = [];
  let light = false;
  let earlierBedtime = false;

  if (evening?.fatigue >= 8) {
    light = true;
    notes.push(t('Fatigue {n}/10 hier soir : journée allégée, les séances facultatives sont remplacées par des étirements.', { n: evening.fatigue }));
  }
  if (evening?.soreness >= 2) {
    light = true;
    notes.push(t("Courbatures {level} hier soir : pas de renforcement aujourd'hui, étirements à la place.", { level: t(SORENESS_LABELS[evening.soreness]).toLowerCase() }));
  }
  if (evening?.mood === 1) {
    notes.push(t('Moral bas hier soir : garde au moins une chose facile qui te fait du bien, et parles-en si ça dure.'));
  }
  if (!light && evening && evening.fatigue <= 4 && !evening.soreness) {
    notes.push(t('Tu étais en forme hier soir : bon jour pour une séance facultative.'));
  }

  const slept = sleepMinutes(today.bedtime, today.wake);
  const targetMin = (settings.sleep.targetHours ?? 7) * 60;
  if (slept !== null && slept < targetMin) {
    earlierBedtime = true;
    notes.push(t('Nuit courte ({duration}) : couche-toi 30 min plus tôt ce soir.', { duration: fmtDuration(slept) }));
  }
  if (light) earlierBedtime = true;

  if (yesterday.waterMl !== undefined && yesterday.waterMl < settings.water.baseMl * 0.7) {
    notes.push(t("Hier : {litres} L d'eau seulement. Remplis ta gourde avant le bus.", { litres: fmtNum(yesterday.waterMl / 1000, 2) }));
  }
  return { light, earlierBedtime, notes };
}

// Optional sessions removed on a light day (recovery and prevention stay).
const HEAVY_TYPES = ['strength', 'technique', 'cardio'];

/** Applies the adaptation to the template tasks of a day (before statuses are added). */
export function adaptTasks(tasks, adaptation, dayKey) {
  if (!adaptation.light) return tasks;
  const kept = tasks
    .filter((t) => !(t.optional && HEAVY_TYPES.includes(t.type)))
    .map((t) => (t.type === 'football' ? { ...t, adaptNote: 'écoute ton corps' } : t));
  const hasMatch = kept.some((t) => t.type === 'match');
  if (!hasMatch && !kept.some((t) => t.type === 'recovery')) {
    kept.push({
      id: `${dayKey}-adapt-recup`, type: 'recovery', circuit: 'etirements', duration: 15,
      label: 'Récup : étirements 15 min', detail: 'Ajouté selon ton bilan d\'hier soir.',
    });
  }
  return kept;
}

/**
 * Closes the days before `today`: their data was already saved as it was typed,
 * this only marks them as finished (what the 23:59 save does when the app is open).
 */
export function closePastDays(data, today) {
  let changed = false;
  for (const [date, day] of Object.entries(data.days || {})) {
    if (date >= today || day.closedAt) continue;
    day.closedAt = 'auto';
    if (day.evening && !day.evening.savedAt) day.evening.savedAt = 'auto';
    changed = true;
  }
  return changed;
}

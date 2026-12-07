// Pain log rules: when to suggest seeing a professional, and the summary
// text to give to the osteopath or the doctor. No diagnosis here, ever:
// only counts, dates and the user's own words.

import { addDays, fmtShort } from './dates.js';

export const ZONES = ['Cheville', 'Genou', 'Mollet', 'Tibia', 'Cuisse', 'Ischio', 'Hanche', 'Pied', 'Dos', 'Autre'];
export const SIDES = { G: 'côté gauche', D: 'côté droit', GD: 'des deux côtés' };
export const MOMENTS = {
  debut: 'en début d\'effort',
  pendant: 'pendant l\'effort',
  fin: 'en fin d\'effort',
  apres: 'après l\'effort',
};

const ALERT_WINDOW_DAYS = 14;

export const painKey = (p) => `${p.zone} ${SIDES[p.side] || ''}`.trim();

function inRange(entries, from, to) {
  return entries.filter((e) => e.date >= from && e.date <= to);
}

function groupBy(list, keyFn) {
  const groups = new Map();
  for (const item of list) {
    const key = keyFn(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

const byDate = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));

/**
 * Pains that come back (3 times in 14 days), go up (+2 points) or are strong (7+).
 * Returns [{ key, count, reasons: [..] }].
 */
export function painAlerts(pains, today) {
  const recent = inRange(pains, addDays(today, -(ALERT_WINDOW_DAYS - 1)), today);
  const alerts = [];
  for (const [key, list] of groupBy(recent, painKey)) {
    list.sort(byDate);
    const reasons = [];
    if (list.length >= 3) reasons.push(`${list.length} fois en ${ALERT_WINDOW_DAYS} jours`);
    if (list.length >= 2 && list.at(-1).intensity - list[0].intensity >= 2) {
      reasons.push(`l'intensité monte (${list[0].intensity} puis ${list.at(-1).intensity} sur 10)`);
    }
    const max = Math.max(...list.map((p) => p.intensity));
    if (max >= 7) reasons.push(`intensité forte (${max} sur 10)`);
    if (reasons.length) alerts.push({ key, count: list.length, reasons });
  }
  return alerts;
}

const average = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const fmt1 = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Training load over the period, from ticked tasks and logged sessions. */
export function loadSummary(data, from, to) {
  const statuses = Object.values(data.weeks || {})
    .flatMap((w) => Object.values(w.status || {}))
    .filter((s) => s.state === 'done' && s.date >= from && s.date <= to);
  const sessions = inRange(data.logs.sessions, from, to);
  return {
    trainings: statuses.filter((s) => s.type === 'football').length,
    matches: statuses.filter((s) => s.type === 'match').length,
    homeSessions: statuses.filter((s) => ['strength', 'prevention', 'technique', 'recovery'].includes(s.type)).length,
    cardio: inRange(data.logs.cardio, from, to).length,
    fatigue: average(sessions.map((s) => s.fatigue).filter(Boolean)),
  };
}

/** Plain text summary, ready to copy into a message to the osteopath or doctor. */
export function painSummary(data, today, days = 30) {
  const from = addDays(today, -(days - 1));
  const pains = inRange(data.logs.pains, from, today).sort(byDate);
  const p = data.settings.profile;
  const lastWeight = [...data.logs.weights].sort(byDate).at(-1)?.kg ?? p.startWeightKg;
  const load = loadSummary(data, from, today);

  const lines = [];
  lines.push(`Résumé des douleurs du ${fmtShort(from)} au ${fmtShort(today)} (${days} jours)`);
  lines.push(`Footballeur U20, né en ${p.birthYear}, ${p.heightCm} cm, ${fmt1(lastWeight)} kg. Postes : ${p.positions}.`);
  const count = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  lines.push(`Activité sur la période : ${count(load.trainings, 'entraînement')}, ${count(load.matches, 'match')}, `
    + `${count(load.homeSessions, 'séance')} à la maison, ${count(load.cardio, 'séance')} de cardio`
    + `${load.fatigue ? `, fatigue moyenne ${fmt1(load.fatigue)} sur 10` : ''}.`);
  lines.push('');

  if (!pains.length) {
    lines.push('Aucune douleur notée sur la période.');
  }
  for (const [key, list] of groupBy(pains, painKey)) {
    const intensities = list.map((x) => x.intensity);
    const moments = [...groupBy(list, (x) => x.moment)].sort((a, b) => b[1].length - a[1].length);
    const min = Math.min(...intensities);
    const max = Math.max(...intensities);
    const range = min === max ? `intensité ${min} sur 10`
      : `intensité de ${min} à ${max} sur 10 (moyenne ${fmt1(average(intensities))})`;
    lines.push(`${key} : ${list.length} fois, ${range}, le plus souvent ${MOMENTS[moments[0][0]] || moments[0][0]}.`);
    for (const x of list) {
      lines.push(`  ${fmtShort(x.date)} : ${x.intensity}/10, ${MOMENTS[x.moment] || x.moment}${x.note ? `. « ${x.note} »` : ''}`);
    }
    lines.push('');
  }
  lines.push('Notes prises dans mon appli de suivi personnelle. Ce ne sont pas des diagnostics.');
  return lines.join('\n');
}

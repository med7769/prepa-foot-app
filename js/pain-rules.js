// Pain log rules: when to suggest seeing a professional, and the summary
// text to give to the osteopath or the doctor. No diagnosis here, ever:
// only counts, dates and the user's own words.

import { addDays, fmtShort } from './dates.js';
import { t, tn, fmtNum } from './i18n.js';

export const ZONES = ['Cheville', 'Genou', 'Mollet', 'Tibia', 'Cuisse', 'Ischio', 'Hanche', 'Pied', 'Dos', 'Autre'];
export const SIDES = { G: 'côté gauche', D: 'côté droit', GD: 'des deux côtés' };
export const MOMENTS = {
  debut: 'en début d\'effort',
  pendant: 'pendant l\'effort',
  fin: 'en fin d\'effort',
  apres: 'après l\'effort',
};

const ALERT_WINDOW_DAYS = 14;

// Zones and sides are saved in French (the saved data stays the same in every language).
export const painKey = (p) => `${t(p.zone)} ${SIDES[p.side] ? t(SIDES[p.side]) : ''}`.trim();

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
    if (list.length >= 3) reasons.push(t('{n} fois en {days} jours', { n: list.length, days: ALERT_WINDOW_DAYS }));
    if (list.length >= 2 && list.at(-1).intensity - list[0].intensity >= 2) {
      reasons.push(t("l'intensité monte ({from} puis {to} sur 10)", { from: list[0].intensity, to: list.at(-1).intensity }));
    }
    const max = Math.max(...list.map((p) => p.intensity));
    if (max >= 7) reasons.push(t('intensité forte ({n} sur 10)', { n: max }));
    if (reasons.length) alerts.push({ key, count: list.length, reasons });
  }
  return alerts;
}

const average = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const fmt1 = (n) => fmtNum(n, 1);

/** Training load over the period, from ticked tasks and logged sessions. */
export function loadSummary(data, from, to) {
  const statuses = Object.values(data.weeks || {})
    .flatMap((w) => Object.values(w.status || {}))
    .filter((s) => s.state === 'done' && s.date >= from && s.date <= to);
  const sessions = inRange(data.logs.sessions, from, to);
  return {
    trainings: statuses.filter((s) => s.type === 'football').length,
    matches: statuses.filter((s) => s.type === 'match').length,
    homeSessions: statuses.filter((s) => ['strength', 'prevention', 'technique', 'recovery', 'gym', 'run'].includes(s.type)).length,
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
  lines.push(t('Résumé des douleurs du {from} au {to} ({days} jours)', { from: fmtShort(from), to: fmtShort(today), days }));
  lines.push(t('Footballeur U20, né en {year}, {height} cm, {kg} kg. Postes : {positions}.', {
    year: p.birthYear, height: p.heightCm, kg: fmt1(lastWeight), positions: p.positions }));
  lines.push(t('Activité sur la période : {trainings}, {matches}, {home} à la maison, {cardio} de cardio', {
    trainings: tn(load.trainings, '{n} entraînement', '{n} entraînements'),
    matches: tn(load.matches, '{n} match', '{n} matchs'),
    home: tn(load.homeSessions, '{n} séance', '{n} séances'),
    cardio: tn(load.cardio, '{n} séance', '{n} séances'),
  }) + (load.fatigue ? t(', fatigue moyenne {avg} sur 10', { avg: fmt1(load.fatigue) }) : '') + '.');
  lines.push('');

  if (!pains.length) {
    lines.push(t('Aucune douleur notée sur la période.'));
  }
  const moment = (m) => (MOMENTS[m] ? t(MOMENTS[m]) : m);
  for (const [key, list] of groupBy(pains, painKey)) {
    const intensities = list.map((x) => x.intensity);
    const moments = [...groupBy(list, (x) => x.moment)].sort((a, b) => b[1].length - a[1].length);
    const min = Math.min(...intensities);
    const max = Math.max(...intensities);
    const range = min === max ? t('intensité {n} sur 10', { n: min })
      : t('intensité de {min} à {max} sur 10 (moyenne {avg})', { min, max, avg: fmt1(average(intensities)) });
    lines.push(t('{key} : {n} fois, {range}, le plus souvent {moment}.', { key, n: list.length, range, moment: moment(moments[0][0]) }));
    for (const x of list) {
      lines.push(`  ${fmtShort(x.date)} : ${x.intensity}/10, ${moment(x.moment)}${x.note ? `. « ${x.note} »` : ''}`);
    }
    lines.push('');
  }
  lines.push(t('Notes prises dans mon appli de suivi personnelle. Ce ne sont pas des diagnostics.'));
  return lines.join('\n');
}

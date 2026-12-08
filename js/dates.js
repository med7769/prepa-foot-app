// Date and time helpers. Dates are stored as local "YYYY-MM-DD" strings,
// times as "HH:MM" strings: easy to read in the exported JSON.

import { getLang, locale } from './i18n.js';

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = {
  mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi',
  fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche',
};

const pad = (n) => String(n).padStart(2, '0');

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO() {
  return toISO(new Date());
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Monday of the week containing `iso`. Used as the key of a week. */
export function mondayOf(iso) {
  const d = parseISO(iso);
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  return toISO(d);
}

export function dayKeyOf(iso) {
  return DAY_KEYS[(parseISO(iso).getDay() + 6) % 7];
}

export function daysBetween(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000);
}

/** "19:40" -> 1180 minutes since midnight. */
export function toMin(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMin(min) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** "19:40" -> "19h40", "05:00" -> "5h00" in French; "19:40" in English. */
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  return getLang() === 'en' ? hhmm : hhmm.replace(':', 'h').replace(/^0(\d)/, '$1');
}

export function fmtDate(iso, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return parseISO(iso).toLocaleDateString(locale(), opts);
}

export function fmtShort(iso) {
  return parseISO(iso).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
}

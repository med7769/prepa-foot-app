// Reads a work schedule exported as .ics (employer app, Google Agenda export...)
// and turns it into simple shifts: { date, start, end, title, location }.
// Only what the planner needs is kept; nothing is sent anywhere.

import { toISO } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');

function unescapeText(value) {
  return value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

/**
 * "20261202T130000Z" -> local { date, time } (converted from UTC).
 * "20261202T140000" with or without TZID -> taken as local wall time.
 * All-day values ("20261202") return null: they are not shifts.
 */
export function parseICSDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, , utc] = m;
  const date = utc
    ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))
    : new Date(+y, +mo - 1, +d, +h, +mi);
  return { date: toISO(date), time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

export function parseICS(text) {
  // Long lines are "folded": a line starting with a space continues the previous one.
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const shifts = [];
  let current = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { current = {}; continue; }
    if (line === 'END:VEVENT') {
      if (current?.start && current.status !== 'CANCELLED') {
        const end = current.end && current.end.date === current.start.date ? current.end.time : '23:59';
        shifts.push({
          date: current.start.date,
          start: current.start.time,
          end,
          title: current.title || 'Taff',
          location: current.location || '',
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const name = line.slice(0, colon).split(';')[0].toUpperCase();
    const value = line.slice(colon + 1);
    if (name === 'DTSTART') current.start = parseICSDate(value);
    if (name === 'DTEND') current.end = parseICSDate(value);
    if (name === 'SUMMARY') current.title = unescapeText(value);
    if (name === 'LOCATION') current.location = unescapeText(value);
    if (name === 'STATUS') current.status = value.trim().toUpperCase();
  }
  return shifts.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

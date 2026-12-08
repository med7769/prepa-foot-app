// Calendar export (.ics). Opening the file on the iPhone adds the week to
// the Calendar app, and the alarms in it become real iOS notifications:
// no server needed. Times are "floating" (local time of the phone).

import { toMin, fromMin } from './dates.js';
import { freeTimeAfter, checklistFor } from './planner.js';
import { t } from './i18n.js';

const SPORT_TYPES = ['football', 'match'];
const NO_EVENT_TYPES = ['rest', 'sleep'];

function escapeText(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** "2026-12-07" + "19:30" -> "20261207T193000" */
function stamp(date, time) {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
}

/** Lines longer than 75 characters must be folded (RFC 5545). */
function fold(line) {
  const parts = [];
  for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73));
  return parts.join('\r\n');
}

function event({ uid, date, start, minutes, title, description, alarmMinutes }) {
  const end = fromMin(Math.min(toMin(start) + minutes, 23 * 60 + 59));
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}@prepa-foot`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${stamp(date, start)}`,
    `DTEND:${stamp(date, end)}`,
    `SUMMARY:${escapeText(title)}`,
  ];
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (alarmMinutes !== undefined) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`,
      `TRIGGER:-PT${alarmMinutes}M`, 'END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines;
}

/** Builds the .ics text for the planned days of one week. */
export function buildWeekICS(days, settings) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Prepa foot//FR', 'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Prépa foot'];

  for (const day of days) {
    let cursor = freeTimeAfter(day, settings); // where untimed tasks are placed
    for (const task of day.tasks) {
      if (task.status === 'skipped' || NO_EVENT_TYPES.includes(task.type)) continue;
      if (SPORT_TYPES.includes(task.type) && task.time) {
        lines.push(...event({
          uid: `${day.date}-${task.id}`, date: day.date, start: task.time,
          minutes: toMin(task.end || task.time) - toMin(task.time) || 90,
          title: task.label, description: task.note, alarmMinutes: 60,
        }));
        continue;
      }
      const minutes = task.duration || 15;
      const start = task.time || cursor;
      lines.push(...event({
        uid: `${day.date}-${task.id}`, date: day.date, start, minutes,
        title: task.label, description: task.detail, alarmMinutes: 0,
      }));
      if (!task.time) cursor = fromMin(toMin(cursor) + minutes + 5);
    }

    for (const item of checklistFor(day, settings).filter((i) => i.time)) {
      lines.push(...event({
        uid: `${day.date}-check-${item.id}`, date: day.date, start: item.time, minutes: 15,
        title: item.label, alarmMinutes: 0,
      }));
    }

    // Reminder to fill in the evening check-in, 20 min before bedtime.
    lines.push(...event({
      uid: `${day.date}-bilan`, date: day.date, start: fromMin(toMin(day.bedtime) - 20), minutes: 10,
      title: t("Bilan du soir dans l'appli"), alarmMinutes: 0,
    }));
    lines.push(...event({
      uid: `${day.date}-coucher`, date: day.date, start: day.bedtime, minutes: 15,
      title: t(day.matchTomorrow ? 'Coucher, match demain' : 'Coucher'),
      alarmMinutes: 30,
    }));
  }

  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n');
}

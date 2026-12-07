// Business rules of the week, as pure functions (no DOM, no storage).
// They take the saved data and return what each day should look like,
// which is what makes them easy to test with `node --test`.

import { DAY_KEYS, DAY_NAMES, addDays, toMin, fromMin, fmtTime } from './dates.js';
import { adaptationFor, adaptTasks } from './adapt.js';

const ACTIVE_TYPES = ['football', 'match'];

/** True if the week starting on `weekStart` overlaps a period of this type. */
export function weekInPeriod(weekStart, periods = [], type = 'stage') {
  const weekEnd = addDays(weekStart, 6);
  return periods.some((p) => p.type === type && p.start <= weekEnd && p.end >= weekStart);
}

/** Week switches, with defaults: no U20 match or seniors training during the internship. */
export function weekToggles(weekStart, data) {
  const stage = weekInPeriod(weekStart, data.settings.periods);
  const defaults = { u20Match: !stage, seniorsMatch: false, tuesdayTraining: !stage };
  const saved = data.weeks?.[weekStart]?.toggles || {};
  return { ...defaults, ...saved, stage };
}

/** A template condition is "name", "!name" or a list of those (all must be true). */
export function checkCondition(cond, ctx) {
  if (!cond) return true;
  if (Array.isArray(cond)) return cond.every((c) => checkCondition(c, ctx));
  const negated = cond.startsWith('!');
  const value = Boolean(ctx[negated ? cond.slice(1) : cond]);
  return negated ? !value : value;
}

function laterOf(a, b) {
  return toMin(a) >= toMin(b) ? a : b;
}

/** Builds the 7 days of a week from the template, the settings and what was ticked. */
export function planWeek(weekStart, data) {
  const { settings, template } = data;
  const week = data.weeks?.[weekStart] || {};
  const ctx = weekToggles(weekStart, data);
  // The Monday follows the Sunday of the previous week.
  ctx.seniorsMatchYesterday = weekToggles(addDays(weekStart, -7), data).seniorsMatch;

  const days = DAY_KEYS.map((key, i) => {
    const date = addDays(weekStart, i);
    const daySettings = settings.days?.[key] || {};
    const options = daySettings.transports || [];
    // Shifts imported from the work schedule; the "Taff" switch can still override.
    const shifts = (data.work?.shifts || []).filter((s) => s.date === date);
    const work = week.work?.[key] ?? shifts.length > 0;
    // Without a manual choice, a work day uses the transport marked "work": true.
    const workOption = options.findIndex((o) => o.work);
    const defaultIndex = work && workOption >= 0 ? workOption : 0;
    const transportIndex = Math.min(week.transport?.[key] ?? defaultIndex, Math.max(options.length - 1, 0));

    // Yesterday evening's check-in can lighten the day (see adapt.js).
    const adaptation = adaptationFor(date, data);
    const planned = (template[key] || []).filter((t) => checkCondition(t.if, ctx));
    const tasks = adaptTasks(planned, adaptation, key)
      .map((t) => {
        const slot = t.slot ? settings.football?.[t.slot] : null;
        const saved = week.status?.[t.id];
        return {
          ...t,
          label: t.label || slot?.label || t.id,
          time: slot ? (week.times?.[t.slot] || slot.start) : t.time,
          end: slot ? slot.end : undefined,
          note: [slot?.note, t.adaptNote].filter(Boolean).join(', ') || undefined,
          status: saved?.state || 'todo',
          reason: saved?.reason,
        };
      });

    const played = tasks.filter((t) => ACTIVE_TYPES.includes(t.type) && t.status !== 'skipped');
    return {
      date, key, index: i,
      name: DAY_NAMES[key],
      tasks,
      morningBus: daySettings.morningBus,
      transportOptions: options,
      transportIndex,
      transport: options[transportIndex] || null,
      work,
      shifts,
      adaptation,
      training: played.some((t) => t.type === 'football'),
      match: played.some((t) => t.type === 'match'),
      stage: ctx.stage,
    };
  });

  // Second pass: things that depend on the next day (early night before a match).
  days.forEach((day, i) => {
    const next = days[i + 1];
    day.matchTomorrow = Boolean(next?.match);
    day.active = day.training || day.match;
    day.dayType = day.match ? 'match' : day.training ? 'training'
      : day.tasks.some((t) => t.type === 'recovery') ? 'recovery' : 'rest';
    day.bedtime = bedtimeFor(day, settings);
    day.waterTargetMl = settings.water.baseMl + (day.active ? settings.water.activeDayBonusMl : 0);
    day.warnings = warningsFor(day, settings);
    day.summary = summaryFor(day);
  });
  return days;
}

/** Target bedtime: earlier before a match, later on training nights, never before the "not before" time. */
export function bedtimeFor(day, settings) {
  const s = settings.sleep;
  let target = day.matchTomorrow ? s.bedtimeBeforeMatch : day.training ? s.bedtimeTraining : s.bedtimeOther;
  if (day.adaptation?.earlierBedtime) target = fromMin(toMin(target) - 30);
  if (s.notBefore) target = laterOf(target, s.notBefore);
  return target;
}

function warningsFor(day, settings) {
  const warnings = [];
  const margin = settings.travelToClubMin ?? 0;
  for (const t of day.tasks) {
    if (!ACTIVE_TYPES.includes(t.type) || t.status === 'skipped' || !t.time) continue;
    // A shift that overlaps the session, travel time included.
    const from = toMin(t.time) - margin;
    const to = t.end ? toMin(t.end) : toMin(t.time) + 90;
    for (const s of day.shifts || []) {
      if (toMin(s.start) < to && toMin(s.end) > from) {
        warnings.push(`Taff de ${fmtTime(s.start)} à ${fmtTime(s.end)}, en même temps que : `
          + `${t.label} à ${fmtTime(t.time)}.`);
      }
    }
    if (t.type !== 'football' || !day.transport) continue;
    if (toMin(day.transport.home) > toMin(t.time) - margin) {
      warnings.push(`Retour prévu à ${fmtTime(day.transport.home)} (${day.transport.label}), `
        + `l'entraînement commence à ${fmtTime(t.time)}.`);
    }
  }
  return warnings;
}

function summaryFor(day) {
  const sport = day.tasks.find((t) => ACTIVE_TYPES.includes(t.type) && t.status !== 'skipped');
  if (sport) return `${sport.label} à ${fmtTime(sport.time)}`;
  if (day.dayType === 'recovery') return 'Journée de récupération';
  return 'Pas de foot aujourd\'hui';
}

/** Items of the daily checklist that apply to this day. */
export function checklistFor(day, settings) {
  return (settings.checklist || []).filter((item) => {
    if (item.days && !item.days.includes(day.key)) return false;
    if (item.when === 'training' && !day.training) return false;
    if (item.when === 'active' && !day.active) return false;
    return true;
  });
}

/** Required tasks done / total, for the week summary. */
export function progressOf(days) {
  const required = days.flatMap((d) => d.tasks).filter((t) => !t.optional && t.type !== 'rest');
  return {
    done: required.filter((t) => t.status === 'done').length,
    skipped: required.filter((t) => t.status === 'skipped').length,
    total: required.length,
  };
}

/** Start time used to place a task without a fixed time (calendar export). */
export function freeTimeAfter(day, settings) {
  const sport = day.tasks.find((t) => ACTIVE_TYPES.includes(t.type) && t.status !== 'skipped' && t.end);
  if (sport) return fromMin(toMin(sport.end) + 15);
  if (day.transport) return fromMin(toMin(day.transport.home) + 30);
  return settings.weekendTaskTime || '10:00';
}

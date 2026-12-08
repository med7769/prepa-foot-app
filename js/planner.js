// Business rules of the week, as pure functions (no DOM, no storage).
// They take the saved data and return what each day should look like,
// which is what makes them easy to test with `node --test`.

import { DAY_KEYS, DAY_NAMES, addDays, toMin, fromMin, fmtTime } from './dates.js';
import { adaptationFor, adaptTasks } from './adapt.js';
import { t } from './i18n.js';

const ACTIVE_TYPES = ['football', 'match'];
// Main sessions of a prépa made with the questionnaire (gym, running).
const SESSION_TYPES = ['gym', 'run'];

// Week switches of the first version (foot prépa), used when the settings have none.
const LEGACY_SWITCHES = [
  { id: 'u20Match', label: 'Match U20 samedi', on: true, offDuringStage: true, slot: 'match-u20' },
  { id: 'seniorsMatch', label: 'Convoqué en seniors dimanche', on: false, slot: 'match-seniors' },
  { id: 'tuesdayTraining', label: 'Entraînement mardi', on: true, offDuringStage: true },
];

/** Switches shown in the week ("Match U20 samedi"...): from the settings, or the first version's. */
export const switchesOf = (settings) => settings.switches || LEGACY_SWITCHES;

/** True if the week starting on `weekStart` overlaps a period of this type. */
export function weekInPeriod(weekStart, periods = [], type = 'stage') {
  const weekEnd = addDays(weekStart, 6);
  return periods.some((p) => p.type === type && p.start <= weekEnd && p.end >= weekStart);
}

/** Week switches, with their defaults (some are off during the internship). */
export function weekToggles(weekStart, data) {
  const stage = weekInPeriod(weekStart, data.settings.periods);
  const defaults = Object.fromEntries(switchesOf(data.settings)
    .map((s) => [s.id, Boolean(s.on) && !(stage && s.offDuringStage)]));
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
    const planned = (template[key] || []).filter((task) => checkCondition(task.if, ctx));
    const tasks = adaptTasks(planned, adaptation, key)
      .map((task) => {
        const slot = task.slot ? settings.football?.[task.slot] : null;
        const saved = week.status?.[task.id];
        // Labels come from the settings, in French: shown in English when the dictionary has them.
        return {
          ...task,
          label: t(task.label || slot?.label || task.id),
          detail: task.detail && t(task.detail),
          time: slot ? (week.times?.[task.slot] || slot.start) : task.time,
          end: slot ? slot.end : undefined,
          note: [slot?.note, task.adaptNote].filter(Boolean).map((n) => t(n)).join(', ') || undefined,
          status: saved?.state || 'todo',
          reason: saved?.reason,
        };
      });

    const played = tasks.filter((t) => ACTIVE_TYPES.includes(t.type) && t.status !== 'skipped');
    return {
      date, key, index: i,
      name: t(DAY_NAMES[key]),
      tasks,
      morningBus: daySettings.morningBus,
      leaveLabel: daySettings.leaveLabel,
      busy: daySettings.busy || [], // classes and work of the week template ({ kind, start, end })
      transportOptions: options,
      transportIndex,
      transport: options[transportIndex] || null,
      work,
      shifts,
      adaptation,
      training: played.some((t) => t.type === 'football'),
      match: played.some((t) => t.type === 'match'),
      session: tasks.find((t) => SESSION_TYPES.includes(t.type) && t.status !== 'skipped'),
      stage: ctx.stage,
    };
  });

  // Second pass: things that depend on the next day (early night before a match).
  days.forEach((day, i) => {
    const next = days[i + 1];
    day.matchTomorrow = Boolean(next?.match);
    day.active = day.training || day.match || Boolean(day.session);
    day.dayType = day.match ? 'match' : day.training || day.session ? 'training'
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
  for (const task of day.tasks) {
    if (!ACTIVE_TYPES.includes(task.type) || task.status === 'skipped' || !task.time) continue;
    // A shift that overlaps the session, travel time included.
    const from = toMin(task.time) - margin;
    const to = task.end ? toMin(task.end) : toMin(task.time) + 90;
    for (const s of day.shifts || []) {
      if (toMin(s.start) < to && toMin(s.end) > from) {
        warnings.push(t('Taff de {from} à {to}, en même temps que : {label} à {time}.', {
          from: fmtTime(s.start), to: fmtTime(s.end), label: task.label, time: fmtTime(task.time) }));
      }
    }
    if (task.type !== 'football' || !day.transport) continue;
    if (toMin(day.transport.home) > toMin(task.time) - margin) {
      warnings.push(t('Retour prévu à {home} ({transport}), l\'entraînement commence à {time}.', {
        home: fmtTime(day.transport.home), transport: t(day.transport.label), time: fmtTime(task.time) }));
    }
  }
  return warnings;
}

function summaryFor(day) {
  const sport = day.tasks.find((t) => ACTIVE_TYPES.includes(t.type) && t.status !== 'skipped');
  if (sport) return t('{label} à {time}', { label: sport.label, time: fmtTime(sport.time) });
  if (day.session) {
    return day.session.time ? t('{label} à {time}', { label: day.session.label, time: fmtTime(day.session.time) }) : day.session.label;
  }
  if (day.dayType === 'recovery') return t('Journée de récupération');
  return t('Pas de foot aujourd\'hui');
}

/** Items of the daily checklist that apply to this day. */
export function checklistFor(day, settings) {
  return (settings.checklist || []).filter((item) => {
    if (item.days && !item.days.includes(day.key)) return false;
    if (item.when === 'training' && !day.training) return false;
    if (item.when === 'active' && !day.active) return false;
    return true;
  }).map((item) => ({ ...item, label: t(item.label), group: item.group && t(item.group) }));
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

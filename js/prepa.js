// Builds a whole prépa from the answers of the questionnaire (js/views/prepa-wizard.js):
// the settings, the week template and the exercises, in the same shape as
// data/defaults.json. Pure functions, no DOM: tested in tests/prepa.test.js.
//
// The rules stay general (spread the sessions, rest between them, sleep and
// water from age and weight) and never give medical advice.

import { DAY_KEYS, toMin, fromMin } from './dates.js';
import { GYM_CIRCUITS, GYM_SCHEMES, SPEED_CIRCUIT, RUN_CIRCUITS } from './programmes.js';

export const SPORTS = [
  ['foot', 'Foot'], ['salle', 'Salle (musculation)'], ['course', 'Course à pied'], ['collectif', 'Autre sport collectif'],
];

// Goals offered for each sport (id, label).
export const GOALS = {
  team: [['endurance', 'Tenir tout le match (endurance)'], ['explosivite', 'Être plus rapide et explosif'],
    ['muscle', 'Prendre du muscle'], ['blessures', 'Éviter les blessures'], ['poids', 'Perdre du poids']],
  salle: [['muscle', 'Prendre du muscle'], ['force', 'Devenir plus fort'], ['poids', 'Perdre du poids'],
    ['forme', 'Me remettre en forme']],
  course: [['debuter', 'Commencer à courir'], ['5k', 'Courir 5 km'], ['10k', 'Courir 10 km'],
    ['semi', 'Préparer un semi-marathon'], ['poids', 'Perdre du poids']],
};

export const LEVELS = [['debutant', 'Débutant'], ['intermediaire', 'Intermédiaire'], ['confirme', 'Confirmé']];

export const isTeam = (sport) => sport === 'foot' || sport === 'collectif';
export const goalsFor = (sport) => (isTeam(sport) ? GOALS.team : GOALS[sport]);

/** How many extra sessions a week can be chosen (team sports already have their club). */
export const sessionChoices = (sport) => (isTeam(sport) ? [1, 2, 3, 4] : [2, 3, 4, 5]);

const round = (n, step) => Math.round(n / step) * step;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const roundUpTime = (min, step = 15) => Math.ceil(min / step) * step;

export function ageOf(birthYear, today = new Date()) {
  return today.getFullYear() - Number(birthYear);
}

/** Hours of sleep to aim for: more for teenagers. */
export function sleepHours(age) {
  if (age < 18) return 8.5;
  if (age <= 25) return 8;
  return 7.5;
}

export function waterMl(weightKg) {
  return clamp(round(weightKg * 33, 250), 1500, 3500);
}

// ---------- The week: busy times, free times ----------

/** Busy blocks of a day in minutes [start, end], travel included. */
function busyBlocks(key, a) {
  const blocks = [];
  const travel = Number(a.travelMin) || 0;
  for (const kind of ['cours', 'travail']) {
    const b = a.week?.[key]?.[kind];
    if (b?.start && b?.end) blocks.push([toMin(b.start) - travel, toMin(b.end) + travel]);
  }
  const club = Number(a.clubTravelMin) || 0;
  for (const s of clubSessions(a).filter((s) => s.day === key)) {
    blocks.push([toMin(s.start) - club, toMin(s.end) + club]);
  }
  return blocks.sort((x, y) => x[0] - y[0]);
}

function clubSessions(a) {
  if (!isTeam(a.sport)) return [];
  const list = (a.club?.trainings || []).filter((s) => s.day && s.start && s.end);
  if (a.club?.match?.day) list.push({ ...a.club.match, match: true });
  return list;
}

/** Free windows of a day between getting up and going to bed, as [start, end] in minutes. */
export function freeWindows(key, a, bedtime) {
  const weekend = key === 'sat' || key === 'sun';
  let from = toMin(a.wake || '07:00') + 60;
  if (weekend) from = Math.max(from, toMin('09:30'));
  const bed = toMin(bedtime) < toMin('12:00') ? toMin(bedtime) + 1440 : toMin(bedtime); // after midnight
  const to = bed - 60;
  const windows = [];
  for (const [start, end] of busyBlocks(key, a)) {
    if (start > from) windows.push([from, Math.min(start, to)]);
    from = Math.max(from, end);
  }
  if (to > from) windows.push([from, to]);
  return windows.filter(([s, e]) => e > s);
}

/** Start time of a session of `duration` minutes: evening on weekdays, morning at the weekend. */
export function findTime(key, duration, a, bedtime) {
  const weekend = key === 'sat' || key === 'sun';
  const fits = freeWindows(key, a, bedtime)
    .map(([s, e]) => [roundUpTime(s), e])
    .filter(([s, e]) => e - s >= duration);
  if (!fits.length) return null;
  const preferred = weekend ? toMin('10:00') : toMin('17:00');
  const after = fits.find(([s, e]) => e - Math.max(s, preferred) >= duration);
  const start = after ? Math.max(after[0], preferred) : fits[0][0];
  return fromMin(start);
}

const freeMinutes = (key, a, bedtime) => freeWindows(key, a, bedtime).reduce((sum, [s, e]) => sum + e - s, 0);

/** Distance between two days of the week, Sunday and Monday being next to each other. */
const dayDistance = (i, j) => Math.min(Math.abs(i - j), 7 - Math.abs(i - j));

/**
 * Picks `n` days for the sessions: as far apart as possible from each other and
 * from the club days, with enough free time, and not the day before a match.
 */
export function pickDays(n, candidates, { busy = [], avoid = [], free = () => 0 } = {}) {
  const chosen = [];
  const index = (k) => DAY_KEYS.indexOf(k);
  for (let k = 0; k < n; k += 1) {
    const left = candidates.filter((d) => !chosen.includes(d));
    if (!left.length) break;
    const score = (d) => {
      const others = [...chosen, ...busy];
      const spread = others.length ? Math.min(...others.map((o) => dayDistance(index(d), index(o)))) : 3;
      return spread * 10 + free(d) / 60 - (avoid.includes(d) ? 25 : 0);
    };
    chosen.push(left.reduce((best, d) => (score(d) > score(best) ? d : best)));
  }
  return chosen.sort((x, y) => index(x) - index(y));
}

// ---------- Sessions ----------

/** Gym circuits with the sets, reps and rest of the goal and the level. */
function gymCircuits(goal, level, age) {
  let scheme = GYM_SCHEMES[goal] || GYM_SCHEMES.forme;
  const young = age < 16;
  if (young && goal === 'force') scheme = GYM_SCHEMES.forme; // technique first, no heavy loads
  const sets = clamp(scheme.sets + (level === 'debutant' ? -1 : level === 'confirme' ? 1 : 0), 2, 5);
  return GYM_CIRCUITS.map((c) => ({
    ...c,
    rest: scheme.rest,
    exercises: c.exercises.map(({ lift, ...ex }) => (lift ? {
      ...ex, sets, reps: scheme.reps, unit: 'reps',
      ...(young && !ex.note ? { note: 'Charge légère : la technique d\'abord.' } : {}),
    } : ex)),
  }));
}

function gymSplit(n) {
  if (n <= 3) return ['salle-full-a', 'salle-full-b', 'salle-full-a'].slice(0, n);
  if (n === 4) return ['salle-haut-a', 'salle-bas-a', 'salle-haut-b', 'salle-bas-b'];
  return ['salle-haut-a', 'salle-bas-a', 'salle-haut-b', 'salle-bas-b', 'salle-full-b'];
}

/** Sessions of a team sport, from the goals: round-robin so each goal gets its share. */
function teamSessions(a, n) {
  const gym = a.place === 'salle';
  const strengthA = gym ? 'salle-full-a' : 'circuit-a';
  const strengthB = gym ? 'salle-full-b' : 'circuit-b';
  const byGoal = {
    muscle: [strengthA, strengthB],
    endurance: ['fractionne', 'footing'],
    explosivite: ['vitesse', strengthB],
    blessures: ['proprio', 'mollets-tibias'],
    poids: ['footing', strengthA],
  };
  const lists = (a.goals?.length ? a.goals : ['blessures']).map((g) => [...(byGoal[g] || [])]);
  const picked = [];
  while (picked.length < n && lists.some((l) => l.length)) {
    for (const list of lists) {
      const next = list.shift();
      if (next && !picked.includes(next) && picked.length < n) picked.push(next);
    }
  }
  for (const extra of ['proprio', strengthA, 'footing', strengthB, 'mollets-tibias']) {
    if (picked.length >= n) break;
    if (!picked.includes(extra)) picked.push(extra);
  }
  // Ankles and calves get some prevention in every team sport.
  if (!picked.some((c) => c === 'proprio' || c === 'mollets-tibias')) picked[picked.length - 1] = 'proprio';
  return picked;
}

// What each circuit becomes in the week: type, label, minutes.
const SESSION_INFO = {
  'circuit-a': ['strength', 'Circuit A : force et gainage', 25],
  'circuit-b': ['strength', 'Circuit B : jambes', 25],
  proprio: ['prevention', 'Proprioception chevilles 15 min', 15],
  'mollets-tibias': ['prevention', 'Mollets et tibias 10 min', 10],
  fractionne: ['cardio', 'Fractionné', 30],
  footing: ['cardio', 'Footing', 30],
  vitesse: ['strength', 'Vitesse et explosivité', 30],
  'velo-z2': ['cardio', 'Vélo Z2', 35],
  'renfo-coureur': ['strength', 'Renforcement du coureur', 25],
  'course-marche': ['run', 'Course et marche', 35],
};

function runPlan(a, n) {
  const goal = (a.goals || []).find((g) => g !== 'poids') || (a.goals?.includes('poids') ? 'poids' : 'debuter');
  if (goal === 'debuter') {
    return { circuits: [RUN_CIRCUITS.walkRun], sessions: Array(n).fill('course-marche'), goal };
  }
  const factor = a.level === 'debutant' ? 0.8 : a.level === 'confirme' ? 1.2 : 1;
  const easyMin = round({ '5k': 30, '10k': 40, semi: 45, poids: 35 }[goal] * factor, 5);
  const longMin = round({ '5k': 40, '10k': 55, semi: 75, poids: 50 }[goal] * factor, 5);
  const reps = clamp({ '5k': 6, '10k': 8, semi: 8, poids: 5 }[goal] + (a.level === 'debutant' ? -2 : a.level === 'confirme' ? 2 : 0), 3, 12);
  const order = {
    2: ['footing-facile', 'sortie-longue'],
    3: ['footing-facile', 'fractionne-course', 'sortie-longue'],
    4: ['footing-facile', 'fractionne-course', 'footing-facile', 'sortie-longue'],
    5: ['footing-facile', 'fractionne-course', 'footing-facile', 'footing-facile', 'sortie-longue'],
  }[clamp(n, 2, 5)];
  return {
    goal,
    circuits: [RUN_CIRCUITS.easy(easyMin), RUN_CIRCUITS.intervals(reps), RUN_CIRCUITS.long(longMin), RUN_CIRCUITS.strength],
    sessions: order,
    minutes: { 'footing-facile': easyMin + 5, 'fractionne-course': 45, 'sortie-longue': longMin + 10 },
  };
}

// ---------- The whole prépa ----------

/**
 * Answers -> { settings, template, circuits } ready to replace those of the data.
 * `defaults` is data/defaults.json: its bodyweight circuits are reused.
 */
export function buildPrepa(a, defaults, today = new Date()) {
  const age = ageOf(a.birthYear, today);
  const weight = Number(a.weightKg);
  const team = isTeam(a.sport);
  const hours = sleepHours(age);
  const wake = a.wake || '07:00';
  const bedtimeOther = fromMin(toMin(wake) - hours * 60);

  const club = clubSessions(a);
  const trainings = club.filter((s) => !s.match);
  const match = club.find((s) => s.match);
  const clubTravel = Number(a.clubTravelMin) || 0;
  const lastClubEnd = trainings.reduce((max, s) => Math.max(max, toMin(s.end)), 0);
  const bedtimeTraining = trainings.length
    ? fromMin(Math.max(toMin(bedtimeOther), lastClubEnd + clubTravel + 45)) : bedtimeOther;

  // ----- Settings -----
  const days = {};
  for (const key of DAY_KEYS) {
    const day = a.week?.[key] || {};
    const blocks = ['cours', 'travail'].filter((k) => day[k]?.start && day[k]?.end)
      .map((kind) => ({ kind, start: day[kind].start, end: day[kind].end }));
    if (!blocks.length) { days[key] = { transports: [] }; continue; }
    const travel = Number(a.travelMin) || 0;
    const first = Math.min(...blocks.map((b) => toMin(b.start)));
    const last = Math.max(...blocks.map((b) => toMin(b.end)));
    days[key] = {
      morningBus: fromMin(first - travel),
      leaveLabel: 'Départ',
      transports: [{ label: 'Retour', home: fromMin(last + travel) }],
      busy: blocks,
    };
  }

  const football = {};
  trainings.forEach((s, i) => { football[`training-${i + 1}`] = { label: 'Entraînement', start: s.start, end: s.end }; });
  if (match) football.match = { label: 'Match', start: match.start, end: match.end, note: 'heure à ajuster chaque semaine' };

  const busyDays = DAY_KEYS.filter((k) => days[k].busy);
  const settings = {
    profile: {
      birthYear: Number(a.birthYear),
      heightCm: Number(a.heightCm),
      startWeightKg: weight,
      targetWeightMinKg: Number(a.targetWeightKg || weight) - 1,
      targetWeightMaxKg: Number(a.targetWeightKg || weight) + 1,
      positions: a.position || (a.sport === 'collectif' ? a.sportName : '') || '',
    },
    water: { baseMl: waterMl(weight), activeDayBonusMl: 500, glassMl: 250 },
    sleep: {
      wake,
      bedtimeTraining,
      bedtimeOther,
      bedtimeBeforeMatch: fromMin(toMin(bedtimeOther) - 30),
      notBefore: '',
      targetHours: hours,
    },
    travelToClubMin: clubTravel,
    weekendTaskTime: '10:00',
    days,
    football,
    switches: match ? [{ id: 'match', label: 'Match', day: match.day, on: true, slot: 'match' }] : [],
    periods: [],
    checklist: [
      { id: 'petit-dej', group: 'Repas', label: 'Petit-déjeuner' },
      { id: 'collation', group: 'Repas', label: 'Collation avant la séance', when: 'active' },
      { id: 'repas-recup', group: 'Repas', label: 'Repas de récup après l\'effort', when: 'active' },
      ...(busyDays.length ? [{
        id: 'prep-demain', group: 'Repas', label: 'Préparer le repas de demain',
        days: DAY_KEYS.filter((k, i) => busyDays.includes(DAY_KEYS[(i + 1) % 7])),
      }] : []),
      { id: 'etirements', group: 'Routine', label: 'Étirements 10 min' },
      { id: 'ecrans', group: 'Routine', label: 'Pas d\'écran 30 min avant le coucher' },
    ],
  };

  // ----- Week template -----
  const template = Object.fromEntries(DAY_KEYS.map((k) => [k, []]));
  const byId = Object.fromEntries((defaults.circuits || []).map((c) => [c.id, c]));
  const circuitIds = new Set(['etirements']);
  const add = (key, task) => {
    template[key].push({ id: `${key}-${template[key].length + 1}`, ...task });
    if (task.circuit) circuitIds.add(task.circuit);
  };

  const matchDay = match?.day;
  const dayBefore = matchDay && DAY_KEYS[(DAY_KEYS.indexOf(matchDay) + 6) % 7];
  const dayAfter = matchDay && DAY_KEYS[(DAY_KEYS.indexOf(matchDay) + 1) % 7];
  trainings.forEach((s, i) => {
    add(s.day, { type: 'football', slot: `training-${i + 1}` });
    add(s.day, { type: 'recovery', label: 'Retour au calme et étirements 10 min', circuit: 'etirements', duration: 10 });
  });
  if (match) {
    add(matchDay, { type: 'match', slot: 'match', if: 'match' });
    add(matchDay, { type: 'recovery', label: 'Étirements après le match', circuit: 'etirements', if: 'match', duration: 15 });
    add(dayBefore, { type: 'sleep', label: 'Coucher tôt, match demain', if: 'match' });
    add(dayAfter, { type: 'recovery', label: 'Récup légère : marche ou vélo Z1 20 min', circuit: 'recup-z1', if: 'match', duration: 20 });
  }

  let circuits = [];
  let sessions = [];
  let minutes = {};
  let detail;
  const n = Number(a.sessionsPerWeek) || 2;
  const goal = a.goals?.[0];
  if (team) {
    sessions = teamSessions(a, n);
    if (a.place === 'salle') circuits = gymCircuits('forme', a.level, age).filter((c) => sessions.includes(c.id));
    if (sessions.includes('vitesse')) circuits.push(SPEED_CIRCUIT);
  } else if (a.sport === 'salle') {
    sessions = gymSplit(n);
    circuits = gymCircuits(goal, a.level, age).filter((c) => sessions.includes(c.id));
    minutes = Object.fromEntries(sessions.map((id) => [id, a.level === 'debutant' ? 45 : 60]));
    if (goal === 'poids') detail = 'Puis 15 à 20 min de cardio léger (vélo, rameur ou marche inclinée).';
  } else {
    const plan = runPlan(a, n);
    sessions = plan.sessions;
    minutes = plan.minutes || {};
    circuits = plan.circuits.filter((c) => sessions.includes(c.id) || c.id === 'renfo-coureur');
  }
  const circuitName = (id) => circuits.find((c) => c.id === id)?.name || SESSION_INFO[id]?.[1] || id;
  const typeOf = (id) => (id.startsWith('salle-') ? 'gym' : ['footing-facile', 'fractionne-course', 'sortie-longue', 'course-marche'].includes(id) ? 'run' : SESSION_INFO[id]?.[0] || 'strength');
  const durationOf = (id) => minutes[id] || SESSION_INFO[id]?.[2] || (id.startsWith('salle-') ? 60 : 30);

  // Days for the sessions: not on club days, spread out, away from the day before a match.
  const bedFor = (key) => (trainings.some((s) => s.day === key) ? bedtimeTraining : bedtimeOther);
  const clubDays = club.map((s) => s.day);
  let candidates = DAY_KEYS.filter((k) => !clubDays.includes(k) && findTime(k, 30, a, bedFor(k)));
  if (candidates.length < sessions.length) candidates = DAY_KEYS.filter((k) => findTime(k, 30, a, bedFor(k)));
  const heavy = (id) => !['proprio', 'mollets-tibias'].includes(id);
  const chosen = pickDays(sessions.length, candidates, {
    busy: clubDays, avoid: [dayBefore, dayAfter].filter(Boolean), free: (k) => freeMinutes(k, a, bedFor(k)),
  });
  // The long run goes on the day with the most free time.
  if (sessions.includes('sortie-longue') && chosen.length) {
    const longDay = chosen.reduce((best, d) => (freeMinutes(d, a, bedFor(d)) > freeMinutes(best, a, bedFor(best)) ? d : best));
    const others = sessions.filter((s) => s !== 'sortie-longue');
    sessions = chosen.map((d) => (d === longDay ? 'sortie-longue' : others.shift()));
  }
  // Light sessions the day before a match; days left over get two short ones.
  chosen.forEach((key, i) => {
    let id = sessions[i];
    if (key === dayBefore && heavy(id)) {
      // Swap with a light session not placed yet, or use a light one not planned at all.
      const j = sessions.findIndex((other, k) => k > i && !heavy(other));
      if (j >= 0) [sessions[i], sessions[j]] = [sessions[j], sessions[i]];
      else sessions[i] = ['proprio', 'mollets-tibias'].find((light) => !sessions.includes(light)) || 'proprio';
      id = sessions[i];
    }
    const duration = durationOf(id);
    add(key, {
      type: typeOf(id), label: circuitName(id), circuit: id, duration,
      time: findTime(key, duration, a, bedFor(key)) || undefined,
      ...(detail && typeOf(id) === 'gym' ? { detail } : {}),
    });
  });
  sessions.slice(chosen.length).forEach((id, i) => {
    const key = chosen[i % chosen.length] || DAY_KEYS[i];
    add(key, { type: typeOf(id), label: circuitName(id), circuit: id, duration: durationOf(id) });
  });

  // Runners: strength once a week, optional, on a day without running.
  if (a.sport === 'course' && runPlan(a, n).goal !== 'debuter') {
    const free = DAY_KEYS.filter((k) => !template[k].length && findTime(k, 25, a, bedtimeOther));
    if (free.length) {
      const key = free[Math.floor(free.length / 2)];
      add(key, { type: 'strength', label: 'Renforcement du coureur', circuit: 'renfo-coureur', duration: 25, optional: true,
        time: findTime(key, 25, a, bedtimeOther) || undefined });
    }
  }
  // Foot: a little weak-foot work on a free day.
  if (a.sport === 'foot') {
    const free = DAY_KEYS.find((k) => !template[k].some((task) => !task.if) && k !== matchDay);
    if (free) add(free, { type: 'technique', label: 'Pied gauche 15 min', circuit: 'pied-gauche', optional: true, duration: 15 });
  }
  // Days with nothing planned are rest days (or only when there is no match that week).
  for (const key of DAY_KEYS) {
    const tasks = template[key];
    if (!tasks.length) add(key, { type: 'rest', label: 'Repos' });
    else if (tasks.every((task) => task.if === 'match')) add(key, { type: 'rest', label: 'Repos', if: '!match' });
  }

  for (const id of circuitIds) {
    if (!circuits.some((c) => c.id === id) && byId[id]) circuits.push(byId[id]);
  }
  // A couple of cardio options for everyone (the cardio form of Suivi lists them).
  for (const id of ['footing', 'velo-z2']) if (byId[id] && !circuits.some((c) => c.id === id)) circuits.push(byId[id]);

  return { settings, template, circuits };
}

/** True for data that was never used: then the app asks to create a prépa first. */
export function needsPrepa(data) {
  if (data.settings?.prepa) return false;
  const logs = data.logs || {};
  return !Object.keys(data.weeks || {}).length && !Object.keys(data.days || {}).length
    && !Object.values(logs).some((list) => list.length);
}

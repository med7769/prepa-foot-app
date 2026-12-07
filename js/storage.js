// All data lives in one JSON object saved in localStorage on this device.
// No account, no server: health data never leaves the phone or the PC
// unless the user exports it.

const KEY = 'foot-app-v1';
let data = null;

const clone = (obj) => JSON.parse(JSON.stringify(obj));

function fresh(defaults) {
  return {
    version: 1,
    settings: clone(defaults.settings),
    template: clone(defaults.template),
    circuits: clone(defaults.circuits),
    weeks: {},  // "2026-12-07": { toggles, status, transport, work, times }
    days: {},   // "2026-12-07": { waterMl, bedtime, wake, checks }
    logs: { sessions: [], weights: [], cardio: [], pains: [] },
    work: { shifts: [], importedAt: null }, // imported work schedule (.ics)
  };
}

/** Adds settings keys that appeared in a newer version of defaults.json. */
function fillMissing(target, source) {
  for (const [k, v] of Object.entries(source)) {
    if (!(k in target)) target[k] = clone(v);
    else if (v && typeof v === 'object' && !Array.isArray(v) && typeof target[k] === 'object') {
      fillMissing(target[k], v);
    }
  }
}

export function load(defaults) {
  const raw = localStorage.getItem(KEY);
  data = raw ? JSON.parse(raw) : fresh(defaults);
  fillMissing(data, fresh(defaults));
  return data;
}

export function get() {
  return data;
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
}

/** Change the data then save, in one call: store.update(d => { d.x = 1; }). */
export function update(fn) {
  fn(data);
  save();
}

export function week(weekStart) {
  data.weeks[weekStart] ??= {};
  return data.weeks[weekStart];
}

export function day(date) {
  data.days[date] ??= { waterMl: 0, checks: {} };
  return data.days[date];
}

export function exportJSON() {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2);
}

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed.settings || !parsed.logs || !parsed.template) {
    throw new Error('Ce fichier ne ressemble pas à un export de l\'appli.');
  }
  delete parsed.exportedAt;
  data = parsed;
  save();
}

export function reset(defaults) {
  data = fresh(defaults);
  save();
}

/** Asks the browser not to clear our data when storage gets low. */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

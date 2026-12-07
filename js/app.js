// Entry point: loads the data, then shows the view named in the URL hash.
// Routes look like #/semaine, #/seance/proprio?t=..., #/douleurs/nouvelle.

import * as store from './storage.js';
import { todayISO, mondayOf } from './dates.js';
import { closePastDays } from './adapt.js';
import { planWeek } from './planner.js';
import { esc, toast } from './ui.js';
import { startSync, setOnPulled } from './sync.js';
import { renderWeek } from './views/week.js';
import { renderSettings } from './views/settings.js';
import { renderLibrary } from './views/library.js';
import { renderSession } from './views/session.js';
import { renderToday } from './views/today.js';
import { renderTracking } from './views/tracking.js';
import { renderPain } from './views/pain.js';

const routes = {
  jour: renderToday,
  semaine: renderWeek,
  seances: renderLibrary,
  seance: renderSession,
  suivi: renderTracking,
  douleurs: renderPain,
  reglages: renderSettings,
};
const DEFAULT_ROUTE = 'jour';

// Title shown in the top bar for each screen.
const TITLES = {
  jour: "Aujourd'hui", semaine: 'Semaine', seances: 'Séances', seance: 'Séance',
  suivi: 'Suivi', douleurs: 'Douleurs', reglages: 'Réglages',
};

const main = document.getElementById('view');
let cleanup = null;

function parseHash() {
  const [path, queryString = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, arg] = path.split('/');
  return { name: name || DEFAULT_ROUTE, arg: arg && decodeURIComponent(arg), query: new URLSearchParams(queryString) };
}

export function route() {
  const { name, arg, query } = parseHash();
  const render = routes[name] || routes[DEFAULT_ROUTE];
  if (cleanup) cleanup();
  // A fresh container each time, so old event listeners disappear with it.
  const el = document.createElement('div');
  el.className = `view view-${name}`;
  main.replaceChildren(el);
  cleanup = render(el, { arg, query, refresh: route }) || null;

  document.getElementById('page-title').textContent = TITLES[name] || TITLES[DEFAULT_ROUTE];
  document.querySelectorAll('[data-route]').forEach((a) => {
    a.toggleAttribute('aria-current', a.dataset.route === name || (name === 'seance' && a.dataset.route === 'seances'));
  });
  updateBadge();
}

/** Number of tasks still to do today, shown on the "Jour" tab (like an unread count). */
function updateBadge() {
  const date = todayISO();
  const day = planWeek(mondayOf(date), store.get()).find((d) => d.date === date);
  const left = day.tasks.filter((t) => t.status === 'todo' && t.type !== 'rest').length;
  const tab = document.querySelector('.tabbar [data-route="jour"]');
  tab.querySelector('.badge')?.remove();
  if (left) tab.insertAdjacentHTML('beforeend', `<span class="badge" aria-label="${left} à faire">${left}</span>`);
}

/** The "+" button: the most frequent entries, one tap away from any screen. */
function openQuickAdd() {
  const glass = store.get().settings.water.glassMl;
  const actions = [
    ['#/douleurs/nouvelle', 'Noter une douleur'],
    ['water', `Boire un verre (+${glass} ml)`],
    ['#/jour?v=bilan', 'Faire mon bilan du soir'],
    ['#/suivi', 'Noter ma pesée'],
    ['#/seances', 'Lancer une séance'],
  ];
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.innerHTML = `
    <h2>Ajouter</h2>
    <div class="sheet-list">${actions.map(([target, label]) => `
      <button type="button" class="sheet-item" data-target="${esc(target)}">${esc(label)}</button>`).join('')}
    </div>
    <button type="button" class="btn ghost wide" data-cancel>Fermer</button>`;
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener('click', (e) => {
    const item = e.target.closest('[data-target]');
    if (item?.dataset.target === 'water') {
      store.update(() => {
        const d = store.day(todayISO());
        d.waterMl = (d.waterMl || 0) + glass;
      });
      toast(`+${glass} ml`);
      close();
      route();
    } else if (item) {
      close();
      location.hash = item.dataset.target;
    } else if (e.target.closest('[data-cancel]') || e.target === dialog) {
      close();
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * End of the day. Everything is already saved as it is typed; at 23:59 the day
 * is marked as saved, and after midnight the app closes it and shows the new day.
 * If the app was closed at midnight, this happens at the next opening.
 */
function watchDayChange() {
  let current = todayISO();
  const check = () => {
    const today = todayISO();
    const now = new Date().toTimeString().slice(0, 5);
    if (now === '23:59' && !store.get().days[today]?.savedAt) {
      store.update(() => { store.day(today).savedAt = '23:59'; });
    }
    if (today !== current) {
      store.update((d) => closePastDays(d, today));
      current = today;
      if (parseHash().name === 'jour') route();
    }
  };
  setInterval(check, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}

async function start() {
  const defaults = await fetch('data/defaults.json').then((r) => r.json());
  store.load(defaults);
  window.appDefaults = defaults; // used by the "reset" button in settings
  store.save();
  store.requestPersistence();
  window.addEventListener('hashchange', route);
  document.querySelector('[data-quick-add]').addEventListener('click', openQuickAdd);
  if (closePastDays(store.get(), todayISO())) store.save();
  route();
  watchDayChange();

  // Encrypted sync (only if turned on in Réglages). When data comes from the
  // other device, redraw the screen, except during a session (it would reset the timer).
  setOnPulled(() => {
    toast('Données mises à jour depuis ton autre appareil');
    if (parseHash().name !== 'seance') route();
  });
  startSync();

  // No offline cache on localhost, so local changes show up right away.
  if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
    // When a new version is deployed (VERSION bumped in sw.js), reload once to show it.
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) location.reload();
    });
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline mode unavailable */ });
  }
}

start();

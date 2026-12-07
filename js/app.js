// Entry point: loads the data, then shows the view named in the URL hash.
// Routes look like #/semaine, #/seance/proprio?t=..., #/douleurs/nouvelle.

import * as store from './storage.js';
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

  document.querySelectorAll('.tabbar a').forEach((a) => {
    a.toggleAttribute('aria-current', a.dataset.route === name || (name === 'seance' && a.dataset.route === 'seances'));
  });
}

async function start() {
  const defaults = await fetch('data/defaults.json').then((r) => r.json());
  store.load(defaults);
  window.appDefaults = defaults; // used by the "reset" button in settings
  store.save();
  store.requestPersistence();
  window.addEventListener('hashchange', route);
  route();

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

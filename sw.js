// Service worker: keeps a copy of the app so it opens without network.
// Strategy "stale-while-revalidate": answer from the cache right away,
// then fetch the new version in the background for the next launch.
// When you add a file to the app, add it to FILES and bump VERSION.

const VERSION = 'v13';
const CACHE = `prepa-foot-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'data/defaults.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/app.js',
  'js/dates.js',
  'js/planner.js',
  'js/storage.js',
  'js/ui.js',
  'js/views/week.js',
  'js/views/settings.js',
  'js/views/library.js',
  'js/views/session.js',
  'js/views/today.js',
  'js/views/tracking.js',
  'js/views/pain.js',
  'js/chart.js',
  'js/pain-rules.js',
  'js/ics.js',
  'js/work-ics.js',
  'js/adapt.js',
  'js/stats.js',
  'js/crypto.js',
  'js/sync.js',
  'js/views/sync-settings.js',
  'js/views/login.js',
  'js/views/privacy.js',
  'js/theme.js',
  'js/theme-boot.js',
  'js/i18n.js',
  'js/lang-en.js',
  'js/prepa.js',
  'js/programmes.js',
  'js/views/prepa-wizard.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request)
      .then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      })
      .catch(() => cached);
    return cached || network;
  }));
});

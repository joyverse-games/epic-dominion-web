/* Epic Dominion service worker.
   VERSION must be bumped together with the build stamp in index.html.
   All cached URLs are relative to this script's own directory, and the worker is
   registered with scope './' so it can never claim the apex of the host. */
const VERSION = 'epic-v0.3.34';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.json', 'manifest.webmanifest',
  'js/main.js', 'js/data.js', 'js/state.js', 'js/ui.js', 'js/prologue.js', 'js/battle.js', 'js/roster.js', 'js/story.js', 'js/i18n.js', 'js/diag.js',
  'data/origins.json', 'data/skills.json', 'data/heroes.json', 'data/enemies.json', 'data/gear.json', 'data/prologue.json', 'data/battles.json', 'data/affinity.json', 'data/story.json', 'data/i18n/en.json',
  'assets/ui/icon-192.png', 'assets/ui/icon-512.png', 'assets/ui/skill-card-frame.png', 'assets/ui/skill-card-frame-phone.png',
  'assets/ui/skill-card-frame-desktop.png', 'assets/ui/dock-plate.png', 'assets/ui/hp-badge.png', 'assets/ui/turn-chip.png',
  'assets/stage/karnak-hall.jpg',
  'assets/skills/solar-rush.webp', 'assets/skills/aegis-ward.webp',
  'assets/skills/sunburst-cleave.webp', 'assets/skills/judgment-of-ra.webp',
  'assets/vfx/slash-arc.webp', 'assets/vfx/aegis-dome.webp'
];

/* Precaching is per-entry on purpose: addAll() rejects the whole install if a
   single URL 404s, which is how a dead worker can hide behind a clean page.
   scripts/build.mjs asserts every SHELL path exists in the built tree, so a
   stale path fails the build; here a single miss must not cost the whole cache. */
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => Promise.all(SHELL.map((url) => c.add(url).catch((err) => {
      console.warn('[sw] precache miss', url, err && err.message);
    }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isData = url.pathname.includes('/data/');
  if (isData) {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req)));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
    return res;
  })));
});

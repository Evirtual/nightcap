// Copied from arcade-kit by `npx arcade-kit sync`. Do not edit here: change it in arcade-kit, tag a release, bump the game.
// Offline cache. Every game on evirtual.github.io shares one web address, so each keeps its own caches,
// named after its folder, and never deletes another game's. BUILD is the commit id, stamped in on deploy,
// so each release starts a fresh cache; precache.json lists the files to keep offline.
const BUILD = 'dev';
const SCOPE = new URL(self.registration.scope).pathname;            // e.g. /velvet-river-6/
const PREFIX = 'arcade:' + SCOPE + ':';
const NAME = PREFIX + BUILD;
const FOLDER = SCOPE.split('/').filter(Boolean).pop() || '';
// cache names used before the kit, so the old copies are cleaned up too (only this game's)
const LEGACY = { 'nightcap-21': 'nightcap21-', 'velvet-river-6': 'velvetriver6-', 'chime-rush-40': 'chime-rush-' }[FOLDER];

self.addEventListener('install', e => {
  e.waitUntil(fetch('precache.json', { cache: 'no-store' }).then(r => r.json())
    .then(files => caches.open(NAME).then(c => c.addAll(files)))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => (k.startsWith(PREFIX) && k !== NAME) || (LEGACY && k.startsWith(LEGACY))).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // this game's files: network first so updates show at once, the cached copy when offline
  if (url.origin === location.origin && url.pathname.startsWith(SCOPE)) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(NAME).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.open(NAME).then(c => c.match(req, { ignoreSearch: true })
      .then(r => r || c.match(SCOPE + 'index.html')).then(r => r || c.match(SCOPE)))));
    return;
  }
  // Google Fonts: cache first
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(NAME).then(c => c.put(req, copy));
      return res;
    })));
  }
});

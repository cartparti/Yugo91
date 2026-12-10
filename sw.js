// Offline cache for the installed app. Bump VERSION when files change.
const VERSION = 'fl91-v20';
const FILES = ['./', 'index.html', 'img/menu.jpg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'js/vendor/three.min.js', 'js/util.js', 'js/data.js', 'js/kit.js', 'js/map.js', 'js/cover.js', 'js/people.js', 'js/insignia.js', 'js/units.js', 'js/game.js', 'js/air.js', 'js/weather.js', 'js/logistics.js', 'js/civilians.js', 'js/gfx.js', 'js/render3d.js', 'js/scene3d.js', 'js/gore.js', 'js/ragdoll.js', 'js/destruction.js', 'js/air3d.js', 'js/weather3d.js', 'js/field3d.js', 'js/viewmodel.js', 'js/drive.js', 'js/audio.js', 'js/pointman.js', 'js/postmortem.js', 'js/campaign.js', 'js/link.js', 'js/menu.js', 'js/ui.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && (new URL(e.request.url).origin === location.origin || e.request.url.includes('fonts.g'))) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => hit)));
});

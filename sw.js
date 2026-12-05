// Офлайн-режим: сначала сеть (чтобы обновления приходили сразу), при её отсутствии — кэш.
const CACHE = 'slovarik-v3';
const ASSETS = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/core.js', 'js/words.js', 'js/fx.js',
  'img/leo-bg.svg', 'img/leo-card.svg', 'img/leo-rich.svg', 'img/leo-gold.svg', 'img/leo-dark.svg',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

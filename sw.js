const CACHE = 'ltz-holo-v13';
const SHELL = [
  './', './index.html', './app.html', './app.css', './app.js',
  './viewer.js', './lenticular-viewer.js', './viewer-bridge.js', './manifest.webmanifest', './app.manifest.webmanifest', './icon.svg',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './fonts/instrument-sans-400.woff2', './fonts/dm-mono-400.woff2', './fonts/dm-mono-500.woff2',
  './cards/index.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method !== 'GET') return;

  // 应用代码：网络优先，保证发布后立刻生效
  const isCode = /\.(html|css|js|webmanifest)(\?|$)/.test(url.pathname + url.search)
    || url.pathname === '/' || url.pathname.endsWith('/index.html');
  if (isCode) {
    e.respondWith(fetch(e.request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res.clone()); });
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }
  // 卡片素材：缓存优先
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (cached) {
    if (cached) return cached;
    return fetch(e.request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res.clone()); });
      return res;
    });
  }));
});

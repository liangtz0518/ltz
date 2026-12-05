const CACHE = 'ltz-holo-v3';
const SHELL = [
  './', './index.html', './app.css', './app.js', './viewer.html',
  './viewer.js', './manifest.webmanifest', './icon.svg', './cards/index.json'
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

  // 卡片索引始终走网络优先，保证新卡及时出现
  if (url.pathname.endsWith('/cards/index.json')) {
    e.respondWith(fetch(e.request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res.clone()); });
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }

  // 应用代码（HTML/CSS/JS）：网络优先，保证每次发布立即生效
  var isAppCode = /\.(html|css|js|webmanifest)(\?|$)/.test(url.pathname + url.search)
    || url.pathname === '/' || url.pathname.endsWith('/index.html');
  if (isAppCode) {
    e.respondWith(fetch(e.request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res.clone()); });
      return res;
    }).catch(function () { return caches.match(e.request); }));
    return;
  }

  // 卡片素材（图片 / GLB）：缓存优先
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (cached) {
    if (cached) return cached;
    return fetch(e.request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res.clone()); });
      return res;
    });
  }));
});

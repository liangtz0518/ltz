const CACHE = 'ltz-holo-v14';
const SHELL = [
  './', './index.html', './app.html', './app.css', './app.js',
  './viewer-bridge.js', './manifest.webmanifest', './app.manifest.webmanifest', './icon.svg',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './fonts/instrument-sans-400.woff2', './fonts/dm-mono-400.woff2', './fonts/dm-mono-500.woff2',
  './cards/index.json',
  './cards/cat-lenticular/cover-sm.webp', './cards/cat-fortune/cover-sm.webp', './cards/koi-holo/cover-sm.webp'
];

// 冷启动只缓存小体积外壳，避免在国内慢链路上卡住安装
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function staleWhileRevalidate(request, cacheName) {
  const key = request.url.split('?')[0];
  return caches.match(key, { ignoreSearch: true }).then(function (cached) {
    const network = fetch(request).then(function (res) {
      if (res.ok) caches.open(cacheName).then(function (c) { c.put(key, res.clone()); });
      return res;
    }).catch(function () { return null; });
    if (cached) return cached;
    return network.then(function (res) { return res || caches.match(key); });
  });
}

self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.method !== 'GET') return;

  const isNav = e.request.mode === 'navigate';
  if (isNav) {
    // 页面：网络优先（10 秒超时），失败回退缓存；避免刚发布时一直看到旧版
    const key = e.request.url.split('?')[0];
    e.respondWith(Promise.race([
      fetch(e.request).then(function (res) {
        if (res.ok) caches.open(CACHE).then(function (c) { c.put(key, res.clone()); });
        return res;
      }).catch(function () { return null; }),
      new Promise(function (r) { setTimeout(function () { r(null); }, 10000); })
    ]).then(function (res) { return res || caches.match(key) || caches.match('./index.html'); }));
    return;
  }

  // 其余资源：缓存优先 + 后台静默更新。二次打开与离线都直接用本地副本。
  e.respondWith(staleWhileRevalidate(e.request, CACHE));
});

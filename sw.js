const CACHE = 'ltz-holo-v23';
const SHELL = [
  './', './index.html', './app.html', './app.css', './app.js',
  './viewer-bridge.js', './manifest.webmanifest', './app.manifest.webmanifest', './icon.svg',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './brand-icon.png',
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

// 网络优先，10 秒超时回退缓存
function networkFirst(request, key, timeout) {
  return Promise.race([
    fetch(request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(key, res.clone()); });
      return res;
    }).catch(function () { return null; }),
    new Promise(function (r) { setTimeout(function () { r(null); }, timeout || 10000); })
  ]).then(function (res) {
    return res || caches.match(key) || caches.match('./index.html');
  });
}

// 缓存优先 + 后台静默更新（仅用于体积大的静态素材）
function staleWhileRevalidate(request) {
  const key = request.url.split('?')[0];
  return caches.match(key, { ignoreSearch: true }).then(function (cached) {
    const network = fetch(request).then(function (res) {
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(key, res.clone()); });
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
  // 代码与配置必须网络优先：否则脚本版本错配会导致 window.HoloViewer.mount 找不到
  const isCode = isNav || /\.(html|css|js|webmanifest|json)(\?|$)/.test(url.pathname + url.search);
  if (isCode) {
    e.respondWith(networkFirst(e.request, e.request.url.split('?')[0], 10000));
    return;
  }

  // 素材（webp/glb/字体/图标）：缓存优先 + 后台更新，二次打开直接读本地
  e.respondWith(staleWhileRevalidate(e.request));
});

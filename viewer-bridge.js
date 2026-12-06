(function () {
  'use strict';
  // 渲染器按需加载：首屏不再下载两个 1.4MB 的 Three.js 包。
  // viewer.js 会覆盖 window.HoloViewer，每次加载后把桥接实例恢复回去。
  var V = '?v=24';
  var api = {};
  var loaded = { foil: null, lenti: null };
  var active = null;
  var gyroGrant = false;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('渲染引擎下载超时，请检查网络后重试'));
      }, 25000);
      s.src = src;
      s.onload = function () {
        if (done) return;
        done = true; clearTimeout(timer);
        window.HoloViewer = api; resolve();
      };
      s.onerror = function () {
        if (done) return;
        done = true; clearTimeout(timer);
        reject(new Error('渲染引擎下载失败，请检查网络后重试'));
      };
      document.head.appendChild(s);
    });
  }

  function ensure(kind) {
    if (loaded[kind]) return loaded[kind];
    var src = kind === 'lenti' ? './lenticular-viewer.js' + V : './viewer.js' + V;
    loaded[kind] = loadScript(src).catch(function (e) {
      loaded[kind] = null;
      throw e;
    });
    return loaded[kind];
  }

  function impl(kind) {
    // 兼容：旧版渲染器把导出挂在 window.HoloViewer 上
    var v = window.HoloViewer;
    if (v && v.mount && v !== api) return v;
    return kind === 'lenti' ? window.HoloLentiViewer : window.HoloFoilViewer;
  }
  function cur() { return active || impl('foil') || impl('lenti'); }

  function callOnAll(method, args) {
    var out;
    ['foil', 'lenti'].forEach(function (k) {
      if (!loaded[k]) return;
      var i = impl(k);
      if (i && typeof i[method] === 'function') {
        var r = i[method].apply(i, args);
        if (i === active) out = r;
      }
    });
    return out;
  }

  ['unmount', 'setAuto', 'toggleAuto', 'flip', 'reset', 'setParam', 'getParam', 'getState', 'resize', 'capture'].forEach(function (key) {
    api[key] = function () {
      var a = cur();
      var fn = a && a[key];
      return fn ? fn.apply(a, arguments) : undefined;
    };
  });

  api.ensure = function (cfg) { return ensure(cfg && cfg.mode === 'lenticular' ? 'lenti' : 'foil'); };
  api.mount = function (stageEl, cfg, base, callbacks) {
    var kind = cfg && cfg.mode === 'lenticular' ? 'lenti' : 'foil';
    var cb = callbacks || {};
    function mark(name) { if (cb.onStage) { try { cb.onStage(name); } catch (e) {} } }
    mark('正在加载渲染引擎…');
    return ensure(kind).then(function () {
      active = impl(kind);
      if (!active) throw new Error('渲染组件不可用');
      mark('正在加载卡牌图像…');
      return active.mount(stageEl, cfg, base, cb).then(function (r) {
        if (gyroGrant && active.setGyro) active.setGyro(true);
        return r;
      });
    });
  };
  api.setGyro = function (on) { gyroGrant = !!on; return callOnAll('setGyro', [on]); };
  api.requestGyro = function () {
    // 在用户手势内完成权限请求，授权状态先记下来，渲染器加载完再真正启用
    var tasks = [];
    ['foil', 'lenti'].forEach(function (k) {
      if (!loaded[k]) return;
      var i = impl(k);
      if (i && i.requestGyro) tasks.push(Promise.resolve(i.requestGyro()));
    });
    if (!tasks.length && typeof window.DeviceOrientationEvent !== 'undefined'
        && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
      return Promise.resolve(window.DeviceOrientationEvent.requestPermission())
        .then(function (r) { gyroGrant = r === 'granted'; return gyroGrant; })
        .catch(function () { return false; });
    }
    if (!tasks.length) { gyroGrant = true; return Promise.resolve(true); }
    return Promise.all(tasks).then(function (r) {
      gyroGrant = r.some(Boolean);
      return gyroGrant;
    }).catch(function () { return false; });
  };
  api.applyTheme = function () { callOnAll('applyTheme', []); };
  api.getActiveMode = function () { return active === impl('lenti') ? 'lenticular' : 'holographic'; };

  window.HoloViewer = api;
})();

(function () {
  'use strict';
  // 两个渲染模块共用 app.js 的交互与 UI；按卡片配置在 mount 时选择实现。
  var foil = window.HoloFoilViewer || window.HoloViewer;
  var lenti = window.HoloLentiViewer;
  var active = foil || lenti;

  function pick(cfg) { return cfg && cfg.mode === 'lenticular' ? lenti : foil; }
  function both(method) {
    return function () {
      var result;
      [foil, lenti].forEach(function (impl) {
        if (!impl || !impl[method]) return;
        var r = impl[method].apply(impl, arguments);
        if (impl === active) result = r;
      });
      return result;
    };
  }

  var api = {};
  ['unmount', 'setAuto', 'toggleAuto', 'flip', 'reset', 'setParam', 'getParam', 'getState', 'resize', 'capture'].forEach(function (key) {
    api[key] = function () {
      var fn = active && active[key];
      return fn ? fn.apply(active, arguments) : undefined;
    };
  });
  api.mount = function (stage, cfg, base, callbacks) {
    active = pick(cfg) || foil;
    return active.mount(stage, cfg, base, callbacks);
  };
  api.setGyro = both('setGyro');
  api.requestGyro = function () {
    var tasks = [];
    [foil, lenti].forEach(function (impl) { if (impl && impl.requestGyro) tasks.push(Promise.resolve(impl.requestGyro())); });
    if (!tasks.length) return Promise.resolve(false);
    return Promise.all(tasks).then(function (res) { return res.some(Boolean); });
  };
  api.applyTheme = both('applyTheme');
  api.getActiveMode = function () { return active === lenti ? 'lenticular' : 'holographic'; };

  window.HoloViewer = api;
})();

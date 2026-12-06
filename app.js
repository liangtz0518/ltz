(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var INDEX_URL = './cards/index.json';

  var library = $('libraryView'), viewer = $('viewerView');
  var grid = $('cardGrid'), empty = $('empty'), noResult = $('noResult');
  var resultMeta = $('resultMeta'), updated = $('updatedAt');
  var searchInput = $('searchInput'), searchClear = $('searchClear'), seriesBar = $('seriesBar');
  var toast = $('toast'), stage = $('stage'), loading = $('loading');
  var allCards = [], activeSeries = '全部', query = '', current = null, viewerReady = false, isLenti = false;

  /* ---------------- Toast ---------------- */
  function showToast(msg, ms) {
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () { toast.classList.remove('show'); }, ms || 2400);
  }

  /* ---------------- 主题 ---------------- */
  var MODES = ['dark', 'light', 'system'], LABEL = { dark: '夜间模式', light: '白天模式', system: '跟随系统' };
  var META = { dark: '#0a0b0e', light: '#f3f1ea' };
  function mode() { return document.documentElement.dataset.themeMode || 'dark'; }
  function isDark(m) { return m === 'dark' || (m === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); }
  function applyTheme(m, silent) {
    var d = isDark(m);
    document.documentElement.dataset.theme = d ? 'dark' : 'light';
    document.documentElement.dataset.themeMode = m;
    $('metaTheme').setAttribute('content', META[d ? 'dark' : 'light']);
    try { localStorage.setItem('ltz-theme', m); } catch (e) {}
    if (window.HoloViewer) window.HoloViewer.applyTheme();
    if (!silent) showToast('已切换：' + LABEL[m]);
  }
  $('themeBtn').addEventListener('click', function () {
    applyTheme(MODES[(MODES.indexOf(mode()) + 1) % MODES.length]);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (mode() === 'system') applyTheme('system', true);
  });

  /* ---------------- 安装到桌面 ---------------- */
  var deferred = null;
  var installBtn = $('installBtn'), installLabel = $('installLabel'), installSheet = $('installSheet');
  var installEventSeen = !!window.__ltzInstallPrompt;
  var appInstalledSeen = false, lastChoice = '未触发';
  var standalone = matchMedia('(display-mode: standalone)').matches
    || matchMedia('(display-mode: fullscreen)').matches
    || navigator.standalone === true;

  function isMiBrowser() { return /MiuiBrowser|MiBrowser|MIUI\s*Browser|XiaoMi/i.test(navigator.userAgent); }
  function markInstalled() {
    installLabel.textContent = '已安装';
    installBtn.disabled = true;
    installBtn.style.opacity = '.6';
  }
  function renderDebug() {
    var el = $('installDebug');
    if (!el) return;
    var swState = !('serviceWorker' in navigator) ? '不支持'
      : (navigator.serviceWorker.controller ? '已控制' : '未控制');
    el.textContent = [
      '安装事件：' + ((window.__ltzInstallPrompt || deferred) ? '已收到' : (installEventSeen ? '已用过' : '未收到')),
      '安装完成事件：' + (appInstalledSeen ? '已收到' : '未收到'),
      '用户选择：' + lastChoice,
      '显示模式：' + (matchMedia('(display-mode: standalone)').matches ? 'standalone'
        : matchMedia('(display-mode: fullscreen)').matches ? 'fullscreen' : 'browser'),
      'navigator.standalone：' + (navigator.standalone === true),
      'Service Worker：' + swState,
      '当前网址：' + location.href,
      'UA：' + navigator.userAgent
    ].join('\n');
  }
  function openInstallSheet() {
    $('miSteps').hidden = !isMiBrowser();
    $('genericSteps').hidden = isMiBrowser();
    installSheet.hidden = false;
    renderDebug();
    requestAnimationFrame(function () { installSheet.classList.add('show'); });
  }
  function closeInstallSheet() {
    installSheet.classList.remove('show');
    setTimeout(function () { installSheet.hidden = true; }, 240);
  }
  function tryInstall() {
    var p = window.__ltzInstallPrompt || deferred;
    if (!p) { openInstallSheet(); return; }
    window.__ltzInstallPrompt = null; deferred = null;
    var choice = null;
    // 用户明确点了按钮才拦截并调用，不影响的原生提示照常出现
    try { if (p.preventDefault) p.preventDefault(); choice = p.prompt(); } catch (e) { openInstallSheet(); return; }
    Promise.resolve(choice).then(function () { return p.userChoice; }).then(function (r) {
      lastChoice = (r && r.outcome) ? r.outcome : '未知';
      if (lastChoice === 'accepted') {
        // 用户点了安装 ≠ 系统真的装好；只有 appinstalled 才算完成
        closeInstallSheet();
        showToast('已提交安装，请查看桌面或应用列表', 4200);
      } else {
        showToast('已取消，随时可以再点安装', 3200);
      }
      renderDebug();
    }).catch(function () { openInstallSheet(); });
  }

  if (standalone) {
    markInstalled();
  } else {
    // 只记录事件用于兜底，不 preventDefault，保留浏览器原生安装流程
    window.addEventListener('beforeinstallprompt', function (e) {
      deferred = e; installEventSeen = true; renderDebug();
    });
    installBtn.addEventListener('click', tryInstall);
    $('installClose').addEventListener('click', closeInstallSheet);
    installSheet.addEventListener('click', function (e) { if (e.target === installSheet) closeInstallSheet(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !installSheet.hidden) closeInstallSheet();
    });
    $('installRetry').addEventListener('click', function () {
      if (window.__ltzInstallPrompt || deferred) { closeInstallSheet(); tryInstall(); }
      else showToast('还是没有收到安装提示，请按下面的步骤手动添加', 3800);
    });
    $('installCopy').addEventListener('click', function () {
      var url = location.origin + location.pathname;
      function done() { showToast('网址已复制，可粘贴到浏览器打开'); }
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { showToast(url, 5000); }
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback);
      else fallback();
    });
    // 直接打开安装帮助：/ ?install=help
    if (/[?&]install=help/.test(location.search)) openInstallSheet();
  }
  window.addEventListener('appinstalled', function () {
    appInstalledSeen = true; lastChoice = 'installed';
    markInstalled(); renderDebug();
  });
  renderDebug();

  /* ---------------- 搜索 / 筛选 ---------------- */
  function textOf(c) { return [c.title, c.subtitle, c.collection, c.edition, (c.tags || []).join(' ')].filter(Boolean).join(' ').toLowerCase(); }
  function matches() {
    var q = query.trim().toLowerCase();
    return allCards.filter(function (c) {
      if (activeSeries !== '全部' && (c.collection || '未分组') !== activeSeries) return false;
      return !q || textOf(c).indexOf(q) !== -1;
    });
  }
  function renderChips() {
    var names = ['全部'];
    allCards.forEach(function (c) { var n = c.collection || '未分组'; if (names.indexOf(n) === -1) names.push(n); });
    seriesBar.innerHTML = '';
    if (names.length < 3) { seriesBar.hidden = true; return; }
    seriesBar.hidden = false;
    names.forEach(function (name) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(name === activeSeries)); b.textContent = name;
      b.addEventListener('click', function () { activeSeries = name; renderChips(); renderGrid(); });
      seriesBar.appendChild(b);
    });
  }
  function skeleton() {
    grid.innerHTML = '';
    for (var i = 0; i < 4; i++) { var d = document.createElement('div'); d.className = 'skel-tile'; grid.appendChild(d); }
  }
  function renderGrid() {
    var cards = matches();
    grid.innerHTML = '';
    var filtering = query.trim() || activeSeries !== '全部';
    resultMeta.textContent = filtering ? '匹配 ' + cards.length + ' / ' + allCards.length + ' 张' : '馆藏 ' + String(allCards.length).padStart(2, '0') + ' 件 · 按更新排列';
    empty.hidden = allCards.length !== 0;
    noResult.hidden = !(allCards.length > 0 && cards.length === 0);
    cards.forEach(function (c, i) {
      var tile = document.createElement('button');
      tile.type = 'button'; tile.className = 'card-tile';
      tile.style.setProperty('--i', Math.min(i, 8));
      tile.setAttribute('aria-label', '查看 ' + (c.title || c.id));
      var cover = document.createElement('div'); cover.className = 'card-cover';
      var img = document.createElement('img');
      img.alt = c.title || c.id; img.decoding = 'async';
      if (i > 3) img.loading = 'lazy';
      img.addEventListener('load', function () { img.classList.add('loaded'); });
      var base = './cards/' + encodeURIComponent(c.id) + '/';
      var thumb = (c.coverThumb || c.cover || './cover.webp').replace(/^\.\//, '');
      var full = (c.cover || c.coverThumb || './cover.webp').replace(/^\.\//, '');
      img.addEventListener('error', function () {
        if (full !== thumb && img.getAttribute('src') !== base + full) img.src = base + full;
        else { img.classList.add('loaded'); cover.classList.add('cover-fallback'); }
      });
      img.src = base + thumb;
      cover.appendChild(img);
      var badge = document.createElement('span'); badge.className = 'card-badge';
      badge.textContent = '№ ' + String(i + 1).padStart(3, '0'); cover.appendChild(badge);
      tile.appendChild(cover);

      // 铭牌在封面之外，标题完整不截断
      var label = document.createElement('div'); label.className = 'card-label';
      var h = document.createElement('h2'); h.textContent = c.title || c.id;
      var no = document.createElement('span'); no.className = 'card-no'; no.textContent = c.edition || 'COLLECTIBLE';
      var p = document.createElement('p'); p.textContent = c.collection ? c.collection + ' · ' + (c.subtitle || '') : (c.subtitle || 'HOLOGRAPHIC');
      label.appendChild(h); label.appendChild(no); label.appendChild(p);
      tile.appendChild(label);
      tile.addEventListener('click', function () { openCard(c); });
      grid.appendChild(tile);
    });
  }
  var searchTimer;
  searchInput.addEventListener('input', function () {
    searchClear.hidden = !searchInput.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { query = searchInput.value; renderGrid(); }, 130);
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && searchInput.value) clearSearch();
  });
  searchClear.addEventListener('click', clearSearch);
  function clearSearch() { searchInput.value = ''; searchClear.hidden = true; query = ''; renderGrid(); searchInput.focus(); }
  $('resetFilter').addEventListener('click', function () {
    searchInput.value = ''; searchClear.hidden = true; query = ''; activeSeries = '全部'; renderChips(); renderGrid();
  });
  $('refreshBtn').addEventListener('click', function () {
    var b = $('refreshBtn'); b.style.transform = 'rotate(180deg)';
    setTimeout(function () { b.style.transform = ''; }, 300);
    load(true).then(function () { showToast('已刷新'); });
  });

  /* ---------------- 打开 / 关闭卡片（同页切换） ---------------- */
  // 网络较慢时给出明确超时，而不是无限转圈
  function fetchJSON(url, ms) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 15000);
    var opts = { cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw Error('读取失败 (' + r.status + ')');
      return r.json();
    }, function (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') throw Error('网络超时，请重试');
      throw Error('网络连接失败，请检查网络');
    });
  }
  // 给 mount 整体加超时：渲染器脚本/纹理/GLB 任一请求挂起都不会无限转圈
  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true; reject(new Error(message));
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (settled) return; settled = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (settled) return; settled = true; clearTimeout(timer); reject(e);
      });
    });
  }
  function setLoading(text) {
    loading.querySelector('span').innerHTML = '<span class="spin"></span>' + text;
  }
  // 网络太差时显示静态封面，至少能看到卡片，而不是纯黑转圈
  function showStaticFallback(card) {
    var cover = (card.coverThumb || card.cover || './cover.webp').replace(/^\.\//, '');
    var src = './cards/' + encodeURIComponent(card.id) + '/' + cover;
    var box = document.createElement('div');
    box.className = 'static-fallback';
    var img = document.createElement('img');
    img.src = src; img.alt = card.title || card.id;
    box.appendChild(img);
    var hint = document.createElement('p');
    hint.textContent = '网络较慢，暂时显示静态封面 · 可点下方重试';
    box.appendChild(hint);
    stage.appendChild(box);
  }
  function editionLabel(back) {
    var prefix = current && current.edition ? current.edition + ' · ' : '';
    if (isLenti) return prefix + (back ? '形态 B' : '形态 A');
    return prefix + (back ? '背面' : '正面');
  }
  function openCard(card) {
    current = card; viewerReady = false; fsMode = false; isLenti = false;
    $('vFullscreen').setAttribute('aria-pressed', 'false');
    $('vParamsBtn').hidden = false;
    $('vFlip').setAttribute('aria-label', '翻面');
    $('vFlip').title = '翻面';
    // 陀螺仪必须在用户手势内同步申请权限（iOS 要求），因此放在 fetch 之前
    var gyroPromise = null;
    try { if (window.HoloViewer) gyroPromise = window.HoloViewer.requestGyro(); } catch (e) {}
    $('vSubtitle').textContent = card.subtitle || 'COLLECTIBLE';
    $('vTitle').textContent = card.title || card.id;
    $('vEdition').textContent = (card.edition ? card.edition + ' · ' : '') + '正面';
    $('vGyro').setAttribute('aria-pressed', 'false');
    $('vParams').hidden = true;
    $('vParamsBtn').setAttribute('aria-expanded', 'false');
    $('vParamsBtn').hidden = false;
    loading.hidden = false; setLoading('正在加载卡牌…');
    var oldFallback = stage.querySelector('.static-fallback');
    if (oldFallback) oldFallback.parentNode.removeChild(oldFallback);
    var retryBtn = loading.querySelector('.retry-btn');
    if (retryBtn) retryBtn.parentNode.removeChild(retryBtn);
    library.hidden = true; viewer.hidden = false;
    document.title = (card.title || '闪卡') + ' · LTZ 闪卡库';
    var base = './cards/' + encodeURIComponent(card.id) + '/';
    fetchJSON(base + 'config.json', 15000)
      .then(function (cfg) {
        isLenti = cfg.mode === 'lenticular';
        $('vParamsBtn').hidden = isLenti;
        $('vFlip').setAttribute('aria-label', isLenti ? '切换形态' : '翻面');
        $('vFlip').title = isLenti ? '切换形态' : '翻面';
        $('vEdition').textContent = editionLabel(false);
        var mountPromise = window.HoloViewer.mount(stage, cfg, base, {
          onInteraction: function () { if (!fsMode) touchUI(); },
          onStage: function (text) { setLoading(text); }
        });
        return withTimeout(mountPromise, 45000, '图像加载超时，请检查网络或稍后重试');
      })
      .then(function () {
        viewerReady = true; loading.hidden = true;
        try {
          var wantState = new URLSearchParams(location.search).get('state');
          if (isLenti && wantState === 'b') {
            var b = window.HoloViewer.flip();
            $('vEdition').textContent = editionLabel(b);
          }
        } catch (e) {}
        syncControlsFromParams();
        viewer.classList.remove('ui-hidden', 'ui-quiet');
        // 默认沉浸：标题 3 秒后隐去；控件坞常驻
        touchUI();
        if (gyroPromise) {
          gyroPromise.then(function (ok) {
            $('vGyro').setAttribute('aria-pressed', String(!!ok));
            if (ok) showToast('陀螺仪已开启 · 倾斜手机转动卡片');
          }).catch(function () {});
        } else $('vGyro').setAttribute('aria-pressed', 'false');
      })
      .catch(function (e) {
        setLoading('加载失败：' + e.message);
        // 有配置说明网络通，可能只是大素材慢 → 展示静态封面兜底
        try { if (!stage.querySelector('.static-fallback')) showStaticFallback(card); } catch (err) {}
        if (!loading.querySelector('.retry-btn')) {
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'retry-btn'; btn.textContent = '重新加载';
          btn.addEventListener('click', function () { openCard(card); });
          loading.appendChild(btn);
        }
        showToast('卡牌加载失败：' + e.message);
      });
  }
  function closeCard() {
    if (viewer.hidden) return;
    if (viewerReady && window.HoloViewer) window.HoloViewer.unmount();
    viewerReady = false; current = null;
    viewer.hidden = true; library.hidden = false;
    viewer.classList.remove('ui-hidden', 'ui-quiet');
    document.title = 'LTZ 闪卡库';
    $('metaTheme').setAttribute('content', META[isDark(mode()) ? 'dark' : 'light']);
  }
  $('vBack').addEventListener('click', closeCard);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !viewer.hidden) closeCard(); });

  /* ---------------- 查看器控件（全部直接绑定） ---------------- */
  $('vFlip').addEventListener('click', function () {
    if (!viewerReady) return;
    var back = window.HoloViewer.flip();
    $('vEdition').textContent = editionLabel(back);
    touchUI();
  });
  $('vAuto').addEventListener('click', function () {
    if (!viewerReady) return;
    var on = window.HoloViewer.toggleAuto();
    $('vAuto').setAttribute('aria-pressed', String(on)); touchUI();
  });
  $('vGyro').addEventListener('click', function () {
    if (!viewerReady) return;
    var btn = $('vGyro');
    if (window.HoloViewer.getState().gyroOn) {
      window.HoloViewer.setGyro(false); btn.setAttribute('aria-pressed', 'false');
      showToast('陀螺仪已关闭'); return;
    }
    window.HoloViewer.requestGyro().then(function (ok) {
      btn.setAttribute('aria-pressed', String(ok));
      showToast(ok ? '陀螺仪已开启 · 倾斜手机转动卡片' : '无法启用陀螺仪，请检查浏览器权限');
    });
    touchUI();
  });
  $('vSave').addEventListener('click', function () {
    if (!viewerReady) return;
    var url = window.HoloViewer.capture();
    if (!url) { showToast('保存失败'); return; }
    var a = document.createElement('a');
    a.download = (current.title || 'card') + '-' + (isLenti ? 'lenticular' : 'holographic') + '.png'; a.href = url; a.click();
    showToast('已保存图片');
  });
  /* ---------------- 沉浸模式（纯 CSS，不调用浏览器 Fullscreen API） ----------------
     移动端浏览器 Fullscreen API 会让 WebGL 渲染缓冲重建，导致画面卡死甚至需要重开。
     PWA 安装态本身已是 display:fullscreen；这里只做应用层 UI 隐藏，稳定且可控。 */
  var fsMode = false; // 是否处于纯净沉浸态（默认隐藏全部 UI，轻触浮现）
  function setImmersive(on, quiet) {
    fsMode = !!on;
    $('vFullscreen').setAttribute('aria-pressed', String(fsMode));
    // 沉浸态把系统状态栏染成与画面一致的纯黑，减少割裂
    $('metaTheme').setAttribute('content', fsMode ? '#000000' : META[isDark(mode()) ? 'dark' : 'light']);
    if (viewer.hidden) return;
    if (fsMode) {
      viewer.classList.add('ui-hidden');
      viewer.classList.remove('ui-quiet');
      if (!quiet) showToast('轻触屏幕显示操作 · 横屏自动转正', 2600);
    } else {
      viewer.classList.remove('ui-hidden', 'ui-quiet');
      touchUI();
    }
  }
  $('vFullscreen').addEventListener('click', function () { setImmersive(!fsMode); });
  window.addEventListener('orientationchange', function () {
    // 横竖屏切换后按新 aspect 重新双向适配（卡片始终完整显示）
    setTimeout(function () { if (viewerReady && window.HoloViewer.resize) window.HoloViewer.resize(); }, 260);
  });

  /* 参数面板：默认完全隐藏，点底部坞最右按钮展开 */
  $('vParamsBtn').addEventListener('click', function () {
    var p = $('vParams');
    p.hidden = !p.hidden;
    $('vParamsBtn').setAttribute('aria-expanded', String(!p.hidden));
    if (!p.hidden) { viewer.classList.remove('ui-hidden'); touchUI(); }
  });
  $('vParamsClose').addEventListener('click', function () {
    $('vParams').hidden = true;
    $('vParamsBtn').setAttribute('aria-expanded', 'false');
    if (fsMode) viewer.classList.add('ui-hidden');
  });
  var ranges = [
    ['foil', 'foilOut', 'uFoil', function (v) { return Math.round(v * 100) + '%'; }],
    ['scale', 'scaleOut', 'uScale', function (v) { return Number(v).toFixed(2); }],
    ['depth', 'depthOut', 'uDepth', function (v) { return Number(v).toFixed(2); }],
    ['bgDepth', 'bgDepthOut', 'uBgDepth', function (v) { return Number(v).toFixed(2); }]
  ];
  function paintRange(input) {
    var min = Number(input.min), max = Number(input.max), v = Number(input.value);
    input.style.setProperty('--fill', ((v - min) / (max - min) * 100) + '%');
  }
  ranges.forEach(function (r) {
    var input = $(r[0]);
    input.addEventListener('input', function () {
      paintRange(input);
      $(r[1]).textContent = r[3](input.value);
      if (viewerReady) window.HoloViewer.setParam(r[2], input.value);
    });
  });
  function syncControlsFromParams() {
    if (isLenti) return;
    ranges.forEach(function (r) {
      var v = window.HoloViewer.getParam(r[2]);
      if (v == null) return;
      $(r[0]).value = v; paintRange($(r[0])); $(r[1]).textContent = r[3](v);
    });
  }
  $('vReset').addEventListener('click', function () {
    if (!viewerReady) return;
    window.HoloViewer.reset();
    $('vEdition').textContent = editionLabel(false);
    $('vAuto').setAttribute('aria-pressed', 'false');
    $('vGyro').setAttribute('aria-pressed', String(window.HoloViewer.getState().gyroOn));
    syncControlsFromParams(); showToast('已重置');
  });

  /* 界面隐现：非全屏只隐顶部信息；全屏隐藏全部 UI，轻触切换 */
  var hideTimer;
  function touchUI(force) {
    if (viewer.hidden || fsMode) return;
    viewer.classList.remove('ui-quiet');
    clearTimeout(hideTimer);
    if (force) return;
    hideTimer = setTimeout(function () {
      if (!$('vParams').hidden || fsMode) return;
      viewer.classList.add('ui-quiet');
    }, 3000);
  }
  var tapDown = null, tapTimer = null, lastTap = { t: 0, x: 0, y: 0 };
  stage.addEventListener('pointerdown', function (e) {
    tapDown = { x: e.clientX, y: e.clientY };
    if (!fsMode) touchUI();
  });
  stage.addEventListener('pointerup', function (e) {
    if (!tapDown) return;
    var moved = Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y);
    tapDown = null;
    if (moved > 10) { lastTap = { t: 0, x: 0, y: 0 }; return; }
    var now = Date.now();
    // 双击翻面：由应用层统一判定，避免与渲染层重复触发
    if (lastTap.t && now - lastTap.t < 340 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 36) {
      lastTap = { t: 0, x: 0, y: 0 };
      if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
      if (viewerReady) {
        var back = window.HoloViewer.flip();
        $('vEdition').textContent = editionLabel(back);
        touchUI();
      }
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; return; }
    tapTimer = setTimeout(function () {
      tapTimer = null;
      if (fsMode) viewer.classList.toggle('ui-hidden');
      else touchUI();
    }, 340);
  });

  /* ---------------- 数据加载 ---------------- */
  function load(force) {
    skeleton(); resultMeta.textContent = '正在读取卡册…';
    return fetchJSON(INDEX_URL, 12000)
      .then(function (data) {
        allCards = data.cards || [];
        updated.textContent = data.updated ? '更新于 ' + data.updated : '';
        var series = {};
        allCards.forEach(function (c) { series[c.collection || '未分组'] = 1; });
        $('factCount').textContent = String(allCards.length).padStart(2, '0');
        $('factSeries').textContent = String(Object.keys(series).length).padStart(2, '0');
        renderChips(); renderGrid();
      })
      .catch(function (e) {
        grid.innerHTML = ''; resultMeta.textContent = '加载失败：' + e.message;
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'retry-btn'; btn.textContent = '重新加载';
        btn.addEventListener('click', function () { load(true); });
        grid.appendChild(btn);
        showToast('无法读取卡牌索引：' + e.message);
      });
  }
  // 后台预取：首页显示后，把渲染器与各卡素材提前搬进缓存。
  // 慢网络/不开代理时，点开卡片大多是直接读本地副本，无需现场下载。
  function prefetchAll() {
    if (window.__ltzPrefetched) return;
    window.__ltzPrefetched = true;
    var jobs = ['./viewer.js?v=17', './lenticular-viewer.js?v=17'];
    allCards.forEach(function (c) {
      jobs.push('./cards/' + encodeURIComponent(c.id) + '/config.json');
    });
    var i = 0;
    function pump() {
      if (i >= jobs.length) return;
      fetch(jobs[i++], { cache: 'force-cache' }).catch(function () {});
      setTimeout(pump, 250);
    }
    setTimeout(pump, 1800);
  }
  load(false).then(function () {
    // 支持直接分享某张卡：?card=cat-lenticular
    try {
      var id = new URLSearchParams(location.search).get('card');
      if (id) {
        var target = allCards.filter(function (c) { return c.id === id; })[0];
        if (target) openCard(target);
      }
    } catch (e) {}
    // 空闲时才预取，避免和首页首屏抢带宽
    if (window.requestIdleCallback) requestIdleCallback(prefetchAll, { timeout: 4000 });
    else setTimeout(prefetchAll, 2500);
  });

  /* ---------------- SW：注册（不强制重载，避免打断安装流程） ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();

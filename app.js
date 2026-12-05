(function () {
  'use strict';

  var INDEX_URL = './cards/index.json';
  var $ = function (id) { return document.getElementById(id); };

  var grid = $('cardGrid');
  var empty = $('empty');
  var noResult = $('noResult');
  var resultMeta = $('resultMeta');
  var updated = $('updatedAt');
  var detail = $('detailView');
  var frame = $('viewerFrame');
  var toast = $('toast');
  var searchInput = $('searchInput');
  var searchClear = $('searchClear');
  var seriesBar = $('seriesBar');
  var themeBtn = $('themeBtn');
  var installBtn = $('installBtn');
  var metaTheme = $('metaTheme');

  var allCards = [];
  var activeSeries = '全部';
  var query = '';

  /* ---------------- Toast ---------------- */
  function showToast(message, ms) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () { toast.classList.remove('show'); }, ms || 2400);
  }

  /* ---------------- 主题：夜间 / 白天 / 跟随系统 ---------------- */
  var THEME_COLORS = { dark: '#0a0b0e', light: '#f3f1ea' };
  var MODES = ['dark', 'light', 'system'];
  var MODE_LABEL = { dark: '夜间模式', light: '白天模式', system: '跟随系统' };

  function currentMode() {
    return document.documentElement.dataset.themeMode || 'dark';
  }
  function resolveDark(mode) {
    return mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme(mode, silent) {
    var dark = resolveDark(mode);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.themeMode = mode;
    metaTheme.setAttribute('content', THEME_COLORS[dark ? 'dark' : 'light']);
    try { localStorage.setItem('ltz-theme', mode); } catch (e) {}
    if (!silent) showToast('已切换：' + MODE_LABEL[mode]);
  }
  themeBtn.addEventListener('click', function () {
    var next = MODES[(MODES.indexOf(currentMode()) + 1) % MODES.length];
    applyTheme(next);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (currentMode() === 'system') applyTheme('system', true);
  });

  /* ---------------- 安装到桌面 ---------------- */
  var deferredPrompt = null;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  if (!isStandalone) {
    if (isIOS) {
      // iOS 无 beforeinstallprompt，引导用户使用分享菜单
      installBtn.hidden = false;
      installBtn.addEventListener('click', function () {
        showToast('点 Safari 底部分享按钮 →「添加到主屏幕」', 4200);
      });
    } else {
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.hidden = false;
      });
      installBtn.addEventListener('click', function () {
        if (!deferredPrompt) {
          showToast('浏览器菜单 →「安装应用」或「添加到主屏幕」', 4200);
          return;
        }
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function (choice) {
          if (choice.outcome === 'accepted') {
            showToast('已安装到桌面');
            installBtn.hidden = true;
          }
          deferredPrompt = null;
        });
      });
    }
  }
  window.addEventListener('appinstalled', function () {
    installBtn.hidden = true;
    showToast('已安装到桌面');
  });

  /* ---------------- 搜索 + 系列筛选 ---------------- */
  function cardText(card) {
    return [card.title, card.subtitle, card.collection, card.edition, (card.tags || []).join(' ')]
      .filter(Boolean).join(' ').toLowerCase();
  }
  function visibleCards() {
    var q = query.trim().toLowerCase();
    return allCards.filter(function (card) {
      if (activeSeries !== '全部' && (card.collection || '未分组') !== activeSeries) return false;
      if (q && cardText(card).indexOf(q) === -1) return false;
      return true;
    });
  }
  function renderSeriesBar() {
    var series = ['全部'];
    allCards.forEach(function (c) {
      var s = c.collection || '未分组';
      if (series.indexOf(s) === -1) series.push(s);
    });
    seriesBar.innerHTML = '';
    if (series.length <= 2) { seriesBar.style.display = 'none'; return; }
    seriesBar.style.display = '';
    series.forEach(function (name) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', String(name === activeSeries));
      chip.textContent = name;
      chip.addEventListener('click', function () {
        if (activeSeries === name) return;
        activeSeries = name;
        renderSeriesBar();
        renderGrid();
      });
      seriesBar.appendChild(chip);
    });
  }

  function applyFilter() {
    renderGrid();
  }

  var searchTimer = null;
  searchInput.addEventListener('input', function () {
    searchClear.hidden = !searchInput.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      query = searchInput.value;
      applyFilter();
    }, 140);
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && searchInput.value) {
      searchInput.value = '';
      searchClear.hidden = true;
      query = '';
      applyFilter();
    }
  });
  searchClear.addEventListener('click', function () {
    searchInput.value = '';
    searchClear.hidden = true;
    query = '';
    applyFilter();
    searchInput.focus();
  });
  $('resetFilter').addEventListener('click', function () {
    searchInput.value = '';
    searchClear.hidden = true;
    query = '';
    activeSeries = '全部';
    renderSeriesBar();
    renderGrid();
  });

  /* ---------------- 渲染 ---------------- */
  function renderSkeleton() {
    grid.innerHTML = '';
    for (var i = 0; i < 4; i++) {
      var s = document.createElement('div');
      s.className = 'skel-tile';
      s.setAttribute('aria-hidden', 'true');
      grid.appendChild(s);
    }
  }

  function renderGrid() {
    var cards = visibleCards();
    grid.innerHTML = '';
    empty.hidden = allCards.length > 0;
    noResult.hidden = !(allCards.length > 0 && cards.length === 0);

    var filtering = query.trim() || activeSeries !== '全部';
    resultMeta.textContent = filtering
      ? '匹配 ' + cards.length + ' / ' + allCards.length + ' 张'
      : '共 ' + allCards.length + ' 张藏品';

    cards.forEach(function (card, i) {
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'card-tile';
      tile.style.setProperty('--i', Math.min(i, 8));
      tile.setAttribute('aria-label', '查看 ' + (card.title || card.id));

      var cover = document.createElement('div');
      cover.className = 'card-cover';
      var img = document.createElement('img');
      img.alt = card.title || card.id;
      if (i > 3) img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('load', function () { img.classList.add('loaded'); });
      img.src = './cards/' + encodeURIComponent(card.id) + '/' + card.cover.replace(/^\.\//, '');
      cover.appendChild(img);

      var badge = document.createElement('span');
      badge.className = 'card-badge';
      badge.textContent = card.edition || 'COLLECTIBLE';
      cover.appendChild(badge);

      var info = document.createElement('div');
      info.className = 'card-info';
      var h = document.createElement('h2');
      h.textContent = card.title || card.id;
      var p = document.createElement('p');
      p.textContent = card.collection ? card.collection + ' · ' + (card.subtitle || '') : (card.subtitle || 'HOLOGRAPHIC');
      info.appendChild(h);
      info.appendChild(p);

      tile.appendChild(cover);
      tile.appendChild(info);
      tile.addEventListener('click', function () { openDetail(card); });
      grid.appendChild(tile);
    });
  }

  /* ---------------- 详情 ---------------- */
  var currentCard = null;
  function openDetail(card) {
    currentCard = card;
    frame.src = './viewer.html?id=' + encodeURIComponent(card.id);
    detail.hidden = false;
    detail.classList.remove('closing');
    document.body.style.overflow = 'hidden';
    // 与查看器共享主题
    try { frame.contentWindow; } catch (e) {}
  }
  function closeDetail() {
    if (detail.hidden) return;
    detail.classList.add('closing');
    setTimeout(function () {
      detail.hidden = true;
      detail.classList.remove('closing');
      frame.src = 'about:blank';
      document.body.style.overflow = '';
    }, 230);
  }
  $('backBtn').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !detail.hidden) closeDetail();
  });
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'holo-close') closeDetail();
  });

  /* ---------------- 加载 ---------------- */
  function load(force) {
    renderSkeleton();
    resultMeta.textContent = '正在读取卡册…';
    return fetch(INDEX_URL, { cache: force ? 'reload' : 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('索引读取失败'); return r.json(); })
      .then(function (data) {
        allCards = data.cards || [];
        updated.textContent = data.updated ? '更新于 ' + data.updated : '';
        renderSeriesBar();
        renderGrid();
      })
      .catch(function (e) {
        grid.innerHTML = '';
        resultMeta.textContent = '加载失败';
        showToast('无法读取卡牌索引：' + e.message);
      });
  }

  $('refreshBtn').addEventListener('click', function () {
    var btn = $('refreshBtn');
    btn.style.transform = 'rotate(180deg)';
    setTimeout(function () { btn.style.transform = ''; }, 300);
    load(true).then(function () { showToast('已刷新'); });
  });

  load(false);

  if ('serviceWorker' in navigator) {
    // 新版本 Service Worker 接管后自动刷新一次，避免用户看到旧缓存
    var refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        reg.update();
      }).catch(function () {});
    });
  }
})();

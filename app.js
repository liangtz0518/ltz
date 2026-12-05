(function () {
  'use strict';

  var INDEX_URL = './cards/index.json';
  var grid = document.getElementById('cardGrid');
  var empty = document.getElementById('empty');
  var count = document.getElementById('cardCount');
  var updated = document.getElementById('updatedAt');
  var detail = document.getElementById('detailView');
  var frame = document.getElementById('viewerFrame');
  var toast = document.getElementById('toast');

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () { toast.classList.remove('show'); }, 2200);
  }

  function render(cards, meta) {
    grid.innerHTML = '';
    empty.hidden = cards.length > 0;
    count.textContent = cards.length + ' 张藏品';
    updated.textContent = meta && meta.updated ? '更新于 ' + meta.updated : '';

    cards.forEach(function (card, i) {
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'card-tile';
      tile.style.animationDelay = (i * 55) + 'ms';

      var cover = document.createElement('div');
      cover.className = 'card-cover';
      var img = document.createElement('img');
      img.src = './cards/' + encodeURIComponent(card.id) + '/' + card.cover.replace(/^\.\//, '');
      img.alt = card.title || card.id;
      img.loading = 'lazy';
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
      p.textContent = card.subtitle || card.collection || 'HOLOGRAPHIC';
      info.appendChild(h);
      info.appendChild(p);

      tile.appendChild(cover);
      tile.appendChild(info);
      tile.addEventListener('click', function () { openDetail(card); });
      grid.appendChild(tile);
    });
  }

  function openDetail(card) {
    document.getElementById('detailTitle').textContent = card.title || card.id;
    document.getElementById('detailEdition').textContent = card.edition || '';
    frame.src = './viewer.html?id=' + encodeURIComponent(card.id);
    detail.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeDetail() {
    detail.hidden = true;
    frame.src = 'about:blank';
    document.body.style.overflow = '';
  }

  function load(force) {
    return fetch(INDEX_URL, { cache: force ? 'reload' : 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('索引读取失败'); return r.json(); })
      .then(function (data) { render(data.cards || [], data); })
      .catch(function (e) {
        count.textContent = '加载失败';
        showToast('无法读取卡牌索引：' + e.message);
      });
  }

  document.getElementById('backBtn').addEventListener('click', closeDetail);
  document.getElementById('refreshBtn').addEventListener('click', function () {
    load(true).then(function () { showToast('已刷新'); });
  });
  document.getElementById('openViewerBtn').addEventListener('click', function () {
    if (frame.requestFullscreen) frame.requestFullscreen();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !detail.hidden) closeDetail();
  });

  load(false);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();

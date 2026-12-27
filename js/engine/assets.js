/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 空间与资源
 * definedBy : 素材加载
 * truth     : js/engine/assets.js#loadImg / rtImg
 * verify    : 门禁（底图就绪 / 断网重试 / 预缩放降档）
 * flag      : N  (N=规范裁定 / F=现行事实)
 * 说明      : 只做加载与运行时缩放；不读对局状态、不改判定。
 * ============================================================== */
/* =============================================================
 * 运行时素材加载器（2026-11-15）
 * -------------------------------------------------------------
 * 背景：线上偶现「画面不完整」——
 *   ① 底图 13.5 MB，网络抖动一次失败后没有重试，整局退回平铺占位；
 *   ② 低内存设备上 4096 预缩放画布 getContext 返回 null，
 *      rtImg 在 draw() 里每帧抛错，主画布只剩背景色。
 * 口径：失败指数退避重试；预缩放逐级降档 4096→2048→1024→原图；
 *       仍失败时给可点击的重试条；online 事件重试全部失败项。
 * 不变量：· 只读 DOM / Image，不碰 G 与任何对局状态；
 *        · file:// 可用：经典 script、无 fetch、无 ES Module；
 *        · 预缩放只改运行时副本，源尺寸保留在 stats().sourceDim。
 * 对外：window.SKAssets = { IMG, loadImg, loadOptional, rtImg, mapReady, stats, retryFailed }
 * ============================================================= */
(function (global) {
  'use strict';
  var A = 'assets/scene/';
  var MAX_TEX = 4096;
  var CAPS = [4096, 2048, 1024];
  var TRY = { core: 5, other: 3, audio: 3, optional: 1 };
  var WAIT0 = 600;
  var IMG = {}, SRC = {}, ST = {}, RTIMG = {}, SRCDIM = {}, RTFAIL = {}, SEQ = {};
  var RETRIES = 0;
  /* 音效与 BGM 的唯一清单：SND 通过 SKAssets.SFX 取用，不在 game.js 再抄一份。
     预加载与播放共用同一批 URL；浏览器缓存负责第二次取用。 */
  var SFX = {
    knife: ['audio/sfx-knife-01.ogg', 'audio/sfx-knife-02.ogg'],
    gun: ['audio/sfx-gun.ogg'],
    step: ['audio/sfx-step-01.ogg', 'audio/sfx-step-02.ogg'],
    scream: ['audio/sfx-scream-01.ogg', 'audio/sfx-scream-02.ogg'],
    metal: ['audio/sfx-metal.ogg'],
    door: ['audio/sfx-door.ogg'],
    ui: ['audio/sfx-ui.ogg'],
    click: ['audio/sfx-click.ogg'],
    work: ['audio/sfx-work.ogg'],
    flesh: ['audio/sfx-flesh.ogg'],
    win: ['audio/sfx-win.ogg'],
    lose: ['audio/sfx-lose.ogg'],
    report: ['audio/sfx-notify.ogg'],
    nadeBounce: ['audio/sfx-nade-bounce.ogg'],
    explosion: ['audio/sfx-nade-explosion.ogg']
  };
  var BGM = 'audio/music-bgm.m4a';
  var AUD = {}, AST = {}, ASEQ = {}, ARETRIES = 0, AUDIO_START = false;
  var LISTEN = [];
  function audioList() {
    var out = [], seen = {};
    for (var k in SFX) for (var i = 0; i < SFX[k].length; i++) {
      var u = SFX[k][i];
      if (!seen[u]) { seen[u] = 1; out.push(u); }
    }
    if (!seen[BGM]) out.push(BGM);
    return out;
  }
  var ALIST = audioList();

  function ok(im) { return !!im && (im.naturalWidth ? im.naturalWidth > 0 : im.width > 0); }
  /* 2026-12-15：CDN 前缀（Cloudflare R2 自定义域）。由 index.html 里的 window.SK_CDN_BASE 注入，
     留空 = 全走相对路径（file:// 与 Pages 同源照旧）。CDN 首次失败后的重试一律回退本地相对路径。 */
  var CDN = String(global.SK_CDN_BASE || '').replace(/\/+$/, '');
  function cdnUrl(u, n) { return (CDN && !n && /^(assets|audio)\//.test(u)) ? CDN + '/' + u : u; }
  function srcUrl(src) { return /^(assets\/|audio\/|https?:|file:)/.test(src) ? src : A + src; }

  function notify() {
    for (var i = 0; i < LISTEN.length; i++) {
      try { LISTEN[i](progress()); } catch (e) { /* UI 回调失败不能拖垮加载器 */ }
    }
  }

  /* 4 向走廊 OBB 掩体独立视角贴图注册表（可选预加载，缺图优雅回退冷钢装甲） */
  var CORR_WALL_ASSETS = {
    corr_wall_h: 'assets/scene/v4/facility/corr-wall-h.webp',
    corr_wall_v: 'assets/scene/v4/facility/corr-wall-v.webp',
    corr_wall_d1: 'assets/scene/v4/facility/corr-wall-d1.webp',
    corr_wall_d2: 'assets/scene/v4/facility/corr-wall-d2.webp'
  };
  var CORR_WALL_STARTED = false;
  function registerCorridorWallAssets() {
    if (CORR_WALL_STARTED) return;
    CORR_WALL_STARTED = true;
    for (var k in CORR_WALL_ASSETS) {
      if (!ST[k]) loadOptional(k, CORR_WALL_ASSETS[k]);
    }
  }

  /* 可选贴图（2026-11-22 · 修复「进入舱段」永久禁用）：
     素材尚未出图、但绘制处已有矢量回退的贴图登记为可选 —— 只取一次（+1 次重试），
     不计入加载门的总数/失败数，到了就用、没到就回退，绝不卡住进场。 */
  var OPT = {};
  function isCore(k) { return k === 'base'; }
  function imgCount() {
    var total = 0, done = 0, failed = 0, optTotal = 0, optDone = 0, coreBad = false;
    for (var k in ST) {
      if (OPT[k]) { optTotal++; if (ok(IMG[k])) optDone++; continue; }
      total++;
      if (ok(IMG[k])) done++;
      else if (ST[k].failed) { failed++; if (isCore(k)) coreBad = true; }
    }
    return { total: total, done: done, failed: failed, coreFailed: coreBad,
      optional: { total: optTotal, done: optDone } };
  }
  function audCount() {
    var total = ALIST.length, done = 0, failed = 0;
    for (var i = 0; i < ALIST.length; i++) {
      var st = AST[ALIST[i]];
      if (st && st.ready) done++;
      else if (st && st.failed) failed++;
    }
    return { total: total, done: done, failed: failed };
  }
  function progress() {
    var i = imgCount(), a = audCount();
    var total = i.total + a.total, done = i.done + a.done, failed = i.failed + a.failed;
    var pending = Math.max(0, total - done - failed);
    /* 2026-12-15 补丁：BGM 约 3.7MB，新设备冷缓存首次下载很慢，不得拖住进场闸门；
       仍计入 aud.total，但未结算时不算 pending，后台加载完即可用。 */
    var bst = AST[BGM];
    if (bst && !bst.ready && !bst.failed) pending = Math.max(0, pending - 1);
    /* 放行口径（2026-11-22）：只有底图/船壳（core）是硬门槛；其余贴图与音效
       在绘制/播放处都有回退，全部「已结算」（成功或重试用尽）即放行，
       失败项以 degraded 标出并保留重试入口 —— 单张非关键图缺失不能把整局锁死。 */
    var ready = i.total > 0 && !i.coreFailed &&
      ok(IMG.base);
    return { pct: total ? Math.floor((done + failed) * 100 / total) : 0,
      ready: ready, failed: failed, degraded: ready && failed > 0,
      coreFailed: i.coreFailed, pending: pending, img: i, aud: a };
  }

  function stats() {
    var failed = [];
    for (var k in ST) if (ST[k].failed) failed.push(k);
    var a = audCount();
    return { retries: RETRIES, audioRetries: ARETRIES, failed: failed,
      sourceDim: SRCDIM, texLimit: MAX_TEX, fallback: Object.keys(RTFAIL),
      audio: { total: a.total, done: a.done, failed: a.failed } };
  }

  function coreFailed() {
    return !!(ST.base && ST.base.failed);
  }

  function banner() {
    var el = document.getElementById('asset-retry');
    if (!coreFailed()) { if (el) el.remove(); return; }
    /* 未开局时由主页加载条负责失败提示，别再叠一个顶部条 */
    if (!document.getElementById('v3-root')) { if (el) el.remove(); return; }
    if (el || !document.body) return;
    el = document.createElement('div');
    el.id = 'asset-retry';
    el.textContent = '地图贴图加载失败 · 点击重试';
    el.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:10006;' +
      'padding:6px 14px;border-radius:0px;background:rgba(24,18,14,.96);border:1px solid #C9443A;border-left:3px solid #D4A862;' +
      'color:#F0D8B8;font:600 12px system-ui,sans-serif;cursor:pointer;user-select:none';
    el.onclick = function () {
      el.remove();
      if (ST.base && ST.base.failed) loadImg('base', SRC.base, 0);
    };
    document.body.appendChild(el);
  }

  function retryFailed() {
    for (var k in ST) if (ST[k].failed) loadImg(k, SRC[k], 0);
    for (var i = 0; i < ALIST.length; i++) {
      var s = ALIST[i];
      if (AST[s] && AST[s].failed) loadAudio(s, 0);
    }
    notify();
  }

  function onChange(fn) { if (typeof fn === 'function') LISTEN.push(fn); }

  var _audioQueue = [], _audioActive = 0, _AUDIO_MAX_CONC = 6;
  function _pumpAudioQueue() {
    while (_audioActive < _AUDIO_MAX_CONC && _audioQueue.length > 0) {
      var src = _audioQueue.shift();
      if (AST[src] && (AST[src].ready || AST[src].loading)) continue;
      _audioActive++;
      _loadAudioNow(src, 0);
    }
  }
  function preload() {
    registerCorridorWallAssets();
    if (!AUDIO_START) {
      AUDIO_START = true;
      for (var i = 0; i < ALIST.length; i++) {
        if (ALIST[i] !== BGM) {
          AST[ALIST[i]] = AST[ALIST[i]] || { n: 0, ready: false, failed: false, loading: false };
          _audioQueue.push(ALIST[i]);
        }
      }
      AST[BGM] = AST[BGM] || { n: 0, ready: false, failed: false, loading: false };
      _pumpAudioQueue();
      /* BGM（+faststart）立即与音效队列并行预缓冲，取消 15s 延后 */
      startBgmLoad();
    }
    notify();
    return progress();
  }

  var BGM_STARTED = false;
  function startBgmLoad() {
    if (BGM_STARTED) return;
    BGM_STARTED = true;
    loadAudio(BGM, 0);
  }

  function audioEl(src) {
    if (src === BGM) {
      var bgm = document.getElementById('bgm');
      if (bgm) return bgm;
    }
    return new Audio();
  }

  function loadAudio(src, n) {
    _loadAudioNow(src, n);
  }

  function _loadAudioNow(src, n) {
    n = n | 0;
    if (n) ARETRIES++;
    var my = ASEQ[src] = (ASEQ[src] || 0) + 1;
    var el = AUD[src] || audioEl(src);
    AUD[src] = el;
    AST[src] = { n: n, ready: false, failed: false, loading: true };
    var settled = false, timer = 0;
    function settle(okv) {
      if (settled || ASEQ[src] !== my) return;
      settled = true;
      clearTimeout(timer);
      AST[src].loading = false;
      if (okv) AST[src].ready = true;
      else AST[src].failed = true;
      if (src !== BGM && _audioActive > 0) _audioActive--;
      notify();
      _pumpAudioQueue();
    }
    function check() {
      var minState = (src === BGM) ? 3 : 3;
      if (ASEQ[src] === my && el.readyState >= minState) settle(true);
    }
    el.preload = 'auto';
    /* 使用属性赋值而非 addEventListener，杜绝重试时监听器重复叠加泄露 */
    el.oncanplay = function () {
      if (ASEQ[src] === my) settle(true);
    };
    el.oncanplaythrough = function () {
      if (ASEQ[src] === my) settle(true);
    };
    el.onloadeddata = check;
    el.onprogress = check;
    el.onerror = function () {
      if (ASEQ[src] !== my || AST[src].ready || AST[src].failed) return;
      if (n >= TRY.audio) { settle(false); return; }
      var wait = Math.min(4000, WAIT0 * Math.pow(2, n));
      setTimeout(function () { if (ASEQ[src] === my) _loadAudioNow(src, n + 1); }, wait);
    };
    /* canplaythrough 在少数移动浏览器上可能不触发：有可播数据（>=3）就放行；
       BGM 保持 120000ms 宽松兜底，连当前数据都没有才判失败，避免慢盘误判 failed。 */
    timer = setTimeout(function () {
      if (ASEQ[src] !== my || settled) return;
      if (el.readyState >= 2) settle(true);
      else settle(false);
    }, src === BGM ? 120000 : 12000);
    if (src === BGM && n === 0 && el.getAttribute('src') && !CDN) {
      if (el.readyState >= 3) { settle(true); return; }
      if (el.networkState !== 2) { try { el.load(); } catch (e) {} }
    } else {
      el.src = cdnUrl(src, n) + (n ? '?r=' + n : '');
      try { el.load(); } catch (e) {}
    }
    if (el.readyState >= (src === BGM ? 3 : 4)) settle(true);
  }

  function loadImg(k, src, n) {
    n = n | 0;
    if (n) RETRIES++;
    var max = isCore(k) ? TRY.core : (OPT[k] ? TRY.optional : TRY.other);
    var my = SEQ[k] = (SEQ[k] || 0) + 1;
    delete RTIMG[k];
    delete RTFAIL[k];
    delete SRCDIM[k];
    var im = new Image();
    IMG[k] = im;
    SRC[k] = src;
    ST[k] = { n: n, max: max, failed: false };
    if (LISTEN.length) notify();
    im.addEventListener('load', function () {
      if (SEQ[k] !== my) return;
      if (k === 'base') { rtImg(k); banner(); }
      notify();
    });
    im.addEventListener('error', function () {
      if (SEQ[k] !== my) return;
      if (n >= max) { ST[k].failed = true; banner(); notify(); return; }
      var wait = Math.min(4000, WAIT0 * Math.pow(2, n));
      setTimeout(function () {
        if (SEQ[k] === my) loadImg(k, src, n + 1);
      }, wait);
    });
    im.src = cdnUrl(srcUrl(src), n) + (n ? '?r=' + n : '');
    return im;
  }

  /* 登记为可选后再取：见 OPT 注释。重试/online 重取沿用同一登记。 */
  function loadOptional(k, src) { OPT[k] = 1; return loadImg(k, src, 0); }

  function rtImg(k) {
    var src = IMG[k];
    var sw = src ? (src.naturalWidth || src.width || 0) : 0;
    var sh = src ? (src.naturalHeight || src.height || 0) : 0;
    if (!sw || !sh) return src;
    if (RTIMG[k]) return RTIMG[k];
    if (RTFAIL[k]) return src;
    if (!SRCDIM[k]) SRCDIM[k] = { w: sw, h: sh };
    var m = Math.max(sw, sh);
    for (var i = 0; i < CAPS.length; i++) {
      var cap = CAPS[i];
      if (m <= cap) return (RTIMG[k] = src);
      var q = cap / m;
      var c = null;
      try {
        c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(sw * q));
        c.height = Math.max(1, Math.round(sh * q));
        var o = c.getContext('2d');
        if (!o) { c.width = 0; c.height = 0; continue; }
        o.imageSmoothingEnabled = true;
        o.imageSmoothingQuality = 'high';
        o.drawImage(src, 0, 0, c.width, c.height);
        c.complete = true;
        c.naturalWidth = c.width;
        c.naturalHeight = c.height;
        IMG[k] = c;
        return (RTIMG[k] = c);
      } catch (e) {
        /* 内存不足或源图解码失败：先释放本档画布，再降一档试 */
        if (c) { c.width = 0; c.height = 0; }
      }
    }
    RTFAIL[k] = 1;
    return src;
  }

  if (global.addEventListener) global.addEventListener('online', retryFailed);
  if (global.location && !/[?&]test\b/.test(global.location.search)) {
    setTimeout(function () { preload(); }, 0);
  }

  global.SKAssets = { IMG: IMG, SFX: SFX, BGM: BGM, CORR_WALL_ASSETS: CORR_WALL_ASSETS,
    url: function (u) { return cdnUrl(u, 0); }, loadImg: loadImg, loadOptional: loadOptional,
    rtImg: rtImg,
    mapReady: function (im) { return ok(im); }, stats: stats, retryFailed: retryFailed,
    preload: preload, progress: progress, onChange: onChange,
    isBgmReady: function () {
      var b = AUD[BGM] || document.getElementById('bgm');
      return !!(AST[BGM] && AST[BGM].ready) || !!(b && b.readyState >= 3);
    },
    bgmReadyState: function () {
      var b = AUD[BGM] || document.getElementById('bgm');
      return b ? b.readyState : 0;
    } };
})(typeof window !== 'undefined' ? window : globalThis);

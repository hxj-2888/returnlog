/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 入口
 * truth     : js/main.js#开始页绑定
 * verify    : 门禁
 * flag      : F  (F=现行事实 / N=规范裁定)
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * 入口绑定（返航录V3 · 2026-10-29）
 * -------------------------------------------------------------
 * 职责：   绑定开始页角色按钮、填充版本号、托管设置面板（音乐/音效/暂停/退出）；
 *          游戏本体由 js/game.js 提供 SKV3。
 * 不变量： · 不定义游戏状态，只通过 data-* 属性、SKV3 公开 API 与 DOM 协作；
 *          · 必须在 version.js 与 game.js 之后加载；
 *          · 设置只写入 localStorage（sk.settings.v1），不进对局状态。
 * 依赖：   js/config/version.js、js/game.js
 * ============================================================= */
(function () {
  'use strict';

  var KEY = 'sk.settings.v1';
  var VALID_FPS_CAPS = [0, 30, 60, 90, 120, 144];
  function normFpsCap(v) {
    var n = Number(v) | 0;
    return VALID_FPS_CAPS.indexOf(n) >= 0 ? n : 0;
  }
  function normAiDiff(v) {
    return (v === 'low' || v === 'medium' || v === 'high') ? v : 'medium';
  }
  function aiDiffLabel(v) {
    return v === 'low' ? '低' : (v === 'high' ? '高' : '中');
  }
  var DEFAULTS = {
    music: 0.35, sfx: 0.8, musicOn: true, sfxOn: true, fps: true, fpsCap: 0,
    spectDev: true, controlMode: 'click', enemyAiDiff: 'medium', allyAiDiff: 'medium'
  };
  var S = load();
  var bgmStarted = false;
  var TEST_PAGE = /[?&]test\b/.test(location.search);
  function preloadCoreAudio() {
    if (TEST_PAGE) return;
    if (window.SND && typeof window.SND.preloadCore === 'function') {
      window.SND.preloadCore();
    } else if (window.SKAudio && typeof window.SKAudio.preloadCore === 'function') {
      window.SKAudio.preloadCore();
    }
  }

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      var fpsRaw = localStorage.getItem('sk_fps');
      return {
        music: typeof raw.music === 'number' ? Math.max(0, Math.min(1, raw.music)) : DEFAULTS.music,
        sfx: typeof raw.sfx === 'number' ? Math.max(0, Math.min(1, raw.sfx)) : DEFAULTS.sfx,
        musicOn: typeof raw.musicOn === 'boolean' ? raw.musicOn : DEFAULTS.musicOn,
        sfxOn: typeof raw.sfxOn === 'boolean' ? raw.sfxOn : DEFAULTS.sfxOn,
        fps: typeof raw.fps === 'boolean' ? raw.fps : (fpsRaw === '0' ? false : DEFAULTS.fps),
        fpsCap: normFpsCap(raw.fpsCap),
        spectDev: typeof raw.spectDev === 'boolean' ? raw.spectDev : DEFAULTS.spectDev,
        controlMode: raw.controlMode === 'wasd' ? 'wasd' : 'click',
        enemyAiDiff: normAiDiff(raw.enemyAiDiff),
        allyAiDiff: normAiDiff(raw.allyAiDiff)
      };
    } catch (e) {
      return Object.assign({}, DEFAULTS);
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      localStorage.setItem('sk_fps', S.fps ? '1' : '0');
    } catch (e) {}
  }
  function $(id) { return document.getElementById(id); }

  function fillVersion() {
    if (!window.SKConfig) return;
    document.querySelectorAll('[data-version]').forEach(function (el) {
      el.textContent = window.SKConfig.version;
    });
  }

  /* ---------------- 音乐 / 音效 ---------------- */
  function bgmEl() { return $('bgm'); }
  /* 音量曲线：音乐滑杆 0.35 直接当线性音量用等于 −9dB，再乘旧的 0.7 就是 −12dB，
     在音效 0.8 的旁边基本听不见。这里走 pow(v, 0.7) 的感知曲线，
     0.35 → 0.47（约 −6.5dB），满档仍然是 1.0，不新增任何上限。 */
  function bgmVol() { return S.musicOn ? Math.min(1, Math.pow(Math.max(0, S.music), 0.7)) : 0; }
  function apply() {
    var bgm = bgmEl();
    if (bgm) {
      bgm.volume = bgmVol();
      if (!S.musicOn || S.music <= 0) {
        try { bgm.pause(); } catch (e) {}
      }
    }
    if (window.SKV3 && SKV3.setSfxVolume) SKV3.setSfxVolume(S.sfxOn ? S.sfx : 0);
    if (window.SKV3 && SKV3.setFpsEnabled) SKV3.setFpsEnabled(S.fps);
    if (window.SKV3 && SKV3.setFpsCap) SKV3.setFpsCap(S.fpsCap);
    if (window.SKV3 && SKV3.setSpectDev) SKV3.setSpectDev(S.spectDev);
    if (window.SKV3 && SKV3.setControlMode) SKV3.setControlMode(S.controlMode);
  }
  function markBgmStarted() {
    bgmStarted = true;
    document.removeEventListener('pointerdown', onFirstGesture, true);
    document.removeEventListener('keydown', onFirstGesture, true);
    document.removeEventListener('touchstart', onFirstGesture, true);
  }
  function onFirstGesture() {
    if (bgmStarted) { markBgmStarted(); return; }
    var bgm = bgmEl();
    if (S.musicOn && S.music > 0 && bgm && bgm.paused) playBgm();
  }
  function playBgm() {
    var bgm = bgmEl();
    if (!bgm || !S.musicOn || S.music <= 0) return;
    if (!bgm.paused) { markBgmStarted(); return; }
    bgm.volume = bgmVol();
    try {
      if (bgm.preload !== 'auto') bgm.preload = 'auto';
      if (bgm.readyState < 2 && bgm.networkState !== 2) bgm.load();
      var p = bgm.play();
      if (p && p.then) p.then(markBgmStarted, function () {});
      else markBgmStarted();
    } catch (e) {}
  }

  function syncSettings() {
    var mm = Math.round(S.music * 100), ss = Math.round(S.sfx * 100);
    var m = $('set-music'), s = $('set-sfx');
    if (m) m.value = mm;
    if (s) s.value = ss;
    if ($('set-music-v')) $('set-music-v').textContent = mm;
    if ($('set-sfx-v')) $('set-sfx-v').textContent = ss;
    if ($('set-music-on')) $('set-music-on').checked = !!S.musicOn;
    if ($('set-music-on-v')) $('set-music-on-v').textContent = S.musicOn ? '开' : '关';
    if ($('set-sfx-on')) $('set-sfx-on').checked = !!S.sfxOn;
    if ($('set-sfx-on-v')) $('set-sfx-on-v').textContent = S.sfxOn ? '开' : '关';
    if ($('set-fps')) $('set-fps').checked = !!S.fps;
    if ($('set-fps-v')) $('set-fps-v').textContent = S.fps ? '开' : '关';
    if ($('set-fps-cap')) $('set-fps-cap').value = String(S.fpsCap || 0);
    if ($('set-fps-cap-v')) $('set-fps-cap-v').textContent = S.fpsCap > 0 ? String(S.fpsCap) : '自动';
    if ($('set-spect-dev')) $('set-spect-dev').checked = !!S.spectDev;
    if ($('set-spect-dev-v')) $('set-spect-dev-v').textContent = S.spectDev ? '开' : '关';
    if ($('set-control-mode')) $('set-control-mode').value = S.controlMode === 'wasd' ? 'wasd' : 'click';
    if ($('set-control-mode-v')) $('set-control-mode-v').textContent = S.controlMode === 'wasd' ? 'WASD' : '点击';
    document.querySelectorAll('[data-ai-diff-group]').forEach(function (grp) {
      var kind = grp.getAttribute('data-ai-diff-group');
      var cur = (kind === 'ally') ? S.allyAiDiff : S.enemyAiDiff;
      grp.querySelectorAll('[data-ai-diff]').forEach(function (b) {
        var on = b.getAttribute('data-ai-diff') === cur;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    if ($('set-ai-enemy-v')) $('set-ai-enemy-v').textContent = aiDiffLabel(S.enemyAiDiff);
    if ($('set-ai-ally-v')) $('set-ai-ally-v').textContent = aiDiffLabel(S.allyAiDiff);
    var enL = aiDiffLabel(S.enemyAiDiff), alL = aiDiffLabel(S.allyAiDiff);
    if ($('aidiff-val')) $('aidiff-val').textContent = '敌' + enL + '/友' + alL;
    if ($('p-aidiff')) $('p-aidiff').textContent = '敌' + enL + ' / 友' + alL;
    var pb = $('set-pause');
    if (pb) {
      var live = !!(window.SKV3 && SKV3.isOpen && SKV3.isOpen());
      pb.style.display = live ? '' : 'none';   /* 只藏「暂停游戏」，别把整排按钮藏掉 */
      pb.textContent = (window.SKV3 && SKV3.isPaused && SKV3.isPaused()) ? '继续游戏' : '暂停游戏';
    }
  }

  /* 敌我 AI 难度独立切换：立即写入 sk.settings.v1 并同步全部入口与局内轻提示（对当前对局即刻生效） */
  function setAiDiff(kind, val) {
    var v = normAiDiff(val);
    if (kind === 'ally') S.allyAiDiff = v;
    else { kind = 'enemy'; S.enemyAiDiff = v; }
    save();
    syncSettings();
    try {
      var ev = typeof CustomEvent === 'function' ? new CustomEvent('sk:aidiff', { detail: { kind: kind, value: v } }) : null;
      if (ev) window.dispatchEvent(ev);
    } catch (_) {}
  }

  function openSettings() {
    var el = $('settings');
    if (el) el.classList.remove('hide');
    syncSettings();
  }
  function closeSettings() {
    var el = $('settings');
    if (el) el.classList.add('hide');
  }
  function settingsOpen() {
    var el = $('settings');
    return !!(el && !el.classList.contains('hide'));
  }

  function bindSettings() {
    /* 分段按钮事件委托：同时覆盖大厅配置抽屉与设置面板内的 [data-ai-diff-group] */
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-ai-diff-group] [data-ai-diff]') : null;
      if (!t) return;
      var grp = t.closest('[data-ai-diff-group]');
      if (!grp) return;
      ev.preventDefault();
      setAiDiff(grp.getAttribute('data-ai-diff-group'), t.getAttribute('data-ai-diff'));
      if (window.SKV3 && SKV3.playSfx) SKV3.playSfx('click');
    });
    var btn = $('btn-settings');
    if (btn) btn.addEventListener('click', function () { playBgm(); openSettings(); });
    var close = $('set-close');
    if (close) close.addEventListener('click', closeSettings);
    var mOn = $('set-music-on');
    if (mOn) mOn.addEventListener('change', function () {
      S.musicOn = !!mOn.checked;
      if ($('set-music-on-v')) $('set-music-on-v').textContent = S.musicOn ? '开' : '关';
      apply(); save();
      if (S.musicOn && S.music > 0) playBgm();
    });
    var sOn = $('set-sfx-on');
    if (sOn) sOn.addEventListener('change', function () {
      S.sfxOn = !!sOn.checked;
      if ($('set-sfx-on-v')) $('set-sfx-on-v').textContent = S.sfxOn ? '开' : '关';
      apply(); save();
      if (S.sfxOn && window.SKV3 && SKV3.playSfx) SKV3.playSfx('click');
    });
    var fpsEl = $('set-fps');
    if (fpsEl) fpsEl.addEventListener('change', function () {
      S.fps = !!fpsEl.checked;
      if ($('set-fps-v')) $('set-fps-v').textContent = S.fps ? '开' : '关';
      apply(); save();
    });
    var fpsCapEl = $('set-fps-cap');
    if (fpsCapEl) fpsCapEl.addEventListener('change', function () {
      S.fpsCap = normFpsCap(fpsCapEl.value);
      if ($('set-fps-cap-v')) $('set-fps-cap-v').textContent = S.fpsCap > 0 ? String(S.fpsCap) : '自动';
      apply(); save();
    });
    var sdEl = $('set-spect-dev');
    if (sdEl) sdEl.addEventListener('change', function () {
      S.spectDev = !!sdEl.checked;
      if ($('set-spect-dev-v')) $('set-spect-dev-v').textContent = S.spectDev ? '开' : '关';
      apply(); save();
    });
    var cmEl = $('set-control-mode');
    if (cmEl) cmEl.addEventListener('change', function () {
      S.controlMode = cmEl.value === 'wasd' ? 'wasd' : 'click';
      if ($('set-control-mode-v')) $('set-control-mode-v').textContent = S.controlMode === 'wasd' ? 'WASD' : '点击';
      apply(); save();
    });
    var m = $('set-music');
    if (m) m.addEventListener('input', function () {
      S.music = Math.max(0, Math.min(1, (+m.value || 0) / 100));
      $('set-music-v').textContent = Math.round(S.music * 100);
      if (S.music > 0) playBgm();
      apply(); save();
    });
    var s = $('set-sfx');
    if (s) s.addEventListener('input', function () {
      S.sfx = Math.max(0, Math.min(1, (+s.value || 0) / 100));
      $('set-sfx-v').textContent = Math.round(S.sfx * 100);
      apply(); save();
      if (window.SKV3 && SKV3.playSfx) SKV3.playSfx('click');
    });
    var pause = $('set-pause');
    if (pause) pause.addEventListener('click', function () {
      if (window.SKV3 && SKV3.togglePauseGame) SKV3.togglePauseGame();
      syncSettings();
    });
    var exit = $('set-exit');
    if (exit) exit.addEventListener('click', function () {
      if (window.SKV3 && SKV3.isOpen && SKV3.isOpen()) SKV3.stop();
      closeSettings();
      syncSettings();
    });
    var ov = $('settings');
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov) closeSettings(); });
  }

  /* 身份卡改为"先选后进"：点卡片只切换选中态（主页会同时锚亮船上对应舱室），
     真正的开局走「进入舱段」或双击卡片。卡片没有 #home-go 时（旧页面）保持点一下就开局。 */
  var picked = 'human';
  var EXT_MODES = ['expedition', 'extract', 'escape', 'control', 'escort', 'boss', 'demolition'];
  function isExtMode(m) { return EXT_MODES.indexOf(m) >= 0; }
  function groupOfMode(m) {
    if (m === 'bio') return 'arcade';
    if (m === 'brawl' || isExtMode(m)) return 'tactical';
    return 'social';
  }
  /* 对局模式（2026-11-22：经典局=trio 三形互认；盲鬼局=classic 四形互不相识；2026-12-21 新增三大分组与写实战术模式） */
  var pickedGroup = 'social';
  var pickedSocialMode = 'trio';
  var pickedArcadeRule = 'bio';
  var pickedTacticalMode = 'expedition';
  var pickedMode = 'trio';
  var pickedBrawlDur = 120;
  var pickedCoreDur = 90;
  var pickedBrawlFog = 0;
  var pickedExtVis = 1;
  /* 竞技对抗模式（热点争夺 / 爆破）队伍规模：5v5 / 6v6 / 7v7，仅这两个模式生效 */
  var pickedTeamSize = 7;

  function emitModeEvent(m) {
    try {
      var ev = typeof CustomEvent === 'function'
        ? new CustomEvent('sk:mode', { detail: { mode: m, group: pickedGroup } })
        : null;
      if (!ev && document.createEvent) {
        ev = document.createEvent('CustomEvent');
        ev.initCustomEvent('sk:mode', false, false, { mode: m, group: pickedGroup });
      }
      if (ev) window.dispatchEvent(ev);
    } catch (e) {}
    if (window.SKHome && typeof window.SKHome.highlightMode === 'function') {
      window.SKHome.highlightMode(m);
    }
  }

  function syncExtVisUI() {
    var box = $('home-ext-vis');
    if (!box) return;
    var locked = (pickedMode === 'escape');
    var want = locked ? 2 : pickedExtVis;
    var cap = $('home-ext-vis-cap');
    if (cap) cap.textContent = locked ? '战 术 视 野 · 黑夜逃生锁定迷雾版' : '战 术 视 野';
    box.querySelectorAll('[data-ext-vis]').forEach(function (x) {
      var v = parseInt(x.getAttribute('data-ext-vis'), 10);
      var isLockBtn = locked && v !== 2;
      x.disabled = isLockBtn;
      x.classList.toggle('is-locked', isLockBtn);
      x.classList.toggle('sel', v === want);
    });
  }

  function syncTeamSizeUI() {
    var box = $('home-team-size');
    if (!box) return;
    var competitive = (pickedMode === 'control' || pickedMode === 'demolition');
    box.hidden = !competitive;
    if (!competitive) return;
    box.querySelectorAll('[data-team-size]').forEach(function (x) {
      var on = parseInt(x.getAttribute('data-team-size'), 10) === pickedTeamSize;
      x.classList.toggle('sel', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try {
      var ev = typeof CustomEvent === 'function'
        ? new CustomEvent('sk:teamsize', { detail: { teamSize: pickedTeamSize } })
        : null;
      if (ev) window.dispatchEvent(ev);
    } catch (_) {}
  }

  function selectTeamSize(el) {
    var n = parseInt(el.getAttribute('data-team-size'), 10);
    if (n !== 5 && n !== 6 && n !== 7) return;
    pickedTeamSize = n;
    syncTeamSizeUI();
  }

  function syncCoreDurUI() {
    var box = $('home-core-dur');
    if (!box) return;
    box.hidden = (pickedMode !== 'brawl');
    box.querySelectorAll('[data-core-dur]').forEach(function (x) {
      x.classList.toggle('sel', String(pickedCoreDur) === x.getAttribute('data-core-dur'));
    });
  }

  function syncArcadeDurUI() {
    var durBox = $('home-brawl-dur');
    if (!durBox) return;
    durBox.hidden = (pickedMode !== 'bio');
    if (pickedMode !== 'bio') return;
    var capEl = $('home-brawl-dur-cap');
    if (capEl) capEl.textContent = '生 化 模 式 · 存 活 时 长';
    var defs = [{ d: '90', t: '90 秒', s: '速战节奏' }, { d: '120', t: '120 秒', s: '标准模式' }, { d: '150', t: '150 秒', s: '持久防守' }, { d: '0', t: '无尽守卫', s: '极限存活 · 击倒计数' }];
    var btns = durBox.querySelectorAll('[data-brawl-dur]');
    var foundSel = false;
    btns.forEach(function (b, idx) {
      var cfg = defs[idx]; if (!cfg) return;
      b.setAttribute('data-brawl-dur', cfg.d);
      var bi = b.querySelector('b'), si = b.querySelector('span');
      if (bi) bi.textContent = cfg.t;
      if (si) si.textContent = cfg.s;
      var match = (String(pickedBrawlDur) === cfg.d);
      b.classList.toggle('sel', match);
      if (match) foundSel = true;
    });
    if (!foundSel && btns[1]) {
      pickedBrawlDur = parseInt(defs[1].d, 10) || 0;
      btns[1].classList.add('sel');
    }
  }

  function applyMode(m, silent) {
    pickedMode = m;
    var grp = groupOfMode(m);
    pickedGroup = grp;
    if (grp === 'social') pickedSocialMode = m;
    else if (grp === 'arcade') pickedArcadeRule = m;
    else if (grp === 'tactical') pickedTacticalMode = m;

    document.querySelectorAll('[data-mode-group]').forEach(function (x) {
      x.classList.toggle('sel', x.getAttribute('data-mode-group') === grp);
    });
    document.querySelectorAll('[data-group-panel]').forEach(function (p) {
      if (p.classList.contains('cfg-grid')) return;
      p.hidden = (p.getAttribute('data-group-panel') !== grp);
    });
    var tacPanel = $('home-tactical-panel');
    if (tacPanel) tacPanel.hidden = (grp !== 'tactical');
    document.querySelectorAll('[data-mode]').forEach(function (x) {
      x.classList.toggle('sel', x.getAttribute('data-mode') === m);
    });
    document.querySelectorAll('[data-arcade-rule]').forEach(function (x) {
      x.classList.toggle('sel', x.getAttribute('data-arcade-rule') === pickedArcadeRule);
    });
    syncArcadeDurUI();
    syncCoreDurUI();
    syncExtVisUI();
    syncTeamSizeUI();
    if (!silent) emitModeEvent(m);
  }

  function selectGroup(group, silent) {
    var g = (group === 'arcade' || group === 'tactical') ? group : 'social';
    pickedGroup = g;
    var target = g === 'arcade' ? pickedArcadeRule : (g === 'tactical' ? pickedTacticalMode : pickedSocialMode);
    applyMode(target, silent);
  }

  function selectMode(el) {
    var m = el.getAttribute('data-mode');
    if (!m) return;
    if (m === 'online') {
      var loadTxt = $('home-load-txt');
      var loadBox = $('home-load');
      if (loadBox && loadTxt) {
        loadBox.hidden = false;
        loadTxt.textContent = '联机模式正在开发中，敬请期待（当前请体验单人经典/盲鬼模式）';
      }
      return;
    }
    var valid = (m === 'trio' || m === 'brawl' || m === 'bio' || isExtMode(m)) ? m : 'classic';
    applyMode(valid);
  }

  function selectArcadeRule(el) {
    var r = el.getAttribute('data-arcade-rule');
    if (r !== 'brawl' && r !== 'bio') return;
    applyMode(r);
  }

  function selectCoreDur(el) {
    var d = el.getAttribute('data-core-dur');
    if (d == null) return;
    pickedCoreDur = parseInt(d, 10) || 0;
    syncCoreDurUI();
  }

  function selectBrawlDur(el) {
    var d = el.getAttribute('data-brawl-dur');
    if (d == null) return;
    pickedBrawlDur = parseInt(d, 10) || 0;
    document.querySelectorAll('[data-brawl-dur]').forEach(function (x) {
      x.classList.toggle('sel', x === el);
    });
  }

  function selectBrawlFog(el) {
    var v = parseInt(el.getAttribute('data-brawl-fog'), 10);
    pickedBrawlFog = (v === 1 || v === 2) ? v : 0;
    document.querySelectorAll('[data-brawl-fog]').forEach(function (x) {
      x.classList.toggle('sel', x === el);
    });
  }

  function selectExtVis(el) {
    if (pickedMode === 'escape') return;
    var v = parseInt(el.getAttribute('data-ext-vis'), 10);
    pickedExtVis = (v === 0 || v === 2) ? v : 1;
    syncExtVisUI();
  }

  function selectRole(el) {
    var role = el.getAttribute('data-role');
    if (!role) return;
    picked = role;
    document.querySelectorAll('[data-role]').forEach(function (x) {
      x.classList.toggle('sel', x === el);
    });
    var isDesign = (role === 'design');
    var modeBar = $('home-mode');
    if (modeBar) modeBar.classList.toggle('is-disabled', isDesign);
    var groupBar = $('home-mode-groups');
    if (groupBar) groupBar.classList.toggle('is-disabled', isDesign);
  }

  /* ---------------- 素材加载门（2026-11-15 · 2026-11-22 修订） ----------------
     全部素材结算（成功或重试用尽）前禁用「进入舱段」；底图/船壳失败才硬拦，
     非关键素材失败降级放行（见 SKAssets.progress().degraded）；?test 是门禁页，直接放行。 */
  function bindLoader() {
    var go = $('home-go'), box = $('home-load'), bar = $('home-load-bar'),
      txt = $('home-load-txt'), retry = $('home-load-retry');
    if (!go || !box || !window.SKAssets) return;
    if (TEST_PAGE) {
      go.disabled = false;
      go.textContent = '进 入 舱 段';
      box.hidden = true;
      return;
    }
    function render(p) {
      var t1 = p.tier1;
      var pct = Math.max(0, Math.min(100, (t1 && !t1.ready ? t1.pct : p.pct) || 0));
      /* 2026-11-22：只有底图/船壳失败才算「加载失败」并禁用进场；
         其余素材失败为降级放行（绘制/播放处有回退），保留重试入口。 */
      var bad = !!p.coreFailed && p.pending === 0;
      var ready = !!p.ready;
      var degraded = !!p.degraded;
      if (bar) bar.style.width = pct + '%';
      box.classList.toggle('ok', ready);
      box.classList.toggle('bad', bad);
      go.disabled = !ready;
      go.textContent = ready ? '进 入 舱 段' : (bad ? '素材加载失败' : '正在加载…');
      if (txt) txt.textContent = ready
        ? (degraded ? ('素材已就绪 · 可以进入（' + p.failed + ' 项非关键素材未取到，已用回退画法 · 点击重试）')
          : '素材已就绪 · 可以进入')
        : (bad ? '地图底图加载失败 · 点击重试'
          : ('正在加载核心素材 ' + pct + '% · ' + (t1 ? (t1.done + '/' + t1.total) : (p.img.done + '/' + p.img.total))));
      if (retry) retry.hidden = !(bad || degraded);
      if (ready && p.tier2 && p.tier2.started) preloadCoreAudio();
    }
    SKAssets.onChange(render);
    if (retry) retry.onclick = function () {
      retry.hidden = true;
      SKAssets.retryFailed();
      render(SKAssets.progress());
    };
    render(SKAssets.progress());
    SKAssets.preload();
    render(SKAssets.progress());
  }

  function startRole(role, mode) {
    var go = $('home-go');
    if (go && go.disabled) return;
    /* 若玩家在 Tier 2 后台预加载未完成时直接开局，立即加速补齐剩余对局资产 */
    if (window.SKAssets && typeof window.SKAssets.ensureTier2 === 'function') {
      window.SKAssets.ensureTier2();
    }
    preloadCoreAudio();
    playBgm();
    /* 名单由开始页收集（玩家名 + 14 个 AI 名）；对局侧会再兜一次去重补位。
       ?test 门禁页会忽略这份名单，保证断言里的默认名字稳定。 */
    var roster = (window.SKHome && window.SKHome.roster) ? window.SKHome.roster() : null;
    /* 模式与身份正交（2026-11-21）：mode 决定阵容（经典 4 形互不相识 / 结伴 3 形互认），
       role 决定玩家席位。旧入口 role='trio' 仍兼容（start 内部会兜成 trio 模式）。 */
    var md = mode || pickedMode || null;
    if (window.SKV3 && window.SKV3.setBrawlDur) {
      window.SKV3.setBrawlDur(md === 'brawl' ? pickedCoreDur : pickedBrawlDur);
    }
    if (window.SKV3 && window.SKV3.setBrawlFog) {
      window.SKV3.setBrawlFog(md === 'brawl' ? pickedExtVis : pickedBrawlFog);
    }
    var opts = isExtMode(md) ? { vis: (md === 'escape' ? 2 : pickedExtVis) } : undefined;
    if (opts && (md === 'control' || md === 'demolition')) opts.teamSize = pickedTeamSize;
    /* 记忆「上次登进游戏」的完整游玩配置（NPC 对话里的「跳过 · 按上次的来」真源） */
    if ((role === 'human' || role === 'alien') && md && window.SKLastPlay && typeof window.SKLastPlay.save === 'function') {
      try { window.SKLastPlay.save(md, role); } catch (_) {}
    }
    if (window.SKV3) window.SKV3.start(role, roster, md, opts);
    setTimeout(function () { apply(); syncSettings(); }, 0);
  }

  function bindMode() {
    document.querySelectorAll('[data-mode-group]').forEach(function (el) {
      el.addEventListener('click', function () {
        selectGroup(el.getAttribute('data-mode-group'));
      });
    });
    document.querySelectorAll('[data-arcade-rule]').forEach(function (el) {
      el.addEventListener('click', function () { selectArcadeRule(el); });
    });
    document.querySelectorAll('[data-mode]').forEach(function (el) {
      if (el.hasAttribute('data-arcade-rule')) return;
      el.addEventListener('click', function () { selectMode(el); });
    });
    document.querySelectorAll('[data-core-dur]').forEach(function (el) {
      el.addEventListener('click', function () { selectCoreDur(el); });
    });
    document.querySelectorAll('[data-brawl-dur]').forEach(function (el) {
      el.addEventListener('click', function () { selectBrawlDur(el); });
    });
    document.querySelectorAll('[data-brawl-fog]').forEach(function (el) {
      el.addEventListener('click', function () { selectBrawlFog(el); });
    });
    document.querySelectorAll('[data-ext-vis]').forEach(function (el) {
      el.addEventListener('click', function () { selectExtVis(el); });
    });
    document.querySelectorAll('[data-team-size]').forEach(function (el) {
      el.addEventListener('click', function () { selectTeamSize(el); });
    });
    selectGroup(pickedGroup, true);
  }

  function bindRoles() {
    var hasGo = !!$('home-go');
    document.querySelectorAll('[data-role]').forEach(function (el) {
      el.addEventListener('click', function () {
        selectRole(el);
        if (!hasGo) startRole(el.getAttribute('data-role'), pickedMode);
      });
      el.addEventListener('dblclick', function () {
        startRole(el.getAttribute('data-role'), pickedMode);
      });
    });
    var go = $('home-go');
    if (go) go.addEventListener('click', function () { startRole(picked, pickedMode); });
  }

  function feedbackApiUrl() {
    if (location.protocol === 'file:' || !/^https?:$/i.test(location.protocol)) {
      return 'https://returnlog.pages.dev/api/feedback';
    }
    if (/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) {
      return 'https://returnlog.pages.dev/api/feedback';
    }
    return '/api/feedback';
  }
  function getFeedbackMeta() {
    var ver = (window.SKConfig && window.SKConfig.version) || '返航录V3.6';
    var mode = pickedMode || 'classic';
    var vision = '经典';
    if (mode === 'bio') {
      vision = pickedBrawlFog === 2 ? '迷雾版' : (pickedBrawlFog === 1 ? '正常版' : '明亮版');
    } else if (mode === 'brawl' || isExtMode(mode)) {
      var ev = mode === 'escape' ? 2 : pickedExtVis;
      vision = ev === 2 ? '迷雾版' : (ev === 0 ? '明亮版' : '正常版');
    }
    return {
      version: String(ver),
      mode: mode,
      controlMode: S.controlMode === 'wasd' ? 'wasd' : 'click',
      visionMode: vision,
      screen: window.innerWidth + 'x' + window.innerHeight
    };
  }
  function setFbMsg(text, cls) {
    var m = $('fb-msg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'fmsg' + (cls ? (' ' + cls) : '');
  }
  function openFeedback(presetMode) {
    var el = $('feedback');
    if (!el) return;
    var meta = getFeedbackMeta();
    var modeEl = $('fb-mode');
    if (modeEl) {
      var want = presetMode || meta.mode;
      if (['classic', 'trio', 'expedition', 'brawl', 'bio', 'extract', 'escape', 'control', 'escort', 'demolition', 'boss', 'tutorial', 'other'].indexOf(want) >= 0) modeEl.value = want;
    }
    var metaEl = $('fb-meta');
    if (metaEl) {
      metaEl.textContent = '自动附带上下文：' + meta.version + ' · 操控 ' + (meta.controlMode === 'wasd' ? 'WASD' : '点击') + ' · 视野 ' + meta.visionMode + ' · 屏幕 ' + meta.screen;
    }
    setFbMsg('', '');
    el.classList.remove('hide');
    var ta = $('fb-text');
    if (ta) setTimeout(function () { ta.focus(); }, 30);
  }
  function closeFeedback() {
    var el = $('feedback');
    if (el) el.classList.add('hide');
  }
  function feedbackOpen() {
    var el = $('feedback');
    return !!(el && !el.classList.contains('hide'));
  }
  function bindFeedback() {
    var close = $('fb-close');
    if (close) close.addEventListener('click', closeFeedback);
    var modal = $('feedback');
    if (modal) modal.addEventListener('click', function (ev) {
      if (ev.target === modal) closeFeedback();
    });
    // 统一委托首页、暂停页与结算页的「提交反馈」按钮（模板在 boot 后注入）
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('#btn-feedback,#p-feedback,#e-feedback') : null;
      if (!t) return;
      ev.preventDefault();
      playBgm();
      openFeedback();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && feedbackOpen()) {
        ev.stopPropagation();
        closeFeedback();
      }
    }, true);
    var submit = $('fb-submit');
    if (submit) submit.addEventListener('click', function () {
      var text = ($('fb-text') && $('fb-text').value || '').trim();
      if (text.length < 5) {
        setFbMsg('请至少输入 5 个字再提交。', 'err');
        return;
      }
      var meta = getFeedbackMeta();
      var payload = {
        project: 'returnlog',
        kind: ($('fb-kind') && $('fb-kind').value) || 'bug',
        mode: ($('fb-mode') && $('fb-mode').value) || meta.mode,
        message: text,
        contact: ($('fb-contact') && $('fb-contact').value || '').trim(),
        website: ($('fb-hp') && $('fb-hp').value) || '',
        version: meta.version,
        controlMode: meta.controlMode,
        visionMode: meta.visionMode,
        screen: meta.screen
      };
      submit.disabled = true;
      setFbMsg('正在提交至云端…', '');
      fetch(feedbackApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok && data && data.ok, status: res.status, data: data };
        });
      }).then(function (r) {
        if (!r.ok) {
          setFbMsg((r.data && r.data.error) || ('提交失败（HTTP ' + r.status + '），请稍后重试。'), 'err');
          return;
        }
        var idTag = r.data && r.data.id ? (' #' + r.data.id) : '';
        var storeTag = (r.data && r.data.storage === 'd1') ? '（已写入云端工单库 + 日志）' : '（已写入云端日志）';
        setFbMsg('感谢反馈！工单' + idTag + '已收到' + storeTag + '。', 'ok');
        if ($('fb-text')) $('fb-text').value = '';
      }).catch(function () {
        setFbMsg('网络异常，无法连接反馈接口，请检查网络后重试。', 'err');
      }).finally(function () {
        submit.disabled = false;
      });
    });
  }

  function boot() {
    fillVersion();
    bindLoader();
    bindMode();
    bindRoles();
    bindSettings();
    syncSettings();
    bindFeedback();
    apply();
    if (window.SKAssets && SKAssets.progress().ready && SKAssets.progress().tier2 && SKAssets.progress().tier2.started) preloadCoreAudio();
    else if (window.SKAssets && SKAssets.onChange) {
      SKAssets.onChange(function (p) { if (p && p.ready && p.tier2 && p.tier2.started) preloadCoreAudio(); });
    }
    // 浏览器要求用户手势后才能播放音频。
    // 播成功才摘监听，失败就继续等下一次 pointerdown / keydown / touchstart。
    document.addEventListener('pointerdown', onFirstGesture, true);
    document.addEventListener('keydown', onFirstGesture, true);
    document.addEventListener('touchstart', onFirstGesture, true);
  }

  /* ---------------- 上次游玩记忆（NPC 对话「跳过 · 按上次的来」真源） ----------------
     独立 localStorage 键 sk.lastPlay.v1：每次正常出发（startRole）时落盘一份完整配置快照
     （模式/身份/队伍规模/视野/时长/敌我 AI 难度）；跳过时按快照还原——统一走 DOM 控件 click，
     与玩家手动点选走同一套 applyMode / select* / SKSettings.setAiDiff，杜绝两套状态。 */
  var LAST_PLAY_KEY = 'sk.lastPlay.v1';
  var LAST_PLAY_MODES = ['trio', 'classic', 'bio', 'brawl', 'expedition', 'control', 'escort', 'demolition'];
  var LAST_PLAY_MODE_LABELS = {
    trio: '经典局', classic: '盲鬼局', bio: '生化模式', brawl: '人类守卫核心',
    expedition: '探险模式', control: '热点争夺', escort: '护送 VIP', demolition: '爆破模式'
  };
  var LAST_PLAY_MODE_SEAT = {
    trio: 'social', classic: 'social',
    control: 'tactical_pvp', demolition: 'tactical_pvp', escort: 'tactical_pvp',
    expedition: 'expedition', bio: 'core_bio', brawl: 'core_bio'
  };
  var LAST_PLAY_ROLE_LABELS = {
    control: { human: '蓝队', alien: '红队' },
    demolition: { human: '蓝队', alien: '红队' },
    escort: { human: '护卫', alien: '伏击手' },
    bio: { human: '人类', alien: '僵尸' },
    brawl: { human: '人类', alien: '内鬼' },
    trio: { human: '人类', alien: '内鬼' },
    classic: { human: '人类', alien: '内鬼' }
  };

  function lastPlayNorm(raw) {
    var r = (raw && typeof raw === 'object') ? raw : {};
    var mode = LAST_PLAY_MODES.indexOf(r.mode) >= 0 ? r.mode : 'trio';
    var role = (r.role === 'alien' && mode !== 'expedition') ? 'alien' : 'human';
    var ts = parseInt(r.teamSize, 10);
    if (ts !== 5 && ts !== 6 && ts !== 7) ts = 7;
    var ev = parseInt(r.extVis, 10);
    if (ev !== 0 && ev !== 1 && ev !== 2) ev = 1;
    var bd = parseInt(r.brawlDur, 10);
    if ([90, 120, 150, 0].indexOf(bd) < 0) bd = 120;
    var cd = parseInt(r.coreDur, 10);
    if ([60, 90, 120, 0].indexOf(cd) < 0) cd = 90;
    var bf = parseInt(r.brawlFog, 10);
    if (bf !== 0 && bf !== 1 && bf !== 2) bf = 0;
    return {
      mode: mode, role: role, teamSize: ts, extVis: ev,
      brawlDur: bd, coreDur: cd, brawlFog: bf,
      enemyAiDiff: normAiDiff(r.enemyAiDiff), allyAiDiff: normAiDiff(r.allyAiDiff),
      at: (typeof r.at === 'number' ? r.at : 0)
    };
  }

  function readLastPlay() {
    try {
      var raw = JSON.parse(localStorage.getItem(LAST_PLAY_KEY) || 'null');
      return raw ? lastPlayNorm(raw) : null;
    } catch (e) { return null; }
  }

  function currentPlaySnapshot() {
    var mode = pickedMode || 'trio';
    if (LAST_PLAY_MODES.indexOf(mode) < 0) mode = 'trio';
    var role = (picked === 'alien' && mode !== 'expedition') ? 'alien' : 'human';
    return lastPlayNorm({
      mode: mode, role: role, teamSize: pickedTeamSize,
      extVis: (mode === 'escape' ? 2 : pickedExtVis),
      brawlDur: pickedBrawlDur, coreDur: pickedCoreDur, brawlFog: pickedBrawlFog,
      enemyAiDiff: S.enemyAiDiff, allyAiDiff: S.allyAiDiff, at: Date.now()
    });
  }

  function saveLastPlay(modeArg, roleArg) {
    var snap = currentPlaySnapshot();
    if (modeArg && LAST_PLAY_MODES.indexOf(modeArg) >= 0) {
      snap = lastPlayNorm({
        mode: modeArg,
        role: (roleArg === 'alien' ? 'alien' : 'human'),
        teamSize: snap.teamSize, extVis: snap.extVis,
        brawlDur: snap.brawlDur, coreDur: snap.coreDur, brawlFog: snap.brawlFog,
        enemyAiDiff: S.enemyAiDiff, allyAiDiff: S.allyAiDiff, at: Date.now()
      });
    }
    try { localStorage.setItem(LAST_PLAY_KEY, JSON.stringify(snap)); } catch (e) {}
    return snap;
  }

  function describeLastPlay(snap) {
    var s = lastPlayNorm(snap);
    var parts = [LAST_PLAY_MODE_LABELS[s.mode] || s.mode];
    if (s.mode === 'control' || s.mode === 'demolition') parts.push(s.teamSize + 'v' + s.teamSize);
    if (s.mode !== 'expedition') {
      var rl = LAST_PLAY_ROLE_LABELS[s.mode];
      parts.push((rl && rl[s.role]) || (s.role === 'alien' ? '内鬼' : '人类'));
    }
    var visNames = ['明亮版', '正常版', '迷雾版'];
    if (s.mode === 'bio') {
      parts.push(s.brawlDur === 0 ? '无尽守卫' : (s.brawlDur + ' 秒'));
      parts.push(visNames[s.brawlFog] || '正常版');
    } else if (s.mode === 'brawl') {
      parts.push(s.coreDur === 0 ? '无尽守卫' : (s.coreDur + ' 秒'));
      parts.push(visNames[s.extVis] || '正常版');
    } else if (s.mode !== 'trio' && s.mode !== 'classic') {
      parts.push(visNames[s.extVis] || '正常版');
    }
    if (s.mode !== 'trio' && s.mode !== 'classic') {
      parts.push('敌方 AI ' + aiDiffLabel(s.enemyAiDiff) + ' / 友方 AI ' + aiDiffLabel(s.allyAiDiff));
    }
    return parts.join(' · ');
  }

  function applyPlaySnapshot(snap) {
    var s = lastPlayNorm(snap);
    function pick(sel) { return document.querySelector(sel); }
    var mBtn = pick('#home-mode [data-mode="' + s.mode + '"]');
    if (mBtn) mBtn.click();
    if (s.mode !== 'expedition') {
      var rBtn = pick('#home-roles [data-role="' + s.role + '"]');
      if (rBtn && rBtn.style.display !== 'none') rBtn.click();
    }
    var tsBtn = pick('#home-team-size [data-team-size="' + s.teamSize + '"]');
    if (tsBtn) tsBtn.click();
    var vBtn = pick('#home-ext-vis [data-ext-vis="' + s.extVis + '"]');
    if (vBtn && !vBtn.disabled) vBtn.click();
    var bdBtn = pick('[data-brawl-dur="' + s.brawlDur + '"]');
    if (bdBtn) bdBtn.click();
    var cdBtn = pick('[data-core-dur="' + s.coreDur + '"]');
    if (cdBtn) cdBtn.click();
    var bfBtn = pick('[data-brawl-fog="' + s.brawlFog + '"]');
    if (bfBtn) bfBtn.click();
    if (window.SKSettings && typeof SKSettings.setAiDiff === 'function' && typeof SKSettings.get === 'function') {
      var cur = SKSettings.get();
      if (cur.enemyAiDiff !== s.enemyAiDiff) SKSettings.setAiDiff('enemy', s.enemyAiDiff);
      if (cur.allyAiDiff !== s.allyAiDiff) SKSettings.setAiDiff('ally', s.allyAiDiff);
    }
    return s;
  }

  function applyLastPlay() {
    var had = readLastPlay();
    var snap = had || lastPlayNorm({ mode: 'trio', role: 'human', enemyAiDiff: S.enemyAiDiff, allyAiDiff: S.allyAiDiff });
    applyPlaySnapshot(snap);
    return { snap: snap, fresh: !had, summary: describeLastPlay(snap), seat: LAST_PLAY_MODE_SEAT[snap.mode] || null };
  }

  window.SKLastPlay = {
    KEY: LAST_PLAY_KEY,
    read: readLastPlay,
    snapshot: currentPlaySnapshot,
    save: saveLastPlay,
    apply: applyLastPlay,
    describe: describeLastPlay,
    describeCurrent: function () { return describeLastPlay(currentPlaySnapshot()); },
    describeLast: function () { var s = readLastPlay(); return s ? describeLastPlay(s) : ''; },
    modeSeat: function (m) { return LAST_PLAY_MODE_SEAT[m] || null; },
    modes: LAST_PLAY_MODES.slice()
  };

  window.SKFeedback = {
    open: openFeedback,
    close: closeFeedback,
    isOpen: feedbackOpen
  };

  window.SKSettings = {
    open: openSettings,
    close: closeSettings,
    isOpen: settingsOpen,
    apply: apply,
    setAiDiff: setAiDiff,
    refresh: syncSettings,
    get: function () {
      return {
        music: S.music, sfx: S.sfx, controlMode: S.controlMode,
        enemyAiDiff: normAiDiff(S.enemyAiDiff), allyAiDiff: normAiDiff(S.allyAiDiff)
      };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

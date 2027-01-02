/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 手机端专属 UI 与单轨摇杆触控层
 * truth     : js/ui/mobile.js#SKTouch
 * verify    : node --check js/ui/mobile.js
 * flag      : F
 * ============================================================== */
/* =============================================================
 * SKTouch / 手机端专属控制器（同入口自动分流，零桌面侵入）
 * -------------------------------------------------------------
 * 1. 自动检测手机端并维护 html[data-mobile="1"] 与 data-orient；
 * 2. 局内左上角注入「任务 ▾」折叠切换胶囊（默认折叠，点击展开）；
 * 3. 单轨浮动摇杆 + 无字母极简半透明科幻圆键（直连 game.js 回调）。
 * ============================================================= */
(function (global) {
  'use strict';

  const ICO = {
    task: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a1.5 1.5 0 0 0 2.1 2.1l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.2 2.2-2.1-2.1 2.2-2.2z"/>',
    breaker: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    cam: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    pipe: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 12h8M8 15h8"/>',
    multi: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>',
    def: '<circle cx="12" cy="12" r="5"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/>',
    soundOn: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    soundOff: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
    reload: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
    swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
    throwable: '<circle cx="12" cy="14" r="6"/><path d="M12 8V5h3M15 5l2-1"/>'
  };

  /* 纯交战 / 娱乐模式表：这些模式隐藏推理专用的「报告 / 破坏」按钮，把热区留给战斗键位 */
  const COMBAT_MODES = {
    control: 1, escort: 1, demolition: 1, brawl: 1,
    bio: 1, boss: 1, extract: 1, escape: 1, expedition: 1
  };
  const THROW_META = {
    grenade: { label: '手雷', key: '3', code: 'Digit3' },
    molotov: { label: '燃烧', key: '4', code: 'Digit4' },
    smoke: { label: '烟雾', key: '5', code: 'Digit5' },
    flash: { label: '闪光', key: '5', code: 'Digit5' }
  };

  let root = null, joyBase = null, joyKnob = null, joyZone = null;
  let bUse = null, bUseIco = null, bUseLbl = null;
  let bShoot = null, bKnife = null, bReport = null, bSabot = null, ctxBox = null, bMuteIco = null;
  let bReload = null, bReloadBadge = null;
  let bSwap = null, bSwapLbl = null, bSwapBadge = null;
  let bThrow = null, bThrowLbl = null, bThrowBadge = null;
  let taskBtn = null;
  let api = null;
  let touchMode = false;
  let joy = { active: false, id: -1, cx: 0, cy: 0, vx: 0, vy: 0, ang: 0 };
  let lastSync = 0, lastCtxKey = '';
  let lastNegCheck = -9999;

  /* 连射 / 投掷 / 切枪运行时状态（用于失焦与切后台强制复位） */
  let shootPid = -1, shootSx = 0, shootSy = 0, shootTimer = null;
  let throwPid = -1, throwSx = 0, throwSy = 0, throwHoldingG = false;
  let knifePid = -1;
  let swapTargetKey = '2', swapTargetCode = 'Digit2';
  let curThrowPlan = { isBioHero: false, slotKey: '', slotCode: '', needSlotSwitch: false };
  let blurGuardBound = false;

  function isMobileDevice() {
    if (touchMode) return true;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (now - lastNegCheck < 250) return false;
    lastNegCheck = now;
    if (location && location.search && location.search.indexOf('mobile=1') >= 0) {
      touchMode = true;
      return true;
    }
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const shortSide = Math.min(window.innerWidth || 9999, window.innerHeight || 9999);
    if (coarse || (hasTouch && shortSide <= 640)) {
      touchMode = true;
      return true;
    }
    return false;
  }

  function syncHtmlFlags() {
    const html = document.documentElement;
    const mob = isMobileDevice();
    if (mob) html.dataset.mobile = '1';
    else delete html.dataset.mobile;
    const isLand = window.innerWidth >= window.innerHeight;
    html.dataset.orient = isLand ? 'landscape' : 'portrait';
  }

  syncHtmlFlags();
  window.addEventListener('resize', syncHtmlFlags);
  window.addEventListener('orientationchange', () => {
    setTimeout(() => { syncHtmlFlags(); window.dispatchEvent(new Event('resize')); }, 120);
  });
  window.addEventListener('touchstart', () => {
    touchMode = true;
    syncHtmlFlags();
  }, { passive: true, once: true });

  function vibe(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) {}
  }

  /* 零侵入按键派发：若 api 暴露同名方法则优先调用，否则向 window 派发标准 keydown + keyup */
  function dispatchGameKey(key, code, apiMethod, holdMs) {
    if (api && apiMethod && typeof api[apiMethod] === 'function') {
      api[apiMethod]();
      return;
    }
    const opts = { key: key, code: code || '', bubbles: true, cancelable: true };
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', opts));
      setTimeout(() => {
        try { window.dispatchEvent(new KeyboardEvent('keyup', opts)); } catch (_) {}
      }, holdMs != null ? holdMs : 55);
    } catch (_) {}
  }

  function dispatchRawKey(type, key, code) {
    try {
      window.dispatchEvent(new KeyboardEvent(type, { key: key, code: code || '', bubbles: true, cancelable: true }));
    } catch (_) {}
  }

  function isCombatMode(G) {
    if (!G) return false;
    if (G.brawlMode || G.bioMode || G.extMode) return true;
    const m = String(G.mode || '').toLowerCase();
    return !!COMBAT_MODES[m];
  }

  function stopShoot() {
    if (shootTimer) {
      clearInterval(shootTimer);
      shootTimer = null;
    }
    if (shootPid !== -1 && bShoot) {
      try { if (bShoot.hasPointerCapture && bShoot.hasPointerCapture(shootPid)) bShoot.releasePointerCapture(shootPid); } catch (_) {}
    }
    shootPid = -1;
    if (bShoot) bShoot.classList.remove('is-firing');
  }

  function cancelThrow(releaseG) {
    if (throwPid !== -1 && bThrow) {
      try { if (bThrow.hasPointerCapture && bThrow.hasPointerCapture(throwPid)) bThrow.releasePointerCapture(throwPid); } catch (_) {}
    }
    throwPid = -1;
    if (bThrow) bThrow.classList.remove('is-firing');
    if (throwHoldingG) {
      throwHoldingG = false;
      if (releaseG) dispatchRawKey('keyup', 'g', 'KeyG');
    }
  }

  /* 切后台 / 窗口失焦兜底：强制复位摇杆、连射定时器与投掷蓄力，杜绝人物自动跑或一直开枪 */
  function forceResetControls() {
    stopShoot();
    cancelThrow(true);
    knifePid = -1;
    if (root && root._resetJoy) root._resetJoy();
    if (api && api.onJoyRelease) api.onJoyRelease();
  }

  function ensureBlurGuards() {
    if (blurGuardBound) return;
    blurGuardBound = true;
    window.addEventListener('blur', forceResetControls);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) forceResetControls();
    });
  }

  function ensureTaskToggle() {
    const hud = document.getElementById('hud');
    const tasks = document.getElementById('tasks');
    if (!hud || !tasks || document.getElementById('sk-m-taskbtn')) return;
    taskBtn = document.createElement('button');
    taskBtn.id = 'sk-m-taskbtn';
    taskBtn.type = 'button';
    taskBtn.textContent = '任务 ▾';
    taskBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    taskBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const html = document.documentElement;
      const open = html.dataset.tasksOpen === '1';
      if (open) delete html.dataset.tasksOpen;
      else html.dataset.tasksOpen = '1';
      taskBtn.textContent = open ? '任务 ▾' : '收起 ▴';
    });
    hud.insertBefore(taskBtn, tasks);
  }

  function mount(hostApi) {
    api = hostApi;
    syncHtmlFlags();
    ensureTaskToggle();
    ensureBlurGuards();
    if (root) {
      const host = document.getElementById('v3-root');
      if (host && root.parentNode !== host) host.appendChild(root);
      return;
    }

    root = document.createElement('div');
    root.id = 'sk-touch';
    root.innerHTML = `
      <div id="sk-joy-zone"><div id="sk-joy-base"><div id="sk-joy-knob"></div></div></div>
      <div id="sk-t-sys">
        <button id="sk-t-map" type="button" class="sk-tsys" aria-label="地图"><svg viewBox="0 0 24 24">${ICO.map}</svg></button>
        <button id="sk-t-mute" type="button" class="sk-tsys" aria-label="静音"><svg id="sk-t-mute-ico" viewBox="0 0 24 24">${ICO.soundOn}</svg></button>
        <button id="sk-t-pause" type="button" class="sk-tsys" aria-label="暂停"><svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></button>
      </div>
      <div id="sk-t-ctx"></div>
      <button id="sk-t-use" type="button" class="sk-tbtn dim"><svg id="sk-t-use-ico" viewBox="0 0 24 24">${ICO.def}</svg><span id="sk-t-use-lbl">交互</span></button>
      <button id="sk-t-shoot" type="button" class="sk-tbtn is-gold hide"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><span>开火</span></button>
      <button id="sk-t-reload" type="button" class="sk-tbtn is-cyan hide"><span id="sk-t-reload-badge" class="sk-tbadge"></span><svg viewBox="0 0 24 24">${ICO.reload}</svg><span>换弹</span></button>
      <button id="sk-t-swap" type="button" class="sk-tbtn is-cyan hide"><span id="sk-t-swap-badge" class="sk-tbadge">2</span><svg viewBox="0 0 24 24">${ICO.swap}</svg><span id="sk-t-swap-lbl">副枪</span></button>
      <button id="sk-t-throw" type="button" class="sk-tbtn is-amber hide"><span id="sk-t-throw-badge" class="sk-tbadge"></span><svg viewBox="0 0 24 24">${ICO.throwable}</svg><span id="sk-t-throw-lbl">手雷</span></button>
      <button id="sk-t-knife" type="button" class="sk-tbtn is-red hide"><svg viewBox="0 0 24 24"><path d="M19 5L9 15l-4 4 4-1 10-10a2.1 2.1 0 0 0 0-3z"/><path d="M12 12l2 2"/></svg><span>出刀</span></button>
      <button id="sk-t-report" type="button" class="sk-tbtn dim"><svg viewBox="0 0 24 24"><path d="M12 4v9"/><circle cx="12" cy="17.5" r="1.2" fill="currentColor" stroke="none"/></svg><span>报告</span></button>
      <button id="sk-t-sabot" type="button" class="sk-tbtn is-amber hide"><svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg><span>破坏</span></button>
    `;
    (document.getElementById('v3-root') || document.body).appendChild(root);

    joyZone = document.getElementById('sk-joy-zone');
    joyBase = document.getElementById('sk-joy-base');
    joyKnob = document.getElementById('sk-joy-knob');
    bUse = document.getElementById('sk-t-use');
    bUseIco = document.getElementById('sk-t-use-ico');
    bUseLbl = document.getElementById('sk-t-use-lbl');
    bShoot = document.getElementById('sk-t-shoot');
    bReload = document.getElementById('sk-t-reload');
    bReloadBadge = document.getElementById('sk-t-reload-badge');
    bSwap = document.getElementById('sk-t-swap');
    bSwapLbl = document.getElementById('sk-t-swap-lbl');
    bSwapBadge = document.getElementById('sk-t-swap-badge');
    bThrow = document.getElementById('sk-t-throw');
    bThrowLbl = document.getElementById('sk-t-throw-lbl');
    bThrowBadge = document.getElementById('sk-t-throw-badge');
    bKnife = document.getElementById('sk-t-knife');
    bReport = document.getElementById('sk-t-report');
    bSabot = document.getElementById('sk-t-sabot');
    ctxBox = document.getElementById('sk-t-ctx');
    bMuteIco = document.getElementById('sk-t-mute-ico');

    // 左侧单轨浮动摇杆（用 pointer 事件统一兼容触摸与触控笔；半透明玻璃态 + 柔和死区曲线）
    const maxR = 40;
    joyZone.addEventListener('pointerdown', (e) => {
      if (joy.active) return;
      e.preventDefault(); e.stopPropagation();
      touchMode = true;
      syncHtmlFlags();
      joy.active = true; joy.id = e.pointerId;
      joy.cx = e.clientX; joy.cy = e.clientY;
      const zr = joyZone.getBoundingClientRect();
      joyBase.style.left = (e.clientX - zr.left - 48) + 'px';
      joyBase.style.top = (e.clientY - zr.top - 48) + 'px';
      joyBase.style.bottom = 'auto';
      joyBase.style.opacity = '0.72';
      try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (!joy.active || e.pointerId !== joy.id) return;
      e.preventDefault();
      let dx = e.clientX - joy.cx, dy = e.clientY - joy.cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      if (d > 4) {
        const mag = Math.min(1, (d - 4) / (maxR - 4));
        const nx = dx / d, ny = dy / d;
        joy.vx = nx * mag; joy.vy = ny * mag;
        joy.ang = Math.atan2(ny, nx);
      } else {
        joy.vx = 0; joy.vy = 0;
      }
    });
    const resetJoyVisual = () => {
      joy.active = false; joy.id = -1; joy.vx = 0; joy.vy = 0;
      joyKnob.style.transform = 'translate(0,0)';
      joyBase.style.left = ''; joyBase.style.top = ''; joyBase.style.bottom = '';
      joyBase.style.opacity = '';
    };
    const endJoy = (e) => {
      if (!joy.active || (e && e.pointerId !== joy.id)) return;
      resetJoyVisual();
      if (api && api.onJoyRelease) api.onJoyRelease();
    };
    root._resetJoy = resetJoyVisual;
    joyZone.addEventListener('pointerup', endJoy);
    joyZone.addEventListener('pointercancel', endJoy);

    // 按钮按下即响应（pointerdown 直接触发，零 300ms 延迟、不会被拖动吞掉）
    const bindAction = (el, fn) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        vibe(10);
        fn();
      });
    };
    bindAction(bUse, () => api && api.interact());
    bindAction(bReport, () => api && api.report());
    bindAction(bSabot, () => api && api.sabotage());
    bindAction(bReload, () => dispatchGameKey('r', 'KeyR', 'reload'));
    bindAction(bSwap, () => dispatchGameKey(swapTargetKey, swapTargetCode, 'swapWeapon'));
    bindAction(document.getElementById('sk-t-map'), () => {
      const html = document.documentElement;
      if (html.dataset.mapOpen === '1') delete html.dataset.mapOpen;
      else html.dataset.mapOpen = '1';
    });
    bindAction(document.getElementById('sk-t-pause'), () => api && api.pause());
    bindAction(document.getElementById('sk-t-mute'), () => {
      if (!api) return;
      const on = api.toggleMute();
      bMuteIco.innerHTML = on ? ICO.soundOn : ICO.soundOff;
    });

    // 开火键：按住即刻首发射击 + 110ms 连射轮询（实际射速仍由武器冷却严格控制），拖动 >8px 实时转枪口
    bShoot.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      stopShoot();
      shootPid = e.pointerId;
      shootSx = e.clientX;
      shootSy = e.clientY;
      try { bShoot.setPointerCapture(shootPid); } catch (_) {}
      bShoot.classList.add('is-firing');
      vibe(12);
      if (api && api.shoot) api.shoot(false);
      shootTimer = setInterval(() => {
        if (shootPid === -1) { stopShoot(); return; }
        if (api && api.shoot) api.shoot(true);
      }, 110);
    });
    bShoot.addEventListener('pointermove', (e) => {
      if (e.pointerId !== shootPid) return;
      const dx = e.clientX - shootSx, dy = e.clientY - shootSy;
      if (Math.hypot(dx, dy) > 8 && api && api.aimAt) {
        api.aimAt(Math.atan2(dy, dx));
      }
    });
    const endShoot = (e) => {
      if (e && e.pointerId !== shootPid) return;
      stopShoot();
    };
    bShoot.addEventListener('pointerup', endShoot);
    bShoot.addEventListener('pointercancel', endShoot);
    bShoot.addEventListener('lostpointercapture', endShoot);

    // 投掷物键：自动切至可用道具栏位 + 按住蓄力拖动瞄准 + 松手投出（复用 G / 3-5 现有逻辑）
    bThrow.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      cancelThrow(false);
      throwPid = e.pointerId;
      throwSx = e.clientX;
      throwSy = e.clientY;
      try { bThrow.setPointerCapture(throwPid); } catch (_) {}
      bThrow.classList.add('is-firing');
      vibe(12);
      if (!curThrowPlan.isBioHero && curThrowPlan.needSlotSwitch && curThrowPlan.slotKey) {
        dispatchGameKey(curThrowPlan.slotKey, curThrowPlan.slotCode, null, 25);
      }
      if (api && typeof api.throwItem === 'function') {
        api.throwItem();
      } else {
        throwHoldingG = true;
        dispatchRawKey('keydown', 'g', 'KeyG');
      }
    });
    bThrow.addEventListener('pointermove', (e) => {
      if (e.pointerId !== throwPid) return;
      const dx = e.clientX - throwSx, dy = e.clientY - throwSy;
      if (Math.hypot(dx, dy) > 8 && api && api.aimAt) {
        api.aimAt(Math.atan2(dy, dx));
      }
    });
    const endThrow = (e) => {
      if (e && e.pointerId !== throwPid) return;
      cancelThrow(true);
    };
    bThrow.addEventListener('pointerup', endThrow);
    bThrow.addEventListener('pointercancel', endThrow);
    bThrow.addEventListener('lostpointercapture', endThrow);

    // 出刀键：保留原有轻点沿当前面朝方向立刻出手、按住拖动实时旋转面朝扇区、松手出手手感
    let knifeSx = 0, knifeSy = 0;
    bKnife.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      knifePid = e.pointerId; knifeSx = e.clientX; knifeSy = e.clientY;
      try { bKnife.setPointerCapture(knifePid); } catch (_) {}
    });
    bKnife.addEventListener('pointermove', (e) => {
      if (e.pointerId !== knifePid) return;
      const dx = e.clientX - knifeSx, dy = e.clientY - knifeSy;
      if (Math.hypot(dx, dy) > 8 && api && api.aimAt) {
        api.aimAt(Math.atan2(dy, dx));
      }
    });
    bKnife.addEventListener('pointerup', (e) => {
      if (e.pointerId !== knifePid) return;
      knifePid = -1;
      vibe(14);
      if (api && api.attack) api.attack();
    });
    bKnife.addEventListener('pointercancel', () => { knifePid = -1; });
  }

  function sync(G, info) {
    if (!root) return;
    ensureTaskToggle();
    if (!isMobileDevice() || !G || G.meet || G.over || G.paused || G.inspect || G.camView || G.wheel || G.sabPick || G.pipePick ||
        (global.SKMiniGame && SKMiniGame.isOpen()) || (global.SKSettings && SKSettings.isOpen()) ||
        (global.SKBackpackOverlay && SKBackpackOverlay.isOpen())) {
      root.classList.remove('on');
      delete document.documentElement.dataset.mapOpen;
      if (joy.active || shootPid !== -1 || throwPid !== -1) forceResetControls();
      return;
    }
    root.classList.add('on');
    const now = performance.now();
    if (now - lastSync < 100) return;
    lastSync = now;

    const me = G.me;
    const isSpec = !!G.spectMode;
    const combat = isCombatMode(G);
    const aliveReady = !!(me && me.alive && !me.downed && !me.detained && !isSpec);
    const isAlien = !!(me && me.alien && !me.ghost && !isSpec);
    const canGhostSab = !!(me && me.alien && me.ghost && !G.alienGhostSabUsed && !isSpec);
    const isRifleMode = !!(global.SKWeaponEcon && SKWeaponEcon.isRifleMode && SKWeaponEcon.isRifleMode(G));
    const isBioHero = !!(G.bioMode && me && !me.alien && me._brawlUlt);
    const hasRifle = !!(aliveReady && (isBioHero || (isRifleMode && !(G.bioMode && me.alien))));
    const items = (info && info.items) || [];
    const nearBody = !!(info && info.nearBody);
    const dragging = !!(me && me.drag != null);
    const canShoot = !!(aliveReady && (hasRifle || (me && me.bullet > 0)));
    const hasMed = !!(me && me.medkit > 0 && me.alive && !me.downed && !isSpec);
    const showKnife = !!(isAlien && aliveReady && G.extMode !== 'control' && G.extMode !== 'demolition' && G.extMode !== 'escort');

    // 同步左上任务折叠胶囊进度数字
    if (taskBtn && me && me.tasks) {
      const open = document.documentElement.dataset.tasksOpen === '1';
      taskBtn.textContent = open
        ? '收起 ▴'
        : `任务 ${Math.min(me.tIdx || 0, me.tasks.length)}/${me.tasks.length} ▾`;
    }

    let lbl = '交互', ico = ICO.def, cls = ' dim';
    if (!isSpec && items.length > 1) {
      lbl = '选择'; ico = ICO.multi; cls = ' is-gold pulse';
    } else if (!isSpec && items.length === 1) {
      const id = String(items[0].id || '');
      if (id.includes('breaker')) { lbl = '拉闸'; ico = ICO.breaker; cls = ' is-amber pulse'; }
      else if (id.includes('cam')) { lbl = '监控'; ico = ICO.cam; cls = ' is-cyan pulse'; }
      else if (id.includes('pipe')) { lbl = '管道'; ico = ICO.pipe; cls = ' is-violet pulse'; }
      else if (id.includes('qual')) { lbl = '领单'; ico = ICO.task; cls = ' is-gold pulse'; }
      else if (id.includes('supply')) { lbl = '补给'; ico = ICO.task; cls = ' is-cyan pulse'; }
      else if (id.includes('fix')) { lbl = '抢修'; ico = ICO.breaker; cls = ' is-amber pulse'; }
      else { lbl = '维修'; ico = ICO.task; cls = ' is-gold pulse'; }
    }
    bUse.className = 'sk-tbtn' + cls + (isSpec ? ' hide' : '');
    bUseLbl.textContent = lbl;
    bUseIco.innerHTML = ico;

    bShoot.classList.toggle('hide', !canShoot);
    if (!canShoot && shootPid !== -1) stopShoot();

    /* 换弹键（R）：持枪时显示，弹匣未满且有备弹时高亮并展示剩余弹药角标 */
    if (hasRifle) {
      const spec = (global.SKWeaponEcon && SKWeaponEcon.getRifleSpec) ? SKWeaponEcon.getRifleSpec(G, me) : null;
      const magMax = (spec && spec.magMax) || 20;
      const infRes = !!(spec && spec.infiniteReserve) || isBioHero;
      const mag = me._rifleMag | 0;
      const res = me._rifleReserve | 0;
      const relT = Math.max(0, me._rifleReloadT || 0);
      const canReload = relT <= 0 && mag < magMax && (infRes || res > 0);
      bReloadBadge.textContent = relT > 0
        ? (relT.toFixed(1) + 's')
        : (infRes ? (mag + '/∞') : (mag + '/' + res));
      let rCls = 'sk-tbtn';
      if (relT > 0) rCls += ' is-amber';
      else if (canReload) rCls += (mag <= 0 ? ' is-gold pulse' : ' is-gold');
      else rCls += ' is-cyan dim';
      bReload.className = rCls;
    } else {
      bReload.className = 'sk-tbtn is-cyan hide';
    }

    /* 主副武器切换键（1/2）：仅在多武器步枪模式下显示 */
    const showSwap = !!(aliveReady && isRifleMode && !isBioHero && !(G.bioMode && me.alien));
    if (showSwap) {
      const onPistol = me._weaponSlot === 2;
      swapTargetKey = onPistol ? '1' : '2';
      swapTargetCode = onPistol ? 'Digit1' : 'Digit2';
      bSwapLbl.textContent = onPistol ? '步枪' : '手枪';
      bSwapBadge.textContent = swapTargetKey;
      bSwap.className = 'sk-tbtn ' + (onPistol ? 'is-gold' : 'is-cyan');
    } else {
      bSwap.className = 'sk-tbtn is-cyan hide';
    }

    /* 投掷物 / 战术道具键（3/4/5 或 G）：持有投掷物或生化英雄手雷时动态浮现，无道具时隐藏 */
    if (aliveReady && isBioHero) {
      const nCD = Math.max(0, me._bioHeroNadeCD || 0);
      curThrowPlan = { isBioHero: true, slotKey: '', slotCode: '', needSlotSwitch: false };
      bThrowLbl.textContent = '手雷';
      bThrowBadge.textContent = nCD > 0 ? (Math.ceil(nCD) + 's') : '就绪';
      bThrow.className = 'sk-tbtn ' + (nCD > 0 ? 'dim' : 'is-amber');
    } else if (aliveReady) {
      const bag = me._throwBag || {};
      const heldT = me._throwType || 'grenade';
      const fallbackNade = me._nadeAmmo != null ? (me._nadeAmmo | 0) : (me._ctrlNades | 0);
      const cntOf = (tid) => {
        if (bag[tid] != null) return Math.max(0, bag[tid] | 0);
        if (tid === 'flash' && me._flashAmmo != null) return Math.max(0, me._flashAmmo | 0);
        if (tid === 'smoke' && me._smokeAmmo != null) return Math.max(0, me._smokeAmmo | 0);
        return heldT === tid ? Math.max(0, fallbackNade) : 0;
      };
      const slotMap = { 3: 'grenade', 4: 'molotov', 5: 'smoke' };
      const preferTid = slotMap[me._activeSlot] || heldT;
      const order = [preferTid, 'grenade', 'molotov', 'smoke', 'flash'];
      let pickedTid = '';
      let pickedCnt = 0;
      for (let i = 0; i < order.length; i++) {
        const tid = order[i];
        if (!THROW_META[tid]) continue;
        const c = cntOf(tid);
        if (c > 0) { pickedTid = tid; pickedCnt = c; break; }
      }
      if (pickedTid && pickedCnt > 0) {
        const meta = THROW_META[pickedTid];
        const needSwitch = (me._throwType !== pickedTid) || (String(me._activeSlot || '') !== meta.key);
        curThrowPlan = { isBioHero: false, slotKey: meta.key, slotCode: meta.code, needSlotSwitch: needSwitch };
        bThrowLbl.textContent = meta.label;
        bThrowBadge.textContent = String(pickedCnt);
        bThrow.className = 'sk-tbtn is-amber';
      } else {
        bThrow.className = 'sk-tbtn is-amber hide';
        if (throwPid !== -1) cancelThrow(true);
      }
    } else {
      bThrow.className = 'sk-tbtn is-amber hide';
      if (throwPid !== -1) cancelThrow(true);
    }

    bKnife.classList.toggle('hide', !showKnife);
    bSabot.classList.toggle('hide', combat || !(isAlien || canGhostSab));

    /* 报告按钮：纯交战/娱乐模式彻底隐藏；仅推理模式保留 */
    const hideReport = combat || isSpec || !me || !me.alive || me.downed;
    bReport.classList.toggle('hide', hideReport);
    if (!hideReport) {
      bReport.className = nearBody ? 'sk-tbtn is-gold pulse' : 'sk-tbtn dim';
    }

    const downedSelf = !!(me && me.alive && me.downed && !me.detained && me.medkit > 0 && me.draggedBy == null && !(me.doing > 0) && !isSpec);
    const ctxKey = `${isSpec}|${dragging}|${nearBody}|${hasMed}|${downedSelf}`;
    if (ctxKey !== lastCtxKey) {
      lastCtxKey = ctxKey;
      ctxBox.innerHTML = '';
      if (!isSpec && me && me.alive && (!me.downed || downedSelf)) {
        const mk = (txt, bd, col, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'sk-tpill';
          b.style.borderColor = bd;
          b.style.color = col;
          b.textContent = txt;
          b.addEventListener('pointerdown', (e) => {
            e.preventDefault(); e.stopPropagation();
            vibe(10);
            fn();
          });
          ctxBox.appendChild(b);
        };
        if (downedSelf) {
          mk('自救', 'rgba(63,191,140,.65)', SKPal.greenBright, () => api && api.rescue());
        } else if (dragging) {
          mk('放下', 'rgba(237,187,99,.62)', SKPal.sandBright, () => api && api.drag());
        } else if (nearBody) {
          mk('搜尸', 'rgba(143,166,192,.45)', SKPal.n100, () => api && api.search());
          mk('拖拽', 'rgba(237,187,99,.52)', SKPal.sandBright, () => api && api.drag());
          if (hasMed) mk('施救', 'rgba(63,191,140,.58)', SKPal.greenBright, () => api && api.rescue());
        }
      }
    }
  }

  function unmount() {
    forceResetControls();
    if (root) root.classList.remove('on');
    joy.active = false; joy.vx = 0; joy.vy = 0;
  }

  global.SKTouch = {
    mount,
    sync,
    unmount,
    isTouchMode: () => isMobileDevice(),
    getJoy: () => (joy.active && (joy.vx !== 0 || joy.vy !== 0) ? joy : null)
  };
})(window);

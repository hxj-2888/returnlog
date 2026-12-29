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
    soundOff: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>'
  };

  let root = null, joyBase = null, joyKnob = null, joyZone = null;
  let bUse = null, bUseIco = null, bUseLbl = null;
  let bShoot = null, bKnife = null, bReport = null, bSabot = null, ctxBox = null, bMuteIco = null;
  let taskBtn = null;
  let api = null;
  let touchMode = false;
  let joy = { active: false, id: -1, cx: 0, cy: 0, vx: 0, vy: 0, ang: 0 };
  let lastSync = 0, lastCtxKey = '';
  let lastNegCheck = -9999;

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
      <button id="sk-t-shoot" type="button" class="sk-tbtn is-cyan hide"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><span>开枪</span></button>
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

    // 出刀 / 开枪键：轻点沿当前面朝方向立刻出手，按住拖动实时旋转面朝扇区/射程锥、松手出手
    const bindAimAction = (el, onFire) => {
      let pid = -1, sx = 0, sy = 0;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        pid = e.pointerId; sx = e.clientX; sy = e.clientY;
        try { el.setPointerCapture(pid); } catch (_) {}
      });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.hypot(dx, dy) > 8 && api && api.aimAt) {
          api.aimAt(Math.atan2(dy, dx));
        }
      });
      const finish = (e) => {
        if (e.pointerId !== pid) return;
        pid = -1;
        vibe(14);
        onFire();
      };
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', () => { pid = -1; });
    };
    bindAimAction(bShoot, () => api && api.shoot && api.shoot());
    bindAimAction(bKnife, () => api && api.attack && api.attack());
  }

  function sync(G, info) {
    if (!root) return;
    ensureTaskToggle();
    if (!isMobileDevice() || !G || G.meet || G.over || G.paused || G.inspect || G.camView || G.wheel || G.sabPick || G.pipePick ||
        (global.SKMiniGame && SKMiniGame.isOpen()) || (global.SKSettings && SKSettings.isOpen())) {
      root.classList.remove('on');
      delete document.documentElement.dataset.mapOpen;
      if (joy.active && root._resetJoy) root._resetJoy();
      return;
    }
    root.classList.add('on');
    const now = performance.now();
    if (now - lastSync < 100) return;
    lastSync = now;

    const me = G.me;
    const isSpec = !!G.spectMode;
    const isAlien = !!(me && me.alien && !me.ghost && !isSpec);
    const canGhostSab = !!(me && me.alien && me.ghost && !G.alienGhostSabUsed && !isSpec);
    const items = (info && info.items) || [];
    const nearBody = !!(info && info.nearBody);
    const dragging = !!(me && me.drag != null);
    const hasBullet = !!(me && me.bullet > 0 && me.alive && !me.downed && !isSpec);
    const hasMed = !!(me && me.medkit > 0 && me.alive && !me.downed && !isSpec);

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

    bShoot.classList.toggle('hide', !hasBullet);
    bKnife.classList.toggle('hide', !isAlien);
    bSabot.classList.toggle('hide', !(isAlien || canGhostSab));
    bReport.classList.toggle('hide', isSpec || !me || !me.alive || me.downed);
    if (nearBody) {
      bReport.className = 'sk-tbtn is-gold pulse';
    } else if (!bReport.classList.contains('hide')) {
      bReport.className = 'sk-tbtn dim';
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
          mk('自救', 'rgba(63,191,140,.65)', '#7FE3B4', () => api && api.rescue());
        } else if (dragging) {
          mk('放下', 'rgba(240,198,116,.62)', '#F0C674', () => api && api.drag());
        } else if (nearBody) {
          mk('搜尸', 'rgba(143,166,192,.45)', '#C9DCF0', () => api && api.search());
          mk('拖拽', 'rgba(240,198,116,.52)', '#F0C674', () => api && api.drag());
          if (hasMed) mk('施救', 'rgba(63,191,140,.58)', '#7FE3B4', () => api && api.rescue());
        }
      }
    }
  }

  function unmount() {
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

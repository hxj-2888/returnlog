/* =============================================================
 * SKLobbyWalk · 可自由走动实景飞船大厅（返航录 V2.5）
 * -------------------------------------------------------------
 * 职责：
 *   · 主页即实景飞船：进入首页即可用 WASD / 方向键 / 鼠标点击地面
 *     操作船员在全船 11 间舱室自由走动（直接复用 SKGeo 墙壁/掩体碰撞与 A* 寻路）
 *   · 圆桌 4 席 NPC + 中央全息沙盘（点击瞬移任意舱室）+ 全船功能终端（走近按 E 交互）
 *   · 100% 复用 js/main.js、js/ui/home.js、js/ui/tutorial.js 原生 DOM 契约，不侵入对局状态
 *   · 进入对局（#pick 隐藏）自动挂起动画与按键，退回主页自动恢复
 * ============================================================= */
(function (global) {
  'use strict';

  var M = global.SKMapData;
  var G = global.SKGeo;
  if (!M || !G) return;

  var ROOM_INFO = {
    bridge:    { title: '中央会议室', desc: 'WASD 走动 · 圆桌选模式 · 沙盘全船瞬移' },
    armory:    { title: '军械库',     desc: '按 E 切换战术与竞技模式' },
    med:       { title: '医疗间',     desc: '按 E 打开新手教程与图鉴' },
    cam:       { title: '监控室',     desc: '按 E 载入历史对局回放' },
    warehouse: { title: '仓库',       desc: '探险物资备战区 · 东接食堂' },
    engine:    { title: '引擎室',     desc: '动力核心舱段 · 重型涡轮区' },
    airlock:   { title: '气闸',       desc: '按 E 直接登船开局 · 上通生态舱' },
    ecosys:    { title: '生态舱',     desc: '氧气循环生态区 · 下通气闸' },
    power:     { title: '配电室',     desc: '全船电网总闸 · 断电核心' },
    transit:   { title: '食堂',       desc: '补给与撤离枢纽 · 四通八达' },
    fun:       { title: '娱乐室',     desc: '按 E 编辑本局 15 人名单' }
  };

  /* 圆桌 4 常驻剧情 NPC（全部位于圆桌与 6 把椅子外围的开阔过道，经 A* 寻路走动，彻底不踩不卡椅子） */
  var SEATS = [
    {
      id: 'social',
      name: '林默 · 经典推理',
      group: 'social',
      defaultMode: 'trio',
      crewFile: 'crew-02.webp',
      row: 0,
      pos: [57.8, 28.2],
      waypoints: [[57.8, 28.2], [59.4, 29.8], [56.8, 27.8], [59.2, 28.2]],
      rooms: ['bridge', 'ecosys', 'power', 'cam']
    },
    {
      id: 'tactical_pvp',
      name: '陈骁 · 竞技对抗',
      group: 'tactical',
      defaultMode: 'control',
      crewFile: 'crew-04.webp',
      row: 1,
      pos: [57.8, 37.6],
      waypoints: [[57.8, 37.6], [59.4, 34.4], [59.2, 37.8], [56.8, 38.0]],
      rooms: ['bridge', 'armory', 'med', 'fun']
    },
    {
      id: 'expedition',
      name: '苏岚 · 三合一探险',
      group: 'tactical',
      defaultMode: 'expedition',
      crewFile: 'crew-08.webp',
      row: 1,
      pos: [48.2, 37.6],
      waypoints: [[48.2, 37.6], [46.8, 34.4], [47.2, 38.0], [49.2, 38.0]],
      rooms: ['airlock', 'ecosys', 'warehouse', 'armory', 'transit']
    },
    {
      id: 'core_bio',
      name: '老周 · 守卫 / 生化',
      group: 'arcade',
      defaultMode: 'bio',
      crewFile: 'crew-12.webp',
      row: 0,
      pos: [48.2, 28.2],
      waypoints: [[48.2, 28.2], [46.8, 29.8], [49.2, 27.8], [47.2, 28.2]],
      rooms: ['bridge', 'fun', 'med', 'power']
    }
  ];

  /* 全船自主巡检船员：直接读取 SKMapData.points 26 个真实任务点，走到具体设备旁停步维修，兼作玩家任务点动态指引 */
  var AMBIENT_CREW_DEFS = [
    { id: 'amb-1', crewFile: 'crew-03.webp', name: '生态检修员', rooms: ['ecosys', 'airlock', 'med'] },
    { id: 'amb-2', crewFile: 'crew-05.webp', name: '动力轮机员', rooms: ['engine', 'power'] },
    { id: 'amb-3', crewFile: 'crew-06.webp', name: '监控值班员', rooms: ['cam', 'bridge', 'fun'] },
    { id: 'amb-4', crewFile: 'crew-09.webp', name: '军械技术员', rooms: ['armory', 'transit'] },
    { id: 'amb-5', crewFile: 'crew-10.webp', name: '仓储盘点员', rooms: ['warehouse', 'transit', 'airlock'] }
  ];

  /* 全船功能舱室地面交互终端（走近按 E 或直接点击触发） */
  var TERMINALS = [
    { id: 'term-med',     room: 'med',     label: '新手教程',   action: 'tutorial' },
    { id: 'term-cam',     room: 'cam',     label: '载入回放',   action: 'replay' },
    { id: 'term-armory',  room: 'armory',  label: '战术配置',   action: 'tactical' },
    { id: 'term-fun',     room: 'fun',     label: '本局名单',   action: 'roster' },
    { id: 'term-airlock', room: 'airlock', label: '气闸登船',   action: 'launch' }
  ];

  function resolveTerminals() {
    TERMINALS.forEach(function (t) {
      var r = M.rooms.find(function (rm) { return rm.id === t.room; });
      if (!r) return;
      var cx = r.rect[0] + r.rect[2] * 0.5;
      var cy = r.rect[1] + r.rect[3] * 0.5;
      var p = G.nearestFree(cx, cy);
      t.x = p[0];
      t.y = p[1];
    });
  }
  resolveTerminals();

  var HOLO = { x: 53.0, y: 32.98, r: 2.18 };
  var SPAWN = G.nearestFree(53.0, 38.4);

  /* 初始化 4 名剧情 NPC 的动态行走状态（走 A* 路径避开所有椅子与圆桌掩体） */
  SEATS.forEach(function (s, idx) {
    var p0 = G.nearestFree(s.pos[0], s.pos[1]);
    s.x = p0[0];
    s.y = p0[1];
    s.facing = s.row;
    s.moving = false;
    s.walkT = idx * 1.7;
    s.wpIdx = 0;
    s.path = null;
    s.wait = 1.4 + idx * 0.9;
  });

  /* 初始化 5 名全船任务点巡检船员（按片区分配 SKMapData.points 真实任务点） */
  function pointsForRooms(rooms) {
    var set = {};
    rooms.forEach(function (r) { set[r] = true; });
    return (M.points || []).filter(function (pt) { return !!set[pt.room]; });
  }
  function standPosNear(x, y) {
    var offsets = [[0, 0.9], [0, -0.9], [0.9, 0], [-0.9, 0], [0.7, 0.7], [-0.7, 0.7]];
    for (var i = 0; i < offsets.length; i++) {
      var tx = x + offsets[i][0], ty = y + offsets[i][1];
      if (G.free(tx, ty)) return [tx, ty];
    }
    return G.nearestFree(x, y);
  }
  var ambientCrew = AMBIENT_CREW_DEFS.map(function (def, idx) {
    var pts = pointsForRooms(def.rooms);
    var firstPt = pts[0] || { x: SPAWN[0], y: SPAWN[1], label: '例行巡检', kind: 'normal', room: def.rooms[0] };
    var p0 = standPosNear(firstPt.x, firstPt.y);
    var im = new Image();
    im.src = 'assets/scene/crew/' + def.crewFile;
    return {
      id: def.id, name: def.name, rooms: def.rooms, points: pts, img: im,
      x: p0[0], y: p0[1], facing: 1, moving: false, walkT: idx * 2.1,
      ptIdx: 0, targetPt: firstPt, path: null,
      working: true, workDur: 4.5 + idx * 0.5, workLeft: 3.0 + idx * 0.6
    };
  });

  var pickEl = document.getElementById('pick');
  var canvas = document.getElementById('lobby-canvas');
  if (!pickEl || !canvas) return;
  var ctx = canvas.getContext('2d');

  var state = {
    active: true,
    px: SPAWN[0],
    py: SPAWN[1],
    facing: 1,       /* 0=down, 1=up, 2=idle, 3=left, 4=right */
    moving: false,
    walkT: 0,
    path: null,
    pathGoal: null,
    pathPulse: 0,
    teleportPulse: 0,
    camX: 53.0,
    camY: 33.4,
    camScale: 36,
    targetScale: 36,
    curRoomId: 'bridge',
    hoverRoomId: null,
    hoverSeatId: null,
    hoverTermId: null,
    nearPrompt: null,
    activeSeatId: 'social',
    keys: {},
    toastTimer: 0,
    dlg: null,       /* { kind:'npc'|'tour', seatId, idx, fullText, shown, timer } */
    tour: null,      /* { active, idx, guidePath, lastRoom } */
    guide: { moved: false, talked: false, holo: false, dismissed: false }
  };

  try {
    if (global.localStorage && localStorage.getItem('rl_lobby_guide_done') === '1') {
      state.guide.dismissed = true;
    }
  } catch (_) {}

  function syncGuideUI() {
    var box = document.getElementById('lobby-guide');
    if (!box) return;
    if (state.guide.dismissed) { box.hidden = true; return; }
    box.hidden = false;
    var items = {
      move: state.guide.moved,
      talk: state.guide.talked,
      holo: state.guide.holo
    };
    Object.keys(items).forEach(function (k) {
      var li = box.querySelector('[data-guide-step="' + k + '"]');
      if (li) li.classList.toggle('done', !!items[k]);
    });
  }
  function markGuide(key) {
    if (state.guide[key]) return;
    state.guide[key] = true;
    syncGuideUI();
    if (state.guide.moved && state.guide.talked && state.guide.holo) {
      showToast('登船引导完成 · 随时可点击「进入舱段」开局');
    }
  }

  /* ---------------- 预加载底图与船员精灵 ---------------- */
  var baseImg = new Image();
  var baseReady = false;
  baseImg.onload = function () { baseReady = true; };
  baseImg.src = 'assets/scene/v4/base-lit.webp';

  var playerImg = new Image();
  playerImg.src = 'assets/scene/crew/crew-01.webp';

  var crewImgs = {};
  SEATS.forEach(function (s) {
    var im = new Image();
    im.onload = function () { crewImgs[s.id] = im; };
    im.src = 'assets/scene/crew/' + s.crewFile;
  });

  /* ---------------- 电影级 2.5D 人物立体光影引擎（剪影长投影 + 双层接触 AO + 环境边光） ---------------- */
  var shadowSheetCache = {};
  function getShadowSheet(im) {
    if (!im || !im.complete || !im.naturalWidth) return null;
    var key = im.src;
    if (shadowSheetCache[key]) return shadowSheetCache[key];
    var c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    var g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#030710';
    g.fillRect(0, 0, c.width, c.height);
    shadowSheetCache[key] = c;
    return c;
  }

  function drawGroundedSprite(im, col, row, spx, spy, wx, wy, s, moving, walkT, alpha) {
    var BOX_W = 1.84, BOX_H = 3.067;
    var fw = im.naturalWidth / 4, fh = im.naturalHeight / 5;
    var dw = BOX_W * s, dh = BOX_H * s;
    var stride = moving ? Math.abs(Math.sin(walkT * 9)) : 0;
    var bob = moving ? (-stride * 0.08 * s) : 0;
    var footY = spy + 0.06 * s;

    ctx.save();
    /* 1. 方向性真实人形剪影长投影（靠近中央圆桌时背向圆桌光源投射，其他舱室按统一顶斜光源投射） */
    var sh = getShadowSheet(im);
    if (sh) {
      var skewX = 0.42, scaleY = 0.34;
      var dxH = wx - HOLO.x, dyH = wy - HOLO.y;
      var distH = Math.hypot(dxH, dyH);
      if (distH < 10.5 && distH > 0.5) {
        /* 背向圆桌中央光源的动态投影斜率 */
        skewX = Math.max(-0.72, Math.min(0.72, (dxH / distH) * 0.62));
        scaleY = 0.30 + Math.max(0, (dyH / distH) * 0.10);
      }
      ctx.save();
      ctx.globalAlpha = (alpha != null ? alpha : 1) * 0.34;
      ctx.translate(spx, footY);
      ctx.transform(1, 0, skewX, -scaleY, 0, 0);
      ctx.drawImage(sh, col * fw, row * fh, fw, fh, -dw * 0.5, -dh * 0.86, dw, dh);
      ctx.restore();
    }

    /* 2. 双层环境光遮蔽接触暗影（Contact AO，把双脚焊死在钢板上） */
    var aoScale = 1 - stride * 0.08;
    var aoOuter = ctx.createRadialGradient(spx, footY, 0.04 * s, spx, footY, 0.62 * s * aoScale);
    aoOuter.addColorStop(0, 'rgba(2, 5, 11, 0.64)');
    aoOuter.addColorStop(0.52, 'rgba(3, 7, 14, 0.32)');
    aoOuter.addColorStop(1, 'rgba(3, 7, 14, 0)');
    ctx.fillStyle = aoOuter;
    ctx.save();
    ctx.translate(spx, footY);
    ctx.scale(1, 0.38);
    ctx.beginPath();
    ctx.arc(0, 0, 0.62 * s * aoScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* 3. 人物本体绘制（带步伐起伏） */
    ctx.globalAlpha = alpha != null ? alpha : 1;
    ctx.drawImage(im, col * fw, row * fh, fw, fh, spx - dw * 0.5, spy - dh * 0.86 + bob, dw, dh);

    /* 4. 顶部微弱轮廓受光 + 靠近全息圆桌时的环境青蓝反光融合 */
    ctx.globalCompositeOperation = 'screen';
    var rimG = ctx.createRadialGradient(spx, spy - dh * 0.66 + bob, 0.04 * s, spx, spy - dh * 0.50 + bob, 0.58 * s);
    var nearHolo = Math.hypot(wx - HOLO.x, wy - HOLO.y) < 8.0;
    rimG.addColorStop(0, nearHolo ? 'rgba(155, 228, 255, 0.16)' : 'rgba(225, 238, 255, 0.10)');
    rimG.addColorStop(1, 'rgba(120, 200, 240, 0)');
    ctx.fillStyle = rimG;
    ctx.beginPath();
    ctx.arc(spx, spy - dh * 0.55 + bob, 0.58 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  var dpr = Math.min(global.devicePixelRatio || 1, 2);
  function defaultScale() {
    return Math.max(24, Math.min(46, Math.min(global.innerWidth / 24, global.innerHeight / 15)));
  }
  function resize() {
    dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(global.innerWidth * dpr);
    canvas.height = Math.floor(global.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.targetScale = defaultScale();
  }
  global.addEventListener('resize', resize);
  resize();
  state.camScale = state.targetScale;

  function wxToScreen(wx, wy) {
    return [
      global.innerWidth * 0.5 + (wx - state.camX) * state.camScale,
      global.innerHeight * 0.48 + (wy - state.camY) * state.camScale
    ];
  }
  function screenToWx(sx, sy) {
    return [
      state.camX + (sx - global.innerWidth * 0.5) / state.camScale,
      state.camY + (sy - global.innerHeight * 0.48) / state.camScale
    ];
  }

  function showToast(msg) {
    var el = document.getElementById('lobby-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------------- 浮层、剧情对话与 6 站游览模式统一管理 ---------------- */
  var DRAWER_IDS = ['lobby-pop-config', 'lobby-pop-tut', 'lobby-pop-roster', 'lobby-pop-sandbox', 'lobby-dlg'];
  function stopTypewriter() {
    if (state.dlg && state.dlg.timer) {
      clearInterval(state.dlg.timer);
      state.dlg.timer = 0;
    }
  }
  function closeAllDrawers(exceptId) {
    if (exceptId !== 'lobby-dlg') {
      stopTypewriter();
      state.dlg = null;
    }
    DRAWER_IDS.forEach(function (id) {
      if (id === exceptId) return;
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    var trig = document.getElementById('lobby-mode-trigger');
    var cfg = document.getElementById('lobby-pop-config');
    if (trig && cfg) {
      trig.setAttribute('aria-expanded', String(!cfg.hidden));
      var c = document.getElementById('lobby-drawer-caret');
      if (c) c.textContent = cfg.hidden ? '▴' : '▾';
    }
  }
  function toggleDrawer(id) {
    var el = document.getElementById(id);
    if (!el) return;
    var willOpen = el.hidden;
    closeAllDrawers(willOpen ? id : null);
    el.hidden = !willOpen;
    if (id === 'lobby-pop-config') {
      var trig = document.getElementById('lobby-mode-trigger');
      if (trig) trig.setAttribute('aria-expanded', String(willOpen));
      var c = document.getElementById('lobby-drawer-caret');
      if (c) c.textContent = willOpen ? '▾' : '▴';
    }
  }
  function openDrawer(id) {
    var el = document.getElementById(id);
    if (!el) return;
    closeAllDrawers(id);
    el.hidden = false;
    if (id === 'lobby-pop-config') {
      var trig = document.getElementById('lobby-mode-trigger');
      if (trig) trig.setAttribute('aria-expanded', 'true');
      var c = document.getElementById('lobby-drawer-caret');
      if (c) c.textContent = '▾';
    }
  }

  /* 同步底部摘要条（读取 main.js 维护的 .sel 状态，绝不自建第二套状态） */
  var MODE_NAMES = {
    trio: '经典局', classic: '盲鬼局', bio: '生化模式',
    expedition: '肉鸽探险', brawl: '人类守卫核心',
    control: '热点争夺', escort: '护送 VIP', extract: '暗舱搜打撤',
    escape: '黑夜逃生', boss: '头目围剿'
  };
  var GROUP_NAMES = { social: '社会推理', arcade: '生化娱乐', tactical: '硬核战术' };
  var ROLE_NAMES = { human: '人类', alien: '内鬼', spect: '旁观者', design: '设计者沙盒' };

  function syncDockSummary() {
    var grpBtn = pickEl.querySelector('[data-mode-group].sel');
    var grp = grpBtn ? grpBtn.getAttribute('data-mode-group') : 'social';
    var activePanel = pickEl.querySelector('[data-group-panel="' + grp + '"]');
    var modeBtn = (activePanel && activePanel.querySelector('[data-mode].sel')) || pickEl.querySelector('[data-mode].sel');
    var roleBtn = pickEl.querySelector('[data-role].sel');
    var mode = modeBtn ? modeBtn.getAttribute('data-mode') : 'trio';
    var role = roleBtn ? roleBtn.getAttribute('data-role') : 'human';

    var catEl = document.getElementById('lobby-drawer-cat');
    var subEl = document.getElementById('lobby-drawer-sub');
    if (catEl) catEl.textContent = GROUP_NAMES[grp] || '社会推理';
    var roleTxt = ROLE_NAMES[role] || '人类';
    if (roleBtn) {
      var bEl = roleBtn.querySelector('b');
      if (bEl && bEl.textContent) roleTxt = bEl.textContent.replace(/\s+/g, '');
    }
    if (subEl) subEl.textContent = (MODE_NAMES[mode] || mode) + ' · ' + roleTxt;

    /* 同步圆桌 4 席高亮 */
    if (mode === 'trio' || mode === 'classic') state.activeSeatId = 'social';
    else if (mode === 'control' || mode === 'escort') state.activeSeatId = 'tactical_pvp';
    else if (mode === 'expedition' || mode === 'extract' || mode === 'escape' || mode === 'boss') state.activeSeatId = 'expedition';
    else state.activeSeatId = 'core_bio';
  }

  function selectSeatMode(seat) {
    if (!seat) return;
    state.activeSeatId = seat.id;
    var grpBtn = pickEl.querySelector('[data-mode-group="' + seat.group + '"]');
    if (grpBtn) grpBtn.click();
    var mBtn = pickEl.querySelector('[data-mode="' + seat.defaultMode + '"]');
    if (mBtn) mBtn.click();
    syncDockSummary();
  }

  function setPortrait(imgEl, primarySrc, fallbackSrc) {
    if (!imgEl) return;
    imgEl.classList.remove('is-fallback');
    imgEl.onerror = function () {
      imgEl.onerror = null;
      if (fallbackSrc) {
        imgEl.classList.add('is-fallback');
        imgEl.src = fallbackSrc;
      }
    };
    imgEl.src = primarySrc || fallbackSrc || '';
  }

  function renderDlg(opts) {
    var box = document.getElementById('lobby-dlg');
    var img = document.getElementById('lobby-dlg-img');
    var nameEl = document.getElementById('lobby-dlg-name');
    var stepEl = document.getElementById('lobby-dlg-step');
    var textEl = document.getElementById('lobby-dlg-text');
    var actsEl = document.getElementById('lobby-dlg-acts');
    if (!box || !textEl || !actsEl) return;

    closeAllDrawers('lobby-dlg');
    box.hidden = false;
    setPortrait(img, opts.portrait, opts.fallbackCrew);
    if (nameEl) nameEl.textContent = opts.speaker || '';
    if (stepEl) stepEl.textContent = opts.step || '';

    stopTypewriter();
    var full = opts.text || '';
    state.dlg = { kind: opts.kind, seat: opts.seat || null, idx: opts.idx || 0, fullText: full, shown: 0, timer: 0 };
    textEl.textContent = '';
    state.dlg.timer = setInterval(function () {
      if (!state.dlg) return;
      state.dlg.shown = Math.min(full.length, state.dlg.shown + 2);
      textEl.textContent = full.slice(0, state.dlg.shown);
      if (state.dlg.shown >= full.length) stopTypewriter();
    }, 24);
    textEl.onclick = function () {
      if (state.dlg && state.dlg.shown < state.dlg.fullText.length) {
        stopTypewriter();
        state.dlg.shown = state.dlg.fullText.length;
        textEl.textContent = state.dlg.fullText;
      }
    };

    actsEl.innerHTML = '';
    (opts.buttons || []).forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dlg-btn' + (b.primary ? ' primary' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', b.onClick);
      actsEl.appendChild(btn);
    });
  }

  function openNpcDialogue(seat, lineIdx) {
    var story = global.SKLobbyStory && global.SKLobbyStory.npcs && global.SKLobbyStory.npcs[seat.id];
    selectSeatMode(seat);
    markGuide('talked');
    if (!story) {
      openDrawer('lobby-pop-config');
      return;
    }
    var idx = Math.max(0, Math.min(story.lines.length - 1, lineIdx || 0));
    var hasNext = idx < story.lines.length - 1;
    var btns = [];
    if (hasNext) {
      btns.push({
        label: story.choices[0] ? story.choices[0].label : '继续聊',
        onClick: function () { openNpcDialogue(seat, idx + 1); }
      });
    }
    btns.push({
      label: '开启全船游览模式',
      onClick: function () { markGuide('holo'); startTour(); }
    });
    if (seat.id === 'social') {
      btns.push({
        label: '1 分钟新手训练关',
        onClick: function () {
          closeAllDrawers();
          var b = document.getElementById('btn-tut-human');
          if (b) b.click();
        }
      });
    }
    btns.push({
      label: '跳过 · 直接选模式',
      primary: true,
      onClick: function () {
        closeAllDrawers();
        openDrawer('lobby-pop-config');
      }
    });
    renderDlg({
      kind: 'npc',
      seat: seat,
      idx: idx,
      speaker: story.name + ' · ' + story.title,
      step: (idx + 1) + ' / ' + story.lines.length,
      portrait: story.portrait,
      fallbackCrew: story.fallbackCrew,
      text: story.lines[idx],
      buttons: btns
    });
  }

  function updateTourGuidePath() {
    if (!state.tour || !state.tour.active) return;
    var stops = (global.SKLobbyStory && global.SKLobbyStory.tour) || [];
    var cur = stops[state.tour.idx];
    if (!cur) return;
    var r = M.rooms.find(function (rm) { return rm.id === cur.room; });
    if (!r) return;
    var dst = G.nearestFree(r.rect[0] + r.rect[2] * 0.5, r.rect[1] + r.rect[3] * 0.5);
    var p = G.astar(state.px, state.py, dst[0], dst[1]);
    state.tour.guidePath = p ? G.smoothPath(p) : null;
  }

  function showTourStop(idx) {
    var stops = (global.SKLobbyStory && global.SKLobbyStory.tour) || [];
    var stop = stops[idx];
    if (!stop) { endTour(true); return; }
    var bar = document.getElementById('lobby-tour-bar');
    var ttl = document.getElementById('lobby-tour-title');
    var tgt = document.getElementById('lobby-tour-target');
    var r = M.rooms.find(function (rm) { return rm.id === stop.room; });
    if (bar) bar.hidden = false;
    if (ttl) ttl.textContent = '游览模式 · ' + (idx + 1) + '/' + stops.length;
    if (tgt) tgt.textContent = '当前站：' + (r ? r.name : stop.room);

    var isLast = idx >= stops.length - 1;
    var nextStop = stops[idx + 1];
    var nextRoom = nextStop ? M.rooms.find(function (rm) { return rm.id === nextStop.room; }) : null;
    renderDlg({
      kind: 'tour',
      idx: idx,
      speaker: stop.speaker,
      step: '导览 ' + (idx + 1) + ' / ' + stops.length,
      portrait: stop.portrait,
      fallbackCrew: stop.fallbackCrew,
      text: stop.text,
      buttons: isLast ? [
        {
          label: '返回会议室并选模式',
          primary: true,
          onClick: function () {
            endTour(false);
            teleportToRoom('bridge');
            openDrawer('lobby-pop-config');
          }
        },
        {
          label: '留在舱内自由走动',
          onClick: function () { endTour(false); }
        }
      ] : [
        {
          label: '步行前往：' + (nextRoom ? nextRoom.name : '下一站'),
          onClick: function () {
            state.tour.idx = idx + 1;
            state.tour.arrived = false;
            closeAllDrawers();
            updateTourGuidePath();
            if (ttl) ttl.textContent = '游览模式 · ' + (state.tour.idx + 1) + '/' + stops.length;
            if (tgt) tgt.textContent = '请前往：' + (nextRoom ? nextRoom.name : '下一站');
          }
        },
        {
          label: '直接瞬移至下一站',
          onClick: function () {
            state.tour.idx = idx + 1;
            state.tour.arrived = true;
            teleportToRoom(nextStop.room);
            showTourStop(state.tour.idx);
          }
        },
        {
          label: '跳过游览 · 选模式',
          primary: true,
          onClick: function () {
            endTour(false);
            openDrawer('lobby-pop-config');
          }
        }
      ]
    });
  }

  function startTour() {
    var stops = (global.SKLobbyStory && global.SKLobbyStory.tour) || [];
    if (!stops.length) return;
    state.tour = { active: true, idx: 0, arrived: true, guidePath: null };
    if (state.curRoomId !== stops[0].room) teleportToRoom(stops[0].room);
    showTourStop(0);
  }

  function endTour(silent) {
    state.tour = null;
    var bar = document.getElementById('lobby-tour-bar');
    if (bar) bar.hidden = true;
    closeAllDrawers();
    if (!silent) showToast('已结束全船游览，随时自由探索或开局');
  }

  function activateSeat(seat) {
    if (!seat) return;
    openNpcDialogue(seat, 0);
  }

  function triggerAction(action) {
    if (action === 'tutorial') {
      toggleDrawer('lobby-pop-tut');
    } else if (action === 'roster') {
      toggleDrawer('lobby-pop-roster');
    } else if (action === 'sandbox') {
      toggleDrawer('lobby-pop-sandbox');
    } else if (action === 'replay') {
      closeAllDrawers();
      var rBtn = document.getElementById('home-replay');
      if (rBtn) rBtn.click();
    } else if (action === 'feedback') {
      closeAllDrawers();
      var fBtn = document.getElementById('btn-feedback');
      if (fBtn) fBtn.click();
    } else if (action === 'settings') {
      closeAllDrawers();
      var sBtn = document.getElementById('btn-settings');
      if (sBtn) sBtn.click();
    } else if (action === 'tactical') {
      var gBtn = pickEl.querySelector('[data-mode-group="tactical"]');
      if (gBtn) gBtn.click();
      syncDockSummary();
      openDrawer('lobby-pop-config');
    } else if (action === 'launch') {
      var go = document.getElementById('home-go');
      if (go && !go.disabled) go.click();
      else showToast('素材正在加载，请稍候');
    }
  }

  function teleportToRoom(roomId) {
    var r = M.rooms.find(function (rm) { return rm.id === roomId; });
    if (!r) return;
    var p = (roomId === 'bridge')
      ? SPAWN
      : G.nearestFree(r.rect[0] + r.rect[2] * 0.5, r.rect[1] + r.rect[3] * 0.5);
    state.px = p[0];
    state.py = p[1];
    state.path = null;
    state.pathGoal = null;
    state.teleportPulse = 1.0;
    updateRoomHUD();
    showToast('已传送至「' + r.name + '」');
  }

  function updateRoomHUD() {
    var r = G.roomAt(state.px, state.py);
    var rid = r ? r.id : null;
    var nameEl = document.getElementById('lobby-loc-name');
    var descEl = document.getElementById('lobby-loc-desc');
    var backWrap = document.getElementById('lobby-back-wrap');
    if (rid) {
      state.curRoomId = rid;
      var info = ROOM_INFO[rid] || { title: r.name, desc: '自由探索舱段' };
      if (nameEl) nameEl.textContent = info.title;
      if (descEl) descEl.textContent = '· ' + info.desc;
      if (backWrap) backWrap.hidden = (rid === 'bridge');
    } else {
      if (nameEl) nameEl.textContent = '舰船走廊';
      if (descEl) descEl.textContent = '· 连接各舱室通道';
      if (backWrap) backWrap.hidden = false;
    }
  }

  /* ---------------- 全息沙盘命中与绘制 ---------------- */
  function getHoloTransform(cx, cy, radius) {
    var sc = (radius * 1.66) / Math.max(M.bounds.w, M.bounds.h);
    return { scale: sc, ox: cx - M.bounds.w * 0.5 * sc, oy: cy - M.bounds.h * 0.5 * sc };
  }
  function hitTestHoloRoom(sx, sy) {
    var hp = wxToScreen(HOLO.x, HOLO.y);
    var hr = HOLO.r * state.camScale;
    if (Math.hypot(sx - hp[0], sy - hp[1]) > hr) return null;
    var tf = getHoloTransform(hp[0], hp[1], hr);
    var mx = (sx - tf.ox) / tf.scale, my = (sy - tf.oy) / tf.scale;
    for (var i = 0; i < M.rooms.length; i++) {
      if (G.inPoly(mx, my, M.rooms[i].poly)) return M.rooms[i];
    }
    for (var k = 0; k < M.rooms.length; k++) {
      var rk = M.rooms[k];
      if (mx >= rk.rect[0] - 2.2 && mx <= rk.rect[0] + rk.rect[2] + 2.2 &&
          my >= rk.rect[1] - 2.2 && my <= rk.rect[1] + rk.rect[3] + 2.2) return rk;
    }
    return null;
  }
  function hitTestSeat(sx, sy) {
    var w = screenToWx(sx, sy);
    for (var i = 0; i < SEATS.length; i++) {
      if (Math.hypot(w[0] - SEATS[i].x, w[1] - (SEATS[i].y - 0.6)) <= 1.55) return SEATS[i];
    }
    return null;
  }
  function hitTestTerminal(sx, sy) {
    var w = screenToWx(sx, sy);
    for (var i = 0; i < TERMINALS.length; i++) {
      var t = TERMINALS[i];
      if (t.x != null && Math.hypot(w[0] - t.x, w[1] - t.y) <= 1.6) return t;
    }
    return null;
  }

  /* ---------------- 空间铭牌 DOM（4 位圆桌 NPC） ---------------- */
  var tagsHost = document.getElementById('lobby-seat-tags');
  var tagEls = {};
  if (tagsHost) {
    SEATS.forEach(function (seat) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seat-tag';
      btn.textContent = seat.name;
      btn.addEventListener('click', function () { activateSeat(seat); });
      tagsHost.appendChild(btn);
      tagEls[seat.id] = btn;
    });
  }

  /* ---------------- 输入：WASD 实时行走 + 点击寻路 + E 交互 ---------------- */
  function isInputFocused() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = ae.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  function isLobbyVisible() {
    if (!pickEl) return false;
    if (pickEl.style.display === 'none' || pickEl.hidden) return false;
    if (global.SKMiniGame && global.SKMiniGame.isOpen && global.SKMiniGame.isOpen()) return false;
    var settings = document.getElementById('settings');
    var feedback = document.getElementById('feedback');
    var replay = document.getElementById('replay');
    if (settings && !settings.classList.contains('hide')) return false;
    if (feedback && !feedback.classList.contains('hide')) return false;
    if (replay && !replay.classList.contains('hide')) return false;
    return true;
  }

  function tryOpenTaskPreview(pt) {
    if (!pt || !global.SKMiniGame || !global.SKMiniGame.open) return;
    closeAllDrawers();
    state.keys = {};
    global.SKMiniGame.open('task', {
      label: pt.label,
      title: pt.label + ' · 大厅试做',
      tier: pt.kind === 'hard' ? 'hard' : 'normal',
      onDone: function () {
        showToast('试做完成：「' + pt.label + '」');
        setTimeout(ensureRunning, 60);
      },
      onCancel: function () {
        setTimeout(ensureRunning, 60);
      }
    });
  }

  global.addEventListener('keydown', function (ev) {
    if (!isLobbyVisible() || isInputFocused()) return;
    var k = ev.key.toLowerCase();
    if (k === 'w' || k === 'a' || k === 's' || k === 'd' ||
        k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright') {
      state.keys[k] = true;
      state.path = null;
      state.pathGoal = null;
      return;
    }
    if (k === 'e') {
      if (state.nearPrompt) {
        ev.preventDefault();
        if (state.nearPrompt.type === 'seat') activateSeat(state.nearPrompt.item);
        else if (state.nearPrompt.type === 'term') triggerAction(state.nearPrompt.item.action);
        else if (state.nearPrompt.type === 'task') tryOpenTaskPreview(state.nearPrompt.item);
      }
      return;
    }
    if (k === 'h') {
      ev.preventDefault();
      teleportToRoom('bridge');
      return;
    }
    if (k === 'escape') {
      closeAllDrawers();
    }
  });
  global.addEventListener('keyup', function (ev) {
    delete state.keys[ev.key.toLowerCase()];
  });
  global.addEventListener('blur', function () {
    state.keys = {};
  });

  canvas.addEventListener('mousemove', function (ev) {
    if (!isLobbyVisible()) return;
    var rect = canvas.getBoundingClientRect();
    var sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;
    var hr = hitTestHoloRoom(sx, sy);
    var hs = hr ? null : hitTestSeat(sx, sy);
    var ht = (hr || hs) ? null : hitTestTerminal(sx, sy);
    state.hoverRoomId = hr ? hr.id : null;
    state.hoverSeatId = hs ? hs.id : null;
    state.hoverTermId = ht ? ht.id : null;
    canvas.style.cursor = (hr || hs || ht) ? 'pointer' : 'crosshair';
  });

  canvas.addEventListener('click', function (ev) {
    if (!isLobbyVisible()) return;
    var rect = canvas.getBoundingClientRect();
    var sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;

    var hr = hitTestHoloRoom(sx, sy);
    if (hr) { markGuide('holo'); teleportToRoom(hr.id); return; }

    var hs = hitTestSeat(sx, sy);
    if (hs) { activateSeat(hs); return; }

    var ht = hitTestTerminal(sx, sy);
    if (ht) { triggerAction(ht.action); return; }

    /* 点击地面：关闭抽屉并用 A* 自动寻路走过去 */
    closeAllDrawers();
    var w = screenToWx(sx, sy);
    var dst = G.nearestFree(w[0], w[1]);
    var p = G.astar(state.px, state.py, dst[0], dst[1]);
    if (p && p.length) {
      state.path = G.smoothPath(p);
      state.pathGoal = dst;
      state.pathPulse = 1.0;
    }
  });

  /* 绑定 HUD 按钮与 main.js 联动 */
  var modeTrig = document.getElementById('lobby-mode-trigger');
  if (modeTrig) modeTrig.addEventListener('click', function () { toggleDrawer('lobby-pop-config'); });

  var backBtn = document.getElementById('lobby-back-bridge');
  if (backBtn) backBtn.addEventListener('click', function () { teleportToRoom('bridge'); });

  var tourTpBtn = document.getElementById('lobby-tour-tp');
  if (tourTpBtn) tourTpBtn.addEventListener('click', function () {
    if (!state.tour || !state.tour.active) return;
    var stops = (global.SKLobbyStory && global.SKLobbyStory.tour) || [];
    var stop = stops[state.tour.idx];
    if (!stop) return;
    state.tour.arrived = true;
    teleportToRoom(stop.room);
    showTourStop(state.tour.idx);
  });
  var tourExitBtn = document.getElementById('lobby-tour-exit');
  if (tourExitBtn) tourExitBtn.addEventListener('click', function () { endTour(false); });

  var guideCloseBtn = document.getElementById('lobby-guide-close');
  if (guideCloseBtn) guideCloseBtn.addEventListener('click', function () {
    state.guide.dismissed = true;
    try { if (global.localStorage) localStorage.setItem('rl_lobby_guide_done', '1'); } catch (_) {}
    syncGuideUI();
  });
  var guideTrainBtn = document.getElementById('lobby-guide-train');
  if (guideTrainBtn) guideTrainBtn.addEventListener('click', function () {
    var b = document.getElementById('btn-tut-human');
    if (b) b.click();
  });
  var guideTourBtn = document.getElementById('lobby-guide-tour');
  if (guideTourBtn) guideTourBtn.addEventListener('click', function () {
    markGuide('holo');
    startTour();
  });

  pickEl.querySelectorAll('[data-lobby-action]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      triggerAction(btn.getAttribute('data-lobby-action'));
    });
  });

  pickEl.querySelectorAll('[data-close-drawer]').forEach(function (btn) {
    btn.addEventListener('click', function () { closeAllDrawers(); });
  });

  /* 监听模式/身份切换后即时刷新底部摘要 */
  pickEl.addEventListener('click', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-mode-group],[data-mode],[data-role],[data-arcade-rule]')) {
      setTimeout(syncDockSummary, 0);
    }
  });
  global.addEventListener('sk:mode', function () { setTimeout(syncDockSummary, 0); });

  /* ---------------- 光学透叠全息沙盘（融入圆桌金属光环，零黑饼贴图感） ---------------- */
  function drawHoloShip(T, cx, cy, radius) {
    if (radius < 12) return;
    var tf = getHoloTransform(cx, cy, radius);
    var sc = tf.scale, ox = tf.ox, oy = tf.oy;
    var seat = SEATS.find(function (s) { return s.id === state.activeSeatId; });
    var hlSet = {};
    if (seat && seat.rooms) seat.rooms.forEach(function (id) { hlSet[id] = true; });

    ctx.save();
    /* 1. 轻柔径向光学投射底晕（完全透出底图圆桌材质，绝不糊不透明黑圆饼） */
    var projGrad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
    projGrad.addColorStop(0, 'rgba(32, 130, 175, 0.22)');
    projGrad.addColorStop(0.75, 'rgba(18, 72, 108, 0.16)');
    projGrad.addColorStop(1, 'rgba(10, 42, 68, 0.02)');
    ctx.fillStyle = projGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1.5, 0, Math.PI * 2);
    ctx.clip();

    /* 使用 screen 光学叠加让线条像全息光线漂浮在圆桌表面 */
    ctx.globalCompositeOperation = 'screen';

    /* 走廊光丝 */
    ctx.lineCap = 'butt';
    M.corridors.forEach(function (c) {
      ctx.beginPath();
      c.pts.forEach(function (p, i) {
        var px = ox + p[0] * sc, py = oy + p[1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = 'rgba(110, 210, 245, 0.30)';
      ctx.lineWidth = Math.max(1.2, M.scale.corridor_w * sc * 0.48);
      ctx.stroke();
    });

    /* 11 舱室全息线框 */
    var pulse = 0.5 + 0.5 * Math.sin(T * 2.6);
    var hoveredRoom = null;
    M.rooms.forEach(function (r) {
      var isHover = state.hoverRoomId === r.id;
      var isHl = !!hlSet[r.id];
      if (isHover) hoveredRoom = r;
      ctx.beginPath();
      r.poly.forEach(function (p, i) {
        var px = ox + p[0] * sc, py = oy + p[1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = isHover ? 'rgba(130,225,255,0.34)' : isHl ? ('rgba(100,205,245,' + (0.12 + pulse * 0.06).toFixed(3) + ')') : 'rgba(90,190,235,0.05)';
      ctx.strokeStyle = isHover ? 'rgba(220,250,255,0.95)' : isHl ? 'rgba(130,225,255,0.78)' : 'rgba(110,205,240,0.38)';
      ctx.lineWidth = isHover ? 1.6 : 0.95;
      ctx.fill();
      ctx.stroke();
    });

    /* 主角在沙盘上的实时光点 */
    var mx = ox + state.px * sc, my = oy + state.py * sc;
    ctx.fillStyle = '#F0C674';
    ctx.beginPath();
    ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
    ctx.fill();

    /* 全息水平光栅细纹 + 柔和扫描光带 */
    ctx.fillStyle = 'rgba(120, 220, 255, 0.045)';
    for (var sy = cy - radius; sy < cy + radius; sy += 4) {
      ctx.fillRect(cx - radius, sy, radius * 2, 1);
    }
    var scanY = cy - radius + ((T * 22) % (radius * 2));
    var scanG = ctx.createLinearGradient(0, scanY - 10, 0, scanY + 2);
    scanG.addColorStop(0, 'rgba(127, 211, 240, 0)');
    scanG.addColorStop(1, 'rgba(127, 211, 240, 0.24)');
    ctx.fillStyle = scanG;
    ctx.fillRect(cx - radius, scanY - 10, radius * 2, 12);
    ctx.restore();

    /* 2. 缓慢旋转的 4 段全息断弧光环（不再画硬死蓝圆框） */
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(T * 0.14);
    ctx.strokeStyle = 'rgba(127, 211, 240, 0.42)';
    ctx.lineWidth = 1.1;
    for (var a = 0; a < 4; a++) {
      var a0 = a * Math.PI * 0.5 + 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, radius - 1, a0, a0 + Math.PI * 0.32);
      ctx.stroke();
    }
    ctx.restore();

    if (hoveredRoom) {
      var info = ROOM_INFO[hoveredRoom.id] || { title: hoveredRoom.name, desc: '点击瞬移' };
      var rx = ox + (hoveredRoom.rect[0] + hoveredRoom.rect[2] * 0.5) * sc;
      var ry = oy + hoveredRoom.rect[1] * sc;
      ctx.font = '600 12px system-ui,"Microsoft YaHei",sans-serif';
      var tw = ctx.measureText(info.title + ' · 点击瞬移').width + 16;
      var bx = Math.round(rx - tw * 0.5), by = Math.round(ry - 30);
      ctx.fillStyle = '#0A1018';
      ctx.fillRect(bx, by, tw, 24);
      ctx.strokeStyle = 'rgba(127, 211, 240, 0.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, 24);
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info.title + ' · 点击瞬移', rx, by + 12);
    }
    ctx.restore();
  }

  function drawTerminals(T, s) {
    var pulse = 0.5 + 0.5 * Math.sin(T * 3.2);
    TERMINALS.forEach(function (t) {
      if (t.x == null) return;
      var sp = wxToScreen(t.x, t.y);
      if (sp[0] < -60 || sp[0] > global.innerWidth + 60 || sp[1] < -60 || sp[1] > global.innerHeight + 60) return;
      var isHover = state.hoverTermId === t.id;
      var isNear = state.nearPrompt && state.nearPrompt.type === 'term' && state.nearPrompt.item.id === t.id;
      var r = (isNear || isHover ? 0.62 : 0.48) * s;
      ctx.save();
      ctx.translate(sp[0], sp[1]);
      ctx.rotate(Math.PI * 0.25);
      ctx.strokeStyle = (isNear || isHover) ? '#F0C674' : ('rgba(127,211,240,' + (0.45 + pulse * 0.35).toFixed(2) + ')');
      ctx.fillStyle = (isNear || isHover) ? 'rgba(240,198,116,0.18)' : 'rgba(127,211,240,0.08)';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();

      ctx.save();
      ctx.font = '600 11px system-ui,"Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = (isNear || isHover) ? '#F0C674' : 'rgba(226,232,240,0.86)';
      ctx.fillText((isNear ? '[E] ' : '') + t.label, sp[0], sp[1] + r + 8);
      ctx.restore();
    });
  }

  function drawTaskPoints(T, s) {
    if (!M.points || !M.points.length) return;
    var activeTaskMap = {};
    ambientCrew.forEach(function (amb) {
      if (amb.working && amb.targetPt) activeTaskMap[amb.targetPt.label] = amb;
    });
    var pulse = 0.5 + 0.5 * Math.sin(T * 4.2);

    M.points.forEach(function (pt) {
      var sp = wxToScreen(pt.x, pt.y);
      if (sp[0] < -60 || sp[0] > global.innerWidth + 60 || sp[1] < -60 || sp[1] > global.innerHeight + 60) return;
      var worker = activeTaskMap[pt.label];
      var distP = Math.hypot(state.px - pt.x, state.py - pt.y);
      var isNear = state.nearPrompt && state.nearPrompt.type === 'task' && state.nearPrompt.item === pt;
      if (!worker && distP > 11.5) return;

      var isHard = pt.kind === 'hard';
      var col = isHard ? 'rgba(240, 198, 116,' : 'rgba(127, 211, 240,';
      var r = (isNear ? 0.52 : worker ? 0.44 : 0.30) * s;

      ctx.save();
      /* 正在被 NPC 维修时：绘制与局内同源的脉冲维修环 + 微弱校准火花 */
      if (worker || isNear) {
        ctx.strokeStyle = col + (0.42 + pulse * 0.45).toFixed(2) + ')';
        ctx.lineWidth = isNear ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.arc(sp[0], sp[1], r * (1.15 + pulse * 0.25), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.translate(sp[0], sp[1]);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = col + (isNear ? '0.32)' : worker ? '0.24)' : '0.12)');
      ctx.strokeStyle = col + (isNear ? '0.95)' : worker ? '0.82)' : '0.45)');
      ctx.lineWidth = 1.2;
      ctx.fillRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
      ctx.strokeRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
      ctx.restore();

      /* 火花微粒（仅 NPC 正在检修时闪烁） */
      if (worker) {
        ctx.save();
        for (var si = 0; si < 3; si++) {
          var ang = T * 5.2 + si * 2.1;
          var sr = (0.28 + ((T * 1.4 + si * 0.33) % 0.55)) * s;
          ctx.fillStyle = isHard ? 'rgba(240,198,116,0.75)' : 'rgba(140,225,255,0.75)';
          ctx.fillRect(sp[0] + Math.cos(ang) * sr - 1, sp[1] + Math.sin(ang) * sr - 1, 2.2, 2.2);
        }
        ctx.restore();
      }

      /* 靠近或正在检修时显示精炼任务点名牌 */
      if (isNear || distP < 5.5) {
        ctx.save();
        ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isNear ? '#F0C674' : (isHard ? 'rgba(240,198,116,0.84)' : 'rgba(200,232,248,0.78)');
        ctx.shadowColor = 'rgba(5,8,13,0.95)';
        ctx.shadowBlur = 3;
        ctx.fillText((isNear ? '[E] ' : '') + pt.label + (isHard ? ' · 高难' : ''), sp[0], sp[1] + r + 5);
        ctx.restore();
      }
    });
  }

  function drawActors(T, s) {
    var BOX_W = 1.84, BOX_H = 3.067;
    var actors = [];

    SEATS.forEach(function (seat) {
      actors.push({ kind: 'npc', y: seat.y, seat: seat });
    });
    ambientCrew.forEach(function (amb) {
      actors.push({ kind: 'amb', y: amb.y, amb: amb });
    });
    actors.push({ kind: 'player', y: state.py });
    actors.sort(function (a, b) { return a.y - b.y; });

    actors.forEach(function (a) {
      if (a.kind === 'amb') {
        var amb = a.amb;
        var asp = wxToScreen(amb.x, amb.y);
        if (asp[0] < -80 || asp[0] > global.innerWidth + 80 || asp[1] < -80 || asp[1] > global.innerHeight + 80) return;
        ctx.save();
        if (amb.img && amb.img.complete && amb.img.naturalWidth > 0) {
          var arow = amb.moving ? amb.facing : (amb.working ? amb.facing : 2);
          var acol = amb.moving ? (Math.floor(amb.walkT * 7.5) % 4) : (Math.floor(T * (amb.working ? 3.2 : 2)) % 4);
          drawGroundedSprite(amb.img, acol, arow, asp[0], asp[1], amb.x, amb.y, s, amb.moving, amb.walkT, 0.94);
        }
        /* NPC 正在维修任务点时：头顶显示极简工况短签 + 2px 哑光进度细条 */
        if (amb.working && amb.targetPt) {
          var pct = Math.max(0, Math.min(1, 1 - amb.workLeft / Math.max(0.5, amb.workDur)));
          var ly = asp[1] - BOX_H * s * 0.92;
          ctx.font = '500 10px system-ui,"Microsoft YaHei",sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(216, 234, 246, 0.86)';
          ctx.shadowColor = 'rgba(5,8,13,0.95)';
          ctx.shadowBlur = 3;
          ctx.fillText('检修 · ' + amb.targetPt.label, asp[0], ly - 4);
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(12, 18, 26, 0.82)';
          ctx.fillRect(asp[0] - 22, ly - 2, 44, 3);
          ctx.fillStyle = amb.targetPt.kind === 'hard' ? '#D4A959' : '#7FD3F0';
          ctx.fillRect(asp[0] - 22, ly - 2, Math.round(44 * pct), 3);
        }
        ctx.restore();
      } else if (a.kind === 'npc') {
        var seat = a.seat;
        var sp = wxToScreen(seat.x, seat.y);
        var isSel = seat.id === state.activeSeatId;
        var isHover = seat.id === state.hoverSeatId;
        var isNear = state.nearPrompt && state.nearPrompt.type === 'seat' && state.nearPrompt.item.id === seat.id;

        ctx.save();
        if (isSel || isHover || isNear) {
          var rad = (isSel || isNear ? 1.45 : 1.15) * s;
          var grad = ctx.createRadialGradient(sp[0], sp[1], 2, sp[0], sp[1], rad);
          grad.addColorStop(0, isNear ? 'rgba(240,198,116,0.28)' : 'rgba(127,211,240,0.24)');
          grad.addColorStop(1, 'rgba(127,211,240,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sp[0], sp[1], rad, 0, Math.PI * 2);
          ctx.fill();
        }
        var im = crewImgs[seat.id];
        if (im && im.complete && im.naturalWidth > 0) {
          var row = seat.moving ? seat.facing : (isNear ? seat.facing : 2);
          var col = seat.moving ? (Math.floor(seat.walkT * 7) % 4) : (Math.floor(T * 2.4) % 4);
          drawGroundedSprite(im, col, row, sp[0], sp[1], seat.x, seat.y, s, seat.moving, seat.walkT, (isSel || isHover || isNear) ? 1 : 0.94);
        }
        ctx.restore();

        var tag = tagEls[seat.id];
        if (tag) {
          var onScreen = sp[0] > -40 && sp[0] < global.innerWidth + 40 && sp[1] > -40 && sp[1] < global.innerHeight + 40;
          tag.style.display = onScreen ? '' : 'none';
          tag.classList.toggle('sel', isSel);
          tag.classList.toggle('hovered', isHover || isNear);
          tag.textContent = (isNear ? '[E] ' : '') + seat.name;
          if (onScreen) {
            var side = seat.x >= HOLO.x ? 1 : -1;
            var tsp = wxToScreen(seat.x + side * 2.0, seat.y - 1.35);
            tag.style.left = tsp[0] + 'px';
            tag.style.top = tsp[1] + 'px';
          }
        }
      } else {
        /* 玩家本体 */
        var psp = wxToScreen(state.px, state.py);
        ctx.save();
        /* 脚底定位圈 */
        ctx.strokeStyle = 'rgba(240, 198, 116, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(psp[0], psp[1] + 0.06 * s, 0.54 * s, 0.22 * s, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (playerImg.complete && playerImg.naturalWidth > 0) {
          var prow = state.moving ? state.facing : 2;
          var pcol = state.moving ? (Math.floor(state.walkT * 9) % 4) : (Math.floor(T * 2.5) % 4);
          drawGroundedSprite(playerImg, pcol, prow, psp[0], psp[1], state.px, state.py, s, state.moving, state.walkT, 1);
        }

        /* 玩家自定义名称牌 */
        var meInput = document.getElementById('home-name-me');
        var meName = (meInput && meInput.value.trim()) || '船员 01';
        ctx.font = '600 11.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#F0C674';
        ctx.shadowColor = 'rgba(5,8,13,0.95)';
        ctx.shadowBlur = 4;
        ctx.fillText(meName, psp[0], psp[1] - BOX_H * s * 0.88);
        ctx.restore();
      }
    });
  }

  function stepPhysics(dt) {
    var vx = 0, vy = 0;
    if (state.keys.w || state.keys.arrowup) vy -= 1;
    if (state.keys.s || state.keys.arrowdown) vy += 1;
    if (state.keys.a || state.keys.arrowleft) vx -= 1;
    if (state.keys.d || state.keys.arrowright) vx += 1;

    var speed = 7.6;
    state.moving = false;

    if (vx !== 0 || vy !== 0) {
      var len = Math.hypot(vx, vy);
      vx /= len; vy /= len;
      var nx = state.px + vx * speed * dt;
      var ny = state.py + vy * speed * dt;
      if (G.free(nx, state.py)) state.px = nx;
      if (G.free(state.px, ny)) state.py = ny;
      state.moving = true;
      if (Math.abs(vx) > Math.abs(vy)) state.facing = vx > 0 ? 4 : 3;
      else state.facing = vy > 0 ? 0 : 1;
    } else if (state.path && state.path.length) {
      var wp = state.path[0];
      var dx = wp[0] - state.px, dy = wp[1] - state.py;
      var d = Math.hypot(dx, dy);
      if (d <= speed * dt + 0.12) {
        state.px = wp[0];
        state.py = wp[1];
        state.path.shift();
        if (!state.path.length) state.pathGoal = null;
      } else {
        state.px += (dx / d) * speed * dt;
        state.py += (dy / d) * speed * dt;
        state.moving = true;
        if (Math.abs(dx) > Math.abs(dy)) state.facing = dx > 0 ? 4 : 3;
        else state.facing = dy > 0 ? 0 : 1;
      }
    }

    if (state.moving) {
      state.walkT += dt;
      markGuide('moved');
    }

    /* 4 名剧情 NPC 在圆桌外圈开阔通道经 A* 寻路自然踱步（绝不踩/卡椅子），玩家靠近或对话时立即停步转向 */
    SEATS.forEach(function (seat) {
      var distP = Math.hypot(state.px - seat.x, state.py - seat.y);
      var talkingToMe = state.dlg && state.dlg.seat && state.dlg.seat.id === seat.id;
      if (distP < 2.6 || talkingToMe) {
        seat.moving = false;
        var dxp = state.px - seat.x, dyp = state.py - seat.y;
        if (Math.abs(dxp) > Math.abs(dyp)) seat.facing = dxp > 0 ? 4 : 3;
        else seat.facing = dyp > 0 ? 0 : 1;
        return;
      }
      if (seat.wait > 0) {
        seat.wait -= dt;
        seat.moving = false;
        return;
      }
      if (!seat.path || !seat.path.length) {
        seat.wpIdx = (seat.wpIdx + 1) % seat.waypoints.length;
        var tgt = G.nearestFree(seat.waypoints[seat.wpIdx][0], seat.waypoints[seat.wpIdx][1]);
        var p = G.astar(seat.x, seat.y, tgt[0], tgt[1]);
        seat.path = p ? G.smoothPath(p) : null;
        if (!seat.path || !seat.path.length) { seat.wait = 2.0; return; }
      }
      var wp = seat.path[0];
      var dx = wp[0] - seat.x, dy = wp[1] - seat.y;
      var d = Math.hypot(dx, dy);
      var spd = 1.85;
      if (d <= spd * dt + 0.08) {
        seat.x = wp[0]; seat.y = wp[1];
        seat.path.shift();
        if (!seat.path.length) {
          seat.moving = false;
          seat.wait = 2.4 + Math.random() * 2.6;
        }
      } else {
        seat.x += (dx / d) * spd * dt;
        seat.y += (dy / d) * spd * dt;
        seat.moving = true;
        seat.walkT += dt;
        if (Math.abs(dx) > Math.abs(dy)) seat.facing = dx > 0 ? 4 : 3;
        else seat.facing = dy > 0 ? 0 : 1;
      }
    });

    /* 5 名巡检船员在 26 个真实任务点间自主 A* 寻路 + 停步维修演示 */
    ambientCrew.forEach(function (amb) {
      if (!amb.points || !amb.points.length) return;
      if (amb.working) {
        amb.moving = false;
        amb.workLeft -= dt;
        if (amb.targetPt) {
          var dxt = amb.targetPt.x - amb.x, dyt = amb.targetPt.y - amb.y;
          if (Math.abs(dxt) > Math.abs(dyt)) amb.facing = dxt > 0 ? 4 : 3;
          else amb.facing = dyt > 0 ? 0 : 1;
        }
        if (amb.workLeft <= 0) {
          amb.working = false;
          amb.ptIdx = (amb.ptIdx + 1) % amb.points.length;
          amb.targetPt = amb.points[amb.ptIdx];
          var dst = standPosNear(amb.targetPt.x, amb.targetPt.y);
          var p = G.astar(amb.x, amb.y, dst[0], dst[1]);
          amb.path = p ? G.smoothPath(p) : null;
        }
        return;
      }
      if (!amb.path || !amb.path.length) {
        amb.working = true;
        amb.workDur = 4.5 + Math.random() * 2.5;
        amb.workLeft = amb.workDur;
        return;
      }
      var wp = amb.path[0];
      var dx = wp[0] - amb.x, dy = wp[1] - amb.y;
      var d = Math.hypot(dx, dy);
      var spd = 3.1;
      if (d <= spd * dt + 0.1) {
        amb.x = wp[0]; amb.y = wp[1];
        amb.path.shift();
        if (!amb.path.length) {
          amb.moving = false;
          amb.working = true;
          amb.workDur = 4.5 + Math.random() * 2.5;
          amb.workLeft = amb.workDur;
        }
      } else {
        amb.x += (dx / d) * spd * dt;
        amb.y += (dy / d) * spd * dt;
        amb.moving = true;
        amb.walkT += dt;
        if (Math.abs(dx) > Math.abs(dy)) amb.facing = dx > 0 ? 4 : 3;
        else amb.facing = dy > 0 ? 0 : 1;
      }
    });

    if (state.pathPulse > 0) state.pathPulse = Math.max(0, state.pathPulse - dt * 1.4);
    if (state.teleportPulse > 0) state.teleportPulse = Math.max(0, state.teleportPulse - dt * 1.8);

    /* 镜头柔和跟随主角（在中央会议室时略偏向圆桌中心，让全息沙盘始终构图舒展） */
    var camTx = state.px, camTy = state.py;
    if (Math.hypot(state.px - 53.0, state.py - 33.5) < 8.5) {
      camTx = state.px * 0.45 + 53.0 * 0.55;
      camTy = state.py * 0.45 + 33.2 * 0.55;
    }
    var k = Math.min(1, dt * 6.5);
    state.camX += (camTx - state.camX) * k;
    state.camY += (camTy - state.camY) * k;
    state.camScale += (state.targetScale - state.camScale) * k;

    /* 探测最近交互实体 */
    var best = null, bestD = 2.6;
    SEATS.forEach(function (seat) {
      var d = Math.hypot(state.px - seat.x, state.py - seat.y);
      if (d < bestD) { bestD = d; best = { type: 'seat', item: seat, label: '按 E 与「' + seat.name + '」对话' }; }
    });
    TERMINALS.forEach(function (t) {
      if (t.x == null) return;
      var d = Math.hypot(state.px - t.x, state.py - t.y);
      if (d < bestD) { bestD = d; best = { type: 'term', item: t, label: '按 E ' + t.label }; }
    });
    if (!best && M.points) {
      var taskBestD = 2.2;
      M.points.forEach(function (pt) {
        var d = Math.hypot(state.px - pt.x, state.py - pt.y);
        if (d < taskBestD) {
          taskBestD = d;
          best = { type: 'task', item: pt, label: '按 E 试做任务「' + pt.label + '」' };
        }
      });
    }
    state.nearPrompt = best;

    var promptEl = document.getElementById('lobby-interact-tip');
    if (promptEl) {
      if (best) {
        promptEl.textContent = best.label;
        promptEl.hidden = false;
      } else {
        promptEl.hidden = true;
      }
    }
    updateRoomHUD();

    /* 游览模式：实时更新地面引导线，走到目标舱室自动弹出解说 */
    if (state.tour && state.tour.active && !state.tour.arrived) {
      var stops = (global.SKLobbyStory && global.SKLobbyStory.tour) || [];
      var targetStop = stops[state.tour.idx];
      if (targetStop && state.curRoomId === targetStop.room) {
        state.tour.arrived = true;
        state.tour.guidePath = null;
        showTourStop(state.tour.idx);
      } else if (state.moving) {
        updateTourGuidePath();
      }
    }
  }

  var lastNow = performance.now();
  var rafId = 0;

  function frame(now) {
    if (!isLobbyVisible()) {
      rafId = 0;
      state.keys = {};
      return;
    }
    var dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    var T = now * 0.001;

    stepPhysics(dt);

    ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);
    var s = state.camScale;

    /* 1. 绘制 2.5D 完整飞船实景底图 */
    if (baseReady) {
      var p0 = wxToScreen(0, 0);
      ctx.drawImage(baseImg, p0[0], p0[1], M.bounds.w * s, M.bounds.h * s);
    }

    /* 2. 绘制寻路落点、游览引导虚线与传送特效 */
    if (state.tour && state.tour.active && state.tour.guidePath && state.tour.guidePath.length) {
      ctx.save();
      ctx.beginPath();
      var sp0 = wxToScreen(state.px, state.py);
      ctx.moveTo(sp0[0], sp0[1]);
      state.tour.guidePath.forEach(function (pt) {
        var sp = wxToScreen(pt[0], pt[1]);
        ctx.lineTo(sp[0], sp[1]);
      });
      ctx.strokeStyle = 'rgba(127, 211, 240, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -T * 42;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (state.pathGoal) {
      var gp = wxToScreen(state.pathGoal[0], state.pathGoal[1]);
      var r = (0.35 + (1 - state.pathPulse) * 0.35) * s;
      ctx.save();
      ctx.translate(gp[0], gp[1]);
      ctx.rotate(Math.PI * 0.25);
      ctx.strokeStyle = 'rgba(127,211,240,0.75)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-r * 0.5, -r * 0.5, r, r);
      ctx.restore();
    }
    if (state.teleportPulse > 0) {
      var tp = wxToScreen(state.px, state.py);
      ctx.save();
      ctx.strokeStyle = 'rgba(127,211,240,' + state.teleportPulse.toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tp[0], tp[1], (1.8 - state.teleportPulse * 1.2) * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    /* 3. 中央全息战术沙盘 */
    var hp = wxToScreen(HOLO.x, HOLO.y);
    drawHoloShip(T, hp[0], hp[1], HOLO.r * s);

    /* 4. 全船功能舱室交互终端与 26 真实任务点维修提示 */
    drawTerminals(T, s);
    drawTaskPoints(T, s);

    /* 5. Z-sort 船员与主角 */
    drawActors(T, s);

    /* 6. 极克制四周暗角 */
    var vig = ctx.createRadialGradient(
      global.innerWidth * 0.5, global.innerHeight * 0.48, Math.min(global.innerWidth, global.innerHeight) * 0.35,
      global.innerWidth * 0.5, global.innerHeight * 0.48, Math.max(global.innerWidth, global.innerHeight) * 0.72
    );
    vig.addColorStop(0, 'rgba(5,8,13,0)');
    vig.addColorStop(1, 'rgba(5,8,13,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, global.innerWidth, global.innerHeight);

    rafId = requestAnimationFrame(frame);
  }

  function ensureRunning() {
    if (!rafId && isLobbyVisible()) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  }

  /* 监听 #pick 与设置/回放/反馈显隐，退出对局自动恢复走动 */
  var mo = new MutationObserver(ensureRunning);
  mo.observe(pickEl, { attributes: true, attributeFilter: ['style', 'hidden', 'class'] });
  ['settings', 'feedback', 'replay'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  });

  /* 暴露调试与测试接口 */
  global.SKLobbyWalk = Object.freeze({
    getPlayer: function () { return { x: state.px, y: state.py, room: state.curRoomId }; },
    teleport: teleportToRoom,
    syncDock: syncDockSummary,
    openDrawer: openDrawer,
    closeAllDrawers: closeAllDrawers,
    talkTo: function (seatId) {
      var s = SEATS.find(function (x) { return x.id === seatId; });
      if (s) openNpcDialogue(s, 0);
    },
    startTour: startTour,
    endTour: endTour
  });

  syncDockSummary();
  syncGuideUI();
  updateRoomHUD();
  ensureRunning();
})(window);

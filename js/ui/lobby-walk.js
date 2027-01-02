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
    bridge:    { title: '中央会议室', desc: '' },
    armory:    { title: '军械库',     desc: '战术与竞技模式区' },
    med:       { title: '医疗间',     desc: '新手教程与图鉴舱' },
    cam:       { title: '监控室',     desc: '历史对局回放终端' },
    warehouse: { title: '仓库',       desc: '探险物资备战区 · 东接食堂' },
    engine:    { title: '引擎室',     desc: '动力核心舱段 · 重型涡轮区' },
    airlock:   { title: '气闸',       desc: '登船出征舱 · 上通生态舱' },
    ecosys:    { title: '生态舱',     desc: '氧气循环生态区 · 下通气闸' },
    power:     { title: '配电室',     desc: '全船电网总闸 · 断电核心' },
    transit:   { title: '食堂',       desc: '补给与撤离枢纽 · 四通八达' },
    fun:       { title: '娱乐室',     desc: '本局 15 人名单终端' }
  };

  /* 圆桌常驻剧情 NPC（按分甲板真源 SKLobbyStory.npcsForDeck 过滤：map1 伊泽/老周/Astra，map2 Kesa/老周/Astra） */
  var SEATS = [
    {
      id: 'social',
      name: '伊泽 · 舰桥大副',
      group: 'deck1',
      defaultMode: 'trio',
      crewFile: 'crew-02.webp',
      row: 0,
      pos: [57.8, 28.2],
      waypoints: [[57.8, 28.2], [59.4, 29.8], [56.8, 27.8], [59.2, 28.2]],
      rooms: ['bridge', 'ecosys', 'power', 'cam']
    },
    {
      id: 'tactical_pvp',
      name: 'Kesa · 下层战区',
      group: 'deck2',
      defaultMode: 'control',
      crewFile: 'crew-04.webp',
      row: 1,
      pos: [57.8, 37.6],
      waypoints: [[57.8, 37.6], [59.4, 34.4], [59.2, 37.8], [56.8, 38.0]],
      rooms: ['bridge', 'armory', 'med', 'fun']
    },
    {
      id: 'expedition',
      name: 'Astra · 气闸联络',
      group: 'both',
      defaultMode: 'expedition',
      crewFile: 'crew-08.webp',
      row: 1,
      pos: [48.2, 37.6],
      waypoints: [[48.2, 37.6], [46.8, 34.4], [47.2, 38.0], [49.2, 38.0]],
      rooms: ['airlock', 'ecosys', 'warehouse', 'armory', 'transit']
    },
    {
      id: 'core_bio',
      name: '老周 · 生态与防化',
      group: 'both',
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

  /* 2027-01-01 大厅精简：地面功能终端 / 圆桌全息沙盘点击瞬移 / 重型升降梯交互 / 游览条
     保持精简开关；圆桌 NPC 对话、铭牌与走近情境气泡走独立开关保持开启 */
  var LOBBY_INTERACTABLES_ENABLED = false;
  var LOBBY_NPC_DIALOG_ENABLED = true;
  function interactablesOn() { return LOBBY_INTERACTABLES_ENABLED === true; }
  function npcDialogOn() { return LOBBY_NPC_DIALOG_ENABLED === true; }

  /* 全船功能舱室地面交互终端（走近按 E 或直接点击触发） */
  var TERMINALS = [
    { id: 'term-med',     room: 'med',     short: '教程', label: '新手教程', desc: '1 分钟实战训练与图鉴', iconIdx: 0, action: 'tutorial' },
    { id: 'term-cam',     room: 'cam',     short: '回放', label: '载入回放', desc: '查看历史对局时间轴', iconIdx: 1, action: 'replay' },
    { id: 'term-armory',  room: 'armory',  short: '战术', label: '战术配置', desc: '热点 / 爆破 / 护送模式', iconIdx: 2, action: 'tactical' },
    { id: 'term-fun',     room: 'fun',     short: '名单', label: '本局名单', desc: '自定义船员与 AI 名字', iconIdx: 3, action: 'roster' },
    { id: 'term-airlock', room: 'airlock', short: '气闸', label: '气闸登船', desc: '立即按当前配置出击', iconIdx: 4, action: 'launch' }
  ];
  var TERMINAL_BY_ROOM = {};
  TERMINALS.forEach(function (t) { TERMINAL_BY_ROOM[t.room] = t; });

  /* 对话正文按当前甲板读取（老周/Astra 分甲板台词）；与 barks / modePrompt 同一套门面 */
  function getNpcLines(seatId) {
    var ST = global.SKLobbyStory;
    if (ST && typeof ST.npcLines === 'function') return ST.npcLines(seatId, currentMapId());
    var npc = ST && ST.npcs && ST.npcs[seatId];
    return (npc && Array.isArray(npc.lines)) ? npc.lines : [];
  }

  /* 圆桌 NPC 走近（<= 3.5 米）头顶气泡：按当前甲板从 SKLobbyStory.npcBarks(id, mapId) 读取（老周/Astra 分甲板） */
  function getNpcBarks(seatId) {
    var ST = global.SKLobbyStory;
    if (ST && typeof ST.npcBarks === 'function') return ST.npcBarks(seatId, currentMapId());
    var npc = ST && ST.npcs && ST.npcs[seatId];
    return (npc && Array.isArray(npc.barks)) ? npc.barks : [];
  }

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

  var HOLO = { x: 53.0, y: 33.0, r: 2.48, ryRatio: 0.84 };
  var SPAWN = G.nearestFree(53.0, 38.4);

  /* 双层甲板大厅空间预设（圆桌全息沙盘 / 出生点 / 西侧重型垂直升降梯 / 圆桌 NPC 安全落位） */
  var LOBBY_MAP_PRESETS = {
    map1: {
      holo: { x: 53.0, y: 33.0, r: 2.48, ryRatio: 0.84 },
      spawn: [53.0, 38.4],
      tunnel: {
        x: 32.2, y: 33.0, visualX: 31.0, visualY: 33.0, exitX: 34.6, exitY: 33.0,
        deckFrom: 'DECK 01', deckTo: 'DECK 02', nextMapId: 'map2', targetName: '下层工业甲板'
      },
      /* 上层甲板仅站伊泽 / 老周 / Astra（Kesa 仅下层战区出现） */
      seats: {
        social:     { pos: [57.8, 28.2], waypoints: [[57.8, 28.2], [59.4, 29.8], [56.8, 27.8], [59.2, 28.2]] },
        expedition: { pos: [48.2, 37.6], waypoints: [[48.2, 37.6], [46.8, 34.4], [47.2, 38.0], [49.2, 38.0]] },
        core_bio:   { pos: [48.2, 28.2], waypoints: [[48.2, 28.2], [46.8, 29.8], [49.2, 27.8], [47.2, 28.2]] }
      }
    },
    map2: {
      holo: { x: 51.98, y: 39.15, r: 2.52, ryRatio: 1.0 },
      spawn: [51.8, 44.6],
      tunnel: {
        x: 20.4, y: 61.0, visualX: 20.4, visualY: 61.0, exitX: 25.8, exitY: 60.5,
        deckFrom: 'DECK 02', deckTo: 'DECK 01', nextMapId: 'map1', targetName: '返航号 · DECK 01'
      },
      /* 下层战区站 Kesa / 老周 / Astra（老周 deck:'both' 上下两层同时出现，伊泽留守上层甲板） */
      seats: {
        tactical_pvp: { pos: [55.7, 44.4], waypoints: [[55.7, 44.4], [58.4, 41.6], [53.8, 45.2]] },
        expedition:   { pos: [47.2, 44.9], waypoints: [[47.2, 44.9], [45.0, 41.6], [49.4, 45.2]] },
        core_bio:     { pos: [47.2, 34.0], waypoints: [[47.2, 34.0], [45.4, 36.2], [48.8, 33.4], [46.2, 36.0]] }
      }
    }
  };
  var RELEASE = global.SKRelease || null;
  function releasePeerLabel() {
    if (!RELEASE) return '';
    return RELEASE.id === 'deck1' ? '前往下层战区' : '返回上层舰岛';
  }
  function openReleasePeer() {
    if (!RELEASE || !RELEASE.peerUrl) return false;
    var url = String(RELEASE.peerUrl);
    try {
      var w = global.open(url, '_blank', 'noopener');
      if (!w && global.location) global.location.href = url;
    } catch (_) {
      if (global.location) global.location.href = url;
    }
    return true;
  }

  function currentMapId() {
    if (RELEASE && RELEASE.mapId) return String(RELEASE.mapId);
    if (M && M.id) return M.id;
    var cur = (global.SKMaps && typeof global.SKMaps.current === 'function') ? global.SKMaps.current() : null;
    return (cur && cur.id) || 'map1';
  }
  function getActivePreset(mapId) {
    return LOBBY_MAP_PRESETS[mapId || currentMapId()] || LOBBY_MAP_PRESETS.map1;
  }
  /* 按 SKLobbyStory.npcsForDeck 分甲板过滤 NPC 站位（map1: 伊泽/老周/Astra，map2: Kesa/Astra） */
  function seatAllowedOnMap(seatOrId, mapId) {
    var id = (typeof seatOrId === 'string') ? seatOrId : (seatOrId && seatOrId.id);
    if (!id) return false;
    var mid = mapId || currentMapId();
    if (global.SKLobbyStory && typeof global.SKLobbyStory.npcsForDeck === 'function') {
      var allowed = global.SKLobbyStory.npcsForDeck(mid);
      if (allowed.indexOf(id) < 0) return false;
    }
    var preset = LOBBY_MAP_PRESETS[mid];
    if (preset && preset.seats && !preset.seats[id]) return false;
    return true;
  }
  function activeSeats(mapId) {
    return SEATS.filter(function (s) { return seatAllowedOnMap(s, mapId); });
  }
  function getActiveTunnel() {
    var p = getActivePreset();
    return p ? p.tunnel : null;
  }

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
    hoverTunnel: false,
    nearPrompt: null,
    activeSeatId: 'social',
    keys: {},
    toastTimer: 0,
    tunnelBusy: false,
    tunnelCooldownUntil: 0,
    pendingTunnelTransfer: false,
    dlg: null,       /* { kind:'npc'|'tour', seatId, idx, fullText, shown, timer } */
    flow: null,      /* NPC 实时对话选模式状态：{ seatId, mode, qIdx } */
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
    var walkHint = pickEl.querySelector('.hud-walk-hint');
    if (!box) return;
    if (state.guide.dismissed) {
      box.hidden = true;
      if (walkHint) walkHint.hidden = false;
      return;
    }
    box.hidden = false;
    /* 引导卡可见时隐藏正下方重复的按键提示条，关闭引导卡后自动恢复 */
    if (walkHint) walkHint.hidden = true;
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

  /* ---------------- Tier 1 核心资源预加载（极简进度条，100% 后立即自动淡出进大厅） ---------------- */
  var BOOT_TIPS = [
    '返航号档案 · 全船共 11 间连通舱室，善用监控室与配电室视野掌控局势',
    '操作提示 · 在大厅可按 WASD 或点击地面自由走动，按 E 与船员或终端交互',
    '垂直升降 · 中央会议室西墙外侧设有重型垂直升降梯，走近即可下潜至「下层工业甲板（DECK 02）」',
    '航行日志 · 遇到断电警报时，优先结伴前往配电室合闸并留意走廊盲区',
    '武器贴士 · 3/4/5 键可切换手雷、燃烧瓶与烟雾弹，按住左键蓄力远投',
    '舰桥简报 · 中央全息沙盘实时投影全船舱室布局与当前所在位置'
  ];

  (function initBootCover() {
    var tipEl = document.getElementById('boot-tip');
    if (tipEl) {
      tipEl.textContent = BOOT_TIPS[Math.floor(Math.random() * BOOT_TIPS.length)];
    }
  })();

  var bootReady = false;
  var bootDone = false;
  var bootTotal = 0, bootLoaded = 0;

  function dismissBootLoader() {
    if (bootDone) return;
    bootDone = true;
    var el = document.getElementById('boot-loader');
    if (el) {
      el.classList.add('done');
      setTimeout(function () {
        el.style.display = 'none';
      }, 260);
    }
    /* 进入大厅后，通过空闲调度静默预加载 Tier 2 对局专用重资源，不阻塞走动交互 */
    if (global.SKAssets && typeof global.SKAssets.preloadTier2 === 'function') {
      global.SKAssets.preloadTier2();
    }
    /* 首次游玩新玩家：当前甲板值守 NPC 主动迎新带队熟悉飞船 */
    try {
      if (!localStorage.getItem('rl_captain_onboard_v1')) {
        setTimeout(function () {
          if (isLobbyVisible() && !state.dlg) triggerCaptainWelcome();
        }, 550);
      }
    } catch (_) {}
  }

  function finishBootLoader() {
    if (bootReady) return;
    bootReady = true;
    var bar = document.getElementById('boot-bar');
    var pctEl = document.getElementById('boot-pct');
    var stEl = document.getElementById('boot-stage');
    if (bar) bar.style.width = '100%';
    if (pctEl) pctEl.textContent = '100%';
    if (stEl) stEl.textContent = '甲板与舱门已就绪，正在进入大厅…';
    dismissBootLoader();
  }

  function updateBootProgress(stageText) {
    if (bootReady) return;
    var pct = bootTotal > 0 ? Math.min(100, Math.round((bootLoaded / bootTotal) * 100)) : 100;
    var bar = document.getElementById('boot-bar');
    var pctEl = document.getElementById('boot-pct');
    var stEl = document.getElementById('boot-stage');
    if (bar) bar.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';
    if (stEl && stageText) stEl.textContent = stageText;
    if (bootLoaded >= bootTotal && bootTotal > 0) finishBootLoader();
  }

  function trackAsset(img, src, label, onOk) {
    bootTotal++;
    var settled = false;
    function done(ok) {
      if (settled) return;
      settled = true;
      if (ok && onOk) onOk();
      bootLoaded++;
      updateBootProgress(label);
    }
    img.onload = function () { done(true); };
    img.onerror = function () { done(false); };
    img.src = src;
  }

  var baseImg = new Image();
  var baseReady = false;
  var baseIsFallback = false;
  var baseLoadSeq = 0;
  var baseMapId = (M && M.id) || 'map1';
  function resolveLobbyBaseSrc(mapObj) {
    var src = mapObj && mapObj.baseImg;
    if (!src) {
      var fbSrc = (RELEASE && RELEASE.mapId === 'map2') ? 'assets/scene/v4/map2-lit.webp' : 'assets/scene/v4/base-lit.webp';
      return { src: fbSrc, fallback: true };
    }
    var full = /^(assets\/|https?:|file:)/.test(src) ? src : ('assets/scene/' + src);
    return { src: full, fallback: false };
  }
  function loadLobbyBaseImg(mapObj) {
    var seq = ++baseLoadSeq;
    var targetMapId = (mapObj && mapObj.id) || 'map1';
    var info = resolveLobbyBaseSrc(mapObj);
    if (baseMapId !== targetMapId) baseReady = false;
    baseIsFallback = info.fallback;
    var im = new Image();
    im.onload = function () {
      if (seq !== baseLoadSeq) return;
      baseImg = im;
      baseMapId = targetMapId;
      baseReady = true;
    };
    im.onerror = function () {
      if (seq !== baseLoadSeq) return;
      if (!info.fallback) {
        baseIsFallback = true;
        var fb = new Image();
        fb.onload = function () {
          if (seq !== baseLoadSeq) return;
          baseImg = fb;
          baseMapId = targetMapId;
          baseReady = true;
        };
        fb.src = (RELEASE && RELEASE.mapId === 'map2') ? 'assets/scene/v4/map2-lit.webp' : 'assets/scene/v4/base-lit.webp';
      }
    };
    im.src = info.src;
  }
  function drawLobbyTiledBase(c, fallbackImg, mapObj, fullX, fullY, fullW, fullH) {
    var bt = mapObj && mapObj.baseTiles;
    var SA = global.SKAssets;
    if (!bt || !(bt.cols > 0) || !(bt.rows > 0) || !SA || typeof SA.ensureBaseTile !== 'function') {
      c.drawImage(fallbackImg, fullX, fullY, fullW, fullH);
      return;
    }
    var W = global.innerWidth || 1280, H = global.innerHeight || 720;
    var tileW = fullW / bt.cols, tileH = fullH / bt.rows;
    if (tileW <= 0 || tileH <= 0) return;
    var c0 = Math.max(0, Math.floor((-2 - fullX) / tileW));
    var c1 = Math.min(bt.cols - 1, Math.floor((W + 2 - fullX) / tileW));
    var r0 = Math.max(0, Math.floor((-2 - fullY) / tileH));
    var r1 = Math.min(bt.rows - 1, Math.floor((H + 2 - fullY) / tileH));
    if (c1 < c0 || r1 < r0) return;
    var mapId = (mapObj && mapObj.id) || 'map';
    var readyTiles = [], allReady = true;
    for (var r = r0; r <= r1; r++) {
      for (var col = c0; col <= c1; col++) {
        var tim = SA.ensureBaseTile(mapId, bt, r, col);
        if (tim) readyTiles.push({ r: r, c: col, im: tim });
        else allReady = false;
      }
    }
    if (!allReady) {
      c.drawImage(fallbackImg, fullX, fullY, fullW, fullH);
    }
    for (var i = 0; i < readyTiles.length; i++) {
      var t = readyTiles[i];
      var tx0 = fullX + (t.c / bt.cols) * fullW;
      var ty0 = fullY + (t.r / bt.rows) * fullH;
      var tx1 = fullX + ((t.c + 1) / bt.cols) * fullW + (t.c < bt.cols - 1 ? 0.5 : 0);
      var ty1 = fullY + ((t.r + 1) / bt.rows) * fullH + (t.r < bt.rows - 1 ? 0.5 : 0);
      var dw = tx1 - tx0, dh = ty1 - ty0;
      var iw = t.im.naturalWidth || t.im.width || 0, ih = t.im.naturalHeight || t.im.height || 0;
      if (!iw || !ih || dw <= 0 || dh <= 0) continue;
      var cx0 = Math.max(-2, tx0), cy0 = Math.max(-2, ty0);
      var cx1 = Math.min(W + 2, tx1), cy1 = Math.min(H + 2, ty1);
      if (cx1 <= cx0 || cy1 <= cy0) continue;
      var u0 = (cx0 - tx0) / dw, v0 = (cy0 - ty0) / dh;
      var u1 = (cx1 - tx0) / dw, v1 = (cy1 - ty0) / dh;
      c.drawImage(t.im, u0 * iw, v0 * ih, (u1 - u0) * iw, (v1 - v0) * ih, cx0, cy0, cx1 - cx0, cy1 - cy0);
    }
  }

  var _initBase = resolveLobbyBaseSrc(M);
  var _initBaseSeq = baseLoadSeq;
  var _initBaseMapId = (M && M.id) || 'map1';
  baseIsFallback = _initBase.fallback;
  trackAsset(baseImg, _initBase.src, '加载飞船实景甲板…', function () {
    if (_initBaseSeq !== baseLoadSeq) return;
    baseMapId = _initBaseMapId;
    baseReady = true;
  });

  var spaceBgPreload = new Image();
  var _spaceBgSrc = (RELEASE && RELEASE.mapId === 'map2') ? 'assets/scene/v4/space-bg-map2.webp' : 'assets/scene/v4/space-bg.webp';
  trackAsset(spaceBgPreload, _spaceBgSrc, '同步深空星域背景…', null);

  var pipeImgs = {};
  (M.pipes || []).forEach(function (q) {
    var pim = new Image();
    pim.onload = function () { pipeImgs[q.room] = pim; };
    pim.src = 'assets/scene/v4/facility/pipe-port-' + q.room + '.webp';
  });

  var doorImg = new Image();
  var doorReady = false;
  trackAsset(doorImg, 'assets/scene/v4/tex/door-panel.webp', '加载全船机械舱门…', function () { doorReady = true; });
  /* BUG-16：复用受控资产 door-panel.webp，不再请求未入库的 map2-door-panel.webp（原每次进大厅必发 404） */
  var doorMap2Img = doorImg;
  var doorMap2Ready = false;
  var _syncDoorMap2 = function () { doorMap2Ready = doorReady; };
  if (doorImg.addEventListener) {
    doorImg.addEventListener('load', _syncDoorMap2);
  }

  /* 全息沙盘直接使用当前战区真实底图（base-lit.webp / map2-lit.webp）与 SKMaps 多边形真源，已废弃静态假图 holo-ship-model.webp */

  var playerImg = new Image();
  trackAsset(playerImg, 'assets/scene/crew/crew-01.webp', '同步主角船员档案…', null);

  var crewImgs = {};
  SEATS.forEach(function (s) {
    var im = new Image();
    trackAsset(im, 'assets/scene/crew/' + s.crewFile, '加载舰桥值班船员…', function () { crewImgs[s.id] = im; });
  });

  /* 安全超时兜底，绝不卡死启动画面（BGM 与对局重资源已移至 Tier 2，不再阻塞首屏） */
  setTimeout(finishBootLoader, 3600);

  /* 大厅实体舱门动态状态（兼容 Map 2 顶层 doors，并参照 ship-sys.js buildDoors 从 corridors + r.doors 动态推导 Map 1 全部舱门） */
  var DOOR_W_LOBBY = 2.0;
  function buildLobbyDoors(mapObj) {
    var map = mapObj || M;
    var out = [];
    if (!map) return out;
    if (Array.isArray(map.doors) && map.doors.length) {
      map.doors.forEach(function (d, idx) {
        var rec = {
          id: d.id || ('d' + idx), x: d.x, y: d.y, w: d.w || DOOR_W_LOBBY, horiz: !!d.horiz,
          axis: d.axis || (d.horiz ? 't' : 'l'),
          room: d.room || d.roomId || null, corridor: d.corridor || null,
          roomId: d.roomId || d.room || null, otherRoomId: d.otherRoomId || null,
          open: 0, wasOpen: false, manualLocked: false, locked: false, lockFlash: 0
        };
        if (typeof d.angle === 'number' && isFinite(d.angle)) rec.angle = d.angle;
        out.push(rec);
      });
      return out;
    }
    var corridors = map.corridors || [];
    var rooms = map.rooms || [];
    for (var ci = 0; ci < corridors.length; ci++) {
      var c = corridors[ci];
      if (!c || !c.pts || !c.pts.length) continue;
      var ends = [[0, c.a, c.b], [c.pts.length - 1, c.b, c.a]];
      for (var ei = 0; ei < ends.length; ei++) {
        var rid = ends[ei][1], otherId = ends[ei][2];
        var r = rooms.find(function (q) { return q.id === rid; });
        if (!r || !r.doors) continue;
        var p = c.pts[ends[ei][0]];
        var best = null, bd = 1e9;
        for (var di = 0; di < r.doors.length; di++) {
          var d = r.doors[di];
          var axis = d[0], v = d[1], horiz = (axis === 't' || axis === 'b');
          if (horiz) {
            var wy = axis === 't' ? r.rect[1] : r.rect[1] + r.rect[3];
            if (Math.abs(p[1] - wy) > 0.05) continue;
            var dd = Math.abs(v - p[0]);
            if (dd < bd) { bd = dd; best = d; }
          } else {
            var wx = axis === 'l' ? r.rect[0] : r.rect[0] + r.rect[2];
            if (Math.abs(p[0] - wx) > 0.05) continue;
            var dd2 = Math.abs(v - p[1]);
            if (dd2 < bd) { bd = dd2; best = d; }
          }
        }
        if (!best) continue;
        var isH = (best[0] === 't' || best[0] === 'b');
        var dx = isH ? best[1] : (best[0] === 'l' ? r.rect[0] : r.rect[0] + r.rect[2]);
        var dy = isH ? (best[0] === 't' ? r.rect[1] : r.rect[1] + r.rect[3]) : best[1];
        out.push({
          id: c.id + ':' + rid, x: dx, y: dy, w: DOOR_W_LOBBY, horiz: isH,
          axis: best[0], room: rid, corridor: c.id, roomId: rid, otherRoomId: otherId,
          open: 0, wasOpen: false, manualLocked: false, locked: false, lockFlash: 0
        });
      }
    }
    return out;
  }
  var lobbyDoors = buildLobbyDoors(M);
  function rebuildLobbyDoors(mapObj) {
    var targetMap = mapObj || (global.SKMaps && typeof global.SKMaps.current === 'function' ? global.SKMaps.current() : null) || M;
    lobbyDoors = buildLobbyDoors(targetMap);
    return lobbyDoors;
  }

  /* 轻机械气动门音效（WebAudio 合成兜底 + ±5% 随机音高微抖，尊重全局静音设置） */
  var _doorAc = null, _lastDoorSfxAt = 0;
  function playDoorSfx(kind) {
    var nowMs = performance.now();
    if (nowMs - _lastDoorSfxAt < 180) return;
    _lastDoorSfxAt = nowMs;
    try {
      var st = global.SKSettings && SKSettings.get ? SKSettings.get() : null;
      if (st && (st.sfxOn === false || st.sfx <= 0)) return;
      var vol = st && typeof st.sfx === 'number' ? Math.max(0.04, Math.min(0.28, st.sfx * 0.24)) : 0.14;
      var pitch = 0.95 + Math.random() * 0.10; /* ±5% 音高微抖 */
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!_doorAc) _doorAc = new AC();
      if (_doorAc.state === 'suspended') return; /* 未发生用户手势前静默 */
      var t0 = _doorAc.currentTime;
      if (kind === 'lock') {
        var osc = _doorAc.createOscillator();
        var g = _doorAc.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240 * pitch, t0);
        osc.frequency.exponentialRampToValueAtTime(110 * pitch, t0 + 0.09);
        g.gain.setValueAtTime(vol * 0.7, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
        osc.connect(g); g.connect(_doorAc.destination);
        osc.start(t0); osc.stop(t0 + 0.12);
        return;
      }
      var dur = 0.16;
      var bufLen = Math.floor(_doorAc.sampleRate * dur);
      var buf = _doorAc.createBuffer(1, bufLen, _doorAc.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      var src = _doorAc.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitch;
      var flt = _doorAc.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime((kind === 'open' ? 920 : 620) * pitch, t0);
      flt.frequency.exponentialRampToValueAtTime((kind === 'open' ? 1480 : 380) * pitch, t0 + dur);
      flt.Q.value = 1.8;
      var gain = _doorAc.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(flt); flt.connect(gain); gain.connect(_doorAc.destination);
      src.start(t0); src.stop(t0 + dur + 0.01);
    } catch (_) {}
  }

  /* 预载 5 枚独立终端工业图标（单图独立加载，离线或缺失时静默降级为矢量图标零报错） */
  var HUB_ICON_SRCS = [
    'assets/ui/hub-ico-tut.webp',
    'assets/ui/hub-ico-replay.webp',
    'assets/ui/hub-ico-tactical.webp',
    'assets/ui/hub-ico-roster.webp',
    'assets/ui/hub-ico-airlock.webp'
  ];
  var hubIconImgs = [];
  var hubIconReady = [];
  HUB_ICON_SRCS.forEach(function (src, idx) {
    var im = new Image();
    hubIconImgs[idx] = im;
    hubIconReady[idx] = false;
    im.onload = function () { hubIconReady[idx] = true; };
    im.onerror = function () { hubIconReady[idx] = false; };
    im.src = src;
  });

  function triggerCaptainWelcome() {
    var list = activeSeats();
    var cap = list[0];
    if (!cap) return;
    var mid = currentMapId();
    var isDeck2 = mid === 'map2';
    var greet = (global.SKLobbyStory && global.SKLobbyStory.greetings && global.SKLobbyStory.greetings[mid]) || null;
    var storyNpc = (global.SKLobbyStory && global.SKLobbyStory.npcs && global.SKLobbyStory.npcs[cap.id]) || {};
    var speaker = (greet && greet.speaker) || (storyNpc.name ? (storyNpc.name + (storyNpc.title ? ' · ' + storyNpc.title : '')) : cap.name);
    var firstLine = getNpcLines(cap.id)[0] || '';
    var text = (greet && greet.text) || firstLine;
    renderDlg({
      kind: 'npc',
      seat: cap,
      speaker: speaker,
      step: '上层甲板 · 汇合',
      portrait: (greet && greet.portrait) || storyNpc.portrait || (isDeck2 ? 'assets/npc/npc-tactical.webp' : 'assets/npc/npc-social.webp'),
      fallbackCrew: (greet && greet.fallbackCrew) || ('assets/scene/crew/' + cap.crewFile),
      text: text,
      buttons: [
        {
          label: '熟悉当前甲板（带队游览）',
          primary: true,
          onClick: function () {
            try { localStorage.setItem('rl_captain_onboard_v1', '1'); } catch (_) {}
            closeAllDrawers();
            markGuide('talk');
            startTour();
          }
        },
        {
          label: '1 分钟实战训练',
          onClick: function () {
            try { localStorage.setItem('rl_captain_onboard_v1', '1'); } catch (_) {}
            closeAllDrawers();
            var b = document.getElementById('btn-tut-human');
            if (b) b.click();
          }
        },
        {
          label: '我是老手，直接跳过',
          onClick: function () {
            try { localStorage.setItem('rl_captain_onboard_v1', '1'); } catch (_) {}
            closeAllDrawers();
          }
        }
      ]
    });
  }

  /* 自适应精灵表列数（同时兼容 4 帧旧表与 8/12 帧视频抽帧高刷步态表，单米宽高比固定 192:320 = 0.6） */
  function sheetCols(im) {
    if (!im || !im.naturalWidth || !im.naturalHeight) return 4;
    var cellH = im.naturalHeight / 5;
    var est = Math.round(im.naturalWidth / (cellH * 0.6));
    return est >= 6 ? est : 4;
  }
  function drawGroundedSprite(im, col, row, spx, spy, wx, wy, s, moving, walkT, alpha) {
    if (!im || !im.complete || !im.naturalWidth) return;
    var cols = sheetCols(im);
    var BOX_W = 1.26, BOX_H = 1.72;
    var dw = BOX_W * s, dh = BOX_H * s;
    var stride = moving ? Math.abs(Math.sin(walkT * 9)) : 0;
    var bob = moving ? (-stride * 0.04 * s) : 0;
    var LOBBY_LIGHTS = [
      { x: HOLO.x, y: HOLO.y, z: 3.2, r: 224, g: 182, b: 110, intensity: 1.15, radius: 13.5 },
      { x: 46.6, y: 28.4, z: 2.6, r: 175, g: 185, b: 198, intensity: 0.42, radius: 5.5 },
      { x: 59.4, y: 28.4, z: 2.6, r: 175, g: 185, b: 198, intensity: 0.42, radius: 5.5 },
      { x: 46.6, y: 35.2, z: 2.6, r: 175, g: 185, b: 198, intensity: 0.42, radius: 5.5 },
      { x: 59.4, y: 35.2, z: 2.6, r: 175, g: 185, b: 198, intensity: 0.42, radius: 5.5 }
    ];
    var useCol = col % cols;
    if (global.SKPbrLight && SKPbrLight.drawVolumetricCrew) {
      SKPbrLight.drawVolumetricCrew(ctx, im, useCol, row, spx, spy, dw, dh, {
        scale: s, cols: cols, wx: wx, wy: wy,
        lights: LOBBY_LIGHTS, mapData: M,
        bob: bob, stride: stride,
        alpha: alpha != null ? alpha : 1, aoRadius: 0.36 * s, shadowAlpha: 0.52
      });
    } else {
      var fw = im.naturalWidth / cols, fh = im.naturalHeight / 5;
      ctx.drawImage(im, useCol * fw, row * fh, fw, fh, spx - dw * 0.5, spy - dh * 0.86 + bob, dw, dh);
    }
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
  function blurActiveEl() {
    var ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function') {
      try { ae.blur(); } catch (_) {}
    }
  }
  function closeAllDrawers(exceptId) {
    if (exceptId !== 'lobby-dlg') {
      stopTypewriter();
      state.dlg = null;
      if (pickEl) pickEl.classList.remove('dlg-open');
    }
    var closedAny = false;
    DRAWER_IDS.forEach(function (id) {
      if (id === exceptId) return;
      var el = document.getElementById(id);
      if (el && !el.hidden) {
        el.hidden = true;
        closedAny = true;
      }
    });
    if (closedAny) blurActiveEl();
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
    if (!willOpen) blurActiveEl();
    if (id === 'lobby-pop-config') {
      var trig = document.getElementById('lobby-mode-trigger');
      if (trig) trig.setAttribute('aria-expanded', String(willOpen));
      var c = document.getElementById('lobby-drawer-caret');
      if (c) c.textContent = willOpen ? '▾' : '▴';
      if (willOpen) syncConfigPanel();
    } else if (id === 'lobby-pop-tut' && willOpen && global.SKTutorial && typeof global.SKTutorial.syncDeck === 'function') {
      global.SKTutorial.syncDeck();
    }
  }
  function openDrawer(id) {
    var el = document.getElementById(id);
    if (!el) return;
    closeAllDrawers(id);
    el.hidden = false;
    if (id === 'lobby-pop-tut' && global.SKTutorial && typeof global.SKTutorial.syncDeck === 'function') {
      global.SKTutorial.syncDeck();
    }
    if (id === 'lobby-pop-config') {
      var trig = document.getElementById('lobby-mode-trigger');
      if (trig) trig.setAttribute('aria-expanded', 'true');
      var c = document.getElementById('lobby-drawer-caret');
      if (c) c.textContent = '▾';
      syncConfigPanel();
    }
  }

  /* 同步底部摘要条与全屏指令台右栏简报（读取 main.js 维护的 .sel 状态，绝不自建第二套状态） */
  var MODE_NAMES = {
    trio: '经典局', classic: '盲鬼局', bio: '生化模式',
    expedition: '探险模式', brawl: '人类守卫核心',
    control: '热点争夺', escort: '护送 VIP', demolition: '爆破模式', extract: '暗舱搜打撤',
    escape: '黑夜逃生', boss: '头目围剿'
  };
  /* 双战区模式简报：badge 带甲板标识；bio 区分上层（内部扩散）/ 下层（前线失控） */
  var MODE_BRIEFS = {
    trio: { badge: 'DECK 01 · 经典推理', desc: '上层舰岛：巨构遭入侵，3 名吸收身体改造、潜伏人群的内鬼互相认脸；人类维修推进度或搜证投票驱逐。' },
    classic: { badge: 'DECK 01 · 盲鬼推理', desc: '上层舰岛：4 名内鬼互不相识，改造潜伏者混在 15 人中，全员陷入猜疑链极限博弈。' },
    bio: { badge: 'DECK 02 · 下层生化', desc: '下层战区：下层前线改造体全面失控，多路封锁线告急；感染扩军，死守至最后或变身终极人类英雄。' },
    bioDeck1: { badge: 'DECK 01 · 上层生化', title: '上层生化 · 内部扩散', short: '上层生化', desc: '上层舰岛：改造体样本在上层舰岛失控扩散；感染扩军，人类依托积分商城与三栏投掷物死守。' },
    bioDeck2: { badge: 'DECK 02 · 下层生化', title: '下层生化 · 前线失控', short: '下层生化', desc: '下层战区：下层前线改造体全面失控，多路封锁线告急；感染扩军，死守至最后或变身终极人类英雄。' },
    expedition: { badge: '独立 DLC', desc: '跨层探险战役将以独立 DLC 扩展包形式推出，网页本体暂不开放在线出击。' },
    brawl: { badge: 'DECK 02 · 核心守卫', desc: '下层战区：人类守卫小队死守主控核心，抵御无限复活波次内鬼进攻，撑过倒计时即可获胜。' },
    control: { badge: 'DECK 02 · 阵营对抗', desc: '下层战区：建制军（守备与控点）vs 反叛军（突击与夺点）；4 个热点轮换，独占每秒 +1 分，先到 150 分胜。' },
    escort: { badge: 'DECK 02 · 环线护航', desc: '下层战区：10 名护卫护送 3000 血博士走完环线，顶住 4 名伏击手的破盾截杀与击退减速手雷压制。' },
    demolition: { badge: 'DECK 02 · 攻防回合', desc: '下层战区：建制军防守 vs 反叛军进攻；单命 BO7 回合制，下包 / 拆包先胜 4 局者胜。' }
  };
  var MAP_NAMES = { map1: '返航号', map2: '下层工业甲板' };
  var GROUP_NAMES = { deck2: '下层战区', deck1: '上层舰岛' };
  var GROUP_TAGS = { deck2: 'DECK 02 · 下层战区', deck1: 'DECK 01 · 上层舰岛' };
  var GROUP_DEFAULT_MODE = { deck2: 'control', deck1: 'trio' };
  var ROLE_NAMES = { human: '人类', alien: '内鬼', spect: '旁观者', design: '设计者沙盒' };

  function normGroup(group) {
    if (group === 'deck1' || group === 'deck2') return group;
    if (group === 'social') return 'deck1';
    return 'deck2';
  }
  function groupOfModeId(mode, mapId) {
    if (global.SKMaps && typeof global.SKMaps.zoneForMode === 'function') {
      var z = global.SKMaps.zoneForMode(mode, mapId || (mode === 'bio' ? currentMapId() : null));
      if (z) return z;
    }
    if (mode === 'trio' || mode === 'classic') return 'deck1';
    return 'deck2';
  }
  function briefForMode(mode, group) {
    if (mode === 'bio') return group === 'deck1' ? MODE_BRIEFS.bioDeck1 : MODE_BRIEFS.bioDeck2;
    return MODE_BRIEFS[mode] || MODE_BRIEFS.control;
  }
  function modeTitleFor(mode, group) {
    var b = briefForMode(mode, group);
    return (b && (b.title || b.short)) || MODE_NAMES[mode] || mode;
  }
  function modeShortFor(mode, group) {
    var b = briefForMode(mode, group);
    return (b && (b.short || b.title)) || MODE_NAMES[mode] || mode;
  }
  function findModeCard(mode, mapHint) {
    if (!mode) return null;
    if (mode === 'bio') {
      var mid = (mapHint === 'map1' || mapHint === 'map2') ? mapHint : (currentMapId() === 'map1' ? 'map1' : 'map2');
      return pickEl.querySelector('#home-mode [data-mode="bio"][data-map="' + mid + '"]');
    }
    return pickEl.querySelector('#home-mode [data-mode="' + mode + '"]:not(.mode-dev)');
  }

  /* 双战区 Tab 互斥视图切换：Tab 与地图的唯一调度在 main.js；此处只做 DOM 显隐与兜底选中 */
  function setActiveConfigGroup(group, opts) {
    var grp = (RELEASE && RELEASE.id) ? normGroup(RELEASE.id) : normGroup(group);
    pickEl.querySelectorAll('#home-mode-groups [data-mode-group]').forEach(function (btn) {
      var on = btn.getAttribute('data-mode-group') === grp;
      btn.classList.toggle('sel', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    pickEl.querySelectorAll('#home-mode [data-cfg-sec]').forEach(function (sec) {
      sec.hidden = (sec.getAttribute('data-cfg-sec') !== grp);
    });
    pickEl.querySelectorAll('#home-mode [data-group-panel]').forEach(function (p) {
      p.hidden = (p.getAttribute('data-group-panel') !== grp);
    });
    var cfgOv = document.getElementById('lobby-pop-config');
    if (cfgOv) cfgOv.setAttribute('data-deck', grp);
    var hdrTitle = document.getElementById('cfg-header-title');
    if (hdrTitle) hdrTitle.textContent = '战术出征 · ' + (GROUP_NAMES[grp] || '下层战区');
    var leftPane = pickEl.querySelector('#lobby-pop-config .cfg-left');
    if (leftPane) leftPane.scrollTop = 0;

    if (!opts || !opts.syncOnly) {
      var activeSec = pickEl.querySelector('#home-mode [data-cfg-sec="' + grp + '"]');
      var curBtn = activeSec ? activeSec.querySelector('[data-mode].sel:not(.mode-dev)') : null;
      var curMode = curBtn ? curBtn.getAttribute('data-mode') : null;
      if (!curMode || groupOfModeId(curMode, grp === 'deck1' ? 'map1' : 'map2') !== grp) {
        var defMode = GROUP_DEFAULT_MODE[grp] || 'control';
        var defBtn = findModeCard(defMode, grp === 'deck1' ? 'map1' : 'map2') ||
          pickEl.querySelector('#home-mode [data-cfg-sec="' + grp + '"] [data-mode]:not(.mode-dev)');
        if (defBtn) defBtn.click();
      }
      syncConfigPanel({ skipGroupSync: true });
    }
  }

  function openConfigGroup(group) {
    var grp = normGroup(group);
    var gBtn = pickEl.querySelector('#home-mode-groups [data-mode-group="' + grp + '"]');
    if (gBtn) gBtn.click();
    setActiveConfigGroup(grp, { syncOnly: true });
    syncDockSummary();
    openDrawer('lobby-pop-config');
  }

  function syncConfigPanel(opts) {
    var grpBtn = pickEl.querySelector('#home-mode-groups [data-mode-group].sel');
    var grp = grpBtn ? normGroup(grpBtn.getAttribute('data-mode-group')) : null;
    var activeSec = grp ? pickEl.querySelector('#home-mode [data-cfg-sec="' + grp + '"]') : null;
    var modeBtn = activeSec ? activeSec.querySelector('[data-mode].sel:not(.mode-dev)') : null;
    var mode = modeBtn ? modeBtn.getAttribute('data-mode') : (GROUP_DEFAULT_MODE[grp] || 'control');
    if (!grp) grp = groupOfModeId(mode);
    if (!opts || !opts.skipGroupSync) {
      setActiveConfigGroup(grp, { syncOnly: true });
    }
    var brief = briefForMode(mode, grp);
    var title = modeTitleFor(mode, grp);
    var mapTagText = GROUP_TAGS[grp] || GROUP_TAGS.deck2;

    var modeTag = document.getElementById('cfg-cur-mode-tag');
    var mapTag = document.getElementById('cfg-cur-map-tag');
    var bTitle = document.getElementById('cfg-brief-title');
    var bBadge = document.getElementById('cfg-brief-badge');
    var bDesc = document.getElementById('cfg-brief-desc');
    if (modeTag) modeTag.textContent = title;
    if (mapTag) mapTag.textContent = mapTagText;
    if (bTitle) bTitle.textContent = title;
    if (bBadge) bBadge.textContent = brief.badge;
    if (bDesc) bDesc.textContent = brief.desc;

    /* 右栏已移除选图模块（#cfg-map-list 不再存在）：地图唯一由战区 Tab / 模式卡决定；
       旧页面若仍带选图节点只做置灰同步，不再反向切图 */
    pickEl.querySelectorAll('#cfg-map-list [data-map-id]').forEach(function (btn) {
      var on = btn.getAttribute('data-map-id') === (grp === 'deck1' ? 'map1' : 'map2');
      btn.classList.toggle('sel', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (global.SKHome && typeof global.SKHome.syncMapAvailability === 'function') {
      global.SKHome.syncMapAvailability(mode);
    }

    var go = document.getElementById('home-go');
    var launch = document.getElementById('cfg-launch-btn');
    if (launch && go) {
      launch.disabled = !!go.disabled;
      launch.textContent = go.disabled ? '素材加载中…' : '立 即 出 击';
    }
  }

  function syncDockSummary() {
    var grpBtn = pickEl.querySelector('[data-mode-group].sel');
    var grp = grpBtn ? normGroup(grpBtn.getAttribute('data-mode-group')) : 'deck2';
    var activeSec = pickEl.querySelector('#home-mode [data-cfg-sec="' + grp + '"]');
    var modeBtn = (activeSec && activeSec.querySelector('[data-mode].sel:not(.mode-dev)')) || pickEl.querySelector('#home-mode [data-mode].sel:not(.mode-dev)');
    var roleBtn = pickEl.querySelector('#home-roles [data-role].sel');
    var mode = modeBtn ? modeBtn.getAttribute('data-mode') : 'control';
    var role = roleBtn ? roleBtn.getAttribute('data-role') : 'human';

    var catEl = document.getElementById('lobby-drawer-cat');
    var subEl = document.getElementById('lobby-drawer-sub');
    if (catEl) catEl.textContent = GROUP_NAMES[grp] || '下层战区';
    var roleTxt = ROLE_NAMES[role] || '人类';
    if (roleBtn) {
      var bEl = roleBtn.querySelector('b');
      if (bEl && bEl.textContent) roleTxt = bEl.textContent.replace(/\s+/g, '');
    }
    var tsEl = document.querySelector('#home-team-size [data-team-size].sel');
    var tsTxt = (tsEl && (mode === 'control' || mode === 'demolition'))
      ? (' · ' + tsEl.getAttribute('data-team-size') + 'v' + tsEl.getAttribute('data-team-size')) : '';
    if (subEl) subEl.textContent = modeShortFor(mode, grp) + tsTxt + ' · ' + roleTxt;

    /* 同步圆桌高亮：严格遵循分甲板站位，不把焦点落到本层不存在的 NPC */
    var fallbackSeat = (activeSeats()[0] && activeSeats()[0].id) || 'social';
    var wantSeat = 'core_bio';
    if (mode === 'trio' || mode === 'classic') wantSeat = 'social';
    else if (mode === 'control' || mode === 'escort' || mode === 'demolition' || mode === 'brawl') wantSeat = 'tactical_pvp';
    else if (mode === 'expedition' || mode === 'extract' || mode === 'escape' || mode === 'boss') wantSeat = 'expedition';
    state.activeSeatId = seatAllowedOnMap(wantSeat) ? wantSeat : fallbackSeat;
    syncConfigPanel();
  }


  function selectSeatMode(seat) {
    if (!seat) return;
    state.activeSeatId = seat.id;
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
    if (pickEl) pickEl.classList.add('dlg-open');
    setPortrait(img, opts.portrait, opts.fallbackCrew);
    if (nameEl) nameEl.textContent = opts.speaker || '';
    if (stepEl) stepEl.textContent = opts.step || '';

    stopTypewriter();
    var full = opts.text || '';
    /* 首帧立即渲染前段文本，杜绝开场台词首帧空白闪烁 */
    var initShown = Math.min(full.length, 10);
    state.dlg = { kind: opts.kind, seat: opts.seat || null, idx: opts.idx || 0, fullText: full, shown: initShown, timer: 0 };
    textEl.textContent = full.slice(0, initShown);
    if (initShown < full.length) {
      state.dlg.timer = setInterval(function () {
        if (!state.dlg) return;
        state.dlg.shown = Math.min(full.length, state.dlg.shown + 2);
        textEl.textContent = full.slice(0, state.dlg.shown);
        if (state.dlg.shown >= full.length) stopTypewriter();
      }, 24);
    }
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

  /* ---------------- NPC 实时对话选模式（intro → 挑模式 → 配置问答 → 确认出发） ----------------
     每个 NPC 认领一组模式；选中后 NPC 逐轮追问该模式的配置（人数/身份/时长/视野/敌我 AI 难度），
     每一步都可「跳过 · 按上次的来」直接套用上次登船的快照（SKLastPlay）。 */
  /* Astra：跨层气闸联络（两层通行权限已开），按所在甲板提示换层或进入当前甲板演习配置 */
  var NPC_MODE_LIST = {
    social: ['trio', 'classic'],
    tactical_pvp: ['control', 'demolition', 'escort', 'brawl'],
    core_bio: ['bio', 'brawl'],
    expedition: []
  };
  function getNpcModePrompt(seatId) {
    var ST = global.SKLobbyStory;
    var t = (ST && typeof ST.npcModePrompt === 'function') ? ST.npcModePrompt(seatId, currentMapId()) : '';
    if (t) return t;
    var npc = ST && ST.npcs && ST.npcs[seatId];
    return (npc && npc.modePrompt) ? npc.modePrompt : '想练哪一项？';
  }
  var FLOW_VIS_OPTS = [
    { v: 1, label: '正常版 · 经典视野' },
    { v: 2, label: '迷雾版 · 全船断电' },
    { v: 0, label: '明亮版 · 全图透视' }
  ];
  var FLOW_BIO_VIS_OPTS = [
    { v: 0, label: '明亮版 · 全图透视' },
    { v: 1, label: '正常版 · 经典视野' },
    { v: 2, label: '迷雾版 · 全船断电' }
  ];
  var FLOW_DIFF_OPTS = [
    { v: 'low', label: '低 · 反应慢、转身与准度偏弱' },
    { v: 'medium', label: '中 · 标准对抗' },
    { v: 'high', label: '高 · 战术与准度拉满（与玩家同血同伤）' },
    { v: 'ultimate', label: '终极 · 协同集火与战术算法拉满（零数值加成）' }
  ];

  function flowClick(sel) {
    var el = document.querySelector(sel);
    if (el && !el.disabled) { el.click(); return true; }
    return false;
  }
  function flowRoleLabels(mode) {
    if (mode === 'control' || mode === 'demolition') return { human: '建制军', alien: '反叛军' };
    if (mode === 'bio') return { human: '人类', alien: '僵尸' };
    if (mode === 'escort') return { human: '护卫', alien: '伏击手' };
    return { human: '人类', alien: '内鬼' };
  }
  function flowRoleAsk(mode) {
    if (mode === 'control' || mode === 'demolition') return '这次为哪支队伍上场：建制军，还是反叛军？';
    if (mode === 'bio') return '这次想当人类，还是当僵尸？';
    if (mode === 'escort') return '这次站护卫，还是当伏击手？';
    return '这局你想以什么身份上船？';
  }
  function flowCurrent(sel, attr) {
    var b = document.querySelector(sel);
    return b ? b.getAttribute(attr) : null;
  }
  /* 按模式生成逐轮配置问答（顺序：队伍规模 → 身份 → 时长 → 视野 → 敌方 AI → 友方 AI） */
  function flowQuestions(mode) {
    var qs = [];
    if (mode === 'control' || mode === 'demolition') {
      qs.push({
        key: 'teamSize', text: '这次带多少人上场？',
        options: [{ v: 5, label: '5v5 · 紧凑小队' }, { v: 6, label: '6v6 · 标准对抗' }, { v: 7, label: '7v7 · 满编战场' }],
        apply: function (v) { flowClick('#home-team-size [data-team-size="' + v + '"]'); },
        current: function () { var x = flowCurrent('#home-team-size [data-team-size].sel', 'data-team-size'); return x != null ? parseInt(x, 10) : 7; }
      });
    }
    if (mode !== 'expedition') {
      var rl = flowRoleLabels(mode);
      qs.push({
        key: 'role', text: flowRoleAsk(mode),
        options: [{ v: 'human', label: rl.human }, { v: 'alien', label: rl.alien }],
        apply: function (v) { flowClick('#home-roles [data-role="' + v + '"]'); },
        current: function () { var b = document.querySelector('#home-roles [data-role].sel'); return b ? b.getAttribute('data-role') : 'human'; }
      });
    }
    if (mode === 'bio' || mode === 'brawl') {
      var isBio = (mode === 'bio');
      qs.push({
        key: 'duration', text: isBio ? '这局想扛多久？' : '核心要守多久？',
        options: isBio
          ? [{ v: 90, label: '90 秒' }, { v: 120, label: '120 秒' }, { v: 150, label: '150 秒' }, { v: 0, label: '无尽守卫' }]
          : [{ v: 60, label: '60 秒' }, { v: 90, label: '90 秒' }, { v: 120, label: '120 秒' }, { v: 0, label: '无尽守卫' }],
        apply: function (v) { flowClick(isBio ? '[data-brawl-dur="' + v + '"]' : '[data-core-dur="' + v + '"]'); },
        current: function () {
          var sel = isBio ? '[data-brawl-dur].sel' : '[data-core-dur].sel';
          var b = document.querySelector(sel);
          return b ? parseInt(b.getAttribute(isBio ? 'data-brawl-dur' : 'data-core-dur'), 10) : (isBio ? 120 : 90);
        }
      });
    }
    if (mode === 'bio') {
      qs.push({
        key: 'vis', text: '视野模式选哪种？', options: FLOW_BIO_VIS_OPTS,
        apply: function (v) { flowClick('[data-brawl-fog="' + v + '"]'); },
        current: function () { var x = flowCurrent('[data-brawl-fog].sel', 'data-brawl-fog'); return x != null ? parseInt(x, 10) : 0; }
      });
    } else if (mode === 'brawl' || mode === 'expedition' || mode === 'control' || mode === 'escort' || mode === 'demolition') {
      qs.push({
        key: 'vis', text: '战术视野怎么设？', options: FLOW_VIS_OPTS,
        apply: function (v) { flowClick('#home-ext-vis [data-ext-vis="' + v + '"]'); },
        current: function () { var x = flowCurrent('#home-ext-vis [data-ext-vis].sel', 'data-ext-vis'); return x != null ? parseInt(x, 10) : 1; }
      });
    }
    if (mode !== 'trio' && mode !== 'classic') {
      qs.push({
        key: 'enemyAiDiff', text: '对面的 AI 想打什么强度？', options: FLOW_DIFF_OPTS,
        apply: function (v) { if (global.SKSettings && SKSettings.setAiDiff) SKSettings.setAiDiff('enemy', v); },
        current: function () { return (global.SKSettings && SKSettings.get) ? SKSettings.get().enemyAiDiff : 'low'; }
      });
      qs.push({
        key: 'allyAiDiff', text: '你身后的队友 AI 呢？', options: FLOW_DIFF_OPTS,
        apply: function (v) { if (global.SKSettings && SKSettings.setAiDiff) SKSettings.setAiDiff('ally', v); },
        current: function () { return (global.SKSettings && SKSettings.get) ? SKSettings.get().allyAiDiff : 'low'; }
      });
    }
    return qs;
  }

  function npcMeta(seat) {
    var story = global.SKLobbyStory && global.SKLobbyStory.npcs && global.SKLobbyStory.npcs[seat && seat.id];
    return {
      story: story,
      speaker: story ? (story.name + ' · ' + story.title) : ((seat && seat.name) || '船员'),
      portrait: story && story.portrait,
      fallbackCrew: story && story.fallbackCrew
    };
  }

  function flowLaunch() {
    closeAllDrawers();
    var go = document.getElementById('home-go');
    if (go && !go.disabled) go.click();
    else showToast('素材正在加载，请稍候');
  }

  /* NPC 对话功能解耦：主入口并排「按上次配置直接出击」「调整参数」「聊聊船上近况」 */
  function openNpcLoreChat(seat, lineIdx) {
    var meta = npcMeta(seat);
    var story = meta.story;
    var lines = getNpcLines(seat.id);
    if (!story || !lines.length) { openNpcHub(seat); return; }
    state.activeSeatId = seat.id;
    markGuide('talked');
    var idx = Math.max(0, Math.min(lines.length - 1, lineIdx || 0));
    var hasNext = idx < lines.length - 1;
    var btns = [];
    if (hasNext) {
      btns.push({ label: story.choices && story.choices[0] ? story.choices[0].label : '继续聊聊', primary: true, onClick: function () { openNpcLoreChat(seat, idx + 1); } });
    }
    btns.push({ label: '开启全船导览', onClick: function () { markGuide('holo'); startTour(); } });
    btns.push({ label: '返回选项', onClick: function () { openNpcHub(seat); } });
    renderDlg({
      kind: 'npc', seat: seat, idx: idx,
      speaker: meta.speaker, step: '近况 ' + (idx + 1) + ' / ' + lines.length,
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: lines[idx], buttons: btns
    });
  }

  /* 圆桌 NPC → 目标战区/模式（core_bio 上下两层均指向生化：map1→deck1 bio，map2→deck2 bio） */
  function seatTarget(seat) {
    var mid = currentMapId();
    if (seat.id === 'social') return { zone: 'deck1', mode: 'trio' };
    if (seat.id === 'tactical_pvp') return { zone: 'deck2', mode: 'control' };
    if (seat.id === 'core_bio') return mid === 'map1' ? { zone: 'deck1', mode: 'bio' } : { zone: 'deck2', mode: 'bio' };
    return { zone: mid === 'map1' ? 'deck1' : 'deck2', mode: mid === 'map1' ? 'trio' : 'control' };
  }
  function openSeatConfig(seat) {
    var tgt = seatTarget(seat);
    var mapId = tgt.zone === 'deck1' ? 'map1' : 'map2';
    var card = findModeCard(tgt.mode, tgt.mode === 'bio' ? mapId : null);
    if (card && !card.classList.contains('sel')) card.click();
    else {
      var gBtn = pickEl.querySelector('#home-mode-groups [data-mode-group="' + tgt.zone + '"]');
      if (gBtn && !gBtn.classList.contains('sel')) gBtn.click();
      setActiveConfigGroup(tgt.zone, { syncOnly: true });
    }
    syncDockSummary();
    openDrawer('lobby-pop-config');
  }
  function openCurrentDeckConfig() {
    openConfigGroup(currentMapId() === 'map1' ? 'deck1' : 'deck2');
  }
  /* Astra：跨层气闸联络（两层权限已开），按所在甲板引导换层或进入当前甲板演习配置 */
  function openExpeditionDlcDialog(seat, lineIdx) {
    var meta = npcMeta(seat);
    var story = meta.story;
    var deckLines = getNpcLines(seat.id);
    var lines = deckLines.length ? deckLines : ['上下两层权限都给你开着，想换层直接去西南气闸坐电梯。'];
    var choices = (story && story.choices) || [];
    state.activeSeatId = seat.id;
    markGuide('talked');
    var idx = Math.max(0, Math.min(lines.length - 1, lineIdx || 0));
    var btns = [];
    if (idx < lines.length - 1) {
      btns.push({ label: (choices[0] && choices[0].label) || '问问换层和后续', primary: true, onClick: function () { openExpeditionDlcDialog(seat, idx + 1); } });
    }
    btns.push({ label: (choices[2] && choices[2].label) || '挑一场开局', primary: idx === lines.length - 1, onClick: openCurrentDeckConfig });
    btns.push({ label: (choices[1] && choices[1].label) || '绕甲板看一圈', onClick: function () { markGuide('holo'); startTour(); } });
    renderDlg({
      kind: 'npc', seat: seat, idx: idx,
      speaker: meta.speaker, step: '气闸联络 ' + (idx + 1) + ' / ' + lines.length,
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: lines[idx], buttons: btns
    });
  }

  function openNpcHub(seat) {
    if (seat.id === 'expedition') { openExpeditionDlcDialog(seat, 0); return; }
    var meta = npcMeta(seat);
    var story = meta.story;
    if (!story) { openDrawer('lobby-pop-config'); return; }
    state.activeSeatId = seat.id;
    markGuide('talked');
    var tgt = seatTarget(seat);
    var btns = [
      {
        label: '按上次配置直接出击',
        primary: true,
        onClick: function () {
          if (global.SKLastPlay && typeof SKLastPlay.apply === 'function') {
            SKLastPlay.apply();
          } else {
            var mBtn = findModeCard(tgt.mode, tgt.zone === 'deck1' ? 'map1' : 'map2');
            if (mBtn) mBtn.click();
          }
          flowLaunch();
        }
      },
      {
        label: '调整参数',
        onClick: function () { openSeatConfig(seat); }
      },
      {
        label: '聊聊船上近况',
        onClick: function () { openNpcLoreChat(seat, 0); }
      }
    ];
    renderDlg({
      kind: 'npc', seat: seat, idx: 0,
      speaker: meta.speaker, step: '通讯接通',
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: getNpcLines(seat.id)[0] || '随时可以整装出发，或者调整本局战术参数。',
      buttons: btns
    });
  }

  function openFlowIntro(seat, lineIdx) {
    if (seat.id === 'expedition') { openExpeditionDlcDialog(seat, lineIdx || 0); return; }
    if (lineIdx && lineIdx > 0) openNpcLoreChat(seat, lineIdx);
    else openNpcHub(seat);
  }

  function openFlowModePick(seat) {
    if (seat.id === 'expedition') { openExpeditionDlcDialog(seat, 0); return; }
    var meta = npcMeta(seat);
    state.activeSeatId = seat.id;
    var modes = NPC_MODE_LIST[seat.id] || [seat.defaultMode];
    var btns = modes.map(function (m) {
      return { label: MODE_NAMES[m] || m, onClick: function () { openFlowStep(seat, m, 0); } };
    });
    btns.push({ label: '跳过 · 按上次的来', onClick: function () { openFlowSkip(seat); } });
    btns.push({ label: '返回聊聊', onClick: function () { openFlowIntro(seat, 0); } });
    renderDlg({
      kind: 'npc', seat: seat, idx: 0,
      speaker: meta.speaker, step: '挑模式',
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: getNpcModePrompt(seat.id), buttons: btns
    });
  }

  function openFlowStep(seat, mode, qIdx) {
    var meta = npcMeta(seat);
    state.activeSeatId = seat.id;
    /* 模式选中即生效：按模式所属战区 + 生化所在甲板精确锁定卡片，并读取真源快照判断是否需要点击切换 */
    var mBtn = findModeCard(mode, mode === 'bio' ? (currentMapId() === 'map1' ? 'map1' : 'map2') : null);
    var curNow = (global.SKLastPlay && typeof SKLastPlay.snapshot === 'function') ? SKLastPlay.snapshot() : null;
    var cardMap = mBtn ? mBtn.getAttribute('data-map') : null;
    var needClick = mBtn && (!curNow || curNow.mode !== mode || (cardMap && curNow.mapId !== cardMap));
    if (needClick) mBtn.click();
    var qs = flowQuestions(mode);
    if (qIdx < 0) qIdx = 0;
    state.flow = { seatId: seat.id, mode: mode, qIdx: qIdx };
    if (!qs.length || qIdx >= qs.length) { openFlowConfirm(seat, mode); return; }
    var q = qs[qIdx];
    var cur = q.current ? q.current() : null;
    var btns = q.options.map(function (o) {
      var isCur = (String(o.v) === String(cur));
      return {
        label: o.label + (isCur ? ' · 当前' : ''),
        onClick: function () { q.apply(o.v); openFlowStep(seat, mode, qIdx + 1); }
      };
    });
    btns.push({
      label: '上一步',
      onClick: function () { if (qIdx <= 0) openFlowModePick(seat); else openFlowStep(seat, mode, qIdx - 1); }
    });
    btns.push({ label: '跳过 · 按上次的来', onClick: function () { openFlowSkip(seat); } });
    renderDlg({
      kind: 'npc', seat: seat, idx: qIdx,
      speaker: meta.speaker, step: '配置 ' + (qIdx + 1) + ' / ' + qs.length,
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: q.text, buttons: btns
    });
  }

  function openFlowConfirm(seat, mode) {
    var meta = npcMeta(seat);
    var desc = (global.SKLastPlay && SKLastPlay.describeCurrent) ? SKLastPlay.describeCurrent() : (MODE_NAMES[mode] || mode);
    var btns = [
      { label: '重新配置', onClick: function () { openFlowStep(seat, mode, 0); } },
      { label: '换个模式', onClick: function () { openFlowModePick(seat); } },
      { label: '进入舱段 · 出发', primary: true, onClick: flowLaunch }
    ];
    renderDlg({
      kind: 'npc', seat: seat, idx: 0,
      speaker: meta.speaker, step: '确认出发',
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: '行，就按这套来：' + desc + '。现在就登船？', buttons: btns
    });
  }

  function openFlowSkip(seat) {
    var meta = npcMeta(seat);
    var res = (global.SKLastPlay && SKLastPlay.apply) ? SKLastPlay.apply() : null;
    var snap = (res && res.snap) ? res.snap : { mode: 'control' };
    if (snap.mode === 'expedition') {
      snap = { mode: 'control', mapId: 'map2' };
      if (global.SKLastPlay && typeof SKLastPlay.apply === 'function') SKLastPlay.apply();
    }
    state.flow = { seatId: seat.id, mode: snap.mode, qIdx: 0 };
    state.activeSeatId = seat.id;
    var desc = (res && res.summary) ? res.summary : '默认配置';
    var text = (res && res.fresh)
      ? ('还没有上次的登船记录，先用默认配置：' + desc + '。要直接登船吗？')
      : ('行，按上次的来：' + desc + '。直接登船？');
    var btns = [
      { label: '重新配置', onClick: function () { openFlowStep(seat, snap.mode, 0); } },
      { label: '换个模式', onClick: function () { openFlowModePick(seat); } },
      { label: '进入舱段 · 出发', primary: true, onClick: flowLaunch }
    ];
    renderDlg({
      kind: 'npc', seat: seat, idx: 0,
      speaker: meta.speaker, step: '按上次的来',
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: text, buttons: btns
    });
  }

  function openNpcDialogue(seat, lineIdx) {
    if (seat && seat.id === 'expedition') { openExpeditionDlcDialog(seat, lineIdx || 0); return; }
    openFlowIntro(seat, lineIdx || 0);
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
    /* 2027-01-01 大厅精简：游览模式（游览条）暂时关闭 */
    if (!interactablesOn()) { endTour(true); return; }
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
    if (!seatAllowedOnMap(seat)) return;
    openNpcDialogue(seat, 0);
  }

  function triggerAction(action) {
    if (action === 'allmodes') {
      toggleDrawer('lobby-pop-config');
    } else if (action === 'tutorial') {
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
    } else if (action === 'armory') {
      closeAllDrawers();
      if (global.SKArmory) global.SKArmory.toggle();
      else showToast('战备演习仓模块未加载');
    } else if (action === 'social' || action === 'arcade' || action === 'tactical') {
      openConfigGroup(action);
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
    /* 更新大厅全部机械舱门开合动画（主角或巡逻船员靠近 2.6 米自动平滑滑开） */
    for (var di = 0; di < lobbyDoors.length; di++) {
      var ld = lobbyDoors[di];
      var nearDoor = Math.hypot(state.px - ld.x, state.py - ld.y) < 2.6;
      if (!nearDoor) {
        for (var ai = 0; ai < ambientCrew.length; ai++) {
          if (Math.hypot(ambientCrew[ai].x - ld.x, ambientCrew[ai].y - ld.y) < 2.4) { nearDoor = true; break; }
        }
      }
      var tgtOpen = nearDoor ? 1 : 0;
      ld.open = tgtOpen;
    }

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
      if (descEl) descEl.textContent = info.desc ? ('· ' + info.desc) : '';
      if (backWrap) backWrap.hidden = (rid === 'bridge');
    } else {
      if (nameEl) nameEl.textContent = '舰船走廊';
      if (descEl) descEl.textContent = '· 连接各舱室通道';
      if (backWrap) backWrap.hidden = false;
    }
  }

  /* ---------------- 全息沙盘命中与绘制 ---------------- */
  function getHoloTransform(cx, cy, radius) {
    var rx = radius;
    var ry = radius * (HOLO.ryRatio || 1.0);
    var sc = Math.max((rx * 2) / M.bounds.w, (ry * 2) / M.bounds.h) * 1.04;
    return { scale: sc, ox: cx - M.bounds.w * 0.5 * sc, oy: cy - M.bounds.h * 0.5 * sc, rx: rx, ry: ry };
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
    var list = activeSeats();
    for (var i = 0; i < list.length; i++) {
      if (Math.hypot(w[0] - list[i].x, w[1] - (list[i].y - 0.6)) <= 1.55) return list[i];
    }
    return null;
  }
  function hitTestTerminal(sx, sy) {
    if (!interactablesOn()) return null;
    var w = screenToWx(sx, sy);
    for (var i = 0; i < TERMINALS.length; i++) {
      var t = TERMINALS[i];
      if (t.x != null && Math.hypot(w[0] - t.x, w[1] - t.y) <= 1.6) return t;
    }
    return null;
  }
  function hitTestTunnel(sx, sy) {
    if (!interactablesOn()) return null;
    var tun = getActiveTunnel();
    if (!tun) return null;
    var w = screenToWx(sx, sy);
    var vx = tun.visualX != null ? tun.visualX : tun.x;
    var vy = tun.visualY != null ? tun.visualY : tun.y;
    return (Math.hypot(w[0] - tun.x, w[1] - tun.y) <= 1.85 || Math.hypot(w[0] - vx, w[1] - vy) <= 2.1) ? tun : null;
  }

  function showDeck02BriefingOnce() {
    try {
      if (global.localStorage && localStorage.getItem('rl_deck02_brief_seen') === '1') return;
    } catch (_) {}
    var greet = (global.SKLobbyStory && global.SKLobbyStory.greetings && global.SKLobbyStory.greetings.map2) || null;
    var cap = null;
    if (greet && greet.npcId) cap = SEATS.find(function (s) { return s.id === greet.npcId; }) || null;
    if (!cap) cap = SEATS[1] || SEATS[0];
    var storyNpc = (global.SKLobbyStory && global.SKLobbyStory.npcs && cap && global.SKLobbyStory.npcs[cap.id]) || {};
    function markSeen() {
      try { if (global.localStorage) localStorage.setItem('rl_deck02_brief_seen', '1'); } catch (_) {}
      closeAllDrawers();
    }
    renderDlg({
      kind: 'npc',
      seat: cap || null,
      speaker: (greet && greet.speaker) || 'Kesa · 下层战区教官',
      step: 'DECK 02 首次抵达',
      portrait: (greet && greet.portrait) || storyNpc.portrait || 'assets/npc/npc-tactical.webp',
      fallbackCrew: (greet && greet.fallbackCrew) || (cap ? ('assets/scene/crew/' + cap.crewFile) : 'assets/scene/crew/crew-04.webp'),
      text: (greet && greet.text) || '下层最近骚动得很厉害，你来得正好。对面盯着来巡检的博士想下手，往舱室里装炸弹，甚至直接强抢舱室——正好缺你这把老手帮忙压场。',
      buttons: [
        { label: '了解 · 开始探索', primary: true, onClick: markSeen },
        { label: '跳过简报', onClick: markSeen }
      ]
    });
  }

  /* ---------------- 跨舰换乘隧道：切图重建 + ~250ms 轻暗幕过渡 + 1.2s 冷却 ---------------- */
  function applyLobbyMap(nextMap, opts) {
    var map = nextMap || (global.SKMaps && typeof global.SKMaps.current === 'function' ? global.SKMaps.current() : null) || global.SKMapData;
    if (!map) return;
    M = map;
    var preset = getActivePreset(M.id);
    HOLO = { x: preset.holo.x, y: preset.holo.y, r: preset.holo.r, ryRatio: preset.holo.ryRatio || 1.0 };
    SPAWN = G.nearestFree(preset.spawn[0], preset.spawn[1]);

    resolveTerminals();
    rebuildLobbyDoors(M);
    loadLobbyBaseImg(M);

    /* 重定位当前甲板生效的圆桌 NPC：按 SKLobbyStory.npcsForDeck 过滤（map1 3 名，map2 2 名） */
    SEATS.forEach(function (s, idx) {
      var allow = seatAllowedOnMap(s, M.id);
      if (!allow) {
        /* 不在本层刷新的 NPC：清空寻路与碰撞状态，并隐藏铭牌 / 气泡 */
        s.moving = false;
        s.path = null;
        s.wait = 1.2;
        var tgIn = tagEls[s.id];
        if (tgIn) { tgIn.style.display = 'none'; tgIn.classList.remove('sel', 'hovered'); }
        var bkIn = barkEls[s.id];
        if (bkIn) { bkIn.style.display = 'none'; bkIn.classList.remove('show'); bkIn.textContent = ''; }
        s.wasNearBark = false;
        return;
      }
      var spCfg = preset.seats && preset.seats[s.id];
      if (spCfg) {
        s.pos = spCfg.pos.slice();
        s.waypoints = spCfg.waypoints.map(function (pt) { return pt.slice(); });
      }
      var p0 = G.nearestFree(s.pos[0], s.pos[1]);
      s.x = p0[0];
      s.y = p0[1];
      s.moving = false;
      s.path = null;
      s.wpIdx = 0;
      s.wait = 1.2 + idx * 0.7;
    });

    /* 焦点兜底：切层时若 activeSeatId 不在本层，自动回退为本层首位值守 NPC；悬停 / 对话同步失效清理 */
    if (!seatAllowedOnMap(state.activeSeatId, M.id)) {
      var firstAllowed = activeSeats(M.id)[0];
      state.activeSeatId = firstAllowed ? firstAllowed.id : 'tactical_pvp';
    }
    if (state.hoverSeatId && !seatAllowedOnMap(state.hoverSeatId, M.id)) state.hoverSeatId = null;
    if (state.dlg && state.dlg.seat && !seatAllowedOnMap(state.dlg.seat, M.id)) closeAllDrawers();
    if (state.nearPrompt && state.nearPrompt.type === 'seat' && !seatAllowedOnMap(state.nearPrompt.item, M.id)) state.nearPrompt = null;

    /* 同步巡检船员至当前地图任务点 */
    ambientCrew.forEach(function (amb, idx) {
      var pts = pointsForRooms(amb.rooms);
      amb.points = pts;
      var firstPt = pts[0] || { x: SPAWN[0], y: SPAWN[1], label: '例行巡检', kind: 'normal', room: 'bridge' };
      var p0 = standPosNear(firstPt.x, firstPt.y);
      amb.x = p0[0];
      amb.y = p0[1];
      amb.ptIdx = 0;
      amb.targetPt = firstPt;
      amb.path = null;
      amb.moving = false;
      amb.working = true;
      amb.workDur = 4.5 + idx * 0.5;
      amb.workLeft = 2.8 + idx * 0.5;
    });

    /* 玩家落位：由隧道进入时落在目标地图隧道出口外侧，否则落在默认出生点 */
    var tun = preset.tunnel;
    var land = (opts && opts.fromTunnel && tun)
      ? G.nearestFree(tun.exitX, tun.exitY)
      : SPAWN;
    state.px = land[0];
    state.py = land[1];
    state.camX = land[0];
    state.camY = land[1];
    state.path = null;
    state.pathGoal = null;
    state.teleportPulse = 1.0;

    updateRoomHUD();
    syncConfigPanel();
    if (minimapState && minimapState.open) drawMinimap();
  }

  function triggerTunnelTransfer() {
    var tun = getActiveTunnel();
    if (!tun) return;
    if (RELEASE && RELEASE.peerUrl) {
      var nowPeer = performance.now();
      if (state.tunnelBusy || nowPeer < state.tunnelCooldownUntil) return;
      state.tunnelCooldownUntil = nowPeer + 1200;
      playDoorSfx('open');
      openReleasePeer();
      return;
    }
    var nowMs = performance.now();
    if (state.tunnelBusy || nowMs < state.tunnelCooldownUntil) return;
    state.tunnelBusy = true;
    state.tunnelCooldownUntil = nowMs + 1200;
    state.keys = {};
    state.path = null;
    state.pathGoal = null;
    closeAllDrawers();

    var fadeEl = document.getElementById('lobby-tunnel-fade');
    if (fadeEl) fadeEl.classList.add('active');
    playDoorSfx('open');

    setTimeout(function () {
      state.pendingTunnelTransfer = true;
      var switched = null;
      if (global.SKMaps && typeof global.SKMaps.use === 'function') {
        switched = global.SKMaps.use(tun.nextMapId);
      }
      if (!switched) {
        state.pendingTunnelTransfer = false;
      }
      setTimeout(function () {
        if (fadeEl) fadeEl.classList.remove('active');
        state.tunnelBusy = false;
        showToast('已抵达「' + tun.targetName + '」· 当前出征地图已同步');
        if (tun.nextMapId === 'map2') {
          setTimeout(showDeck02BriefingOnce, 180);
        }
      }, 125);
    }, 125);
  }

  /* ---------------- 空间铭牌与情境气泡 DOM（4 位圆桌 NPC） ---------------- */
  var tagsHost = document.getElementById('lobby-seat-tags');
  var tagEls = {};
  var barkEls = {};
  /* 空间铭牌与走近情境气泡：由独立开关 npcDialogOn() 控制，初始隐藏避免非本甲板 NPC 首帧闪现 */
  if (tagsHost && npcDialogOn()) {
    SEATS.forEach(function (seat) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seat-tag';
      btn.textContent = seat.name;
      btn.style.display = 'none';
      btn.addEventListener('click', function () { activateSeat(seat); });
      tagsHost.appendChild(btn);
      tagEls[seat.id] = btn;

      var bk = document.createElement('div');
      bk.className = 'npc-bark';
      bk.setAttribute('aria-hidden', 'true');
      bk.style.display = 'none';
      tagsHost.appendChild(bk);
      barkEls[seat.id] = bk;
      seat.barkIdx = 0;
      seat.wasNearBark = false;
    });
  }
  var tunnelTagEl = null;
  if (tagsHost && interactablesOn()) {
    tunnelTagEl = document.createElement('button');
    tunnelTagEl.type = 'button';
    tunnelTagEl.id = 'lobby-tunnel-tag';
    tunnelTagEl.className = 'tunnel-tag';
    tunnelTagEl.style.display = 'none';
    tunnelTagEl.addEventListener('click', function () { triggerTunnelTransfer(); });
    tagsHost.appendChild(tunnelTagEl);
  }

  /* ---------------- M 键 11 舱室舰船迷你图（5 大终端导引 + 瞬移 / 自动寻路） ---------------- */
  var minimapEl = document.getElementById('lobby-minimap');
  var minimapCanvas = document.getElementById('lobby-minimap-canvas');
  var minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  var minimapHoverTip = document.getElementById('minimap-hover-tip');
  var minimapState = { open: false, mode: 'tp', hoverRoom: null };

  function walkToRoom(roomId) {
    var r = M.rooms.find(function (rm) { return rm.id === roomId; });
    if (!r) return;
    var dst = (roomId === 'bridge')
      ? SPAWN
      : G.nearestFree(r.rect[0] + r.rect[2] * 0.5, r.rect[1] + r.rect[3] * 0.5);
    var p = G.astar(state.px, state.py, dst[0], dst[1]);
    if (p && p.length) {
      state.path = G.smoothPath(p);
      state.pathGoal = dst;
      state.pathPulse = 1.0;
      showToast('正在自动寻路前往「' + r.name + '」');
    } else {
      teleportToRoom(roomId);
    }
  }

  function getMinimapTransform() {
    var cw = minimapCanvas ? minimapCanvas.width : 760;
    var ch = minimapCanvas ? minimapCanvas.height : 520;
    var pad = 26;
    var sc = Math.min((cw - pad * 2) / M.bounds.w, (ch - pad * 2) / M.bounds.h);
    return {
      sc: sc,
      ox: (cw - M.bounds.w * sc) * 0.5,
      oy: (ch - M.bounds.h * sc) * 0.5,
      cw: cw,
      ch: ch
    };
  }

  function hitTestMinimapRoom(clientX, clientY) {
    if (!minimapCanvas) return null;
    var rect = minimapCanvas.getBoundingClientRect();
    var sx = (clientX - rect.left) * (minimapCanvas.width / Math.max(1, rect.width));
    var sy = (clientY - rect.top) * (minimapCanvas.height / Math.max(1, rect.height));
    var tf = getMinimapTransform();
    var mx = (sx - tf.ox) / tf.sc, my = (sy - tf.oy) / tf.sc;
    for (var i = 0; i < M.rooms.length; i++) {
      if (G.inPoly(mx, my, M.rooms[i].poly)) return M.rooms[i];
    }
    return null;
  }

  function drawMinimap() {
    if (!minimapState.open || !minimapCtx || !minimapCanvas) return;
    var tf = getMinimapTransform();
    var c = minimapCtx;
    c.clearRect(0, 0, tf.cw, tf.ch);
    /* 走廊连线 */
    c.lineCap = 'butt';
    M.corridors.forEach(function (cr) {
      c.beginPath();
      cr.pts.forEach(function (pt, i) {
        var px = tf.ox + pt[0] * tf.sc, py = tf.oy + pt[1] * tf.sc;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      });
      c.strokeStyle = 'rgba(72, 88, 108, 0.58)';
      c.lineWidth = Math.max(4, M.scale.corridor_w * tf.sc);
      c.stroke();
    });
    /* 11 舱室底面 */
    M.rooms.forEach(function (r) {
      var isHover = minimapState.hoverRoom && minimapState.hoverRoom.id === r.id;
      var isCur = state.curRoomId === r.id;
      var term = interactablesOn() ? TERMINAL_BY_ROOM[r.id] : null; /* 2027-01-01 大厅精简：终端标注关闭 */
      c.beginPath();
      r.poly.forEach(function (pt, i) {
        var px = tf.ox + pt[0] * tf.sc, py = tf.oy + pt[1] * tf.sc;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      });
      c.closePath();
      c.fillStyle = isHover ? 'rgba(237,187,99, 0.28)'
        : isCur ? 'rgba(237,187,99, 0.18)'
        : term ? 'rgba(59, 130, 246, 0.15)' : 'rgba(28, 37, 50, 0.90)';
      c.fill();
      if (isHover || term) {
        c.strokeStyle = isHover ? SKPal.sand : 'rgba(126, 147, 166, 0.55)';
        c.lineWidth = isHover ? 2.2 : 1.3;
        c.stroke();
      }
    });
    /* 战术掩体几何层（高/低/膝/玻璃四档分色 + poly 精确轮廓） */
    var cMetaMap = (M.COVER_META || (global.SKMapData && global.SKMapData.COVER_META)) || {};
    (M.cover || []).forEach(function (cv) {
      if (!cv) return;
      if (cv.walkable) {
        if (cv.w > 0 && cv.h > 0) {
          c.save(); c.setLineDash([4, 3]);
          c.strokeStyle = 'rgba(237,187,99, 0.55)'; c.lineWidth = 1.2;
          c.strokeRect(tf.ox + cv.x * tf.sc, tf.oy + cv.y * tf.sc, cv.w * tf.sc, cv.h * tf.sc);
          c.restore();
        }
        return;
      }
      var cm = cv.kind ? cMetaMap[cv.kind] : null;
      var tier = (cv.tier === 'high' || cv.tier === 'low' || cv.tier === 'knee' || cv.tier === 'glass')
        ? cv.tier : ((cm && cm.tier) || 'low');
      c.beginPath();
      if (Array.isArray(cv.poly) && cv.poly.length >= 3) {
        for (var pi = 0; pi < cv.poly.length; pi++) {
          var px = tf.ox + cv.poly[pi][0] * tf.sc, py = tf.oy + cv.poly[pi][1] * tf.sc;
          if (pi === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
      } else if (cv.w > 0 && cv.h > 0) {
        c.rect(tf.ox + cv.x * tf.sc, tf.oy + cv.y * tf.sc, cv.w * tf.sc, cv.h * tf.sc);
      } else return;
      if (tier === 'high') {
        c.fillStyle = 'rgba(15, 22, 32, 0.92)';
        c.strokeStyle = 'rgba(168, 194, 222, 0.72)';
        c.lineWidth = 1.1;
      } else if (tier === 'glass') {
        c.fillStyle = 'rgba(72, 188, 236, 0.34)';
        c.strokeStyle = 'rgba(130, 218, 252, 0.85)';
        c.lineWidth = 1.0;
      } else if (tier === 'low') {
        c.fillStyle = 'rgba(104, 128, 154, 0.56)';
        c.strokeStyle = 'rgba(176, 198, 220, 0.55)';
        c.lineWidth = 0.85;
      } else {
        c.fillStyle = 'rgba(124, 144, 166, 0.28)';
        c.strokeStyle = 'rgba(154, 174, 196, 0.32)';
        c.lineWidth = 0.7;
      }
      c.fill();
      c.stroke();
    });
    /* 真实结构墙体与斜墙（天然露出全部门洞通道） */
    c.strokeStyle = 'rgba(216, 230, 245, 0.88)';
    c.lineWidth = Math.max(1.8, tf.sc * 0.36);
    c.lineCap = 'round';
    c.beginPath();
    (M.walls || []).forEach(function (sg) {
      if (!Array.isArray(sg) || !sg[0] || !sg[1]) return;
      c.moveTo(tf.ox + sg[0][0] * tf.sc, tf.oy + sg[0][1] * tf.sc);
      c.lineTo(tf.ox + sg[1][0] * tf.sc, tf.oy + sg[1][1] * tf.sc);
    });
    (M.slantedWalls || []).forEach(function (sw) {
      if (!Array.isArray(sw) || !sw[0] || !sw[1]) return;
      c.moveTo(tf.ox + sw[0][0] * tf.sc, tf.oy + sw[0][1] * tf.sc);
      c.lineTo(tf.ox + sw[1][0] * tf.sc, tf.oy + sw[1][1] * tf.sc);
    });
    c.stroke();
    /* 舱室名称 + 5 大功能终端标注（置顶） */
    M.rooms.forEach(function (r) {
      var isHover = minimapState.hoverRoom && minimapState.hoverRoom.id === r.id;
      var term = interactablesOn() ? TERMINAL_BY_ROOM[r.id] : null; /* 2027-01-01 大厅精简：终端标注关闭 */
      var cx = tf.ox + (r.label ? r.label[0] : (r.rect[0] + r.rect[2] * 0.5)) * tf.sc;
      var cy = tf.oy + (r.label ? r.label[1] : (r.rect[1] + r.rect[3] * 0.5)) * tf.sc;
      c.font = '600 12px system-ui,"Microsoft YaHei",sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(7, 11, 18, 0.92)';
      c.lineWidth = 3.0;
      c.strokeText(r.name, cx, term ? cy - 8 : cy);
      c.fillStyle = isHover ? SKPal.sandBright : SKPal.n100;
      c.fillText(r.name, cx, term ? cy - 8 : cy);

      if (term) {
        var tagTxt = '[' + term.short + ']';
        c.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
        var icoIm = hubIconReady[term.iconIdx] ? hubIconImgs[term.iconIdx] : null;
        var hasIco = !!(icoIm && icoIm.naturalWidth > 0);
        var tw = Math.ceil(c.measureText(tagTxt).width + (hasIco ? 24 : 10));
        var tx0 = Math.round(cx - tw * 0.5);
        c.fillStyle = 'rgba(12, 24, 42, 0.92)';
        c.fillRect(tx0, Math.round(cy + 2), tw, 16);
        c.strokeStyle = SKPal.n300;
        c.lineWidth = 1;
        c.strokeRect(tx0 + 0.5, Math.round(cy + 2) + 0.5, tw - 1, 15);
        if (hasIco) {
          c.drawImage(icoIm, tx0 + 3, Math.round(cy + 3), 14, 14);
          c.fillStyle = SKPal.n150;
          c.fillText(tagTxt, cx + 7, cy + 10);
        } else {
          c.fillStyle = SKPal.n150;
          c.fillText(tagTxt, cx, cy + 10);
        }
      }
    });
    /* 玩家实时位置光点 + 朝向视锥 */
    var mx = tf.ox + state.px * tf.sc, my = tf.oy + state.py * tf.sc;
    if (Number.isFinite(state.ang)) {
      var cg = c.createRadialGradient(mx, my, 2, mx, my, 22);
      cg.addColorStop(0, 'rgba(237,187,99, 0.45)');
      cg.addColorStop(1, 'rgba(237,187,99, 0)');
      c.fillStyle = cg;
      c.beginPath();
      c.moveTo(mx, my);
      c.arc(mx, my, 22, state.ang - 0.46, state.ang + 0.46);
      c.closePath();
      c.fill();
    }
    c.fillStyle = SKPal.sand;
    c.strokeStyle = SKPal.n1000;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(mx, my, 5.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  function setMinimapOpen(open) {
    if (!minimapEl) return;
    minimapState.open = !!open;
    minimapEl.hidden = !minimapState.open;
    if (minimapState.open) {
      closeAllDrawers();
      drawMinimap();
    }
  }

  if (minimapEl) {
    minimapEl.addEventListener('click', function (ev) {
      if (ev.target === minimapEl) setMinimapOpen(false);
    });
    var mmClose = document.getElementById('minimap-close');
    if (mmClose) mmClose.addEventListener('click', function () { setMinimapOpen(false); });
    minimapEl.querySelectorAll('[data-mm-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        minimapState.mode = btn.getAttribute('data-mm-mode') === 'walk' ? 'walk' : 'tp';
        minimapEl.querySelectorAll('[data-mm-mode]').forEach(function (b) {
          b.classList.toggle('sel', b === btn);
        });
      });
    });
  }
  if (minimapCanvas) {
    minimapCanvas.addEventListener('mousemove', function (ev) {
      var r = hitTestMinimapRoom(ev.clientX, ev.clientY);
      minimapState.hoverRoom = r;
      if (minimapHoverTip) {
        if (r) {
          var term = interactablesOn() ? TERMINAL_BY_ROOM[r.id] : null; /* 2027-01-01 大厅精简：终端标注关闭 */
          var info = ROOM_INFO[r.id] || { title: r.name, desc: '' };
          minimapHoverTip.textContent = info.title + (term ? (' · [' + term.label + '] ' + term.desc) : (info.desc ? (' · ' + info.desc) : '')) + (minimapState.mode === 'walk' ? ' · 点击自动寻路' : ' · 点击一键瞬移');
        } else {
          minimapHoverTip.textContent = '悬停舱室查看舱室信息，点击舱室前往';
        }
      }
      drawMinimap();
    });
    minimapCanvas.addEventListener('click', function (ev) {
      var r = hitTestMinimapRoom(ev.clientX, ev.clientY);
      if (!r) return;
      markGuide('holo');
      setMinimapOpen(false);
      if (minimapState.mode === 'walk') walkToRoom(r.id);
      else teleportToRoom(r.id);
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
        if (state.nearPrompt.type === 'tunnel') triggerTunnelTransfer();
        else if (state.nearPrompt.type === 'seat') activateSeat(state.nearPrompt.item);
        else if (state.nearPrompt.type === 'term') triggerAction(state.nearPrompt.item.action);
        else if (state.nearPrompt.type === 'task') tryOpenTaskPreview(state.nearPrompt.item);
        else if (state.nearPrompt.type === 'door') {
          var dr = state.nearPrompt.item;
          dr.locked = !dr.locked;
          dr.manualLocked = dr.locked;
          dr.lockFlash = 1.0;
          playDoorSfx(dr.locked ? 'lock' : 'open');
          showToast(dr.locked ? '舱门门禁已上锁（演示局内封门）· 再按 E 解锁' : '舱门门禁已解锁 · 自动感应滑开');
        }
      }
      return;
    }
    if (k === 'm') {
      ev.preventDefault();
      setMinimapOpen(!minimapState.open);
      return;
    }
    if (k === 'h') {
      ev.preventDefault();
      setMinimapOpen(false);
      teleportToRoom('bridge');
      return;
    }
    if (k === 'escape') {
      if (minimapState.open) setMinimapOpen(false);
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
    var hs = hitTestSeat(sx, sy);
    var htn = hs ? null : hitTestTunnel(sx, sy);
    var ht = (hs || htn) ? null : hitTestTerminal(sx, sy);
    state.hoverRoomId = null;
    state.hoverSeatId = hs ? hs.id : null;
    state.hoverTunnel = !!htn;
    state.hoverTermId = ht ? ht.id : null;
    canvas.style.cursor = (hs || htn || ht) ? 'pointer' : 'crosshair';
  });

  canvas.addEventListener('click', function (ev) {
    if (!isLobbyVisible()) return;
    var rect = canvas.getBoundingClientRect();
    var sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;

    var hs = hitTestSeat(sx, sy);
    if (hs && npcDialogOn()) { activateSeat(hs); return; }

    var htn = hitTestTunnel(sx, sy);
    if (htn) {
      if (Math.hypot(state.px - htn.x, state.py - htn.y) <= 2.6) {
        triggerTunnelTransfer();
      } else {
        var tpDst = G.nearestFree(htn.x, htn.y);
        var tpPath = G.astar(state.px, state.py, tpDst[0], tpDst[1]);
        if (tpPath && tpPath.length) {
          state.path = G.smoothPath(tpPath);
          state.pathGoal = tpDst;
          state.pathPulse = 1.0;
        }
      }
      return;
    }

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

  /* 绑定 HUD 按钮与 main.js 联动（#btn-go 兼容桥接直连 #home-go） */
  var btnGoCompat = document.getElementById('btn-go');
  if (btnGoCompat) {
    btnGoCompat.addEventListener('click', function () {
      var go = document.getElementById('home-go');
      if (go && !go.disabled) go.click();
    });
  }
  var modeTrig = document.getElementById('lobby-mode-trigger');
  if (modeTrig && !modeTrig.hasAttribute('data-lobby-action')) {
    modeTrig.addEventListener('click', function () {
      toggleDrawer('lobby-pop-config');
    });
  }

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

  /* 全屏指令台胶水：遮罩关闭、立即出击、置灰扩展条拦截、战区 Tab 锚点 */
  var cfgOverlay = document.getElementById('lobby-pop-config');
  if (cfgOverlay) {
    cfgOverlay.addEventListener('click', function (ev) {
      if (ev.target === cfgOverlay) closeAllDrawers();
    });
  }
  var cfgLaunchBtn = document.getElementById('cfg-launch-btn');
  if (cfgLaunchBtn) {
    cfgLaunchBtn.addEventListener('click', function () { flowLaunch(); });
  }
  /* 置灰扩展项（expedition 独立 DLC / online 多人联机预告）：点击一律拦截，不切模式、不开局 */
  pickEl.querySelectorAll('#cfg-extension-strip .mode-dev, [data-mode].mode-dev').forEach(function (btn) {
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      var m = btn.getAttribute('data-mode');
      showToast(m === 'online'
        ? '多人实时联机对战 · 开发中，敬请期待'
        : '跨层探险战役 · 独立 DLC 扩展包 · 敬请期待');
    });
  });
  /* 战区 Tab：切图与模式应用由 main.js 唯一调度，此处只同步面板显隐，不抢先点击默认模式（保留各战区上次选择） */
  pickEl.querySelectorAll('#home-mode-groups [data-mode-group]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var g = btn.getAttribute('data-mode-group');
      setActiveConfigGroup(normGroup(g), { syncOnly: true });
    });
  });
  global.addEventListener('sk:mapchange', function (ev) {
    var nextMap = (ev && ev.detail && ev.detail.map) || (global.SKMaps && typeof global.SKMaps.current === 'function' ? global.SKMaps.current() : null);
    var fromTunnel = !!state.pendingTunnelTransfer;
    state.pendingTunnelTransfer = false;
    applyLobbyMap(nextMap, { fromTunnel: fromTunnel });
  });
  if (global.SKAssets && typeof SKAssets.onChange === 'function') {
    SKAssets.onChange(function () { syncConfigPanel(); });
  }

  /* 监听模式/身份/人数切换后即时刷新底部摘要 */
  pickEl.addEventListener('click', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-mode-group],[data-mode],[data-role],[data-arcade-rule],[data-team-size]')) {
      setTimeout(syncDockSummary, 0);
    }
  });
  global.addEventListener('sk:mode', function () { setTimeout(syncDockSummary, 0); });
  global.addEventListener('sk:teamsize', function () { setTimeout(syncDockSummary, 0); });

  /* ---------------- 真实地图真源全息沙盘（Map 1 / Map 2 1:1 坐标严格对齐） ---------------- */
  function drawHoloShip(T, cx, cy, radius) {
    if (radius < 12) return;
    var tf = getHoloTransform(cx, cy, radius);
    var sc = tf.scale, ox = tf.ox, oy = tf.oy;
    var seat = SEATS.find(function (s) { return s.id === state.activeSeatId; });
    var hlSet = {};
    if (seat && seat.rooms) seat.rooms.forEach(function (id) { hlSet[id] = true; });
    var hasRealBase = !!(baseReady && !baseIsFallback && baseImg && baseImg.naturalWidth > 0);

    ctx.save();
    /* 1. 全息桌内圈裁剪区（严格贴合原全息发光内圈，不做额外圆心偏移、不铺纯黑实心底圆） */
    var rxTable = tf.rx, ryTable = tf.ry;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rxTable, ryTable, 0, 0, Math.PI * 2);
    ctx.clip();

    /* 2. 当前战区真实底图铺满内圈（无黑边），叠加 0.78 透明度与低饱和青灰滤层融进台面光效 */
    if (hasRealBase) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.drawImage(baseImg, ox, oy, M.bounds.w * sc, M.bounds.h * sc);
      ctx.restore();
    }

    /* 3. 低饱和青灰滤层 + 细坐标网格（透出原发光全息台面质感） */
    ctx.fillStyle = 'rgba(22, 46, 60, 0.28)';
    ctx.fillRect(cx - rxTable, cy - ryTable, rxTable * 2, ryTable * 2);

    var gridStep = Math.max(8, Math.round(radius * 0.14));
    ctx.strokeStyle = 'rgba(138, 168, 196, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = Math.floor((cx - rxTable) / gridStep) * gridStep; gx <= cx + rxTable; gx += gridStep) {
      ctx.moveTo(gx + 0.5, cy - ryTable);
      ctx.lineTo(gx + 0.5, cy + ryTable);
    }
    for (var gy = Math.floor((cy - ryTable) / gridStep) * gridStep; gy <= cy + ryTable; gy += gridStep) {
      ctx.moveTo(cx - rxTable, gy + 0.5);
      ctx.lineTo(cx + rxTable, gy + 0.5);
    }
    ctx.stroke();

    /* 4. 走廊拓扑线（与 SKMaps 1:1 同源） */
    ctx.lineCap = 'butt';
    (M.corridors || []).forEach(function (c) {
      ctx.beginPath();
      c.pts.forEach(function (p, i) {
        var px = ox + p[0] * sc, py = oy + p[1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = hasRealBase ? 'rgba(148, 178, 206, 0.24)' : 'rgba(196, 180, 151, 0.34)';
      ctx.lineWidth = Math.max(1.0, ((M.scale && M.scale.corridor_w) || 4) * sc * 0.36);
      ctx.stroke();
    });

    /* 5. SKMaps 真实房间多边形轮廓（中央全息沙盘仅作展示，不响应舱室悬停/点击瞬移） */
    var pulse = 0.5 + 0.5 * Math.sin(T * 2.6);
    M.rooms.forEach(function (r) {
      var isHl = !!hlSet[r.id];
      var term = interactablesOn() ? TERMINAL_BY_ROOM[r.id] : null;
      ctx.beginPath();
      r.poly.forEach(function (p, i) {
        var px = ox + p[0] * sc, py = oy + p[1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = term ? ('rgba(107, 155, 194, ' + (0.14 + pulse * 0.06).toFixed(3) + ')')
        : isHl ? ('rgba(196, 180, 151, ' + (0.10 + pulse * 0.05).toFixed(3) + ')')
        : (hasRealBase ? 'rgba(107, 155, 194, 0.05)' : 'rgba(154, 166, 180, 0.12)');
      ctx.strokeStyle = term ? 'rgba(107, 155, 194, 0.85)'
        : isHl ? 'rgba(196, 180, 151, 0.72)'
        : 'rgba(148, 178, 206, 0.42)';
      ctx.lineWidth = term ? 1.25 : 0.9;
      ctx.fill();
      ctx.stroke();

      if (term) {
        var tx = ox + (r.rect[0] + r.rect[2] * 0.5) * sc;
        var ty = oy + (r.rect[1] + r.rect[3] * 0.5) * sc;
        ctx.fillStyle = SKPal.n150;
        ctx.beginPath();
        ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '600 9px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(191, 219, 254, 0.92)';
        ctx.fillText(term.short, Math.round(tx), Math.round(ty - 3));
      }
    });

    /* 6. 关键战术点位标注（热点区 / 爆破点，仅当当前地图声明时绘制） */
    var anchors = M.modeAnchors || {};
    var tacPts = [];
    if (anchors.control && Array.isArray(anchors.control.zones)) {
      anchors.control.zones.forEach(function (z, idx) {
        if (z && typeof z.x === 'number' && typeof z.y === 'number') {
          tacPts.push({ x: z.x, y: z.y, tag: 'H' + (idx + 1), color: 'rgba(107, 155, 194, 0.82)' });
        }
      });
    }
    if (anchors.demolition && Array.isArray(anchors.demolition.sites)) {
      anchors.demolition.sites.forEach(function (sObj, idx) {
        if (sObj && typeof sObj.x === 'number' && typeof sObj.y === 'number') {
          tacPts.push({ x: sObj.x, y: sObj.y, tag: sObj.id || (idx === 0 ? 'A' : 'B'), color: 'rgba(192, 102, 102, 0.86)' });
        }
      });
    }
    tacPts.forEach(function (pt) {
      var px = ox + pt.x * sc, py = oy + pt.y * sc;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(px - 2), Math.round(py - 2), 4, 4);
    });

    /* 7. 主角在沙盘上的实时光点 */
    var mx = ox + state.px * sc, my = oy + state.py * sc;
    ctx.fillStyle = SKPal.sand;
    ctx.beginPath();
    ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
    ctx.fill();

    /* 8. 轻度边缘柔化使沙盘自然融入原发光台面内圈 */
    var rimShade = ctx.createRadialGradient(cx, cy, ryTable * 0.72, cx, cy, Math.max(rxTable, ryTable));
    rimShade.addColorStop(0, 'rgba(14, 28, 38, 0)');
    rimShade.addColorStop(1, 'rgba(14, 28, 38, 0.26)');
    ctx.fillStyle = rimShade;
    ctx.fillRect(cx - rxTable, cy - ryTable, rxTable * 2, ryTable * 2);
    ctx.restore();

    /* 9. 缓慢旋转的 4 段低饱和暗铜断弧外环（贴合当前地图椭圆比例） */
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, (HOLO.ryRatio || 1.0));
    ctx.rotate(T * 0.14);
    ctx.strokeStyle = 'rgba(196, 180, 151, 0.42)';
    ctx.lineWidth = 1.1;
    for (var a = 0; a < 4; a++) {
      var a0 = a * Math.PI * 0.5 + 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, radius - 1, a0, a0 + Math.PI * 0.32);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  /* 大厅全船 10 个实体通风管道口渲染（含气闸新管道，与局内 M.pipes 1:1 同步） */
  function drawLobbyPipes(T, s) {
    if (!M.pipes || !M.pipes.length) return;
    var size = 1.9 * s;
    for (var i = 0; i < M.pipes.length; i++) {
      var q = M.pipes[i];
      var sp = wxToScreen(q.x, q.y);
      if (sp[0] < -100 || sp[0] > global.innerWidth + 100 || sp[1] < -100 || sp[1] > global.innerHeight + 100) continue;
      var x = sp[0], y = sp[1];
      var im = pipeImgs[q.room];
      if (im && im.complete && im.naturalWidth) {
        ctx.drawImage(im, x - size * 0.5, y - size * 0.5, size, size);
      } else {
        ctx.fillStyle = 'rgba(14, 18, 23, 0.94)';
        ctx.strokeStyle = 'rgba(237,187,99, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.fillRect(x - 0.72 * s, y - 0.54 * s, 1.44 * s, 1.08 * s);
        ctx.strokeRect(x - 0.72 * s, y - 0.54 * s, 1.44 * s, 1.08 * s);
      }
      /* 管道口呼吸指示灯 */
      var lx = x + 0.62 * s, ly = y - 0.46 * s;
      var pulse = Math.pow(0.5 + 0.5 * Math.sin(T * 3.6 + (q.x + q.y) * 0.17), 2.2);
      var glowA = 0.24 + 0.76 * pulse;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 0.58 * s);
      glow.addColorStop(0, 'rgba(255,242,196,' + (0.78 * glowA).toFixed(3) + ')');
      glow.addColorStop(0.3, 'rgba(255,190,96,' + (0.34 * glowA).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255,146,40,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 0.58 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* 大厅实体双开机械舱门渲染（挂载 door-panel.webp + 门框金属底色 + 状态指示灯 + 平滑滑开） */
  function drawLobbyDoors(T, s) {
    if (!lobbyDoors.length) return;
    var LIFT = 0.24 * s;
    for (var i = 0; i < lobbyDoors.length; i++) {
      var d = lobbyDoors[i];
      var sp = wxToScreen(d.x, d.y);
      if (sp[0] < -120 || sp[0] > global.innerWidth + 120 || sp[1] < -120 || sp[1] > global.innerHeight + 120) continue;
      var cx = sp[0], cy = sp[1], len = d.w * s, dep = 0.42 * s;

      /* 地面滑轨与门槛 */
      var doorAng = (typeof d.angle === 'number' && isFinite(d.angle)) ? d.angle : (d.horiz ? 0 : Math.PI / 2);
      ctx.save();
      ctx.translate(cx, cy);
      if (doorAng) ctx.rotate(doorAng);
      ctx.fillStyle = 'rgba(6,9,13,.66)';
      ctx.fillRect(-len / 2 - 0.08 * s, -dep / 2, len + 0.16 * s, dep);
      ctx.fillStyle = d.locked ? 'rgba(239,68,68,.38)' : 'rgba(237,187,99,.20)';
      ctx.fillRect(-len / 2, -dep / 2 + 0.5, len, Math.max(1, 0.03 * s));
      ctx.restore();

      /* 双开机械门叶 */
      ctx.save();
      ctx.translate(cx, cy - LIFT);
      if (doorAng) ctx.rotate(doorAng);
      ctx.fillStyle = 'rgba(0,0,0,.58)';
      ctx.fillRect(-len / 2, -dep / 2 + 2, len, dep);
      ctx.fillStyle = 'rgba(22,29,39,.98)';
      ctx.fillRect(-len / 2, -dep / 2, len, dep);
      ctx.strokeStyle = d.locked ? 'rgba(239,68,68,.82)' : 'rgba(130,152,175,.48)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-len / 2, -dep / 2, len, dep);

      ctx.save();
      ctx.beginPath();
      ctx.rect(-len / 2 + 1, -dep / 2 + 1, len - 2, dep - 2);
      ctx.clip();
      var slide = d.open * (len / 2 + 0.04 * s);
      var alpha = 1 - d.open * 0.45;
      var activeDoorImg = (M && M.id === 'map2' && doorMap2Ready && doorMap2Img.naturalWidth) ? doorMap2Img : (doorReady && doorImg.naturalWidth ? doorImg : null);
      if (activeDoorImg) {
        var sw = activeDoorImg.naturalWidth / 2, sh = activeDoorImg.naturalHeight;
        ctx.globalAlpha = alpha;
        ctx.drawImage(activeDoorImg, 0, 0, sw, sh, -len / 2 - slide, -dep / 2, len / 2, dep);
        ctx.drawImage(activeDoorImg, sw, 0, sw, sh, slide, -dep / 2, len / 2, dep);
        ctx.globalAlpha = 1;
      } else {
        /* 仅当贴图未加载完时的工业钢板梯度降级 */
        var dg = ctx.createLinearGradient(0, -dep / 2, 0, dep / 2);
        dg.addColorStop(0, SKPal.n550);
        dg.addColorStop(0.5, SKPal.n650);
        dg.addColorStop(1, SKPal.n750);
        ctx.fillStyle = dg;
        ctx.fillRect(-len / 2 - slide, -dep / 2, len / 2, dep);
        ctx.fillRect(slide, -dep / 2, len / 2, dep);
      }
      if (d.open < 0.5) {
        ctx.strokeStyle = d.locked
          ? ('rgba(248,113,113,' + (0.68 + 0.30 * Math.sin(T * 7.0)).toFixed(2) + ')')
          : ('rgba(237,187,99,' + (0.45 + 0.22 * Math.sin(T * 4.5 + d.x)).toFixed(2) + ')');
        ctx.lineWidth = d.locked ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -dep / 2 + 1);
        ctx.lineTo(0, dep / 2 - 1);
        ctx.stroke();
      }
      ctx.restore();

      /* 门框状态指示灯（绿=通行，琥珀=待机，红=手动封门演示） */
      var ledCol = d.locked ? SKPal.red : (d.open > 0.35 ? SKPal.green : SKPal.sand);
      ctx.fillStyle = ledCol;
      ctx.fillRect(-len / 2 + 2, -dep / 2 - 2, 4, 2);
      ctx.fillRect(len / 2 - 6, -dep / 2 - 2, 4, 2);
      ctx.restore();
    }
  }

  /* ---------------- 重型垂直升降梯渲染（DECK 01 ↔ DECK 02：黄黑警戒平台 + 导轨 + 机械闸门 + 工业指示灯） ---------------- */
  function drawTransferTunnel(T, s) {
    var tun = getActiveTunnel();
    if (!tun) return;
    var vx = tun.visualX != null ? tun.visualX : tun.x;
    var vy = tun.visualY != null ? tun.visualY : tun.y;
    var sp = wxToScreen(vx, vy);
    var onScreen = sp[0] > -180 && sp[0] < global.innerWidth + 180 && sp[1] > -180 && sp[1] < global.innerHeight + 180;
    var dist = Math.hypot(state.px - tun.x, state.py - tun.y);
    var isNear = dist <= 2.6;
    var isHover = !!state.hoverTunnel;
    var active = isNear || isHover;
    var pulse = 0.5 + 0.5 * Math.sin(T * (active ? 5.0 : 2.2));
    var isDeck2 = currentMapId() === 'map2';

    if (onScreen) {
      var cx = sp[0], cy = sp[1];
      var fw = (isDeck2 ? 5.6 : 2.6) * s;
      var fh = (isDeck2 ? 5.6 : 4.0) * s;
      var hw = fw * 0.5, hh = fh * 0.5;
      var rx = cx - hw, ry = cy - hh;

      ctx.save();
      /* 1. 升降井深钢底座与重型外框 */
      ctx.fillStyle = SKPal.n950;
      ctx.fillRect(rx - 3, ry - 3, fw + 6, fh + 6);
      ctx.fillStyle = SKPal.n750;
      ctx.fillRect(rx, ry, fw, fh);

      /* 2. 黄黑斜纹警戒边框（工业重型升降平台） */
      var stripeW = Math.max(4, Math.round(0.24 * s));
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, fw, fh);
      ctx.clip();
      ctx.fillStyle = SKPal.sandDim;
      ctx.fillRect(rx, ry, fw, fh);
      ctx.strokeStyle = SKPal.n850;
      ctx.lineWidth = Math.max(4, Math.round(0.22 * s));
      var span = fw + fh;
      var step = Math.max(10, Math.round(0.55 * s));
      for (var d = -fh; d < span; d += step) {
        ctx.beginPath();
        ctx.moveTo(rx + d, ry);
        ctx.lineTo(rx + d - fh, ry + fh);
        ctx.stroke();
      }
      ctx.restore();

      /* 3. 内部防滑花纹钢甲板 */
      var ix = rx + stripeW, iy = ry + stripeW;
      var iw = Math.max(8, fw - stripeW * 2), ih = Math.max(8, fh - stripeW * 2);
      ctx.fillStyle = active ? SKPal.n600 : SKPal.n700;
      ctx.fillRect(ix, iy, iw, ih);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);
      /* 对角加强筋 */
      ctx.strokeStyle = 'rgba(15, 20, 28, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ix + 2, iy + 2); ctx.lineTo(ix + iw - 2, iy + ih - 2);
      ctx.moveTo(ix + iw - 2, iy + 2); ctx.lineTo(ix + 2, iy + ih - 2);
      ctx.stroke();

      /* 4. 两侧重型垂直导轨与机械铆钉 */
      var railW = Math.max(3, Math.round(0.16 * s));
      ctx.fillStyle = SKPal.n550;
      ctx.fillRect(rx - 2, ry + 2, railW, fh - 4);
      ctx.fillRect(rx + fw - railW + 2, ry + 2, railW, fh - 4);
      ctx.fillStyle = SKPal.n350;
      for (var rv = 0; rv < 4; rv++) {
        var rvy = ry + 6 + rv * ((fh - 12) / 3);
        ctx.fillRect(rx - 1, rvy - 1, 2, 2);
        ctx.fillRect(rx + fw - 1, rvy - 1, 2, 2);
      }

      /* 5. 东侧（或北侧）机械闸门（靠近时微启） */
      var gateGap = active ? Math.round(ih * 0.28) : 2;
      var gateX = isDeck2 ? (ix + iw * 0.5) : (rx + fw - 3);
      ctx.fillStyle = active ? SKPal.sand : SKPal.n350;
      if (!isDeck2) {
        var halfG = Math.max(4, (ih - gateGap) * 0.5);
        ctx.fillRect(gateX, iy, 4, halfG);
        ctx.fillRect(gateX, iy + ih - halfG, 4, halfG);
      } else {
        var halfW = Math.max(4, (iw - gateGap) * 0.5);
        ctx.fillRect(ix, ry - 2, halfW, 4);
        ctx.fillRect(ix + iw - halfW, ry - 2, halfW, 4);
      }

      /* 6. DECK 01 / DECK 02 工业指示灯与钢印铭牌 */
      var ledOn = active ? SKPal.green : (pulse > 0.5 ? SKPal.sand : SKPal.sandDeep);
      ctx.fillStyle = SKPal.n950;
      ctx.fillRect(cx - 28, ry - 15, 56, 13);
      ctx.strokeStyle = active ? SKPal.sand : SKPal.n500;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 27.5, ry - 14.5, 55, 12);
      ctx.fillStyle = ledOn;
      ctx.fillRect(cx - 24, ry - 11, 5, 5);
      ctx.font = '700 9px ui-monospace,Consolas,monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? SKPal.sandBright : SKPal.n150;
      ctx.fillText(tun.deckTo || 'DECK 02', cx - 16, ry - 8.5);

      ctx.strokeStyle = active ? SKPal.sand : 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = active ? 2 : 1.3;
      ctx.strokeRect(rx + 0.5, ry + 0.5, fw - 1, fh - 1);

      if (!isNear) {
        ctx.font = '600 10px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isHover ? SKPal.sand : 'rgba(203, 213, 225, 0.85)';
        ctx.fillText('重型升降梯 · ' + (tun.deckFrom || 'DECK 01') + '↔' + (tun.deckTo || 'DECK 02'), Math.round(cx), Math.round(ry + fh + 5));
      }
      ctx.restore();
    }

    /* 走近 <= 2.6 米时浮现工业升降梯交互铭牌 */
    if (tunnelTagEl) {
      var dlgOpen = !!(state.dlg || minimapState.open);
      var showTag = onScreen && !dlgOpen && (isNear || isHover);
      tunnelTagEl.textContent = (RELEASE && RELEASE.peerUrl)
        ? ('重型升降梯 · ' + releasePeerLabel() + ' [E] ↗')
        : ('重型升降梯 · 前往「' + tun.targetName + '」[E]');
      tunnelTagEl.classList.toggle('show', showTag);
      tunnelTagEl.style.display = showTag ? '' : 'none';
      if (showTag) {
        var tsp = wxToScreen(vx, vy - (isDeck2 ? 3.1 : 2.3));
        var tw = tunnelTagEl.offsetWidth || 200;
        var th = tunnelTagEl.offsetHeight || 26;
        var tx = Math.round(tsp[0] - tw * 0.5);
        var ty = Math.round(tsp[1] - th - 6);
        if (tunnelTagEl._tx !== tx || tunnelTagEl._ty !== ty) {
          tunnelTagEl._tx = tx;
          tunnelTagEl._ty = ty;
          tunnelTagEl.style.transform = 'translate3d(' + tx + 'px, ' + ty + 'px, 0)';
        }
      }
    }
  }

  /* Map 2 正式底图未出图时的工业几何甲板回退层（叠合 holo-ship-model.webp + 清晰舱室/走廊/掩体） */
  function drawFallbackDeck(s) {
    ctx.save();
    /* 走廊地面 */
    if (M.corridors && M.corridors.length) {
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      M.corridors.forEach(function (c) {
        if (!c.pts || !c.pts.length) return;
        ctx.beginPath();
        c.pts.forEach(function (pt, idx) {
          var p = wxToScreen(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        });
        ctx.strokeStyle = SKPal.n750;
        ctx.lineWidth = (M.scale && M.scale.corridor_w ? M.scale.corridor_w : 4) * s;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(130, 152, 178, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    }
    /* 舱室甲板与墙体边线 */
    if (M.rooms && M.rooms.length) {
      M.rooms.forEach(function (r) {
        if (!r.poly || !r.poly.length) return;
        ctx.beginPath();
        r.poly.forEach(function (pt, idx) {
          var p = wxToScreen(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        });
        ctx.closePath();
        ctx.fillStyle = r.id === 'bridge' ? 'rgba(26, 36, 49, 0.92)' : 'rgba(18, 25, 35, 0.90)';
        ctx.fill();
        ctx.strokeStyle = r.id === 'bridge' ? 'rgba(237,187,99, 0.65)' : 'rgba(116, 138, 162, 0.48)';
        ctx.lineWidth = 2;
        ctx.stroke();
      });
    }
    /* 掩体与结构柱 */
    if (M.cover && M.cover.length) {
      M.cover.forEach(function (cov) {
        var p0 = wxToScreen(cov.x, cov.y);
        ctx.fillStyle = 'rgba(34, 44, 58, 0.92)';
        ctx.strokeStyle = 'rgba(154, 172, 192, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p0[0], p0[1], cov.w * s, cov.h * s);
        ctx.strokeRect(p0[0] + 0.5, p0[1] + 0.5, Math.max(1, cov.w * s - 1), Math.max(1, cov.h * s - 1));
      });
    }
    ctx.restore();
  }

  /* 中央会议室各出口地面与门楣 Wayfinding 功能标牌（预留 hub-icons-sheet.webp 图标位 + 矢量文字降级） */
  var WAYFIND_DEST = {
    warehouse: { text: '仓库 · 探险备战', iconIdx: 4 },
    cam:       { text: '监控 · 历史回放', iconIdx: 1 },
    ecosys:    { text: '生态 / 气闸登船', iconIdx: 4 },
    transit:   { text: '食堂 → 医疗/军械', iconIdx: 2 }
  };
  function drawBridgeWayfinding(T, s) {
    if (!lobbyDoors.length) return;
    for (var i = 0; i < lobbyDoors.length; i++) {
      var d = lobbyDoors[i];
      if (d.roomId !== 'bridge') continue;
      var dest = WAYFIND_DEST[d.otherRoomId];
      if (!dest) continue;
      var ox = d.x, oy = d.y;
      if (d.axis === 't') oy += 1.05;
      else if (d.axis === 'b') oy -= 1.05;
      else if (d.axis === 'l') ox += 1.35;
      else if (d.axis === 'r') ox -= 1.35;
      var sp = wxToScreen(ox, oy);
      if (sp[0] < -120 || sp[0] > global.innerWidth + 120 || sp[1] < -60 || sp[1] > global.innerHeight + 60) continue;

      ctx.save();
      ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
      var tw = Math.ceil(ctx.measureText(dest.text).width);
      var pw = tw + 26, ph = 20;
      var bx = Math.round(sp[0] - pw * 0.5), by = Math.round(sp[1] - ph * 0.5);
      ctx.fillStyle = 'rgba(9, 13, 20, 0.80)';
      ctx.fillRect(bx, by, pw, ph);
      ctx.strokeStyle = 'rgba(237,187,99, 0.48)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, pw - 1, ph - 1);

      /* 图标槽：优先绘制独立终端图标 hub-ico-*.webp，未就绪或离线时静默降级为矢量菱形 */
      var wfIco = hubIconReady[dest.iconIdx] ? hubIconImgs[dest.iconIdx] : null;
      if (wfIco && wfIco.naturalWidth > 0) {
        ctx.drawImage(wfIco, bx + 5, by + 3, 14, 14);
      } else {
        ctx.fillStyle = SKPal.sand;
        ctx.beginPath();
        ctx.moveTo(bx + 11, by + 6);
        ctx.lineTo(bx + 15, by + 10);
        ctx.lineTo(bx + 11, by + 14);
        ctx.lineTo(bx + 7, by + 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(229, 235, 244, 0.92)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(dest.text, bx + 22, by + ph * 0.5);
      ctx.restore();
    }
  }

  /* 通用：绘制红色闪烁轮廓框 + 红色平滑呼吸向下指引箭头（彻底取代陈词滥调的小菱形） */
  function drawRedHighlightArrow(cx, cy, boxW, boxH, T, strong, s) {
    var pulse = 0.5 + 0.5 * Math.sin(T * (strong ? 4.8 : 3.2) + cx * 0.03);
    var rx = Math.round(cx - boxW * 0.5), ry = Math.round(cy - boxH * 0.5);
    var rw = Math.round(boxW), rh = Math.round(boxH);
    ctx.save();
    ctx.fillStyle = 'rgba(235, 56, 46, ' + (strong ? (0.10 + 0.08 * pulse) : 0.05).toFixed(3) + ')';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(255, 68, 56, ' + (strong ? (0.60 + 0.38 * pulse) : (0.34 + 0.24 * pulse)).toFixed(3) + ')';
    ctx.lineWidth = strong ? 1.8 : 1.2;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

    /* 红色向下指引箭头（像素取整杜绝震动） */
    var bob = Math.round(Math.sin(T * 4.0 + cx * 0.02) * (strong ? 3 : 2));
    var ax = Math.round(cx), ay = ry - 6 + bob;
    var aw = strong ? 7 : 5.5, ah = strong ? 8 : 6.5;
    ctx.fillStyle = 'rgba(255, 68, 56, ' + (strong ? (0.85 + 0.15 * pulse) : 0.68).toFixed(3) + ')';
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - aw, ay - ah);
    ctx.lineTo(ax - aw * 0.35, ay - ah);
    ctx.lineTo(ax - aw * 0.35, ay - ah - 5);
    ctx.lineTo(ax + aw * 0.35, ay - ah - 5);
    ctx.lineTo(ax + aw * 0.35, ay - ah);
    ctx.lineTo(ax + aw, ay - ah);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawTerminals(T, s) {
    if (!interactablesOn()) return; /* 2027-01-01 大厅精简：不绘制地面终端图标/高亮 */
    TERMINALS.forEach(function (t) {
      if (t.x == null) return;
      var sp = wxToScreen(t.x, t.y);
      if (sp[0] < -60 || sp[0] > global.innerWidth + 60 || sp[1] < -60 || sp[1] > global.innerHeight + 60) return;
      var isHover = state.hoverTermId === t.id;
      var isNear = state.nearPrompt && state.nearPrompt.type === 'term' && state.nearPrompt.item.id === t.id;
      var bw = (isNear || isHover ? 1.25 : 1.0) * s;
      var bh = (isNear || isHover ? 0.95 : 0.78) * s;
      drawRedHighlightArrow(sp[0], sp[1], bw, bh, T, isNear || isHover, s);

      /* 走近后底部已有 [E] 提示时不再头顶重复标注，避免冗余 */
      var tIco = hubIconReady[t.iconIdx] ? hubIconImgs[t.iconIdx] : null;
      if (tIco && tIco.naturalWidth > 0) {
        var icoSz = Math.max(16, Math.min(26, Math.round(0.56 * s)));
        ctx.save();
        ctx.globalAlpha = (isNear || isHover) ? 0.96 : 0.82;
        ctx.drawImage(tIco, Math.round(sp[0] - icoSz * 0.5), Math.round(sp[1] - icoSz * 0.5), icoSz, icoSz);
        ctx.restore();
      }
      if (!isNear) {
        ctx.save();
        ctx.font = '600 11px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isHover ? SKPal.sandBright : 'rgba(226,232,240,0.86)';
        ctx.fillText(t.label, Math.round(sp[0]), Math.round(sp[1] + bh * 0.5 + 6));
        ctx.restore();
      }
    });
  }

  function drawTaskPoints(T, s) {
    if (!M.points || !M.points.length) return;
    var activeTaskMap = {};
    ambientCrew.forEach(function (amb) {
      if (amb.working && amb.targetPt) activeTaskMap[amb.targetPt.label] = amb;
    });

    M.points.forEach(function (pt) {
      var sp = wxToScreen(pt.x, pt.y);
      if (sp[0] < -60 || sp[0] > global.innerWidth + 60 || sp[1] < -60 || sp[1] > global.innerHeight + 60) return;
      var worker = activeTaskMap[pt.label];
      var distP = Math.hypot(state.px - pt.x, state.py - pt.y);
      var isNear = state.nearPrompt && state.nearPrompt.type === 'task' && state.nearPrompt.item === pt;
      if (!worker && distP > 10.5) return;

      /* 查找所属设备掩体，直接用红色闪烁轮廓包裹真实设备 + 顶部红色箭头 */
      var cov = M.cover && M.cover.find(function (c) {
        return pt.x >= c.x - 0.35 && pt.x <= c.x + c.w + 0.35 && pt.y >= c.y - 0.35 && pt.y <= c.y + c.h + 0.35;
      });
      var cx = sp[0], cy = sp[1], bw = 1.15 * s, bh = 0.88 * s;
      if (cov) {
        var p0 = wxToScreen(cov.x, cov.y);
        bw = cov.w * s;
        bh = cov.h * s;
        cx = p0[0] + bw * 0.5;
        cy = p0[1] + bh * 0.5;
      }
      drawRedHighlightArrow(cx, cy, bw, bh, T, isNear || !!worker, s);

      /* 靠近已弹出底部 [E] 提示或已有巡检员头顶显示「检修 · 任务名」时不再重复写第二遍任务名 */
      if (!isNear && !worker && distP < 5.2) {
        ctx.save();
        ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(232,238,246,0.85)';
        ctx.shadowColor = 'rgba(5,8,13,0.95)';
        ctx.shadowBlur = 3;
        ctx.fillText(pt.label, Math.round(cx), Math.round(cy + bh * 0.5 + 5));
        ctx.restore();
      }
    });
  }

  function drawActors(T, s) {
    var BOX_W = 1.26, BOX_H = 1.72;
    var actors = [];

    activeSeats().forEach(function (seat) {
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
        var ambPal = [2, 4, 5, 8, 9][ambientCrew.indexOf(amb) % 5];
        var ambCols = sheetCols(amb.img);
        var arow = amb.moving ? amb.facing : (amb.working ? amb.facing : 2);
        var acol = amb.moving ? (Math.floor(amb.walkT * (ambCols * 1.45)) % ambCols) : (Math.floor(T * 2.5) % ambCols);
        drawGroundedSprite(amb.img, acol, arow, asp[0], asp[1], amb.x, amb.y, s, amb.moving, amb.walkT, 0.96, ambPal, amb.yaw);
        /* NPC 正在维修任务点时：头顶显示极简工况短签 + 2px 哑光进度细条（对话态压暗至 0.25 聚焦主轴） */
        if (amb.working && amb.targetPt) {
          var pct = Math.max(0, Math.min(1, 1 - amb.workLeft / Math.max(0.5, amb.workDur)));
          var lx = Math.round(asp[0]);
          var ly = Math.round(asp[1] - BOX_H * s * 0.92);
          ctx.save();
          if (state.dlg) ctx.globalAlpha = 0.25;
          ctx.font = '500 10px system-ui,"Microsoft YaHei",sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(216, 234, 246, 0.86)';
          ctx.shadowColor = 'rgba(5,8,13,0.95)';
          ctx.shadowBlur = 3;
          ctx.fillText('检修 · ' + amb.targetPt.label, lx, ly - 4);
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(14, 18, 23, 0.86)';
          ctx.fillRect(lx - 22, ly - 2, 44, 3);
          ctx.fillStyle = amb.targetPt.kind === 'hard' ? SKPal.sand : SKPal.n250;
          ctx.fillRect(lx - 22, ly - 2, Math.round(44 * pct), 3);
          ctx.restore();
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
          grad.addColorStop(0, isNear ? 'rgba(237,187,99,0.28)' : 'rgba(237,187,99,0.22)');
          grad.addColorStop(1, 'rgba(237,187,99,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sp[0], sp[1], rad, 0, Math.PI * 2);
          ctx.fill();
        }
        var im = crewImgs[seat.id];
        var seatCols = sheetCols(im);
        var seatPalMap = { social: 1, tactical_pvp: 3, expedition: 7, core_bio: 11 };
        var row = seat.moving ? seat.facing : (isNear ? seat.facing : 2);
        var col = seat.moving ? (Math.floor(seat.walkT * (seatCols * 1.35)) % seatCols) : (Math.floor(T * 2.2) % seatCols);
        drawGroundedSprite(im, col, row, sp[0], sp[1], seat.x, seat.y, s, seat.moving, seat.walkT, (isSel || isHover || isNear) ? 1 : 0.96, seatPalMap[seat.id] || 1, seat.yaw);
        ctx.restore();

        var tag = tagEls[seat.id];
        if (tag) {
          var onScreen = sp[0] > -40 && sp[0] < global.innerWidth + 40 && sp[1] > -40 && sp[1] < global.innerHeight + 40;
          var dlgActive = !!state.dlg;
          var dlgSeatId = (state.dlg && state.dlg.seat && state.dlg.seat.id) || null;
          tag.style.display = onScreen ? '' : 'none';
          tag.classList.toggle('sel', isSel);
          tag.classList.toggle('hovered', isHover || isNear);
          tag.classList.toggle('is-dlg-dim', dlgActive && seat.id !== dlgSeatId);
          tag.classList.toggle('is-dlg-focus', dlgActive && seat.id === dlgSeatId);
          /* 浮标只保留纯粹名字，[E] 交互由底部交互栏统一承担，杜绝重复注释 */
          tag.textContent = seat.name;
          if (onScreen) {
            var side = seat.x >= HOLO.x ? 1 : -1;
            var tsp = wxToScreen(seat.x + side * 1.45, seat.y - 0.82);
            var tw = tag.offsetWidth || 0;
            var th = tag.offsetHeight || 0;
            var tx = Math.round(tsp[0] - tw * 0.5);
            var ty = Math.round(tsp[1] - th);
            if (tag._tx !== tx || tag._ty !== ty) {
              tag._tx = tx;
              tag._ty = ty;
              tag.style.transform = 'translate3d(' + tx + 'px, ' + ty + 'px, 0)';
            }
          }
        }
        /* NPC 走近（<= 3.5 米）头顶弹出情境短句气泡（对话打开时自动避让隐藏） */
        var bk = barkEls[seat.id];
        if (bk) {
          var distBark = Math.hypot(state.px - seat.x, state.py - seat.y);
          var dlgOpen = !!(state.dlg || minimapState.open);
          var showBark = npcDialogOn() && onScreen && !dlgOpen && distBark <= 3.5;
          if (showBark && !seat.wasNearBark) {
            var lines = getNpcBarks(seat.id);
            if (lines.length) {
              bk.textContent = lines[seat.barkIdx % lines.length];
              seat.barkIdx = (seat.barkIdx + 1) % lines.length;
            }
          }
          seat.wasNearBark = showBark;
          bk.classList.toggle('show', showBark);
          bk.style.display = showBark ? '' : 'none';
          if (showBark) {
            var bsp = wxToScreen(seat.x, seat.y - 1.55);
            var bw = bk.offsetWidth || 160;
            var bh = bk.offsetHeight || 28;
            var bx = Math.round(bsp[0] - bw * 0.5);
            var by = Math.round(bsp[1] - bh - 10);
            if (bk._bx !== bx || bk._by !== by) {
              bk._bx = bx;
              bk._by = by;
              bk.style.transform = 'translate3d(' + bx + 'px, ' + by + 'px, 0)';
            }
          }
        }
      } else {
        /* 玩家本体 */
        var psp = wxToScreen(state.px, state.py);
        ctx.save();
        /* 脚底定位圈 */
        ctx.strokeStyle = 'rgba(237,187,99, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(psp[0], psp[1] + 0.04 * s, 0.40 * s, 0.16 * s, 0, 0, Math.PI * 2);
        ctx.stroke();

        var pCols = sheetCols(playerImg);
        var prow = state.moving ? state.facing : 2;
        var pcol = state.moving ? (Math.floor(state.walkT * (pCols * 1.6)) % pCols) : (Math.floor(T * 2.2) % pCols);
        drawGroundedSprite(playerImg, pcol, prow, psp[0], psp[1], state.px, state.py, s, state.moving, state.walkT, 1, 0, state.yaw);

        /* 玩家自定义名称牌（对话态压暗至 0.25 避免抢夺焦点） */
        var meInput = document.getElementById('home-name-me');
        var meName = (meInput && meInput.value.trim()) || '船员 01';
        if (state.dlg) ctx.globalAlpha = 0.25;
        ctx.font = '600 11.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = SKPal.sandBright;
        ctx.shadowColor = 'rgba(5,8,13,0.95)';
        ctx.shadowBlur = 4;
        ctx.fillText(meName, Math.round(psp[0]), Math.round(psp[1] - BOX_H * s * 0.88));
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
      state.yaw = Math.atan2(vx, vy);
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
        state.yaw = Math.atan2(dx, dy);
        if (Math.abs(dx) > Math.abs(dy)) state.facing = dx > 0 ? 4 : 3;
        else state.facing = dy > 0 ? 0 : 1;
      }
    }

    if (state.moving) {
      state.walkT += dt;
      markGuide('moved');
    }

    /* 当前甲板生效的剧情 NPC 在圆桌外圈开阔通道经 A* 寻路自然踱步，玩家走近 <= 3.5 米或对话时立即停步转向 */
    activeSeats().forEach(function (seat) {
      var distP = Math.hypot(state.px - seat.x, state.py - seat.y);
      var talkingToMe = state.dlg && state.dlg.seat && state.dlg.seat.id === seat.id;
      if (distP <= 3.5 || talkingToMe) {
        seat.moving = false;
        var dxp = state.px - seat.x, dyp = state.py - seat.y;
        seat.yaw = Math.atan2(dxp, dyp);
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
        seat.yaw = Math.atan2(dx, dy);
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
          amb.yaw = Math.atan2(dxt, dyt);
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
        amb.yaw = Math.atan2(dx, dy);
        if (Math.abs(dx) > Math.abs(dy)) amb.facing = dx > 0 ? 4 : 3;
        else amb.facing = dy > 0 ? 0 : 1;
      }
    });

    if (state.pathPulse > 0) state.pathPulse = Math.max(0, state.pathPulse - dt * 1.4);
    if (state.teleportPulse > 0) state.teleportPulse = Math.max(0, state.teleportPulse - dt * 1.8);

    /* 镜头柔和跟随主角（在中央会议室时略偏向圆桌中心，让全息沙盘始终构图舒展） */
    var camTx = state.px, camTy = state.py;
    if (Math.hypot(state.px - HOLO.x, state.py - HOLO.y) < 8.5) {
      camTx = state.px * 0.45 + HOLO.x * 0.55;
      camTy = state.py * 0.45 + HOLO.y * 0.55;
    }
    var k = Math.min(1, dt * 6.5);
    state.camX += (camTx - state.camX) * k;
    state.camY += (camTy - state.camY) * k;
    state.camScale += (state.targetScale - state.camScale) * k;

    /* 实体跨舰换乘隧道：开发态直接走入核心区（<= 1.05 米）自动触发切图；分包发版态改为走近显示外链按钮，避免误触外跳 */
    var activeTun = getActiveTunnel();
    var distTun = activeTun ? Math.hypot(state.px - activeTun.x, state.py - activeTun.y) : 999;
    if (!(RELEASE && RELEASE.peerUrl) && activeTun && distTun <= 1.05 && !state.tunnelBusy && performance.now() >= state.tunnelCooldownUntil) {
      triggerTunnelTransfer();
    }

    /* 探测最近交互实体 */
    var best = null, bestD = 2.6;
    /* 2027-01-01 大厅精简：升降梯交互、NPC 对话、功能终端提示全部关闭；分包发版态保留外链升降梯提示 */
    if ((interactablesOn() || (RELEASE && RELEASE.peerUrl)) && activeTun && distTun <= 2.6) {
      bestD = distTun;
      best = {
        type: 'tunnel',
        item: activeTun,
        label: (RELEASE && RELEASE.peerUrl)
          ? ('重型升降梯 · ' + releasePeerLabel() + ' [E] ↗')
          : ('重型升降梯 · 前往「' + activeTun.targetName + '」[E]')
      };
    }
    if (npcDialogOn()) activeSeats().forEach(function (seat) {
      var d = Math.hypot(state.px - seat.x, state.py - seat.y);
      if (d < bestD) { bestD = d; best = { type: 'seat', item: seat, label: '按 E 与「' + seat.name + '」对话' }; }
    });
    if (interactablesOn()) TERMINALS.forEach(function (t) {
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
    if (!best && lobbyDoors.length) {
      var doorBestD = 2.35;
      for (var dIdx = 0; dIdx < lobbyDoors.length; dIdx++) {
        var ldr = lobbyDoors[dIdx];
        var dd = Math.hypot(state.px - ldr.x, state.py - ldr.y);
        if (dd < doorBestD) {
          doorBestD = dd;
          best = { type: 'door', item: ldr, label: ldr.locked ? '按 E 解锁舱门门禁' : '按 E 试锁舱门（门禁演示）' };
        }
      }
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
    /* 更新大厅全部机械舱门开合动画（靠近平滑滑开 + 轻机械气动音效 ±5% 音高微抖） */
    for (var di = 0; di < lobbyDoors.length; di++) {
      var ld = lobbyDoors[di];
      var distMeDoor = Math.hypot(state.px - ld.x, state.py - ld.y);
      var nearDoor = distMeDoor < 2.6;
      if (!nearDoor) {
        for (var ai = 0; ai < ambientCrew.length; ai++) {
          if (Math.hypot(ambientCrew[ai].x - ld.x, ambientCrew[ai].y - ld.y) < 2.4) { nearDoor = true; break; }
        }
      }
      var tgtOpen = ld.locked ? 0 : (nearDoor ? 1 : 0);
      if (tgtOpen > 0.5 && !ld.wasOpen && distMeDoor < 10) playDoorSfx('open');
      else if (tgtOpen < 0.5 && ld.wasOpen && distMeDoor < 10) playDoorSfx('close');
      ld.wasOpen = tgtOpen > 0.5;
      ld.open += (tgtOpen - ld.open) * Math.min(1, dt * 8.5);
      if (Math.abs(tgtOpen - ld.open) < 0.01) ld.open = tgtOpen;
      if (ld.lockFlash > 0) ld.lockFlash = Math.max(0, ld.lockFlash - dt * 2.5);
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

    /* 1. 绘制统一星舰整船纵深结构底图（唯一真源 SKHullBg；按当前地图 hullBg 透传背景真源） */
    if (global.SKHullBg && SKHullBg.drawBackground) {
      var _hullOpts = {
        width: global.innerWidth, height: global.innerHeight,
        camX: state.camX, camY: state.camY,
        boundsW: M.bounds.w, boundsH: M.bounds.h,
        blackout: false, alpha: 0.98, parallax: 1.05
      };
      var _hb = (M && M.hullBg) || null;
      if (_hb) {
        if (typeof _hb.src === 'string' && _hb.src) _hullOpts.src = _hb.src;
        if (typeof _hb.scaleMul === 'number') _hullOpts.scaleMul = _hb.scaleMul;
        if (typeof _hb.parallax === 'number') _hullOpts.parallax = _hb.parallax;
        if (typeof _hb.maxShiftRatio === 'number') _hullOpts.maxShiftRatio = _hb.maxShiftRatio;
      }
      SKHullBg.drawBackground(ctx, _hullOpts);
    } else {
      ctx.fillStyle = SKPal.n800;
      ctx.fillRect(0, 0, global.innerWidth, global.innerHeight);
    }
    var p0 = wxToScreen(0, 0);
    var _sx = function (x) { return wxToScreen(x, 0)[0]; };
    var _sy = function (y) { return wxToScreen(0, y)[1]; };
    var _mh = (M && M.renderHooks) || null;
    var _drawUndercut = (_mh && typeof _mh.drawUndercut === 'function') ? _mh.drawUndercut
      : (global.SKHullBg && SKHullBg.drawShipUndercut ? SKHullBg.drawShipUndercut : null);
    var _traceClip = (_mh && typeof _mh.traceClipPath === 'function') ? _mh.traceClipPath
      : (global.SKHullBg && SKHullBg.traceShipClipPath ? SKHullBg.traceShipClipPath : null);
    var _drawRealism = (_mh && typeof _mh.drawCorridorRealism === 'function') ? _mh.drawCorridorRealism
      : (global.SKHullBg && SKHullBg.drawCorridorRealism ? SKHullBg.drawCorridorRealism : null);
    if (baseReady && !baseIsFallback && baseMapId === M.id) {
      /* 唯一真源：2.5D 船壳南向下沿 → 紧致裁剪 → 底图 → 墙体/走廊 AO 纵深（优先走 M.renderHooks） */
      if (_drawUndercut) _drawUndercut(ctx, M, _sx, _sy, s, false);
      ctx.save();
      if (_traceClip) {
        _traceClip(ctx, M, _sx, _sy);
        ctx.clip();
      }
      drawLobbyTiledBase(ctx, baseImg, M, p0[0], p0[1], M.bounds.w * s, M.bounds.h * s);
      /* 适度压低大厅地板网格线对比度，突出人物、铭牌与情境气泡 */
      ctx.fillStyle = 'rgba(8, 12, 18, 0.14)';
      ctx.fillRect(p0[0], p0[1], M.bounds.w * s, M.bounds.h * s);
      if (_drawRealism) _drawRealism(ctx, M, _sx, _sy, s, false);
      ctx.restore();
    } else {
      /* Map 2 正式底图未出图或底图加载中：先绘工业几何甲板 + 淡化全息回退底图 */
      drawFallbackDeck(s);
      if (baseReady && baseImg && baseImg.naturalWidth) {
        ctx.save();
        if (_traceClip) {
          _traceClip(ctx, M, _sx, _sy);
          ctx.clip();
        }
        ctx.globalAlpha = 0.22;
        drawLobbyTiledBase(ctx, baseImg, M, p0[0], p0[1], M.bounds.w * s, M.bounds.h * s);
        ctx.restore();
      }
    }

    drawLobbyPipes(T, s);
    drawLobbyDoors(T, s);
    drawBridgeWayfinding(T, s);
    drawTransferTunnel(T, s);
    if (global.SKPbrLight && SKPbrLight.drawRoomAtmosphere) {
      SKPbrLight.drawRoomAtmosphere(ctx, M, null, false, _sx, _sy, s, T);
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
      ctx.strokeStyle = 'rgba(237,187,99, 0.72)';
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
      ctx.strokeStyle = 'rgba(237,187,99, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-r * 0.5, -r * 0.5, r, r);
      ctx.restore();
    }
    if (state.teleportPulse > 0) {
      var tp = wxToScreen(state.px, state.py);
      ctx.save();
      ctx.strokeStyle = 'rgba(237,187,99, ' + state.teleportPulse.toFixed(2) + ')';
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

    /* 5.5 地图 2.5D 视差前景墙顶层（角色走过南墙北侧时自然产生立体遮挡与镜头视差） */
    if (_mh && typeof _mh.drawForeground === 'function') {
      _mh.drawForeground(ctx, M, _sx, _sy, s, false, state.camX, state.camY);
    }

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
    openConfigGroup: openConfigGroup,
    closeAllDrawers: closeAllDrawers,
    talkTo: function (seatId) {
      var s = SEATS.find(function (x) { return x.id === seatId; });
      if (s && seatAllowedOnMap(s)) openNpcDialogue(s, 0);
    },
    activeNpcIds: function () { return activeSeats().map(function (x) { return x.id; }); },
    startTour: startTour,
    endTour: endTour
  });

  syncDockSummary();
  syncGuideUI();
  updateRoomHUD();
  ensureRunning();
})(window);

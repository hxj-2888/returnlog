/* =============================================================
 * SKLobbyWalk · 可自由走动实景飞船大厅、登船选图与全屏指令台（返航录 V3.5）
 * -------------------------------------------------------------
 * 职责：
 *   · 登船选图与加载简报（#boot-loader 渐进增强：Map 1/Map 2 切换 + core/lobby/map 分包进度 + 自动登船门禁）
 *   · 全屏两栏模式指令台（#lobby-pop-config：左 65% 平铺全分组大卡 + 右 35% 选图/简报/参数/出击）
 *   · 战绩结算页（#end）准全屏运行时增强（大字比分 + 左右同向双栏 + 本人/MVP 双重高亮 + 返回大厅）
 *   · 实景飞船大厅（右下角快速出击、真实舱门气动声与 E 键试锁、3.5 格 NPC 短句气泡、11 舱室 Wayfinding 与 M 键舰图）
 *   · 零构建、file:// 离线兼容、IIFE，严禁 import/export、fetch()、ctx.getImageData()
 * ============================================================= */
(function (global) {
  'use strict';

  var M = global.SKMapData;
  var G = global.SKGeo;
  if (!M || !G) return;

  /* 预留 3 张新 UI 美术资产标准路径（未落盘时使用现有金属资产 + 工业 CSS/Canvas 回退，绝不发盲请求触发 ERR_FILE_NOT_FOUND） */
  var UI_ART_ASSETS = {
    bubbleBark: 'assets/ui/bubble-bark-9slice.webp',
    ctaLaunch:  'assets/ui/cta-launch-states.webp',
    hubIcons:   'assets/ui/hub-icons-sheet.webp'
  };
  var uiArtFlags = { bubbleBark: false, ctaLaunch: false, hubIcons: false };
  var hubIconsImg = null;

  var ROOM_INFO = {
    bridge:    { title: '中央会议室', desc: '全息沙盘与召集核心' },
    armory:    { title: '军械库',     desc: '战术与竞技模式终端' },
    med:       { title: '医疗间',     desc: '新手教程与训练终端' },
    cam:       { title: '监控室',     desc: '历史对局回放终端' },
    warehouse: { title: '仓库',       desc: '探险物资备战区 · 东接食堂' },
    engine:    { title: '引擎室',     desc: '动力核心舱段 · 重型涡轮区' },
    airlock:   { title: '气闸',       desc: '登船出征终端 · 上通生态舱' },
    ecosys:    { title: '生态舱',     desc: '氧气循环生态区 · 下通气闸' },
    power:     { title: '配电室',     desc: '全船电网总闸 · 断电核心' },
    transit:   { title: '食堂',       desc: '补给与撤离枢纽 · 四通八达' },
    fun:       { title: '娱乐室',     desc: '本局 15 人名单终端' }
  };

  /* 圆桌 4 常驻剧情 NPC + 3.5 格近身情境短句 */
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
      rooms: ['bridge', 'ecosys', 'power', 'cam'],
      barks: [
        '航线日志两小时前被改过一次，随时可以拉响召集令。',
        '十五名船员里混进了伪装者，先认清各舱室管道口吧。'
      ]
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
      rooms: ['bridge', 'armory', 'med', 'fun'],
      barks: [
        '军械库靶场已就绪，5v5 到 7v7 实弹演习随时开打。',
        '卡住掩体用右键开镜，比盲目冲锋有效得多。'
      ]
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
      rooms: ['airlock', 'ecosys', 'warehouse', 'armory', 'transit'],
      barks: [
        '西南气闸外的残骸信号还在闪烁，整备好就能出发。',
        '四幕爬塔与战术遗物都已校准，随时开启远征。'
      ]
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
      rooms: ['bridge', 'fun', 'med', 'power'],
      barks: [
        '生态舱培养罐在渗液，十秒后就可能爆发感染。',
        '守核心别只顾着撤，抢到物资箱叠起火力才能扛住。'
      ]
    }
  ];

  /* 全船自主巡检船员 */
  var AMBIENT_CREW_DEFS = [
    { id: 'amb-1', crewFile: 'crew-03.webp', name: '生态检修员', rooms: ['ecosys', 'airlock', 'med'] },
    { id: 'amb-2', crewFile: 'crew-05.webp', name: '动力轮机员', rooms: ['engine', 'power'] },
    { id: 'amb-3', crewFile: 'crew-06.webp', name: '监控值班员', rooms: ['cam', 'bridge', 'fun'] },
    { id: 'amb-4', crewFile: 'crew-09.webp', name: '军械技术员', rooms: ['armory', 'transit'] },
    { id: 'amb-5', crewFile: 'crew-10.webp', name: '仓储盘点员', rooms: ['warehouse', 'transit', 'airlock'] }
  ];

  /* 5 大功能终端（同步用于大厅地面热区、中央全息沙盘与 M 键迷你舰船图） */
  var TERMINALS = [
    { id: 'term-med',     room: 'med',     short: '教程', label: '新手教程',   desc: '1 分钟实战训练关与 4 页图文速览', action: 'tutorial', hubIdx: 0 },
    { id: 'term-cam',     room: 'cam',     short: '回放', label: '载入回放',   desc: '查看历史对局轨迹与事件时间轴',     action: 'replay',   hubIdx: 1 },
    { id: 'term-armory',  room: 'armory',  short: '战术', label: '战术配置',   desc: '直达全屏模式台与竞技战术参数',   action: 'tactical', hubIdx: 2 },
    { id: 'term-fun',     room: 'fun',     short: '名单', label: '本局名单',   desc: '自定义本局 15 名船员代号与随机池', action: 'roster',   hubIdx: 3 },
    { id: 'term-airlock', room: 'airlock', short: '气闸', label: '气闸登船',   desc: '按当前配置直接登船出击进入舱段', action: 'launch',   hubIdx: 4 }
  ];

  /* 中央会议室 5 处出口 Wayfinding 工业导引标牌 */
  var BRIDGE_SIGNS = [
    { cid: 'c12a', label: '仓库 · 备战区',       dir: '↑', hubIdx: 2, dx: 0,    dy: -0.95 },
    { cid: 'c12b', label: '仓库 · 物资通道',     dir: '↑', hubIdx: 2, dx: 0,    dy: -0.95 },
    { cid: 'c3',   label: '监控(回放)/娱乐(名单)', dir: '→', hubIdx: 1, dx: 0.95, dy: 0 },
    { cid: 'c2',   label: '食堂/医疗(教程)/军械', dir: '↘', hubIdx: 0, dx: 0.65, dy: 0.75 },
    { cid: 'c1',   label: '生态/气闸(出征)/引擎', dir: '↙', hubIdx: 4, dx: -0.65, dy: 0.75 }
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

  var HOLO = { x: 53.0, y: 32.98, r: 2.52 };
  var SPAWN = G.nearestFree(53.0, 38.4);

  /* 初始化 4 名剧情 NPC 动态行走状态 */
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
    s.barkIdx = idx % (s.barks ? s.barks.length : 1);
  });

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

  /* 安全检测并挂载预留的 3 张新 UI 美术资产（仅当文件已登记在清单或显式就绪标志开启时加载，避免缺图触发 ERR_FILE_NOT_FOUND） */
  function checkReservedUiArt() {
    var A = global.SKAssets;
    var manifestList = A && A.MANIFEST && Array.isArray(A.MANIFEST.files) ? A.MANIFEST.files : null;
    function isAvailable(path, key) {
      if (global.SK_UI_ART_READY === true) return true;
      if (A && A.IMG && A.IMG[key] && (A.IMG[key].naturalWidth > 0 || A.IMG[key].width > 0)) return true;
      if (A && typeof A.hasFile === 'function' && A.hasFile(path)) return true;
      if (manifestList && manifestList.indexOf(path) >= 0) return true;
      return false;
    }
    if (isAvailable(UI_ART_ASSETS.bubbleBark, 'ui_bubble_bark')) {
      var imB = new Image();
      imB.onload = function () {
        if (imB.naturalWidth > 0) { uiArtFlags.bubbleBark = true; pickEl.classList.add('has-art-bubble-bark'); }
      };
      imB.src = UI_ART_ASSETS.bubbleBark;
    }
    if (isAvailable(UI_ART_ASSETS.ctaLaunch, 'ui_cta_launch')) {
      var imC = new Image();
      imC.onload = function () {
        if (imC.naturalWidth > 0) { uiArtFlags.ctaLaunch = true; pickEl.classList.add('has-art-cta-launch'); }
      };
      imC.src = UI_ART_ASSETS.ctaLaunch;
    }
    if (isAvailable(UI_ART_ASSETS.hubIcons, 'ui_hub_icons')) {
      var imH = new Image();
      imH.onload = function () {
        if (imH.naturalWidth > 0) { uiArtFlags.hubIcons = true; hubIconsImg = imH; pickEl.classList.add('has-art-hub-icons'); }
      };
      imH.src = UI_ART_ASSETS.hubIcons;
    }
  }
  checkReservedUiArt();

  var state = {
    active: true,
    px: SPAWN[0],
    py: SPAWN[1],
    facing: 1,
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
    selectedMapId: 'map1',
    minimapNavMode: 'teleport', /* 'teleport' | 'walk' */
    keys: {},
    toastTimer: 0,
    dlg: null,
    flow: null,
    tour: null,
    guide: { moved: false, talked: false, holo: false, dismissed: false }
  };

  try {
    if (global.localStorage) {
      if (localStorage.getItem('rl_lobby_guide_done') === '1') state.guide.dismissed = true;
      var savedMap = localStorage.getItem('rl_selected_map');
      if (savedMap === 'map1' || savedMap === 'map2') state.selectedMapId = savedMap;
    }
  } catch (_) {}

  /* 轻机械气动门音效池（playbackRate 0.95–1.05 即 ±5% 音高微抖） */
  var doorAudioPool = [];
  var doorAudioRR = 0;
  var doorSfxLastAt = 0;
  var userInteracted = false;
  function markUserGesture() { userInteracted = true; }
  global.addEventListener('pointerdown', markUserGesture, true);
  global.addEventListener('keydown', markUserGesture, true);

  function playLobbyDoorSfx(volScale) {
    if (!userInteracted) return;
    var now = performance.now();
    if (now - doorSfxLastAt < 180) return;
    doorSfxLastAt = now;
    try {
      var sfxOn = true, sfxVol = 0.8;
      if (global.SKSettings && typeof SKSettings.get === 'function') {
        var st = SKSettings.get();
        sfxOn = st.sfxOn !== false;
        sfxVol = typeof st.sfx === 'number' ? st.sfx : 0.8;
      }
      if (!sfxOn || sfxVol <= 0) return;
      if (!doorAudioPool.length) {
        for (var i = 0; i < 3; i++) {
          var a = new Audio('audio/sfx-door.ogg');
          a.preload = 'auto';
          doorAudioPool.push(a);
        }
      }
      var el = doorAudioPool.find(function (x) { return x.paused || x.ended; }) || doorAudioPool[doorAudioRR++ % doorAudioPool.length];
      el.currentTime = 0;
      el.volume = Math.max(0.05, Math.min(0.45, sfxVol * (volScale || 0.34)));
      /* 严格 0.95–1.05（±5%）音高微抖 */
      el.playbackRate = 0.95 + Math.random() * 0.10;
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
    } catch (_) {}
  }

  /* ---------------- 多地图目录与同步切换（对接 SKMaps） ---------------- */
  var MAP_CATALOG = [
    {
      id: 'map1',
      code: 'SHIP-01',
      name: '返航号',
      subtitle: '经典星舰双层甲板 · 11 舱室辐射连通',
      previewImg: 'assets/scene/v4/base-lit.webp',
      stats: ['11 舱室', '13 走廊', '10 管道口', '26 任务点'],
      topo: '以中央会议室为核心向四方辐射 11 间功能舱室；配电室与引擎室为天然暗舱，生态舱保留透视玻璃观察壁，兼顾推理追逐与战术攻防。'
    },
    {
      id: 'map2',
      code: 'RING-02',
      name: '同心圆环站',
      subtitle: '轨道双环空间站 · 45° 斜墙与内外环拓扑',
      previewImg: '',
      stats: ['双同心圆环', '45° 斜向连廊', '立体掩体'],
      topo: '内外双圆环走廊串联环形舱室与中心调度枢纽，45° 斜墙通道提供丰富的侧翼包抄与中远距离架枪角度。'
    }
  ];

  function getMapDefs() {
    var regList = (global.SKMaps && typeof SKMaps.list === 'function') ? SKMaps.list() : [];
    return MAP_CATALOG.map(function (base) {
      var found = regList.find(function (r) { return r && r.id === base.id; });
      return {
        id: base.id,
        code: base.code,
        name: (found && found.name) || base.name,
        subtitle: (found && found.subtitle) || base.subtitle,
        previewImg: (found && found.previewImg) ? (found.previewImg.indexOf('assets/') === 0 ? found.previewImg : 'assets/scene/' + found.previewImg) : base.previewImg,
        stats: base.stats,
        topo: base.topo,
        registered: !!found || base.id === 'map1'
      };
    });
  }

  function applySelectedMap(mapId, fromUser) {
    var defs = getMapDefs();
    var def = defs.find(function (d) { return d.id === mapId; }) || defs[0];
    state.selectedMapId = def.id;
    try { if (global.localStorage) localStorage.setItem('rl_selected_map', def.id); } catch (_) {}

    if (global.SKMaps && typeof SKMaps.use === 'function') {
      try {
        var res = SKMaps.use(def.id);
        if (res && global.SKMapData) {
          M = global.SKMapData;
          resolveTerminals();
        }
      } catch (_) {}
    }

    /* 同步 #boot-loader 与 #lobby-pop-config 与右下出击条的地图显示 */
    var bootEl = document.getElementById('boot-loader');
    if (bootEl) {
      bootEl.querySelectorAll('[data-boot-map]').forEach(function (b) {
        b.classList.toggle('sel', b.getAttribute('data-boot-map') === def.id);
      });
      var topoTitle = document.getElementById('boot-topo-title');
      var topoText = document.getElementById('boot-topo-text');
      var badge = document.getElementById('boot-head-badge');
      if (topoTitle) topoTitle.textContent = def.code + ' · ' + def.name + (def.registered ? '' : '（拓扑预览）');
      if (topoText) topoText.textContent = def.topo;
      if (badge) badge.textContent = '已选航图 · ' + def.name;
    }

    var cfgEl = document.getElementById('lobby-pop-config');
    if (cfgEl) {
      cfgEl.querySelectorAll('[data-cfg-map]').forEach(function (b) {
        b.classList.toggle('sel', b.getAttribute('data-cfg-map') === def.id);
      });
      var headSub = document.getElementById('lobby-cfg-head-sub');
      if (headSub) headSub.textContent = '当前航图：' + def.name + (def.registered ? '' : '（预览）');
    }

    var mapPill = document.getElementById('lobby-ql-map');
    if (mapPill) mapPill.textContent = def.name;

    if (fromUser && !def.registered) {
      showToast('「' + def.name + '」已锁定为预选航图（当前甲板暂以返航号实景加载）');
    }
  }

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
    if (walkHint) walkHint.hidden = true;
    var items = { move: state.guide.moved, talk: state.guide.talked, holo: state.guide.holo };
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
      showToast('登船引导完成 · 随时可在右下角快速出击');
    }
  }

  /* ---------------- Deliverable 4: #boot-loader 登船选图与加载简报 ---------------- */
  var BOOT_TIPS = [
    '返航号档案 · 全船共 11 间连通舱室，善用监控室与配电室视野掌控局势',
    '操作提示 · 在大厅可按 WASD 或点击地面自由走动，按 E 与船员、舱门或终端交互',
    '战术提示 · 按 M 键可随时打开迷你舰船总图，快速预览并寻路前往 5 大功能终端',
    '航行日志 · 遇到断电警报时，优先结伴前往配电室合闸并留意走廊盲区',
    '武器贴士 · 3/4/5 键可切换高爆雷、燃烧弹与烟雾弹，按住左键蓄力远投',
    '舰桥简报 · 点击中央全息沙盘可瞬移至任意舱室，或开启全船导览巡检'
  ];

  function shouldAutoEnterLobby() {
    if (global.navigator && global.navigator.webdriver) return true;
    if (/[?&](autoboot=1|test)\b/.test((global.location && global.location.search) || '')) return true;
    try {
      if (global.localStorage && localStorage.getItem('rl_boot_auto_enter') === '1') return true;
    } catch (_) {}
    return false;
  }

  function buildBootConsole() {
    var loader = document.getElementById('boot-loader');
    if (!loader) return;
    var tipText = BOOT_TIPS[Math.floor(Math.random() * BOOT_TIPS.length)];
    var tipOld = document.getElementById('boot-tip');
    if (tipOld) tipOld.textContent = tipText;

    if (loader.querySelector('.boot-console')) return;
    loader.classList.add('is-enhanced');

    var con = document.createElement('div');
    con.className = 'boot-console';

    var defs = getMapDefs();
    var map2Svg = '<svg viewBox="0 0 220 140" aria-hidden="true">' +
      '<circle cx="110" cy="70" r="54" fill="none" stroke="#263244" stroke-width="10"/>' +
      '<circle cx="110" cy="70" r="54" fill="none" stroke="#b89b6e" stroke-width="1.2" stroke-dasharray="6 4"/>' +
      '<circle cx="110" cy="70" r="28" fill="rgba(38,50,68,0.45)" stroke="#6fe3f2" stroke-width="1.4"/>' +
      '<polygon points="110,12 168,70 110,128 52,70" fill="none" stroke="rgba(111,227,242,0.42)" stroke-width="1.2"/>' +
      '<circle cx="110" cy="70" r="8" fill="#141c28" stroke="#b89b6e" stroke-width="1.5"/>' +
      '<text x="110" y="135" fill="#9AA6B4" font-size="8" text-anchor="middle" font-family="monospace">CONCENTRIC RING STATION · 45° TOPOLOGY</text>' +
      '</svg>';

    var cardsHtml = defs.map(function (d) {
      var thumb = d.previewImg
        ? '<img src="' + d.previewImg + '" alt="' + d.name + '">'
        : map2Svg;
      var statsHtml = d.stats.map(function (s) { return '<span class="boot-map-stat">' + s + '</span>'; }).join('');
      return '<button type="button" class="boot-map-card' + (d.id === state.selectedMapId ? ' sel' : '') + '" data-boot-map="' + d.id + '">' +
        '<div class="boot-map-thumb">' + thumb + '<span class="boot-map-tag">' + d.code + (d.registered ? ' · 可用' : ' · 预览') + '</span></div>' +
        '<div class="boot-map-info">' +
          '<div class="boot-map-title"><strong>' + d.name + '</strong><span>' + (d.id === 'map1' ? 'MAP 01' : 'MAP 02') + '</span></div>' +
          '<div class="boot-map-sub">' + d.subtitle + '</div>' +
          '<div class="boot-map-stats">' + statsHtml + '</div>' +
        '</div>' +
      '</button>';
    }).join('');

    con.innerHTML =
      '<div class="boot-head">' +
        '<div><div class="boot-kicker">RETURN LOG · BOARDING &amp; DECK INITIALIZATION</div>' +
        '<h2 class="boot-title">航船航图选择与登船简报</h2></div>' +
        '<div class="boot-head-badge" id="boot-head-badge">已选航图 · 返航号</div>' +
      '</div>' +
      '<div class="boot-grid">' +
        '<div class="boot-maps">' +
          '<div class="boot-sec-label"><span>STEP 01 · 选择出航舰船 / 空间站航图</span><span>支持加载期间切换预览</span></div>' +
          '<div class="boot-map-cards">' + cardsHtml + '</div>' +
        '</div>' +
        '<div class="boot-brief">' +
          '<div class="boot-sec-label"><span>STEP 02 · 航图拓扑简报</span></div>' +
          '<div class="boot-topo-box">' +
            '<strong id="boot-topo-title">SHIP-01 · 返航号</strong>' +
            '<p id="boot-topo-text"></p>' +
          '</div>' +
          '<div class="boot-sec-label"><span>STEP 03 · 资产分包预加载</span></div>' +
          '<div class="boot-packs">' +
            '<div class="boot-pack-row" id="boot-pack-core"><div class="boot-pack-head"><span>core · 引擎与通用 UI</span><b id="boot-pack-core-v">0%</b></div><div class="boot-pack-track"><i id="boot-pack-core-b"></i></div></div>' +
            '<div class="boot-pack-row" id="boot-pack-lobby"><div class="boot-pack-head"><span>lobby · 舰桥角色与沙盘</span><b id="boot-pack-lobby-v">0%</b></div><div class="boot-pack-track"><i id="boot-pack-lobby-b"></i></div></div>' +
            '<div class="boot-pack-row" id="boot-pack-map"><div class="boot-pack-head"><span>map · 舰船甲板与舱门</span><b id="boot-pack-map-v">0%</b></div><div class="boot-pack-track"><i id="boot-pack-map-b"></i></div></div>' +
          '</div>' +
          '<div class="boot-track"><i id="boot-bar-v2"></i></div>' +
          '<div class="boot-meta"><span id="boot-stage-v2">同步甲板结构与机械舱门…</span><b id="boot-pct-v2">0%</b></div>' +
          '<div class="boot-tip">' + tipText + '</div>' +
          '<div class="boot-actions">' +
            '<button type="button" class="boot-enter-btn" id="boot-enter-btn" disabled>正在同步舰桥资源…</button>' +
            '<label class="boot-auto-chk"><input type="checkbox" id="boot-auto-enter"><span>下次加载完自动登船进入大厅</span></label>' +
          '</div>' +
        '</div>' +
      '</div>';

    loader.appendChild(con);

    con.querySelectorAll('[data-boot-map]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applySelectedMap(btn.getAttribute('data-boot-map'), true);
      });
    });

    var autoChk = document.getElementById('boot-auto-enter');
    if (autoChk) {
      try { autoChk.checked = (global.localStorage && localStorage.getItem('rl_boot_auto_enter') === '1'); } catch (_) {}
      autoChk.addEventListener('change', function () {
        try { if (global.localStorage) localStorage.setItem('rl_boot_auto_enter', autoChk.checked ? '1' : '0'); } catch (_) {}
      });
    }

    var enterBtn = document.getElementById('boot-enter-btn');
    if (enterBtn) {
      enterBtn.addEventListener('click', function () {
        if (!enterBtn.disabled) dismissBootLoader();
      });
    }

    applySelectedMap(state.selectedMapId, false);
  }

  buildBootConsole();

  var bootReady = false;
  var bootDismissed = false;
  var bootTotal = 0, bootLoaded = 0;
  var bootAssetsState = { core: [0, 0], lobby: [0, 0], map: [0, 0] };

  function syncPackBar(prefix, done, total) {
    var pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 100;
    var row = document.getElementById(prefix);
    var v = document.getElementById(prefix + '-v');
    var b = document.getElementById(prefix + '-b');
    if (v) v.textContent = pct + '%';
    if (b) b.style.width = pct + '%';
    if (row) row.classList.toggle('is-ready', pct >= 100);
  }

  function updateBootProgress(stageText) {
    if (bootReady) return;
    var pct = bootTotal > 0 ? Math.min(100, Math.round((bootLoaded / bootTotal) * 100)) : 100;
    var bar = document.getElementById('boot-bar');
    var pctEl = document.getElementById('boot-pct');
    var stEl = document.getElementById('boot-stage');
    var bar2 = document.getElementById('boot-bar-v2');
    var pct2 = document.getElementById('boot-pct-v2');
    var st2 = document.getElementById('boot-stage-v2');
    if (bar) bar.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';
    if (stEl && stageText) stEl.textContent = stageText;
    if (bar2) bar2.style.width = pct + '%';
    if (pct2) pct2.textContent = pct + '%';
    if (st2 && stageText) st2.textContent = stageText;

    syncPackBar('boot-pack-core', bootAssetsState.core[0], bootAssetsState.core[1]);
    syncPackBar('boot-pack-lobby', bootAssetsState.lobby[0], bootAssetsState.lobby[1]);
    syncPackBar('boot-pack-map', bootAssetsState.map[0], bootAssetsState.map[1]);

    if (bootLoaded >= bootTotal && bootTotal > 0) finishBootLoader();
  }

  function dismissBootLoader() {
    if (bootDismissed) return;
    bootDismissed = true;
    var el = document.getElementById('boot-loader');
    if (el) {
      el.classList.add('done');
      setTimeout(function () { el.style.display = 'none'; }, 300);
    }
    if (global.SKAssets && typeof global.SKAssets.preloadTier2 === 'function') {
      global.SKAssets.preloadTier2();
    }
    /* 首次游玩新玩家：船长林默主动迎新带队熟悉飞船 */
    try {
      if (!localStorage.getItem('rl_captain_onboard_v1')) {
        setTimeout(function () {
          if (isLobbyVisible() && !state.dlg) triggerCaptainWelcome();
        }, 420);
      }
    } catch (_) {}
  }

  function finishBootLoader() {
    if (bootReady) return;
    bootReady = true;
    ['boot-bar', 'boot-bar-v2'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.style.width = '100%';
    });
    ['boot-pct', 'boot-pct-v2'].forEach(function (id) {
      var p = document.getElementById(id);
      if (p) p.textContent = '100%';
    });
    ['boot-stage', 'boot-stage-v2'].forEach(function (id) {
      var s = document.getElementById(id);
      if (s) s.textContent = '全部核心分包已就绪 · 等待登船指令';
    });
    syncPackBar('boot-pack-core', 1, 1);
    syncPackBar('boot-pack-lobby', 1, 1);
    syncPackBar('boot-pack-map', 1, 1);

    var enterBtn = document.getElementById('boot-enter-btn');
    if (enterBtn) {
      enterBtn.disabled = false;
      enterBtn.textContent = '登船进入大厅 [Enter]';
    }
    if (shouldAutoEnterLobby()) {
      dismissBootLoader();
    }
  }

  function trackAsset(img, src, label, packName, onOk) {
    bootTotal++;
    var pk = bootAssetsState[packName] || bootAssetsState.core;
    pk[1]++;
    var settled = false;
    function done(ok) {
      if (settled) return;
      settled = true;
      if (ok && onOk) onOk();
      bootLoaded++;
      pk[0]++;
      updateBootProgress(label);
    }
    img.onload = function () { done(true); };
    img.onerror = function () { done(false); };
    img.src = src;
  }

  var baseImg = new Image();
  var baseReady = false;
  trackAsset(baseImg, 'assets/scene/v4/base-lit.webp', '加载飞船实景甲板…', 'map', function () { baseReady = true; });

  var spaceBgPreload = new Image();
  trackAsset(spaceBgPreload, 'assets/scene/v4/space-bg.webp', '同步深空星域背景…', 'core');

  var pipeImgs = {};
  (M.pipes || []).forEach(function (q) {
    var pim = new Image();
    pim.onload = function () { pipeImgs[q.room] = pim; };
    pim.src = 'assets/scene/v4/facility/pipe-port-' + q.room + '.webp';
  });

  var doorImg = new Image();
  var doorReady = false;
  trackAsset(doorImg, 'assets/scene/v4/tex/door-panel.webp', '加载全船机械舱门…', 'map', function () { doorReady = true; });

  var holoModelImg = new Image();
  var holoModelReady = false;
  trackAsset(holoModelImg, 'assets/scene/v4/holo-ship-model.webp', '加载 11 舱室全景沙盘…', 'lobby', function () { holoModelReady = true; });

  var playerImg = new Image();
  trackAsset(playerImg, 'assets/scene/crew/crew-01.webp', '同步主角船员档案…', 'core');

  var crewImgs = {};
  SEATS.forEach(function (s) {
    var im = new Image();
    trackAsset(im, 'assets/scene/crew/' + s.crewFile, '加载舰桥值班船员…', 'lobby', function () { crewImgs[s.id] = im; });
  });

  setTimeout(finishBootLoader, 3600);

  /* 回车直接登船（当 #boot-loader 已 100% 且尚未退场） */
  global.addEventListener('keydown', function (ev) {
    if (!bootDismissed && bootReady && ev.key === 'Enter') {
      ev.preventDefault();
      dismissBootLoader();
    }
  });

  /* 大厅实体舱门动态状态（支持自动平滑滑开 + 气动音效 + E 键手动锁定演示） */
  var lobbyDoors = (M.doors || []).map(function (d, idx) {
    return { id: d.id || ('ld-' + idx), x: d.x, y: d.y, w: d.w || 2.0, horiz: !!d.horiz, open: 0, target: 0, locked: false };
  });

  function triggerCaptainWelcome() {
    var cap = SEATS[0];
    if (!cap) return;
    var storyNpc = (global.SKLobbyStory && global.SKLobbyStory.npcs && global.SKLobbyStory.npcs[cap.id]) || {};
    renderDlg({
      kind: 'npc',
      seat: cap,
      speaker: '林默 · 舰桥代理船长',
      step: '首航领航员',
      portrait: storyNpc.portrait || 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/' + cap.crewFile,
      text: '欢迎登船，新来的船员。第一次上「返航号」？中央圆桌上是全船 11 个舱室的实时全景沙盘，我可以亲自带你走一圈、或者直接带你进 1 分钟实战训练。',
      buttons: [
        {
          label: '跟船长熟悉飞船（带队游览）',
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

  /* 自适应精灵表列数 */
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
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  /* ---------------- 浮层统一管理（含 M 键迷你舰图） ---------------- */
  var DRAWER_IDS = ['lobby-pop-config', 'lobby-pop-tut', 'lobby-pop-roster', 'lobby-pop-sandbox', 'lobby-dlg', 'lobby-minimap'];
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
      if (willOpen) syncConfigConsoleUI();
    } else if (id === 'lobby-minimap' && willOpen) {
      syncMinimapUI();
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
      syncConfigConsoleUI();
    } else if (id === 'lobby-minimap') {
      syncMinimapUI();
    }
  }

  /* ---------------- Deliverable 3: 移除中间浮动条 → 右下角快速出击底座 ---------------- */
  function setupQuickLaunchDock() {
    var hudLayer = pickEl.querySelector('.hud-layer');
    var oldDockFrame = pickEl.querySelector('.dock-frame');
    var trig = document.getElementById('lobby-mode-trigger');
    var go = document.getElementById('home-go');
    var loadBox = document.getElementById('home-load');
    if (!hudLayer || !go) return;

    var ql = document.getElementById('lobby-quick-launch');
    if (!ql) {
      ql = document.createElement('div');
      ql.id = 'lobby-quick-launch';
      var bar = document.createElement('div');
      bar.className = 'ql-bar';
      ql.appendChild(bar);
      hudLayer.appendChild(ql);
    }
    var barEl = ql.querySelector('.ql-bar');
    if (trig && barEl && trig.parentNode !== barEl) {
      barEl.appendChild(trig);
    }
    if (trig && !document.getElementById('lobby-ql-map')) {
      var mp = document.createElement('span');
      mp.id = 'lobby-ql-map';
      mp.className = 'ql-map-pill';
      mp.textContent = '返航号';
      trig.appendChild(mp);
    }
    if (barEl && go.parentNode !== barEl) {
      barEl.appendChild(go);
    }
    if (loadBox && loadBox.parentNode !== ql) {
      ql.insertBefore(loadBox, barEl);
    }
    if (oldDockFrame) {
      oldDockFrame.classList.add('is-detached');
    }
  }
  setupQuickLaunchDock();

  /* ---------------- Deliverable 2: #lobby-pop-config 全屏两栏指令台 ---------------- */
  var MODE_META = {
    trio:       { count: '15 人 · 3 内鬼', rule: '内鬼互相认脸协同潜行，人类完成任务或投票放逐。', brief: '15 名船员同乘返航号：3 名内鬼开局互相认脸，利用管道潜行与断电破坏制造孤立击倒；人类推进 48 分维修并在会议投票找出真凶。', icon: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="12" cy="15" r="3"/>' },
    classic:    { count: '15 人 · 4 内鬼', rule: '盲鬼互不相识，全凭观察与推理分辨敌友。', brief: '经典盲鬼对抗：4 名内鬼彼此互不相识，只有目击出刀、钻管道或破坏行为后才能认出同伴，信息博弈更硬核。', icon: '<polygon points="12,3 21,19 3,19"/><line x1="12" y1="9" x2="12" y2="14"/>' },
    online:     { count: '联机筹备中',    rule: '多人实时联机房间系统正在开发中。', brief: '多人联机大厅筹备中，敬请期待。当前请体验任意单人全 AI 认知对抗或战术模式。', icon: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/>' },
    bio:        { count: '15 人爆发',     rule: '10 秒后随机爆发 3 僵尸，幸存人类可进化为英雄。', brief: '开局 15 人全为人类，10 秒后随机转化 1 只三档母体与 2 只一档僵尸。人类可用 Z/X/C/V 兑换强化，最后幸存者化身超级英雄抗衡。', icon: '<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="6"/>' },
    expedition: { count: '单人四幕探险',  rule: '暗舱搜刮、断电突围与深空首领终局决战。', brief: '单人多幕航行远征：逐幕清理高危舱段、收集战术遗物强化武器与护甲，击败中央会议室「虚空议长」后经气闸撤离。', icon: '<polygon points="3,12 12,3 21,12 12,21"/><circle cx="12" cy="12" r="3"/>' },
    brawl:      { count: '3 人 vs 12 鬼', rule: '人类小队死守核心，抵御无限复活内鬼波次围猎。', brief: '硬核战术守卫：3 名人类依托火力与物资箱进化死守中央核心，抵御 12 名无限复活内鬼的飞刀与冲刺围攻。', icon: '<polygon points="12,2 20,7 20,14 12,22 4,14 4,7"/>' },
    control:    { count: '5v5 / 6v6 / 7v7', rule: '4 个随机热点轮换抢占，先达 150 分获胜。', brief: '纯枪战热点争夺：蓝红两队轮换争夺 4 处带掩体热点区域，独占区域每秒 +1 队伍分，支持右键 ADS 精准爆头与三栏投掷物。', icon: '<rect x="4" y="4" width="16" height="16"/><circle cx="12" cy="12" r="4"/>' },
    escort:     { count: '11 护卫 vs 4 伏击', rule: '护送 4000 血博士走完环线，防伏击手雷破盾。', brief: '全船环线护航：10 名护卫掩护 4000 HP 博士沿 9 段环线巡检返航，对抗 4 名伏击手手雷破盾与远距离点射截杀。', icon: '<rect x="3" y="7" width="18" height="10"/><line x1="8" y1="12" x2="16" y2="12"/>' },
    demolition: { count: '5v5 / 6v6 / 7v7', rule: 'BO7 单命攻防，携带 C4 突击 A/B 包点。', brief: '硬核单命爆破：红队进攻方携带 C4 突击 A 点（生态舱）或 B 点（监控室）下包守爆，蓝队防守方阻止或拆除炸弹，先胜 4 局制胜。', icon: '<circle cx="12" cy="13" r="6"/><path d="M12 7V3h4"/>' }
  };

  function setupFullscreenConfigConsole() {
    var cfg = document.getElementById('lobby-pop-config');
    if (!cfg || cfg.dataset.enhanced === '1') return;
    cfg.dataset.enhanced = '1';

    var inner = cfg.querySelector('.pop-inner');
    var head = cfg.querySelector('.pop-head');
    var groupsBar = document.getElementById('home-mode-groups');
    var homeMode = document.getElementById('home-mode');
    var roleCap = cfg.querySelector('.rolecap');
    var rolesEl = document.getElementById('home-roles');
    var aiDiff = document.getElementById('home-ai-diff');
    if (!inner || !head || !homeMode) return;

    /* 调整头部：左上返回按钮 + 标题 + 右侧航图状态 */
    var closeBtn = head.querySelector('.pop-close');
    if (closeBtn) closeBtn.textContent = '← 返回大厅 [ESC]';
    var hTitle = head.querySelector('strong');
    if (hTitle) hTitle.textContent = '全舰战术模式与出征指令台';
    if (!document.getElementById('lobby-cfg-head-sub')) {
      var hs = document.createElement('span');
      hs.id = 'lobby-cfg-head-sub';
      hs.className = 'cfg-head-sub';
      hs.textContent = '当前航图：返航号';
      head.appendChild(hs);
    }

    /* 组装左 65% + 右 35% 两栏网格 */
    var grid = document.createElement('div');
    grid.className = 'cfg-grid';

    var left = document.createElement('div');
    left.className = 'cfg-left';
    if (groupsBar) left.appendChild(groupsBar);
    left.appendChild(homeMode);

    var right = document.createElement('div');
    right.className = 'cfg-right';
    var rScroll = document.createElement('div');
    rScroll.className = 'cfg-right-scroll';

    /* 右栏顶部：Map 1 / Map 2 选图切换位 */
    var mapSec = document.createElement('div');
    mapSec.innerHTML = '<div class="cfg-sec-title">出征航图 · MAP SELECT</div>' +
      '<div class="cfg-map-switch">' +
        '<button type="button" class="cfg-map-btn" data-cfg-map="map1"><b>Map 1 · 返航号</b><span>11 舱室经典甲板</span></button>' +
        '<button type="button" class="cfg-map-btn" data-cfg-map="map2"><b>Map 2 · 同心圆环站</b><span>45° 双环拓扑</span></button>' +
      '</div>';
    rScroll.appendChild(mapSec);

    /* 右栏中上：当前模式实时简报 */
    var briefBox = document.createElement('div');
    briefBox.id = 'lobby-cfg-brief';
    briefBox.className = 'cfg-brief-box';
    briefBox.innerHTML = '<div class="cfg-brief-title"><strong id="cfg-brief-name">经典局</strong><span id="cfg-brief-cnt">15 人 · 3 内鬼</span></div>' +
      '<div class="cfg-brief-text" id="cfg-brief-text"></div>';
    rScroll.appendChild(briefBox);

    /* 右栏中下：规则参数容器（保留原始节点 ID 与 main.js 契约） */
    var params = document.createElement('div');
    params.id = 'lobby-cfg-params';
    params.className = 'cfg-params';

    /* 注意：arcade 分组中的 bio 卡片留在 left [data-group-panel="arcade"]，
       而 #home-brawl-dur（时长与视野）放入 params 并在选中 bio 时显示 */
    var brawlDur = document.getElementById('home-brawl-dur');
    if (brawlDur) {
      var bioBtn = brawlDur.querySelector('[data-arcade-rule="bio"], [data-mode="bio"]');
      var arcadeWrap = document.createElement('div');
      arcadeWrap.setAttribute('data-group-panel', 'arcade');
      var arcadeBar = document.createElement('div');
      arcadeBar.className = 'modebar';
      if (bioBtn) arcadeBar.appendChild(bioBtn);
      arcadeWrap.appendChild(arcadeBar);
      homeMode.insertBefore(arcadeWrap, brawlDur);

      brawlDur.removeAttribute('data-group-panel');
      var oldTopBar = brawlDur.querySelector('.modebar:first-child');
      if (oldTopBar && !oldTopBar.querySelector('button')) oldTopBar.remove();
      params.appendChild(brawlDur);
    }

    var teamSize = document.getElementById('home-team-size');
    var coreDur = document.getElementById('home-core-dur');
    var extVis = document.getElementById('home-ext-vis');
    if (teamSize) params.appendChild(teamSize);
    if (coreDur) params.appendChild(coreDur);
    if (extVis) params.appendChild(extVis);
    if (roleCap) params.appendChild(roleCap);
    if (rolesEl) params.appendChild(rolesEl);
    if (aiDiff) params.appendChild(aiDiff);

    rScroll.appendChild(params);

    var rFoot = document.createElement('div');
    rFoot.className = 'cfg-right-foot';
    var cfgLaunch = document.createElement('button');
    cfgLaunch.type = 'button';
    cfgLaunch.id = 'lobby-cfg-launch';
    cfgLaunch.className = 'cfg-launch-btn';
    cfgLaunch.textContent = '进 入 舱 段 · 立即出击';
    cfgLaunch.addEventListener('click', function () {
      var go = document.getElementById('home-go');
      if (go && !go.disabled) {
        closeAllDrawers();
        go.click();
      } else {
        showToast('素材正在加载，请稍候');
      }
    });
    rFoot.appendChild(cfgLaunch);

    right.appendChild(rScroll);
    right.appendChild(rFoot);

    grid.appendChild(left);
    grid.appendChild(right);
    inner.appendChild(grid);

    /* 为左栏所有模式卡片增强图标 + 人数标签 + 一句话规则 */
    homeMode.querySelectorAll('[data-mode]').forEach(function (card) {
      var m = card.getAttribute('data-mode');
      var meta = MODE_META[m];
      if (!meta || card.querySelector('.mode-card-head')) return;
      var bEl = card.querySelector('b');
      var sEl = card.querySelector('span');
      var headRow = document.createElement('div');
      headRow.className = 'mode-card-head';
      var idWrap = document.createElement('div');
      idWrap.className = 'mode-card-id';
      var ico = document.createElement('span');
      ico.className = 'mode-ico';
      ico.innerHTML = '<svg viewBox="0 0 24 24">' + meta.icon + '</svg>';
      idWrap.appendChild(ico);
      if (bEl) idWrap.appendChild(bEl);
      var cnt = document.createElement('span');
      cnt.className = 'mode-cnt';
      cnt.textContent = meta.count;
      headRow.appendChild(idWrap);
      headRow.appendChild(cnt);
      card.insertBefore(headRow, card.firstChild);
      if (sEl && m !== 'online') sEl.textContent = meta.rule;
    });

    /* 修正设置面板/大厅中的高难度说明 */
    var aiNote = cfg.querySelector('.ai-diff-note');
    if (aiNote) aiNote.textContent = '三档 AI 血量、伤害与射速平等（守 R20）；仅调节反应速度、转身与瞄准精度';

    mapSec.querySelectorAll('[data-cfg-map]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applySelectedMap(btn.getAttribute('data-cfg-map'), true);
      });
    });

    applySelectedMap(state.selectedMapId, false);
  }
  setupFullscreenConfigConsole();

  function syncConfigConsoleUI() {
    var grpBtn = pickEl.querySelector('[data-mode-group].sel');
    var grp = grpBtn ? grpBtn.getAttribute('data-mode-group') : 'social';
    var activePanel = pickEl.querySelector('[data-group-panel="' + grp + '"]');
    var modeBtn = (activePanel && activePanel.querySelector('[data-mode].sel')) || pickEl.querySelector('[data-mode].sel');
    var mode = modeBtn ? modeBtn.getAttribute('data-mode') : 'trio';

    var meta = MODE_META[mode] || MODE_META.trio;
    var bName = document.getElementById('cfg-brief-name');
    var bCnt = document.getElementById('cfg-brief-cnt');
    var bText = document.getElementById('cfg-brief-text');
    if (bName) bName.textContent = MODE_NAMES[mode] || mode;
    if (bCnt) bCnt.textContent = meta.count;
    if (bText) bText.textContent = meta.brief;

    /* 同步右栏特定模式参数显示：生化参数仅 bio 显示；战术参数仅 tactical 显示 */
    var brawlDur = document.getElementById('home-brawl-dur');
    if (brawlDur) brawlDur.hidden = (mode !== 'bio');
    var extVis = document.getElementById('home-ext-vis');
    if (extVis) extVis.hidden = (grp !== 'tactical');

    var go = document.getElementById('home-go');
    var cfgLaunch = document.getElementById('lobby-cfg-launch');
    if (go && cfgLaunch) {
      cfgLaunch.disabled = !!go.disabled;
      cfgLaunch.textContent = go.disabled ? '正在加载核心资源…' : '进 入 舱 段 · 立即出击';
    }
  }

  /* ---------------- 同步右下摘要条 ---------------- */
  var MODE_NAMES = {
    trio: '经典局', classic: '盲鬼局', bio: '生化模式',
    expedition: '探险模式', brawl: '人类守卫核心',
    control: '热点争夺', escort: '护送 VIP', demolition: '爆破模式', extract: '暗舱搜打撤',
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
    var tsEl = document.querySelector('#home-team-size [data-team-size].sel');
    var tsTxt = (tsEl && (mode === 'control' || mode === 'demolition'))
      ? (' · ' + tsEl.getAttribute('data-team-size') + 'v' + tsEl.getAttribute('data-team-size')) : '';
    if (subEl) subEl.textContent = (MODE_NAMES[mode] || mode) + tsTxt + ' · ' + roleTxt;

    if (mode === 'trio' || mode === 'classic') state.activeSeatId = 'social';
    else if (mode === 'control' || mode === 'escort' || mode === 'demolition') state.activeSeatId = 'tactical_pvp';
    else if (mode === 'expedition' || mode === 'extract' || mode === 'escape' || mode === 'boss') state.activeSeatId = 'expedition';
    else state.activeSeatId = 'core_bio';

    syncConfigConsoleUI();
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
    /* 修复首帧台词留白：第一帧立即展示首段文本（>= 20 字），绝不渲染空框 */
    var initShown = Math.min(full.length, 22);
    state.dlg = { kind: opts.kind, seat: opts.seat || null, idx: opts.idx || 0, fullText: full, shown: initShown, timer: 0 };
    textEl.textContent = full.slice(0, initShown);
    if (initShown < full.length) {
      state.dlg.timer = setInterval(function () {
        if (!state.dlg) return;
        state.dlg.shown = Math.min(full.length, state.dlg.shown + 3);
        textEl.textContent = full.slice(0, state.dlg.shown);
        if (state.dlg.shown >= full.length) stopTypewriter();
      }, 22);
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

  /* ---------------- NPC 对话解耦与 AI 难度准确文案（守 R20） ---------------- */
  var NPC_MODE_LIST = {
    social: ['trio', 'classic'],
    tactical_pvp: ['control', 'demolition', 'escort'],
    expedition: ['expedition'],
    core_bio: ['bio', 'brawl']
  };
  var FLOW_DIFF_OPTS = [
    { v: 'low', label: '低 · 反应较慢、瞄准散布更大' },
    { v: 'medium', label: '中 · 标准反应与常规准度' },
    { v: 'high', label: '高 · 极速反应与精准跟枪' }
  ];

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

  function jumpToConfigForSeat(seat) {
    var targetMode = (seat && seat.defaultMode) || 'trio';
    var mBtn = document.querySelector('#home-mode [data-mode="' + targetMode + '"]');
    if (mBtn && !mBtn.disabled) mBtn.click();
    syncDockSummary();
    openDrawer('lobby-pop-config');
  }

  /* 主菜单（严格解耦「出击」「调整参数」「聊聊船上近况」三大并排按钮） */
  function openFlowIntro(seat) {
    var meta = npcMeta(seat);
    var story = meta.story;
    if (!story) { openDrawer('lobby-pop-config'); return; }
    state.activeSeatId = seat.id;
    markGuide('talk');

    var snapDesc = (global.SKLastPlay && SKLastPlay.describeCurrent)
      ? SKLastPlay.describeCurrent()
      : (MODE_NAMES[seat.defaultMode] || '经典局');
    var introText = story.lines[0] || '船舱已就绪，随时可以登船出发或调整战术参数。';

    var btns = [
      {
        label: '按上次配置直接出击',
        primary: true,
        onClick: function () {
          if (global.SKLastPlay && typeof SKLastPlay.apply === 'function') SKLastPlay.apply();
          flowLaunch();
        }
      },
      {
        label: '调整参数',
        onClick: function () { jumpToConfigForSeat(seat); }
      },
      {
        label: '聊聊船上近况',
        onClick: function () { openNpcStory(seat, 0); }
      }
    ];
    if (seat.id === 'social') {
      btns.push({
        label: '1 分钟训练关',
        onClick: function () {
          closeAllDrawers();
          var b = document.getElementById('btn-tut-human');
          if (b) b.click();
        }
      });
    }

    renderDlg({
      kind: 'npc', seat: seat, idx: 0,
      speaker: meta.speaker, step: '当前配置：' + snapDesc,
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: introText, buttons: btns
    });
  }

  /* 剧情闲聊子分支 */
  function openNpcStory(seat, lineIdx) {
    var meta = npcMeta(seat);
    var story = meta.story;
    if (!story) { openFlowIntro(seat); return; }
    var idx = Math.max(0, Math.min(story.lines.length - 1, lineIdx || 0));
    var hasNext = idx < story.lines.length - 1;
    var btns = [];
    if (hasNext) {
      btns.push({
        label: '继续聊聊 (' + (idx + 2) + '/' + story.lines.length + ')',
        primary: true,
        onClick: function () { openNpcStory(seat, idx + 1); }
      });
    }
    btns.push({
      label: '调整参数',
      onClick: function () { jumpToConfigForSeat(seat); }
    });
    btns.push({
      label: '开启全船游览',
      onClick: function () { markGuide('holo'); startTour(); }
    });
    btns.push({
      label: '返回对话',
      onClick: function () { openFlowIntro(seat); }
    });
    renderDlg({
      kind: 'npc', seat: seat, idx: idx,
      speaker: meta.speaker, step: '近况 ' + (idx + 1) + ' / ' + story.lines.length,
      portrait: meta.portrait, fallbackCrew: meta.fallbackCrew,
      text: story.lines[idx], buttons: btns
    });
  }

  function openNpcDialogue(seat) {
    openFlowIntro(seat);
  }

  /* ---------------- 6 站全船游览导览 ---------------- */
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
      kind: 'tour', idx: idx, speaker: stop.speaker,
      step: '导览 ' + (idx + 1) + ' / ' + stops.length,
      portrait: stop.portrait, fallbackCrew: stop.fallbackCrew, text: stop.text,
      buttons: isLast ? [
        {
          label: '返回会议室并选模式', primary: true,
          onClick: function () { endTour(false); teleportToRoom('bridge'); openDrawer('lobby-pop-config'); }
        },
        { label: '留在舱内自由走动', onClick: function () { endTour(false); } }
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
          label: '跳过游览 · 选模式', primary: true,
          onClick: function () { endTour(false); openDrawer('lobby-pop-config'); }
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
    openNpcDialogue(seat);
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

  function walkToPos(wx, wy, label) {
    var dst = G.nearestFree(wx, wy);
    var p = G.astar(state.px, state.py, dst[0], dst[1]);
    if (p && p.length) {
      state.path = G.smoothPath(p);
      state.pathGoal = dst;
      state.pathPulse = 1.0;
      if (label) showToast('正在自动寻路前往「' + label + '」');
      return true;
    }
    return false;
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
    for (var di = 0; di < lobbyDoors.length; di++) {
      var ld = lobbyDoors[di];
      if (ld.locked) { ld.target = 0; ld.open = 0; continue; }
      var nearDoor = Math.hypot(state.px - ld.x, state.py - ld.y) < 2.6;
      if (!nearDoor) {
        for (var ai = 0; ai < ambientCrew.length; ai++) {
          if (Math.hypot(ambientCrew[ai].x - ld.x, ambientCrew[ai].y - ld.y) < 2.4) { nearDoor = true; break; }
        }
      }
      ld.target = nearDoor ? 1 : 0;
      ld.open = ld.target;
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

  /* ---------------- M 键迷你舰船总图（11 舱室 + 5 大功能终端 + 悬停预览 + 点击寻路/瞬移） ---------------- */
  function buildMinimap() {
    if (document.getElementById('lobby-minimap')) return;
    var hud = pickEl.querySelector('.hud-layer');
    if (!hud) return;
    var wrap = document.createElement('div');
    wrap.id = 'lobby-minimap';
    wrap.hidden = true;

    var termRows = TERMINALS.map(function (t) {
      var r = M.rooms.find(function (rm) { return rm.id === t.room; });
      return '<button type="button" class="minimap-term-btn" data-mm-term="' + t.id + '">' +
        '<span class="hub-sign-icon" data-hub-idx="' + t.hubIdx + '">' + t.short + '</span>' +
        '<span class="minimap-term-txt"><b>' + t.label + '（' + (r ? r.name : t.room) + '）</b><span>' + t.desc + '</span></span>' +
      '</button>';
    }).join('');

    var corrsSvg = (M.corridors || []).map(function (c) {
      return '<polyline class="mm-corr" points="' + c.pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" stroke-width="' + (c.w || M.scale.corridor_w || 3.2) + '"/>';
    }).join('');
    var roomsSvg = (M.rooms || []).map(function (r) {
      return '<polygon class="mm-room" data-mm-room="' + r.id + '" points="' + r.poly.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>';
    }).join('');
    var labelsSvg = (M.rooms || []).map(function (r) {
      return '<text class="mm-rlabel" x="' + r.label[0] + '" y="' + (r.label[1] + 0.8) + '">' + r.name + '</text>';
    }).join('');
    var termsSvg = TERMINALS.map(function (t) {
      if (t.x == null) return '';
      return '<g class="mm-term-node" data-mm-term="' + t.id + '">' +
        '<rect x="' + (t.x - 4.2).toFixed(1) + '" y="' + (t.y - 2.3).toFixed(1) + '" width="8.4" height="4.4" rx="0.5"/>' +
        '<text x="' + t.x.toFixed(1) + '" y="' + (t.y + 0.6).toFixed(1) + '">' + t.short + '</text>' +
      '</g>';
    }).join('');

    wrap.innerHTML =
      '<div class="minimap-inner">' +
        '<div class="minimap-head">' +
          '<strong>全船 11 舱室与 5 大功能终端导览图 [M]</strong>' +
          '<div class="minimap-nav-mode">' +
            '<button type="button" data-mm-nav="teleport" class="sel">点击瞬移直达</button>' +
            '<button type="button" data-mm-nav="walk">点击自动寻路</button>' +
          '</div>' +
          '<button type="button" class="minimap-close" id="mm-close">关闭 [ESC / M]</button>' +
        '</div>' +
        '<div class="minimap-body">' +
          '<div class="minimap-svg-host">' +
            '<svg viewBox="0 0 ' + M.bounds.w + ' ' + M.bounds.h + '" preserveAspectRatio="xMidYMid meet">' +
              corrsSvg + roomsSvg + labelsSvg + termsSvg +
              '<circle id="mm-player-dot" cx="' + state.px + '" cy="' + state.py + '" r="1.4" fill="#6fe3f2" stroke="#07090C" stroke-width="0.4"/>' +
            '</svg>' +
          '</div>' +
          '<div class="minimap-side">' +
            '<div class="minimap-preview" id="mm-preview">' +
              '<strong id="mm-prev-title">悬停任意舱室或功能终端查看详情</strong>' +
              '<span id="mm-prev-desc">支持直接点击左图舱室或右侧终端列表：可选择「瞬移直达」或「A* 自动寻路步行前往」。</span>' +
            '</div>' +
            '<div class="cfg-sec-title">5 大功能终端 · FUNCTIONAL TERMINALS</div>' +
            '<div class="minimap-term-list">' + termRows + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    hud.appendChild(wrap);

    var closeBtn = document.getElementById('mm-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeAllDrawers(); });

    wrap.querySelectorAll('[data-mm-nav]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.minimapNavMode = b.getAttribute('data-mm-nav');
        wrap.querySelectorAll('[data-mm-nav]').forEach(function (x) { x.classList.toggle('sel', x === b); });
      });
    });

    function navigateRoom(rid) {
      var r = M.rooms.find(function (rm) { return rm.id === rid; });
      if (!r) return;
      closeAllDrawers();
      if (state.minimapNavMode === 'walk') {
        walkToPos(r.rect[0] + r.rect[2] * 0.5, r.rect[1] + r.rect[3] * 0.5, r.name);
      } else {
        teleportToRoom(rid);
      }
    }

    function navigateTerm(tid) {
      var t = TERMINALS.find(function (x) { return x.id === tid; });
      if (!t) return;
      closeAllDrawers();
      if (state.minimapNavMode === 'walk' && t.x != null) {
        walkToPos(t.x, t.y, t.label);
      } else {
        teleportToRoom(t.room);
      }
    }

    wrap.querySelectorAll('[data-mm-room]').forEach(function (el) {
      var rid = el.getAttribute('data-mm-room');
      el.addEventListener('mouseenter', function () {
        var info = ROOM_INFO[rid] || { title: rid, desc: '' };
        var term = TERMINALS.find(function (t) { return t.room === rid; });
        var pt = document.getElementById('mm-prev-title');
        var pd = document.getElementById('mm-prev-desc');
        if (pt) pt.textContent = info.title + (term ? (' · [' + term.short + '终端]') : '');
        if (pd) pd.textContent = (term ? (term.label + '：' + term.desc + '。') : '') + (info.desc || '舰船功能舱段');
      });
      el.addEventListener('click', function () { navigateRoom(rid); });
    });

    wrap.querySelectorAll('[data-mm-term]').forEach(function (el) {
      var tid = el.getAttribute('data-mm-term');
      var t = TERMINALS.find(function (x) { return x.id === tid; });
      el.addEventListener('mouseenter', function () {
        if (!t) return;
        var pt = document.getElementById('mm-prev-title');
        var pd = document.getElementById('mm-prev-desc');
        if (pt) pt.textContent = t.label + '（' + ((ROOM_INFO[t.room] && ROOM_INFO[t.room].title) || t.room) + '）';
        if (pd) pd.textContent = t.desc + ' · 点击即可前往该舱室。';
      });
      el.addEventListener('click', function (ev) { ev.stopPropagation(); navigateTerm(tid); });
    });
  }
  buildMinimap();

  function syncMinimapUI() {
    var wrap = document.getElementById('lobby-minimap');
    if (!wrap) return;
    wrap.querySelectorAll('[data-mm-room]').forEach(function (el) {
      el.classList.toggle('cur', el.getAttribute('data-mm-room') === state.curRoomId);
    });
    var dot = document.getElementById('mm-player-dot');
    if (dot) {
      dot.setAttribute('cx', state.px.toFixed(2));
      dot.setAttribute('cy', state.py.toFixed(2));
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

  /* ---------------- 空间铭牌 DOM + 3.5 格情境短句气泡 DOM ---------------- */
  var tagsHost = document.getElementById('lobby-seat-tags');
  var tagEls = {};
  var barkHost = document.getElementById('lobby-bark-tags');
  if (!barkHost && tagsHost && tagsHost.parentNode) {
    barkHost = document.createElement('div');
    barkHost.id = 'lobby-bark-tags';
    tagsHost.parentNode.insertBefore(barkHost, tagsHost.nextSibling);
  }
  var barkEls = {};
  if (tagsHost) {
    SEATS.forEach(function (seat) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seat-tag';
      btn.textContent = seat.name;
      btn.addEventListener('click', function () { activateSeat(seat); });
      tagsHost.appendChild(btn);
      tagEls[seat.id] = btn;

      if (barkHost) {
        var bEl = document.createElement('div');
        bEl.className = 'npc-bark-bubble';
        bEl.style.display = 'none';
        barkHost.appendChild(bEl);
        barkEls[seat.id] = bEl;
      }
    });
  }

  /* ---------------- 输入：WASD + 点击寻路 + E 交互 + M 舰图 + H 回会议室 ---------------- */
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
      onDone: function () { showToast('试做完成：「' + pt.label + '」'); setTimeout(ensureRunning, 60); },
      onCancel: function () { setTimeout(ensureRunning, 60); }
    });
  }

  function toggleDoorLockDemo(ld) {
    if (!ld) return;
    ld.locked = !ld.locked;
    if (ld.locked) {
      ld.target = 0;
      playLobbyDoorSfx(0.45);
      showToast('舱门已试锁 · 红灯常亮（演示局内锁门/阻断机制，再按 E 解锁）');
    } else {
      ld.target = 1;
      playLobbyDoorSfx(0.45);
      showToast('舱门已解锁滑开 · 恢复自动感应');
    }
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
        else if (state.nearPrompt.type === 'door') toggleDoorLockDemo(state.nearPrompt.item);
        else if (state.nearPrompt.type === 'task') tryOpenTaskPreview(state.nearPrompt.item);
      }
      return;
    }
    if (k === 'm') {
      ev.preventDefault();
      toggleDrawer('lobby-minimap');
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
  global.addEventListener('keyup', function (ev) { delete state.keys[ev.key.toLowerCase()]; });
  global.addEventListener('blur', function () { state.keys = {}; });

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

  /* 绑定 HUD 按钮与右下摘要条点击直达全部模式指令台 */
  var modeTrig = document.getElementById('lobby-mode-trigger');
  if (modeTrig) modeTrig.addEventListener('click', function () {
    toggleDrawer('lobby-pop-config');
  });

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

  /* 在底部走动提示条上补充 [M] 舰图提示 */
  var walkHintEl = pickEl.querySelector('.hud-walk-hint');
  if (walkHintEl && walkHintEl.textContent.indexOf('M') < 0) {
    walkHintEl.textContent = 'WASD / 点击地面走动 · E 交互/试锁门 · M 舰船总图 · H 回会议室';
  }

  pickEl.querySelectorAll('[data-lobby-action]').forEach(function (btn) {
    btn.addEventListener('click', function () { triggerAction(btn.getAttribute('data-lobby-action')); });
  });
  pickEl.querySelectorAll('[data-close-drawer]').forEach(function (btn) {
    btn.addEventListener('click', function () { closeAllDrawers(); });
  });

  pickEl.addEventListener('click', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-mode-group],[data-mode],[data-role],[data-arcade-rule],[data-team-size]')) {
      setTimeout(syncDockSummary, 0);
    }
  });
  global.addEventListener('sk:mode', function () { setTimeout(syncDockSummary, 0); });
  global.addEventListener('sk:teamsize', function () { setTimeout(syncDockSummary, 0); });

  /* ---------------- 中央全息沙盘（同步标注 5 大功能终端 + 悬停预览 + 点击瞬移） ---------------- */
  function drawHoloShip(T, cx, cy, radius) {
    if (radius < 12) return;
    var tf = getHoloTransform(cx, cy, radius);
    var sc = tf.scale, ox = tf.ox, oy = tf.oy;
    var seat = SEATS.find(function (s) { return s.id === state.activeSeatId; });
    var hlSet = {};
    if (seat && seat.rooms) seat.rooms.forEach(function (id) { hlSet[id] = true; });

    ctx.save();
    var projGrad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
    projGrad.addColorStop(0, 'rgba(184, 155, 110, 0.22)');
    projGrad.addColorStop(0.75, 'rgba(111, 227, 242, 0.08)');
    projGrad.addColorStop(1, 'rgba(20, 28, 40, 0.02)');
    ctx.fillStyle = projGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    var rxTable = radius * 1.04, ryTable = radius * 0.90;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rxTable, ryTable, 0, 0, Math.PI * 2);
    ctx.clip();

    if (holoModelReady) {
      ctx.drawImage(holoModelImg, cx - rxTable, cy - ryTable, rxTable * 2, ryTable * 2);
      var rimShade = ctx.createRadialGradient(cx, cy, ryTable * 0.62, cx, cy, rxTable);
      rimShade.addColorStop(0, 'rgba(7, 9, 12, 0)');
      rimShade.addColorStop(1, 'rgba(7, 9, 12, 0.62)');
      ctx.fillStyle = rimShade;
      ctx.fillRect(cx - rxTable, cy - ryTable, rxTable * 2, ryTable * 2);
    }

    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'butt';
    M.corridors.forEach(function (c) {
      ctx.beginPath();
      c.pts.forEach(function (p, i) {
        var px = ox + p[0] * sc, py = oy + p[1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = holoModelReady ? 'rgba(184, 155, 110, 0.14)' : 'rgba(184, 155, 110, 0.28)';
      ctx.lineWidth = Math.max(1.0, M.scale.corridor_w * sc * 0.42);
      ctx.stroke();
    });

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
      ctx.fillStyle = isHover ? 'rgba(111, 227, 242, 0.28)' : isHl ? ('rgba(184, 155, 110, ' + (0.10 + pulse * 0.05).toFixed(3) + ')') : 'rgba(38, 50, 68, 0.05)';
      ctx.strokeStyle = isHover ? 'rgba(111, 227, 242, 0.96)' : isHl ? 'rgba(184, 155, 110, 0.72)' : 'rgba(184, 155, 110, 0.24)';
      ctx.lineWidth = isHover ? 1.8 : 0.85;
      ctx.fill();
      ctx.stroke();
    });

    /* 在沙盘上标注 5 大功能终端冰青锚点 */
    ctx.globalCompositeOperation = 'source-over';
    TERMINALS.forEach(function (t) {
      if (t.x == null) return;
      var tx = Math.round(ox + t.x * sc), ty = Math.round(oy + t.y * sc);
      ctx.fillStyle = '#141c28';
      ctx.strokeStyle = '#6fe3f2';
      ctx.lineWidth = 1;
      ctx.fillRect(tx - 10, ty - 6, 20, 11);
      ctx.strokeRect(tx - 10, ty - 6, 20, 11);
      ctx.fillStyle = '#6fe3f2';
      ctx.font = '700 7.5px system-ui,"Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.short, tx, ty);
    });

    /* 主角在沙盘上的实时光点 */
    var mx = ox + state.px * sc, my = oy + state.py * sc;
    ctx.fillStyle = '#E0B66E';
    ctx.beginPath();
    ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
    ctx.fill();

    /* 压低光栅对比度 */
    ctx.fillStyle = 'rgba(184, 155, 110, 0.025)';
    for (var sy = cy - radius; sy < cy + radius; sy += 5) {
      ctx.fillRect(cx - radius, sy, radius * 2, 1);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(T * 0.14);
    ctx.strokeStyle = 'rgba(184, 155, 110, 0.44)';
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
      var hTerm = TERMINALS.find(function (t) { return t.room === hoveredRoom.id; });
      var hoverTxt = info.title + (hTerm ? (' · [' + hTerm.short + '] 点击瞬移') : ' · 点击瞬移');
      var rx = Math.round(ox + (hoveredRoom.rect[0] + hoveredRoom.rect[2] * 0.5) * sc);
      var ry = Math.round(oy + hoveredRoom.rect[1] * sc);
      ctx.font = '600 12px system-ui,"Microsoft YaHei",sans-serif';
      var tw = Math.ceil(ctx.measureText(hoverTxt).width + 18);
      var bx = Math.round(rx - tw * 0.5), by = ry - 30;
      ctx.fillStyle = '#141c28';
      ctx.fillRect(bx, by, tw, 24);
      ctx.strokeStyle = '#6fe3f2';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 23);
      ctx.fillStyle = '#E5E7EB';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hoverTxt, rx, by + 12);
    }
    ctx.restore();
  }

  /* ---------------- 中央会议室出口 Wayfinding 地面与舱门工业标牌 ---------------- */
  function drawBridgeSignboards(s) {
    if (!lobbyDoors.length) return;
    BRIDGE_SIGNS.forEach(function (sg) {
      var d = lobbyDoors.find(function (ld) { return String(ld.id || '').indexOf(sg.cid + ':bridge') === 0 || (String(ld.id || '').indexOf(sg.cid + ':') === 0 && G.roomAt && G.roomAt(ld.x, ld.y) && G.roomAt(ld.x, ld.y).id === 'bridge'); });
      if (!d) {
        var cor = (M.corridors || []).find(function (c) { return c.id === sg.cid; });
        if (!cor || !cor.pts || !cor.pts.length) return;
        var pt = (cor.a === 'bridge') ? cor.pts[0] : cor.pts[cor.pts.length - 1];
        d = { x: pt[0], y: pt[1] };
      }
      var fx = d.x - sg.dx * 1.15, fy = d.y - sg.dy * 1.15;
      var spF = wxToScreen(fx, fy);
      var spD = wxToScreen(d.x, d.y);
      if (spD[0] < -140 || spD[0] > global.innerWidth + 140 || spD[1] < -140 || spD[1] > global.innerHeight + 140) return;

      /* 地面航道引导箭头 stencil */
      ctx.save();
      ctx.font = '700 ' + Math.max(9, Math.round(s * 0.25)) + 'px ui-monospace,Consolas,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(111, 227, 242, 0.56)';
      ctx.fillText(sg.dir, Math.round(spF[0]), Math.round(spF[1]));

      /* 舱门上方工业功能标牌（预留 hub-icons-sheet.webp 精灵位，未落盘时使用矢量/文字标牌回退） */
      ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
      var textW = ctx.measureText(sg.label).width;
      var iconW = 16;
      var pw = Math.ceil(textW + iconW + 18);
      var ph = 20;
      var px = Math.round(spD[0] - pw * 0.5);
      var py = Math.round(spD[1] - 0.85 * s - ph);
      ctx.fillStyle = 'rgba(20, 28, 40, 0.90)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(184, 155, 110, 0.72)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);

      if (uiArtFlags.hubIcons && hubIconsImg && hubIconsImg.naturalWidth > 0) {
        var sw = hubIconsImg.naturalWidth / 5;
        ctx.drawImage(hubIconsImg, sg.hubIdx * sw, 0, sw, hubIconsImg.naturalHeight, px + 4, py + 3, 14, 14);
      } else {
        ctx.fillStyle = '#263244';
        ctx.fillRect(px + 4, py + 3, 14, 14);
        ctx.fillStyle = '#6fe3f2';
        ctx.font = '700 9px ui-monospace,Consolas,sans-serif';
        ctx.fillText(sg.dir, px + 11, py + 10.5);
      }
      ctx.fillStyle = '#E5E7EB';
      ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(sg.label, px + 22, py + 10.5);
      ctx.restore();
    });
  }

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
        ctx.fillStyle = 'rgba(20, 28, 40, 0.94)';
        ctx.strokeStyle = 'rgba(184, 155, 110, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.fillRect(x - 0.72 * s, y - 0.54 * s, 1.44 * s, 1.08 * s);
        ctx.strokeRect(x - 0.72 * s, y - 0.54 * s, 1.44 * s, 1.08 * s);
      }
      var lx = x + 0.62 * s, ly = y - 0.46 * s;
      var pulse = Math.pow(0.5 + 0.5 * Math.sin(T * 3.6 + (q.x + q.y) * 0.17), 2.2);
      var glowA = 0.24 + 0.76 * pulse;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 0.58 * s);
      glow.addColorStop(0, 'rgba(255,242,196,' + (0.78 * glowA).toFixed(3) + ')');
      glow.addColorStop(0.3, 'rgba(184,155,110,' + (0.34 * glowA).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(184,155,110,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 0.58 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* 实体双开机械舱门渲染（挂载 door-panel.webp + 门框状态指示灯：红=锁门 / 冰青=开启 / 暗铜=待机） */
  function drawLobbyDoors(T, s) {
    if (!lobbyDoors.length) return;
    var LIFT = 0.24 * s;
    for (var i = 0; i < lobbyDoors.length; i++) {
      var d = lobbyDoors[i];
      var sp = wxToScreen(d.x, d.y);
      if (sp[0] < -120 || sp[0] > global.innerWidth + 120 || sp[1] < -120 || sp[1] > global.innerHeight + 120) continue;
      var cx = sp[0], cy = sp[1], len = d.w * s, dep = 0.40 * s;

      ctx.save();
      ctx.translate(cx, cy);
      if (!d.horiz) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = 'rgba(10, 14, 22, 0.64)';
      ctx.fillRect(-len / 2 - 0.06 * s, -dep / 2, len + 0.12 * s, dep);
      ctx.fillStyle = d.locked ? 'rgba(201, 68, 58, 0.34)' : 'rgba(111, 227, 242, 0.16)';
      ctx.fillRect(-len / 2, -dep / 2 + 0.5, len, Math.max(1, 0.03 * s));
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy - LIFT);
      if (!d.horiz) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(-len / 2, -dep / 2 + 2, len, dep);
      ctx.fillStyle = 'rgba(20,28,40,.98)';
      ctx.fillRect(-len / 2, -dep / 2, len, dep);
      ctx.strokeStyle = d.locked ? 'rgba(201, 68, 58, 0.72)' : 'rgba(120, 140, 160, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-len / 2, -dep / 2, len, dep);

      ctx.save();
      ctx.beginPath();
      ctx.rect(-len / 2 + 1, -dep / 2 + 1, len - 2, dep - 2);
      ctx.clip();
      var slide = d.open * (len / 2 + 0.04 * s);
      var alpha = 1 - d.open * 0.55;
      if (doorReady) {
        var sw = doorImg.naturalWidth / 2, sh = doorImg.naturalHeight;
        ctx.globalAlpha = alpha;
        ctx.drawImage(doorImg, 0, 0, sw, sh, -len / 2 - slide, -dep / 2, len / 2, dep);
        ctx.drawImage(doorImg, sw, 0, sw, sh, slide, -dep / 2, len / 2, dep);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = '#364459';
        ctx.fillRect(-len / 2 - slide, -dep / 2, len / 2, dep);
        ctx.fillRect(slide, -dep / 2, len / 2, dep);
      }
      if (d.open < 0.5) {
        ctx.strokeStyle = d.locked
          ? ('rgba(235, 76, 66, ' + (0.72 + 0.25 * Math.sin(T * 6)).toFixed(2) + ')')
          : ('rgba(184, 155, 110, ' + (0.45 + 0.20 * Math.sin(T * 4 + d.x)).toFixed(2) + ')');
        ctx.lineWidth = d.locked ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, -dep / 2 + 1);
        ctx.lineTo(0, dep / 2 - 1);
        ctx.stroke();
      }
      ctx.restore();

      /* 门框左右状态指示灯（红=锁定 / 冰青=开启 / 暗铜=待机） */
      var ledCol = d.locked ? '#E06055' : (d.open > 0.35 ? '#6fe3f2' : '#b89b6e');
      ctx.fillStyle = ledCol;
      ctx.fillRect(-len / 2 + 2, -3, 4, 6);
      ctx.fillRect(len / 2 - 6, -3, 4, 6);
      ctx.restore();
    }
  }

  function drawRedHighlightArrow(cx, cy, boxW, boxH, T, strong) {
    var pulse = 0.5 + 0.5 * Math.sin(T * (strong ? 4.8 : 3.2) + cx * 0.03);
    var rx = Math.round(cx - boxW * 0.5), ry = Math.round(cy - boxH * 0.5);
    var rw = Math.round(boxW), rh = Math.round(boxH);
    ctx.save();
    ctx.fillStyle = 'rgba(111, 227, 242, ' + (strong ? (0.12 + 0.08 * pulse) : 0.05).toFixed(3) + ')';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(184, 155, 110, ' + (strong ? (0.68 + 0.30 * pulse) : (0.36 + 0.22 * pulse)).toFixed(3) + ')';
    ctx.lineWidth = strong ? 1.8 : 1.2;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

    var bob = Math.round(Math.sin(T * 4.0 + cx * 0.02) * (strong ? 3 : 2));
    var ax = Math.round(cx), ay = ry - 6 + bob;
    var aw = strong ? 7 : 5.5, ah = strong ? 8 : 6.5;
    ctx.fillStyle = 'rgba(111, 227, 242, ' + (strong ? (0.85 + 0.15 * pulse) : 0.72).toFixed(3) + ')';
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
    TERMINALS.forEach(function (t) {
      if (t.x == null) return;
      var sp = wxToScreen(t.x, t.y);
      if (sp[0] < -60 || sp[0] > global.innerWidth + 60 || sp[1] < -60 || sp[1] > global.innerHeight + 60) return;
      var isHover = state.hoverTermId === t.id;
      var isNear = state.nearPrompt && state.nearPrompt.type === 'term' && state.nearPrompt.item.id === t.id;
      var bw = (isNear || isHover ? 1.25 : 1.0) * s;
      var bh = (isNear || isHover ? 0.95 : 0.78) * s;
      drawRedHighlightArrow(sp[0], sp[1], bw, bh, T, isNear || isHover);

      if (!isNear) {
        ctx.save();
        ctx.font = '600 11px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isHover ? '#6fe3f2' : 'rgba(229,231,235,0.88)';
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
      drawRedHighlightArrow(cx, cy, bw, bh, T, isNear || !!worker);

      if (!isNear && !worker && distP < 5.2) {
        ctx.save();
        ctx.font = '600 10.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(229,231,235,0.86)';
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

    SEATS.forEach(function (seat) { actors.push({ kind: 'npc', y: seat.y, seat: seat }); });
    ambientCrew.forEach(function (amb) { actors.push({ kind: 'amb', y: amb.y, amb: amb }); });
    actors.push({ kind: 'player', y: state.py });
    actors.sort(function (a, b) { return a.y - b.y; });

    actors.forEach(function (a) {
      if (a.kind === 'amb') {
        var amb = a.amb;
        var asp = wxToScreen(amb.x, amb.y);
        if (asp[0] < -80 || asp[0] > global.innerWidth + 80 || asp[1] < -80 || asp[1] > global.innerHeight + 80) return;
        ctx.save();
        var ambCols = sheetCols(amb.img);
        var arow = amb.moving ? amb.facing : (amb.working ? amb.facing : 2);
        var acol = amb.moving ? (Math.floor(amb.walkT * (ambCols * 1.45)) % ambCols) : (Math.floor(T * 2.5) % ambCols);
        drawGroundedSprite(amb.img, acol, arow, asp[0], asp[1], amb.x, amb.y, s, amb.moving, amb.walkT, 0.96);
        if (amb.working && amb.targetPt) {
          var pct = Math.max(0, Math.min(1, 1 - amb.workLeft / Math.max(0.5, amb.workDur)));
          var lx = Math.round(asp[0]);
          var ly = Math.round(asp[1] - BOX_H * s * 0.92);
          ctx.font = '500 10px system-ui,"Microsoft YaHei",sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(216, 234, 246, 0.88)';
          ctx.shadowColor = 'rgba(5,8,13,0.95)';
          ctx.shadowBlur = 3;
          ctx.fillText('检修 · ' + amb.targetPt.label, lx, ly - 4);
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(20, 28, 40, 0.88)';
          ctx.fillRect(lx - 22, ly - 2, 44, 3);
          ctx.fillStyle = amb.targetPt.kind === 'hard' ? '#b89b6e' : '#6fe3f2';
          ctx.fillRect(lx - 22, ly - 2, Math.round(44 * pct), 3);
        }
        ctx.restore();
      } else if (a.kind === 'npc') {
        var seat = a.seat;
        var sp = wxToScreen(seat.x, seat.y);
        var isSel = seat.id === state.activeSeatId;
        var isHover = seat.id === state.hoverSeatId;
        var distP = Math.hypot(state.px - seat.x, state.py - seat.y);
        var isNear = distP < 3.5;

        ctx.save();
        if (isSel || isHover || isNear) {
          var rad = (isSel || isNear ? 1.45 : 1.15) * s;
          var grad = ctx.createRadialGradient(sp[0], sp[1], 2, sp[0], sp[1], rad);
          grad.addColorStop(0, isNear ? 'rgba(111,227,242,0.22)' : 'rgba(184,155,110,0.22)');
          grad.addColorStop(1, 'rgba(184,155,110,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sp[0], sp[1], rad, 0, Math.PI * 2);
          ctx.fill();
        }
        var im = crewImgs[seat.id];
        var seatCols = sheetCols(im);
        var row = seat.moving ? seat.facing : (isNear ? seat.facing : 2);
        var col = seat.moving ? (Math.floor(seat.walkT * (seatCols * 1.35)) % seatCols) : (Math.floor(T * 2.2) % seatCols);
        drawGroundedSprite(im, col, row, sp[0], sp[1], seat.x, seat.y, s, seat.moving, seat.walkT, (isSel || isHover || isNear) ? 1 : 0.96);
        ctx.restore();

        var tag = tagEls[seat.id];
        var onScreen = sp[0] > -40 && sp[0] < global.innerWidth + 40 && sp[1] > -40 && sp[1] < global.innerHeight + 40;
        if (tag) {
          tag.style.display = onScreen ? '' : 'none';
          tag.classList.toggle('sel', isSel);
          tag.classList.toggle('hovered', isHover || isNear);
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

        /* 走近 3.5 格情境短句气泡 */
        var bark = barkEls[seat.id];
        if (bark) {
          var showBark = onScreen && isNear && !state.dlg && seat.barks && seat.barks.length > 0;
          if (showBark) {
            if (!seat._barkShown) {
              seat._barkShown = true;
              seat.barkIdx = (seat.barkIdx + 1) % seat.barks.length;
              bark.textContent = seat.barks[seat.barkIdx];
            }
            bark.style.display = '';
            var bw = bark.offsetWidth || 160;
            var bh = bark.offsetHeight || 36;
            var bx = Math.round(sp[0] - bw * 0.5);
            var by = Math.round(sp[1] - BOX_H * s - bh - 12);
            bark.style.transform = 'translate3d(' + bx + 'px, ' + by + 'px, 0)';
          } else {
            seat._barkShown = false;
            bark.style.display = 'none';
          }
        }
      } else {
        var psp = wxToScreen(state.px, state.py);
        ctx.save();
        ctx.strokeStyle = 'rgba(111, 227, 242, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(psp[0], psp[1] + 0.04 * s, 0.40 * s, 0.16 * s, 0, 0, Math.PI * 2);
        ctx.stroke();

        var pCols = sheetCols(playerImg);
        var prow = state.moving ? state.facing : 2;
        var pcol = state.moving ? (Math.floor(state.walkT * (pCols * 1.6)) % pCols) : (Math.floor(T * 2.2) % pCols);
        drawGroundedSprite(playerImg, pcol, prow, psp[0], psp[1], state.px, state.py, s, state.moving, state.walkT, 1);

        var meInput = document.getElementById('home-name-me');
        var meName = (meInput && meInput.value.trim()) || '船员 01';
        ctx.font = '600 11.5px system-ui,"Microsoft YaHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#6fe3f2';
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

    /* 4 名剧情 NPC：走近 3.5 格内立即停步转向玩家 */
    SEATS.forEach(function (seat) {
      var distP = Math.hypot(state.px - seat.x, state.py - seat.y);
      var talkingToMe = state.dlg && state.dlg.seat && state.dlg.seat.id === seat.id;
      if (distP < 3.5 || talkingToMe) {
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

    /* 5 名巡检船员 */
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

    var camTx = state.px, camTy = state.py;
    if (Math.hypot(state.px - 53.0, state.py - 33.5) < 8.5) {
      camTx = state.px * 0.45 + 53.0 * 0.55;
      camTy = state.py * 0.45 + 33.2 * 0.55;
    }
    var k = Math.min(1, dt * 6.5);
    state.camX += (camTx - state.camX) * k;
    state.camY += (camTy - state.camY) * k;
    state.camScale += (state.targetScale - state.camScale) * k;

    /* 探测最近交互实体（NPC / 终端 / 舱门试锁 / 任务点） */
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
    if (!best) {
      var doorBestD = 2.1;
      for (var dIdx = 0; dIdx < lobbyDoors.length; dIdx++) {
        var ldCheck = lobbyDoors[dIdx];
        var dd = Math.hypot(state.px - ldCheck.x, state.py - ldCheck.y);
        if (dd < doorBestD) {
          doorBestD = dd;
          best = {
            type: 'door',
            item: ldCheck,
            label: ldCheck.locked ? '按 E 解锁舱门 [门禁演示]' : '按 E 试锁舱门 [门禁演示]'
          };
        }
      }
    }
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

    /* 平滑驱动大厅实体机械舱门开合 + 气动音效 */
    for (var di = 0; di < lobbyDoors.length; di++) {
      var ld = lobbyDoors[di];
      var distPlayer = Math.hypot(state.px - ld.x, state.py - ld.y);
      var nearDoor = !ld.locked && distPlayer < 2.6;
      if (!nearDoor && !ld.locked) {
        for (var ai = 0; ai < ambientCrew.length; ai++) {
          if (Math.hypot(ambientCrew[ai].x - ld.x, ambientCrew[ai].y - ld.y) < 2.4) { nearDoor = true; break; }
        }
      }
      var nextTarget = ld.locked ? 0 : (nearDoor ? 1 : 0);
      if (nextTarget !== ld.target) {
        ld.target = nextTarget;
        if (distPlayer < 8.5) playLobbyDoorSfx(0.32);
      }
      if (ld.open < ld.target) ld.open = Math.min(ld.target, ld.open + dt * 3.8);
      else if (ld.open > ld.target) ld.open = Math.max(ld.target, ld.open - dt * 3.8);
    }

    updateRoomHUD();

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

    if (global.SKHullBg && SKHullBg.drawBackground) {
      SKHullBg.drawBackground(ctx, {
        width: global.innerWidth, height: global.innerHeight,
        camX: state.camX, camY: state.camY,
        boundsW: M.bounds.w, boundsH: M.bounds.h,
        blackout: false, alpha: 0.98, parallax: 1.05
      });
    } else {
      ctx.fillStyle = '#121A26';
      ctx.fillRect(0, 0, global.innerWidth, global.innerHeight);
    }
    var p0 = wxToScreen(0, 0);
    if (baseReady) {
      var _sx = function (x) { return wxToScreen(x, 0)[0]; };
      var _sy = function (y) { return wxToScreen(0, y)[1]; };
      if (global.SKHullBg && SKHullBg.drawShipUndercut) {
        SKHullBg.drawShipUndercut(ctx, M, _sx, _sy, s, false);
      }
      ctx.save();
      if (global.SKHullBg && SKHullBg.traceShipClipPath) {
        SKHullBg.traceShipClipPath(ctx, M, _sx, _sy);
        ctx.clip();
      }
      ctx.drawImage(baseImg, p0[0], p0[1], M.bounds.w * s, M.bounds.h * s);
      /* 柔和压低大厅地板网格对比度，突出船员、舱门与导引标牌 */
      ctx.fillStyle = 'rgba(16, 23, 34, 0.14)';
      ctx.fillRect(0, 0, global.innerWidth, global.innerHeight);
      if (global.SKHullBg && SKHullBg.drawCorridorRealism) {
        SKHullBg.drawCorridorRealism(ctx, M, _sx, _sy, s, false);
      }
      ctx.restore();

      drawLobbyPipes(T, s);
      drawLobbyDoors(T, s);
      drawBridgeSignboards(s);
      if (global.SKPbrLight && SKPbrLight.drawRoomAtmosphere) {
        SKPbrLight.drawRoomAtmosphere(ctx, M, null, false, _sx, _sy, s, T);
      }
    }

    if (state.tour && state.tour.active && state.tour.guidePath && state.tour.guidePath.length) {
      ctx.save();
      ctx.beginPath();
      var sp0 = wxToScreen(state.px, state.py);
      ctx.moveTo(sp0[0], sp0[1]);
      state.tour.guidePath.forEach(function (pt) {
        var sp = wxToScreen(pt[0], pt[1]);
        ctx.lineTo(sp[0], sp[1]);
      });
      ctx.strokeStyle = 'rgba(111, 227, 242, 0.72)';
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
      ctx.strokeStyle = 'rgba(111, 227, 242, 0.82)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-r * 0.5, -r * 0.5, r, r);
      ctx.restore();
    }
    if (state.teleportPulse > 0) {
      var tp = wxToScreen(state.px, state.py);
      ctx.save();
      ctx.strokeStyle = 'rgba(111, 227, 242, ' + state.teleportPulse.toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tp[0], tp[1], (1.8 - state.teleportPulse * 1.2) * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    var hp = wxToScreen(HOLO.x, HOLO.y);
    drawHoloShip(T, hp[0], hp[1], HOLO.r * s);

    drawTerminals(T, s);
    drawTaskPoints(T, s);
    drawActors(T, s);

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

  /* ---------------- Deliverable 1 Runtime Enhancer: #end 准全屏战报左右同向双栏与高亮 ---------------- */
  var _endObsBound = false;
  var _enhancingEnd = false;
  function enhanceEndBoard() {
    if (_enhancingEnd) return;
    var endEl = document.getElementById('end');
    if (!endEl || endEl.classList.contains('hide')) return;
    var board = endEl.querySelector('.end-board');
    var titleEl = document.getElementById('e-t');
    var sumEl = document.getElementById('e-s');
    var heroEl = document.getElementById('e-hero-score');
    var scoreHost = document.getElementById('e-score');
    if (!scoreHost) return;

    _enhancingEnd = true;
    try {
      if (board && titleEl) {
        var tTxt = titleEl.textContent || '';
        board.classList.toggle('is-win', /胜利|成功/.test(tTxt));
        board.classList.toggle('is-loss', /失败|内鬼胜利|僵尸胜利|伏击方胜利|猎手胜利|红队胜利/.test(tTxt));
      }

      if (heroEl && sumEl) {
        var m = (sumEl.textContent || '').match(/(\d+)\s*:\s*(\d+)/);
        if (m) {
          heroEl.innerHTML = '<span class="sc-a">' + m[1] + '</span><span class="sc-sep">:</span><span class="sc-b">' + m[2] + '</span>';
          heroEl.classList.remove('hide');
        } else {
          heroEl.classList.add('hide');
        }
      }

      var tbl = scoreHost.querySelector('table');
      if (!tbl || tbl.dataset.endStyled === '1') return;
      var thead = tbl.querySelector('thead');
      var rows = Array.prototype.slice.call(tbl.querySelectorAll('tbody tr'));
      if (!rows.length) return;
      tbl.dataset.endStyled = '1';

      /* 行级强高亮（本人 + MVP） */
      var campGroups = {};
      rows.forEach(function (tr) {
        var cells = tr.querySelectorAll('td');
        var nameTd = cells[1];
        var campTd = cells[2];
        var badgeTd = cells[8];
        var nameTxt = nameTd ? nameTd.textContent : '';
        var badgeTxt = badgeTd ? badgeTd.textContent : '';
        var isMe = nameTxt.indexOf('★') >= 0;
        var isMvp = /\bMVP\b/.test(badgeTxt);

        if (isMe) {
          tr.classList.add('end-row-me');
          if (nameTd && !nameTd.querySelector('.end-badge-me')) {
            var mb = document.createElement('span');
            mb.className = 'end-badge end-badge-me';
            mb.textContent = '本人';
            nameTd.appendChild(mb);
          }
        }
        if (isMvp) {
          tr.classList.add('end-row-mvp');
          if (badgeTd && !badgeTd.querySelector('.end-badge-mvp')) {
            badgeTd.innerHTML = badgeTxt.replace(/\bMVP\b/g, '<span class="end-badge end-badge-mvp">MVP</span>');
          }
        }

        var rawCamp = (campTd ? campTd.textContent.trim() : '未知');
        var side = 'A';
        if (/红队|内鬼|僵尸|母体|伏击|猎手/.test(rawCamp)) side = 'B';
        (campGroups[side] = campGroups[side] || []).push(tr);
      });

      /* 对抗模式且双方均有成员时：严格左右双栏同序并排（严禁镜像对称） */
      if (campGroups.A && campGroups.A.length && campGroups.B && campGroups.B.length) {
        var sideALabel = (campGroups.A[0].querySelectorAll('td')[2] && campGroups.A[0].querySelectorAll('td')[2].textContent.trim()) || '阵营 A';
        var sideBLabel = (campGroups.B[0].querySelectorAll('td')[2] && campGroups.B[0].querySelectorAll('td')[2].textContent.trim()) || '阵营 B';
        if (/蓝队/.test(sideALabel)) sideALabel = '蓝队阵营';
        else if (/护卫|博士/.test(sideALabel)) sideALabel = '护卫方';
        else if (/人类/.test(sideALabel)) sideALabel = '人类阵营';
        if (/红队/.test(sideBLabel)) sideBLabel = '红队阵营';
        else if (/伏击/.test(sideBLabel)) sideBLabel = '伏击方';
        else if (/僵尸|母体/.test(sideBLabel)) sideBLabel = '僵尸阵营';
        else if (/内鬼/.test(sideBLabel)) sideBLabel = '内鬼阵营';

        var buildCol = function (sideKey, title, trList) {
          var col = document.createElement('div');
          col.className = 'end-team-col';
          var hd = document.createElement('div');
          hd.className = 'end-team-head ' + (sideKey === 'A' ? 'side-a' : 'side-b');
          hd.innerHTML = '<span>' + title + '</span><span>' + trList.length + ' 人</span>';
          col.appendChild(hd);
          var tNew = document.createElement('table');
          tNew.dataset.endStyled = '1';
          if (thead) tNew.appendChild(thead.cloneNode(true));
          var tbNew = document.createElement('tbody');
          trList.forEach(function (r) { tbNew.appendChild(r); });
          tNew.appendChild(tbNew);
          col.appendChild(tNew);
          return col;
        };

        var dual = document.createElement('div');
        dual.className = 'end-dual-grid';
        dual.appendChild(buildCol('A', sideALabel, campGroups.A));
        dual.appendChild(buildCol('B', sideBLabel, campGroups.B));
        scoreHost.innerHTML = '';
        scoreHost.appendChild(dual);
      }
    } finally {
      _enhancingEnd = false;
    }
  }

  function bindEndEnhancer() {
    if (_endObsBound) return;
    _endObsBound = true;
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('#e-lobby') : null;
      if (!btn) return;
      ev.preventDefault();
      var endEl = document.getElementById('end');
      if (endEl) endEl.classList.add('hide');
      if (global.SKV3 && SKV3.isOpen && SKV3.isOpen()) SKV3.stop();
    });
    var rootObs = new MutationObserver(function () {
      var endEl = document.getElementById('end');
      if (endEl && !endEl.dataset.observed) {
        endEl.dataset.observed = '1';
        var endMo = new MutationObserver(function () {
          enhanceEndBoard();
        });
        endMo.observe(endEl, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
        enhanceEndBoard();
      }
    });
    if (document.body) rootObs.observe(document.body, { childList: true, subtree: true });
  }
  bindEndEnhancer();

  /* 监听 #pick 与设置/回放/反馈显隐，退出对局自动恢复走动 */
  var mo = new MutationObserver(ensureRunning);
  mo.observe(pickEl, { attributes: true, attributeFilter: ['style', 'hidden', 'class'] });
  ['settings', 'feedback', 'replay'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  });

  /* 暴露调试与测试接口 */
  global.SKLobbyWalk = Object.freeze({
    UI_ART_ASSETS: UI_ART_ASSETS,
    getPlayer: function () { return { x: state.px, y: state.py, room: state.curRoomId }; },
    teleport: teleportToRoom,
    walkTo: walkToPos,
    useMap: function (id) { applySelectedMap(id, true); },
    syncDock: syncDockSummary,
    openDrawer: openDrawer,
    closeAllDrawers: closeAllDrawers,
    talkTo: function (seatId) {
      var s = SEATS.find(function (x) { return x.id === seatId; });
      if (s) openNpcDialogue(s);
    },
    startTour: startTour,
    endTour: endTour
  });

  syncDockSummary();
  syncGuideUI();
  updateRoomHUD();
  ensureRunning();
})(window);

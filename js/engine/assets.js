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

  /* 2027-01-02 P0：ok() 必须区分 Image / Canvas 并校验 complete ——
     大图（map2-lit 2.96MB / base-lit 1.56MB）读完文件头 naturalWidth 即 >0，
     但像素尚未解码（complete === false）；此时 drawImage 会把「半解码残图」
     烤进离屏缓存并永久复用。Canvas 走 width/height 判定。 */
  function ok(im) {
    if (!im) return false;
    if (typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement) {
      return im.width > 0 && im.height > 0;
    }
    return im.complete === true && im.naturalWidth > 0 && im.naturalHeight > 0;
  }
  /* 2026-12-15：CDN 前缀（Cloudflare R2 自定义域）。由 index.html 里的 window.SK_CDN_BASE 注入，
     留空 = 全走相对路径（file:// 与 Pages 同源照旧）。CDN 首次失败后的重试一律回退本地相对路径。 */
  var CDN = String(global.SK_CDN_BASE || '').replace(/\/+$/, '');
  function normalizeRuntimeExt(src) {
    if (!src || typeof src !== 'string') return src;
    if (/^(assets\/)?(minigame\/|scene\/(?:v4|cozy|crew)\/|v4\/|cozy\/|crew\/).+\.png$/i.test(src)) {
      return src.replace(/\.png$/i, '.webp');
    }
    return src;
  }
  function cdnUrl(u, n) { return (CDN && !n && /^(assets|audio)\//.test(u)) ? CDN + '/' + u : u; }
  function srcUrl(src) {
    var norm = normalizeRuntimeExt(src);
    return /^(assets\/|audio\/|https?:|file:)/.test(norm) ? norm : A + norm;
  }

  /* 地图底图动态解析（2026-12-29 · 解除 v4/base-lit.webp 硬编码）：
     优先读取 window.SKMaps.current().baseImg / darkImg，缺省安全回退到 Map 1 经典底图。 */
  function currentMapDef() {
    try {
      if (global.SKMaps && typeof global.SKMaps.current === 'function') {
        return global.SKMaps.current() || null;
      }
    } catch (e) {}
    return null;
  }
  function getMapDef(mapId) {
    try {
      if (global.SKMaps && typeof global.SKMaps.get === 'function') {
        return global.SKMaps.get(mapId) || null;
      }
      if (global.SKMaps && typeof global.SKMaps.list === 'function') {
        var list = global.SKMaps.list() || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].id === mapId) return list[i];
        }
      }
    } catch (e) {}
    return null;
  }
  function releaseId() {
    return (global.SKRelease && global.SKRelease.id) ? String(global.SKRelease.id) : null;
  }
  function releaseMapId() {
    return (global.SKRelease && global.SKRelease.mapId) ? String(global.SKRelease.mapId) : null;
  }
  function defaultSpaceBg() {
    return releaseMapId() === 'map2' ? 'assets/scene/v4/space-bg-map2.webp' : 'assets/scene/v4/space-bg.webp';
  }
  function getMapBaseSrc(mapId) {
    var def = mapId ? getMapDef(mapId) : currentMapDef();
    if (def && def.baseImg) return def.baseImg;
    return releaseMapId() === 'map2' ? 'v4/map2-lit.webp' : 'v4/base-lit.webp';
  }
  function getMapDarkSrc(mapId) {
    var def = mapId ? getMapDef(mapId) : currentMapDef();
    return (def && def.darkImg) ? def.darkImg : '';
  }

  function notify() {
    for (var i = 0; i < LISTEN.length; i++) {
      try { LISTEN[i](progress()); } catch (e) { /* UI 回调失败不能拖垮加载器 */ }
    }
  }

  /* 船体外景与走廊阻断墙贴图注册表（统一加载，清理退役四向回退图） */
  var CORR_WALL_ASSETS = {
    space_bg: defaultSpaceBg(),
    corr_bulkhead: 'assets/scene/v4/facility/corr-bulkhead.webp'
  };

  /* 分级预加载清单（Tier 1 阻塞 #boot-loader 尽快进大厅；Tier 2 进大厅后空闲后台静默加载） */
  var TIER1_IMGS = {
    base: getMapBaseSrc(),
    space_bg: defaultSpaceBg(),
    door: 'v4/tex/door-panel.webp',
    holo_ship: 'v4/holo-ship-model.webp',
    cr_1: 'crew/crew-01.webp',
    cr_2: 'crew/crew-02.webp',
    cr_4: 'crew/crew-04.webp',
    cr_8: 'crew/crew-08.webp',
    cr_12: 'crew/crew-12.webp'
  };
  var TIER2_IMGS = (function () {
    var m = {
      /* BUG-16：door_map2 原指向未入库的 map2-door-panel.webp，Map 2 复用 door-panel.webp（由 game.js 预加载 door） */
      corr_bulkhead: 'assets/scene/v4/facility/corr-bulkhead.webp',
      fx_nade_blast: 'assets/grenade-blast-sheet.webp',
      fx_molotov_fire: 'assets/molotov-fire-sheet.webp',
      fx_molotov_blue: 'assets/molotov-fire-blue-sheet.webp',
      fx_smoke_cloud: 'assets/smoke-cloud-sheet.webp'
    };
    for (var i = 1; i <= 15; i++) {
      var pad = (i < 10 ? '0' : '') + i;
      m['crew_rifle_' + pad] = 'assets/fx/crew-rifle-' + pad + '.webp';
    }
    var CREW_WEAPON_PREFIXES = ['pistol', 'shotgun', 'lmg', 'smg', 'dmr'];
    for (var wi = 0; wi < CREW_WEAPON_PREFIXES.length; wi++) {
      var wp = CREW_WEAPON_PREFIXES[wi];
      for (var bi = 1; bi <= 6; bi++) {
        var bpad = '0' + bi;
        m['crew_' + wp + '_' + bpad] = 'assets/fx/crew-' + wp + '-' + bpad + '.webp';
      }
    }
    return m;
  })();

  /* 六大资产包定义（core / lobby / map1 / map2 / minigame 惰性 / expedition）：
     各包条目支持 { k, src, opt }；可选资产 opt:true 缺失时走矢量/CSS 回退，绝不阻塞加载门。 */
  var MINIGAME_FILES = [
    'airlock-pressure-sheet.webp', 'airlock-pressure.webp',
    'airlock-seal-sheet.webp', 'airlock-seal.webp',
    'ammo-load-anim-sheet.webp', 'ammo-load-sheet.webp', 'ammo-load.webp',
    'archive-desk.webp', 'armory-bench.webp', 'breaker-anim-sheet.webp',
    'bridge-console-anim-sheet.webp', 'bridge-console-sheet.webp', 'bridge-console.webp',
    'c4-plant-sheet.webp', 'cam-wall.webp',
    'cargo-seal-anim-sheet.webp', 'cargo-seal-sheet.webp', 'cargo-seal.webp',
    'engine-sync.webp', 'galley-clean.webp', 'galley-ration.webp', 'inventory-bay.webp',
    'jukebox-panel-anim-sheet.webp', 'jukebox-panel-sheet.webp', 'jukebox-panel.webp',
    'med-case-anim-sheet.webp', 'med-case-sheet.webp', 'med-case.webp',
    'outbound-scan.webp',
    'oxygen-vents-anim-sheet.webp', 'oxygen-vents-sheet.webp', 'oxygen-vents.webp',
    'panel-breaker.webp', 'panel-fix-wide.webp', 'panel-fix.webp', 'parts-cart.webp',
    'rec-board.webp', 'shelf-hydraulic-anim-sheet.webp', 'shelf-hydraulic.webp',
    'sterilize-chamber.webp', 'surgery-cal.webp',
    'tank-fill-sheet.webp', 'tank-fill.webp', 'target-lane.webp', 'task-frame.webp',
    'thermal-coils-sheet.webp', 'thermal-coils.webp', 'tool-rack.webp', 'transformer-core.webp'
  ];
  function buildPackItems(packId) {
    var items = [];
    var push = function (k, src, opt) { items.push({ k: k, src: src, opt: !!opt }); };
    var relId = releaseId();
    var relMap = releaseMapId();
    if (packId === 'core') {
      push('ui_boot_poster', 'assets/ui/boot-poster.webp', false);
      push('ui_panel_steel', 'assets/ui/panel-steel-bg.webp', false);
      push('ui_frame_bronze', 'assets/ui/frame-bronze-bar.webp', false);
      push('ui_frame_corner', 'assets/ui/frame-corner-plate.webp', false);
      push('ui_hud_dock', 'assets/ui/hud-dock-plate.webp', false);
      push('ui_status_hud', 'assets/ui/status-hud-plate.webp', false);
      push('ui_cd_ring', 'assets/ui/cd-ring-frame.webp', false);
      push('ui_rifle_icon', 'assets/ui/rifle-icon.webp', false);
      push('icon_gun', 'assets/icon-gun.webp', false);
      push('icon_knife', 'assets/icon-knife.webp', false);
      if (relId !== 'deck1') push('c4_bomb', 'assets/ui/c4-bomb.png', false); /* 爆破模式 C4 正统美术（2027-01-01 入库，256×256 透明底） */
      push('ammo_pack', 'assets/ui/ammo-pack.png', false); /* 遗体掉落战术弹药包正统美术（2027-01-01 入库，256×256 透明底） */
      push('knife_throw', 'assets/ui/knife-throw.png', false); /* 飞刀刀身正统美术（2027-01-02 入库，320×56 透明底，飞行中自转） */
      push('grenade_sprite', 'assets/grenade-sprite.webp', false);
      push('grenade_fuse', 'assets/grenade-fuse-sheet.webp', false);
      push('fx_nade_blast', 'assets/grenade-blast-sheet.webp', false);
      push('molotov_sprite', 'assets/molotov-sprite.webp', false);
      push('molotov_sprite_blue', 'assets/molotov-sprite-blue.webp', false);
      push('fx_molotov_fire', 'assets/molotov-fire-sheet.webp', false);
      push('fx_molotov_blue', 'assets/molotov-fire-blue-sheet.webp', false);
      push('smoke_sprite', 'assets/smoke-sprite.webp', false);
      push('fx_smoke_cloud', 'assets/smoke-cloud-sheet.webp', false);
      for (var ci = 1; ci <= 15; ci++) {
        var cpad = (ci < 10 ? '0' : '') + ci;
        push('cr_' + ci, 'crew/crew-' + cpad + '.webp', false);
        push('crew_rifle_' + cpad, 'assets/fx/crew-rifle-' + cpad + '.webp', true);
      }
      ['pistol', 'shotgun', 'lmg', 'smg', 'dmr'].forEach(function (wp) {
        for (var bi = 1; bi <= 6; bi++) {
          var bpad = '0' + bi;
          push('crew_' + wp + '_' + bpad, 'assets/fx/crew-' + wp + '-' + bpad + '.webp', true);
        }
      });
      push('fx_impact_steel', 'assets/fx/impact-steel-sheet.webp', false);
      push('fx_impact_glass', 'assets/fx/impact-glass-sheet.webp', false);
      push('fx_impact_wood', 'assets/fx/impact-wood-sheet.webp', false);
      push('fx_impact_armor', 'assets/fx/impact-armor-sheet.webp', false);
      push('fx_decal_steel', 'assets/fx/decal-steel.webp', false);
      push('fx_decal_glass', 'assets/fx/decal-glass.webp', false);
      push('fx_decal_wood', 'assets/fx/decal-wood.webp', false);
      push('fx_decal_armor', 'assets/fx/decal-armor.webp', false);
      push('fx_muzzle_flash', 'assets/fx/muzzle-flash-sheet.webp', true);
      push('fx_muzzle_scatter', 'assets/fx/muzzle-flash-scatter.webp', true);
      push('fx_muzzle_brake', 'assets/fx/muzzle-flash-brake.webp', true);
      push('crew_arm_upper', 'assets/fx/crew-arm-upper.webp', true);
      push('crew_arm_fore', 'assets/fx/crew-arm-fore.webp', true);
      push('crew_arm_glove', 'assets/fx/crew-arm-glove.webp', true);
    } else if (packId === 'lobby') {
      push('space_bg', defaultSpaceBg(), true);
      push('door', 'v4/tex/door-panel.webp', false);
      push('holo_ship', 'v4/holo-ship-model.webp', true);
      if (relMap !== 'map2') push('npc_social', 'assets/npc/npc-social.webp', true);
      if (relMap !== 'map1') push('npc_tactical', 'assets/npc/npc-tactical.webp', true);
      push('npc_core', 'assets/npc/npc-core.webp', true);
      push('npc_expedition', 'assets/npc/npc-expedition.webp', true);
      push('cr_1', 'crew/crew-01.webp', false);
      push('cr_2', 'crew/crew-02.webp', false);
      push('cr_4', 'crew/crew-04.webp', false);
      push('cr_8', 'crew/crew-08.webp', false);
      push('cr_12', 'crew/crew-12.webp', false);
      push('ui_cta_normal', 'assets/ui/cta-launch-normal.webp', true);
      push('ui_cta_hover', 'assets/ui/cta-launch-hover.webp', true);
      push('ui_cta_disabled', 'assets/ui/cta-launch-disabled.webp', true);
      push('ui_bubble_bark', 'assets/ui/bubble-bark-9slice.webp', true);
      push('ui_hub_tut', 'assets/ui/hub-ico-tut.webp', true);
      push('ui_hub_replay', 'assets/ui/hub-ico-replay.webp', true);
      push('ui_hub_tactical', 'assets/ui/hub-ico-tactical.webp', true);
      push('ui_hub_roster', 'assets/ui/hub-ico-roster.webp', true);
      push('ui_hub_airlock', 'assets/ui/hub-ico-airlock.webp', true);
      var modeCovers = ['trio', 'classic', 'bio', 'expedition', 'brawl', 'control', 'escort', 'demolition'];
      for (var mci = 0; mci < modeCovers.length; mci++) {
        push('ui_mode_' + modeCovers[mci], 'assets/ui/modes/' + modeCovers[mci] + '.webp', true);
      }
    } else if (packId === 'map1') {
      if (relMap === 'map2') return items;
      push('base', getMapBaseSrc('map1'), false);
      var m1Dark = getMapDarkSrc('map1');
      if (m1Dark) push('base_dark', m1Dark, true);
      push('hull_deck', 'v4/hull-deck.webp', true);
      push('corridor_deck', 'v4/corridor-deck.webp', true);
      push('corr_bulkhead', 'assets/scene/v4/facility/corr-bulkhead.webp', true);
      push('corr_wall_h', 'v4/facility/corr-wall-h.webp', true);
      push('corr_wall_v', 'v4/facility/corr-wall-v.webp', true);
      push('corr_wall_d1', 'v4/facility/corr-wall-d1.webp', true);
      push('corr_wall_d2', 'v4/facility/corr-wall-d2.webp', true);
      push('door', 'v4/tex/door-panel.webp', false);
      var pipeRooms = ['bridge', 'ecosys', 'engine', 'power', 'transit', 'fun', 'warehouse', 'cam', 'med', 'armory', 'airlock'];
      for (var pi = 0; pi < pipeRooms.length; pi++) {
        push('pipe_' + pipeRooms[pi], 'v4/facility/pipe-port-' + pipeRooms[pi] + '.webp', true);
      }
      push('fx_medbot', 'v4/facility/medbot.webp', false);
      push('fx_secbot', 'v4/facility/secbot.webp', false);
      push('fx_task', 'v4/facility/fx-task.webp', false);
      push('fx_weld', 'v4/facility/fx-weld.webp', false);
      push('fx_arc', 'v4/facility/fx-arc.webp', false);
      push('tool_wrench', 'v4/facility/tool-wrench.webp', false);
      push('tool_breaker_lever', 'v4/facility/breaker-lever.webp', true);
      push('fx_supply_ammo', 'v4/facility/supply-ammo.webp', false);
      push('fx_supply_med', 'v4/facility/supply-med.webp', false);
    } else if (packId === 'map2') {
      if (relMap === 'map1') return items;
      var m2 = getMapDef('map2');
      if (m2 && m2.baseImg) push('base', m2.baseImg, false);
      if (allowLocalBaseTiles() && m2 && m2.baseTiles && m2.baseTiles.dir) {
        var bt = m2.baseTiles;
        var bExt = bt.ext || 'webp';
        for (var tr = 0; tr < bt.rows; tr++) {
          for (var tc = 0; tc < bt.cols; tc++) {
            push('map2_tile_' + tr + '_' + tc, bt.dir + '/r' + tr + '_c' + tc + '.' + bExt, true);
          }
        }
      }
      if (m2 && m2.darkImg) push('base_dark', m2.darkImg, true);
      if (m2 && Array.isArray(m2.extraAssets)) {
        for (var ei = 0; ei < m2.extraAssets.length; ei++) {
          var ea = m2.extraAssets[ei];
          if (ea && ea.key && ea.src) push(ea.key, ea.src, ea.opt !== false);
        }
      }
      push('door', 'v4/tex/door-panel.webp', false);
      push('corr_bulkhead', 'assets/scene/v4/facility/corr-bulkhead.webp', true);
    } else if (packId === 'minigame') {
      for (var mi = 0; mi < MINIGAME_FILES.length; mi++) {
        var mf = MINIGAME_FILES[mi];
        if (relId === 'deck2' && mf !== 'c4-plant-sheet.webp') continue;
        if (relId === 'deck1' && mf === 'c4-plant-sheet.webp') continue;
        var mk = 'mg_' + mf.replace(/\.webp$/i, '').replace(/[^a-z0-9]+/gi, '_');
        push(mk, 'assets/minigame/' + mf, true);
      }
    } else if (packId === 'expedition') {
      var expDark = getMapDarkSrc();
      if (expDark) push('base_dark', expDark, true);
      push('ui_panel_steel', 'assets/ui/panel-steel-bg.webp', false);
      push('ui_frame_corner', 'assets/ui/frame-corner-plate.webp', false);
      push('fx_arc', 'v4/facility/fx-arc.webp', true);
      push('fx_weld', 'v4/facility/fx-weld.webp', true);
      push('fx_task', 'v4/facility/fx-task.webp', true);
      if (relId !== 'deck1') push('mg_c4_plant_sheet', 'assets/minigame/c4-plant-sheet.webp', true);
    }
    return items;
  }
  var TIER1_STARTED = false;
  var TIER2_STARTED = false;
  var TIER2_FLUSHED = false;
  var TIER2_QUEUE = [];
  var TIER2_TASKS = [];
  var TIER2_TASKS_RAN = false;
  var TIER2_BATCH = 5;

  function registerTier2Task(fn) {
    if (typeof fn !== 'function') return;
    if (TIER2_TASKS_RAN) {
      try { fn(); } catch (e) {}
      return;
    }
    TIER2_TASKS.push(fn);
  }
  function runTier2Tasks() {
    if (TIER2_TASKS_RAN) return;
    TIER2_TASKS_RAN = true;
    while (TIER2_TASKS.length > 0) {
      var fn = TIER2_TASKS.shift();
      try { fn(); } catch (e) {}
    }
  }
  function scheduleIdle(cb) {
    if (typeof global.requestIdleCallback === 'function') {
      global.requestIdleCallback(cb, { timeout: 800 });
    } else {
      setTimeout(cb, 400);
    }
  }
  function pumpTier2Queue() {
    if (!TIER2_QUEUE.length) return;
    var n = Math.min(TIER2_BATCH, TIER2_QUEUE.length);
    for (var i = 0; i < n; i++) {
      var item = TIER2_QUEUE.shift();
      if (!ST[item.k]) loadOptional(item.k, item.src);
    }
    if (TIER2_QUEUE.length > 0) scheduleIdle(pumpTier2Queue);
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
  function tier1Count() {
    var total = 0, done = 0, failed = 0, coreBad = false;
    for (var k in TIER1_IMGS) {
      total++;
      if (ok(IMG[k])) done++;
      else if (ST[k] && ST[k].failed) { failed++; if (isCore(k)) coreBad = true; }
    }
    var settled = done + failed;
    var pct = total ? Math.floor(settled * 100 / total) : 100;
    var ready = total > 0 && !coreBad && ok(IMG.base) && settled >= total;
    return { total: total, done: done, failed: failed, pct: pct, ready: ready };
  }
  function tier2Count() {
    var total = 0, done = 0, failed = 0;
    for (var k in TIER2_IMGS) {
      total++;
      if (ok(IMG[k])) done++;
      else if (ST[k] && ST[k].failed) failed++;
    }
    var a = audCount();
    total += a.total;
    done += a.done;
    failed += a.failed;
    var pending = Math.max(0, total - done - failed);
    var bst = AST[BGM];
    if (bst && !bst.ready && !bst.failed) pending = Math.max(0, pending - 1);
    var pct = total ? Math.floor((done + failed) * 100 / total) : 100;
    return { started: TIER2_STARTED, total: total, done: done, failed: failed,
      pending: pending, pct: pct, ready: TIER2_STARTED && pending === 0 };
  }
  function progress() {
    var i = imgCount(), a = audCount(), t1 = tier1Count(), t2 = tier2Count();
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
    var pct = t1.ready ? (ready ? 100 : (total ? Math.floor((done + failed) * 100 / total) : 0)) : t1.pct;
    return { pct: pct,
      ready: ready, failed: failed, degraded: ready && failed > 0,
      coreFailed: i.coreFailed, pending: pending, img: i, aud: a,
      tier1: t1, tier2: t2 };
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
  function startAudioPreload() {
    if (AUDIO_START) return;
    AUDIO_START = true;
    for (var i = 0; i < ALIST.length; i++) {
      if (ALIST[i] !== BGM) {
        AST[ALIST[i]] = AST[ALIST[i]] || { n: 0, ready: false, failed: false, loading: false };
        _audioQueue.push(ALIST[i]);
      }
    }
    AST[BGM] = AST[BGM] || { n: 0, ready: false, failed: false, loading: false };
    _pumpAudioQueue();
    startBgmLoad();
  }
  function syncMapBase(forceReload) {
    var nextBase = getMapBaseSrc();
    TIER1_IMGS.base = nextBase;
    if (forceReload && SRC.base !== nextBase) {
      loadImg('base', nextBase, 0);
    }
    var nextDark = getMapDarkSrc();
    if (forceReload && nextDark && SRC.base_dark !== nextDark) {
      loadOptional('base_dark', nextDark);
    }
  }
  var _skMapsHooked = false;
  function ensureMapHook() {
    if (_skMapsHooked) return;
    if (global.SKMaps && typeof global.SKMaps.onChange === 'function') {
      _skMapsHooked = true;
      global.SKMaps.onChange(function () { syncMapBase(true); });
    }
  }
  ensureMapHook();

  function preloadTier1() {
    ensureMapHook();
    syncMapBase(false);
    if (!TIER1_STARTED) {
      TIER1_STARTED = true;
      for (var k in TIER1_IMGS) {
        if (!ST[k]) {
          if (k === 'space_bg' || k === 'holo_ship') loadOptional(k, TIER1_IMGS[k]);
          else loadImg(k, TIER1_IMGS[k], 0);
        }
      }
    } else if (SRC.base !== TIER1_IMGS.base) {
      loadImg('base', TIER1_IMGS.base, 0);
    }
    notify();
    return progress();
  }
  function preloadTier2() {
    if (TIER2_STARTED) return progress();
    TIER2_STARTED = true;
    for (var k in TIER2_IMGS) {
      if (!ST[k]) TIER2_QUEUE.push({ k: k, src: TIER2_IMGS[k] });
    }
    scheduleIdle(function () {
      runTier2Tasks();
      startAudioPreload();
      pumpTier2Queue();
      notify();
    });
    notify();
    return progress();
  }
  function ensureTier2() {
    if (TIER2_FLUSHED) return progress();
    TIER2_FLUSHED = true;
    TIER2_STARTED = true;
    runTier2Tasks();
    startAudioPreload();
    while (TIER2_QUEUE.length > 0) {
      var item = TIER2_QUEUE.shift();
      if (!ST[item.k]) loadOptional(item.k, item.src);
    }
    for (var k in TIER2_IMGS) {
      if (!ST[k]) loadOptional(k, TIER2_IMGS[k]);
    }
    notify();
    return progress();
  }
  function preload() {
    return preloadTier1();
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
      /* Map 2 底图尚未出图时平滑回退至全息船体底图，避免阻塞或弹出错误条 */
      if (k === 'base' && /map2\/base-lit/i.test(String(src || ''))) {
        loadImg(k, 'v4/holo-ship-model.webp', 0);
        return;
      }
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

  /* 8K 分块底图瓦片仅随客户端（APK / EXE / 本地 file://）分发，网页发布不带瓦片以免产生 404 */
  function allowLocalBaseTiles() {
    try {
      if (global.__SK_FORCE_TILES__) return true;
      if (global.SKRelease) return false;
      return !!(global.location && global.location.protocol === 'file:');
    } catch (e) {
      return false;
    }
  }

  /* 8K 分块底图瓦片按需加载（file:// 兼容，直接返回原生 2048×2048 Image 避免 4096 降采样） */
  function ensureBaseTile(mapId, bt, r, c) {
    if (!bt || !bt.dir || !allowLocalBaseTiles()) return null;
    var k = (mapId || 'map') + '_tile_' + r + '_' + c;
    if (!ST[k]) loadOptional(k, bt.dir + '/r' + r + '_c' + c + '.' + (bt.ext || 'webp'));
    var im = IMG[k];
    return ok(im) ? im : null;
  }

  function rtImg(k) {
    var src = IMG[k];
    /* 2027-01-02 P0：complete 守卫 —— 未完整解码前严禁把残图写入 RTIMG[k] 永久缓存 */
    if (src && typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
      if (!src.complete || !src.naturalWidth || !src.naturalHeight) return null;
    }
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

  function packProgress(packId) {
    var items = buildPackItems(packId);
    var total = items.length, done = 0, failed = 0, settled = 0;
    var keys = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      keys.push(it.k);
      if (ok(IMG[it.k]) && (!SRC[it.k] || srcUrl(SRC[it.k]) === srcUrl(it.src))) {
        done++;
        settled++;
      } else if (ST[it.k] && ST[it.k].failed) {
        if (!it.opt) failed++;
        settled++;
      }
    }
    var pct = total ? Math.floor(settled * 100 / total) : 100;
    var ready = total === 0 || settled >= total;
    return {
      packId: packId,
      total: total,
      done: done,
      failed: failed,
      settled: settled,
      pct: pct,
      ready: ready,
      degraded: ready && failed > 0,
      keys: keys
    };
  }

  function loadPack(packId, onProgress) {
    ensureMapHook();
    var items = buildPackItems(packId);
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var needReload = !ST[it.k] || (ST[it.k].failed && !ok(IMG[it.k])) ||
        (SRC[it.k] && srcUrl(SRC[it.k]) !== srcUrl(it.src));
      if (needReload) {
        if (it.opt) loadOptional(it.k, it.src);
        else loadImg(it.k, it.src, 0);
      }
    }
    var initial = packProgress(packId);
    if (typeof onProgress === 'function') {
      try { onProgress(initial); } catch (e) {}
    }
    if (initial.ready) {
      return typeof Promise === 'function' ? Promise.resolve(initial) : initial;
    }
    if (typeof Promise !== 'function') {
      return initial;
    }
    return new Promise(function (resolve) {
      var finished = false;
      var lastPct = initial.pct, lastSettled = initial.settled;
      var listener = function () {
        if (finished) return;
        var snap = packProgress(packId);
        if (snap.pct !== lastPct || snap.settled !== lastSettled || snap.ready) {
          lastPct = snap.pct;
          lastSettled = snap.settled;
          if (typeof onProgress === 'function') {
            try { onProgress(snap); } catch (e) {}
          }
        }
        if (snap.ready) {
          finished = true;
          var idx = LISTEN.indexOf(listener);
          if (idx >= 0) LISTEN.splice(idx, 1);
          resolve(snap);
        }
      };
      LISTEN.push(listener);
    });
  }

  if (global.addEventListener) global.addEventListener('online', retryFailed);
  if (global.location && !/[?&]test\b/.test(global.location.search)) {
    setTimeout(function () { preload(); }, 0);
  }

  global.SKAssets = { IMG: IMG, SFX: SFX, BGM: BGM, CORR_WALL_ASSETS: CORR_WALL_ASSETS,
    TIER1_IMGS: TIER1_IMGS, TIER2_IMGS: TIER2_IMGS,
    PACKS: ['core', 'lobby', 'map1', 'map2', 'minigame', 'expedition'],
    url: function (u) { return cdnUrl(normalizeRuntimeExt(u), 0); }, loadImg: loadImg, loadOptional: loadOptional,
    ensureBaseTile: ensureBaseTile,
    loadPack: loadPack, packProgress: packProgress, getPackAssets: buildPackItems,
    getMapBaseSrc: getMapBaseSrc, getMapDarkSrc: getMapDarkSrc,
    rtImg: rtImg,
    mapReady: function (im) { return ok(im); }, stats: stats, retryFailed: retryFailed,
    preload: preload, preloadTier1: preloadTier1, preloadTier2: preloadTier2,
    ensureTier2: ensureTier2, registerTier2Task: registerTier2Task,
    progress: progress, onChange: onChange,
    isBgmReady: function () {
      var b = AUD[BGM] || document.getElementById('bgm');
      return !!(AST[BGM] && AST[BGM].ready) || !!(b && b.readyState >= 3);
    },
    bgmReadyState: function () {
      var b = AUD[BGM] || document.getElementById('bgm');
      return b ? b.readyState : 0;
    } };
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKMap2 · 「下层工业甲板（DECK 02）」地图定义（4.7K 高精多边形版）
 * -------------------------------------------------------------
 * 职责：   1. 严格贴合 4672×3504（104×78）新底图构建非对称 11 舱室下层甲板：
 *             - 底图直出 assets/scene/v4/map2-lit.webp 与 map2-dark.webp
 *             - 彻底去走廊（corridors: []）、零管道（pipes: []）、零自动门（doors: []）
 *             - 16 处精确开放式直通通道（含 fun↔armory 45° 斜通口）
 *             - 西南气闸舱内置 DECK 01↔02 重型垂直升降梯平台
 *          2. 68 顶点实测外船壳裁剪轮廓 OUTER_HULL_POLY + 2.5D 立体纵深与视差前景；
 *          3. 非矩形设备全面采用多边形 poly 碰撞（圆形/弧形/斜向零空气墙），
 *             完整复用 SKMapData.COVER_META 四档掩体与 modeAnchors；
 *          4. V4.2 起声明 excludedModes: ['trio','classic']（仅开放硬核战术/生化娱乐），
 *             并移除任务点系统（points 为空）。
 * 依赖：   无硬依赖；优先复用 Map 1 的 COVER_META，否则内置同源四档元数据。
 * 对外：   挂载至 window._SKMapDefs，并在 window.SKMaps 就绪时立即注册。
 * ============================================================= */
(function (global) {
  'use strict';

  var W = 104;
  var H = 78;
  var CW = 4.2;
  var CX = 51.9;
  var CY = 38.9;

  function r2(v) { return Math.round(v * 100) / 100; }

  function meta(tier, blocksMove, blocksSight, blocksBullet, hitRMul, material) {
    return Object.freeze({
      tier: tier,
      blocksMove: !!blocksMove,
      blocksSight: !!blocksSight,
      blocksBullet: !!blocksBullet,
      hitRMul: hitRMul,
      material: material || 'steel'
    });
  }

  /* 多边形掩体构造器：自动生成外接矩形 x/y/w/h 兼顾旧逻辑，同时保留精确 poly 供 SKGeo/AI/渲染使用 */
  function polyCover(room, kind, label, tier, poly, extra) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    var pts = [];
    for (var i = 0; i < poly.length; i++) {
      var px = r2(poly[i][0]), py = r2(poly[i][1]);
      pts.push([px, py]);
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    var obj = {
      room: room,
      x: r2(x0), y: r2(y0),
      w: r2(x1 - x0), h: r2(y1 - y0),
      kind: kind, label: label, tier: tier,
      poly: pts
    };
    if (extra) {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) obj[k] = extra[k];
    }
    return obj;
  }

  function circleCover(room, kind, label, tier, cx, cy, rx, ry, sides, extra) {
    var n = sides || 10;
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (Math.PI * 2 * i) / n;
      pts.push([r2(cx + Math.cos(a) * rx), r2(cy + Math.sin(a) * (ry || rx))]);
    }
    return polyCover(room, kind, label, tier, pts, extra);
  }

  function rotRectCover(room, kind, label, tier, cx, cy, w, h, deg, extra) {
    var rad = deg * Math.PI / 180;
    var cs = Math.cos(rad), sn = Math.sin(rad);
    var hw = w * 0.5, hh = h * 0.5;
    var corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    var pts = [];
    for (var i = 0; i < 4; i++) {
      var lx = corners[i][0], ly = corners[i][1];
      pts.push([r2(cx + lx * cs - ly * sn), r2(cy + lx * sn + ly * cs)]);
    }
    return polyCover(room, kind, label, tier, pts, extra);
  }

  var map1Def = null;
  if (Array.isArray(global._SKMapDefs)) {
    for (var mi = 0; mi < global._SKMapDefs.length; mi++) {
      if (global._SKMapDefs[mi] && global._SKMapDefs[mi].id === 'map1') {
        map1Def = global._SKMapDefs[mi];
        break;
      }
    }
  }

  var baseCoverMeta = (map1Def && map1Def.COVER_META) || {
    corridor_wall:          meta('high',  true,  true,  true,  0,    'armor'),
    bridge_column:          meta('high',  true,  true,  true,  0,    'steel'),
    bridge_table:           meta('low',   true,  false, false, 0.65, 'wood'),
    bridge_chair:           meta('knee',  true,  false, false, 0.85, 'wood'),
    bridge_navconsole:      meta('low',   true,  false, false, 0.65, 'glass'),
    bridge_holoscreen:      meta('glass', true,  false, true,  0,    'glass'),
    power_switchgear:       meta('high',  true,  true,  true,  0,    'steel'),
    power_transformer:      meta('high',  true,  true,  true,  0,    'steel'),
    power_breakerbank:      meta('high',  true,  true,  true,  0,    'steel'),
    power_gauge:            meta('low',   true,  false, false, 0.65, 'glass'),
    cam_screenwall:         meta('glass', true,  false, true,  0,    'glass'),
    cam_servercab:          meta('high',  true,  true,  true,  0,    'glass'),
    cam_opsdesk:            meta('low',   true,  false, false, 0.65, 'glass'),
    cam_codecrack:          meta('low',   true,  false, false, 0.65, 'glass'),
    med_surgery:            meta('low',   true,  false, false, 0.65, 'steel'),
    med_bed:                meta('low',   true,  false, false, 0.65, 'steel'),
    med_medcab:             meta('high',  true,  true,  true,  0,    'glass'),
    med_sterilizer:         meta('high',  true,  true,  true,  0,    'steel'),
    transit_servicecounter: meta('low',   true,  false, false, 0.65, 'steel'),
    transit_diningtable:    meta('low',   true,  false, false, 0.65, 'wood'),
    transit_drinkbar:       meta('low',   true,  false, false, 0.65, 'glass'),
    transit_platecart:      meta('knee',  true,  false, false, 0.85, 'steel'),
    warehouse_rack_west:    meta('high',  true,  true,  true,  0,    'armor'),
    warehouse_rack_east:    meta('high',  true,  true,  true,  0,    'armor'),
    warehouse_terminal:     meta('low',   true,  false, false, 0.65, 'glass'),
    warehouse_pallet:       meta('low',   true,  false, false, 0.65, 'wood'),
    armory_gunrack:         meta('high',  true,  true,  true,  0,    'armor'),
    armory_workbench:       meta('low',   true,  false, false, 0.65, 'armor'),
    armory_ammocrate:       meta('low',   true,  false, false, 0.65, 'wood'),
    armory_issuedesk:       meta('low',   true,  false, false, 0.65, 'wood'),
    engine_reactor:         meta('high',  true,  true,  true,  0,    'armor'),
    engine_cylinder:        meta('high',  true,  true,  true,  0,    'steel'),
    engine_toolbench:       meta('low',   true,  false, false, 0.65, 'steel'),
    engine_fusepanel:       meta('low',   true,  false, false, 0.65, 'steel'),
    airlock_hatch:          meta('high',  true,  true,  true,  0,    'armor'),
    airlock_manifold:       meta('high',  true,  true,  true,  0,    'armor'),
    airlock_tank:           meta('high',  true,  true,  true,  0,    'steel'),
    airlock_console:        meta('low',   true,  false, false, 0.65, 'glass'),
    airlock_vent:           meta('knee',  false, false, false, 0.85, 'steel'),
    ecosys_tree:            meta('knee',  true,  false, false, 0.85, 'wood'),
    ecosys_tank:            meta('glass', true,  false, true,  0,    'glass'),
    ecosys_growrack:        meta('high',  true,  true,  true,  0,    'wood'),
    ecosys_oxygen:          meta('high',  true,  true,  true,  0,    'steel'),
    fun_gametable:          meta('low',   true,  false, false, 0.65, 'wood'),
    fun_arcade:             meta('high',  true,  true,  true,  0,    'glass'),
    fun_jukebox:            meta('high',  true,  true,  true,  0,    'glass'),
    fun_stool:              meta('knee',  true,  false, false, 0.85, 'wood')
  };
  var COVER_META = Object.freeze(Object.assign({}, baseCoverMeta, {
    ecosys_shrub:      meta('low', true, false, false, 0.65, 'wood'),
    ecosys_irrigation: meta('low', true, false, false, 0.65, 'steel')
  }));

  /* 11 舱室多边形（精确贴合新 4.7K 底图内墙线，零走廊直连，16 处精确开放通口） */
  var rooms = [
    /* ---- 北排（y ≤ 27.0，3 间 · Batch 1 精确对齐底图） ---- */
    {
      id: 'ecosys',
      name: '生态舱',
      cls: '大',
      light: 'bright',
      cut: 5,
      tags: ['ecosys'],
      rect: [9.8, 7.6, 25.2, 19.4],
      doors: [['r', 18.1, 4.6], ['b', 20.8, 4.8]],
      poly: [
        [24.0, 7.6], [35.0, 7.6], [35.0, 27.0], [9.8, 27.0],
        [9.8, 20.6], [11.0, 16.0], [13.2, 12.2], [16.6, 9.4], [20.6, 7.9]
      ],
      area: 425,
      label: [22.6, 18.2]
    },
    {
      id: 'warehouse',
      name: '仓库',
      cls: '超大',
      light: 'bright',
      cut: 0,
      tags: ['cargo', 'warehouse'],
      rect: [35.0, 7.8, 33.8, 19.2],
      doors: [['l', 18.1, 4.6], ['b', 51.9, 4.6], ['r', 18.1, 4.6]],
      poly: [[35.0, 7.8], [65.2, 7.8], [68.8, 11.4], [68.8, 27.0], [35.0, 27.0]],
      area: 642,
      label: [51.4, 17.6]
    },
    {
      id: 'cam',
      name: '监控室',
      cls: '中',
      light: 'bright',
      cut: 4,
      tags: ['comms', 'cam'],
      rect: [68.8, 10.6, 19.4, 16.4],
      doors: [['l', 18.1, 4.6], ['b', 74.1, 4.2]],
      poly: [[68.8, 10.6], [80.0, 10.6], [88.2, 18.8], [88.2, 27.0], [68.8, 27.0]],
      area: 284,
      label: [75.8, 22.8]
    },

    /* ---- 中排（27.0 ≤ y ≤ 51.0，5 间 · Batch 2 精确对齐底图） ---- */
    {
      id: 'engine',
      name: '引擎室',
      cls: '大',
      light: 'bright',
      cut: 2,
      tags: ['engine'],
      rect: [6.2, 27.0, 20.6, 23.8],
      doors: [['t', 20.8, 4.8], ['r', 38.8, 4.6], ['b', 20.6, 4.8]],
      poly: [[9.4, 27.0], [26.8, 27.0], [26.8, 50.8], [9.4, 50.8], [6.2, 47.8], [6.2, 29.8]],
      area: 484,
      label: [20.6, 38.8]
    },
    {
      id: 'power',
      name: '配电室',
      cls: '中',
      light: 'bright',
      cut: 0,
      tags: ['reactor', 'power'],
      rect: [26.8, 27.0, 13.6, 24.0],
      doors: [['l', 38.8, 4.6], ['r', 38.8, 4.6], ['b', 36.2, 4.2]],
      poly: [[26.8, 27.0], [40.4, 27.0], [40.4, 51.0], [26.8, 51.0]],
      area: 326,
      label: [33.6, 38.8]
    },
    {
      id: 'bridge',
      name: '中央主控大厅',
      cls: '超大',
      light: 'bright',
      cut: 6.8,
      tags: ['hub', 'bridge', 'core'],
      rect: [40.4, 27.0, 23.0, 24.0],
      doors: [['t', 51.9, 4.6], ['l', 38.8, 4.6], ['r', 38.8, 4.6], ['b', 51.9, 4.6]],
      poly: [
        [47.2, 27.0], [56.6, 27.0], [63.4, 33.8], [63.4, 44.2],
        [56.6, 51.0], [47.2, 51.0], [40.4, 44.2], [40.4, 33.8]
      ],
      area: 460,
      label: [51.9, 38.9]
    },
    {
      id: 'transit',
      name: '食堂',
      cls: '大',
      light: 'bright',
      cut: 0,
      tags: ['corridor', 'transit'],
      rect: [63.4, 27.0, 18.2, 24.0],
      doors: [['t', 74.1, 4.4], ['l', 38.8, 4.6], ['r', 38.8, 4.6], ['b', 72.8, 4.4]],
      poly: [[63.4, 27.0], [81.6, 27.0], [81.6, 51.0], [63.4, 51.0]],
      area: 437,
      label: [72.6, 38.8]
    },
    {
      id: 'fun',
      name: '娱乐室',
      cls: '大',
      light: 'bright',
      cut: 3.4,
      tags: ['quarters', 'fun'],
      rect: [81.6, 27.0, 16.2, 27.4],
      doors: [['l', 38.8, 4.6]],
      poly: [
        [81.6, 27.0], [94.6, 27.0], [97.8, 30.2], [97.8, 48.6],
        [95.0, 51.4], [90.8, 51.4], [87.8, 54.4], [83.0, 49.6], [81.6, 51.0]
      ],
      area: 395,
      label: [89.6, 39.6]
    },

    /* ---- 南排（y ≥ 50.8/51.0，3 间 · Batch 3 精确对齐底图） ---- */
    {
      id: 'airlock',
      name: '重型升降梯与气闸舱',
      cls: '大',
      light: 'bright',
      cut: 3,
      tags: ['dock', 'airlock'],
      rect: [9.8, 50.8, 22.5, 20.6],
      doors: [['t', 20.6, 4.8], ['r', 60.2, 4.4]],
      poly: [
        [9.8, 50.8], [32.3, 50.8], [32.3, 69.5], [30.4, 71.4],
        [13.8, 71.4], [9.8, 67.4]
      ],
      area: 448,
      label: [20.7, 60.9]
    },
    {
      id: 'med',
      name: '医疗间',
      cls: '大',
      light: 'bright',
      cut: 0,
      tags: ['medbay', 'med'],
      rect: [32.3, 51.0, 21.0, 19.0],
      doors: [['l', 60.2, 4.4], ['t', 36.2, 4.2], ['t', 51.9, 4.6], ['r', 60.2, 4.4]],
      poly: [[32.3, 51.0], [53.3, 51.0], [53.3, 70.0], [32.3, 70.0]],
      area: 399,
      label: [42.8, 60.4]
    },
    {
      id: 'armory',
      name: '军械库',
      cls: '超大',
      light: 'bright',
      cut: 5,
      tags: ['armory'],
      rect: [53.3, 49.6, 34.9, 20.4],
      doors: [['l', 60.2, 4.4], ['t', 72.8, 4.4]],
      poly: [
        [53.3, 51.0], [81.6, 51.0], [83.0, 49.6], [88.2, 54.8],
        [88.2, 60.0], [79.8, 67.6], [65.8, 67.6], [63.2, 70.0], [53.3, 70.0]
      ],
      area: 572,
      label: [71.4, 62.8]
    }
  ];

  /* 彻底去走廊 */
  var corridors = [];

  /* 16 处精确开放式直通通道（仅用于墙体豁口裁剪与门柱 AO，不生成任何自动门） */
  var sharedDoors = [
    { id: 'eco_wh',  a: 'ecosys',    b: 'warehouse', x: 35.0, y: 18.1, horiz: false, w: 4.6 },
    { id: 'wh_cam',  a: 'warehouse', b: 'cam',       x: 68.8, y: 18.1, horiz: false, w: 4.6 },
    { id: 'eco_eng', a: 'ecosys',    b: 'engine',    x: 20.8, y: 27.0, horiz: true,  w: 4.8 },
    { id: 'wh_br',   a: 'warehouse', b: 'bridge',    x: 51.9, y: 27.0, horiz: true,  w: 4.6 },
    { id: 'cam_tr',  a: 'cam',       b: 'transit',   x: 74.1, y: 27.0, horiz: true,  w: 4.4 },
    { id: 'eng_pwr', a: 'engine',    b: 'power',     x: 26.8, y: 38.8, horiz: false, w: 4.6 },
    { id: 'pwr_br',  a: 'power',     b: 'bridge',    x: 40.4, y: 38.8, horiz: false, w: 4.6 },
    { id: 'br_tr',   a: 'bridge',    b: 'transit',   x: 63.4, y: 38.8, horiz: false, w: 4.6 },
    { id: 'tr_fun',  a: 'transit',   b: 'fun',       x: 81.6, y: 38.8, horiz: false, w: 4.6 },
    { id: 'eng_air', a: 'engine',    b: 'airlock',   x: 20.6, y: 50.8, horiz: true,  w: 4.8 },
    { id: 'pwr_med', a: 'power',     b: 'med',       x: 36.2, y: 51.0, horiz: true,  w: 4.2 },
    { id: 'br_med',  a: 'bridge',    b: 'med',       x: 51.9, y: 51.0, horiz: true,  w: 4.6 },
    { id: 'tr_arm',  a: 'transit',   b: 'armory',    x: 72.8, y: 51.0, horiz: true,  w: 4.4 },
    { id: 'fun_arm', a: 'fun',       b: 'armory',    x: 85.4, y: 52.0, horiz: true,  w: 4.4, angle: Math.PI / 4 },
    { id: 'air_med', a: 'airlock',   b: 'med',       x: 32.3, y: 60.2, horiz: false, w: 4.4 },
    { id: 'med_arm', a: 'med',       b: 'armory',    x: 53.3, y: 60.2, horiz: false, w: 4.4 }
  ];

  /* 全面取消 Map 2 自动门，保留全部 16 处为敞开直通通道 */
  var doors = [];

  /* 由 11 舱室多边形自动生成引擎标准线段格式 walls / slantedWalls（去重合并无重影） */
  var walls = [];
  var slantedWalls = [];
  (function buildWalls() {
    var r3 = function (v) { return Math.round(v * 1000) / 1000; };
    /* 厚墙时代门洞两侧墙端回缩量：墙半厚 0.85 + AGENT_R 0.30 + WALL_MARGIN 0.06 后，
       每处门洞净通宽需保持 >= 2.2 米，故墙段端点沿墙向远离门洞方向回缩 0.60 米。 */
    var DOOR_WALL_RETRACT = 0.60;
    var hLines = {};
    var vLines = {};
    var slantedSeen = {};

    function addLineSeg(bucket, coord, s0, s1) {
      var lo = Math.min(s0, s1), hi = Math.max(s0, s1);
      if (hi - lo < 0.05) return;
      var k = String(r3(coord));
      if (!bucket[k]) bucket[k] = { c: r3(coord), segs: [] };
      bucket[k].segs.push([r3(lo), r3(hi)]);
    }

    function splitByGaps(start, end, gaps, emit) {
      var lo = Math.min(start, end), hi = Math.max(start, end);
      var gs = gaps.slice().sort(function (u, v) { return u[0] - v[0]; });
      var cur = lo;
      for (var i = 0; i < gs.length; i++) {
        var g0 = Math.max(lo, gs[i][0]), g1 = Math.min(hi, gs[i][1]);
        if (g1 <= g0) continue;
        if (g0 > cur + 0.02) emit(cur, g0);
        cur = Math.max(cur, g1);
      }
      if (hi > cur + 0.02) emit(cur, hi);
    }

    function mergeIntervals(segs) {
      if (!segs.length) return [];
      var sorted = segs.slice().sort(function (u, v) { return u[0] - v[0]; });
      var out = [sorted[0].slice()];
      for (var i = 1; i < sorted.length; i++) {
        var last = out[out.length - 1];
        if (sorted[i][0] <= last[1] + 0.02) {
          if (sorted[i][1] > last[1]) last[1] = sorted[i][1];
        } else {
          out.push(sorted[i].slice());
        }
      }
      return out;
    }

    for (var ri = 0; ri < rooms.length; ri++) {
      var r = rooms[ri];
      var poly = r.poly;
      for (var ei = 0; ei < poly.length; ei++) {
        var p1 = poly[ei], p2 = poly[(ei + 1) % poly.length];
        var ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1];
        if (Math.abs(ay - by) < 1e-4) {
          var gapsH = [];
          for (var di = 0; di < sharedDoors.length; di++) {
            var sdH = sharedDoors[di];
            if (!sdH.horiz || typeof sdH.angle === 'number') continue;
            if (Math.abs(ay - sdH.y) < 0.05) {
              var hw = (sdH.w || 4.0) * 0.5 + DOOR_WALL_RETRACT + (sdH.id === 'br_med' ? 0.45 : 0);
              gapsH.push([sdH.x - hw, sdH.x + hw]);
            }
          }
          splitByGaps(ax, bx, gapsH, function (s0, s1) { addLineSeg(hLines, ay, s0, s1); });
        } else if (Math.abs(ax - bx) < 1e-4) {
          var gapsV = [];
          for (var dj = 0; dj < sharedDoors.length; dj++) {
            var sdV = sharedDoors[dj];
            if (sdV.horiz || typeof sdV.angle === 'number') continue;
            if (Math.abs(ax - sdV.x) < 0.05) {
              var hvw = (sdV.w || 4.0) * 0.5 + DOOR_WALL_RETRACT + (sdV.id === 'br_med' ? 0.45 : 0);
              gapsV.push([sdV.y - hvw, sdV.y + hvw]);
            }
          }
          splitByGaps(ay, by, gapsV, function (s0, s1) { addLineSeg(vLines, ax, s0, s1); });
        } else {
          var k1 = r3(ax) + ',' + r3(ay) + '|' + r3(bx) + ',' + r3(by);
          var k2 = r3(bx) + ',' + r3(by) + '|' + r3(ax) + ',' + r3(ay);
          if (!slantedSeen[k1] && !slantedSeen[k2]) {
            slantedSeen[k1] = true;
            var segLen = Math.hypot(bx - ax, by - ay);
            var ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
            var gapsS = [];
            for (var sdi = 0; sdi < sharedDoors.length; sdi++) {
              var sd = sharedDoors[sdi];
              if (typeof sd.angle !== 'number' || !isFinite(sd.angle)) continue;
              var perp = Math.abs((sd.x - ax) * (-uy) + (sd.y - ay) * ux);
              var cross = Math.abs(Math.cos(sd.angle) * uy - Math.sin(sd.angle) * ux);
              if (perp < 0.12 && cross < 0.12) {
                var proj = (sd.x - ax) * ux + (sd.y - ay) * uy;
                var shw = (sd.w || 4.0) * 0.5 + DOOR_WALL_RETRACT;
                gapsS.push([proj - shw, proj + shw]);
              }
            }
            if (gapsS.length) {
              splitByGaps(0, segLen, gapsS, function (s0, s1) {
                slantedWalls.push([
                  [r3(ax + ux * s0), r3(ay + uy * s0)],
                  [r3(ax + ux * s1), r3(ay + uy * s1)]
                ]);
              });
            } else {
              slantedWalls.push([[r3(ax), r3(ay)], [r3(bx), r3(by)]]);
            }
          }
        }
      }
    }

    var hKeys = Object.keys(hLines);
    for (var hi = 0; hi < hKeys.length; hi++) {
      var hEnt = hLines[hKeys[hi]];
      var hMerged = mergeIntervals(hEnt.segs);
      for (var hj = 0; hj < hMerged.length; hj++) {
        walls.push([[hMerged[hj][0], hEnt.c], [hMerged[hj][1], hEnt.c]]);
      }
    }
    var vKeys = Object.keys(vLines);
    for (var vi = 0; vi < vKeys.length; vi++) {
      var vEnt = vLines[vKeys[vi]];
      var vMerged = mergeIntervals(vEnt.segs);
      for (var vj = 0; vj < vMerged.length; vj++) {
        walls.push([[vEnt.c, vMerged[vj][0]], [vEnt.c, vMerged[vj][1]]]);
      }
    }
  })();

  /* 由 rooms 多边形自动区分外船壳墙 outerWalls 与内部舱室隔墙 internalWalls：
     把所有房间顶点投影到当前墙段作切分点，逐小段在两法线侧各采样 0.28 米；
     两侧分别落在两个不同舱室内 → 内部共享隔墙；任一侧不在舱内（船外/中空）→ 外船壳墙。 */
  var outerWalls = [], internalWalls = [];
  (function classifyWalls() {
    function _ptInPoly(x, y, poly) {
      var inside = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
      return inside;
    }
    function _roomAtPt(x, y) {
      for (var i = 0; i < rooms.length; i++) {
        if (rooms[i].poly && _ptInPoly(x, y, rooms[i].poly)) return rooms[i];
      }
      return null;
    }
    function _isInternal(x, y, nx, ny, eps) {
      var rA = _roomAtPt(x + nx * eps, y + ny * eps);
      var rB = _roomAtPt(x - nx * eps, y - ny * eps);
      return !!(rA && rB && rA.id !== rB.id);
    }
    function _classify(seg) {
      var ax = seg[0][0], ay = seg[0][1], bx = seg[1][0], by = seg[1][1];
      var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      if (len < 1e-4) { outerWalls.push(seg); return; }
      var ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      var ts = [0, 1];
      /* 收集所有房间顶点在该墙段上的投影切分点（仅保留落在线段内的） */
      for (var ri = 0; ri < rooms.length; ri++) {
        var poly = rooms[ri].poly || [];
        for (var pi = 0; pi < poly.length; pi++) {
          var vx = poly[pi][0] - ax, vy = poly[pi][1] - ay;
          var perp = Math.abs(vx * nx + vy * ny);
          if (perp > 0.03) continue;
          var t = (vx * ux + vy * uy) / len;
          if (t > 0.001 && t < 0.999) ts.push(t);
        }
      }
      ts.sort(function (p1, p2) { return p1 - p2; });
      var runs = [], curType = null, curStart = 0;
      for (var i = 0; i < ts.length - 1; i++) {
        if (ts[i + 1] - ts[i] < 1e-4) continue;
        var tm = (ts[i] + ts[i + 1]) * 0.5;
        var type = _isInternal(ax + dx * tm, ay + dy * tm, nx, ny, 0.28) ? 1 : 0;
        if (curType === null) { curType = type; curStart = ts[i]; }
        else if (type !== curType) {
          runs.push([curStart, ts[i], curType]);
          curType = type; curStart = ts[i];
        }
      }
      if (curType !== null) runs.push([curStart, 1, curType]);
      for (var r = 0; r < runs.length; r++) {
        var t0 = runs[r][0], t1 = runs[r][1];
        if (t1 - t0 < 1e-4) continue;
        var outSeg = [
          [Math.round((ax + dx * t0) * 1000) / 1000, Math.round((ay + dy * t0) * 1000) / 1000],
          [Math.round((ax + dx * t1) * 1000) / 1000, Math.round((ay + dy * t1) * 1000) / 1000]
        ];
        if (runs[r][2] === 1) internalWalls.push(outSeg); else outerWalls.push(outSeg);
      }
    }
    for (var i = 0; i < walls.length; i++) _classify(walls[i]);
    for (var j = 0; j < slantedWalls.length; j++) _classify(slantedWalls[j]);
  })();

  /* V4.2 收尾：补齐底图灰色凸出墙垛与贴墙物件背面封缝（使用 { poly } 实体墙块加入 walls；
     Map 1 无墙块，行为不变。坐标均落在既有视觉灰墙/贴墙物件背侧，不侵入可通行主通道）。 */
  (function appendWallBlocks() {
    var blocks = [
      /* 中央大厅四角：4 组蓝色弧形控制台背面与斜墙/直墙之间的 L 形封缝墙带 */
      [[40.4, 33.8], [47.2, 27.0], [48.9, 27.0], [48.9, 29.0], [41.6, 29.0], [41.6, 36.0], [40.4, 36.0]],
      [[54.9, 27.0], [56.6, 27.0], [63.4, 33.8], [63.4, 36.0], [62.2, 36.0], [62.2, 29.0], [54.9, 29.0]],
      [[40.4, 44.2], [41.6, 44.2], [41.6, 49.4], [48.9, 49.4], [48.9, 51.0], [47.2, 51.0]],
      [[54.9, 49.4], [62.2, 49.4], [62.2, 44.2], [63.4, 44.2], [56.6, 51.0], [54.9, 51.0]],
      /* 食堂西侧 L 型卡座背面：紧贴西侧厚墙的两段封缝墙块（避开 br_tr 门洞 y=35.9..41.7） */
      [[63.4, 27.0], [64.95, 27.0], [64.95, 36.05], [63.4, 36.05]],
      [[63.4, 41.55], [64.95, 41.55], [64.95, 51.0], [63.4, 51.0]],
      /* 军械库左上角：紧邻医疗间/中央大厅交界的 L 形灰色凸出墙垛 */
      [[53.4, 51.0], [55.6, 51.0], [55.6, 52.1], [54.5, 52.1], [54.5, 53.2], [53.4, 53.2]]
    ];
    for (var bi = 0; bi < blocks.length; bi++) walls.push({ poly: blocks[bi] });
  })();

  /* 高精度多边形实体建模（圆形用 10–12 边形，斜向/弧形用精确 poly，杜绝纯方块空气墙） */
  var map2Meta = { highUpgraded: 0 };
  var cover = [
    /* 1. ecosys（生态舱 · Batch 1 全物体精确对齐，四档掩体 high/glass/low/knee） */
    polyCover('ecosys', 'ecosys_shrub', '西北弧形花槽', 'low',
      [[16.0, 11.2], [18.6, 9.4], [21.4, 8.2], [23.3, 8.1], [23.3, 10.2], [21.0, 10.6], [18.8, 11.8], [17.6, 12.7]]),
    polyCover('ecosys', 'ecosys_shrub', '西侧弧形花槽', 'low',
      [[12.0, 20.6], [12.2, 17.6], [13.4, 14.4], [15.1, 12.1], [16.6, 13.5], [15.3, 15.6], [14.5, 18.0], [14.4, 20.6]]),
    { room: 'ecosys', x: 24.6, y: 7.8, w: 5.8, h: 2.7, kind: 'ecosys_shrub', label: '北侧矩形种植槽', tier: 'low' },
    polyCover('ecosys', 'ecosys_tank', '东北双联生物培养罐', 'glass',
      [[31.8, 7.8], [33.8, 7.8], [33.8, 15.0], [32.3, 15.0], [32.3, 13.0], [31.8, 12.6]]),
    polyCover('ecosys', 'ecosys_shrub', '中段弧形灌木带', 'low',
      [[17.0, 20.6], [17.2, 17.8], [18.6, 15.2], [20.8, 13.6], [23.8, 12.9], [30.5, 12.9], [30.5, 15.7], [24.2, 15.7], [21.8, 16.4], [20.4, 18.2], [20.1, 20.6]]),
    polyCover('ecosys', 'ecosys_shrub', '西南角灌木花槽', 'low',
      [[10.2, 22.8], [12.0, 21.6], [14.2, 22.2], [14.4, 23.4], [17.4, 23.4], [17.4, 26.2], [10.2, 26.2]]),
    polyCover('ecosys', 'ecosys_irrigation', '南侧水培槽与管架', 'low',
      [[23.9, 21.0], [25.3, 20.6], [33.8, 20.6], [33.8, 22.5], [25.2, 22.5], [25.2, 26.2], [23.9, 26.2]]),
    { room: 'ecosys', x: 25.6, y: 23.8, w: 8.2, h: 2.4, kind: 'ecosys_tank', label: '南侧三联绿液培养罐', tier: 'glass' },

    /* 2. warehouse（仓库 · Batch 1 全物体精确对齐：四排高货架 + 全部散箱/设备柜） */
    { room: 'warehouse', x: 36.5, y: 8.5,  w: 3.7, h: 2.5, kind: 'warehouse_pallet',    label: '西北上层货箱组', tier: 'low' },
    { room: 'warehouse', x: 36.5, y: 11.0, w: 1.9, h: 3.9, kind: 'warehouse_pallet',    label: '西壁北段货箱组', tier: 'low' },
    { room: 'warehouse', x: 40.9, y: 8.6,  w: 1.5, h: 1.7, kind: 'warehouse_pallet',    label: '北壁孤立木箱', tier: 'low' },
    { room: 'warehouse', x: 55.4, y: 8.8,  w: 1.5, h: 1.6, kind: 'warehouse_pallet',    label: '北壁东木箱①', tier: 'low' },
    { room: 'warehouse', x: 57.0, y: 8.5,  w: 1.2, h: 1.9, kind: 'warehouse_pallet',    label: '北壁东木箱②', tier: 'low' },
    { room: 'warehouse', x: 58.5, y: 8.4,  w: 4.1, h: 2.0, kind: 'warehouse_pallet',    label: '北壁东双联货箱', tier: 'low' },
    rotRectCover('warehouse', 'warehouse_pallet', '东北斜向双货箱', 'low', 65.0, 10.3, 4.0, 2.0, 45),
    { room: 'warehouse', x: 65.4, y: 12.8, w: 1.8, h: 2.0, kind: 'warehouse_pallet',    label: '东壁中段独立木箱', tier: 'low' },
    { room: 'warehouse', x: 41.5, y: 13.2, w: 9.9, h: 2.9, kind: 'warehouse_rack_west', label: '西区北重型货架', tier: 'high' },
    { room: 'warehouse', x: 52.2, y: 13.2, w: 10.0, h: 2.9, kind: 'warehouse_rack_east', label: '东区北重型货架', tier: 'high' },
    { room: 'warehouse', x: 41.5, y: 19.2, w: 9.9, h: 2.9, kind: 'warehouse_rack_west', label: '西区南重型货架', tier: 'high' },
    { room: 'warehouse', x: 52.2, y: 19.2, w: 10.0, h: 2.9, kind: 'warehouse_rack_east', label: '东区南重型货架', tier: 'high' },
    rotRectCover('warehouse', 'warehouse_pallet', '西南偏角木箱', 'low', 37.3, 22.6, 1.7, 1.7, -10),
    { room: 'warehouse', x: 36.5, y: 23.7, w: 1.9, h: 2.3, kind: 'warehouse_pallet',    label: '西南角大货箱', tier: 'low' },
    { room: 'warehouse', x: 38.5, y: 24.8, w: 1.9, h: 1.3, kind: 'warehouse_pallet',    label: '南壁西矮货箱', tier: 'low' },
    { room: 'warehouse', x: 40.7, y: 24.4, w: 1.9, h: 1.7, kind: 'warehouse_pallet',    label: '南壁西货箱', tier: 'low' },
    { room: 'warehouse', x: 56.5, y: 24.4, w: 2.2, h: 1.7, kind: 'warehouse_pallet',    label: '南壁东木货箱', tier: 'low' },
    { room: 'warehouse', x: 58.9, y: 24.6, w: 2.5, h: 1.5, kind: 'warehouse_terminal',  label: '南壁出库终端柜', tier: 'low' },
    rotRectCover('warehouse', 'warehouse_pallet', '东南偏角木箱', 'low', 66.3, 22.8, 1.8, 1.7, 8),
    { room: 'warehouse', x: 63.2, y: 24.2, w: 1.9, h: 1.8, kind: 'warehouse_pallet',    label: '东南内侧货箱', tier: 'low' },
    { room: 'warehouse', x: 65.3, y: 23.9, w: 1.9, h: 2.1, kind: 'warehouse_pallet',    label: '东南角货箱', tier: 'low' },

    /* 3. cam（监控室 · Batch 1 全物体精确对齐：机柜 + 弧形玻璃大屏 + 主控台 + 4 转椅 + 南西立柜） */
    polyCover('cam', 'cam_servercab', '西北斜置立柜', 'high',
      [[70.0, 12.2], [70.8, 10.8], [71.8, 10.8], [71.8, 13.8], [70.8, 15.4], [70.0, 15.2]]),
    { room: 'cam', x: 71.8, y: 10.8, w: 5.9, h: 2.7, kind: 'cam_servercab', label: '北壁五联阵列机柜', tier: 'high' },
    polyCover('cam', 'cam_screenwall', '东北弧形监控大屏', 'glass',
      [[79.0, 11.8], [82.0, 13.3], [84.6, 15.6], [86.5, 19.0], [84.2, 20.6], [82.4, 17.6], [80.0, 15.5], [77.8, 14.3]]),
    rotRectCover('cam', 'bridge_chair', '监控转椅①', 'knee', 78.8, 15.8, 1.4, 1.3, 28),
    rotRectCover('cam', 'bridge_chair', '监控转椅②', 'knee', 80.8, 17.4, 1.4, 1.3, 42),
    rotRectCover('cam', 'bridge_chair', '监控转椅③', 'knee', 82.6, 19.4, 1.4, 1.3, 55),
    polyCover('cam', 'cam_opsdesk', '中央斜置主控操作台', 'low',
      [[75.6, 16.6], [78.4, 19.0], [80.0, 21.1], [77.8, 23.2], [75.8, 20.8], [73.5, 18.8]]),
    rotRectCover('cam', 'bridge_chair', '主控转椅', 'knee', 75.2, 21.4, 1.4, 1.3, 42),
    { room: 'cam', x: 70.0, y: 21.2, w: 1.7, h: 5.0, kind: 'cam_servercab', label: '西南壁双联立柜', tier: 'high' },
    { room: 'cam', x: 78.1, y: 24.4, w: 4.6, h: 1.8, kind: 'cam_codecrack', label: '南壁双联译码台', tier: 'low' },
    { room: 'cam', x: 85.3, y: 21.0, w: 2.4, h: 5.2, kind: 'cam_servercab', label: '东壁双联数据机柜', tier: 'high' },

    /* 4. engine（引擎室 · Batch 2 精细对齐：16 边主反应堆 + 4 辐射管 + 接口仓 + 曲形冷却弯管 + 贴墙辅冷管 + 东壁双电容缸） */
    circleCover('engine', 'engine_reactor', '主聚变反应堆核心', 'high', 11.7, 39.0, 4.9, 4.9, 16),
    { room: 'engine', x: 16.0, y: 37.7, w: 3.2, h: 2.6, kind: 'engine_reactor', label: '反应堆东侧接口仓', tier: 'high' },
    rotRectCover('engine', 'engine_cylinder', '反应堆东北散热管', 'high', 15.8, 35.3, 4.1, 1.5, -45),
    rotRectCover('engine', 'engine_cylinder', '反应堆东南散热管', 'high', 15.8, 42.9, 4.1, 1.5, 45),
    rotRectCover('engine', 'engine_cylinder', '反应堆西北散热管', 'high', 8.0,  35.1, 3.0, 1.5, 42),
    rotRectCover('engine', 'engine_cylinder', '反应堆西南散热管', 'high', 8.0,  43.0, 3.0, 1.5, -42),
    polyCover('engine', 'engine_cylinder', '北侧冷却弯管', 'high',
      [[10.4, 34.4], [10.4, 31.8], [11.3, 30.2], [12.9, 29.7], [16.5, 29.7], [16.5, 32.8], [12.8, 32.8], [12.8, 34.4]]),
    polyCover('engine', 'engine_cylinder', '南侧冷却弯管', 'high',
      [[10.4, 43.7], [12.8, 43.7], [12.8, 45.2], [16.5, 45.2], [16.5, 48.3], [12.8, 48.3], [11.2, 47.6], [10.4, 46.2]]),
    polyCover('engine', 'engine_fusepanel', '西北辅冷管组', 'low',
      [[8.2, 34.2], [8.2, 31.0], [9.5, 29.4], [10.4, 29.4], [10.4, 30.9], [9.4, 31.7], [9.4, 34.2]]),
    polyCover('engine', 'engine_fusepanel', '西南辅冷管组', 'low',
      [[8.2, 43.9], [9.4, 43.9], [9.4, 46.6], [10.4, 47.4], [10.4, 49.0], [9.4, 49.0], [8.2, 47.4]]),
    { room: 'engine', x: 23.5, y: 29.0, w: 2.3, h: 7.1, kind: 'engine_cylinder', label: '东北电容缸组', tier: 'high' },
    { room: 'engine', x: 23.5, y: 42.0, w: 2.3, h: 7.1, kind: 'engine_cylinder', label: '东南电容缸组', tier: 'high' },

    /* 5. power（配电室 · Batch 2 精细对齐：北双高压柜 + 东西壁全配电箱/仪表柜） */
    { room: 'power', x: 29.8, y: 29.0, w: 3.4, h: 3.2, kind: 'power_switchgear',  label: '北壁高压主配电柜', tier: 'high' },
    { room: 'power', x: 34.3, y: 29.1, w: 3.0, h: 2.4, kind: 'power_transformer', label: '北壁稳压配电箱', tier: 'high' },
    { room: 'power', x: 28.4, y: 33.1, w: 1.5, h: 2.8, kind: 'power_gauge',       label: '西壁北配电表箱', tier: 'low' },
    { room: 'power', x: 37.1, y: 32.3, w: 1.7, h: 3.7, kind: 'power_breakerbank', label: '东壁高压控制柜', tier: 'high' },
    { room: 'power', x: 28.4, y: 42.1, w: 1.9, h: 3.0, kind: 'power_breakerbank', label: '西壁闪电闸箱', tier: 'high' },
    { room: 'power', x: 28.4, y: 45.6, w: 1.7, h: 3.0, kind: 'power_gauge',       label: '西南壁低压辅柜', tier: 'low' },
    { room: 'power', x: 37.4, y: 42.3, w: 1.5, h: 2.6, kind: 'power_gauge',       label: '东壁南接驳电箱', tier: 'low' },
    { room: 'power', x: 37.7, y: 45.6, w: 1.2, h: 2.0, kind: 'power_gauge',       label: '东壁南仪表盒', tier: 'low' },

    /* 6. bridge（中央主控大厅 · Batch 2 精细对齐：16 边全息圆桌 + 8 环椅 + 4 立柱 + 4 弧形八角台 + 4 办公椅） */
    circleCover('bridge', 'bridge_table', '中央全息战术圆桌', 'low', 51.9, 39.0, 3.05, 3.05, 16),
    { room: 'bridge', x: 51.2, y: 34.7, w: 1.4, h: 1.4, kind: 'bridge_chair', label: '主控圆桌北椅', tier: 'knee' },
    { room: 'bridge', x: 51.2, y: 41.9, w: 1.4, h: 1.4, kind: 'bridge_chair', label: '主控圆桌南椅', tier: 'knee' },
    { room: 'bridge', x: 47.6, y: 38.3, w: 1.4, h: 1.4, kind: 'bridge_chair', label: '主控圆桌西椅', tier: 'knee' },
    { room: 'bridge', x: 54.8, y: 38.3, w: 1.4, h: 1.4, kind: 'bridge_chair', label: '主控圆桌东椅', tier: 'knee' },
    rotRectCover('bridge', 'bridge_chair', '主控圆桌西北椅', 'knee', 49.2, 36.4, 1.35, 1.15, 45),
    rotRectCover('bridge', 'bridge_chair', '主控圆桌东北椅', 'knee', 54.6, 36.4, 1.35, 1.15, -45),
    rotRectCover('bridge', 'bridge_chair', '主控圆桌西南椅', 'knee', 49.2, 41.6, 1.35, 1.15, -45),
    rotRectCover('bridge', 'bridge_chair', '主控圆桌东南椅', 'knee', 54.6, 41.6, 1.35, 1.15, 45),
    circleCover('bridge', 'bridge_column', '西北承重立柱', 'high', 47.0, 34.6, 0.78, 0.78, 12),
    circleCover('bridge', 'bridge_column', '东北承重立柱', 'high', 56.8, 34.6, 0.78, 0.78, 12),
    circleCover('bridge', 'bridge_column', '西南承重立柱', 'high', 47.0, 43.6, 0.78, 0.78, 12),
    circleCover('bridge', 'bridge_column', '东南承重立柱', 'high', 56.8, 43.6, 0.78, 0.78, 12),
    polyCover('bridge', 'bridge_navconsole', '西北弧形控制台', 'low',
      [[41.4, 35.6], [41.4, 33.4], [46.2, 28.8], [48.5, 28.8], [48.5, 30.5], [46.8, 30.5], [43.2, 34.0], [43.2, 35.6]]),
    polyCover('bridge', 'bridge_navconsole', '东北弧形控制台', 'low',
      [[55.3, 28.8], [57.6, 28.8], [62.4, 33.4], [62.4, 35.6], [60.6, 35.6], [60.6, 34.0], [57.0, 30.5], [55.3, 30.5]]),
    polyCover('bridge', 'bridge_holoscreen', '西南弧形控制台', 'glass',
      [[41.4, 42.4], [43.2, 42.4], [43.2, 44.0], [46.8, 47.5], [48.5, 47.5], [48.5, 49.2], [46.2, 49.2], [41.4, 44.6]]),
    polyCover('bridge', 'bridge_holoscreen', '东南弧形控制台', 'glass',
      [[55.3, 47.5], [57.0, 47.5], [60.6, 44.0], [60.6, 42.4], [62.4, 42.4], [62.4, 44.6], [57.6, 49.2], [55.3, 49.2]]),
    rotRectCover('bridge', 'bridge_chair', '西北控制台座椅', 'knee', 45.4, 32.8, 1.8, 1.5, -45),
    rotRectCover('bridge', 'bridge_chair', '东北控制台座椅', 'knee', 58.4, 32.8, 1.8, 1.5, 45),
    rotRectCover('bridge', 'bridge_chair', '西南控制台座椅', 'knee', 45.4, 45.2, 1.8, 1.5, 45),
    rotRectCover('bridge', 'bridge_chair', '东南控制台座椅', 'knee', 58.4, 45.2, 1.8, 1.5, -45),

    /* 7. transit（食堂 · Batch 2 精细对齐：无缝 L 型双卡座 + 双餐桌与 12 餐椅 + 中央 L 吧台 + 无缝东北/东南 L 厨台） */
    polyCover('transit', 'transit_platecart', '西北 L 型卡座', 'knee',
      [[65.2, 28.9], [71.3, 28.9], [71.3, 30.2], [66.5, 30.2], [66.2, 30.5], [66.2, 36.1], [65.2, 36.1]]),
    polyCover('transit', 'transit_platecart', '西南 L 型卡座', 'knee',
      [[65.2, 42.1], [66.2, 42.1], [66.2, 47.5], [66.6, 47.9], [70.1, 47.9], [70.1, 49.2], [65.2, 49.2]]),
    { room: 'transit', x: 68.3, y: 31.2, w: 2.2, h: 5.6, kind: 'transit_diningtable', label: '北排长餐桌', tier: 'low' },
    { room: 'transit', x: 67.3, y: 31.6, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌西椅①', tier: 'knee' },
    { room: 'transit', x: 67.3, y: 33.4, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌西椅②', tier: 'knee' },
    { room: 'transit', x: 67.3, y: 35.2, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌西椅③', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 31.6, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌东椅①', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 33.4, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌东椅②', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 35.2, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '北桌东椅③', tier: 'knee' },
    { room: 'transit', x: 68.3, y: 41.5, w: 2.2, h: 5.6, kind: 'transit_diningtable', label: '南排长餐桌', tier: 'low' },
    { room: 'transit', x: 67.3, y: 41.9, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌西椅①', tier: 'knee' },
    { room: 'transit', x: 67.3, y: 43.7, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌西椅②', tier: 'knee' },
    { room: 'transit', x: 67.3, y: 45.5, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌西椅③', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 41.9, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌东椅①', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 43.7, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌东椅②', tier: 'knee' },
    { room: 'transit', x: 70.5, y: 45.5, w: 1.0, h: 1.2, kind: 'transit_platecart', label: '南桌东椅③', tier: 'knee' },
    polyCover('transit', 'transit_servicecounter', '中央配餐吧台', 'low',
      [[74.8, 32.8], [76.6, 32.8], [76.6, 41.8], [77.2, 41.8], [77.2, 43.4], [74.9, 43.4], [74.4, 42.6], [74.4, 33.2]]),
    polyCover('transit', 'transit_servicecounter', '东北 L 型厨台', 'low',
      [[76.8, 28.8], [80.4, 28.8], [80.4, 36.4], [79.0, 36.4], [79.0, 30.4], [76.8, 30.4]]),
    polyCover('transit', 'transit_drinkbar', '东南 L 型厨台', 'low',
      [[78.6, 41.9], [80.4, 41.9], [80.4, 49.4], [75.4, 49.4], [75.4, 47.7], [78.4, 47.7], [79.0, 47.1], [79.0, 44.0], [78.6, 44.0]]),

    /* 8. fun（娱乐室 · Batch 2 精细对齐：双台球桌 + 4 街机 + 拱形点唱机 + 全沙发/茶几/圆椅） */
    { room: 'fun', x: 88.0, y: 32.8, w: 3.4, h: 5.6, kind: 'fun_gametable', label: '北侧台球桌', tier: 'low' },
    { room: 'fun', x: 88.0, y: 41.2, w: 3.4, h: 5.6, kind: 'fun_gametable', label: '南侧台球桌', tier: 'low' },
    { room: 'fun', x: 88.7, y: 27.2, w: 1.8, h: 3.3, kind: 'fun_arcade',    label: '北壁蓝色街机', tier: 'high' },
    { room: 'fun', x: 91.1, y: 27.2, w: 1.8, h: 3.3, kind: 'fun_arcade',    label: '北壁黄绿街机', tier: 'high' },
    { room: 'fun', x: 83.2, y: 29.0, w: 4.3, h: 1.8, kind: 'fun_stool',     label: '西北长沙发', tier: 'knee' },
    { room: 'fun', x: 83.2, y: 31.0, w: 1.8, h: 3.0, kind: 'fun_stool',     label: '西壁北沙发', tier: 'knee' },
    { room: 'fun', x: 85.4, y: 31.9, w: 1.1, h: 1.4, kind: 'fun_stool',     label: '西北茶几', tier: 'knee' },
    { room: 'fun', x: 83.6, y: 34.4, w: 1.2, h: 1.2, kind: 'fun_stool',     label: '西壁北脚凳', tier: 'knee' },
    { room: 'fun', x: 83.2, y: 43.6, w: 1.8, h: 3.3, kind: 'fun_stool',     label: '西壁南沙发', tier: 'knee' },
    rotRectCover('fun', 'fun_stool', '东北斜角沙发', 'knee', 95.1, 29.0, 3.8, 1.6, 45),
    rotRectCover('fun', 'fun_stool', '东北斜茶几',   'knee', 94.0, 30.2, 1.8, 1.3, 45),
    { room: 'fun', x: 95.0, y: 31.7, w: 2.0, h: 5.1, kind: 'fun_stool',     label: '东壁长沙发', tier: 'knee' },
    rotRectCover('fun', 'fun_stool', '东壁圆椅①',   'knee', 93.8, 33.2, 1.2, 1.2, 18),
    rotRectCover('fun', 'fun_stool', '东壁圆椅②',   'knee', 93.9, 35.4, 1.2, 1.2, -15),
    polyCover('fun', 'fun_jukebox', '复古点唱机', 'high',
      [[95.2, 37.6], [97.0, 37.6], [97.0, 40.9], [95.2, 40.9], [94.7, 40.1], [94.7, 38.4]]),
    { room: 'fun', x: 94.5, y: 42.1, w: 2.5, h: 2.1, kind: 'fun_arcade',    label: '东壁绿色街机', tier: 'high' },
    { room: 'fun', x: 94.5, y: 44.6, w: 2.5, h: 2.2, kind: 'fun_arcade',    label: '东壁紫色街机', tier: 'high' },
    rotRectCover('fun', 'fun_stool', '东南斜角沙发', 'knee', 94.95, 49.25, 3.8, 1.6, -45),
    rotRectCover('fun', 'fun_stool', '东南斜茶几',   'knee', 94.0, 48.4, 1.8, 1.3, -45),
    polyCover('fun', 'fun_stool', '南壁沙发茶几组', 'knee',
      [[88.2, 49.6], [89.4, 49.6], [89.4, 49.0], [91.5, 49.0], [91.5, 49.6], [92.7, 49.6], [92.7, 51.2], [88.2, 51.2]]),

    /* 9. airlock（重型升降梯与气闸舱 · Batch 3 精细对齐：升降平台 + 3 吊臂底座/悬臂 + 4 控制箱 + 2 斜货箱 + 双警示灯柱） */
    { room: 'airlock', x: 16.4, y: 56.6, w: 8.6, h: 8.6, kind: 'airlock_vent', label: 'DECK 01↔02 重型升降梯平台', tier: 'knee', walkable: true },
    { room: 'airlock', x: 10.6, y: 52.9, w: 3.1, h: 2.9, kind: 'airlock_manifold', label: '西北吊臂底座', tier: 'high' },
    { room: 'airlock', x: 13.7, y: 53.7, w: 3.9, h: 1.0, kind: 'airlock_console',  label: '西北吊臂悬臂', tier: 'low' },
    { room: 'airlock', x: 14.1, y: 51.9, w: 2.0, h: 1.1, kind: 'airlock_console',  label: '北壁西控制箱', tier: 'low' },
    { room: 'airlock', x: 23.8, y: 52.0, w: 3.5, h: 1.7, kind: 'airlock_console',  label: '北壁东配电箱', tier: 'low' },
    polyCover('airlock', 'airlock_manifold', '东北吊臂底座', 'high',
      [[28.7, 52.4], [30.1, 52.4], [30.7, 53.0], [30.7, 54.4], [30.1, 54.9], [28.7, 54.9], [28.2, 54.4], [28.2, 53.0]]),
    rotRectCover('airlock', 'airlock_console', '东北吊臂悬臂', 'low', 27.6, 54.8, 3.6, 1.0, -42),
    { room: 'airlock', x: 29.7, y: 55.6, w: 1.5, h: 1.6, kind: 'airlock_console',  label: '东壁北警示箱', tier: 'low' },
    { room: 'airlock', x: 29.6, y: 64.2, w: 1.6, h: 3.2, kind: 'airlock_console',  label: '东壁南控制柜组', tier: 'low' },
    { room: 'airlock', x: 27.8, y: 68.4, w: 2.5, h: 2.6, kind: 'airlock_manifold', label: '东南吊臂底座', tier: 'high' },
    rotRectCover('airlock', 'airlock_console', '东南吊臂悬臂', 'low', 27.9, 67.1, 4.6, 1.0, 58),
    rotRectCover('airlock', 'airlock_console', '西南重货箱①', 'low', 12.4, 67.7, 2.4, 2.2, 45),
    rotRectCover('airlock', 'airlock_console', '西南重货箱②', 'low', 14.3, 69.5, 2.4, 2.2, 45),
    { room: 'airlock', x: 16.7, y: 70.1, w: 0.7, h: 1.1, kind: 'bridge_chair',     label: '南闸西警示灯柱', tier: 'knee' },
    { room: 'airlock', x: 24.1, y: 70.1, w: 0.7, h: 1.1, kind: 'bridge_chair',     label: '南闸东警示灯柱', tier: 'knee' },

    /* 10. med（医疗间 · Batch 3 精细对齐：化验台/转椅 + 手术台组 + 双休眠床 + 药箱/推车/消毒柜） */
    { room: 'med', x: 39.2, y: 51.9, w: 7.4, h: 2.5, kind: 'med_bed',        label: '北壁诊疗化验台', tier: 'low' },
    circleCover('med', 'bridge_chair', '诊疗台转椅', 'knee', 43.1, 54.8, 0.8, 0.8, 8),
    rotRectCover('med', 'med_bed', '北壁斜置仪器柜', 'low', 47.8, 53.1, 1.6, 1.8, 12),
    { room: 'med', x: 33.7, y: 54.8, w: 1.8, h: 2.2, kind: 'med_bed',        label: '西壁北医疗推车', tier: 'low' },
    { room: 'med', x: 50.9, y: 55.4, w: 1.1, h: 1.8, kind: 'bridge_chair',   label: '东壁北小药剂盒', tier: 'knee' },
    { room: 'med', x: 39.9, y: 59.4, w: 6.2, h: 2.5, kind: 'med_surgery',    label: '中央青白手术台', tier: 'low' },
    { room: 'med', x: 42.2, y: 57.6, w: 1.6, h: 1.8, kind: 'med_surgery',    label: '手术台北监护仪', tier: 'low' },
    { room: 'med', x: 42.2, y: 61.9, w: 1.7, h: 1.1, kind: 'bridge_chair',   label: '手术台南脚踏', tier: 'knee' },
    { room: 'med', x: 33.6, y: 63.4, w: 2.0, h: 4.5, kind: 'med_medcab',     label: '西壁南器械柜', tier: 'high' },
    { room: 'med', x: 36.5, y: 68.1, w: 1.6, h: 1.7, kind: 'bridge_chair',   label: '西南角药箱', tier: 'knee' },
    { room: 'med', x: 38.4, y: 65.1, w: 2.4, h: 4.7, kind: 'med_bed',        label: '西侧休眠病床', tier: 'low' },
    { room: 'med', x: 41.2, y: 67.3, w: 3.6, h: 2.5, kind: 'med_bed',        label: '南壁医疗储物柜', tier: 'low' },
    { room: 'med', x: 45.3, y: 65.1, w: 2.4, h: 4.7, kind: 'med_bed',        label: '东侧休眠病床', tier: 'low' },
    { room: 'med', x: 48.0, y: 68.1, w: 1.6, h: 1.7, kind: 'bridge_chair',   label: '东南角药箱', tier: 'knee' },
    rotRectCover('med', 'med_sterilizer', '东壁主消毒柜', 'high', 50.8, 64.4, 1.9, 3.1, -6),
    rotRectCover('med', 'med_bed', '东南仪器推车', 'low', 50.9, 67.5, 1.6, 1.8, 12),

    /* 11. armory（军械库 · Batch 3 精细对齐：西北壁柱 + 北武器柜 + 枪架 + 拆装台/凳 + 装配站 + 东西南全部弹药箱） */
    { room: 'armory', x: 54.4, y: 52.0, w: 2.4, h: 4.8, kind: 'armory_gunrack',   label: '西北角装甲壁柱', tier: 'high' },
    { room: 'armory', x: 57.2, y: 51.9, w: 7.2, h: 2.3, kind: 'armory_issuedesk', label: '北壁西长枪架台', tier: 'low' },
    { room: 'armory', x: 64.9, y: 51.9, w: 4.8, h: 2.2, kind: 'armory_ammocrate', label: '北壁中弹药陈列架', tier: 'low' },
    rotRectCover('armory', 'bridge_chair', '北侧散落弹药盒', 'knee', 66.8, 54.8, 1.2, 1.2, -28),
    { room: 'armory', x: 75.8, y: 52.0, w: 3.7, h: 2.0, kind: 'armory_ammocrate', label: '北壁东双联保险箱', tier: 'low' },
    { room: 'armory', x: 61.1, y: 57.5, w: 3.7, h: 7.2, kind: 'armory_gunrack',   label: '西侧双面重型枪架', tier: 'high' },
    { room: 'armory', x: 67.9, y: 57.4, w: 6.9, h: 3.5, kind: 'armory_workbench', label: '中央武器拆装台', tier: 'low' },
    { room: 'armory', x: 68.4, y: 56.1, w: 1.5, h: 1.3, kind: 'bridge_chair',     label: '拆装台北凳', tier: 'knee' },
    { room: 'armory', x: 68.7, y: 60.9, w: 1.4, h: 1.3, kind: 'bridge_chair',     label: '拆装台西南凳', tier: 'knee' },
    { room: 'armory', x: 72.5, y: 60.9, w: 1.5, h: 1.4, kind: 'bridge_chair',     label: '拆装台东南凳', tier: 'knee' },
    { room: 'armory', x: 77.7, y: 56.2, w: 2.5, h: 6.9, kind: 'armory_workbench', label: '东侧装配工作站', tier: 'low' },
    circleCover('armory', 'bridge_chair', '装配站转椅', 'knee', 80.9, 58.8, 1.0, 1.0, 8),
    { room: 'armory', x: 85.4, y: 55.2, w: 2.3, h: 4.3, kind: 'armory_gunrack',   label: '东壁武器柜组', tier: 'high' },
    rotRectCover('armory', 'armory_ammocrate', '东南斜弹药箱①', 'low', 84.3, 61.5, 3.6, 1.5, -45),
    rotRectCover('armory', 'armory_ammocrate', '东南斜弹药箱②', 'low', 82.1, 63.7, 2.7, 1.5, -45),
    { room: 'armory', x: 54.4, y: 63.4, w: 1.8, h: 4.6, kind: 'armory_gunrack',   label: '西壁南军械柜', tier: 'high' },
    { room: 'armory', x: 54.8, y: 68.2, w: 2.5, h: 1.5, kind: 'armory_ammocrate', label: '西南角矮弹药箱', tier: 'low' },
    { room: 'armory', x: 57.7, y: 68.0, w: 4.1, h: 1.7, kind: 'armory_ammocrate', label: '西南排弹药箱', tier: 'low' },
    rotRectCover('armory', 'bridge_chair', '西南散落小弹药箱', 'knee', 59.6, 67.4, 1.1, 1.0, -24),
    rotRectCover('armory', 'armory_ammocrate', '西南斜壁弹药箱', 'low', 63.6, 68.3, 2.8, 1.1, -45),
    { room: 'armory', x: 66.2, y: 65.5, w: 3.6, h: 1.8, kind: 'armory_ammocrate', label: '南壁西弹药箱组', tier: 'low' },
    { room: 'armory', x: 70.2, y: 65.4, w: 4.7, h: 1.9, kind: 'armory_ammocrate', label: '南壁中大型备件箱', tier: 'low' },
    { room: 'armory', x: 75.5, y: 65.1, w: 1.8, h: 2.2, kind: 'armory_issuedesk', label: '南壁东仪表箱', tier: 'low' },
    { room: 'armory', x: 77.5, y: 65.3, w: 1.7, h: 2.0, kind: 'armory_ammocrate', label: '南壁东绿弹药箱', tier: 'low' }
  ];

  /* 2026-12-30 掩体高掩体化：按家具/设备体量批量升为 high（挡移动 + 挡视线 + 挡子弹）。
     升级名单 = 用户逐类点名的 73 个低矮物件 + 7 个同族大件（沙发/茶几/纸箱/仪表盒），
     共 80 个 low/knee → high，使 high=120 / glass=5 / low+knee=50（175 总数，high+glass 占 71.4%）。
     显式写 blocksMove/blocksSight/blocksBullet，避免同 kind 其余矮件被 COVER_META 连带升级。 */
  (function upgradeHighCovers() {
    var highLabels = [
      /* ecosys 6 */
      '西北弧形花槽', '西侧弧形花槽', '北侧矩形种植槽', '中段弧形灌木带', '西南角灌木花槽', '南侧水培槽与管架',
      /* warehouse 15（保留 北壁孤立木箱 / 北壁东木箱① 两个贴边矮箱作 low 探头位） */
      '西北上层货箱组', '西壁北段货箱组', '北壁东木箱②', '北壁东双联货箱', '东北斜向双货箱', '东壁中段独立木箱',
      '西南偏角木箱', '西南角大货箱', '南壁西矮货箱', '南壁西货箱', '南壁东木货箱', '南壁出库终端柜',
      '东南偏角木箱', '东南内侧货箱', '东南角货箱',
      /* cam 2 */
      '中央斜置主控操作台', '南壁双联译码台',
      /* engine 2 */
      '西北辅冷管组', '西南辅冷管组',
      /* power 4 */
      '西壁北配电表箱', '西南壁低压辅柜', '东壁南接驳电箱', '东壁南仪表盒',
      /* bridge 3（全息圆桌 + 两座弧形控制台；玻璃全息屏保持 glass 挡弹） */
      '中央全息战术圆桌', '西北弧形控制台', '东北弧形控制台',
      /* fun 12（台球桌/长沙发/斜角沙发/茶几组 + 西壁双沙发/三茶几） */
      '北侧台球桌', '南侧台球桌', '西北长沙发', '东壁长沙发', '东北斜角沙发', '东南斜角沙发', '南壁沙发茶几组',
      '西壁北沙发', '西壁南沙发', '西北茶几', '东北斜茶几', '东南斜茶几',
      /* transit 7 */
      '中央配餐吧台', '东北 L 型厨台', '东南 L 型厨台', '北排长餐桌', '南排长餐桌', '西北 L 型卡座', '西南 L 型卡座',
      /* airlock 6（吊臂悬臂保留 low，不切碎主通道） */
      '北壁西控制箱', '北壁东配电箱', '东壁北警示箱', '东壁南控制柜组', '西南重货箱①', '西南重货箱②',
      /* med 9 */
      '北壁诊疗化验台', '北壁斜置仪器柜', '西壁北医疗推车', '中央青白手术台', '手术台北监护仪',
      '西侧休眠病床', '南壁医疗储物柜', '东侧休眠病床', '东南仪器推车',
      /* armory 14 */
      '北壁西长枪架台', '北壁中弹药陈列架', '北壁东双联保险箱', '中央武器拆装台', '东侧装配工作站',
      '东南斜弹药箱①', '东南斜弹药箱②', '西南角矮弹药箱', '西南排弹药箱', '西南斜壁弹药箱',
      '南壁西弹药箱组', '南壁中大型备件箱', '南壁东仪表箱', '南壁东绿弹药箱'
    ];
    var set = Object.create(null);
    for (var i = 0; i < highLabels.length; i++) set[highLabels[i]] = 1;
    var cnt = 0;
    for (var ci = 0; ci < cover.length; ci++) {
      var c = cover[ci];
      if (!c || !set[c.label]) continue;
      if (c.tier === 'high' || c.tier === 'glass') continue;
      c.tier = 'high';
      c.blocksMove = true;
      c.blocksSight = true;
      c.blocksBullet = true;
      cnt++;
    }
    map2Meta.highUpgraded = cnt;
  })();

  /* Map 2 仅开放硬核战术与生化娱乐，已移除任务点系统（原 22 个任务点仅服务于社会推理）。 */
  var points = [];

  /* 零管道下层甲板：彻底关闭 Map 2 管道节点，专注正面与侧翼多向推进 */
  var pipes = [];

  /* 船载交互设施（标准数组格式，复用 assets/scene/v4/facility/* 贴图） */
  var facility = [
    { kind: 'breaker', room: 'power',  x: 33.6, y: 32.0, label: '电闸' },
    { kind: 'medbot',  room: 'med',    x: 38.2, y: 56.8, label: '医疗无人机' },
    {
      kind: 'secbot', room: 'armory', x: 66.2, y: 63.6, label: '保安机器人',
      patrol: [[58.2, 55.6], [82.0, 55.6], [74.6, 63.6], [58.2, 63.6]]
    },
    { kind: 'supply', item: 'ammo', room: 'armory', x: 58.4, y: 55.4, label: '军械补给点' },
    { kind: 'supply', item: 'med',  room: 'med',    x: 36.8, y: 55.8, label: '医疗补给点' },
    { kind: 'monitor', room: 'cam', x: 72.2, y: 15.6, label: '监控台' }
  ];

  var decor = [
    { room: 'bridge',    x: 42.4, y: 34.2, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'warehouse', x: 36.0, y: 8.2,  w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'cam',       x: 69.2, y: 11.2, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'med',       x: 34.2, y: 51.6, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'armory',    x: 56.2, y: 51.6, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' }
  ];

  /* 硬核战术 / 生化娱乐语义锚点（Map 2 不提供社会推理 classic / trio 支持） */
  var modeAnchors = {
    expedition: {
      zoneCenter: [CX, CY],
      extractTag: 'dock',
      acts: [
        { act: 1, nodeTags: ['cargo', 'armory'] },
        { act: 2, nodeTags: ['reactor', 'engine', 'comms'], breakerTags: ['reactor', 'engine', 'comms'] },
        { act: 3, nodeTags: ['ecosys', 'dock'] },
        { act: 4, nodeTags: ['hub'], bossTag: 'hub', extractTag: 'dock' }
      ]
    },
    control: {
      hotspotPool: ['bridge', 'warehouse', 'transit', 'armory', 'med', 'engine'],
      hotspotPick: 4,
      routeBans: [
        ['bridge', 'warehouse'], ['warehouse', 'bridge'],
        ['bridge', 'transit'],   ['transit', 'bridge'],
        ['bridge', 'med'],       ['med', 'bridge'],
        ['bridge', 'armory'],    ['armory', 'bridge'],
        ['med', 'armory'],       ['armory', 'med'],
        ['transit', 'armory'],   ['armory', 'transit']
      ],
      seCluster: ['med', 'armory', 'transit'],
      zones: {
        bridge:    { poly: [[47.0, 29.0], [56.8, 29.0], [61.6, 33.8], [61.6, 43.8], [56.8, 48.6], [47.0, 48.6], [42.2, 43.8], [42.2, 33.8]] },
        warehouse: { poly: [[36.8, 9.2],  [65.6, 9.2],  [65.6, 25.0], [36.8, 25.0]] },
        transit:   { poly: [[65.8, 29.2], [79.0, 29.2], [79.0, 48.4], [65.8, 48.4]] },
        armory:    { poly: [[55.6, 52.4], [79.8, 52.4], [85.2, 57.4], [85.2, 59.4], [78.6, 65.4], [65.2, 65.4], [62.6, 67.8], [55.6, 67.8]] },
        med:       { poly: [[34.0, 52.4], [52.0, 52.4], [52.0, 68.4], [34.0, 68.4]] },
        engine:    { poly: [[8.4,  29.0], [25.0, 29.0], [25.0, 48.4], [8.4,  48.4]] }
      },
      spawns: {
        bridge: {
          good: { room: 'engine',  x: 21.0, y: 38.8, r: 2.2 },
          bad:  { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'engine',  x: 21.0, y: 38.8, r: 2.2 },
            { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
            { room: 'ecosys',  x: 22.0, y: 18.8, r: 2.2 },
            { room: 'cam',     x: 79.6, y: 23.4, r: 2.2 }
          ]
        },
        warehouse: {
          good: { room: 'med',     x: 36.2, y: 60.4, r: 2.2 },
          bad:  { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'med',     x: 36.2, y: 60.4, r: 2.2 },
            { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
            { room: 'airlock', x: 20.6, y: 60.8, r: 2.6 },
            { room: 'armory',  x: 71.0, y: 64.6, r: 2.4 }
          ]
        },
        transit: {
          good: { room: 'power',   x: 33.8, y: 38.8, r: 2.2 },
          bad:  { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
          pool: [
            { room: 'power',   x: 33.8, y: 38.8, r: 2.2 },
            { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
            { room: 'med',     x: 36.2, y: 60.4, r: 2.2 },
            { room: 'airlock', x: 20.6, y: 60.8, r: 2.6 }
          ]
        },
        armory: {
          good: { room: 'airlock', x: 20.6, y: 60.8, r: 2.6 },
          bad:  { room: 'cam',     x: 79.6, y: 23.4, r: 2.2 },
          pool: [
            { room: 'cam',     x: 79.6, y: 23.4, r: 2.2 },
            { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
            { room: 'bridge',  x: 49.0, y: 39.8, r: 2.0 },
            { room: 'airlock', x: 20.6, y: 60.8, r: 2.6 }
          ]
        },
        med: {
          good: { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
          bad:  { room: 'fun',       x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
            { room: 'ecosys',    x: 22.0, y: 18.8, r: 2.2 },
            { room: 'transit',   x: 72.6, y: 39.2, r: 2.0 },
            { room: 'fun',       x: 85.2, y: 40.5, r: 2.0 }
          ]
        },
        engine: {
          good: { room: 'med',       x: 36.2, y: 60.4, r: 2.2 },
          bad:  { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
          pool: [
            { room: 'med',       x: 36.2, y: 60.4, r: 2.2 },
            { room: 'warehouse', x: 51.4, y: 10.6, r: 2.0 },
            { room: 'bridge',    x: 49.0, y: 39.8, r: 2.0 },
            { room: 'transit',   x: 72.6, y: 39.2, r: 2.0 }
          ]
        }
      },
      openSpawns: {
        bridge:    { A: { room: 'engine',  x: 22.7, y: 39.7, r: 2.6 }, B: { room: 'transit', x: 80.2, y: 39.1, r: 2.6 } },
        warehouse: { A: { room: 'airlock', x: 24.8, y: 59.0, r: 2.6 }, B: { room: 'armory',  x: 84.5, y: 54.5, r: 2.6 } },
        transit:   { A: { room: 'ecosys',  x: 33.1, y: 15.9, r: 2.6 }, B: { room: 'med',     x: 36.7, y: 65.3, r: 2.6 } },
        armory:    { A: { room: 'cam',     x: 83.0, y: 21.7, r: 2.6 }, B: { room: 'airlock', x: 23.4, y: 63.2, r: 2.6 } },
        med:       { A: { room: 'ecosys',  x: 19.3, y: 24.6, r: 2.6 }, B: { room: 'transit', x: 79.7, y: 39.5, r: 2.6 } },
        engine:    { A: { room: 'warehouse', x: 38.75, y: 15.3, r: 2.6 }, B: { room: 'med',   x: 35.9, y: 59.3, r: 2.6 } }
      }
    },
    demolition: {
      sites: [
        { key: 'A', room: 'ecosys', roomTag: 'ecosys', label: 'A 点 · 生态舱', coverKind: 'ecosys_tree' },
        { key: 'B', room: 'cam',    roomTag: 'comms',  label: 'B 点 · 监控室', coverKind: 'cam_screenwall' }
      ],
      defSpawnRoom: 'warehouse',
      atkSpawnRoom: 'armory',
      midRoom: 'bridge'
    },
    brawl: {
      coreRoom: 'bridge',
      coreCenter: [CX, CY],
      humanSpawn: { room: 'bridge', x: 51.9, y: 44.8, r: 2.2 },
      alienSpawns: [
        { room: 'ecosys',  x: 22.0, y: 18.8 },
        { room: 'cam',     x: 72.4, y: 23.2 },
        { room: 'airlock', x: 20.6, y: 60.8 },
        { room: 'armory',  x: 71.0, y: 64.6 }
      ]
    },
    spawn: {
      hubRoom: 'bridge',
      blue: { room: 'warehouse', roomTag: 'cargo',  x: 51.4, y: 10.6, r: 2.4 },
      red:  { room: 'armory',    roomTag: 'armory', x: 71.0, y: 64.6, r: 2.4 },
      escort: {
        startRoom: 'bridge',
        startPoint: { x: 46.2, y: 38.8 },
        ambushPoint: { room: 'warehouse', x: 46.2, y: 16.8 },
        waypoints: ['bridge', 'warehouse', 'cam', 'transit', 'fun', 'armory', 'med', 'airlock', 'engine', 'ecosys', 'power', 'bridge']
      },
      extractDefault: 'transit'
    }
  };

  /* 68 顶点实测外船壳轮廓（由新 4.7K 底图自动提取，无缝贴合外装甲边缘，零拼接穿帮） */
  var OUTER_HULL_POLY = [
    [13.18, 9.26], [9.62, 16.03], [9.13, 24.44], [7.61, 24.62], [3.87, 28.32],
    [3.78, 31.57], [2.80, 32.90], [3.78, 35.30], [3.03, 37.17], [3.78, 43.18],
    [2.89, 43.76], [2.85, 46.17], [3.78, 47.01], [3.83, 49.91], [7.30, 53.42],
    [6.95, 57.52], [5.70, 58.59], [5.74, 63.75], [7.30, 65.93], [7.30, 69.14],
    [12.82, 74.66], [23.06, 75.82], [25.24, 74.66], [31.61, 74.66], [33.35, 73.06],
    [37.84, 73.06], [40.47, 74.66], [48.79, 74.26], [50.09, 73.06], [64.15, 73.15],
    [67.40, 70.25], [71.90, 70.08], [73.82, 70.97], [75.51, 70.08], [76.44, 71.01],
    [78.18, 70.08], [81.29, 70.30], [91.00, 60.73], [91.13, 56.90], [93.14, 54.80],
    [96.12, 54.54], [100.30, 50.35], [100.17, 46.88], [101.20, 44.88], [100.17, 43.18],
    [100.17, 35.84], [101.20, 33.43], [100.17, 31.52], [100.22, 28.00], [95.99, 23.77],
    [93.14, 23.60], [91.13, 21.50], [91.04, 17.59], [81.29, 7.79], [78.18, 7.97],
    [77.07, 7.03], [75.37, 8.01], [73.55, 7.03], [71.86, 7.97], [69.32, 7.79],
    [66.42, 4.99], [56.10, 4.41], [50.04, 5.03], [47.55, 3.52], [39.22, 3.83],
    [37.93, 5.03], [21.59, 5.16], [17.18, 6.41]
  ];

  function traceOuterHull(ctx, M, SX, SY, opts) {
    if (!ctx || !SX || !SY) return;
    var o = opts || {};
    var ox = o.offsetX || 0;
    var oy = o.offsetY || 0;
    ctx.beginPath();
    for (var i = 0; i < OUTER_HULL_POLY.length; i++) {
      var px = SX(OUTER_HULL_POLY[i][0]) + ox;
      var py = SY(OUTER_HULL_POLY[i][1]) + oy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawOuterUndercut(ctx, M, SX, SY, scale, isBlackout) {
    if (!ctx || !SX || !SY) return;
    var s = scale || 24;
    var extrudeY = Math.max(5, s * 0.44);
    var hullColor = isBlackout ? SKPal.n950 : SKPal.n800;
    var midColor = isBlackout ? SKPal.n850 : SKPal.n700;
    var rimColor = isBlackout ? 'rgba(42, 58, 80, 0.34)' : 'rgba(92, 122, 156, 0.46)';

    ctx.save();
    ctx.shadowColor = 'rgba(2, 5, 10, 0.72)';
    ctx.shadowBlur = Math.max(10, s * 0.62);
    ctx.shadowOffsetX = Math.max(1, s * 0.08);
    ctx.shadowOffsetY = Math.max(3, s * 0.22);
    ctx.fillStyle = hullColor;
    traceOuterHull(ctx, M, SX, SY, { offsetY: extrudeY });
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = midColor;
    traceOuterHull(ctx, M, SX, SY, { offsetY: extrudeY * 0.5 });
    ctx.fill();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.lineJoin = 'round';
    traceOuterHull(ctx, M, SX, SY, { offsetY: extrudeY });
    ctx.stroke();
    ctx.restore();
  }

  function traceCoverShape(ctx, c, SX, SY, s, ox, oy) {
    ctx.beginPath();
    if (Array.isArray(c.poly) && c.poly.length >= 3) {
      for (var i = 0; i < c.poly.length; i++) {
        var px = SX(c.poly[i][0]) + ox;
        var py = SY(c.poly[i][1]) + oy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.rect(SX(c.x) + ox, SY(c.y) + oy, c.w * s, c.h * s);
    }
  }

  /* 静态 2.5D 立体纵深层（绘于 WBG 离屏缓存内，稳态 0 每帧开销，原生支持多边形掩体投影） */
  function drawDeck2Realism(ctx, M, SX, SY, scale, isBlackout) {
    if (!ctx || !M || !SX || !SY) return;
    var s = scale || 24;
    var dimK = isBlackout ? 0.58 : 1.0;
    var allWalls = (M.walls || []).concat(M.slantedWalls || []).filter(function (w) {
      return Array.isArray(w) && w.length === 2 && Array.isArray(w[0]) && Array.isArray(w[1]);
    });

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* Layer A 已移除：不再对手绘底图上的掩体绘制任何建模方框/描边/几何填充块（仅保留物理碰撞）。 */

    /* Layer B: 墙体方向性投影 AO */
    ctx.strokeStyle = 'rgba(2, 5, 11, ' + (0.30 * dimK).toFixed(3) + ')';
    ctx.lineWidth = Math.max(4, 0.52 * s);
    ctx.beginPath();
    for (var wi = 0; wi < allWalls.length; wi++) {
      var w = allWalls[wi];
      ctx.moveTo(SX(w[0][0] + 0.14), SY(w[0][1] + 0.24));
      ctx.lineTo(SX(w[1][0] + 0.14), SY(w[1][1] + 0.24));
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(2, 5, 11, ' + (0.16 * dimK).toFixed(3) + ')';
    ctx.lineWidth = Math.max(6, 0.88 * s);
    ctx.beginPath();
    for (var wi2 = 0; wi2 < allWalls.length; wi2++) {
      var w2 = allWalls[wi2];
      ctx.moveTo(SX(w2[0][0] + 0.20), SY(w2[0][1] + 0.34));
      ctx.lineTo(SX(w2[1][0] + 0.20), SY(w2[1][1] + 0.34));
    }
    ctx.stroke();

    /* Layer C: 2.5D 墙体厚度阴影与顶面冷钢棱线 */
    ctx.strokeStyle = isBlackout ? 'rgba(10, 15, 22, 0.48)' : 'rgba(14, 21, 30, 0.40)';
    ctx.lineWidth = Math.max(2.5, 0.28 * s);
    ctx.beginPath();
    for (var wi3 = 0; wi3 < allWalls.length; wi3++) {
      var w3 = allWalls[wi3];
      ctx.moveTo(SX(w3[0][0]), SY(w3[0][1] - 0.08));
      ctx.lineTo(SX(w3[1][0]), SY(w3[1][1] - 0.08));
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(164, 198, 228, ' + (0.18 * dimK).toFixed(3) + ')';
    ctx.lineWidth = Math.max(1, 0.042 * s);
    ctx.beginPath();
    for (var wi4 = 0; wi4 < allWalls.length; wi4++) {
      var w4 = allWalls[wi4];
      ctx.moveTo(SX(w4[0][0]), SY(w4[0][1] - 0.15));
      ctx.lineTo(SX(w4[1][0]), SY(w4[1][1] - 0.15));
    }
    ctx.stroke();

    /* Layer D: 16 处开放通道两侧门柱接触暗角 */
    for (var pi = 0; pi < sharedDoors.length; pi++) {
      var sd = sharedDoors[pi];
      var ang = (typeof sd.angle === 'number' && isFinite(sd.angle)) ? sd.angle : (sd.horiz ? 0 : Math.PI / 2);
      var ux = Math.cos(ang), uy = Math.sin(ang);
      var hw = (sd.w || 4.2) * 0.5;
      var ends = [-1, 1];
      for (var ei = 0; ei < 2; ei++) {
        var jx = SX(sd.x + ux * hw * ends[ei]);
        var jy = SY(sd.y + uy * hw * ends[ei]);
        var rg = ctx.createRadialGradient(jx, jy, 0.05 * s, jx, jy, 0.58 * s);
        rg.addColorStop(0, 'rgba(3, 6, 12, ' + (0.32 * dimK).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(3, 6, 12, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(jx, jy, 0.58 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /* 动态 2.5D 前景层：
     A) 从当前底图实时裁取仓库中轴真实纵向双轨天车+中央吊车头像素，用矢量蒙版抠出透明背景后按世界坐标叠加在角色之上（含 +0.20/+0.30 米柔和落影）；
     B) 16 处门洞顶梁 lintel 与内侧微阴影；
     严禁重新绘制任何掩体建模方框或手画假横梁。 */
  var _craneFgCache = { img: null, cut: null, sil: null };
  var CRANE_SRC = { x0: 43.0, y0: 7.7, x1: 48.0, y1: 27.1 };
  var CRANE_MASK_RECTS = [
    [43.20, 8.05, 4.55, 0.98],     /* 顶部端梁 */
    [44.12, 8.85, 0.70, 17.20],    /* 左纵轨 */
    [46.34, 8.85, 0.70, 17.20],    /* 右纵轨 */
    [43.20, 25.65, 4.55, 1.15],    /* 底部端梁 */
    [43.86, 16.50, 3.42, 2.25]     /* 中央吊车头 */
  ];
  function _craneBaseImg(isBlackout) {
    var SA = global.SKAssets;
    var im = null;
    if (SA && typeof SA.rtImg === 'function') {
      try { im = (isBlackout ? (SA.rtImg('base_dark') || (SA.IMG && SA.IMG.base_dark)) : null) || SA.rtImg('base'); } catch (_e) {}
    }
    if ((!im || !(im.naturalWidth || im.width)) && SA && SA.IMG) im = (isBlackout && SA.IMG.base_dark) || SA.IMG.base;
    return im || null;
  }
  function _buildCraneFg(img, M) {
    if (!img || !(img.naturalWidth || img.width)) return null;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var sx = iw / M.bounds.w, sy = ih / M.bounds.h;
    var srcX = Math.round(CRANE_SRC.x0 * sx), srcY = Math.round(CRANE_SRC.y0 * sy);
    var srcW = Math.max(1, Math.round((CRANE_SRC.x1 - CRANE_SRC.x0) * sx));
    var srcH = Math.max(1, Math.round((CRANE_SRC.y1 - CRANE_SRC.y0) * sy));
    function makeCanvas(mode) {
      var c = document.createElement('canvas');
      c.width = srcW; c.height = srcH;
      var g = c.getContext('2d');
      if (mode === 'cut') {
        g.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = SKPal.n000;
      } else {
        g.fillStyle = 'rgba(0,0,0,1)';
      }
      /* destination-in 必须合并为单次 path fill，逐矩形 fill 会把前面保留的区域擦掉 */
      g.beginPath();
      for (var i = 0; i < CRANE_MASK_RECTS.length; i++) {
        var r = CRANE_MASK_RECTS[i];
        var rx = (r[0] - CRANE_SRC.x0) * sx, ry = (r[1] - CRANE_SRC.y0) * sy;
        g.rect(rx, ry, r[2] * sx, r[3] * sy);
      }
      g.fill();
      g.globalCompositeOperation = 'source-over';
      return c;
    }
    return { cut: makeCanvas('cut'), sil: makeCanvas('sil') };
  }
  function _drawRealCraneFg(ctx, M, SX, SY, s, isBlackout, padCull) {
    var img = _craneBaseImg(isBlackout);
    if (!img) return;
    if (_craneFgCache.img !== img || !_craneFgCache.cut || !_craneFgCache.sil) {
      var built = _buildCraneFg(img, M);
      if (!built) return;
      _craneFgCache.img = img; _craneFgCache.cut = built.cut; _craneFgCache.sil = built.sil;
    }
    var dx = SX(CRANE_SRC.x0), dy = SY(CRANE_SRC.y0);
    var dw = (CRANE_SRC.x1 - CRANE_SRC.x0) * s, dh = (CRANE_SRC.y1 - CRANE_SRC.y0) * s;
    if (dx + dw < -padCull || dx > ((typeof global.innerWidth === 'number') ? global.innerWidth : 1280) + padCull ||
        dy + dh < -padCull || dy > ((typeof global.innerHeight === 'number') ? global.innerHeight : 720) + padCull) return;
    /* 极柔和低透明落影：偏右下 (+0.20, +0.30) 格 */
    ctx.save();
    ctx.globalAlpha = isBlackout ? 0.14 : 0.20;
    ctx.drawImage(_craneFgCache.sil, dx + 0.20 * s, dy + 0.30 * s, dw, dh);
    ctx.restore();
    /* 真实底图像素：与底图完全一致的世界坐标叠加于角色之上，形成从纵向天车下方走过的头顶遮挡 */
    ctx.drawImage(_craneFgCache.cut, dx, dy, dw, dh);
  }

  function drawDeck2Foreground(ctx, M, SX, SY, scale, isBlackout, camX, camY) {
    if (!ctx || !M || !SX || !SY) return;
    var s = scale || 24;
    var VW = (typeof global.innerWidth === 'number') ? global.innerWidth : 1280;
    var VH = (typeof global.innerHeight === 'number') ? global.innerHeight : 720;
    var hasCam = (typeof camX === 'number' && typeof camY === 'number');
    var dimK = isBlackout ? 0.62 : 1.0;

    function par(wx, wy, k, cap) {
      if (!hasCam) return [0, 0];
      var dx = (wx - camX) * k, dy = (wy - camY) * k;
      if (dx > cap) dx = cap; else if (dx < -cap) dx = -cap;
      if (dy > cap) dy = cap; else if (dy < -cap) dy = -cap;
      return [dx, dy];
    }

    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    /* ---- A. 真实纵向天车前景遮挡（底图像素抠图，非手绘） ---- */
    _drawRealCraneFg(ctx, M, SX, SY, s, isBlackout, 1.4 * s);

    /* ---- B. 16 处门洞顶梁（lintel）+ 门框内侧微阴影（含 45° 斜通口） ---- */
    var doors = (typeof sharedDoors !== 'undefined' && sharedDoors) ? sharedDoors : [];
    for (var di = 0; di < doors.length; di++) {
      var sd = doors[di];
      if (!sd) continue;
      var dAng = (typeof sd.angle === 'number' && isFinite(sd.angle)) ? sd.angle : (sd.horiz ? 0 : Math.PI / 2);
      var dLen = ((sd.w || 4.2) + 0.44) * s;
      var parD = par(sd.x, sd.y, 0.026, 0.26);
      var dLift = -0.42 * s;
      var dX = SX(sd.x) + parD[0], dY = SY(sd.y) + parD[1] + dLift;
      var dPad = dLen * 0.6 + 1.0 * s;
      if (dX + dPad < 0 || dX - dPad > VW || dY + dPad < 0 || dY - dPad > VH) continue;
      var th = 0.26 * s;
      ctx.save();
      ctx.translate(dX, dY);
      ctx.rotate(dAng);
      var hl = dLen * 0.5;
      var ig = ctx.createLinearGradient(0, th * 0.35, 0, th * 0.35 + 0.62 * s);
      ig.addColorStop(0, 'rgba(2, 5, 10, ' + (0.46 * dimK).toFixed(3) + ')');
      ig.addColorStop(0.55, 'rgba(2, 5, 10, ' + (0.20 * dimK).toFixed(3) + ')');
      ig.addColorStop(1, 'rgba(2, 5, 10, 0)');
      ctx.fillStyle = ig;
      ctx.fillRect(-hl, th * 0.35, dLen, 0.62 * s);
      var bg = ctx.createLinearGradient(0, -th * 0.5, 0, th * 0.5);
      bg.addColorStop(0, isBlackout ? SKPal.n700 : SKPal.n550);
      bg.addColorStop(0.55, isBlackout ? SKPal.n800 : SKPal.n650);
      bg.addColorStop(1, isBlackout ? SKPal.n900 : SKPal.n750);
      ctx.fillStyle = bg;
      ctx.fillRect(-hl, -th * 0.5, dLen, th);
      ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.36 * dimK).toFixed(3) + ')';
      ctx.fillRect(-hl, th * 0.5 - 0.075 * s, dLen, Math.max(1, 0.075 * s));
      ctx.fillStyle = 'rgba(172, 208, 240, ' + (0.34 * dimK).toFixed(3) + ')';
      ctx.fillRect(-hl, -th * 0.5, dLen, Math.max(1, 0.035 * s));
      var capW = 0.18 * s;
      ctx.fillStyle = isBlackout ? SKPal.n900 : SKPal.n750;
      ctx.fillRect(-hl, -th * 0.5 - 0.03 * s, capW, th + 0.06 * s);
      ctx.fillRect(hl - capW, -th * 0.5 - 0.03 * s, capW, th + 0.06 * s);
      ctx.fillStyle = 'rgba(196, 165, 108, ' + (0.55 * dimK).toFixed(3) + ')';
      for (var rv = -hl + capW * 0.5; rv <= hl - capW * 0.5; rv += 1.15 * s) {
        ctx.beginPath(); ctx.arc(rv, 0, Math.max(0.8, 0.022 * s), 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(224, 166, 60, ' + (0.30 * dimK).toFixed(3) + ')';
      ctx.fillRect(-hl + capW, th * 0.5 - 0.02 * s, dLen - capW * 2, Math.max(1, 0.018 * s));
      ctx.restore();
    }

    ctx.restore();
  }

  /* 二图舱室物理光源表：供 SKPbrLight 光照探针（角色吃光）与地面动态光池共用。
     字段：room 所属舱室 / kind 视觉类型 / x,y 世界坐标 / z 灯高 / r,g,b 色温 /
           intensity 探针强度 / radius 探针半径 / poolR 地面光池半径(格) / alpha 光池浓度 /
           pulseAmp,pulseSpeed 低频呼吸脉冲。 */
  var lightFixtures = [
    /* 引擎室：反应堆核心金橙呼吸光池 + 周边格栅暖高光 */
    { id: 'engine_core', room: 'engine', kind: 'pulse', x: 11.7, y: 39.0, z: 3.0, r: 255, g: 156, b: 70, intensity: 0.80, radius: 14, poolR: 8.6, alpha: 0.22, pulseAmp: 0.30, pulseSpeed: 1.25 },
    { id: 'engine_grille_n', room: 'engine', kind: 'grille', x: 15.8, y: 35.3, z: 2.4, r: 255, g: 180, b: 96, intensity: 0.78, radius: 9, poolR: 4.0, alpha: 0.12, pulseAmp: 0.14, pulseSpeed: 1.8 },
    { id: 'engine_grille_s', room: 'engine', kind: 'grille', x: 15.8, y: 42.9, z: 2.4, r: 255, g: 180, b: 96, intensity: 0.78, radius: 9, poolR: 4.0, alpha: 0.12, pulseAmp: 0.14, pulseSpeed: 1.8 },
    /* 主控大厅：中央全息台冷蓝旋转扫描光环 + 外圈 8 组蓝屏地面泛光 */
    { id: 'bridge_holo', room: 'bridge', kind: 'holo', x: 51.9, y: 39.0, z: 3.2, r: 112, g: 208, b: 255, intensity: 0.92, radius: 15, poolR: 9.0, alpha: 0.18, pulseAmp: 0.10, pulseSpeed: 1.6 },
    /* 生态舱：西北弧形玻璃冷青漫射天光 + 南侧培养罐绿液辉光 */
    { id: 'ecosys_skylight', room: 'ecosys', kind: 'skylight', x: 15.8, y: 13.6, z: 4.5, r: 150, g: 232, b: 255, intensity: 0.88, radius: 14, poolR: 8.6, alpha: 0.17, pulseAmp: 0.04, pulseSpeed: 0.7 },
    { id: 'ecosys_tank', room: 'ecosys', kind: 'pulse', x: 29.7, y: 25.0, z: 2.2, r: 116, g: 240, b: 160, intensity: 0.72, radius: 8, poolR: 4.6, alpha: 0.13, pulseAmp: 0.16, pulseSpeed: 1.1 },
    /* 监控室：弧形监控蓝屏向地板投射方向性冷蓝光斑 */
    { id: 'cam_screen', room: 'cam', kind: 'spot', x: 82.6, y: 16.2, z: 3.0, r: 108, g: 194, b: 255, intensity: 0.88, radius: 12, poolR: 8.0, alpha: 0.20, dir: Math.atan2(18.8 - 16.2, 78.5 - 82.6), pulseAmp: 0.05, pulseSpeed: 1.9 },
    /* 医疗间：手术台上方冷白无影灯聚光圈 */
    { id: 'med_surgical', room: 'med', kind: 'surgical', x: 43.0, y: 60.65, z: 3.4, r: 218, g: 246, b: 255, intensity: 0.96, radius: 10, poolR: 4.6, alpha: 0.22, pulseAmp: 0.04, pulseSpeed: 2.0 },
    /* 娱乐室：台球桌上方暖黄吊灯池 + 东侧街机/点唱机微弱彩光 */
    { id: 'fun_pendant_n', room: 'fun', kind: 'pendant', x: 89.7, y: 35.6, z: 2.8, r: 255, g: 214, b: 130, intensity: 0.95, radius: 8, poolR: 3.7, alpha: 0.20, pulseAmp: 0.05, pulseSpeed: 1.1 },
    { id: 'fun_pendant_s', room: 'fun', kind: 'pendant', x: 89.7, y: 44.0, z: 2.8, r: 255, g: 214, b: 130, intensity: 0.95, radius: 8, poolR: 3.7, alpha: 0.20, pulseAmp: 0.05, pulseSpeed: 1.1 },
    { id: 'fun_jukebox', room: 'fun', kind: 'pulse', x: 96.0, y: 39.2, z: 2.2, r: 236, g: 126, b: 255, intensity: 0.65, radius: 6, poolR: 2.8, alpha: 0.12, pulseAmp: 0.18, pulseSpeed: 2.2 },
    { id: 'fun_arcade_g', room: 'fun', kind: 'pulse', x: 95.7, y: 43.1, z: 2.0, r: 120, g: 245, b: 190, intensity: 0.58, radius: 6, poolR: 2.5, alpha: 0.10, pulseAmp: 0.16, pulseSpeed: 2.5 },
    { id: 'fun_arcade_p', room: 'fun', kind: 'pulse', x: 95.7, y: 45.6, z: 2.0, r: 192, g: 132, b: 255, intensity: 0.58, radius: 6, poolR: 2.5, alpha: 0.10, pulseAmp: 0.16, pulseSpeed: 2.3 },
    /* 其余舱室：分区顶光/工作灯，保证 11 舱室均有局域色温 */
    { id: 'warehouse_w', room: 'warehouse', kind: 'pulse', x: 45.5, y: 16.2, z: 4.0, r: 255, g: 206, b: 150, intensity: 0.72, radius: 13, poolR: 6.2, alpha: 0.09, pulseAmp: 0.04, pulseSpeed: 0.9 },
    { id: 'warehouse_e', room: 'warehouse', kind: 'pulse', x: 58.5, y: 20.0, z: 4.0, r: 255, g: 206, b: 150, intensity: 0.72, radius: 13, poolR: 6.2, alpha: 0.09, pulseAmp: 0.04, pulseSpeed: 0.9 },
    { id: 'transit_hall', room: 'transit', kind: 'diffuse', x: 72.4, y: 39.0, z: 3.6, r: 255, g: 224, b: 176, intensity: 0.80, radius: 13, poolR: 7.8, alpha: 0.10, pulseAmp: 0.03, pulseSpeed: 0.8 },
    { id: 'power_breaker', room: 'power', kind: 'pulse', x: 33.6, y: 39.2, z: 2.8, r: 255, g: 176, b: 92, intensity: 0.85, radius: 11, poolR: 6.0, alpha: 0.12, pulseAmp: 0.10, pulseSpeed: 1.2 },
    { id: 'armory_work', room: 'armory', kind: 'diffuse', x: 70.8, y: 61.0, z: 3.8, r: 178, g: 212, b: 245, intensity: 0.82, radius: 13, poolR: 7.0, alpha: 0.11, pulseAmp: 0.03, pulseSpeed: 0.9 },
    { id: 'airlock_beacon', room: 'airlock', kind: 'pulse', x: 20.7, y: 60.9, z: 3.0, r: 130, g: 220, b: 255, intensity: 0.78, radius: 12, poolR: 7.8, alpha: 0.10, pulseAmp: 0.14, pulseSpeed: 1.4 }
  ];

  var renderHooks = {
    traceClipPath: traceOuterHull,
    drawUndercut: drawOuterUndercut,
    drawCorridorRealism: drawDeck2Realism,
    drawForeground: drawDeck2Foreground
  };

  var map2Def = {
    id: 'map2',
    name: '下层工业甲板',
    /* V4.2：Map 2 正式移除社会推理支持，仅对硬核战术与生化娱乐开放 */
    excludedModes: ['trio', 'classic'],
    subtitle: 'DECK 02 · 8K 分块瓦片多边形 11 舱室直连甲板',
    baseImg: 'v4/map2-lit.webp',
    baseTiles: {
      dir: 'map2/tiles',
      cols: 4,
      rows: 3,
      tileWidth: 2048,
      tileHeight: 2048,
      fullWidth: 8192,
      fullHeight: 6144,
      ext: 'webp'
    },
    darkImg: '',
    /* V4.2 收尾：Map 2 底图灰色工业隔墙/外船壳墙视觉厚度 1.6~2.2 米，声明地图级墙半厚封死贴墙插缝 */
    wallHalfThick: 0.85,
    /* V4.2 收尾：下层近景船体背景真源（大厅与局内统一由 SKHullBg 按此加载，缺失时回退默认 space-bg.webp） */
    hullBg: {
      src: 'assets/scene/v4/space-bg-map2.webp',
      scaleMul: 1.18,
      parallax: 1.15,
      maxShiftRatio: 0.065
    },
    previewImg: 'v4/map2-lit.webp',
    packId: 'map2',
    W: W,
    H: H,
    CW: CW,
    cx: CX,
    cy: CY,
    elevatorPad: { room: 'airlock', x: 20.7, y: 60.9, w: 8.6, h: 8.6 },
    scale: { px_per_tile: 56, corridor_w: CW },
    bounds: { w: W, h: H },
    rooms: rooms,
    corridors: corridors,
    doors: doors,
    sharedDoors: sharedDoors,
    throwablesCrossInternalWalls: true,
    outerWalls: outerWalls,
    internalWalls: internalWalls,
    cover: cover,
    points: points,
    pipes: pipes,
    facility: facility,
    walls: walls,
    slantedWalls: slantedWalls,
    decor: decor,
    modeAnchors: modeAnchors,
    lightFixtures: lightFixtures,
    COVER_META: COVER_META,
    renderHooks: renderHooks
  };

  global._SKMapDefs = global._SKMapDefs || [];
  global._SKMapDefs.push(map2Def);

  if (global.SKMaps && typeof global.SKMaps.register === 'function') {
    global.SKMaps.register(map2Def);
  }
})(typeof window !== 'undefined' ? window : globalThis);

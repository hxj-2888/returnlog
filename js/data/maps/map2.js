/* =============================================================
 * SKMap2 · 「同心圆环站」地图定义（深空环轨中继站 · 结构预览版）
 * -------------------------------------------------------------
 * 职责：   1. 定义 Map 2 同心圆环站几何拓扑（60×60，中心 30,30）：
 *             - 三层同心环带：core(0..6) / mid(10..16) / outer(20..26)
 *             - 四向主径向通道：spokes [0, 90, 180, 270]
 *             - 11 个全语义舱室（覆盖 hub/bridge/reactor/medbay/comms/
 *               cargo/armory/dock/engine/quarters/corridor 及 Map1 兼容标签）
 *          2. 生成无死锁正交墙体 walls 与 45° 斜向隔墙 slantedWalls；
 *          3. 声明结构化 modeAnchors 与四档掩体元数据 COVER_META；
 *          4. 纯几何底图渲染（baseImg: null, darkImg: null），零 404。
 * 依赖：   无硬依赖；优先复用 SKMapData.COVER_META，否则内置四档元数据。
 * 对外：   挂载至 window._SKMapDefs，并在 window.SKMaps 就绪时立即注册。
 * ============================================================= */
(function (global) {
  'use strict';

  var W = 60;
  var H = 60;
  var CW = 4;
  var CX = 30;
  var CY = 30;

  var rings = [
    { id: 'core',  rIn: 0,  rOut: 6 },
    { id: 'mid',   rIn: 10, rOut: 16 },
    { id: 'outer', rIn: 20, rOut: 26 }
  ];
  var spokes = [0, 90, 180, 270];

  /* 四档掩体元数据（与 Map 1 完全同源对齐） */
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

  var map1Def = null;
  if (Array.isArray(global._SKMapDefs)) {
    for (var mi = 0; mi < global._SKMapDefs.length; mi++) {
      if (global._SKMapDefs[mi] && global._SKMapDefs[mi].id === 'map1') {
        map1Def = global._SKMapDefs[mi];
        break;
      }
    }
  }

  var COVER_META = (map1Def && map1Def.COVER_META) || Object.freeze({
    corridor_wall:       meta('high',  true,  true,  true,  0,    'armor'),
    bridge_column:       meta('high',  true,  true,  true,  0,    'steel'),
    bridge_table:        meta('low',   true,  false, false, 0.65, 'wood'),
    bridge_chair:        meta('knee',  true,  false, false, 0.85, 'wood'),
    bridge_navconsole:   meta('low',   true,  false, false, 0.65, 'glass'),
    bridge_holoscreen:   meta('glass', true,  false, true,  0,    'glass'),
    power_switchgear:    meta('high',  true,  true,  true,  0,    'steel'),
    power_transformer:   meta('high',  true,  true,  true,  0,    'steel'),
    power_breakerbank:   meta('high',  true,  true,  true,  0,    'steel'),
    power_gauge:         meta('low',   true,  false, false, 0.65, 'glass'),
    cam_screenwall:      meta('glass', true,  false, true,  0,    'glass'),
    cam_servercab:       meta('high',  true,  true,  true,  0,    'glass'),
    cam_opsdesk:         meta('low',   true,  false, false, 0.65, 'glass'),
    cam_codecrack:       meta('low',   true,  false, false, 0.65, 'glass'),
    med_surgery:         meta('low',   true,  false, false, 0.65, 'steel'),
    med_bed:             meta('low',   true,  false, false, 0.65, 'steel'),
    med_medcab:          meta('high',  true,  true,  true,  0,    'glass'),
    med_sterilizer:      meta('high',  true,  true,  true,  0,    'steel'),
    transit_servicecounter: meta('low', true, false, false, 0.65, 'steel'),
    transit_diningtable: meta('low',   true,  false, false, 0.65, 'wood'),
    transit_drinkbar:    meta('low',   true,  false, false, 0.65, 'glass'),
    transit_platecart:   meta('knee',  true,  false, false, 0.85, 'steel'),
    warehouse_rack_west: meta('high',  true,  true,  true,  0,    'armor'),
    warehouse_rack_east: meta('high',  true,  true,  true,  0,    'armor'),
    warehouse_terminal:  meta('low',   true,  false, false, 0.65, 'glass'),
    warehouse_pallet:    meta('low',   true,  false, false, 0.65, 'wood'),
    armory_gunrack:      meta('high',  true,  true,  true,  0,    'armor'),
    armory_workbench:    meta('low',   true,  false, false, 0.65, 'armor'),
    armory_ammocrate:    meta('low',   true,  false, false, 0.65, 'wood'),
    armory_issuedesk:    meta('low',   true,  false, false, 0.65, 'wood'),
    engine_reactor:      meta('high',  true,  true,  true,  0,    'armor'),
    engine_cylinder:     meta('high',  true,  true,  true,  0,    'steel'),
    engine_toolbench:    meta('low',   true,  false, false, 0.65, 'steel'),
    engine_fusepanel:    meta('low',   true,  false, false, 0.65, 'steel'),
    airlock_hatch:       meta('high',  true,  true,  true,  0,    'armor'),
    airlock_manifold:    meta('high',  true,  true,  true,  0,    'armor'),
    airlock_tank:        meta('high',  true,  true,  true,  0,    'steel'),
    airlock_console:     meta('low',   true,  false, false, 0.65, 'glass'),
    airlock_vent:        meta('knee',  false, false, false, 0.85, 'steel'),
    ecosys_tree:         meta('knee',  true,  false, false, 0.85, 'wood'),
    ecosys_tank:         meta('glass', true,  false, true,  0,    'glass'),
    ecosys_growrack:     meta('high',  true,  true,  true,  0,    'wood'),
    ecosys_oxygen:       meta('high',  true,  true,  true,  0,    'steel'),
    fun_gametable:       meta('low',   true,  false, false, 0.65, 'wood'),
    fun_arcade:          meta('high',  true,  true,  true,  0,    'glass'),
    fun_jukebox:         meta('high',  true,  true,  true,  0,    'glass'),
    fun_stool:           meta('knee',  true,  false, false, 0.85, 'wood')
  });

  /* 11 舱室定义：Core (1) + Mid Ring (4) + Outer Ring (6) */
  var rooms = [
    {
      id: 'bridge',
      name: '核心反应枢纽',
      ring: 'core',
      cls: '超大',
      light: 'bright',
      cut: 3,
      tags: ['hub', 'bridge', 'core'],
      rect: [24, 24, 12, 12],
      doors: [['t', 30], ['r', 30], ['b', 30], ['l', 30]],
      poly: [[27, 24], [33, 24], [36, 27], [36, 33], [33, 36], [27, 36], [24, 33], [24, 27]],
      area: 126,
      label: [30, 30]
    },
    {
      id: 'power',
      name: '主反应堆室',
      ring: 'mid',
      cls: '中',
      light: 'dark',
      cut: 2,
      tags: ['reactor', 'power'],
      rect: [16, 16, 9, 9],
      doors: [['r', 19], ['b', 19]],
      poly: [[19, 16], [25, 16], [25, 22], [22, 25], [16, 25], [16, 19]],
      area: 72,
      label: [20.5, 20.5]
    },
    {
      id: 'cam',
      name: '深空通讯中枢',
      ring: 'mid',
      cls: '中',
      light: 'bright',
      cut: 2,
      tags: ['comms', 'cam'],
      rect: [35, 16, 9, 9],
      doors: [['l', 19], ['b', 41]],
      poly: [[35, 16], [41, 16], [44, 19], [44, 25], [38, 25], [35, 22]],
      area: 72,
      label: [39.5, 20.5]
    },
    {
      id: 'med',
      name: '环形医疗舱',
      ring: 'mid',
      cls: '中',
      light: 'bright',
      cut: 2,
      tags: ['medbay', 'med'],
      rect: [35, 35, 9, 9],
      doors: [['l', 41], ['t', 41]],
      poly: [[38, 35], [44, 35], [44, 41], [41, 44], [35, 44], [35, 38]],
      area: 72,
      label: [39.5, 39.5]
    },
    {
      id: 'transit',
      name: '环廊中转厅',
      ring: 'mid',
      cls: '中',
      light: 'bright',
      cut: 2,
      tags: ['corridor', 'transit'],
      rect: [16, 35, 9, 9],
      doors: [['r', 41], ['t', 19]],
      poly: [[16, 35], [22, 35], [25, 38], [25, 44], [19, 44], [16, 41]],
      area: 72,
      label: [20.5, 39.5]
    },
    {
      id: 'warehouse',
      name: '外环货运甲板',
      ring: 'outer',
      cls: '大',
      light: 'bright',
      cut: 2,
      tags: ['cargo', 'warehouse'],
      rect: [22, 4, 16, 7],
      doors: [['b', 30], ['l', 8.5], ['r', 8.5]],
      poly: [[24, 4], [36, 4], [38, 6], [38, 11], [22, 11], [22, 6]],
      area: 108,
      label: [30, 7.5]
    },
    {
      id: 'armory',
      name: '外环军械库',
      ring: 'outer',
      cls: '大',
      light: 'bright',
      cut: 2,
      tags: ['armory'],
      rect: [49, 22, 7, 16],
      doors: [['l', 30], ['t', 51.5], ['b', 51.5]],
      poly: [[49, 22], [54, 22], [56, 24], [56, 36], [54, 38], [49, 38]],
      area: 108,
      label: [52.5, 30]
    },
    {
      id: 'engine',
      name: '环轨推进引擎',
      ring: 'outer',
      cls: '大',
      light: 'dark',
      cut: 2,
      tags: ['engine'],
      rect: [22, 49, 16, 7],
      doors: [['t', 30], ['l', 51.5], ['r', 51.5]],
      poly: [[22, 49], [38, 49], [38, 54], [36, 56], [24, 56], [22, 54]],
      area: 108,
      label: [30, 52.5]
    },
    {
      id: 'airlock',
      name: '轨道对接气闸',
      ring: 'outer',
      cls: '大',
      light: 'bright',
      cut: 2,
      tags: ['dock', 'airlock'],
      rect: [4, 22, 7, 16],
      doors: [['r', 30], ['t', 8.5], ['b', 8.5]],
      poly: [[6, 22], [11, 22], [11, 38], [6, 38], [4, 36], [4, 24]],
      area: 108,
      label: [7.5, 30]
    },
    {
      id: 'ecosys',
      name: '生态维生环舱',
      ring: 'outer',
      cls: '中',
      light: 'bright',
      cut: 2,
      tags: ['ecosys'],
      rect: [8, 8, 10, 10],
      doors: [['r', 11], ['b', 11]],
      poly: [[12, 8], [18, 8], [18, 14], [14, 18], [8, 18], [8, 12]],
      area: 84,
      label: [12.5, 12.5]
    },
    {
      id: 'fun',
      name: '船员休整舱',
      ring: 'outer',
      cls: '中',
      light: 'bright',
      cut: 2,
      tags: ['quarters', 'fun'],
      rect: [42, 42, 10, 10],
      doors: [['t', 49], ['l', 49]],
      poly: [[46, 42], [52, 42], [52, 48], [48, 52], [42, 52], [42, 46]],
      area: 84,
      label: [47.5, 47.5]
    }
  ];

  /* 14 条走廊：4 条径向主干道 + 4 条中环连廊 + 6 条外环连廊 */
  var corridors = [
    /* 4 主径向通道（spokes: 270, 0, 90, 180） */
    { id: 'sp_n', a: 'bridge', b: 'warehouse', pts: [[30, 24], [30, 11]], w: 4 },
    { id: 'sp_e', a: 'bridge', b: 'armory',    pts: [[36, 30], [49, 30]], w: 4 },
    { id: 'sp_s', a: 'bridge', b: 'engine',    pts: [[30, 36], [30, 49]], w: 4 },
    { id: 'sp_w', a: 'bridge', b: 'airlock',   pts: [[24, 30], [11, 30]], w: 4 },

    /* 中环连廊（与 4 条主干道在 (30,19), (41,30), (30,41), (19,30) 十字贯通） */
    { id: 'mid_n', a: 'power',   b: 'cam',     pts: [[25, 19], [35, 19]], w: 3.6 },
    { id: 'mid_e', a: 'cam',     b: 'med',     pts: [[41, 25], [41, 35]], w: 3.6 },
    { id: 'mid_s', a: 'med',     b: 'transit', pts: [[35, 41], [25, 41]], w: 3.6 },
    { id: 'mid_w', a: 'transit', b: 'power',   pts: [[19, 35], [19, 25]], w: 3.6 },

    /* 外环连廊（含 NW / SE 短折连接与 NE / SW 45° 八边形环廊） */
    { id: 'out_nw1', a: 'warehouse', b: 'ecosys',  pts: [[22, 8.5], [20.5, 8.5], [19.5, 11], [18, 11]], w: 3.2 },
    { id: 'out_nw2', a: 'ecosys',    b: 'airlock', pts: [[11, 18], [11, 19.5], [8.5, 20.5], [8.5, 22]], w: 3.2 },
    { id: 'out_ne',  a: 'warehouse', b: 'armory',  pts: [[38, 8.5], [44, 8.5], [51.5, 16], [51.5, 22]], w: 3.4 },
    { id: 'out_se1', a: 'armory',    b: 'fun',     pts: [[51.5, 38], [51.5, 39.5], [49, 40.5], [49, 42]], w: 3.2 },
    { id: 'out_se2', a: 'fun',       b: 'engine',  pts: [[42, 49], [40.5, 49], [39.5, 51.5], [38, 51.5]], w: 3.2 },
    { id: 'out_sw',  a: 'airlock',   b: 'engine',  pts: [[8.5, 38], [8.5, 44], [16, 51.5], [22, 51.5]], w: 3.4 }
  ];

  /* 门位清单（与 SKShipSys.buildDoors 1:1 对齐） */
  var doors = [];
  (function buildDoorList() {
    for (var ci = 0; ci < corridors.length; ci++) {
      var c = corridors[ci];
      var ends = [[0, c.a], [c.pts.length - 1, c.b]];
      for (var ei = 0; ei < ends.length; ei++) {
        var idx = ends[ei][0], rid = ends[ei][1];
        var rm = null;
        for (var ri = 0; ri < rooms.length; ri++) {
          if (rooms[ri].id === rid) { rm = rooms[ri]; break; }
        }
        if (!rm) continue;
        var p = c.pts[idx];
        var best = null, bd = 1e9;
        for (var di = 0; di < rm.doors.length; di++) {
          var d = rm.doors[di];
          var horiz = (d[0] === 't' || d[0] === 'b');
          var dd = horiz
            ? (Math.abs(p[1] - (d[0] === 't' ? rm.rect[1] : rm.rect[1] + rm.rect[3])) < 0.02 ? Math.abs(d[1] - p[0]) : 1e9)
            : (Math.abs(p[0] - (d[0] === 'l' ? rm.rect[0] : rm.rect[0] + rm.rect[2])) < 0.02 ? Math.abs(d[1] - p[1]) : 1e9);
          if (dd < bd) { bd = dd; best = d; }
        }
        if (!best) continue;
        var isH = (best[0] === 't' || best[0] === 'b');
        var dx = isH ? best[1] : (best[0] === 'l' ? rm.rect[0] : rm.rect[0] + rm.rect[2]);
        var dy = isH ? (best[0] === 't' ? rm.rect[1] : rm.rect[1] + rm.rect[3]) : best[1];
        doors.push({ id: c.id + ':' + rid, corridor: c.id, room: rid, x: dx, y: dy, horiz: isH, w: 1.8 });
      }
    }
  })();

  /* 由舱室边界（扣开门洞 ±0.9 格）与走廊外缘（扣开十字交叉口）生成 walls 与 45° slantedWalls */
  var walls = [];
  var slantedWalls = [];
  (function buildWalls() {
    var DOOR_HALF = 0.9;
    var r3 = function (v) { return Math.round(v * 1000) / 1000; };

    function pushWallSeg(ax, ay, bx, by) {
      if (Math.hypot(bx - ax, by - ay) < 0.05) return;
      var seg = [[r3(ax), r3(ay)], [r3(bx), r3(by)]];
      if (Math.abs(ax - bx) > 1e-4 && Math.abs(ay - by) > 1e-4) {
        slantedWalls.push(seg);
      } else {
        walls.push(seg);
      }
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

    /* 1. 舱室四壁与 45° 斜向切角壁 */
    for (var ri = 0; ri < rooms.length; ri++) {
      var r = rooms[ri];
      var poly = r.poly;
      for (var ei = 0; ei < poly.length; ei++) {
        var p1 = poly[ei], p2 = poly[(ei + 1) % poly.length];
        var ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1];
        if (Math.abs(ay - by) < 1e-4) {
          var gapsH = [];
          for (var di = 0; di < r.doors.length; di++) {
            var d = r.doors[di];
            if ((d[0] === 't' && Math.abs(ay - r.rect[1]) < 0.02) ||
                (d[0] === 'b' && Math.abs(ay - (r.rect[1] + r.rect[3])) < 0.02)) {
              gapsH.push([d[1] - DOOR_HALF, d[1] + DOOR_HALF]);
            }
          }
          splitByGaps(ax, bx, gapsH, function (s0, s1) { pushWallSeg(s0, ay, s1, ay); });
        } else if (Math.abs(ax - bx) < 1e-4) {
          var gapsV = [];
          for (var dj = 0; dj < r.doors.length; dj++) {
            var dv = r.doors[dj];
            if ((dv[0] === 'l' && Math.abs(ax - r.rect[0]) < 0.02) ||
                (dv[0] === 'r' && Math.abs(ax - (r.rect[0] + r.rect[2])) < 0.02)) {
              gapsV.push([dv[1] - DOOR_HALF, dv[1] + DOOR_HALF]);
            }
          }
          splitByGaps(ay, by, gapsV, function (s0, s1) { pushWallSeg(ax, s0, ax, s1); });
        } else {
          pushWallSeg(ax, ay, bx, by);
        }
      }
    }

    /* 2. 走廊侧壁（含斜接转角与中环-主干十字路口开窗） */
    function miterEnd(sA, sB, sign, hw) {
      var px = sA.b[0], py = sA.b[1];
      var ax = px + sA.nx * hw * sign, ay = py + sA.ny * hw * sign;
      var bx = px + sB.nx * hw * sign, by = py + sB.ny * hw * sign;
      var det = sA.ux * sB.uy - sA.uy * sB.ux;
      if (Math.abs(det) < 1e-6) return [px + sA.nx * hw * sign, py + sA.ny * hw * sign];
      var t = ((bx - ax) * sB.uy - (by - ay) * sB.ux) / det;
      return [ax + t * sA.ux, ay + t * sA.uy];
    }

    var crossGaps = {
      sp_n: [[17.2, 20.8]], sp_s: [[39.2, 42.8]],
      sp_e: [[39.2, 42.8]], sp_w: [[17.2, 20.8]],
      mid_n: [[28, 32]], mid_s: [[28, 32]],
      mid_e: [[28, 32]], mid_w: [[28, 32]]
    };

    for (var ci = 0; ci < corridors.length; ci++) {
      var c = corridors[ci];
      var hw = (c.w || CW) * 0.5;
      var segs = [];
      for (var pi = 0; pi < c.pts.length - 1; pi++) {
        var pa = c.pts[pi], pb = c.pts[pi + 1];
        var dx = pb[0] - pa[0], dy = pb[1] - pa[1];
        var len = Math.hypot(dx, dy) || 1;
        segs.push({ a: pa, b: pb, ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len });
      }
      var leftPts = [[segs[0].a[0] - segs[0].nx * hw, segs[0].a[1] - segs[0].ny * hw]];
      var rightPts = [[segs[0].a[0] + segs[0].nx * hw, segs[0].a[1] + segs[0].ny * hw]];
      for (var si = 0; si < segs.length - 1; si++) {
        leftPts.push(miterEnd(segs[si], segs[si + 1], -1, hw));
        rightPts.push(miterEnd(segs[si], segs[si + 1], 1, hw));
      }
      var sLast = segs[segs.length - 1];
      leftPts.push([sLast.b[0] - sLast.nx * hw, sLast.b[1] - sLast.ny * hw]);
      rightPts.push([sLast.b[0] + sLast.nx * hw, sLast.b[1] + sLast.ny * hw]);

      var gaps = crossGaps[c.id] || [];
      var sides = [leftPts, rightPts];
      for (var sideIdx = 0; sideIdx < sides.length; sideIdx++) {
        var chain = sides[sideIdx];
        for (var ki = 0; ki < chain.length - 1; ki++) {
          var q1 = chain[ki], q2 = chain[ki + 1];
          if (gaps.length && Math.abs(q1[1] - q2[1]) < 1e-4) {
            splitByGaps(q1[0], q2[0], gaps, function (s0, s1) { pushWallSeg(s0, q1[1], s1, q1[1]); });
          } else if (gaps.length && Math.abs(q1[0] - q2[0]) < 1e-4) {
            splitByGaps(q1[1], q2[1], gaps, function (s0, s1) { pushWallSeg(q1[0], s0, q1[0], s1); });
          } else {
            pushWallSeg(q1[0], q1[1], q2[0], q2[1]);
          }
        }
      }
    }

    /* 3. 中枢核心防线 45° 斜向战术掩体墙（适配 SKGeo.rayHitsSlantedWalls 掩体视线测试） */
    slantedWalls.push([[25.2, 27.6], [26.4, 26.4]]);
    slantedWalls.push([[33.6, 26.4], [34.8, 27.6]]);
    slantedWalls.push([[34.8, 32.4], [33.6, 33.6]]);
    slantedWalls.push([[26.4, 33.6], [25.2, 32.4]]);
  })();

  /* 掩体布局：四档实体家具与核心圆桌，保证门道畅通 */
  var cover = [
    /* bridge（核心反应枢纽） */
    { room: 'bridge', x: 28.6, y: 28.6, w: 2.8, h: 2.8, kind: 'bridge_table', label: '核心圆桌', tier: 'anchor' },
    { room: 'bridge', x: 26.6, y: 26.6, w: 1.0, h: 1.0, kind: 'bridge_column', label: '结构柱', tier: 'mid' },
    { room: 'bridge', x: 32.4, y: 26.6, w: 1.0, h: 1.0, kind: 'bridge_column', label: '结构柱', tier: 'mid' },
    { room: 'bridge', x: 26.6, y: 32.4, w: 1.0, h: 1.0, kind: 'bridge_column', label: '结构柱', tier: 'mid' },
    { room: 'bridge', x: 32.4, y: 32.4, w: 1.0, h: 1.0, kind: 'bridge_column', label: '结构柱', tier: 'mid' },
    { room: 'bridge', x: 29.6, y: 27.4, w: 0.8, h: 0.8, kind: 'bridge_chair', label: '议席', tier: 'accent' },
    { room: 'bridge', x: 31.8, y: 29.6, w: 0.8, h: 0.8, kind: 'bridge_chair', label: '议席', tier: 'accent' },
    { room: 'bridge', x: 29.6, y: 31.8, w: 0.8, h: 0.8, kind: 'bridge_chair', label: '议席', tier: 'accent' },
    { room: 'bridge', x: 27.4, y: 29.6, w: 0.8, h: 0.8, kind: 'bridge_chair', label: '议席', tier: 'accent' },
    { room: 'bridge', x: 26.6, y: 24.4, w: 1.8, h: 0.9, kind: 'bridge_navconsole', label: '导航台', tier: 'mid' },
    { room: 'bridge', x: 31.6, y: 34.7, w: 1.8, h: 0.9, kind: 'bridge_holoscreen', label: '全息屏', tier: 'mid' },

    /* power（主反应堆室） */
    { room: 'power', x: 19.4, y: 16.4, w: 2.4, h: 1.4, kind: 'power_switchgear', label: '反应电控柜', tier: 'anchor' },
    { room: 'power', x: 16.4, y: 19.6, w: 1.6, h: 1.8, kind: 'power_transformer', label: '主变压器', tier: 'mid' },
    { room: 'power', x: 20.2, y: 21.6, w: 2.0, h: 1.3, kind: 'power_breakerbank', label: '电闸组', tier: 'mid' },
    { room: 'power', x: 18.2, y: 19.8, w: 1.0, h: 0.8, kind: 'power_gauge', label: '巡检仪表', tier: 'accent' },

    /* cam（深空通讯中枢） */
    { room: 'cam', x: 37.5, y: 16.4, w: 3.0, h: 1.2, kind: 'cam_screenwall', label: '监控墙', tier: 'anchor' },
    { room: 'cam', x: 42.2, y: 19.6, w: 1.4, h: 2.0, kind: 'cam_servercab', label: '通讯机柜', tier: 'mid' },
    { room: 'cam', x: 38.6, y: 20.4, w: 2.4, h: 1.4, kind: 'cam_opsdesk', label: '通讯主控台', tier: 'mid' },
    { room: 'cam', x: 35.5, y: 16.5, w: 1.5, h: 1.2, kind: 'cam_codecrack', label: '译码柜', tier: 'accent' },

    /* med（环形医疗舱） */
    { room: 'med', x: 38.6, y: 38.6, w: 2.8, h: 1.6, kind: 'med_surgery', label: '手术台', tier: 'anchor' },
    { room: 'med', x: 41.8, y: 36.2, w: 1.8, h: 2.2, kind: 'med_bed', label: '医疗床', tier: 'mid' },
    { room: 'med', x: 36.0, y: 42.4, w: 2.2, h: 1.2, kind: 'med_medcab', label: '药柜', tier: 'mid' },
    { room: 'med', x: 39.0, y: 42.4, w: 1.8, h: 1.2, kind: 'med_sterilizer', label: '消毒柜', tier: 'mid' },

    /* transit（环廊中转厅） */
    { room: 'transit', x: 16.5, y: 38.2, w: 1.6, h: 2.2, kind: 'transit_servicecounter', label: '中转补给台', tier: 'mid' },
    { room: 'transit', x: 20.2, y: 38.6, w: 2.4, h: 1.6, kind: 'transit_diningtable', label: '休整餐桌', tier: 'mid' },
    { room: 'transit', x: 19.2, y: 42.2, w: 1.6, h: 1.3, kind: 'transit_drinkbar', label: '饮料机', tier: 'anchor' },
    { room: 'transit', x: 22.2, y: 42.2, w: 1.4, h: 1.2, kind: 'transit_platecart', label: '物资推车', tier: 'accent' },

    /* warehouse（外环货运甲板） */
    { room: 'warehouse', x: 24.5, y: 4.6, w: 1.4, h: 4.2, kind: 'warehouse_rack_west', label: '西区货架①', tier: 'anchor' },
    { room: 'warehouse', x: 27.2, y: 4.6, w: 1.4, h: 4.2, kind: 'warehouse_rack_west', label: '西区货架②', tier: 'anchor' },
    { room: 'warehouse', x: 31.4, y: 4.6, w: 1.4, h: 4.2, kind: 'warehouse_rack_east', label: '东区货架③', tier: 'anchor' },
    { room: 'warehouse', x: 34.1, y: 4.6, w: 1.4, h: 4.2, kind: 'warehouse_rack_east', label: '东区货架④', tier: 'anchor' },
    { room: 'warehouse', x: 29.0, y: 4.6, w: 2.0, h: 1.2, kind: 'warehouse_terminal', label: '货运终端', tier: 'mid' },
    { room: 'warehouse', x: 23.0, y: 6.6, w: 1.0, h: 1.0, kind: 'warehouse_pallet', label: '货盘', tier: 'accent' },
    { room: 'warehouse', x: 36.0, y: 6.6, w: 1.0, h: 1.0, kind: 'warehouse_pallet', label: '货盘', tier: 'accent' },

    /* armory（外环军械库） */
    { room: 'armory', x: 54.0, y: 24.8, w: 1.4, h: 3.6, kind: 'armory_gunrack', label: '北侧枪架', tier: 'anchor' },
    { room: 'armory', x: 54.0, y: 31.6, w: 1.4, h: 3.6, kind: 'armory_gunrack', label: '南侧枪架', tier: 'anchor' },
    { room: 'armory', x: 51.0, y: 26.0, w: 1.6, h: 2.0, kind: 'armory_workbench', label: '整备台', tier: 'anchor' },
    { room: 'armory', x: 51.0, y: 32.0, w: 1.6, h: 2.0, kind: 'armory_ammocrate', label: '弹药箱', tier: 'mid' },
    { room: 'armory', x: 49.5, y: 24.4, w: 1.3, h: 1.6, kind: 'armory_issuedesk', label: '发放台', tier: 'mid' },

    /* engine（环轨推进引擎） */
    { room: 'engine', x: 28.6, y: 52.8, w: 2.8, h: 2.4, kind: 'engine_reactor', label: '主推进核', tier: 'anchor' },
    { room: 'engine', x: 24.5, y: 51.8, w: 2.2, h: 2.4, kind: 'engine_cylinder', label: '左推进缸', tier: 'mid' },
    { room: 'engine', x: 33.3, y: 51.8, w: 2.2, h: 2.4, kind: 'engine_cylinder', label: '右推进缸', tier: 'mid' },
    { room: 'engine', x: 26.2, y: 49.5, w: 2.0, h: 1.2, kind: 'engine_toolbench', label: '工具台', tier: 'accent' },
    { room: 'engine', x: 32.0, y: 49.5, w: 1.6, h: 1.1, kind: 'engine_fusepanel', label: '保险盘', tier: 'accent' },

    /* airlock（轨道对接气闸） */
    { room: 'airlock', x: 4.4, y: 28.4, w: 0.8, h: 3.2, kind: 'airlock_hatch', label: '对接外门', tier: 'anchor' },
    { room: 'airlock', x: 6.4, y: 24.8, w: 2.6, h: 1.6, kind: 'airlock_manifold', label: '气压罐组', tier: 'anchor' },
    { room: 'airlock', x: 6.4, y: 33.6, w: 2.4, h: 1.6, kind: 'airlock_tank', label: '缓冲罐', tier: 'mid' },
    { room: 'airlock', x: 6.4, y: 29.3, w: 1.2, h: 1.4, kind: 'airlock_console', label: '值班台', tier: 'accent' },
    { room: 'airlock', x: 9.4, y: 26.2, w: 1.0, h: 1.0, kind: 'airlock_vent', label: '地栅格', tier: 'accent' },

    /* ecosys（生态维生环舱） */
    { room: 'ecosys', x: 11.8, y: 11.8, w: 2.2, h: 2.2, kind: 'ecosys_tree', label: '生态巨树', tier: 'anchor' },
    { room: 'ecosys', x: 14.8, y: 8.6,  w: 2.0, h: 1.6, kind: 'ecosys_tank', label: '培养罐', tier: 'mid' },
    { room: 'ecosys', x: 8.6,  y: 14.4, w: 1.6, h: 2.2, kind: 'ecosys_growrack', label: '育苗架', tier: 'mid' },
    { room: 'ecosys', x: 10.2, y: 10.0, w: 1.2, h: 1.2, kind: 'ecosys_oxygen', label: '氧气循环柱', tier: 'mid' },

    /* fun（船员休整舱） */
    { room: 'fun', x: 46.2, y: 46.2, w: 2.4, h: 1.6, kind: 'fun_gametable', label: '休闲桌', tier: 'mid' },
    { room: 'fun', x: 49.6, y: 44.6, w: 1.8, h: 2.0, kind: 'fun_arcade', label: '模拟舱', tier: 'mid' },
    { room: 'fun', x: 43.8, y: 49.4, w: 1.6, h: 1.6, kind: 'fun_jukebox', label: '点唱机', tier: 'anchor' },
    { room: 'fun', x: 45.2, y: 46.5, w: 0.8, h: 0.8, kind: 'fun_stool', label: '座椅', tier: 'accent' },
    { room: 'fun', x: 48.8, y: 46.5, w: 0.8, h: 0.8, kind: 'fun_stool', label: '座椅', tier: 'accent' }
  ];

  /* 22 个任务点（覆盖 10 个非中枢舱室，含 hard 与 normal） */
  var points = [
    { room: 'power',     x: 20.6, y: 18.4, kind: 'hard',   label: '堆芯稳压', dur: 12 },
    { room: 'power',     x: 18.5, y: 22.2, kind: 'normal', label: '辅路巡检', dur: 6 },
    { room: 'cam',       x: 39.0, y: 18.3, kind: 'hard',   label: '深空阵列校准', dur: 11 },
    { room: 'cam',       x: 41.4, y: 22.6, kind: 'normal', label: '信道译码', dur: 7 },
    { room: 'med',       x: 40.0, y: 37.6, kind: 'hard',   label: '手术台自检', dur: 9 },
    { room: 'med',       x: 37.2, y: 41.6, kind: 'normal', label: '药剂补充', dur: 5 },
    { room: 'transit',   x: 18.6, y: 39.4, kind: 'normal', label: '中转物资清点', dur: 6 },
    { room: 'transit',   x: 21.4, y: 41.2, kind: 'normal', label: '环廊配餐', dur: 5 },
    { room: 'warehouse', x: 26.4, y: 8.8,  kind: 'normal', label: '西区盘点', dur: 6 },
    { room: 'warehouse', x: 33.4, y: 8.8,  kind: 'normal', label: '东区封条', dur: 6 },
    { room: 'warehouse', x: 30.0, y: 6.8,  kind: 'hard',   label: '出库核验', dur: 10 },
    { room: 'armory',    x: 53.2, y: 26.8, kind: 'hard',   label: '武器架校准', dur: 11 },
    { room: 'armory',    x: 50.2, y: 34.4, kind: 'normal', label: '弹药装箱', dur: 6 },
    { room: 'engine',    x: 27.4, y: 53.0, kind: 'hard',   label: '推进核同步', dur: 12 },
    { room: 'engine',    x: 32.8, y: 52.4, kind: 'normal', label: '缸体泄压', dur: 7 },
    { room: 'airlock',   x: 5.8,  y: 30.0, kind: 'normal', label: '外门气密', dur: 6 },
    { room: 'airlock',   x: 8.2,  y: 32.4, kind: 'hard',   label: '舱压均衡', dur: 10 },
    { room: 'ecosys',    x: 14.4, y: 12.2, kind: 'hard',   label: '氧气循环', dur: 10 },
    { room: 'ecosys',    x: 11.2, y: 15.8, kind: 'normal', label: '育苗补液', dur: 6 },
    { room: 'fun',       x: 46.8, y: 44.4, kind: 'normal', label: '休整调度板', dur: 6 },
    { room: 'fun',       x: 46.8, y: 49.4, kind: 'normal', label: '声学终端', dur: 7 }
  ];

  /* 11 舱室地道管道口 */
  var pipes = [
    { room: 'bridge',    x: 33.8, y: 30.0 },
    { room: 'power',     x: 17.6, y: 23.4 },
    { room: 'cam',       x: 42.4, y: 23.4 },
    { room: 'med',       x: 42.4, y: 41.6 },
    { room: 'transit',   x: 17.2, y: 36.2 },
    { room: 'warehouse', x: 36.4, y: 5.6 },
    { room: 'armory',    x: 52.4, y: 23.6 },
    { room: 'engine',    x: 23.6, y: 54.4 },
    { room: 'airlock',   x: 9.6,  y: 23.6 },
    { room: 'ecosys',    x: 16.4, y: 12.4 },
    { room: 'fun',       x: 50.2, y: 48.8 }
  ];

  /* 船载设施（电闸 / 医疗机 / 保安巡逻 / 补给 / 监控） */
  var facility = [
    { kind: 'breaker', room: 'power', x: 21.2, y: 20.6, label: '电闸' },
    { kind: 'medbot',  room: 'med',   x: 37.0, y: 39.2, label: '医疗无人机' },
    {
      kind: 'secbot', room: 'armory', x: 52.8, y: 30.0, label: '保安机器人',
      patrol: [[50.2, 23.6], [53.4, 23.6], [53.4, 36.4], [50.2, 36.4]]
    },
    { kind: 'supply', item: 'ammo', room: 'armory', x: 53.2, y: 29.2, label: '军械补给点' },
    { kind: 'supply', item: 'med',  room: 'med',    x: 41.6, y: 41.8, label: '医疗补给点' },
    { kind: 'monitor', room: 'cam', x: 39.8, y: 22.4, label: '监控台' }
  ];

  var decor = [
    { room: 'bridge', x: 24.8, y: 28.0, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'power',  x: 16.6, y: 18.6, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'cam',    x: 43.2, y: 18.6, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'med',    x: 43.2, y: 35.6, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'ecosys', x: 13.0, y: 9.2,  w: 1.2, h: 0.8, kind: 'seedtray', label: '育苗盘' },
    { room: 'fun',    x: 48.2, y: 49.4, w: 1.2, h: 0.8, kind: 'plate_stack', label: '补给盘' }
  ];

  /* 结构化模式语义锚点（全部模式零硬编码） */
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
      hotspotPool: ['bridge', 'armory', 'med', 'fun', 'ecosys', 'warehouse', 'airlock'],
      routeBans: [
        ['bridge', 'transit'], ['armory', 'med'], ['med', 'armory'],
        ['warehouse', 'bridge'], ['fun', 'armory'], ['airlock', 'ecosys'], ['airlock', 'med']
      ],
      seCluster: ['med', 'armory', 'fun'],
      zones: {
        bridge:    { poly: [[25.6, 25.6], [34.4, 25.6], [34.4, 34.4], [25.6, 34.4]] },
        armory:    { poly: [[49.6, 23.2], [55.2, 23.2], [55.2, 36.8], [49.6, 36.8]] },
        med:       { poly: [[35.6, 35.6], [43.4, 35.6], [43.4, 43.4], [35.6, 43.4]] },
        fun:       { poly: [[42.8, 42.8], [51.2, 42.8], [51.2, 51.2], [42.8, 51.2]] },
        ecosys:    { poly: [[8.8,  8.8],  [17.2, 8.8],  [17.2, 17.2], [8.8,  17.2]] },
        warehouse: { poly: [[23.2, 4.6],  [36.8, 4.6],  [36.8, 10.4], [23.2, 10.4]] },
        airlock:   { poly: [[4.8,  23.2], [10.4, 23.2], [10.4, 36.8], [4.8,  36.8]] }
      },
      spawns: {
        bridge:    { good: { room: 'transit',   x: 19.6, y: 37.2, r: 2.0 }, bad: { room: 'warehouse', x: 30.0, y: 7.4,  r: 2.0 } },
        armory:    { good: { room: 'med',       x: 37.4, y: 37.4, r: 2.0 }, bad: { room: 'cam',       x: 40.6, y: 18.6, r: 2.0 } },
        med:       { good: { room: 'transit',   x: 22.8, y: 40.4, r: 2.0 }, bad: { room: 'armory',    x: 50.2, y: 30.0, r: 2.0 } },
        fun:       { good: { room: 'armory',    x: 50.2, y: 34.8, r: 2.0 }, bad: { room: 'cam',       x: 40.6, y: 18.6, r: 2.0 } },
        ecosys:    { good: { room: 'power',     x: 22.8, y: 18.4, r: 2.0 }, bad: { room: 'engine',    x: 27.6, y: 51.0, r: 2.0 } },
        warehouse: { good: { room: 'warehouse', x: 36.2, y: 8.8,  r: 2.0 }, bad: { room: 'bridge',    x: 26.0, y: 30.0, r: 2.0 } },
        airlock:   { good: { room: 'ecosys',    x: 14.4, y: 11.4, r: 2.0 }, bad: { room: 'med',       x: 37.4, y: 40.8, r: 2.0 } }
      },
      openSpawns: {
        bridge:    { A: { room: 'warehouse', x: 26.6, y: 9.2,  r: 2.2 }, B: { room: 'transit', x: 22.8, y: 40.4, r: 2.2 } },
        armory:    { A: { room: 'fun',       x: 47.4, y: 44.4, r: 2.2 }, B: { room: 'med',     x: 37.4, y: 37.4, r: 2.2 } },
        med:       { A: { room: 'transit',   x: 22.8, y: 40.4, r: 2.2 }, B: { room: 'armory',  x: 50.2, y: 30.0, r: 2.2 } },
        fun:       { A: { room: 'cam',       x: 41.0, y: 22.6, r: 2.2 }, B: { room: 'armory',  x: 50.2, y: 34.8, r: 2.2 } },
        ecosys:    { A: { room: 'engine',    x: 27.6, y: 51.0, r: 2.2 }, B: { room: 'power',   x: 22.8, y: 18.4, r: 2.2 } },
        warehouse: { A: { room: 'warehouse', x: 36.2, y: 8.8,  r: 2.2 }, B: { room: 'bridge',  x: 26.0, y: 30.0, r: 2.2 } },
        airlock:   { A: { room: 'med',       x: 37.4, y: 40.8, r: 2.2 }, B: { room: 'ecosys',  x: 14.4, y: 11.4, r: 2.2 } }
      }
    },
    demolition: {
      sites: [
        { key: 'A', room: 'ecosys', roomTag: 'ecosys', label: 'A 点 · 生态维生环舱', coverKind: 'ecosys_tree' },
        { key: 'B', room: 'cam',    roomTag: 'comms',  label: 'B 点 · 深空通讯中枢', coverKind: 'cam_screenwall' }
      ],
      defSpawnRoom: 'warehouse',
      atkSpawnRoom: 'armory',
      midRoom: 'transit'
    },
    spawn: {
      hubRoom: 'bridge',
      blue: { room: 'warehouse', roomTag: 'cargo',  x: 30.0, y: 7.4,  r: 2.2 },
      red:  { room: 'armory',    roomTag: 'armory', x: 50.2, y: 30.0, r: 2.2 },
      escort: {
        startRoom: 'bridge',
        startPoint: { x: 26.0, y: 30.0 },
        ambushPoint: { room: 'warehouse', x: 26.4, y: 9.2 },
        waypoints: ['bridge', 'warehouse', 'cam', 'armory', 'fun', 'engine', 'airlock', 'ecosys', 'power', 'bridge']
      },
      extractDefault: 'transit'
    }
  };

  var map2Def = {
    id: 'map2',
    name: '同心圆环站',
    subtitle: '深空环轨中继站（结构预览版）',
    baseImg: null,
    darkImg: null,
    previewImg: null,
    packId: 'map2',
    W: W,
    H: H,
    CW: CW,
    cx: CX,
    cy: CY,
    rings: rings,
    spokes: spokes,
    scale: { px_per_tile: 56, corridor_w: CW },
    bounds: { w: W, h: H },
    rooms: rooms,
    corridors: corridors,
    doors: doors,
    cover: cover,
    points: points,
    pipes: pipes,
    facility: facility,
    walls: walls,
    slantedWalls: slantedWalls,
    decor: decor,
    modeAnchors: modeAnchors,
    COVER_META: COVER_META
  };

  global._SKMapDefs = global._SKMapDefs || [];
  global._SKMapDefs.push(map2Def);

  if (global.SKMaps && typeof global.SKMaps.register === 'function') {
    global.SKMaps.register(map2Def);
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKMap2 · 「下层工业甲板（DECK 02）」地图定义（原图写实版）
 * -------------------------------------------------------------
 * 职责：   1. 严格按照参考图构建 104×78 非对称 11 舱室下层甲板：
 *             - 底图直出 assets/scene/v4/map2-lit.webp 与 map2-dark.webp
 *             - 彻底去走廊（corridors: []），11 舱室共享墙体直接贴合
 *             - 15 扇原图精确门洞（含 fun↔armory 45° 斜门与 transit↔armory 南门，0 死胡同）
 *             - 西南气闸舱内置 DECK 01↔02 重型垂直升降梯平台
 *          2. 自动生成无重叠正交墙体 walls 与斜向切角墙 slantedWalls；
 *          3. 紧凑写实版全家具/设备实体建模，完整复用 SKMapData.COVER_META
 *             四档掩体、材质与弹孔资产，并补齐任务点/管道口/设施/modeAnchors。
 * 依赖：   无硬依赖；优先复用 Map 1 的 COVER_META，否则内置同源四档元数据。
 * 对外：   挂载至 window._SKMapDefs，并在 window.SKMaps 就绪时立即注册。
 * ============================================================= */
(function (global) {
  'use strict';

  var W = 104;
  var H = 78;
  var CW = 4.2;
  var CX = 51.8;
  var CY = 38.5;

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
  });

  /* 11 舱室多边形（精确贴合 map2-lit.webp 墙线，零走廊直连，100% 忠实原图 16 扇门） */
  var rooms = [
    /* ---- 北排（y ≤ 27.0，3 间） ---- */
    {
      id: 'ecosys',
      name: '生态舱',
      cls: '大',
      light: 'bright',
      cut: 5,
      tags: ['ecosys'],
      rect: [10.2, 6.2, 24.2, 20.8],
      doors: [['r', 17.6, 4.0], ['b', 19.3, 4.2]],
      poly: [
        [24.0, 6.2], [34.4, 6.2], [34.4, 27.0], [10.2, 27.0],
        [10.2, 21.0], [11.6, 16.0], [14.4, 11.4], [18.6, 8.0]
      ],
      area: 435,
      label: [22.6, 18.2]
    },
    {
      id: 'warehouse',
      name: '仓库',
      cls: '超大',
      light: 'bright',
      cut: 0,
      tags: ['cargo', 'warehouse'],
      rect: [34.4, 7.4, 35.6, 19.6],
      doors: [['l', 17.6, 4.0], ['b', 51.9, 4.2], ['r', 22.0, 4.4]],
      poly: [[34.4, 7.4], [70.0, 7.4], [70.0, 27.0], [34.4, 27.0]],
      area: 698,
      label: [52.0, 16.0]
    },
    {
      id: 'cam',
      name: '监控室',
      cls: '中',
      light: 'bright',
      cut: 4,
      tags: ['comms', 'cam'],
      rect: [70.0, 10.2, 19.0, 16.8],
      doors: [['l', 22.0, 4.4], ['b', 73.5, 3.8]],
      poly: [[70.0, 10.2], [79.8, 10.2], [89.0, 19.4], [89.0, 27.0], [70.0, 27.0]],
      area: 274,
      label: [76.5, 22.8]
    },

    /* ---- 中排（27.0 ≤ y ≤ 51.2，5 间） ---- */
    {
      id: 'engine',
      name: '引擎室',
      cls: '大',
      light: 'dark',
      cut: 2,
      tags: ['engine'],
      rect: [6.2, 27.0, 20.4, 23.0],
      doors: [['t', 19.3, 4.2], ['r', 38.2, 4.0], ['b', 19.7, 4.2]],
      poly: [[8.4, 27.0], [26.6, 27.0], [26.6, 50.0], [8.4, 50.0], [6.2, 47.8], [6.2, 29.2]],
      area: 463,
      label: [19.4, 38.5]
    },
    {
      id: 'power',
      name: '配电室',
      cls: '中',
      light: 'dark',
      cut: 0,
      tags: ['reactor', 'power'],
      rect: [26.6, 27.0, 14.2, 24.2],
      doors: [['l', 38.2, 4.0], ['r', 38.4, 4.0], ['b', 38.2, 4.0]],
      poly: [[26.6, 27.0], [40.8, 27.0], [40.8, 51.2], [26.6, 51.2]],
      area: 344,
      label: [34.0, 38.5]
    },
    {
      id: 'bridge',
      name: '中央主控大厅',
      cls: '超大',
      light: 'bright',
      cut: 6.8,
      tags: ['hub', 'bridge', 'core'],
      rect: [40.8, 27.0, 22.2, 24.2],
      doors: [['t', 51.9, 4.2], ['l', 38.4, 4.0], ['r', 38.4, 4.0], ['b', 52.4, 4.0]],
      poly: [
        [47.4, 27.0], [56.4, 27.0], [63.0, 33.6], [63.0, 44.6],
        [56.4, 51.2], [47.4, 51.2], [40.8, 44.6], [40.8, 33.6]
      ],
      area: 451,
      label: [51.9, 38.8]
    },
    {
      id: 'transit',
      name: '食堂',
      cls: '大',
      light: 'bright',
      cut: 0,
      tags: ['corridor', 'transit'],
      rect: [63.0, 27.0, 18.8, 24.2],
      doors: [['t', 73.5, 3.8], ['l', 38.4, 4.0], ['r', 38.4, 4.0], ['b', 77.2, 4.0]],
      poly: [[63.0, 27.0], [81.8, 27.0], [81.8, 51.2], [63.0, 51.2]],
      area: 455,
      label: [72.0, 38.5]
    },
    {
      id: 'fun',
      name: '娱乐室',
      cls: '大',
      light: 'bright',
      cut: 3.6,
      tags: ['quarters', 'fun'],
      rect: [81.8, 27.0, 16.4, 28.2],
      doors: [['l', 38.4, 4.0]],
      poly: [
        [81.8, 27.0], [94.6, 27.0], [98.2, 30.6], [98.2, 47.4],
        [94.6, 51.0], [89.8, 55.2], [85.8, 51.2], [81.8, 51.2]
      ],
      area: 405,
      label: [88.4, 38.5]
    },

    /* ---- 南排（y ≥ 50.0/51.2，3 间） ---- */
    {
      id: 'airlock',
      name: '重型升降梯与气闸舱',
      cls: '大',
      light: 'bright',
      cut: 3,
      tags: ['dock', 'airlock'],
      rect: [9.2, 50.0, 25.0, 22.2],
      doors: [['t', 19.7, 4.2], ['r', 62.4, 4.6]],
      poly: [
        [9.2, 50.0], [34.2, 50.0], [34.2, 70.2], [32.2, 72.2],
        [12.2, 72.2], [9.2, 69.2]
      ],
      area: 538,
      label: [20.4, 62.0]
    },
    {
      id: 'med',
      name: '医疗间',
      cls: '大',
      light: 'bright',
      cut: 0,
      tags: ['medbay', 'med'],
      rect: [34.2, 51.2, 21.8, 21.0],
      doors: [['l', 62.4, 4.6], ['t', 38.2, 4.0], ['t', 52.4, 4.0], ['r', 62.4, 4.6]],
      poly: [[34.2, 51.2], [56.0, 51.2], [56.0, 72.2], [34.2, 72.2]],
      area: 458,
      label: [40.0, 61.5]
    },
    {
      id: 'armory',
      name: '军械库',
      cls: '超大',
      light: 'bright',
      cut: 5,
      tags: ['armory'],
      rect: [56.0, 51.2, 33.8, 20.0],
      doors: [['l', 62.4, 4.6], ['t', 77.2, 4.0]],
      poly: [
        [56.0, 51.2], [85.8, 51.2], [89.8, 55.2], [89.8, 60.4],
        [79.0, 71.2], [56.0, 71.2]
      ],
      area: 626,
      label: [74.0, 66.2]
    }
  ];

  /* 彻底去走廊 */
  var corridors = [];

  /* 16 扇 5K 原图精确共享墙直通门洞（含 power↔med 通道、transit↔armory 南门与 fun↔armory 45° 斜门） */
  var sharedDoors = [
    { id: 'eco_wh',  a: 'ecosys',    b: 'warehouse', x: 34.4, y: 17.6, horiz: false, w: 4.0 },
    { id: 'wh_cam',  a: 'warehouse', b: 'cam',       x: 70.0, y: 22.0, horiz: false, w: 4.4 },
    { id: 'eco_eng', a: 'ecosys',    b: 'engine',    x: 19.3, y: 27.0, horiz: true,  w: 4.2 },
    { id: 'wh_br',   a: 'warehouse', b: 'bridge',    x: 51.9, y: 27.0, horiz: true,  w: 4.2 },
    { id: 'cam_tr',  a: 'cam',       b: 'transit',   x: 73.5, y: 27.0, horiz: true,  w: 3.8 },
    { id: 'eng_pwr', a: 'engine',    b: 'power',     x: 26.6, y: 38.2, horiz: false, w: 4.0 },
    { id: 'pwr_br',  a: 'power',     b: 'bridge',    x: 40.8, y: 38.4, horiz: false, w: 4.0 },
    { id: 'br_tr',   a: 'bridge',    b: 'transit',   x: 63.0, y: 38.4, horiz: false, w: 4.0 },
    { id: 'tr_fun',  a: 'transit',   b: 'fun',       x: 81.8, y: 38.4, horiz: false, w: 4.0 },
    { id: 'eng_air', a: 'engine',    b: 'airlock',   x: 19.7, y: 50.0, horiz: true,  w: 4.2 },
    { id: 'pwr_med', a: 'power',     b: 'med',       x: 38.2, y: 51.2, horiz: true,  w: 4.0 },
    { id: 'br_med',  a: 'bridge',    b: 'med',       x: 52.4, y: 51.2, horiz: true,  w: 4.0 },
    { id: 'tr_arm',  a: 'transit',   b: 'armory',    x: 77.2, y: 51.2, horiz: true,  w: 4.0 },
    { id: 'fun_arm', a: 'fun',       b: 'armory',    x: 87.8, y: 53.2, horiz: true,  w: 4.2, angle: Math.PI / 4 },
    { id: 'air_med', a: 'airlock',   b: 'med',       x: 34.2, y: 62.4, horiz: false, w: 4.6 },
    { id: 'med_arm', a: 'med',       b: 'armory',    x: 56.0, y: 62.4, horiz: false, w: 4.6 }
  ];

  var doors = sharedDoors.map(function (d) {
    var rec = {
      id: d.id,
      corridor: null,
      room: d.a,
      roomId: d.a,
      otherRoomId: d.b,
      axis: d.horiz ? 'b' : 'r',
      x: d.x,
      y: d.y,
      horiz: d.horiz,
      w: d.w
    };
    if (typeof d.angle === 'number' && isFinite(d.angle)) rec.angle = d.angle;
    return rec;
  });

  /* 由 11 舱室共享多边形自动生成引擎标准线段格式 walls / slantedWalls（去重合并无重影） */
  var walls = [];
  var slantedWalls = [];
  (function buildWalls() {
    var r3 = function (v) { return Math.round(v * 1000) / 1000; };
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
          for (var di = 0; di < r.doors.length; di++) {
            var d = r.doors[di];
            var hw = (d[2] || 4.0) * 0.5;
            if ((d[0] === 't' && Math.abs(ay - r.rect[1]) < 0.02) ||
                (d[0] === 'b' && Math.abs(ay - (r.rect[1] + r.rect[3])) < 0.02)) {
              gapsH.push([d[1] - hw, d[1] + hw]);
            }
          }
          splitByGaps(ax, bx, gapsH, function (s0, s1) { addLineSeg(hLines, ay, s0, s1); });
        } else if (Math.abs(ax - bx) < 1e-4) {
          var gapsV = [];
          for (var dj = 0; dj < r.doors.length; dj++) {
            var dv = r.doors[dj];
            var hvw = (dv[2] || 4.0) * 0.5;
            if ((dv[0] === 'l' && Math.abs(ax - r.rect[0]) < 0.02) ||
                (dv[0] === 'r' && Math.abs(ax - (r.rect[0] + r.rect[2])) < 0.02)) {
              gapsV.push([dv[1] - hvw, dv[1] + hvw]);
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
              if (perp < 0.08 && cross < 0.08) {
                var proj = (sd.x - ax) * ux + (sd.y - ay) * uy;
                var shw = (sd.w || 4.0) * 0.5;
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

  /* 紧凑写实版实体建模（精准贴合 map2-lit.webp 每一件家具/设备，全部复用 COVER_META 材质与四档掩体） */
  var cover = [
    /* 1. ecosys（生态舱 · 西北弧形玻璃） */
    { room: 'ecosys', x: 24.4, y: 7.8,  w: 5.4,  h: 2.8, kind: 'ecosys_growrack', label: '北侧种植槽', tier: 'mid' },
    { room: 'ecosys', x: 19.6, y: 12.6, w: 10.0, h: 3.0, kind: 'ecosys_tree',     label: '中段弧形灌木带', tier: 'anchor' },
    { room: 'ecosys', x: 17.0, y: 15.6, w: 3.0,  h: 5.2, kind: 'ecosys_tree',     label: '西侧弯曲花坛', tier: 'mid' },
    { room: 'ecosys', x: 30.8, y: 8.6,  w: 2.6,  h: 5.2, kind: 'ecosys_tank',     label: '东侧生物培养罐', tier: 'mid' },
    { room: 'ecosys', x: 24.4, y: 21.8, w: 8.6,  h: 3.6, kind: 'ecosys_tank',     label: '南侧绿液培养罐', tier: 'anchor' },

    /* 2. warehouse（仓库 · 双排重型货架 + 四角货箱，中央十字宽道） */
    { room: 'warehouse', x: 36.2, y: 8.6,  w: 3.0, h: 6.2, kind: 'warehouse_pallet',    label: '西北货箱堆', tier: 'mid' },
    { room: 'warehouse', x: 36.2, y: 21.4, w: 3.0, h: 3.8, kind: 'warehouse_pallet',    label: '西南货箱堆', tier: 'accent' },
    { room: 'warehouse', x: 41.8, y: 8.2,  w: 3.0, h: 5.2, kind: 'warehouse_pallet',    label: '西北内侧货箱', tier: 'accent' },
    { room: 'warehouse', x: 46.2, y: 12.2, w: 8.2, h: 2.2, kind: 'warehouse_rack_west', label: '西区北货架', tier: 'anchor' },
    { room: 'warehouse', x: 55.0, y: 12.2, w: 8.4, h: 2.2, kind: 'warehouse_rack_east', label: '东区北货架', tier: 'anchor' },
    { room: 'warehouse', x: 46.2, y: 17.6, w: 8.2, h: 2.2, kind: 'warehouse_rack_west', label: '西区南货架', tier: 'anchor' },
    { room: 'warehouse', x: 55.0, y: 17.6, w: 8.4, h: 2.2, kind: 'warehouse_rack_east', label: '东区南货架', tier: 'anchor' },
    { room: 'warehouse', x: 64.2, y: 21.6, w: 3.2, h: 3.0, kind: 'warehouse_pallet',    label: '东南货箱堆', tier: 'accent' },

    /* 3. cam（监控室 · 北服务器柜 + 弧形蓝屏监控墙 + 中央副台 + 东机柜） */
    { room: 'cam', x: 72.2, y: 10.6, w: 6.0, h: 2.2, kind: 'cam_servercab',  label: '北壁阵列机柜', tier: 'mid' },
    { room: 'cam', x: 79.0, y: 11.8, w: 7.4, h: 6.4, kind: 'cam_screenwall', label: '弧形监控大屏', tier: 'anchor' },
    { room: 'cam', x: 74.8, y: 16.4, w: 5.2, h: 4.4, kind: 'cam_opsdesk',    label: '中央主控操作台', tier: 'mid' },
    { room: 'cam', x: 86.2, y: 19.6, w: 2.0, h: 4.8, kind: 'cam_servercab',  label: '东壁数据机柜', tier: 'mid' },

    /* 4. engine（引擎室 · 金色反应堆核心 + 上下弯管 + 东壁电容柱） */
    { room: 'engine', x: 8.6,  y: 34.4, w: 7.4, h: 8.2, kind: 'engine_reactor',  label: '主聚变反应堆', tier: 'anchor' },
    { room: 'engine', x: 10.6, y: 29.8, w: 5.4, h: 3.2, kind: 'engine_cylinder', label: '北侧冷却弯管', tier: 'mid' },
    { room: 'engine', x: 10.6, y: 44.0, w: 5.4, h: 3.4, kind: 'engine_cylinder', label: '南侧冷却弯管', tier: 'mid' },
    { room: 'engine', x: 23.4, y: 31.4, w: 2.2, h: 3.8, kind: 'engine_cylinder', label: '东北电容缸组', tier: 'mid' },
    { room: 'engine', x: 23.4, y: 42.2, w: 2.2, h: 3.8, kind: 'engine_cylinder', label: '东南电容缸组', tier: 'mid' },

    /* 5. power（配电室 · 南北配电柜 + 西墙开关箱） */
    { room: 'power', x: 29.6, y: 28.4, w: 7.2, h: 2.6, kind: 'power_switchgear',  label: '北壁高压配电柜', tier: 'anchor' },
    { room: 'power', x: 27.8, y: 32.0, w: 2.0, h: 3.2, kind: 'power_transformer', label: '西北变压器', tier: 'mid' },
    { room: 'power', x: 27.8, y: 42.0, w: 2.0, h: 3.4, kind: 'power_breakerbank', label: '西南电闸箱', tier: 'mid' },
    { room: 'power', x: 29.2, y: 46.2, w: 5.2, h: 2.4, kind: 'power_breakerbank', label: '南壁配电控制台', tier: 'mid' },

    /* 6. bridge（中央主控大厅 · 蓝色圆形全息核心台 + 中心立柱截断跨图穿堂枪线） */
    { room: 'bridge', x: 48.8, y: 35.5, w: 6.0, h: 6.0, kind: 'bridge_table',  label: '中央全息核心台', tier: 'anchor' },
    { room: 'bridge', x: 50.6, y: 37.3, w: 2.4, h: 2.4, kind: 'bridge_column', label: '主控全息核心柱', tier: 'anchor' },

    /* 7. transit（食堂 · 双组长餐桌 + 中央回形吧台 + 东壁厨台） */
    { room: 'transit', x: 66.8, y: 31.2, w: 4.4, h: 4.2, kind: 'transit_diningtable',    label: '北排餐桌', tier: 'mid' },
    { room: 'transit', x: 66.8, y: 41.2, w: 4.4, h: 4.2, kind: 'transit_diningtable',    label: '南排餐桌', tier: 'mid' },
    { room: 'transit', x: 73.8, y: 32.4, w: 2.8, h: 10.6, kind: 'transit_servicecounter', label: '中央配餐吧台', tier: 'anchor' },
    { room: 'transit', x: 78.2, y: 29.6, w: 2.2, h: 5.4, kind: 'transit_servicecounter', label: '东北厨台', tier: 'mid' },
    { room: 'transit', x: 78.2, y: 42.0, w: 2.2, h: 5.4, kind: 'transit_servicecounter', label: '东南厨台', tier: 'mid' },

    /* 8. fun（娱乐室 · 双台球桌 + 北街机 + 东点唱机 + 西北沙发） */
    { room: 'fun', x: 89.6, y: 32.8, w: 3.4, h: 5.2, kind: 'fun_gametable', label: '北侧台球桌', tier: 'anchor' },
    { room: 'fun', x: 89.6, y: 40.6, w: 3.4, h: 5.2, kind: 'fun_gametable', label: '南侧台球桌', tier: 'anchor' },
    { room: 'fun', x: 90.2, y: 27.8, w: 4.2, h: 2.4, kind: 'fun_arcade',    label: '北壁双联街机', tier: 'mid' },
    { room: 'fun', x: 95.4, y: 37.2, w: 2.2, h: 7.6, kind: 'fun_jukebox',   label: '点唱机与东街机', tier: 'mid' },
    { room: 'fun', x: 85.4, y: 30.2, w: 2.4, h: 4.2, kind: 'fun_stool',     label: '西北角沙发', tier: 'accent' },

    /* 9. airlock（重型升降梯与气闸舱 · 中央可站立升降梯平台 + 三台吊臂 + 货箱） */
    { room: 'airlock', x: 15.8, y: 57.6, w: 9.2, h: 8.6, kind: 'airlock_vent',     label: 'DECK 01↔02 重型升降梯平台', tier: 'anchor', walkable: true },
    { room: 'airlock', x: 9.6,  y: 52.8, w: 6.8, h: 2.4, kind: 'airlock_manifold', label: '西北工业吊臂', tier: 'anchor' },
    { room: 'airlock', x: 26.8, y: 53.2, w: 3.8, h: 3.4, kind: 'airlock_tank',     label: '东北工业吊臂', tier: 'mid' },
    { room: 'airlock', x: 26.4, y: 65.6, w: 4.0, h: 5.2, kind: 'airlock_console',  label: '东南工业吊臂', tier: 'mid' },
    { room: 'airlock', x: 9.4,  y: 66.2, w: 4.6, h: 4.0, kind: 'airlock_hatch',    label: '西南重型货箱', tier: 'mid' },

    /* 10. med（医疗间 · 北化验台 + 中央手术台 + 南双病床 + 东医疗柜） */
    { room: 'med', x: 41.2, y: 53.8, w: 7.2, h: 2.6, kind: 'med_medcab',     label: '北壁诊疗化验台', tier: 'mid' },
    { room: 'med', x: 41.8, y: 61.2, w: 6.2, h: 3.2, kind: 'med_surgery',    label: '中央青白手术台', tier: 'anchor' },
    { room: 'med', x: 40.4, y: 67.6, w: 2.6, h: 4.2, kind: 'med_bed',        label: '西侧休眠病床', tier: 'mid' },
    { room: 'med', x: 46.8, y: 67.6, w: 2.6, h: 4.2, kind: 'med_bed',        label: '东侧休眠病床', tier: 'mid' },
    { room: 'med', x: 51.0, y: 65.2, w: 2.2, h: 4.0, kind: 'med_sterilizer', label: '东侧器械消毒柜', tier: 'mid' },

    /* 11. armory（军械库 · 北武器柜 + 左双面枪架 + 中央装配长桌 + 右工作站） */
    { room: 'armory', x: 64.0, y: 53.8, w: 9.0, h: 2.2, kind: 'armory_issuedesk', label: '北壁武器发放柜', tier: 'mid' },
    { room: 'armory', x: 67.0, y: 59.0, w: 3.0, h: 6.6, kind: 'armory_gunrack',   label: '西侧双面枪架', tier: 'anchor' },
    { room: 'armory', x: 72.8, y: 58.6, w: 6.4, h: 4.2, kind: 'armory_workbench', label: '中央武器拆装台', tier: 'anchor' },
    { room: 'armory', x: 81.2, y: 58.6, w: 2.8, h: 5.4, kind: 'armory_ammocrate', label: '东侧装配工作站', tier: 'mid' }
  ];

  /* 22 个任务点（均贴近原图对应设备且完全可站立） */
  var points = [
    { room: 'ecosys',    x: 22.0, y: 18.2, kind: 'hard',   label: '生物培养罐', dur: 11 },
    { room: 'ecosys',    x: 14.2, y: 23.0, kind: 'normal', label: '水培滤网维护', dur: 6 },
    { room: 'warehouse', x: 45.6, y: 10.6, kind: 'hard',   label: '天车吊装校准', dur: 10 },
    { room: 'warehouse', x: 57.0, y: 15.8, kind: 'normal', label: '东区货架盘点', dur: 6 },
    { room: 'warehouse', x: 46.0, y: 24.4, kind: 'normal', label: '冷链货箱封条', dur: 6 },
    { room: 'cam',       x: 72.4, y: 15.6, kind: 'hard',   label: '监控阵列重连', dur: 11 },
    { room: 'cam',       x: 81.4, y: 22.4, kind: 'normal', label: '黑匣情报译码', dur: 7 },
    { room: 'engine',    x: 19.2, y: 34.4, kind: 'hard',   label: '反应堆稳压', dur: 12 },
    { room: 'engine',    x: 19.2, y: 42.6, kind: 'normal', label: '冷却线圈检修', dur: 6 },
    { room: 'power',     x: 33.4, y: 33.2, kind: 'hard',   label: '高压稳压柜', dur: 12 },
    { room: 'power',     x: 33.4, y: 43.2, kind: 'normal', label: '主缆接地巡检', dur: 6 },
    { room: 'transit',   x: 72.4, y: 34.2, kind: 'normal', label: '配餐吧台补给', dur: 6 },
    { room: 'transit',   x: 72.4, y: 46.8, kind: 'normal', label: '食堂餐区清洁', dur: 5 },
    { room: 'fun',       x: 85.6, y: 35.4, kind: 'normal', label: '台球桌整备', dur: 6 },
    { room: 'fun',       x: 94.2, y: 35.6, kind: 'normal', label: '点唱机调试', dur: 7 },
    { room: 'airlock',   x: 14.4, y: 58.4, kind: 'hard',   label: '升降梯液压自检', dur: 10 },
    { room: 'airlock',   x: 24.4, y: 66.8, kind: 'normal', label: '气闸外门气密', dur: 6 },
    { room: 'med',       x: 36.2, y: 55.6, kind: 'hard',   label: '手术台校准', dur: 9 },
    { room: 'med',       x: 50.2, y: 55.8, kind: 'normal', label: '药剂冷柜补库', dur: 5 },
    { room: 'armory',    x: 58.4, y: 64.4, kind: 'hard',   label: '军械整备校准', dur: 11 },
    { room: 'armory',    x: 71.6, y: 64.6, kind: 'normal', label: '弹药装箱清点', dur: 6 },
    { room: 'armory',    x: 83.2, y: 57.6, kind: 'normal', label: '装配台校验', dur: 6 }
  ];

  /* 零管道下层甲板：彻底关闭 Map 2 管道节点，专注正面与侧翼多向推进 */
  var pipes = [];

  /* 船载交互设施（标准数组格式，复用 assets/scene/v4/facility/* 贴图） */
  var facility = [
    { kind: 'breaker', room: 'power',  x: 34.0, y: 31.8, label: '电闸' },
    { kind: 'medbot',  room: 'med',    x: 44.6, y: 58.6, label: '医疗无人机' },
    {
      kind: 'secbot', room: 'armory', x: 66.2, y: 64.6, label: '保安机器人',
      patrol: [[58.4, 55.0], [83.2, 55.0], [74.6, 65.6], [58.4, 65.6]]
    },
    { kind: 'supply', item: 'ammo', room: 'armory', x: 59.2, y: 54.8, label: '军械补给点' },
    { kind: 'supply', item: 'med',  room: 'med',    x: 36.2, y: 54.8, label: '医疗补给点' },
    { kind: 'monitor', room: 'cam', x: 74.2, y: 15.8, label: '监控台' }
  ];

  var decor = [
    { room: 'bridge',    x: 42.4, y: 34.2, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'warehouse', x: 36.0, y: 8.2,  w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'cam',       x: 70.0, y: 11.2, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'med',       x: 33.0, y: 51.0, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' },
    { room: 'armory',    x: 56.0, y: 51.0, w: 0.4, h: 0.4, kind: 'camera', label: '监控摄像头' }
  ];

  /* 全模式语义锚点（覆盖 control / brawl / expedition / demolition / escort / classic / bio / trio） */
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
      /* 6 核心多出口舱室热点池（每局抽 4 点循环，禁止相邻 1 跳房连续刷点） */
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
        bridge:    { poly: [[46.8, 29.2], [56.8, 29.2], [61.4, 33.8], [61.4, 43.2], [56.8, 47.8], [46.8, 47.8], [42.2, 43.2], [42.2, 33.8]] },
        warehouse: { poly: [[37.2, 9.0],  [66.8, 9.0],  [66.8, 25.0], [37.2, 25.0]] },
        transit:   { poly: [[65.8, 29.2], [79.0, 29.2], [79.0, 48.2], [65.8, 48.2]] },
        armory:    { poly: [[57.2, 52.0], [80.2, 52.0], [85.4, 57.2], [85.4, 58.6], [76.4, 67.8], [57.2, 67.8]] },
        med:       { poly: [[34.2, 52.2], [52.8, 52.2], [52.8, 68.4], [34.2, 68.4]] },
        engine:    { poly: [[8.4,  29.0], [25.0, 29.0], [25.0, 48.0], [8.4,  48.0]] }
      },
      /* 每热点保留 good/bad + 4 活跃复活点池 pool（均距当前热点 ≥2 跳，避开掩体） */
      spawns: {
        bridge: {
          good: { room: 'engine',  x: 19.6, y: 38.5, r: 2.2 },
          bad:  { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'engine',  x: 19.6, y: 38.5, r: 2.2 },
            { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
            { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 },
            { room: 'cam',     x: 80.2, y: 23.6, r: 2.2 }
          ]
        },
        warehouse: {
          good: { room: 'med',     x: 35.6, y: 60.4, r: 2.2 },
          bad:  { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'med',     x: 35.6, y: 60.4, r: 2.2 },
            { room: 'fun',     x: 85.2, y: 40.5, r: 2.0 },
            { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 },
            { room: 'armory',  x: 71.4, y: 65.2, r: 2.4 }
          ]
        },
        transit: {
          good: { room: 'power',   x: 34.4, y: 38.5, r: 2.2 },
          bad:  { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 },
          pool: [
            { room: 'power',   x: 34.4, y: 38.5, r: 2.2 },
            { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 },
            { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 },
            { room: 'med',     x: 35.6, y: 60.4, r: 2.2 }
          ]
        },
        armory: {
          good: { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 },
          bad:  { room: 'cam',     x: 80.2, y: 23.6, r: 2.2 },
          pool: [
            { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 },
            { room: 'cam',     x: 80.2, y: 23.6, r: 2.2 },
            { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 },
            { room: 'engine',  x: 19.6, y: 38.5, r: 2.2 }
          ]
        },
        med: {
          good: { room: 'warehouse', x: 51.8, y: 10.4, r: 2.0 },
          bad:  { room: 'fun',       x: 85.2, y: 40.5, r: 2.0 },
          pool: [
            { room: 'warehouse', x: 51.8, y: 10.4, r: 2.0 },
            { room: 'fun',       x: 85.2, y: 40.5, r: 2.0 },
            { room: 'cam',       x: 80.2, y: 23.6, r: 2.2 },
            { room: 'ecosys',    x: 22.0, y: 18.6, r: 2.2 }
          ]
        },
        engine: {
          good: { room: 'med',       x: 35.6, y: 60.4, r: 2.2 },
          bad:  { room: 'warehouse', x: 51.8, y: 10.4, r: 2.0 },
          pool: [
            { room: 'med',       x: 35.6, y: 60.4, r: 2.2 },
            { room: 'warehouse', x: 51.8, y: 10.4, r: 2.0 },
            { room: 'fun',       x: 85.2, y: 40.5, r: 2.0 },
            { room: 'cam',       x: 80.2, y: 23.6, r: 2.2 }
          ]
        }
      },
      openSpawns: {
        bridge:    { A: { room: 'engine',  x: 19.6, y: 38.5, r: 2.2 }, B: { room: 'fun',    x: 85.2, y: 40.5, r: 2.0 } },
        warehouse: { A: { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 }, B: { room: 'armory', x: 71.4, y: 65.2, r: 2.4 } },
        transit:   { A: { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 }, B: { room: 'airlock', x: 20.4, y: 61.0, r: 2.6 } },
        armory:    { A: { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 }, B: { room: 'cam',    x: 80.2, y: 23.6, r: 2.2 } },
        med:       { A: { room: 'ecosys',  x: 22.0, y: 18.6, r: 2.2 }, B: { room: 'fun',    x: 85.2, y: 40.5, r: 2.0 } },
        engine:    { A: { room: 'cam',     x: 80.2, y: 23.6, r: 2.2 }, B: { room: 'armory', x: 71.4, y: 65.2, r: 2.4 } }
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
      humanSpawn: { room: 'bridge', x: 51.8, y: 44.6, r: 2.2 },
      alienSpawns: [
        { room: 'ecosys',  x: 21.8, y: 18.6 },
        { room: 'cam',     x: 72.6, y: 23.2 },
        { room: 'airlock', x: 20.4, y: 61.0 },
        { room: 'armory',  x: 71.8, y: 64.6 }
      ]
    },
    classic: {
      hubRoom: 'bridge',
      spawnCenter: [51.8, 44.6]
    },
    spawn: {
      hubRoom: 'bridge',
      blue: { room: 'warehouse', roomTag: 'cargo',  x: 51.4, y: 10.6, r: 2.4 },
      red:  { room: 'armory',    roomTag: 'armory', x: 71.8, y: 64.6, r: 2.4 },
      escort: {
        startRoom: 'bridge',
        startPoint: { x: 46.2, y: 38.5 },
        ambushPoint: { room: 'warehouse', x: 46.2, y: 17.6 },
        waypoints: ['bridge', 'warehouse', 'cam', 'transit', 'fun', 'armory', 'med', 'airlock', 'engine', 'ecosys', 'power', 'bridge']
      },
      extractDefault: 'transit'
    }
  };

  var map2Def = {
    id: 'map2',
    name: '下层工业甲板',
    subtitle: 'DECK 02 · 原图写实 11 舱室直连甲板',
    baseImg: 'v4/map2-lit.webp',
    darkImg: 'v4/map2-dark.webp',
    previewImg: 'v4/map2-lit.webp',
    packId: 'map2',
    W: W,
    H: H,
    CW: CW,
    cx: CX,
    cy: CY,
    elevatorPad: { room: 'airlock', x: 20.4, y: 61.0, w: 8.4, h: 8.4 },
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

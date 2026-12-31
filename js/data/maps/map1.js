/* =============================================================
 * SKMap1 · 「返航号」标准地图定义（基于 SKMapData 包装增强）
 * -------------------------------------------------------------
 * 职责：   1. 包装 window.SKMapData 为标准地图定义 map1Def；
 *          2. 为 11 个舱室补充 1:1 语义 tags；
 *          3. 声明结构化 modeAnchors（探险 / 热点 / 爆破 / 出生锚点）；
 *          4. 提供全量 76 种掩体四档元数据 COVER_META（75 种家具 + corridor_wall）。
 * 依赖：   js/data/map.js（window.SKMapData）
 * 对外：   挂载至 window._SKMapDefs，并在 window.SKMaps 就绪时立即注册。
 * ============================================================= */
(function (global) {
  'use strict';

  var base = global.SKMapData;
  if (!base) throw new Error('map1.js: 缺少 SKMapData，请先加载 js/data/map.js');

  /* 11 舱室标准语义标签映射（与 map2.js 完全对称） */
  var ROOM_TAGS = {
    bridge: ['hub', 'bridge', 'core'],
    warehouse: ['cargo', 'warehouse'],
    cam: ['comms', 'cam'],
    fun: ['quarters', 'fun'],
    armory: ['armory'],
    med: ['medbay', 'med'],
    airlock: ['dock', 'airlock'],
    engine: ['engine'],
    ecosys: ['ecosys'],
    power: ['reactor', 'power'],
    transit: ['corridor', 'transit']
  };

  /* 四档掩体元数据工厂 */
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

  /* 完整 76 种掩体分类与物理/材质属性（75 种 map.js 家具 + corridor_wall） */
  var COVER_META = Object.freeze({
    /* ---- high（28 种：全阻挡移动 + 视野 + 平射子弹） ---- */
    corridor_wall:       meta('high', true, true, true, 0, 'armor'),
    bridge_column:       meta('high', true, true, true, 0, 'steel'),
    engine_reactor:      meta('high', true, true, true, 0, 'armor'),
    engine_cylinder:     meta('high', true, true, true, 0, 'steel'),
    engine_compressor:   meta('high', true, true, true, 0, 'steel'),
    power_switchgear:    meta('high', true, true, true, 0, 'steel'),
    power_transformer:   meta('high', true, true, true, 0, 'steel'),
    power_breakerbank:   meta('high', true, true, true, 0, 'steel'),
    warehouse_rack_west: meta('high', true, true, true, 0, 'armor'),
    warehouse_rack_east: meta('high', true, true, true, 0, 'armor'),
    armory_gunrack:      meta('high', true, true, true, 0, 'armor'),
    armory_targetlane:   meta('high', true, true, true, 0, 'armor'),
    airlock_hatch:       meta('high', true, true, true, 0, 'armor'),
    airlock_manifold:    meta('high', true, true, true, 0, 'armor'),
    airlock_cylrack:     meta('high', true, true, true, 0, 'steel'),
    airlock_cabinets:    meta('high', true, true, true, 0, 'steel'),
    airlock_cabinets_se: meta('high', true, true, true, 0, 'steel'),
    airlock_cabinets_sw: meta('high', true, true, true, 0, 'steel'),
    airlock_tank:        meta('high', true, true, true, 0, 'steel'),
    airlock_tankbox:     meta('high', true, true, true, 0, 'steel'),
    ecosys_oxygen:       meta('high', true, true, true, 0, 'steel'),
    ecosys_growrack:     meta('high', true, true, true, 0, 'wood'),
    cam_servercab:       meta('high', true, true, true, 0, 'glass'),
    med_sterilizer:      meta('high', true, true, true, 0, 'steel'),
    med_medcab:          meta('high', true, true, true, 0, 'glass'),
    fun_arcade:          meta('high', true, true, true, 0, 'glass'),
    fun_racer:           meta('high', true, true, true, 0, 'glass'),
    fun_jukebox:         meta('high', true, true, true, 0, 'glass'),

    /* ---- glass（3 种：阻挡移动与子弹，不挡视野） ---- */
    ecosys_tank:         meta('glass', true, false, true, 0, 'glass'),
    bridge_holoscreen:   meta('glass', true, false, true, 0, 'glass'),
    cam_screenwall:      meta('glass', true, false, true, 0, 'glass'),

    /* ---- low（36 种：阻挡移动，不挡视野与子弹，受击半径缩至 0.65×） ---- */
    bridge_table:           meta('low', true, false, false, 0.65, 'wood'),
    bridge_sideboard:       meta('low', true, false, false, 0.65, 'steel'),
    bridge_navconsole:      meta('low', true, false, false, 0.65, 'glass'),
    bridge_recorddesk:      meta('low', true, false, false, 0.65, 'glass'),
    transit_diningtable:    meta('low', true, false, false, 0.65, 'wood'),
    transit_servicecounter: meta('low', true, false, false, 0.65, 'steel'),
    transit_drinkbar:       meta('low', true, false, false, 0.65, 'glass'),
    fun_gametable:          meta('low', true, false, false, 0.65, 'wood'),
    med_bed:                meta('low', true, false, false, 0.65, 'steel'),
    med_surgery:            meta('low', true, false, false, 0.65, 'steel'),
    med_monitor:            meta('low', true, false, false, 0.65, 'glass'),
    med_ventilator:         meta('low', true, false, false, 0.65, 'glass'),
    armory_workbench:       meta('low', true, false, false, 0.65, 'armor'),
    armory_ammocrate:       meta('low', true, false, false, 0.65, 'wood'),
    armory_issuedesk:       meta('low', true, false, false, 0.65, 'wood'),
    armory_vise:            meta('low', true, false, false, 0.65, 'armor'),
    warehouse_pallet:       meta('low', true, false, false, 0.65, 'wood'),
    warehouse_packbench:    meta('low', true, false, false, 0.65, 'wood'),
    warehouse_receiving:    meta('low', true, false, false, 0.65, 'wood'),
    warehouse_terminal:     meta('low', true, false, false, 0.65, 'glass'),
    engine_toolbench:       meta('low', true, false, false, 0.65, 'steel'),
    engine_fusepanel:       meta('low', true, false, false, 0.65, 'steel'),
    power_gauge:            meta('low', true, false, false, 0.65, 'glass'),
    cam_opsdesk:            meta('low', true, false, false, 0.65, 'glass'),
    cam_codecrack:          meta('low', true, false, false, 0.65, 'glass'),
    cam_holoscreen:         meta('low', true, false, false, 0.65, 'glass'),
    ecosys_seedtray:        meta('low', true, false, false, 0.65, 'wood'),
    ecosys_irrigation:      meta('low', true, false, false, 0.65, 'steel'),
    ecosys_climate:         meta('low', true, false, false, 0.65, 'glass'),
    ecosys_shrub:           meta('low', true, false, false, 0.65, 'wood'),
    airlock_console:        meta('low', true, false, false, 0.65, 'glass'),
    airlock_console_e:      meta('low', true, false, false, 0.65, 'glass'),
    airlock_panel:          meta('low', true, false, false, 0.65, 'glass'),
    airlock_gauges:         meta('low', true, false, false, 0.65, 'glass'),
    airlock_pump:           meta('low', true, false, false, 0.65, 'steel'),
    airlock_pipebox:        meta('low', true, false, false, 0.65, 'steel'),

    /* ---- knee（9 种：低矮/脚边掩体，不挡视野与子弹，受击半径缩至 0.85×；airlock_vent 可踩） ---- */
    bridge_chair:       meta('knee', true,  false, false, 0.85, 'wood'),
    fun_stool:          meta('knee', true,  false, false, 0.85, 'wood'),
    med_supplycart:     meta('knee', true,  false, false, 0.85, 'steel'),
    transit_platecart:  meta('knee', true,  false, false, 0.85, 'steel'),
    transit_trayreturn: meta('knee', true,  false, false, 0.85, 'steel'),
    engine_partscart:   meta('knee', true,  false, false, 0.85, 'steel'),
    cam_archivebox:     meta('knee', true,  false, false, 0.85, 'wood'),
    ecosys_tree:        meta('knee', true,  false, false, 0.85, 'wood'),
    airlock_vent:       meta('knee', false, false, false, 0.85, 'steel')
  });

  /* 增强房间列表：保留原字段并附加 1:1 语义 tags */
  var rooms = (base.rooms || []).map(function (r) {
    var tags = ROOM_TAGS[r.id] ? ROOM_TAGS[r.id].slice() : [r.id];
    return Object.assign({}, r, { tags: tags });
  });

  /* 结构化模式语义锚点（供探险与竞技模式零硬编码读取） */
  var modeAnchors = {
    expedition: {
      zoneCenter: [53, 32.8],
      extractTag: 'airlock',
      acts: [
        { act: 1, nodeTags: ['warehouse', 'armory'] },
        { act: 2, nodeTags: ['power', 'engine', 'cam'], breakerTags: ['power', 'engine', 'cam'] },
        { act: 3, nodeTags: ['ecosys', 'airlock'] },
        { act: 4, nodeTags: ['hub'], bossTag: 'hub', extractTag: 'airlock' }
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
        bridge:    { poly: [[46.8, 28.4], [60.2, 28.4], [62.2, 30.0], [62.2, 36.6], [60.2, 37.6], [46.8, 37.6], [44.8, 36.6], [44.8, 30.0]] },
        armory:    { poly: [[100.8, 68.6], [110.7, 68.6], [110.7, 77.7], [95.2, 77.7], [95.2, 73.4], [100.8, 72.4]] },
        med:       { poly: [[69.6, 80.6], [78.6, 80.6], [83.8, 85.0], [83.8, 89.8], [70.2, 89.8], [69.6, 86.4]] },
        fun:       { poly: [[95.2, 50.2], [109.4, 50.2], [109.4, 52.4], [102.2, 55.2], [102.2, 57.6], [95.2, 57.6]] },
        ecosys:    { poly: [[28.4, 49.2], [39.6, 49.2], [41.6, 55.4], [41.6, 61.8], [26.4, 61.8], [26.4, 55.4]] },
        warehouse: { poly: [[35.5, 4.7], [48.8, 4.7], [48.8, 12.2], [35.5, 12.2], [34.2, 9.6], [34.2, 7.4]] },
        airlock:   { poly: [[30.6, 80.2], [38.0, 80.2], [38.0, 78.4], [41.2, 78.4], [42.4, 80.2], [42.4, 85.2], [40.8, 85.9], [31.3, 85.9], [29.4, 84.0], [29.4, 80.6]] }
      },
      spawns: {
        bridge:    { good: { room: 'transit', x: 78.2, y: 55.0, r: 2.4 }, bad: { room: 'warehouse', x: 50.6, y: 12.0, r: 2.4 } },
        armory:    { good: { room: 'med', x: 83.0, y: 82.2, r: 2.4 }, bad: { room: 'cam', x: 99.0, y: 34.4, r: 2.4 } },
        med:       { good: { room: 'transit', x: 78.2, y: 56.2, r: 2.4 }, bad: { room: 'armory', x: 98.8, y: 72.8, r: 2.4 } },
        fun:       { good: { room: 'armory', x: 100.8, y: 67.6, r: 2.4 }, bad: { room: 'cam', x: 99.0, y: 34.4, r: 2.4 } },
        ecosys:    { good: { room: 'power', x: 54.0, y: 52.8, r: 2.4 }, bad: { room: 'engine', x: 3.0, y: 46.6, r: 2.4 } },
        warehouse: { good: { room: 'warehouse', x: 72.5, y: 12.0, r: 2.4 }, bad: { room: 'bridge', x: 35.5, y: 29.0, r: 2.4 } },
        airlock:   { good: { room: 'ecosys', x: 35.0, y: 60.0, r: 2.4 }, bad: { room: 'med', x: 70.5, y: 83.5, r: 2.4 } }
      },
      openSpawns: {
        bridge:    { A: { room: 'warehouse', x: 36.8, y: 13.6, r: 2.6 }, B: { room: 'transit', x: 79.8, y: 57.2, r: 2.6 } },
        armory:    { A: { room: 'fun', x: 105.3, y: 47.7, r: 2.6 }, B: { room: 'med', x: 80.1, y: 84.3, r: 2.6 } },
        med:       { A: { room: 'transit', x: 77.7, y: 55.5, r: 2.6 }, B: { room: 'armory', x: 102.3, y: 73.5, r: 2.6 } },
        fun:       { A: { room: 'cam', x: 102.9, y: 30.3, r: 2.6 }, B: { room: 'armory', x: 103.5, y: 72.7, r: 2.6 } },
        ecosys:    { A: { room: 'engine', x: 10.5, y: 48.3, r: 2.6 }, B: { room: 'power', x: 59.1, y: 52.5, r: 2.6 } },
        warehouse: { A: { room: 'warehouse', x: 66.9, y: 12.9, r: 2.6 }, B: { room: 'bridge', x: 34.5, y: 32.7, r: 2.6 } },
        airlock:   { A: { room: 'med', x: 68.5, y: 83.0, r: 2.6 }, B: { room: 'ecosys', x: 34.0, y: 49.0, r: 2.6 } }
      }
    },
    demolition: {
      sites: [
        { key: 'A', room: 'ecosys', roomTag: 'ecosys', label: 'A 点 · 生态舱', coverKind: 'ecosys_tree' },
        { key: 'B', room: 'cam', roomTag: 'cam', label: 'B 点 · 监控室', coverKind: 'cam_screenwall' }
      ],
      defSpawnRoom: 'warehouse',
      atkSpawnRoom: 'armory',
      midRoom: 'transit'
    },
    spawn: {
      hubRoom: 'bridge',
      blue: { room: 'warehouse', roomTag: 'warehouse', x: 53.0, y: 9.0, r: 3.0 },
      red: { room: 'armory', roomTag: 'armory', x: 103.0, y: 71.5, r: 3.0 },
      escort: {
        startRoom: 'bridge',
        startPoint: { x: 33.6, y: 32.0 },
        ambushPoint: { room: 'warehouse', x: 33.8, y: 11.5 },
        waypoints: ['bridge', 'warehouse', 'cam', 'armory', 'med', 'airlock', 'ecosys', 'power', 'engine', 'bridge']
      },
      extractDefault: 'transit'
    }
  };

  var map1Def = {
    id: 'map1',
    name: '返航号',
    subtitle: '经典星舰双层甲板',
    /* V4.2 双战区硬切割：上层舰岛仅开放社会推理与上层生化；战术对抗/防卫/护送全部移入 map2 */
    excludedModes: ['control', 'demolition', 'brawl', 'escort'],
    baseImg: 'v4/base-lit.webp',
    darkImg: 'v4/base-dark.webp',
    /* V4.2 收尾：上层远景船体背景配置（与 SKHullBg 默认兜底一致的显式值） */
    hullBg: {
      src: 'assets/scene/v4/space-bg.webp',
      scaleMul: 1.10,
      parallax: 0.95,
      maxShiftRatio: 0.048
    },
    previewImg: 'v4/base-lit.webp',
    packId: 'map1',
    scale: base.scale,
    bounds: base.bounds,
    rooms: rooms,
    corridors: base.corridors || [],
    cover: base.cover || [],
    points: base.points || [],
    pipes: base.pipes || [],
    facility: base.facility || [],
    walls: base.walls || [],
    decor: base.decor || [],
    modeAnchors: modeAnchors,
    COVER_META: COVER_META
  };

  global._SKMapDefs = global._SKMapDefs || [];
  global._SKMapDefs.push(map1Def);

  if (global.SKMaps && typeof global.SKMaps.register === 'function') {
    global.SKMaps.register(map1Def);
  }
})(typeof window !== 'undefined' ? window : globalThis);

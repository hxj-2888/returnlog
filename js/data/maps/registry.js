/* =============================================================
 * SKMaps · 多地图注册表与热切换中心（返航录V4）
 * -------------------------------------------------------------
 * 职责：   1. 统一注册 Map 1（返航号）/ Map 2（同心圆环站）等地图定义；
 *          2. 提供透明切图 use(id)，同步更新 window.SKMapData、重建 SKGeo 网格并通知订阅方；
 *          3. 提供语义化房间查询 roomByTag / roomsByTag 与四档掩体元数据查询 coverMeta(kind)；
 *          4. 提供 supportsMode(mapId, modeId) 模式支持查询（未声明 excludedModes 时默认全模式支持）。
 * 依赖：   js/data/map.js、js/data/maps/map1.js（若已先挂 window._SKMapDefs 则自动消费）
 * 对外：   window.SKMaps（冻结契约） / window.SKMap（动态代理到当前地图）
 * ============================================================= */
(function (global) {
  'use strict';

  var REG = Object.create(null);
  var ORDER = [];
  var _currentId = null;
  var _listeners = [];

  function lockedMapId() {
    return (global.SKRelease && global.SKRelease.mapId) ? String(global.SKRelease.mapId) : null;
  }

  /* V4.2 双战区大厅唯一真源：战区 Tab ↔ 强制地图 ↔ 可玩模式清单（lobby / main / game 只读引用，禁止各自硬编码） */
  var ZONE_POLICY = Object.freeze({
    deck2: Object.freeze({
      id: 'deck2', name: '火并', title: '火并 · DECK 02',
      mapId: 'map2', tag: 'DECK 02 · 火并', defaultMode: 'control',
      modes: Object.freeze(['control', 'demolition', 'brawl', 'escort', 'bio'])
    }),
    deck1: Object.freeze({
      id: 'deck1', name: '暗流', title: '暗流 · DECK 01',
      mapId: 'map1', tag: 'DECK 01 · 暗流', defaultMode: 'trio',
      modes: Object.freeze(['trio', 'classic', 'bio'])
    })
  });
  var ZONE_ORDER = Object.freeze(['deck2', 'deck1']);
  var MODE_ZONE = Object.freeze({
    control: 'deck2', demolition: 'deck2', brawl: 'deck2', escort: 'deck2',
    trio: 'deck1', classic: 'deck1'
  });
  function zoneForMap(mapId) {
    if (mapId === 'map2') return 'deck2';
    if (mapId === 'map1') return 'deck1';
    return null;
  }
  function zoneForMode(mode, mapId) {
    if (!mode) return null;
    if (mode === 'bio') return mapId ? zoneForMap(mapId) : null;
    return MODE_ZONE[mode] || null;
  }
  function mapForMode(mode, zoneId) {
    if (mode === 'trio' || mode === 'classic') return 'map1';
    if (mode === 'control' || mode === 'demolition' || mode === 'brawl' || mode === 'escort') return 'map2';
    if (mode === 'bio') {
      var z = ZONE_POLICY[zoneId] ? ZONE_POLICY[zoneId] : null;
      return z ? z.mapId : null;
    }
    return null;
  }

  /* 保守兜底掩体元数据：未在当前地图 COVER_META 声明的掩体一律按 high 高掩体处理 */
  var DEFAULT_COVER_META = Object.freeze({
    tier: 'high',
    blocksMove: true,
    blocksSight: true,
    blocksBullet: true,
    hitRMul: 0,
    material: 'steel'
  });

  function normalizeRooms(rooms) {
    if (!Array.isArray(rooms)) return [];
    return rooms.map(function (r) {
      if (!r) return r;
      if (Array.isArray(r.tags) && r.tags.length) return r;
      return Object.assign({}, r, { tags: r.id ? [r.id] : [] });
    });
  }

  function current() {
    if (_currentId && REG[_currentId]) return REG[_currentId];
    return global.SKMapData || null;
  }

  function emitChange(mapDef, prevId) {
    for (var i = 0; i < _listeners.length; i++) {
      try { _listeners[i](mapDef, prevId); } catch (_) {}
    }
    if (typeof global.CustomEvent === 'function' && typeof global.dispatchEvent === 'function') {
      try {
        global.dispatchEvent(new global.CustomEvent('sk:mapchange', {
          detail: { id: mapDef ? mapDef.id : null, prevId: prevId, map: mapDef }
        }));
      } catch (_) {}
    }
  }

  function use(id) {
    var locked = lockedMapId();
    if (locked && id !== locked) return null;
    if (!id || !REG[id]) return null;
    var prevId = _currentId;
    var mapDef = REG[id];
    _currentId = id;
    /* 同步 window.SKMapData，确保所有历史只读模块无缝切图 */
    global.SKMapData = mapDef;
    if (global.SKGeo && typeof global.SKGeo.rebuild === 'function') {
      global.SKGeo.rebuild(mapDef);
    }
    if (prevId !== id) {
      emitChange(mapDef, prevId);
    }
    return mapDef;
  }

  function register(mapDef) {
    if (!mapDef || !mapDef.id) return null;
    var id = String(mapDef.id);
    var isNew = !REG[id];
    var normalized = Object.assign({}, mapDef, {
      id: id,
      rooms: normalizeRooms(mapDef.rooms),
      COVER_META: mapDef.COVER_META || Object.create(null)
    });
    REG[id] = normalized;
    if (isNew) ORDER.push(id);

    /* 首个注册地图自动激活；若注入了 SKRelease.mapId，则仅激活锁定地图 */
    var locked = lockedMapId();
    if (locked) {
      if (id === locked) {
        use(id);
      }
    } else if (!_currentId) {
      use(id);
    } else if (_currentId === id) {
      global.SKMapData = normalized;
    }
    return normalized;
  }

  function list() {
    var locked = lockedMapId();
    var ids = locked ? (REG[locked] ? [locked] : []) : ORDER;
    return ids.map(function (id) {
      var m = REG[id];
      return {
        id: m.id,
        name: m.name || m.id,
        subtitle: m.subtitle || '',
        baseImg: m.baseImg || '',
        baseTiles: m.baseTiles || null,
        darkImg: m.darkImg || '',
        previewImg: m.previewImg || m.baseImg || '',
        packId: m.packId || m.id,
        bounds: m.bounds || null,
        roomCount: Array.isArray(m.rooms) ? m.rooms.length : 0,
        coverCount: Array.isArray(m.cover) ? m.cover.length : 0
      };
    });
  }

  function roomsByTag(tag) {
    var cur = current();
    var rooms = (cur && Array.isArray(cur.rooms)) ? cur.rooms : [];
    if (!tag) return [];
    var out = [];
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (!r) continue;
      if (r.id === tag || (Array.isArray(r.tags) && r.tags.indexOf(tag) >= 0)) {
        out.push(r);
      }
    }
    return out;
  }

  function roomByTag(tag) {
    var matched = roomsByTag(tag);
    return matched.length ? matched[0] : null;
  }

  function coverMeta(kind) {
    if (!kind) return DEFAULT_COVER_META;
    var cur = current();
    if (cur && cur.COVER_META && cur.COVER_META[kind]) {
      return cur.COVER_META[kind];
    }
    if (REG.map1 && REG.map1.COVER_META && REG.map1.COVER_META[kind]) {
      return REG.map1.COVER_META[kind];
    }
    return DEFAULT_COVER_META;
  }

  /* 模式支持查询：地图定义可声明 excludedModes（如 map2 排除 trio/classic）；
     未声明或为空时默认全模式支持，未知地图按支持处理以保持向后兼容。 */
  function supportsMode(mapId, modeId) {
    if (!mapId || !modeId) return true;
    var def = REG[mapId];
    if (!def) return true;
    var ex = def.excludedModes;
    if (Array.isArray(ex) && ex.indexOf(modeId) >= 0) return false;
    /* 双战区策略矩阵：任何已知战区专属模式只能落在绑定地图上（bio 两层均开放） */
    var zoneId = zoneForMap(mapId);
    if (zoneId && ZONE_POLICY[zoneId]) {
      var known = false;
      for (var zi = 0; zi < ZONE_ORDER.length; zi++) {
        if (ZONE_POLICY[ZONE_ORDER[zi]].modes.indexOf(modeId) >= 0) { known = true; break; }
      }
      if (known && ZONE_POLICY[zoneId].modes.indexOf(modeId) < 0) return false;
    }
    return true;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    _listeners.push(fn);
    return function () {
      var idx = _listeners.indexOf(fn);
      if (idx >= 0) _listeners.splice(idx, 1);
    };
  }

  /* 消费在 registry.js 加载前已挂载到 window._SKMapDefs 的地图定义 */
  if (Array.isArray(global._SKMapDefs)) {
    for (var di = 0; di < global._SKMapDefs.length; di++) {
      register(global._SKMapDefs[di]);
    }
  }
  /* 若注入 SKRelease.mapId，优先锁定；否则默认指向 map1 */
  var _initLock = lockedMapId();
  if (_initLock && REG[_initLock]) {
    use(_initLock);
  } else if (!_currentId && REG.map1) {
    use('map1');
  }

  function get(id) {
    return (id && REG[id]) ? REG[id] : null;
  }

  global.SKMaps = Object.freeze({
    register: register,
    use: use,
    select: use,
    get: get,
    current: current,
    list: list,
    roomByTag: roomByTag,
    roomsByTag: roomsByTag,
    coverMeta: coverMeta,
    supportsMode: supportsMode,
    zonePolicy: ZONE_POLICY,
    zoneOrder: ZONE_ORDER,
    zoneForMap: zoneForMap,
    zoneForMode: zoneForMode,
    mapForMode: mapForMode,
    onChange: onChange
  });

  /* 挂载 window.SKMap 动态代理，始终指向当前激活地图定义 */
  if (typeof Proxy === 'function') {
    global.SKMap = new Proxy({}, {
      get: function (_, prop) {
        var cur = current();
        return cur ? cur[prop] : undefined;
      },
      has: function (_, prop) {
        var cur = current();
        return !!(cur && prop in cur);
      },
      ownKeys: function () {
        var cur = current();
        return cur ? Reflect.ownKeys(cur) : [];
      },
      getOwnPropertyDescriptor: function (_, prop) {
        var cur = current();
        return cur ? Object.getOwnPropertyDescriptor(cur, prop) : undefined;
      }
    });
  } else {
    global.SKMap = current();
  }
})(typeof window !== 'undefined' ? window : globalThis);

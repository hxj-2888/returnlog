# 多地图架构与几何规范 V2（MAP-SCHEMA-V2）

> **适用版本**：`返航录V3.5`  
> **真实代码真源**：`js/data/maps/registry.js`、`js/data/maps/map1.js`、`js/engine/geo.js`、`js/data/maps/map2.js`（Batch 2 落地目标）

---

## 1. 多地图注册表 `SKMaps` 规范（`js/data/maps/registry.js`）

### 1.1 导出接口（`Object.freeze`）
`window.SKMaps` 提供统一的地图注册、热切换与语义查询能力：

| 方法 | 签名 | 说明 |
|---|---|---|
| `register` | `register(mapDef) -> normalized \| null` | 注册地图定义（要求含 `mapDef.id`）；自动补全 `rooms[].tags`（缺省取 `[r.id]`）与 `COVER_META`；首个注册地图自动激活 |
| `use` | `use(id) -> mapDef \| null` | 热切换到指定 `id` 地图：同步更新 `window.SKMapData = mapDef`，调用 `SKGeo.rebuild(mapDef)` 重建可行走与 A* 网格，并触发 `onChange` 回调及 `window` 上的 `sk:mapchange` `CustomEvent` |
| `current` | `current() -> mapDef \| null` | 返回当前激活地图定义，未注册时回退 `window.SKMapData` |
| `list` | `list() -> Array<Summary>` | 按注册顺序列出地图摘要：`{ id, name, subtitle, baseImg, darkImg, previewImg, packId, bounds, roomCount, coverCount }` |
| `roomsByTag` | `roomsByTag(tag) -> Array<Room>` | 在当前地图中按 `r.id === tag` 或 `r.tags.indexOf(tag) >= 0` 返回匹配舱室数组 |
| `roomByTag` | `roomByTag(tag) -> Room \| null` | 返回 `roomsByTag(tag)` 首个命中舱室 |
| `coverMeta` | `coverMeta(kind) -> CoverMeta` | 查询掩体四档元数据：优先查当前地图 `COVER_META`，次选 `REG.map1.COVER_META`，最终回退 `DEFAULT_COVER_META`（`high` 档） |
| `onChange` | `onChange(fn) -> unsubscribe()` | 订阅切图事件，返回取消订阅函数；`SKAssets` 通过此钩子自动重载 `base` / `base_dark` |

### 1.2 向后兼容机制
1. **`window.SKMapData` 同步**：`SKMaps.use(id)` 直接把当前地图对象写入 `window.SKMapData`，确保只读 `SKMapData` 的历史模块透明切图。
2. **`window.SKMap` 动态代理**：通过 `Proxy` 始终将属性读取转发到 `SKMaps.current()`。
3. **双序加载队列 `window._SKMapDefs`**：单张地图文件（`map1.js` / `map2.js`）加载时把 `mapDef` 推入 `window._SKMapDefs`，若 `window.SKMaps && SKMaps.register` 已就绪则立即注册，否则由 `registry.js` 在初始化时批量消费 `_SKMapDefs` 并优先激活 `'map1'`。

---

## 2. Map 1「返航号」包装规范（`js/data/maps/map1.js`）

`map1.js` 在不破坏 `js/data/map.js`（`bounds: { w: 118, h: 94 }`, `scale: { px_per_tile: 56, corridor_w: 3.2 }`）的前提下，包装生成标准 `map1Def`：

1. **基础字段**：`id: 'map1'`、`name: '返航号'`、`subtitle: '经典星舰双层甲板'`、`baseImg: 'v4/base-lit.webp'`、`darkImg: 'v4/base-dark.webp'`、`previewImg: 'v4/base-lit.webp'`、`packId: 'map1'`。
2. **11 舱室 1:1 语义 `tags`**：
   - `bridge` → `['hub', 'bridge']`
   - 其余 10 舱室（`warehouse`、`cam`、`fun`、`armory`、`med`、`airlock`、`engine`、`ecosys`、`power`、`transit`）各映射同名 `[id]`。
3. **结构化 `modeAnchors`**：消除模式脚本硬编码房间名与绝对坐标：
   - `expedition`：`{ zoneCenter: [53, 32.8], extractTag: 'airlock', acts: [...] }`（定义第 1~4 幕 `nodeTags` / `breakerTags` / `bossTag` / `extractTag`）。
   - `control`：`{ hotspotPool, routeBans, seCluster, zones, spawns, openSpawns }`（7 热点多边形与双生点）。
   - `demolition`：`{ sites: [A(ecosys), B(cam)], defSpawnRoom: 'warehouse', atkSpawnRoom: 'armory', midRoom: 'transit' }`。
   - `spawn`：`{ hubRoom: 'bridge', blue, red, escort: { startRoom, startPoint, ambushPoint, waypoints }, extractDefault: 'transit' }`。
4. **`COVER_META`**：完整声明 74 种掩体的 `{ tier, blocksMove, blocksSight, blocksBullet, hitRMul, material }`（详见 `docs/COVER-SYSTEM.md`）。

---

## 3. Map 2「同心圆环站」数据结构与几何规范（`js/data/maps/map2.js`）

Map 2 以环形空间站拓扑为核心，**纯数据与几何结构驱动**（切图后由引擎几何底图绘制，无大图 404 风险）：

### 3.1 必须字段契约

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `id` / `packId` | `'map2'` | 注册标识与延迟资产包 ID |
| `name` / `subtitle` | 字符串 | `'同心圆环站'` / 副标题 |
| `baseImg` / `darkImg` | `null` | 路线图规定不画大图，保持 `null`；`SKAssets.getMapBaseSrc('map2')` 需配合渲染层几何兜底 |
| `scale` | `{ px_per_tile, corridor_w }` | `corridor_w` 与 `bounds` 保持正整数/正数 |
| `bounds` | `{ w, h }` | 地图外框尺寸（例如 `60×60` 或 `66×44`，中心居中） |
| `rings` | `Array<{ id, rIn, rOut }>` | 同心圆环带定义（如 `core`、`mid`、`outer` 三环内外半径） |
| `spokes` | `Array<number>` | 主径向通道角度集合（如 `[0, 90, 180, 270]` 四向辐射） |
| `rooms` | `Array<Room>` | 9~11 个语义舱室（含 `id, name, poly, rect, tags, doors, holes?`），覆盖核心 `tags`（`hub` / `bridge` 等），确保 `SKMaps.roomByTag(tag)` 可命中且至少含 `SKGeo.free` 可站立点 |
| `walls` | `Array<[[x1,y1],[x2,y2]]>` | 正交或基础隔墙线段 |
| `slantedWalls` | `Array<SlantedWall>` | 八边形/十六边形斜向隔墙，适配 `SKGeo.rayHitsSlantedWalls` 与可行走烘焙 |
| `doors` / `cover` | `Array` | 可通行门位与掩体布局（配合 `COVER_META`） |
| `modeAnchors` | `Object` | `expedition`、`control`、`demolition`、`spawn` 结构化锚点 |
| `COVER_META` | `Object` | 对齐四档掩体定义 |

### 3.2 `slantedWalls` 兼容数据格式（核对 `js/engine/geo.js`）
`SKGeo` 在可行走网格烘焙（`_wallBlocksPoint` L119-136）与射线求交（`_segHitsSlantedItem` L435-469）中支持以下数据结构：

| 格式 | 可行走栅格判定（`build()`） | 视线 / 弹道射线判定（`rayHitsSlantedWalls`） |
|---|---|---|
| 线段数组 `[[x1, y1], [x2, y2]]` | `d2seg < 0.36` 格判阻挡 | `segX` 线段求交 |
| 多边形顶点数组 `[[x, y], ...]`（`len >= 3`） | `inPoly(x, y, w)` | `segHitsPoly(x1, y1, x2, y2, w)` |
| 多边形对象 `{ poly: [[x, y], ...] }` | `inPoly(x, y, w.poly)` | `segHitsPoly(x1, y1, x2, y2, w.poly)` |
| 坐标线段对象 `{ x1, y1, x2, y2 }` 或 `{ a: [x1,y1], b: [x2,y2] }` | `d2seg < 0.36` 格判阻挡 | `segX` 线段求交 |
| OBB 对象 `{ cx, cy, hx, hy, cos, sin }` | （建议同时提供 `poly` 或采用线段/多边形格式以兼容 `build()`） | 局部旋转空间 AABB 射线求交（复用 `SKCorridorCover.segHitsWall`） |

> **建模建议**：在 `map2.js` 中优先采用 `[[x1, y1], [x2, y2]]` 或 `{ poly: [...] }` 表示 `slantedWalls`，可同时被 `SKGeo.build()` 栅格烘焙与 `SKGeo.rayHitsSlantedWalls()` 射线判定 100% 识别。

---

## 4. `SKGeo.rebuild(mapData)` 与几何判定规范（`js/engine/geo.js`）

### 4.1 动态重烘焙机制
`SKGeo.rebuild(mapData)` 接受目标地图定义（缺省取 `SKMaps.current() || SKMapData`）：
1. 读取 `CW = (M.scale && M.scale.corridor_w) || 3.2`，固定栅格步长 `GS = 0.6` 格。
2. 重新计算 `GW = Math.ceil(M.bounds.w / GS)`、`GH = Math.ceil(M.bounds.h / GS)`（导出只读 getter `SKGeo.CW` / `GW` / `GH`）。
3. 若 `GW * GH !== _AN`，自动重分配 `walk`（`Uint8Array`）与零分配 A* 工作区（`_aG`, `_aF`, `_aPrev`, `_aSeen`, `_aClosed`, `_aHeap`）；尺寸一致时直接 `walk.fill(0)` 零分配复用。
4. 调用 `build()` 重建可行走矩阵：
   - 房间 `_inRoom(x, y, r)`（支持多边形 `r.poly` 与镂空 `r.holes`）或走廊 `inCorr(x, y)` 置为 `1`；
   - 剔除 `coverBlocksMove(c)` 为真的掩体（支持 `c.poly` 多边形与 `[x, y, w, h]` 矩形，`0.12` 格膨胀）；
   - 剔除距 `walls` 线段 `< 0.36` 格的栅格；
   - 剔除 `slantedWalls` 命中的栅格。

### 4.2 几何与分层射线导出列表
`window.SKGeo`（`Object.freeze`）导出：
- **常量/只读属性**：`GS (0.6)`、`AGENT_R (0.30)`、`HIT_R (0.34)`、`CW`、`GW`、`GH`。
- **空间与移动**：`inPoly`、`d2seg`、`inCorr`、`roomAt`、`free`、`canStand`、`inCover`、`pushOutCorridor`、`resolveMove`、`nearestFree`、`pathClear`、`smoothPath`、`astar`、`idx`、`astarCalls()`、`astarReset()`。
- **掩体与分层射线**：`coverMeta`、`coverBlocksMove`、`coverBlocksSight`、`coverBlocksBullet`、`segX`、`segHitsAABB`、`segHitsPoly`、`rayHitsSlantedWalls`、`los`、`losWalls`、`losSight`、`losBullet`、`rebuild`。

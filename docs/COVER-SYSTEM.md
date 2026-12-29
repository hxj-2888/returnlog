# 四档实体掩体与视觉枪口共线规范（COVER-SYSTEM）

> **适用版本**：`返航录V3.5`  
> **真实代码真源**：`js/data/maps/map1.js#COVER_META`、`js/engine/geo.js`、`js/game.js#tickBullets`、`js/view/render.js#GUN_Z`

---

## 1. 四档实体掩体分级体系

所有实体建模物件均参与移动阻挡（除地面栅格特例 `airlock_vent`），并按高度档位区分视野阻挡、平射弹道截停与方向性受击面积缩减：

| 掩体档位 (`tier`) | `blocksMove` | `blocksSight` | `blocksBullet` | `hitRMul` | 紧贴迎向有效受击半径 (`0.55 × hitRMul`) | 战术语义与反馈 |
|---|---|---|---|---|---|---|
| **`high`（高掩体）** | `true` | `true` | `true` | `0` | 完全遮蔽（射线 100% 截停） | 换弹、打药、断视野绕柱、包点核心硬掩体；撞击爆出对应材质火花 |
| **`glass`（透明高掩体）** | `true` | `false` | `true` | `0` | 完全遮蔽（射线 100% 截停） | 透视但打不穿（全息屏、生态培养罐、监控墙）；撞击爆出玻璃火花 |
| **`low`（低/半掩体）** | `true` | `false` | `false` | `0.65` | `0.55 × 0.65 = 0.3575`（约 `0.36` 格） | 主力交火掩体；`(0.36, 0.55]` 擦边弹视作击中掩体并触发材质火花 |
| **`knee`（矮物件）** | `true`（`airlock_vent` 为 `false`） | `false` | `false` | `0.85` | `0.55 × 0.85 = 0.4675`（约 `0.47` 格） | 椅子/推车/矮箱等，保留实体碰撞并小幅缩减受击半径 |

### 1.1 `SKGeo` 分层查询接口（`js/engine/geo.js`）
- `SKGeo.coverMeta(kind)`：优先读 `SKMaps.coverMeta(kind)`，次选 `M.COVER_META[kind]`，兜底 `DEFAULT_COVER_META`（`high` 档；可踩地面装饰返回 `blocksMove: false`）。
- `SKGeo.coverBlocksMove(c)`：判断掩体是否阻挡移动（用于构建可行走网格 `walk`）。
- `SKGeo.coverBlocksSight(c)`：仅 `high` 等 `blocksSight: true` 的掩体阻挡视线。
- `SKGeo.coverBlocksBullet(c)`：`high` 与 `glass` 等 `blocksBullet: true` 的掩体截停平射子弹。
- `SKGeo.losSight(x1, y1, x2, y2)`：墙体 + `slantedWalls` + `coverBlocksSight(c)` + 走廊动态 OBB 掩体。
- `SKGeo.losBullet(x1, y1, x2, y2)`：墙体 + `slantedWalls` + `coverBlocksBullet(c)` + 走廊动态 OBB 掩体。

> **现行口径备注**：`js/game.js` L329-393 中 `isSolidCover(c)` 与 `window.SKCoverBlocksRay`（`coverBlocksRay`）负责平射碰撞、手雷减伤与火区遮挡判定；`SKGeo.losSight / losBullet` 与 `SKMaps.coverMeta` 为多地图与四档分层判定提供统一元数据底座。

---

## 2. 74 种 `COVER_META` 全量汇总（`js/data/maps/map1.js`）

`map1.js` 中 `COVER_META` 共登记 **74 种**掩体类型（73 种 `js/data/map.js` 舱室家具 + 1 种走廊阻断墙 `corridor_wall`），统计分布：`high` **28** 种、`glass` **3** 种、`low` **34** 种、`knee` **9** 种。

### 2.1 `high` 档（28 种 · `blocksMove=true, blocksSight=true, blocksBullet=true, hitRMul=0`）

| `kind` | `material` | `kind` | `material` | `kind` | `material` |
|---|---|---|---|---|---|
| `corridor_wall` | `armor` | `armory_gunrack` | `armor` | `airlock_tankbox` | `steel` |
| `bridge_column` | `steel` | `armory_targetlane` | `armor` | `ecosys_oxygen` | `steel` |
| `engine_reactor` | `armor` | `airlock_hatch` | `armor` | `ecosys_growrack` | `wood` |
| `engine_cylinder` | `steel` | `airlock_manifold` | `armor` | `cam_servercab` | `glass` |
| `engine_compressor` | `steel` | `airlock_cylrack` | `steel` | `med_sterilizer` | `steel` |
| `power_switchgear` | `steel` | `airlock_cabinets` | `steel` | `med_medcab` | `glass` |
| `power_transformer` | `steel` | `airlock_cabinets_se` | `steel` | `fun_arcade` | `glass` |
| `power_breakerbank` | `steel` | `airlock_cabinets_sw` | `steel` | `fun_racer` | `glass` |
| `warehouse_rack_west` | `armor` | `airlock_tank` | `steel` | `fun_jukebox` | `glass` |
| `warehouse_rack_east` | `armor` | | | | |

### 2.2 `glass` 档（3 种 · `blocksMove=true, blocksSight=false, blocksBullet=true, hitRMul=0`）

| `kind` | `material` | 说明 |
|---|---|---|
| `ecosys_tank` | `glass` | 生态舱培养罐 |
| `bridge_holoscreen` | `glass` | 中央会议室全息屏 |
| `cam_screenwall` | `glass` | 监控室监控墙 |

### 2.3 `low` 档（34 种 · `blocksMove=true, blocksSight=false, blocksBullet=false, hitRMul=0.65`）

| `kind` | `material` | `kind` | `material` | `kind` | `material` |
|---|---|---|---|---|---|
| `bridge_table` | `wood` | `med_ventilator` | `glass` | `power_gauge` | `glass` |
| `bridge_sideboard` | `steel` | `armory_workbench` | `armor` | `cam_opsdesk` | `glass` |
| `bridge_navconsole` | `glass` | `armory_ammocrate` | `wood` | `cam_codecrack` | `glass` |
| `bridge_recorddesk` | `glass` | `armory_issuedesk` | `wood` | `ecosys_irrigation` | `steel` |
| `transit_diningtable` | `wood` | `armory_vise` | `armor` | `ecosys_climate` | `glass` |
| `transit_servicecounter` | `steel` | `warehouse_pallet` | `wood` | `ecosys_shrub` | `wood` |
| `transit_drinkbar` | `glass` | `warehouse_packbench` | `wood` | `airlock_console` | `glass` |
| `fun_gametable` | `wood` | `warehouse_receiving` | `wood` | `airlock_console_e` | `glass` |
| `med_bed` | `steel` | `warehouse_terminal` | `glass` | `airlock_panel` | `glass` |
| `med_surgery` | `steel` | `engine_toolbench` | `steel` | `airlock_gauges` | `glass` |
| `med_monitor` | `glass` | `engine_fusepanel` | `steel` | `airlock_pump` | `steel` |
| `airlock_pipebox` | `steel` | | | | |

### 2.4 `knee` 档（9 种 · `blocksSight=false, blocksBullet=false, hitRMul=0.85`）

| `kind` | `blocksMove` | `material` | `kind` | `blocksMove` | `material` |
|---|---|---|---|---|---|
| `bridge_chair` | `true` | `wood` | `engine_partscart` | `true` | `steel` |
| `fun_stool` | `true` | `wood` | `cam_archivebox` | `true` | `wood` |
| `med_supplycart` | `true` | `steel` | `ecosys_tree` | `true` | `wood` |
| `transit_platecart` | `true` | `steel` | `airlock_vent` | `false` | `steel` |
| `transit_trayreturn` | `true` | `steel` | | | |

---

## 3. 方向性受击半径公式与实现（`js/game.js#tickBullets`）

在 `js/game.js` L5214-5271 中，玩家与 AI 子弹共享完全一致的受击缩减判据（遵守 R20 平等红线）：

1. **基准受击半径**：`baseHitR = 0.55` 格。当子弹步进线段 `(ox, oy) -> (nx, ny)` 到目标 `(tg.x, tg.y)` 最短距离 `hitD <= 0.55` 时进入掩体方向校验。
2. **最近掩体投影点与方向条件**：对 `M.cover` 中 `tier` 为 `'low'` 或 `'knee'` 且 `0 < hitRMul < 1` 的每个掩体：
   - 计算目标到掩体矩形最近点 `(cx, cy)`：
     ```text
     cx = clamp(tg.x, c.x, c.x + c.w)
     cy = clamp(tg.y, c.y, c.y + c.h)
     distToCov = hypot(cx - tg.x, cy - tg.y)
     ```
   - **贴近掩体约束**：`distToCov <= 0.85` 格。
   - **来弹方向夹角约束**：记来弹反方向单位向量为 `(inX, inY) = (-dirX, -dirY)`，要求目标指向掩体方向与来弹反方向点积 `cosAng = (dx * inX + dy * inY) / distToCov > 0.35`。
   - **同侧/向外开火豁免**：记射手起点 `(fx, fy)` 沿来弹反方向的投影 `originAlong = (fx - tg.x) * inX + (fy - tg.y) * inY`，必须满足 `originAlong > distToCov + 0.05`（确保掩体位于射手与受击者之间；被绕后打背身/侧翼或贴掩体同侧交火时恢复满半径 `0.55`）。
3. **有效受击半径公式**：在所有命中条件掩体中取最小 `hitRMul`：
   $$\text{effHitR} = \begin{cases} 0.55 \times \text{hitRMul}, & \text{存在有效夹持掩体} \\ 0.55, & \text{无有效遮挡} \end{cases}$$
   - `low` 掩体：`effHitR = 0.55 * 0.65 = 0.3575`
   - `knee` 掩体：`effHitR = 0.55 * 0.85 = 0.4675`
4. **擦边火花结算**：若 `hitD > effHitR`（即落在 `(effHitR, 0.55]` 区间），判定子弹擦边命中掩体模型：调用 `emitWallImpact(ox, oy, covHit.hx, covHit.hy, bl.ang)` 产生对应 `material`（`steel / glass / wood / armor`）火花并销毁子弹，不对目标造成伤害。

---

## 4. `GUN_Z` 视觉枪口抬升共线规范（`js/view/render.js`）

### 4.1 设计边界
角色世界坐标 `(a.x, a.y)` 锚定在脚底，而持枪胸口/枪口视觉离地高度约为 `0.38 ~ 0.42` 格。为消除脚底冒火与弹道错位，**`js/view/render.js` 仅在渲染层做 Y 轴视觉抬升，物理移动、子弹步进与 `losNow` 射线判定保持脚底地面层零改动**。

### 4.2 统一高度函数与 4 处共线对齐
`js/view/render.js` L42-45 定义唯一枪口高度常量与插值函数：

```js
const GUN_Z = 0.38;
function gunZFor(ang) {
  return Number.isFinite(ang) ? (GUN_Z + Math.max(0, -Math.sin(ang)) * 0.04) : GUN_Z;
}
```

- 正面/水平朝向：`gunZFor(ang) = 0.38` 格；朝上背身（`-Math.sin(ang) > 0`）平滑插值至 `0.42` 格。
- 四类渲染元素严格减去 `z * VIEW.s`：
  1. **枪口焰 `f.type === 'muzzle'`**（L1395-1396）：`mz = (f.z ?? gunZFor(f.ang)) * VIEW.s`，`y = SY(f.y) - mz`。
  2. **即时弹道 `f.type === 'tracer'` / `'shot'`**（L1382-1383、L1615-1617）：起点 `y1` 与终点 `y2` 均减去 `z * VIEW.s`。
  3. **飞行子弹曳光 `G.bullets`**（L2749-2755）：头部 `by = SY(bl.y) - bz` 与尾迹终点 `ty = SY(bl.y - sin(bl.ang) * tailTile) - bz` 同步减去 `bz = (bl.z ?? gunZFor(bl.ang)) * VIEW.s`。
  4. **预期射击中线**（L2974-2980）：物理 `losNow` 截断距离 `midT` 不变，绘制起点 `(SX(mwx), SY(mwy) - gz)` 至截断点 `(SX(ex), SY(ey) - gz)` 统一抬升 `gz = gunZFor(a0) * VIEW.s`。

---

## 5. 全方向走廊 OBB 掩体联动（`js/engine/corridor-cover.js`）
- 除静态 `M.cover` 外，`SKCorridorCover` 为每局生成的走廊 OBB 掩体（涵盖横向、竖向及斜向走廊 `c2`/`c11`）提供 `pointInWall`、`pushOutCircle`、`segHitsWall`、`anySegHits`、`nearestWall`、`getCorners` 接口。
- 在 `js/game.js` 中，走廊 OBB 掩体统一计入 `coverBlocksRay` 与 `resolveImpactMaterial`（材质统一为 `'armor'`），与静态 `high` 掩体共享一致的弹道截停与爆炸 70% 掩体减伤逻辑。

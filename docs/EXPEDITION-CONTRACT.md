# 探险模式可复用引擎底座契约（EXPEDITION-CONTRACT）

> **适用版本**：`返航录V3.5`  
> **覆盖模块**：7 个 P0 纯 IIFE 引擎底座，全部位于 `js/engine/`，零第三方依赖、零 `import/export`、兼容 `file://` 离线运行与独立加载。

| 全局命名空间 | 文件路径 | 核心职责 | 可选协同依赖 |
|---|---|---|---|
| `window.SKModeUtils` | `js/engine/mode-utils.js` | 数学工具、洗牌、安全房间选点、圆角路径、世界坐标信标绘制 | `SKMaps` / `SKGeo` / `SKMapData` |
| `window.SKStatus` | `js/engine/status.js` | 限时/永久状态效果、叠加策略、护盾吸收、DoT/Regen 积分 | 无 |
| `window.SKZones` | `js/engine/zones.js` | 圆形读条/占领/撤离区、敌我争夺停滞、无人衰减与进度弧渲染 | `SKModeUtils` |
| `window.SKPickups` | `js/engine/pickups.js` | 弹药/医疗/遗物/电池/任务物件生成、TTL 过期、触碰拾取与绘制 | `SKModeUtils` |
| `window.SKEntities` | `js/engine/entities.js` | PvE 实体（守卫/无人机/首领）生命周期、护盾扣血、A* 寻路索敌与绘制 | `SKStatus` / `SKGeo` / `SKCoverBlocksRay` / `SKThrowables` |
| `window.SKThrowables` | `js/engine/throwables.js` | 手雷/燃烧弹/烟雾弹抛物线反弹、三角交互、70% 掩体减伤与序列帧渲染 | `SKGeo` / `SKCoverBlocksRay` / `SKCorridorCover` / `SKSanity` / `SKAssets` / `SKEntities` |
| `window.SKRespawn` | `js/engine/respawn.js` | 跨模式安全复活选点（`preferredTags`、防卡墙、避敌人视线与火区） | `SKMaps` / `SKGeo` / `SKCoverBlocksRay` / `SKThrowables` |

---

## 1. `SKModeUtils`（`js/engine/mode-utils.js`）

### 导出 API
- `clamp(v, lo, hi)`：将 `v` 夹逼到 `[lo, hi]`（若 `lo > hi` 自动交换区间）。
- `dist(ax, ay, bx, by)`：返回 `Math.hypot(bx - ax, by - ay)`。
- `lerp(a, b, t)`：返回 `a + (b - a) * t`。
- `shuffleInPlace(arr, rng)`：Fisher-Yates 原地洗牌并返回 `arr`，可选自定义随机数函数 `rng`。
- `shuffle(arr, rng)`：返回洗牌后的新数组（非数组返回 `[]`）。
- `pickRoomSpot(map, tag, opts)`：按 `tag`（优先 `SKMaps.roomByTag(tag)`，再匹配 `r.id / r.tag / r.name / r.tags`）寻找安全可站立点。
  - `opts`：`{ rng, margin, preferCenter, attempts=24, pad=0.35, wallPad=0.42, walkable(x, y, rm), avoid: [{ x, y, r }] }`。
  - 返回：`{ x, y, room } | null`（随机采样失败时自动步进网格遍历，最终兜底 `SKGeo.nearestFree` 或房间中心）。
- `safeRoundRect(ctx, x, y, w, h, r)`：跨浏览器兼容圆角路径绘制（自动修正负宽高）。
- `drawWorldBeacon(ctx, x, y, opts)`：绘制工业风圆形信标、脉冲外框、四向刻度、菱形锚点、进度弧与钢牌标签。
  - `opts`：`{ r|radius, camera, SX, SY, s|scale|VIEW, color='#6fe3f2', fillColor, lineWidth=1.8, dashed, pulse, time|t, progress, progressColor, label, font, borderColor, textColor }`。

### 调用示例
```js
var spot = SKModeUtils.pickRoomSpot(SKMaps.current(), 'warehouse', {
  preferCenter: false,
  avoid: [{ x: 53, y: 32.8, r: 2.0 }]
});
SKModeUtils.drawWorldBeacon(ctx, spot.x, spot.y, {
  r: 2.2, SX: SX, SY: SY, s: VIEW.s,
  progress: 0.6, pulse: true, time: T, label: '物资信标'
});
```

---

## 2. `SKStatus`（`js/engine/status.js`）

### 导出 API
- `apply(agent, spec)`：在 `agent._skStatuses` 上施加状态效果，返回状态条目对象或 `null`。
  - `spec`：`{ id, dur=Infinity, speedMul=1, knockbackMult=1, ccImmune=false, shield=0, dot=0, regen=0, dmgMul=1, stack='refresh', maxStacks=Infinity }`。
  - `stack` 叠加策略：`'refresh'` / `'replace'`（刷新时长与数值，默认）、`'keep'` / `'ignore'`（保留已有）、`'extend'`（累加剩余时长，取大护盾/DoT/Regen）、`'max'`（取最大时长/倍率保护）、`'add'` / `'stack'`（受 `maxStacks` 限制累加护盾与倍率）、`'multi'`（允许同 `id` 多实例并存）。
- `tick(agent, dt, hooks)`：推进时长、结算整点 `dot`（扣血）与 `regen`（回血，受上限钳位），自动清理到期状态。
  - 自动兼容 `_extHp`（同步回写 `hp`）、`hp`、`_brawlHp` 三种生命字段。
  - `hooks`：`{ onDot(agent, dealt, st), onRegen(agent, gained, st), onExpire(agent, st) }`。
- `absorbDamage(agent, dmg)`：按状态列表顺序扣除 `st.shield` 护盾值，返回穿透护盾后的**剩余伤害**（纯护盾条目耗尽时自动移除）。
- `getModifiers(agent)`：聚合当前有效状态倍率，返回 `{ speedMul, knockbackMult, ccImmune, shieldTotal, dmgMul, activeIds }`。
- `clear(agent, id)`：移除指定 `id`（不传 `id` 则清空全部），返回是否发生移除（`boolean`）。
- `has(agent, id)`：查询当前是否持有未到期的指定 `id` 状态（`boolean`）。

### 调用示例
```js
SKStatus.apply(player, { id: 'nano_shield', dur: 12, shield: 40, speedMul: 1.15, stack: 'refresh' });
var mods = SKStatus.getModifiers(player); // { speedMul: 1.15, shieldTotal: 40, ... }
var hpDmg = SKStatus.absorbDamage(player, 25); // hpDmg === 0, shieldTotal === 15
SKStatus.tick(player, dt, { onExpire: function (ag, st) { /* 到期回调 */ } });
```

---

## 3. `SKZones`（`js/engine/zones.js`）

### 导出 API
- `create(cfg)`：创建圆形交互区实例。
  - `cfg`：`{ id, x, y, r|radius=2.5, label='', dur=5, decayRate=0, teamFilter=null, mode='hold'|'channel'|'extract', color, meta=null, progress=0, active=true, completed=false, ownerTeam=null, repeatable=false, contestByEnemy=false }`。
  - 返回区对象额外维护：`contested: false`、`occupants: []`。
- `tick(zones, agents, dt, hooks)`：支持传入单个区对象或区数组。
  - 过滤存活且未倒地/拘留/幽灵状态的单位（`a.alive !== false && !a.downed && !a.detained && !a.ghost`），并支持 `hooks.filter(a, z)`。
  - 按 `z.teamFilter`（支持 `null`、字符串 `'human'`/`'alien'`、数组或函数 `filter(a, z)`）区分合资格占领者与敌对打断者；多阵营同圈或 `contestByEnemy && hasEnemy` 时置 `z.contested = true` 并暂停推进。
  - 无人占领且 `z.decayRate > 0` 时按 `decayRate * dt` 衰减进度，归零清空 `ownerTeam`。
  - `hooks`：`{ filter(a, z), onEnter(z, a), onExit(z, a), onTick(z, eligible, step), onComplete(z, eligibleSnapshot) }`。
- `draw(ctx, zones, viewOpts)`：渲染激活中的区域；优先调用 `SKModeUtils.drawWorldBeacon`，未加载时自动回退原生 Canvas 圆环与进度弧。
  - `viewOpts`：`{ SX, SY, s, scale, VIEW, time, T }`。

### 调用示例
```js
var extZone = SKZones.create({
  id: 'airlock_extract', x: spot.x, y: spot.y, r: 2.6,
  dur: 6, mode: 'extract', teamFilter: 'human', contestByEnemy: true, label: '气闸撤离点'
});
SKZones.tick([extZone], G.agents, dt, {
  onComplete: function (z, crew) { /* 撤离完成 */ }
});
SKZones.draw(ctx, [extZone], { SX: SX, SY: SY, VIEW: VIEW, T: T });
```

---

## 4. `SKPickups`（`js/engine/pickups.js`）

### 导出 API
- `spawn(cfg)`：创建世界拾取物对象。
  - `cfg`：`{ id, kind='supply', x, y, r|radius=1.1, label, color, ttl=Infinity, active=true, payload=null, phase, filter, meta=null }`。
  - 内置 `kind` 默认标签与配色：`'ammo'`（弹药 `#d4a862`）、`'med'`（医疗 `#7fa870`）、`'relic'`（遗物 `#6fe3f2`）、`'battery'`（电池 `#8bb8d6`）、`'quest'`（物件 `#b89b6e`）、`'supply'`（补给 `#9aa6b4`）。
- `tick(list, agents, dt, onPick, opts)`：原地压缩清理失效/过期拾取物并返回 `list`。
  - `onPick` 可传回调 `function (agent, item)` 或 `{ onPick, filter }`；若 `onPick` 返回 `false`，则本次不消耗该拾取物（保留在场）。
  - 支持条目级 `item.filter(a, item)` 与调用级 `opts.filter(a, item)`。
- `draw(ctx, list, viewOpts)`：按 `kind` 绘制呼吸底座光环、矢量徽记（十字/弹匣/电池/菱形）及钢牌标签；`viewOpts` 支持 `{ SX, SY, s, scale, VIEW, showLabels, font }`。

### 调用示例
```js
var pickups = [SKPickups.spawn({ kind: 'relic', x: 48.8, y: 8.45, payload: { tier: 1 } })];
SKPickups.tick(pickups, G.agents, dt, function (agent, item) {
  if (agent.alien) return false; // 异形不可拾取
  return true;
});
SKPickups.draw(ctx, pickups, { SX: SX, SY: SY, VIEW: VIEW });
```

---

## 5. `SKEntities`（`js/engine/entities.js`）

### 导出 API
- `spawn(cfg)`：创建与模式解耦的 PvE 实体（`_skEntity: true`）。
  - `cfg`：`{ id, kind='guard'|'drone'|'boss', name, x, y, vx=0, vy=0, r|radius=0.45, hp=100, maxHp, speed=2.2, dmg=15, attackRange=6.0, attackCd=1.2, aggroRange=10.0, team='pve', aiState='idle', alive, meta, ang=0, homeX, homeY, initCd=0, corpseTtl=2.5 }`。
  - `meta` 常用扩展键：`{ color, rim, returnHome, ignoreLos, senseRange, corpseTtl }`。
- `damage(ent, dmg, src, hooks)`：优先经 `SKStatus.absorbDamage(ent, raw)`（回退 `ent._extShield`）吸收护盾，再扣减 `ent.hp`；触发受击闪白（`_hitFlash = 0.16`）、血条延迟尾迹（`_hpHitT = 0.48`）。
  - `hooks`：`{ onHit(ent, dealt, src, { raw, remain, absorbed }), onDeath(ent, src, { dealt, absorbed }) }`。
  - 返回：`{ dealt, hp, dead, absorbed }`。
- `tick(list, targets, dt, hooks)`：
  1. 尸体超时清理（默认 `2.5s`，`hooks.keepCorpses === true` 时保留）；
  2. 积分 `SKStatus.tick` 与 `speedMul` / `dmgMul`；
  3. 集成独立击退速度 `_knockVx / _knockVy / _knockT`；
  4. 若提供 `hooks.onThink(ent, targets, stepDt)` 且返回 `false`，可完全自定义该帧 AI 行为；
  5. 索敌结合 `SKGeo.losWalls/los`、`SKCoverBlocksRay`、`SKThrowables.blocksSight`，追击调用 `SKGeo.astar` + `resolveMove` / `free` 滑墙，进入 `attackRange` 调用 `hooks.onAttack(ent, tgt, effDmg, stepDt)`（缺省走 `defaultAttack`）。
- `draw(ctx, list, viewOpts)`：按 `boss`（八角）/ `drone`（菱形）/ `guard`（六角）绘制冷钢装甲体、接地阴影、血条延迟衰减与名称；支持 `visibleAt(x, y)` 迷雾裁剪与 `showAll`。

### 调用示例
```js
var mobs = [SKEntities.spawn({ kind: 'boss', name: '虚空议长', x: 53, y: 32.8, r: 0.72, maxHp: 1200, dmg: 28 })];
SKEntities.tick(mobs, G.agents, dt, {
  throwCtx: throwState,
  onAttack: function (ent, tgt, effDmg) { /* 自定义发射弹幕或近战 */ },
  onDeath: function (ent) { /* 首领击杀推进幕数 */ }
});
SKEntities.draw(ctx, mobs, { SX: SX, SY: SY, s: VIEW.s, visibleAt: visibleAt });
```

---

## 6. `SKThrowables`（`js/engine/throwables.js`）

### 导出 API（`Object.freeze`）
- `createState()`：返回独立容器 `{ proj: [], fires: [], smokes: [], blasts: [] }`。
- `throw(ctx, owner, type, target, hooks)`：生成抛物线投掷物（`type`: `'grenade' | 'molotov' | 'smoke'`）。
  - `target` 支持 `[x, y]`、`{ x, y, ratio, flyDur, fuseSec }` 或 `{ ang, dist, ratio, flyDur, fuseSec }`。
  - 弹道计算 `traceTrajectory` 会与墙体/门/掩体（`SKCoverBlocksRay` / `SKCorridorCover`）判定，支持至多 1 次碰撞反弹；高抛落入掩体内部时自动沿末段回退至 `free()` 合法点。
  - 返回 `proj` 对象（若 `hooks.onThrow(proj, ctx) === false` 则取消投掷返回 `null`）。
- `tick(ctx, dt, hooks)`：推进飞行、引信、爆炸、火区 0.25s DoT、烟雾遮蔽窗口，并同步 `ctx.G.smokeClouds = st.smokes`。
  - **烟火雷三角交互**：
    - `grenade` 爆炸调用 `disperseSmokesByGrenade` 立即吹散邻近烟雾；
    - `smoke` 展开调用 `extinguishFiresBySmoke` 立即熄灭重叠火区，并在存活期间持续扑灭同侧火区；
    - `molotov` 落地若与无掩体遮挡的活跃烟雾重叠，则直接被阻断熄灭、不产生火区。
  - **掩体 70% 减伤**：手雷命中范围内目标时，若 `coverRayBlocked` 为真，伤害与击退距离均乘以 `0.3`。
  - **四钩子**：`hooks.onThrow(proj, ctx)`、`hooks.onExplode(ev, ctx)`、`hooks.onFireTick(fire, target, dmgPerTick, ctx)`、`hooks.onSmokeBlock(ev, ctx)`；另支持 `hooks.agents`、`hooks.friendlyFire`、`hooks.coverBlocksRay`、`hooks.onDamage`、`hooks.applyKnockback`。
- `draw(ctx, stateOrG, viewOpts)`：按蓝/橙阵营绘制火区（优先 `fx_molotov_blue` / `fx_molotov_fire`）、烟雾云（`fx_smoke_cloud`）、手雷波纹（`fx_nade_blast`）与空中阴影/本体；贴图未就绪时自动回退粒子渐变。
- `blocksSight(ctx, x1, y1, x2, y2, hooks)`：查询线段是否被活跃烟雾遮蔽（紧贴 `<= closeSeeR = 1.35` 格例外，触发 `hooks.onSmokeBlock`）。

### 调用示例
```js
var throwState = SKThrowables.createState();
var tCtx = { G: G, M: M, _throwState: throwState, free: free, doorBlockedSegment: doorBlockedSegment };
SKThrowables.throw(tCtx, G.me, 'smoke', { x: 40, y: 55 });
SKThrowables.tick(tCtx, dt, {
  onExplode: function (ev) { /* 处理爆炸/展开反馈 */ },
  onSmokeBlock: function (ev) { /* 烟灭火或视线遮蔽 */ }
});
SKThrowables.draw(ctx, tCtx, { SX: SX, SY: SY, s: VIEW.s, T: T });
```

---

## 7. `SKRespawn`（`js/engine/respawn.js`）

### 导出 API（`Object.freeze`）
- `pickSafeSpot(map, agents, opts)`：为复活/刷新计算最安全的可行走坐标（**绝不返回 `null` 或卡墙坐标**）。
  - `opts`：`{ team, alien, self, preferredTags, minEnemyDist=6.0, minWallClear=0.35, avoidDangerZones, fires, throwCtx, los, coverBlocksRay, fallbackSpot }`。
  - **选点策略**：
    1. 通过 `SKMaps.roomsByTag(tag)` 优先在 `preferredTags` 房间内按格采样安全点；
    2. 结合 `SKGeo.walkable / free / canStand` 与墙体最小净空 `minWallClear` 过滤；
    3. 综合评估是否处于危险区/火区（`+10000`）、是否避开敌方视线（`+2000`）、是否满足最小敌距 `minEnemyDist`（`+500`）、到最近敌人距离及友军防扎堆惩罚；
    4. 若 `preferredTags` 内无达标安全点，自动扩大至全图其余舱室搜索；极端情况下走 `fallbackSpot` → 首房中心 `nearestFree` → `[50, 33]` 保底。
  - 返回：`{ x, y, room, safe, minEnemyDist, losExposed, inDanger }`。

### 调用示例
```js
var sp = SKRespawn.pickSafeSpot(SKMaps.current(), G.agents, {
  team: 'human',
  preferredTags: ['hub', 'transit'],
  minEnemyDist: 7.0,
  throwCtx: tCtx
});
agent.x = sp.x;
agent.y = sp.y;
```

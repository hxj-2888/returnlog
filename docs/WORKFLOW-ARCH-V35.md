# 新返航录 V3.6 工程架构与拆解契约

> **版本口径**：`返航录V3.6`（唯一真源 `js/config/version.js#SKConfig.version`，同步 `package.json` `3.6.0`）  
> **定位**：`ARCHITECTURE.md` 与 `AGENTS.md` 的 V3.6 工程落地细则，合并现行轻量验收口径。

## 1. 运行时与加载顺序铁律

- 零构建、`file://` 离线可玩，全仓采用经典 `<script>` + IIFE 挂载 `window.SK*`，严禁 `import/export`、`fetch()` 与运行时第三方依赖。
- `index.html` 是唯一加载清单，核心依赖顺序不可破坏：
  1. `js/config/version.js` → `js/data/map.js` → `js/data/maps/{map1,map2,registry}.js` → `js/engine/corridor-cover.js` → `js/engine/geo.js`
  2. `js/ai/sanity.js` 必须早于 `js/ai/traits.js` 与 `js/engine/weapon-economy.js`
  3. `js/ai/bot-base.js` 必须早于 `js/modes/registry.js` 与各模式脚本
  4. 通用底座 `js/engine/{mode-utils,status,zones,pickups,entities,respawn,throwables}.js` 须早于 `js/modes/expedition.js` 与 `js/game.js`

## 2. 核心架构约束一：母底 + 特化钩子契约

### 2.1 `SKBotBase`（`js/ai/bot-base.js`）统一 AI 母底
- **母底沉淀**：所有非推理模式的通用战斗与经济能力集中于 `SKBotBase`：
  - 统一帧推进 `tickCommon(ctx, a, dt)`（开火冷却、点射停顿、商店决策）；
  - R20 平等难度原语：`getDiffProfile`、`tickBackTurn`、`tickAiReaction`、`aimTargetAngle`；
  - 掩体/探头/烟雾遮蔽公共判据与唯一经济入口 `tickWeaponEconAI`（统一走 `SKWeaponEcon`，禁止模式私自扣分发货）。
- **模式特化钩子**：模式通过 `SKModes.register(id, impl)` 或 `SKBotBase.registerModeAdapter(id, adapter)` 仅挂载规则差异（`think` 与 `econPolicy`），严禁在模式文件内复制通用寻路、瞄准、掩体或换弹逻辑。

### 2.2 `SKMaps`（`js/data/maps/registry.js`）多地图注册表
- **职责边界**：`SKMaps` 统一管理地图注册（`register`）、切换（`use`）与当前图查询（`current`），并通过 `roomsByTag`、`roomByTag`、`coverMeta` 暴露语义化空间与 4 级掩体元数据。
- **禁硬编码铁律**：所有模式、AI 与渲染代码严禁硬编码 Map 1 房间 ID 或死坐标，必须通过 `SKMaps.roomByTag` / `roomsByTag` 按标签查询。

## 3. 核心架构约束二：大文件拆分路线

- **新增文件硬指标**：目标 ≤600 行，硬上限 ≤800 行；单函数建议 ≤200 行（台账见 `docs/file-budgets-js.json`）。
- **存量禁叠原则**：严禁继续向既有超大文件塞入新系统，新增子功能必须先外提独立模块并按顺序接入 `index.html`。
- **后续优先拆解目标与切片方向**：

| 优先目标 | 当前规模 | 建议切片方向 |
|---|---|---|
| `js/game.js` | ~7,487 行 | 按职责外提：战斗命中/弹道结算、输入路由、夜/日状态机、`boot` 装配壳 |
| `js/view/render.js` | ~4,111 行 | 按图层外提：世界底图/灯光、角色与武器绘制、特效/投掷物、小地图与指示器 |
| `js/engine/meeting.js` | ~4,041 行 | 按阶段外提：会议上下文组装、发言排期与去重、投票计票状态机 |
| `js/modes/control.js` | ~3,650 行 | 剥离热点状态与计分、复活压力评估、热点专属 HUD，其余战斗归母底 |
| `js/modes/escort.js` | ~3,062 行 | 剥离护送路线与博士状态机、护卫/伏击站位特化，其余战斗归母底 |
| `js/ai/bot-base.js` | ~1,335 行 | 拆分母底调度核、掩体/探头选位子模块、武器经济策略子模块 |

## 4. 轻量验收口径（T3）

1. **真源与读数分离**：改行为动 `js/` 即真源；跑出的门禁/胜率/帧耗仅属 T3 读数，禁止把台账或报告当作真源。
2. **单一现值**：现行门禁与基准读数仅在 `CHANGELOG.md` 最新批次的「读数变化」段声明一次，其余文档只写指针不复制数字。
3. **台账三段式**：`CHANGELOG.md` 每批固定写全「本批改动 → 读数变化 → 下一批立项依据」；改逻辑必写当批实跑读数，纯文档批写明未改 `js/`。
4. **常用验收命令**：

```powershell
# 全量语法检查（提交前必跑）
Get-ChildItem js,tests -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }

# 自动化端到端门禁（板校验 + 主页/8模式/26任务实拍 + 模式冒烟）
npm run e2e

# 完整收口门禁（含资产守卫与 T3 体检）
npm run e2e:full

# 专项单跑
npm run plate:check
npm run smoke:modes
npm run guard
```

# 新返航录 V3.5 工程架构与跨模块契约（WORKFLOW-ARCH-V35）

> **版本口径**：`返航录V3.5`（真源 `js/config/version.js#SKConfig.version`，同步 `package.json` `3.5.0`）  
> **架构位阶**：本文档属架构文档栏，服从根 `ARCHITECTURE.md`（`T1 / T2 / T3` 三层约束）与 `AGENTS.md` §一红线。

---

## 1. V3.5 总体架构与模块分层

### 1.1 运行时硬约束（对齐 `AGENTS.md` §一）
1. **零构建与 `file://` 离线可玩**：全仓无打包器、无第三方运行时依赖；所有 JS 采用经典 `<script>` + IIFE 挂载 `window.SK*`，严禁 `import/export`、`fetch()` 或对本地图片调用 `ctx.getImageData()`。
2. **真源唯一、跨层只引用不复制**：数值与规则真源在 `js/ai/sanity.js`；地图静态真源在 `js/data/map.js` 与 `js/data/maps/*.js`；界面模板真源在 `js/ui/templates.js`；`CHANGELOG.md` 仅作 T3 实跑读数台账。
3. **测试门禁契约**：不得删除、改名或改变 `window.SKV3._t` 既有调试/验收方法语义。
4. **稳态模式边界**：`control.js`、`escort.js`、`demolition.js`、`extract.js`、`escape.js`、`boss.js` 保持稳态；新底座优先支撑 `expedition.js`（探险模式）封版与多地图切换。

### 1.2 三层架构与模块分布

| 架构层 | 目录 / 模块 | 核心职责 |
|---|---|---|
| **T1 工程大层** | `ARCHITECTURE.md` / `AGENTS.md` / `docs/CORE_RULES.md` | 三域并列契约（AI 拟人化 / 空间与资源 / 玩家决策）与工程红线 |
| **T2 数据真源** | `js/config/version.js`、`js/data/map.js`、`js/data/maps/{map1,map2,registry}.js`、`js/data/{plates,names,lines,lobby-story}.js`、`js/ai/sanity.js` | 版本、地图拓扑、74 种掩体元数据 `COVER_META`、角色数值、模式配置、语料 |
| **T2 引擎底座** | `js/engine/{clock,invariants,geo,assets,audio,body,bots,sabotage,ship-sys,meeting,corridor-cover,weapon-economy,hull-bg,pbr-light}.js` + V3.5 七大可复用底座 `{mode-utils,status,zones,pickups,entities,throwables,respawn}.js` | 几何/A*/分层视线、六分包资产加载、经济/弹道、状态/读条/拾取/PvE 实体/投掷物/复活 |
| **T2 AI 内核** | `js/ai/{traits,cognition,base-sense,base-move,body-ops,human-brain,alien-brain,night-ai,bot-base}.js` | 性格、认知记忆、`SKBotBase` 统一母体管线与模式子体适配器 |
| **T2 模式与主控** | `js/modes/{registry,brawl-bio,control,demolition,escape,escort,extract,boss,expedition}.js`、`js/game.js`、`js/main.js`、`js/t2/*.js`、`js/sim/runner.js` | 玩法模式注册与逻辑、主循环与物理/命中/击退结算 |
| **T2 交互与模板** | `js/ui/{templates,home,lobby-walk,mobile,replay,tutorial}.js`、`css/{tokens,lobby,mobile}.css` | `#v3-root` 模板、全屏结算 `#end`、模式指令台 `#lobby-pop-config`、登船简报 `#boot-loader`、实景大厅 |
| **T3 表现与验收** | `js/view/{render,hud,player-cd-rings}.js`、`tests/*.cjs`、`tools/*.cjs`、`CHANGELOG.md` | 2.5D Canvas 渲染（`GUN_Z` 共线抬升）、只读 HUD、门禁与双向对账 |

---

## 2. `index.html` 脚本加载顺序与依赖链

`index.html` 是全仓唯一 `<script>` 加载清单（禁止在其他脚本中动态注入 `<script>`）。核心依赖链路如下：

```text
js/config/version.js
  → js/data/map.js → js/data/maps/map1.js [→ js/data/maps/map2.js] → js/data/maps/registry.js
  → js/engine/corridor-cover.js → js/data/{plates,names,lines}.js → js/ui/templates.js
  → js/engine/{clock,invariants}.js → js/engine/geo.js → js/engine/assets.js
  → js/engine/{audio,bots,sabotage,ship-sys,meeting}.js → js/sim/runner.js → js/engine/body.js
  → js/ai/sanity.js → js/engine/weapon-economy.js
  → js/ai/{traits,cognition,base-sense,base-move,body-ops,human-brain,alien-brain,night-ai,bot-base}.js
  → js/engine/{mode-utils,status,zones,pickups,entities,respawn,throwables}.js
  → js/t2/{space,ai,trust,decision,plate-task,minigame}.js
  → js/engine/{hull-bg,pbr-light}.js → js/view/{hud,player-cd-rings,render}.js → js/ui/mobile.js
  → js/modes/registry.js → js/modes/{brawl-bio,extract,escape,control,escort,boss,expedition,demolition}.js
  → js/game.js → js/ui/{tutorial}.js → js/main.js → js/ui/{home,replay}.js
  → js/data/lobby-story.js → js/ui/lobby-walk.js
```

### 关键顺序铁律
1. **`js/ai/sanity.js` 必须早于 `js/ai/traits.js`**：`traits.js` 读取 `SKSanity.TRAIT_GAIN` 等真源表。
2. **`js/data/map.js` 必须早于 `maps/*.js` 与 `geo.js`**：`map1.js` 包装 `window.SKMapData`，`geo.js` 初始化时读取 `SKMaps.current() || SKMapData`。
3. **多地图双序兼容**：`map1.js` / `map2.js` 将定义推入 `window._SKMapDefs`；若 `window.SKMaps` 已加载则立即 `register`，否则由 `maps/registry.js` 消费 `_SKMapDefs` 并默认 `use('map1')`。
4. **`js/ai/bot-base.js` 与 `js/modes/registry.js`**：`SKModes.register(id, impl)` 会自动将 `impl.aiTick` 与 `impl.econPolicy` 注册到 `SKBotBase.registerModeAdapter`，因此 `bot-base.js` 必须在 `modes/registry.js` 之前加载。
5. **探险底座前置**：`mode-utils.js` 须早于 `zones.js` / `pickups.js`；`status.js` 须早于 `entities.js` / `throwables.js`；7 个底座须全部早于 `expedition.js` 与 `game.js`。

---

## 3. 资产六分包与双清单守卫

### 3.1 六大资产包定义（`js/engine/assets.js` + `assets/MANIFEST.json`）

`window.SKAssets.PACKS = ['core', 'lobby', 'map1', 'map2', 'minigame', 'expedition']`：

| 包名 | `lazy` | 职责 | 实测清单规模（`asset-guard.cjs`） |
|---|---|---|---|
| `core` | `false` | 公共 UI 底板、武器/投掷图标与序列帧、15 名船员图集、4 种材质受击/弹孔图 | `61` 文件 / `9.12 MB` |
| `lobby` | `false` | 太空背景、全息舰船模型、机械舱门 `door-panel.webp`、NPC 与大厅站位船员 | `7` 文件 / `0.80 MB` |
| `map1` | `false` | Map 1 底图（`v4/base-lit.webp` / `base-dark.webp`）、走廊/管道/设施贴图 | `85` 文件 / `4.67 MB` |
| `map2` | `true` | Map 2 动态资产（读取 `SKMaps` 中 `map2.baseImg / darkImg / extraAssets` + 通用门/走廊墙） | `0` 文件 / `0.00 MB` |
| `minigame` | `true` | 50 个任务小游戏 WebP 贴图与动画序列帧 | `50` 文件 / `20.62 MB` |
| `expedition` | `true` | 探险模式暗舱底图与工业 UI/FX 复用包 | `0` 文件（复用清单已有共享贴图） |

> 另在 `assets/MANIFEST.json` 的 `optionalExpected` 中登记了 3 个渐进增强可选 UI 贴图：`assets/ui/bubble-bark-9slice.webp`、`assets/ui/cta-launch-states.webp`、`assets/ui/hub-icons-sheet.webp`；`assets.js` 中标为 `opt: true`，缺失时走 CSS/Canvas 回退，绝不阻塞进场门禁。

### 3.2 `SKAssets` 核心接口（`js/engine/assets.js`）
- `SKAssets.loadPack(packId, onProgress)`：按包触发缺失/变更资源加载，返回 `{ packId, total, done, failed, settled, pct, ready, degraded, keys }`（在支持 `Promise` 的环境中返回 `Promise`）。
- `SKAssets.packProgress(packId)` / `SKAssets.getPackAssets(packId)`：查询指定包进度或条目清单。
- `SKAssets.getMapBaseSrc(mapId)` / `SKAssets.getMapDarkSrc(mapId)`：动态读取 `SKMaps` 当前或指定地图的 `baseImg` / `darkImg`，回退为 `'v4/base-lit.webp'` / `'v4/base-dark.webp'`；并监听 `SKMaps.onChange` 自动同步 `TIER1_IMGS.base` 与 `base_dark`。
- `SKAssets.preloadTier1()` / `SKAssets.preloadTier2()` / `SKAssets.ensureTier2()` / `SKAssets.registerTier2Task(fn)`：分级加载控制；`rtImg(k)` 按 `[4096, 2048, 1024]` 逐级降档预缩放避免低内存设备崩溃。

### 3.3 双向对账守卫（`tools/asset-guard.cjs` + `tools/deploy-config.cjs`）
- `node tools/asset-guard.cjs`（`npm run guard`）：
  1. 校验发布白名单 `ENTRIES = ['index.html', '_headers', 'LICENSE', 'README.md', 'css', 'js', 'audio', 'assets', 'functions']` 与排除规则 `SKIP` 后的总发布体积 `<= 50 MB`（当前实测 `299` 文件 / `42.13 MB`）。
  2. 扫描 `FORBIDDEN` 污染项（`L1` 源材质、`L2` 原始生成帧/调试截图、`L3` 备份、`L4` 缓存、`L5` `.md` 文档）。
  3. 双向核对 `assets/MANIFEST.json`（`schema: 2`）与磁盘 `assets/` 文件：逐文件比对 `bytes` 与 `sha256`，要求缺失 `0`、变更 `0`、未登记 `0`（当前实测 `203 / 203` 全绿）。
- `node tools/asset-guard.cjs --write-manifest`：重建 `assets/MANIFEST.json` 六包清单与哈希。
- `node tools/asset-guard.cjs --expired`：只读报告超保留期批次（30 天 / 14 天）。

---

## 4. AI 难度 R20 守则与 `SKBotBase` 跨模块契约

### 4.1 R20 平等红线与 `SKSanity.AI_DIFFICULTY`
依据 `AGENTS.md` §一.15 与 `js/ai/sanity.js` L2247-2272，玩家与 AI **同血量、同伤害、同射速、同移速、同弹匣上限、同换弹时长**。`AI_DIFFICULTY` 三档真源：

| 档位 | `reactMin / Max` (s) | `backTurnMin / Max` (s) | `extraSpreadRad` | `aimLagSec` (s) | `allowHeadshot` | `fireIntervalMul` / `burstCount` / `nonRifleFireCdMul` |
|---|---|---|---|---|---|---|
| `low`（低） | `0.22 / 0.32` | `0.45 / 0.55` | `0.22` | `0.12` | `false` | `1.0 / 0 / 1.0` |
| `medium`（中） | `0.10 / 0.16` | `0.22 / 0.28` | `0.12` | `0.05` | `true` | `1.0 / 0 / 1.0` |
| `high`（高） | `0.0 / 0.0` | `0.08 / 0.12` | `0.0` | `0.0` | `true` | `1.0 / 0 / 1.0` |

### 4.2 `SKBotBase`（`js/ai/bot-base.js`）母体调度契约
1. **单点调度（`js/game.js` L3088-3107）**：
   - 非经典模式（`G.extMode || G.brawlMode || G.bioMode`）每帧先执行 `SKBotBase.tickCommon({ G }, a, dt)`（统一推进 `_aiFireCD`、`_aiBurstPauseT` 并触发 `tickWeaponEconAI`）；
   - 再按 `SKBotBase.getModeAdapter(modeId)` 调用子体 `think(ctx, a, dt)`（经典推理 `trio/classic` 不经过此入口）。
2. **模式子体注册**：
   - 通过 `SKModes.register(id, impl)` 注册的模式，`registry.js` 自动把 `impl.aiTick` 与 `impl.econPolicy` 传入 `SKBotBase.registerModeAdapter(id, adapter)`；
   - `brawl-bio.js` 在模块加载时直接向 `SKBotBase` 注册 `'brawl'` 与 `'bio'` 适配器（含 `ready()` 守卫与 `bio` 人类商店 `econPolicy`）。
3. **难度原语**：
   - `getDiffProfile(G, a)`：同阵营读 `allyAiDiff`，敌对/混战/旁观读 `enemyAiDiff`。
   - `tickBackTurn(ctx, a, tgt, diff, dtHint, keyOverride)`：仅在非经典模式对 `> 90°` 背身新索敌触发，倒计时结束由 `updateFacing` 转身。
   - `tickAiReaction(ctx, a, tgt, diff, dtHint, keyOverride)`：首次发现或重获视线时等待反应窗。
   - `aimTargetAngle(G, shooter, target, baseAng)`：按 `aimLagSec` 与目标 `_posHist` 历史位置计算滞后瞄准角与 `noHead`。
   - 生化模式（`js/modes/brawl-bio.js`）：人类 AI 已接入 `tickAiReaction` 与 `tickBackTurn`；僵尸 AI 的近战扑抓与飞刀蓄力已接入 `getDiffProfile` / `tickBackTurn` / `tickAiReaction` / `aimTargetAngle`。
4. **经济购买唯一入口**：`tickWeaponEconAI(ctx, a, dt, opts)` 内部通过 `SKWeaponEcon.isShopEnabled(G)` 与 `econPolicy` 阈值控制，统一调用 `SKWeaponEcon.buyAmmo` / `buyThrowable` / `buyBioBundle` / `buyUpgrade`，禁止各模式私自扣分发货。

---

## 5. 常用门禁与验证命令

```powershell
# 1. 资产体积与 MANIFEST 双向校验
npm run guard

# 2. 图内 26 任务板校验
npm run plate:check

# 3. 全部模式无头浏览器冒烟
npm run smoke:modes

# 4. T3 验收层与版本真源校验
npm run t3:check

# 5. 全量自动化 E2E 与 UI 实拍审计
npm run e2e:full
npm run test:ui
```

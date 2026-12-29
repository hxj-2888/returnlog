# ARCHITECTURE.md — 项目工程架构（返航录V3.6）

> **定位**：2.5D 主仓三层工程契约；所有模块按 `T1 / T2 / T3` 归层，遵循真源唯一与母底/特化分离原则。

## 1. 三层架构总览

| 层级 | 名称 | 核心职责 | 代表位置 |
|---|---|---|---|
| **T1** | **工程大层（三域并列）** | 定义系统目标与跨域边界（AI 拟人化 / 空间与资源 / 玩家决策） | `ARCHITECTURE.md`、`AGENTS.md`、专题设计文档 |
| **T2** | **机制与执行层** | 真源数据、通用引擎母底、AI 认知/战斗内核、玩法模式与交互模板 | `js/`、`css/`、`index.html` |
| **T3** | **验收与表现层** | 渲染呈现、自动化门禁、压测与实跑读数台账（只读数，不作真源） | `js/view/`、`tests/`、`CHANGELOG.md` |

- **T1 三域并列**：
  - **AI 拟人化**：有限感知与注意力下的记忆、信任/情绪双分、发言与战术决策；
  - **空间与资源**：多地图拓扑、4 级掩体与视线/弹道判定、时间账与物资经济；
  - **玩家决策**：交互选择、图内小游戏、会议博弈、多模式目标与结算反馈。

## 2. 母底与特化模块分布

```text
T2 数据真源
  js/config/version.js          版本唯一真源
  js/ai/sanity.js               数值、难度 R20 与模式参数真源
  js/data/map.js                默认地图静态数据
  js/data/maps/{map1,map2,registry}.js   SKMaps 多地图注册表（roomByTag / coverMeta）
  js/data/{plates,names,lines,lobby-story}.js

T2 通用引擎母底（跨模式复用）
  js/engine/{geo,corridor-cover,ship-sys,weapon-economy,assets,audio,body,meeting}.js
  js/engine/{mode-utils,status,zones,pickups,entities,respawn,throwables}.js
  js/ai/{bot-base,base-sense,base-move,cognition,traits,human-brain,alien-brain}.js

T2 模式特化与主控（仅写规则差异与钩子）
  js/modes/registry.js          自动对接 SKBotBase.registerModeAdapter
  js/modes/{brawl-bio,control,escort,demolition,extract,escape,boss,expedition}.js
  js/t2/{space,ai,trust,decision,plate-task,minigame}.js
  js/game.js · js/main.js · js/ui/{templates,home,lobby-walk,mobile,replay,tutorial}.js

T3 表现与验收
  js/view/{render,hud,player-cd-rings}.js
  tests/{e2e-full,ui-e2e-audit,smoke-modes,plate-check,map-check,monte-carlo}.cjs
```

## 3. 依赖与禁止边

- **允许**：T1 定义边界 → T2 沉淀母底与实现 → T3 实跑验收并写入 `CHANGELOG.md` 读数。
- **真源唯一**：多父引用允许，多份定义禁止；跨层与跨模式一律引用 `js/` 真源，禁止复制常量。
- **母底收敛**：通用寻路、4 级掩体、探头架枪、瞄准与武器经济只写进母底（`SKBotBase` / `SKMaps` / `SKGeo`），禁止在模式文件内重复实现或硬编码 Map 1 房间 ID。
- **禁批内回写**：T3 读数与门禁报告只作事后观测与跨批立项参考，不得作为真源或当批硬凑达标线的依据。
- **大文件控制**：新增文件目标 ≤600 行、硬上限 ≤800 行；存量超大文件只拆不叠，拆解优先级见 [docs/WORKFLOW-ARCH-V35.md](docs/WORKFLOW-ARCH-V35.md) §3 与 [docs/file-budgets-js.json](docs/file-budgets-js.json)。

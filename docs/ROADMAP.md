# 新返航录 V3.5 路线图与里程碑状态（ROADMAP）

> **版本口径**：`返航录V3.5`（`package.json` `3.5.0`）  
> **工程策略**：2 批次零冲突并行、稳态旧模式边界隔离、商业游戏级 UI 资产优先、面向多地图解耦底座。

---

## Batch 1 · 基础收口、底座建设、掩体/弹道、前端重做与资产瘦身

| 子项 | 核心交付 | 状态 |
|---|---|---|
| **战斗、生化、弹道与 HUD** | 生化英雄手雷纯径向击退、三档母体冲刺霸体 + 常态 50% 抗击退；生化人类接 `tickAiReaction`、僵尸接 `getDiffProfile`；`render.js` `GUN_Z = 0.38` 视觉抬升共线；`game.js` 四档掩体方向性受击半径与材质火花；`hud.js` 推理后门与商城对照修正 | ✅ 代码已落地 |
| **资产瘦身、转码与六分包** | 移除未引用 PNG/视频，转码 `minigame` 与 `door-panel.webp`；`SKAssets.loadPack` 与动态地图底图解析；重建 `assets/MANIFEST.json`（`203` 项 / `35.21 MB`，发布总包 `42.13 MB <= 50 MB`）；`npm run guard` 双向校验 PASS | ✅ 已落地并校验 |
| **探险与通用引擎底座 (7 模块)** | `SKModeUtils`、`SKStatus`、`SKZones`、`SKPickups`、`SKEntities`、`SKThrowables`、`SKRespawn`（纯 IIFE，零旧文件侵入） | ✅ 代码已落地 |
| **多地图注册表与几何改造** | `js/data/maps/map1.js`（11 舱室语义 `tags`、`modeAnchors`、74 种 `COVER_META`）；`js/data/maps/registry.js`（`SKMaps` + `SKMap`）；`js/engine/geo.js`（`rebuild`、`losSight`/`losBullet`、`segHitsPoly`、`rayHitsSlantedWalls`） | ✅ 代码已落地 |
| **前端全屏化与大厅改造** | 准全屏战报页 `#end`（左右同向双栏、移除 260px 滚框）；全屏模式指令台 `#lobby-pop-config`；实景大厅去居中黄条改右下角出击、机械舱门 `E` 键交互、3.5 格 NPC 短句气泡、11 舱室 Wayfinding 与 `#boot-loader` 选图简报增强 | ✅ 代码已落地 |
| **Batch 1 脚本挂载收口** | `index.html` 挂载新增脚本并刷新 `?v=`、清理旧骨架与全量门禁复核 | ⏳ 待 Integrator 统一挂载 |

---

## Batch 2 · AI 统一管线、探险模式封版、Map 2 落地与契约文档

| 子项 | 核心交付 | 状态 |
|---|---|---|
| **`SKBotBase` 统一管线强化** | `registerModeAdapter` / `tickCommon` / `aimTargetAngle` / `engageBot` / 窄廊防堵门与探头/脱困能力完善 | ⏳ 进行中 / 对齐整合 |
| **探险模式三合一封版** | 基于 `SKMaps.roomByTag` 与 7 大底座重写 `js/modes/expedition.js`，清除 Map 1 硬编码与残留节点 | ⏳ 进行中 |
| **Map 2「同心圆环站」数据** | 新建 `js/data/maps/map2.js`（`rings`/`spokes`/`slantedWalls`/语义舱室/`modeAnchors`） | ⏳ 进行中 |
| **V3.5 架构与契约文档** | 新建 `WORKFLOW-ARCH-V35.md`、`EXPEDITION-CONTRACT.md`、`COVER-SYSTEM.md`、`MAP-SCHEMA-V2.md`、`ROADMAP.md` 与 `MEMORY.md` | ✅ 已落地 |
| **终审全量门禁与 UI 实拍** | `index.html` 与 `game.js` 终版挂接后跑通 `smoke:modes`、`plate:check`、`t3:check`、`guard`、`ci:gate`、`test:ui` 并产出 `docs/V35-ACCEPTANCE-REPORT.md` | ⏳ 待终审 Integrator 收口 |

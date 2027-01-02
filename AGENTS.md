# AGENTS.md — 新返航录（返航录V4.7）

> **版本口径**：`返航录V4.7`（唯一真源：`js/config/version.js#SKConfig.version`，同步 `package.json` `4.7.0`）。
> **定位**：2.5D 主仓跨会话工程契约；架构分层服从 [ARCHITECTURE.md](ARCHITECTURE.md)，实跑读数仅记于 [CHANGELOG.md](CHANGELOG.md)。

## 一、默认读取边界

| 任务类型 | 默认读取 | 默认不读 |
|---|---|---|
| 玩法 / 数值 / 逻辑 | 本文件 + `ARCHITECTURE.md` + `docs/WORKFLOW-ARCH-V35.md` + 目标 `js/` | `tests/reports/`、`assets/` 二进制、`docs/archive/` |
| 地图 / 掩体 / 探险 | `docs/MAP-SCHEMA-V2.md` + `docs/COVER-SYSTEM.md` + `docs/EXPEDITION-CONTRACT.md` | `tests/reports/`、`docs/changelog-history-*.md` |
| AI 行为 / 认知 | `docs/AI-TRUST-EMOTION-MODEL.md` + `js/ai/` | `assets/`、`audio/` |
| 资产 / 发布 | `docs/ASSET_GOVERNANCE.md` + `assets/MANIFEST.json` + `package.json` | `js/` 业务层、`tests/reports/` |
| 验收 / 门禁 | `docs/WORKFLOW-ARCH-V35.md` §4 + `CHANGELOG.md` 最新批次 | `assets/` 二进制、历史归档 |

## 二、工程硬红线（违反即回退）

1. **`file://` 零构建可玩**：严禁 `fetch()`、ES Module（`<script type="module">`）、打包步骤与运行时第三方依赖；`index.html` 为唯一 `<script>` 加载清单（`js/ai/sanity.js` 须早于 `js/ai/traits.js`）。
2. **真源唯一、跨层只引用不复制**：版本号真源在 `js/config/version.js`；数值、语料与地图真源在 `js/ai/sanity.js`、`js/data/lines.js`、`js/data/map.js` 与 `js/data/maps/*.js`；`CHANGELOG.md` 只记实跑读数，不作真源。
3. **母底 + 特化钩子铁律**：通用能力（寻路、4 级掩体判定、探头/架枪、瞄准、武器经济）一律沉淀在母底（`SKBotBase` / `SKMaps` / `SKGeo`），各模式与各地图只写规则差异与特化钩子；严禁在模式文件里复制粘贴战斗或掩体逻辑，严禁硬编码 Map 1 房间 ID（统一走 `SKMaps.roomByTag` / `roomsByTag`）。
4. **持续拆小大文件铁律**：新增模块单文件目标 ≤600 行、硬上限 ≤800 行；严禁继续往 `js/game.js`、`js/view/render.js`、`js/engine/meeting.js`、`js/modes/control.js`、`js/modes/escort.js` 等超大文件堆叠新系统，新增子功能必须外提独立模块（预算台账见 `docs/file-budgets-js.json`）。
5. **AI 与玩家配置平等（R20）**：唯一允许的差异仅限决策层；血量、移速、视野、射速、冷却与交互判据双方同源，禁止另立第二份定义。
6. **调试契约与 DOM id 同步**：保留 `window.SKV3._t` 既有调试方法与语义（只增不删不改语义）；`js/ui/templates.js` 与 `js/game.js` 共享的 DOM id 改名须双处同步。
7. **素材署名与删除授权**：所有 `LICENSE*` / `CREDITS*` 不可删；未经用户逐项确认，严禁擅自删除、移动或覆盖运行素材（细则见 `docs/ASSET_GOVERNANCE.md`）。
8. **中文记录、脱敏与门禁**：文档与提交信息一律中文（`type(scope): 摘要`），严格脱敏（严禁出现个人邮箱、本机绝对路径或任何生成工具/模型品牌名）；改动前先核对允许范围，提交前确保全量 `node --check` 语法检查通过，并按改动规模跑 `npm run test:ui` / `npm run check:zones` / `npm run ui:lint` 至全绿（完整开发仓另跑 `node tests/e2e-full.cjs` / `node tools/asset-guard.cjs`）。

## 三、专册索引

| 文档 | 用途 |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | `T1 / T2 / T3` 三层架构与母底/特化模块分布 |
| [docs/WORKFLOW-ARCH-V35.md](docs/WORKFLOW-ARCH-V35.md) | V3.6 工程架构、母底钩子契约、大文件拆分路线与轻量验收口径 |
| [docs/ASSET_GOVERNANCE.md](docs/ASSET_GOVERNANCE.md) | 资产分层、三态声明、归档与删除授权 5 条硬规矩 |
| [docs/file-budgets-js.json](docs/file-budgets-js.json) | JS 大文件预算与单函数拆分台账 |
| [docs/COVER-SYSTEM.md](docs/COVER-SYSTEM.md) | 4 级掩体系统与视线/弹道判定设计 |
| [docs/MAP-SCHEMA-V2.md](docs/MAP-SCHEMA-V2.md) | 多地图数据 Schema 与标签规范 |
| [docs/EXPEDITION-CONTRACT.md](docs/EXPEDITION-CONTRACT.md) | 探险模式底座与模式契约 |
| [docs/AI-TRUST-EMOTION-MODEL.md](docs/AI-TRUST-EMOTION-MODEL.md) | 推理模式信任分（T）与情绪分（E）模型 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 版本路线图 |
| [docs/WEAPON-ART-SLOTS.md](docs/WEAPON-ART-SLOTS.md) | V4.4+ 枪械/道具站位与美术拼接契约（`SKWeaponArt`） |
| [docs/WEAPON-SYSTEMS-V44.md](docs/WEAPON-SYSTEMS-V44.md) | V4.4+ 五主武器/背包道具/演习仓落位与待接入清单（绊雷/凝墙废案已移除） |
| [CHANGELOG.md](CHANGELOG.md) | V3.0+ 变更与实跑读数台账（早期归档见 `docs/archive/CHANGELOG-v1-v2.md`） |

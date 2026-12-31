# 新返航录（返航录V4.2）

> **版本**：`返航录V4.2`（`4.2.0` · 真源：[js/config/version.js](js/config/version.js)） · **形态**：Web / Windows EXE / Android APK  
> **技术栈**：零依赖纯静态前端（HTML5 Canvas + 经典 `<script>`，无构建，`file://` 双击即玩）

《新返航录》是一款 **2.5D 太空船硬核战术对抗与多幕 PVE 探险（含经典社会推理备用模式）** 单机网页游戏。产品重心以「硬核战术」为第一顺位与默认大类，默认模式为「热点争夺（`control`）」，与「探险模式（`expedition`）」作为双核主推；内置实景可漫步大厅、多地图切换、4 级物理掩体与拟人化认知 AI，并附带完整新手引导与结算回放。

## 一、核心模式一览（按大厅展示顺位）

1. **硬核战术（主推 · 第一顺位 / 默认大类）**：热点争夺（`control`，默认模式，5v5~7v7 对称控点）、探险模式（`expedition`，单人多幕 PVE，与热点争夺双核主推）、人类守卫核心（`brawl`）、护送 VIP（`escort`）、爆破模式（`demolition`）；另含撤离（`extract`）、逃生（`escape`）、头目战（`boss`）等扩展玩法。统一由 `SKBotBase` 通用 AI 母底与 `SKMaps` 多地图注册表支撑。
2. **生化娱乐（第二顺位）**：生化模式（`bio`，15 人动态感染、积分商城、三档进化与终极人类），支持明亮 / 正常 / 迷雾三档视野。
3. **社会推理（经典备用 · 最后顺位）**：三人协同局（`trio`，12 人类 vs 3 互认内鬼）与经典盲鬼局（`classic`，11 人类 vs 4 盲鬼）；含暗夜潜行、图内交互任务、物资供应链、会议推理与终结者时刻。完整保留既有代码与可玩性，作为经典备用模式常驻。

> **地图支持**：Map 1（返航号）支持全部模式；**Map 2（下层工业甲板）仅支持硬核战术与生化娱乐模式**，不开放社会推理（`trio` / `classic`）。

## 二、常用键位

- **移动**：鼠标点击寻路 / `W A S D` 自由移动（设置切换；移动端自动启用横屏摇杆）
- **交互与战斗**：`E` 交互/技能轮盘 · `Q` 出刀/长按飞刀 · `Space` 开枪/扫射 · `1–5` 武器与投掷物槽位
- **行动与系统**：`C` 搜尸/伤情 · `X` 拖拽 · `F` 施救/自救 · `Z` 破坏 · `R` 报告 · `V` 监控 · `M` 静音 · `Esc` 暂停

## 三、快速开始与门禁

- **直接游玩**：双击 `index.html`（`file://` 直开），或运行 `npm start` 启动本地静态服务。
- **日常门禁**：`npm run e2e`（等同 `npm test`，串行跑板校验 + 主页/8 模式/26 任务审计 + 竞技冒烟）。
- **完整收口**：`npm run e2e:full`（追加资产守卫与 T3 体检）。
- **专项命令**：`npm run plate:check` · `npm run smoke:modes` · `npm run guard` · `npm run sim`。

## 四、目录结构

```text
index.html     唯一 <script> 加载清单
js/            T1/T2 运行时（config / data / engine / ai / t2 / modes / view / ui / sim）
css/           设计令牌、大厅与移动端样式
assets/        L0 运行时 WebP 素材 + MANIFEST.json + 署名文件
audio/         运行时音效 + 署名文件
functions/     边缘中间件与下载分发函数
docs/          工程规范、架构契约与专题设计文档
tests/         T3 自动化门禁、冒烟与蒙特卡洛套件
```

## 五、规范入口

- [AGENTS.md](AGENTS.md) — 工程硬红线、读取边界与专册索引
- [ARCHITECTURE.md](ARCHITECTURE.md) — `T1 / T2 / T3` 三层架构与母底/特化模块分布
- [docs/WORKFLOW-ARCH-V35.md](docs/WORKFLOW-ARCH-V35.md) — V3.6 架构契约、大文件拆分路线与验收口径
- [docs/ASSET_GOVERNANCE.md](docs/ASSET_GOVERNANCE.md) — 资产分层、三态声明与署名规范
- [docs/file-budgets-js.json](docs/file-budgets-js.json) — JS 大文件预算与拆分台账
- 专题设计：[docs/COVER-SYSTEM.md](docs/COVER-SYSTEM.md) · [docs/MAP-SCHEMA-V2.md](docs/MAP-SCHEMA-V2.md) · [docs/EXPEDITION-CONTRACT.md](docs/EXPEDITION-CONTRACT.md) · [docs/AI-TRUST-EMOTION-MODEL.md](docs/AI-TRUST-EMOTION-MODEL.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md) — V3.0+ 变更与实跑读数台账（早期归档见 [docs/archive/CHANGELOG-v1-v2.md](docs/archive/CHANGELOG-v1-v2.md)）

## 六、许可与署名

代码采用 **MIT License**（见 [LICENSE](LICENSE)）；场景、音频与第三方素材署名见 `assets/**/CREDITS.md` / `LICENSE.txt`、`audio/CREDITS.md`，二次分发须保留原始署名。

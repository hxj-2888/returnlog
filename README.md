# 新返航录（返航录V3.6）

> **版本**：`返航录V3.6`（`3.6.0` · 真源：[js/config/version.js](js/config/version.js)） · **形态**：Web / Windows EXE / Android APK  
> **技术栈**：零依赖纯静态前端（HTML5 Canvas + 经典 `<script>`，无构建，`file://` 双击即玩）

《新返航录》是一款 **15 人太空船社会推理与多模式实时战术对抗** 单机网页游戏。内置实景可漫步大厅、多地图切换、4 级物理掩体与拟人化认知 AI，支持扮演人类、内鬼/僵尸或旁观视角，并附带完整新手引导与结算回放。

## 一、核心模式一览

- **社会推理双模式**：三人协同局（`trio`，12 人类 vs 3 互认内鬼）与经典盲鬼局（`classic`，11 人类 vs 4 盲鬼）；含暗夜潜行、26 处图内交互任务、物资供应链、会议推理与第 9 夜终结者时刻。
- **生存对抗双模式**：人鬼大战（`brawl`，3v12 三档时长与双档进化）与生化模式（`bio`，15 人动态感染、积分商城、三档进化与终极人类）；支持明亮 / 正常 / 迷雾三档视野。
- **战术与扩展模式**：热点争夺（`control`）、护送 VIP（`escort`）、爆破（`demolition`）、撤离（`extract`）、逃生（`escape`）、头目战（`boss`）与探险（`expedition`），统一由 `SKBotBase` 通用 AI 母底与 `SKMaps` 多地图注册表支撑。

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

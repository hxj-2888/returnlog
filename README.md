# 新返航录（返航录V4.3.3）

> **版本**：`返航录V4.3.3`（`4.3.3` · 真源：[js/config/version.js](js/config/version.js)） · **形态**：Web / Windows EXE / Android APK  
> **技术栈**：零依赖纯静态前端（HTML5 Canvas + 经典 `<script>`，无构建，`file://` 双击即玩）

《新返航录》是一款 **2.5D 双战区战术对抗与社交推理** 单机网页游戏（含生化娱乐）。V4.2 以「双战区」组织全部模式：默认首屏为下层战区 DECK 02（Map 2 · 下层工业甲板），上层舰岛 DECK 01（Map 1 · 返航号）保留经典/盲鬼推理与上层生化；新玩家默认 WASD 操控、敌我 AI 均低难度，内置实景可漫步大厅、4 级物理掩体与拟人化认知 AI，并附带完整新手引导与结算回放。

## 一、核心模式一览（双战区架构）

### 下层战区 · DECK 02（Map 2 · 下层工业甲板，默认首屏）

- **热点争夺**（`control`，默认模式）：5v5 / 6v6 / 7v7 对称控点，建制军 vs 反叛军，7 点抽 4 轮换。
- **爆破模式**（`demolition`）：BO7 单命回合制，建制军防守 vs 反叛军进攻（A 点生态舱 / B 点监控室）。
- **人类守卫核心**（`brawl`）：3v12 无限复活波次守卫，人类死守中央核心至倒计时结束。
- **护送 VIP**（`escort`）：10 名护卫 + 3000 血博士走完全船环线（博士 2.5 格/秒），对抗 4 名伏击手；手雷命中附带击退与 50% 减速，伏击手备弹每 2.5 秒 +5 且换弹 1.05 秒。
- **下层生化 · 前线失控**（`bio`）：15 人动态感染、积分商城、三档进化与终极人类。

### 上层舰岛 · DECK 01（Map 1 · 返航号）

- **经典局**（`trio`）：12 人类 vs 3 名互相认脸的潜伏内鬼。
- **盲鬼局**（`classic`）：11 人类 vs 4 名互不相识的盲鬼。
- **上层生化 · 内部扩散**（`bio`）：样本在上层舰岛内部失控扩散。

> **模式 × 地图硬切割**：`trio` / `classic` 仅绑定 Map 1；`control` / `demolition` / `brawl` / `escort` 仅绑定 Map 2；`bio` 由所在战区决定，分别绑定 Map 1（上层）或 Map 2（下层）。林默（社会推理向导）严格留守上层 Map 1，切到 Map 2 时隐藏且不可交互。
>
> **探险 DLC**：跨层探险战役（`expedition`）已独立规划为 DLC 扩展包，网页本体大厅中与多人联机模式（`online`）一同置灰预告、不提供出击入口；`SKModes` 内的探险实现保留。

## 二、常用键位

- **移动**：`W A S D` 自由移动（默认；可切换鼠标点击寻路，移动端自动启用横屏摇杆）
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

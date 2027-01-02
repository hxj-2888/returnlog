# 新返航录（返航录V4.9.5）

> **版本**：`返航录V4.9.5`（`4.9.5` · 真源：[js/config/version.js](js/config/version.js)） · **形态**：Web / Windows EXE / Android APK  
> **技术栈**：零依赖纯静态前端（HTML5 Canvas + 经典 `<script>`，无构建，`file://` 双击即玩）

《新返航录》是一款 **2.5D 双战区战术对抗与社交推理** 单机网页游戏（含生化娱乐）。V4.2 以「双战区」组织全部模式：默认首屏为下层战区 DECK 02（Map 2 · 下层工业甲板），上层舰岛 DECK 01（Map 1 · 返航号）保留经典/盲鬼推理与上层生化；新玩家默认 WASD 操控、敌我 AI 均低难度，内置实景可漫步大厅、4 级物理掩体与拟人化认知 AI，并附带完整新手引导与结算回放。

## 一、核心模式一览（双战区架构）

### 下层战区 · DECK 02（Map 2 · 下层工业甲板，默认首屏）

- **热点争夺**（`control`，默认模式）：5v5 / 6v6 / 7v7 对称控点，建制军 vs 反叛军，7 点抽 4 轮换。
- **爆破模式**（`demolition`）：BO7 单命回合制，建制军防守 vs 反叛军进攻（A 点生态舱 / B 点监控室）。
- **人类守卫核心**（`brawl`）：3v12 无限复活波次守卫，人类死守中央核心至倒计时结束。
- **护送 VIP**（`escort`）：10 名护卫 + 3000 血博士走完全船环线（博士 2.5 米/秒），对抗 4 名伏击手；手雷命中附带 50% 减速 2 秒（击退仅对护卫生效，博士免疫击退），伏击手备弹每 3 秒 +5 且换弹 1.5 秒。博士 4.5 米光环内连续 3 秒后每秒回 10 血，光环内受击会打断并重置连续计时；残血护卫（≤50% 且距博士 ≤10 米）会进圈回血、满血护卫外圈值守；博士缺护卫停滞时 9 米内最近健康护卫会切护送职责进圈带路；治疗护盾优先于跨档护盾承伤；战绩面板分别统计对博士伤害与对护卫伤害（护盾吸收以括号显示，不计入有效伤害）。
- **下层生化 · 前线失控**（`bio`）：15 人动态感染、积分商城、三档进化与终极人类。

### 上层舰岛 · DECK 01（Map 1 · 返航号）

- **经典局**（`trio`）：12 人类 vs 3 名互相认脸的潜伏内鬼。
- **盲鬼局**（`classic`）：11 人类 vs 4 名互不相识的盲鬼。
- **上层生化 · 内部扩散**（`bio`）：样本在上层舰岛内部失控扩散。

> **模式 × 地图硬切割**：`trio` / `classic` 仅绑定 Map 1；`control` / `demolition` / `brawl` / `escort` 仅绑定 Map 2；`bio` 由所在战区决定，分别绑定 Map 1（上层）或 Map 2（下层）。林默（社会推理向导）严格留守上层 Map 1，切到 Map 2 时隐藏且不可交互。
>
> **探险 DLC**：跨层探险战役（`expedition`）已独立规划为 DLC 扩展包，网页本体大厅中与多人联机模式（`online`）一同置灰预告、不提供出击入口；`SKModes` 内的探险实现保留。
>
> **武器伤害口径（全模式通用）**：距离单位统一为米（1 格 = 1 米）。步枪四段射程伤害（基础单发 20）：**0~5 米 20 点 / 5~10 米 15 点 / 10~15 米 12 点 / 15 米外 10 点**（最大飞行距离 20 米）；手枪维持 7.5~14.5 米线性衰减（100%→50%）；爆头伤害 ×2。
>
> **V4.4+ 战备演习仓（大厅右上角）**：5 把主武器（突击步枪 / 冲锋枪 / 双管霰弹枪 / 轻机枪 / 连狙）功勋解锁与 5 套 4 槽战备背包（主武器 / 副武器 / 伤害道具 / 战术道具）+ 实弹靶场。伤害道具槽与战术道具槽决定枪战模式 `X` / `C` 商店兑换的当前道具；局内初始携带仍按模式规则（热点 / 爆破 / 生化三栏投掷物，护送固定手雷）。伤害道具槽现役手雷 / 燃烧瓶（2 选 1），战术道具槽固定烟雾弹；原绊雷 / 凝墙废案已于 2027-01-02 整体移除。
>
> **AI 机动与复活保护（2026-12-31 最终方案）**：AI 交火/开火时改为**边移动边射击**（母底 `SKBotBase.combatFootwork` 稳定横移/拉扯，目标点 0.85~1.3s 防抖，按锚点限半径，不再原地站桩）；选点/换位/躲避全面防抖（热点驻守点到位才计时、前压/管道绕后/护送阵型槽位/防区/伏击射界点/仓库堵截点/避雷/后撤仅在抵达或失效时重选、目标切换加滞回、躲弹锁定横向 0.30s、乱斗游走持久目标）。全模式复活/重生/救起保护统一为 **1.5 秒**（`SKSanity.RESPAWN_PROTECT_SEC`）。
> **AI 开镜试点（2026-12-31）**：AI 在远距离（步枪 > 7 米 / 手枪 > 5 米）按决策门槛概率进入开镜：开镜期间移速 ×0.78（-22%）且当前散布 ×0.5（-50%，不套用玩家 0.28 收束与连射增长折扣）；每 2 秒掷一次 30% 进入概率、保持 0.8~1.4 秒，长期开镜时间占比约 14%（目标 10%~20%）；近于阈值-1 米、换弹、空匣或脱战 0.4 秒自动退出。参数真源 `SKSanity.AI_ADS`。

## 二、常用键位

- **移动**：`W A S D` 自由移动（默认；可切换鼠标点击寻路，移动端自动启用横屏摇杆）
- **推理模式（经典局 / 盲鬼局）**：`E` 交互/技能轮盘 · `Q` 出刀/长按飞刀 · `Space` 开枪/扫射 · `C` 搜尸/伤情 · `X` 拖拽 · `F` 施救/自救 · `Z` 破坏 · `R` 报告 · `V` 监控 · `M` 静音 · `Esc` 暂停
- **枪战模式（热点 / 爆破 / 护送 / 生化）**：`1` 主武器 · `2` 副武器 · `3 / 4 / 5` 手雷 / 燃烧瓶 / 烟雾弹（按模式）· `G` 蓄力投掷 · `Space` 开枪 · 右键 ADS · `R` 换弹 · `Z` 买弹药 · `X` 买当前伤害道具 · `C` 买当前战术道具（护送无商店）· `V` / `Esc` / 右键 取消投掷 · `E` 交互 / 管道 · `M` 静音 · `Esc` 暂停

## 三、快速开始与门禁

- **直接游玩**：双击 `index.html`（`file://` 直开）；无需构建、无运行时第三方依赖。
- **界面规范扫描**：`npm run ui:lint`（`python3 scripts/ui-lint.py`，静态检查令牌/配色/圆角/阴影等规范）。
- **专项命令**：`npm run sim`（蒙特卡洛模拟）· `npm run sim:control`（热点对局模拟）· `npm run check:zones`（Map2 热点零切割）· `npm run test:ui`（端到端 UI 审计，需本机 Edge 与 `playwright-core`）。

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
- V4.4+ 枪械与道具：[docs/WEAPON-ART-SLOTS.md](docs/WEAPON-ART-SLOTS.md)（枪械站位与美术拼接契约）· [docs/WEAPON-SYSTEMS-V44.md](docs/WEAPON-SYSTEMS-V44.md)（系统落位与待接入清单）
- [CHANGELOG.md](CHANGELOG.md) — V3.0+ 变更与实跑读数台账（早期归档见 [docs/archive/CHANGELOG-v1-v2.md](docs/archive/CHANGELOG-v1-v2.md)）

## 六、许可与署名

代码采用 **MIT License**（见 [LICENSE](LICENSE)）；场景、音频与第三方素材署名见 `assets/**/CREDITS.md` / `LICENSE.txt`、`audio/CREDITS.md`，二次分发须保留原始署名。

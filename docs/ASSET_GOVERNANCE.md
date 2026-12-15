<!-- GENERATED from 新返航录/docs/ASSET_GOVERNANCE.md @ sha256:b0d319df632fa9c798d75027fc0c7295b3b3e188c75e349f835f25acada7d36b; do not edit; run npm run docs:sync -->

# 新返航录 2.5D / 3D 双仓 · 存储空间与过期资产治理规范 v1.0

| 项目 | 内容 |
|---|---|
| 版本 | v1.0（首版，基于 2026-11-11 全量只读扫描） |
| 适用仓库 | `新返航录`（2.5D 主仓）、`新返航录 3D 版`（3D 派生仓） |
| 适用范围 | 贴图/建模资产、构建期源素材、中间产物、缓存、文档、发布白名单、Git 入库策略 |
| 状态 | **已生效 v1.0**（2026-11-11 落地至两仓 `docs/ASSET_GOVERNANCE.md`） |
| 落地边界 | 3D 版 `tools/` 属只读基线，P0 修复由主仓发起，见 §8A |

---

## 1. 背景：为什么必须工程化

两个仓库在两周内从零长到 **11,538 个文件 / 4,171 MB**，其中游戏代码 `js/` 只有 **0.63 MB**。体积并非来自功能，而是来自资产生产链路的副产物没有退出机制：

- **入库、发布、磁盘留存三件事被混为一谈**：`.gitignore` 声明「素材库 PNG 只在本机留档、不入库」，但 `tools/deploy-pages.cjs` 的发布白名单没同步排除，导致 **79.26 MB 非运行时资产被上传**，发布包虚胖到 124.85 MB。
- **迭代没有归档口径**：旧贴图以时间戳目录（`tools/_bak/*-20261107162523`）、退役目录（`_backup/20261109_sdxl退役`）、候选帧（`*-c0/c1/c2.png`）三种形态散落，没有保留期与恢复说明，主仓积压约 **451 MB** 明确过期批次。
- **双仓口径漂移**：3D 版有 4,174 个文件（1,142.84 MB）与主仓同路径同大小，但两份 `.gitignore` 规则不一致，导致同名目录在一边入库、另一边被忽略。
- **缓存与产物无自动清理**：Godot 导入缓存 880 MB、`.git` 857 MB、调试截图 175 MB、门禁日志 243 个，全部随盘堆积。

结论：需要从「靠人记得删」升级为「分层 + 配额 + 门禁 + 保留期」的制度。本规范即定义这套制度。

---

## 2. 现状基线（2026-11-11 实测）

| 指标 | 2.5D 主仓 | 3D 版 | 合计 |
|---|---:|---:|---:|
| 文件数 | 6,697 | 4,841 | 11,538 |
| 工作区体积 | 2,647.15 MB | 1,524.19 MB | 4,171.35 MB |
| 已入库（tracked） | 3,227 | 2,477 | 5,704 |
| 被忽略 / 未跟踪 | 3,470 | 2,364 | 5,834 |
| `.git/` 体积 | 723.55 MB | 133.62 MB | 857.17 MB |
| 发布包（按白名单模拟） | 124.85 MB | 124.85 MB | 两仓相同 |

发布包构成：非运行时误入 **79.26 MB**（`assets/qwen-lib/*.png` 78.03 + `_raw_fx/` 1.23），运行时资产 **45.59 MB**，其中三张大图 24.35 MB（`base-lit.png` 13.54 / `hull-deck.png` 6.96 / `door-panel.png` 3.85），`js/` 代码 0.63 MB。

积压分层：明确过期迭代 451 MB（主仓）、候选帧与 `.blend1`/APK 副本约 87 MB、中间产物与参考图约 541 MB、Godot 缓存 880 MB、过期调试文档约 20 MB。

---

## 3. 第一原则：三种状态必须分别声明

> **「是否入库」「是否发布」「是否留在磁盘」是三个独立决策，任何资产新增时必须逐项显式声明。**

当前事故的根因就是只做了第一个决策（`.gitignore` 忽略），漏了第二个（发布白名单未排除）。规范术语：

| 状态 | 控制点 | 取值 | 说明 |
|---|---|---|---|
| 入库 | `.gitignore` / `git add` | 是 / 否 | 决定是否进版本库、可追溯与可回滚 |
| 发布 | `deploy-pages.cjs` 的 `ENTRIES` / `SKIP` | 是 / 否 | 决定是否上传 Cloudflare Pages |
| 磁盘留存 | 本规范的分层与保留期 | 永久 / 保留期 / 随时清 | 决定是否占本机空间 |

**强制约束**：凡「不入库」的资产，必须同时评估「是否发布」；凡位于 `ENTRIES` 白名单目录（`assets/`、`js/`、`audio/`）下的新增文件，默认视为会发布，除非在 `SKIP` 中显式排除。

---

## 4. 资产分层模型（核心）

| 层 | 代号 | 定义 | 典型目录 | 入库 | 发布 | 磁盘留存 |
|---|---|---|---|---|---|---|
| L0 运行时资产 | R | 浏览器/游戏加载时读取 | `js/`、`audio/`、`assets/scene/v4/*.png`（正式图）、`facility/*.png`（无后缀）、`minigame/`、`crew/`、`bg/`、`station/`、`portfolio/` | 是 | 是 | 永久（只优化不删） |
| L1 构建期源 | S | 生成 L0 的源素材 | `returnlog_assets/referenced/qwen-lib/*.png`、`tools/_qwen_refs/`、`returnlog_assets/referenced/scene-v4-tex/*`（除 `door-panel.png`）、`3d/assets/models/*.blend`、`3d/assets/export/*.glb` | 否（素材层 + `assets/MANIFEST.json` 兜底） | 否 | 永久或按需归档 |
| L2 中间产物 | I | 构建管线一次性输出 | `assets/scene/v4/facility/_raw/`、`_raw_fx/`、`tests/screenshots/`、`3d/preview/screenshots/`、`tools/_fxpreview/`、`*_report.json` | 否 | 否 | 保留期 14 天，之后清 |
| L3 过期迭代 | E | 被新版本取代或退役的批次 | `_backup/YYYYMMDD_*`、`tools/_bak/<主题>-YYYYMMDDHHMMSS/`、`*_bak/`、`.blend1`、`*-c0/c1/c2.png` | 否 | 否 | 保留期 30 天（候选帧 7 天），到期清 |
| L4 缓存 | C | 工具/引擎自动再生（**不含 `3d/preview/.godot/imported/`**） | `__pycache__/`、`*.pyc`、`node_modules/`、`.wrangler/`、`*.log`、`*.err`、`.godot/` 其余子目录 | 否 | 否 | 随时清，不计入备份 |
| L5 文档 | D | 规范、规划、过程记录 | `docs/`、`*.md`、`tools/*-report.md`、`3d/**/reports/`、`BASELINE.sha256.json` | 分两类（见 §7） | 否 | 规范层永久；过程层保留期后归档 |

**分层归属是强制的**：新增任何目录/批次，必须在本规范「附录 B：资产层级登记表」登记层级，未登记的目录视为 L2 或 L3，按最短保留期处理。

---

## 5. 目录与命名规范

1. **禁止在发布白名单目录下放非运行时资产**。`assets/` 下的 `qwen-lib/`、`facility/_raw/`、`_raw_fx/`、`tex/` 是历史违规存量，迁移前必须在 `SKIP` 中显式排除（见 §7）。
2. **迭代批次统一命名**：
   - 退役/整批归档：`_backup/YYYYMMDD_<主题>/`，主题写明原因，如 `20261109_sdxl退役`、`20261109_铁板配置`。
   - 工具级旧版：`tools/_bak/<主题>-YYYYMMDDHHMMSS/`。
   - 禁止 `新建文件夹`、`final`、`最终版`、`副本 (1)`、`xxx_old` 等无时间无原因的命名。
3. **候选帧与正式图**：候选统一后缀 `-c0/-c1/-c2`，正式图**无后缀**；代码只允许引用无后缀版本。候选帧默认 7 天保留期。
4. **恢复口径**：每个 L3 批次必须在同目录 `README` 或 3D 仓 `3d/CHANGELOG.md` 写一行「为何退役 / 如何恢复 / 依赖哪个脚本」，无恢复口径的批次不得创建。
5. **版本信息集中**：禁止用文件名表达版本，统一走 `js/config/version.js` 与 `3d/version.json`。
6. **凭据与基线永不清理**：`.env`、`android/release.keystore`、`*.json.gz` 压缩基线、`BASELINE.sha256.json`、`.git/`。

---

## 6. 存储配额与阈值

| 指标 | 当前 | 目标上限 | 超限动作 |
|---|---:|---:|---|
| 单仓工作区（不含 `.git`） | 1,924 / 1,391 MB | ≤ 800 MB | 触发 L2/L3/L4 清理 |
| 发布包 | 124.85 MB | P0 ≤ 50 MB；P4 ≤ 5 MB | `deploy --dry-run` 阻断 |
| 单张运行时位图 | 13.54 MB | ≤ 1 MB | 转 WebP/AVIF + 降采样，视觉回归后替换 |
| `.git/` 体积 | 723.55 / 133.62 MB | ≤ 300 MB | `git gc`；仍超则大文件出仓 |
| L3 过期迭代层 | 451 MB（主仓） | ≤ 50 MB | 保留期到期即清 |
| L4 缓存层（不含 imported/） | 约 0.1 MB | 0（不备份、不提交） | 部署前自动清 |
| 两仓重复资产 | 1,142.84 MB | 显式声明（共享基线或合并） | 见 §8 |

配额由 `tools/asset-guard.cjs`（**已落地**，主仓 `npm run guard`）在每次发版前检查，输出体积与超限项。

---

## 7. 四处规则同步（强制）

一次资产变更必须同步以下四处，缺一即视为未完成：

| # | 控制点 | 文件 | 检查内容 |
|---|---|---|---|
| 1 | 入库 | `.gitignore`（两仓） | 新目录是否被正确忽略；两仓口径是否一致 |
| 2 | 发布 | `tools/deploy-pages.cjs`（两仓） | `ENTRIES` / `SKIP` 是否排除 L1/L2/L3/L4 |
| 3 | 兜底 | `assets/MANIFEST.json` | L1 源素材是否登记来源、许可、可再生成方式 |
| 4 | 基线 | `BASELINE.sha256.json`（3D 版） | 共享资产哈希是否一致 |

### 当前待修差异清单（实测）

| # | 位置 | 问题 | 建议动作 |
|---|---|---|---|
| A | 两仓 `deploy-pages.cjs` 第 20–24 行 | `SKIP` 只有 3 条，漏 `assets/qwen-lib/*.png` 与 `assets/scene/v4/facility/_raw_fx/` | 补 2 条正则，发布包 124.85 → 45.59 MB |
| B | 3D 版 `.gitignore` 第 49 行 | `assets/qwen-lib/` 整目录忽略，导致 `README.md` 与 `素材库清单.json` 未入库；主仓只忽略 `*.png` | 改为 `assets/qwen-lib/*.png` |
| C | 3D 版 `.gitignore` 第 51 行 | `docs/qwen21/` 整目录忽略；主仓同名目录 88 个文件**已于 2026-11-12 移入素材层** | 已对齐：两仓均不再入库，统一放 `%USERPROFILE%\Documents\returnlog_assets\unreferenced\qwen21\` |
| D | 3D 版 `.gitignore` | 缺少 `_backup/` 规则（主仓第 62 行有） | 预防性补齐 |
| E | 主仓 `.gitignore` | `*.blend1` 在第 19、58 行重复 | 合并去重 |
| F | 两仓 | `tools/_gate-*.log` 等命名口径不同（主仓靠 `*.log` 兜底，3D 版显式列出） | 统一为显式规则，便于审计 |

---

## 8. 双仓（2.5D / 3D）协同策略

**现状**：3D 版 4,841 个文件中有 **4,174 个（1,142.84 MB）** 与主仓同路径同大小，`assets/`、`audio/`、`js/`、`index.html` 完全一致；3D 版近似主仓的派生副本。其中 193 个候选文件其实是主仓已入库正式内容的副本。

二选一，必须显式决策（当前采用策略 A，双仓并行）：

- **策略 A：双仓并行（建议先维持）** — 保留两个独立仓库，但以 `BASELINE.sha256.json` 定义共享基线；共享资产只改一次，用 `tools/sync-baseline.cjs` 同步；禁止在 3D 版单独修改共享文件；两仓 `.gitignore` 与 `SKIP` 逐条对齐。
- **策略 B：单仓 + 分支** — 把 3D 版并入主仓 `3d/` 分支或子目录，消除 1.14 GB 重复。改动大，需迁移与历史合并，单独立项。

无论选哪种，**§7 的规则同步是强制项**，且每次发版前校验共享基线哈希一致。

---

## 8A. 3D 版基线约束下的落地边界

3D 版以 `BASELINE.sha256.json` 维护 2.5D 只读基线（覆盖 `js/`、`assets/`、`audio/`、`tools/` 与 `index.html`），`docs/` 自 2026-11-09 起已移出基线（见 `BASELINE.md` §1 / §6）。因此规范落地必须遵守：

| 路径 | 可否直接改 | 本规范落地方式 |
|---|---|---|
| `docs/`（两仓） | 可改 | 规范、层级登记表、清理台账直接写入两仓 |
| 根级 `.gitignore`、`package.json` 非版本字段（3D 版） | 可改 | 两仓规则对齐直接编辑 |
| `tools/deploy-pages.cjs`（3D 版） | **禁止手改**（在基线清单内） | 主仓为单一真源；已于 2026-11-11 经 `npm run baseline:sync` 同步，全程未手改 |
| `js/`、`assets/`、`audio/`、`index.html`（3D 版） | 禁止 | 只读镜像，不做任何改动 |

**已同步（2026-11-11）**：用户授权全量改动后，先做只读影响面预演 —— 上游 456 个可同步文件中仅 3 个有差异，随后执行 `npm run baseline:sync`：新增 `tools/asset-guard.cjs`、`tools/deploy-config.cjs`，覆盖 `tools/deploy-pages.cjs`，清单由 454 → 456 个文件；`baseline:check` 与两仓 `npm run guard` 均 PASS（发布包 45.59 MB）。**两仓发布白名单现已一致**，且全程未手改基线文件。

## 8B. 事故复盘：Godot 导入缓存误清（2026-11-11）

**现象**：首轮清理后，从桌面快捷方式进入 3D 版，模型仍在、贴图全空。

**根因**：把 `3d/preview/.godot/imported/*.ctex` 判成「L4 引擎可自动重建的缓存」并移出。实际上 Godot 运行时**直接读取导入缓存中的 `.ctex`**；源 PNG（`3d/preview/assets/textures/`、`assets/scene/v4/`）不会在直接运行游戏时自动重新导入，必须先打开 Godot 编辑器完成 import。因此缓存消失后材质贴图全部丢失，而几何体（`.glb` / `.tscn`）仍在。

**影响范围**：两仓共 2,298 个 `.ctex`（879.88 MB）与 36 个 `*-c0/c1/c2.png`（7.56 MB）被误移。

**回滚**：已从隔离区原样还原；两仓 `imported/` 恢复 1,071 / 1,227 个文件，候选帧各 18 个；3D 版 `sync-baseline.cjs --rebuild` 重新登记 18 个候选帧，`baseline:check` OK 443；两仓 `guard` / `agent:contract` 均 PASS。

**规则修正（防复发）**：

1. `3d/preview/.godot/imported/` 从 L4 移出，归为 **L0′ 运行时依赖缓存**，标记「禁止直接清」；仅可在 Godot 编辑器完成重新导入并验证贴图正常后，按新缓存替换。
2. `*-c0/c1/c2.png` 不是「已被正式图取代的候选」：3D 工程会引用它们做颜色 / 状态变体，改标 ⛔ 保留。
3. 清理判据新增：**凡 `.godot/` 下被运行时读取的内容，一律先做「移出后重开游戏验证」的小样本试验，再决定是否批量清**；不得仅凭「可再生成」四个字判断。
4. 各清单 CSV 中这两批次的建议已改为 ⛔ 保留，`RESTORE_MAP.csv` 标注还原状态。

## 9. 过期资产生命周期与清理 SOP

### 状态机

`在用 → 候选 → 选定 → 退役（保留期）→ 清理`

- 新版本上线时，旧版本**整批**移入 L3 归档目录并写恢复口径，不得直接覆盖、不得散落。
- 候选帧在选定正式图后进入 7 天保留期（**`*-c0/c1/c2.png` 已排除，见 §8B**）；退役批次 30 天；中间产物与截图 14 天；L4 缓存随时清（**不含 `.godot/imported/`**）。
- 保留期内批次只读冻结，禁止继续写入。

### 清理执行六步（强制）

1. **冻结**：确认批次不再写入，记录清单（路径 / 数量 / 体积 / 层级 / 保留期到期日）。
2. **完整备份**：`robocopy /E /COPYALL` 或等价方式复制到仓外备份目录，确认成功后才继续。
3. **只进回收站**：使用系统回收站机制，**禁止** `rm` / `del /F` / `shutil.rmtree` 等永久删除，禁止通配符批量删。
4. **小批执行**：每批 ≤ 10 个文件，逐批核对路径。
5. **逐批校验**：数量、体积、抽样哈希；任一失败立即停止。
6. **记录**：写入**仓外**本地台账 `~/.returnlog-cleanup/<repo>-ASSET_CLEANUP_LOG.md`（**不入库**；字段：时间、批次、层级、路径清单、体积、备份位置、恢复方式、执行人）。台账含本机路径与执行痕迹，放进公开仓等于把它们一并发布。

### 回滚路径（三重）

- 回收站（首选）→ 备份副本（次选）→ Git 历史（仅适用于已入库文件，`git rm` 前先确认可恢复）。
- 清理后必须跑一次 `BASELINE.sha256.json` 校验，确认共享基线未被破坏。

### 禁止事项

- 不得删除 L0 运行时资产、`.env`、`android/release.keystore`、`*.json.gz` 基线、`.git/`、L5 规范层文档。
- 不得在 `assets/` 白名单目录内直接删除文件而不检查 `deploy-pages.cjs`。
- 不得以「修改时间久」或「文件名带 v1/日期」作为删除依据：2018 时间戳来自第三方 Kenney 音效素材原始戳，`v1/v2`、带日期的调研文档均为当前正式内容。

### 9A. 宽限放宽与防复发增补（2026-11-25 用户裁定）

基于 2026-11-25 双仓三层瘦身实测（工作区 + 仓外归档 + 双仓 `.git` 累计释放 **2.55 GB**），增补以下口径：

1. **零引用与重复存储可提前清理**：经脚本核实运行时与工具链均零引用的资产，以及 SHA256 确认字节完全重复的副本，经用户确认后可放宽 14/30 天宽限期提前清理；仍须遵守 §9「先仓外备份 → 仅进系统回收站 → 门禁校验 → 写仓外台账」。同盘只读镜像/重复解包文件可用 **NTFS 硬链接去重**，但**严禁跨 2.5D 只读基线（`assets/`、`audio/`、`js/`）建立硬链接**，防误改污染基线。
2. **僵尸基线收缩**：`baseline:sync` 仅复制不删除；上游移出大目录（如 `tools/_qwen_refs/`）后，3D 仓须清理对应僵尸目录并执行 `node tools/sync-baseline.cjs --rebuild` 收缩清单，避免僵尸镜像长期被基线锁死。
3. **GLB 贴图去重**：`gltf/embedded_image_handling = 1` 会把多份 GLB 内嵌的公用贴图重复解包（实测 635 份冗余）；公用材质应优先走外部共享材质引用，减少磁盘与 Web `index.pck` 膨胀。
4. **构建暂存用完即清**：`dist/`、`android/assets/www/` 等打包暂存目录会完整复制 `assets/`，发布或打包后应及时清理，不长期留盘。
5. **`.git/` 历史瘦身 SOP**：高迭代大二进制（烘焙底图、渲染图、APK）禁止长期反复覆盖提交；当 `.git/` 超 300 MB 上限时，在**隔离临时裸仓库**中执行 `git filter-repo --strip-blobs-with-ids`（仅剥离非 `HEAD` 且 ≥ 256 KB 的历史旧版/已删二进制 blob）+ `git gc --prune=now --aggressive`，**强制断言 `HEAD^{tree}` 逐字节一致**且仓外完整备份原 `.git` 后再替换，保留全部代码文本历史与未提交工作区改动；同步远端前由用户确认 `--force-with-lease` 推送。

---

## 10. 自动化门禁（工程化落地点）

| 门禁 | 实现 | 触发 |
|---|---|---|
| 发布体积 | `node tools/deploy-pages.cjs --dry-run` 解析暂存体积 | 每次发版，> 50 MB 阻断 |
| 白名单污染 | 新增 `tools/asset-guard.cjs`：扫描 `ENTRIES` 内是否出现 L1/L2/L3/L4 目录 | 每次发版 |
| 大图检测 | `asset-guard.cjs`：列出运行时位图 > 1 MB 清单 | 每次发版 |
| 保留期扫描 | `asset-guard.cjs --expired`：列出超过保留期的 L2/L3 批次 | 每周 |
| 双仓基线 | 校验 `BASELINE.sha256.json` 与两仓共享文件哈希 | 每次同步 |
| 缓存清理 | `npm run clean:cache`（L4，**规划项，本轮未实现**） | 部署前 / CI |

**已落地 scripts（主仓）**：`guard`、`guard:expired`（实现见 `tools/asset-guard.cjs`，只读不删除）。`clean:cache` / `clean:expired` 为规划项，本轮**未实现** —— 任何删除必须走 §9 六步并经用户确认。每次发版在 `CHANGELOG.md` 记录发布包体积与磁盘基线，形成趋势曲线。

---

## 11. 分期落地路线

| 阶段 | 动作 | 预计释放 | 风险 |
|---|---|---:|---|
| P0 立即 | 两仓 `SKIP` 补 2 条；对齐 `.gitignore` 差异 A–F | 发布包 −79.26 MB（不动磁盘） | 零 |
| P1 本周 | 清 L4 缓存（**不含 imported/**）+ 主仓 L3 退役/时间戳批次（451 MB） | 约 451 MB | 低（imported/ 已排除） |
| P2 本周 | 过期调试文档（主仓 243 个 + docs 18 篇 + 3D reports 11 个，约 20 MB），走 `git rm` + 提交 | 约 20 MB | 中（需提交，可回滚） |
| P3 迭代 | L2 中间产物与参考图（约 541 MB），确认重跑成本后清 | 约 541 MB | 中 |
| P4 专项 | 三张大图 WebP/降采样 + 视觉回归，发布包 45.59 → ≤ 5 MB | 约 40 MB | 中（需视觉验收） |
| P5 治理 | `asset-guard.cjs`、配额门禁、双仓基线策略、清理日志 | 防复发 | 低 |

---

## 11A. 美术资产生产工作流（强制 · 2026-11-11 用户裁定）

**适用范围**：所有新增或重做的美术资产 —— 人物、机器人、设备、门、天花板、舱室装饰、第一人称武器。纯数据与 UI 排版不在此列。

**强制链路（缺一不可）**：

1. **参考**：先取 2.5D 同名资产（`assets/scene/v4/`、素材层 `returnlog_assets/unreferenced/qwen21/2.5d/`）作为造型与配色基准；没有对应物的，先出三视图参考图。
2. **生图**：用**本地模型 Qwen-Image 2.1**（runner 与 `3d/tools/gen-qwen-materials.ps1` 相同：sdcpp Vulkan + Turbo Q4_K_M + Qwen3-VL-8B，8 步 / CFG 1.0）。**禁止 SDXL，禁止任何在线生图服务。**
3. **建模 / 渲染**：Blender 按参考建模并渲染对照图；贴图优先「千问材质 + Blender 展开/烘焙」。
4. **导出**：`.glb` + 贴图进 `3d/preview/assets/...`；原始方图留 `3d/assets/renders/`（`.gitignore` 已忽略）。
5. **登记**：3D 仓 `3d/ASSETS.md` 记面数 / 材质 / 哈希；生图 manifest 记 prompt / seed / 模型 / 尺寸。

**禁止事项**：

- 用 `BoxMesh` / `CylinderMesh` 代码手搓几何**直接当成品**（门、天花板、机器人、设备一律不例外）；
- 没做 2.5D 对照就声称"参照过原版"；
- 把 SDXL 产物、网图或未经本地模型生成的图直接当贴图。

**每件资产的验收项**：

- [ ] 与 2.5D 同角度并排对照图
- [ ] Blender 视口截图（线框 + 材质各一张）
- [ ] 面数 ≤ 预算（device 8k / prop 3k / 人物 2k）
- [ ] 贴图 ≤ 2048，命名 `<asset>_<slot>_<map>.png`
- [ ] `npm run guard` 通过，发布包增量已记录

**现存待重做清单（2026-11-11）**：

| 资产 | 现状 | 要求 |
|---|---|---|
| 保安机器人 | `scene_extras._robot()` 代码手搓 | 千问三视图 → Blender → `secbot.glb` |
| 门 | `map_builder` BoxMesh + 发光条 | 以 `assets/scene/v4/tex/door-panel.png` 为基准做门框/双开门/扫描灯 |
| 天花板 | 单层平面 + 灯带 | 分舱顶部结构（管线/检修口/灯带） |
| 铁板 | 多舱共用同一套 | 按舱室出差异化材质（拉丝钢 / 防静电地板 / 隔音棉 / 生物舱白板） |
| 人物 | 已完成千问 4 张材质第一版 | 待 UV / 法线烘焙（P1） |

## 12. 每次变更的检查清单

**新增资产**：
- [ ] 已登记层级（L0–L5）与保留期
- [ ] 已声明「入库 / 发布 / 磁盘留存」三项状态
- [ ] 美术资产已按 §11A 走「千问生图参考 → Blender 建模/渲染 → 导出」，并附 2.5D 对照图
- [ ] 已同步 `.gitignore`、两仓 `SKIP`、`assets/MANIFEST.json`、`BASELINE.sha256.json`
- [ ] 若为 L1，已写明来源、许可与再生成脚本

**版本迭代**：
- [ ] 旧版本整批归档，命名符合 `_backup/YYYYMMDD_<主题>` 或 `_bak/<主题>-时间戳`
- [ ] 已写恢复口径
- [ ] 候选帧与正式图后缀区分，代码只引用正式图

**发版**：
- [ ] `deploy --dry-run` 体积 ≤ 50 MB
- [ ] `asset-guard` 无白名单污染、无超限大图
- [ ] L4 缓存已清理（**不含 `.godot/imported/`**）
- [ ] 过期批次扫描无超期项（或有明确豁免记录）
- [ ] `CHANGELOG.md` 已记录本次体积基线

---

## 附录 A：本次扫描交付物

**仓库内（随版本库走）**：

| 文件 | 内容 |
|---|---|
| `docs/ASSET_GOVERNANCE.md` | 本规范，两仓同步 |
| 本规范附录 B | 资产层级登记表，新增目录必须登记 |
| `tools/asset-guard.cjs` | 发布体积 / 白名单污染 / 大图 / 超期批次门禁（主仓） |
| `tools/deploy-pages.cjs` | 发布白名单 SKIP（主仓已修；3D 版待基线同步） |

**工作区扫描件（不入库，仅作基线证据）**：`清洁清单_*.md/.csv`、`专项检查_*.md/.csv`、配置改动前的备份 `backups/2026-11-11/`、清理执行台账 `~/.returnlog-cleanup/<repo>-ASSET_CLEANUP_LOG.md`（含本机路径与执行人，2026-11-16 起移出仓库）。

## 附录 B：数据口径说明

- 全部数据来自 2026-11-11 对两个目录的只读递归扫描，未移动/重命名/删除任何文件。
- 发布包体积按 `tools/deploy-pages.cjs` 的 `ENTRIES` 与 `SKIP` 规则在本地模拟，未实际执行部署。
- 重复文件判定条件为「相对路径相同且字节数相同」，未做逐文件哈希全量比对；共享基线以 `BASELINE.sha256.json` 为准。
- 「过期」判定依据优先取项目自身 `.gitignore` 注释、目录名（退役/备份/时间戳）、以及 `js/` 与 `tools/` 的引用关系；不采用修改时间或文件名版本号。

## 13. 发布资产解耦（2026-11-12 用户裁定）

> 背景：GitHub 主仓 `returnlog` 实测 `diskUsage` ≈ 699 MB、本地 `.git` 840 MB，接近 GitHub 1 GB 软上限；
> 用户裁定「GitHub 上只上传核心代码」。同时 3D 侧地板 / 天花板贴图因 `.gitignore` 整目录排除，
> 历史上从未入库，clone 后 3D 工程必然缺图。

### 13.1 三态口径（针对运行时资产，覆盖 §3 的一般规则）

| 对象 | 入库 | 发布 | 磁盘留存 |
|---|---|---|---|
| `js/`、`index.html`、工具脚本、文档、配置 | 是 | 是（代码） | 是 |
| 2.5D 运行时 `assets/` `audio/` | **否** | **是（经资产包注入）** | 是 |
| 3D 运行时 `3d/preview/assets/textures/`、`models/` | **否** | 否（3D 不部署 Pages） | 是 |

发布包仍为 280 文件 / 45.57 MB，只是资产不再由 `git checkout` 提供。

### 13.2 工具（单一入口 `tools/publish-assets.cjs`）

| 命令 | 作用 |
|---|---|
| `bundle --out <x.tar.gz>` | 按 `deploy-config.cjs` 白名单打包运行时资产（256 文件 / 44.51 MB），并写 `tools/publish-assets.json` 期望清单（**必须入库**） |
| `fetch --from <url 或本地路径>` | 下载 / 读取 → 校验归档路径（只允许 `assets/` `audio/`）→ 解压到工作区 → 按 SHA256 清单逐文件核对；私有附件用 `PUBLISH_ASSETS_TOKEN` |
| `verify [--github-output] [--strict]` | 校验资产齐全，输出 `ready=true`、`ready=false` 之一 |

白名单真源仍是 `tools/deploy-config.cjs`，与 `deploy-pages.cjs` / `asset-guard.cjs` 共用，不得两处各写一套。

### 13.3 CI 接线（`.github/workflows/deploy.yml`）

- 仓库变量 `vars.PUBLISH_ASSETS_URL`：资产包下载地址（Release 附件 / R2 / 私有资产仓）；可选密钥 `secrets.PUBLISH_ASSETS_TOKEN`。
- `gate` 与 `deploy` 两个 job 各自 checkout 后各注入一次；`gate` 产出 `assets_ready`。
- 资产不全时**跳过部署并保持流水线绿**（沿用本 workflow 原有设计），同时 `::warning::`；`deploy` 上传前再 `verify --strict` 一次。
- 未配置 URL 时沿用仓库内 `assets/` 与 `audio/`，向后兼容。

### 13.4 防静默缺图

`deploy-pages.cjs` 的 `copy()` 对缺失文件原本静默 `return`，smoke test 只 curl 首页与 `version.js`，
与 §8B 同源：曾出现「部署成功但贴图全空」。新增 `verify` 后，清单缺任一项即 `ready=false`，不再上传缺图版本。

### 13.5 3D 地板 / 天花板贴图

- `.gitignore` 的 `3d/preview/assets/textures/` 整目录排除，`git ls-files` 在该路径计数为 **0**；
  十舱 `ceiling.png / -normal / -rough`、`floor.png`、`skin*`、`panel-*` 共 193 MB 只在本地磁盘。
- `floor_spec.json` 与 `map_builder.gd` 按 `res://assets/textures/qwen/<rid>/...` 读取；换机 clone 会回退纯色，
  3D 仓 `3d/CHANGELOG.md` 已记录同类事故（2026-11-07 地板口径归位）。
- 3D 工程不参与 Pages 部署，其资产应单独出包归档（建议 `3d-assets.tar.gz`）或按 §9 登记为 L1 再生成物，
  由资产仓托管；**本轮未移动、未删除任何该文件**。

### 13.6 容量说明（关键）

仅在最新提交里 `git rm --cached` 贴图**不会**降低 GitHub 仓库 `diskUsage` —— 历史对象仍在，
699 MB 不会回落，且新提交还会略增。要真正瘦身必须处理历史（重写历史 / 新建干净默认分支），
属破坏性操作，须用户单独确认后执行。

## 14. 公开知识优先（方法论规范 · 2026-11-12 用户裁定）

> 用户原话：「必须先从公开素材那边找方法，而不是自己独自造轮子」。
> 本节是**红线 12 的执行细则**（上位规范：`AGENTS.md` §一.12、3D 仓 `3d/PORTING_PROTOCOL.md` §2），
> **不是另立规范**：红线 12 已要求「任何美术/音频/模型素材先检索公开素材站与开源社区、生成前先取公开设计参照」，
> 本节把同一要求扩展到技术方案与参数决策（灯光、材质、分辨率/帧率、工程方案）。
> 两者都必须在动代码 / 调参数 / 生成资产**之前**完成；事后补检索不算。
> **2026-11-12 用户裁定**：公开素材的**直接使用须经用户逐项批准**；**方法论与技术指导可直接吸收**，无需批准。

### 14.1 适用范围（不止美术）

任何改动只要涉及下列之一，先做公开检索：

- 引擎行为与参数：灯光、材质、分辨率、帧率、渲染缩放、阴影、GI、后处理
- 美术资产：造型、材质、贴图、配色、结构（门 / 天花板 / 人物 / 机器人 / 地板）
- 工程方案：部署、缓存、打包、同步、门禁、CI 流程
- 数值与阈值：光强、曝光、roughness / metallic、面数预算、贴图尺寸

### 14.2 强制四步

1. **检索**：至少 2 个独立公开来源。优先级：官方文档 / 标准 > 开源项目实现 > 公开素材站 > 社区已验证实践。
2. **比对**：写清「公开方案怎么做 / 本项目现状 / 差在哪 / 准备采纳哪条」。
3. **留痕**：填 §14.4 登记表，写进 `CREDITS.md`、3D 仓 `3d/ASSETS.md` 或本节；含 URL、作者或机构、许可、检索日期。
4. **才实现**：无登记不得改参数、不得生成资产、不得提交。

### 14.3 自研豁免（必须写明理由）

仅当：① 检索到的公开方案都不适用（逐条写清为什么）；② 或属于项目特有契约（2.5D 真源语义、门禁口径）。
即便豁免，也要登记「已检索但无适用方案 + 理由」。**「没查过」直接自研一律视为违反**。

### 14.4 公开来源登记表（首个执行样例，检索日 2026-11-12）

| 主题 | 来源 URL | 作者 / 机构 | 许可 | 可引用结论 | 对应本项目问题 |
|---|---|---|---|---|---|
| 引擎灯光 | https://docs.godotengine.org/en/latest/tutorials/3d/lights_and_shadows.html | Godot Engine 官方文档 | 官方文档（见站点） | Emission 不影响邻近物体，除非烘焙或启用屏幕空间间接光；灯数上限；可用 emissive + GI 替代大面积光源 | 灯带很亮但房间死黑 |
| 自发光材质 | https://docs.godotengine.org/zh-cn/4.x/tutorials/3d/standard_material_3d.html | Godot 官方文档（中文） | 同上 | Emission 不包括环绕几何体的光，除非 VoxelGI / SDFGI | 同上；会议桌过曝成白盘 |
| Emissive 贴图 | https://craftpbr.com/guides/what-is-an-emissive-map | CraftPBR | 公开教程 | Emissive 默认不照亮场景，需 bloom / GI / 真实光源 | 灯带与发光桌面的定位 |
| 分辨率 / 帧率 | https://docs.godotengine.org/en/stable/tutorials/rendering/multiple_resolutions.html | Godot 官方文档 | 同上 | 3D 性能优先 `rendering/scaling/3d/scale`；不应把改 viewport / 窗口分辨率当通用优化；base size 不是 3D 性能开关 | 纠正「擅自改分辨率」 |
| CC0 材质库 | https://polyhaven.com/license | Poly Haven | CC0 1.0 | 全部贴图 / HDRI / 模型 CC0，可商用、无需署名、可再分发 | 天花板 / 门框 / 地板贴图首选来源 |
| CC0 具体材质 | https://api.polyhaven.com/assets?t=textures&c=metal | Poly Haven 公开 API | CC0 1.0 | `metal_plate`(Rob Tuytel)、`corrugated_iron`(Jenelle van Heerden / Dimitrios Savva)、`blue_metal_plate`(Rob Tuytel)、`metal_grate_rusty` 等工业钢板 / 压型板 / 格栅 | 替换近乎纯色的手搓材质 |
| CC0 材质库 2 | https://ambientcg.com | ambientCG / Lennart Demes | CC0 1.0 | 全站材质 CC0，1K–8K 完整 PBR 通道 | 备选来源 |
| 天花板设计参照 | https://www.fab.com/listings/d47958d5-fc24-4852-9634-cf5651310c16 | Fab · Research Laboratory Interior Kit | 商业套件，**仅作设计参照，不拖模型** | ceiling services：suspended light strip、cable tray、wall pipe run；400 cm ceiling with two recessed light panels | 天花板结构分层与灯槽做法 |
| 设施视觉分区 | https://meowservers.com/en/SCP-SL/Tutorial/Map | Meow Servers 公开教程 | 公开 wiki | HCZ 金属地板暗墙 / LCZ 白砖高天花板的分区识别 | 分舱配色与亮度层级 |
| 室内布光实践 | https://www.pkold.com/docs/godot4/18-lighting-environment/ | 强曰为道 | 公开教程 | 分层照明（基础 / 功能 / 装饰）、阴影光源 ≤3–5、室内暗室 OmniLight + VoxelGI + SSAO | 灯光重构参考 |
| 平面背面剔除 | https://uhiyama-lab.com/en/notes/godot/standardmaterial3d-basics | ういやまラボ | 公开教程（已验证排错项） | 「For a plate seen from behind, set Cull Mode to Disabled」——单面平板从背面看会被剔除，只剩背景色 | 天花板固定黑块、贴图 / 补光 / 金属度全部无效的根因 |
| Canvas 大图预缩放（检索 2026-11-13） | https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas | Mozilla MDN | 官方文档（CC-BY-SA 2.5） | 「Cache various sizes of your images on an offscreen canvas when loading as opposed to constantly scaling them in drawImage()」；重复图元/文本先离屏预渲染；「Render screen differences only」 | base-lit 4704×4413 每帧整图缩放；DEV 身份/凶手标签与幽灵光晕每帧重画 |
| Canvas 尺寸上限（检索 2026-11-13） | https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas | Mozilla MDN | 官方文档（CC-BY-SA 2.5） | 多数浏览器上限超过 10000×10000，但 iOS 限制 4096×4096；超过上限后绘制命令会失败 | 底图 4704 宽超过 4096 的纹理上限 |
| 大图超纹理上限的实测症状（检索 2026-11-13） | https://issues.chromium.org/41173621 | Chromium issue tracker | 公开缺陷库 | Android 设备 max texture size 4096，超出上限的 2D/WebGL 内容会触发分块与明显变慢 | 4× CPU 降速实测：整图 drawImage 后 `ctx.fill` 单帧 0.8–1.1 秒 |
| 规则 → 任务 → 收敛的流程分层（检索 2026-11-14） | https://github.com/github/spec-kit | GitHub（开源项目） | MIT | constitution → specify → plan → tasks → implement → converge 的产物分层；原话「Repeat implement and converge until convergence reports `Converged`」；bug 流程输出 `verified` / `partial` / `failed` 三态，仅 `verified` 记为修好 | 规则条目到可执行断言的产物分层、终止判据与三态裁定 |
| 技能库结构（检索 2026-11-14） | https://github.com/MineDojo/Voyager | MineDojo | MIT | 技能库存放**可执行代码**，技能被描述为 interpretable / compositional；迭代提示同时使用环境反馈、执行错误、自我验证三路输入 | 夹具作为可执行回归资产的三要素、入库条件与组合方式 |
| 课程式选题与执行分离（检索 2026-11-14） | https://github.com/aiming-lab/Agent0 | aiming-lab | Apache-2.0 | curriculum agent 在能力前沿内自生成下一任务，与 executor 职责分离 | 选题器只排序不自决；执行器只改实现、不改判据 |
| 轨迹录制与校验分离（检索 2026-11-14） | https://github.com/phalanxduel/phalanxduel | phalanxduel | **AGPL-3.0（只读文档，不引代码）** | `docs/reference/qa-runners.md`：固定 seed、纯引擎批处理、trajectory record / verify 分离、state-hash 与 schema 漂移校验 | 每轮产物 manifest + artifacts，复验只读不重跑 |
| 确定性输入回放（检索 2026-11-14） | https://github.com/luppichristian/GameTest | luppichristian | MIT | 游戏输入可确定性录制，并按帧回放注入 | 玩家操作序列化后无头重放，替代人工重复试玩 |
| 失败反思记忆（检索 2026-11-14） | https://github.com/noahshinn/reflexion | Noah Shinn 等 | MIT | Actor → Evaluator → Reflector → Memory：失败轨迹写入情节记忆，后续同类任务先检索再行动 | 同一规则二次尝试前必须读上次失败原因，禁止重复同一条错路 |
| 事件流作为唯一状态载体（检索 2026-11-14） | https://github.com/OpenHands/OpenHands | All Hands AI | MIT | Plan → Act → Observe 循环；observation 由运行时返回，不由模型自述 | 报告由事件流生成，不接受「我觉得修好了」式自述 |
| 判定器灵敏度度量（检索 2026-11-14） | https://github.com/stryker-mutator/stryker-js | Stryker Mutator | Apache-2.0 | 以「注入变异后测试能否杀死」度量测试有效性（mutation score），而非只看用例是否通过 | 审计器自身质量指标；**阈值属项目自有契约，不以本条为依据** |
| 固定预算实验记录（检索 2026-11-14） | https://github.com/karpathy/autoresearch | Andrej Karpathy | **仓库未声明许可（只取方法，不引代码）** | 固定预算下逐次记录实验与结论，保留可验证轨迹，避免无限试错 | 单轮闭环的预算与留痕口径 |
| Canvas 静态层离屏预渲染 / 分层画布（检索 2026-11-14） | https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas | Mozilla MDN | 官方文档（CC-BY-SA 2.5） | 「Pre-render similar primitives or repeating objects on an off-screen canvas」「Use multiple layered canvases for complex scenes」（UI 层只在用户输入时画）、「Render screen differences only, not the whole new state」 | `drawMini()` 每帧重画整张静态蓝图（网格 / 走廊 / 10 房间轮廓与中文短名 / 管道 / 设施 / 26 任务点），CPU Profiler 中 `drawMini@game.js:10676` 为第三大 JS 热点 |
| 帧预算与 rAF 回调（检索 2026-11-14） | https://web.dev/articles/speed-rendering | Google / web.dev | 官方文档（见站点） | 60Hz 下一帧只有约 16ms 完成 JS + 布局 + 绘制；`requestAnimationFrame` 回调超过 16ms 必然掉帧；「性能就是少做事」（do less work） | 用「每帧 JS 回调耗时」而非 headless 帧间隔作为体感读数；headless rAF 不受 vsync 约束，帧间隔不可当作流畅度 |
| 强制同步布局与批量读写（检索 2026-11-14） | https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing | Google / web.dev | 官方文档（见站点） | 先批量读样式、再批量写；DOM 越大布局越贵；避免 read-write-read-write 循环 | 复核 11-13 的 HUD 值变化才写是否仍生效，本批不得重新引入每帧 DOM 写入 |
| 运行时性能定位方法（检索 2026-11-14） | https://developer.chrome.com/docs/devtools/performance | Google / Chrome DevTools | 官方文档（见站点） | 用 4× CPU 降速模拟低端设备；在 Main 火焰图里放大 `Animation Frame Fired`，按事件宽度找瓶颈，对比优化 / 未优化两版 | 本次用 CDP `Profiler` / `Performance.getMetrics` 做同口径前后对照，拒绝「凭感觉判卡」 |
| 触控目标尺寸（检索 2026-11-15） | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | W3C / WAI | 公开标准（WCAG 2.2） | 指针目标至少 **24×24 CSS px**；目标过小需保证相邻目标的外接圆不相交（等效间距）；行内文本 / 用户代理控件等例外 | 手术台校准纵向容差 3.7px、货架校准 4.4px，均小于最小目标尺寸，触屏基本无法稳定命中 |
| 响应时间与注意力边界（检索 2026-11-15） | https://www.nngroup.com/articles/response-times-3-important-limits/ | Nielsen Norman Group | 公开文章 | 0.1s 内视为即时；1s 保持思路连续；**10s 是保持注意力的上限** | 普通任务保底 10s、设计目标 4–6s；阀门 27 次点击 / 配对 8 张翻牌的期望用时逼近或超过 10s |
| 交互元素与连续输入（检索 2026-11-15） | https://gameaccessibilityguidelines.com/full-list/ | Game Accessibility Guidelines | 公开指南 | 「Ensure interactive elements / virtual controls are large and well spaced, particularly on small or touch screens」；「Avoid repeated inputs (button-mashing/quick time events)」 | 阀门每点 15° 需 27 次点击；靶道亮带窗口 121ms；配对 4 对需记忆 8 张牌 |
| 隐藏身份与部分观察（检索 2026-11-15） | https://arxiv.org/abs/1906.02330 | Jack Serrino 等（NeurIPS 2019） | arXiv 预印本（见站点） | 隐藏身份游戏中，智能体只能依据**部分观察**维护对他人身份的信念；公开行为/发言是证据，不是身份真值 | 开枪声只给方位；AI 不能读死者阵营，只能用自己的目击/已确知信息推断 |
| 公开证词与指控（检索 2026-11-15） | https://boardgamegeek.com/boardgame/128882/resistance-avalon | Bezier Games / BoardGameGeek 公开规则页 | 公开规则页（见站点） | 集会中的公开指控、作证与投票是核心证据通道；隐藏身份玩家可以说谎，信息天然不对称 | 开枪目击 → 会议证词；听见枪声 → 弱证词；异形可编造“看见他开枪” |
| 指控者自身的信念更新（检索 2026-11-18） | https://arxiv.org/abs/2609.12446 | arXiv 预印本《Do LLMs Trust the Accuser or the Accusation? Measuring Belief Shifts…》 | arXiv 预印本（见站点） | 原文：「Models become more suspicious of the accused target and less suspicious of the accuser.」；「Larger models better resist accusations from accusers they already distrust.」——听者**同时**维护「对被告的怀疑」与「对指控者的怀疑」两条账，且对已被不信任的指控者，其后续指控会被抵抗 | 本批「带头冤枉人 → 全场对发起者扣分并记情绪」；以及「他的后续证言不带人」 |
| 协同欺骗的可检测性（检索 2026-11-18） | https://arxiv.org/abs/2504.04072 | S. Golechha 等（NeurIPS 2025） | arXiv 预印本 / 会议论文（见站点） | 把 Among Us 作为「度量与检测代理式欺骗」的沙盒，欺骗行为（含扎堆指控）属**可检测、可度量**的信号，玩家会用行为模式而非单句内容读阵营 | 「多人同时指控同一人」被玩家反推成异形团伙信号 —— 本批只压协同触发**频率**，不拆机制 |
| 内鬼制造互相指控的公开战术（检索 2026-11-18） | https://among-us.fandom.com/wiki/Guide:Impostor | Among Us Wiki（Fandom 社区） | CC-BY-SA（见站点） | 公开指南把「让在场的人互相指控 / 借势踩人」列为内鬼常规打法，即协同指控是类型片公认战术，不是本作自造 | 保留 `COFRAME/FIRST.maxAccusers = 3`（人数上限不动），只降概率 |
| 2D 可见性 = 遮挡 ∩ 距离 ∩ 朝向（检索 2026-11-18） | https://www.redblobgames.com/articles/visibility/ | Amit Patel（Red Blob Games） | 公开教程（见站点） | 先按墙/遮挡求出可见集，再与**距离圆**或**角度锥**求交来限制视野；原文把它描述成「手电效应」——前面看得远、身后看不见 ⇒ 单用半径不是可见性判据 | 行凶 / 假装做任务 / 被追击四处判定废弃纯格数（`crowdAt`、`audienceR`、固定 6 格），统一走 `observerVisionAt` |
| AI 视锥 + 遮挡的两步判据（检索 2026-11-18） | https://discussions.unity.com/t/how-do-you-create-a-line-of-sight-for-ai/64949 | Unity 官方论坛公开问答 | 公开问答（见站点） | 「A solid first step is to perform a frustum test…」——先用角度/视锥粗筛，再做遮挡射线；两步都缺就会把背后与墙外的人算成目击者 | 同上（第二独立来源；本作对应 `aiCanSee → observerVisionAt`） |

> **2026-11-18 登记（AI 社交追责扩散 / 统一身份轴 / 感知视野制）**：上 6 条一律按 §14.2 第②条作为
> **方法论与技术指导**吸收，未下载、未引用任何代码或素材文件。
> **比对**：公开口径是「听者同时维护对被告与对指控者的两条信念，且指控者的信誉会反过来抑制他后续指控的效力」
> ＋「协同扎堆指控是公开公认的内鬼战术，属可检测信号」＋「可见性必须先过遮挡，再用距离圆与角度锥求交」。
> 本项目现状是：① `settleAccountability` 只对**投票者**回写 cred/grudge，且带头者判定读了一个从未赋值的
> `m.lead`（真值写在 `ctx.lead`），×2.2 恒落在第一个投票的人身上；② `cred` 被 `Math.max(0, …)` 夹成单向轴，
> 「越像异形」这一半在数据上不存在，人类侧的开枪 / 点名只读 `sus`、不读统一身份轴；
> ③ 异形扎堆同指的触发概率（`COFRAME 0.55` / `FIRST 0.45`，各带 3 人附议）高到让玩家一句「三个人咬同一个就是异形」
> 直接反推阵营；④ `crowdAt` / `DISGUISE.audienceR` / `noticeAction` 仍按固定格数数"有几个人看着我"，
> 违反已写定的 R5.3「视野玩家与 AI 完全一致」。
> **采纳**：① 追责扩散到**发起者对全场**（人类侧 −cred 且 +grudge，咬对时反向 +cred；异形侧读同一条轴，
> 不另写规则）；② `cred` 改**双极**轴，下限 −0.5（更深只由 `known` 硬锚给出），人类开枪/点名/投票兜底
> 与嫌疑分取较强的一条 `max(sus, −cred)`，**不新增第二套门槛**；③ 协同诬陷与先发制人**只降触发概率**
> （0.55→0.25 / 0.18→0.10 / 0.45→0.25），`maxAccusers` 保持 3，人类的同指与跟票链（R14.4、`SOCIAL.pileOn`）
> 一行不动 —— 多人同指本来就是人类也会做的事，拆掉它是把类型片战术当缺陷；
> ④ 行凶 / 伪装 / 被追击四类改走 `observerVisionAt` 单一判据，废弃 `crowdAt` 与残留的死参数 `SIGHT.aiCapR`。
> **不采纳**：把「指控次数」做成新的全局计数器或发言额度（`ARCHITECTURE.md §10` 硬红线「不新增实体 / 池 / 配额」）
> ——改为复用已有的整局 `mind.heard` 滑窗（R11.7），并顺带修掉玩家证词绕过 `deliverTestimony` 的那处缺陷；
> 把 `sus` 并进身份轴（2026-11-05 裁定明写「普通 sus 走原来的嫌疑链，不从 h 里减」，本批只在**人类软层**取二者较强，
> 不改 h 的定义）；给异形加"识别带节奏者"的新阈值（红线 11 的"不读阵营表"）。
> **判据**：同 seed 蒙特卡洛两臂 —— 带头冤枉者的全场 cred 必须能落到 0 以下并被人类枪口读到；
> 玩家在同一场会议里重复点同一条「亲眼看见」模板，第二次起不得再加嫌疑分；
> 异形扎堆同指的每场触发率下降而**人数上限仍为 3**；亮舱观众不再被 8 格截断。

> **2026-11-18 登记（会议发言反同质化 · 信息优先级）**：以下 4 条按 §14.2 第②条作为**方法论与技术指导**
> 吸收，未下载、未引用任何代码或素材文件。
> ① Werewolf Strategy（bubbleappstudio，讨论口径）——原文「Join discussions, **give reasons for your votes**
> and avoid automatically defending your teammates.」「Use **events that actually happened in the game**:
> "You suspected Leah, then voted for Sam. What changed?"」「"I lean towards Sam because of that vote" is
> easier to explain than absolute certainty **with no public evidence behind it**」「**Answer the specific
> accusation first**: a vote, a statement or a change of mind.」
> ② Among Us Crew Strategy Guide（BlueStacks）——「**Tasks** … are your **strongest alibi**.」
> ③ Among Us Wiki `Guide:Impostor`——「Crewmates **cannot use alibis if they are not together**.」
> ④ arXiv 2408.17177《Optimal Strategy in Werewolf Game》——多数既有工作把白天投票建成**随机/均匀**策略，
> 讨论内容与发言顺序不进入模型；即"说什么"这一层在公开文献里只剩人类玩家的口径可参照。
> **比对**（本项目 2026-11-18 实测，`_t.simSpeechBatch(40)` = 40 局同 seed 完整对局、6,819 条真实台词）：
> 实质推理句 **33.6%**、`我+时间+舱室` 自述开头 **29.5%**、含人名 89.0%、前 5 人话轮占比 38.8%、
> 异形份额 27.3%、整句字面重复 22.2%。逐条对不上公开口径的地方：
> ① 要求"指控与投票必须给理由"，而 `startChatter` 的指控轮是 `accusers…slice(0,2)` ——
> 第三个及以后**有 `accuse` 的人根本不开口**，玩家因此听到的指控天然稀薄；
> ② 要求"口供的主体是任务"，而 `alibiLine` 固定用 `stem_room`（位置）开头，任务与同位子句只能排在后半；
> ③ 要求"分开就不算 alibi"，`mate_clause` 同位子句虽有，但同样被压在位置词干之后；
> ④ `endorse` / `selfcite` / 补充池里存在**只表态不给内容**的句子（「就{r}这一段，我可以详细说明。」
> 「{t}我这里能为他补一句。」「我愿意为{t}的位置补一句。」），字面含人名却没有任何可被复核的事实，
> 是"实质推理 33.6%"里最直接的稀释项。
> **采纳**：开场自述设名额上限并按「有确证/目击 > 有指控 > 无信息」排发言优先级
> （`SPEECH.alibiOpenMax` / `SPEECH.accuseSpeakers`，只动**排期与上限**，不动任何判据）；
> 指控轮开口上限 2 → 3（复用既有 accusers 排序，只放宽截断）；
> 自述词序按证据强弱重排为**同路人 > 已完成任务 > 位置**，**全部复用现有三个池，不新建语料类别**；
> 6 条空转句改写成带具体事实的句子，槽位仍只能来自既有诚实来源（`seenRoomOf` / `alibiOf`），
> 且继续受 `roomSafePool`（没有地点依据就不许说地点）约束。
> **不采纳**：照搬真人赛的"发言权 / 计时麦"制度（等于新增配额，触 `ARCHITECTURE.md §10` 硬红线，
> 也与用户 2026-11-18 裁定「刷屏只做会议内去重、不做额度」同向）；为"推理浓度"新设分数或计数器
> （优先级直接用既有的 `mind.known` / `mind.almost` / `a.accuse` 三档，不另立）；
> 把 `sus` 高低做成开口门槛（话术反噬判断层，违背 R12「判断力 vs 说服力」的分工）；
> 按 ①里"绝对确信"的说法给 AI 加第四档确信语气（本项目 known / almost / 怀疑三档已定，
> 且公开来源自己就强调"没有公开证据支撑的绝对结论更不可信"）。
> **判据**：同一 seed 批复跑 `_survey-speech.cjs`——实质推理句占比自 33.6% 显著上升、
> `我+时间+舱室` 开头占比自 29.5% 下降、含人名不低于 85%；
> 异形发言份额不因优先级改动回升（仍约 ≤30%）；
> `talkScore` / `alienLineCap` / `sayStreakOK` 三条既有节流一条都不许绕过；门禁 1029 基线不回归。

> **2026-11-14 登记（2.5D 运行时卡顿复测）**：上 4 条一律按 §14.4 第②条作为**方法论与技术指导**吸收，
> 未下载、未采用其代码或素材文件。
> **比对**：公开方案是「重复图元离屏预渲染 + 静态层分层画布 + 只画差异 + 16ms 帧预算内少做事」；
> 本项目 11-13 已修大图纹理超限与 HUD 每帧重排（实测最坏单帧 1001ms → 0 次 >120ms、布局 440→23/6s），
> 但 `draw()` 仍每帧全量重画静态装饰与小地图，静态内容没有缓存。
> **采纳**：小地图静态层离屏缓存 + 脏检查（尺寸 / 舱室亮度 / 走廊灯 / 自身任务点变化才重建），
> 动态标记（机器人巡逻位、玩家点、申请单脉冲）仍每帧叠加；保留 HUD「值变化才写」。
> **不采纳**：`OffscreenCanvas` / Web Worker（违反 `file://` 零依赖与 DOM 契约）；
> 静态背景改 CSS div（会绕过镜头裁剪 / 迷雾 / 亮度层，且底图与设施状态层必须同帧对齐）；
> 改分辨率（§14.5 已登记历史反例）；底图 9 参数视口源裁剪（A/B 三轮显示 JS 侧仅约 0.07ms/帧、
> GPU 合成收益在 headless 下无法证实，**本批不动**，另批立项）。
> **实测（2026-11-14 · 1920×1080 dpr2 / Edge / 4× 降速）**：同环境 A/B 三轮每帧 JS 回调中位
> 9.46 → 9.00ms（约 −5%）；10× 降速中位 41.43 → 38.43ms（约 −7%）；
> CPU Profiler 中 `drawMini` 从第三大热点（271 samples）跌出 TOP20、DEV 场景 412 → 118 samples；
> 缓存命中为「离屏 canvas 创建 0 次 / 每帧贴回 1 次」。收益为个位数百分比，**不构成「解决卡顿」的结论**：
> 本机改前各场景即已 0 次 >100ms 长帧，未复现用户描述的「十分卡」，具体场景待用户补充（见 CHANGELOG 最新批次）。

> **2026-11-15 采纳（2.5D 运行时贴图超采样）**：依据本节 2026-11-13 已登记的两条 MDN 结论——
> 「加载时缓存不同尺寸的图，避免每帧缩放」与「位图内存 = `w×h×4`，超 4096 另有代价」——
> 对运行时贴图按**屏幕实际绘制尺寸**做一次降采样（`loadImg` 加载完成后即替换，原 Image 可回收）：
> 门 `1536²→512²`、`fx_weld`/`fx_arc` `1024²→512²`（2×2 图集，每帧 256²）、
> `medbot`/`secbot`/`fx_task` `768²→256²`、`tool_wrench`/`supply-*` `640²→256²`。
> **判据**：设备像素需求 = 绘制尺寸 × dpr（本机 2560×1600@1.5）——medbot 209px、secbot 182px、
> 扳手 158px、门 389px，故 256 / 512 均不低于需求。
> 预期省约 24MB 位图 + 24MB GPU 纹理；不改任何判定 / 数值 / 事件。
> **未采纳**：底图 / `hull` / `crew` 降采样——跟随视角需要约 121 px/格，而底图只有 41.8 px/格
> （已是放大显示），再降会明显变糊。
> **2026-11-15 用户裁定：本方案不采纳，已全部回退。** 用户原话「不要砍我的分辨率」——
> 即便只降源图尺寸、渲染分辨率（主 canvas / `VIEW.s` / dpr / 底图 4096 副本 / crew 图集）一个未动，
> 也按用户意愿还原；本段保留作历史记录，后续不得据本条再自行降贴图。

> **2026-11-15 采纳（帧率上限 60fps，用户裁定）**：依据两条公开结论——
> ① 本节 2026-11-14 已登记的 web.dev 帧预算（「60Hz 下一帧只有约 16ms 完成 JS + 布局 + 绘制；
> `requestAnimationFrame` 回调超过 16ms 必然掉帧」）；
> ② MDN `Window.requestAnimationFrame()`（<https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame>，
> 官方文档 CC-BY-SA 2.5）：回调在下次重绘前执行，**频率一般与显示器刷新率一致**，不设上限即满速执行。
> **本项目现状**：本机 165Hz 屏 + 无上限 → 165fps 满速重绘，每帧预算仅 **6.06ms**；
> 实测该页 renderer 单核 CPU **102%**（16 核整机仅 8.3%），且**会议中 `update` 不跑仍 102%**，
> 证明开销全在 `draw()` 重绘；DEV 全知标签一开（`G.dev` 绕过视野裁剪）即超预算 → 掉帧。
> **采纳**：`loop` 加累积器式 **60fps** 上限（`acc += FRAME_MS`，长期平均 60，不因刷新率抖动），
> 每帧预算放宽到 16.6ms，DEV 下有约 10ms 余量。
> **未采纳**：限 120fps（165Hz 下 2/3 帧交替会有节奏抖动）；按状态动态限帧（复杂度高、收益不明）。
> **2026-11-15 用户裁定：选 60fps。**

> **2026-11-15 采纳（帧率仪表，只观测不改行为）**：用户要求「加一个帧率探测功能，显示实时帧率」。
> 依据同上：MDN `Window.requestAnimationFrame()`（时间戳与显示器刷新率一致）与 web.dev 帧预算（16ms/帧）。
> 做法：在 `loop` 里用 rAF 时间戳数**真正画出来的帧**（被限流跳过的不计），
> 并用 `performance.now()` 包住 `draw()` 得到「绘」耗时；「间隔」= rAF 时间戳差。
> **判读口径**：间隔明显大于绘 → 瓶颈在合成/GPU/浏览器；两者接近 → 主线程真忙。
> 「主线程 %」= 绘 ÷ 间隔，与任务管理器里 renderer 的单核占用同口径，便于和外部采样对齐。
> **不改**帧率上限、渲染分辨率、判定与数值；`?test` 无头/门禁模式默认关闭，避免污染截图与断言。

> **2026-11-15 定案（性能测量的前置条件：先确认硬件加速开启）**：
> 用户机器实测 `4 FPS · 绘 18.5ms · 间隔 257.6ms · 屏 40Hz · 主线程 7%`，而同一时刻 renderer 进程
> **单核 101.8%**、GPU 进程仅 7.8%。「主线程很低、进程吃满一核」= 开销在**光栅化/合成线程**，不在 JS。
> 查得 `%LOCALAPPDATA%\Microsoft\Edge\User Data\Local State` 顶层
> **`hardware_acceleration_mode = {"enabled": false}`**，GPU 进程启动参数带
> **`--use-angle=d3d11-warp-webgl`**（WARP = 纯 CPU 软件光栅）——即 Edge 设置里「使用图形加速」被关闭。
> 打开后同一场景：**`60 FPS · 绘 1.2ms · 间隔 16.6ms · 掉 0 · 主线程 7%`**（`绘` 提升约 15 倍）。
> 本机 A/B 佐证：GPU 正常 `60 FPS · 绘 1.6ms`；`--disable-gpu`（SwiftShader）`7 FPS · 绘 29.2ms`。
> **今后任何性能读数先过这一步**：`edge://gpu` 是否显示硬件加速、GPU 进程参数是否含 `warp`/`swiftshader`。
> 另：canvas 2D 的绘制命令必须由主线程发出，**增加核心数不会改善绘制**；能并行的只有 AI/寻路（实测 1~2ms）。

> **2026-11-15 登记（小游戏可完成性 / 难度-时长对齐）**：以上 3 条按 §14.4 第②条作为**方法论与技术指导**吸收，
> 未下载或引入任何代码、素材文件。
> **比对**：公开口径是「可点目标 ≥24px、控件大且间距足、避免连续点击/短 QTE、交互应显著短于 10s 注意力上限」；
> 本项目实测为「手术台纵向容差 3.7px、货架 4.4px、靶道亮带 121ms、阀门 27 次点击、配对 8 张牌」，
> 且 `sequence` 型首个点击即抛 `ReferenceError: idx is not defined`，只能等保底——可完成性与时长均不达标。
> **采纳**：① 修 `sequence` 的 `idx` 未声明；② 对准 / 货架改**像素容差**（手术台 14px、货架 8px，
> 并加吸附与完成后锁层，避免货架层叠后抓不到被压住的层）；③ 靶道亮带 9% + 速度 56（窗口约 161ms）；
> ④ 阀门步进 45°（消毒循环 27→9 次）；⑤ 药柜 / 库存盘点 4→3 对；⑥ 换芯旧芯显示型号，消除无信息猜测；
> ⑦ 注液加指针捕获，避免移出按钮后无法松手确认。
> **不采纳**：取消保底（破坏 2026-11-05「没有限时」裁定）；把整型改成拖动 / 长按等新交互（超出本批范围，且 3D 需同步）；
> 下调 `points[].dur`（那是 AI 站桩真源，改它会动判定）。
> **判据**：26 个任务在 `?test` 下均可由同一套脚本在保底时间内完成（新增门禁用例），不再出现「只能等保底」。

> **2026-11-15 登记（开枪事件与推断受体）**：以上 2 条按 §14.4 第②条作为**方法论与技术指导**吸收，
> 未下载或引入任何代码、素材。
> **比对**：公开口径是「隐藏身份游戏只能依据部分观察维护身份信念；公开指控/作证是证据通道，且允许说谎」；
> 本项目现状是「视觉 `saw_shot` 可用，但 `aiHear` 的 `subj` 恒为空，R11.2 的 `heard_shot=0.16` 从未生效；
> `WHY` 没有 `heard_shot`，玩家证词解析也没有开枪」。
> **采纳**：① 听觉受体改为**听者自身上下文**：只有最近亲眼见过某人在枪响点附近，才把该人作为弱受体；
> ② 开枪动作本身只给**弱 cred**（`shotAct`），已确知命中异形再加 `shotAlien`，已确知命中人类才记
> `shotHuman` 负值（后者目前缺公开来源，代码留钩子但不伪造真值）；③ 补 `heard_shot` 语料、玩家
> “听见枪声”槽、异形 shot 伪证；④ 目击链保持 `saw_shot=0.55`，不写 `known`，保留 R11.4 处决口径。
> **不采纳**：直接读死者真实阵营（违反 R11.1）；听声直接等于开枪者（无观察依据）；
> 把开枪本身升级为身份级证据（R11.3）。

> **2026-11-18 登记（医疗无人机救援音 / 三音区分）**：以下 3 条按 §14.4 第②条作为
> **方法论与技术指导**吸收，未下载或引入任何音频文件。
> **来源**：
> ① IEC 60601-1-8（医疗设备报警系统）—— 不同设备 / 不同紧急度**必须**可听辨区分，
>    同一音型复用会造成"报警疲劳"与误判（转引自 motif sound design 的医疗章节）；
> ② Falcon《Sound design》—— 告警必须分层：故障告警与状态提示是两种声音，
>    "critical cues get lost when nothing prioritizes them"；
> ③ 通用 UI 音频做法（datacalculus 等）—— 音高上行表达"进展 / 安全"，下行、
>    方波与金属噪声表达"故障 / 危险"。
> **比对**：本项目原状是医疗无人机救人复用 `robot` 类别 —— 声纹橙红、音效为
> 下行方波（240→180）+ 金属采样 + 噪声，与"机器人停摆 / 拉闸 / 破坏"**完全同形**；
> 玩家听不出是好事还是坏事，AI 侧 `EV_W.heard_robot` 还会把它记成"有人弄停了机器人"。
> **采纳**：① 新增独立听觉类别 `medbot`（声纹环医疗绿 `63,191,140`）；
> ② 新增 `SND.medbot()`：上行三连正弦（620→880→1180），音色 / 走向 / 节奏三处与 `robot` 分开；
> ③ `hear` / `aiHear` / `SND` 三处同步改类别，`heard_medbot` 不设嫌疑权重（救人是中性事件）。
> **不采纳**：直接引入外部音频文件（零依赖红线 + 素材须逐项批准）；把救人声也当成异形证据。

> **2026-11-18 登记（任务难度适配 · 提示可见性）**：以下 3 条按 §14.4 第②条作为
> **方法论与技术指导**吸收，未下载或引入任何代码、素材文件。
> **来源**：
> ① DataField.Dev《Challenge, Mastery, and the Joy of Getting Good》—— 公平难度六要素中
>    **information access / no invisible mechanics / readability**：玩家要知道自己需要知道什么，
>    决定结果的东西要么可见、要么可观察学到；"猜游戏在干什么"的难度不是想要的难度。
> ② EZToolSet《How to Tell Whether a Game Is Challenging or Just Poorly Explained》——
>    **legible challenge vs explanation failure** 诊断：目标 / 相关操作 / 适用规则 / 失败原因
>    四者是否可辨识；"重复尝试不产生新信息"即为信息问题，不是挑战。并引 Xbox 无障碍指南 108
>    指出难度是主观构念。
> ③ Game Developer《How Hyper Light Drifter balances difficulty with fairness》——
>    Heart Machine 的 fair/unfair 判据：信息少时更要用**清晰的视觉线索**传达规则，
>    高难可以，但不能靠隐藏前提。
> **比对**（浏览器实机截图，见本批临时截图脚本，跑完即删）：军械库"工作台"与"零件台"
> 同为 `place` 型、normal 难度 —— 6 个槽位**全是空白虚线**，而 `buildPlace` 把答案
> `dataset.s` 藏在 DOM 里不画出来，提示却让玩家"点形状相符的槽位"。玩家没有任何信息
> 可预测，只能靠试错反推 ⇒ 命中来源②的 explanation failure。反过来 hard 的"靶道校准"
> （准星进带点击）与"监控墙重连"（线索 4-2-7-1 直接写在屏幕上）把规则写得一清二楚，
> 实际是**低难度**，属于来源①说的"难度标签与实际执行挑战脱节"。
> **采纳**：① `place` 槽位**直接显示形状轮廓**（虚线底 + 淡形状水印），
>   选中零件时给对应槽位高亮提示；诱饵槽保留但要可辨认；② **用户当场推翻"记忆型"方案**：
>   难度必须靠"**简单动作 × 更多次数**"，**绝不靠单次加难、更不靠记忆力**。据此 hard 档只做：
>   "靶道校准"连中 3→4 次（窗口保持 11-15 登记的 161ms 可完成性下界，不靠收窄）；
>   "氧气循环"由 1 杯改为**连续 3 杯**（每杯判据与 normal 一样，只加次数）；
>   "引擎组同步"3 路保持 0.8s ≥ normal 温控 2 路 0.6s（次数与单次都不比 normal 简单）；
>   其余 hard 沿用各自的多次对齐（货架 5 层 / 手术台 3 探针）。"监控墙重连"线索**常驻**。
>   用户进一步明确：**这个"简单"是相对的 —— 高难的每一步仍要比普通任务多一层复杂度**，
>   所以同时约束「hard 次数 > normal」且「hard 单次 ≥ normal」，两条都满足才算高难。
> **不采纳**：取消保底（沿用 2026-11-05 裁定）；下调 `points[].dur`（AI 站桩真源，
>   改它动判定）；把信息隐藏包装成"探索乐趣"（本项目是船上维修，不是解谜探索）。

> **2026-11-18 登记（亮区视野 = 玩家屏幕视口）**：以下 3 条按 §14.4 第②条作为
> **方法论与技术指导**吸收，未下载或引入任何代码、素材。
> **来源**：
> ① Netherware《How to Implement a Basic Fog of War》——「Does the fog of war affect the AI?
>    Yes. The AI should behave like the player: it should not have information about hidden
>    areas unless it explores them.」
> ② ernest.dev《Fog of War: Separating What Exists from What the Player Knows》——
>    「An AI should not automatically know every enemy unit on the map … otherwise the AI
>    silently cheats」；可见性必须是**领域模型**，不能只在渲染层盖一层黑。
> ③ Android Developers《Design for large screens》—— 无迷雾时扩大视口会「reveal portions of
>    the map the player shouldn't see」，因此可见范围必须由**视口**界定。
> **比对**：本项目 `VIEW_TILES=21`（屏幕宽 21 格，1280×800 下纵向约 13.1 格），
> 但 `observerVisionAt` 的「同亮舱整间可见」没有距离上限，`sightRangeAt` 甚至返回
> `max(宽,高)×1.15`（42×16 会议室 = 48 格）。实测 `visibleAt` 在会议室覆盖 654/672 格（97.3%），
> 其中 338 格在 11 格半径之外 —— 玩家屏幕根本看不到，AI 却能看见，正是来源②说的静默作弊。
> **采纳**：① 亮区可见范围改为以观察者为中心的 **21×13 格矩形**
>   （`SIGHT.litViewHalfW=10.5` / `litViewHalfH=6.5`）；② `sightRangeAt` 亮房分支同步收敛，
>   不再返回 48 格；③ 玩家 `visibleAt` 与 AI `aiCanSee` 走同一条判据，两侧同时生效。
>   实测会议室可见面积 97.3% → 40.6%（273 格，正好是视口），18×12 医疗间仍 100%（整间在屏内）。
> **不采纳**：把迷雾当纯渲染层（那不会约束 AI，见来源②）；给 AI 单独保留更大视野
>   （违反 R20 配置平等红线与来源①）。
> **判据**：听觉者只有在自己的 `saw_agent` 记忆命中时才产生弱受体；无目击者只有噪声/去现场；
> 玩家“我听见枪声”可被解析为 heard 槽；异形可编造 `saw_shot`；异形打医疗无人机/保安机器人有独立小概率。

> **2026-11-15 登记（网页素材加载容错）**：以上 3 条按 §14.4 第②条作为**方法论与技术指导**吸收，
> 未下载或引入任何代码、素材。
> **来源**：Cloudflare Pages `_headers` 配置文档
> <https://developers.cloudflare.com/pages/configuration/headers/>；RFC 5861
> <https://www.rfc-editor.org/rfc/rfc5861>；MDN "Optimizing canvas"
> <https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas>。
> **比对**：公开口径是「静态站用响应头设置缓存；`stale-while-revalidate` / `stale-if-error` 允许弱网先复用旧副本；
> Canvas 大图在加载时缩放，且离屏画布可能因内存上限拿不到上下文」。本项目现状是「13.52 MB 底图 +
> 3,843 px 运行时副本；加载失败无重试；`rtImg` 拿不到 context 时每帧抛错」。
> **采纳**：① 根 `_headers` 给 `/assets/*`、`/audio/*` 10 分钟缓存 + 后台续期，`/js/*` 5 分钟；
> ② 加载失败指数退避重试 + `online` 重试 + 手动重试条；③ 预缩放 4096→2048→1024→原图降档，全部失败回退原图；
> ④ 主页进场加载门：图像与音频（含 BGM）全部就绪后才启用「进入舱段」，失败给重试，不静默放行。
> **不采纳**：引入 Service Worker / 第三方加载库（破坏 `file://` 与零依赖红线）；直接下调底图分辨率
> （会改变画面清晰度，属美术裁定）；把小游戏素材塞进进场门（用户裁定：不在这里加小游戏）。
> **判据**：断网中止底图请求后能自动恢复；模拟 4096 context 失败时降到 2048；全部降档失败时回退原图且
> `draw()` 零 pageerror；未就绪时 `#home-go` 禁用且双击身份卡不开局，就绪后显示「素材已就绪 · 可以进入」；
> `_t.assets()` 读数可见 `retries / failed / fallback`。

> **2026-11-14 登记（自动化审阅与修复闭环）**：上 9 条一律按 §14.4 第②条作为**方法论与技术指导**吸收，
> 未下载、未采用其代码或素材文件；`phalanxduel` 为 AGPL-3.0、`autoresearch` 未声明许可，两者**只读文档、不引任何代码**。
> 其中 mutation score 的阈值属项目自有契约（§14.3 自研豁免），不以公开来源为依据。

> **2026-11-13 采纳（DEV 全图卡顿）**：公开方案是「加载时把大图预缩放到 ≤ 纹理上限 + 重复文本/图元离屏预渲染 + 只画差异」；
> 本项目据此做三处：① `base-lit.png` 运行时缩到 4096 宽（源文件与 `assets()` 源尺寸不动）；
> ② DEV 身份/凶手标签预渲染成精灵、幽灵光晕预渲染、`measureText` 缓存；
> ③ DEV 卡片原地更新 + 墙钟 500ms、HUD 只在值变化时写。
> 未采纳「静态背景改 CSS div」：会绕过镜头裁剪/迷雾/亮度层，且 2.5D 底图与设施状态层必须同帧对齐；
> 未引入 `OffscreenCanvas`/第三方库：保持 `file://` 与零依赖红线。
> 实测（1920×1080 dpr2、4× CPU 降速、DEV + 8 幽灵）：6 轮中 4 次单帧 >120ms（最坏 1001ms）→ 0 次；
> 布局次数 440 → 23 / 6s，帧均值 13.7 → 11.0ms。

> **2026-11-12 用户裁定（口径收紧，取代上面的待裁定表述）**：
> ① 公开素材**文件的直接使用须经用户逐项批准** —— 包括 CC0 贴图 / HDRI / 模型；
> ② **方法论与技术指导可直接吸收**，无需批准 —— 官方文档结论、PBR 通道做法、结构设计参照、布光分层等；
> ③ 本节登记表里的 Poly Haven / ambientCG / Fab / SCP:SL 等条目，**当前状态一律为「方法论与设计参照」**，
>    未经逐项批准不得下载或直接采用其文件；
> ④ 本地生成仍走千问 + Blender（§11A），但生成前须按红线 12 登记公开设计参照。

### 14.5 历史反例（登记以杜绝复发）

| 事项 | 当时做法 | 违反点 |
|---|---|---|
| 室内灯光 | `map_builder.gd` 直接凭手感设 `ambient_light_energy=0.30`、`tonemap_exposure=1.15`、灯带 `emission_energy_multiplier=1.6`，无公开依据登记 | 未检索官方文档；结果与「Emission 不照亮周围」冲突，房间死黑、桌面过曝 |
| 帧率 / 分辨率 | 直接改分辨率 | 未按官方 `rendering/scaling/3d/scale` 路径，也未登记取舍依据 |
| 门框贴图 | `door_frame_albedo.jpg` 23 KB 近乎纯色，自造平涂材质 | 未先取 CC0 工业钢板材质 |
| 天花板 / 人物贴图 | 千问 prompt 无公开设计参照留痕 | 红线 12「生成前必须先取公开设计参照」未落地 |
| 发布资产打包 | `tools/publish-assets.cjs` 自行实现 tar 打包 / 注入 / 校验 | 未先比对 `actions/download-artifact`、`gh release download`、Actions cache 等现成方案 |

### 14.6 验收

- 提交信息 / `CHANGELOG.md` 必须含「公开依据：…」并指向登记表行；无依据改动按红线回退。
- `npm run agent:contract` 只锁 §一 红线，本节与 §14 不受其校验，靠评审时人工核对登记表。
- 本节为**流程规范**，不改变任何既有数值真源；涉及规则 / 数值仍以 2.5D `js/` 为准（红线 11、14）。

## 附录 B：资产层级登记表

> 2026-11-12 分类收缩：原 `docs/ASSET_LAYERS.md` 并入本附录，登记口径不变。
> 三态含义：入库（`.gitignore`）、发布（`tools/deploy-pages.cjs` 的 ENTRIES / SKIP）、磁盘留存（本表保留期）。
> 首次登记 2026-11-11；本表描述**现行状态**。3D 仓于同日通过 `baseline:sync` 同步 SKIP 修复，两仓发布白名单一致（见 §8A）。
> **2026-11-12 二次分类**：素材层拆为 `referenced/`（当前脚本 / 构建实际读取）与 `unreferenced/`（过期副本、参考图归档），另有 `release/` 放发布产物。
> 判定口径：`referenced` 只收被 `blender-ship.py` / 构建脚本按路径读取的文件；只被人类参考、或只被生成脚本写入的文件归 `unreferenced`。

| 目录 / 模式 | 层 | 入库 | 发布 | 保留期 | 再生成方式 | 备注 |
|---|---|---|---|---|---|---|
| `js/` | L0 | 是 | 是 | 永久 | 单一真源 | 游戏代码 0.63 MB |
| `audio/` | L0 | 是 | 是 | 永久 | — | 含 CREDITS 署名 |
| `assets/scene/v4/base-lit.png`、`hull-deck.png` | L0 | 是 | 是 | 永久 | `blender-ship.py` 烘焙 | 13.54 / 6.96 MB，P4 压缩目标 |
| `assets/scene/v4/tex/door-panel.png` | L0 | 是 | 是 | 永久 | — | `drawDoors` 运行时采样，唯一例外 |
| `assets/scene/v4/facility/*.png`（无后缀） | L0 | 是 | 是 | 永久 | `tools/fx-post.py` 合成 | 正式图 |
| `assets/scene/bg/`、`crew/`、`station/`、`minigame/`、`portfolio/` | L0 | 是 | 是 | 永久 | — | 运行时资源 |
| `%USERPROFILE%\Documents\returnlog_assets\referenced\qwen-lib\*.png` | L1 | 否 | 否 | 永久 | 千问出图 + `blender-ship.py` | 2026-11-12 由 2.5D `assets/qwen-lib/` 移入；脚本优先读素材层，保留仓内回退 |
| 3D 仓 `assets/qwen-lib/*.png` | — | — | — | — | — | 2026-11-12 移入素材层 `unreferenced/qwen-lib-baseline-mirror/`；仓内只留 README 与素材库清单，3D baseline 相应重建为 407 |
| `%USERPROFILE%\Documents\returnlog_assets\referenced\2.5d-preview-textures\qwen\` | L1 | 否 | 否 | 永久 | 由 `bake-qwen-room-skins.py` 生成 | 仅保留 Blender 烘焙实际读取的 `qwen/<rid>/floor.png` 与 `skin1.png`（10 舱）；其余同目录副本归 `unreferenced/` |
| `%USERPROFILE%\Documents\returnlog_assets\unreferenced\` | — | 否 | 否 | 按需 | — | 过期副本 / 参考图归档：qwen21、preview models / textures、preview audio 等；不参与构建 |
| `tools/_qwen_refs/` | L1 | 否 | 否 | 永久 | 色调对齐 bake | 62.11 MB |
| 2.5D `assets/scene/v4/tex/*`（除 `door-panel.png`） | — | — | — | — | — | 2026-11-12 移入素材层 `returnlog_assets/referenced/scene-v4-tex/`（ao-soft / floor-grate / wall-panel）；运行时只读 `door-panel.png` |
| `3d/assets/models/*.blend`、`3d/assets/export/*.glb` | L1 | 是 | 否 | 永久 | 建模导出 | Godot 资产 |
| 2.5D 仓 `3d/preview/assets/textures/` | — | — | — | — | — | 2026-11-12 已整份移入素材层 `returnlog_assets/unreferenced/textures/2.5d-preview-stale`；3D 仓同名目录仍是 Godot 运行时依赖（未引用项已移出，见下行说明） |
| 3D 仓 `3d/preview/assets/textures/` | L1 | 否 | 否 | 永久 | 由 `v4/tex` 复制 + 生成脚本 | Godot 本地依赖；2026-11-12 仅移出零引用贴图（6 张根图 + 旧 `panel/`）到 `returnlog_assets/unreferenced/textures/3d-unreferenced` |
| 2.5D 仓 `3d/preview/assets/models/` | — | — | — | — | — | 2026-11-12 已整份（1,672 文件 / 141 MB）移入素材层 `returnlog_assets/unreferenced/models/2.5d-preview-stale` |
| 2.5D 仓 `3d/preview/assets/{audio,crew,plates,import-probe}/` | — | — | — | — | — | 2026-11-12 移入素材层 `returnlog_assets/unreferenced/2.5d-preview-assets/`；`licenses/` 保留在仓内 |
| 3D 仓 `3d/preview/assets/models/` | L1 | 是 | 否 | 永久 | — | Godot 运行时依赖；836 个模型文件，无旧版命名残留 |
| `assets/scene/v4/facility/_raw/`、`_raw_fx/` | L2 | 否 | **否（P0 已排除）** | 14 天 | `blender-fx.py` → `fx-post.py` | 渲染中间帧 |
| `tests/screenshots/`、`3d/preview/screenshots/`、`3d/docs/audit/player-study-*` | L2 | 否 | 否 | 14 天 | 重跑截图脚本 | 2026-11-12 已整体移入素材层 `screenshots/{2.5d-tools,3d-preview,player-study-20261112}`；测试重跑会按需重建 |
| `%USERPROFILE%\Documents\returnlog_assets\unreferenced\qwen21\{2.5d,3d}`（cabin-refs / room-skins / surfaces / task-refs / crew-refs） | L2 | 否 | 否 | 按需 | `gen-art-refs.ps1` | 2026-11-12 两仓 `docs/qwen21/` 全部移入素材层；仓库内不再保留 |
| `tools/*-report.md`、`*-results.json`、`mc-results.json` | L2 | 否 | 否 | 14 天 | `npm run sim` / 对应审计脚本 | `.json.gz` 压缩基线属 L5，保留 |
| `_backup/YYYYMMDD_*` | L3 | 否 | 否 | 30 天 | 见 3D 仓 `3d/CHANGELOG.md` 恢复口径 | 主仓 265 MB |
| `tools/_bak/<主题>-YYYYMMDDHHMMSS/` | L3 | 否 | 否 | 30 天 | 对应工具重跑 | 主仓 186 MB |
| `*-c0/c1/c2.png` | **L0′ 运行时变体** | 是 | 否 | **永久（禁止清理）** | — | 3D 工程引用的颜色 / 状态变体；2026-11-11 误清后已还原 |
| `*.blend1` | L3 | 否 | 否 | 30 天 | Blender 自动备份 | 251 个 / 39 MB |
| `android/assets/www/` | L3 | 否 | 否 | 30 天 | `build-apk-assets.cjs` | 2026-11-12 已清（278 个 / 44.08 MB，重打包即再生） |
| `android/ReturnLog.apk` | L3 | **是（出库待裁定）** | 否 | 30 天 | `android/build.cmd` 重打包 | 43.48 MB 发版产物当前已入库；2026-11-12 建议 `.git` 瘦身时移出，未执行 |
| `tools/_crew_raw/` | L2 | 是 | 否 | 14 天 | `blender-crew.py` 重渲 | 2026-11-12 已清 300 个 / 10.54 MB |
| `tools/_hires-preview/` | L2 | 否 | 否 | 14 天 | hires 截图脚本重跑 | 2026-11-12 已清 13 个 / 1.23 MB |
| `tools/logs/` | L4 | 否 | 否 | 随时清 | 门禁 / 部署日志重跑 | 2026-11-12 已清 53 个 / 0.64 MB |
| `tools/_sfx/` | **L1** | 否 | 否 | **永久** | `master-sfx.py` 输入（CC0 原始包，许可留痕源头） | 2026-11-12 登记为保留；清理需用户单独裁定 |
| `audio/sfx-{death,submit,tick,vote}.ogg` | —（原 L0 成员） | 是 | 是 | — | 无（预录未接线，全仓零引用） | 2026-11-12 用户批准移除，见清理台账；`sfx-click.ogg` 同日接线保留 |
| `3d/preview/.godot/imported/*.ctex` | **L0′ 运行时依赖** | 否 | 否 | **禁止直接清** | 须先由 Godot 编辑器重新导入并验证 | 2026-11-11 误清事故，见规范 §8B；2026-11-12 两仓缓存已移入素材层 `caches/`，3D 项目内 `.godot` 改为目录联接（junction），运行时照常读取 |
| `docs/` 规范层 | L5 | 是 | 否 | 永久 | — | 原 R/P 目录已收口归档（2026-11-12） |
| `3d/docs/`（art / audit） | L5 | 是 | 否 | 永久 | — | 3D 专题归档；根只留核心与登记表 |
| 3D 根目录 `返航录3D_演示_68s.mp4` | L3 | 否 | 否 | 出仓保留 | `demo-video.cjs` 重录 | 2026-11-12 裁定出仓；当前仍被系统进程占用，待重启后移出 |
| `BASELINE.sha256.json`、`*.json.gz`、`.env`、`android/release.keystore` | L5 | 是 | 否 | **永久保留** | — | 凭据与基线，禁止清理 |

## 附录 B.1：新登记模板

```
| <目录或模式> | L0–L5 | 是/否 | 是/否 | 永久 / N 天 | <重生成脚本或「无」> | <来源 / 许可 / 恢复口径> |
```

登记时一并确认四处同步：两仓 `.gitignore`、两仓 `tools/deploy-pages.cjs`、`assets/MANIFEST.json`、`BASELINE.sha256.json`（见 §7）。

### 2026-11-19 · 六张图内任务板（tank-gauge / galley / rec-table / surgery / target-lane / shelf）

红线 12 / §14 四步留痕。**只取设计方法，不直接引用任何公开素材文件**；成品全部由本机
本机 Qwen-Image 2.1 Turbo GGUF（Qwen Research License 非商用）
经本地 stable-diffusion.cpp 命令行工具生成，8 步 / CFG 1.0 / euler / 768×768。

| 主题 | 来源 URL | 作者 / 机构 | 许可 | 检索日 | 采纳结论 |
|---|---|---|---|---|---|
| 飞船生活舱 / 医疗舱 / 货舱的空间分区 | http://thedaemon.com/deltav_design.html | The Delta-v Project（小说配套设计页） | 公开设计参考页（仅取布局方法，不取图） | 2026-11-19 | 采纳「厨房/储物/医疗相邻、铝合金内胆分隔」的分区法；对应 galley / surgery / shelf |
| 暗色科幻货舱的配色与材质层级 | https://www.summerengine.com/asset-store/alien-escape-cargo-bay-background-99992d54 | Tatu Kuru / Summer Engine | CC0 1.0（仅作设计参照，未下载未使用其图） | 2026-11-19 | 采纳「近黑钢蓝底 + 琥珀/青窄条灯 + 铆钉格栅」；与既有 facility 贴图冷调一致 |
| 任务面板的信息呈现 | https://among-us.fandom.com/wiki/Security_(location) | Among Us Wiki / Fandom | CC-BY-SA（仅读文字描述，未取图） | 2026-11-19 | 采纳「同房间多种可点设备、屏幕常亮、状态一眼可读」；对应 rec-table / target-lane |

**比对**：公开方案是「整间舱室插画」；本项目是**裁切到 768×768 的单设备面板**（热点要压在具体物件上），
因此只吸收分区 / 配色 / 信息层级三条方法论，不照搬整间构图。六张板坐标均须用
`tools/plate-overlay.cjs` 叠图核准，不得目测。

### 2026-11-19 · 两张图内任务板（jukebox / transformer）+ 手电筒贴图移除

红线 12 / §14 四步留痕，同上批口径：**只取设计方法，不引用公开素材文件**；成品由本机
Qwen-Image 2.1 Turbo GGUF（Qwen Research License 非商用）经本地 stable-diffusion.cpp 生成，
8 步 / CFG 1.0 / euler / 512×512 / seed 2026。动机：点唱机旧映射落在娱乐桌板（图不对题）、
变压器换芯旧映射先落在断线板后改扳手板（视觉不贴），各配专属板。

| 主题 | 来源 URL | 作者 / 机构 | 许可 | 检索日 | 采纳结论 |
|---|---|---|---|---|---|
| 点唱机面板的按键布局与霓虹语言 | https://clipart-library.com/jukebox.html | Clipart Library 合集 | 公开参考页（仅读描述，未取图） | 2026-11-19 | 采纳「拱形霓虹顶 + 一排发光选曲键 + 下部格栅」的经典构图；对应 jukebox |
| 点唱机交互反馈 | https://www.conorsouness.design/projects/blaston-jukebox | Conor Souness | 公开作品页（仅读交互描述） | 2026-11-19 | 采纳「按下键位点亮反馈」的交互口径；对应 tapSeq 音键 |
| 变压器柜体的工业构成 | https://www.fab.com/listings/f69086ba-0b90-4dc2-8341-8cf401a26a4c | NX Dynamics / Fab | 商业套件（仅作设计参照，未下载） | 2026-11-19 | 采纳「柜体分段 + 观察窗 + 铭牌/警示位置」的层级；对应 transformer |
| 变压器柜体三维构成 | https://www.3dmox.com/solidworks/ug-42692-1.html | 莫西网投稿 | 公开参考页（仅读结构描述） | 2026-11-19 | 采纳「冷轧钢板哑光喷塑 + 底部进线」的工业语义；对应 transformer |

**比对**：公开素材是整机/整柜；本项目是裁切到 512² 的单面板，热点必须压在四个音键 / 三枚
芯螺栓上。两板坐标已用 `tools/plate-overlay.cjs` 叠图核准（2026-11-19）。

**手电筒贴图移除**：同日用户裁定「手电筒动画去掉」。`assets/scene/flashlight.png` 与
`assets/minigame/flashlight.png`（Qwen 本地生成）已删除，`js/game.js` 的 `loadImg('flashlight')`
与 `drawWeapon` 手电绘制段已撤——该贴图从未入过本登记表（生成时未走 §14 流程，属流程违规，
一并在此补记）。

### 2026-11-20 · 电闸拉杆动画素材（breaker-lever）

红线 12 / §14 四步留痕，口径同上批：**只取设计方法，不引用任何公开素材文件**；成品由本机
千问本地模型（`tools/gen-breaker-lever.ps1`）出白底单物件图，再经 `tools/cutout-breaker-lever.py`
泛洪抠图 + breaker 同档冷调，落 `assets/scene/v4/facility/breaker-lever.png`（运行时正式图）。
用户 2026-11-20 明确「可以使用 AI 生成图，必须使用千问本地生图模型」。

| 主题 | 来源 URL | 作者 / 机构 | 许可 | 检索日 | 采纳结论 |
|---|---|---|---|---|---|
| 工业刀闸 / 隔离开关的外形构成 | https://en.wikipedia.org/wiki/Disconnector | Wikipedia  contributors | CC-BY-SA（仅读结构描述，未取图） | 2026-11-20 | 采纳「红球操作手柄 + 金属拉杆 + 底部圆形枢轴」的经典刀闸构成；枢轴在下便于做扳动动画 |
| 科幻配电盘开关的视觉语言 | https://among-us.fandom.com/wiki/Electrical | Among Us Wiki / Fandom | CC-BY-SA（仅读文字描述，未取图） | 2026-11-20 | 采纳「拉杆状态一眼可读（上=合/下=断）+ 红色危险色」；与本作断电语义一致 |

**比对**：公开方案是整机 / 整柜照片；本项目只需要一根**可旋转的拉杆手柄**（枢轴在下、
握把在上，白底便于抠图），故只吸收外形构成与状态语义两条方法论，不照搬整柜构图。
生成图为纯白底单物件，用 `tools/plate-overlay.cjs` 同法叠图确认枢轴落在图片底部中央
（约 0.5W / 0.86H），再决定 drawWork 里的支点偏移；未目测定坐标。

**三态声明**：入库=是（`assets/scene/v4/facility/*.png` 正式图目录，非 `_raw`）、发布=是
（运行时贴图，走 `deploy-config.cjs` 白名单）、磁盘留存=永久。原始白底图留本机 `output/`，不入库。

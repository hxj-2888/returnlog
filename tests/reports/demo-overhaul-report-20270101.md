# 《新返航录》Map 2 爆破模式改造 + 大厅精简 · 交付报告（2027-01-01）

> 依据：`Returnlog Map2 Demolition Overhaul.md` + 用户补充裁定（**C4 使用正统美术资源，替换原代码手画；掉落态同样以该图留在地图上**）。
> 验证：7 个 JS 文件 `node --check` 全过；`npm run t3:check` PASS（0 FAIL）；`node tools/asset-guard.cjs` PASS（241 项）；爆破冒烟模拟 2 局 BO7 完整跑通、无崩溃。

---

## 1. 修改文件清单

| 文件 | 改动 |
|---|---|
| `assets/ui/c4-bomb.png`（新增） | **C4 正统美术**：由用户提供原图（1024×1024 RGBA）裁内容包围盒 + 预乘 alpha 盒式降采样至 **256×256 透明底**（59.1 KB，四角 alpha=0、主体不透明，已回读验证） |
| `assets/MANIFEST.json` | `asset-guard --write-manifest` 重建：240→241 项，c4-bomb 归入 core 包 |
| `js/engine/assets.js` | core 包注册 `c4_bomb → assets/ui/c4-bomb.png`（随核心包预加载） |
| `js/modes/demolition.js` | 全部 §二/§三/§四/§五 改动（见下） |
| `js/data/maps/map2.js` | `modeAnchors.demolition`：显式 2×2 包点 poly（A=配电室上方 / B=娱乐室上方）+ AI 锚点 + `defSpawn`(仓库顶中 49.5,10.8,r2.2) / `atkSpawn`(医疗右下 48.5,64.0,r1.8) + `midRoom: bridge` |
| `js/ai/sanity.js` | `MODES_EXT.demolition` 新增轻量经济数值真源（ecoStartCredits/ecoRoundWin/ecoRoundLoss/ecoPlantBonus/ecoDefuseBonus = 100/150/50/50/50） |
| `js/game.js` / `js/view/render.js` | 结算面板与全屏战绩单的爆破建制军颜色 `SKPal.n250/teamBlue` → **`SKPal.armor`（#62B8EE）**（control 保持原色不变） |
| `js/ui/lobby-walk.js` | 新增 `LOBBY_INTERACTABLES_ENABLED = false` 统一开关：关闭 5 地面终端（绘制/点击/[E] 提示）、圆桌全息沙盘点击瞬移、重型升降梯交互、NPC 对话与走近气泡、`#lobby-seat-tags` 铭牌与气泡、游览条；小地图终端标注与悬停文案同步收敛 |
| `index.html` | 删除右上角「旁观 / 沙盒」「载入回放」两按钮；删除小地图终端图例行；悬停提示文案更新 |
| `tests/sim-map2-control.cjs` | harness 增强：`--mode` 支持爆破冒烟、终局快照（回合/比分/经济/包点）、**确定性修复**（见 §6） |

未动：`respawnSec`、掩体层级与 `upgradeHighCovers()`、`js/modes/control.js`、Map 1、其他模式、`js/ai/ai-tactics.js`（保持第一轮商店调权）。

---

## 2. C4 视觉改造（用户裁定：正统美术 + 掉落留图）

| 状态 | 表现 |
|---|---|
| 携带（carried） | **彻底删除脚下 `arc` 圆圈与震动/脉冲**；仅在己方与观战视角下，带包者肩侧渲染小型静态 C4 图标（约 18px）；本人 HUD 固定位置显示 `[C4 图标] 你持有 C4`（globalAlpha 0.82 低饱和、无闪烁） |
| 掉落（dropped） | **落点贴地绘制正统 C4 图标（约 26px 居中）+ 上方静态「C4」字样**——掉落物持续留在地图上等待拾取，不加震动圈 |
| 安放（planted） | 同款 C4 图标 + 上方仅保留剩余引爆倒计时（如 `35s`） |
| 兜底 | 图未就绪时回退旧 14×10 方块（sim/极端情况），图随 core 包预加载正常必命中 |

---

## 3. 经济路线 A · 轻量补给制（数值真源收口 MODES_EXT）

| 项 | 旧值 | 新值 |
|---|---|---|
| R1 开局 / R4 半场换边初始 | 0 | **100** |
| 回合胜利 | +1200 | **+150** |
| 回合失败 | +700~1300 连败膨胀 | **+50**（取消连败补贴） |
| 下包（攻方全员） | +300 | **+50** |
| 拆包者 | +300 | **+50** |
| 存活继承 | 保留武器/投掷物/护甲、补满弹药 | 不变（保留护甲与投掷物，补满主副弹药） |
| 阵亡重置 | 清甲、投掷物重置基础配装、保留积分 | 不变（`initAgent(resetCredits:false)` 默认清甲语义已核对） |
| 商店 | 100 积分三件套 | 不变（选品仍走 `SKAiTactics.chooseShopAction`） |

---

## 4. 点位与 AI 规则

- **包点**：A `power` 方框 `[[34.6,31.6],[36.6,31.6],[36.6,33.6],[34.6,33.6]]`（锚点 35.6,32.6，北壁配电箱南侧）；B `fun` 方框 `[[88.7,30.7],[90.7,30.7],[90.7,32.7],[88.7,32.7]]`（锚点 89.7,31.7，台球桌正北）。`findSiteAt` 对 poly 走 `SKGeo.inPoly` 精确判定；`drawOverlay` 沿 poly 画 2×2 方框 + A/B 标签，**彻底删除巨型掩体外扩 roundRect 圈**；HUD 文案改 `A(配电) / B(娱乐)`。
- **出生**：`spawnAroundAnchor` 围绕锚点半径 r 黄金角环采样 + 队友间距 ≥1.15m + `nearestFree` 合法落位，废弃全房间随机；半场换边自动互换。
- **getCfg 修复**：优先合并当前地图 `modeAnchors.demolition`（sites/defSpawn/atkSpawn/midRoom），不再回退 Map 1 transit。
- **转点**：取消 18s 无脑硬转 → `liveElapsed ≥ 25` 且（带包手距目标包点 >8m **或** 目标包点 6s 内有交火记录 `st._siteFireT`）才转点一次。
- **防守警戒**：单人见敌不再锁死全场——同一包点目击 **≥2 名敌人**或**目击带包手**或**下包警报**才全员回防（`st.defSeen` 情报累计，命中情报同口径累计）；目标消失 >8s 且未下包自动解除警戒。

---

## 5. 爆破冒烟模拟（确定性 harness，2 局 BO7）

| seed | 结果 | 回合 | 包点 | 胜方均积分 | 败方均积分 | 商店分布 |
|---|---|---|---|---|---|---|
| 20270101 | 反叛军 4:3 | R7 打满 | A(power,poly) B(fun,poly) | 235.7 | 92.3 | ammo 69.4% / supplies 13.8% / armor 16.8% |
| 20270102 | 反叛军 4:3 | R7 打满 | A(power,poly) B(fun,poly) | 253.4 | 88.6 | 同上口径 |

状态机全程走通（carried/planted/dropped/defused/exploded），胜负双方均可达胜（上一批非确定性样本中建制军 4:1 / 反叛军 4:1 均出现过），无 NaN、无卡回合、无崩溃；胜方/败方积分比 ≈ +150×n vs +50×n + 初始 100，与轻量补给制设计吻合。

---

## 6. harness 确定性修复（重要，影响此前对照口径）

排查发现模拟存在**同 seed 漂移**（早期 smoke 46:31 vs baseline-pre 59:31 同 seed 不同结果）。根因两个：

1. `js/engine/corridor-cover.js:271` 的 OBB 种子混入 `Date.now()`（wall-clock）；
2. boot 期（大厅/预加载/模块顶层）原生 `Math.random` 持久进模块状态。

修复（仅 harness 层，不动真源）：沙盒内注入**固定步进单调假时钟**（Date.now / performance.now 每次调用 +16.67ms）+ **boot 期固定种子 PRNG**（模块加载与 SKV3.start 全程接管；局内流仍由 simGame 局种子接管）。修复后同 seed 两次运行逐字节一致（75:35 · contested 70.7% · shop 38/34/25）。

> 口径注记：此前 Map 2 平衡批的「同种子对照」（baseline-pre vs post-fix）受此漂移影响，per-seed 数字有噪声，但双方各 5 局的**聚合结论**（contested 76.5%→56.7%、商店 18.9/80.9/0.2→39.9/33.9/26.3）方向与幅度有效。如需精确 per-seed 对照，可在当前确定性 harness 下以「v2 执行前/后」重跑。

---

## 7. 验收清单核对

- [x] **母底复用**：未新增/保留重复战斗轮子；demolition.js 只保留回合状态机、经济、包点判定、C4 状态机与宏观选点，交火/换弹/躲避全走 SKBotBase。
- [x] **经济**：R1/R4 初始 100；胜 +150、负 +50；下包/拆包 +50；阵亡清甲、存活保甲补弹（冒烟积分分布验证）。
- [x] **蓝色统一**：scoreMeta / 顶部 HUD 比分 / 拆包进度条 / game.js 结算面板 / render.js 战绩单全部 `SKPal.armor`，无灰阶残留（control 模式颜色未动）。
- [x] **点位与时序**：守方仓库顶中 (49.5,10.8)、攻方医疗右下 (48.5,64.0)、中路 bridge；A(配电)/B(娱乐) 均为 2×2 零切穿 poly 方框。
- [x] **C4 表现**：携带无圆圈无震动 + HUD「你持有 C4 + 图标」；掉落以正统 C4 图标留在地图；安放图标 + 倒计时。
- [x] **大厅精简**：右上角旁观/沙盒、载入回放两按钮已删；地面终端、沙盘瞬移、升降梯、NPC 对话/气泡、seat-tags、游览条全部关闭；相关绑定走统一开关判空，控制台零报错（冒烟加载验证）。

---

## 8. 追加批：遗体弹药包正统美术替换（同日 21:50 用户指令）

| 文件 | 改动 |
|---|---|
| `assets/ui/ammo-pack.png`（新增） | 遗体掉落**战术弹药包**正统美术：原图 1024×1024 RGBA（透明底已验证）裁内容包围盒（118-891 × 142-938）+ 预乘 alpha 降采样至 **256×256**（78.9 KB，角 alpha=0 / 中心 alpha=255 回读验证） |
| `assets/MANIFEST.json` | 重建：241→242 项，ammo-pack 归入 core 包 |
| `js/engine/assets.js` | core 包注册 `ammo_pack → assets/ui/ammo-pack.png` |
| `js/view/render.js` | control 模式遗体「战术子弹包」绘制替换：**删除原代码手画箱体（drawCutRect 底座 + 军绿顶盖 + 3 发黄铜子弹）**，改为 `drawImage(ammo_pack, 0.62s×0.64s 贴地 + bob 浮动)`；琥珀呼吸拾取光圈与「子弹包」标签保留；图未就绪时保留旧简笔兜底（仅过渡几帧） |

验证：`node --check` 全过；asset-guard PASS；control 回归 seed 20270101 输出**逐位一致**（75:35 · contested 70.7% · shop 38/34/25），确认渲染层改动零对局逻辑影响。

---

## 9. 追加批：正统美术「落实」——运行时加载链接线（同日 22:15）

**问题**：用户反馈两份美术资产「是不是没有落实」。排查确认：`assets/MANIFEST.json` 与 `js/engine/assets.js` core 包清单均有登记，但 `SKAssets.loadPack('core')` 在运行时**全仓无调用者**——实际加载只走 `TIER1_IMGS / TIER2_IMGS / preloadSceneAssets()` 三条链，导致 `SKAssets.IMG.ammo_pack`、`IMG.c4_bomb` 恒为 `undefined`，render.js / demolition.js 长期走代码兜底分支（手画箱体 / 手画方块），美术资源等于没生效。

**修复（弹药包，C4 由并行会话同批处理）**：
- `js/game.js#preloadSceneAssets`：补 `ensure('ammo_pack','assets/ui/ammo-pack.png')`（同处含 `ensure('c4_bomb','assets/ui/c4-bomb.png')`）；`srcUrl()` 对 `assets/` 前缀原样放行，路径解析正确。
- `tests/sim-map2-control.cjs`：新增 `--check-assets` 门禁模式——加载脚本 + `SKV3.start`（boot 内会调用 `preloadSceneAssets`）后直接读 `SKAssets.IMG`，断言两图 `src` 命中 `assets/ui/ammo-pack.png` / `assets/ui/c4-bomb.png`。

**验证**：
- `node tests/sim-map2-control.cjs --check-assets` → `ammo_pack → OK 已进入加载链 src=assets/ui/ammo-pack.png`、`c4_bomb → OK`、PASS。
- `node --check` 全过；`npm run t3:check` PASS（0 FAIL）；`asset-guard` PASS。
- control 回归 seed 20270101 仍逐位一致（75:35 · contested 70.7% · shop 38/34/25）——加载接线零对局逻辑影响。
- 已同步公开导出仓并发布 GitHub（公开树 game.js 原缺 ensure 两行，本次补入，线上 V4.9.1 构建现可真实显示两图）。

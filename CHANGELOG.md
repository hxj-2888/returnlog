# 修改记录（CHANGELOG）

> 版本口径：**返航录V4.9.5**（唯一真源：`js/config/version.js`）。本文件仅保留 **V3.0 及之后**记录；V3.0 之前历史条目已原文归档至 [docs/archive/CHANGELOG-v1-v2.md](docs/archive/CHANGELOG-v1-v2.md)（更早分卷见 `docs/changelog-history-2026-10.md` / `docs/changelog-history-2026-11.md`）。
> 每批固定三段：**本批改动 → 读数变化 → 下一批立项依据**；仅记录实跑读数，不作数值真源。

## [返航录V4.9.5 · 移除：绊雷与凝墙废案整体下线（删除 SKGadgets 引擎，通用减速抽离为 SKSlowCC）] — 2027-01-02

- **依据**：用户裁定 —— 绊雷（`tripmine`）与凝墙（`wall`）作为废案从代码中整体移除。
- **本批改动**：
  1. **删除引擎（`js/engine/tactical-gadgets.js` 整文件移除）**：`SKGadgets` 的凝墙部署/成型挤出/时长/挡弹、绊雷激活/感应/多人伤害/减速/拆除、子弹与手雷联动、绘制全部下线；原文件中的通用减速能力抽离为 **`js/engine/slow-cc.js#SKSlowCC`**（`applySlow / getSlowFactor / tickAgentEffects`，字段 `_slowT / _slowRatio`，上限 95%），`index.html` 同一脚本位替换为 `slow-cc.js`（`?v=20270102z5`）。
  2. **真源清理（`js/ai/sanity.js`）**：`ITEM_SLOTS.lethalsOrder` → `['grenade','molotov']`、`tacticalsOrder` → `['smoke']`，删除 `lethals.tripmine`、`tacticals.wall`、`GADGETS` 兼容别名及其导出、`THROWABLES.grenade.wallDmgMul`；注释同步「绊雷 / 凝墙废案已移除」。
  3. **背包与商店（`js/engine/loadout.js`、`js/engine/weapon-economy.js`）**：删除 `isPendingItem` 及其在 `normalize / setBagField / rollAiLoadout / initBagThrowables / buySupplies / buyThrowable` 的全部分支与导出；`VALID_THROWS / THROW_NAMES` 仅保留 `grenade / molotov / smoke`；`_throwBag` 不再含 `tripmine / wall` 字段；旧存档里的 `tripmine / wall` 由 `normalize` 自动回落为 `grenade / smoke`；`tickAgent` 改调 `SKSlowCC.tickAgentEffects`。
  4. **主循环（`js/game.js`）**：删除 `SKGadgets.tick(G,dt)` 与 `tickBullets` 内的 `SKGadgets.bulletHit` 求交分支；`moveSpeed` 减速因子与生化人类英雄步枪命中减速改走 `SKSlowCC.getSlowFactor / applySlow`。
  5. **演习仓与背包 UI（`js/ui/armory.js`、`js/view/backpack-overlay.js`）**：删除 `tripmine / wall` 的 `ITEM_TIPS / GADGET_SHORT / gadgetStats` 条目、`pendingOf` 判定与「局内暂未开放 · 引擎已就绪」「待接入」状态 / 提示；手雷提示第二条改为「落地引信 0.50s；可越过矮掩体（中高抛），撞墙 / 关门会回退到最近合法落点」；`mechanism` 文案与背包 SVG 图标去除两项。
  6. **美术表与播报（`js/data/weapon-art.js`、`js/view/render.js`）**：`SLOTS` 删除 `wall / tripmine` 站位与 `drawShape` 形状，`ORDER` 收口为 10 项；击杀播报武器名称表去除两项；`js/ai/ai-tactics.js` 注释同步。
  7. **测试（`tests/weapon-systems-check.cjs`、`tests/sim-map2-control.cjs`）**：第 4 节由 `SKGadgets` 改为 `SKSlowCC` 断言（施加 / 衰减 / 到期恢复 / 叠加取强 / 95% 上限），新增「绊雷 / 凝墙废案已移除」「不可装配 / 购买」断言，道具槽位与站位断言同步（72 PASS）；模拟脚本清单 `tactical-gadgets.js` → `slow-cc.js`。
  8. **文档**：`README.md`、`AGENTS.md`、`docs/WEAPON-SYSTEMS-V44.md`（范围 / 真源表 / 模块表 / API 段 / 待接入清单 / 自检命令）、`docs/WEAPON-ART-SLOTS.md`（移除两行站位）、`docs/file-budgets-js.json`（删 `tactical-gadgets.js` 条目，新增 `slow-cc.js`）。
  9. **资源串**：`sanity / ai-tactics / weapon-art / loadout / weapon-economy / slow-cc / game / armory / backpack-overlay / render` → `20270102z5`。
- **读数变化**（2027-01-02）：全量 `node --check` 100 文件 0 失败；`python3 scripts/ui-lint.py` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；`node tests/weapon-systems-check.cjs` **72 PASS / 0 FAIL**；`node tools/asset-guard.cjs` PASS（MANIFEST 276 项双向 0 差异，发布包 393 文件 / 49.86 MB）；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；`node tests/sim-map2-control.cjs --seeds 20270101` 与移除前逐位一致（建制军 150 : 94.1 · contested 41.6% · 商店 40/28/36），零异常；无头演习仓探针：伤害道具候选 `[grenade, molotov]`、战术道具候选 `[smoke]`，页面全文不含「凝墙 / 绊雷 / 局内暂未开放」，全程零 pageerror。
- **下一批立项依据**：① 公开仓 `package.json` 的 `sim:control` / `check:weapons` 等仍以 dev 仓为准，公开仓脚本由 `_public-release/sync-returnlog-pkg.cjs` 精简；② 发布包 49.86 MB 仍贴近 50 MB 上限，新增运行时美术前先压缩大图；③ 若后续要做新的战术道具，需按新真源重新立项（本次不保留任何废案钩子）。

## [返航录V4.9.5 · 美术：飞刀刀身正统美术接入 + 飞行自转（参照演示视频）] — 2027-01-02

- **依据**：用户提供飞刀美术截图与飞行演示视频，裁定「飞刀飞出时参照视频，刀身保持旋转」。
- **本批改动**：
  1. **新增资产 `assets/ui/knife-throw.png`**（320×56 透明底 PNG，34 KB）：由截图原图（1264×2736）裁出刀身区域，按列上下边界线性插值预测背景色 + 强梯度像素作 BFS 障碍去背 + 边界按色差羽化，保留完整刀柄尾环与刀尖；登记 `SKAssets` core 包 `knife_throw`（`js/engine/assets.js`）并在 `js/game.js#preloadSceneAssets` 补 `ensure('knife_throw', 'assets/ui/knife-throw.png')` 进入运行时加载链；`assets/MANIFEST.json` 重建（276 项）。
  2. **自转真源（`js/ai/sanity.js`）**：`BRAWL` 新增 `knifeSpinRadPerSec: 22`（弧度/秒，约 3.5 圈/秒，纯表现层，不改弹道/命中/伤害）。
  3. **自转推进（`js/modes/brawl-bio.js#brawlTick`）**：飞刀逐帧 `tk.spin = (tk.spin + dt × knifeSpinRadPerSec) % 2π`（人鬼大战与生化共用）；`js/game.js` 掷刀创建时给随机初始相位 `spin`，避免同帧多刀同相。
  4. **渲染重写（`js/view/render.js`）**：`G.thrownKnives` 改为贴图绘制——刀身绕刀心按 `tk.spin` 持续旋转（长度 0.82×格宽，外圈叠一层 1.06× 低透明放大副本作刀光）；外围三片银白 / 暗钢刀气月牙随自转盘旋（参照视频的旋转刀气环，其中一片反向 0.82 倍速）；保留原红白虚线弹道尾迹保证敌方飞刀可读性；贴图未就绪的冷启动数帧仍走旧矢量飞刀兜底。
  5. **资源串**：`assets.js / sanity.js / render.js / brawl-bio.js / game.js` → `20270102z4`。
- **读数变化**（2027-01-02）：全量 `node --check` 100 文件 0 失败；`python3 scripts/ui-lint.py` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；`node tests/weapon-systems-check.cjs` 86 PASS / 0 FAIL；`node tools/asset-guard.cjs` PASS（MANIFEST 276 项双向 0 差异，发布包 393 文件 / 49.89 MB）；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；无头实拍人鬼模式注入飞刀：`knife_throw` 320×56 就绪，连续 4 帧 `spin` 0 → 1.83 → 3.98 → 6.13 rad，画面中刀身逐帧旋转、刀气月牙随刀盘旋、尾迹正常，全程零 pageerror。
- **下一批立项依据**：① 发布包 49.89 MB 已贴近 50 MB 上限，后续新增运行时美术前需先压缩大图（`map2-lit.webp` 2.83 MB、`base-lit.webp` 1.49 MB 等）；② 飞刀命中/擦墙火花仍走通用 `emitWallImpact` 粒子，如需贴近视频里的金属火花可再单独做撞击特效；③ 刀身自转速度可在 `SKSanity.BRAWL.knifeSpinRadPerSec` 单点调节。

## [返航录V4.9.5 · 修复：AI 反透视视线守卫（FIX-01~04）+ 左轮/AI 适配 + 生化音效尾项 + 脚本清理（FIX-05~08）] — 2027-01-02

- **依据**：V4.9.5 复验遗留清单（8 项）：4 项 P1「高/终极档 AI 隔掩体/隔墙读取敌方内部数值（零透视违规）」、2 项 AI 适配与音效尾项、1 项选枪注释与权重不一致、1 项 package.json 失效脚本。
- **本批改动**：
  1. **FIX-01~04 统一反透视守卫（`js/ai/bot-base.js`）**：新增只读守卫 `canReadEnemyState(ctx, a, b)` 并导出（`SKBotBase.canReadEnemyState`）——同时满足「`observerVisionAt` 视野内（无该函数时退 `losNow`）+ 无烟雾阻断（`ctx.smokeBlocks` / `SKCognition.smokeBlocksAt`）+ 无实体掩体遮挡（`coverBlocksSeg`）」才返回 `true`，否则调用方按「未知（满血、未换弹）」处理。
     - **FIX-02 目标评分**：`findNearestEnemy` 把 `coverBlocksSeg` 提为布尔量 `occluded`；被掩体遮挡时跳过 `_readHpPair` / `_armorHp` 斩杀加分与 `_rifleReloadT` 换弹空窗加分（仅保留距离、集火板、锁定粘性等合法信息）。
     - **FIX-03 `finishPistol`**：残血切副武器判定增加 `canReadEnemyState(ctx, a, tgt)` 前置，隔掩体不再切枪补刀。
     - **FIX-04 `ultKiteBack`**：终极残血拉扯只读自身血量；敌方可见时才比较血量差，不可见时自身 `<40%` 即保守拉扯。
     - **FIX-01 `js/ai/bot-cover.js#stepCoverCombat`**：`backCov || shotBlocked` 分支新增 `canReadCov = !shotBlocked && canReadEnemyState(ctx, a, threat)`；隔掩体时 `tHpCur/tReloading` 按未知处理、`enemyVuln` 强制 `false`，不再因隔墙读到敌方换弹/残血而提前探头。
  2. **FIX-05 左轮/AI 适配（`js/ai/bot-base.js`）**：`_weaponRangeBand` 与 `updateAiAds` 两处 `(slot === 2) ? 'pistol'` 改为读 `a._secondaryId || 'pistol'`，`widU === 'revolver'` 分支可达；左轮交战距离带按新定位 `0–8m 高伤重击` 设为 `2.4~6.8m`（沙鹰保持 `3.2~6.5m`）。
  3. **FIX-06 生化/人鬼音效尾项**：
     - `js/modes/brawl-bio.js#tickBioThrowables`：手雷 `flight → fuse` 落地瞬间补 `SND.nadeBounce(SND.volAt(gr.tx, gr.ty, 0.9, 16))`（对齐热点 `control.js`，燃烧弹/烟雾弹落地音仍在引信结束生成火池/烟云时播，不重复）。
     - `js/modes/brawl-bio.js#brawlTick`：玩家本人拾取补给箱播 `SND.ammo()`（无尽模式回血时叠 `SND.med()`）、拾取掉落子弹包播 `SND.ammo()`，均受 `!G.simMode` 保护。
     - `js/engine/audio.js`：新增 `whoosh(vol)`（有采样走 `play('whoosh')`，否则合成 70ms 高通噪声 + 100ms 低通尾音），`game.js` 全模式擦弹 `SND.whoosh(0.18)` 死调用转为真实音效。
  4. **FIX-07 选枪注释对齐（`js/ai/ai-tactics.js`）**：爆破模式终极选枪注释改为与权重一致——「主力突击步枪（零移速惩罚）+ 轻机枪（守点架枪持续压制），压低冲锋枪/双管霰弹（中远距离衰减明显）与连狙（射速节奏偏慢）」，不改权重、零行为变化。
  5. **FIX-08 脚本清理（`package.json` / `README.md` / `AGENTS.md`）**：`ui:lint` 改为 `python3 scripts/ui-lint.py`（开发仓另留 `ui:lint:js` → `node scripts/ui-lint-all.cjs`）；新增 `check:zones`、`sim:control` 两个指向已入库脚本的条目；README「快速开始与门禁」与 AGENTS.md 门禁条目改为公开仓真实可用的 `npm run ui:lint / test:ui / check:zones / sim`（开发仓完整 `e2e-full` / `asset-guard` 以 `node` 直调）；公开导出仓 `package.json` 由本地 `_public-release/sync-returnlog-pkg.cjs` 只保留 `sim / sim:control / test:ui / check:zones / ui:lint` 五项，GitHub 上不再出现指向 `tools/*` 与未入库测试的失效脚本。
  6. **资源串**：`audio.js / ai-tactics.js / bot-cover.js / bot-base.js / brawl-bio.js` → `20270102z3`。
- **读数变化**（2027-01-02）：全量 `node --check` 100 文件 0 失败；`python3 scripts/ui-lint.py` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；`node tests/weapon-systems-check.cjs` 86 PASS / 0 FAIL；`node tools/asset-guard.cjs` PASS；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0；`node tests/sim-map2-control.cjs --seeds 20270101` 正常完赛（建制军 150 : 94.1，零异常）；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；无头真局冒烟：终极档 control / demolition / escort / brawl 与高档 control 各 8s，AI 全员有位移、零 pageerror；音效探针：`SND.whoosh(0.18)` 写入 `whoosh` 日志、人鬼补给箱/子弹包拾取各触发 `ammo`、生化手雷落地触发 `nadeBounce:0.79` → `explosion:0.91`；反透视静态扫描 `js/ai/` 下敌方 `_extHp/_brawlHp/_armorHp/_rifleReloadT` 读取点全部位于 `canReadEnemyState` / `occluded` / `canReadCov` 守卫之后。
- **下一批立项依据**：① 终极档 AI 收紧反透视后「残血斩杀/换弹窗口」触发频次下降，可用 `tests/sim-map2-control.cjs` 多 seed 对比胜率后再决定是否回调权重；② `tests/ui-e2e-audit.cjs` 的 `#home-go` 首页动画竞态仍为存量测试问题（`tests/smoke-modes.cjs` 阶段 3 超时）；③ 公开仓 `tests/ui-e2e-audit.cjs` 内部会调用 `npm run plate:check`，公开仓未收录 `tests/plate/validate.cjs`，如需公开端可跑全套审计再决定是否随仓发布 plate 校验器。

## [返航录V4.9.5 · 修复：人鬼/生化世界道具美术补齐（子弹包与物资箱改用现有美术，替换代码手画）] — 2027-01-02

- **依据**：用户反馈「部分美术资产没有更新到位，人鬼大战里的子弹包还是代码画的，把用代码绘制的美术都换成现有美术」。
- **排查结论**：逐项核对世界层绘制代码与受控资产清单，仍走 Canvas 手画的道具只有人鬼 / 生化（`brawlMode`）的两类地面物：① 击杀内鬼掉落的子弹包（`G.brawlAmmoPacks`，代码画弹匣盒 + 脉冲圆圈）；② 全场刷新的物资补给箱（`G.brawlSupplies`，代码画方框 + 加号）。其余道具均已走贴图：热点遗体弹药包（`ammo_pack`）、爆破 C4 掉落/安放/携带（`c4_bomb`）、投掷物与火池烟云（`grenade/molotov/smoke` 贴图与序列帧）、社会推理补给站（`fx_supply_ammo/fx_supply_med`）、护甲/弹药/医疗动作徽章（贴图或 `drawIcon` 图标）。
- **本批改动（`js/view/render.js`）**：
  1. **子弹包**：`G.brawlAmmoPacks` 改用现有正统美术 `assets/ui/ammo-pack.png`（`IMG['ammo_pack']`，与热点遗体弹药包同源、同尺寸 0.62s×0.64s、同上下浮动），保留地面琥珀呼吸光圈与「子弹包」标签（原为「子弹」）；贴图未就绪的冷启动数帧仍走旧简笔兜底。
  2. **物资箱**：`G.brawlSupplies` 改用现有补给箱美术 `assets/scene/v4/facility/supply-ammo.webp`（`IMG['fx_supply_ammo']`，与社会推理补给站同源，按 1.04×格宽居中、带轻微上下浮动），保留状态层：普通物资绿色呼吸环 / 高阶物资（`evo≥2`）金色呼吸环与「物资 / 物资+2」标签；贴图未就绪时仍走旧简笔兜底。
  3. **资源串**：`js/view/render.js` → `20270102z2`（`index.html` 同步）。
- **读数变化**（2027-01-02）：`node --check js/view/render.js` 通过；`node scripts/ui-lint-all.cjs` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；无头实拍人鬼模式（`G.dev=true` 注入 2 个物资箱 + 2 个子弹包）：`ammo_pack` 256×256 就绪、`fx_supply_ammo` 1024×1024 就绪，画面中两类道具均为贴图渲染、标签与光圈正常，全程零 pageerror；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**。
- **下一批立项依据**：① 生化模式共用同一渲染分支，本次一并生效；② 飞刀（`G.thrownKnives`）为高速飞行投射物（带拖尾），仓库暂无对应飞行贴图，仍为矢量绘制；③ 未开放的探险 DLC（`SKPickups` 拾取物引擎）仍为矢量徽章，待该模式重新开放时再统一接美术。

## [返航录V4.9.5 · 发布：AI 第四档「终极」战术协同 + 沙鹰 8 发弹匣/左轮近距重击 + 连狙 4 向美术接入 + 版本号升至 V4.9.5] — 2027-01-02

- **依据**：用户裁定 —— ① 新增敌我 AI 第四档难度「终极」（与高档基础数值 100% 一致，零改数值/零透视，纯靠战术协同算法压制）；② 版本号统一升至 `返航录V4.9.5` 并同步公开仓发布 GitHub。
- **本批改动**：
  1. **AI 第四档「终极」（`js/ai/sanity.js`）**：`AI_DIFFICULTY` 新增 `ultimate`（`tacticalBrain:true, ultimateBrain:true`，反应/散布/滞后为 0，`fireIntervalMul=1.0`、血量/伤害/移速/弹匣/换弹全部沿用母底不改）；`high` 补 `tacticalBrain:true`；`medium` 反应 0.10~0.16→0.08~0.13、瞄准滞后 0.05→0.038、散布 0.12→0.095、背身 0.22~0.28→0.18~0.24，警报反应/误差同步微调。`js/main.js` `normAiDiff/aiDiffLabel` 与旧存档迁移接入 `ultimate`（保留高/终极档位，不回落低档）；`index.html` 敌我 AI 难度选择改为 4 档（`seg-bar-4`）并更新说明文案；`css/screens/templates.css` 三列→四列。
  2. **终极战术脑（`js/ai/bot-base.js` 导出 `isTacticalHigh / isTacticalUltimate`）**：`findNearestEnemy` 高档/终极启用目标评分（无敌保护规避、掩体死角规避、残血斩杀、换弹空窗、护送博士/爆破持包人/安装拆除者权重）；终极新增多目标局部集火板 `_aiUltFocus`（0.9s 同队锁定同步集火 + 锁定粘性）与 `_aiFocusTarget`；`tickWeaponEconAI` 高档/终极按射程带与残血管理主副枪切换、换弹窗口；`combatFootwork` 无掩体横移（武器射程带、急停反预判、2v1 切枪线、残血拉扯）；`manageWeaponState` 高档/终极残血先保命。
  3. **终极选枪与经济（`js/ai/ai-tactics.js`）**：同武器池同价位下按模式加权选枪（热点 冲锋枪+步枪 / 爆破 步枪+轻机枪 / 护送 步枪+轻机枪+连狙 / 其余 步枪+冲锋枪），经济策略改为「保弹 → 叠满 2 层护甲板 → 补伤害/战术道具 → 补余弹」。
  4. **模式级终极协同**：`js/modes/control.js` 终极转点窗口动态化（可凑满 150 分不提前转点、敌方控死当前点提前 17s 转点）、跳过首轮错峰点外罚站、稳控时仅留 1~2 名锚点其余前压截杀、稳控血量充裕不乱封烟；`js/modes/escort.js` 终极护卫集火对博士威胁最大的可见伏击者、留守护卫前置到博士与威胁方位之间 2.4m 卡线；`js/modes/demolition.js` 终极攻防半径 14.5m、C4 安放后对拆包点投掷封锁、`_covPhase` 不强制蹲守；`js/ai/bot-cover.js` 高档/终极利用敌方换弹/残血窗口 peek、低血提前缩回、终极无掩体委托 `combatFootwork`；`js/ai/bot-alert.js` 高档/终极受袭带误差转头扫掠。
  5. **数值平衡（`js/ai/sanity.js` + `js/engine/weapon-economy.js` + `js/view/hud.js` + `js/view/backpack-overlay.js`）**：沙鹰（`pistol`）弹匣 4→8、开局备弹 4→8、弹药包 +4→+8（`WEAPON_ECON.pistol` 与 `secondaries.pistol` 双处同源，HUD 副武器弹药上限改读 `getSecondarySpec().magMax`，不再写死 `/4`）；左轮（`revolver`）定位改为「0–8m 高伤重击」，一段射程 12→8m、初始/最大散布 0.006/0.072→0.022/0.140、蔓延 0.030→0.052、移动散布 0.012→0.032。
  6. **连狙 4 向美术接入（`assets/fx/crew-{dmr,pistol,shotgun,lmg,smg}-0*.webp` 30 张重制 + `assets/MANIFEST.json`）**：新增 `crew-dmr-01..06`，其余四武器 4 向图重出；`js/engine/assets.js` `CREW_WEAPON_PREFIXES` 增 `dmr`；`js/view/render.js` `MUZZLE_BY_WEAPON.dmr`、`CREW_WEAPON_4DIR.dmr` 接入，角色 `poseKey` 加入武器 id 避免换枪后复用旧姿态缓存。
  7. **输入与 UI 修复**：`js/view/hud.js` 槽位点击 `mousedown` 阻止冒泡、空格槽位补 `keyup`；`js/ui/mobile.js` 开火键区分 `shoot(true/false)`（点按/连发），背包覆层打开时隐藏移动端 HUD；`js/view/backpack-overlay.js` 打开即清空开火/开镜/蓄力态；`js/game.js` 窗口失焦与页面隐藏统一重置输入态、右键菜单拦截扩至所有枪战模式。
  8. **版本号**：`js/config/version.js`、`package.json`、`index.html`（标题/描述/`data-version`/反馈诊断版本/`version.js?v=20270102z1`）、`README.md` 统一升至 `返航录V4.9.5` / `4.9.5`。
- **读数变化**（2027-01-02）：全量 `node --check` 100 文件 0 失败；`node scripts/ui-lint-all.cjs` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；`node tests/weapon-systems-check.cjs` 86 PASS / 0 FAIL（新增「沙鹰 8 发弹匣」断言）；`node tools/asset-guard.cjs` PASS（MANIFEST 275 项双向 0 缺失/0 变更/0 未登记，发布包 392 文件 / 49.85 MB）；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0（C8 版本真源三处一致：返航录V4.9.5）；`tests/reports/ui-audit-latest.md` 95 通过 / 0 失败；`tests/reports/e2e-full-latest.md` 阶段 3 `smoke:modes` 因 `#home-go` 首页动画竞态点击超时（存量测试问题，非本批功能回归）。
- **下一批立项依据**：① `tests/smoke-modes.cjs` 的 `#home-go` 点击存在首页动画竞态（本轮 E2E 阶段 3 超时），需在测试侧等待首页稳定后再点击；② 终极档平衡可继续用 `tests/monte-carlo.cjs` 对比高/终极两档胜率后再微调权重。

## [返航录V4.9.1 · 修复：Bug Audit 剩余 P2 全量收口（BUG-13/14/15/16/17/18/19/21/22）] — 2027-01-02

- **依据**：用户确认继续修复 Bug Audit 剩余 P2；本批不触碰任何美术二进制资源（`assets/` 仅 `assets/MANIFEST.json` 由并行美术任务维护，未改动），与并行中的美术资源改动并存（`js/engine/assets.js` 的 dmr 枪械美术前缀改动原样保留）。
- **本批改动**：
  1. **BUG-13 `js/game.js`**：1-5 数字键切槽先执行扩展模式 `onSlotKey` 权限判定，返回允许后才播放点击音；护送 VIP 返回 `false` 时不再被提前改写武器状态。未实现 `onSlotKey` 的扩展模式继续走通用 `SKWeaponEcon.switchSlot`。
  2. **BUG-14 `js/game.js`**：生化准备期按 1/2 改为调用 `SKWeaponEcon.switchSlot`，同步 `_weaponSlot/_activeSlot` 与备弹镜像。
  3. **BUG-15 `js/game.js`**：生化补给包提示「投掷物补齐 X 米」改为「X 个」。
  4. **BUG-16 `js/game.js` + `js/engine/assets.js` + `js/ui/lobby-walk.js`**：移除未入库的 `map2-door-panel.webp` 请求，Map 2 门贴图复用受控资产 `door-panel.webp`；大厅不再单独 new Image 请求该路径（`render.js` 的 `IMG['door_map2']` 缺失时自然回退 `IMG['door']`，未改动并行修改中的 `render.js`）。
  5. **BUG-17 `js/data/maps/map1.js` + `js/data/maps/map2.js`**：Map 1 `spawn.red` (103.0,71.5)→(101.8,72.6)，Map 2 `armory.pool[2]` (49.0,39.8)→(48.6,40.2)，复测两点 `canStand/free/fineFree=true`。
  6. **BUG-18 `js/t2/minigame.js`**：700ms 延迟回调改为 `if (api === mine) { close(); fire(); }`，旧任务结算不再误触发新任务。
  7. **BUG-19 `js/sim/runner.js`**：`simResolveMeeting` 拆分 discuss 推进与 vote 计票；discuss 一律 `startVote()`，处于 vote 阶段必执行 `closeVote()` 并累计流放统计后再 `finishMeeting()`。
  8. **BUG-21 `js/ai/human-brain.js` + `js/engine/meeting.js`**：`M.points[t].room` 改为 `M.points[t] && M.points[t].room`（meeting 侧同时守卫 `od`）。
  9. **BUG-22 `js/ui/lobby-walk.js` + `js/engine/ship-sys.js` + `js/engine/corridor-cover.js` + `js/engine/invariants.js`**：SEATS[3].group `deck1`→`both`；拉闸提示改由 `DOOR_SCAN_TIME`（2.5 秒）动态拼接；corridor-cover 移除硬编码 `'c10'`（短走廊统一按 `totalLen<=4.5` 判定）；invariants 点灯校验改用 `bridge/engine/power` 标签匹配（id 或 tags 命中，与 ship-sys 同口径）。
- **资源串**：`map1.js / map2.js / corridor-cover.js / invariants.js / assets.js / ship-sys.js / meeting.js / runner.js / human-brain.js / minigame.js / lobby-walk.js / game.js` → `20270102z`。
- **读数变化**（2027-01-02）：全量 `node --check` 79 文件 0 失败；`node scripts/ui-lint-all.cjs` PASS（89 文件）；`check-hotspot-zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0；Map 1 red / Map 2 armory.pool[2] 锚点复测 `canStand/free/fineFree` 全 `true`。
- **下一批立项依据**：① Audit 23 项中 22 项有效缺陷已全部修复（BUG-23 在当前仓库不成立）；② `tests/smoke-modes.cjs` 的 control 同侧/等距两项软断言与 Map 2 新复活点口径不一致，待测试或配置收口；③ 并行美术资源改动（`assets/MANIFEST.json`、dmr 枪械图、`render.js`）仍由美术线负责，本批未介入。

## [返航录V4.9.1 · 修复：Bug Audit 剩余 P1 全量收口（BUG-01/02/03/04/06/07/08/09/10/11/12）] — 2027-01-02

- **依据**：用户确认继续修复 Bug Audit 中剩余的全部 P1；叠加上一批 BUG-05/20，Audit 的 12 项 P1 已全部处理。
- **本批改动**：
  1. **BUG-01 `js/modes/brawl-bio.js`**：`tickBioThrowables` 内重复推进 `G.me._nadeCharge.t += dt` 的段落已移除，蓄力只由 `brawlTick` 逐单位循环单源推进并封顶 `chargeSec`。
  2. **BUG-02 `js/modes/brawl-bio.js`**：`_bioNadeTarget` 对齐热点 `calcNadeTargetAt`——中高抛（`ratio>=0.25` 或跨内墙地图）只被关门/墙体阻挡、可越矮掩体；低抛才受 `!free` 阻挡；高抛终点落掩体内沿射线回退最近合法点。
  3. **BUG-03 `js/game.js` + `js/engine/ship-sys.js`**：新增 `_throwUiBlocked()`（paused/over/meet/inspect/camView/pipePick/sabPick/wheel）；`loop` 每帧清空覆层期间玩家蓄力，`togglePause` 打开时即清 `_nadeCharge/_knifeCharge`，`mouseup` 与 `keyup`（空格/G）投掷分支前置守卫并复位状态，暂停/覆层松键不再投出实弹。
  4. **BUG-04 `js/modes/control.js`**：`onSlotKey` 切到已有投掷物槽位时清空 `a._nadeCharge`，旧蓄力立即作废。
  5. **BUG-06 `js/ai/bot-base.js` + `js/modes/escort.js`**：删除不存在的 `global.SKSound`，改用局内 `ctx.SND.shot(ctx.SND.volAt(..., shotR))`，AI 互射/护卫博士枪声恢复距离衰减。
  6. **BUG-07 `js/engine/clock.js`**：删除依赖不存在 `global.SKActionMap` 且无调用方的 `SKActions.validate/request/flush/hasCap` 死契约；保留仍在运行的 `SKClock` 与 `SKSlots`。
  7. **BUG-08 `js/engine/bots.js`**：`medbotTick` 复用释放前缓存的拖运者 `dg` 执行 `emoAdd/credAdd`，拖运感恩与信任度恢复发放。
  8. **BUG-09 `js/engine/bots.js`**：`secCatchTick` 押送结束偏移改为单位方向向量 × 1.0m，并用 `nearestFree` 兜底，远距离押送不再把安保机器人甩进墙/越界。
  9. **BUG-10 `js/engine/geo.js`**：`rebuild()` 显式清空三组射线缓存并重置 `_rayCacheCwRef/_rayCacheCwSeed`。
  10. **BUG-11 `js/data/map.js`**：Map 1 四个任务点迁至合法空地——培养罐补液 (30.2,58.6)、温控面板 (39.5,51.7)、电路维修 (59.8,50.1)、消毒循环 (80.5,87.1)；四点复测 `canStand/free/fineFree=true, inCover=false`。
  11. **BUG-12 `js/data/weapon-art.js`**：`wall` / `tripmine` 尚未入库的 `gadget-wall.webp`、`gadget-tripmine.webp` 路径清空，军械库预加载不再产生 404，渲染走 `drawShape` 占位轮廓。
- **资源串**：`map.js / clock.js / geo.js / bots.js / ship-sys.js / weapon-art.js / bot-base.js / brawl-bio.js / control.js / escort.js / game.js` → `20270102y`。
- **读数变化**（2027-01-02）：全量 `node --check` 79 文件 0 失败；`node scripts/ui-lint-all.cjs` PASS（89 文件）；`check-hotspot-zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0（C7 任务点导出 JSON 漂移为存量 WARN）；无头探针复测 Map 1 四点全绿；代码检索确认 `SND.explode / SKSound / SKActionMap / SKActions` 运行引用清零。
- **下一批立项依据**：① P2 仍余 BUG-13/14/15/16/17/18/19/21/22（BUG-23 已不成立）；② `tests/smoke-modes.cjs` 的 control 同侧/等距两项软断言与 Map 2 新复活点口径不一致，且其 `#home-go` 点击存在首页动画竞态（本轮一次运行超时未进入），需同步维护。

## [返航录V4.9.1 · 修复：生化/人类守卫核心投掷物音效对齐 + 移除幽灵修故障 + 废弃爆破 C4 视频小窗] — 2027-01-02

- **依据**：用户反馈三项 —— ① 生化模式与人类守卫核心（人鬼大战）抛出投掷物时音效不正确；② 幽灵修复破坏功能移除；③ 爆破 C4 视频小窗废弃（对应 Bug Audit BUG-20 / BUG-05）。
- **根因**：
  1. **投掷物音效**：`brawl-bio.js#explodeBioGrenade` 调用不存在的 `SND.explode`，回退到 `SND.shot` → 手雷爆炸播成枪声；燃烧弹/烟雾弹落地播 `SND.interact`（UI 提示音）；英雄手雷投出瞬间同样误播 `SND.interact`。热点/护送统一为手雷 `SND.explosion` + 投掷物落地 `SND.nadeBounce`。
  2. **幽灵修故障**：`sabotage.js#startFix` 第 188 行已拦截 `a.ghost`，其后 1.6× 耗时、`ghostFixes` / `sabFixedByGhost` 统计、`幽灵维修故障` 文案全部为不可达死代码；交互轮盘 `collectInteractions` 仍对人类幽灵展示「维修故障」入口。
  3. **C4 视频小窗**：`demolition.js` 引用不存在的 `assets/minigame/raw/c4-plant.mp4`（必发 404），且 `#demo-c4-video-pip` 挂在 `body` 下 `z-index:9000`，被 `#v3-root`（`z-index:9999`）完全遮挡。
- **本批改动**：
  1. **`js/modes/brawl-bio.js`**：手雷爆炸改走 `SND.explosion`（`volAt(tx,ty,1.0,22)`，与热点/护送同口径，删除 `SND.explode → SND.shot` 枪声回退）；燃烧弹落地 `SND.nadeBounce(volAt(...,0.9,18))`、烟雾弹落地 `SND.nadeBounce(volAt(...,0.8,16))`；英雄手雷投出瞬间改播掷刀同源挥手音 `SND.knife(volAt(...,0.55))`；全部受 `!G.simMode` 保护，仿真零影响。
  2. **`js/engine/sabotage.js`**：`startFix` 仅保留 `if (!a.alive) return false;`（幽灵 `alive=false` 统一在入口拒绝）；固化为 `dur = FIX_TIME`，删除 `a.ghost` 分支、幽灵文案、`ghostFixes` / `sabFixedByGhost` 统计与 `logEvent.fix.ghost` 字段，`credBroadcast` 恢复为无条件下发。内鬼幽灵「幽灵破坏」（`ghostSab` / `damageRoom(...,true)`）属独立机制，完整保留。
  3. **`js/game.js` / `js/ui/tutorial.js`**：交互轮盘维修入口改为 `if (fd && !ghost)`（人类幽灵不再看到维修故障）；结算摘要与 `G.stats` 移除 `ghostFixes`；更新幽灵说明文案为「做任务（不参与故障维修）」。
  4. **`js/modes/demolition.js` / `css/screens/templates.css`**：删除 `C4_VIDEO_SRC`、`ensureC4VideoOverlay`、`syncC4VideoPip` 及全部调用与 `showPip/pipTitle/pipFrac` 变量，删除 `#demo-c4-video-pip / #demo-c4-pip-title / #demo-c4-video` 样式；安包/拆包进度保留现有 Canvas HUD 进度条（`drawOverlay` 的「正在安放/拆除 C4…」）。
- **资源串**：`templates.css / sabotage.js / brawl-bio.js / demolition.js / game.js / tutorial.js` → `20270102x`。
- **读数变化**（2027-01-02）：全量 `node --check` 79 文件 0 失败；`node scripts/ui-lint-all.cjs` PASS（89 文件）；`tests/check-hotspot-zones.cjs` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；`startFix` 单测：幽灵 `false`、存活人类 `true` 且 `dur=10`；代码检索确认仓库内已无 `SND.explode`、`demo-c4-video-pip`、`c4-plant.mp4` 运行引用（仅剩注释）。
- **下一批立项依据**：① `tests/smoke-modes.cjs` 基线有 2 项 control 热点占位/等距失败（与本批无关，未触碰 control.js）；② `tests/monte-carlo.cjs` 仍保留 `ghostFixes / sabFixedByGhost` 统计列（值恒 0），如需精简可同步清理 sim 遥测键。

## [返航录V4.9.1 · 重写：生化普通人类投掷逻辑与热点/护送完全同源（蓄力距离 + 投掷预览线 + 完整特效）] — 2027-01-02

- **依据**：用户裁定 —— 「有关投掷的逻辑重新写一套：此前按 3 切到手雷栏后左键投掷无蓄力投掷线、无特效」。逐项核查确认三处缺失：① **蓄力推进缺失**——生化 tick 从不推进 `_nadeCharge.t`（热点在自家 tick 每帧 +dt 封顶 chargeSec），蓄力比恒 0；② **投掷预览线整段不渲染**——`render.js` 复用热点 `drawGrenades` 的门禁要求四个特效列表非空，而**蓄力中四个列表全空** → 蓄力线/蓄力条/落点圈整段跳过；③ **投掷语义不同源**——`bioPlayerThrow` 按瞄准点距离钳制（与蓄力无关），无墙体钳制、无 spin/lobbed/蓄力弧高，投完不回枪位。
- **本批改动（`js/modes/brawl-bio.js` + `js/view/render.js`）**：
  1. **`bioPlayerThrow` 重写**：投掷距离 = `minDist + (maxDist-minDist)×蓄力比`（SKSanity.THROWABLES 真源 chargeSec/minDist/maxDist），沿瞄准方向 `_bioNadeTarget` 0.2m 步进 `free()` 钳制（低抛 ratio<0.25 被室内矮掩体拦截、高抛可越过 + 终点回退扫描，与热点 `calcNadeTargetAt` 同款）；投掷成功自动回枪位（`_activeSlot=_weaponSlot===2?2:1`，热点 `onPrimaryUp` 同语义）。
  2. **`bioLaunchThrow` 扩展 `opts={arcH,ratio,lobbed}`**（AI 路径不传保持旧行为）：抛物线高度 0.85+ratio×1.45（0.85~2.30m）、飞行时长 0.45+min(0.38, dist×0.036+ratio×0.14)（热点公式）、补 `spin` 随机旋转与 `lobbed` 字段——飞行拖尾烟迹/引信序列帧/爆炸圈全部走热点 `drawGrenades` 共用渲染。
  3. **新增 `_bioNadeTarget`**：墙体/家具钳制 + 落点回退，供玩家路径与预览共用同一落点算法。
  4. **`brawlTick` 蓄力推进**：每帧 `_nadeCharge.t += dt` 封顶 chargeSec；倒地/被拘立即取消（与热点 tick 同源）。
  5. **`render.js` 门禁与上下文修复**：`drawThrowables` 调用门禁补 `G.me._nadeCharge`（蓄力中列表全空也能画预览），rc 补 `free/doorBlockedSegment`（预览落点钳制与热点完全同源）。
- **资源串**：`brawl-bio.js / render.js` → `20270102w`。
- **读数变化**（2027-01-02）：`node --check` 两文件通过；`npm run ui:lint` PASS（89 文件）；`check:zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；真实键鼠回归——蓄力推进实测 0.63→0.97s（封顶 chargeSec 0.95）；预览渲染逐帧调用（侦听 drawThrowables 52→201→666 次）；满蓄力投掷落点 9.0m（撞墙环境钳到 6.6m，`free` 钳制生效）、`arcH=2.30`、`lobbed=true`、`spin=true`、飞行时长 0.83s、投完自动回枪位；短按点投短距离；G 键满蓄力同读数；全程零 pageerror；实拍 `bio-charge-preview.png`（黄色虚线抛物线 + 橙色落点爆炸圈 + 红色内伤圈 + 距离读数 9.0m + 底部「左键 投掷 / 左键/V 取消」提示）。
- **下一批立项依据**：① AI 人类投掷路径（`bioAiTryThrow`）仍按目标点距离直接 `bioLaunchThrow`（AI 无蓄力概念），如需 AI 也用蓄力弧高可再传 opts；② 英雄手雷（`throwBioHeroGrenade`）为即点即投无蓄力，与热点英雄口径一致，无需改动。

## [返航录V4.9.1 · 修复：生化普通人类投掷物栏左键/空格不投掷（接入开火键三路同源）] — 2027-01-02

- **依据**：用户回归反馈 —— 「按 3 时数字栏确实跳到了手雷，但按左键并不会像热点以及护送模式那样正常扔出手雷」。
- **根因**：热点模式左键投掷走 `mousedown → _extImpl().onPrimaryDown`，护送模式走 `_wasdShootDown/_wasdShootUp` 的护送专属分支；生化普通人类的蓄力/投掷此前只挂在 **G 键** keydown/keyup 上——开火键（左键/空格/触控）在投掷栏没有任何分支，左键会掉进 `isRifleMode` 分支置 `_fireHeld` 并尝试步枪射击，既扔不出投掷物也有误触步枪风险。
- **本批改动（`js/game.js`）**：
  1. **蓄力起点提取 `startBioNadeCharge()`**：原 G keydown 的生化蓄力段（栏位→投掷物类型→`_nadeCharge={t:0,tType}`）提取为独立函数；空袋提示统一改为 Z 补给包口径（「备弹 +20 并补满三栏投掷物」，生化 X 实为伤害升级，旧「按 X 补齐」文案误导）。
  2. **`_wasdShootDown` 生化分支**：普通人类 `_activeSlot∈[3,5]` 且可行动时，开火键按下 → `startBioNadeCharge()`（进入蓄力），**不置 `_fireHeld`**，避免蓄力期间自动连发误触步枪；与护送伏击方 [3] 手雷槽按下蓄力完全同构。
  3. **`_wasdShootUp` 生化分支**：松开开火键且 `_nadeCharge` 存在 → `bioPlayerThrowGrenade(me)` 投出（与 G 松开同源）。
  4. **`shoot()` 生化分支**：投掷栏上开火键「即点即投」（护送同款 down+up 连招，`isAuto` 自动连发不触发）——左键 / 空格 / 触控三路统一入口覆盖。
  5. G keydown 段改为调用 `startBioNadeCharge()`（行为不变，消除重复）。
- **资源串**：`game.js` → `20270102v`。
- **读数变化**（2027-01-02）：`node --check js/game.js` 通过；`npm run ui:lint` PASS（89 文件）；`check:zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；真实键鼠回归 5 项全过——① 按 3 → 左键按住蓄力（`_nadeCharge=grenade`、`_fireHeld=false` 无误触）→ 松开投出手雷（bag 手雷 1→0）；② 按 4 → 左键点一下即投燃烧弹；③ 按 5 → 空格按住/松开投烟雾弹；④ 按 1 回枪位左键正常开枪（弹匣 20→19），不投掷；⑤ G 键回归正常（空袋正确提示、不误投）；全程零 pageerror。
- **下一批立项依据**：① 生化英雄左键在手雷冷却期按下当前落在 hero 分支（`_activeSlot===2`）直接调 `throwBioHeroGrenade`，与 G 一致，无需改动；② AI 僵尸侧「被投掷物命中提示」口径可后续统一。

## [返航录V4.9.1 · 修复：数字键切投掷物栏在非 SKModes 模式下静默失效/卡空栏] — 2027-01-02

- **依据**：用户反馈 —— 「按了数字键切换投掷物栏，然后扔不了道具，生化模式就是这样」。
- **根因**（无头复现实锤，两处）：
  1. **开局准备期 1-5 静默吞键（影响 bio / brawl / trio / classic）**：prep 分支把数字键全部交给 `_extImpl().onSlotKey`，而只有 boss/control/demolition/escape/escort/expedition/extract 注册了 SKModes 实现——bio/brawl/trio/classic 的 `extMode=null` → `_miP=null` → 直接 return，什么都不发生。分支注释宣称的「1-5 换装（立即换好开局投掷物）」对这四个模式完全不生效；实测 prep 期按 4 后 `_activeSlot` 仍为 1、`_throwType` 仍为 grenade → 开局按 G 只会投出**默认手雷**（用户以为选好的燃烧弹永远投不出来）。
  2. **对局期 3-5 卡空投掷栏（影响 trio / classic / brawl）**：数字键分支的兜底 `G.me._activeSlot=slotNum` 对这三个无投掷物模式同样生效 → 切到空栏后 `_wasdShootDown` 因 `_activeSlot∈[3,5]` 直接禁枪，而这些模式没有 G 投掷入口 → **既打不了枪也扔不了任何东西**，只能再按 1/2 自救，且全程无任何提示。
  （bio 对局期的 3/4/5→G 链路本身完好，实测可正常投出所选投掷物。）
- **本批改动（`js/game.js`，两处）**：
  1. **prep 期数字键**：无 SKModes 实现时按对局期同一语义补齐——生化英雄 1→步枪 / 2·3→副枪位；生化普通人类 3/4/5 选三栏投掷物（并 toast「已换好燃烧弹，开局按 G 投出」）、1/2 回枪位；非 ext 非 bio 模式 1/2 预切枪位、3-5 toast「本模式不使用投掷物栏（仅 1/2 切换枪位）」并忽略。
  2. **对局期数字键兜底**：`G.me._activeSlot=slotNum` 之前新增拦截——非 ext 非 bio 模式按 3-5 一律 toast 提示并保持原栏位，不再切进空投掷栏。
- **资源串**：`game.js` → `20270102u`。
- **读数变化**（2027-01-02）：`node --check js/game.js` 通过；`npm run ui:lint` PASS（89 文件）；`check:zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；真实键盘事件回归 4 项全过——① bio prep 期按 4 → `_activeSlot=4/_throwType=molotov` → 开局 G 实际投出 **molotov**（bag molotov 1→0）；② bio prep 期按 5 → smoke，对局按 1 回枪位且 `consumeShot` ok（能开枪）；③ brawl 对局按 3 → toast 提示弹出（`G.msg='本模式不使用投掷物栏…'`）、`_activeSlot` 保持不变；④ trio 对局按 4 → 同样拒绝、不切栏；全程零 pageerror。
- **下一批立项依据**：① `bioPlayerThrow` 的「已用完」提示仍指向 V4.8 商店文案「按 X 补齐」，但生化 X 键实为伤害升级——生化补投掷物的真实途径是补给箱与 Z 补给包，两条提示口径待统一；② ext 模式中未实现 `onSlotKey` 的模式（boss/escape/extract/expedition 等）按 3-5 仍会落到通用 `_activeSlot` 切换，如需同样拒绝可扩展本批拦截条件。

## [返航录V4.9.1 · 生化人类英雄：步枪命中附带爆头×2 与击退减速] — 2027-01-02

- **依据**：用户裁定 —— 「生化模式中人类英雄的枪械同样具有爆头效果和击退减速效果」。
- **现状核查**（无头探针实测）：爆头 ×2.0 早已随通用弹道判定生效（英雄 40 伤步枪爆头实打 80 伤）；击退为通用 triggerHitFeedback 弱口径（0.28m/0.14s）；**命中减速完全缺失** —— 本批补齐并升级为英雄专属 CC 口径。
- **本批改动**：
  1. **配置真源（`js/ai/sanity.js` BIO 段）**：新增 `ultRifleKbDist: 0.45` / `ultRifleKbSec: 0.16`（普通命中击退，爆头 ×1.22≈0.55m/0.184s）、`ultRifleSlowRatio: 0.45` / `ultRifleSlowSec: 1.2`（普通命中减速 45%/1.2s，爆头 ×1.22≈55% / ×1.25=1.5s）。
  2. **命中 CC（`js/game.js#applyBrawlBulletHit` brawl 僵尸分支）**：`G.bioMode && !shooter.alien && shooter._brawlUlt`（玩家与 AI 英雄同口径）命中未倒地僵尸时，在 `triggerHitFeedback` 通用击退之后覆盖为英雄口径——击退走 `applyKnockback`（三档母体常态距离减半、冲刺期间霸体免击退，沿用引擎内置规则）；减速走 `SKGadgets.applySlow` 通用减速通道（`moveSpeed` 既有 `getSlowFactor` 消费点直接生效），`zombieEvo3CCImmune` 三档母体免疫减速。爆头判定 ×2.0 沿用通用弹道逻辑不变。
  3. **减速通道导出（`js/engine/tactical-gadgets.js`）**：`SKGadgets` 冻结对象新增导出 `applySlow`（原仅内部使用），供局内命中 CC 复用同一真源。
  4. **文案同步**：变身 banner（`js/modes/brawl-bio.js`）与主页模式说明（`js/ui/home.js`）补「爆头×2/命中击退+减速」。
  5. **资源串**：`sanity.js / tactical-gadgets.js / game.js / brawl-bio.js / home.js` → `20270102t`。
- **读数变化**（2027-01-02）：5 个改动 JS `node --check` 全过；`npm run ui:lint` PASS（89 文件）；`check:zones` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；受控单挑无头实测 —— 英雄普通命中：40 伤 + 击退 + 减速 ratio 0.45/1.17s（僵尸移速 ×(1−0.45) 精确生效）、爆头命中：80 伤（×2）+ ratio 0.55/1.45s（6.36→2.87 米/秒，因子 ×0.45 精确）；三档母体（evo 9）：掉血 80 但减速免疫（sl=0，冲刺帧击退按内置规则免除）；非英雄人类基线：40 伤、sl=0（无 CC）；全程零 pageerror。
- **下一批立项依据**：① 英雄 CC 数值（0.45m/45%/1.2s）如需平衡可在 `SKSanity.BIO.ultRifle*` 单点调整；② AI 英雄的 CC 使其对僵尸群控场变强，可观察 `tests/sim-*` 生态后再决定是否收紧 AI 英雄射速。

## [返航录V4.9.1 · 人类守卫核心：人类移速 +30% + 击杀僵尸掉落子弹包] — 2027-01-02

- **依据**：用户裁定 —— 「人类守卫核心模式当中，人类的移速增加 30%；与此同时击杀僵尸，僵尸会在原地掉落一个子弹包」。
- **本批改动**：
  1. **移速 +30%（`js/game.js#moveSpeed` + `js/ai/sanity.js`）**：`SKSanity.BRAWL` 新增 `humanSpeedMul: 1.3` 配置真源；`moveSpeed` brawl 分支非生化路径（`G.brawlMode && !G.bioMode && !a.alien`）基础移速 ×1.3。生化模式（`bioMode`）不生效（仍走积分商店三项升级 +10%/次的口径）；独存加成（+20%/+40%）、开镜/开火减速、补给箱加速各自独立叠加；内鬼/僵尸不享受。
  2. **击杀掉落子弹包（`js/modes/brawl-bio.js` + `js/game.js`）**：新增 `brawlDropAmmoPack(victim)` —— 人类守卫核心中人类（玩家/AI 同规则）击杀内鬼，尸体原地生成 `{x, y, t}` 子弹包（`G.brawlAmmoPacks`，上限 `killAmmoPackFloorMax: 24`，超出移除最旧一包）；击杀点接入 `damageBot` 枪击击杀分支（`G.brawlKills` 递增处），生化模式与内鬼击杀人类不掉落。子弹包拾取循环接入 `brawlTick`：人类走近 `killAmmoPackPickupR: 1.25` 米即拾取（与补给箱同半径），效果 = `SKWeaponEcon.pickupAmmoPack`（步枪备弹 +20、手枪回满、空匣自动换弹），拾取后消失，不占补给箱领取冷却，播放 `pickup/ammo` 特效并 toast 战利品读数。
  3. **渲染（`js/view/render.js`）**：`G.brawlAmmoPacks` 地面绘制 —— 黄色脉冲圆环 + 弹匣盒（双弹丸图标）+ 「子弹」标签，战争迷雾下与补给箱同口径 `visibleAt` 裁剪。
  4. **资源串**：`sanity.js / game.js / brawl-bio.js / render.js` → `20270102s`。
- **读数变化**（2027-01-02）：4 个改动 JS `node --check` 全过；`npm run ui:lint` PASS（89 文件）；`node tests/check-hotspot-zones.cjs` PASS；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**；无头实测 —— 人类守卫核心开局玩家移速 5.2 米/秒 vs 内鬼 4.0 米/秒（精确 ×1.3）；击杀内鬼后 `G.brawlAmmoPacks` 于击杀点（侦听探针记录 push 7691ms）生成，34ms 后被 1.25 米内玩家拾取（步枪备弹 20 → 40、手枪回满、`pickup/ammo` 特效）；生化模式人类移速仍为基础 4.0 米/秒且不掉包；全程零 pageerror。实拍 `tests/screenshots/bg-audit/brawl-ammo-pack.png`（地面双子弹包渲染）。
- **下一批立项依据**：① 子弹包地面渲染尺寸偏小（与补给箱同量级），如需更醒目可放大弹匣盒与图标；② AI 人类无主动「寻包」权重，包被路过拾取，如需 AI 主动捡包可在 `SKSanity.BRAWL.aiSupplyHumanSafeR` 权重体系内加包目标。

## [返航录V4.9.1 · 场景渲染残缺 P0 修复 + Map 2 热点零切割收口 + 自动化门禁] — 2027-01-02

- **依据**：用户提供《Returnlog Render And Hotspot Fix》修复清单（两项 P0）。
- **本批改动**：
  1. **渲染残缺 P0（`js/engine/assets.js`）**：`ok(im)` 区分 `HTMLCanvasElement`（width/height）与 `HTMLImageElement`（`complete===true && naturalWidth>0 && naturalHeight>0`），大图读完文件头、像素未解码（`complete===false`）的状态不再视为可用；`rtImg(k)` 顶部加 `complete` 守卫，未完整解码严禁写入 `RTIMG[k]` 永久缓存（此前半解码残图会被 `drawImage` 烤进降采样缓存并整局复用）；`ensureBaseTile` 经新 `ok()` 未解码瓦片返回 `null`，不参与 `allReady`。
  2. **渲染残缺 P0（`js/view/render-world-bg.js`）**：① `Wo/Ho` 改以主画布真实像素为真源（`cv.width/dpr` 取整），消除浏览器缩放 / 移动端地址栏伸缩下 `innerWidth` 与 `cv.width` 的 1px 舍入偏差；② 删除越界后「整图 0,0 硬贴」的错误回退，改为**越界前置校验直接纳入 `needBuild`**，兜底分支只裁合法交集；③ 瓦片签名改双基准（当前视口 + 已缓存覆盖区 `WBG.ox0/oy0`），任一区域新瓦片由未就绪变就绪立即触发离屏重建；④ 切图瞬间新 `base` 未就绪时清空 `WBG.key` 并保持暗幕过渡，不再回退绘制素模旧线框图闪帧。关联：`js/data/maps/map2.js#_craneBaseImg` 补 `complete` 守卫，防半解码底图被烤进天车 / 吊臂前景缓存。
  3. **Map 2 热点零切割（`js/data/maps/map2.js#modeAnchors.control.zones`）**：6 个热点 poly 重定界——bridge 收直边完整包入 4 根承重立柱与中央圆桌（八边形斜角外推避开西南 / 东南控制台座椅，142.2㎡）、warehouse 剥离贴墙货箱（213.8㎡）、transit 不变（169.5㎡）、armory 横向压减 5.5m 剥离东侧装配站 / 转椅与北侧弹药盒（144.4㎡）、med 脱开诊疗台转椅（117.0㎡）、ecosys 脱开西北 / 西南高花槽并紧贴南通道（129.9㎡，带缺口多边形）。
  4. **新增门禁 `tests/check-hotspot-zones.cjs`（`npm run check:zones`）**：纯 Node vm 加载 map2 定义，遍历 6 个 zone poly × 同舱全部 cover，校验「顶点全含或全不含 + 边零相交」（含共线段判定修正）；已用旧 bridge 八边形做负向验证（可捕获 4 根立柱切割）。同步接入 `tests/ui-e2e-audit.cjs` §5。
  5. **资源串**：`assets.js / render-world-bg.js / map2.js` → `20270102r`。
- **读数变化**（2027-01-02）：`node --check` 改动 JS 全过；`node tests/check-hotspot-zones.cjs` → 6 热点全 0 切割 PASS（负向用例可复现旧版 bridge 4 立柱切割）；`node tests/sim-map2-control.cjs` 5 局全跑通（contested 220.7s/47.7%、均分 114.9:96.2、人 3 胜 / 异 2 胜，无 NaN 无卡局）；`node tests/ui-e2e-audit.cjs --skip-tasks` **70 通过 / 0 失败**（含新增热点零切割门禁）；无头渲染探针——进场后跨 5 个舱室瞬移共 644 次离屏底图绘制 **0 次越界裁切**、`rtImg('base')` `complete=true`、瓦片按需加载完整，零 pageerror。
- **下一批立项依据**：① 弱网（Slow 3G）+ 缩放联动的人肉回归清单仍建议发布前跑一轮（无头环境无法完全模拟限速）；② `npm run smoke:modes` 仍引用已删除的 `[data-role="spect"]`（存量失效待同步）；③ 发布包 52.85 MB 仍超 50 MB 上限。

## [返航录V4.9.1 · 大厅全量台词改写（剧情中段口径）+ 老周双层站位联动] — 2027-01-02

- **依据**：用户提供《Returnlog Lobby Dialogue Rewrite》定稿，要求同步修改游戏文案；叙事基线上移至剧情中段（上下两层全员信任主角、两层自由通行），老周（`core_bio`）改为上下两层同时出现（`deck:'both'`），Astra 按所在甲板区分「下去 / 回上层」电梯方向。
- **本批改动**：
  1. `js/data/lobby-story.js`：全量替换 4 名 NPC 定稿台词——伊泽（`舰桥大副`，`map1` 3 气泡 / 3 主对话 / modePrompt / 3 选项）、老周（`动力轮机长`，`both`，`barksByDeck / linesByDeck / modePromptByDeck` 各含 `map1` 上层生态泄露与 `map2` 下层生态区异变两套）、Kesa（`下层战区教官`，`map2`）、Astra（`跨层气闸联络`，`both`，两层换层方向台词各 3 条）；`GREETINGS` 两层迎宾、6 站 `TOUR_STOPS` 导览全部换为去导游腔定稿；新增分甲板读取门面 `npcBarks / npcLines / npcModePrompt`（优先 `*ByDeck[mapId]`，回退扁平字段）。
  2. `js/ui/lobby-walk.js`：① `LOBBY_MAP_PRESETS.map2.seats` 新增 `core_bio`（`pos [47.2,34.0]` + 4 巡游路点，避开 Kesa / Astra）；② `getNpcBarks / getNpcModePrompt` 与新增 `getNpcLines` 统一走分甲板门面，`openNpcLoreChat / openExpeditionDlcDialog / openNpcHub / triggerCaptainWelcome` 全部按当前甲板取台词；③ `seatTarget` 老周下层改指 `{ zone:'deck2', mode:'bio' }`（原误指 `brawl`）；④ 首进迎宾 `step` 由「外部来客接驳」改为「上层甲板 · 汇合」，`showDeck02BriefingOnce` 按 `greet.npcId` 选角；⑤ 铭牌「伊泽 · 上层推演 → 伊泽 · 舰桥大副」「Astra · 气闸值守 → Astra · 气闸联络」；⑥ 删除 Astra「二级封锁」兜底与 Kesa「相对下层结构」兜底、对话步骤名改「气闸联络」，同步替换旧选项兜底文案与注释。
  3. `tests/ui-e2e-audit.cjs`：大厅切层断言更新为 map2 3 名 NPC（Kesa / 老周 / Astra，伊泽留守上层不绘制不参与交互）。
  4. `index.html`：`lobby-story.js` 与 `lobby-walk.js` 资源串 → `20270102q`。
- **读数变化**（2027-01-02）：`node --check` 两脚本通过；`npm run ui:lint` PASS（89 文件）；无头实测——`npcsForDeck` map1=`social/core_bio/expedition`、map2=`core_bio/expedition/tactical_pvp`；老周/Astra 的 lines/barks/modePrompt 两层逐项不同；map1 老周对话 `老周 · 动力轮机长` + 上层首句、map2 老周下层首句 + 「调整参数」打开 `bio@map2`（deck2 分组正确）、map2 Astra `气闸联络 1/3` 下层首句、Kesa 新首句均渲染正确；`node tests/ui-e2e-audit.cjs --skip-tasks` 69 通过 / 0 失败；实拍 `tests/screenshots/bg-audit/lobby-map2-seats.png` 下层圆桌三名 NPC 站位互不重叠。
- **下一批立项依据**：`NPC_MODE_LIST.core_bio` 仍为 `['bio','brawl']`（定稿未要求改动，下层如需只推 `bio` 可再收）。

## [返航录V4.9.1 · 战绩结算页压灰完全回调（恢复鲜亮战报色）] — 2027-01-02

- **依据**：用户裁定「战绩结算页面的压灰处理完全回调」。
- **本批改动**：
  1. `css/tokens.css`：新增「结算战绩页鲜亮战报色」令牌组（`--end-*`，仅 `#end` 结算页使用）——胜金 `#F3D28A` / 负红 `#FF8B80` / 平蓝 `#93C5FD`、蓝队 `#7CC0FF` / 红队 `#FF8A80` / 琥珀 `#F59E0B`、蓝红对比条渐变、页眉三套胜/负/平渐变与页脚渐变，均还原 V4.9 压灰前色值。
  2. `css/screens/templates.css`：重写 `#end` 样式段——删除 V4.9「哑光炭灰」压灰覆盖块（页眉/标题/阵营条/对比条/勋章/MVP 头像去饱和 filter/时间线标签/页脚按钮全部改回鲜亮色）；保留全屏布局、`bg-terminal.webp` 底图与半透明面板；原 `box-shadow` 发光改用 3px 左边框 / 2px 琥珀描边（遵守 ui:lint 禁阴影），渐变统一收敛到 tokens 变量；`.end-body` 恢复可滚动（矮屏不再硬裁切）。
  3. JS 侧鲜亮色：`js/engine/palette.js` 新增 `SKPal.end*` 战报色（`endRebel/endBlueTeam/endRedTeam/endHunt/endSurvivor/endVip/endGold/endGoldDim/endTeal/endExtract/endAlive/endDead/endBioMother`）；`js/game.js` 结算表「阵营」列 `campCol`、「存活/阵亡」列（`#86EFAC` / `#94A3B8`）、MVP 头像兜底色改回鲜亮色；`js/modes/{boss,control,demolition,escape,escort,expedition,extract}.js` 的 `scoreMeta.campCol`（仅结算页消费）同步还原压灰前色值。
  4. `index.html` 资源串：`tokens.css / templates.css / palette.js / game.js` 与 7 个模式脚本 → `20270102p`。
- **读数变化**（2027-01-02）：改动 10 个 JS `node --check` 全过；`npm run ui:lint` PASS（89 文件）；`node tests/check-t3.cjs` PASS 7 / WARN 5 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-tasks` 69 通过 / 0 失败；实拍结算页（control@map2 1920×1080 & 1280×720、trio@map1 1920×1080）计算色实测：胜标题 `rgb(243,210,138)` / 负 `rgb(255,139,128)` / 平 `rgb(147,197,253)`，阵营列蓝 `rgb(124,192,255)` 红 `rgb(255,138,128)`，对比条恢复蓝/红渐变，勋章 `rgb(246,215,148)`，MVP 头像 `filter:none` + 琥珀描边 `rgb(245,158,11)`，主按钮 `rgb(77,55,24)/rgb(255,244,216)`；trio 结算表 人类 `rgb(154,166,180)` / 存活 `rgb(134,239,172)`。
- **下一批立项依据**：结算页 1280×720 下「我的战报」勋章行贴近页脚（存量布局，`.end-body` 已恢复滚动），可继续按矮屏收紧或折叠。

## [返航录V4.9.1 · UI 审计修复：局内覆层层级 / 暂停页终端布局 / 矮屏滚动 / 门禁补盲] — 2027-01-02

- **依据**：`Returnlog Ui Audit B0dce69.md`（P0-1、P0-2、P1-1、P1-2、P2-1、P2-2 六项）。
- **本批改动**：
  1. **P0-1 局内覆层层级（`css/screens/templates.css`）**：`.ov` 统一 `z-index:10005`（高于 `#tac-hud` 4 / `#pc-hint-bar` 5 / `#dev` 6），删除 `#cam`(8) / `#wheel`(9) / `#pipe`(8) 的单独低层级；新增 `body:has(#v3-root .ov:not(.hide)) #fps-hud` 与 `body:has(#v3-root #sk-backpack:not(.hide)) #fps-hud` 隐藏 FPS 浮层，避免压住终端边框。`#end`(10006) / `#settings`(10010) / `#exp-relic-modal`(10015) / `#feedback`(10020) / 教程弹窗(10050+) 仍依次高于 `.ov`。
  2. **P0-2 暂停页改版（`js/ui/templates.js` + `css/screens/overlays.css`）**：`#pause` 独立 `.pause-card` 布局——约 48% 屏宽（`min(48vw,720px)`）、垂直居中，落在 `bg-terminal.webp` 21%~79% 的中央暗色雷达屏区内；四行战局状态左右对齐；「继续游戏」实心主按钮 + 2×2 次级按钮网格（设置 / 提交反馈 / 重开本局 / 退出到开始页）；窄屏/矮屏回落 `min(92vw,720px)`。
  3. **P1-1 本局名单矮屏（`css/screens/overlays.css`）**：`.roster-main` 桌面端改 `overflow-y:auto`、`.roster-layout` 补 `min-height:0`；新增 `@media (height <= 820px)` 收紧名单卡内边距、头像 `min-height:112px`、AI 卡行高与输入框高度。
  4. **P1-2 反馈页矮屏（`css/screens/overlays.css`）**：`.fb-main` 改 `align-items:flex-start`，`.fb-container` 改 `margin:auto`（空间够时居中、超高时从顶部起排并可滚动到底部提交按钮）。
  5. **P2-1 背包（`css/screens/backpack.css`）**：`#sk-backpack` 高度 `100vh → 100dvh`，`z-index 7 → 10005`（压过局内常驻 HUD）。
  6. **P2-2 门禁补盲**：`scripts/ui-lint.py` 无参数时默认全扫 `css/*.css`、`css/screens/*.css`、`index.html`、`js/**/*.js`，目标为空报 FAIL 拒绝空跑假绿；`tests/ui-e2e-audit.cjs` 新增「全屏功能页几何」5 页断言（1280×720 全屏铺满、header/first 子项 `top>=0`、底部操作滚动可达、零报错）与「局内暂停覆层 / 局内覆层层级」断言（1280×720 / 1366×768 / 1920×1080 下 `zPause(10005) > zTac(4)/zHint(5)`、暂停卡居中落在 14%~86% 高度且宽 34%~60%、暂停→设置 10010 覆盖→关闭回暂停→继续恢复、背包 100dvh 满屏且层级 > tac-hud）。
  7. **资源串**：`index.html` 中 `overlays.css / templates.css / backpack.css / js/ui/templates.js` 升至 `20270102n`。
- **读数变化**（2027-01-02）：`node --check` 改动 JS 全过；`npm run ui:lint` PASS（89 文件，无参数默认全扫同结果）；`node tests/ui-e2e-audit.cjs` **96 通过 / 0 失败**（新增 11 项断言，含全量 26 任务实拍）；实拍暂停页 1920×1080 卡 720×433 @ (600,324)、1366×768 卡 656×433 @ (355,168)、1280×720 卡 614×433 @ (333,144)，`#tac-hud` / `#pc-hint-bar` 不再穿帮；1280×620 矮屏下本局名单 sh=ch=500 全量可见、反馈页 `firstTop=84` 不再向上溢出。
- **下一批立项依据**：① `tests/smoke-modes.cjs` 仍引用已删除的 `[data-role="spect"]` 选择器，需同步到精简后的大厅入口；② 发布包体积 52.85 MB 仍超 50 MB 上限，需压缩或裁剪。

## [返航录V4.9.1 · Map2 气闸舱吊臂前景遮挡 + 全屏界面实景美术底图接入] — 2027-01-02

- **依据**：用户裁定 —— ① Map 2 气闸舱 3 条吊臂悬臂在 cover 数组里只是隐形碰撞框而非素材，按仓库龙门吊（`_drawRealCraneFg`）标准方案两步配齐：碰撞层移除 3 条悬臂掩体、前景层用真实底图像素抠图叠在角色头顶；② 选模式配置台与各全屏界面仍是纯黑底板，接入新的实景美术背景图（`assets/ui/bg-terminal.webp` / `bg-deck1-ops.webp` / `bg-deck2-tactical.webp`）。
- **本批改动**：
  1. **碰撞层（`js/data/maps/map2.js` airlock cover）**：移除「西北吊臂悬臂 / 东北吊臂悬臂 / 东南吊臂悬臂」3 条 low 掩体，仅保留「西北 / 东北 / 东南吊臂底座」3 个 high 碰撞体；角色可从悬臂与吊钩下正常穿过（`SKGeo.canStand` 于三条悬臂中心均为 true，三个底座均为 false）。
  2. **前景遮挡层（`js/data/maps/map2.js#_drawAirlockArmsFg`）**：复用 `_drawRealCraneFg` 抠图管线（底图按世界坐标裁切 → `destination-in` 单次 path fill 合成蒙版 → 离屏缓存 cut/sil 双画布）；蒙版顶点直接取三条悬臂旧碰撞多边形（西北轴对齐矩形 + `_rotRectPoly(27.6,54.8,3.6,1.0,-42)` + `_rotRectPoly(27.9,67.1,4.6,1.0,58)`），一次 `g.fill()` 合并避免互相擦除；`drawDeck2Foreground` 中先叠 alpha 0.14（断电）/0.20（正常）、偏移 (+0.20,+0.30) 格的落影，再叠真实底图像素。无头冻结帧开/关对比：角色位于悬臂中心时下半身被悬臂遮挡、上半身露出，三条悬臂均无接缝/错位。
  3. **选模式配置台底图失效修复（`css/lobby.css`）**：文件末尾 V4.2 重构段残留的 `#pick #lobby-pop-config .cfg-shell{--cfg-bg-img:none;background-image:旧钢纹…}` 覆盖了前段底图规则，导致底图被压回纯黑；删除该覆盖块（仅保留 `::before` 装饰条），`bg-deck2-tactical.webp`（deck2）/ `bg-deck1-ops.webp`（deck1）恢复显示。
  4. **全屏界面统一接入 bg-terminal（`css/tokens.css` + 各样式表）**：`tokens.css` 增补 `--fs-l0-bg` 压暗罩层与底图路径说明；`overlays.css`（设置 / 本局名单 / 教程中心 / 反馈）、`tutorial.css`（教程二级全屏弹窗）、`templates.css`（`.ov`、`.card`、`#end .card`、`.mtg` 会议、`#cam .cam-panel`、`.wheel-card`）、`game.css`（`#replay .rp-card`）、`backpack.css`（`#sk-backpack`）、`armory.css`（`.ska` 战备演习仓）、`expedition.css`（`#exp-relic-modal`）、`lobby.css`（迷你图面板）全部改为「底色 + `--fs-l0-bg` 径向压暗 + `bg-terminal.webp` cover」两层叠底；相关大面板（背包舞台/顶底栏、战备仓顶栏/抽屉/配装条/靶场舞台、复盘左右栏、结算面板）改为半透明让底图透出，保持文字可读。
  5. **资源串与清单**：`index.html` 改动样式与 `map2.js` 版本串 → `20270102m`；`assets/MANIFEST.json` 重建为 275 项（含 3 张新底图与新增武器贴图）。
- **读数变化**（2027-01-02）：`node --check js/data/maps/map2.js` 通过；`npm run ui:lint` PASS 0 违规；`npm run plate:check` 0 错误；`node tests/ui-e2e-audit.cjs --skip-tasks` 58 通过 / 0 失败；无头截图逐页核对（配置台 deck2/deck1、教程中心、名单、设置、反馈、演习仓、暂停、会议、监控、轮盘、结算、尸检、背包、复盘、迷你图、三悬臂前景）零 pageerror，底图均正常加载；`node tools/asset-guard.cjs` 双向校验 0 未登记（发布包 52.85 MB 超 50 MB 上限为存量问题，另有 `tests/smoke-modes.cjs` 仍引用已删除的 `[data-role="spect"]` 选择器为存量失效）。
- **下一批立项依据**：① 发布包体积需回到 ≤50 MB（大图压缩或裁剪 L3 备份/新增贴图）；② `tests/smoke-modes.cjs` 入口选择器同步到精简后的大厅；③ 若需更强底图存在感，可继续下调 `--fs-l0-bg` 压暗系数或按战区分发 deck1/deck2 底图。

## [返航录V4.9.1 · Map 2 热点缩圈调权 + 爆破模式改造 + C4/弹药包正统美术 + 大厅精简] — 2027-01-01

- **依据**：用户指令——Map 2 热点争夺 contested ~78% 僵持与 AI 商店 79/20.5/0.5 严重偏科需平衡；爆破模式经济连败膨胀与建制军灰阶阵营色需整改；C4 与遗体弹药包改用正统美术资产（禁代码手画，掉落态留图）；大厅暂时精简交互；升版本并推送 GitHub。
- **本批改动**：
  1. `js/ai/ai-tactics.js`：`chooseShopAction` 三件套调权（道具基数 28→14 改分段缺口权重、护甲空甲 52/有甲 32+职责分）+ 选品抖动改按品类独立掷（0.85~1.15）。
  2. `js/data/maps/map2.js`：热点池 `engine→ecosys`、`routeBans` 增 `ecosys↔warehouse`、zones 六区缩圈（ecosys 167.4m²、东/南门留 3.2–3.4m 缓冲）、spawns/openSpawns 优劣势复活点重排（bad 明显远于 good，全坐标沿用已验证可通行点）。
  3. `js/modes/demolition.js` + `js/ai/sanity.js`：经济路线 A——R1/R4 初始 100、胜 +150 / 负 +50（取消 700→1300 连败膨胀）、下包/拆包 +50，存活保甲补弹、阵亡清甲；2×2 显式 poly 包点（A 配电室上方 / B 娱乐室上方，`SKGeo.inPoly` 判定）+ 精确出生锚点（守方仓库顶中 / 攻方医疗右下 / 中路 bridge）替代全房间随机；`getCfg` 优先合并当前地图 `modeAnchors.demolition`（修复回退 Map 1 transit 的 bug）；18s 无脑硬转点改 25s 条件转点（带包手距目标 >8m 或包点 6s 内交火受阻）；防守警戒累计制（同一包点目击 ≥2 敌或带包手或下包警报才全员回防，目标消失 >8s 自动解除）；建制军阵营色统一 `SKPal.armor`（demolition HUD/战绩单/拆包条 + game.js 结算面板 + render.js 战绩单，control 保持原色）。
  4. 正统美术入库：`assets/ui/c4-bomb.png`（256×256 透明底）——C4 三态全用图（携带肩侧小图标 + 本人 HUD「你持有 C4」、掉落态贴图持续留在地图、安放态贴图 + 倒计时，删除脚下圆圈/震动与手画方块）；`assets/ui/ammo-pack.png`——control 遗体「战术子弹包」替换代码手画箱体（拾取光圈/标签保留，旧简笔仅兜底）；`MANIFEST.json` 重建（242 项）。**运行时加载链接线（同日晚补丁）**：此前两图仅在 core 包清单登记，而运行时只消费 `TIER1/TIER2/preloadSceneAssets` 三条加载链，`IMG.ammo_pack / IMG.c4_bomb` 恒空、实际渲染一直走代码兜底；已在 `js/game.js#preloadSceneAssets` 补 `ensure('c4_bomb') / ensure('ammo_pack')`，并在 `tests/sim-map2-control.cjs` 新增 `--check-assets` 门禁（boot 后读 IMG 验证两图 src 已进入加载链）。
  5. 大厅精简：`js/ui/lobby-walk.js` 新增 `LOBBY_INTERACTABLES_ENABLED=false` 统一开关——关闭 5 地面功能终端（绘制/点击/[E] 提示）、圆桌全息沙盘瞬移、重型升降梯交互、NPC 对话与走近气泡、`#lobby-seat-tags` 与游览条；`index.html` 删「旁观 / 沙盒」「载入回放」按钮与终端图例。
  6. `tests/sim-map2-control.cjs`（新增）：纯 Node `vm` + `worker_threads` 无头模拟 harness（无 Playwright），支持 `--mode/--probe/--check-spawns` 与商店购买打点；含确定性修复——假时钟（Date.now/performance.now 固定步进，消除 `corridor-cover.js` OBB 种子混 wall-clock）+ boot 期固定种子（消除启动期随机泄漏），同 seed 现逐位可复现。
- **读数变化**（同 harness 口径：dt=0.1 / 单局 480s / winScore=150 / 7v7 / seeds 20270101–20270105）：
  - 热点争夺改前→改后：contested 367.0s（76.5%）→ 272.1s（56.7%，−19.8pp）；商店三件套 18.9/80.9/0.2 → 39.9/33.9/26.3（目标 37/36/27）；比分 54.7:37.8 → 88.4:94.9；胜方最高分 81→117.2；点位易手 flips 412→603；150 分完赛仍 0/5。
  - 爆破冒烟（BO7 × 2 局）：7 回合完整跑通，胜方均积分 235.7/253.4 vs 败方 92.3/88.6（符合 +150/+50/初始 100 轻量补给制）；包点 A(power,poly)/B(fun,poly) 生效；状态机无卡死。
  - 回归：control seed 20270101 在弹药包美术改前后逐位一致（75:35 · contested 70.7% · shop 38/34/25），渲染层零逻辑影响；同 seed 双跑逐位一致（确定性修复生效）。
  - 门禁：改动文件 `node --check` 全过；`npm run t3:check` PASS（0 FAIL）；`node tools/asset-guard.cjs` PASS（242 项）；`node tests/sim-map2-control.cjs --check-assets` PASS（ammo_pack / c4_bomb 均已进入运行时加载链）。
- **下一批立项依据**：v2 纠偏指令（热点边界零切割建模 + 全复活点 12 秒 A* 门禁 + ecosys 左半图复活 + openSpawns 修正）已定稿待执行；contested 56.7% 与 150 分完赛 0/5 为下一轮收口目标。

## [返航录V4.9 · 枪口锚点统一（子弹/枪口焰不再从腰间射出）· 靶场弹道投影修复] — 2027-01-01

- **依据**：用户反馈「冲锋枪单点开火时射出的子弹显示不对」，要求逐把枪核对开火射出的子弹与实际规格是否一致。
- **根因**：`js/view/render.js` 的 `GUN_Z = 0.38` 是旧版代码画枪时代的固定枪口高度；改用时停用的 `CREW_RIFLE_4DIR` 四向持枪表后，精灵里的枪管实测在脚底上方约 0.75~1.07 米（四行各不相同），于是子弹/曳光/枪口焰/抛壳全部画在人物腰部（低了约 0.4~0.5 米、且偏前 0.1~0.22 米），开火瞬间看起来是「子弹从腰侧凭空冒出」。瞄准虚线起点的 `getWeaponMuzzleWorld` 偏移同样是旧值。另 `js/ui/armory-range.js` 用 `Math.tan(ang)` 近似绘制靶场子弹，纵向缩放与符号都写错，且锚点在 2.1m 与出生点 1.3m 不一致，导致靶场弹道与实际命中判定方向相反。
- **本批改动**：
  - `js/view/render.js`：新增 `MUZZLE_ROW_Z/X`（按持枪表帧像素实测：down 0.75 / up 1.07 / left·right 0.87 米；横向 ±0.33 / +0.19 / -0.12 米），`gunZFor(ang)` 改为按朝向行取值；`getWeaponMuzzleWorld` 的枪口锚点同步为精灵实测值（不再乘 `AGENT_SPR_K` 放大）。
  - `js/game.js#spawnBullet`：子弹碰撞起点仍保持旧版 0.42m（不动物理与模拟结果），枪口焰前移到 0.42m，抛壳高度改为随朝向行取 `MUZZLE_Z[row]-0.18`；视觉高度统一由 `gunZFor` 对齐枪管。
  - `js/ui/armory-range.js`：子弹与尾迹改按真实世界坐标 `(b.x, b.y)` 投影绘制，去掉错误的 `tan` 线性近似。
- **逐枪核对（单点实弹，与 `SKSanity.WEAPON_ECON` 规格比对，7/7 一致）**：步枪 20 伤 / 42m/s / 20m；冲锋枪 17 伤 / 38m/s / 15m；双管霰弹 8 弹丸 ×15 伤 / 36m/s / 10.5m；轻机枪 22 伤 / 44m/s / 22m；连狙 60 伤 / 64m/s / 26m；沙鹰 35 伤 / 34m/s / 14.5m；左轮 55 伤 / 40m/s / 20m。子弹携带的 `weaponId`、`isRifle`、`dmg`、`spd`、`maxDist` 与武器真源一一对应。
- **读数变化**：`index.html` 资源串 → `20270102g`；无头逐帧实拍：单点冲锋枪第 1 帧枪口焰与枪管末端重合、曳光与枪管同高（旧版低 27px 左右）；语法检查通过。

## [返航录V4.9 · AI 站桩修复：互顶死锁豁免 / 贴脸航点丢弃 / 爆破架点不再原地发呆] — 2027-01-01

- **依据**：用户反馈实际对局中「部分人机会莫名卡在原地不动，不是移动卡死而是直接静默站桩」。
- **定位（真实对局采样）**：
  1. 爆破模式两名进攻 AI 在通道口对向顶死 29~39 秒（位置仅差 0.5m，`moving=true`、路径存在，零位移）；
  2. 生化模式两只僵尸叠在同一点（0.23m）原地互顶 5 秒以上；
  3. 爆破 AI 到达 `_demoSpot` 后 `path=null / moving=false` 原地静默 4~8 秒，换点又常抽到脚下附近同一个点；
  4. `stepMove` 在距航点 0.02~0.12m 处被 `moveOk` 拒绝时既不会走 `d<0.02` 的自动 shift，也不会脱困，永久站桩。
- **本批改动**：
  - `js/game.js#separateAgents`：AI-AI 都在沿路径行进时不做横向分离推挤——由仅 `escort` 放宽到全部非经典模式（extMode / brawlMode / bioMode），玩家不参与豁免。
  - `js/game.js#stepMove`：贴脸航点（`d<0.12`）被挡时立刻丢弃该死点并在下一帧接续后续航点。
  - `js/modes/demolition.js`：`pickSpreadSpot` 对距当前站位 `<1.8m` 的候选降权 5.5，避免「换点换在原地」；架点刷新周期 3.5~6.7s 缩短为 2.2~4.4s。
- **读数变化**：`index.html` 资源串 → `20270102g`；同条件复测爆破 80s：对局中段 4s+ 站桩日志从 7~9 条降到 4 条，且「到位后静默架点」全部消失（剩余为个别人机在路线中段短暂受阻 4s 后恢复，继续观察）。

## [返航录V4.9 · 建制军 / 蓝队配色恢复蓝色（热点占领与结算不再显灰）] — 2027-01-01

- **依据**：用户裁定 —— 热点占领模式与结算界面里「建制军」应是蓝色而非灰色；尤其热点占领时，建制军占领热点的颜色和「无人占领」的灰色完全一样，无法区分归属。
- **根因**：V4.9 压灰阶段把蓝队语义色误并入中性灰阶 —— `js/modes/control.js#ctrlColor('human')` 与 `('empty')` 都返回 `SKPal.n250`；HUD 顶部「建制军 N」文字与它的比分条、状态提示行同样用 `SKPal.n250`；`js/view/render.js` 排行榜阵营列、雷达热点指针、小地图队友点也用 `n250/n300`；结算页 CSS `#end .end-sc-blue` 用 `--n-250`；`css/tokens.css` 的 `--team-blue` 组为灰钢蓝 `#5E7E9A / #A9BDD0`。
- **本批改动**：
  1. **色板新增蓝队语义色（`js/engine/palette.js`）**：`teamBlue #5AA9FF`、`teamBlueBright #A8D2FF`、`teamBlueDim #3E7BB8` 与半透明助手 `teamBlueA(a)`（`rgba(90,169,255,a)`，与原有热点填充色同源）。
  2. **热点占领（`js/modes/control.js`）**：`ctrlColor('human')` → `SKPal.teamBlue`（`empty` 保持 `n250` 中性灰，与占有色明确区分）；`ctrlFill('human')` 改用 `SKPal.teamBlueA(0.14)`；HUD 首行「建制军 比分」文字与左半比分条改 `SKPal.teamBlue`；实时状态行「◆ 建制军控点 +1/s」改 `SKPal.teamBlue`（争夺中沙金 / 反叛军红 / 无人占领保持灰）；`scoreMeta` 的 `campCol` 改 `teamBlue`。
  3. **通用画布（`js/view/render.js`）**：排行榜/结算表阵营列（热点争夺、爆破的「建制军」）→ `teamBlue`；战术雷达外溢热点指针 `hot.controller==='human'` → `teamBlue`；小地图友方点（`iff.kind==='ally'`）→ `teamBlue`。
  4. **CSS 令牌与结算（`css/tokens.css` / `css/screens/templates.css`）**：`--team-blue #5A9FE0`、`--team-blue-bright #A6CFF7`、`--team-blue-bg rgba(90,159,224,.14)`、`--team-blue-bg-sel rgba(90,159,224,.26)`、`--team-blue-line rgba(90,159,224,.72)`；`#end .end-sc-blue` 由 `var(--n-250)` 改 `var(--team-blue-bright)`（两处规则）。
  5. 资源串 `index.html` 版本 `20270102e → 20270102f`。
- **读数变化**（2027-01-01）：`node --check` 三个改动 JS 通过；`npm run ui:lint` PASS（0 违规）；`npm run check:weapons` 85 PASS / 0 FAIL；`npm run smoke:modes` 59 PASS / 0 FAIL；`npm run plate:check` 通过。
- **下一批立项依据**：① 其余「矫枉过正」界面点（过亮遮罩/按钮底/深色面板反差）待逐页无头截图定位；② 绊雷 / 凝墙仍 `status: pending` 未接入局内；③ 人物持枪动作表现未彻底优化。

## [返航录V4.9 · 出征按钮文字修复 / 博士对机枪 25% 减伤 / 地图场景色调大幅回调] — 2027-01-01

- **依据**：用户裁定 —— ① 选模式页「立即出击」方框文字消失，必要文字表述必须保留；② 护送模式中博士对机枪（LMG）有 25% 减伤；③ 地图整体色调被压得太灰暗、信息难辨，需大幅回调。
- **本批改动**：
  1. **出征按钮文字修复（`css/lobby.css`）**：V4.9 令牌迁移时 `#pick #lobby-pop-config .cfg-launch-btn` 规则内出现重复 `background-color`，后写的深色 `--n-850` 覆盖了实心沙底 `--cta-accent`，而文字色 `--cta-ink` 仍是深色导致「立 即 出 击」不可见。删除被覆盖的重复深色底，恢复实心 `--cta-accent` 底 + `--cta-ink` 反字（hover `--cta-accent-hi`），并清理 `.launch-cta`、`.cfg-launch-btn[disabled]` 等同类重复背景声明；无头实测按钮 `color rgb(20,22,26)` / `bg rgb(196,180,151)`、可见宽 635×56。
  2. **博士对轻机枪减伤 25%**：`js/ai/sanity.js#MODES_EXT.escort` 新增 `vipLmgDamageTakenMul: 0.75`；`js/game.js#applyBrawlBulletHit` 在爆头倍率之后、护盾/护甲吸收之前，若 `tg._isVip && G.extMode==='escort' && bulletObj.weaponId==='lmg'` 则 `bDmg = max(1, round(bDmg*0.75))`；`js/ai/bot-alert.js#blindBurst` 盲射子弹补传 `weaponId: res.weaponId || 'rifle'`（避免盲射机枪丢失武器标识）。`tests/weapon-systems-check.cjs` 增断言（85 项）。
  3. **地图场景色调大幅回调（`js/engine/palette.js` → `window.SKPal`）**：CSS 界面令牌（弱白炭黑）保持不动，仅 JS 画布/场景色板恢复鲜亮口径 —— 中性灰阶改为偏冷亮钢白（`n000 #FFFFFF … n100 #EEF3F8、n150 #DCE6F0、n250 #A9BACB、n300 #8FA3B6、n600 #354656、n900 #0E151B、n1000 #06080C`）；行动金 `sand #EDBB63 / sandBright #FFD98A`；警示红 `red #F0645A / redBright #FF9C93`；治疗绿 `green #52D08B / greenBright #8FF0BE`；护盾蓝 `armor #62B8EE`；透明助手 `sandA/redA/greenA/armorA/inkA` 同步。JS 中 118 处 `rgba(196,180,151,…)` 同步到 `rgba(237,187,99,…)`（15 个文件）。地图底图、角色标记/名条、血条、任务图标、特效、小地图、大厅船体图、小游戏强调色统一受益。
  4. **派生/资源**：`tests/plate/panel-fix.plate.json` 随新 `SKPal` 重建；`index.html` 资源版本串统一 `20270102c`。
- **读数变化**（2027-01-01）：无头实测护送模式（`SKV3._t` 固定博士与射手 0.9m 对射、攻击方无敌）：机枪对博士单发 **22→17**（`round(22×0.75)`，4 发 68 伤、5 发 85 伤），步枪单发 **20**、冲锋枪单发 **17**（未受减伤）；`npm run check:weapons` → **85 PASS / 0 FAIL**；`npm run ui:lint` → PASS 0 违规；`npm run smoke:modes` → 59 PASS / 0 FAIL；`node tests/ui-e2e-audit.cjs` → 84 通过 / 0 失败；`npm run plate:check` → 0 错误；回调后实测截图 `tests/screenshots/tokens-v49/04-control-vivid.png`、`05-trio-vivid.png`、`06-escort-vivid.png`、`07-cfg-launch-fixed.png`，`pageerror 0`。
- **下一批立项依据**：① 若博士对机枪减伤需在结算/受击反馈中显式标注，可在命中飘字追加「机枪减伤」；② 小地图/场景中仍有部分写死的 rgba 蓝灰底色（如雷达房间底 `rgba(56,71,90,.90)`），可按需继续提亮；③ 界面 CSS 仍走低饱和弱白，如玩家觉得 UI 与场景反差过大，可只调 `--tex-steel-tint` 与强调色。

## [返航录V4.9 · 人物放大 1.0 / 倒地同模型 / 界面灰暗度二次回调] — 2027-01-01

- **依据**：用户裁定 —— ① 人物显得太小，视觉放大倍数定为 **1.0**（原 0.84）；② 被击倒时突然变成另一个人物模型；③ 前端界面整体灰暗度再做一定幅度回调。**持枪换贴图（机枪等按武器 1:1 裁切叠加）经用户看样张后判定不可接受，本轮搁置**（样张与参数脚本留在 `.workbuddy/hold-preview/`，未进游戏代码）。
- **本批改动**：
  1. **人物视觉放大 `AGENT_SPR = 1.00`（`js/view/render.js`）**：站立持枪 `rw = AGENT_SPR*VIEW.s`（0.84→1.00，可见身高约 0.93s→1.10s，+19%），`rh` 随比例；非持枪模型 `_w = 1.08*(AGENT_SPR/0.84)*VIEW.s` 同步；血条/名条 `topY` 系数、`getWeaponMuzzleWorld` 枪口 OFF、倒地标记圈与名牌距离同步乘 `AGENT_SPR_K=1.00/0.84`。碰撞半径 `SKGeo.AGENT_R=0.30m` 与相机米宽 `VIEW_TILES=21` 未动（平衡/寻路/视野不变）。
  2. **倒地不再换模型（`js/view/render.js#drawAgents` 倒地分支）**：倒地/阵亡优先绘制站立同一张四向持枪表 `crewHoldSheetOf(G,a)`（按当前 `aim/dirAng` 选行 `crewHoldRowOf`），尺寸同站立 `AGENT_SPR*VIEW.s`、宽度/比例与四向帧一致；仅当该角色不是持枪模型（异形 / 生化异形 / 护送博士）或四向表未加载时才回退旧 `cr_` 行走图。修复“站着是深蓝迷彩持枪、倒地秒变另一套人物”的跳变。
  3. **界面灰暗度二次回调（`css/tokens.css`，唯一色源）**：中性灰阶整档提亮（`--n-1000 #0E1217`、`--n-950 #151A20`、`--n-900 #1C2229`、`--n-850 #232A32`、`--n-800 #29313A`、`--n-750 #303841`、`--n-650 #414850`、`--n-300 #A9ACB0`、`--n-100 #F4F4F2` 等，约 +8~12 亮度）；遮罩组减淡（`--veil-soft 0.45`、`--veil-mid 0.66`、`--veil-strong 0.82`、`--panel-tint 0.76`、`--cfg-veil-soft 0.42`、`--cfg-veil-strong 0.78`、`--cfg-vignette-dark 0.84`）；`--tex-steel-tint #90969E → #A6AEB8`（钢板纹理合成色约 `rgb(38,41,42)`）；`index.html` `theme-color` 改 `#151A20`。画布色板 `js/engine/palette.js` 维持上轮鲜亮口径不动。
- **读数变化**（2027-01-01）：`npm run ui:lint` PASS 0 违规；`npm run check:weapons` 85 PASS / 0 FAIL；`npm run test:ui` 84 通过 / 0 失败；`npm run smoke:modes` 59 PASS / 0 FAIL；`npm run plate:check` 0 错误；无头令牌抽检（1920×1080）→ 设置/反馈页满屏、主按钮 `rgb(196,180,151)` + 反字 `rgb(20,22,26)`、`pageerror []`；无头实测 `brawl` 模式强制一名人类野外倒地：倒地者与站立者同为深蓝持枪四向模型（截图 `.workbuddy/hold-preview/check_brawl_down.png`），未再切换 `cr_` 行走图。
- **遗留/下一批**：① 持枪贴图按武器替换已搁置（需更干净的独立四向素材才可重提）；② 倒地尺寸/姿态若需再调，只改 `AGENT_SPR` 与倒地 rotate 参数即可。

## [返航录V4.9 · 护送模式博士对机枪减伤提高到 50%] — 2027-01-01

- **依据**：用户裁定 —— 护送模式对机枪限制进一步加大，博士对机枪（LMG）减伤提高到 50%。
- **改动**：`js/ai/sanity.js#MODES_EXT.escort.vipLmgDamageTakenMul` `0.75 → 0.50`；`js/game.js#applyBrawlBulletHit` 默认兜底同步 `0.50`（爆头倍率之后、护盾/护甲吸收之前，`bDmg = max(1, round(bDmg*0.50))`）；`tests/weapon-systems-check.cjs` 断言改为 `[0.5, 3000]`（项名「护送博士对轻机枪减伤 50%」）。
- **读数**：轻机枪对博士单发 **22 → 11**（4 发 44 伤、5 发 55 伤）；步枪单发 20、冲锋枪单发 17 不变；`npm run check:weapons` 85 PASS / 0 FAIL；`index.html` 资源版本串 `20270102e`。

## [返航录V4.9 · 冲锋枪削弱（3.5m / 7m / 25 发）与令牌压灰回调] — 2027-01-01

- **依据**：用户裁定 —— ① 削弱冲锋枪：第一段优势距离 4m→3.5m、第二段 8m→7m、弹匣 30→25；② 上一批令牌收口后部分页面压灰偏狠，做小幅回调。
- **本批改动**：
  1. **冲锋枪数值（`js/ai/sanity.js#WEAPON_ECON.primaries.smg`，玩家/AI 同源）**：`halfDmgDist 4.0→3.5`；`falloffBands` 改 `3.5m(1.0) / 7m(14/17) / 15m(7/17)`（满伤 17 / 中段 14 / 末段 7，`maxDist 15m` 不变）；`magMax 30→25`、`reserveStart 30→25`、`ammoPackGain 30→25`（与其它主武器「弹药包=1 个弹匣」口径一致），备弹上限 120 不变；`role` 改「0–7m 房区跑打」。
  2. **文案/测试**：`js/ui/armory.js` `BEST_DIST.smg 4→3.5`、`ROLE_TIPS.smg` 改写为「0–7m：3.5m 内 17 伤，3.5–7m 14，7m 后衰减至 7；25 发弹匣」；`tests/weapon-systems-check.cjs` 三处断言同步（弹药 25/120、衰减采样点 `3.5/4/7/8/12m`、初始化 `25/25/120`）。
  3. **压灰回调（唯一色源 `css/tokens.css` + `js/engine/palette.js` 同步）**：
     - 中性灰阶整体提亮一档：`--n-300 #8F9296→#A1A4A9`、`--n-400→#7B7E83`、`--n-450→#6D7075`、`--n-650→#383C42`、`--n-750→#262A2F`、`--n-850→#1A1D21`、`--n-950→#0F1114` 等；弱白主文字 `--n-100→#F1EFEA`。
     - 哑光沙/语义色同步提亮：`--sand #B8A88A→#C4B497`、`--sand-bright→#DDD0B6`、`--red→#C06666`、`--green→#77AB84`、`--armor-blue→#6B9BC2`；全部半透明 `rgba()` 基色在 CSS/JS 中一并对齐（148+ 处）。
     - **根治钢板纹理页压到近黑**：实测 `assets/ui/panel-steel-bg.webp` 平均色仅 `(59,60,58)`，与旧底色 `#2F3134` multiply 后只有 `rgb(14,15,16)`；`--tex-steel-tint` 改 `#90969E`，相乘后约 `rgb(33,35,36)` 的深炭钢板纹理（settings / feedback / replay / tutorial / 会议 / 监控 / 结算 / 探险 / 小游戏面板同步生效）。
     - `index.html` `theme-color` 随 `#0F1114`。
  4. **派生数据**：`tests/plate/panel-fix.plate.json` 随 `SKPal` 新色值 `npm run plate:build` 重建。
- **读数变化**（2027-01-01）：`npm run ui:lint` → PASS 0 违规；`npm run check:weapons` → 84 PASS / 0 FAIL；`npm run plate:check` → 0 错误；`npm run test:ui` → 84 通过 / 0 失败；`npm run smoke:modes` → 59 PASS / 0 FAIL；无头令牌抽检（1920×1080）→ 设置/反馈页满屏、主按钮 `rgb(196,180,151)` + 反字 `rgb(20,22,26)`、`pageerror []`；设置页背景合成色由 `rgb(14,15,16)` 回调到约 `rgb(33,35,36)`。
- **下一批立项依据**：① 若 SMG 仍需调整，可继续看 `AI_ADS.forWeapon('smg')` 与 `ai-tactics` 权重；② 出征配置页右侧与底部留白仍偏多，可做信息填充；③ 钢板纹理底色已改浅灰基色，若后续新增非纹理面板引用 `--tex-steel-tint` 作纯色底需改走 `--n-850`。

## [返航录V4.9 · 前端令牌收口（CSS/HTML/JS 裸色值清零 · 画布色板 · 小游戏 CSS 外置 · JS 内联样式清退）] — 2027-01-01

- **依据**：延续《Returnlog Anti Slop Frontend Skill》第二批 —— 收口「令牌层之外禁止裸色值」「禁止 CSS 塞进 JS 字符串」两条红线，并把残留的亮金/高饱和画布色统一收敛到低饱和哑光沙/炭黑体系。
- **本批改动**：
  1. **令牌真源重写（`css/tokens.css`）**：新增中性灰阶 `--n-000…--n-1000`（炭黑→弱白，唯一中性色源）、哑光沙族 `--sand*`、语义红/绿/护盾蓝族、叠层透明度令牌；历史令牌（`--bg-* / --bronze-* / --holo-* / --steel-* / --team-*`）全部降为别名指向同一套色值；钢板纹理压暗底色统一 `--tex-steel-tint #2F3134`。
  2. **全站 CSS 裸 hex 清零**：`css/{armory,lobby,mobile}.css`、`css/screens/{game,templates,tutorial,backpack}.css` 共 170 个唯一色值 / 588 处十六进制 → `var(--token)`（`scripts/tokenize-colors.cjs`）；主行动按钮统一为实心 `--cta-accent` + `--cta-ink` 反字；`index.html` 删除全部内联 `style`（设置下拉 → `.set-sel`、反馈行距 → `.fb-row-gap`），`theme-color` 改 `#0D0E10`。
  3. **画布/JS 色板（新增 `js/engine/palette.js` → `window.SKPal`）**：与 `tokens.css` 同值的 37 个色常量 + `sandA/redA/greenA/armorA/inkA/whiteA` 透明助手；`index.html` 在 `version.js` 之后第一时间加载；`js/**` 共 937 处独立引号 hex → `SKPal.*`，144 处旧金色 `rgba()` 基色重映射为沙/红/绿同族；`js/data/weapon-art.js`、`js/engine/tactical-gadgets.js` 加 Node 单测 `require` 兜底。
  4. **小游戏 CSS 外置**：`js/t2/minigame.js` 内联 `const CSS = …`（225 行）整体外置为 `css/screens/minigame.css` 并由 `index.html` 引用；渐变→纯色、box-shadow 发光清零（`mgpulse/mgRedPulse` 改边框明度脉冲）、圆角钳到 2px、亮金/青/紫→沙色/语义色/中性灰；多拉杆舞台内联 `cssText` → `.mlev-*` 样式类。
  5. **其余 JS 内联样式清退**：`js/ui/tutorial.js`（14 处 `style="…"` → `.tg-*` 样式类，落入 `css/screens/tutorial.css`）；`js/modes/expedition.js` 遗物三选一 → 新增 `css/screens/expedition.css`；`js/modes/demolition.js` C4 终端小窗、`js/engine/assets.js` 贴图重试条、`js/game.js` FPS 浮层 → `css/screens/templates.css`；`js/view/hud.js` 商店锁定态内联色 → `.tac-buy-btn.is-locked`；注释里的 hex 改令牌口径。
  6. **门禁升级**：`scripts/ui-lint.py` 新增「禁止裸十六进制色值」规则（豁免 `tokens.css` / `palette.js`，`meta theme-color` 特判）；`scripts/ui-lint-all.cjs` 改为递归扫描 `js/**` 全部脚本（此前不含 `js/t2`、`js/game.js` 等）；新增 `scripts/ui-token-probe.cjs` 无头令牌抽检；`tests/plate/{validate,build}.cjs` 与 `tools/plate-overlay.cjs` 的 vm 沙箱先装载 `palette.js`；`tests/plate/panel-fix.plate.json` 随新色值 `npm run plate:build` 重建；`index.html` 资源版本串统一 `20270102b`，新增 `minigame.css / expedition.css / palette.js` 引用。
- **读数变化**（2027-01-01）：`npm run ui:lint`（CSS + index.html + 递归 js/**）→ **PASS 0 违规**（含裸 hex 新规则）；`npm run check:weapons` → 84 PASS / 0 FAIL；`npm run plate:check` → 0 错误；`npm run smoke:modes` → 59 PASS / 0 FAIL；`node tests/ui-e2e-audit.cjs` → 84 通过 / 0 失败；无头令牌抽检（Edge 1920×1080）→ `#settings .sc` / `#feedback .fc` 均 1920×1080 铺满、主按钮 `rgb(184,168,138)` + 反字 `rgb(20,22,26)`、`pageerror []`；`css` 变量定义审计 192 个令牌仅 `--cd-deg`（JS 运行时注入）非常量。
- **下一批立项依据**：① `js/game.js` / `lobby-walk.js` / `home.js` 仍有内联 `style.cssText` 与 canvas 绘制色参数，可继续迁至 `SKPal` 与 `.css` 类；② `home.js` 模式卡 `acc` 强调色仍为逐卡硬编码色值，可统一收敛到 `SKPal` 语义槽；③ 设置页 1080p 下信息集中在顶部约 1/5 高度，可按「左侧分区导航 + 右侧分组双列」重构填满视口。

## [返航录V4.8 · 复活背包按 B 弹出 / 积分商城三件套与护甲板 / AI 战术选枪与同规则购买] — 2027-01-02

- **依据**：用户本轮四项裁定 —— ① 阵亡复活期不再自动弹出背包，仅按 B 主动打开；② 积分商城改三件套（两个弹匣 100 / 伤害+战术道具各补 1 件 100 / 护甲板 +15 不可回复护盾 100，最多 2 层，血条显示蓝色段）；③ 每次复活按背包各持 1 件伤害道具与战术道具；④ AI 按战术选枪、按战局加权购买、与人类同规则使用积分/投掷物/换包并随机应变。
- **本批改动**：
  1. **背包弹出**：`js/view/backpack-overlay.js#sync` 删除阵亡倒计时自动 `show(G)`；阵亡期按 B 才打开（`deadNoAuto.open=false` / `deadAfterB.open=true` 实测）。
  2. **积分商城三件套**：`SKSanity.WEAPON_ECON.shop` / `SKWeaponEcon.DEFAULT_CFG.shop` 改为 `magPackCost 100 / magPackCount 2 / supplyCost 100 / armorCost 100 / armorPerPlate 15 / armorMaxPlates 2`；`SKWeaponEcon` 新增 `buySupplies`（伤害+战术各 +1，各上限 2）、`buyArmor`（护甲 +15，最多 30）、`armorCfg / getArmor / ensureArmor / resetArmor / absorbArmor / initBagThrowables`；`buyAmmo` 改为两弹匣（+2×弹匣容量，溢出填当前弹匣）。
  3. **护甲板**：`js/game.js` 子弹/刀击/飞刀、`js/modes/control.js#applyThrowableDamage`、`js/modes/demolition.js` 火池与爆炸、`js/modes/boss.js` 头目伤害全部接入 `absorbArmor`（先扣护甲，不可回复，复活清零，保护期换包保留）；HUD 血条右端追加蓝色护甲格（`hud.js` `armor` pips），角色头顶血条右侧延展蓝色护甲段（`render.js` `armW`）。
  4. **复活投掷物规则**：`initBagThrowables` 在每次复活/回合开局按背包 `_lethalId` + `_tacticalId` 各给 1 件；`control.js#resetCombatStats`、`demolition.js` 回合重置、`backpack-overlay.js#switchThrowToBag` 同步改走该入口。
  5. **AI 战术化**：新增 `js/ai/ai-tactics.js`（`SKAiTactics`：`primaryScores / pickBag / pickThrowType / chooseShopAction / maybeSwapBag`）；`MERIT.aiArsenal` 默认改 `true`，`applyToAgent` 对 AI 走 `pickBag`（职责倍率 + 队伍射程互补 + 热点态势 + 个人偏好，每次复活换包）；`rollAiLoadout` 过滤 `pending` 道具。
  6. **AI 购买/道具/换包**：`js/ai/bot-base.js#tickWeaponEconAI` 非生化段改为 `chooseShopAction` 加权选品（缺弹/缺道具/护甲层/职责/敌火）+ `buyAmmo / buySupplies / buyArmor` 同价扣费 + 保护期 `maybeSwapBag`；`base-move.js` 回退决策同步；`control.js#aiTick` 投掷前用 `pickThrowType` 按实有道具与态势动态切换 `_throwType`。
  7. **文案/门禁/文档**：`game.js` `quickBuyWeaponEcon` 与 Z/X/C 键位映射、toast 价格文案；`hud.js` 商店三按钮与 `_setBuyBtnLabel`；`templates.js` 商店静态标记 + `templates.css` `.tac-hp-pip.armor` 蓝色样式；`tests/weapon-systems-check.cjs` 更新为 84 项（新增 AI 战术选枪、复活双道具、两弹匣、道具补齐、护甲板/吸收/AI 选品断言）；`docs/WEAPON-SYSTEMS-V44.md`、`index.html` 版本串 `20270102a`、`assets/MANIFEST.json` 同步。
- **读数变化**（2027-01-02）：`node tests/weapon-systems-check.cjs` → 84 PASS / 0 FAIL；`npm run ui:lint` → PASS 0 违规；`npm run t3:check` → PASS 7 / WARN 5（存量）/ FAIL 0；无头探针（Edge 1280×720，control）：阵亡 `open=false`、按 B `open=true`；`Z` 400→300 积分备弹 +40、`X` 200 道具 1→2/1→2、`C` 100 护甲 15/1 层 → 再购 0 积分护甲 30/2 层且 `bluePips=2`；AI 16s 内主武器分布 `{rifle,smg,lmg,shotgun,dmr}` 全谱、`buyAmmo/buySupplies/buyArmor` 均发生、`pageerror []`；按用户要求未跑 Monte Carlo / 完整对局模拟。
- **下一批立项依据**：① 若需 AI 在 bio 模式也用三件套，需把生化商店与常规商店合并；② 护甲板在 escape 等低血量上限模式已禁用（`mode_unsupported`）；③ AI 换包目前限 control/demolition 保护期，可扩展到 brawl/bio 复活保护窗口。

## [返航录V4.7 · 前端反 AI 味与全屏重构第一批（CSS 外置 / 全屏硬边壳子 / 低饱和弱白令牌）] — 2027-01-01

- **依据**：用户提供《Returnlog Anti Slop Frontend Skill》，要求全站前端按「低饱和弱白 / 炭黑硬边工业 / 100% 全屏」红线重构并以 `scripts/ui-lint.py` 0 违规验收。
- **设计确认**：① 涉及 `index.html`、`css/*.css`、`js/ui/{templates,tutorial,armory,home,lobby-walk}.js`、`js/view/{backpack-overlay,render,player-cd-rings}.js`、`js/modes/*.js`；② 删除 `index.html` 内联 `<style>`、`templates.js` CSS 常量与 `game.js` 运行时 `<style>` 注入、`tutorial.js` / `backpack-overlay.js` 的 JS 样式注入；③ 统一全屏壳子：`100vw × 100dvh`，顶栏 + 主区（100% 铺满多栏）+ 底栏，取消所有居中窄弹窗与局促内部滚动框。
- **本批改动**：
  1. **CSS 外置**：`index.html` 内联样式 → `css/screens/game.css`；`templates.js` 运行时注入样式 → `css/screens/templates.css`；`tutorial.js` → `css/screens/tutorial.css`；`backpack-overlay.js` → `css/screens/backpack.css`；`index.html` 统一 `<link>` 引入 4 个新样式表（含版本串 `20270101b`），`game.js` 删除 `#v3-style` 注入。
  2. **令牌收敛**：`css/tokens.css` 把 `--cta-accent` 由 `#E2AE55` 收敛为砂岩 `#B8A88A`，新增 `--accent-sand / --sem-up / --sem-down / --line-subtle / --line-strong`；全站 `#E2AE55 / #F59E0B / #60A5FA / #7CC0FF / #FF8075 / #38BDF8 / #BAE6FD / #FACC15` 等亮色统一替换为炭黑体系中性色或语义色（JS 画布颜色同步替换）。
  3. **全屏化**：`#tut-guide-modal/.tg-card`、`#feedback/.fc`、`#replay/.rp-card`、`#settings`（左分类右双列）、通用 `#body/#pipe/#sabot/#pause` 的 `.ov/.card`、`#meet/.mtg`（三栏铺满）、`#cam/.cam-panel`（顶栏+全宽监控画面+底栏）、`.wheel-card`（全屏径向轮盘）、`#pick .minimap-panel`、`#pick .pop-frame`、`#lobby-pop-config` 旧二级弹层、探索遗物弹窗全部改为 `100vw × 100dvh` 全屏；`.dlg-frame` 放宽至 `min(1180px, calc(100vw - 32px))`；`mobile.css` 手机卡片同步全屏。
  4. **去渐变/去阴影/去毛玻璃/硬边圆角**：全站 `linear-gradient / radial-gradient / repeating-linear-gradient` 装饰性渐变改为纯色 + `background-blend-mode: multiply` 保留 `panel-steel-bg.webp` 金属肌理；`box-shadow` 归零（表格高亮改用 `border-left`）；`backdrop-filter: blur()` 删除；`border-radius >= 4px / 50% / 999px` 统一 0–2px；媒体查询改用 `(width <= Npx)` 范围语法，避免被窄弹窗规则误判。
  5. **门禁**：新增 `scripts/ui-lint.py`（规范原文 8 条规则）与 `scripts/ui-lint-all.cjs` 运行器，`package.json` 增 `npm run ui:lint`；`assets/MANIFEST.json` 刷新。
- **读数变化**（2027-01-01）：`npm run ui:lint`（全站 CSS / index.html / JS 共 40+ 文件）→ **[PASS] 0 违规**；`node tests/weapon-systems-check.cjs` → 72 PASS / 0 FAIL；`npm run t3:check` → PASS 7 / WARN 5（存量）/ FAIL 0；`node tools/asset-guard.cjs` → PASS；无头实机（Edge 1280×720）：`#pause .card`、`.wheel-card`、`#meet .mtg`、`#cam .cam-panel` 均 1280×720 铺满，`#tut-guide-modal .tg-card` 1280×720，`#sk-backpack` 1280×720，`pageerror []`。
- **下一批立项依据**：① 复盘/设置/反馈/监控/HUD 的内部信息层级可继续按「顶栏 48 / 底栏 52 / 多栏」细化（本批先完成结构全屏与违规清零）；② `lobby-walk.js` 场景内 HUD 与 `game.js` 中少数内联 `style.cssText` 可继续抽离到 `css/screens/*.css`；③ 若后续新增页面，须先按 `ui-screen` 壳子落位并过 `npm run ui:lint`。

## [返航录V4.7 · 左轮全数值解锁 + 720×422 高清左轮主图] — 2027-01-01

- **依据**：用户提供左轮高清透明成品图并要求「把左轮的所有数值系解锁」，明确不进行对局模拟。
- **本批改动**：
  1. **美术**：新增 `assets/weapons/revolver.webp`（720×422 RGBA 透明底、枪口朝 +X），`js/data/weapon-art.js` 左轮槽位移除 `reserved: true`，`hRatio` 0.62 → 0.59，锚点按新图实测更新（`muzzle 0.985/0.26`、`sight 0.47/0.10`、`grip 0.14/0.72`、`stock 0.04/0.60`、`eject 0.40/0.40`）。
  2. **数值解锁**：`js/ai/sanity.js` 左轮 `status: 'reserved' → 'active'`、补 `role: '12–20m 高伤单发'`、`activeSecondaries: ['pistol', 'revolver']`；左轮真源数值保持 5 发 / 55 伤 / 0.80s 间隔 / 2.0s 换弹 / 12m 全额 · 12–20m ×0.818 / ADS 散布 ×0.40 / 开火 -15% 滞留 0.30s。
  3. **副武器取值修正**：`js/engine/weapon-economy.js` 新增 `getSecondarySpec(G,a)` 并导出；`initAgent` 弹匣、`consumeShot` 的 `fireInterval / dmg`、`pickupAmmoPack` 与 `refillBioHuman` 的副武器补满全部改按当前副武器真源取值（原硬编码 `cfg.pistol` 会让左轮误用沙鹰 4 发 / 35 伤 / 0.34s）。
  4. **文案 / UI**：`js/ui/armory.js` 左轮 ROLE_TIPS 改写为现役射程与衰减口径（去除「草案搁置」）；`js/view/backpack-overlay.js` 左轮副武器说明为「高单发重击 · 5 发弹匣」。
  5. **门禁**：`tests/weapon-systems-check.cjs` 两条左轮断言改为「启用 + 12/20m 衰减 55/55/45/45」与「左轮可选并入包」；`docs/WEAPON-ART-SLOTS.md` / `docs/WEAPON-SYSTEMS-V44.md` 同步；`index.html` 相关脚本版本串升 `20270101g`；`assets/MANIFEST.json` 刷新。
- **读数变化**（2027-01-01）：`node tests/weapon-systems-check.cjs` → 72 PASS / 0 FAIL；`npm run t3:check` → PASS 7 / WARN 5（存量）/ FAIL 0；`node tools/asset-guard.cjs` → PASS（发布包 348 文件 / 47.04 MB）；无头探针（Edge headless，`file://?index.html?test`）：左轮 `status=active`、`activeSecondaries=[pistol,revolver]`、`SKWeaponArt.getSlot('revolver').assetState=ready`，演习仓装备左轮成功且无「草案 / 搁置」文案，靶场切左轮读数 `5 / ∞`、12m ×1，`pageerror []`；按用户要求未运行 Monte Carlo / 对局模拟。
- **下一批立项依据**：左轮 0.80s 单发间隔下 100 HP 需 2 发（TTK 0.80s），如需与沙鹰 35 伤 4 发形成更清晰分工，可在实机试射后再调 `fireInterval / adsMoveMul`。

## [返航录V4.7 · V4.4+ 正式收口：五主武器 / 战备演习仓 / 背包制道具 / 文案对齐与稳定性修复] — 2027-01-01

- **依据**：用户要求「把该项目上传 GitHub 并升版本号为 v4.7」；本版将 2027-01-01 同日五批 V4.4+ 改动（前置真源 / 演习仓与靶场 / 美术与开火精灵 / 演习仓改版 / 人机卡死修复 / 文案与物品对齐）正式收口为 `返航录V4.7`，版本真源三处同步。
- **版本变更**：`js/config/version.js#SKConfig.version` → `返航录V4.7`（build `2027-01-01`）；`package.json` `version: 4.7.0` / `gameVersion: 返航录V4.7`；`CHANGELOG.md` 版本口径同步；`index.html` 标题 / meta / data-version、`README.md`、`AGENTS.md`、`js/main.js` 兜底串同步。
- **本版内容**：V4.4+ 五主武器（突击步枪 / 冲锋枪 / 双管霰弹枪 / 轻机枪 / 连狙）+ 沙鹰现役 / 左轮草案、5 套 4 槽战备背包与功勋解锁、战备演习仓与实弹靶场、开火精灵分型 / 抛壳 / 后坐、击杀播报武器识别、凝墙 / 绊雷引擎（`status:'pending'`，局内暂未开放）、HUD 动态名称与商店键位（Z / X / C）、文案与物品描述全量对齐、人机卡死修复。
- **读数变化**（2027-01-01）：`node tests/weapon-systems-check.cjs` → 71 PASS / 0 FAIL；`node tests/check-t3.cjs` → C8 版本真源三处一致（返航录V4.7）；`node tests/smoke-modes.cjs --games 1 --sec 20` → PASS 46 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-plate-check` → 83 / 0；`node tools/asset-guard.cjs` → PASS。
- **下一批立项依据**：见上批（凝墙 / 绊雷局内接入、AI 武器池放开、文案一致性断言）。

## [返航录V4.3.4 · V4.4+ 第五批：文案与实际物品描述全量对齐（待接入道具收口 / HUD 动态名称 / 数值与命名统一）] — 2027-01-01

- **依据**：用户要求「定位文案与实际物品描述不符的所有问题」并「全面修复」；不升版本号，续接同日四批。
- **本批改动**：
  1. **凝墙 / 绊雷收口为「引擎就绪 · 局内暂未开放」**：`js/ai/sanity.js` 给 `ITEM_SLOTS.tacticals.wall` / `ITEM_SLOTS.lethals.tripmine` 增 `status:'pending'`；`js/engine/loadout.js` 增 `isPendingItem`，`setBagField` 返回 `{ok:false,reason:'pending'}`、`normalize` 回落默认值；`js/engine/weapon-economy.js` 增 `isPendingItem` 并导出，`buyThrowable` 对 pending 返回 `reason:'pending'` 且不扣分；`js/ui/armory.js` 对 pending 道具显示「局内暂未开放 · 引擎已就绪 / 待接入」，点击仅提示不可装配；`js/game.js#tickBullets` 修正 `G.gadgetState` → `G._gadgetState || G.gadgetState`。
  2. **HUD / 商店按钮动态化（`js/view/hud.js`）**：槽位 1/2 按 `SKWeaponEcon.getPrimaryId / getSecondaryId` 读取 `shortName` 与 `SKWeaponArt.getSlot(id).icon`（装备冲锋枪 / 霰弹 / 轻机枪 / 连狙后不再写死「步枪 / 手枪」）；非生化商店按钮改为 `[Z]+10弹`、`[X]当前伤害道具`、`[C]当前战术道具`（名称经 `resolveThrowType` + `THROW_NAMES` 解析），隐藏原 `[V]烟` 按钮（V 在非生化模式为取消投掷）；`js/ui/templates.js` 静态按钮同步为 `lethal / tactical / cancel`。
  3. **武器 / 道具文案与真源对齐（`js/ui/armory.js`）**：沙鹰改「满伤 7.5m / 最大 14.5m（末段 50%）」；连狙改「16m 内爆头 ×2 可一枪倒」并新增通用爆头 ×2 机制条；双管霰弹改「3.5m 外开始衰减，6.5m 后 ×0.333」；凝墙改「成型前受击半伤（步枪 26 发）；成型后近距离 13 发、5–10m 17 发；手雷中心 ×2 两颗中心雷可拆」；`gadgetStats('wall')` 改读真源宽/厚；道具舞台新增「槽位用途：局内按 X / C 商店兑换当前道具，初始携带按模式规则」。
  4. **首页 / 护送 / 生化文案（`js/ui/home.js`、`js/modes/*.js`）**：热点删除过期「枪伤 34 / 每 4 秒回充 1 发」；生化英雄「减速手雷」改「击退手雷」；护送手雷改为「50% 减速 2 秒（击退仅对护卫生效，博士免疫击退）」；护送横幅 / 首页「步枪/手枪」改「主武器/副武器」；`control.js` 键位 tip 与兑换提示改「[1]主武器 [2]副武器」「可按 X / C 花 50 积分兑换」；`js/modes/brawl-bio.js` 烟雾展开后熄灭覆盖范围内燃烧瓶火圈（烟灭火补全至生化）。
  5. **命名统一**：燃烧弹 → 燃烧瓶（`sanity.js` `THROWABLES.molotov`、`weapon-economy.js` `THROW_NAMES`、`throwables.js`、`hud.js`、`home.js`、`control.js`、`demolition.js`、`expedition.js`、`lobby-walk.js`、`render.js` 播报与 `templates.js`）；`demolition.js` 「破片手雷」→「手雷」；击杀播报霰弹枪简称改「双管霰弹」；`secondaries.pistol/revolver` 增 `shortName`。
  6. **杂项修复**：`loadout.itemLabel(id)` 改为按 id 精确取记录（原实现永远返回第一个道具）；`expedition.js` 遗物「战术扩容弹鼓」改「主武器弹匣 +10、备弹 +30（上限 80），手枪弹匣上限 +2 并补满，伤害 +8%」、「战术投掷腰带」改「各 +1 枚」；`README.md` 键位拆「推理模式 / 枪战模式」并补 V4.4+ 战备演习仓说明、修正护送击退口径；`docs/WEAPON-SYSTEMS-V44.md` 同步 pending 口径与 71 项断言；`index.html` 16 个改动脚本版本串升 `20270101d`。
  7. **门禁更新**：`tests/weapon-systems-check.cjs` 将 X/C 购买断言改为燃烧瓶 / 烟雾弹，并新增「绊雷/凝墙待接入不可选」断言（70 → 71 项）。
- **读数变化**（2027-01-01 · Node 自检 / 无头探针 / 门禁）：
  - `node tests/weapon-systems-check.cjs` → **71 PASS / 0 FAIL**；全部改动 JS `node --check` 0 错误。
  - 无头探针（Edge headless，`file://?test`）：`setBagField('lethal','tripmine') / ('tactical','wall')` → `pending / pending`；`itemLabel` 输出 `手雷 / 燃烧瓶 / 绊雷 / 凝墙`；`THROWABLES.molotov.name = 燃烧瓶`；演习仓点击绊雷提示「「绊雷」局内暂未开放（引擎已就绪），暂不可装配」，出战背包保持 `grenade / smoke`；`pageerror []`。
  - `node tests/smoke-modes.cjs --games 1 --sec 20` → PASS 46 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-plate-check` → 83 通过 / 0 失败；`node tests/check-t3.cjs` → PASS 8 / WARN 4（存量）/ FAIL 0；`node tools/asset-guard.cjs` → PASS。
- **下一批立项依据**：① 将 `SKGadgets.deploy / tick / draw / grenadeBlast` 真正接入 `control / demolition / brawl-bio / escort` 的投掷与渲染链路（键位 3 = `_lethalId`、4 = `_tacticalId`），完成后移除 `wall / tripmine` 的 `status:'pending'` 并放开装配 / 兑换；② 若确认保留旧三栏投掷，可把 `LOADOUT.slots` 的 3/4 槽语义在 UI 上进一步简化为「商店兑换槽」；③ 可在 `tests/` 增补文案一致性断言（`ROLE_TIPS` 数字 ↔ `WEAPON_ECON`，HUD 槽位标签 ↔ `_primaryId`），防止再次漂移。

## [返航录V4.3.4 · V4.4+ 第四批：人机偶现卡死修复（贴墙净空吸附错位 / 卡死计时被清零 / 直连兜底穿墙）] — 2027-01-01

- **依据**：用户反馈「人机偶现卡死在角落 / 特定角度直接卡死在原地，一直往前面走但走不动也不改变寻路」；不升版本号，续接同日三批。
- **根因定位**（`js/game.js` · `js/ai/bot-base.js`）：
  1. **A* 起点被吸附到薄掩体另一侧**：角色碰撞半径 0.30m，而 `SKGeo.astar` 用 `nearestFree(起点, CORR_NAV_PAD=0.34)` 吸附起点。角色被滑墙推到「可站（0.30）但不足寻路净空（0.34）」的贴墙带时（探针样本如 map2 `66.62,30.51`：`canStand .30=true / .34=false`，掩体 `transit_platecart` 边缘），吸附点会落到 0.4m 格心（`66.6,30.2`），与角色之间被掩体边隔断 → A* 返回的首航点永远走不到，每帧朝它推进 0 位移；重寻路又从同一位置吸附到同一格心 → 路径完全不变。
  2. **卡死计时被每帧清零**：`walkTo` 入口无条件 `a._stuckT=0`，夜战 AI 每帧调用 `walkTo`（即便命中目标滞后合并提前 return 也已清零）→ `stepMove` 的 0.7 秒卡死兜底从未触发。
  3. **旧兜底无脱困方向**：`stepMove` 卡死分支只做「非法位置拉回 + 对原终点重跑 A*」；位置本来就合法（`moveOk=true`），A* 结果与上一条相同，形成永久冻结（`a.moving=true` 且 path 非空，表现即「一直往前走却原地不动」）。
  4. **bot-base 直连兜底穿墙**：`pathTo` 在 A* 失败时无条件写 `a.path=[[tx,ty]]`（不校验直线可走），控制模式 AI 会直线顶墙/掩体，在斜角处被 `resolveMove` 回滚到原位，同样形成原地卡死。
- **本批改动**：
  1. `js/game.js#stepMove` 新增 `_walkLineOk`（按移动半径每 0.06m 采样可站 + 不跨门）与 `_unstickEscape`（12 向 × 半径 0.16/0.28/0.42/0.58m 采样「直线可达且满足寻路净空 0.34」的脱困点，优先离目标更近者）；卡死 0.7s 后 AI 先置 `a.path=[[脱困点]].concat(新 A*)`（首段不直达则只走脱困点由 AI 下一拍重算），并清 `_failX/_failY`、`_pathCD=0.35`；玩家保留旧兜底。`_stuckT / _unstickN` 仅在真实位移或空路径时归零。
  2. `js/game.js#walkTo` 删除入口 `a._stuckT=0`：卡死计时改由 stepMove 按「是否真的产生位移（≥0.004m/帧）」维护，重寻路频率不再影响脱困判定。
  3. `js/ai/bot-base.js#pathTo` 新增 `_directLineOk` / `_fallbackPath`：A* 失败的直连兜底必须全程按角色半径可站；否则取朝目标 1.2m 内最近可站可达中继点，仍无解则置空等待下次重寻路（不再顶墙）；走廊开口侧中继也校验第二段。
  4. 新增回归探针 `tests/ai-stuck-check.cjs`（`npm run check:ai-stuck`）：固定种子取「贴墙夹缝起点（一半强制 0.30 可站 / 0.34 不可站）+ 普通起点 → 随机终点」，用游戏内 astar 生成路径并逐步驱动 `walkAgent`，断言无「路径非空且连续 ≥26 步（1.3s）零位移」。
  5. `index.html` 中 `js/game.js`、`js/ai/bot-base.js` 版本串升 `20270101c`；`package.json` 增 `check:ai-stuck`。
- **读数变化**（2027-01-01 · Edge 无头 `file://?test`，map2）：
  - 随机贴墙压力（每轮 ~297 组，起点为 `canStand(0.30)` 任意点含贴墙带，astar 路径 + `stepMove`）：修复前 3 轮共 **9 例卡死**（ROUND0 2 / ROUND1 3 / ROUND2 4；样本 `(66.62,30.51)`、`(68.6,19.8)`、`(16.7,20.6)` 等，均满足 `canStand .30=true / .34=false`）；修复后 3 轮共 **0 例**（295+297+298 组，可达率 266→279 / 273 / 279）。
  - 固定种子回归 `npm run check:ai-stuck`：`map=map2 trials=128 wedgeStarts=61 noPath=10 stuck=0 pageerrors=0`，耗时 6.4s，结果 PASS。
  - 实局采样（每 0.3s 记录全员位置，`moving=true && path非空` 且连续 ≥2.0s 位移 <0.02 判卡死）：control 模式 45s → 0 例；切 classic 模式（`setMode('classic')+newGame`，夜战 AI 链路）32s → 0 例；均 0 pageerror。
  - 门禁：`node --check js/game.js js/ai/bot-base.js tests/ai-stuck-check.cjs` 通过；`node tests/weapon-systems-check.cjs` 70 PASS / 0 FAIL；`node tests/check-t3.cjs` PASS 8 / WARN 4（存量）/ FAIL 0；`node tests/smoke-modes.cjs --games 1 --sec 20` PASS 46 / FAIL 0；`node tests/ui-e2e-audit.cjs --skip-plate-check` 83 / 0；`node tools/asset-guard.cjs` PASS。
- **下一批立项依据**：① `_unstickEscape` 目前每 0.7s 才触发一次，可把阈值降到 0.45s 或在 `pathClear` 首次段校验失败时提前触发（需先观测对正常走位的影响）；② `SKGeo.astar` 的起点/终点吸附可改为优先「同连通域最近点」（而非单纯最近格心），从源头减少吸附跨掩体；③ 可在 `tests/ai-stuck-check.cjs` 增补 control/brawl 实局 30s 守护采样（当前实局采样为本次手工探针，未入库）。

## [返航录V4.3.4 · V4.4+ 第三批：战备演习仓反 AI 味改版（低饱和工业风 / 双视图闭环 / 靶场全宽遥测 HUD）] — 2027-01-01

- **依据**：`Fps Armory Ui Design Skill.md`（商业级 FPS 战备/军械库/实弹靶场设计规范与反 AI 味视觉铁律）；不升版本号，续接同日两批。
- **本批改动**（`js/ui/armory.js` 重写 702 行 · `css/armory.css` 重写 238 行 · `js/ui/armory-range.js` · `js/data/weapon-art.js#preview`）：
  1. **视觉令牌全面低饱和中性化**：主底 `#0D0E10` / 面板 `#151719` / 交互块 `#1D2024`（Hover `#25292E`）/ 细线 `rgba(255,255,255,.08)`（激活 .28）；文字 `#EAE8E3 / #8F9296 / #55585E`；全屏仅保留 1 种低饱和战术沙 `#B8A88A` 作选中细线与主 CTA（占比 <5%）；对比差值 `#6B9E78`（增）/ `#B35C5C`（减）；0–2px 直角、无发光 `box-shadow`、无彩色胶囊 Pill、无深蓝 SaaS 底。
  2. **顶层导航合并为 2 个视图**：仅保留「01 战备背包」与「02 实弹靶场」，原「军械库 / 战备背包」双页合并为单页闭环；删除「模拟胜场结算」调试按钮、底部资源路径 / `localStorage` 说明条、站位锚点开关与契约行（资源路径、像素、锚点坐标全部移出界面）。
  3. **战备背包信息架构（对标 COD / 三角洲行动 / Valorant / CS2）**：预设背包轨 01–05（底边 2px 选中线 + 出战标记）→ 中央主舞台（透明枪图居中，无网格/水印/四角/KPI 角标，仅中性白顶光 ≤6% 与地面投影）→ 5 条 3px 宏观性能细条（单发火力 / 射速 / 弹匣 / 射程 / 机动；底槽 `#23262B`、主条 `#D4D8DD`，悬停候选时原位叠加绿/红差值段与差值数字）→ 底部 4 槽位配装卡（`[1] 主武器` / `[2] 副武器` / `[3] 伤害道具` / `[4] 战术道具`，含缩略图与一行核心参数）→ 右侧候选抽屉（`EQUIPPED` 2px 竖条 + 等宽字；锁定项缩略图 `opacity .45` + 锁图标 + 价格；悬停预览、点击原位解锁并装备、草案武器标注「草案」并提示仅靶场可试射）；射程衰减表与机制说明收进二级「弹道明细」弹层（Esc 先关弹层再关演习仓）；道具槽显示 4 格道具数据 + 2 行机制 + 「机制说明」。
  4. **实弹靶场全宽沉浸改版**：取消右侧静态数值墙，画布容器占视口宽 94%（1440 视口实测 1354px）；顶部单行控制条＝主武器 5 + 副武器 2 切枪按钮 + ADS 开镜 / 横移靶 / 护盾靶 / 重置 + 右侧「解锁并装备 · N 功勋 / 装备到当前背包 / 当前背包已装备 / 草案搁置」转化 CTA；单行半透明遥测 HUD 实时显示 弹匣、靶距与衰减倍率、实时散布、TTK（含破盾耗时）、实测 DPS（`firstShotT` 口径）、命中率（多弹丸按弹丸数归一）；切枪自动对焦最佳射距（霰弹枪 / 冲锋枪 4m · 沙鹰 8m · 步枪 / 轻机枪 / 左轮 12m · 连狙 16m）；画布配色切换为中性炭黑 + 战术沙，前景人形与枪械按 3× 尺度绘制保证 30m 走廊下可读；移除画布内旧顶部状态条。
  5. **`SKWeaponArt.preview` 去调试化**：删除「占位轮廓 · 待美术拼接」橙色标签与橙色虚线定位框，顶光由暖金改为中性白（≤5.5%），占位轮廓枪口基准点改为战术沙 `#B8A88A`；`thumb`、`drawMuzzleFlash`、击杀播报与开火管线不变。
  6. **缓存与文档**：`index.html` 中 `css/armory.css`、`js/ui/armory.js`、`js/ui/armory-range.js`、`js/data/weapon-art.js` 版本串升 `20270101c`；同步 `docs/WEAPON-ART-SLOTS.md`（拼接四步改为双视图闭环、锚点校准改用 `preview({anchors:true})`）与 `docs/WEAPON-SYSTEMS-V44.md`（模块职责、样式令牌、靶场新口径）。
- **读数变化**（2027-01-01 · Edge 无头 `file://?test` 1440×810 与 900×620）：
  - 布局：`#sk-armory` 占位 [0,0,1440,810]；主舞台 1120×628（占视口面积 60.3%，符合 55–65%）；画布区 1064×416；顶栏仅 2 个 Tab；界面文本不含 `assets/`、`localStorage`、`站位锚点`、`模拟胜场`、`成品图已接管`、`待美术`（扫描 0 命中）；页内 5 条性能细条 / 4 张槽位卡 / 5 条主武器候选，横向滚动 0。
  - 对比与闭环：悬停「冲锋枪」时主舞台标题切「冲锋枪」，差值读数 `-3 / +4 / +10 / -5m / +0.6 m/s`，出现「对比当前装备「突击步枪」· 绿增红减」；点击候选后 `activeBag.primary='smg'`；点击「左轮」提示「草案搁置，仅靶场可试射」；「弹道明细」弹层打开正常，Esc 后弹层关闭且演习仓保持打开；`errs []`。
  - 靶场：画布容器宽 1354 / 视口 1440 = 94.0%，高 686；切「双管霰弹枪」HUD 靶距 `4m · ×0.67`，切「连狙」`16m · ×1`，切「左轮」`12m · ×1` 且 CTA 为「草案搁置 · 仅靶场试用」；霰弹枪按住开火采样 HUD：`换弹 2.0s / 4m · ×0.67 / 0.0250 / 0.00s / 317 / 100%`。
  - 窄屏 900×620：主舞台 636×446、抽屉 264×568，横向滚动 0，无 pageerror / console.error。
  - 门禁：`node tests/weapon-systems-check.cjs` → 70 PASS / 0 FAIL；`node tests/check-t3.cjs` → PASS 8 / WARN 4（存量）/ FAIL 0；`node --check` 全部改动 JS 通过；`tests/weapon-systems-check.cjs` 样张见 `tests/screenshots/armory2-*.png`。
- **下一批立项依据**：① 背包页暂未做键盘直达（1–4 槽位 / 方向键选枪），可在保持单页闭环前提下补键位；② 靶场「横移靶 / 护盾靶」与遥测 HUD 的 DPS 目前为首发至今均摊口径，后续可改为 2.5s 滑窗；③ 仍待接入的功能项（局内道具槽键位、功勋结算发放、`revolver / tripmine / wall` 成品图）见 `docs/WEAPON-SYSTEMS-V44.md` §5。

## [返航录V4.3.4 · V4.4+ 第二批：演习仓 UI 重做 / 美术与开火精灵全量接入 / 击杀播报武器识别] — 2027-01-01

- **本批改动**（不升版本号，续接同日前置批次）：
  1. **战备演习仓 UI 重做（`js/ui/armory.js` + `css/armory.css`）**：保持整屏三栏骨架（`300px | minmax(0,1fr) | 392px`），左栏拆为「主武器 5 / 副武器 2 / 投掷与战术 5」三组，每条目带 `canvas[data-thumb]` 缩略图与 1–2 枚状态标签（出战 / 已解锁 / 解锁价 / 现役 / 搁置 / 已装 / 伤害|战术）；中央新增 `.ska-showcase` 展示台（网格底 + 大字水印 + 四角定位角标 + 左下 KPI 四格）与底部契约行（sprite 路径 / 实际像素 / worldLen / 锚点），操作区支持主武器、副武器（`data-ska-equip-sec`）与道具（`data-ska-equip-item`）装配，并新增「站位锚点 · 开/关」开关（默认关）；道具选中时右栏切为「道具数据 4 格 + 机制与数值 + 背包槽位」；背包页 4 格槽位改为带图卡片，右列 4 组选择卡改 2 列带图布局；靶场工具条新增「副武器」组（沙鹰 / 左轮标注草案试用），衰减表固定补「XX m+ 超程失效」行；响应式 ≤1180px 左栏 232px + 右栏下移（槽位 2 列），≤760px 隐藏 KPI 与底部契约行。
  2. **`SKWeaponArt` 展示接口重写（`js/data/weapon-art.js`）**：`preview` 去除「成品图已接管」角标、网格底、sprite 路径文字与调试锚点，改为透明底 + 径向暖光 + 地面椭圆投影 + 等比铺满（武器 0.84W/0.68H，道具 0.46W/0.70H），缺图显示虚线定位框与「占位轮廓 · 待美术拼接」标签，`anchors:true` 时才叠加锚点；新增 `thumb(canvas,id,{w,h})` 缩略图绘制（缺图回退占位轮廓并监听加载自动重绘）。
  3. **既有美术全量接入**：道具槽 `grenade / molotov / smoke` 的 `sprite/icon` 由不存在的 `assets/weapons/item-*.webp` 改为既有成品精灵 `assets/grenade-sprite.webp` / `assets/molotov-sprite.webp` / `assets/smoke-sprite.webp`（192×192，`center` 锚点 0.50/0.50）；`revolver / tripmine / wall` 保持占位待美术。资产包新增 `fx_muzzle_brake`、`fx_muzzle_scatter` 两个开火精灵资产键。
  4. **开火精灵全管线（render.js · render-fx.js · armory-range.js）**：`assets/fx/` 落位三套 4×4（16 帧、768×768）精灵表——`muzzle-flash-sheet.webp`（standard 通用，`tools/build-muzzle-sheet.cjs` 程序化兜底生成，`tools/muzzle-video-to-sheet.cjs` 留作实拍替换）、`muzzle-flash-brake.webp`（brake 制退长焰 → `lmg / dmr`）、`muzzle-flash-scatter.webp`（scatter 霰弹宽扇 → `shotgun`）；`SKWeaponArt` 增 `MUZZLE_SHEETS` 分型表、`getMuzzleSheet(idOrStyle)`（按武器 id 或 style 取表并自动回退 standard）、`shellOf`（`brass / heavy / hull / none`）与 `recoilOf`（`kick / climb`）；`drawMuzzleFlash` 按分型缩放（brake ×1.55 长、scatter ×1.52 长 / 宽 ×2.65）；`render-fx.js` 的 `type:'muzzle'` 按 `f.wid` 选表并新增 `type:'shell'` 弹壳粒子（红壳黄底缘 / 重型黄铜 / 标准黄铜三类着色 + 落地回弹）；`render.js#drawWeapon` 统一走 `SKWeaponArt`（`_useLegacyRifle4Dir=false` 停用旧四向持枪帧），叠加 `recoil` 后坐与按 `eject` 锚点的抛壳计数；`armory-range.js` 同源使用分型精灵与 `shells` 抛壳粒子，`specOf` 支持副武器。
  5. **击杀播报全量接入真实武器**：`SKWeaponEcon.consumeShot` 的 `weaponId` 沿 `_bMeta / _pMeta / shotMeta` → `spawnBullet`（`bullet.weaponId` + `muzzle` fx `wid`）→ `applyBrawlBulletHit(..., bulletObj)` 全链路携带，击杀时 `pushKillFeed(shooter, tg, bulletObj.weaponId, ...)`；`render.js` 的 `G.arenaFeed` 绘制重写为「击杀者 + 武器图标 + 中文简称 + [爆头] + 被击杀者 (+N 分)」，覆盖 `rifle / smg / shotgun / lmg / dmr / pistol / revolver / knife / throw / grenade / molotov / smoke` 12 种（霰弹枪击杀显示「霰弹枪」，`rifle` 图标水平翻转对齐枪口朝向，缺图时以简称首字兜底），旧无 `weaponId` 数据按弹道回退 `rifle / pistol`。
  6. **文档 / 台账 / 缓存**：更新 `docs/WEAPON-ART-SLOTS.md`（道具槽实际路径与状态、开火分型表、抛壳与后坐字段、`thumb / getMuzzleSheet / shellOf / recoilOf` 接口）与 `docs/WEAPON-SYSTEMS-V44.md`（模块表、开火精灵管线、击杀播报识别链路、靶场副武器、门禁命令）；重建 `assets/MANIFEST.json`；`index.html` 资源 `?v=` 升至 `20270101b`。
- **读数变化**（2027-01-01 · 自检 / 无头探针 / 门禁）：
  - 资产与自检：`node tools/asset-guard.cjs` → PASS（清单 249 项 / 磁盘 249 项，缺失 0 · 变更 0 · 未登记 0；六包 core 93 个 10.16MB，发布包 356 文件 / 48.33 MB ≤ 50 MB 上限）；`node tests/weapon-systems-check.cjs` → 70 PASS / 0 FAIL；改动 JS 全量 `node --check` 0 错误。
  - 门禁：`node tests/check-t3.cjs` → PASS 8 / WARN 4（均为既有存量）/ FAIL 0；`node tests/smoke-modes.cjs --games 1 --sec 20` → PASS 46 / FAIL 0（零 pageerror、零 console.error）；`node tests/ui-e2e-audit.cjs --skip-plate-check` → 83 通过 / 0 失败（47.1s）。
  - 演习仓无头探针（Edge headless，`file://`，`?test`）：1440×810 → `#sk-armory` 占位 [0,0,1440,810]、`.ska-showcase` 708×584；900×620 → [0,0,900,620]、舞台 628×189；两档 `errs []`；`SKWeaponArt.probe()` → `rifle/smg/shotgun/lmg/dmr/pistol/grenade/molotov/smoke` 共 9 项 `ready`，`revolver/tripmine/wall` 3 项 `placeholder`。
  - 开火与抛壳：三表 `getMuzzleSheet('shotgun' / 'lmg' / 'rifle')` 分别命中 scatter / brake / standard（768×768，4×4）；无头开火采样 `shotgun` 单次 = 8 发 muzzle（`wid='shotgun'`）+ 8 枚弹壳（hull），`smg / dmr / lmg / pistol` 单发 = 1 muzzle + 1 弹壳。
  - 击杀播报（`?test`，`control@map2`，目标置于正前方 1.1–1.6m 并清空复活保护）：`shotgun` → `arenaFeed[0].weapon='shotgun'`（`+10 分`，样本含 `hs=true`）；`smg` → `'smg'`；`rifle` → `'rifle'`；`lmg` → `'lmg'`；`dmr` → `'dmr'`；副武器 `pistol` 单发击杀 → `'pistol'`；12 种武器样张（`tests/screenshots/feed-all-weapons.png`）逐行核对图标与中文简称无截断。
  - 截图复核（`tests/screenshots/`）：`armory-wide-{weapons,shotgun,pistol,revolver,grenade,molotov,wall,anchors}.png`、`armory-wide-range-{shotgun,revolver}.png`、`armory-900-{weapons,bags,range}.png`、`feed-live.png`、`feed-all-weapons.png`、`muzzle-sheet-preview.png` 均人工复核通过。
- **下一批立项依据**：① `revolver / tripmine / wall` 三槽仍为占位，成品图按 `docs/WEAPON-ART-SLOTS.md` 放入 `assets/weapons/` 即自动接管；② 实拍开火视频到位后用 `tools/muzzle-video-to-sheet.cjs`（`assets/fx/_raw/muzzle-flash.mp4`）覆盖 standard 表并重跑 `asset-guard --write-manifest`；③ `docs/WEAPON-SYSTEMS-V44.md` §5 的局内道具槽键位重排 / 手雷爆炸联动 / 凝墙绊雷绘制 / 功勋结算发放仍待接入，接入前不改模式主逻辑与蒙特卡洛口径。

## [返航录V4.3.4 · V4.4+ 前置：枪械站位注册 / 五主武器与背包制道具真源 / 凝墙绊雷引擎 / 战备演习仓与实弹靶场] — 2027-01-01

- **本批改动**（不升版本号，预先落位系统与美术拼接槽位）：
  1. **SKSanity 真源扩展（`js/ai/sanity.js`）**：`WEAPON_ECON.primaries` 五主武器全量参数（rifle / smg / shotgun / lmg / dmr，含弹丸数、ADS 倍率、持枪移速增减、开火减速与滞留）；**SMG 采用 V4.4+ 修订口径**：伤害 18→17、`halfDmgDist` 4.0→3.0、`minDmgRatio` 0.333→0.412、衰减段收紧为 `3:17 / 6:14 / 15:7`（3–5m 步枪 TTK 反超）；`secondaries`（沙鹰现役 + 左轮 `reserved` 搁置）；`fireSlowFloor=0.35`、`modeHooks`；`AI_ADS.weapons` 分武器开镜性格与 `forWeapon(id)`；`ITEM_SLOTS`（lethals 3 选 1 / tacticals 2 选 1，`GADGETS` 同对象别名）；`THROWABLES` 调整（手雷 `wallDmgMul=2.0`、燃烧瓶半径 2.70m / 持续 6.0s、烟雾 `breatheAnim=false`）；`MERIT` 功勋与 AI 权重；`LOADOUT` 槽位改为 1 主 / 2 副 / 3 伤害道具 / 4 战术道具。
  2. **枪械站位（`js/data/weapon-art.js#SKWeaponArt`）**：12 个美术槽位（5 主武器 + 2 副武器 + 5 道具）登记 `sprite/icon` 路径、建议画布 `frame`、`worldLen/hRatio`、`hold` 持枪站位、归一化锚点（muzzle/sight/grip/stock/eject）与枪口焰参数；成品图放入 `assets/weapons/` 即自动接管，缺省绘制程序化占位轮廓（仿 ar/smg/shotgun/lmg/dmr 外形）+ 锚点标线；`render.js#drawWeapon` 仅对非基准步枪主武器走新路径，基准步枪与手枪零变化。拼接契约见 `docs/WEAPON-ART-SLOTS.md`。
  3. **战备背包与功勋（`js/engine/loadout.js#SKLoadout`）**：`localStorage[sk_v44_loadout_v1]` 轻量存档；胜 120–150 / 负 70–90 功勋基线 + 战绩加成（封顶 60）；解锁阶梯 200/200/400/400；5 套背包 4 槽校验（未解锁主武器/搁置左轮拒绝入包）；`rollAiLoadout` 按模式权重抽包，`MERIT.aiArsenal` 默认 `false` 保持现役全步枪口径。
  4. **武器经济多主武器化（`js/engine/weapon-economy.js`）**：`_primaryId` 多主武器 spec/弹道档；`getCurrentScatter` 玩家与 AI 统一 `adsSpreadMul`；`consumeShot` 返回弹丸扇面并写 `fireSlowTimer`；`applyMoveModifiers` 统一 ADS / 开火减速 / 持枪增减 / 35% 地板；`initAgent` 经 `SKLoadout.applyToAgent` 注入背包并按主武器初始化弹药（生化备弹按弹匣比例折算）；`buyThrowable` 支持 `lethal/tactical` 槽位别名与绊雷/凝墙。
  5. **凝墙 / 绊雷引擎（`js/engine/tactical-gadgets.js#SKGadgets`）**：凝墙 1.5s 成型（投影+倒计时）、1.0×0.25m、250HP/12s、朝向垂直投掷方向、成型沿法线挤出重叠角色、子弹挡弹与破拆（步枪 13 发）、手雷 ×2（中心 136）；绊雷 0.25s 激活、20HP（步枪 2 发或手雷范围清除）、1.0m 半径 LOS 多人触发 80 伤 + 90% 减速 1.0s、同主人上限 1 替换最早；`tick/draw/blocked/bulletHit/grenadeBlast/losOk` 全套 API。
  6. **主循环接入（`js/game.js`）**：`moveSpeed` 改走 `applyMoveModifiers` 并叠加绊雷减速；`fireShot/shoot` 支持多弹丸扇形连发；`tickBullets` 优先与凝墙/绊雷求交；存在道具状态时每帧 `SKGadgets.tick`；`X/C` 改为购买当前背包伤害/战术道具（生化保持 X 伤 / C 血 / V 速）；`Esc / V / 鼠标右键` 在投掷蓄力中取消投掷（不扣道具、不进冷却）。
  7. **战备演习仓全屏重做（`js/ui/armory.js` + `js/ui/armory-range.js` + `css/armory.css`）**：对标主流 FPS 军械库 / Loadout 交互范式，整屏铺满 `100vw × 100dvh` 无外边距（`z-index:12000` 压在全部大厅层之上），三栏骨架「左导航栏 / 中央展示舞台 / 右侧数据面板」；军械库＝左列武器清单（主武器 5 把 + 副武器现役/搁置）＋中央大尺寸站位预览（成品图/占位轮廓＋锚点）＋右侧作战数据条（单发火力/射速/弹匣/射程/腰射精度/开镜精度/机动）、射程衰减 TTK 表与机动机制要点，含功勋解锁 / 装备到出战背包 / 靶场试打；战备背包＝左列 5 套背包＋中央整包展示（主武器大图 + 4 格摘要）＋右列 4 格选项单选列表（未解锁 400 功勋 / 左轮搁置灰显）；实弹靶场＝自适应铺满画布（约 76% 宽 × 75% 高）+ 武器/靶距/ADS/横移/护盾/重置工具条 + 右侧当前武器数据，画布内目标/角色/字号随尺寸同比缩放，顶部状态条与距离标尺分层不再重叠；响应式 ≤1180px 左栏+右列上下分区、≤760px 单列堆叠。
  8. **文档与门禁**：新增 `docs/WEAPON-ART-SLOTS.md`、`docs/WEAPON-SYSTEMS-V44.md`、`tests/weapon-systems-check.cjs`（`npm run check:weapons`），`docs/file-budgets-js.json` 登记 5 个新模块。
  9. **武器成品图落位与自适应**：`assets/weapons/` 已放入 `rifle / smg / shotgun / lmg / dmr / pistol` 六张成品图与六张图标（`probe()` 对应 `ready`，`revolver` 与 5 个道具槽仍为占位待放图）；`SKWeaponArt` 增 `drawRatio`（成品图按真实 `naturalHeight/naturalWidth` 绘制，缺图才用 `hRatio`）、`onImageReady` 回调与异步加载后自动重绘（演习仓由「占位轮廓」自动切换到「成品图已接管」）；`USING` 的 `frame` 文案显示实际像素尺寸。
- **读数变化**（2027-01-01 · 自检 / 无头探针）：
  - `node tests/weapon-systems-check.cjs` → 70 PASS / 0 FAIL（真源表、SMG 3/6/15m 衰减、功勋背包、五主武器弹药/开火/散射/移速地板、凝墙 13 发破拆与 136 手雷伤、绊雷多人 80 伤 + 0.1 倍减速、LOS 阻断、站位注册）。
  - 无头（Edge headless，file://，页面尺寸 1440×810）：演习仓 `#sk-armory` 与 `.ska-shell` 占位 `[0,0,1440,810]`、`.ska` padding `0px`，军械库 5 武器清单 / 背包 5 套 / 靶场画布 1038×604 正常渲染与开火命中跳伤；`?test` 出战时 `control@map2` 玩家 `_primaryId=shotgun` → 弹匣 2、开火 8 弹丸、弹匣打空自动换弹 2.13s、`fireSlowTimer` 生效；`tactical` → 凝墙、`lethal` → 绊雷，2.2s 后墙体成型待机；零 pageerror。
  - 响应式：900×620 下 `#sk-armory` 占位 `[0,0,900,620]`（整屏铺满，z-index 12000 修复原 900 宽被 `#pick` 10010 遮挡无法点击的问题），左栏通高、舞台与数据面板在右侧上下分区无重叠。
- **下一批立项依据**：① 按 `docs/WEAPON-SYSTEMS-V44.md` §5 将凝墙/绊雷部署与爆炸联动接入 control / escort / brawl-bio 的 `onAltUp / onExplode / draw`（键位 3/4 槽重排）；② 功勋结算挂到真实对局结算入口；③ 开启 `MERIT.aiArsenal` 并切换 `AI_ADS.forWeapon` 后重跑四竞技模式蒙特卡洛复核平衡；④ 美术成品图就位后按 `WEAPON-ART-SLOTS.md` 拼接并重生 `assets/MANIFEST.json`。

## [返航录V4.3.4 · 竞技平衡与 AI 机动大整合：步枪四段射程 / 战绩护盾拆分 / 护送光环与职责 / AI 开镜试点 / 全模式移动射击与复活保护 1.5s / 数字特效补齐 + 全端重打包] — 2026-12-31

- **本批改动（自 V4.3.3 发布后累计）**：
  1. **距离单位统一为米 + 步枪四段射程**：全仓库距离文案/提示由「格」统一为「米」；步枪基础单发 20 伤，`falloffBands` 为 `0~5 米 20 / 5~10 米 15 / 10~15 米 12 / 15 米外 10`（最大飞行 20 米，爆头衰减后 ×2），全模式通用；准星射程线按四段倍率着色。
  2. **战绩伤害口径对齐**：Tab 实时战绩、结算双栏表与我的战报新增「对博士 / 对护卫」两列；`dmgVip/dmgGuard` 只计真实扣本体的有效伤害，护盾吸收单列 `dmgVipShield/dmgGuardShield`，界面以 `有效 (护盾吸收)` 展示；护送手雷护盾吸收不再计入总伤害 `dmg`。
  3. **护送体系调整**：治疗护盾优先于跨档护盾结算（子弹/刀/手雷）；跨档（降档）奖励由 2 秒无敌改为 1000 点跨档护盾、20 秒均匀衰减（50 点/秒）；博士 4.5 米光环内连续停留 3 秒后每秒回 10 血，受击打断并重置连续计时；残血护卫（≤50% 且距博士 ≤10 米）切回血职责进圈、满血护卫外圈值守；博士因光环内缺护卫停滞时 9 米内最近健康护卫切护送职责进圈带路（行进优先于阵型）。
  4. **伏击手节奏回调**：换弹 0.85 → 1.5 秒、备弹回复 2.0 → 3 秒且每次 +5（`ambushReserveRegenAmt` 10 → 5）。
  5. **AI 开镜试点（`SKSanity.AI_ADS`）**：步枪 >7 米 / 手枪 >5 米按 2 秒周期 30% 概率进入开镜、保持 0.8~1.4 秒（长期占比约 14%，目标 10%~20%）；开镜期间移速 ×0.78（-22%）、当前散布 ×0.5（-50%，不套用玩家 0.28 收束与连射增长折扣）；近于阈值 -1 米、换弹、空匣、掩体后撤或脱战 0.4 秒自动退出。
  6. **全模式复活保护 1.5 秒**：`SKSanity.RESPAWN_PROTECT_SEC = 1.5`，`BRAWL/control/escort` 独立配置同步 1.5；热点/护送/爆破/守卫/生化/首领/探险/经典医疗包自救与施救全部授予 1.5 秒保护；子弹、刀、飞刀对 `_extInvulnT > 0` 的免疫检查全局化。
  7. **AI 移动射击与震动/徘徊修复**：母底新增 `SKBotBase.combatFootwork`（稳定侧移/距离拉扯，方向 1.05~1.70 秒才切换、目标点 0.85~1.30 秒防抖、支持锚点半径/距离带/可行走过滤），接入护送护卫与伏击、热点、爆破、首领、乱斗/生化持枪人类、撤离、探险等所有原「停步对枪」分支；修复热点驻守点未到位就累计停留计时、前压点/护送阵型槽位/防区/伏击射界/仓库堵截/避雷落点周期重选抖动、躲弹逐帧左右反转、乱斗游走与拉扯点频繁换目标等问题。
  8. **博士路线卡死修复**：`vipPickPath` 不再在 A* 失败时走直线，先将非法起终点吸附到可站点再取 0.6~2.4 米中转点；推进接入 `avoidCorridorCover` 与 `unstuckFromCover`；新增 0.75 秒路线卡死看门狗 `vipRecoverStuck`（吸回非法位置 / 8 向前推脱困 / 连续 3 次失败跳过当前航点）；航点与巡检点补可站与主连通域校验。
  9. **回血/扣血数字特效补齐**：`pushHealPopup/flushHealPopup` 统一绿色 `+N`（高频 tick 按 0.45s 聚合、低频即时弹出），接入热点呼吸回血、护送光环/医疗/伏击呼吸回血、首领医师回血、乱斗/生化进化与击杀回血、救起补血；爆破火池与手雷补 `-N`（击倒 `-N 击倒!`）。
  10. **版本升级与全端重打包（发布批次）**：版本口径统一升至 `返航录V4.3.4` / `4.3.4`；Android `versionCode 12 → 13`、`versionName 4.3.3 → 4.3.4`；`node tools/build-apk-assets.cjs` 同步 `android/assets/www`（321 个文件 / 46.0 MB），重建 `android/ReturnLog.apk` 与 `windows/ReturnLog.exe`；公开仓经 `_public-release` 脱敏发布至 GitHub `main` 并创建 Release `returnlog-v4.3.4`。
- **读数变化**（2026-12-31 · 实跑/无头探针/门禁）：
  - 版本与打包：`aapt2 dump badging android/ReturnLog.apk` → `versionCode='13' versionName='4.3.4'`；APK 45,468,965 字节、EXE 45,433,344 字节；`android/assets/www/js/config/version.js` 为 `返航录V4.3.4`。
  - 步枪四段射程实跑（基础 20）：0/5 米 20（1.0）、5.01/10 米 15（0.75）、10.01/15 米 12（0.6）、15.01/19.9 米 10（0.5）；手枪线性衰减未变。
  - 护盾优先级与战绩：治疗护盾 200 + 跨档护盾 1000 同时存在时命中 1 枪 → 治疗护盾 200→185、跨档护盾保持 1000，`dmgVip=0 / dmgVipShield=15`；治疗护盾清空后命中 1 枪 → 跨档护盾 1000→985；双盾清空后命中 → 博士 HP −15、`dmgVip=15`；命中护卫 1 枪 → `dmgGuard=15`。
  - 跨档护盾：2050→1990 跨 2000 线触发 `1→2`，护盾 1000/1000、`_extInvulnT=0`、ADS/受击还击冷却清零；1 秒后护盾约 956.7（≈50 点/秒）；护盾 4 时 0.3 秒内归零并清空上限。
  - 光环/职责：护卫 40 血进圈 0.25 秒切 `heal` 职责，3 秒后首次 +10、之后每秒 +10；受击后 `_auraHealT/_auraHealAcc` 归零，约 3 秒后才恢复回血；博士停滞时 150ms 内仅 1 名护卫切 `escort` 职责，3.5 秒后博士推进约 5 米并交还职责。
  - AI 开镜：步枪 8 米 / 7.1 米开镜时间占比 14.8%，手枪 6 米 14.9%，步枪 6.5 米 / 手枪 4.5 米为 0%；静止散布 0.016→0.008、移动 0.038→0.019（×0.5），玩家 ADS 仍 0.00448；移速 ×0.78。
  - 复活保护：`RESPAWN_PROTECT_SEC=1.5`、`BRAWL/control/escort` 均为 1.5；热点/护送复活后 `_extInvulnT` 初始约 1.4、1.5 秒后归零。
  - 移动射击/防抖（热点 16 秒采样）：AI 开火样本中移动占比 100%（84/84），存活样本总移动率 85.1%，连续位移方向 >120° 急反转占比 2.5%。
  - 博士卡死：护送开局 2.5 秒推进 6.05 米（约 2.4 米/秒）、`wpIdx 0→1`、`stuckRecover=0/stuckSkips=0`；强制放入非行走点后 0.3 秒内自愈。
  - 数字特效：热点呼吸回血捕获绿色 `+3/+6`（0.45s 聚合）；近距命中敌人捕获 `-20` 与 `-18 击倒!`。
  - 门禁：全部改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误、UI 审计 83/0、smoke:modes PASS）；无头探针页 0 pageerror。
- **下一批立项依据**：本版集中整合平衡与 AI 机动，建议发布后重跑四竞技模式各 100 局蒙特卡洛复核胜率（步枪四段射程 + 光环回血 + AI 开镜叠加后尤其看 escort/control/brawl）；若 escort 博士过肉优先调 `vipAuraHealPerSec` / `vipTierCrossShieldHp` / `ambushBulletRegenSec`，若 AI 远距过准先降 `AI_ADS.enterChance` 或 `spreadMul` 回调。后续如需追加改动，继续在 `SKSanity` 真源调参，不再动伤害判定与视野判据。

## [返航录V4.3.3 · 全模式回血/扣血数字特效补齐] — 2026-12-31

- **本批改动**：
  1. **统一回血数字入口（`js/game.js` 新增 `pushHealPopup / flushHealPopup`，经 `_extCtx()` 导出）**：所有回血走绿色 `+N` 浮动数字；高频 tick 默认按 `winSec`（0.45s）聚合成一次 `+N`（医疗 0.4s），低频/单次回血 `instant:true` 立即弹出；沿用 `pushDmgPopup` 的可见性过滤与 40 条上限，玩家自身始终可见。
  2. **呼吸回血 / 治疗 / 进化回血接入**：
     - 热点 `control`：呼吸回血每 0.25s tick +3 HP，按 0.45s 聚合显示 `+3 / +6`（绿）；
     - 护送 `escort`：伏击手呼吸回血（每 3s +30）立即 `+N`（所有可见单位，不仅玩家）；护卫博士光环回血（每秒 +10）由仅玩家改为全护卫显示；博士医疗间每 0.2s 治疗 tick 按 0.4s 聚合显示 `+N`；
     - 首领 `boss`：异变医师脱战回血（0.25s tick）按 0.5s 聚合显示 `+N`；
     - 守卫/生化 `brawl-bio`：僵尸进化上限提升回血、人类进化二档回血、无尽模式补给箱回血、内鬼进化补给回血，以及 `game.js` 的人类击杀回血（killHeal）、生化三档嗜血命中回血、乱斗医疗包救起补满血，全部补 `+N` 绿色数字；
  3. **扣血数字补齐**：爆破 `demolition` 火池灼烧 tick 与破片手雷爆炸此前只扣血无数字，现补 `-N`（击倒显示 `-N 击倒!` 黄字暴击样式）；其余模式（热点手雷/燃烧弹、护送手雷、子弹、刀、飞刀、首领怪、探险投掷物等）已走 `triggerHitFeedback` / `pushDmgPopup` 的同源数字路径，保持不变。
- **读数变化**（2026-12-31 · 无头探针，热点模式）：
  - 呼吸回血：把玩家血量设 20 后 1.3s 内捕获绿色数字 `+3`、`+6`（0.45s 聚合窗口），血量实际回复；
  - 扣血：近距 `fireShot` 命中敌人捕获 `-20`（红 `#FF7B72`）与击倒 `-18 击倒!`（黄 `#FDE047`）；
  - 探针页 0 pageerror；改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误、UI 审计 83/0、smoke:modes PASS）。
- **下一批立项依据**：若觉得高频回血数字太密，调 `pushHealPopup` 调用处 `winSec`（或改 `instant`）；新增回血/扣血逻辑时统一调用 `ctx.pushHealPopup` / `ctx.triggerHitFeedback`，不要直接改血量不弹数字。

## [返航录V4.3.3 · 护送博士偶现路线卡死修复：稳健寻路 + 走廊避障/脱困 + 卡死看门狗] — 2026-12-31

- **本批改动**（`js/modes/escort.js`）：
  1. **稳健寻路 `vipPickPath`**：A* 返回空时不再退回 `[[wp.x, wp.y]]` 穿墙直线；先把非法起点、不可站终点吸附到最近可站点重试，再沿目标方向取 0.6~2.4 米可站且直线无墙的中转点接驳；仍失败返回 `null` 交卡死看门狗处理。原 `fallback 直线` 是博士卡在掩体/墙角动弹不得的直接原因。
  2. **推进接入母体避障**：新增 `vipAdvance`，每次移动前走 `SKBotBase.avoidCorridorCover`（走廊 OBB 掩体预判绕行/侧滑）与 `unstuckFromCover`（角点停滞脱困），修复此前博士裸跑 `stepMove` 在掩体角点被擦挂卡死的问题；巡检绕圈路径同步改用 `vipPickPath` + `vipAdvance`。
  3. **路线卡死看门狗**：行进阶段记录每帧位移，`_doorWaitT > 0.02`（等自动门）不计卡死；连续 0.75 秒几乎无位移触发 `vipRecoverStuck`：① 博士落进非行走格时小幅吸回最近可站点（≤1.4 米、不跨门）；② 8 向 0.6~1.8 米找可站、更接近目标、直线无墙的脱困点前移；③ 无前推点则清路径强制重寻路，连续 3 次失败跳过当前航点（`tel.vip.stuckSkips`，防软锁）。恢复/换航点/跳过时清零计数与 `_stuckT`。
  4. **航点与巡检点可站校验**：`buildWaypoints` 对落在掩体边缘/口袋的航点做 0.6~2.4 米径向可站 + 主连通域搜索；换点后重置卡死计时。
- **读数变化**（2026-12-31 · 无头探针）：
  - 护送开局 2.5 秒推进：博士移动 6.05 米（约 2.4 米/秒），`vipMoving=true`、`wpIdx` 0→1、路径长度 14 点、`stuckRecover=0 / stuckSkips=0`；强制把博士放到非行走点后 0.3s 内自愈回到合法位置（free=true），探针页 0 pageerror。
  - 门禁：`node --check js/modes/escort.js` 通过；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误、UI 审计 83/0、smoke:modes PASS）。
- **下一批立项依据**：若仍有个别航点因地图布局不可达触发 `stuckSkips`，优先修 `buildWaypoints` 该舱中心/`map2.js` 掩体布局；不要恢复“A* 失败走直线”兜底。

## [返航录V4.3.3 · 最终方案：AI 移动射击 + 全模式 AI 震动/徘徊排查修复 + 复活保护 1.5 秒] — 2026-12-31

- **本批改动**：
  1. **AI 边移动边射击（`js/ai/bot-base.js` 新增并导出 `combatFootwork`）**：交火期间维持稳定侧移/距离拉扯——方向每 1.05~1.70s 才切换、目标点 1.45 米（含 0.9/0.55 米回退与朝锚点回缩兜底）、持续时间 0.85~1.30s；支持 `anchor`（限半径）、`prefMin/prefMax` 距离带、`stayFn`、`speedMul`；走 `pathTo + stepMove` 与玩家同源，不改伤害/散布。接入：护送护卫（回血/护送随行、提前布防、阵型到位、防区到位、受袭警戒含反应期）、护送伏击（仓库堵截位、射界落点、打机器人中距位）、热点（转点/错峰待机/护活守位/前压位/占点锚点到位）、爆破（横移点到达后继续侧移）、首领（3.6~6.6 米无掩体接敌）、守卫/生化持枪人类（贴脸或无掩体可接时替代原 0.65s 随机换房间游走）、撤离（圈内接敌）、探险回退 AI（3.4~7.0 米）。
  2. **AI 震动/徘徊排查修复**：
     - 热点：占点锚点 `_ctrlHoldT` 仅在已抵达驻守点（≤1.05 米）时累计（此前路途中累计导致 0.7s/2.0s 不断换点、原地徘徊）；巡视周期改为争夺 1.6s / 安全 3.0s；前压点仅在无点/换热点/换索引或到位后 CD 到才重选（在途不再 1.6s 改目标）；猎杀目标 `_ctrlHuntRef` 粘滞；躲弹 `dodgeBullet` 锁定同一横向目标点 0.30s，不再逐帧左右反转。
     - 护送：阵型槽位缓存防抖（仅无点/被门堵/博士移动 >1.35 米/槽位出光环/警戒切换/到位后 CD 才重算，CD 1.5~1.85s）；防区重算 0.55 → 1.0s 且对上一轮自己的防区点给 +2.2/米内黏性；提前布防点仅到位后刷新；避雷落点同一颗雷只选一次（去掉 0.25s 随机重选）；换弹后撤点/残血后撤点/仓库堵截点（在途不重选，到点后 1.6s 冷却）全部防抖；伏击射界点取消 0.45s 周期重选（仅无点/失效/换目标/站桩超时换位），目标在博士/护卫间加 0.7~0.9 米滞回。
     - 乱斗/生化：`brawlRoam` 走到一半不再被 2.2s 计时改目标；人类拉扯点 `_brawlKitePt` 持久化（1.15~2.4s 才换，替代 0.65s 换房间中心）；持枪接敌统一走 `combatFootwork`。
     - 爆破：横移点到达判定放宽到 2.1 米并围绕该点 1.85 米稳定侧移，消除点位边界来回折返。
  3. **全模式复活保护 1.5 秒**：`SKSanity.RESPAWN_PROTECT_SEC` 1.0 → 1.5；`BRAWL.respawnInvulnSec`、`MODES_EXT.control.respawnInvulnSec`、`MODES_EXT.escort.respawnInvulnSec` 同步 1.5；`control.js` 两处与 `escort.js` 兜底默认值同步 1.5；爆破/首领/探险/经典救起等沿用 `RESPAWN_PROTECT_SEC` 自动变为 1.5 秒。
- **读数变化**（2026-12-31 · 无头探针）：
  - 配置：`RESPAWN_PROTECT_SEC=1.5`、`BRAWL.respawnInvulnSec=1.5`、`MODES_EXT.control.respawnInvulnSec=1.5`、`MODES_EXT.escort.respawnInvulnSec=1.5`。
  - 热点实局 16 秒采样（修正 `openT` 进入实战）：AI 开火样本中处于移动状态占比 **100%**（84/84；另有 2127 个存活样本总移动率 85.1%）；连续位移方向 120° 以上急反转占比 **2.5%**（防抖后无高频左右抽搐）；探针页 0 pageerror。
  - 门禁：全部改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误、UI 审计 83/0、smoke:modes PASS）。
- **下一批立项依据**：若某模式体感仍偏“站桩”，优先在该分支的停步处改调 `SKBotBase.combatFootwork`（不要新增逐帧随机点）；若某处仍有折返，按同口径检查“未到位就周期重选目标”的分支，改为到位/失效才重选。

## [返航录V4.3.3 · 全模式统一 1 秒复活保护] — 2026-12-31

- **本批改动**：
  1. **统一保护时长真源（`js/ai/sanity.js`）**：新增 `RESPAWN_PROTECT_SEC: 1.0` 并导出；`BRAWL.respawnInvulnSec` 3 → 1.0；`MODES_EXT.control.respawnInvulnSec` 0.5 → 1.0；`MODES_EXT.escort` 新增 `respawnInvulnSec: 1.0`。`js/modes/control.js` 两处兜底默认值同步 1.0。
  2. **各模式复活/重生/救起授予 1 秒保护**：
     - `control`：复活点重置走 `resetCombatStats` 沿用 `respawnInvulnSec=1.0`（原 0.5s）；
     - `escort`：`respawnEscortAgent` 在复活收尾置 `_extInvulnT = max(..., 1.0)` 并播放 1s 护盾特效，玩家重生 toast 附带保护提示；`tick` 循环为全部单位（含博士/护卫/伏击手）逐帧递减 `_extInvulnT`（原仅 VIP 递减）；
     - `demolition`：每回合开局出生/重生 `_extInvulnT = RESPAWN_PROTECT_SEC`（1s，准备期不衰减，开战后开始计时）；
     - `brawl / bio`：人类复活 `_brawlInvulnT` 由 3s 改为 1s；内鬼/僵尸重生新增 `_extInvulnT = 1.0`，并在 brawl tick 统一递减；
     - `boss`：船员初始/重生保护 1.5s / 1.6s → 1.0s；
     - `expedition`：初始/阵亡重生保护 1.5s / 1.8s → 1.0s；
     - 经典/推理模式医疗包自救与施救复活（`game.js` `selfRevive` / `revive` 结算）新增 1 秒保护（`_extInvulnT = 1.0`；brawl 同时补 `_brawlInvulnT = 1.0`），并在 `tickActs` 为经典/推理模式统一递减 `_extInvulnT`（ext/brawl/bio 各自递减，避免双减）。
  3. **伤害免疫判定全局化（`js/game.js`）**：子弹（`applyBrawlBulletHit`）、近战刀击循环、飞刀（`applyBrawlKnifeHit`）对 `_extInvulnT > 0` 的免疫检查移除 `G.extMode` 限制，改为任何模式统一生效（ext 模式的 `tel.bullet.blocked*` 遥测保持原样）；投掷物/火焰/控制与爆破手雷/护送手雷原本已检查 `_extInvulnT`，无需改动。
- **读数变化**（2026-12-31 · 无头探针）：
  - 配置：`RESPAWN_PROTECT_SEC=1`、`BRAWL.respawnInvulnSec=1`、`MODES_EXT.control.respawnInvulnSec=1`、`MODES_EXT.escort.respawnInvulnSec=1`。
  - 热点复活：置阵亡并 120ms 后完成复活，`alive=true`、`_extInvulnT=0.88`；再等 1.1s 后归 0。
  - 护送复活：置阵亡并 150ms 后完成复活，`alive=true`、`_extInvulnT=0.85`；再等 1.1s 后归 0；探针页 0 pageerror。
  - 门禁：改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误、UI 审计 83/0、smoke:modes PASS）。
- **下一批立项依据**：保护时长统一读 `SKSanity.RESPAWN_PROTECT_SEC`；若某些模式需要单独更长/更短保护，优先在对应模式配置覆盖（如 `BRAWL.respawnInvulnSec`、`MODES_EXT.control.respawnInvulnSec`、`MODES_EXT.escort.respawnInvulnSec`），不要改伤害判定分支。

## [返航录V4.3.3 · AI 开镜试点：远距触发（步枪 >7m / 手枪 >5m）、散布 -50%、移速 -22%、开镜频率 10%~20%] — 2026-12-31

- **本批改动**：
  1. **开镜参数真源（`js/ai/sanity.js` 新增并导出 `AI_ADS`）**：`rifleMinDist: 7.0`、`pistolMinDist: 5.0`、`spreadMul: 0.5`、`moveMul: 0.78`、`rollIntervalSec: 2.0`、`enterChance: 0.30`、`holdMinSec: 0.8`、`holdMaxSec: 1.4`、`exitHysteresis: 1.0`、`staleSec: 0.4`。
  2. **AI 开镜决策门槛（`js/ai/bot-base.js` 新增 `updateAiAds/clearAiAds/aiAdsCfg`，在 `engage` 步枪模式分支与 `tickCommon` 接入并导出）**：仅当目标距离超过对应武器阈值（步枪 >7 米 / 手枪 >5 米）且当前可开火时参与掷骰；每 `rollIntervalSec`（2 秒）以 `enterChance`（0.30）进入开镜，保持 0.8~1.4 秒（均值 1.1 秒），结束后再等一个周期才掷下一次，长期开镜时间占比 ≈ p·hold/(interval+p·hold) ≈ 14%（落在 10%~20% 目标区间）。目标近于（阈值 − 1 米）、换弹/空匣/掩体后撤，或脱离交战 0.4 秒自动退出。进入后置 `a._aiAds = a._ads = true`。
  3. **开镜收益（`js/engine/weapon-economy.js`、`js/game.js`）**：`getCurrentScatter` 优先识别 `a._aiAds`，当前散布（静止/移动同一口径）直接 ×0.5（-50%，clamp 到 `[0.5×defaultScatter, 0.5×maxScatter]`）；`consumeShot` 的连射增长 ×0.55 与后坐折扣仅保留给玩家（`_ads && !_aiAds`），AI 开镜不额外享受该折扣；移速由 `game.js moveSpeed()` 统一生效：`_ads` 时 ×0.78（AI 走 `AI_ADS.moveMul`，与玩家开镜 -22% 一致）。玩家 ADS 的 0.28 收束与 clamp、经典模式固定散布路径均未改动。
- **读数变化**（2026-12-31 · 无头探针）：
  - 频率/门槛（20Hz 模拟 3000 秒）：步枪 8 米与 7.1 米开镜时间占比 14.8% / 14.8%（403 / 396 次进入），10 米 12.9%；手枪 6 米 14.9%、5.1 米 14.8%；步枪 6.5 米与手枪 4.5 米为 0%。滞回退出：8 米进入后降至 6.2 米（步枪阈值 7−1=6）在 25 步×0.05 秒内退出；脱战 stale：`_aiAdsTouchT` 停滞 >0.4 秒由 `tickCommon` 清空。
  - 散布（control 对局真 agent）：静止 0.016 → 开镜 0.008（×0.5）；移动 0.038 → 开镜 0.019（×0.5）；玩家 ADS 维持 0.00448 未变。连射增长：AI 开镜与非开镜均为 +0.025（`scatterGrow` 原值，无 0.55 折扣），首发 `spreadRad` 0.016 → 0.008。
  - 实局（control 18 秒实时采样，13 名 AI）：观察到 3 次进入开镜（`_aiAds` 活跃），脱战/换弹自动退出，探针页 0 pageerror。
- **下一批立项依据**：若要调开镜强度/频率，只改 `SKSanity.AI_ADS`：降 `enterChance` 或 `holdMaxSec` 降频率，调 `rifleMinDist/pistolMinDist` 控制触发区间，调 `spreadMul` 控制精度收益；若需按难度分档，可在 `AI_DIFFICULTY[*]` 增补 `adsChanceMul/adsHoldMul` 并在 `updateAiAds` 读取（本轮未加）。

## [返航录V4.3.3 · 战绩伤害口径对齐：护盾吸收单列括号显示、不计入对博士/对护卫有效伤害] — 2026-12-31

- **本批改动**：
  1. **统计口径（`js/game.js`、`js/modes/escort.js`）**：`noteDmgDealt` 仅记录真实扣除本体血量的有效伤害（`dmgVip` / `dmgGuard`）；新增 `noteDmgAbsorbed` 单独记录护盾吸收（`dmgVipShield` / `dmgGuardShield`），在子弹、刀、手雷命中治疗护盾或跨档护盾时调用；移除了护送手雷路径此前把护盾吸收量计入总伤害 `dmg` 的 `addStat(...,'dmg',absorbed)` 两行，使子弹/刀/手雷口径一致：**总伤害 `dmg`、对博士 `dmgVip`、对护卫 `dmgGuard` 都只含有效伤害，护盾吸收仅进 `*Shield` 字段**。
  2. **展示（`js/view/render.js` Tab 实时战绩面板、`js/game.js` 结算双栏表与我的战报 KPI）**：对博士 / 对护卫两列统一格式为 `有效伤害 (护盾吸收)`；护盾吸收 >0 时才附带括号（例如 `20 (40)`），为 0 时只显示有效伤害；Tab 实时榜、我的战绩行、结算表与 KPI 卡片全部使用同一格式化规则。
  3. 同步 `js/ui/home.js` 与 `README.md` 说明。
- **读数变化**（2026-12-31 · 无头探针）：
  - 治疗护盾 + 跨档护盾同时存在时命中博士 1 枪（20 伤）：`dmg=0 / dmgVip=0 / dmgVipShield=20`，治疗护盾 200→180、跨档护盾未动、博士 HP 不变；
  - 治疗护盾清空后命中博士 1 枪（跨档护盾吸收）：`dmg=0 / dmgVip=0 / dmgVipShield=40`，跨档护盾 100→80、博士 HP 不变；
  - 双盾清空后命中博士 1 枪：`dmg=20 / dmgVip=20 / dmgVipShield=40`、博士 HP −20；
  - 命中护卫 1 枪：护卫 HP 100→80、`dmg=20 / dmgGuard=20 / dmgGuardShield=0`。
  - 门禁：改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS；探针页 0 pageerror。
- **下一批立项依据**：当前 `dmg` 与对博士/对护卫有效伤害已同口径，如后续需要统计“对伏击伤害”可同法增加 `dmgAmbush`；护盾吸收仅作展示与平衡观测，不参与得分与 `scoreDmgFor`。

## [返航录V4.3.3 · 护送体系调整：治疗护盾优先 / 光环回血与护卫职责切换 / 战绩伤害拆分 + 步枪四段射程 20-15-12-10] — 2026-12-31

- **本批改动**：
  1. **护盾承伤优先级（`js/game.js` 子弹与刀击分支、`js/modes/escort.js` 手雷爆炸分支）**：当 200 点治疗护盾与 1000 点跨档护盾同时存在时，伤害**先结算治疗护盾**（打穿即停治），治疗护盾不在或已空后才轮到跨档护盾，最后才扣博士本体血量；刀击分支补齐治疗护盾吸收。溢出伤害仍按原链路继续结算。
  2. **博士光环治疗与受击打断（`js/modes/escort.js` tick、`js/ai/sanity.js`）**：新增 `vipAuraHealDelaySec: 3.0`、`vipAuraHealPerSec: 10`。存活护卫连续处于 4.5 米博士光环内满 3 秒后，之后每秒回复 10 HP（1 秒整数 tick，仅护卫；离开光环立即重置连续计时与累计）；`noteDmgDealt` 中对受击护卫重置 `_auraHealT/_auraHealAcc`，即**光环内受击打断回血并重新计 3 秒连续时间**。
  3. **护卫职责切换与博士行进优先（`js/modes/escort.js` tick/护卫 aiTick/`assignGuardDefenseSlots`，`js/ai/sanity.js` 新增 `escortDutyRange: 9.0`、`guardHealHpFrac: 0.5`、`guardHealSeekRange: 10.0`）**：① 新增 `updateVipEscortDuty`：当博士在行进阶段因光环内没有护卫而停滞（`_vipStallNoGuard`，含在上一舱防区姿态中准备出发的情形）时，9 米内最近一名健康护卫切换 `_escDuty='escort'` 护送职责，穿墙寻路进入光环贴身随行，优先级高于阵型/防区；已有 ≥2 名护卫在光环内或博士转入治疗/巡检/抵达时自动交还职责，避免整队扎堆进圈。② 残血护卫（HP ≤50% 且距博士 ≤10 米）切换 `_escDuty='heal'` 回血职责进入光环贴近博士，满血（或超出范围）后交还职责；③ 满血护卫在常规阵型与防区点位中偏向外圈值守（`baseDist`/`baseR` 外移：常规 3.85~4.15 米、防区 3.6~4.05 米），给残血回血护卫让出内圈。④ 复活/开局重置 `_escDuty`、`_auraHealT/_auraHealAcc`。
  4. **战绩计分拆分对博士伤害 / 对护卫伤害（`js/game.js`、`js/modes/escort.js`、`js/view/render.js`）**：`_stat` 新增 `dmgVip` / `dmgGuard`，新入口 `noteDmgDealt(attacker, victim, amt)` 在护送模式的子弹、刀、手雷（含治疗护盾/跨档护盾吸收量）结算时累计；Tab 实时战绩面板（护送加宽至 860，新增「对博士」「对护卫」列与我的战绩行）、结算双栏战绩表（新增两列，使用 colgroup 8 列布局）与我的战报 KPI 卡片均展示这两项；其余模式保持原表结构。
  5. **步枪四段射程（`js/ai/sanity.js` `WEAPON_ECON.rifle`、`js/engine/weapon-economy.js` `DEFAULT_CFG.rifle` 同步）**：基础单发伤害 `dmg` 15 → **20**；`halfDmgDist` 8 → 5；`falloffBands` 改为 `[{upTo:5, ratio:1.0}, {upTo:10, ratio:0.75}, {upTo:15, ratio:0.6}, {upTo:9999, ratio:0.5}]`，即 **0~5 米 20 点 / 5~10 米 15 点 / 10~15 米 12 点 / 15 米外 10 点**（最大飞行距离 20 米；爆头在衰减后 ×2；生化英雄/强化伤害按同倍率缩放）。准星与射程线配色同步为四段（绿 ≤5 米 / 黄 5~10 米 / 橙 10~15 米 / 深橙 >15 米 / 红超距或遮挡）；README/首页护送说明同步。
- **读数变化**（2026-12-31 · 无头探针）：
  - 护盾优先级：治疗护盾 200 + 跨档护盾 1000 同时存在时命中一枪（15 伤），治疗护盾 200→185、跨档护盾保持 1000；治疗护盾清空后再命中一枪，跨档护盾 1000→985、博士 HP 不变；`dmgVip` 每次 +15。
  - 战绩拆分：伏击手 1.4 米命中护卫一枪，护卫 HP 100→85、`dmgGuard` 0→15。
  - 光环回血：护卫 40 血进入光环后 t=0.25s 切 `heal` 职责；3 秒连续计时满后首跳在 t≈4.06s +10，随后每秒 +10（5.07s→60、6.09s→70、7.12s→80）；受击探针：80→90（t=4.03s +10）后于 t≈4.83s 中枪掉至 50、`_auraHealT=0/_auraHealAcc=0`，之后 5.24~8.86s 无回血，约 3 秒后 t≈9.26s 恢复 +10（随后每秒 +10）。
  - 护送职责：将博士置于 (33.6,32)、10 名护卫全部放到 6.2 米环上，150ms 内 `_vipStallNoGuard=true`、`_escortGuardIdx=7` 且仅 1 名护卫 `_escDuty='escort'`；3.5s 后 `guardsNear=3`、`vipMoving=true`、护送职责已交还，博士推进至 (36.4,35.8)；满血护卫常规阵型站位外移至约 3.77 米。
  - 步枪四段射程（`evalDamageFalloff(20, d, 5, 20, 0.5, bands)`）：0/2.5/5 米 20（full）；5.01/7.5/10 米 15（0.75）；10.01/12.5/15 米 12（0.6）；15.01/19.9 米 10（0.5）。配置真源 `dmg=20、halfDmgDist=5、maxDist=20`，`SKWeaponEcon.getConfig()` 与 `SKSanity.WEAPON_ECON` 一致。
  - 门禁：全部改动 JS `node --check` 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（`plate:check` 0 错误、UI 审计 83 通过 / 0 失败、`smoke:modes` PASS）；探针页 0 pageerror。
- **下一批立项依据**：步枪 20 单发配合四段射程会显著提高中近距离 TTK，建议重跑 4 模式各 100 局蒙特卡洛复核 control/brawl/escort 胜率；若 escort 博士更易被击倒，优先调 `vipAuraHealPerSec`、`escortDutyRange`、伏击手备弹/换弹或 ADS 参数；若需要发布安装包，重新执行 `node tools/build-apk-assets.cjs` 同步 `android/assets/www` 并重打包。

## [返航录V4.3.3 · 步枪伤害分段衰减（≤8 米 1.0 / 8~14 米 0.8 / >14 米 0.5，全模式通用）与距离单位统一为米] — 2026-12-31

- **本批改动**：
  1. **步枪伤害分段衰减（`js/ai/sanity.js` `WEAPON_ECON.rifle`、`js/engine/weapon-economy.js` `DEFAULT_CFG.rifle` 同步）**：`halfDmgDist` 10.5 → 8.0，`maxDist` 保持 20.0（子弹最大飞行距离），新增分段表 `falloffBands: [{upTo:8, ratio:1.0}, {upTo:14, ratio:0.8}, {upTo:9999, ratio:0.5}]`。`evalDamageFalloff(baseDmg, traveled, halfDmgDist, maxDist, minDmgRatio, falloffBands)` 新增可选第 6 参：传分段表时按所在段直接取倍率（≤8 米 1.0 倍 / 8~14 米 0.8 倍 / >14 米 0.5 倍，边界含 8 与 14），未传时保持旧线性衰减（手枪 `halfDmgDist 7.5 / maxDist 14.5 / minDmgRatio 0.5` 不变）。15 基础步枪伤对应 15 / 12 / 8（7.5 四舍五入）。
  2. **分段表全链路透传（`weapon-economy.js`、`game.js`、`js/ai/bot-alert.js`）**：`getBallisticProfile` / `consumeShot` 返回 `falloffBands`；玩家开火（`game.js` 主射击入口）、AI `fireShot`、AI 盲射压制（`bot-alert.js blindBurst`）与 `spawnBullet` 均写入/携带 `falloffBands`；`applyBrawlBulletHit` 的两条命中分支（`_extHp` 模式与 `brawl` 模式）调用 `evalDamageFalloff` 时传入 `bulletObj.falloffBands`，全部模式（control / escort / demolition / brawl / bio / escape / expedition / boss 常规弹道等共用 `SKWeaponEcon` 的枪械）统一生效。
  3. **准星射程配色同步（`js/view/render.js`）**：准星与射程线按实际倍率着色——绿=满伤（≤8 米）/ 黄=中距衰减（8~14 米，0.8 倍）/ 橙=远距衰减（>14 米，0.5 倍）/ 红=超距或遮挡；右下角距离数字仍以米显示。
  4. **距离计量单位 格 → 米（全仓库 JS + index.html + README.md）**：按用户裁定将玩家可见/文档中的距离单位统一为「米」（数值口径不变，1 格 = 1 米）；覆盖 UI 文案、HUD、准星/标签距离、AI 提示文案、教程与 README，共 34 个文件批量替换 + 13 处动态拼接字符串手动修正；`CHANGELOG` 历史条目与 `tests/` 保持原样。README 增补「武器伤害口径（全模式通用）」说明。
- **读数变化**（2026-12-31 · 无头探针）：
  - 配置复核：`rifle.halfDmgDist=8`、`maxDist=20`、`minDmgRatio=0.5`、`falloffBands=[{upTo:8,ratio:1},{upTo:14,ratio:0.8},{upTo:9999,ratio:0.5}]`（`SKWeaponEcon.getConfig()` 与 `SKSanity.WEAPON_ECON` 一致）；槽位 1 弹道档案 `falloffBands` 长度 3。
  - 步枪衰减实跑（基础 15 伤）：0 米 15（1.0 / full）、4 米 15、8 米 15（边界仍满伤）、8.0001 米 12（0.8 / half）、10 米 12、14 米 12（边界仍 0.8）、14.0001 米 8（0.5 / over）、19.99 米 8；手枪线性兜底未变（7.5 米 35 → 14.5 米 18 / 0.5）。
  - 门禁：`node --check` 全部改动 JS 0 错误；`npm run t3:check` PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（`plate:check` 0 错误、UI 审计 83 通过 / 0 失败、`smoke:modes` PASS）；探针页 0 pageerror。
- **下一批立项依据**：步枪分段阈值与倍率集中在 `falloffBands`（改动只需两处同步或改为单一真源引用）；若后续调 8 / 14 米边界或 0.8 / 0.5 倍率，同时同步准星配色阈值（`render.js` 中 `aimRatio<0.6` 判橙、`<0.999` 判黄）与 README/CHANGELOG 描述即可。若要发布新安装包，需重新执行 `node tools/build-apk-assets.cjs` 同步 `android/assets/www`。

## [返航录V4.3.3 · 护送平衡三调：伏击手换弹 1.5s / 备弹 3s +5、博士跨档无敌改为 1000 点 20s 均匀衰减护盾] — 2026-12-31

- **本批改动**：
  1. **伏击手节奏再回调（`js/ai/sanity.js` `MODES_EXT.escort`、`js/modes/escort.js` 兜底默认值 3 处、`js/ui/home.js`、`README.md`）**：`ambushReloadSec` 1.05 → 1.5s（与步枪默认换弹 1.5s 齐平，仍快于护卫 1.6s）；`ambushBulletRegenSec` 2.5 → 3.0s；`ambushReserveRegenAmt` 保持 5（即伏击手备弹 `+5 / 3s`，护卫仍 `+5 / 5s`）。
  2. **博士跨档无敌改为衰减护盾（`js/ai/sanity.js`、`js/modes/escort.js`、`js/game.js`）**：移除 `vipTierCrossInvulnSec: 2.0` 与降档时的 `_extInvulnT` 授予，新增 `vipTierCrossShieldHp: 1000`、`vipTierCrossShieldDecaySec: 20`；降档瞬间给博士挂 `_vipTierShieldHp = 1000`（重复跨档刷新为满值），在 aiTick 中按 50 点/秒线性衰减，归零或被打空即消失。新增护送实现导出 `absorbVipTierShield(G, vip, dmg, src)`：子弹（`game.js applyBrawlBulletHit`，先于治疗护盾与本体扣血）、刀（`game.js` 刀击分支）、手雷（`escort.js` 爆炸循环，先于 200 治疗护盾）命中博士时优先由跨档护盾吸收，溢出部分继续按原链路结算（治疗护盾 / 本体 HP / 档位同步）。ADS 冷却清零与受击还击冷却清零不变；`_extInvulnT` 字段保留供 control/demolition/boss 等模式继续使用，护送博士不再获得无敌。
  3. **HUD 与提示同步（`js/modes/escort.js`）**：`syncVipTier` 跨档播报 / 反馈 / banner 文案由「无敌 2.0s」改为「跨档护盾 1000（20s 均匀衰减）」；顶栏、博士头顶胶囊、顶部状态条与博士身周光环（改为青色 `rgba(125,211,252)` 圈）在护盾存在时显示 `跨档护盾 当前/1000`；博士死亡 / 清场 / onKill 清零护盾字段。
- **读数变化**（2026-12-31 · 无头探针）：
  - 配置：`ambushReloadSec=1.5`、`ambushBulletRegenSec=3`、`ambushReserveRegenAmt=5`、`vipTierCrossShieldHp=1000`、`vipTierCrossShieldDecaySec=20`，旧 `vipTierCrossInvulnSec` 已移除。
  - 跨档探针（Map 2 护送，博士 2050→1990 跨过 2000 线）：`syncVipTier` 返回 `1→2 down:true`，护盾 `1000/1000`、`_extInvulnT=0`、`_vipAdsCD=0`、`_vipHurtCD=0`；等待 1003ms 后护盾 956.7（按帧步长衰减约 43.3，折合 50 点/秒）；把护盾置 4 后等待 300ms → `0` 且 `_vipTierShieldMax=0`。
  - 子弹吸收探针（玩家为伏击手，跨档护盾 1000、博士 1990 血，1.6 格近距 `fireShot` 命中）：护盾 1000 → 970（吸收 30 伤害，余量继续由衰减计时处理），博士 HP 保持 1990 未变；探针页 0 pageerror。
  - 门禁：`npm run t3:check` PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（`plate:check` 0 错误、UI 审计 83 通过 / 0 失败、`smoke:modes` PASS）；全部改动文件 `node --check` 0 错误。
- **下一批立项依据**：跨档护盾已替代旧无敌，若实测二档/三档博士过肉或过脆，优先调 `vipTierCrossShieldHp` / `vipTierCrossShieldDecaySec`（不改吸收入口）；伏击手换弹 1.5s、备弹 +5/3s 若仍偏强，先看 `ambushReloadSec` 与 `ambushBulletRegenSec`。后续如做版本发布，需重新执行 `node tools/build-apk-assets.cjs` 同步 `android/assets/www` 并打包 APK/EXE。

## [返航录V4.3.3 · 竞技 AI 受袭还击与伏击手节奏回调：暗室线索还击 / ADS 受击反击 / 连续腰射散布上调 + 全端重打包] — 2026-12-31

- **本批改动**：
  1. **母底受袭线索模块（新增 `js/ai/bot-alert.js`，`index.html` 加载清单同步；数值真源 `SKSanity.ALERT` + `AI_DIFFICULTY[*].alert*`）**：`noteShot`（`spawnBullet` 单点写入，玩家/AI 同源）记录枪声与枪口焰，`noteHit`（`game.js` `notifyExtHit` 由子弹/刀受击 + 护送手雷爆炸写入，模式 `onUnitDamaged` 接收）记录中弹；`tick` 为 AI 生成**带误差的方位线索**（枪口焰 ≤12 格且 LOS ±0.16 rad / 同舱可闻枪声 ±0.36 rad / 中弹共享 ±0.24 rad，同向连发按圆均值融合并按 0.86 收敛，5s 过期），不新增视野、不给精确坐标。`respondGuard` 负责反应延迟（低 0.42~0.72s / 中 0.28~0.48s / 高 0.15~0.28s）、按波次固定追兵（离博士最近 K 名：低 2 / 中 2 / 高 3，离博士 leash 7 格）、沿线索推进、停步时在 ±err 内正弦扫掠手电、盲射压制（仅追兵、线索 0.75s 内、前沿线索 5 格 LOS 探测避墙，每轮 2/3/3 发、额外散布 0.17 rad×难度、冷却 1.6s，走 `SKWeaponEcon.consumeShot` 同源耗弹与 `ctx.spawnBullet` 同源弹道）与精确还击交接（真视野内目标仍走 `findNearestEnemy` + `aiBurstFire`，不绕过 `observerVisionAt`）。
  2. **护送护卫受袭还击接入（`js/modes/escort.js` aiTick 护卫分支）**：护卫帧首调用 `SKBotAlert.tick`，警戒期间扫描上限切到 `alertRangeDark/Lit`；`alertActive` 时由 `respondGuard` 接管，跳回阵型/防区；博士或护卫中弹、同舱枪口焰/枪声均触发；警戒波次结束（5s 无新线索）清空追兵指派并回归阵型/防区。`onUnitDamaged` / `noteVipHitBy` 注册到 escort 实现并供 `game.js` 调用；`game.js` 新增 `notifyExtHit`，`spawnBullet` 追加 `SKBotAlert.noteShot`；`applyBrawlBulletHit` 护送分支与刀击分支写入受击通知。
  3. **博士 ADS 受击还击（`js/modes/escort.js`、`js/ai/sanity.js`）**：ADS 新增独立计时 `_vipHurtCD`，冷却时长与 ADS 同档（一档 `vipAdsCD` 10s / 二档起 `vipTier2AdsCD` 7s），与拦截手雷的 `_vipAdsCD` 互不占用；博士本体或治疗护盾中弹写入 `_vipHurtClue`（1.2s 排队有效），冷却就绪且当前无在途点射时触发 `_vipAdsCounter`（`src:'hurt'`）朝来袭方位打一轮 `adsShots` 发 25 伤点射；`vipAdsCounterRange` 16 → 20 格（覆盖步枪 20 格最大射程）；拦截手雷与受击还击的逐发跟踪统一为仅在目标处于博士真视野（`observerVisionAt`）内才精确跟踪，否则沿手雷来向/受击瞬间方位盲射；跨档降档清零 `_vipHurtCD`，博士死亡/清场清空 `_vipHurtClue`。玩家为开枪者时触发一条 toast 提示。
  4. **伏击手节奏回调（`js/ai/sanity.js`、`js/ui/home.js`、`README.md`）**：`ambushReloadSec` 0.85 → 1.05s（仍快于护卫 1.6s）；`ambushBulletRegenSec` 2.0 → 2.5s；`ambushReserveRegenAmt` 10 → 5（伏击手每次备弹回复与护卫同量 +5，周期仍为 2.5s vs 护卫 5s）；`escort.js` 内四处兜底默认值与首页/README 文案同步。
  5. **连续腰射散布小幅上调（`js/ai/sanity.js` WEAPON_ECON、`js/engine/weapon-economy.js` DEFAULT_CFG 同步）**：步枪 `scatterGrow` 0.022 → 0.025、`maxScatter` 0.115 → 0.12；手枪 `scatterGrow` 0.026 → 0.028、`scatterRecover` 0.18 → 0.07、`maxScatter` 0.065 → 0.072（原回缩速度 0.18/s × 0.34s 射击间隔大于单发增幅，手枪连射实际不累积散布；调后 4 发连射可真实累积）；所有步枪/手枪共用同一套 `consumeShot` 与 `getCurrentScatter` 公式，玩家与 AI 同源。
  6. **版本升级与全端重打包（发布批次）**：`js/config/version.js`、`package.json`、`index.html`、`README.md`、`AGENTS.md`、`js/main.js` 与 `CHANGELOG.md` 版本口径统一升至 `返航录V4.3.3` / `4.3.3`；Android `versionCode 11 → 12`、`versionName 4.3.2 → 4.3.3`；`node tools/build-apk-assets.cjs` 重新同步 `android/assets/www`（321 个文件 / 45.9 MB）后重建 `android/ReturnLog.apk` 与 `windows/ReturnLog.exe`；公开仓经 `_public-release` 导出仓脱敏发布至 GitHub `main`，并在 GitHub Release `returnlog-v4.3.3` 上传 APK / EXE 附件。

- **读数变化**（2026-12-31 · 实跑/无头探针）：
  - 护送暗室还击探针（Map 2 护送，玩家为伏击手，暗室 9 格同舱 LOS 对博士连续射击 3.2s/24 发）：开火前基线 0 名护卫警戒、`_aiBlindShots=0`、`_vipHurtCD=0`；开火后 0.1s 内 10/10 护卫进入受袭警戒并取得线索；低难度追兵 2 名（`_blindShots` 仅这 2 人各 2 发，其余 8 人为 0）沿线索推进至 5.2~5.4 格进入手电锥后转入精确还击；盲射 t=0.6s 起触发（3.2s 共 4 发 `_aiBlindShots=4`）；ADS 受击还击 t=0.2s 触发（`src:'hurt'`、`left 2→1→null`、`hurtCD=10.0` 递减，同期 `_vipAdsCD` 仍为 0 未被占用）；站桩无规避夹具 3.2s 内承伤 255（ADS 3×25 + 盲射/还击）；停止开火 5.8s 后 10 名护卫警戒全部归 0（`alertN=0`）。线索误差经 24 发连射由 0.16 收敛至 0.06 下限（`clue.err`）。
  - 门禁：`npm run smoke:modes` PASS 59 / FAIL 0；`npm run ci:gate` 3/3 阶段 PASS（`plate:check` 0 错误、UI 审计 83 通过 / 0 失败、`smoke:modes` PASS）；`npm run t3:check` PASS 8 / WARN 4（既有 WARN）/ FAIL 0；全量改动文件 `node --check` 0 错误；探针页 `pageerror` 0 / `console.error` 0。
  - 打包与版本实跑：`aapt2 dump badging android/ReturnLog.apk` → `versionCode='12' versionName='4.3.3'`；APK 45,452,581 字节、EXE 45,415,936 字节；`android/assets/www` 321 文件、`www/js/config/version.js` 为 `返航录V4.3.3`、`www/js/ai/bot-alert.js` 已收录。
  - 散布配置口径：步枪连射净增 ≈ +0.0075 rad/发（0.025 − 0.14×0.125），第 15 发触顶 0.12（改前净增 0.0045，第 20 发约 0.102）；手枪第 1~4 发瞄准散布 0.008 / 0.012 / 0.016 / 0.021 rad（改前恒 0.008）。
- **下一批立项依据**：本轮受袭还击先落在护送（护卫 + 博士 ADS）；母底 `SKBotAlert` 已可直接给 `control`/`demolition` 复用（各自 `aiTick` 可见目标为空时调 `tick`，用 `respondGuard` 或简化转向/压制即可），并顺手修掉 `demolition.onBulletHit` 签名不匹配导致的 `recordHitThreat` 死代码。若实测伏击手体感过强/过弱，优先调 `SKSanity.ALERT` 的 `blindSpreadRad`/`blindCDSec`/`clueTtlSec`/`leashR` 与 `AI_DIFFICULTY[*].alert*`，不改母底逻辑；若觉 ADS 受击还击过痛，先调 `adsShots`/`adsCD` 或缩短 `adsHurtClueMaxAgeSec`。

## [返航录V4.3.3 · 博士分阶段血量机制：3000 血三段档位、跨档刷新 ADS 与 2s 无敌（仅 Map 2 护送）] — 2026-12-31

- **本批改动**：
  1. **档位划分与统一同步入口（`js/modes/escort.js`、`js/ai/sanity.js`）**：`MODES_EXT.escort` 新增 `vipTierThresholds:[2000,1000]`、`vipTier2AdsCD:7`、`vipTier2SpeedAdd:0.5`、`vipTier3Tenacity:0.5`、`vipTier3AdsExtraShots:3`、`vipTierCrossInvulnSec:2.0`；新增 `vipTierOf(hp,hpMax)`（`hp>2000` 一档 / `1000<hp<=2000` 二档，2000 已算二档 / `hp<=1000` 三档，1000 已算三档）与 `syncVipTier(G,vip,{fromDamage})`，在子弹（`game.js`）、刀（`game.js`）、手雷爆炸、医疗间治疗 tick 四处 HP 变化后统一调用，`tick` 内再做一次幂等兜底；直接致死（`hp<=0` 或已倒地）只记录档位，不给无敌 / 不清零 ADS 冷却 / 不涨 `tierBreaks`。
  2. **二档（HP ≤ 2000）**：ADS 拦截冷却由一档 10s 降为 **7s**（`vipTier2AdsCD`，`adsCD` 按当前档位实时读取）；移动速度 +0.5 格/秒（2.5 → 3.0 格/秒），移速统一收口到 `game.js` 的 `moveSpeed`——`sp=(MOVE_SPEED×vipSpeedMul+二档加成)×减速系数`，`escort.js` 两处推进不再二次乘 `vipSpeedMul`。
  3. **三档（HP ≤ 1000）**：累计继承二档全部效果，额外获得 50% 韧性（所有减速幅度 ×0.5：受击叠层 10%/层→5%/层、手雷 50%→25%，两者叠乘后统一折算）与 ADS 拦截点射额外 +3 发（3→6 发）。
  4. **跨档收益与回血升档（`js/modes/escort.js`）**：受伤降档瞬间 ADS 冷却清零立即可用（`_vipAdsCD=0`，当帧即可拦截）+ `_extInvulnT` 取 max(当前, 2.0) 获得 2 秒无敌 + 触发跨档特效/横幅/音效/震屏；医疗间回血升档时低档收益由移速与 ADS 入口实时按档位读取自动失效，不强行延长在途 ADS 冷却，重置 `_vipTier` 以便再次被打回低档时可重新触发跨档。
  5. **跨档特效（`js/view/render-fx.js`、`js/modes/escort.js`）**：新增 FX 类型 `tierBreak`——内环白闪 0.2s + 外环双冲击波 0.8s（主环 + 错开 0.16 的虚线副环）+ 12 条径向射线 + 8 颗火星，二档琥珀 `#FB923C`、三档赤红 `#FF6B61` 且尺寸 ×1.25；降档另叠 1~2 层 `shield` 与 `blood`；升档为青绿柔光 `rgba(127,227,180)`（0.6s 双环 + 4 条上挑光线）。配合双行飘字「跨档！」、战斗反馈行、2.2s / 3.0s 横幅、短强震（二档 0.20s/4.8、三档 0.26s/6.2）与命中音效（三档叠爆炸音）。
  6. **HUD 三段血条与档位读数（`js/modes/escort.js`）**：博士头顶 108×6 血条在 2000 / 1000 血线处留 2px 缺口并分段着色（一档 `#FACC15` / 二档 `#FB923C` / 三档 `#FF6B61`），三档呼吸脉冲，跨档 0.75s 闪白（升档 0.55s 闪青绿）；标签追加【二阶】/【三阶】，状态行追加档位 / 韧性 / ADS 发数 / 无敌倒计时；`hudMeta.text` 与顶部状态横条同步输出档位、无敌与 ADS 冷却；伏击方提示改为「抓 ADS 冷却补雷：一档 10s / 二档起 7s」。
- **读数变化**（2026-12-31 · 实跑）：
  - 无头浏览器档位实测：`3000→2050` 仍一档；`2050→2000` 触发 1→2 降档（`invuln=2.00`、`adsCD=0`、`tierBreaks=1`、新增 3 个 FX）；`1500→1000` 触发 2→3 降档（`invuln=2.00`、`adsCD=0`、`tierBreaks=2`）；回血 `1000→1001` 升 3→2（`tierRises=1`、不延长在途 `adsCD`）、`1001→2500` 升 2→1；`2500→1999` 可再次触发跨档（`tierBreaks=3`）。
  - 移速实测（`ctx.moveSpeed`，格/秒）：一档 2.5 / 二档 3.0 / 三档 3.0；手雷减速 50%：一档 1.25 → 三档 2.25；受击 3 层（-30%）：一档 1.75 → 三档 2.55；二档 1 层 2.7 / 三档 1 层 2.85；三档受击 3 层 + 手雷 2.025。
  - ADS 实测（真实手雷触发）：一档冷却 9.73（基础 10s）· 点射 3 发；二档冷却 6.75（7s）· 3 发；三档冷却 6.75（7s）· 点射总数 6 发。
  - 真实伤害入口：手雷跨档 `2050→1982`（二档、`invuln=1.70`、`adsCD=0`、`tierBreaks+1`）；子弹跨档 `1020→990`（三档、`invuln=1.80`、ADS 立即拦截后进入 7s 冷却、`tierBreaks+1`）；致死（三档 40 血被 68 伤手雷打死）`hp=0`、`invuln=0`、`adsCD` 不清零、`tierBreaks+0`、`vipDead=true`；`hp=0` 但 `alive` 尚未置假的瞬间同样只记档位不给收益。
  - 门禁：`t3:check` PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`smoke:modes` PASS 59 / FAIL 0，零 pageerror / 零 console.error；`ci:gate` 3/3 阶段 PASS（plate:check 0 错误、ui-e2e-audit 83 通过 / 0 失败、smoke:modes PASS）。
- **下一批立项依据**：本轮档位阈值与各档收益全部走 `MODES_EXT.escort` 配置，后续调参只改配置不改逻辑；未升版本号（仍为 V4.3.2），发版批次再统一升 `返航录V4.3.3` 并打包。若后续要给一档也加特效或给三档加新机制（如 ADS 拦截半径扩大），在 `syncVipTier` 与 `escort.js` ADS 入口按 `vipTierNow` 追加分支即可。

## [返航录V4.3.2 · 护送仓库阶段 AI 攻防重做：伏击机动堵截 + 护卫防区姿态（仅 Map 2）] — 2026-12-31

- **本批改动**：
  1. **伏击方仓库阶段机动堵截（`js/modes/escort.js`、`js/ai/sanity.js`）**：`wpIdx <= 1` 的伏击 AI 不再冲向仓库中心 `wps[1]`（51.9,17.4）固定驻守；`pickAmbushWhSpot` 改为每 0.7~0.9s 动态选点——博士未入仓时围绕仓库南入口内圈按角色占侧翼/后侧射界位并盯住入口，博士入仓后围绕其当前位置在 5.0~9.4 格射界内（理想 6.8 格）重选堵截点；全环 16 向候选 × 多半径，优先与博士有视线（+8）、贴掩体（+2.2）、侧翼偏好、避开正中 3.4 格（-3）、避开队友 2.4 格内扎堆，常规刷新贴近上一落点防左右横跳，站满 1.6s（无接敌）/2.8s（接敌）或被压近 5.0 格后强制换位（`_whSwitch` 要求旧点 ≥1.8 格）；被护卫压近时 `pickWhEscape` 仅在仓库主连通域内反方向拉扯；接敌时正常步枪短点射 + 手雷策略；新增策略参数 `whMinDist/whMaxDist/whIdealDist/whCenterAvoidR/whRefreshSec/whHoldSec/whWaitHoldSec/standRepositionSec`。
  2. **护卫仓库/目标舱防区姿态（`js/modes/escort.js`、`js/ai/sanity.js`）**：新增队伍级 `assignGuardDefenseSlots`——当博士停步巡检（`inspectT > 0`）或身处当前/上一目标舱（含仓库）时，所有护卫按威胁轴向（`escortThreatInfo`：可见伏击者加权合向量 → 6s 记忆 → 回退仓库西入口/路由前方）分扇区，在深 2.4~6.0 格的 **0.4 格绝对栅格**（与寻路格同相位，可命中货架 0.8 格窄缝 x=51.8）上贪心互斥指派同舱可站立/主连通域点（间距 ≥1.55 格，逐级放宽），评分含扇区对齐、光环内 +2.4、掩体 +2.0、威胁向视线 +1.8、就近微调；`st._defSig` 在博士移动 ≥1.2 格/威胁角变化 ~0.6rad/人数变化时重派，0.55s 节流；各房间通用，不再只在仓库生效。
  3. **护卫过门/窄道拥堵修复（`js/modes/escort.js`、`js/game.js`）**：`doorBlockedNow` 改为仅真实受阻门（`_doorWaitT > 0.12`）才后撤，开放通口贴门不再把护卫弹回门外；`separateAgents` 在护送模式对双方均在沿路径排队的 AI 豁免横向分离推挤（玩家不豁免），避免在仓库货架 0.8 格窄缝互相顶偏堵死；复活时清空 `_whSpot/_defSpot/_ambSlotPt/_defSig` 等走位缓存。
  4. **伏击方通用站桩换位与掩体偏好（`js/modes/escort.js`）**：中远距对枪阶段（`wpIdx >= 2`）在射界点连续站桩超过 `standRepositionSec`（2.6s）后换侧翼掩体位（`_ambFlankFlip` 倾斜候选角并惩罚原位置）；`aiAmbushPickSpot` 增加 `SKGeo.inCover(1.15)` 掩体加分。
  5. **版本升级（`js/config/version.js`、`package.json`、`index.html`、`README.md`、`AGENTS.md`、`android/`）**：升至 `返航录V4.3.2` / `4.3.2`，Android `versionCode 11` / `versionName 4.3.2`；本版打包收录：玩家/人机复活落点主连通域防口袋修复、护送仓库阶段 AI 攻防重做（伏击机动堵截 + 护卫防区姿态 + 窄道排队豁免 + 站桩换位）。
- **读数变化**（2026-12-31 · 实跑）：
  - 真实对局 14s 采样（仓库阶段）：伏击方在仓内静止采样占比由 **0.73 → 0.08**（另两轮 0.10 / 0.17），平均每次 0.5s 位移 0.37 → 1.24~1.46 格；接敌前伏击方占位从 4 人挤在 (51.8,16.5~18.5) 仓库正中变为分占西侧 (44~47,17~22)、东侧 (57~60,17~19)、北缝 (51.8,12~14) 等掩体位并持续换位。
  - 护卫进仓：豁免窄缝互推后，VIP 入仓期间护卫在仓内人数序列 2→4→7→10/10（约 3.5s 内全员入仓铺开）；改前同阶段大量护卫滞留门口 (49~54,28~34) 或堵在南门，仓内长期 1~4 人。
  - 仓库阶段博士战损：3000→2662~2760（-240~-338）；改前为 3000→2000（-1000，4 名伏击手贴脸站桩集火）。移除“正中呆站”后爆发伤害下降，交战节奏由 5~7s 速刷转为持续拉扯。
  - 16 局护送无头仿真（900 步 / 局）：0 异常、0 NaN、`canStand` 违规 0；仓库后继续推进至 wp6（进度 ~57%）；`smoke:modes` PASS 59 / FAIL 0、零 pageerror；`t3:check` PASS 8 / WARN 4 / FAIL 0；`ci:gate` 3/3 阶段 PASS（83 通过 / 0 失败）。
- **下一批立项依据**：本轮已落地的是“威胁记忆 + 扇区防区指派 + 动态侧翼堵截 + 排队窄道豁免”四类算法；仍可继续扩大的方向：① 护卫/伏击的**集火协同**（同目标优先级/分火避免 10 人齐射溢出）；② 伏击方**手雷与推进同步**（2 人投雷逼位 + 2 人侧翼前压的节奏脚本）；③ 入舱前的**护卫前卫先占点**（vanguard，2 名护卫提前 1 个航点进入目标舱架枪，缓解进舱即被动）；④ 用蒙特卡洛对 `AI_PROFILES.escort` 新权重做批量胜率/战损标定；⑤ 仓库窄缝属地图几何，如后续愿意改动 `map2.js` 货架间距可从根上消除单格瓶颈。

## [返航录V4.3.2 · 护送巡检进度单调修复、机器人 300 血与复活安全兜底（仅 Map 2）] — 2026-12-31

- **本批改动**：
  1. **巡检进度回退修复（`js/modes/escort.js`）**：`computeVipProg` 在博士抵达航点进入巡检绕圈（`inspectT > 0`）或医疗间治疗（`medHealing`）期间将当前段计为已完成，不再因博士绕圈移动导致 `rem` 增大而进度回退；`tick` 写回进度时改为 `Math.max(上一值, 新值)`，保证进度条单调递增。
  2. **机器人 / 医疗无人机 300 血（`js/ai/sanity.js`、`js/modes/escort.js`、`js/game.js`、`js/view/render.js`）**：护送配置 `medbotHp` / `secbotHp` 由 `2` 提升至 `300`；`damageBot` 在护送模式按实际伤害扣血（子弹/刀 50、手雷按爆距 34~68），其余模式仍保持每次 1 点；渲染层对 `hpMax > 12` 的机器人改绘 58px 连续血条（绿/琥珀/红），标签在护送模式显示「HP 当前/300」。
  3. **伏击方开局仓库集结堵截（`js/modes/escort.js`）**：`wpIdx <= 1`（博士尚未离开仓库）期间，伏击方首次 AI 决策为分配仓库内圈集结位（围绕仓库航点 `wps[1]` 用 `pickEscortSquadPoint` 校验可站立并散开，间距 ≥1.2 格），初始寻路目标由博士出生点改为仓库集结点；抵达后在仓库驻守，对进入射程的护卫/博士点射与投雷；`wpIdx >= 2` 后恢复原有中远距游击逻辑。
  4. **博士免疫手雷击退（`js/modes/escort.js`）**：手雷爆炸仍对博士施加 50% 减速，但 `applyKnockback` 以及 `triggerHitFeedback` 的常规受击退对 `_isVip` 跳过，护卫仍保留 1.2 格手雷击退。
  5. **人机复活卡掩体修复（`js/game.js`、`js/modes/escort.js`、`js/modes/control.js`）**：通用 `randIn` 增加连续碰撞 `_geoCanStand(x, y, MOVE_R + 0.02)` 校验并把失败兜底改为 `nearestFree(..., MOVE_R + 0.02)`；护送 `roomFreePoints`（用于伏击方复活与落点）与热点 `zonePoints` / `roomPoints`（用于复活区与换舱兜底）统一追加 `SKGeo.canStand(x, y, 0.32)` 过滤，确保所有候选落点都离开掩体/墙体碰撞圈。
  6. **真人复活不落“边缘口袋”（`js/engine/geo.js` 及全部复活选点入口）**：新增房间主连通域底座 `SKGeo.inRoomMain(room, x, y, r)` / `SKGeo.roomMainPoint(room, r)`——按 0.2 格栅格对房间内 `_staticCanStand` 可站立区做 4 邻域连通域，只保留最大连通域并给出确定可站立的锚点（缓存随 `rebuild` 失效）。`game.js` 的 `randIn` 与 `bridgeSpawnSpots`、`control.js` 的 `zonePoints` / `roomPoints`（及空池兜底）、`escort.js` 的 `roomFreePoints` / `pickEscortSquadPoint` 校验（及 `safeFallbackInRoom` 兜底）、`boss.js` 的 `pickRoomSpot`、`SKRespawn.sampleRoomPoints` 全部叠加主连通域过滤；可站立但被掩体/厚墙围死的边缘小块（生态舱花槽边、引擎室反应堆侧沿等）不再作为复活落点，兜底也不再退回 `nearestFree` 口袋而是房间主连通域锚点。
- **读数变化**（2026-12-31 · 实跑）：
  - 无头浏览器实测：Map 2 护送新局 `botHp = { secbot: 300, medbot: 300 }`、`botHpMax = { secbot: 300, medbot: 300 }`；连续 22 秒采样 44 次 `vipProg` 无任何回退（`PROG_DROPS 0`），进度稳定递增至 20.16%；零 pageerror。
  - 伏击方开局：1.2s 时 4 名伏击方寻路终点均为仓库内集结点（51.9,15.85 / 53.45,17.4 / 51.9,18.95 / 50.35,17.4），4.4s 时全部位于 `warehouse` 内；手雷实测博士 `slowT=1.93`、`knockT=0`、`kv=0`（无击退），护卫 `slowT=1.93`、`knockT=0.15`、位移 0.36 格（击退生效）。
  - 复活落点：`control` 120 秒仿真与 `escort` 169 秒仿真结束后，全部 14 名存活/倒地人机经 `SKGeo.canStand(x,y,0.30)` 检查违规 0 人（`bad: []`），零 pageerror。
  - 主连通域过滤（2026-12-31 补测）：Map 2 各舱可站立点中，`inRoomMain` 剔除的孤立口袋共 1277 个 0.25 格采样点（ecosys 160、engine 298、airlock 132 等），全部主连通域锚点 `canStand && inRoomMain` 通过；真实对局中反复击杀玩家 24 次/模式，`control` / `escort` / `brawl` 复活落点 `canStand(0.30) && inRoomMain` 全部通过（首次 control 样本为尚未到复活计时的初始位置，其余 71 次复活 0 违规）；`control` / `escort` / `brawl` 各 14 局仿真中存活/倒地角色 `canStand` 违规 0、`inRoomMain` 不通过仅出现在门口/贴墙行走点（非复活落点）；`openSpawns` 12 个开局点全部通过；零 pageerror。
- **下一批立项依据**：机器人 300 血为按伤害扣血模型，若后续加入手雷以外的高伤道具，沿用 `damageBot(kind, attacker, cause, dmgAsked)` 第四参传入即可；经典推理模式的 `BOT.secbotHp/medbotHp = 1` 保持不变。新增复活/落点入口时统一走 `SKGeo.inRoomMain` + 主连通域锚点兜底，勿只做 `canStand` 判定。

## [返航录V4.3.1 · 护送平衡二轮：博士 3000 血 / 2.5 格每秒、伏击手强化与手雷击退减速（仅 Map 2）] — 2026-12-31

- **本批改动**：
  1. **博士数值（`js/ai/sanity.js`、`js/modes/escort.js`、`js/game.js`、`js/ui/home.js` 等）**：`MODES_EXT.escort.vipHp` 由 `4000` 下调至 `3000`；`vipSpeedMul` 由 `0.75` 下调至 `0.625`（基础 4.0 × 0.625 = **2.5 格/秒**），全部兜底/简介/README 同步为 3000 与 2.5 格/秒口径。
  2. **伏击手强化（`js/ai/sanity.js`、`js/modes/escort.js`、`js/engine/weapon-economy.js`）**：`ambushBulletRegenSec` 由 5s 缩短为 **2s**、新增 `ambushReserveRegenAmt: 10`（护卫仍为每 5s +5）；`ambushReloadSec: 0.85` 经 `getRifleSpec` 仅对 `escort` 伏击手生效（护卫仍 1.6s）。
  3. **版本升级（`js/config/version.js`、`package.json`、`index.html`、`README.md`、`AGENTS.md`、`android/`）**：升至 `返航录V4.3.1` / `4.3.1`，Android `versionCode 10` / `versionName 4.3.1`。
  4. **手雷逻辑与效果（`js/modes/escort.js`、`js/view/hud.js`）**：`ambushNadeRegenSec` 确定为 **4s**（回退此前的 2s 调整，恢复节奏保持 4 秒/颗）；HUD 槽位改为 `cG > 0` 即 `ready`、仅 0 颗时显示恢复倒计时（不再要求攒到 2 颗才亮起）；手雷爆炸命中护卫/博士时写入 `_escNadeSlowT = 2.0s` 并以 `applyKnockback(tg, hitAng, 1.2, 0.22)` 击退；`game.js` 的 `moveSpeed` 对 escort 慢速单位乘以 `nadeSlowMul = 0.5`，爆炸不再叠加博士受击层数减速，保持雷伤减速精确 **50%**；`ambushNadeMax` 上限 2 保持，1 颗即可投掷。
- **读数变化**（2026-12-31 · 实跑）：
  - 无头浏览器实测：Map 2 `vipHp=3000 / vipHpMax=3000`；200ms 采样博士推进移速约 2.59 格/秒（配置 4.0 × 0.625 = 2.5）；伏击手手雷为 1 颗时 HUD 槽位 `tac-slot ready`、按 G 可立即投出（1→0），4s 后回复到 1；伏击手 `getRifleSpec().reloadSec = 0.85`（护卫 1.6）、备弹 0→10 且 0.85s 完成换弹；手雷命中护卫后 `slowT=1.8`、`hp 100→32`、目标被击退且 `_knockV` 有效；零 pageerror。
- **下一批立项依据**：本轮仅调 Map 2 护送（`escort` 当前仅绑定 Map 2），未改动 `control` / `demolition` 的手雷与武器经济；后续如回调伏击手强度，优先调整 `ambushReloadSec`、`ambushReserveRegenAmt` 与 `nadeSlowSec` 三项，不改结构。

## [返航录V4.3 · 护送 VIP 全 11 舱单圈、博士 3.0 格/秒与护航光环加分] — 2026-12-31

- **本批改动**：
  1. **Map 2 护送全 11 舱单圈路线（`js/ai/sanity.js`、`js/modes/escort.js`；`js/data/maps/map2.js` 锚点保持同步）**：`MODES_EXT.escort.waypoints` 更新为 `bridge → warehouse → cam → transit → fun → armory → med → airlock → engine → ecosys → power → bridge`（12 个路径点 / 11 段航程 / 覆盖全部 11 舱）；`buildWaypoints` 默认兜底同步；`med` 保持中段触发 10s 治疗与 200 护盾。
  2. **博士推进移速 3.0 格/秒（`js/ai/sanity.js`、`js/modes/escort.js`）**：`vipSpeedMul` 由 `0.925` 下调为 `0.75`（基础移速 4.0 × 0.75 = 3.0 格/秒；`escort.js` 两处推进与巡检均按 0.75 兜底，巡检 0.72 倍比例不变；受击减速倍率与血量/ADS/医疗机制保持不变）。
  3. **护送光环加分机制（`js/ai/sanity.js`、`js/modes/escort.js`、`js/ui/home.js`）**：`MODES_EXT.escort` 新增 `auraScoreR: 4.5`、`auraScoreRate: 1`，`vipAuraRadius` 同步 4.5；正式开局（`!G.prepT`）、非暂停、未结算、博士存活未倒地时，护卫在距博士 ≤4.5 格内按 `dt * auraScoreRate` 浮点累加，满 1 进 1（`>= 1 - 1e-9` 防浮点抖动），经 `ctx.addStat(a, pts, 'escortAura', pts)` 计入个人战局积分与结算榜；离开光环/倒地立即停增；`hudMeta.roleText` 在护卫身处光环时显示「· 护航中 +1/s」，`SCORE.escortGuardAuraPerSec` 兼容字段同步为 1；`js/ui/home.js` 护送简介、护卫说明与规则补入光环持续获得护航积分（4.5 格、每秒 +1）与全 11 舱路线口径。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）；`npm run smoke:modes`：PASS 59 / FAIL 0，零 pageerror / 零 console.error。
  - 护送实测：`modeState.wps` 共 12 点、去重房间 11 个且含 `transit`/`fun`，全部 `canStand=true`，11 段 A* 全部连通（各段 17.2~35.2 格）；实测 200ms 采样瞬时移速约 3.0 格/秒（`vipSpeedMul=0.75`、基础 4.0）；玩家护卫贴近博士 3.2s 累计 `escortAura=3`、`score=3`，移出光环后 1.6s 分数与累加器均不再增长，HUD 显示「护卫 · … · 护航中 +1/s」，零 pageerror。
- **下一批立项依据**：护送路线延长至全 11 舱后，240 秒局时与伏击方截杀节奏建议结合 `smoke:modes` 与蒙特卡洛多跑几组种子复核胜率；若后续调整 `vipAuraRadius` 需同步 `auraScoreR` 保持一致。

## [返航录V4.2 · 发布前终极抛光：8 模式 UI/文案/HUD 收口与 README 双战区同步] — 2026-12-31

- **本批改动**：
  1. **护送 VIP 开局弹窗与散开出生（`js/view/render.js`、`js/game.js`、`js/engine/meeting.js`、`js/modes/escort.js`）**：`banner(text,dur,title)` 支持显式标题；`render.js` 新增 `bannerModeTitle`（护送 VIP / 热点争夺 / 爆破模式 / 上层生化·内部扩散 / 下层生化·前线失控 / 人类守卫核心 / 经典推理），终结者时刻仅由 `meeting.js` 显式传 `TERMINATOR`；横幅绘制改为宽度上限 `min(86vw,760px)`、按像素折行、1.5 行高与动态框高；`escort.js` 新增 `pickEscortSquadPoint` 以博士实际所在舱室（修正 startPoint 不在 startRoom 导致所有护卫回退同点）做多环扇区散开，逐点校验 `SKGeo.canStand(x,y,0.30)` 且相邻 ≥1.2 格。
  2. **HUD 可读性与交互（`js/view/hud.js`、`js/ui/templates.js`、`js/modes/control.js`、`js/ui/tutorial.js`）**：左下角弹药读数按当前槽位切换（步枪 `弹匣/备弹`、手枪 `X/4`、投掷物 `雷/火/烟 N`）；装备栏未选中槽位降为次级暗钢边框，仅当前激活槽位保留金色高亮与内衬；热点顶部进度条下一预告热点改冷灰暗边框与次级文字（世界预览同步冷灰），仅当前热点高亮；`G.brawlMode && !G.bioMode` 新增顶部居中 `#brawl-core-hud` 常驻倒计时/存活人类/击倒；经典新手引导 `#tut-hud` 底部上移至 `calc(100px + env(safe-area-inset-bottom))` 避让底栏。
  3. **文案与暂停进度（`js/game.js`、`js/modes/brawl-bio.js`、`js/view/hud.js`、`js/ui/home.js`、`js/ui/tutorial.js`、`js/engine/ship-sys.js`、`js/engine/meeting.js`）**：面向玩家的「人鬼大战」全部改为「人类守卫核心」；`ship-sys.js` 新增 `pauseProgressText` 按模式输出爆破/热点/护送/生化/守卫核心专用进度，经典/盲鬼保留「第 X 夜 · 任务 A/B」；推理开局简报正文「跳过讨论」改为「跳过简报」。
  4. **布局防裁切与 README（`js/ui/templates.js`、`css/lobby.css`、`README.md`）**：底部弹药行 `margin-top:4px`、积分区 `padding-top:5px`/标题 2px 消除贴顶挤压，热点离屏标签右缘保留 ≥16px 安全边距；登船指引头部 `padding-right:24px` 避开右上角装饰角标；阵营卡片简介取消单行省略号改为最多 2 行自然换行；右栏 `.cfg-right-scroll` 用 `justify-content:space-between` 弹性平衡高级参数收起时的中段留白；`README.md` 全量改写为双战区（DECK 02 默认首屏 / DECK 01 上层舰岛）、模式×地图硬切割、林默上层独占与探险 DLC 口径。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）；`npm run smoke:modes`：PASS 59 / FAIL 0，零 pageerror / 零 console.error。
  - 实玩探针：护送横幅顶部标题为「护送 VIP」、长文案折 3 行完整收在黑框内；护送开局 10 护卫最小间距 1.35 格、距博士 1.55 格、`canStand` 违规 0；切手枪后 `#tac-ammo` 由 `20/20` 变 `4/4`、切手雷变 `雷 1`；槽位激活 1 个（边框 `rgb(224,182,110)`），未选中 `rgb(90,102,117)`；守卫核心顶部条 `display:flex` 文本「人类守卫核心 剩余 90s · 存活人类 3 / 击倒 0」且页面无「人鬼大战」；暂停进度实测「热点争夺 · 建制军 0 : 0 反叛军 · 剩余 480s」「护送 VIP · 进度 0% · 博士 4000 HP」「爆破模式 · 第 1 回合 · 建制军 0 : 0 反叛军」「人类守卫核心 · 剩余 90s」「生化模式 · 人类 15 vs 0 僵尸 · 剩余 120s」；新手引导与底栏间距在 1366×768 / 1920×1080 均为 17px 且零重叠；登船指引关闭按钮右缘 237 < 角标左缘 251。
- **下一批立项依据**：本批未新增图片/SVG/裸色值；后续若调护送护卫 AI 中远距站位，可继续沿用 `pickEscortSquadPoint` 的间距约束，防止开局 2 秒后编队再次聚拢。

## [返航录V4.2 · 新玩家默认：WASD 操控 + 敌我 AI 均低难度，APK/EXE 重打包] — 2026-12-31

- **本批改动**：
  1. **默认设置（`js/main.js`、`index.html`、`js/ai/bot-base.js`、`js/ui/lobby-walk.js`、`js/ui/home.js`）**：`DEFAULTS` 改为 `controlMode: 'wasd'`、`enemyAiDiff: 'low'`、`allyAiDiff: 'low'`；`normAiDiff` / `normAiDiffKey` 的缺省回退由 `medium` 改为 `low`，AI 读取设置与大厅 NPC 对话兜底同步；首页与设置面板的 AI 难度默认选中「低」、操作系统默认选中「WASD」。
  2. **旧设置一次性迁移（`js/main.js`）**：新增 `sk.settings.rev=2` 标记；升级后首次进入时，未设置或仍为旧默认（`click` / `medium`）的项迁移到新默认（`wasd` / `low`），显式选过 `high` 的难度保持不动；迁移后写回 `sk.settings.v1`，之后玩家自选偏好正常持久化。
  3. **安卓版本号（`android/AndroidManifest.xml`、`android/build.cmd`）**：versionCode `7 → 8`，versionName `4.1.0 → 4.2.0`；`tools/build-apk-assets.cjs` 重新同步 `android/assets/www`，重打包 `android/ReturnLog.apk` 与 `windows/ReturnLog.exe`。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / WARN 4（既有 WARN）/ FAIL 0；`npm run smoke:modes`：PASS 59 / FAIL 0；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）。
  - 无头浏览器实测：全新存档 `SKSettings.get()` = `{ controlMode: 'wasd', enemyAiDiff: 'low', allyAiDiff: 'low' }`，首页与设置面板均选中「低」、`set-control-mode=wasd`；旧存档 `click/medium` 首次进入迁移为 `wasd/low`，显式 `high` 保留；玩家改为「中」后刷新仍为「中」。
  - 打包：`aapt2 dump badging` 显示 versionCode 8 / versionName 4.2.0；APK 45.4 MB、EXE 45.4 MB。

- **下一批立项依据**：默认值变更属于首次启动体验项，后续如调整 AI 三档数值或新增操控方案，需同步核对 `sk.settings.rev` 迁移分支与首页/设置面板两处默认选中。

## [返航录V4.2 · 收尾：Map 2 厚墙封缝、凸出墙垛补齐、生态舱扩道与碰撞调试验证] — 2026-12-31

- **本批改动**：
  1. **连续碰撞支持墙半厚与多边形墙块（`js/engine/geo.js`）**：`_wallToEntry(w, mapHalfW)` 支持地图级 `M.wallHalfThick` 与对象单墙 `halfW`（`{a,b,halfW}` / `{x1,y1,x2,y2,halfW}` / `{poly}` 实体墙块，Map 1 未声明时半厚恒为 0、行为不变）；`_moveBlocked` / `pushOutStatic` 按 `effW = r + WALL_MARGIN + (e.halfW || 0)` 判定，空间分桶按 `halfW` 外扩并以 `maxWallHalfW` 扩大检索 pad；LOS 预构建表兼容对象墙并把 `poly` 墙块纳入 `_losWallsHit`；`mode-utils / respawn / throwables / control / demolition / game / render / lobby-walk` 的墙体遍历统一跳过或处理非数组墙块，杜绝运行时类型错误。
  2. **Map 2 厚墙封缝与门洞保护（`js/data/maps/map2.js`）**：`map2Def` 声明 `wallHalfThick: 0.85`；自动生成墙体时门洞两侧墙端沿墙向回缩 0.60 格（`br_med` 因紧邻军械库竖墙拐角回缩 1.05 格），16 处门洞净宽全部保持 ≥2.2 格；新增 7 块 `{poly}` 实体墙块：中央大厅四角弧形控制台背面 L 形封缝 ×4、食堂西侧 L 型卡座背面封缝 ×2（避开 `br_tr` 门洞）、军械库左上角 L 形凸出墙垛 ×1；同步重排 6 处热点开局双生点与 `engine` 热点 A 点、调整 map2 大厅陈骁/苏岚落位坐标，全部满足可站立与对称约束。
  3. **生态舱右上角扩道（`js/data/maps/map2.js`）**：`ecosys_shrub` 中段弧形灌木带右端顶点 31.1→30.5，`ecosys_tank` 东北双联培养罐左端顶点 31.5→31.8，净通道由 0.40 格扩至 1.30 格。
  4. **碰撞线框调试验证（`js/view/render.js`）**：`drawCollisionDebug` 按每条墙自身 `halfW`（缺省 `M.wallHalfThick`）以 `2*(AGENT_R+WALL_MARGIN+halfW)` 绘制青色阻挡带，并绘制 `{poly}` 墙块填充轮廓；局内底图离屏缓存键补入 `hullBg.src`。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / WARN 4（既有 WARN）/ 0 FAIL；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）；`npm run smoke:modes`：PASS 59 / FAIL 0，零 pageerror / 零 console.error。
  - 几何实测：生态舱右上角 `(31.15, 13.5)` 连续可通行；食堂西侧卡座背面、生态舱左上花槽背面、中央大厅四斜台背面、医疗间南墙病床背面、仓库北墙货箱背面抽样点全部 `canStand === false`；11 舱室全连通，热点开局双生点/复活区/包点/VIP 起点与伏击点/大厅 NPC 与垂梯坐标全部 `canStand === true`；16 处门洞净通宽均 ≥2.2 格；Map 1 未声明 `wallHalfThick`、连通性与既有冒烟零回归；`_t.setCollisionDebug(true)` 在 map2 实战帧零报错。
  - 背景复核：map1 大厅/局内绘制 `space-bg.webp`，map2 绘制 `space-bg-map2.webp`；缺失 `space-bg-map2.webp` 时回退默认远景且零 pageerror（沿用上一批实测）。
- **下一批立项依据**：`assets/MANIFEST.json` 仍未登记新增的 `space-bg-map2.webp`，待资产盘点批次统一登记后复跑 `npm run guard`；桥厅/食堂封缝墙块如后续底图重绘需同步复核坐标。

## [返航录V4.2 · 收尾：Map 2 近景背景接入与爆破/热点展示文案修正] — 2026-12-31

- **本批改动**：
  1. **Map 2 下层近景背景（`assets/scene/v4/space-bg-map2.webp`、`js/data/maps/map2.js`、`js/data/maps/map1.js`、`js/engine/hull-bg.js`、`js/view/render-world-bg.js`、`js/ui/lobby-walk.js`）**：map2 声明 `hullBg` 真源（`space-bg-map2.webp` / `scaleMul 1.18` / `parallax 1.15` / `maxShiftRatio 0.065`），map1 显式使用默认远景（`space-bg.webp` / `1.10` / `0.95` / `0.048`）；`SKHullBg` 升级为按 `src` 键控的图片缓存表（保留 `SRC` 与 `SKHullBg.SRC` 兼容），`drawBackground` 新增 `src / scaleMul / parallax / maxShiftRatio` 参数，目标图未就绪或 `onerror` 时无缝回退默认远景 `space-bg.webp` 并保持实体底色，零黑屏零脚本异常；局内 `render-world-bg.js` 与大厅 `lobby-walk.js` 均从当前地图 `hullBg` 透传，局内离屏底图缓存键补充 `hullBg.src`。
  2. **爆破/热点展示文案（`js/modes/demolition.js`、`js/modes/control.js`）**：回合结算横幅、HUD 标题、比分板与热点状态条中的「蓝 / 红」全部改为「建制军 / 反叛军」，内部字段 `blue/red/human/alien` 与 `window.SKV3._t` 钩子保持不变。
  3. **林默台词润色（`js/data/lobby-story.js`）**：`NPCS.social.lines[1]` 去掉直接念模式名的说明书式表述，改为角色口吻并保留「上层舰岛十五个活人、有人已被身体改造替换、推进维修/搜证/开会投票」核心信息。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / WARN 4（既有 WARN）/ 0 FAIL；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）；`npm run smoke:modes`：PASS 59 / FAIL 0，零 pageerror / 零 console.error。
  - 背景接线实测：大厅与局内在 map2 均实际绘制 `space-bg-map2.webp`（大厅加载期间先以 `space-bg.webp` 兜底再切换），切回 map1 恢复 `space-bg.webp`；临时移除 `space-bg-map2.webp` 后仍以 `space-bg.webp` 正常绘制，零 pageerror。
- **下一批立项依据**：`assets/MANIFEST.json` 尚未登记新增的 `space-bg-map2.webp`，后续资产盘点批次统一登记后可复跑 `npm run guard`。

## [返航录V4.2 · 双战区大厅架构、Map 1/Map 2 模式硬切割与双危机世界观对齐] — 2026-12-31

- **本批改动**：
  1. **双战区大厅信息架构（`index.html`、`css/lobby.css`、`js/ui/lobby-walk.js`、`js/main.js`）**：`#home-mode-groups` 由旧玩法名词大类改为「下层战区 · DECK 02（默认 · 5 模式）」「上层舰岛 · DECK 01（3 模式）」2 个战区 Tab；左栏按战区互斥切换（deck2：上排热点争夺/爆破 2 大卡 + 下排核心守卫/护送 VIP/下层生化 3 小卡；deck1：2 张推理宽卡 + 上层生化横幅卡）；左栏底部共享置灰扩展区并列「跨层探险战役（独立 DLC）」「多人实时联机对战（联机模式）」两条 `.cfg-dev-bar.mode-dev`，点击由 `selectMode` 置灰拦截与大厅监听双层拦截，不切模式、不开局；右栏移除「选择地图」整块，改为模式简报（带 DECK 01/02 徽章）+ 动态参数（control/demolition 显示规模 5v5/6v6/7v7、阵营与高级战术参数；brawl/escort/bio/trio/classic 自动隐藏不适用项）+ 吸底实心 CTA，1080p 默认无需滚动即可点击「立即出击」。
  2. **Map 1 / Map 2 模式硬切割（`js/data/maps/registry.js` 单一真源）**：`SKMaps.zonePolicy / zoneOrder / zoneForMap / zoneForMode / mapForMode / supportsMode` 统一约束战区 Tab ↔ 强制地图 ↔ 可玩模式；`map1` 排除 `control/demolition/brawl/escort`，`map2` 排除 `trio/classic`。`js/main.js` 的 `applyMode / selectGroup / selectMode / startRole / URL 参数` 全部经矩阵调度：`trio/classic` 强制 `map1`、`control/demolition/brawl/escort` 强制 `map2`、`bio` 由所在战区 Tab 决定并以 `data-map="map1|map2"` 区分两张 `data-mode="bio"` 卡片；切换时同步 `SKMaps.use` 并刷新 `#cfg-cur-map-tag`（`DECK 02 · 下层战区` / `DECK 01 · 上层舰岛`）；`js/game.js` 的 `_enforceMapSupportsMode` 与 `SKV3.start` 改为按 `mapForMode` 纠正；`js/modes/expedition.js` 与 `SKModes.get('expedition')` 原样保留，仅在大厅置灰预告；`js/ui/home.js` 移除 `#cfg-map-list` 反向切图，只留空值安全的旧页面兼容。
  3. **林默上层独占（`js/ui/lobby-walk.js`）**：`LOBBY_MAP_PRESETS.map2.seats` 移除 `social`；新增 `seatAllowedOnMap / activeSeats`，在 NPC 落位与铭牌/气泡、渲染（`drawActors`）、A* 寻路更新、`hitTestSeat`、`E` 键交互提示、`talkTo` 调试入口全部跳过 `social`；切到 `map2` 时若 `activeSeatId==='social'` 自动回退 `tactical_pvp` 并清理悬停/对话焦点；重型垂梯往返切层时 `map1` 刷新 4 名 NPC（含林默），`map2` 仅刷新 3 名 NPC。
  4. **NPC 交互与双危机世界观文案对齐（`js/ui/home.js`、`js/data/lobby-story.js`、`js/ui/lobby-walk.js`、`index.html`、`js/game.js`、`js/modes/control.js`、`js/modes/demolition.js`、`js/view/hud.js`、`js/view/render.js`）**：NPC 对话与简报统一把主角视为刚接驳进场的外部来客（外援 / 不速之客）；下层对抗展示名由「蓝队/红队」统一改为「建制军/反叛军」（底层 role key `human/alien` 与测试钩子不变），同步覆盖大厅、局内 HUD、结算与反馈快照；上层推理/生化改为巨构遭入侵、身体改造潜伏者混入上层舰岛 / 样本失控扩散，下层改为建制军 vs 反叛军正面拉锯、前线改造体全面失控；苏岚保留为 DLC 预告 NPC（「跳过 · 直接选模式」打开当前甲板对应战区 Tab，不选中 expedition）；陈骁 → deck2（control）；老周按当前甲板 map1→deck1（bio）/ map2→deck2（brawl）；`bio` 简报与标题按甲板拆为「上层生化 · 内部扩散 / 下层生化 · 前线失控」。
  5. **Map 2 热点争夺锚点几何收口（`js/data/maps/map2.js`）**：`spawns.transit.bad` 由 `ecosys` 迁至 `warehouse(51.4, 10.6, r2.0)`（优劣活与热点中心夹角 21.6°→53.3°）；`openSpawns.armory.A` 半径 2.2→2.6；`openSpawns.warehouse.B` 由 `(79.5, 64.6, r2.4)` 迁至 `(84.0, 58.0, r2.8)`（开局 7 人同队最小间距 1.08→1.75 格，双生点对称判定保持 ≤2.5 格）。
  6. **测试适配**：`tests/ui-e2e-audit.cjs` 改为 `deck2/deck1` 双战区遍历，新增模式卡唯一绑定、战区切图、置灰扩展点击拦截、1080p CTA 无滚屏、bio 双层锁图、垂梯切层 4/3 NPC 与零报错等断言；`tests/smoke-modes.cjs` 的 control 审计改为按当前地图 `modeAnchors.control` 合并读取，并同步战力对称标签。

- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check`：PASS 8 / 4 WARN（C5、C7a、C7b、C10 为既有 WARN）/ 0 FAIL；`npm run ci:gate`：3/3 阶段 PASS（plate:check 0 错误；ui-e2e-audit 83 通过 / 0 失败；smoke:modes PASS）；`npm run smoke:modes`（默认 2 局 × control/escort）：PASS 59 / FAIL 0，零 pageerror / 零 console.error。
  - 双战区自动化实测：顶栏仅 2 个战区 Tab 且默认 deck2→map2；8 张可玩模式卡（含 deck1/deck2 两张 bio）均锁定正确地图并成功进局（control/demolition/brawl/escort/bio@map2 与 trio/classic/bio@map1）；点击 expedition / online 置灰条后选中态与地图不变且不进局；1080p 配置台右栏无滚动、`立即出击` 完整可见（56px 实心琥珀金）；切层 map1 4 NPC / map2 3 NPC（林默铭牌隐藏且不可对话），零控制台报错。

- **下一批立项依据**：`map2` 热点争夺锚点已按新的双战区矩阵完成几何收口，后续如需增删热点池应继续同时跑 `smoke:modes` 的优劣活夹角与开局铺开门禁；`docs/` 下仍有旧入口描述引用三类玩法名词，可在下一批文档整理中统一为双战区口径。

## [返航录V4.2 · 联合整改：连续几何碰撞/寻路细化/建模修正 + 出征页 UI 层级重构] — 2026-12-31

- **本批改动**：
  1. **引擎层连续几何碰撞（`js/engine/geo.js`、`js/game.js`）**：寻路网格细化为 `GS = 0.4` 并改用连续 `canStand` 采样烘焙，仅保留给 A* 与粗筛；实时移动改为连续几何精确判定——房间/走廊归属（含 `holes`）、`walls`/`slantedWalls` 精确点到线段距离（`r + WALL_MARGIN 0.06`）、掩体精确圆-AABB/圆-多边形（含 `inPoly` 与到各边最短距离）、`pushOutStatic` 连续推离并与 `pushOutCorridor` 串联、`resolveMove` 平滑滑墙；`game.js` 的 `stepMove`、玩家摇杆/WASD、击退与角色分离统一走连续 `moveOk`；`nearestFree` 返回点同时满足连续 `canStand` 与寻路格可走。
  2. **数据层建模修正**：`js/data/map.js` 为 `bridge_table` 与两棵 `ecosys_tree` 补充 12/8 边形精确 `poly`，消除四角空气墙；关闭中央会议室导航台/记录台/全息屏、生态舱氧气柱/培养罐、引擎室缸体/反应堆/零件车、军械库工作台/台钳/枪架/发放台/弹药箱/靶道架、仓库货架与收货台/托盘、娱乐室街机/赛车机/娱乐桌/高凳、医疗间病床/消毒柜/推车/呼吸机/监护仪/药柜、监控室监控墙/机柜/编码机柜、配电室电控柜/变压器/仪表、食堂饮料机/配餐台/餐具车、气闸设备组等 0.5–0.7 格灰区（拼合设备贴合、过道保持 ≥0.75 格）；将落地式医疗监护仪、监控室回放屏、生态舱两个育苗盘并入 `cover` 并新增 `cam_holoscreen` / `ecosys_seedtray` 的 `COVER_META`；`map1.js` / `js/ai/sanity.js` 微调热点争夺 `openSpawns`（bridge、fun）与 `map2.js` 六个 `openSpawns` 以适配连续碰撞并保持双生点等距/可铺开。
  3. **碰撞线框审查模式（`js/view/render.js`、`window.SKV3._t`）**：新增 `_t.setCollisionDebug(bool)` / `_t.collisionDebug()` 与 `Alt+C` 开关（不占用 F8 帧率键），默认关闭；开启后叠加墙体亮青中心线+阻挡带宽、掩体红/绿轮廓、玩家黄色碰撞圆与周边不可走边界。
  4. **出征配置页 UI 重构（`css/tokens.css`、`css/lobby.css`、`index.html`、`js/ui/home.js`）**：新增 4 级暗色表面阶梯、冷钛钢白高亮、蓝队/红队低饱和语义色、背景/钢纹与状态 Token；`立即出击` 改为全屏唯一实心琥珀金 CTA（`--cta-accent` / `--cta-ink`，高 56px）；金色仅保留于 CTA、选中模式卡片外框与激活大类 Tab 下划线；返回大厅、地图卡、队伍规模/战术配置/AI 难度选中态统一冷钛钢白，清理 `.cfg-map-card.sel` / `.cfg-tag-map` / 徽标等亮蓝；阵营身份改蓝/红并排紧凑卡片（仅蓝红模式挂 `data-team` 使用阵营色）；`#lobby-pop-config` 复用 `boot-poster.webp` 与 `panel-steel-bg.webp`，背景由 `--cfg-backdrop-image` 控制；右栏收敛为「地图 → 简报（2 行）→ 阵营身份 → 立即出击」，队伍规模/战术视野/AI 难度等收入默认折叠的「高级战术参数」抽屉（单行摘要，展开时中段滚动、地图与 CTA 锁定）；`home.js` 热点战术道具行移除内联裸色改用 Token 类。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run t3:check` 8 PASS / 4 WARN / 0 FAIL（C5/C7a/C7b/C10 既有 WARN）；`npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误 / ui-e2e-audit 64 通过 / 0 失败 / smoke:modes 59 PASS）；`npm run smoke:modes` 59 PASS / 0 FAIL。
  - 碰撞自查：`node tests/map-check.cjs` `unreachable []` / `pointBad []` / `facBad []` / `patrolBad 0`；map1/map2 任务点/设施/出生点全部 `canStand` 可达；两图随机游走 11 舱室各 800 步 `canStand` 非法位置 0；map1 圆桌/巨树四角 `canStand` 恢复为真；map2 0.8 格货架通道 A* 贯通且路径点全部 `canStand`。
  - UI 自查：无头浏览器 1366×768 与 1920×1080 下 37 PASS / 0 FAIL（CTA 完整可见且为唯一实心高亮、抽屉默认折叠且展开锁定地图/CTA、蓝/红与钛钢选中态正确、配置页 0 个内联 SVG、零 pageerror/console.error）；`css/lobby.css` 新增区块裸色值 0 / `backdrop-filter` 0 / 胶囊圆角 0，全部 51 个 `var(--*)` 均在 `css/tokens.css` 定义。
- **下一批立项依据**：`3d/preview/data/map*.json` 与 `assets/MANIFEST.json` 仍为历史存量（C7 既有 WARN），如需 3D 预览与 2.5D 数据对账可单独同步导出；`map2.js` 其余非控制模式锚点已核查可达。

## [返航录V4.2 · 模式重心重构：硬核战术第一顺位、Map 2 移除社会推理、版本统一 V4.2] — 2026-12-31

- **本批改动**：
  1. **版本单一真源推进 V4.2**：`js/config/version.js` → `返航录V4.2`（build 2026-12-31），`package.json` → `4.2.0` / `返航录V4.2` 并重写描述；`index.html` 标题改为 `新返航录 · V4.2（2.5D）`、`meta description` 改为「2.5D 太空船硬核战术对抗与多幕 PVE 探险（含经典社会推理备用模式）」、`data-version` 占位同步；`README.md` 顶部定位与模式排序改为「硬核战术（主推）→ 生化娱乐 → 社会推理（经典备用）」并注明 Map 2 仅支持战术/生化；`AGENTS.md` 版本口径同步。
  2. **大厅模式排序与默认态切换硬核战术**：`index.html` 的 `#home-mode-groups` 顺序改为 tactical（默认 `sel` + `aria-selected="true"`）→ arcade → social（副标题「备用 · 经典社交博弈」）；`#home-mode` 三个 `.cfg-group-sec` 的 DOM 顺序同步为 tactical → arcade → social，`.cfg-sec-tactical` 默认可见且 `[data-mode="control"]` 默认 `sel`，`.cfg-sec-arcade` / `.cfg-sec-social` 默认 `hidden`，移除 `[data-mode="trio"]` 默认 `sel`；`#cfg-header-title` 默认「战术出征 · 硬核战术」、`#cfg-cur-mode-tag` 默认「热点争夺」，简报与快捷摘要默认同步。`js/main.js` 缺省大类/模式回退改为 `tactical` / `control`，`js/game.js` 缺省 `GAME_MODE` 改为 `control`，`js/ui/home.js` 与 `js/ui/lobby-walk.js` 的缺省回退同步；URL 参数与测试 API 显式传入 `trio` / `classic` 完全兼容。
  3. **Map 2 移除社会推理支持**：`js/data/maps/map2.js` 声明 `excludedModes: ['trio', 'classic']`，移除任务点系统（`points` 置空，原 22 个任务点仅服务社会推理）与 `classic` 锚点；`js/data/maps/registry.js` 新增 `SKMaps.supportsMode(mapId, modeId)`（未声明 `excludedModes` 默认全支持）；`js/ui/home.js` 联动 `#cfg-map-list`：社会推理选中时 Map 2 置灰（`.is-disabled`）+ `aria-disabled="true"` + 角标「仅限战术/生化」，当前为 Map 2 时自动切回 Map 1，切回战术/生化恢复可选；`js/ui/lobby-walk.js` 增加选图点击拦截与分组内模式查询作用域修正（避免隐藏的生化 `sel` 在 DOM 重排后被误读为当前模式）；`js/main.js`、`js/game.js` 增加 URL 参数（`?mode=&map=`）与测试 API（`SKV3.start` / `_t.setMode`）兜底，`trio` / `classic` + `map2` 强制回退 `map1`。
  4. **热点争夺过时数值文案清理**：`js/ui/home.js` 的 `MODE_ANCHOR.control` 与 `MODE_ROLE_COPY.control` 中「3 血、4 弹」改为与 `js/ai/sanity.js` 一致的 100 HP 连续血量（枪伤 34，3 枪倒）、4 发弹匣（每 4 秒回充 1 发）、5 秒脱战呼吸回血与单槽投掷物（手雷 / 燃烧弹 / 烟雾弹）；`js/modes/control.js` 顶部规则注释同步。
  5. **门禁与测试适配**：`tests/` 现有多地图/冒烟脚本未包含对 map2 执行 trio/classic 的用例，无需删除；`tests/ui-e2e-audit.cjs` 按分组遍历在默认 tactical 下继续全绿。
- **读数变化**（2026-12-31 · 实跑）：
  - `npm run ci:gate` 3/3 阶段 PASS（plate:check 0 错误 / ui-e2e-audit 64 通过 / 0 失败 / smoke:modes 59 PASS）；`npm run smoke:modes` 59 PASS / 0 FAIL；`npm run t3:check` 8 PASS / 4 WARN / 0 FAIL（C5/C7a/C7b/C10 为既有 WARN，C8 版本三处一致、C9 台账时效 PASS）。
  - 独立无头浏览器核验 35 PASS / 0 FAIL：冷启动默认「硬核战术 → 热点争夺」且快捷出击直接进入 control@map1；切社会推理（trio / classic）Map 2 自动禁用并回退 Map 1、推理局 15 人正常开局；切回硬核战术 / 生化娱乐 Map 2 恢复可选并分别以 control@map2、bio@map2 正常开局；URL `?mode=trio&map=map2` 与 `_t.setMode('trio')` 在 map2 下均回退 map1；主页面 0 pageerror / 0 console.error。
- **下一批立项依据**：`index.html` 版本占位、`README` / `AGENTS` 口径已与 V4.2 对齐；Windows EXE / Android APK 安装包与 `android/` 内版本号仍为 V4.1，待打包批次统一重出；`assets/MANIFEST.json` 未登记项仍为历史存量。

## [返航录V4.1 · 二图掩体/视野/动态光影与固定北向上战术雷达] — 2026-12-30

- **本批改动**：
  1. **版本升级 v4.1**：`js/config/version.js` → `返航录V4.1`（build 2026-12-30），`package.json` → `4.1.0`；`index.html` 标题/meta/版本占位同步；Android `versionCode 7 / versionName 4.1.0`。重新打包 `android/ReturnLog.apk` 与 `windows/ReturnLog.exe`。
  2. **美术素材全量 WebP 化（无损）**：`assets/portfolio/` 残留的 PNG/JPG 全部转成无损 WebP（`returnlog-thumb.webp` / `returnlog-demo-poster.webp` / `icon-512.webp` / `returnlog-qr.webp`），逐像素校验与原图完全一致；运行期素材目录 `assets/` 下不再存在 PNG/JPG。作品集同步改用 WebP 缩略图、演示封面与二维码，并缓存刷新至 `v=20261230v41`。
  3. **二图玩法收口**：热点复活池/开图锚点收紧至 2 跳圈；通用 `G.doors` + `sharedDoors` 跨门洞视野；医疗/藏尸坐标按当前地图动态解析；engine 复活点 `(21.0, 38.8)`、fun 东南斜角沙发内收；二图 80 个 low/knee 掩体升为 high（high+glass 占 71.4%）；隔墙射击封堵、四模式投掷可越内部隔墙/外船壳仍拦截。
  4. **二图美术与表现**：WBG 离屏底图叠加 256×256 程序化金属微颗粒纹理；11 舱室 `lightFixtures` 分区动态光池/脉冲/断电应急红光；删除所有掩体建模方框与假横梁，改为从底图实时抠取仓库纵向天车像素做前景遮挡；16 处门洞顶梁保留。
  5. **战术雷达**：保持 1/4 视野 `52×39` 格（2× 局部比例尺），地图北向上、仅平移不旋转，中心金色箭头与瞄准视锥随朝向转动，消除跟随旋转造成的晃动；边缘目标指向三角与固定指北标保留。
  6. **AI 视野对齐**：`bot-base.findNearestEnemy` 与 `control.findHuntTarget` 强制走 `observerVisionAt` + 10.5×6.5 视口上限，各模式 `fireRange/awareRange` 收敛至同屏可见区间。
- **读数变化**（2026-12-30 · 实跑）：
  - 全量 `js/` 语法 0 失败；`node tests/e2e-full.cjs` 3/3 阶段 PASS（plate 0 错 / UI E2E 64 通过 0 失败 / smoke PASS）；`tests/smoke-modes.cjs` PASS 59 / FAIL 0。
  - 素材：`assets/` 221 个图像文件中 217 个 WebP + 4 个 PNG/JPG 已全部转为无损 WebP（像素级一致），运行期目录 PNG/JPG 归零。
- **下一批立项依据**：`assets/MANIFEST.json` 仍未登记 V4.0 新增二图底图与模式封面（历史存量），后续单独更新清单后 `npm run guard` 可全绿。

## [未发布 · 清理误导后续 Agent 的陈旧失败门禁脚本与死引用、全项目报错大体检] — 2026-12-29

- **本批改动**（用户裁定「这个失败配置会影响到后续 Agent 的，把它删了」并全项目检查其他报错）：
  1. **删除 5 个陈旧失修 / 测试已移除特性的门禁脚本（均为 git 跟踪文件，历史可查回；未 git commit）**：
     - 临时目录 `Temp/verify-bio-rework.cjs`：含 4 条按旧生化规则（手雷 50% 减速 2s、旧近战即时命中预期）编写的失败断言，已删除；Temp 下其余 25 个本轮诊断临时 `.cjs` 脚本也一并清理，避免后续会话误跑。
     - `tests/test-v3.cjs`（10,687 行）：按 11 月旧地图/旧键位/旧特效字符串编写，实跑产生 **40 条 FAIL 并在第 916 行 `workSpark` 特效名超时崩溃（连汇总行都无法产出）**。但 `package.json` 的 `npm test`、`npm run ci:gate`、`e2e:full` 以及 `AGENTS.md`、`README.md` 均强制要求跑它并「全绿方可收口」，必然误导后续 Agent 反复修不存在的回归。
     - `tests/ci-gate.cjs` 与 `tests/flaky-assertions.txt`：旧 `test-v3` 专用解析器与失败抖动白名单，仅被已删除脚本引用，一并移除。
     - `tests/test-plate.cjs` 与 `tests/audit-r1-r4.cjs`：无人引用的独立旧脚本，且都存在「大量失败却 `exit 0`」的假绿行为——`test-plate` 测已被替换的旧小游戏动词（7 通过 / 29 失败仍 exit 0），`audit-r1-r4` 测已按裁定移除的持久弹孔贴花 `G.decals`（30 通过 / 6 失败仍 exit 0），已删除。
  2. **重接 `package.json` 与 E2E 编排器到实测全绿的真实门禁**：`npm test` 与 `npm run ci:gate` 改指 `node tests/e2e-full.cjs`（串行跑 `plate:check` + `ui-e2e-audit` 全主页路由/8 模式/26 任务实拍审计 64 项 + `smoke:modes`）；`tests/e2e-full.cjs` 的 `--full`（`npm run e2e:full`）在原 3 项基础上追加真实存在的 `t3:check` 与 `guard` 资产门禁，替代已删除的旧 `ci-gate` 阶段。
  3. **清除文档与线上 CI 里的死脚本引用**：
     - `AGENTS.md`：移除 `test-v3.cjs` 强跑要求、已不存在的 `npm run agent:contract` / `agent:contract:write`（底层脚本与工具文件早已不在仓库中）及失效描述，门禁口径统一指向 `npm run e2e` / `npm run e2e:full` / `npm test` / `npm run t3:check` / `npm run guard`；顺手修正写死的旧版本号示例 `SKConfig.version = '返航录V0.5'` 为读真源口径。
     - `README.md`：移除不存在的 `npm run file:check:js` 与 `npm run agent:contract` 引用，换为现存脚本。
     - `.github/workflows/deploy.yml`：`behavior-gate` 原跑必崩的 `npm run ci:gate` 与必报 Missing script 的 `npm run agent:contract`（会导致 `behavior-gate` 失败、`deploy` 被跳过），改为实跑全绿的 `npm run e2e` 与保留的 `npm run t3:check`、`npm run guard`（YAML 已用解析器校验语法合法）。
     - `docs/acceptance.md`：同步更新指向已删脚本与不存在的 npm 命令的行。
- **读数变化**（2026-12-29 · 实跑）：
  - **运行期与代码本身零报错**：全项目 `js/ tests/ tools/` **101 个 JS/CJS 文件 `node --check` 0 语法错误**（清理后剩余 `tests/` 文件复检同样 0 错）；`npm run guard` **PASS**（MANIFEST 203 项双向校验缺失 0 / 变更 0，发布包 300 文件 42.18MB ≤ 50MB；3 个未落盘的 `bubble-bark / cta-launch / hub-icons` 路径为代码里登记的可选资源白名单项，非报错）；静态提取 121 个资产字面量路径比对磁盘仅上述 3 个已登记可选项不存在。
  - **全模式非模拟实机 sweep**：无 `?test` 正式入口下对全部 7 个 `SKModes` 注册扩展模式（`extract / escape / control / escort / boss / expedition / demolition`）分别跑人类与异形（共 14 组）并按键交互，加上 Map2（60×60 地图加载 + `trio` 15 人开局）实测，合计 **0 pageerror、0 console.error、0 资源 404、0 失败请求**；`npm run map-check`（`node tests/map-check.cjs`）`unreachable []`、`pointBad []`、`facBad []`、`patrolBad 0`。
  - **清理后门禁全绿**：`npm test` **3/3 阶段 PASS**（含 UI E2E **64 通过 / 0 失败**）；`npm run e2e:full` **5/5 阶段 PASS**；`npm run ci:gate` **3/3 阶段 PASS**；`npm run smoke:modes` **PASS 59 / FAIL 0**；`deploy.yml` YAML 解析合法；现行 `package.json`、`AGENTS.md`、`README.md`、CI 与测试脚本中不再有任何指向已删脚本或不存在的 npm 命令的引用。未做 git 提交与推送。
- **下一批立项依据**：当前 `e2e` 套件已覆盖主页 UI、全模式进局、26 任务板与竞技冒烟/T3/资产门禁；若后续需要补回底层物理/AI 行为回归，应直接在当前新规则（径向击退手雷、反应延迟近战、`scan/slide` 新小游戏动词、无持久贴花）上新建小型聚焦测试，不要复活旧 `test-v3` 的过期夹具。

## [未发布 · 紧急修复相机移动时地板错位矩形残留（WBG 离屏栈泄漏）与零画质削减性能优化] — 2026-12-29

- **本批改动**（严格遵守「严禁削弱画质、严禁删减特效」原则，所有提速均来自空间索引、缓存、内容分键与调度优化，画面参数与原值完全一致）：
  1. **核心事故修复：`render.js` 静态世界层缓存 `WBG` 构建漏弹 `o.restore()` 导致离屏画布裁剪栈跨重建累积**（玩家移动相机时画面出现多块不同偏移的矩形地板残块、遮挡正常地面）。实测 `WBG` 离屏上下文每次重建净泄漏 `+1` 个 `save()` 与多层 `clip()`（栈深度按 0→1→2→…→13 线性增长），使下一次 `o.clearRect()` 受历史相机位置残留船体裁剪框截断、无法清空旧底图，旧相机位置地板残块不断叠加；同时第 2216 行 `drawCorridorRealism` 被错误包在 `2194` 未亮房间裁剪 save 块内（走廊 AO 被未亮房间裁剪框裁掉）。按非缓存 `else` 原路径逐行对齐为「内层未亮房间 `o.restore()` → `drawCorridorRealism` → 外层船体 `o.restore()` → `drawRoomAtmosphere`」，并在每次构建前显式复位 `setTransform/globalAlpha/source-over/filter/shadow`。
  2. **空间索引与射线精确缓存（无损，布尔与物理结算逐位一致）**：`js/engine/corridor-cover.js` 空间桶标记后维护按下标升序排列的候选列表 `_qList`，`pointBlocked / pushOutAll / anySegHits` 只遍历命中桶候选（不再全扫 `_walls.length`，且保持原数组顺序保证 `pushOutAll` 推挤顺序一致）；`js/engine/geo.js` 静态墙段与分层掩体建立空间桶 + **2D DDA 网格步进（Amanatides & Woo，沿射线真实经过格子遍历、命中首墙即停，避免长对角线射线 AABB 拉满全图桶）**，并为 `losSight / losBullet / losWalls` 增加 8192 槽无 GC 精确坐标缓存（4 个浮点严格全等才命中，静态地图/走廊种子变化即清空）；`js/ai/bot-base.js` `coverBlocksSeg` 增加精确坐标结果缓存与候选包围盒粗筛；`js/engine/ship-sys.js` `doorBlockedSegment` 与 `_doorBlocksLos` 将 AABB 粗筛与线段相交放在 `isDoorLocked` 之前，消除每射线全门遍历与 `for...of` 迭代器分配。
  3. **寻路与主循环调度优化**：`js/game.js` 为外层 `astar` 包装 512 组格子键 LRU 缓存（返回深拷贝数组，调用方 `shift()` 不会污染缓存；走廊掩体种子或地图切换自动清空）；`walkTo` 增加业界标准 repath interval + goal hysteresis（已有路径且目标微移 <1.25 格时，0.35s 内不重复重算全图 A*，移动 `stepMove` 仍严格 60Hz 执行；目标跳变 ≥1.25 格立即重算）；主循环 `loop` 加入 Gaffer 防死亡螺旋保护（单逻辑步平均耗时 >8ms 时单渲染帧最多补 2 步而非 4 步，正常机器仍按原 4 步满速跑）。
  4. **角色光影内容分键缓存（特效数量与参数一个不少）**：`js/engine/pbr-light.js` 将角色预模糊阴影位图从「光照桶键 `poseKey|lightKey`」中解耦，独立按精灵姿势 `poseKey` 缓存（`_poseShadowCache`，LRU 256）——阴影轮廓 alpha 本就不随光源方向/色温变化（全部受光层均为 `source-atop` 不改轮廓 alpha），消除角色微移动导致光照桶改变时反复执行离屏 `blur(1.5px)` 模糊（修前实测 2 秒内重建 309 次模糊阴影）；`js/view/render.js` 管道指示灯暖光晕改为预烘焙径向光晕章位图，以原 `lighter` 加色混合模式与 `globalAlpha=glowA` 绘制（数学上与逐帧建渐变填充等价），保留全部灯晕亮度与呼吸动画。
  5. **回归门禁补全（`tests/smoke-modes.cjs`）**：新增「连续移动相机 + 正常/断电灯光交替切换」下主画布与离屏底图缓存的 `save/restore` 栈配对断言（断言 `restore` 下溢 0、离屏 `clearRect` 时残留栈深度非 0 次数 0、主画布帧末残留深度 0），永久拦截此类裁剪栈泄漏。

- **读数变化**（2026-12-29 · 实跑）：
  - **事故修复验证**：修前相机移动 2 秒稳定复现多块悬浮错位地板块，修后同轨迹连续移动下生化、热点、经典推理三种模式截图均地面完整连续、角色正常显示；`WBG` `clearRect` 时栈深度恒为 **0**；`npm run smoke:modes` **PASS 59 / FAIL 0**（含新增栈配对用例，0 pageerror / 0 console.error）；`npm run plate:check` **0 错误**；`npm run t3:check` **PASS 9 / WARN 3（既有）/ FAIL 0**。
  - **无损等价校验**：2 万组随机点碰撞与走廊掩体线段相交、4000 组随机 LOS 射线与原全量遍历结果 **0 不一致**，未做削弱特效或降低分辨率处理。
  - **帧耗时提升**（同步调用主循环 `loop` 固定 16.67ms 步长、3 轮交替测中位数，视口 1440×810 / DPR=2 / CPU 4 倍降速）：生化纯绘制 p50 **8.0ms → 5.8ms（-28%）**；生化实时完整帧 p95 **40.3ms → 30.6ms（-24%）**；热点对抗实时 p95 **29.6ms → 24.1ms（-19%）**；经典推理实时 p95 20.3ms → 19.8ms。
  - **既有问题备注**：43 项生化专项旧脚本中 4 项（手雷减速/击退参数与近战回血期望）在本批动手前的 12:12 未提交工作区状态下即同样失败（数值完全一致，基线对照实测确认），与本批优化无关，未擅自改动其玩法数值；未做 git 提交与推送。

- **下一批立项依据**：工作区仍叠存 12:12 批未提交的 `base-sense / geo / hull-bg / mobile` 改动；后续如需推全端，应先单独核对那 4 项手雷/近战专项数值预期是否为有意调整，再统一跑全部门禁与全端打包发布。

## [返航录V3.6 · 版本号升级与全端（网页 / Windows EXE / Android APK）重新发布] — 2026-12-29

- **本批改动**：
  1. **版本号统一升至 返航录V3.6（3.6.0）**：`package.json` `version: 3.6.0` / `gameVersion: 返航录V3.6` / `description`；`js/config/version.js` `version: '返航录V3.6'`、`build: '2026-12-29'`；`index.html` 标题 `V3.6`、meta 描述与 `data-version`；`js/main.js` 版本回退值；`CHANGELOG.md` 版本口径同步（T3 C8 三处一致）。Windows 绿色 EXE 内嵌解压目录同步变为 `%LOCALAPPDATA%\\ReturnLog\\v3.6.0`，避免旧 `v3.5.0` 目录已存在导致老用户复用旧缓存文件。
  2. **Android 安装包版本升级与重打包**（`android/AndroidManifest.xml`、`android/build.cmd`）：`versionCode` 5 → **6**，`versionName` 规范为 **3.6.0**（原本地改动写为 `V3.5` 且沿用旧标签，现统一为 `3.6.0`），同步修正 `build.cmd` `aapt2 link` 参数；`tools/build-apk-assets.cjs` 保留排除 `assets/fx/_raw/` 与 `assets/ui/_raw/` 白名单瘦身。APK 与 EXE 均从当前 V3.6 源码重新同步打包。
  3. **下载分发链路收口**：`functions/download/[file].js` 白名单新增 `ReturnLog.exe`（此前已上传 R2 与 Release，但线上 `/download/ReturnLog.exe` 因函数未上线而返回 404），补齐 `onRequestHead`（修复此前 HEAD 请求绕过 `onRequestGet` 落到 HTML 兜底返回假 200 的问题），R2 边缘缓存 TTL 调整为 300s 与响应头 `max-age=300` 一致；新双端安装包上传 GitHub Release `returnlog-v3.6` 与 R2 `returnlog-assets`（`ReturnLog.apk` / `ReturnLog.exe`），公网 Pages 站点重新部署。
- **读数变化**（2026-12-29 · 实跑）：版本真源 C8 三处一致（`返航录V3.6`），打包产物包内 `version.js` / APK badging `versionCode=6, versionName=3.6.0` 实测核对（详见本批发布校验记录）。未直接推送本地分歧 dev main。
- **下一批立项依据**：后续打包流水线建议把 `tools/ship.cjs` 中硬编码的旧 `APK_TAG = 'returnlog-v3'` 与 EXE 上传纳入同一版本参数（读取 `package.json` 自动生成 tag `returnlog-v<major>.<minor>`），并同步覆盖 R2 分发桶与 `/download/` 函数白名单校验。

## [未发布 · 生化顶部 VS 栏让位：加分/击杀提示胶囊自动下移不重叠] — 2026-12-28

- **本批改动**（`js/view/render.js` `draw` 内 `G.killFeed` 绘制分支）：原命中/加分/击杀胶囊从固定 `fy = 72` 起画（胶囊上缘 `fy-11 = 61`），而生化新增顶部居中 `#bio-vs` 位于 `top:12px`、高 60px（下缘 `72px`），导致第一批 `+N 分` 提示被 VS 栏盖住。现生化模式下实时读取 `#bio-vs` 实际渲染下缘 `getBoundingClientRect().bottom`，将首条加分提示中心 `fy` 设为 `max(72, ceil(bottom) + 22)`（首胶囊上缘距 VS 栏下缘 **11px**），多条加分提示向下依次排开；非生化模式与热点/爆破模式原坐标不变。
- **读数变化**（2026-12-28 · 实跑）：`node --check js/view/render.js` **0 错误**；`npm run smoke:modes` **PASS 58 / FAIL 0**（0 pageerror / 0 console.error）。无头截图实测注入 3 条 `+分` 提示：VS 栏下缘 72px、首条加分胶囊上缘 83px（净间距 11px），3 条全部完整露出无遮挡。未做 git 提交与推送。
- **下一批立项依据**：无（纯绘制避让修正）。

## [未发布 · 内鬼/僵尸底部技能栏拆显「短按加速 / 长按出管道」与刀类双技能] — 2026-12-28

- **本批改动**（纯按键提示与底部技能栏表现优化，**不改任何按键绑定与操作手感**）：
  1. **底部技能栏为生化僵尸与人鬼大战内鬼拆出 4 个独立槽位**（`js/view/hud.js` `syncTacticalHud`）：原先生化僵尸底部只画「开枪 / 飞刀 / 钻道」3 槽，完全没提加速技能；人鬼大战内鬼也只画「开枪 / 飞刀 / 冲刺」，看不到管道。现统一改为：① `Q`（或鼠标右键键位 `RMB`）**点按出刀**（冷却读 `_brawlSwingCD`）；② `Q` **长按飞刀**（冷却读 `_brawlThrowCD`，生化上限按 5s / 10s 档精确计算）；③ `E` **短按加速**（冷却读 `_brawlDashCD`，加速中标签短暂显示「加速中」，生化二档以上冷却上限读 10s）；④ `E` **长按出管道**（冷却读 `_pipeCD`，狂暴期管道上限 0.5s）。移除对僵尸/内鬼无意义的「开枪」槽位。经典推理、护送等其他阵营分支的槽位逻辑保持不变。
  2. **槽位加宽与鼠标点击直达动作**：`templates.js` 给这 4 个槽位所在 `#tac-slots.z-slots` 单独设 66px 宽槽（其他模式仍 54px），保证 5 字标签「长按出管道」完整不裁切；`hud.js` 槽位点击钩子与 `game.js` `_hudCtx.slotAction` 对接，鼠标点这 4 个槽分别直接执行近战出刀 / 掷飞刀 / 冲刺加速 / 打开管道选择（非生化/乱斗僵尸点击 `pipe` 等槽仍走原键盘派发逻辑）。
  3. **大厅说明同步**（`js/ui/home.js`）：人鬼大战内鬼与生化僵尸卡片操作说明统一写明 `Q 点按出刀 / 长按飞刀`、`E 短按加速 / 长按出管道`。
- **读数变化**（2026-12-28 · 实跑）：5 个改动 JS 文件 `node --check` **0 错误**；`npm run smoke:modes` **PASS 58 / FAIL 0**（新增 2 项实时非模拟槽位断言：生化僵尸与人鬼大战内鬼 `#tac-slots` 均包含「短按加速」「长按出管道」「飞刀」且不含「开枪」；既有推理 HUD 后门与非推理隐藏断言同步通过，0 pageerror / 0 console.error）；`npm run plate:check` **0 错误**。无头截图人工复核（僵尸带飞刀 6s、加速 4s 冷却场景）：底部 4 槽图标、冷却扇形与秒数、`短按加速` 与 `长按出管道` 文字均清晰无截断。未做 git 提交与推送。
- **下一批立项依据**：无；后续若想把角色身边的圆形冷却小标（`player-cd-rings.js`）上的「技」字也拆成「冲 / 管」区分，可顺带扩展生化僵尸的加速圈显示。

## [未发布 · 左上角信息面板为推理模式留显示后门] — 2026-12-28

- **本批改动**：修正上一批「全模式隐藏 `#hud`」的口径 —— 左上角信息说明面板改为**仅推理模式显示**：判据 `(G.mode === 'trio' || G.mode === 'classic') && !G.brawlMode && !G.bioMode && !G.extMode && !G.tutorialMode && !G.designMode`（覆盖经典局 `trio` 与盲鬼局 `classic`；排除新手教程与设计者沙盒），其余所有模式（生化、人鬼大战、热点争夺、爆破、护送、撤离等）继续隐藏。`templates.js` 中 `#hud` 基础 CSS 恢复不带强制 `display:none`，改由 `hud.js` `sync()` 按 `isDeductHud` 动态切换内联 `display`（`''` / `'none'`）。**右下角状态框仍保持全模式移除**，未做任何恢复。
- **读数变化**（2026-12-28 · 实跑）：`node --check` 3 个改动文件 **0 错误**；`npm run smoke:modes` **PASS 56 / FAIL 0**（新增 `经典局 trio` 实时非模拟断言：`#hud` 计算样式 `display !== 'none'`、高度 311.6px 正常占位、`#bio-vs` 不显示；人鬼大战与三种生化角色仍断言 `#hud` 隐藏；全程 0 pageerror / 0 console.error）；`npm run plate:check` **0 错误**。截图实测经典局左上角信息面板（维修进度、剩余时间、存活人数、身份、任务清单、AI 难度）完整恢复显示，画面右下角无状态说明框。未做 git 提交与推送。
- **下一批立项依据**：无；若后续新增推理玩法变体，需将新模式 id 同步加入 `hud.js` 的 `isDeductHud` 白名单（或在 `G` 上声明 `isDeduction` 标记统一驱动）。

## [未发布 · 左上角信息面板与右下角状态框移除扩展至全模式] — 2026-12-28

- **本批改动**：
  1. **左上角 `#hud` 信息面板全模式彻底隐藏**（`js/ui/templates.js`、`js/view/hud.js`）：上一批只在生化模式隐藏 `#hud`、切回人鬼大战等非生化模式会恢复；按用户「这个优化是所有模式都要有的」裁定，`#hud` CSS 规则直接带 `display: none`，`hud.js` `sync()` 统一置 `hudRoot.style.display = 'none'`，所有模式（生化、人鬼大战、热点争夺、爆破、护送、经典/盲鬼等）均不再显示左上角信息说明面板（DOM 与 `textContent` 仍照常刷新，兼容读取 `#hud` 子元素的旧接口与测试）。顶部居中 `#bio-vs`（人类 N VS M 僵尸）仍为生化专属。
  2. **右下角状态/冷却说明框全模式移除**（`js/view/render.js`）：删除原先绘制在屏幕右下、小地图下方的角色状态/冷却说明面板整块逻辑（原覆盖 `brawl`/`bio`/`escort`/`control`/`demolition` 下的 `子弹 / 弹药回充 / 出刀 / 飞刀 / 冲刺 / 地道 / 手雷 / C4` 等 `rows` 文本框与圆点列表）。保留角色周身小圆环冷却提示（`SKPlayerCdRings`）、底部居中的 `#tac-hud` 生命与技能槽位栏、顶部模式专属比分/站点栏与右上角小地图。
  3. **测试断言同步**（`tests/smoke-modes.cjs`、`tests/test-v3.cjs`）：`smoke-modes.cjs` 非生化分支断言改为 `#hud` 同样隐藏且 `#bio-vs` 不串台；`test-v3.cjs` 中 DEV 横栏不压左上角 `#hud` 的旧几何断言更新为断言 `#hud` 计算样式为 `display: none`。
- **读数变化**（2026-12-28 · 实跑）：5 个改动 JS 文件 `node --check` **0 错误**；`npm run smoke:modes` **PASS 55 / FAIL 0**（0 pageerror / 0 console.error）；`npm run plate:check` **0 错误**；生化 43 项专项单测复跑 **PASS 43 / FAIL 0**。无头截图人工复核：生化模式左上角与右下角均无信息框、仅保留顶部居中 VS 栏与底部战术栏；热点争夺模式左上角 `#hud` 与右下角状态框均消失、顶部自带蓝红比分站点栏正常显示；经典推理模式左上角与右下角信息框均消失。注：全量旧脚本 `tests/test-v3.cjs` 在修前即含大量历史陈旧断言（42×12 仓库尺寸、26 任务点旧坐标、旧按键提示等）并在第 916 行超时中止，本批未对其进行旧地图/旧按键修复，仅同步了其中 `#hud` 的样式断言。未做 git 提交与推送。
- **下一批立项依据**：全模式统一隐藏信息框后，若经典推理玩家反馈需要局内任务清单入口，可将任务清单独立为可开关的小型悬浮组件（默认收起，按快捷键展开），不要直接恢复整块 `#hud`。

## [未发布 · 生化 HUD 精简：去左上角信息栏、顶部居中人类 VS 僵尸人数对比与僵尸术语统一] — 2026-12-28

- **本批改动**：
  1. **左上角信息面板在生化模式完全移除**（`js/view/hud.js`）：`G.bioMode` 下 `#hud` 根容器直接 `display: none`（不再显示维修/存活行/长串角色说明/AI 难度行等左上信息块），切回非生化模式自动恢复 `display`；底部战术生命与槽位栏（`#tac-hud`）保持正常显示。
  2. **顶部居中「人类 N VS M 僵尸」对比栏**（`js/ui/templates.js`、`js/view/hud.js`）：新增固定居中 `#bio-vs` 组件，大号数字 `人类 N  VS  M 僵尸`（人类白字、VS 金色、僵尸红字），下方小字显示 `爆发倒计时 Xs` / `剩余 Xs`（无尽模式显示 `无尽 · 已坚持 Xs`）。位置在屏幕顶部正中（top:12px），与大横幅（30% 屏高）无重叠；仅生化模式且非设计者模式显示。人数口径：人类 = 当前 `!alien && alive` 的存活人类数，僵尸 = 当前阵营内全部僵尸数（含短暂倒地待复活者，避免 4 秒复活期数字来回跳变）。
  3. **生化模式「内鬼」表述统一改为「僵尸」**：修正生化可达的 `js/view/hud.js` 底部生命栏阵营标签（`stLbl`）、`js/view/render.js` 地图上倒地待复活点文字（`僵尸复活 Xs`，原为 `内鬼复活 Xs`）、DEV/旁观头顶身份标签与 `revealAll` 小地图标题、DEV 调试卡阵营名，以及 `js/game.js` 生化人类尝试钻管道的提示（`只有僵尸能使用管道`）与僵尸幽灵维修提示。顺带修正顶部大横幅标题在生化/人鬼大战下误显示 `TERMINATOR` 的旧标签（改为 `生化模式` / `人鬼大战`）。经典局、盲鬼局、人鬼大战等其他模式的「内鬼」称呼保持不变；大厅生化身份卡、NPC 对话身份词与结算阵营表此前已是「僵尸」。
  4. **生化大厅模式说明同步当前数值**（`js/ui/home.js`）：更新人类/僵尸卡片与 rules 中过时的「拾箱进化 / 英雄 25 伤 2s 换弹 / 50~200 手雷」旧文案，对齐现行 20+60 步枪、三栏投掷（3/4/5+G）、积分商城 Z/X/C/V、每 3 杀回 100、英雄 1000 血/40 伤/1.5s 换弹/100~205 伤手雷与僵尸 1 母体+2 一档初始爆发、2/5/8 进化收益。
- **读数变化**（2026-12-28 · 实跑）：6 个改动 JS 文件 `node --check` **0 错误**；`npm run smoke:modes` **PASS 55 / FAIL 0**（在上批 51 项基础上扩展实时 HUD 断言：3 种生化角色下 `#hud` 隐藏、`#bio-vs` 可见且含 `VS`、两侧数字与当前 `G.agents` 实时人数一致、角色栏/VS栏/槽位栏均无 `内鬼` 字样，外加非生化人鬼大战 `#hud` 恢复与 `#bio-vs` 隐藏不串台用例；全程 0 pageerror / 0 console.error）；`npm run plate:check` **0 错误**；生化 43 项专项单测复跑 **PASS 43 / FAIL 0**。无头浏览器截图人工复核（生化人类与感染后僵尸各一张）：左上角面板完全消失，顶部居中 VS 栏样式与工业金属面板统一、数字醒目，与下方横幅不重叠。未做 git 提交与推送。
- **下一批立项依据**：无；后续若调整 `#bio-vs` 数字统计口径（例如是否计入濒死人类或剔除复活期僵尸），只需改 `hud.js` 中 `hN` / `zN` 两行过滤条件并同步 `smoke-modes.cjs` 断言。

## [未发布 · 修复玩家被感染/变英雄瞬间严重卡顿（HUD 异常中断主循环）] — 2026-12-28

- **本批改动**：
  1. **根因修复：`hud.js` `sync` 作用域引用未定义的 `S`（`js/view/hud.js`）**：上一批新增生化角色栏时写了 `const _BIO = S.BIO || {}`（僵尸分支 L248 附近、英雄分支 L266 附近），但 `S` 原先只在 `syncTacticalHud` 内声明（L395），`sync` 内并不存在。后果：玩家一旦被僵尸感染（`G.me.alien = true`）或变身英雄，每一帧 `syncHud()` 都抛出 `Uncaught ReferenceError: S is not defined`。主循环 `loop`（`js/game.js`）中 `update(FIXED_DT)` 抛异常直接跳过后续 `separateAgents`、`acc -= FIXED_DT` 与整段 `draw()`：`acc` 只增不减导致每帧最多连跑 4 次报错 `update`（约 240 次未捕获异常/秒），同时**画面彻底停止绘制**。现已在 `sync` 顶部统一声明 `const S = global.SKSanity || {};`，两类分支均正常生成文案。
  2. **生化快捷商店栏 UI 对齐新规则（`js/view/hud.js`）**：原状态栏右侧兑换按钮仍是旧的「[Z]+10弹 50 / [X]雷 / [C]火 / [V]烟」，禁用判断也按通用备弹上限 80 与投掷物逻辑，与键盘 Z/X/C/V 行为不一致。现生化人类显示 `[Z]补给 50 / [X]伤害 100 / [C]血量 100 / [V]移速 100`（满级标「满」），`data-buy` 对齐 `quickBuyWeaponEcon`（`ammo`/`upgDmg`/`upgHp`/`upgSpd`），点击复用 `SKV3.quickBuy`；禁用条件与 `buyBioBundle`（备弹/弹匣/三栏全满判定）及 `buyUpgrade`（积分与 2 次上限）一致；僵尸严格隐藏商店栏；切回非生化模式自动恢复通用 4 按钮文案。
  3. **消除首个生化槽位图 404 与战斗音效冷启动卡顿**：手枪槽 `img` 原指向不存在的 `assets/ui/pistol-icon.webp`（每次渲染触发 `ERR_FILE_NOT_FOUND` 控制台报错并切 SVG 兜底），改为实际存在的 `assets/icon-gun.webp`（`js/view/hud.js`）；`audio.js` 的 `preloadCore()` 增加 `AudioContext` 预热（`C()` + `resume`），避免首次击倒/命中合成音在战斗帧内同步创建声卡上下文（CPU profile 单次 `C()` 耗时 68.9ms）；`noise()` / `noiseLp()` 增加按时长复用的 `AudioBuffer` 缓存，密集命中/击倒不再每次分配并逐样本填充上万浮点。
  4. **补门禁盲区（`tests/smoke-modes.cjs`）**：原 `smoke:modes` 全部走 `simGame`（`G.simMode=true` 直接跳过 `SKHud.sync`），完全覆盖不到上述崩溃。新增生化人类 / 英雄 / 僵尸三态的非模拟实时 `requestAnimationFrame` HUD 同步用例（3 项断言），配合既有 `pageerror` / `console.error` 零计数门禁一起拦截。
- **读数变化**（2026-12-28 · 实跑）：`node --check js/view/hud.js js/engine/audio.js tests/smoke-modes.cjs` **0 错误**；`npm run smoke:modes` **PASS 51 / FAIL 0**（较上批 +3 项实时 HUD 用例，零 pageerror / 零 console.error）；`npm run plate:check` **0 错误**；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（WARN 均为既有项）。生化 43 项专项单测复跑 **PASS 43 / FAIL 0**。真实非暂停近战感染端到端测试（僵尸贴身出刀 → `bioInfectVictim` 转化玩家 → 继续跑 178 帧）：0 pageerror，感染后角色栏实时显示「僵尸 · 生命…」，帧间隔 avg **6.5ms** / p95 **12.0ms** / max **24.2ms**（修前感染后 `draw()` 不再执行、每帧 1~4 次 ReferenceError，12 秒样本内异常刷屏 2000+ 次）。商店栏实测点击 `[X]伤害` 扣 100 分使升级 0→1、点击 `[Z]补给` 扣 50 分备弹 10→30 且三栏补满、三项满级后对应按钮自动置灰。未做 git 提交与推送。
- **下一批立项依据**：无（纯缺陷修复与性能加固）；如后续新增角色状态文案或槽位图标，统一读 `global.SKSanity` 并引用 `assets/` 内已存在文件，避免再次落入 `simGame` 跳过的非模拟 HUD 盲区。

## [未发布 · 生化模式全面重做：人类积分商城/三栏投掷、英雄强化与僵尸三档进化] — 2026-12-28

- **本批改动**（玩家与人类 AI 完全同规则，全部改动仅作用于 `bio` 生化模式，人鬼大战 `brawl` 不受影响）：
  1. **人类基础装备与移除人类进化**（`js/engine/weapon-economy.js`、`js/ai/sanity.js`、`js/modes/brawl-bio.js`、`js/game.js`）：生化步枪 20 弹匣 + 60 备弹 = 80（备弹上限 60）、单发伤害 15；三栏投掷物手雷/燃烧弹/烟雾弹每栏 1 颗开局满装（数值唯一读 `SKSanity.THROWABLES`），玩家 `3/4/5` 选栏、`G` 蓄力松开投出；人类弹药箱改为回满步枪（20+60）与三栏投掷物，彻底移除生化人类进化（移速/血上限/进化 HUD 与提示同步清理）。
  2. **人类积分经济与商店**（`js/engine/weapon-economy.js`、`js/ai/bot-base.js`、`js/game.js`）：基准人数 `bioHumanBase=12`（爆发后仍为人类的数量），每死/感染 1 名人类积分获取效率 +20%，10 人封顶 ×3（仅人类享有）；商城 Z 补给包 50 分（备弹 +20 并补满三栏，满弹满栏拒卖）、X 伤害 +5（100 分×2，15→20→25）、C 血量 +60（100 分×2，上限 100→160→220 并即时回 60）、V 移速 +10%（100 分×2，加法叠加）；升级购买与补给扣费唯一走 `SKWeaponEcon.buyBioBundle / buyUpgrade`。僵尸（玩家与 AI）完全屏蔽商城；普通人类与英雄统一每 3 杀回 100 血。AI 购买经母体 `SKBotBase.tickWeaponEconAI` 生化特化分支：弹药/投掷物充足时三项升级按个体权重 + 随机抖动分化抽取，弹药告急时倾向补给包。
  3. **人类英雄强化与 AI 射速归一**：存活人类 ≤2 触发，1000 血、30 发超级步枪（40 伤、1.5s 换弹、∞备弹）、不继承三项人类升级；英雄手雷 CD 3s，中心 205 / 外围 100 伤害、半径 3.0 格、命中附加 50% 减速 2.0s。修复 AI 英雄每次开火清零 `_brawlAimT` 导致锁死在 4 发/秒的问题，生化 AI 统一按武器原生 8 发/秒开火；`tickReload` 增加 `_fireCD` 浮点残差（<1e-6）归零，避免浮点尾数卡掉下一发节拍。
  4. **僵尸三档进化、复活与初始爆发**（`js/modes/brawl-bio.js`、`js/game.js`）：复活 5→4s（生化读 `BIO.zombieRespawnSec`）；进化阈值 3/6/9 → 2/5/8；飞刀速度基础 16（新增 `BIO.zombieKnifeBaseSpeed`，`BRAWL.knifeThrowSpeed=12` 保持不变）→ 一档 20，一档移速 +10% 保留；二档 200 血、飞刀 CD 5s、冲刺 CD 10s、移除蓄力飞刀移速惩罚；三档 300 血、免疫一切控制（减速与击退，含英雄手雷减速）、近战刀与飞刀命中按实际命中人数各回 100 血（满血不回、不溢出）、飞刀小幅追踪（8 格内、转向 ≤2.0 rad/s、仅追视线内目标）。初始爆发严格为 1 个三档母体（evo=8）+ 2 个一档僵尸（evo=2）与 12 名人类（移除旧版爆发瞬间 `infectStartR` 邻近自动感染，避免母体开局白捡进化跳档）；其他进化来源与 30s 狂暴保持不变。烟雾云遮挡僵尸 AI 索敌；HUD 与渲染同步支持生化状态、三栏剩余、升级档位与火圈/烟云绘制。
  5. **测试修复**（`tests/monte-carlo.cjs`）：修复入场方式过时问题（大厅已改为 NPC 对话交互、无可见 `[data-role="spect"]`），改为 `SKV3.start('human', null, ...)` 直接开局。
- **读数变化**（2026-12-28 · 实跑）：8 个修改 JS 文件 `node --check` **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（48 通过 / 0 失败）；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（C7a/C7b 为 3D 导出既有漂移、C5 为既有 WARN，本批未新增 WARN）。生化专项无头 Playwright 实测 **PASS 43 / FAIL 0**（覆盖初始 20/60 与满装、三项升级数值与 2 次上限、补给包 50 分与拒卖、僵尸禁买、积分倍率 ×1/×2/×3 与基准 12 人、1 母体 evo8/300 + 2 一档 evo2/100、箱子回满、三档免控免击退/满血不回血/多目标回血、追踪转角上限、非生化飞刀速度仍 12、英雄 40 伤与 AI 2s 15 发射速、AI 购买分化与僵尸 0 购买、0 pageerror / 0 console.error）。项目自带蒙特卡洛 `node tests/monte-carlo.cjs --mode bio --brawl-dur 120 --games 40 --seed 20261030`：**人类胜 18 / 僵尸胜 22 / 平局 0（人类胜率 45%，改前同 seed 40 局为 0%）**，平均对局时长 113.1s，人类胜局全部守满 120s，僵尸胜局平均 107.3s。未做 git 提交与推送。
- **下一批立项依据**：当前同 seed 人类胜率 45% 处于可玩区间，但 AI 购买以补给包为主（90s 仿真样本升级占比受积分积累速度限制），且历史 v253 报告的 52.7% 属旧规则口径不可直接横比；建议实机体验玩家操作手感后，按同口径跑 100 局蒙特卡洛（`--games 100 --brawl-dur 120`）确认人类胜率稳定在 40%~60% 区间。

## [未发布 · 气闸舱边缘物体补齐真实掩体建模] — 2026-12-28

- **本批改动**：
  1. **气闸（`airlock`）掩体由 2 件补齐为 15 件，逐件对齐 `assets/scene/v4/base-lit.png` 实际渲染物**（`js/data/map.js`，沿用既有 `room/x/y/w/h/kind/label/zone/tier` 字段，不新增字段）。校准既有两件：`airlock_hatch` 气闸外门原 (29.3,82.5,1.3×3.0) 整体偏右约 0.9 格压在门右侧空地上，改为 (29.02,82.2,0.65×3.2) 贴住门轮盘；`airlock_manifold` 气压罐组扩为 (37.65,78.3,3.6×1.7) 覆盖左右弯管。新增 13 件：西北气瓶架 `airlock_cylrack`、储物柜 `airlock_cabinets`、值班台 `airlock_console`、东北控制终端 `airlock_console_e`、仪表柜 `airlock_gauges`、右墙控制面板 `airlock_panel`、东南备件柜 `airlock_cabinets_se`、循环泵组 `airlock_pump`、管线控制箱 `airlock_pipebox`、缓冲罐 `airlock_tank`、阀控箱 `airlock_tankbox`、西南备件柜 `airlock_cabinets_sw`、配电盒 `airlock_vent`。分区 Z1 西墙（外门+配电盒）/ Z2 北东（罐组+终端+仪表柜）/ Z3 北西（气瓶架+储物柜+值班台）/ Z4 南侧（缓冲罐+阀控箱+管箱+泵组+东南备件柜+面板+西南备件柜），同区成组、贴墙贴物，无重叠、无越界。
  2. **补齐新 kind 的材质与兜底 sprite 映射**（`js/game.js`）：`FURN_V2` 增加气闸 15 个 kind → `locker / cooler / rack / console / terminal / crate`（底图未就绪的 legacy 兜底路径不再静默落到 `crate`）；`COVER_MATERIAL` 增加 9 件 steel + 4 件 glass（外门 / 罐组沿用 armor；表注释 steel 19→28、glass 18→22）。
- **读数变化**（2026-12-28 · 实跑）：`node --check js/data/map.js js/game.js` **0 错误**；`node tests/map-check.cjs`：cover 138（气闸 15 件），`unreachable []` / `patrolBad 0` / `pointBad []` / `facBad []`，0 重叠、0 越界，气闸管道口 (31.5,86.5) 与 2 个任务点可站立、`coverAudit` 气闸 nb=0 孤立死格 0；无头 Playwright 实测 **PASS 12 / FAIL 0**（12 通过 / 0 失败：15 件掩体中心全部不可站立、房间中央 4 采样点可通行、4 条穿缓冲罐/循环泵组/仪表柜/配电盒的弹道射线全被挡而空地射线不挡、3 个 seed 热点 30s 仿真 NaN=0 / 卡死=0 / 气闸路线正常交火）；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（48 通过 / 0 失败）；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（C7a/C7b 为 3D 导出既有漂移、C5 为既有 WARN，本批未增 WARN 项）。未做 git 提交与推送。
- **下一批立项依据**：3D 导出（`3d/preview/data/map.json` / `map_v2.json`）自 2026-12-27 加入气闸起就未再同步（缺 `tools/blender-ship.py`，`3d/tools/export-map.cjs` 现跑不起来），C7a/C7b 的 cover 差值因此扩大为 138→123；如需 3D 预览，先补回烘焙脚本再整体重导，不要手改 3D 导出覆盖单一真源。

## [未发布 · 爆破 AI 原地卡死修复与积分消费特化] — 2026-12-28

- **本批改动**：
  1. **修复爆破防守 AI 整回合蹲在原地不动**（`js/modes/demolition.js`）：`SKBotBase.nearestDoor(G, x, y)` 实际返回 `{ door, dist }`，原代码却误传 `ctx` 且直接取 `.x / .y`，得到 `undefined` 哨位锚点 → `pickSpreadSpot` 产出 NaN 点位 → `Math.hypot(NaN)` 使移动分支永远落入 `else { a.path = null; a.moving = false; }`（实测 7v7 下 3 名偶数席位防守 AI 从开局到回合结束整整 83.9s 零位移、`moves = 0`）。现改为 `B.nearestDoor(G, sObj.x, sObj.y)` 取 `doorInfo.door` 作为门锚点；`pickSpreadSpot` 增加非有限坐标兜底（回退到自身坐标）与 `nearestFree` 合法落点兜底，杜绝 NaN 卡死复发。
  2. **爆破积分消费特化（复用母体唯一购买实现）**（`js/modes/registry.js`、`js/ai/bot-base.js`、`js/modes/demolition.js`）：`SKModes.register` 自动把 `impl.econPolicy` 透传到 `SKBotBase` 模式适配器；`tickWeaponEconAI` 新增可选 `adapter.econPolicy(ctx, a, cfg)` 阈值特化钩子（返回 `reserveTarget / lowAmmoThreshold / bagTarget / throwableType`，未返回项回退母体默认），购买动作、价格、汇率、`isShopEnabled` 门禁与扣费发货仍唯一由母体 `SKWeaponEcon.buyAmmo / buyThrowable` 执行，爆破不写第二套购买逻辑。`demolition.js` 只声明 `econPolicy`：6 秒准备期先把投掷物补到 2 颗（1+1 组合沿用母体 `pickEconThrowableType`），背包满且积分 ≥200 时把步枪备弹补到满仓 `reserveMax(80)`、补弹线提到 60；积分不足回退母体默认半仓阈值、不把子弹钱花光；live / between 阶段不触发富局策略。
- **读数变化**（2026-12-28 · 实跑）：3 个修改 JS 文件 `node --check` **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（48 通过 / 0 失败）；爆破 AI 专项实测 **PASS 21 / FAIL 0**（21 通过 / 0 失败）：5v5 / 6v6 / 7v7 各 3 seed 全程无 NaN 目标点、无原地冻结（修前 7v7 实测 3 名防守 AI `moves=0 / maxStill=83.9s`，修后全员 `minMoves ≥ 212 / maxStill ≤ 8.6s`）；准备期富局单元（500 分 → 先 2 颗投掷物再 4 次补弹，精确扣 300 分，备弹 80 / 背包 2 / 余额 200）；穷局（120 分 → 只补 2 颗投掷物留 20 分、不动备弹）；真仿真 3 seed 累计 380 次 AI 购买全部经统一接口、每次精确扣 50 分、0 负数余额（prep 补弹 222 / prep 投掷 68），第 2 回合准备期末采样 13/13 名 AI 备弹最高 80、背包 2 颗，AI 平均余额较修前明显回落（seed1 1725→746、seed3 1863→606）；上一批队伍规模回归 **PASS 46 / FAIL 0**（46 通过 / 0 失败）无回归。未做 git 提交与推送。
- **下一批立项依据**：观察爆破 AI 准备期购买节奏（2 颗投掷物 + 补弹至满仓约需 5~6 个 0.7~1.0s 节流 tick，偶发只补到 60~70 备弹）；如需再压缩可让准备期先补弹再补道具或缩短 prep 购买节流，但严禁改价格 / 上限数值。

## [未发布 · 文案校正：陈骁战术对白积分商店说明与爆破包点名称] — 2026-12-28

- **本批改动**：
  1. **陈骁开场台词区分积分商店规则**（`js/data/lobby-story.js`）：原「战术对抗里没有刀、没有搜尸也没有积分商店」只对护送（`escort`）成立，热点争夺与爆破仍开着积分商店（Z/X/C/V），改为「战术对抗里都没有刀、没有搜尸：热点争夺和爆破模式还能按 Z/X/C/V 花积分补给，只有护送 VIP 不开积分商店；全靠步枪/手枪点射与手雷博弈，想练枪法直接在我这儿挑」（同时去掉与新 NPC 对话流程不符的「点下面切过去」）。
  2. **爆破包点名称与真实地图点位统一**（`js/ui/home.js` `MODE_ROLE_COPY.demolition`）：蓝队防守方 note、红队进攻方 note、rules 中的 `A 点（引擎室）` / `B 点（军械库）` 历史残留全部改为与 `SKSanity.MODES_EXT.demolition.sites`（`ecosys` / `cam`）及上方模式 note 一致的 **A 点（生态舱） / B 点（监控室）**。
- **读数变化**（2026-12-28 · 实跑）：`node --check` 2 个修改文件 **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（48 通过 / 0 失败）；浏览器核对陈骁第 3 句台词与红/蓝双方角色 note **2 通过 / 0 失败**（0 pageerror），全仓 `home.js` 已无「A 点（引擎室）/ B 点（军械库）」旧爆破包点名残留。
- **下一批立项依据**：无（纯文案校正）。

## [返航录V3.5 · 版本号升级与发布] — 2026-12-28

- **本批改动**：版本口径由 `返航录V3.1` 升至 `返航录V3.5` —— `js/config/version.js` `SKConfig.version`、`package.json` `version: 3.5.0` / `gameVersion: 返航录V3.5` / `description`、`index.html` 标题 / meta 描述 / 页眉 `data-version` 回退值 / `version.js` 缓存参数 `?v=20261228a`、`js/main.js` 反馈元信息兜底、`CHANGELOG.md` 版本口径全部同步；本版本汇总今天 6 批玩法改动（敌我 AI 难度三档自由组合、非推理模式 AI 背身转身延迟、三档射速平等与积分购买全修通、AI 母体基底与模式子体适配器钩子、竞技对抗 5v5/6v6/7v7 队伍规模、大厅 NPC 实时对话选模式与上次游玩记忆）。
- **读数变化**（2026-12-28 · 实跑）：`npm run t3:check` 版本真源三处一致 **PASS**（C8）；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（0 pageerror / 0 console.error）；NPC 对话与记忆专项 **58 通过 / 0 失败**；队伍规模专项 **46 通过 / 0 失败**。
- **下一批立项依据**：待实机体验 V3.5 后按玩家反馈继续迭代。

## [未发布 · 大厅 NPC 实时对话选模式与配置 + 上次游玩记忆] — 2026-12-28

- **本批改动**：
  1. **NPC 实时多轮对话选模式**（`js/ui/lobby-walk.js`、`js/data/lobby-story.js`）：不再靠底部抽屉展开选模式。四位圆桌 NPC 各自认领模式群——林默（经典局 / 盲鬼局）、陈骁（热点争夺 / 爆破模式 / 护送 VIP）、苏岚（探险模式）、老周（生化模式 / 人类守卫核心）；对话流程 `intro 台词 → 挑模式 → 配置逐问 → 确认出发`。选模式即同步左侧/场景高亮与底部摘要；配置按模式动态生成逐轮问答：热点/爆破问「队伍规模 5v5/6v6/7v7 → 阵营蓝/红 → 战术视野 → 敌方 AI → 友方 AI」；护送问「护卫/伏击手 → 视野 → 敌/友 AI」；探险不问身份只问「视野 → 敌/友 AI」；生化问「人类/僵尸 → 存活时长 90/120/150/无尽 → 视野模式 → 敌/友 AI」；守卫核心问「人类/内鬼 → 守卫时长 60/90/120/无尽 → 视野 → 敌/友 AI」；经典/盲鬼只问「人类/内鬼」。每一步用「当前」标出已选、提供「上一步」，最后一屏复述整套配置并给「进入舱段 · 出发 / 重新配置 / 换个模式」。`lobby-walk.js` 新增 `NPC_MODE_LIST`、`flowQuestions`、`openFlowIntro/ModePick/Step/Confirm/Skip`。
  2. **上次游玩记忆（跳过 · 按上次的来）**（`js/main.js` `window.SKLastPlay`、`sk.lastPlay.v1`）：每次正常出发（`startRole`，role 为 human/alien）落盘一份完整快照（模式 / 身份 / 队伍规模 / 视野 / 存活与守卫时长 / 视野模式 / 敌友 AI 难度）。NPC 对话的台词屏、挑模式屏、每一道配置问答都带「跳过 · 按上次的来」按钮：点击即按快照把模式/身份/人数/视野/时长/难度经同一套 DOM 控件 click 全部还原（`applyMode` / `select*` / `SKSettings.setAiDiff` 同源，不建第二套状态），再复述「行，按上次的来：…」并确认出发；首次无记录回退默认（经典局 · 人类）并在对白里明示；损坏/越界字段由 `lastPlayNorm` 逐项回退安全值。
  3. **右上角全部模式应急入口与底栏分工**（`index.html`、`js/ui/lobby-walk.js`、`js/main.js`、`css/lobby.css`、`js/ui/home.js`、`js/ai/sanity.js`、`js/game.js`、`js/modes/control.js`、`js/modes/demolition.js`）：右上角新增「全部模式」图标（`data-lobby-action="allmodes"`）打开原 `#lobby-pop-config` 抽屉（完整模式分组/身份/AI 难度/队伍规模全部保留）；底部摘要不再展开抽屉，只保留「当前模式摘要 · 身份 · 人数（热点/爆破）」+「进入舱段」索引（点击提示去找船员对话）；`triggerAction` 支持 `allmodes`，`syncDockSummary` 追加热点/爆破 `5v5/6v6/7v7` 摘要；旧「跳过 · 直接选模式」入口改为进入当前 NPC 的模式（选模式）流程。附带收录上一批「竞技对抗 5v5/6v6/7v7 队伍规模」：`MODES_EXT.control/demolition` 新增 `teamSizeOptions:[5,6,7]`，`game.js _resolveExtCfg` 按 `opts.teamSize` 白名单覆盖默认 `teamSize`（非法值回退 7v7），`control` 三角色配比按档位分档（7v7=2/3/2、6v6=2/3/1、5v5=2/2/1，绕后上限随 pushN 收敛），`demolition` 进攻主攻/佯攻与防守 A/B/中 分档（7v7=5+2 / 3-2-2；6v6=4+2 / 2-2-2；5v5=4+1 / 2-2-1），大厅抽屉 `#home-team-size` 增加 5v5/6v6/7v7 三按钮（仅热点/爆破显示，`main.js pickedTeamSize` 经 `opts.teamSize` 传入），`home.js` 角色卡 `where` 文案随档位刷新，`game.js` 结算榜与胜负分过滤替补席，`index.html`/`home.js`/`lobby-story.js` 文案更新为 5v5 / 6v6 / 7v7 可选。
- **读数变化**（2026-12-28 · 实跑）：修改文件 `node --check` 全部 **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（0 `pageerror` / 0 `console.error`）；`audit-r1-r4` 大厅计算样式审计 **blur=0 / pill=0 / color=0 通过**（其余 R3 击倒/R4 弹孔为既有基线漂移）。NPC 对话与记忆专项无头实测 **PASS 58 / FAIL 0**（58 通过 / 0 失败）：右上角 7 图标首个 `allmodes`，点击打开抽屉含全部 8 模式与身份/难度/人数，ESC 可关；底部摘要点击不展开抽屉（仅 toast 提示），摘要显示「硬核战术 / 热点争夺 · 5v5 · 红队」；四 NPC 流程与题序全部命中（热点 5 问 / 爆破 5 问 / 护送 4 问 / 探险 3 问 / 生化 5 问 / 守卫核心 5 问 / 经典与盲鬼 1 问），每选即时回写（5v5→DOM `data-team-size=5`、红队→`data-role=alien`、迷雾版→`data-ext-vis=2`、敌低/友高→`SKSettings` 同步、150 秒→`data-brawl-dur=150`、迷雾→`data-brawl-fog=2`）；端到端选陈骁「爆破 6v6 红队 明亮 敌低/友中」入场：`blue=6 red=6 bench=3`、`me.alien=true`、`extVis=0`、敌 AI 低 / 友 AI 中，`sk.lastPlay.v1` 快照字段完整；刷新后任一 NPC 点「跳过 · 按上次的来」：对白复述完整配置、DOM 控件全还原、入场结果与上次完全一致；配置问答中途跳过同样还原整套（含模式）；首次无记录回退默认（经典局 · 人类，进入后 15 人经典局）；损坏快照 `{mode:'hacker',teamSize:99,…}` 安全回退 `trio/7v7/正常视野/中中`。生化/守卫时长记忆实测：bio 跳过入场 `brawlDur=150 / brawlFog=true / brawlBlackout=true / me 在 bioZeroSet`；brawl `brawlDur=60 / fog=true`。多分辨率对话弹窗（5 按钮问答 / 3 按钮确认）在 1920×1080、1366×768、390×844 下均完整在视口内、不溢出、不与底部控制台/引导/标题重叠、右上 7 图标不溢出。上一批「队伍规模」回归 **PASS 46 / FAIL 0** 保持全绿。未做 git 提交与推送。
- **下一批立项依据**：可按实机对话节奏观察每题点击次数（热点 5 问 / 生化 5 问）是否偏长，考虑把敌方/友方 AI 合并为一屏或允许在确认页直接改单项；另可将「跳过 · 按上次的来」与 NPC 台词首屏的角色记忆扩展为按 NPC 记住上次选过的模式。

## [未发布 · 竞技对抗 5v5 / 6v6 / 7v7 队伍规模可选] — 2026-12-28

- **本批改动**：
  1. **配置与解析**（`js/ai/sanity.js`、`js/game.js`）：`MODES_EXT.control` / `MODES_EXT.demolition` 新增 `teamSizeOptions: [5, 6, 7]`（`teamSize: 7` 保持默认）。`game.js` 新增 `_resolveExtCfg(id)`：仅当模式声明 `teamSizeOptions` 且 `MODE_OPTS_WANT.teamSize` 合法并在白名单内时，用缓存派生 `cfg = {...base, teamSize}` 覆盖；其余模式与非白名单值一律回退配置默认 `teamSize`（7v7）。`SKV3` 新增 `setTeamSize(n)` 测试/调试助手（5/6/7 之外回退 7）。
  2. **模式适配**（`js/modes/control.js`、`js/modes/demolition.js`）：`control.js` 新增 `roleCounts(cfg, prof)`，7v7 保持原 2 锚点/3 前压/2 转点，6v6 → 2/3/1、5v5 → 2/2/1；`init` 预设角色与 `aiTick` 动态分工共用同一 helper；`rollFlankPlan` 绕后人数上限收敛到 `pushN`；开局横幅按 `teamSize` 输出 `5v5/6v6/7v7`。`demolition.js` 新增 `squadLanes(teamN)`：进攻 主攻/佯攻 7v7=5+2、6v6=4+2、5v5=4+1；防守 A/B/中 7v7=3-2-2、6v6=2-2-2、5v5=2-2-1；`startRound` 按该分配写入 `_demoAtkLane` / `_demoDefRole`。
  3. **大厅 UI 与文案**（`index.html`、`js/main.js`、`js/ui/home.js`、`css/lobby.css`、`js/data/lobby-story.js`、`js/game.js`）：配置抽屉 `#home-tactical-panel` 内新增 `#home-team-size`（`5 v 5 / 6 v 6 / 7 v 7` 三枚硬边分段按钮，`modebar-3` 三列，仅 `control`/`demolition` 显示，默认 7v7；`main.js` 新增 `pickedTeamSize`、`syncTeamSizeUI()`、`selectTeamSize()`、`sk:teamsize` 事件，`startRole` 对热点/爆破传 `opts.teamSize`）；`home.js` 角色卡 `where` 随档位动态显示（热点 `5 人 + 5 替补 / 6 人 + 3 替补 / 7 人 + 1 替补`，爆破 `N 人防守/进攻 · 单命`），模式说明与 `index.html` 模式卡、`lobby-story.js` 文案改为 5v5 / 6v6 / 7v7 可选；`game.js` `renderScoreboard` 与 `finalizeScores` 过滤替补席（`_ctrlBench || _bench`，不计胜负分、不进战绩表）。
- **读数变化**（2026-12-28 · 实跑）：修改 JS 全部 `node --check` **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（默认仍 7v7+1 替补全部通过）。队伍规模专项实测 **PASS 46 / FAIL 0**（46 通过 / 0 失败）：仅热点/爆破显示选择器、其余模式隐藏；三档真局激活人数 control 5/6/7 各自 5v5/6v6/7v7 且替补 5/3/1（替补均不活跃）；control 每队三角色配比 5v5=2/2/1、6v6=2/3/1、7v7=2/3/2；demolition 进攻 4+1 / 4+2 / 5+2、防守 2-2-1 / 2-2-2 / 3-2-2；15s 及 90s 多 seed 仿真零异常零 NaN 且规模保持；非法 `teamSize=4/9/'abc'/0` 全部回退 7v7；护送传 `teamSize:5` 仍为 10 护卫 + 4 伏击 + 1 博士；大厅选爆破 5v5 → 点进入舱段实际 5 蓝 vs 5 红 + 5 替补；抽屉和角色卡文案同步、1920/1366/390 三档布局三按钮同排不溢出。未做 git 提交与推送。
- **下一批立项依据**：观察 5v5 / 6v6 下热点复活节奏与爆破经济（回合收入/商店）是否过松或过紧，必要时只调节奏参数（复活间隔、回合时长）而不动队伍规模可选项。

## [未发布 · AI 母体基底与模式子体适配器钩子架构收口] — 2026-12-28

- **本批改动**：
  1. **母体能力扩展（`js/ai/bot-base.js`）**：新增统一帧前置 `tickCommon(ctx, a, dt)`（统一递减 `_aiFireCD` / `_aiBurstPauseT` 并触发 `tickWeaponEconAI` 积分购买）、模式子体适配器注册表 `registerModeAdapter / getModeAdapter / listModeAdapters`、共享难度瞄准角 `aimTargetAngle`（`game.js fireShot` 与 `boss.js` 共用同一份 `aimLagSec` 回退口径）、通用打机器人 `engageBot`（把护送 `aiBurstFireBot` 整段开火/弹药/特效/音效/难度逻辑迁入母体）。
  2. **单一调度入口（`js/game.js`、`js/modes/registry.js`、`js/modes/brawl-bio.js`）**：`game.js` AI 主循环只保留一处调度——非经典模式先走 `SKBotBase.tickCommon` 公共帧前置，再按当前模式取 `getModeAdapter(id).think` 执行子体特化（无适配器时回退旧 `aiTick`）；经典推理不经过此入口、保持原 `aiHuman/aiAlien` 不变。`SKModes.register` 自动把 `impl.aiTick` 登记为子体适配器；`brawl-bio.js` 模块加载即注册 `brawl`/`bio` 适配器（带 `ready()` 守卫）。
  3. **清理重复实现**：删除 `control/demolition/escape/escort/extract/boss` 各模式 `_aiFireCD` 手动递减（全仓 `js/modes/` 残留 0 处）；`escort.js` `aiBurstFire` 委托 `SKBotBase.engage`、`aiBurstFireBot` 委托 `SKBotBase.engageBot`（删去约 70 行重复代码）；`boss.js` 直调 `spawnBullet` 接入 `aimTargetAngle` 补齐难度散布/滞后/爆头口径。
- **读数变化**（2026-12-28 · 实跑）：修改 10 个 JS 文件 `node --check` **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（0 `pageerror` / 0 `console.error`）。架构专项实测 **PASS 9 / FAIL 0**：9 个模式适配器 `[bio,boss,brawl,control,demolition,escape,escort,expedition,extract]` 全部注册且 `think === impl.aiTick`；9 模式各 30s `simGame` 全部零异常零 NaN 且真实交火（control 379 发、escort 340 发、extract 175 发、brawl 52 发、bio 20 发）；`engageBot` 开火/扣弹/0.125s 间隔/冷却阻挡正确；`tickCommon` 单次递减 `0.125 → 0.075`。既有专项回归全绿：射速平等/散布/购买 **PASS 18 / FAIL 0**、背身转身延迟 **PASS 15 / FAIL 0**、投掷混购 **PASS 7 / FAIL 0**。未做 git 提交与推送。
- **下一批立项依据**：可继续把 `control`/`demolition` 两套投掷物物理/投出逻辑与 `brawl-bio` 平滑朝向开火继续向母体抽象收敛，进一步减少子体重复。

## [未发布 · AI 三档射速完全平等与积分购买全修通] — 2026-12-28

- **本批改动**：
  1. **三档射速完全平等、以散布拉开准度**（`js/ai/sanity.js` `AI_DIFFICULTY`、`js/ai/bot-base.js` `engage`、`js/modes/escort.js` `aiBurstFire` / `aiBurstFireBot`、`index.html` 提示文案）：三档统一 `burstCount=0`、`fireIntervalMul=1.0`、`burstPauseSec=0`、`nonRifleFireCdMul=1.0`；`engage` 删除点射分支与远程 `×1.55` 压制间隔，统一 `a._aiFireCD = ws.fireInterval`（武器原生间隔）；护送自定义开火同步去掉 3~5 发短点射上限与 0.55~0.85s 收枪停顿，三档全部按武器原生射速连续开火。散布与滞后改为低档 `extraSpreadRad=0.22`、`aimLagSec=0.12`；中档 `0.12` / `0.05`；高档保持 `0` / `0`（仅武器固有散布）。反应延迟、背身转身延迟、爆头开关与血量/伤害/弹匣/换弹数值不变；大厅小字改为「射速与血量伤害三档平等；仅调反应、转身与准度」。
  2. **AI 积分购买全修通并严格遵从商城开关**（`js/game.js` 统一 AI 帧入口、`js/ai/bot-base.js` `tickWeaponEconAI` / `weaponEconCfg`、`js/ai/sanity.js` `WEAPON_ECON.shop.lowAmmoThreshold`、`js/modes/demolition.js`）：原购买函数仅被经典人鬼大脑与爆破调用（爆破还传了被忽略的 `allowBuy:false`），热点/乱斗/生化/逃生/探险全部漏接。现统一挂在 `game.js` AI 主循环（每次节流 0.7~1.0s），内部严格检查 `SKWeaponEcon.isShopEnabled(G)`——护送（关闭商城）与经典推理 0 购买。购买触发线：步枪总弹 `< lowAmmoThreshold(30)` 或备弹低于 `reserveMax` 一半时补弹（与玩家 Z 键同一 `buyAmmo` 50 分/+10 发汇率）；投掷物仅在 AI 确有 `_throwBag` 消耗链路的 `control`/`demolition` 按「目标类型余量为 0 且背包总数 `<2`」补购（避免在无投掷消费链路的模式把钱扔进黑洞）；选品 `pickEconThrowableType` 改为按战场形势与背包搭配选取（近处敌方火场买灭火烟 → 爆破带包近点/炸弹已下包买封烟 → 热点角色分工或爆破按席位 `i%3` 均匀分雷/火/烟 → 1+1 轮转互补补第二件），修掉爆破无 `_ctrlRole` 导致角色分支全落空偏雷的问题；移除爆破冗余的 `allowBuy:false` 调用，同时支持 `opts.allowBuy===false` 显式关闭参数。
- **读数变化**（2026-12-28 · 实跑）：`node --check` 修改 JS 全部 **0 错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**。专项无头实测 **PASS 18 / FAIL 0**：`engage` 三档近/远程稳态每发 `_aiFireCD` 恒 `0.125`、非步枪 CD 恒 `0.85`，5s 窗口三档开火数一致（37~38 仅窗口边界相位差）；真实 `fireShot` 8m 首帧命中率 低 **33.0%** / 中 **58.5%** / 高 **100%**（角误差 std `0.126 / 0.068 / 0.009 rad`），连射稳态命中率 低 **30.3%** / 中 **44.8%** / 高 **60.8%**（严格梯度，单发伤害恒 15、低 `noHead=true` 不变）。购买单元：护送与经典给 500 分也 0 调用；热点 100 分扣 50 补 10 发分毫不差；显式 `allowBuy:false` 生效。120s 真仿真（`simGame`，`seed=20261228`）AI 购买成功数：热点 48 次子弹 + 31 个投掷物（AI 消费总额 3950 分，积分中位数从修前 354 降至 33），爆破 2 子弹 + 1 雷（另组抽样 46 弹 + 50 雷），乱斗 6 子弹、生化 27 子弹、黑夜逃生 2 子弹（消费已发生，逃生偏近战故买弹为备弹储备）；探险前 120s 为探索阶段收入为 0（注入 100 分验证立即购买成功、扣 50 分，0 分不赊账）；护送全程 0 购买。背身转身延迟专项回归 **PASS 15 / FAIL 0**（持续交战绕圈 4s 开火数从 15 升至 27，源于解除射速限制）。投掷物混购专项（4 seed × 120s）**PASS 7 / FAIL 0**：热点 AI 买入 雷 22 / 火 55 / 烟 41（实际投出 AI 雷 91 / 火 100 / 烟 103，含免费配装）；爆破买入 雷 24 / 火 23 / 烟 26（烟占比由约 21% 提至 ~33%，实际投出 AI 雷 38 / 火 12 / 烟 32），商店补购完成后背包恒 ≤2（爆破每回合免费配装 `{1,1,1}` 给 3 件属原有机制非购买）。未做 git 提交与推送。
- **下一批立项依据**：观察解除射速限制后低/中档在 8m 以上命中率压制是否让胜率回到目标区间，以及探险模式后续是否需要把探索期战利品积分对 AI 与玩家同规则补发（当前探险探索期玩家/AI 均未走 `awardScore` 的道具收益或收入偏低，需先核对玩家侧收入来源再定）。

## [未发布 · 非推理模式 AI 背身转身延迟精修] — 2026-12-28

- **本批改动**：
  1. **配置表扩展**（`js/ai/sanity.js` `SKSanity.AI_DIFFICULTY`）：三档新增 `backTurnMin` / `backTurnMax` —— `high` `0.08/0.12`（均值 ~0.10s）、`medium` `0.22/0.28`（均值 ~0.25s）、`low` `0.45/0.55`（均值 ~0.50s）。
  2. **统一背身检查 `SKBotBase.tickBackTurn`**（`js/ai/bot-base.js`）并接入 `engage`：仅当 `!!(G && (G.extMode || G.brawlMode || G.bioMode))` 生效，经典推理（无以上标记）完全跳过且清零残留计时、保持原逻辑。仅在「新索敌」（`tgt` 不同 / 刚重获视线 / 距上次交战 >0.6s）且目标方向与当前朝向夹角 `angDiff > π/2` 时采样 `[backTurnMin, backTurnMax]`（触发帧也正常按 `dt` 递减，不白送一整帧）。延迟期间**不调用 `updateFacing`**、不改 `dir`/`face`，保持原朝向且不开火/不出刀（返回 `'backturn'`），同时并行递减 `_aiReactT`（与原有首次反应取合并）；倒计时归零瞬间调用 `updateFacing` 转身并放行开火。持续交战（同目标且时间窗内持续刷新 `_aiBackLastEngP` / `_aiLastEngageT`）即使目标绕到正后方也不重复触发，防近身绕圈锁死。不新增任何头顶图标或 UI 噪音。
  3. **旁路开火点复用同一检查**：`js/modes/escort.js`（`aiBurstFire` 与 `aiBurstFireBot`）、`js/modes/brawl-bio.js`（乱斗/生化独立 `_brawlFaceAng` 平滑转身开火分支，归零时同步 `_brawlFaceAng` 并当帧放行射击）、`js/modes/boss.js`（直调 `spawnBullet` 分支）均已接入；`control` / `demolition` / `escape` / `extract` 走 `B.engage` 自动继承；`base-move` 与经典人鬼大脑属推理专用，保持不变。
- **读数变化**（2026-12-28 · 实跑）：5 个修改 JS 文件 `node --check` **0 语法错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（0 `pageerror` / 0 `console.error`）；上一轮「AI 难度组合 + 手雷修复」专项回归 **PASS 30 / FAIL 0** 无退化。背身专项无头实测 **PASS 15 / FAIL 0**：经典模式 `tickBackTurn=false` 且 `engage` 不进 `'backturn'`；背身 180° 下低（实测采样 0.45~0.52s）/ 中（0.25s）/ 高（0.089~0.118s）均全程保持 `dir=right`、`_aimAng=0` 不开火，累计 dt 首次覆盖采样延迟即转身（`dir=left`）还击；5 名背身 AI 各自采样值互不相同，首发分散在多个帧时刻（如低首发 0.46~0.52s、跨度 0.06s，非同帧齐射）；正面 0°/45°/89° 不触发且高档正面首帧 `shot` 0 延迟，91°/180° 触发；持续交战连续 80 帧目标在正后方也 0 次 `backturn` 且 4s 开火 15 次不锁死；失视 0.8s 后再次背身可重新触发；`control`/`escort`/`brawl` 各 12s `simGame` 零 NaN、0 `pageerror`。未做 git 提交。
- **下一批立项依据**：可在实机护送管道口或热点拐角人工观察玩家侧后突袭时的转身窗口手感，再决定是否微调三档 `backTurn` 抖动区间宽度。

## [未发布 · 敌我 AI 难度三档自由组合与护送手雷微修] — 2026-12-28

- **本批改动**：
  1. **AI 难度真源与归属**（`js/ai/sanity.js` 新增 `SKSanity.AI_DIFFICULTY` `low/medium/high` 三档表；`js/ai/bot-base.js` 新增 `SKBotBase.getDiffProfile(G, a)` 与 `tickAiReaction(...)`）：`enemyAiDiff` / `allyAiDiff` 默认均为 `'medium'`；旁观、`!G.me`、`ffaMode` 统一读 `enemyAiDiff`，否则与玩家同阵营（`!!a.alien === !!G.me.alien`）读 `allyAiDiff`、异阵营读 `enemyAiDiff`。仅调反应延迟（低 0.22~0.32s / 中 0.10~0.16s / 高 0s）、步枪点射与停顿（低 3 发×1.35 间隔停 0.42s / 中 5 发×1.15 间隔停 0.22s / 高 `burstCount=0` 完全走原版 `0.125s` 连射与远程 `×1.55` 逻辑）、非步枪 CD 倍率（1.20 / 1.08 / 1.0）、额外散布（0.08 / 0.045 / 0 rad）与瞄准滞后（0.08 / 0.04 / 0 s），仅低档 `allowHeadshot=false`。血量、单发伤害、弹匣上限、换弹速度、移速、手雷伤害一律未改。
  2. **开火底层接入**（`js/game.js` `fireShot` / `spawnBullet` / `update`，`js/ai/bot-base.js` `engage`，`js/modes/escort.js` `aiBurstFire` / `aiBurstFireBot`）：AI 开火叠加 `aimLagSec` 位置轨迹回退、`(Math.random()*2-1)*extraSpreadRad` 额外散布与 `noHead: !diff.allowHeadshot` 写入子弹对象（`spawnBullet` 补传 `noHead` 并对非 `G.me` 直调 `spawnBullet` 兜底）；`engage` 与护送自定义点射共用 `tickAiReaction` 首次发现/重获视线延迟、`a._aiFireCD` 点射节奏与高档满射速；`control`/`demolition` 等走 `B.engage` 的模式自动继承。`SKV3._t` 仅新增只读测试方法 `fireShot(i,j)`，未改任何既有方法语义。
  3. **持久化与双入口 UI**（`js/main.js`、`index.html`、`css/lobby.css`、`js/ui/templates.js`、`js/view/hud.js`）：`localStorage['sk.settings.v1']` 新增 `enemyAiDiff` / `allyAiDiff`，非法值回退 `'medium'`，`SKSettings.get()` 同步返回两字段并新增 `SKSettings.setAiDiff`；大厅开局面板（`#lobby-pop-config` 阵营选择下方）与设置面板各加紧凑两行 `[低][中][高]` 工业风分段按钮（硬边、暗铜金、零胶囊零磨砂），双向实时同步；局内在左上角既有 `#hud` 内加一行 `AI 敌X/友Y` 并在暂停菜单加 `AI 难度` 行，不新增漂浮遮挡块。
  4. **护送模式手雷 3 处微修**（`js/modes/escort.js`）：空雷不再点亮准星 X 标（`_hitMarkerT` / `_hitMarkerFalloff` / `_hitMarkerHead` / `_killMarkerT` 移入 `if (myHitN > 0 || myShieldSum > 0)` 内部）；本轮爆炸已通过博士结算共享护盾（`vipShieldAbs > 0`）时跳过对医疗无人机的二次 `absorbMedShield` 与同帧 `damageBot`，避免一颗雷双扣 200 共享护盾；治疗中兜底挂盾条件补全为 `if (!(st.medShieldHp > 0) && !st.medShieldBroken)`。
- **读数变化**（2026-12-28 · 实跑）：7 个修改/涉及 JS 文件 `node --check` **0 语法错误**；`npm run plate:check` **0 错误**；`npm run smoke:modes` **PASS 48 / FAIL 0**（0 `pageerror`、0 `console.error`）。专项无头 `file://` 实测 **PASS 30 / FAIL 0**：大厅与设置面板双向切换/持久化/刷新恢复/非法回退全过，1920×1080、1366×768、手机竖屏 390×844 下新增行均在面板内且大厅抽屉不压底部控制台/标题/引导卡、设置行互不重叠；三档下单发伤害恒 15、弹匣上限恒 20、血量与手雷参数不变；子弹 `noHead` 低=true/中=false/高=false；点射间隔序列低 `[0.16875,0.16875,0.42]`、中 `[0.14375×4,0.22]`、高档 10s 67 发且无 >0.15s 停顿；非步枪 CD 倍率 1.2/1.08/1.0；空雷 4 项准星状态全不变、共享护盾单次扣 68（非 136）且博士本体 4000 血不掉、`medShieldBroken=true` 保持 0 盾而对照组恢复 200 盾。`audit-r1-r4.cjs` 大厅/设置面板/局内 HUD 样式红线均 **blur=0 / pill=0 / color=0**（该审计其余失败项为既有基线漂移：代码 `pushDecal()` 已主动禁用持久弹孔故 decal=0，及旧 Brawl 击倒断言；`test-v3.cjs` 同为 HANDOFF §五.4 已记录的旧仓库尺寸/旧按键断言漂移）。
- **下一批立项依据**：可用蒙特卡洛按「敌中/友中」基准对比「敌高/友中」「敌低/友高」两臂观察护送与热点胜率曲线，判断三档 AI 在满血数值下是否达到预期威胁梯度。

## [未发布 · 机器人激活时机后置与博士血量 3000] — 2026-12-27

- **本批改动**：
  1. **博士血量 2400 → 3000**（`js/ai/sanity.js` `MODES_EXT.escort.vipHp`、`js/modes/escort.js` 两处回退默认值、`index.html` 的 `sanity.js?v=20261227g`）：移速 `vipSpeedMul = 0.925`（3.7 格/秒）、扫射刷新阈值 `vipBurstResetHp = 1000`（现为 33.3% 血量）、医疗总回血 +750（25%）保持不变，注释比例已同步。
  2. **机器人激活时机后置**（`js/ai/sanity.js` 新增 `botActivateMode: 'inRoom'` 与 `botActivateDelaySec: 0`、`js/modes/escort.js` 激活判定、`tests/mc-ext.cjs` 配置快照同步）：原逻辑在「当前目标航点切到军械库/医疗间（博士还在半路前往）」就提前解除机器人保护激活，激活瞬间博士 0/25 在该舱内；现默认改为 `inRoom`，需博士实际进入机器人所在舱才激活（离开即重置计时），并支持 `botActivateDelaySec` 额外延迟秒数；设为 `'waypoint'` 可切回旧逻辑。
- **读数变化**（2026-12-27 · 实跑，40/25 局包装 `tick` 精确抓帧）：保安机器人激活平均时间 **39.12s → 53.43s**（+14.31s），激活瞬间博士在军械库内比例 **0/25 → 25/25**；医疗无人机激活平均时间 **58.94s → 69.51s**（+10.57s），激活瞬间在医疗间内比例 **0/25 → 25/25**；若设 `botActivateDelaySec = 3`，两者进一步推迟至约 56.31s / 71.52s 且仍 25/25 在舱内激活；博士血量实测恒 `3000/3000`，0 `pageerror`；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**；`npm run e2e` **3/3 阶段通过**（ui-e2e 61 通过 / 0 失败）。未跑百局蒙特卡洛、未做 git 提交。
- **下一批立项依据**：下一轮百局模拟观察「机器人入舱才激活 + 博士 3000 血」叠加后对后半程存活率、医疗回血完成率与护卫胜率的影响。

## [未发布 · 当前护送配置 100 局蒙特卡洛复测] — 2026-12-27

- **本批改动**：不改玩法代码；运行 `node tests/mc-ext.cjs --games 100 --seed 20261227 --tag 20261227c --mode escort` 复测「博士 2400 血、移速 3.7 格/秒、起始点会议室左 (33.6,32)，伏击初始点在仓库左 (33.8,11.5)、后续同舱远距错开复活」配置，产出 `tests/mc-escort-100-20261227c.json` 与 `tests/reports/mc-escort-100-20261227c.{md,csv}`、`mc-ext-100-20261227c-summary.md`。
- **读数变化**（2026-12-27 · 实跑，对比同 seed 上一轮 `20261227b`）：护卫方胜率 **12% → 88% 伏击胜**（上一轮为 36% 护卫胜 / 64% 伏击胜）；对局均时 128.11s → **118.85s**（伏击胜局均时 115.33s，最小 62.4s）；博士抵达局均剩血 415/2400；每局博士遭子弹伤害 1664.3、刀伤 811.2（刀减速 16.32 次/局）；扫射 4.9 次/局、伤害 759.87、击倒 8.66，1000 刷新阈值触发率 99%；医疗回血场均 +125.3（完成 3 局 / 受击打断 91 局），完成治疗局护卫胜率 2/3、被打断局仅 10/91（11.0%）；伏击管道使用降至 32.13 次/局。结束时 `wpIdx` 全部 ≥4（0–3 航点 0 局结束）：医疗间 4、气闸 3、生态舱 15、配电室 16、引擎 39、返航段会议室 23，说明失败集中在**后半程与返航段**而非开局仓库遭遇。未做 git 提交。
- **下一批立项依据**：护卫胜率从 36% 降至 12% 同时叠加了「伏击初始点改仓库左」与「伏击后续改为与护卫同舱复活」两项变动；如需回调，优先评估后续复活舱是否与博士保持最小航点间隔或最小空间距离（当前同舱 7 格错开使伏击在博士当前/下一舱直接持续补充），再决定初始点是否保留仓库左。

## [未发布 · 博士起始点左移与伏击初始点移至仓库左侧] — 2026-12-27

- **本批改动**：
  1. **博士开局起始点移至中央会议室左侧**（`js/ai/sanity.js` `MODES_EXT.escort.startPoint`）：`(72.4, 32.0)` → `(33.6, 32.0)`，`wps[0]` 与博士初始落点同步取该点（博士在护送模式中不倒地复活，此处即其开局出生/起始点）；首段前往仓库的路径与首段长度按新起点重算。
  2. **伏击方初始复活点移至仓库左侧**（`js/ai/sanity.js` `MODES_EXT.escort.ambushStartPoint`、`js/modes/escort.js` 回退默认值与注释、`index.html` 的 `sanity.js?v=20261227f`）：`(33.6, 32.0)` → `(33.8, 11.5)`（货架①西侧通道与南侧通道交汇处，仓库左半区）；4 名伏击手在该点半径 3.2 格外环散开，间距软下限 1.7 格。护卫初始仍围绕博士起始点在半径 6 格内散开；伏击后续复活规则保持「与守卫同舱、点位远距错开」不变。
- **读数变化**（2026-12-27 · 实跑）：30 局初始抽样中，博士 **30/30** 落在中央会议室左侧 `(33.6, 32)`（血量恒 `2400/2400`），4 名伏击 **30/30** 全部落在仓库左半区（最大 x=36.8 < 38），伏击最小互距 **1.80 格**、距最近护卫 **13.01 格**、距博士 **18.20 格**，首段路径生成 30/30，0 `pageerror`；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**；`npm run e2e` **3/3 阶段通过**（plate:check 0 错误、ui-e2e 61 通过 / 0 失败、smoke-modes PASS）。未跑蒙特卡洛、未做 git 提交。
- **下一批立项依据**：观察新开局分侧下（博士会议室左、伏击仓库左）首轮仓库接触节奏；如需调整伏击后续复活距离阈值再按实测数据裁定。

## [未发布 · 博士血量 2400 与伏击初始左侧复活点、后续同舱远距错开复活] — 2026-12-27

- **本批改动**：
  1. **博士血量 2200 → 2400**（`js/ai/sanity.js` `MODES_EXT.escort.vipHp` 2400，`js/modes/escort.js` 两处 `2200` 回退改 2400）：移速仍为 `vipSpeedMul 0.925`（3.7 格/秒），`vipBurstResetHp: 1000` 与医疗回血 `+750` 不变，注释比例同步为 41.7% / 31.3%。`index.html` 的 `sanity.js?v=` 更新为 `20261227e`。
  2. **伏击方初始复活点改到中央会议室左侧**（`js/ai/sanity.js` 新增 `ambushStartPoint: { x: 33.6, y: 32.0 }`）：4 名伏击手在 `(33.6, 32)` 附近按外环展开（软间距 1.7），与博士右侧起点 `(72.4, 32)` 对称、各在一边；为避免原「护卫满舱随机撒点」落到左侧伏击群里，初始 10 名护卫同步改为在博士右侧起点附近（半径 6 格内）散开且不叠博士。清理旧初始四舱（仓库/监控/娱乐/军械）选舱逻辑。
  3. **伏击后续复活大改：舱与护卫一致、点远距离错开**（`js/modes/escort.js`）：复活舱直接调用护卫同款 `pickGuardSpawnRoom`（博士当前舱 / 博士下一航点舱二选一），删除旧的前方 1~3 舱/扩展航点管道口选舱；选定舱内在舱多边形 + `free` 过滤的网格点上，按 `refs`（全部存活护卫与博士）距离最大化选点——优先取满足「离守卫/博士 ≥ `ambushSpawnMinGuardDist`（默认 7 格）且离其他存活伏击 ≥ `ambushSpawnSpreadGap`（默认 1.8 格）」的点，同档随机；若舱内受限不满足则退化为同舱最高综合分带（并保留间距下限），再退化为同舱最优点带，全程不跨舱。清理旧未用的 `pickAmbushSpawnRoom / evalAmbushRoomSafety / getRoomAnchor / spawnNearPipe`；遥测 `tel.respawn` 补 `ambGuardDSum / ambGuardDCount / ambGuardDMin`。`tests/mc-ext.cjs` 配置快照补新参数。
  4. 本批未跑蒙特卡洛（按用户要求暂停）；上一轮被中止的 2400 试跑未生成任何 `20261227c` 产物。
- **读数变化**（2026-12-27 · 实跑）：`node --check js/ai/sanity.js / js/modes/escort.js / tests/mc-ext.cjs` 通过；20 次 `newGame` 初始抽样 **20/20** 4 名伏击全部落在中央会议室左侧（最小互距 1.80 格、距博士最近 ≥36.1 格、与护卫最近距离 ≥30.5 格），博士位置恒 `(72.4,32)`、血量恒 `2400/2400`；分 8 舱逐一复活定向抓帧 **8/8 复活舱属于守卫候选舱且 8/8 离守卫/博士 ≥7 格**（最小 7.11 格）；30 次随机场景复活抽样 **30/30 复活舱属于守卫候选舱、28/30 离守卫/博士 ≥7 格**（其余 2 次为舱内受限最远兜底，0 pageerror）；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**（护送 `2400/2400`）；`npm run e2e` **3/3 阶段通过**（ui-e2e 61 通过 / 0 失败）；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（存量 C5 与地图导出 C7a/C7b 漂移）。
- **下一批立项依据**：用户恢复模拟后可用同 seed 100 局对比初始左侧起始 + 同舱远距复活对护卫胜率（上一批 2400 前为 36%）与伏击刀命中节奏的影响；若发现伏击出管过快，再评估复活后短暂管道冷却。

## [未发布 · 护送博士血量 2200、移速 +0.3 格/秒与开局巡查点右移] — 2026-12-27

- **本批改动**：
  1. **博士血量 2000 → 2200**（`js/ai/sanity.js` `MODES_EXT.escort.vipHp`；`js/modes/escort.js` 两处 `2000` 回退默认值同步 2200）；`vipBurstResetHp: 1000`、医疗回血 `+750` 等阈值与速率不变，注释按 2200 总血同步（约 45.5% / 34.1%）。
  2. **博士移速 +0.3 格/秒**（`js/ai/sanity.js` `MODES_EXT.escort.vipSpeedMul` 0.85 → **0.925**；`js/modes/escort.js` 两处 0.85 回退同步 0.925）：基础 4.0 × 0.925 = **3.7 格/秒**（原 3.4）；巡视小圈速度同倍率。
  3. **开局巡查点改为中央会议室右侧、通往监控室第一个门洞左侧**（`js/ai/sanity.js` 新增 `startPoint: { x: 72.4, y: 32.0 }`；`js/modes/escort.js` `buildWaypoints` 首航点优先取 `startPoint` 并走 `nearestFree`）：博士开局落在 (72.4, 32)，位于门洞 (74, 32) 左侧 1.6 格、仍在中央会议室内；`wps[0]`、首段路径长度与 `vipProg` 同步从新起点计算，终点返航点仍为会议室中心 (53, 36)。
  4. `index.html` 的 `sanity.js?v=` 更新为 `20261227c`；`tests/mc-ext.cjs` 配置快照补 `startPoint`。
- **读数变化**（2026-12-27 · 实跑）：`node --check js/ai/sanity.js / js/modes/escort.js` 通过；无头实跑开局：`vipHp=2200/2200`、`vip.x=72.4, vip.y=32`（`bridge` 舱内，距门洞 1.6 格，`wp0=(72.4,32)`，首段 35.85 格）、`moveSpeed` 4 × `vipSpeedMul 0.925` = **3.7 格/秒**，0 pageerror；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**（博士 `2200/2200`）；`npm run e2e` **3/3 阶段通过**（ui-e2e 61 通过 / 0 失败）；同 seed `20261227` 复跑护送 100 局（`tests/reports/mc-escort-100-20261227b.md`）：护卫方 **36%**（36/100，95% Wilson 27.27%~45.76%，调整前 29%）、平均时长 128.11s、抵达局平均剩余 434.17/2200、扫射 5.25 次/局 / 伤害 899.21 / 击倒 9.76、医疗回血 98 局场均 +173.9（完成 8 / 受击打断 90 / 无人机打断 1）、护卫/伏击仍由伏击方占优；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（存量 C5 与地图导出 C7a/C7b 漂移）。
- **下一批立项依据**：同 seed 对照下 200 血 +0.3 移速 + 起点右移合计把护卫胜率从 29% 拉至 36%，伏击方仍 64% 占优；可继续观察医疗治疗被打断率（90/99）与伏击刀对博士的压制，评估下一步调伏击刀伤/CD 或治疗保护。

## [未发布 · 写实模式遥测埋点与护送/热点各 100 局深度蒙特卡洛] — 2026-12-27

- **本批改动**：
  1. **纯观测遥测计数器（不改任何玩法/判定）**：`js/game.js` 在 `applyBrawlBulletHit` / 扩展模式刀击结算处累计 `G.modeState.tel.bullet / knife`（按出手方与受击目标 human/alien/vip 分列命中、伤害、击倒、无敌/护盾挡下）；`js/modes/control.js` 在 `G.modeState.tel` 累计投掷（手雷/燃烧弹/烟雾弹的投掷、落地、被烟熄灭、火圈数、燃烧 tick/火秒、伤害、击倒、灭火圈、炸烟）、复活（优/劣/翻边/分队）、管道、绕后（计划/指派/出管/取消）、搜刮、热点各状态占时与分舱占时、轮换；`js/modes/escort.js` 累计 `tel.vip`（扫射次数/弹数/命中/伤害/击倒/刷新阈值触发）、`tel.heal`（启动/完成/受击打断/无人机打断/回血量）、复活、管道、破坏。全部字段有 `G.modeState.tel` 守卫，真实对局与旧仿真零影响。
  2. **仿真快照扩展**（`js/sim/runner.js` `extSnap`）：附带 `tel`、`teamStats`（按 human/alien 聚合 `_stat.n/score/k/d/a/dmg`）；control 追加 `humScore / aliScore / winScore / rotCount / hotIdx / hotOrder / goodTeam`。
  3. **深度蒙特卡洛脚本**（新增 `tests/mc-ext.cjs`）：`--mode all|control|escort --games N --seed S --dt 0.1 --tag T`，输出逐局 JSON（含完整 `ext.tel`）、逐局 CSV、单模式中文深度报告（胜负/时长/子弹/道具/复活/热点/医护/交叉分组）与双模式总览；`index.html` 的 `game.js?v=` 更新为 `20261227a`。
- **读数变化**（2026-12-27 · 实跑）：
  - **热点 control 100 局**（seed `20261227`、dt 0.1）：蓝队 **50%** / 红队 **50%**（95% Wilson 40.38%~59.62%），平均时长 469.29s；时间到分高 79 局 / 先到 150 分 21 局；场均最终得分 96.14 / 95.98；子弹开火 1070.27 / 1066.82 发、命中率 52.58% / 52.43%、伤害 18115 / 17996、击倒 168.94 / 168.64；手雷 94.34 投/局、伤害 1442.4、击倒 11.36；燃烧弹 89.6 投/局（落地率 94%）、伤害 1552.56、击倒 3.37、火圈 84.22/局；烟雾弹 80.96 投/局、遮蔽 403.21 秒/局、灭火圈 45.44 次/局（手雷炸烟 45.23 次/局）；复活 348.31/局（优 20142 / 劣 14689，抢活翻边 68.61/局）、管道 103.97/局、绕后计划 6.3/局（出管 380/630）、搜刮 337.62/局；热点时段占比 蓝独占 20.62% / 红独占 20.59% / 争夺 49.72% / 无人 9.08%；平均轮换 7.65 次；气闸出现在 59/100 条路线；产出 `tests/mc-control-100-20261227.json`、`tests/reports/mc-control-100-20261227.md/.csv`。
  - **护送 escort 100 局**（同 seed/dt）：护卫方 **29%** / 伏击方 **71%**（护卫 95% Wilson 21.01%~38.54%），平均时长 136.61s；抵达局平均剩余血量 486.55/2000（24.33%）；博士场均被子弹命中 27.36 次 / 伤 1360、被刀命中 14.44 次 / 伤 717.4；扫射 4.42 次/局、35.13 发、命中率 40.54%、伤害 701.22/局、击倒 8.09/局，1000 阈值刷新在 96% 局触发；医疗回血产生 99 局、场均 +218.5（最大 750）、完成仅 11 局 / 受击打断 88 局；护卫/伏击中弹命中率 71.95% / 79.11%，刀击命中 34.79/局、击倒 11.1/局；复活 22.1/57.85/局、伏击管道 62.11/局、破坏 3.99/局；产出 `tests/mc-escort-100-20261227.json`、`tests/reports/mc-escort-100-20261227.md/.csv`；总览 `tests/reports/mc-ext-100-20261227-summary.md`。
  - 回归：`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**；`npm run e2e` **3/3 阶段通过**（ui-e2e **61 通过 / 0 失败**）；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（仅存量 C5 与地图导出 C7a/C7b 漂移）。
- **下一批立项依据**：护送在博士 2000 血 + 1000 刷新阈值下护卫方仅 29%，伏击方明显占优，优先评估伏击刀对博士伤害/出刀 CD、医疗回血打断窗口或博士血量/刷新阈值回调；热点 50/50 平衡，后续可观察气闸首点蓝队胜率 4/15 的小样本偏差是否扩大。

## [未发布 · 燃烧弹/烟雾弹时长 +1s 与博士扫射刷新阈值 1500→1000] — 2026-12-27

- **本批改动**：
  1. **投掷物加强**（`js/ai/sanity.js` `THROWABLES`、`js/modes/control.js` 兜底默认值与注释）：燃烧弹 `molotov.durSec` 4.5 → **5.5**（火圈持续 +1s）；烟雾弹 `smoke.durSec` 7.0 → **8.0**（展开+浓烟+消散总时长 +1s，`fadeOutSec` 1.8 不变）；控场内 `4.5 / 7.0` 的兜底回退值与渲染/伤害计时注释同步为 `5.5 / 8.0`。
  2. **护送 VIP 博士扫射刷新阈值**（`js/ai/sanity.js` `MODES_EXT.escort.vipBurstResetHp`、`js/modes/escort.js` 注释）：**1500 → 1000**（总血 2000 的 50%）；总血 `vipHp: 2000`、单发 `vipBulletDmg` 等其余数值不变。
  3. `index.html` 的 `sanity.js?v=` 缓存号更新为 `20261227b`。
- **读数变化**（2026-12-27 · 实跑）：`node --check js/ai/sanity.js / js/modes/control.js / js/modes/escort.js` 通过；无头浏览器实跑：`THROWABLES.molotov.durSec=5.5`、`smoke.durSec=8.0`、`escort.vipBurstResetHp=1000`、`vipHp=2000`；控制模式仿真实抓生成物：火圈 `firePools[].dur=5.50`（1 个样本）、烟雾云 `smokeClouds[].dur=8.00`（2 个样本），0 pageerror；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（存量 C5 与地图导出 C7a/C7b 漂移）。
- **下一批立项依据**：观察燃烧弹封区 5.5s 与烟雾弹遮蔽 8s 在热点争夺的封路/转点时长是否过强；如需回调优先调 `THROWABLES.molotov.durSec` / `THROWABLES.smoke.durSec`，并同步 `control.js` 回退值。

## [未发布 · 护送博士血量 2500→2000 与热点加入气闸] — 2026-12-27

- **本批改动**：
  1. **护送 VIP 博士血量 2500 → 2000**（`js/ai/sanity.js` `MODES_EXT.escort.vipHp`；`js/modes/escort.js` 两处 2500 回退默认值同步 2000 并修正过期注释）：只下调总血上限；`vipBurstResetHp` 1500、医疗回血 +750 等派生阈值保持原值，注释按 2000 总血同步标注（75% / 约 37.5%）。
  2. **热点争夺候选池加入气闸**（`js/ai/sanity.js` `MODES_EXT.control`、`js/modes/control.js` 兜底默认值、`js/ui/home.js` 模式说明与规则文案、`index.html` 的 `sanity.js` / `home.js` 缓存号）：`hotspotPool` 6 → 7 舱（新增 `airlock`），仍为开局 7 抽 4 固定路线；新增 `zones.airlock`（贴合气闸外门与气压罐组，顶部凹口让开生态舱门洞，下缘斜切避开门旁管道口，管道距区缘 0.6 格）、`spawns.airlock`（优活生态舱南口 35,60 / 劣活医疗间西侧 70.5,83.5，劣活距全管道 6.22 格、与优活夹角 95°）、`openSpawns.airlock`（医疗间西口 68.5,83 / 生态舱中上部 34,49，到气闸锚点步行差 ≤0.5 格、夹角 95°）；`routeBans` 补 `airlock→ecosys`、`airlock→med`。
  3. **门禁补强**（`tests/smoke-modes.cjs`）：新增「热点候选池每舱均配对区域/优劣复活区/开局双生点」断言，防后续加池漏配。
- **读数变化**（2026-12-27 · 实跑）：`node --check` 4 个改动 JS 通过；`node tests/smoke-modes.cjs` **PASS 48 / FAIL 0**（气闸优劣活夹角 95°、开局双生点步行差 0.2 格、候选池 7 舱配置齐全）；气闸首点实跑（seed 777002，路线 airlock→bridge→armory→fun）：准备期 7+7 人分居医疗间/生态舱双生圈，12s 时 2 人站入气闸热点区、5 人在气闸舱内、红队 9.3 分，65s 正常轮换至 bridge，0 pageerror；阵亡复活定向抓帧：蓝队落入优活生态舱圈（距圈心 2.04 / 1.84 格）、红队落入劣活医疗间圈（2.33 / 2.12 格）；300 seed 路线统计：含气闸 178/300、首位 41/300、4 舱无重复、禁令违例 0；`npm run e2e` **3/3 阶段通过**（plate:check 0 错误、ui-e2e **61 通过 / 0 失败**、smoke-modes PASS）；`npm run t3:check` **PASS 9 / WARN 3 / FAIL 0**（仅存量 C5 与地图导出 C7a/C7b 漂移）；`npm run ci:gate` 存量红未变：test-v3 36 FAIL 后于药柜维修处超时未产出汇总行（`tests/_gate-ci.log` 留档），失败项均属经典/展示层存量，与本次改动无关。
- **下一批立项依据**：观察气闸热点实战进点路线与优/劣复活节奏；如需给医疗间西侧劣活区留更多净空，可微调 `spawns.airlock.bad` 与 `openSpawns.airlock.A`。

## [未发布 · 全模式 3 秒准备期与 1–5 槽位栏冷却计数] — 2026-12-24

- **本批改动**：
  1. **所有模式 3 秒开局准备期**（`js/ai/sanity.js` 新增 `GAME_PREP.sec=3.0`、`js/game.js`、`js/view/render.js`）：`newGame` 给所有可选模式设 `G.prepT`（热点模式沿用自己 `openT` 不叠加；设计者/新手训练/旁观不演）；`update()` 顶部准备期分支倒计时并把 `SKClock` 相位整体顺延（夜钟/全场计时冻结），跳过 AI、各模式 tick、brawl/bio 计时、子弹与结算，只保留 `syncHud()`；`_ctrlPrepActive()` 判定扩展为 `G.prepT>0` 统一锁移动/开枪/攻击/投掷/交互/搜尸/拖拽/施救/破坏/报告，同时沿用放行 WASD 预按与 1–5；经典/三人组开局会议改为准备期结束同一帧打开（`pendingPreMeet`），`?test` 门禁页的经典/三人组跳过准备期；无头仿真首帧 `prepT` 清零保持基线；通用倒计时胶囊「准备阶段 x.xs · 原地待命」画在屏幕 42% 高度（热点模式仍用自己面板提示行不重复）。
  2. **1–5 槽位栏冷却计数**（`js/modes/control.js`）：槽 1 普通步枪子弹未满时底栏显示 `1/4 · 4s`（上限+下一发回充秒数）并在槽位右上角画金色倒计时角标；槽 3/4/5 持有道具冷却中底栏红字「冷却 15s」+ 右上角秒数角标，就绪显示 `1/1`；未持有的 下命✓/复活换/复活装/点选 保持原样。
- **读数变化**（2026-12-24 · 实跑）：9 个可选模式实机（extract/escape/control/escort/boss/brawl/bio/trio/classic）准备期全体位移 **0**、`G.t` 冻结（escort 240→240、brawl 90→90、extract 180→180）、`prepT/openT` 正常倒数，归零后计时恢复且 AI/玩家正常行动，零 `pageerror`；经典真实页面准备 3s 后同一帧 `meet=true·kind=pre`、无残留冻结；槽位栏实测射 3 枪 `1/4 · 4s` + 角标 `4s`、投雷后 `冷却 15s` + 角标 `15s`；`node tests/smoke-modes.cjs` **PASS 47 / FAIL 0**；`npm run t3:check` **PASS 11 / WARN 1 / FAIL 0**（仅存量 C5）；`node tests/test-v3.cjs` 与干净 HEAD 基线同为 **35 FAIL**（失败项集合一致，仅两条随机播报文案差异）。
- **下一批立项依据**：观察 3s 准备期在经典/三人组开局会议前的观感与各模式首波节奏；如需按模式单独调时长可在 `GAME_PREP` 增加按模式覆盖。

## [未发布 · 准备期预按/换装放行与击杀播报分数归属修正] — 2026-12-24

- **本批改动**：
  1. **准备期不再吞键**（`js/game.js`、`js/modes/control.js`）：keydown 准备期分支放行 WASD 状态写入（主循环 `_prepFreeze` 仍锁移动，倒计时归零按住即走）与 1-5 换装；`setPlayerThrowType` 新增准备期立即切装分支（改 `_throwType`、补满 `_ctrlNades`、清蓄力/回充计时、`_activeSlot=1`，提示「开局已切换战术道具」），非准备期保持「预约下次复活」语义；空格/Q/E/C/X/F/Z/R 仍被拦截。
  2. **击杀播报 `+N 分` 只归自己**（`js/game.js`、`js/view/render.js`）：`pushKillFeed` 新增 `killerIsMe`（仅 `killer===G.me` 且非旁观）；播报胶囊仅在 `killerIsMe && pts>0` 时渲染金色 `+N 分`，AI 互杀与自己被杀的播报不再显示分数（`isMe` 金框高亮保持原样）。
- **读数变化**（2026-12-24 · 实跑）：准备期按 4/5/3 依次切到 molotov/smoke/grenade 且槽位栏标签保持「战术道具:」，按空格 `bullet` 保持 4；WASD 模式准备期按住 D 450ms 位移 0、`openT` 归零后 450ms 位移 1.87 格且无需重按；实机 AI 击杀条目 `killerIsMe=false`、玩家燃烧弹击杀 `killerIsMe=true`，截图仅玩家击杀胶囊显示 `+10 分`；`node tests/smoke-modes.cjs` **PASS 47 / FAIL 0**；`npm run t3:check` **PASS 11 / WARN 1 / FAIL 0**（仅存量 C5）。
- **下一批立项依据**：观察玩家准备期切装与预按起步的实战手感；后续新增击杀播报字段统一走 `killerIsMe` 口径。

## [未发布 · 开局双生点、3 秒准备期与复活圈扩大] — 2026-12-24

- **本批改动**：
  1. **开局不再分优/劣**（`js/ai/sanity.js`、`js/modes/control.js`）：新增 `openSpawns`——6 个热点各一对 A/B 开局出生区（A* 步行差 ≤1.09 格、夹角 64°~178°、互不可见、距管道 ≥6 格），蓝红随机分侧；开局出生用最远点采样在 r=2.6 圈内均匀铺开，取代旧的「抛硬币定优/劣 + 全队挤 r=1 圆圈」。
  2. **3 秒准备期**（`openPrepSec=3.0`、`js/game.js`）：开局 0〜3s 双方停在出生区原地待命——AI 冻结、玩家移动/开枪/投掷/交互屏蔽，`hotT` / `timeLeft` 不扣、不计分，顶部提示行显示「准备阶段 x.xs · 双方原地待命」；倒计时归零才抛默认侧、掷首点绕后计划并开战。
  3. **复活圈扩大**（`spawns.*.r` 0.9/1.0 → 2.4）：12 个优/劣复活区直径约 4.8 格且均不跨舱；复活选点改为取「与最近存活角色距离最大」的一档（>2.6 格后并列随机），复活不再扎堆。
  4. **衔接修复**：`getCfg()` 白名单补入 `openSpawns / openPrepSec / spawnTactics / firstWave / pipeFlank`；`chooseSpawnRole / updateSpawnTactics` 兼容 `goodTeam=null`；首点跳过 `firstWave`（后续热点照旧）；开局 AI 配装按 `anchor/push/rotate` 角色权重；`index.html` 的 `sanity.js?v=` 缓存号更新为 `20261224a`。
- **读数变化**（2026-12-24 · 实跑）：准备期实测位移 **0**、`hotT=60`、`timeLeft=480`、比分 0；开局同队最小间距 **1.24~1.92 格**、队伍包围盒约 4.5×4.8 格（改前 1.2~1.8 格 / 最近 0.42 格）；10 局仿真 3,366 次复活、734 次抢活翻边、636 次护活、65 次绕后计划（1/2/3 人 = 23/19/23），蓝红 6:4，零 `pageerror`；`node tests/smoke-modes.cjs` **PASS 47 / FAIL 0**（新增 4 条开局门禁）；`npm run t3:check` **PASS 10 / WARN 2 / FAIL 0**（C5 存量 + C9 未提交）。
- **下一批立项依据**：观察双生点开局的首到时间差与首点前 10s 得分差；如需收紧可调 `openPrepSec` 与 `spawns.*.r`。

## [未发布 · 燃烧弹击杀播报、击杀得分显示与消除 +0 分] — 2026-12-24

- **本批改动**：
  1. **燃烧弹击杀进入击杀播报**（`js/view/render.js`、`js/modes/control.js`）：击杀播报图标位补 `molotov: assets/molotov-sprite.webp`（未加载时兜底橙色「火」字），`applyThrowableDamage` 把 `cause` 与击杀得分一起传入 `pushKillFeed`。
  2. **击杀得分显示**（`js/game.js`、`js/view/render.js`）：`pushKillFeed(killer, victim, weapon, scoreGain)` 新增 `pts` 字段，播报胶囊右侧显示 `+N 分`；中心反馈保留「燃烧弹击倒 xxx · +N 分」。
  3. **消除「+0 分」**（`js/game.js`）：新增 `fmtPts / fmtHitPts`，仅在得分 >0 时追加分数文案；子弹命中/击倒、刀击、助攻、手雷/燃烧弹灼烧与击倒提示全部换用。
- **读数变化**（2026-12-24 · 实跑）：实机复现燃烧弹击杀，`arenaFeed` 条目 `weapon:'molotov', pts:10`，截图确认播报显示燃烧弹图标与 `+10 分`、中心反馈「燃烧弹击倒 银翼 · +10 分」；`node --check` 改动脚本全部通过；`node tests/smoke-modes.cjs` **PASS 43 / FAIL 0**。
- **下一批立项依据**：补齐我方/敌方击杀播报文案统一走同一格式化函数，避免后续新增武器再出现空分文案。

## [未发布 · 抢活 AI、首轮错峰、概率管道绕后与热点 UI 分离] — 2026-12-23

- **本批改动**：
  1. **抢活 AI**（`js/ai/sanity.js`、`js/modes/control.js`）：新增 `spawnTactics` 配置与队伍级复活区压力档位（每 0.4s 刷新，不暴露敌方坐标）；己方默认侧压力 ≥0.75 时最多 2 名非锚点就近护活；敌方默认优活区压力 ≤0.35 且我方控点时首位 push 改走 `spawnFlip`，逼到敌方优活区外环 3.5~5.5 格制造翻边；普通 push 选点对敌方优活区 8 格内施加 -40 分避实惩罚。
  2. **首轮错峰**（`firstWave`）：热点开启前 6s、首次接触前，同队最多 2 人在区内（锚点先进），其余按 0.35+0.35×档位分 3 条 lane 在区外 3.5 格待机，延迟上限 1.25s；任一 AI 掉血或倒地立即解除全部等待。
  3. **概率管道绕后**（`pipeFlank`）：每热点独立掷骰 68% 触发、未触发且僵持 ≥4s 再补掷 15%（每热点一次）；触发人数按 1/2/3 等概率随机（不固定取上限），仅 push 排位可抽中，出口需距热点 ≤16 格且与己方主推进方向夹角 ≥60°，出管后 0.8~1.6s 错峰归队；入口近敌 3.6 格内放弃、剩余 ≤8s 不开绕后。
  4. **热点 UI 分离与去提示**（`js/modes/control.js`、`js/view/render.js`、`js/view/hud.js`）：热点模式隐藏左下角 `#tip` 操作提示；角色状态面板移至右下固定独立栏（小地图下方、帧率条上方）；顶部计分板只占左右栏之间独立中间列；命中/击杀反馈下移到计分板下方；热点区名标签与复活倒计时/提示上移让出底部 1–5 槽位栏；离屏热点箭头底部边距抬高。
- **读数变化**（2026-12-23 · 实跑）：定向行为测试 **6/6 PASS**（护活 2 人上限、逼抢 4.51 格外环目标、首轮错峰按住区外第 3 人）；12 局完整仿真 **106 个热点 / 绕后计划 74 次（69.8%）**，人数分布 1 人 18 / 2 人 26 / 3 人 30，分配 75 人、完成出管 60 次，抢活翻边 656/4,202 次复活（15.6%），零 `pageerror`；`node tests/smoke-modes.cjs` **PASS 43 / FAIL 0**；`npm run t3:check` **PASS 11 / WARN 1 / FAIL 0**（存量 C5，C8 版本三处一致 `返航录V2.7`）。
- **下一批立项依据**：观察绕后实际执行率与首轮错峰对胜率/时长影响；若绕后仍偏少可调 `pipeFlank.chance / maxCount`，若首轮过慢可收 `firstWave.windowSec / delayMax`。


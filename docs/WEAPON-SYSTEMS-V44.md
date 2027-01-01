# V4.4+ 枪械与战术道具系统落位说明（实现地图）

> **性质**：代码落位与接入清单，不复制数值（数值唯一真源仍为 `js/ai/sanity.js`）。  
> **范围**：5 把主武器 + 2 把副武器（沙鹰 / 左轮均为现役，左轮 V4.7 全数值解锁）、3 选 1 伤害道具槽 + 2 选 1 战术道具槽、凝墙 / 绊雷引擎、功勋解锁 + 5 套战备背包、战备演习仓与实弹靶场、枪械站位注册表。

---

## 1. 真源扩展（`js/ai/sanity.js`）

| 真源字段 | 内容 | 说明 |
| :--- | :--- | :--- |
| `WEAPON_ECON.primaryOrder` / `primaries` | `rifle / smg / shotgun / lmg / dmr` 全量参数 | 含 `pelletCount`、`adsSpreadMul`、`adsMoveMul`、`moveSpeedDelta`、`fireMoveSlow`、`fireSlowHoldSec`、`unlockCost`；`rifle` 即 1.0× 基准，`WEAPON_ECON.rifle` 为兼容别名（同副武器 `secondaries` / `pistol`） |
| `WEAPON_ECON.secondaryOrder` / `activeSecondaries` / `secondaries` | `pistol` + `revolver` 均为 `status:'active'` 并同时进入 `activeSecondaries` | 副武器槽位按 `getSecondarySpec(G,a)` 取各自真源（弹匣 / 伤害 / 射速 / 散射 / 移速） |
| `WEAPON_ECON.fireSlowFloor` | `0.35` | 持枪增减 + ADS + 开火减速叠加后的移速地板 |
| `WEAPON_ECON.modeHooks` | `escortLmgTargetDmgMul: 0.80`、`bioShotgunKnockback`、`bioDmrPierce: 1` | 特殊模式预留系数（待对应模式消费，见 §5） |
| `AI_ADS.weapons` / `AI_ADS.forWeapon(id)` | 五主武器 + 手枪的 `minDist / enterChance / spreadMul / moveMul` | 原顶层 `rifleMinDist` 等字段保留 |
| `ITEM_SLOTS` | `lethalsOrder: [grenade, molotov, tripmine]`、`tacticalsOrder: [smoke, wall]` 及完整参数；背包制终稿：绊雷归伤害道具槽，凝墙归战术道具槽；`tripmine / wall` 标记 `status:'pending'`（引擎就绪、局内暂未开放：不可装配、不可兑换，演习仓标注「局内暂未开放」） |
| `GADGETS` | `{ order:['wall','tripmine'], wall, tripmine }` | 旧文档命名兼容别名，与 `ITEM_SLOTS` 指向同一对象 |
| `THROWABLES` | `grenade.wallDmgMul=2.0`、`molotov.radius=2.70`、`molotov.durSec=6.0`、`smoke.breatheAnim=false` | 按规格调整；`SKThrowables` / 各模式读到的即新值 |
| `LOADOUT.slots` | `1 主武器 / 2 副武器 / 3 伤害道具 / 4 战术道具` | 与背包 4 格一致 |
| `MERIT` | 功勋区间、战绩加成与上限、5 套背包、`aiArsenal` 开关、AI 各模式主武器权重 | 见 §3 |

---

## 2. 模块与职责

| 文件 | 全局对象 | 职责 |
| :--- | :--- | :--- |
| `js/data/weapon-art.js` | `SKWeaponArt` | 12 个美术槽位（sprite / icon）、锚点、开火分型精灵表（standard / brake / scatter）、抛壳 `shell`、后坐 `recoil`、`preview / thumb` → 见 `docs/WEAPON-ART-SLOTS.md` |
| `js/engine/loadout.js` | `SKLoadout` | 功勋与解锁、5 套背包 4 槽校验、`localStorage[sk_v44_loadout_v1]`、AI 抽包、`applyToAgent` |
| `js/engine/weapon-economy.js` | `SKWeaponEcon` | 多主武器 spec/弹道档/散布/开火减速/移速修正/弹药包/商店槽位解析；全部旧导出保持 |
| `js/engine/tactical-gadgets.js` | `SKGadgets` | 凝墙 + 绊雷：部署、成型挤出、时长、子弹命中、手雷联动、绊雷感应/多人伤害/减速、渲染 |
| `js/ui/armory-range.js` | `SKArmoryRange` | 实弹靶场：距离标尺 4/8/12/16/20/26m、横移靶、1000 护盾靶、TTK/破盾读数、无限备弹；支持**副武器试打**（沙鹰 / 左轮现役）；持枪（3× 前景尺度）+ 分型开火精灵 + 抛壳粒子；低饱和中性配色；`state.firstShotT` 供实测 DPS；画布内不再绘制顶部状态条（由 DOM 遥测 HUD 覆盖） |
| `js/ui/armory.js` | `SKArmory` | 战备演习仓（反 AI 味低饱和工业风，两层信息架构）：**全屏铺满（100vw × 100dvh，z-index 12000）**；顶栏仅 2 个视图「01 战备背包 / 02 实弹靶场」；**战备背包**＝预设背包轨 01–05 + 主舞台（透明枪图 + 5 条 3px 宏观性能细条，悬停候选原地显示与当前装备的绿/红差值）+ 底部 4 槽位配装卡 + 右侧候选抽屉（原位解锁 / 装配 / 草案提示）+「弹道明细」二级弹层（衰减表 + 机制说明）；**实弹靶场**＝画布占 94% 视口宽，单行控制条（主/副武器切枪 + ADS/横移/护盾/重置 + 解锁并装备 CTA），单行半透明遥测 HUD（弹匣 / 靶距衰减 / 实时散布 / TTK / DPS / 命中率），切枪自动对焦最佳射距 |
| `css/armory.css` | — | 演习仓样式：中性炭黑阶梯 `#0D0E10 / #151719 / #1D2024`、1px 细线 `rgba(255,255,255,.08)`、单一低饱和战术沙 `#B8A88A`（≤5% 面积）、差值 `#6B9E78 / #B35C5C`、0–2px 直角、无发光阴影/无胶囊标签 |
| `tests/weapon-systems-check.cjs` | — | 纯 Node 自检（71 项断言），`npm run check:weapons` |
| `tools/build-muzzle-sheet.cjs` | — | 无实拍视频时的开火精灵表兜底生成器（输出 `assets/fx/muzzle-flash-sheet.webp` 与预览图）；`tools/muzzle-video-to-sheet.cjs` 保留作实拍视频覆盖入口 |

### 2.1 `SKWeaponEcon` 关键新增

- `getPrimaryId(G,a)` / `getWeaponId(G,a)` / `getWeaponName(id)` / `getSecondaryId(G,a)`
- `getRifleSpec(G,a)`：按 `agent._primaryId` 取 spec，保留英雄超级步枪 / 生化伤害升级 / 护送伏击手换弹加速覆写。
- `getBallisticProfile(G,a)`：新增 `weaponId / pelletCount / spreadRad / adsSpreadMul / adsMoveMul / moveSpeedDelta / fireMoveSlow / fireSlowHoldSec`。
- `getCurrentScatter(G,a)`：玩家 `_ads` 与 AI `_aiAds` 统一乘 `adsSpreadMul`（R20；原玩家 0.28 收窄改为规格表数值，步枪初散 = 0.016×0.50 = 0.0080）。
- `consumeShot(G,a)`：返回 `pelletCount / pelletFan / pelletJitter`，并写入 `agent.fireSlowTimer = fireSlowHoldSec`。
- `applyMoveModifiers(G,a,sp)`：`+moveSpeedDelta` → `×adsMoveMul`（ADS 时）→ `×(1-fireMoveSlow)`（滞留期内）→ 地板 `sp×0.35`。
- `resolveThrowType(a,type)`：`'lethal'` → `agent._lethalId`，`'tactical'` → `agent._tacticalId`；`buyThrowable` 支持 5 种道具。
- `initAgent`：先经 `SKLoadout.applyToAgent` 写入 `_primaryId/_secondaryId/_lethalId/_tacticalId/_bagId`，再按主武器初始化弹匣/备弹/散布；生化人类备弹按主武器弹匣比例折算（基准 20 匣 ↔ 60 备弹）。

### 2.2 `SKGadgets` 关键 API

```js
SKGadgets.deploy(ctx, owner, 'wall' | 'tripmine' | 'tactical' | 'lethal', { x, y } | { ang, dist }, hooks)
SKGadgets.tick(ctx, dt, hooks)         // 主循环调用；hooks: onDeploy/onForm/onWallEnd/onArm/onMineDetonate/onMineDestroyed/onDamage/friendlyFire
SKGadgets.blocked(ctx, x0, y0, x1, y1) // 凝墙 OBB 阻挡线段
SKGadgets.bulletHit(ctx, x0, y0, x1, y1, { dmg, hooks }) // 凝墙扣血 / 绊雷拆除（1–2 发）
SKGadgets.grenadeBlast(ctx, { x, y, radius, innerR, innerDmg, outerDmg }, hooks) // 凝墙 ×2；绊雷直接清除
SKGadgets.losOk(ctx, x0, y0, x1, y1, hooks) // 结构墙 + 掩体 + 凝墙综合视线
SKGadgets.tickAgentEffects(a, dt) / getSlowFactor(a) // 绊雷 90% 减速的衰减与查询
SKGadgets.draw(ctx, stateOrG, { SX, SY, s, T, me })  // 投影+倒计时 / 墙体+耐久+闪烁 / 绊雷红光 / 爆炸圈
```

---

## 3. 战备背包与功勋（`SKLoadout`）

- 存档：`localStorage['sk_v44_loadout_v1']`，结构 `{ version:1, merit, unlockedWeapons[], bags[5], activeBag }`。
- 初始：`merit=0`、`unlockedWeapons=['rifle']`、5 套相同默认背包（rifle / pistol / grenade / smoke）。
- 道具槽可选项：`lethal` = `grenade / molotov`，`tactical` = `smoke`；`tripmine / wall` 因 `status:'pending'` 被 `SKLoadout.setBagField` 拒绝（`reason:'pending'`），`normalize` 回落默认值，`SKWeaponEcon.buyThrowable` 同样返回 `pending` 且不扣分。
- 解锁：`smg 200`、`shotgun 200`、`lmg 400`、`dmr 400`（读 `primaries[*].unlockCost`）；`unlockWeapon` 原子扣功勋。
- 功勋结算：`awardMatchResult({ win, kills, objScore, rng })` = 胜 120–150 / 负 70–90 基线 + `kills×2 + objScore×3`（封顶 60）。
- 背包字段校验：主武器必须已解锁（否则还原步枪）；副武器只允许 `activeSecondaries`；lethal / tactical 必须在各自 order 内。
- 玩家对局：`SKWeaponEcon.initAgent` 内调用 `SKLoadout.applyToAgent`，玩家（`G.me`）取出战背包；AI 在 `MERIT.aiArsenal=true`（V4.8 默认）时经 `SKLoadout` → `SKAiTactics.pickBag` 按战术动态配装（每次复活重新评估并自动换包）。
- **AI 战术化选枪（V4.8）**：`js/ai/ai-tactics.js` 以 `aiWeights[mode]` 为底，叠加职责倍率（control 锚点偏连狙/轻机枪、前压偏冲锋枪/霰弹；demolition 攻守分离；brawl/bio 偏近距压制）、队伍射程互补（同枪 ≥2 人压低、缺远程/缺近战补位）、热点态势（敌控/争夺→近战前压；己控→远距架点）与个人偏好抖动；伤害道具按职责取手雷/燃烧瓶，战术道具取烟雾弹（`pending` 项被过滤）。
- **复活投掷物（V4.8）**：`SKWeaponEcon.initBagThrowables` 让每次复活按当前背包各持 1 件伤害道具与战术道具（如 手雷 + 烟雾弹），`control` 与 `demolition` 回合重置均走此入口；`_throwType` 默认指向伤害道具，玩家可用 3/4/5 槽或 X 补齐切换到战术道具。

---

## 4. 已接入运行时的部分

| 接入点 | 改动 | 行为 |
| :--- | :--- | :--- |
| `index.html` | 加载 `loadout.js`、`weapon-art.js`、`tactical-gadgets.js`、`armory-range.js`、`armory.js`、`css/armory.css`；大厅右上角新增「战备演习仓」按钮 | 点击打开**全屏**演习仓（`100vw × 100dvh`，`z-index:12000` 高于全部大厅层；ESC 关闭；打开期间按键被遮罩捕获；响应式：宽屏三栏 → ≤1180px 左栏+右列上下分区 → ≤760px 单列堆叠） |
| `js/ui/lobby-walk.js` | `triggerAction('armory')` | 切换 `SKArmory` |
| `js/view/render.js#drawWeapon` | 非 `rifle` 主武器按 `_primaryId` 走 `SKWeaponArt`（成品图直绘 / 占位轮廓）；`gLen` 读 `worldLen`；基准步枪与手枪路径不变 | 5 把主武器在局内各有独立外形与长度 |
| `js/game.js#moveSpeed` | 步枪模式改由 `applyMoveModifiers` 统一结算 ADS/开火减速/持枪增减/35% 地板；叠加绊雷减速 `getSlowFactor` | 玩家与 AI 同源 |
| `js/game.js#fireShot` / `shoot` | 按 `pelletCount` 扇形连发（双管霰弹 8 弹丸：±`spreadRad` 均匀扇面 + 单丸动态抖动） | 多弹丸主武器可实战 |
| `js/game.js#tickBullets` | 子弹逐步先与 `SKGadgets.bulletHit` 求交 | 凝墙挡弹/破拆、绊雷拆除 |
| `js/game.js` 主循环 | 存在 `G._gadgetState` 时每帧 `SKGadgets.tick(G, dt)` | 成型/激活/感应/到期自动推进 |
| `js/game.js` 键位 | V4.8 常规积分商城三件套：`Z` = 两个弹匣（+2×弹匣容量，100 分）/ `X` = 道具补齐（伤害+战术各 +1，上限 2，100 分）/ `C` = 护甲板（+15 不可回复额外护盾，最多 2 层，100 分）；生化保持 `Z 补给包 / X 伤 / C 血 / V 速`；`Esc / V / 鼠标右键` 在蓄力中取消投掷 | 护甲先吸收伤害且不回血；血条追加蓝色护甲段（HUD 蓝色格 + 角色头顶蓝条延展） |
| `js/ai/bot-base.js#tickWeaponEconAI` | V4.8 非生化购买改由 `SKAiTactics.chooseShopAction` 按缺弹 / 缺道具 / 护甲层数 / 职责 / 敌方火圈加权选品，再走 `buyAmmo / buySupplies / buyArmor` 同价同规则扣费；保护期（未开火）调用 `maybeSwapBag` 即时换包 | AI 购买、换包、投掷物切换与人类同一规则；无「先买弹」固定顺序 |
| `js/engine/weapon-economy.js#tickReload` | 衰减 `fireSlowTimer` 与 `SKGadgets.tickAgentEffects` | 滞留计时/减速按帧衰减 |
| 开火精灵管线 | `assets/fx/muzzle-flash-sheet.webp`（standard）/ `muzzle-flash-brake.webp`（brake：lmg·dmr）/ `muzzle-flash-scatter.webp`（scatter：shotgun），各 4×4 共 16 帧，资产键 `fx_muzzle_flash / fx_muzzle_brake / fx_muzzle_scatter`；`render.js#drawWeapon`（持枪人形局部坐标，由 `muzzle` 锚点定位）、`render-fx.js#drawFx` 的 `type:'muzzle'` 粒子（带 `wid`）、`armory-range.js` 靶场三处共用 `SKWeaponArt.drawMuzzleFlash` | 任意武器开火＝分型枪口精灵 + 抛壳（`type:'shell'`，`brass / heavy / hull`）+ 后坐（`recoil.kick/climb`），缺图回退多瓣火舌 |
| 击杀播报武器识别 | `SKWeaponEcon.consumeShot` 返回 `weaponId` → `game.js#fireShot` / 玩家开火块写入 `_bMeta / _pMeta / shotMeta.weaponId` → `spawnBullet` 落 `bullet.weaponId` 并推 `type:'muzzle', wid` → 命中击杀时 `applyBrawlBulletHit(..., bulletObj)` 取 `bulletObj.weaponId` 调 `pushKillFeed` | `G.arenaFeed` 每条播报显示「击杀者 + 武器图标 + 中文简称 + [爆头] + 被击杀者 (+N 分)」，覆盖 rifle / smg / shotgun / lmg / dmr / pistol / revolver / knife / throw / grenade / molotov / smoke 12 种，旧数据缺 `weaponId` 时按弹道回退 `rifle/pistol` |
| 靶场副武器 | `armory-range.js#specOf` 同时查 `primaries` 与 `secondaries`，工具条新增「副武器」组（沙鹰 / 左轮现役） | 副武器可在靶场试打并读 TTK；沙鹰与左轮均可直接入包出战（V4.7 起不再有「草案搁置」态） |

---

## 5. 待接入（保留钩子，明确 splice 点）

以下项已落真源与公共函数，但**尚未改动模式主逻辑**（避免在未重跑蒙特卡洛前改变现役模式平衡与门禁口径）：

1. **局内道具槽键位重排**：`control.js / escort.js / brawl-bio.js` 仍按旧 3/4/5 三投掷物处置 `_throwType / _throwBag / _activeSlot`。接入时把 `_lethalId`（手雷/燃烧瓶/绊雷）与 `_tacticalId`（烟雾弹/凝墙）映射为 `3 / 4` 槽，并在 `onAltUp` 分支里：道具为 `wall / tripmine` 时调用 `SKGadgets.deploy`，否则走现役 `SKThrowables`。**接入前 `tripmine / wall` 在真源保持 `status:'pending'`（不可装配 / 不可兑换，演习仓标注「局内暂未开放」）；接入完成后移除 `status` 并同步本段。**
2. **手雷爆炸联动**：在模式 `onExplode`（手雷）回调尾部加一行 `if (global.SKGadgets) SKGadgets.grenadeBlast(ctx.G, payload, hooks)`，即可触发凝墙 ×2 伤害与绊雷清除；`SKThrowables` 本身无需改动。
3. **凝墙 / 绊雷绘制**：在各模式 `draw` 内（`SKThrowables.draw` 旁）加 `if (global.SKGadgets && G._gadgetState) SKGadgets.draw(ctx, G, viewOpts)`。
4. **AI 行为**：持轻机枪/手雷 AI 优先破拆敌方凝墙、安全距（>2.5m）可见绊雷点射拆除 —— 建议作为 `SKBotBase` 决策偏好，数据读 `ITEM_SLOTS`；先开 `MERIT.aiArsenal` 并跑蒙特卡洛后再启用。
5. **特殊模式钩子**：护送轻机枪对博士/护盾 `modeHooks.escortLmgTargetDmgMul`；生化双管霰弹击退与连狙穿透 1 名僵尸（`modeHooks`）。
6. **功勋实际发放**：在结算入口调用 `SKLoadout.awardMatchResult({ win, kills, objScore })`（当前大厅演习仓提供「体验 · 模拟胜场结算」按钮便于试解锁）。
7. **烟雾 `breatheAnim:false`**：`SKThrowables.draw` 与 `control.js` 烟雾绘制当前无呼吸动画，字段已落真源，后续若新增呼吸动画以此开关关闭。
8. **AI_ADS 分武器**：`bot-base.js` 仍读 `AI_ADS` 顶层字段；切换为 `AI_ADS.forWeapon(weaponId)` 即可让 AI 按武器性格开镜（`SKWeaponEcon.getPrimaryId`）。

---

## 6. 自检与门禁

```bash
node tests/weapon-systems-check.cjs     # 71 项真源/数值/引擎断言（npm run check:weapons）
node --check js/data/weapon-art.js      # 其余改动文件同理
node tools/asset-guard.cjs              # 素材守卫（清单与磁盘双向一致；新增素材后先 --write-manifest）
npm run t3:check                        # T3 体检（版本三处一致 + 台账时效）
node tests/smoke-modes.cjs --games 1 --sec 20   # 全模式冒烟（PASS 46 / FAIL 0）
node tests/ui-e2e-audit.cjs --skip-plate-check  # UI 端到端审计（83 / 0）
```

> 开火精灵重新生成：`node tools/build-muzzle-sheet.cjs`（输出 `assets/fx/muzzle-flash-sheet.webp` 与 `tests/screenshots/muzzle-sheet-preview.png`）；拿到实拍视频后改用 `node tools/muzzle-video-to-sheet.cjs`（读取 `assets/fx/_raw/muzzle-flash.mp4`）覆盖同名文件，再 `node tools/asset-guard.cjs --write-manifest`。

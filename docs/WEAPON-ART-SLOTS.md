# 枪械 / 道具「站位」美术拼接契约（V4.4+）

> **定位**：`js/data/weapon-art.js#SKWeaponArt` 是枪械站位的唯一真源。  
> **拼接方式**：把成品图按约定命名放进 `assets/weapons/` 即自动接管绘制；文件缺失时绘制程序化占位轮廓，不影响游戏运行。  
> **锚点/比例调整**：只改 `js/data/weapon-art.js` 的 `SLOTS[id]`，不要改渲染器。

---

## 1. 命名与尺寸一览

> 当前落位状态（2027-01-01 更新）：`rifle / smg / shotgun / lmg / dmr / pistol / revolver` 七把枪的成品图已放入 `assets/weapons/`，展台/背包/候选项统一直接读取主图（不再依赖 `*-icon.webp` 缩略图）；V4.7 已把 `rifle.webp` / `pistol.webp` 替换为 840×311 / 640×436 高清透明主图，并把 `revolver.webp` 替换为 720×422 高清透明主图（左轮同步全数值解锁为现役副武器）；道具槽的 `grenade / molotov / smoke` 复用既有的 `assets/grenade-sprite.webp`、`assets/molotov-sprite.webp`、`assets/smoke-sprite.webp`（192×192 成品精灵，同为 `sprite` 与 `icon`），`SKWeaponArt.probe()` 对应槽位为 `ready`。`wall / tripmine` 仍为 `placeholder`，放入同名文件即自动接管。  
> 成品图就位后**绘制高宽比按图片真实 `naturalHeight / naturalWidth` 计算**（`drawRatio`），`hRatio` 仅作缺图占位体比例参考；`frame` 为建议画布尺寸，演习仓底部契约行显示实际像素尺寸。

| 槽位 id | 名称 | 成品图路径（放入即接管） | 实际/建议尺寸 (px) | `worldLen`（米） | `hRatio`（缺图为占位比例） | 图标路径 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rifle` | 突击步枪 | `assets/weapons/rifle.webp` | 840 × 311 | 0.78 | 0.38 | `assets/weapons/rifle.webp` | 已就位（V4.7 HD 主图） |
| `smg` | 冲锋枪 | `assets/weapons/smg.webp` | 745 × 398 | 0.64 | 0.53 | `assets/weapons/smg.webp` | 已就位 |
| `shotgun` | 双管霰弹枪 | `assets/weapons/shotgun.webp` | 821 × 253 | 0.74 | 0.31 | `assets/weapons/shotgun.webp` | 已就位 |
| `lmg` | 轻机枪 | `assets/weapons/lmg.webp` | 830 × 342 | 0.92 | 0.41 | `assets/weapons/lmg.webp` | 已就位 |
| `dmr` | 连狙 | `assets/weapons/dmr.webp` | 1126 × 367 | 1.00 | 0.33 | `assets/weapons/dmr.webp` | 已就位 |
| `pistol` | 沙鹰 | `assets/weapons/pistol.webp` | 640 × 436 | 0.42 | 0.78 | `assets/weapons/pistol.webp` | 已就位（V4.7 HD 主图） |
| `revolver` | 左轮 | `assets/weapons/revolver.webp` | 720 × 422 | 0.46 | 0.59 | `assets/weapons/revolver.webp` | 已就位（V4.7 HD 主图 · 现役） |
| `wall` | 凝墙（道具） | `assets/weapons/gadget-wall.webp` | 120 × 96（建议） | 1.00 | 1.00 | `assets/weapons/gadget-wall-icon.webp` | 占位 |
| `tripmine` | 绊雷（道具） | `assets/weapons/gadget-tripmine.webp` | 96 × 96（建议） | 0.30 | 1.00 | `assets/weapons/gadget-tripmine-icon.webp` | 占位 |
| `grenade` | 手雷（道具） | `assets/grenade-sprite.webp` | 192 × 192 | 0.22 | 1.00 | `assets/grenade-sprite.webp` | 已就位（复用既有精灵） |
| `molotov` | 燃烧瓶（道具） | `assets/molotov-sprite.webp` | 192 × 192 | 0.24 | 1.00 | `assets/molotov-sprite.webp` | 已就位（复用既有精灵） |
| `smoke` | 烟雾弹（道具） | `assets/smoke-sprite.webp` | 192 × 192 | 0.24 | 1.00 | `assets/smoke-sprite.webp` | 已就位（复用既有精灵） |

> 格式：透明底 WebP（或 PNG 改后缀前先确认浏览器兼容，推荐 WebP）。  
> 朝向：**枪口统一朝 +X（右）**，枪托在左，枪身横向展开；**不要**预翻转。  
> 道具槽若后续有专属美术，只需把 `SLOTS[id].sprite / icon` 改到新路径（与 `icon` 可同名）。

---

## 2. 锚点（归一化 0..1，相对图片左上角）

锚点驱动四处表现：枪口焰落点（`muzzle`）、抛壳起点（`eject`）、战备演习仓锚点叠加层、靶场枪口火焰定位。  
如成品图枪口/瞄具位置与默认不同，只需改 `SLOTS[id].anchors`。

| 槽位 | muzzle（枪口） | sight（瞄具） | grip（握把） | stock（枪托尾） | eject（抛壳） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `rifle` | 0.988, 0.30 | 0.38, 0.28 | 0.275, 0.70 | 0.02, 0.52 | 0.52, 0.44 |
| `smg` | 0.985, 0.34 | 0.36, 0.20 | 0.38, 0.70 | 0.02, 0.50 | 0.50, 0.42 |
| `shotgun` | 0.985, 0.24 | 0.32, 0.34 | 0.30, 0.64 | 0.03, 0.52 | 0.20, 0.42 |
| `lmg` | 0.985, 0.38 | 0.46, 0.20 | 0.32, 0.74 | 0.02, 0.50 | 0.56, 0.44 |
| `dmr` | 0.988, 0.40 | 0.42, 0.20 | 0.26, 0.72 | 0.02, 0.58 | 0.54, 0.46 |
| `pistol` | 0.97, 0.31 | 0.34, 0.20 | 0.24, 0.62 | 0.05, 0.42 | 0.56, 0.34 |
| `revolver` | 0.985, 0.26 | 0.47, 0.10 | 0.14, 0.72 | 0.04, 0.60 | 0.40, 0.40 |

道具槽位只登记 `center`（0.50, 0.50）。

---

## 3. 世界站位（2.5D 场景）

`SLOTS[id]` 内与站位相关的字段：

- `worldLen`：枪身世界长度（米，1 格 = 1 米），渲染器按 `gLen = worldLen × 屏幕缩放` 绘制；与 `SKSanity.WEAPON_ECON.primaries[*]` 的射程数值不耦合。
- `hRatio`：成品图高/宽比，未出图时也决定占位体纵横比例。
- `hold.frontX / hold.backX`：面向（前景层）/ 背向（背景层）时，枪托尾相对持枪锚点的横向偏移比例（基准：`frontX=-0.28`，`backX=-0.14`）。
- `hold.lift`：持枪锚点相对角色脚底的高度（米）。
- `hold.shoulderSide`：背向视角肩部外侧偏移（米）。
- `flash.len / flash.width / flash.style`：枪口焰长/宽（米）与精灵表分型（见 §3.1）。
- `shell.kind / len / w / count`：抛壳表现（`brass` 黄铜手枪/步枪壳、`heavy` 加长重型壳、`hull` 霰弹红壳 + 黄铜底缘、`none` 不抛壳；`count` 为单发抛壳数）。
- `recoil.kick / climb`：开火后坐（枪身后缩 / 抬枪幅度，持枪绘制时叠加）。

绘制路径（`render.js#drawWeapon`）：全部主武器与副武器统一走 `SKWeaponArt`——成品图就位直绘（不翻转），缺图按 `SHAPES[shape]` 画占位轮廓；旧 `CREW_RIFLE_4DIR` 四向持枪帧已停用（`_useLegacyRifle4Dir=false`）。

### 3.1 开火精灵表（分型）

三套 4 × 4（共 16 帧，每格 192 × 192，枪口在左、火焰朝 +X）的透明精灵表，叠加模式 `lighter`：

| style | 精灵表 | 资产包键 | 使用武器 | 特征 |
| :--- | :--- | :--- | :--- | :--- |
| `standard` | `assets/fx/muzzle-flash-sheet.webp` | `fx_muzzle_flash` | `rifle / smg / pistol / revolver`（缺省回退） | 通用星形火舌 |
| `brake` | `assets/fx/muzzle-flash-brake.webp` | `fx_muzzle_brake` | `lmg / dmr` | 制退器横向长焰 |
| `scatter` | `assets/fx/muzzle-flash-scatter.webp` | `fx_muzzle_scatter` | `shotgun` | 霰弹宽扇火球 + 火星 |

帧序：F0–F2 起爆 → F2–F5 最盛 → F6–F13 衰减 → F8+ 余烟（`render-fx.js` 的 `type:'muzzle'` 粒子与 `render.js#drawWeapon`、`armory-range.js` 三处共用 `SKWeaponArt.drawMuzzleFlash`）。

- 无实拍视频时的兜底成片由 `node tools/build-muzzle-sheet.cjs` 生成 `muzzle-flash-sheet.webp`；`tools/muzzle-video-to-sheet.cjs` 保留作实拍视频覆盖入口（需 `assets/fx/_raw/muzzle-flash.mp4`）。
- 新增/替换分型表：放同名文件 → `node tools/asset-guard.cjs --write-manifest` 重建清单即可，无需改代码。

---

## 4. 拼接步骤（美术交付后 4 步）

1. **看图**：大厅右上角「战备演习仓」→「01 战备背包」：底部 4 张槽位卡（主武器 / 副武器 / 伤害道具 / 战术道具）点击切换 → 右侧抽屉列出该槽位全部候选（带缩略图与价格 / EQUIPPED 标记）→ 悬停任意候选即可在中央主舞台原位预览并叠加绿 / 红差值细条；界面不显示任何资源路径、锚点标签或占位提示。
2. **放图**：按上表路径放入透明底 WebP（文件名必须一致）。刷新后占位框自动切换为成品图（无需其他操作）。
3. **校锚点**：界面不提供锚点开关（避免调试残留）；若枪口焰/瞄具/握把/抛壳位置偏差，改 `js/data/weapon-art.js` 对应 `SLOTS[id].anchors`，需要可视化时直接调用 `SKWeaponArt.preview(canvas, id, { w, h, anchors: true })`；若身长比例不对改 `worldLen` / `hRatio`；若开火手感需区分，改 `flash.style` / `shell` / `recoil`。
4. **过门禁**：
   - `node tests/weapon-systems-check.cjs`（站位注册表与数值自检，不依赖素材是否存在）；
   - 新增二进制素材后按 `docs/ASSET_GOVERNANCE.md` 先确认归属，再执行 `node tools/asset-guard.cjs --write-manifest` 重建 `assets/MANIFEST.json`，并跑 `node tools/asset-guard.cjs` 确认 PASS；
   - 全量 `node --check`（`js/` 与 `tests/`）。

> 未放图时，`assets/weapons/*.webp` 的 404 属预期现象（浏览器控制台会出现 `ERR_FILE_NOT_FOUND`），不影响任何功能与存档。

---

## 5. 程序接口速查

```js
SKWeaponArt.getSlot('dmr');            // 槽位定义（sprite / frame / anchors / flash / shell / recoil）
SKWeaponArt.worldLen('lmg');           // 0.92
SKWeaponArt.anchor('smg', 'muzzle');   // { x, y }
SKWeaponArt.flashOf('shotgun');        // { len, width, style }
SKWeaponArt.shellOf('shotgun');        // { kind:'hull', len, w, count }
SKWeaponArt.recoilOf('lmg');           // { kick, climb }
SKWeaponArt.getImage('smg');           // Image（已加载）或 null（未就位）
SKWeaponArt.isReady('smg');            // 是否成品图就位
SKWeaponArt.probe();                   // 全部槽位状态清单（{ id, name, cls, ready, state, sprite }）
SKWeaponArt.drawLocal(ctx, id, xOffset, L, s, opts);  // 局部坐标绘制（render.js 用）
SKWeaponArt.drawWorld(ctx, id, { x, y, ang, len, scale, alpha, showAnchors }); // 世界坐标绘制
SKWeaponArt.getMuzzleSheet(idOrStyle); // 按武器 id 或 style 取开火精灵表 Image（自动回退 standard）
SKWeaponArt.drawMuzzleFlash(ctx, id, tipX, tipY, s, progress, alpha);          // 枪口焰（分型精灵图或多瓣火舌兜底）
SKWeaponArt.preview(canvas, id, { w, h, anchors });          // 主舞台预览：中性顶光 + 地面投影，成品图异步就绪后自动重绘；缺图只画占位轮廓（默认无锚点/无调试框，anchors:true 才叠加锚点）
SKWeaponArt.thumb(canvas, id, { w, h });                     // 演习仓列表/选卡缩略图（缺图回退占位轮廓）
SKWeaponArt.onImageReady(function (id, slot) {});  // 任一槽位成品图加载完成回调（演习仓据此把占位重绘为成品图）
```

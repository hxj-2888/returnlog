# CHANGELOG — 新返航录 3D 版（工程级）

> 只记**工程级**变更：分离、基线刷新、工具链、契约口径、门禁读数。
> 3D 侧可见变更与移植批次记在 `3d/CHANGELOG.md`，两边不重复。
> 中文记录与提交格式 `type(scope): 摘要` 见 `AGENTS.md` §一.10；
> 门禁报告必须写本次实跑的「X 通过 / Y 失败」（§一.4）。

## 2026-11-25 · 双仓三层资产与 `.git` 瘦身 + 治理规范 §9A 增补

- **本批改动**：
  1. **规范增补与同步**：上游 `docs/ASSET_GOVERNANCE.md` 新增 §9A（宽限放宽与防复发 5 条经验），经 `npm run docs:sync` 同步至本仓 `docs/ASSET_GOVERNANCE.md` 与 `3d/upstream-snapshot/`。
  2. **第一层（工作区与僵尸基线）**：清理 `tools/*track*.json`（87.14 MB）、上游已移出的僵尸镜像 `tools/_qwen_refs/`（62.11 MB，经 `sync-baseline.cjs --rebuild` 收缩清单 430→**410**）、各类截图/视觉报告/零引用渲染废稿与备份缓存（共 **205.36 MB**，全部先仓外备份再进回收站）。
  3. **第二层（去重与 SDXL 退役）**：`3d/` 内部 118 组字节一致重复文件（797 个，含 `export/`↔`models/` 双份 GLB 与重复解包贴图）改用 NTFS 硬链接释放 **133.65 MB**；退役 `3d/assets/textures/sdxl/`（5.83 MB）并将 `3d/tools/covers_lib.py` 默认 `COVERS_SDXL` 改为 `0`；仓外 `returnlog_assets/{unreferenced,screenshots}` 释放 **752.81 MB**。
  4. **第三层（`.git` 历史瘦身）**：在隔离裸仓库剥离 453 个非 `HEAD` 且 ≥256 KB 的历史大对象，`HEAD^{tree}` 断言 100% 一致，`.git` 由 727.62 MB → **141.58 MB**（−586.04 MB）；仓外完整备份与清理台账留痕于 `~/.returnlog-cleanup/`（不入库）。
- **读数（本次实跑）**：`docs:check` PASS · `baseline:check` OK 410 · `agent:contract` PASS · `guard` PASS（292 文件 / 49.83 MB）· `3d:assets` 0 错误 · `3d:import:check` 0 差异；`npm run check` **11 通过 / 4 失败**（既有上游迁移债：`file:check`、`map:check`、`src:check`、`audit:rules`）。
- **远端**：本地历史已重写，尚未推送；推送需经用户确认后执行 `--force-with-lease`。

## 2026-11-16 · CI 真源随仓化，解除两条推送耦合

- `check.yml` 不再检出 2.5D `main`：门禁真源改为本仓 `js/` / `tools/` 镜像 + `3d/upstream-snapshot/`，
  工具新增 `UPSTREAM_3D_DIR` 覆盖；3D 推送与 2.5D 推送互不依赖，`deploy-3d.yml` 未动。
- `npm run docs:sync` 自动刷新快照；验证：随仓真源下 `check` 14/0、`docs:check` PASS、基线 OK 413。
- 起因与明细见 `3d/CHANGELOG-2026-11.md` 最新批次。

## 2026-11-16 · AI 引擎按附录 A 对齐 + 键位回到 2.5D R4

- **AI**：异形补 A.4.3 拉闸/破坏三道理智线、bot 小概率射击、0.5s 计划重算、保安规避与 A5 救援位次；
  修报案额度双重扣减、`_fakeKind` 未赋值；删枪倒报案/异形追猎/击杀即拖三处自造；藏尸目的地改回 `hideRoomFor`。
  人类 AI 把 H3 开枪提到 H4 拖尸之前，并补 `lootRun` 的「顺手取证」。
- **键位**：InputMap 改为 12 个语义 action（代码只读 action，`scripts/keymap.gd`）；B 开枪 / H 破坏 / V 监控 /
  F 施救 / E 交互，C 解绑；ESC 改为**暂停/继续**（`scripts/ui/pause_layer.gd`，冻结世界，会议/结算只释放鼠标）。
- **结构**：新增 `sim/alien_routines.gd`、`scripts/keymap.gd`、`scripts/ui/pause_layer.gd`；
  预算净 −22（ai_alien −63 / ai_human +32 / sim_state +10）。明细见 `3d/CHANGELOG-2026-11.md` 最新批次。
- **读数（本次实跑）**：`npm run check` **14 通过 / 0 失败**；`--simtest` 37/0、`--abilitytest` 0 失败、
  `--speechtest` 17/0、`rules:test` 16/0、`extra:test` 13/0、`baseline:check` OK 413。
  20 局参考：末进度 20.1（HEAD 同参数 12.9；2.5D 1000 局 19.9），胜率样本不足以定论，下一批 1000 局复测。

## 2026-11-16 · 只读基线续同步（清单 413，body.js 外提）

- **本批改动**：2.5D `2f86f3d` 把 `bodyPos` / `bodyHasLoot` / `lootBody` / `bodyItemsText` / `lootText`
  五个纯函数外提到新模块 `js/engine/body.js`（薄委托、同一函数对象），`game.js` 净 −43 行；
  `baseline:sync` 更新 3 个文件、清单 412 → **413**，镜像三文件与上游 SHA256 一致；
  `export:all` 重导 5 份数据（仅源哈希/时间戳变化），`docs:sync` 刷新规则镜像并在 `AGENTS.md §一.2` 补 `engine/body`。
- **机械登记**：`port-manifest` 26 个 `game.js` 行段按分段位移（+4 / −6 / −41，净 −43 仅作用于 2204 之后）重算、
  `S-BODY` 认领 `js/engine/body.js`；`SOURCE_LITERALS` 19 条、`@src` 锚点 14 条、账本 5 条 `src` 迁移并保留原判决。
  明细见 `3d/CHANGELOG-2026-11.md` 最新批次。
- **读数（本次实跑）**：`npm run check` **14 通过 / 0 失败**；`audit:parity:strict` 未映射 0 / 守卫 0 / 写入 0 /
  3D 独有 0 / 漂移 0；`3d:rules:test` 16/0、`3d:extra:test` 13/0；Godot `--simtest` 35/0、`--speechtest` 17/0；
  `baseline:check` OK 413、`docs:check` / `agent:contract` / `guard` PASS。

## 2026-11-15 · 只读基线续同步（清单 412）+ 排除一次性追踪产物

- **本批改动**：从 2.5D 主仓刷新只读基线（23 文件更新），`export:all` 重导 7 份数据、`docs:sync` 刷新规则镜像，
  `AGENTS.md §一` 逐字补 `engine/assets` 加载顺序；机械登记与 3 项同源 Bug 修复的明细见 `3d/CHANGELOG-2026-11.md` 最新批次。
- **基线范围收缩**：`tools/sync-baseline.cjs#skipFile` 增排 `^_ai-` / `^_tmp-`（2.5D 工作树的一次性 AI 追踪产物，
  单文件最大 19 MB，不属规则/数值/语料真源），`--rebuild` 移出 14 个文件，清单 416 → 426 → **412**；
  `BASELINE OK 412`。磁盘文件按红线 5 未删除，只是不入库、不进对账清单。
- **T3 读数（本次实跑）**：`npm run check` **14 通过 / 0 失败**；`audit:parity:strict` 五项全 0；
  `3d:rules:test` 16/0、`3d:extra:test` 13/0/0；Godot `--simtest` 35/0、`--speechtest` 17/0；
  `baseline:check` OK 412、`docs:check` / `agent:contract` / `guard` PASS。
- **不含**：未改 3D 版本号（仍 V1P-0.3 / 0.3.0）、未部署 Pages、未推送远端；未删除任何资产文件。

## 2026-11-14 · 版本号 V1P-0.2 → V1P-0.3，新增版本级发布说明

- **本批改动**：`3d/version.json` 升 `V1P-0.3` / `0.3.0`（`channel=preview`，`build=2026-11-14`），
  由 `node 3d/tools/export-version.cjs` 重生成 `3d/preview/data/version.json`；
  新增 `3d/RELEASE-NOTES.md`（版本级说明，只做汇总，明细仍以 `3d/CHANGELOG-2026-11.md` 为准）。
- **不含**：未改 `js/**`、未改判定/数值/美术/音频，未动 `docs/CORE_RULES.md` 及其镜像。
- **T3 记录（本次实跑）**：`npm run check` **11 通过 / 0 失败**；`npm run 3d:rules:test` **7 通过 / 0 失败**；
  `audit:rules` 已连目标 66 · 断言 56 · PASS 56 / FAIL 0 / ERR 0；
  `fixtures:check` 35 条 · covered **17**（预算 17）；`audit:next` 剩余缺口 22 条。

## 2026-11-11 · 第 23 批：game.js core/UI 审计 + 会议面板 UI spec POC

- **触发**：继续推进“行为逻辑和 UI 也自动移植”；本轮做函数级解耦审计和会议面板 UI 契约。
- **core/UI 审计**：新增 `3d:audit:coreui`；341 个具名函数中 `core-state` 196 / 7206 行、
  `ui` 47 / 1734 行、`pure` 96 / 1028 行，混用 DOM+G 39 个；`startVote` / `syncHud` /
  `openMeeting` / `say` 是最重债务，报告给出 sink→时钟→decide/render 的拆分顺序。
- **UI spec**：新增 `3d/spec/ui/meeting-panel.spec.json`（17 元素 / 11 模板 / 3 状态 / 6 事件）；
  `3d:ui:check` 已并入 `npm run check`，2.5D DOM 与 3D Control 字段/模板/handler 全对齐；
  3D 发送按钮文案由“发 言”改为“发送”。
- **UI POC**：`3d:poc:ui` 从 spec 生成 Godot Control 面板，实跑 17 节点 / 11 模板 /
  3 状态，**7/0**；只生成结构/状态，不生成 handler，不替换运行时。
- **门禁**：`npm run check` **7 通过 / 0 失败**；`--speechtest` 17/0；`--simtest` 26/0；
  `--meetuitest` 23/0；`--actiontest` 5/5；parseSpeech POC 503/503。

## 2026-11-11 · 第 22 批：可移植性审计 + parseSpeech 差分 POC

- **触发**：用户裁定行为逻辑和 UI 也应当是自动移植的部分；先做只读审计与 parseSpeech POC。
- **审计**：新增 `3d:audit:port`，22 个 JS 文件 19931 行分层；`game.js` 11917 行 /
  438 处 DOM 引用，必须上游拆 core；纯逻辑 2631 行可做 IR + codegen；UI 2716 行需共享 spec。
- **POC**：新增 `3d:poc:speech`，2.5D 生成 503 条 fixtures；运行时解析器与自动生成的
  GDScript 解析器均 **503/503**。修复前 90/503 不一致，顺带修正 3D 解析器 5 个真实偏差
  （死亡席位 / 裸补零席位 / 玩家自己席位 / `12号` 子串 / 全文截断）。
- **边界**：生成器只自动生成词表/正则，控制流仍是固定模板；不是通用 JS→GDScript 转译器，
  行为/UI 的自动移植仍需上游 DOM-free core + IR + UI spec。
- **门禁**：`npm run check` 6/0；`--speechtest` 17/0；`--simtest` 26/0；
  `--meetuitest` 23/0；`--actiontest` 5/5；POC runtime/generated 503/503。

## 2026-11-11 · 第 21 批：玩家发言模板对齐 parseSpeech（2.5D + 3D）

- **触发**：用户要求更新玩家发言模板，与 AI 实际能识别的模板对齐并扩展，2D / 3D 同批。
- **2.5D 真源**：`meetTemplateText` 8 → 11 类（补齐破坏设备 / 机器人停摆 / 拉闸），
  新增「刚才 / 整晚」口供时段；证据模板空舱室不再注入玩家当前房间；
  「不是我，我在 X」改走否认回应，不再被自述位置分支截走。
  `tools/test-v3.cjs` 增加模板 → `parseSpeech` 逐条契约。
- **3D 移植**：`main.gd` 镜像 11 模板 + 时段下拉 + 空舱室口径；
  `speech.gd#player_say` 按 2.5D `playerTalk` 重排回应池（作证不写成证词、
  证据被指者用 `player_claim_deny` 且 `{k}`=动作、否认用 `press_deny`），
  删除 3D 自造的否认降可信度与普通指控 `empty_accuse` 证词。
- **门禁**：`npm run check` **6 通过 / 0 失败**；Godot `--speechtest` **17/0（模板 11/11）**、
  `--simtest` **26/0**、`--meetuitest` 真实窗口 **23/0**、`--actiontest` 5/5。
  2.5D 全量 **918 通过 / 1 失败**（已登记偶发「领取物资申请单」）；
  未改动 HEAD 对照 **911 通过 / 3 失败**（拖拽/藏尸，同一机器同样失败），
  失败项随机器负载漂移，模板新增用例连续 4 轮全过。

## 2026-11-11 · 第 20 批：knife/down + V-CREW full + 音频同步 + 红线审查

- **触发**：用户要求补 knife/down、把 V-CREW 标 full；同时发现会议室圆桌旁仍有
  “银翼”2.5D 贴图、截图会抢鼠标、3D 声音系统未同步 2.5D。
- **银翼贴图**：删除 `map_builder._build_preview_actor()` 与 `_system_font()`；
  圆桌旁不再有预览 Sprite3D/Label3D。
- **声音**：`audio.gd` 对齐 2.5D `SND`：`volAt`（18 格 / 保底 0.14）、`TONE`、
  多采样、脚步声/工作声/门自动声/win-lose/刀枪血肉喊叫；补 `sfx-work.ogg`；
  `M` 键开关音效。`--audiotest` 实跑 `d=0→1.00 / 9→0.57 / 18→0.14`。
- **动作**：Blender 补 `knife` + `down`（4 动作 full）；`crew_view` 由
  `sim.events#knife` 触发 knife、`downed` 触发 down；新增无窗口 `--crewanimtest`。
  `port-manifest.json#V-CREW` → **ported（full）**；`char_crew_lowpoly` → **done**。
- **截图鼠标**：所有 `--shot/--crewshot/--doorshot/...` 走 `_screenshot_mode`，
  强制 `MOUSE_MODE_VISIBLE`，不转视角/不误触；退出 `_exit_tree()` 再释放。
  实测 `CREW_MOUSE mode=0`；遗留 Godot 测试进程已清理。
- **截图规范**：`AGENTS.md` §五.8 + `3d/README.md` / `HANDOFF.md` / `ARCHITECTURE.md` /
  `spec/conventions.md` §7 / `DECISIONS.md` ADR-0013 固化“截图严禁捕获鼠标”；
  `--probetest`/`--mousetest` 与截图分开，必须恢复 VISIBLE。
- **红线审查**：新增 `3d/REDLINE-AUDIT.md`；结论 **红线 1–10 通过，11/12 未全过**
  （鬼魂模式、医疗无人机救起行为、1000 局基线、公开设计参照留痕）。
- **门禁**：`npm run check` **6 通过 / 0 失败**；`baseline:check` 454；
  `3d:port:check` 13 ported / 23 partial；`--crewanimtest` / `--simtest` / `--audiotest` 全过。

## 2026-11-11 · 人物参考建模 + walk + 门扇闭合；GitHub 首版

- **触发**：用户 2026-11-11 裁定人物从 billboard 走向 3D 建模；同日现场「仍然是贴图」、
  「门半开」、「现在是漂移状态」，并要求做完上传 GitHub。
- **参考图**：本地千问 `-Set crew` 生成三视图 / 三配色 / 制服细节 3 张（768²，
  Qwen-Image 2.1 Research License 非商用）；完整图在 `docs/qwen21/crew-refs/`，
  随仓 640px 预览 + `manifest.json` 在 `3d/assets/crew_refs/`。
- **建模**：`3d/tools/build-crew-rigged.py` → `char_crew_lowpoly`：
  1.75 m / 1812 tris / 4 材质 / 17 形变骨 / **idle+walk**；浅灰勤务服 + 珊瑚红胸带/护膝、
  短黑发、背包、黑靴，按三视图建。
- **接入**：`crew_view.gd` 默认 lowpoly；`moving=true` 切 walk、静止切 idle，
  walk 1 秒循环按 4.2 m/s 移速播 2.9×；`--crew-billboard` 回退旧 billboard；
  `char_crew_blockout` 是第二级回退；`--crewshot` 输出 `preview/screenshots/crew-lowpoly.png`。
- **门扇**：按 2.5D `doorTick` 修正关闭/打开几何（中线合拢、完全打开让出 1.8 m），
  触发范围改为所有活人；会议/结算期间冻结；`--doorshot` 出 closed/open 对照。
- **GitHub**：`https://github.com/hxj-2888/returnlog-3d`（**private**，master）；
  首次提交 `5b13dc2`（含 1–19 批未提交快照）。
- **门禁**：`npm run check` **6 通过 / 0 失败**；`3d:assets` 0 错误 / 3 旧提醒；
  `3d:import:check` 76 个 `.glb.import` 0 差异；`--probetest` **OK 0 项失败**，
  `CREW_ANIM_SWITCH walk=walk idle=idle`；`--powertest` 门扇 `closed_gap=0.000 / open_gap=1.800`。

## 2026-11-10 · 第 17 批工具：玩家探针 + DEV 契约状态

- **触发**：用户现场「异形按 E 打不倒人 / 不知道交互了什么；DEV 很有必要；你自己写玩家探针」。
- **新增工具**：`3d/tools/player-probe.cjs` + `npm run 3d:probe` —— 用真实 `InputEvent`
  跑 `--probetest`（E / 数字键 / 左键 / F2），必须真实窗口；headless 下
  `MOUSE_MODE_CAPTURED` 不成立（`--mousetest` / `--knifetest` 同一条限制）。
- **契约口径**：`3d/spec/port-manifest.json#S-DEV` 从 `excluded` 改为 `partial`：
  DEV 横栏 / 全知 / 无敌 / 玩家探针已迁，2.5D 的 `SKInvariants` 运行时断言未迁。
  决策见 `3d/DECISIONS.md` ADR-0012；可见变更与实跑读数见 `3d/CHANGELOG.md` 第 17 批。
- **门禁（本次实跑）**：`npm run check` **6 通过 / 0 失败**；Godot **33 项 exit 0**；
  `PROBETEST OK 0 项失败`。未采新平衡读数。

## 2026-11-10 · 移植批（第 1–8 批）+ 桌面快捷方式改指向本工程

- **触发**：用户 2026-11-10「检查三者关系，把 2.5D 里**非美术、非按键操作**的东西
  全部移植到 3D，严格按红线」。三个附件：本工程、`新返航录`（2.5D）、
  桌面 `启航路 3D 版.lnk`。
- **三者关系**（审计结论）：
  - `新返航录` 是 2.5D 真源（只读基线）；本工程是它的**延伸**，不是第二条产品线；
  - 桌面快捷方式**原先指向旧仓 `新返航录\3d\preview`** —— 那是分离前的 3D，
    缺分离后的 6 个修复批（含 P0 输入链修复）。这是「继承有问题」的直接来源。
- **桌面快捷方式**（用户授权「改指向新工程」，旧仓 `3d/` 保留不删）：
  - 旧：`--path "新返航录\3d\preview"`，工作目录 `新返航录`
  - 新：`--path "新返航录 3D 版\3d\preview"`，工作目录 `新返航录 3D 版`
  - 目标程序不变（`<Godot 目录>\godot.exe`）；
    从新路径 `--quit-after 180` 冒烟 exit=0、0 条脚本错误。
- **基线**：`baseline:sync` 两次（上游在我工作期间又改了 `js/data/map.js` 120 → 124 件、
  `tools/blender-ship.py`、`assets/scene/v4/base-lit.png`），清单 452 个文件 / 2026-11-10。
  **上游是活动靶**：动数据前后都要 `baseline:check` 并与上游 diff。
- **数据单一真源**：`build-map-v2.cjs` 的 cover 从方案层 `ship-layout-plan.json` 改回
  **原样取 `map.json`（⇒ `js/data/map.js`）**；3D 此前跑的是 11-06 的旧布局（127 件），
  与 2.5D 的 124 件不一致。墙面装饰 40 件仍取方案层（用户裁定：属允许的美术差异）。
- **可见变更与逐批判定口径**见 `3d/CHANGELOG.md` 第 1–9 批；
  **差异登记与全量验收读数**见 `3d/PORT-DIFF-AUDIT.md` §C / §E。
- **门禁（本次实跑）**：`npm run check` **6 通过 / 0 失败**；
  `3d:floor:check` OK、`baseline:check` OK、`sync-cover-height --check` 一致；
  Godot 23 项无头自测全通过（`--taskflowtest` 与 `--floortest` 的既有坏账已清），
  运行期 0 条 `SCRIPT ERROR`。
- **未采新平衡读数**：`3d-sim1000.md` 仍是第七批之前代码的读数（§五.7 验收层边界）。
- **同日第二次同步（16 个文件）**：上游改了 `SKSanity.STAND`（qual 3→0 / ammo 7→5 / med 5→3）、
  领申请单改成 `grantQual` 交互即领、管道口换写实精灵、掩体 124→123。
  3D 已跟（清单 454 个文件），细节见 `3d/CHANGELOG.md` 第 11 批。

## 2026-11-09 · 清理：`docs/` 移出基线 + SDXL 舱室图与旧批次读数

- **范围**（用户裁定「本次同步先到此为止」）：只做清理，不改执行层判定、不采新读数、不拉上游。
- **图片**：删 `3d/assets/refs/*.png` 10 张（4.6 MB，本地 SDXL 舱室参考图）与
  `3d/assets/renders/covers-*.png` 10 张（17 MB，由前者派生的掩体检查板）。
  两者都不入 git、运行时不引用；`<room>.json` 的模型 / seed / prompt 保留，可按 `gen-cover-refs.py` 重生。
- **文档**：删 `docs/` 下 25 个 2.5D 时代文档（调研 / 交接 / 审查 / 审计 / 施工单，323 KB），
  原仓 `新返航录\docs\` 完整保留；`docs/` 自此移出只读基线。
- **旧读数**：删 `3d/preview/reports/3d-simbatch-{15,20,30,40,100,200}.md`（6 个）；
  `3d/CHANGELOG.md` 与 `3d/MIGRATION.md` 内的引用改为内联读数并标注「报告已清理」。
  保留 `3d-sim1000.md`（当前基线）与 `simdiff-20261108.md`（契约对照夹具）。
- **工具**：`tools/sync-baseline.cjs` 把 `docs` 移出基线目录，新增 `--rebuild`（只缩范围：
  不连上游、不复制文件，对保留文件逐个校验哈希，任一漂移即拒绝）。清单 555 → **451**，
  保留项哈希全部一致。
- **未同步**：核对时上游已有 21 项内容差异 + 3 项新增（含 `js/data/map.js`、`js/t2/minigame.js`），
  按「同步先到此为止」未拉取；需要时再走 `baseline:sync` + `export:all` + `check`。
- 详见 `BASELINE.md` §6、`SPLIT.md` §3 / §4。

## 2026-11-09 · 第七批：回归 2.5D 真源，先拨乱反正

- **核实优先**：逐条读码核对四域（AI 推理 / 出手 / 发言 / 会议），推翻前几批留下的
  失实契约；完整清单落 `3d/PORT-DIFF-AUDIT.md`（含真源行号与核实附录）。
- **核心发现**：这些模块函数级大多已同源（`SKT2AI` 38 synced、`SKT2Decision` 11 synced/2 adapter、
  `rules.json#tables.SKSanity` 42 张表），真问题是「接线断开 + 为读数加的额外限制 + 契约失实」。
  尤其「进攻链未齐所以不启用每夜 1 把刀」的前提被证伪（RUSH / 管道突袭 / 目标承诺 /
  异形开枪 / 构陷编排全已接入）。
- **执行层按真源恢复 5 处**：每夜刀额度 gate、人类 AI 开枪死代码接线、`heard` 整局滑动窗口、
  `vote_change` 只在真改票时记、观察窗口 26 夜→15 夜（17250 tick）。每项写明 `js/` 行号。
- **修 `--b6test` 夹具**（原断言依赖上述 bug 造出的假事件），未回退任何判定。
- **文档拨正**：`port-manifest.json` 8 条 notes、`MIGRATION §9.3` 标注历史诊断。
- **验收（回归防护）**：`npm run check` 6/0、`BASELINE OK 555`、红线 12 条逐字一致、
  16 项有断言自测通过；4 项既有坏自测如实列出（原仓同样失败，非本批回归）。
- **边界**：未采新平衡读数、未以读数论证改动、未写达标线、未自行立项；原仓零改动。
- 详见 `3d/CHANGELOG.md` 第七批。

## 2026-11-09 · 第六批：AI 视野正向移植 + 验收层边界登记

- **feat(port)**：`ai_can_see` 按 2.5D `js/game.js:1784 observerVisionAt` 重写
  （同亮区整片 / 亮舱↔相连走廊 LOS / 近身圆 / 7 格 60° 手电锥 / `agentAimAng` 朝向），
  并补 `litZoneAt`(L10644)、`corrJoinsRoom`(`js/t2/space.js:71`)、`G.corrLit`(L686)。
  12 个调用点改传观察者 agent；`grid_nav.gd` 只公开只读查询，几何不复制到规则层。
  玩家朝向由 view 层写 `aimAng`（intent），sim 不读鼠标。
- **docs(arch)**：`AGENTS.md` §五 新增第 7 条「验收层不反向驱动执行层」——T3 读数只作事后记录，
  T2 改动依据只能是 `js/` 真源或「真人会不会这样」；门禁/自测只回答「有没有写坏」；
  跨批次反馈须显式登记、agent 不自行立项。§一 12 条红线仍逐字未动。
- **docs(correct)**：更正第五批把 20 局读数写成改动因果依据的措辞（原仓 `ARCHITECTURE.md` §8
  批内回写禁止），改为「唯一依据是真源行号，读数只作事后记录」；两处 CHANGELOG 均已改。
- **边界**：本批未采新的平衡读数，未以读数 / 门禁结果论证任何改动，未列下一批立项。
- **回归防护（T3 事后登记）**：`npm run check` 6/0、13 项 Godot 自测 exit 0、
  `BASELINE OK 555`。原仓零改动。

## 2026-11-09 · 第五批：行为层根因 ② 医疗无人机救起链完整移植

- **fix(balance)**：诊断出 5 处与 2.5D 不一致（电量不按夜复位、无 7 秒治疗读条、
  全船找目标而非只救医疗间、飞行/触摸半径硬编码、无救起眩晕与事件字段），
  并补上 3 处连带缺口（人类 AI 拖濒死者进医疗间、`start_drag` 允许拖濒死者、
  AI 抵达医疗间后主动放下）。
- **feat(truth)**：`export-space.cjs` 新增 6 个 `MEDBOT_*` / `botHp` 具名常量导出并重导
  `space.json`；所有数值仍只读 `data/*.json`，未在 GDScript 自造。
- **test**：修 `--bottest` / `--b4test` / `--b6test` 三个既有坏账（`MEET_PRE` 接入后未更新，
  原仓逐字同样失败）；`npm run check` 6/0，12 项 Godot 自测 exit 0。
- **过程留痕**：第一次只做「每夜复位 + 7 秒读条」却保留全船目标，20 局救起 30 → 3、
  胜率 20% → 15%；补齐项全部以 `js/game.js` 真源行号为依据，读数仅为事后记录。
  **第六批更正**：本条原文把读数写成改动的因果依据，违反原仓 `ARCHITECTURE.md` §8 批内回写禁止，已改正。
- **最终读数（20 局）**：人类胜率 **20.0% → 35.0%**、平均夜 **5.45 → 4.55**（2.5D 4.72）、
  存活人类 1.30 → 1.50。但**救起 30 → 1**：改善来自每夜状态复位，医疗救援链代码补齐后
  实测仍几乎不触发，根因未定位，**不标为已解决**，下一批先加埋点量化触发率。
- 原仓零改动。

## 2026-11-09 · 第四批：参照 2.5D 补齐玩家动作全集与输入链

- **feat(port)**：以 `js/game.js#collectInteractions` 为准，补齐 3D 缺失的 5 类动作入口
  （施救 / 查看尸检伤情记录 / 全船监控 / 异形破坏 / 机器人状态），全部复用已有 `sim` 判定
  与 `space.json` 数值，未自造状态 / 计数器 / 阈值。`sim_state.gd` 新增 `player_revive()`
  / `player_sabotage()`，把玩家记账收口到与 AI 同一条完成链。
- **fix(input)**：新增 `main.gd::_want_mouse_visible()` + `_refresh_mouse_mode()` 统一鼠标口径，
  修复「交互轮盘打开时鼠标仍 CAPTURED、按钮点不动」；`_input()` 补 2.5D 同款面板按键守卫。
- **fix(gate)**：重导 `rules.json` 消除 `sources` SHA 漂移；`port-manifest.json` 的 `X-BIND`
  补认领上游新增的 111 行 `_t` 调试接口；`MIGRATION.md` §10.2 的旧对账数字改为 63/7/0。
- **test**：新增 `--actiontest` 真实输入链自测（不用 `skip_discussion()` 作弊）；修
  `--simtest` / `--meetingtest` / `--speechtest` 三个既有坏自测（`MEET_PRE` 接入后没更新），
  新增 `_finish_meeting()` 夹具把会议正常走完。原仓同批逐字同样失败，已确认非本批回归。
- **读数**：`npm run check` **6 通过 / 0 失败**（分离时 2 项既有失败已清）；
  `SIMTEST 26/0`、`ACTION OK`、`--interacttest` / `--mgtest` / `--tasktest` /
  `--devicetest` / `--navtest` / `--meetingtest` / `--speechtest` 全部 exit 0。
- 原仓零改动；3D 侧逐批明细见 `3d/CHANGELOG.md` 第四批。

## 2026-11-09 · 工程分离（3D `V1P-0.1` / `0.1.0` · 移植基线 `返航录V3.6` / `3.6.0`）

- **feat(split)**：从 `新返航录\` **复制分离**出独立工程
  `新返航录 3D 版\`；原仓零删除、零改写，`3d/` 暂留作对照与回退兜底。
- **feat(split)**：原 `3d/` 整体保留层级，使全部 `3d/tools/export-*.cjs` / `check-*.cjs`、
  Python 资产脚本、`3d/spec/*.json` 清单、GDScript 注释与历史文档里的
  「仓库根 → `3d/`」路径**原样可用**，未改一处路径、未改一行 GDScript。
- **feat(baseline)**：随仓带入 2.5D 只读基线（`js/`、`assets/`、`audio/`、`docs/`、`tools/` 片段）；
  另随迁 `index.html` 作为 `3d/spec/port-manifest.json` 登记的 `X-ENTRY` 只读对账对象（缺它 `3d:port:check` 会多报 1 条 ERR）；
  新增 `tools/sync-baseline.cjs`（刷新 + 防篡改校验）与 `tools/check-all.cjs`（门禁汇总），
  生成 `BASELINE.sha256.json`（555 个文件）。
- **docs(split)**：新增根 `AGENTS.md`（**§一 逐字沿用原仓 12 条红线**，§三 为本工程适用性映射）、
  `README.md`、`SPLIT.md`、`BASELINE.md`、本文件；独立 `package.json` / `.gitignore` / git 仓库。
- **docs(split)**：记录分离时刻的现场事实 ——
  ① 玩家除移动外无法进行任何操作（**P0，未修**，排查入口见 `AGENTS.md` §6.1）；
  ② 门禁实跑 **4 通过 / 2 失败**，与原仓逐项一致，失败为上游未提交改动遗留
  （`3d:port:check` 1 错 1 警；`3d:parity:check` FAIL），未修、未掩盖。
- **本批未改任何游戏逻辑、未重导任何数据**，3D 行为与分离前完全一致；
  分离是否成功以「门禁读数与原仓逐项一致」验证，详见 `SPLIT.md` §5.1。

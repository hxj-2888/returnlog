# 3D 子项目变更记录

## 2026-11-05 · 任务交互 A/B 演示（分支 `启航路3D版`）

### 新增

- `preview/scenes/demo.tscn` + `preview/scripts/demo.gd`：实机演示切片。
  走到引擎舱配电盘 → 镜头推近 → 接线 4 对，**同一段流程跑两种交互**：
  - A：面板/端口/连线都是 3D 物体，准星射线点选；
  - B：镜头推近 + Control 层，底图仍是任务面板贴图。
- `3d/tools/sync-assets.cjs`：把 v4 贴图、crew-01、两张任务面板复制进 Godot 工程
  （仓库按 `.gitignore` 不重复存二进制）。
- `preview/assets/textures/panel-task.png`：来自 `assets/minigame/panel-fix.png`（本地同步，不入库）。
- 演示视频 `preview/screenshots/启航路3D-任务交互对比.mp4`（1600×900 · 30fps · 38.2s）
  与三张定格图。

### 改动

- `preview/project.godot`：视口 1280×720 → **1600×900**（录制分辨率，≥720P）。
- `3d/README.md`：补 §2.1 演示入口与同步步骤。

### 实测

- 录制：Movie Maker 模式，1145 帧 / 38.2s，CPU 0.75ms/帧、GPU 0.36ms/帧，转码 12.1 MB。
- 无头冒烟：`--quit-after` 跑通，无脚本报错（退出时有 ObjectDB 泄漏警告，仅演示协程未收尾）。
- 结论：**B 为主、A 作靠近时的表现层**（理由见 `3d/任务交互对比_20261105.md` §3）。

### 已知限制

- 只有接线一种任务；其余 9 种玩法没进 3D。
- 没有手部/工具模型、音效、结算界面。
- 仍未接模拟（AI / 会议 / 证据链）。


## 2026-11-03 · 垂直切片

### 新增

- `3d/preview`：Godot 4.6 工程，GL Compatibility。
- `3d/tools/export-map.cjs`：`js/data/map.js` → `3d/preview/data/map.json`。
- 房间 / 走廊 / 墙体 / 掩体的 3D 升维，盒体碰撞。
- `CharacterBody3D` 玩家：WASD、鼠标视角、Shift 加速、手电。
- 2D 角色 `Sprite3D` billboard（`crew-01.png` 第一帧）。
- HUD、自动截图、无头移动/碰撞自测。

### 实测

- 首次导入：17 个资源，零脚本错误。
- WASD：1 秒位移 **4.198524 米**（speed 4.2，最终机位）；首轮机位为 4.199974 米。
- 走廊撞墙：**1.139070 米**后停住。
- 截图：`preview.png`（中央会议室）、`preview-corridor.png`（走廊）；两机位约 **165 FPS**（1280×720）。
- 会议室圆桌改为 `CylinderMesh`，天花板加轻微自发光，避免“黑色大盒子”挡住视线。

### 已知限制

- 门是墙体缺口，没有动画门。
- 家具是盒体代理。
- 角色是单帧 billboard，没有行走动画。
- 没有 AI / 导航网格 / 任务 / 会议 / 战斗。

/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 小游戏
 * truth     : js/data/plates.js#SKPlates
 * verify    : npm run plate:check / tests/plate-overlay.cjs / 全量门禁
 * flag      : F
 * note      : 图内要素板唯一真源；运行时与原型编译、叠加核准共用
 * ============================================================== */
/* 图内要素板 · 唯一真源
   -------------------------------------------------------------
   用户 2026-11-05 诉求：「不要在图外面再画四根新线，要直接操控生成图里的电线」。
   2026-11-19 扩到全部 26 个任务：一张贴图 + 若干热点 + 一个动词
   （tap / tapSeq / hold / holdBand / drag / aim），不再有记忆型玩法。

   单一真源约定：
     · 本文件挂 window.SKPlates，index.html 用经典 <script> 加载（file:// 可直接跑）；
     · tests/plate/build.cjs 用 vm 读本文件，编译快照与原型页；
     · tests/plate/validate.cjs 按 plate.schema.json 校验本文件；
     · tools/plate-overlay.cjs 把热点叠在图上出对照图（坐标核准用）。
     · 不要在别处复制板定义。换一张板 = 改这里 + 重跑 plate:check。

   坐标一律是图片原始像素（0~size），crop 只决定显示时放大哪一块，不改坐标。
   热点 box ≥28×28 像素（W3C 最小目标尺寸）；命中区允许比视觉大。
   `hole` 可选：拖动类任务的洞开在**缺口**上（零件原位不动），不放时洞=热点。
   `to` / `toR`：拖动目标中心与容差半径（图片像素）。
   `band`：长按到位的亮带，[下沿, 上沿] 按热点高度的百分比；`lanes`：节奏点按的轨道。 */
(function (global) {
  'use strict';

  var plates = {
    /* ---------- 电路板：仍是「直接接图里的线」 ---------- */
    'panel-fix': {
      id: 'panel-fix',
      label: '电路维修 · 断线重接',
      image: 'assets/minigame/panel-fix.png',
      size: [1024, 1024],
      crop: [357, 504, 379, 379],
      cut: { w: 21, h: 40 },
      ember: { r: 6.1, hit: 24 },
      wires: [
        {
          id: 'w-blue', color: '#4FA3D8', width: 16,
          path: 'M617,633 L603,640 L588,648 L576,663 L568,679 L561,696 L557,711',
          cut: { x: 575, y: 665, angle: 125 }
        },
        {
          id: 'w-red', color: '#D8483C', width: 16,
          path: 'M648,631 L639,651 L629,661 L621,669 L611,677 L600,688 L592,704 L589,720',
          cut: { x: 621, y: 669, angle: 148 }
        },
        {
          id: 'w-amber', color: '#D9A227', width: 9,
          path: 'M460,785 L477,784 L491,784 L507,783 L527,781',
          cut: { x: 491, y: 784, angle: -2 }
        },
        /* 2026-11-20 用户裁定：电路维修允许 5 处缺口，不再锁死 3 处。
           这两根是图中原本就有、但旧数据没用到的独立电线：
           w-rust 是左上方那条暗红竖线，w-ochre 是左下那条赭黄竖线。 */
        {
          id: 'w-rust', color: '#B85C3A', width: 12,
          path: 'M492,580 L495,600 L495,616 L493,635 L492,648',
          cut: { x: 495, y: 616, angle: 92 }
        },
        {
          id: 'w-ochre', color: '#B07A3A', width: 11,
          path: 'M427,704 L425,717 L424,728 L420,741',
          cut: { x: 424, y: 725, angle: 92 }
        }
      ],
      /* 拖动 / 顺序点按共用这三个断口：位置就是图里真实的三个缺口 */
      spots: [
        { id: 'slot-blue', shape: 'point', x: 575, y: 665, w: 61, h: 61, order: 1, role: 'slot' },
        { id: 'slot-red', shape: 'point', x: 621, y: 669, w: 61, h: 61, order: 2, role: 'slot' },
        { id: 'slot-amber', shape: 'point', x: 491, y: 784, w: 61, h: 61, order: 3, role: 'slot' },
        /* 零件车的三个零件：拖到上面三个缺口；洞开在缺口上，零件原位不动 */
        { id: 'part-1', shape: 'rect', x: 395, y: 560, w: 59, h: 59, order: 4, role: 'part', to: [575, 665], toR: 48, hole: { x: 545, y: 636, w: 59, h: 59 } },
        { id: 'part-2', shape: 'rect', x: 400, y: 795, w: 59, h: 59, order: 5, role: 'part', to: [491, 784], toR: 48, hole: { x: 461, y: 755, w: 59, h: 59 } },
        { id: 'part-3', shape: 'rect', x: 648, y: 573, w: 59, h: 59, order: 6, role: 'part', to: [621, 669], toR: 48, hole: { x: 592, y: 640, w: 59, h: 59 } }
      ]
    },

    /* ---------- 弹药箱：6 颗子弹 ---------- */
    'supply-ammo': {
      id: 'supply-ammo',
      label: '弹药清点 · 逐颗点按',
      image: 'assets/scene/v4/facility/supply-ammo.png',
      size: [512, 512],
      crop: [66, 50, 380, 380],
      skin: 'dirty',
      spots: [
        { id: 'ammo-1', shape: 'rect', x: 75, y: 162, w: 46, h: 156, role: 'bullet', order: 1, fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'ammo-2', shape: 'rect', x: 138, y: 162, w: 46, h: 156, role: 'bullet', order: 2, fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'ammo-3', shape: 'rect', x: 201, y: 162, w: 46, h: 156, role: 'bullet', order: 3, fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'ammo-4', shape: 'rect', x: 264, y: 162, w: 46, h: 156, role: 'bullet', order: 4, fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'ammo-5', shape: 'rect', x: 327, y: 162, w: 46, h: 156, role: 'bullet', order: 5, fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'ammo-6', shape: 'rect', x: 390, y: 162, w: 46, h: 156, role: 'bullet', order: 6, fx: { k: 'press', s: 0.94, lit: 1.20 } }
      ],
      /* 靶道校准：准星沿子弹这一排来回扫，亮带压在第 4 颗上 */
      lanes: [{ x: 70, y: 155, w: 372, h: 190, band: [0.55, 0.67], period: 1.55 }]
    },

    /* ---------- 电闸柜：3 根加热管 + 两个拨钮 + 一个旋钮 ---------- */
    breaker: {
      id: 'breaker',
      label: '电闸柜 · 加热管与拨钮',
      image: 'assets/scene/v4/facility/breaker.png',
      size: [1024, 1024],
      crop: [48, 24, 928, 928],
      spots: [
        { id: 'tube-1', shape: 'rect', x: 648, y: 296, w: 168, h: 84, order: 1, role: 'tube', band: [56, 76], fx: { k: 'lit', lit: 1.22 } },
        { id: 'tube-2', shape: 'rect', x: 648, y: 384, w: 168, h: 84, order: 2, role: 'tube', band: [56, 76], fx: { k: 'lit', lit: 1.22 } },
        { id: 'tube-3', shape: 'rect', x: 648, y: 472, w: 168, h: 84, order: 3, role: 'tube', band: [48, 68], fx: { k: 'lit', lit: 1.22 } },
        { id: 'sw-1', shape: 'rect', x: 332, y: 428, w: 80, h: 84, order: 4, role: 'switch', fx: { k: 'press', s: 0.92, lit: 1.18 } },
        { id: 'sw-2', shape: 'rect', x: 324, y: 576, w: 80, h: 84, order: 5, role: 'switch', fx: { k: 'press', s: 0.92, lit: 1.18 } },
        { id: 'knob', shape: 'circle', x: 900, y: 464, r: 38, order: 6, role: 'knob', fx: { k: 'turn', clip: 'circle', deg: -90 } }
      ]
    },

    /* ---------- 舱门板：4 条竖向灯带 + 4 层横向板面 ---------- */
    'door-panel': {
      id: 'door-panel',
      label: '舱门板 · 灯带与封条',
      image: 'assets/scene/v4/tex/door-panel.png',
      size: [1536, 1536],
      crop: [0, 0, 1536, 1536],
      skin: 'off',
      spots: [
        { id: 'strip-lt', shape: 'rect', x: 0, y: 148, w: 126, h: 232, order: 1, role: 'strip', band: [58, 78], fx: { k: 'press', s: 0.95, lit: 1.22 } },
        { id: 'strip-rt', shape: 'rect', x: 1000, y: 144, w: 126, h: 232, order: 2, role: 'strip', band: [58, 78], fx: { k: 'press', s: 0.95, lit: 1.22 } },
        { id: 'strip-lb', shape: 'rect', x: 0, y: 674, w: 126, h: 136, order: 3, role: 'strip', band: [54, 74], fx: { k: 'press', s: 0.95, lit: 1.22 } },
        { id: 'strip-rb', shape: 'rect', x: 1000, y: 674, w: 126, h: 136, order: 4, role: 'strip', band: [54, 74], fx: { k: 'press', s: 0.95, lit: 1.22 } },
        { id: 'deck-1', shape: 'rect', x: 150, y: 150, w: 840, h: 152, order: 5, role: 'shelf', band: [58, 72], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-2', shape: 'rect', x: 150, y: 330, w: 840, h: 160, order: 6, role: 'shelf', band: [58, 72], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-3', shape: 'rect', x: 150, y: 520, w: 840, h: 160, order: 7, role: 'shelf', band: [58, 72], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-4', shape: 'rect', x: 150, y: 710, w: 840, h: 160, order: 8, role: 'shelf', band: [58, 72], fx: { k: 'press', s: 0.97, lit: 1.15 } }
      ]
    },

    /* ---------- 监控台：双屏 + 键盘 ---------- */
    monitor: {
      id: 'monitor',
      label: '监控台 · 屏幕与键盘',
      image: 'assets/scene/v4/facility/monitor.png',
      size: [1024, 1024],
      crop: [80, 16, 864, 600],
      spots: [
        { id: 'scr1-t', shape: 'rect', x: 296, y: 80, w: 112, h: 72, order: 1, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr1-b', shape: 'rect', x: 296, y: 160, w: 112, h: 68, order: 2, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr2-t', shape: 'rect', x: 424, y: 80, w: 148, h: 72, order: 3, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr2-b', shape: 'rect', x: 424, y: 160, w: 148, h: 68, order: 4, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'key-1', shape: 'rect', x: 192, y: 256, w: 56, h: 60, order: 5, role: 'key', fx: { k: 'press', s: 0.90, lit: 1.30, glow: true } },
        { id: 'key-2', shape: 'rect', x: 258, y: 256, w: 56, h: 60, order: 6, role: 'key', fx: { k: 'press', s: 0.90, lit: 1.30, glow: true } },
        { id: 'key-3', shape: 'rect', x: 324, y: 256, w: 56, h: 60, order: 7, role: 'key', fx: { k: 'press', s: 0.90, lit: 1.30, glow: true } },
        { id: 'key-4', shape: 'rect', x: 390, y: 256, w: 56, h: 60, order: 8, role: 'key', fx: { k: 'press', s: 0.90, lit: 1.30, glow: true } },
        { id: 'key-5', shape: 'rect', x: 456, y: 256, w: 56, h: 60, order: 9, role: 'key', fx: { k: 'press', s: 0.90, lit: 1.30, glow: true } },
        { id: 'tape-1', shape: 'rect', x: 600, y: 252, w: 68, h: 60, order: 10, role: 'tape', to: [344, 116], toR: 60, hole: { x: 312, y: 84, w: 64, h: 64 } },
        { id: 'tape-2', shape: 'rect', x: 680, y: 264, w: 68, h: 60, order: 11, role: 'tape', to: [480, 116], toR: 60, hole: { x: 448, y: 84, w: 64, h: 64 } },
        { id: 'tape-3', shape: 'rect', x: 760, y: 252, w: 68, h: 60, order: 12, role: 'tape', to: [480, 200], toR: 60, hole: { x: 448, y: 168, w: 64, h: 64 } },
        { id: 'panel-1', shape: 'rect', x: 164, y: 244, w: 124, h: 88, order: 13, role: 'panel' },
        { id: 'panel-2', shape: 'rect', x: 300, y: 244, w: 124, h: 88, order: 14, role: 'panel' },
        { id: 'panel-3', shape: 'rect', x: 436, y: 244, w: 124, h: 88, order: 15, role: 'panel' },
        { id: 'panel-4', shape: 'rect', x: 572, y: 244, w: 124, h: 88, order: 16, role: 'panel' }
      ]
    },

    /* ---------- 医疗箱：两条锁扣 + 中央箱盖 ---------- */
    'supply-med': {
      id: 'supply-med',
      label: '医疗箱 · 锁扣与补液',
      image: 'assets/scene/v4/facility/supply-med.png',
      size: [512, 512],
      crop: [20, 16, 470, 470],
      skin: 'dirty',
      spots: [
        { id: 'latch-top', shape: 'rect', x: 56, y: 50, w: 400, h: 44, order: 1, role: 'latch', fx: { k: 'press', s: 0.94, lit: 1.18 } },
        { id: 'latch-bot', shape: 'rect', x: 56, y: 338, w: 400, h: 46, order: 2, role: 'latch', fx: { k: 'press', s: 0.94, lit: 1.18 } },
        { id: 'lid', shape: 'rect', x: 190, y: 148, w: 128, h: 146, order: 3, role: 'lid', band: [42, 58], fx: { k: 'press', s: 0.96, lit: 1.16 } },
        { id: 'stain-1', shape: 'rect', x: 78, y: 104, w: 72, h: 62, order: 4, role: 'stain' },
        { id: 'stain-2', shape: 'rect', x: 252, y: 96, w: 72, h: 62, order: 5, role: 'stain' },
        { id: 'stain-3', shape: 'rect', x: 352, y: 196, w: 72, h: 62, order: 6, role: 'stain' },
        { id: 'stain-4', shape: 'rect', x: 104, y: 238, w: 72, h: 62, order: 7, role: 'stain' },
        { id: 'stain-5', shape: 'rect', x: 276, y: 252, w: 72, h: 62, order: 8, role: 'stain' }
      ]
    },

    /* ---------- 医疗无人机：三条机械臂 ---------- */
    medbot: {
      id: 'medbot',
      label: '医疗无人机 · 探针校准',
      image: 'assets/scene/v4/facility/medbot.png',
      size: [1024, 1024],
      crop: [32, 28, 956, 880],
      spots: [
        { id: 'probe-1', shape: 'rect', x: 112, y: 768, w: 96, h: 96, order: 1, role: 'probe', to: [264, 336], toR: 68, hole: { x: 224, y: 296, w: 80, h: 80 } },
        { id: 'probe-2', shape: 'rect', x: 464, y: 796, w: 96, h: 96, order: 2, role: 'probe', to: [500, 428], toR: 68, hole: { x: 460, y: 388, w: 80, h: 80 } },
        { id: 'probe-3', shape: 'rect', x: 816, y: 768, w: 96, h: 96, order: 3, role: 'probe', to: [736, 336], toR: 68, hole: { x: 696, y: 296, w: 80, h: 80 } }
      ]
    },

    /* ---------- 扳手：三个受力点 ---------- */
    'tool-wrench': {
      id: 'tool-wrench',
      label: '扳手 · 三个螺栓',
      image: 'assets/scene/v4/facility/tool-wrench.png',
      size: [1024, 1024],
      crop: [16, 320, 992, 400],
      spots: [
        { id: 'bolt-1', shape: 'rect', x: 576, y: 428, w: 96, h: 96, order: 1, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90 } },
        { id: 'bolt-2', shape: 'rect', x: 384, y: 472, w: 96, h: 96, order: 2, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90 } },
        { id: 'bolt-3', shape: 'rect', x: 156, y: 464, w: 96, h: 96, order: 3, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90 } }
      ]
    },

    /* ---------- 闸刀：三段行程 ---------- */
    'panel-breaker': {
      id: 'panel-breaker',
      label: '闸刀 · 三段行程',
      image: 'assets/minigame/panel-breaker.png',
      size: [1024, 1024],
      crop: [285, 40, 464, 960],
      spots: [
        { id: 'lever-1', shape: 'rect', x: 469, y: 200, w: 91, h: 155, order: 1, role: 'lever', fx: { k: 'slide', dy: 0.22 } },
        { id: 'lever-2', shape: 'rect', x: 469, y: 389, w: 91, h: 155, order: 2, role: 'lever', fx: { k: 'slide', dy: 0.22 } },
        { id: 'lever-3', shape: 'rect', x: 469, y: 579, w: 91, h: 155, order: 3, role: 'lever', fx: { k: 'slide', dy: 0.22 } }
      ]
    },

    /* ---------- 生态通风口：4 片通风叶 ---------- */
    'pipe-port-ecosys': {
      id: 'pipe-port-ecosys',
      label: '生态通风口 · 四片通风叶',
      image: 'assets/scene/v4/facility/pipe-port-ecosys.png',
      size: [512, 512],
      crop: [40, 90, 432, 320],
      spots: [
        { id: 'vent-1', shape: 'rect', x: 94, y: 156, w: 38, h: 180, order: 1, role: 'vent', fx: { k: 'slide', dx: -0.18, dim: 0.80 } },
        { id: 'vent-2', shape: 'rect', x: 156, y: 156, w: 38, h: 180, order: 2, role: 'vent', fx: { k: 'slide', dx: -0.18, dim: 0.80 } },
        { id: 'vent-3', shape: 'rect', x: 218, y: 156, w: 38, h: 180, order: 3, role: 'vent', fx: { k: 'slide', dx: -0.18, dim: 0.80 } },
        { id: 'vent-4', shape: 'rect', x: 280, y: 156, w: 38, h: 180, order: 4, role: 'vent', fx: { k: 'slide', dx: -0.18, dim: 0.80 } }
      ]
    },
    /* ---------- 2026-11-19 新增六张板（Qwen-Image 2.1 本地出图，参照登记见 ASSET_GOVERNANCE §14）---------- */
    'tank-gauge': {
      id: 'tank-gauge',
      label: '生命维持罐 · 表盘与阀轮',
      image: 'assets/scene/v4/facility/tank-gauge.png',
      size: [1024, 1024],
      crop: [133, 147, 747, 720],
      skin: 'dirty',
      spots: [
        { id: 'gauge-1', shape: 'rect', x: 483, y: 463, w: 88, h: 88, order: 1, role: 'gauge', band: [44, 62], fx: { k: 'lit', lit: 1.30 } },
        { id: 'gauge-2', shape: 'rect', x: 483, y: 563, w: 88, h: 88, order: 2, role: 'gauge', band: [44, 62], fx: { k: 'lit', lit: 1.30 } },
        { id: 'gauge-3', shape: 'rect', x: 483, y: 663, w: 88, h: 88, order: 3, role: 'gauge', band: [40, 58], fx: { k: 'lit', lit: 1.30 } },
        { id: 'valve-1', shape: 'rect', x: 647, y: 480, w: 107, h: 107, order: 4, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: -90 } },
        { id: 'valve-2', shape: 'rect', x: 773, y: 373, w: 107, h: 107, order: 5, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: -90 } }
      ]
    },
    galley: {
      id: 'galley',
      label: '餐台 · 托盘与餐具',
      image: 'assets/scene/v4/facility/galley.png',
      size: [1024, 1024],
      crop: [93, 107, 853, 827],
      skin: 'dirty',
      spots: [
        { id: 'tray-1', shape: 'rect', x: 580, y: 207, w: 173, h: 91, order: 1, role: 'dish', fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'tray-2', shape: 'rect', x: 580, y: 300, w: 173, h: 107, order: 2, role: 'dish', fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'sink', shape: 'rect', x: 420, y: 487, w: 200, h: 147, order: 3, role: 'dish', fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'cup-utensil', shape: 'rect', x: 180, y: 460, w: 107, h: 120, order: 4, role: 'dish', fx: { k: 'press', s: 0.94, lit: 1.20 } },
        { id: 'cup-metal', shape: 'rect', x: 287, y: 493, w: 80, h: 107, order: 5, role: 'dish', fx: { k: 'press', s: 0.94, lit: 1.20 } }
      ]
    },
    'rec-table': {
      id: 'rec-table',
      label: '娱乐桌 · 发光键位',
      image: 'assets/scene/v4/facility/rec-table.png',
      size: [1024, 1024],
      crop: [220, 210, 580, 500],
      spots: [
        { id: 'key-1', shape: 'rect', x: 425, y: 385, w: 62, h: 60, order: 1, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-2', shape: 'rect', x: 472, y: 358, w: 62, h: 60, order: 2, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-3', shape: 'rect', x: 518, y: 332, w: 62, h: 60, order: 3, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-4', shape: 'rect', x: 564, y: 306, w: 62, h: 60, order: 4, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-5', shape: 'rect', x: 468, y: 414, w: 62, h: 60, order: 5, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-6', shape: 'rect', x: 514, y: 388, w: 62, h: 60, order: 6, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-7', shape: 'rect', x: 560, y: 362, w: 62, h: 60, order: 7, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } },
        { id: 'key-8', shape: 'rect', x: 606, y: 336, w: 62, h: 60, order: 8, role: 'key', fx: { k: 'press', s: 0.92, lit: 1.30, glow: true } }
      ]
    },
    /* ---------- 点唱机：四个音键（2026-11-19 Qwen-Image 2.1 本地出图，登记见 ASSET_GOVERNANCE §14）---------- */
    jukebox: {
      id: 'jukebox',
      label: '点唱机 · 四个音键',
      image: 'assets/scene/v4/facility/jukebox.png',
      size: [1024, 1024],
      crop: [60, 220, 920, 600],
      spots: [
        { id: 'key-1', shape: 'rect', x: 168, y: 428, w: 152, h: 152, order: 1, role: 'key', fx: { k: 'press', clip: 'circle', dy: 0.02, s: 0.95, lit: 1.18, glow: true } },
        { id: 'key-2', shape: 'rect', x: 324, y: 428, w: 152, h: 152, order: 2, role: 'key', fx: { k: 'press', clip: 'circle', dy: 0.02, s: 0.95, lit: 1.18, glow: true } },
        { id: 'key-3', shape: 'rect', x: 490, y: 424, w: 152, h: 152, order: 3, role: 'key', fx: { k: 'press', clip: 'circle', dy: 0.02, s: 0.95, lit: 1.18, glow: true } },
        { id: 'key-4', shape: 'rect', x: 658, y: 428, w: 152, h: 152, order: 4, role: 'key', fx: { k: 'press', clip: 'circle', dy: 0.02, s: 0.95, lit: 1.18, glow: true } }
      ]
    },
    /* ---------- 变压器：三个芯仓螺栓（2026-11-19 Qwen-Image 2.1 本地出图）---------- */
    transformer: {
      id: 'transformer',
      label: '变压器 · 三枚芯螺栓',
      image: 'assets/scene/v4/facility/transformer.png',
      size: [1024, 1024],
      crop: [110, 140, 800, 740],
      spots: [
        { id: 'bolt-1', shape: 'rect', x: 360, y: 250, w: 130, h: 110, order: 1, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90, dim: 0.35 } },
        { id: 'bolt-2', shape: 'rect', x: 440, y: 300, w: 130, h: 110, order: 2, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90, dim: 0.35 } },
        { id: 'bolt-3', shape: 'rect', x: 520, y: 350, w: 130, h: 110, order: 3, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: -90, dim: 0.35 } }
      ]
    },
    surgery: {
      id: 'surgery',
      label: '手术台 · 探针校准',
      image: 'assets/scene/v4/facility/surgery.png',
      size: [1024, 1024],
      crop: [130, 70, 760, 860],
      spots: [
        { id: 'probe-1', shape: 'rect', x: 505, y: 480, w: 76, h: 76, order: 1, role: 'probe', to: [470, 405], toR: 48, hole: { x: 444, y: 379, w: 52, h: 52 } },
        { id: 'probe-2', shape: 'rect', x: 535, y: 500, w: 76, h: 76, order: 2, role: 'probe', to: [515, 435], toR: 48, hole: { x: 489, y: 409, w: 52, h: 52 } },
        { id: 'probe-3', shape: 'rect', x: 570, y: 520, w: 76, h: 76, order: 3, role: 'probe', to: [560, 460], toR: 48, hole: { x: 534, y: 434, w: 52, h: 52 } }
      ]
    },
    'target-lane': {
      id: 'target-lane',
      label: '靶道 · 滑轨与亮带',
      image: 'assets/scene/v4/facility/target-lane.png',
      size: [1024, 1024],
      crop: [27, 293, 987, 453],
      spots: [
        { id: 'rail', shape: 'rect', x: 493, y: 467, w: 80, h: 80, order: 1, role: 'rail' }
      ],
      lanes: [{ x: 40, y: 333, w: 960, h: 387, band: [0.46, 0.57], period: 1.55 }]
    },
    shelf: {
      id: 'shelf',
      label: '货架 · 四层校准',
      image: 'assets/scene/v4/facility/shelf.png',
      size: [1024, 1024],
      crop: [190, 80, 640, 860],
      skin: 'dirty',
      spots: [
        { id: 'deck-1', shape: 'rect', x: 300, y: 265, w: 420, h: 110, order: 1, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-2', shape: 'rect', x: 300, y: 400, w: 420, h: 110, order: 2, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-3', shape: 'rect', x: 300, y: 535, w: 420, h: 110, order: 3, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-4', shape: 'rect', x: 300, y: 670, w: 420, h: 110, order: 4, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } }
      ]
    }
  };

  /* 任务名 → 板。26 个任务一一对应，不留「图外控件」。
     3D 端要复用同一套「哪块板配哪个任务」时读这张表，不要再抄一份。 */
  var byLabel = {
    '电路维修': 'panel-fix',
    '保险盘接线': 'panel-fix',
    '零件车': 'panel-fix',
    /* 变压器换芯用专用变压器板（tapSeq 顺序拆三枚芯螺栓）——
       旧映射先落在断线板上（看起来在连电线），后改扳手螺栓板（视觉不贴），现在有专门板。 */
    '变压器换芯': 'transformer',
    '弹药清点': 'supply-ammo',
    '库存盘点': 'shelf',
    '靶道校准': 'target-lane',
    '配餐台盘点': 'galley',
    '引擎组同步': 'breaker',
    '温控面板': 'breaker',
    '氧气循环': 'pipe-port-ecosys',
    '培养罐补液': 'tank-gauge',
    '药柜': 'supply-med',
    '餐台清洁': 'galley',
    '手术台校准': 'surgery',
    '工具台': 'tool-wrench',
    '工作台': 'tool-wrench',
    '消毒循环': 'panel-breaker',
    '货箱封条': 'door-panel',
    '出库扫描': 'door-panel',
    '货架校准': 'shelf',
    '监控墙重连': 'monitor',
    '操作台': 'monitor',
    '录像归档': 'monitor',
    '娱乐桌': 'rec-table',
    '点唱机': 'jukebox'
  };

  var api = {
    schema: 1,
    plates: plates,
    byLabel: byLabel,
    forLabel: function (label) {
      var id = label && byLabel[label];
      return id ? (plates[id] || null) : null;
    },
    /* fix / revive 这类没有具体任务点的动作，也用同一块板 */
    defaultPlate: function () { return plates['panel-fix']; },
    /* 2026-11-20 裁定：medbot 板与 surgery 板同构（3 探针拖回接口），
       语义上手术台校准应配手术台家具，故不换用；保留为备用同构板，非孤儿待办。
       资产文件按红线二.5 不删（未经用户逐项确认），登记于此避免再次被当遗留。 */
    spare: ['medbot'],
    get: function (id) { return plates[id] || null; }
  };

  global.SKPlates = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis);

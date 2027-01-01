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
    'thermal-coils': {
      id: 'thermal-coils',
      label: '温控面板 · 恒温转盘',
      image: 'assets/minigame/thermal-coils.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/thermal-coils-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'global' },
      spots: [
        { id: 'thermal-dial', shape: 'circle', x: 542, y: 476, r: 192, order: 1, role: 'dial', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.24 } }
      ]
    },

    'tank-fill': {
      id: 'tank-fill',
      label: '培养罐补液 · 三联注液阀',
      image: 'assets/minigame/tank-fill.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/tank-fill-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'tank-v1', shape: 'circle', x: 388, y: 716, r: 92, order: 1, role: 'valve', animBox: { x: 240, y: 40, w: 380, h: 785 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.25 } },
        { id: 'tank-v2', shape: 'circle', x: 800, y: 716, r: 92, order: 2, role: 'valve', animBox: { x: 645, y: 40, w: 355, h: 785 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.25 } },
        { id: 'tank-v3', shape: 'circle', x: 1212, y: 716, r: 92, order: 3, role: 'valve', animBox: { x: 1025, y: 40, w: 355, h: 785 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.25 } }
      ]
    },

    'airlock-pressure': {
      id: 'airlock-pressure',
      label: '舱压均衡 · 阀门校准',
      image: 'assets/minigame/airlock-pressure.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/airlock-pressure-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'valve-1', shape: 'circle', x: 224, y: 552, r: 108, order: 1, role: 'valve', animBox: { x: 96, y: 215, w: 266, h: 465 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.24 } },
        { id: 'valve-2', shape: 'circle', x: 528, y: 552, r: 108, order: 2, role: 'valve', animBox: { x: 404, y: 215, w: 256, h: 465 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.24 } },
        { id: 'valve-3', shape: 'circle', x: 1072, y: 552, r: 108, order: 3, role: 'valve', animBox: { x: 944, y: 215, w: 256, h: 465 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.24 } },
        { id: 'valve-4', shape: 'circle', x: 1376, y: 552, r: 108, order: 4, role: 'valve', animBox: { x: 1238, y: 215, w: 266, h: 465 }, fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.24 } }
      ]
    },

    'airlock-seal': {
      id: 'airlock-seal',
      label: '外门气密 · 螺栓锁紧',
      image: 'assets/minigame/airlock-seal.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      spots: [
        { id: 'bolt-1', shape: 'circle', x: 332, y: 458, r: 62, order: 1, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.24 } },
        { id: 'bolt-2', shape: 'circle', x: 706, y: 242, r: 62, order: 2, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.24 } },
        { id: 'bolt-3', shape: 'circle', x: 706, y: 672, r: 62, order: 3, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.24 } }
      ]
    },

    /* ---------- 电路板：仍是「直接接图里的线」 ---------- */
    'panel-fix': {
      id: 'panel-fix',
      label: '电路维修 · 断线重接',
      image: 'assets/minigame/panel-fix.webp',
      size: [1024, 1024],
      crop: [210, 504, 674, 379],
      cut: { w: 21, h: 40 },
      ember: { r: 6.1, hit: 24 },
      wires: [
        {
          id: 'w-blue', color: SKPal.n300, width: 16,
          path: 'M617,633 L603,640 L588,648 L576,663 L568,679 L561,696 L557,711',
          cut: { x: 575, y: 665, angle: 125 }
        },
        {
          id: 'w-red', color: SKPal.red, width: 16,
          path: 'M648,631 L639,651 L629,661 L621,669 L611,677 L600,688 L592,704 L589,720',
          cut: { x: 621, y: 669, angle: 148 }
        },
        {
          id: 'w-amber', color: SKPal.sand, width: 9,
          path: 'M460,785 L477,784 L491,784 L507,783 L527,781',
          cut: { x: 491, y: 784, angle: -2 }
        },
        /* 2026-11-20 用户裁定：电路维修允许 5 处缺口，不再锁死 3 处。
           这两根是图中原本就有、但旧数据没用到的独立电线：
           w-rust 是左上方那条暗红竖线，w-ochre 是左下那条赭黄竖线。 */
        {
          id: 'w-rust', color: SKPal.sandDim, width: 12,
          path: 'M492,580 L495,600 L495,616 L493,635 L492,648',
          cut: { x: 495, y: 616, angle: 92 }
        },
        {
          id: 'w-ochre', color: SKPal.sandDim, width: 11,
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
      image: 'assets/scene/v4/facility/supply-ammo.webp',
      size: [512, 512],
      crop: [50, 120, 412, 340],
      skin: 'dirty',
      spots: [
        { id: 'ammo-1', shape: 'rect', x: 88, y: 235, w: 44, h: 150, role: 'bullet', order: 1, fx: { k: 'press', lit: 1.25, glow: true } },
        { id: 'ammo-2', shape: 'rect', x: 147, y: 235, w: 44, h: 150, role: 'bullet', order: 2, fx: { k: 'press', lit: 1.25, glow: true } },
        { id: 'ammo-3', shape: 'rect', x: 206, y: 235, w: 44, h: 150, role: 'bullet', order: 3, fx: { k: 'press', lit: 1.25, glow: true } },
        { id: 'ammo-4', shape: 'rect', x: 265, y: 235, w: 44, h: 150, role: 'bullet', order: 4, fx: { k: 'press', lit: 1.25, glow: true } },
        { id: 'ammo-5', shape: 'rect', x: 324, y: 235, w: 44, h: 150, role: 'bullet', order: 5, fx: { k: 'press', lit: 1.25, glow: true } },
        { id: 'ammo-6', shape: 'rect', x: 383, y: 235, w: 44, h: 150, role: 'bullet', order: 6, fx: { k: 'press', lit: 1.25, glow: true } }
      ],
      /* 靶道校准：准星沿子弹这一排来回扫，亮带压在第 4 颗上 */
      lanes: [{ x: 70, y: 155, w: 372, h: 190, band: [0.55, 0.67], period: 1.55 }]
    },

    /* ---------- 电闸柜：3 根加热管 + 两个拨钮 + 一个旋钮 ---------- */
    breaker: {
      id: 'breaker',
      label: '电闸柜 · 加热管与拨钮',
      image: 'assets/scene/v4/facility/breaker.webp',
      size: [1024, 1024],
      crop: [48, 24, 928, 928],
      spots: [
        { id: 'tube-1', shape: 'rect', x: 648, y: 296, w: 168, h: 84, order: 1, role: 'tube', band: [56, 76], fx: { k: 'lit', lit: 1.22 } },
        { id: 'tube-2', shape: 'rect', x: 648, y: 384, w: 168, h: 84, order: 2, role: 'tube', band: [56, 76], fx: { k: 'lit', lit: 1.22 } },
        { id: 'tube-3', shape: 'rect', x: 648, y: 472, w: 168, h: 84, order: 3, role: 'tube', band: [48, 68], fx: { k: 'lit', lit: 1.22 } },
        { id: 'sw-1', shape: 'rect', x: 332, y: 428, w: 80, h: 84, order: 4, role: 'switch', fx: { k: 'press', s: 0.92, lit: 1.18 } },
        { id: 'sw-2', shape: 'rect', x: 324, y: 576, w: 80, h: 84, order: 5, role: 'switch', fx: { k: 'press', s: 0.92, lit: 1.18 } },
        { id: 'knob', shape: 'circle', x: 900, y: 464, r: 38, order: 6, role: 'knob', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.22 } }
      ]
    },

    /* ---------- 舱门板：4 条竖向灯带 + 4 层横向板面 ---------- */
    'door-panel': {
      id: 'door-panel',
      label: '舱门板 · 灯带与封条',
      image: 'assets/scene/v4/tex/door-panel.webp',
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
      image: 'assets/scene/v4/facility/monitor.webp',
      size: [1024, 1024],
      crop: [80, 16, 864, 600],
      spots: [
        { id: 'scr1-t', shape: 'rect', x: 296, y: 80, w: 120, h: 72, order: 1, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr1-b', shape: 'rect', x: 296, y: 158, w: 120, h: 72, order: 2, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr2-t', shape: 'rect', x: 460, y: 80, w: 120, h: 72, order: 3, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
        { id: 'scr2-b', shape: 'rect', x: 460, y: 158, w: 120, h: 72, order: 4, role: 'channel', fx: { k: 'lit', lit: 1.35 } },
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
      image: 'assets/scene/v4/facility/supply-med.webp',
      size: [512, 512],
      crop: [20, 16, 470, 470],
      skin: 'dirty',
      spots: [
        { id: 'latch-top', shape: 'rect', x: 214, y: 280, w: 52, h: 98, order: 1, role: 'latch', fx: { k: 'press', s: 0.94, lit: 1.25 } },
        { id: 'latch-bot', shape: 'rect', x: 318, y: 274, w: 42, h: 68, order: 2, role: 'latch', fx: { k: 'press', s: 0.94, lit: 1.25 } },
        { id: 'lid', shape: 'rect', x: 386, y: 204, w: 50, h: 94, order: 3, role: 'lid', band: [42, 58], fx: { k: 'press', s: 0.94, lit: 1.25 } },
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
      image: 'assets/scene/v4/facility/medbot.webp',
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
      image: 'assets/scene/v4/facility/tool-wrench.webp',
      size: [1024, 1024],
      crop: [16, 320, 992, 400],
      spots: [
        { id: 'bolt-1', shape: 'rect', x: 576, y: 428, w: 96, h: 96, order: 1, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.20 } },
        { id: 'bolt-2', shape: 'rect', x: 384, y: 472, w: 96, h: 96, order: 2, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.20 } },
        { id: 'bolt-3', shape: 'rect', x: 156, y: 464, w: 96, h: 96, order: 3, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.20 } }
      ]
    },

    /* ---------- 闸刀：三段行程 ---------- */
    'panel-breaker': {
      id: 'panel-breaker',
      label: '闸刀 · 三段行程',
      image: 'assets/minigame/panel-breaker.webp',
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
      image: 'assets/scene/v4/facility/pipe-port-ecosys.webp',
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
      image: 'assets/scene/v4/facility/tank-gauge.webp',
      size: [1024, 1024],
      crop: [133, 147, 747, 720],
      skin: 'dirty',
      spots: [
        { id: 'gauge-1', shape: 'rect', x: 392, y: 265, w: 96, h: 96, order: 1, role: 'gauge', band: [44, 62], fx: { k: 'lit', lit: 1.30 } },
        { id: 'gauge-2', shape: 'rect', x: 472, y: 312, w: 96, h: 96, order: 2, role: 'gauge', band: [44, 62], fx: { k: 'lit', lit: 1.30 } },
        { id: 'gauge-3', shape: 'rect', x: 552, y: 358, w: 96, h: 96, order: 3, role: 'gauge', band: [40, 58], fx: { k: 'lit', lit: 1.30 } },
        { id: 'valve-1', shape: 'rect', x: 344, y: 406, w: 100, h: 100, order: 4, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.22 } },
        { id: 'valve-2', shape: 'rect', x: 426, y: 452, w: 100, h: 100, order: 5, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 180, lit: 1.22 } }
      ]
    },
    galley: {
      id: 'galley',
      label: '餐台 · 托盘与餐具',
      image: 'assets/scene/v4/facility/galley.webp',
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
      image: 'assets/scene/v4/facility/rec-table.webp',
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
      image: 'assets/scene/v4/facility/jukebox.webp',
      size: [1024, 1024],
      crop: [60, 220, 920, 600],
      spots: [
        { id: 'key-1', shape: 'rect', x: 482, y: 530, w: 72, h: 76, order: 1, role: 'key', fx: { k: 'press', s: 0.94, lit: 1.25, glow: true } },
        { id: 'key-2', shape: 'rect', x: 526, y: 510, w: 72, h: 76, order: 2, role: 'key', fx: { k: 'press', s: 0.94, lit: 1.25, glow: true } },
        { id: 'key-3', shape: 'rect', x: 568, y: 490, w: 72, h: 76, order: 3, role: 'key', fx: { k: 'press', s: 0.94, lit: 1.25, glow: true } },
        { id: 'key-4', shape: 'rect', x: 608, y: 470, w: 72, h: 76, order: 4, role: 'key', fx: { k: 'press', s: 0.94, lit: 1.25, glow: true } }
      ]
    },
    /* ---------- 变压器：三个芯仓螺栓（2026-11-19 Qwen-Image 2.1 本地出图）---------- */
    transformer: {
      id: 'transformer',
      label: '变压器 · 三枚芯螺栓',
      image: 'assets/scene/v4/facility/transformer.webp',
      size: [1024, 1024],
      crop: [110, 140, 800, 740],
      spots: [
        { id: 'bolt-1', shape: 'rect', x: 360, y: 250, w: 130, h: 110, order: 1, role: 'bolt', fx: { k: 'press', dim: 0.65 } },
        { id: 'bolt-2', shape: 'rect', x: 440, y: 300, w: 130, h: 110, order: 2, role: 'bolt', fx: { k: 'press', dim: 0.65 } },
        { id: 'bolt-3', shape: 'rect', x: 520, y: 350, w: 130, h: 110, order: 3, role: 'bolt', fx: { k: 'press', dim: 0.65 } }
      ]
    },
    surgery: {
      id: 'surgery',
      label: '手术台 · 探针校准',
      image: 'assets/scene/v4/facility/surgery.webp',
      size: [1024, 1024],
      crop: [130, 70, 760, 860],
      spots: [
        { id: 'probe-1', shape: 'rect', x: 505, y: 480, w: 80, h: 80, order: 1, role: 'probe', to: [470, 405], toR: 72, hole: { x: 444, y: 379, w: 52, h: 52 } },
        { id: 'probe-2', shape: 'rect', x: 535, y: 500, w: 80, h: 80, order: 2, role: 'probe', to: [515, 435], toR: 72, hole: { x: 489, y: 409, w: 52, h: 52 } },
        { id: 'probe-3', shape: 'rect', x: 570, y: 520, w: 80, h: 80, order: 3, role: 'probe', to: [560, 460], toR: 72, hole: { x: 534, y: 434, w: 52, h: 52 } }
      ]
    },
    'target-lane': {
      id: 'target-lane',
      label: '靶道 · 滑轨与亮带',
      image: 'assets/minigame/target-lane.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'rail', shape: 'rect', x: 590, y: 310, w: 100, h: 100, order: 1, role: 'rail' }
      ],
      lanes: [{ x: 110, y: 260, w: 1060, h: 200, band: [0.43, 0.57], period: 1.55 }]
    },
    shelf: {
      id: 'shelf',
      label: '货架 · 四层校准',
      image: 'assets/scene/v4/facility/shelf.webp',
      size: [1024, 1024],
      crop: [190, 80, 640, 860],
      skin: 'dirty',
      spots: [
        { id: 'deck-1', shape: 'rect', x: 300, y: 265, w: 420, h: 110, order: 1, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-2', shape: 'rect', x: 300, y: 400, w: 420, h: 110, order: 2, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-3', shape: 'rect', x: 300, y: 535, w: 420, h: 110, order: 3, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } },
        { id: 'deck-4', shape: 'rect', x: 300, y: 670, w: 420, h: 110, order: 4, role: 'deck', band: [58, 74], fx: { k: 'press', s: 0.97, lit: 1.15 } }
      ]
    },
    'cargo-seal': {
      id: 'cargo-seal',
      label: '货箱封条 · 磁力锁扣',
      image: 'assets/minigame/cargo-seal.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/cargo-seal-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'seal-1', shape: 'rect', x: 295, y: 120, w: 140, h: 680, order: 1, role: 'seal', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'seal-2', shape: 'rect', x: 585, y: 120, w: 140, h: 680, order: 2, role: 'seal', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'seal-3', shape: 'rect', x: 875, y: 120, w: 140, h: 680, order: 3, role: 'seal', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'seal-4', shape: 'rect', x: 1165, y: 120, w: 140, h: 680, order: 4, role: 'seal', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } }
      ]
    },
    'outbound-scan': {
      id: 'outbound-scan',
      label: '出库扫描 · 激光识读',
      image: 'assets/minigame/outbound-scan.webp',
      size: [1024, 1024],
      crop: [0, 224, 1024, 576],
      spots: [
        { id: 'tag-1', shape: 'rect', x: 220, y: 330, w: 180, h: 90, order: 1, role: 'tag', fx: { k: 'press', lit: 1.30, glow: true } },
        { id: 'tag-2', shape: 'rect', x: 610, y: 330, w: 180, h: 90, order: 2, role: 'tag', fx: { k: 'press', lit: 1.30, glow: true } },
        { id: 'tag-3', shape: 'rect', x: 220, y: 580, w: 180, h: 90, order: 3, role: 'tag', fx: { k: 'press', lit: 1.30, glow: true } },
        { id: 'tag-4', shape: 'rect', x: 610, y: 580, w: 180, h: 90, order: 4, role: 'tag', fx: { k: 'press', lit: 1.30, glow: true } }
      ]
    },
    'parts-cart': {
      id: 'parts-cart',
      label: '零件车 · 机械归槽',
      image: 'assets/minigame/parts-cart.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      spots: [
        { id: 'part-1', shape: 'rect', x: 325, y: 118, w: 280, h: 244, order: 1, role: 'part', to: [1150, 240], toR: 122, hole: { x: 1010, y: 118, w: 280, h: 244 }, fx: { k: 'press', lit: 1.24 } },
        { id: 'part-2', shape: 'rect', x: 155, y: 376, w: 580, h: 180, order: 2, role: 'part', to: [1155, 466], toR: 130, hole: { x: 865, y: 376, w: 580, h: 180 }, fx: { k: 'press', lit: 1.24 } },
        { id: 'part-3', shape: 'rect', x: 205, y: 570, w: 480, h: 230, order: 3, role: 'part', to: [1145, 685], toR: 130, hole: { x: 905, y: 570, w: 480, h: 230 }, fx: { k: 'press', lit: 1.24 } }
      ]
    },
    'panel-fix-wide': {
      id: 'panel-fix-wide',
      label: '电路接线 · 四色端子直连',
      image: 'assets/minigame/panel-fix-wide.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      spots: [
        { id: 'wire-r', shape: 'rect', x: 280, y: 165, w: 240, h: 135, order: 1, role: 'part', to: [1160, 560], toR: 110, hole: { x: 1040, y: 492, w: 240, h: 135 }, fx: { k: 'press', lit: 1.24 } },
        { id: 'wire-b', shape: 'rect', x: 280, y: 310, w: 240, h: 135, order: 2, role: 'part', to: [1160, 232], toR: 110, hole: { x: 1040, y: 165, w: 240, h: 135 }, fx: { k: 'press', lit: 1.24 } },
        { id: 'wire-y', shape: 'rect', x: 280, y: 458, w: 240, h: 135, order: 3, role: 'part', to: [1160, 725], toR: 110, hole: { x: 1040, y: 658, w: 240, h: 135 }, fx: { k: 'press', lit: 1.24 } },
        { id: 'wire-g', shape: 'rect', x: 280, y: 605, w: 240, h: 135, order: 4, role: 'part', to: [1160, 396], toR: 110, hole: { x: 1040, y: 328, w: 240, h: 135 }, fx: { k: 'press', lit: 1.24 } }
      ]
    },
    'archive-desk': {
      id: 'archive-desk',
      label: '录像归档 · 磁带入槽',
      image: 'assets/minigame/archive-desk.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'tape-1', shape: 'rect', x: 174, y: 54, w: 318, h: 176, order: 1, role: 'tape', to: [944, 142], toR: 118, hole: { x: 785, y: 54, w: 318, h: 176 } },
        { id: 'tape-2', shape: 'rect', x: 174, y: 268, w: 318, h: 176, order: 2, role: 'tape', to: [944, 356], toR: 118, hole: { x: 785, y: 268, w: 318, h: 176 } },
        { id: 'tape-3', shape: 'rect', x: 174, y: 482, w: 318, h: 172, order: 3, role: 'tape', to: [944, 568], toR: 118, hole: { x: 785, y: 482, w: 318, h: 172 } }
      ]
    },
    'oxygen-vents': {
      id: 'oxygen-vents',
      label: '氧气循环 · 实体拉杆',
      image: 'assets/minigame/oxygen-vents.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/oxygen-vents-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'vent-1', shape: 'rect', x: 340, y: 130, w: 180, h: 630, order: 1, role: 'vent', band: [62, 82], fx: { k: 'slide', dy: -0.18, lit: 1.25 } },
        { id: 'vent-2', shape: 'rect', x: 585, y: 130, w: 180, h: 630, order: 2, role: 'vent', band: [62, 82], fx: { k: 'slide', dy: -0.18, lit: 1.25 } },
        { id: 'vent-3', shape: 'rect', x: 830, y: 130, w: 180, h: 630, order: 3, role: 'vent', band: [62, 82], fx: { k: 'slide', dy: -0.18, lit: 1.25 } },
        { id: 'vent-4', shape: 'rect', x: 1075, y: 130, w: 180, h: 630, order: 4, role: 'vent', band: [62, 82], fx: { k: 'slide', dy: -0.18, lit: 1.25 } }
      ]
    },
    'tool-rack': {
      id: 'tool-rack',
      label: '工具台 · 器具挂架',
      image: 'assets/minigame/tool-rack.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'tool-1', shape: 'rect', x: 90, y: 90, w: 492, h: 146, order: 1, role: 'tool', to: [942, 163], toR: 130, hole: { x: 696, y: 90, w: 492, h: 146 } },
        { id: 'tool-2', shape: 'rect', x: 84, y: 316, w: 500, h: 86, order: 2, role: 'tool', to: [936, 359], toR: 130, hole: { x: 686, y: 316, w: 500, h: 86 } },
        { id: 'tool-3', shape: 'rect', x: 128, y: 472, w: 420, h: 176, order: 3, role: 'tool', to: [944, 560], toR: 130, hole: { x: 734, y: 472, w: 420, h: 176 } }
      ]
    },
    'inventory-bay': {
      id: 'inventory-bay',
      label: '库存盘点 · 货架条码扫描',
      image: 'assets/minigame/inventory-bay.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'bay-1', shape: 'rect', x: 110, y: 112, w: 1060, h: 86, order: 1, role: 'deck' },
        { id: 'bay-2', shape: 'rect', x: 110, y: 262, w: 1060, h: 86, order: 2, role: 'deck' },
        { id: 'bay-3', shape: 'rect', x: 110, y: 412, w: 1060, h: 86, order: 3, role: 'deck' },
        { id: 'bay-4', shape: 'rect', x: 110, y: 562, w: 1060, h: 86, order: 4, role: 'deck' }
      ]
    },
    'transformer-core': {
      id: 'transformer-core',
      label: '变压器换芯 · 电芯装填',
      image: 'assets/minigame/transformer-core.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'core-1', shape: 'rect', x: 138, y: 108, w: 416, h: 136, order: 1, role: 'core', to: [940, 176], toR: 115, hole: { x: 732, y: 108, w: 416, h: 136 } },
        { id: 'core-2', shape: 'rect', x: 138, y: 294, w: 416, h: 136, order: 2, role: 'core', to: [940, 362], toR: 115, hole: { x: 732, y: 294, w: 416, h: 136 } },
        { id: 'core-3', shape: 'rect', x: 138, y: 482, w: 416, h: 136, order: 3, role: 'core', to: [940, 550], toR: 115, hole: { x: 732, y: 482, w: 416, h: 136 } }
      ]
    },
    'armory-bench': {
      id: 'armory-bench',
      label: '工作台 · 枪械螺栓旋紧',
      image: 'assets/minigame/armory-bench.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'abolt-1', shape: 'rect', x: 272, y: 303, w: 112, h: 112, order: 1, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.2 } },
        { id: 'abolt-2', shape: 'rect', x: 583, y: 303, w: 112, h: 112, order: 2, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.2 } },
        { id: 'abolt-3', shape: 'rect', x: 891, y: 303, w: 112, h: 112, order: 3, role: 'bolt', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.2 } }
      ]
    },
    'galley-clean': {
      id: 'galley-clean',
      label: '餐台清洁 · 餐盘擦拭',
      image: 'assets/minigame/galley-clean.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'tray-1', shape: 'rect', x: 96, y: 235, w: 196, h: 250, order: 1, role: 'dish' },
        { id: 'tray-2', shape: 'rect', x: 318, y: 235, w: 196, h: 250, order: 2, role: 'dish' },
        { id: 'tray-3', shape: 'rect', x: 542, y: 235, w: 196, h: 250, order: 3, role: 'dish' },
        { id: 'tray-4', shape: 'rect', x: 764, y: 235, w: 196, h: 250, order: 4, role: 'dish' },
        { id: 'tray-5', shape: 'rect', x: 988, y: 235, w: 196, h: 250, order: 5, role: 'dish' }
      ]
    },
    'surgery-cal': {
      id: 'surgery-cal',
      label: '手术台校准 · 探针归位',
      image: 'assets/minigame/surgery-cal.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'sprobe-1', shape: 'rect', x: 112, y: 112, w: 454, h: 122, order: 1, role: 'probe', to: [950, 173], toR: 125, hole: { x: 723, y: 112, w: 454, h: 122 } },
        { id: 'sprobe-2', shape: 'rect', x: 112, y: 298, w: 454, h: 124, order: 2, role: 'probe', to: [950, 360], toR: 125, hole: { x: 723, y: 298, w: 454, h: 124 } },
        { id: 'sprobe-3', shape: 'rect', x: 112, y: 488, w: 454, h: 120, order: 3, role: 'probe', to: [950, 548], toR: 125, hole: { x: 723, y: 488, w: 454, h: 120 } }
      ]
    },
    'galley-ration': {
      id: 'galley-ration',
      label: '配餐台盘点 · 餐盒上架',
      image: 'assets/minigame/galley-ration.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'pack-1', shape: 'rect', x: 190, y: 122, w: 336, h: 128, order: 1, role: 'pack', to: [940, 182], toR: 115, hole: { x: 772, y: 118, w: 336, h: 128 } },
        { id: 'pack-2', shape: 'rect', x: 190, y: 298, w: 336, h: 128, order: 2, role: 'pack', to: [940, 360], toR: 115, hole: { x: 772, y: 296, w: 336, h: 128 } },
        { id: 'pack-3', shape: 'rect', x: 190, y: 476, w: 336, h: 128, order: 3, role: 'pack', to: [940, 538], toR: 115, hole: { x: 772, y: 474, w: 336, h: 128 } }
      ]
    },
    'rec-board': {
      id: 'rec-board',
      label: '娱乐桌 · 全息圆盘归位',
      image: 'assets/minigame/rec-board.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'puck-1', shape: 'rect', x: 162, y: 106, w: 148, h: 148, order: 1, role: 'puck', to: [1039, 181], toR: 86, hole: { x: 965, y: 107, w: 148, h: 148 } },
        { id: 'puck-2', shape: 'rect', x: 162, y: 285, w: 148, h: 148, order: 2, role: 'puck', to: [1039, 358], toR: 86, hole: { x: 965, y: 284, w: 148, h: 148 } },
        { id: 'puck-3', shape: 'rect', x: 162, y: 467, w: 148, h: 148, order: 3, role: 'puck', to: [1040, 539], toR: 86, hole: { x: 966, y: 465, w: 148, h: 148 } }
      ]
    },
    'cam-wall': {
      id: 'cam-wall',
      label: '监控墙重连 · 旋钮调频',
      image: 'assets/minigame/cam-wall.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'dial-1', shape: 'rect', x: 93, y: 429, w: 184, h: 184, order: 1, role: 'channel', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'dial-2', shape: 'rect', x: 395, y: 429, w: 184, h: 184, order: 2, role: 'channel', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'dial-3', shape: 'rect', x: 699, y: 429, w: 184, h: 184, order: 3, role: 'channel', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'dial-4', shape: 'rect', x: 1003, y: 429, w: 184, h: 184, order: 4, role: 'channel', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } }
      ]
    },
    'jukebox-panel': {
      id: 'jukebox-panel',
      label: '点唱机 · 均衡器调音',
      image: 'assets/minigame/jukebox-panel.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/jukebox-panel-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'eq-1', shape: 'rect', x: 365, y: 90, w: 145, h: 720, order: 1, role: 'key', band: [52, 72], fx: { k: 'slide', dy: -0.22, lit: 1.24 } },
        { id: 'eq-2', shape: 'rect', x: 605, y: 90, w: 145, h: 720, order: 2, role: 'key', band: [52, 72], fx: { k: 'slide', dy: -0.22, lit: 1.24 } },
        { id: 'eq-3', shape: 'rect', x: 848, y: 90, w: 145, h: 720, order: 3, role: 'key', band: [52, 72], fx: { k: 'slide', dy: -0.22, lit: 1.24 } },
        { id: 'eq-4', shape: 'rect', x: 1092, y: 90, w: 145, h: 720, order: 4, role: 'key', band: [52, 72], fx: { k: 'slide', dy: -0.22, lit: 1.24 } }
      ]
    },
    'bridge-console': {
      id: 'bridge-console',
      label: '操作台 · 五路拨杆激活',
      image: 'assets/minigame/bridge-console.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/bridge-console-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'sw-1', shape: 'rect', x: 328, y: 185, w: 135, h: 520, order: 1, role: 'key', band: [12, 32], fx: { k: 'slide', dy: 0.2, lit: 1.24 } },
        { id: 'sw-2', shape: 'rect', x: 530, y: 185, w: 135, h: 520, order: 2, role: 'key', band: [68, 88], fx: { k: 'slide', dy: -0.2, lit: 1.24 } },
        { id: 'sw-3', shape: 'rect', x: 732, y: 185, w: 135, h: 520, order: 3, role: 'key', band: [12, 32], fx: { k: 'slide', dy: 0.2, lit: 1.24 } },
        { id: 'sw-4', shape: 'rect', x: 934, y: 185, w: 135, h: 520, order: 4, role: 'key', band: [12, 32], fx: { k: 'slide', dy: 0.2, lit: 1.24 } },
        { id: 'sw-5', shape: 'rect', x: 1136, y: 185, w: 135, h: 520, order: 5, role: 'key', band: [68, 88], fx: { k: 'slide', dy: -0.2, lit: 1.24 } }
      ]
    },
    'shelf-hydraulic': {
      id: 'shelf-hydraulic',
      label: '货架校准 · 液压水平调平',
      image: 'assets/minigame/shelf-hydraulic.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'jack-1', shape: 'rect', x: 205, y: 245, w: 150, h: 325, order: 1, role: 'deck' },
        { id: 'jack-2', shape: 'rect', x: 445, y: 245, w: 150, h: 325, order: 2, role: 'deck' },
        { id: 'jack-3', shape: 'rect', x: 685, y: 245, w: 150, h: 325, order: 3, role: 'deck' },
        { id: 'jack-4', shape: 'rect', x: 925, y: 245, w: 150, h: 325, order: 4, role: 'deck' }
      ]
    },
    'sterilize-chamber': {
      id: 'sterilize-chamber',
      label: '消毒循环 · 紫外压力手轮',
      image: 'assets/minigame/sterilize-chamber.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'val-1', shape: 'rect', x: 145, y: 449, w: 190, h: 190, order: 1, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'val-2', shape: 'rect', x: 412, y: 449, w: 190, h: 190, order: 2, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'val-3', shape: 'rect', x: 677, y: 449, w: 190, h: 190, order: 3, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } },
        { id: 'val-4', shape: 'rect', x: 947, y: 449, w: 190, h: 190, order: 4, role: 'valve', fx: { k: 'turn', clip: 'circle', deg: 240, lit: 1.2 } }
      ]
    },
    'med-case': {
      id: 'med-case',
      label: '药柜 · 三枚金属锁扣',
      image: 'assets/minigame/med-case.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/med-case-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'mlatch-1', shape: 'rect', x: 440, y: 78, w: 180, h: 710, order: 1, role: 'latch', band: [68, 88], fx: { k: 'slide', dy: -0.24, lit: 1.24 } },
        { id: 'mlatch-2', shape: 'rect', x: 710, y: 78, w: 180, h: 710, order: 2, role: 'latch', band: [68, 88], fx: { k: 'slide', dy: -0.24, lit: 1.24 } },
        { id: 'mlatch-3', shape: 'rect', x: 980, y: 78, w: 180, h: 710, order: 3, role: 'latch', band: [68, 88], fx: { k: 'slide', dy: -0.24, lit: 1.24 } }
      ]
    },
    'ammo-load': {
      id: 'ammo-load',
      label: '弹药清点 · 五路装填',
      image: 'assets/minigame/ammo-load.webp',
      size: [1600, 900],
      crop: [0, 0, 1600, 900],
      sheet: { image: 'assets/minigame/ammo-load-sheet.webp', cols: 6, rows: 4, frames: 24, mode: 'spot' },
      spots: [
        { id: 'round-1', shape: 'rect', x: 195, y: 95, w: 160, h: 680, order: 1, role: 'round', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'round-2', shape: 'rect', x: 457, y: 95, w: 160, h: 680, order: 2, role: 'round', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'round-3', shape: 'rect', x: 720, y: 95, w: 160, h: 680, order: 3, role: 'round', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'round-4', shape: 'rect', x: 983, y: 95, w: 160, h: 680, order: 4, role: 'round', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } },
        { id: 'round-5', shape: 'rect', x: 1245, y: 95, w: 160, h: 680, order: 5, role: 'round', band: [8, 28], fx: { k: 'slide', dy: 0.24, lit: 1.25 } }
      ]
    },
    'engine-sync': {
      id: 'engine-sync',
      label: '引擎组同步 · 涡轮相位校准',
      image: 'assets/minigame/engine-sync.webp',
      size: [1280, 720],
      crop: [0, 0, 1280, 720],
      spots: [
        { id: 'turb-1', shape: 'rect', x: 144, y: 248, w: 224, h: 224, order: 1, role: 'turbine', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.22 } },
        { id: 'turb-2', shape: 'rect', x: 399, y: 248, w: 224, h: 224, order: 2, role: 'turbine', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.22 } },
        { id: 'turb-3', shape: 'rect', x: 655, y: 248, w: 224, h: 224, order: 3, role: 'turbine', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.22 } },
        { id: 'turb-4', shape: 'rect', x: 910, y: 248, w: 224, h: 224, order: 4, role: 'turbine', fx: { k: 'turn', clip: 'circle', deg: 270, lit: 1.22 } }
      ]
    }
  };

  /* 任务名 → 板。26 个任务一一对应，不留「图外控件」。
     3D 端要复用同一套「哪块板配哪个任务」时读这张表，不要再抄一份。 */
  var byLabel = {
    '电路维修': 'panel-fix-wide',
    '保险盘接线': 'panel-fix',
    '零件车': 'parts-cart',
    '变压器换芯': 'transformer-core',
    '弹药清点': 'ammo-load',
    '库存盘点': 'inventory-bay',
    '靶道校准': 'target-lane',
    '配餐台盘点': 'galley-ration',
    '引擎组同步': 'engine-sync',
    '温控面板': 'thermal-coils',
    '氧气循环': 'oxygen-vents',
    '培养罐补液': 'tank-fill',
    '药柜': 'med-case',
    '餐台清洁': 'galley-clean',
    '手术台校准': 'surgery-cal',
    '外门气密': 'airlock-seal',
    '工作台': 'armory-bench',
    '消毒循环': 'sterilize-chamber',
    '货箱封条': 'cargo-seal',
    '出库扫描': 'outbound-scan',
    '舱压均衡': 'airlock-pressure',
    '监控墙重连': 'cam-wall',
    '操作台': 'bridge-console',
    '录像归档': 'archive-desk',
    '娱乐桌': 'rec-board',
    '点唱机': 'jukebox-panel'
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

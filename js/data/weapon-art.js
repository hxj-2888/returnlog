/* =============================================================
 * SKWeaponArt · 枪械/道具「站位」与美术锚点注册表（V4.4+ 美术拼接契约）
 * -------------------------------------------------------------
 * 作用：
 *   1) 为 5 把主武器 + 2 把副武器 + 5 种道具预留独立美术槽位（sprite / icon 路径）；
 *   2) 每把武器登记归一化锚点（muzzle 枪口 / sight 瞄具 / grip 握把 / stock 枪托 / eject 抛壳）
 *      与 2.5D 场景站位（worldLen 世界长度、hold 胸前/背后偏移、flash 枪口焰尺寸）；
 *   3) 美术资产就位后自动接管：sprite 路径图片加载成功 = ready，直接绘制；
 *      缺失 = placeholder，绘制程序化占位轮廓 + 站位标线，方便后续按图拼接；
 *   4) 提供统一绘制入口 drawLocal / drawWorld / preview，供 render.js 与战备演习仓共用。
 *
 * 拼接约定（与 docs/WEAPON-ART-SLOTS.md 同步）：
 *   - 透明底 PNG/WebP，枪口统一朝 +X（右），枪托在左，枪身横向展开；
 *   - 建议画布尺寸 slot.frame（px），主体尽量撑满画布宽度，四周留 4px 透明边；
 *   - 锚点坐标为归一化值（0..1，相对图片左上角），修改锚点只改本文件 SLOTS[id].anchors；
 *   - 世界长度 worldLen 单位为米（1 格 = 1 米），与武器数值真源 SKSanity.WEAPON_ECON.primaries 对应。
 * 对外：window.SKWeaponArt
 * ============================================================= */
(function (global) {
  'use strict';
  /* SKPal guard：Node 单测直接 require 本模块时自动装载画布色板 */
  if (typeof SKPal === 'undefined' && typeof require === 'function') { try { require('../engine/palette.js'); } catch (e) {} }

  var C = {
    dark: SKPal.n700,
    mid: SKPal.n550,
    steel: SKPal.n450,
    light: SKPal.n300,
    hi: SKPal.n150,
    wood: SKPal.sandDeep,
    woodD: SKPal.sandDeep,
    bronze: SKPal.sand,
    glow: SKPal.sandBright,
    red: SKPal.red,
    gel: SKPal.n200,
  };

  function r(x0, x1, y0, y1, c, hl) { return { t: 'r', x0: x0, x1: x1, y0: y0, y1: y1, c: c, hl: hl || null }; }
  function p(pts, c) { return { t: 'p', pts: pts, c: c }; }
  function c(cx, cy, rad, col) { return { t: 'c', cx: cx, cy: cy, r: rad, c: col }; }

  /* 归一化坐标：x ∈ [0,1] 沿枪身长度（0 枪托尾 → 1 枪口），y 以枪身中线为 0（+y 向下），单位同为「身长」。 */
  var SHAPES = {
    ar: [
      p([[0.00, 0.030], [0.055, -0.075], [0.085, -0.075], [0.085, 0.085], [0.00, 0.085]], C.mid),
      r(0.085, 0.300, -0.058, 0.045, C.steel),
      r(0.300, 0.560, -0.068, 0.050, C.mid),
      r(0.560, 0.930, -0.036, -0.008, C.steel),
      r(0.930, 0.985, -0.048, 0.004, C.dark),
      r(0.320, 0.905, -0.094, -0.068, C.dark),
      p([[0.400, 0.050], [0.495, 0.050], [0.525, 0.220], [0.450, 0.228], [0.415, 0.120]], C.dark),
      p([[0.265, 0.048], [0.330, 0.048], [0.300, 0.215], [0.250, 0.205]], C.mid),
      r(0.360, 0.400, -0.120, -0.094, C.light),
      r(0.560, 0.680, -0.012, 0.010, C.bronze),
    ],
    smg: [
      r(0.000, 0.040, -0.060, 0.080, C.dark),
      r(0.040, 0.130, -0.050, 0.060, C.steel),
      r(0.130, 0.500, -0.110, 0.075, C.mid),
      r(0.500, 0.780, -0.055, 0.010, C.steel),
      r(0.780, 0.980, -0.035, -0.005, C.light),
      r(0.200, 0.470, -0.150, -0.110, C.dark),
      r(0.360, 0.440, -0.185, -0.150, C.light),
      r(0.330, 0.430, 0.075, 0.310, C.dark),
      p([[0.560, 0.020], [0.640, 0.020], [0.610, 0.170], [0.545, 0.160]], C.dark),
      r(0.360, 0.400, 0.070, 0.090, C.bronze),
    ],
    shotgun: [
      p([[0.000, 0.020], [0.050, -0.070], [0.085, -0.070], [0.085, 0.150], [0.020, 0.190], [0.000, 0.150]], C.wood),
      r(0.085, 0.320, -0.070, 0.095, C.mid),
      r(0.320, 0.960, -0.070, -0.030, C.steel),
      r(0.320, 0.960, -0.012, 0.028, C.steel),
      r(0.960, 0.995, -0.074, 0.032, C.dark),
      r(0.330, 0.640, 0.028, 0.085, C.wood),
      r(0.610, 0.660, 0.028, 0.090, C.woodD),
      r(0.180, 0.400, -0.088, -0.070, C.light),
      c(0.360, 0.060, 0.030, C.bronze),
      c(0.430, 0.060, 0.030, C.bronze),
    ],
    lmg: [
      p([[0.000, 0.010], [0.050, -0.085], [0.100, -0.085], [0.100, 0.110], [0.020, 0.150], [0.000, 0.120]], C.mid),
      r(0.100, 0.360, -0.080, 0.085, C.steel),
      r(0.360, 0.640, -0.100, 0.090, C.mid),
      r(0.640, 0.950, -0.050, 0.005, C.dark),
      r(0.950, 0.995, -0.068, 0.022, C.steel),
      r(0.300, 0.620, 0.090, 0.300, C.dark),
      r(0.330, 0.590, 0.150, 0.176, C.light),
      r(0.330, 0.600, -0.128, -0.100, C.dark),
      p([[0.640, 0.005], [0.700, 0.005], [0.680, 0.220], [0.630, 0.215]], C.mid),
      r(0.430, 0.560, -0.150, -0.128, C.bronze),
      r(0.660, 0.760, 0.005, 0.120, C.dark),
    ],
    dmr: [
      p([[0.000, 0.050], [0.040, -0.060], [0.075, -0.060], [0.075, 0.100], [0.020, 0.190], [0.000, 0.170]], C.dark),
      r(0.075, 0.290, -0.050, 0.058, C.mid),
      r(0.290, 0.520, -0.058, 0.050, C.steel),
      r(0.520, 0.965, -0.026, -0.004, C.light),
      r(0.965, 0.998, -0.040, 0.010, C.dark),
      r(0.250, 0.600, -0.130, -0.082, C.dark),
      r(0.330, 0.380, -0.125, -0.060, C.mid),
      r(0.470, 0.520, -0.125, -0.060, C.mid),
      r(0.620, 0.690, -0.082, 0.040, C.bronze),
      r(0.330, 0.400, 0.050, 0.190, C.dark),
      r(0.650, 0.700, 0.050, 0.130, C.dark),
    ],
    pistol: [
      r(0.310, 0.640, -0.090, -0.040, C.mid),
      r(0.640, 0.985, -0.078, -0.030, C.light),
      r(0.060, 0.420, -0.055, 0.035, C.steel),
      r(0.640, 0.760, -0.030, 0.000, C.dark),
      r(0.640, 0.680, 0.035, 0.090, C.bronze),
    ],
    revolver: [
      r(0.520, 0.985, -0.060, -0.006, C.light),
      r(0.600, 0.680, -0.080, 0.010, C.dark),
      r(0.300, 0.640, -0.060, 0.030, C.steel),
      c(0.460, -0.035, 0.075, C.mid),
      c(0.460, -0.035, 0.030, C.light),
      r(0.180, 0.360, -0.050, 0.040, C.mid),
    ],
    wall: [
      p([[0.08, 0.16], [0.92, 0.10], [0.96, 0.42], [0.88, 0.86], [0.12, 0.90], [0.04, 0.58]], C.gel),
      p([[0.20, 0.24], [0.48, 0.18], [0.44, 0.80], [0.22, 0.82]], SKPal.n150),
      p([[0.52, 0.18], [0.86, 0.16], [0.86, 0.80], [0.50, 0.78]], SKPal.n250),
      r(0.0, 1.0, 0.86, 1.0, C.dark),
    ],
    tripmine: [
      c(0.50, 0.55, 0.40, C.dark),
      c(0.50, 0.55, 0.26, C.mid),
      c(0.50, 0.55, 0.10, C.red),
      r(0.44, 0.56, 0.05, 0.20, C.light),
      r(0.10, 0.28, 0.82, 0.92, C.steel),
      r(0.72, 0.90, 0.82, 0.92, C.steel),
    ],
    grenade: [
      c(0.50, 0.58, 0.34, C.mid),
      c(0.50, 0.58, 0.20, C.light),
      r(0.38, 0.62, 0.10, 0.28, C.dark),
      r(0.60, 0.86, 0.10, 0.18, C.bronze),
    ],
    molotov: [
      r(0.40, 0.60, 0.08, 0.32, C.light),
      p([[0.22, 0.32], [0.78, 0.32], [0.82, 0.86], [0.18, 0.86]], SKPal.sandDeep),
      r(0.34, 0.66, 0.44, 0.62, C.bronze),
      p([[0.44, 0.02], [0.58, 0.02], [0.66, 0.16], [0.36, 0.16]], C.red),
    ],
    smoke: [
      r(0.28, 0.72, 0.28, 0.86, C.light),
      r(0.28, 0.72, 0.38, 0.46, C.bronze),
      r(0.28, 0.72, 0.64, 0.72, C.bronze),
      r(0.42, 0.58, 0.08, 0.30, C.dark),
      c(0.50, 0.16, 0.07, C.hi),
    ],
  };

  /* ===== 站位注册表（真源：美术拼接只改这里与 assets/weapons/ 文件） ===== */
  var SLOTS = {
    /* --- 主武器（5 把，顺序对齐 SKSanity.WEAPON_ECON.primaryOrder） --- */
    rifle: {
      id: 'rifle', name: '突击步枪', cls: 'primary', shape: 'ar',
      sprite: 'assets/weapons/rifle.webp', icon: 'assets/weapons/rifle.webp',
      frame: { w: 160, h: 56 }, hRatio: 0.38, worldLen: 0.78,
      hold: { frontX: -0.40, backX: -0.18, lift: 0.39, shoulderSide: 0.20 },
      anchors: { muzzle: { x: 0.988, y: 0.30 }, sight: { x: 0.38, y: 0.28 }, grip: { x: 0.28, y: 0.72 }, fore: { x: 0.68, y: 0.44 }, stock: { x: 0.02, y: 0.52 }, eject: { x: 0.52, y: 0.44 } },
      flash: { len: 0.42, width: 0.20, style: 'standard' },
      shell: { kind: 'brass', len: 5.0, w: 2.0, count: 1 },
      recoil: { kick: 0.16, climb: 0.11 },
      assetState: 'placeholder', _legacy: 'rifle-icon',
    },
    smg: {
      id: 'smg', name: '冲锋枪', cls: 'primary', shape: 'smg',
      sprite: 'assets/weapons/smg.webp', icon: 'assets/weapons/smg.webp',
      frame: { w: 144, h: 64 }, hRatio: 0.53, worldLen: 0.64,
      hold: { frontX: -0.42, backX: -0.18, lift: 0.38, shoulderSide: 0.20 },
      anchors: { muzzle: { x: 0.985, y: 0.34 }, sight: { x: 0.36, y: 0.20 }, grip: { x: 0.38, y: 0.70 }, fore: { x: 0.76, y: 0.45 }, stock: { x: 0.02, y: 0.50 }, eject: { x: 0.50, y: 0.42 } },
      flash: { len: 0.30, width: 0.15, style: 'standard' },
      shell: { kind: 'brass', len: 3.8, w: 1.7, count: 1 },
      recoil: { kick: 0.11, climb: 0.085 },
      assetState: 'placeholder',
    },
    shotgun: {
      id: 'shotgun', name: '双管霰弹枪', cls: 'primary', shape: 'shotgun',
      sprite: 'assets/weapons/shotgun.webp', icon: 'assets/weapons/shotgun.webp',
      frame: { w: 170, h: 56 }, hRatio: 0.31, worldLen: 0.74,
      hold: { frontX: -0.40, backX: -0.18, lift: 0.39, shoulderSide: 0.20 },
      anchors: { muzzle: { x: 0.985, y: 0.24 }, sight: { x: 0.32, y: 0.34 }, grip: { x: 0.31, y: 0.62 }, fore: { x: 0.72, y: 0.42 }, stock: { x: 0.03, y: 0.52 }, eject: { x: 0.20, y: 0.42 } },
      flash: { len: 0.56, width: 0.40, style: 'scatter' },
      shell: { kind: 'hull', len: 5.6, w: 2.5, count: 2 },
      recoil: { kick: 0.24, climb: 0.18 },
      assetState: 'placeholder',
    },
    lmg: {
      id: 'lmg', name: '轻机枪', cls: 'primary', shape: 'lmg',
      sprite: 'assets/weapons/lmg.webp', icon: 'assets/weapons/lmg.webp',
      frame: { w: 192, h: 72 }, hRatio: 0.41, worldLen: 0.92,
      hold: { frontX: -0.38, backX: -0.20, lift: 0.38, shoulderSide: 0.22 },
      anchors: { muzzle: { x: 0.985, y: 0.38 }, sight: { x: 0.46, y: 0.20 }, grip: { x: 0.31, y: 0.74 }, fore: { x: 0.64, y: 0.52 }, stock: { x: 0.02, y: 0.50 }, eject: { x: 0.56, y: 0.44 } },
      flash: { len: 0.50, width: 0.25, style: 'brake' },
      shell: { kind: 'heavy', len: 5.6, w: 2.2, count: 1 },
      recoil: { kick: 0.15, climb: 0.095 },
      assetState: 'placeholder',
    },
    dmr: {
      id: 'dmr', name: '连狙', cls: 'primary', shape: 'dmr',
      sprite: 'assets/weapons/dmr.webp', icon: 'assets/weapons/dmr.webp',
      frame: { w: 200, h: 52 }, hRatio: 0.33, worldLen: 1.00,
      hold: { frontX: -0.38, backX: -0.20, lift: 0.39, shoulderSide: 0.21 },
      anchors: { muzzle: { x: 0.988, y: 0.40 }, sight: { x: 0.42, y: 0.20 }, grip: { x: 0.28, y: 0.74 }, fore: { x: 0.64, y: 0.48 }, stock: { x: 0.02, y: 0.58 }, eject: { x: 0.54, y: 0.46 } },
      flash: { len: 0.62, width: 0.20, style: 'brake' },
      shell: { kind: 'heavy', len: 6.0, w: 2.2, count: 1 },
      recoil: { kick: 0.22, climb: 0.15 },
      assetState: 'placeholder',
    },
    /* --- 副武器 --- */
    pistol: {
      id: 'pistol', name: '沙鹰', cls: 'secondary', shape: 'pistol',
      sprite: 'assets/weapons/pistol.webp', icon: 'assets/weapons/pistol.webp',
      frame: { w: 96, h: 72 }, hRatio: 0.78, worldLen: 0.42,
      hold: { frontX: -0.22, backX: -0.12, lift: 0.40, shoulderSide: 0.17 },
      anchors: { muzzle: { x: 0.97, y: 0.31 }, sight: { x: 0.34, y: 0.20 }, grip: { x: 0.22, y: 0.66 }, stock: { x: 0.05, y: 0.42 }, eject: { x: 0.56, y: 0.34 } },
      flash: { len: 0.28, width: 0.14, style: 'standard' },
      shell: { kind: 'brass', len: 3.6, w: 1.7, count: 1 },
      recoil: { kick: 0.13, climb: 0.16 },
      assetState: 'placeholder', _legacy: 'pistol-icon',
    },
    revolver: {
      id: 'revolver', name: '左轮', cls: 'secondary', shape: 'revolver',
      sprite: 'assets/weapons/revolver.webp', icon: 'assets/weapons/revolver.webp',
      frame: { w: 120, h: 70 }, hRatio: 0.59, worldLen: 0.46,
      hold: { frontX: -0.18, backX: -0.10, lift: 0.34, shoulderSide: 0.18 },
      anchors: { muzzle: { x: 0.985, y: 0.26 }, sight: { x: 0.47, y: 0.10 }, grip: { x: 0.14, y: 0.72 }, stock: { x: 0.04, y: 0.60 }, eject: { x: 0.40, y: 0.40 } },
      flash: { len: 0.26, width: 0.12, style: 'standard' },
      shell: { kind: 'none', count: 0 },
      recoil: { kick: 0.15, climb: 0.17 },
      assetState: 'placeholder',
    },
    /* --- 道具/战术装备（战备演习仓道具卡与局内站位预留） --- */
    wall: {
      id: 'wall', name: '凝墙', cls: 'gadget', shape: 'wall',
      /* 2027-01-02 BUG-12：对应 webp 资源尚未入库，清空路径避免军械库预加载必发 404；渲染走 drawShape 占位轮廓 */
      sprite: '', icon: '',
      frame: { w: 120, h: 96 }, hRatio: 1.0, worldLen: 1.0,
      anchors: { center: { x: 0.50, y: 0.50 } },
      assetState: 'placeholder',
    },
    tripmine: {
      id: 'tripmine', name: '绊雷', cls: 'gadget', shape: 'tripmine',
      /* 2027-01-02 BUG-12：对应 webp 资源尚未入库，清空路径避免军械库预加载必发 404；渲染走 drawShape 占位轮廓 */
      sprite: '', icon: '',
      frame: { w: 96, h: 96 }, hRatio: 1.0, worldLen: 0.30,
      anchors: { center: { x: 0.50, y: 0.55 } },
      assetState: 'placeholder',
    },
    grenade: {
      id: 'grenade', name: '手雷', cls: 'gadget', shape: 'grenade',
      /* 复用既有投掷物成品精灵（assets/grenade-sprite.webp，192×192 透明底，手雷居中） */
      sprite: 'assets/grenade-sprite.webp', icon: 'assets/grenade-sprite.webp',
      frame: { w: 192, h: 192 }, hRatio: 1.0, worldLen: 0.22,
      anchors: { center: { x: 0.50, y: 0.50 } },
      assetState: 'placeholder',
    },
    molotov: {
      id: 'molotov', name: '燃烧瓶', cls: 'gadget', shape: 'molotov',
      sprite: 'assets/molotov-sprite.webp', icon: 'assets/molotov-sprite.webp',
      frame: { w: 192, h: 192 }, hRatio: 1.0, worldLen: 0.24,
      anchors: { center: { x: 0.50, y: 0.50 } },
      assetState: 'placeholder',
    },
    smoke: {
      id: 'smoke', name: '烟雾弹', cls: 'gadget', shape: 'smoke',
      sprite: 'assets/smoke-sprite.webp', icon: 'assets/smoke-sprite.webp',
      frame: { w: 192, h: 192 }, hRatio: 1.0, worldLen: 0.24,
      anchors: { center: { x: 0.50, y: 0.50 } },
      assetState: 'placeholder',
    },
  };

  var IMGS = {};
  var MUZZLE_SHEETS = {
    standard: { key: 'fx_muzzle_flash', src: 'assets/fx/muzzle-flash-sheet.webp', cols: 4, rows: 4, img: null, tried: false },
    scatter: { key: 'fx_muzzle_scatter', src: 'assets/fx/muzzle-flash-scatter.webp', cols: 4, rows: 4, img: null, tried: false },
    brake: { key: 'fx_muzzle_brake', src: 'assets/fx/muzzle-flash-brake.webp', cols: 4, rows: 4, img: null, tried: false },
  };
  var ORDER = ['rifle', 'smg', 'shotgun', 'lmg', 'dmr', 'pistol', 'revolver', 'grenade', 'molotov', 'tripmine', 'smoke', 'wall'];

  function _resolveFlashStyle(idOrStyle) {
    if (idOrStyle && MUZZLE_SHEETS[idOrStyle]) return idOrStyle;
    var sl = idOrStyle ? SLOTS[idOrStyle] : null;
    var st = sl && sl.flash && sl.flash.style;
    return (st && MUZZLE_SHEETS[st]) ? st : 'standard';
  }

  function _loadMuzzleEntry(style) {
    var ent = MUZZLE_SHEETS[style] || MUZZLE_SHEETS.standard;
    if (global.SKAssets && global.SKAssets.IMG && global.SKAssets.IMG[ent.key]) {
      var aim = global.SKAssets.IMG[ent.key];
      if (aim.complete && aim.naturalWidth > 0) return aim;
    }
    if (!ent.tried && typeof Image !== 'undefined') {
      ent.tried = true;
      var im = new Image();
      im.src = ent.src;
      ent.img = im;
    }
    return (ent.img && ent.img.complete && ent.img.naturalWidth > 0) ? ent.img : null;
  }

  function getMuzzleSheet(idOrStyle) {
    var style = _resolveFlashStyle(idOrStyle);
    var im = _loadMuzzleEntry(style);
    if (im) return im;
    return style !== 'standard' ? _loadMuzzleEntry('standard') : null;
  }

  /* 预热三套分型枪口焰（standard/scatter/brake，共 ~320 KB），避免首枪回退 */
  if (typeof Image !== 'undefined') {
    _loadMuzzleEntry('standard');
    _loadMuzzleEntry('scatter');
    _loadMuzzleEntry('brake');
  }

  function shellOf(id) {
    var sl = SLOTS[id];
    return (sl && sl.shell) ? sl.shell : { kind: 'brass', len: 4.8, w: 2.0, count: 1 };
  }

  function recoilOf(id) {
    var sl = SLOTS[id];
    return (sl && sl.recoil) ? sl.recoil : { kick: 0.16, climb: 0.11 };
  }

  /* 统一枪口开火动画绘制（局部坐标系：枪口朝 +X）：按武器分型播透明精灵图，缺图回退多瓣火舌 */
  function drawMuzzleFlash(ctx, id, tipX, tipY, s, progress, alpha) {
    if (!(alpha > 0.02)) return;
    var fl = flashOf(id);
    var style = _resolveFlashStyle(id);
    var ent = MUZZLE_SHEETS[style] || MUZZLE_SHEETS.standard;
    var p = Math.max(0, Math.min(0.999, progress || 0));
    var fLen = fl.len * s * (0.78 + 0.32 * alpha);
    var fW = fl.width * s;
    var sheet = getMuzzleSheet(id);
    ctx.save();
    if (sheet) {
      var cols = ent.cols, rows = ent.rows, tot = cols * rows;
      var fr = Math.min(tot - 1, Math.floor(p * tot));
      var sw = sheet.naturalWidth / cols, sh = sheet.naturalHeight / rows;
      var sx = (fr % cols) * sw, sy = Math.floor(fr / cols) * sh;
      var drawW = fLen * (style === 'brake' ? 1.55 : (style === 'scatter' ? 1.52 : 1.45));
      var drawH = Math.max(fW * (style === 'scatter' ? 2.65 : 2.4), drawW * (sh / Math.max(1, sw)));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, alpha * 1.05);
      ctx.drawImage(sheet, sx, sy, sw, sh, tipX - drawW * 0.15, tipY - drawH * 0.5, drawW, drawH);
    } else {
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = SKPal.sandBright;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX + fLen * 0.55, tipY - fW);
      ctx.lineTo(tipX + fLen, tipY);
      ctx.lineTo(tipX + fLen * 0.55, tipY + fW);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 168, 48, 0.78)';
      ctx.beginPath();
      ctx.arc(tipX + fLen * 0.25, tipY, fW * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function slot(id) { return SLOTS[id] || null; }
  function list(cls) {
    var out = [];
    for (var i = 0; i < ORDER.length; i++) {
      var s = SLOTS[ORDER[i]];
      if (s && (!cls || s.cls === cls)) out.push(s);
    }
    return out;
  }
  function getSlot(id) { return SLOTS[id] || null; }
  function worldLen(id) { var s = SLOTS[id]; return s ? (s.worldLen || 0.78) : 0.78; }
  function flashOf(id) { var s = SLOTS[id]; return (s && s.flash) ? s.flash : { len: 0.38, width: 0.15 }; }
  function anchor(id, name) {
    var s = SLOTS[id];
    if (!s || !s.anchors) return null;
    return s.anchors[name] || null;
  }

  /* 尝试加载 sprite（缺文件静默失败，不阻塞游戏；onload 后自动转为 ready） */
  var READY_CBS = [];
  function onImageReady(cb) { if (typeof cb === 'function') READY_CBS.push(cb); }
  function ensureImage(id) {
    var s = SLOTS[id];
    if (!s || !s.sprite) return null;
    if (IMGS[id]) return IMGS[id];
    if (typeof Image === 'undefined') return null;
    var im = new Image();
    im.onload = function () {
      s.assetState = (im.naturalWidth > 0) ? 'ready' : 'placeholder';
      for (var i = 0; i < READY_CBS.length; i++) { try { READY_CBS[i](id, s); } catch (_) {} }
    };
    im.onerror = function () { s.assetState = 'placeholder'; };
    im.src = s.sprite;
    IMGS[id] = im;
    return im;
  }

  function getImage(id) {
    var im = ensureImage(id);
    if (im && im.complete && im.naturalWidth > 0) {
      if (SLOTS[id]) SLOTS[id].assetState = 'ready';
      return im;
    }
    return null;
  }

  function isReady(id) { return !!getImage(id); }

  /* 程序化占位轮廓：锚定「枪口在 x=L，枪托尾在 x=0，枪身中线 y=0」，比例随 L 缩放 */
  function drawShape(ctx, shapeKey, xOffset, L, s) {
    var parts = SHAPES[shapeKey] || SHAPES.ar;
    var px = function (u) { return xOffset + u * L; };
    var py = function (v) { return v * L; };
    ctx.save();
    ctx.lineJoin = 'round';
    for (var i = 0; i < parts.length; i++) {
      var q = parts[i];
      ctx.fillStyle = q.c;
      ctx.strokeStyle = 'rgba(7,9,12,0.55)';
      ctx.lineWidth = Math.max(1, L * 0.012);
      if (q.t === 'r') {
        ctx.fillRect(px(q.x0), py(q.y0), (q.x1 - q.x0) * L, (q.y1 - q.y0) * L);
        ctx.strokeRect(px(q.x0), py(q.y0), (q.x1 - q.x0) * L, (q.y1 - q.y0) * L);
      } else if (q.t === 'c') {
        ctx.beginPath();
        ctx.arc(px(q.cx), py(q.cy), q.r * L, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (q.t === 'p' && q.pts && q.pts.length) {
        ctx.beginPath();
        ctx.moveTo(px(q.pts[0][0]), py(q.pts[0][1]));
        for (var j = 1; j < q.pts.length; j++) ctx.lineTo(px(q.pts[j][0]), py(q.pts[j][1]));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    /* 枪口基准线：让「站位」一眼可辨（朝向与枪口点） */
    ctx.fillStyle = 'rgba(237,187,99,0.92)';
    ctx.fillRect(px(0.975), py(-0.055), Math.max(2, L * 0.022), Math.max(2, L * 0.03));
    ctx.restore();
  }

  /* 绘制高宽比：成品图就位时按图片真实比例（避免素材纵横比与 hRatio 预设不一致被压扁），缺图回退 hRatio */
  function drawRatio(sl, im) {
    if (im && im.naturalWidth > 0) return im.naturalHeight / im.naturalWidth;
    return (sl && sl.hRatio) || 0.34;
  }

  /* 局部绘制：render.js 进入「已平移到持枪点 + 已旋转到瞄准角」的坐标系后调用。
     xOffset 为枪托尾在局部坐标的 x，L 为枪身长度（px，含到枪口）。返回 true=已画成品图，false=占位轮廓。 */
  function drawLocal(ctx, id, xOffset, L, s, opts) {
    var sl = SLOTS[id] || SLOTS.rifle;
    var im = getImage(sl.id);
    if (im) {
      var h = L * drawRatio(sl, im);
      ctx.drawImage(im, xOffset, -h * 0.5, L, h);
      return true;
    }
    drawShape(ctx, sl.shape, xOffset, L, s || 1);
    return false;
  }

  /* 世界坐标绘制（战备演习仓预览 / 调试站位 / 后续 HUD 图标）：以锚点 grip 为旋转中心反向偏移到 muzzle=+X。 */
  function drawWorld(ctx, id, o) {
    var sl = SLOTS[id] || SLOTS.rifle;
    var opt = o || {};
    var L = (opt.len || sl.worldLen || 0.78) * (opt.scale || 1);
    var im = getImage(sl.id);
    var h = L * drawRatio(sl, im);
    ctx.save();
    if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
    ctx.translate(opt.x || 0, opt.y || 0);
    ctx.rotate(opt.ang || 0);
    if (im) {
      ctx.drawImage(im, -L * 0.5, -h * 0.5, L, h);
    } else {
      ctx.save();
      ctx.translate(-L * 0.5, 0);
      drawShape(ctx, sl.shape, 0, L, 1);
      ctx.restore();
    }
    ctx.restore();
    if (opt.showAnchors) drawAnchors(ctx, sl, opt.x || 0, opt.y || 0, opt.ang || 0, L, opt.scale || 1, im);
  }

  /* 锚点叠加层：预演成品图锚点与实际落点是否一致（世界/局部坐标系通用，按身长 L 定位） */
  function drawAnchors(ctx, sl, x, y, ang, L, k, im) {
    if (!sl || !sl.anchors) return;
    var names = Object.keys(sl.anchors);
    var hr = drawRatio(sl, im || getImage(sl.id));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    var x0 = -L * 0.5, y0 = -L * hr * 0.5, w = L, h = L * hr;
    ctx.strokeStyle = 'rgba(237,187,99,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, w, h);
    ctx.font = '600 ' + Math.max(9, 10 * (k || 1)) + 'px system-ui, sans-serif';
    for (var i = 0; i < names.length; i++) {
      var a = sl.anchors[names[i]];
      var ax = x0 + a.x * w, ay = y0 + a.y * h;
      ctx.fillStyle = SKPal.sand;
      ctx.beginPath();
      ctx.arc(ax, ay, Math.max(2.5, 3 * (k || 1)), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = SKPal.sandBright;
      ctx.fillText(names[i], ax + 5, ay - 4);
    }
    ctx.restore();
  }

  /* 战备演习仓主舞台预览：透明底（背景由 CSS 舞台提供），主体等比铺满展台、带展台柔光与地面投影。
     成品图就位直接画成品图；缺图时画占位轮廓 + 细虚线定位框，异步加载完成后自动重绘。 */
  function preview(canvas, id, opts) {
    if (!canvas || !canvas.getContext) return null;
    var sl = SLOTS[id] || SLOTS.rifle;
    var o = opts || {};
    var cssW = o.w || canvas.clientWidth || 320;
    var cssH = o.h || canvas.clientHeight || 150;
    var dpr = Math.max(1, Number(typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1) || 1);
    var pw = Math.max(2, Math.round(cssW * dpr)), ph = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var im = getImage(id);
    var ratio = drawRatio(sl, im);
    var isGadget = (sl.cls === 'gadget');
    var maxW = isGadget ? cssW * 0.46 : cssW * 0.84;
    var maxH = isGadget ? cssH * 0.70 : cssH * 0.68;
    var L = Math.min(maxW, maxH / Math.max(0.05, ratio), 860);
    var h = L * ratio;
    var cx = cssW * 0.5, cy = cssH * 0.5;

    /* 展台柔光（中心暖光 + 周边冷灰） */
    var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(cssW, cssH) * 0.5);
    glow.addColorStop(0, 'rgba(255,255,255,0.055)');
    glow.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cssW, cssH);

    /* 地面投影 */
    var shR = Math.max(L * 0.40, 54);
    ctx.save();
    ctx.translate(cx, cy + h * 0.5 + Math.max(8, cssH * 0.045));
    ctx.scale(1, 0.20);
    var sh = ctx.createRadialGradient(0, 0, 0, 0, 0, shR);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(0.55, 'rgba(0,0,0,0.24)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(0, 0, shR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    if (im) {
      ctx.drawImage(im, -L * 0.5, -h * 0.5, L, h);
    } else {
      ctx.save();
      ctx.translate(-L * 0.5, 0);
      drawShape(ctx, sl.shape, 0, L, 1);
      ctx.restore();
    }
    if (o.anchors === true) {
      var k = Math.max(0.8, Math.min(1.5, 0.55 + L / 520));
      drawAnchors(ctx, sl, 0, 0, 0, L, k, im);
    }
    ctx.restore();

    if (!im) {
      var rawIm = ensureImage(id);
      if (rawIm && !rawIm.complete) {
        rawIm.addEventListener('load', function () { if (canvas.isConnected) preview(canvas, id, opts); }, { once: true });
      }
    }
    return { id: id, ready: !!im, sprite: sl.sprite, anchors: sl.anchors, L: L, h: h };
  }

  /* 小尺寸缩略图（武器/道具列表、背包槽位卡、击杀播报通用）：透明底、等比居中、缺图回退占位轮廓 */
  function thumb(canvas, id, opts) {
    if (!canvas || !canvas.getContext) return null;
    var sl = SLOTS[id] || SLOTS.rifle;
    var o = opts || {};
    var cssW = o.w || canvas.clientWidth || 48;
    var cssH = o.h || canvas.clientHeight || 48;
    var dpr = Math.max(1, Number(typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1) || 1);
    var pw = Math.max(2, Math.round(cssW * dpr)), ph = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    var im = getImage(id);
    var ratio = drawRatio(sl, im);
    var pad = o.pad != null ? o.pad : 0.08;
    var L, h;
    if (im) {
      L = Math.min(cssW * (1 - pad * 2), (cssH * (1 - pad * 2)) / Math.max(0.05, ratio));
      h = L * ratio;
      ctx.drawImage(im, (cssW - L) * 0.5, (cssH - h) * 0.5, L, h);
    } else {
      L = Math.min(cssW * 0.78, cssH * 0.92);
      if (sl.cls !== 'gadget') L = Math.min(cssW * (1 - pad * 2), (cssH * 0.9) / Math.max(0.3, Math.min(ratio, 1)));
      ctx.save();
      ctx.translate((cssW - L) * 0.5, cssH * 0.5);
      drawShape(ctx, sl.shape, 0, L, 1);
      ctx.restore();
      var rawIm = ensureImage(id);
      if (rawIm && !rawIm.complete) {
        rawIm.addEventListener('load', function () { if (canvas.isConnected) thumb(canvas, id, opts); }, { once: true });
      }
    }
    return { id: id, ready: !!im };
  }

  function probe() {
    var out = [];
    for (var i = 0; i < ORDER.length; i++) {
      var sl = SLOTS[ORDER[i]];
      var ready = isReady(sl.id);
      out.push({ id: sl.id, name: sl.name, cls: sl.cls, ready: ready, state: ready ? 'ready' : 'placeholder', sprite: sl.sprite });
    }
    return out;
  }

  global.SKWeaponArt = Object.freeze({
    ORDER: ORDER,
    getSlot: getSlot,
    slot: slot,
    list: list,
    anchor: anchor,
    worldLen: worldLen,
    flashOf: flashOf,
    shellOf: shellOf,
    recoilOf: recoilOf,
    getImage: getImage,
    isReady: isReady,
    onImageReady: onImageReady,
    probe: probe,
    drawLocal: drawLocal,
    drawWorld: drawWorld,
    drawMuzzleFlash: drawMuzzleFlash,
    getMuzzleSheet: getMuzzleSheet,
    preview: preview,
    thumb: thumb,
  });
})(typeof window !== 'undefined' ? window : globalThis);

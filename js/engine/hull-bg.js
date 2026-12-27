/* ============================================================================
 * js/engine/hull-bg.js · 统一星舰内部耦合船体结构背景渲染器
 * ----------------------------------------------------------------------------
 * 职责：
 *  1. 预加载并渲染连续的星舰内部机械船体底图（assets/scene/v4/space-bg.webp），
 *     取代“悬在太空虚空中的孤岛”观感，使大厅与正式对局呈现统一的“耦合于巨型
 *     星舰船体内部”的实心工业机械氛围。
 *  2. 在世界坐标系内紧贴 11 舱室与走廊外缘绘制装甲耦合围边、承重锚固肋臂与
 *     2.5D 深度投影（Ambient Occlusion），将各舱室与底层船体骨架物理焊合。
 *  3. 100% file:// 离线兼容，无外部依赖。
 * ============================================================================ */
(function (global) {
  'use strict';

  var SRC = 'assets/scene/v4/space-bg.webp';
  var _img = null;
  var _ready = false;

  function ensureImage() {
    if (_img || typeof Image === 'undefined') return _img;
    _img = new Image();
    _img.onload = function () {
      if (_img.naturalWidth > 0) _ready = true;
    };
    _img.src = SRC;
    return _img;
  }

  function isReady() {
    var im = ensureImage();
    return !!(im && im.complete && im.naturalWidth > 0);
  }

  function getImage() {
    return ensureImage();
  }

  /**
   * 绘制全屏无缝连续的巨型星舰内部船体结构底图。
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} opts
   *   width, height: 逻辑视口宽高（CSS px）
   *   camX, camY: 当前镜头中心（世界格坐标）
   *   boundsW, boundsH: 飞船地图总宽高（世界格坐标）
   *   alpha: 背景不透明度（默认正常 0.96，断电 0.48）
   *   blackout: 是否断电状态
   *   parallax: 视差系数（默认 0.95）
   *   img: 可选外部已预加载 Image（如 lobby-walk 预加载管线传入）
   */
  function drawBackground(ctx, opts) {
    if (!ctx || !opts) return false;
    var W = opts.width || global.innerWidth || 1280;
    var H = opts.height || global.innerHeight || 720;
    var im = (opts.img && opts.img.complete && opts.img.naturalWidth > 0) ? opts.img : ensureImage();

    /* 实体深钢蓝底色兜底，永不露纯黑太空虚空 */
    ctx.fillStyle = opts.blackout ? '#090D14' : '#121A26';
    ctx.fillRect(0, 0, W, H);

    if (!im || !im.complete || im.naturalWidth <= 0) return false;

    var iw = im.naturalWidth;
    var ih = im.naturalHeight;
    var sc = Math.max(W / iw, H / ih) * 1.10;
    var bw = iw * sc;
    var bh = ih * sc;
    var pFactor = typeof opts.parallax === 'number' ? opts.parallax : 0.95;
    var bwCenter = (opts.boundsW || 98) * 0.5;
    var bhCenter = (opts.boundsH || 82) * 0.5;
    var cx = typeof opts.camX === 'number' ? opts.camX : bwCenter;
    var cy = typeof opts.camY === 'number' ? opts.camY : bhCenter;

    var maxPx = bw * 0.048;
    var maxPy = bh * 0.048;
    var px = Math.max(-maxPx, Math.min(maxPx, -(cx - bwCenter) * pFactor));
    var py = Math.max(-maxPy, Math.min(maxPy, -(cy - bhCenter) * pFactor));

    var alpha = typeof opts.alpha === 'number'
      ? opts.alpha
      : (opts.blackout ? 0.48 : 0.96);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(im, Math.round((W - bw) * 0.5 + px), Math.round((H - bh) * 0.5 + py), Math.ceil(bw), Math.ceil(bh));
    if (opts.blackout) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(5, 9, 16, 0.36)';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    return true;
  }

  /**
   * 沿 11 舱室与走廊外围绘制与巨型船体咬合的耦合装甲套环、承重锚固肋臂与深度投影。
   * 应在 drawBackground 之后、base-lit 舱室裁剪绘制之前调用。
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} opts
   *   mapData: SKMapData
   *   sx: function(wx) -> screenX
   *   sy: function(wy) -> screenY
   *   scale: 每格屏幕像素数 (VIEW.s / state.camScale)
   *   blackout: 是否断电状态
   */
  function drawCouplingFrame(ctx, opts) {
    if (!ctx || !opts || !opts.mapData) return;
    var M = opts.mapData;
    var SX = opts.sx;
    var SY = opts.sy;
    var s = opts.scale || 24;
    if (!SX || !SY || !M.rooms) return;

    var isBo = !!opts.blackout;
    var cwHalf = ((M.scale && M.scale.corridor_w) || 3.2) * 0.5;

    ctx.save();
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';

    /* 1. 舱室外延锚固支臂（把舱室四角牢牢耦接到外围船体承重桁架上） */
    ctx.strokeStyle = isBo ? 'rgba(26, 36, 50, 0.72)' : 'rgba(42, 56, 76, 0.88)';
    ctx.lineWidth = Math.max(2, s * 0.42);
    for (var ri = 0; ri < M.rooms.length; ri++) {
      var r = M.rooms[ri];
      var rc = r.rect;
      if (!rc) continue;
      var rcx = rc[0] + rc[2] * 0.5;
      var rcy = rc[1] + rc[3] * 0.5;
      var poly = r.poly || [
        [rc[0], rc[1]], [rc[0] + rc[2], rc[1]],
        [rc[0] + rc[2], rc[1] + rc[3]], [rc[0], rc[1] + rc[3]]
      ];
      for (var vi = 0; vi < poly.length; vi++) {
        var vx = poly[vi][0];
        var vy = poly[vi][1];
        var dx = vx - rcx;
        var dy = vy - rcy;
        var dlen = Math.hypot(dx, dy) || 1;
        var ux = dx / dlen;
        var uy = dy / dlen;
        var x1 = SX(vx + ux * 0.45);
        var y1 = SY(vy + uy * 0.45);
        var x2 = SX(vx + ux * 1.95);
        var y2 = SY(vy + uy * 1.95);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    /* 2. 统一柔和外投影（让 11 舱室与走廊产生扎实的 2.5D 嵌合厚度，而非飘浮贴图） */
    ctx.shadowColor = 'rgba(3, 6, 11, 0.82)';
    ctx.shadowBlur = Math.max(10, s * 0.85);
    ctx.shadowOffsetX = Math.max(2, s * 0.14);
    ctx.shadowOffsetY = Math.max(3, s * 0.22);

    var collarColor = isBo ? '#161F2D' : '#212D3E';
    var trimColor = isBo ? 'rgba(126, 104, 70, 0.42)' : 'rgba(184, 155, 110, 0.62)';

    /* 走廊外装甲耦合套管 */
    if (M.corridors) {
      ctx.strokeStyle = collarColor;
      ctx.lineWidth = (cwHalf * 2 + 1.48) * s;
      ctx.beginPath();
      for (var ci = 0; ci < M.corridors.length; ci++) {
        var pts = M.corridors[ci].pts;
        if (!pts || pts.length < 2) continue;
        ctx.moveTo(SX(pts[0][0]), SY(pts[0][1]));
        for (var pj = 1; pj < pts.length; pj++) {
          ctx.lineTo(SX(pts[pj][0]), SY(pts[pj][1]));
        }
      }
      ctx.stroke();
    }

    /* 舱室外装甲耦合套环 */
    ctx.fillStyle = collarColor;
    var collarPad = 0.96;
    for (var rj = 0; rj < M.rooms.length; rj++) {
      var rm = M.rooms[rj];
      var mrc = rm.rect;
      if (!mrc) continue;
      var mcx = mrc[0] + mrc[2] * 0.5;
      var mcy = mrc[1] + mrc[3] * 0.5;
      var mpoly = rm.poly || [
        [mrc[0], mrc[1]], [mrc[0] + mrc[2], mrc[1]],
        [mrc[0] + mrc[2], mrc[1] + mrc[3]], [mrc[0], mrc[1] + mrc[3]]
      ];
      ctx.beginPath();
      for (var vk = 0; vk < mpoly.length; vk++) {
        var mdx = mpoly[vk][0] - mcx;
        var mdy = mpoly[vk][1] - mcy;
        var mlen = Math.hypot(mdx, mdy) || 1;
        var px = SX(mpoly[vk][0] + (mdx / mlen) * collarPad);
        var py = SY(mpoly[vk][1] + (mdy / mlen) * collarPad);
        if (vk === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    /* 3. 关闭阴影，勾勒哑光黄铜耦合镶边（呼应 base-lit.webp 与 space-bg.webp 工业配色） */
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = Math.max(1.2, s * 0.075);

    for (var rk = 0; rk < M.rooms.length; rk++) {
      var r2 = M.rooms[rk];
      var r2c = r2.rect;
      if (!r2c) continue;
      var c2x = r2c[0] + r2c[2] * 0.5;
      var c2y = r2c[1] + r2c[3] * 0.5;
      var p2 = r2.poly || [
        [r2c[0], r2c[1]], [r2c[0] + r2c[2], r2c[1]],
        [r2c[0] + r2c[2], r2c[1] + r2c[3]], [r2c[0], r2c[1] + r2c[3]]
      ];
      ctx.beginPath();
      for (var vm = 0; vm < p2.length; vm++) {
        var d2x = p2[vm][0] - c2x;
        var d2y = p2[vm][1] - c2y;
        var l2 = Math.hypot(d2x, d2y) || 1;
        var qx = SX(p2[vm][0] + (d2x / l2) * collarPad);
        var qy = SY(p2[vm][1] + (d2y / l2) * collarPad);
        if (vm === 0) ctx.moveTo(qx, qy);
        else ctx.lineTo(qx, qy);
      }
      ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  /* 尽早启动异步预加载，确保首次进入大厅或直接对局时立即可用 */
  ensureImage();

  global.SKHullBg = {
    SRC: SRC,
    getImage: getImage,
    isReady: isReady,
    drawBackground: drawBackground,
    drawCouplingFrame: drawCouplingFrame
  };
})(typeof window !== 'undefined' ? window : globalThis);

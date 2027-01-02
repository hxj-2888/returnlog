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

  var SRC = (global.SKRelease && global.SKRelease.mapId === 'map2')
    ? 'assets/scene/v4/space-bg-map2.webp'
    : 'assets/scene/v4/space-bg.webp';
  var _cache = Object.create(null);

  /* 按 src 键控的图片缓存表：每张背景只加载一次；加载失败记录 error 状态，绘制时无缝回退默认 SRC */
  function loadSrc(src) {
    var key = (typeof src === 'string' && src) ? src : SRC;
    if (_cache[key]) return _cache[key];
    if (typeof Image === 'undefined') {
      _cache[key] = null;
      return null;
    }
    var rec = { img: new Image(), state: 'loading' };
    _cache[key] = rec;
    rec.img.onload = function () {
      rec.state = (rec.img && rec.img.naturalWidth > 0) ? 'ready' : 'error';
    };
    rec.img.onerror = function () {
      rec.state = 'error';
    };
    rec.img.src = key;
    return rec;
  }

  function readyImg(src) {
    var key = (typeof src === 'string' && src) ? src : SRC;
    var rec = _cache[key];
    if (rec && rec.state === 'ready' && rec.img && rec.img.complete && rec.img.naturalWidth > 0) return rec.img;
    return null;
  }

  function ensureImage() {
    var rec = loadSrc(SRC);
    return rec ? rec.img : null;
  }

  function isReady(src) {
    return !!readyImg(src || SRC);
  }

  function getImage(src) {
    var rec = loadSrc(src || SRC);
    return rec ? rec.img : null;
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
   *   src: 背景图路径（默认 SRC 兜底；可按地图传 Map 2 近景）
   *   scaleMul: 缩放覆盖倍数（默认 1.10）
   *   parallax: 视差系数（默认 0.95）
   *   maxShiftRatio: 最大平移比例（默认 0.048）
   *   img: 可选外部已预加载 Image（如 lobby-walk 预加载管线传入）
   */
  function drawBackground(ctx, opts) {
    if (!ctx || !opts) return false;
    var W = opts.width || global.innerWidth || 1280;
    var H = opts.height || global.innerHeight || 720;

    var wantSrc = (typeof opts.src === 'string' && opts.src) ? opts.src : SRC;
    loadSrc(wantSrc);
    loadSrc(SRC);
    var im = (opts.img && opts.img.complete && opts.img.naturalWidth > 0) ? opts.img : readyImg(wantSrc);
    /* 平滑兜底：目标背景尚未加载完成或加载失败时，无缝改用默认远景，等待期间与缺失时均不黑屏 */
    if (!im && wantSrc !== SRC) im = readyImg(SRC);

    /* 实体深钢蓝底色兜底，永不露纯黑太空虚空 */
    ctx.fillStyle = opts.blackout ? SKPal.n950 : SKPal.n800;
    ctx.fillRect(0, 0, W, H);

    if (!im || !im.complete || im.naturalWidth <= 0) return false;

    var iw = im.naturalWidth;
    var ih = im.naturalHeight;
    var scaleMul = (typeof opts.scaleMul === 'number' && isFinite(opts.scaleMul) && opts.scaleMul > 0) ? opts.scaleMul : 1.10;
    var sc = Math.max(W / iw, H / ih) * scaleMul;
    var bw = iw * sc;
    var bh = ih * sc;
    var pFactor = (typeof opts.parallax === 'number' && isFinite(opts.parallax)) ? opts.parallax : 0.95;
    var shiftRatio = (typeof opts.maxShiftRatio === 'number' && isFinite(opts.maxShiftRatio) && opts.maxShiftRatio >= 0) ? opts.maxShiftRatio : 0.048;
    var bwCenter = (opts.boundsW || 98) * 0.5;
    var bhCenter = (opts.boundsH || 82) * 0.5;
    var cx = typeof opts.camX === 'number' ? opts.camX : bwCenter;
    var cy = typeof opts.camY === 'number' ? opts.camY : bhCenter;

    var maxPx = bw * shiftRatio;
    var maxPy = bh * shiftRatio;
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
   * 对单条走廊折线生成单一顺时针闭合多边形（世界坐标）。
   * - 仅在首尾入舱口（i === 0 起点、i === nSeg - 1 终点）向外延伸 endExtend（默认 0.85 米）；
   * - 中间折点严禁直伸，改用左右偏移线的精确 miter 斜接交点（miterLimit = halfW * 1.65），
   *   彻底消除 c2 (45°) / c11 (123.7°) 折角尖耳与外围岩体穿出。
   */
  function buildCorridorPoly(pts, halfW, endExtend) {
    if (!pts || pts.length < 2) return [];
    var ext = typeof endExtend === 'number' ? endExtend : 0.85;
    var nSeg = pts.length - 1;
    var segs = [];
    for (var i = 0; i < nSeg; i++) {
      var ax = pts[i][0], ay = pts[i][1];
      var bx = pts[i + 1][0], by = pts[i + 1][1];
      var dx = bx - ax, dy = by - ay;
      var len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      var ux = dx / len, uy = dy / len;
      /* 世界坐标系 Y 向下：右侧法线 n = (-uy, ux)，左侧（偏北）法线 -n = (uy, -ux) */
      segs.push({ a: [ax, ay], b: [bx, by], ux: ux, uy: uy, nx: -uy, ny: ux });
    }
    if (!segs.length) return [];

    var miterLimit = halfW * 1.65;
    var leftPts = [];
    var rightPts = [];

    function intersectOffset(sA, sB, sign) {
      var px = sA.b[0], py = sA.b[1];
      var ax = px + sA.nx * halfW * sign;
      var ay = py + sA.ny * halfW * sign;
      var bx = px + sB.nx * halfW * sign;
      var by = py + sB.ny * halfW * sign;
      var det = sA.ux * sB.uy - sA.uy * sB.ux;
      var ix, iy;
      if (Math.abs(det) < 1e-6) {
        var mnx = (sA.nx + sB.nx) * 0.5;
        var mny = (sA.ny + sB.ny) * 0.5;
        var ml = Math.hypot(mnx, mny) || 1;
        ix = px + (mnx / ml) * halfW * sign;
        iy = py + (mny / ml) * halfW * sign;
      } else {
        var t = ((bx - ax) * sB.uy - (by - ay) * sB.ux) / det;
        ix = ax + t * sA.ux;
        iy = ay + t * sA.uy;
      }
      var ddx = ix - px, ddy = iy - py;
      var dist = Math.hypot(ddx, ddy);
      if (dist > miterLimit && dist > 1e-6) {
        var k = miterLimit / dist;
        ix = px + ddx * k;
        iy = py + ddy * k;
      }
      return [ix, iy];
    }

    var s0 = segs[0];
    var p0x = s0.a[0] - s0.ux * ext;
    var p0y = s0.a[1] - s0.uy * ext;
    leftPts.push([p0x - s0.nx * halfW, p0y - s0.ny * halfW]);
    rightPts.push([p0x + s0.nx * halfW, p0y + s0.ny * halfW]);

    for (var j = 0; j < segs.length - 1; j++) {
      leftPts.push(intersectOffset(segs[j], segs[j + 1], -1));
      rightPts.push(intersectOffset(segs[j], segs[j + 1], 1));
    }

    var sL = segs[segs.length - 1];
    var pEx = sL.b[0] + sL.ux * ext;
    var pEy = sL.b[1] + sL.uy * ext;
    leftPts.push([pEx - sL.nx * halfW, pEy - sL.ny * halfW]);
    rightPts.push([pEx + sL.nx * halfW, pEy + sL.ny * halfW]);

    var poly = leftPts.slice();
    for (var r = rightPts.length - 1; r >= 0; r--) {
      poly.push(rightPts[r]);
    }
    return poly;
  }

  function tracePolyPath(ctx, poly, SX, SY, offX, offY) {
    if (!poly || poly.length < 3) return;
    var ox = offX || 0, oy = offY || 0;
    ctx.moveTo(SX(poly[0][0]) + ox, SY(poly[0][1]) + oy);
    for (var i = 1; i < poly.length; i++) {
      ctx.lineTo(SX(poly[i][0]) + ox, SY(poly[i][1]) + oy);
    }
    ctx.closePath();
  }

  /**
   * 描绘全船（11 舱室 + 全部走廊）紧致裁剪路径：
   * - 舱室按 12° 俯角非对称紧致外扩：侧/南 +0.46 米、北墙额外 +0.14 米；
   * - 走廊侧扩收紧至 +0.26 米，首尾延伸 0.85 米，中间折点 miter 斜接。
   */
  function traceShipClipPath(ctx, M, SX, SY, opts) {
    if (!ctx || !M || !SX || !SY) return;
    var o = opts || {};
    var roomPad = typeof o.roomPad === 'number' ? o.roomPad : 0.46;
    var roomNorthExtra = typeof o.roomNorthExtra === 'number' ? o.roomNorthExtra : 0.14;
    var corrPad = typeof o.corrPad === 'number' ? o.corrPad : 0.26;
    var endExtend = typeof o.endExtend === 'number' ? o.endExtend : 0.85;
    var offX = o.offsetX || 0;
    var offY = o.offsetY || 0;

    ctx.beginPath();
    if (M.rooms) {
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
          var vx = poly[vi][0], vy = poly[vi][1];
          var dx = vx - rcx, dy = vy - rcy;
          var dlen = Math.hypot(dx, dy) || 1;
          var wx = vx + (dx / dlen) * roomPad;
          var wy = vy + (dy / dlen) * roomPad + (dy < -1e-3 ? -roomNorthExtra : 0);
          var px = SX(wx) + offX;
          var py = SY(wy) + offY;
          if (vi === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }
    if (M.corridors) {
      var defCW = (M.scale && M.scale.corridor_w) || 3.2;
      for (var ci = 0; ci < M.corridors.length; ci++) {
        var cor = M.corridors[ci];
        if (!cor.pts || cor.pts.length < 2) continue;
        var halfW = (cor.w || defCW) * 0.5 + corrPad;
        var cpoly = buildCorridorPoly(cor.pts, halfW, endExtend);
        tracePolyPath(ctx, cpoly, SX, SY, offX, offY);
      }
    }
  }

  /**
   * 仅描绘全部走廊的闭合路径（供走廊暗图切换与内壁 AO 复用）。
   */
  function traceCorridorsPath(ctx, M, SX, SY, pad, endExt) {
    if (!ctx || !M || !M.corridors || !SX || !SY) return;
    var p = typeof pad === 'number' ? pad : 0;
    var e = typeof endExt === 'number' ? endExt : 0.85;
    var defCW = (M.scale && M.scale.corridor_w) || 3.2;
    ctx.beginPath();
    for (var ci = 0; ci < M.corridors.length; ci++) {
      var cor = M.corridors[ci];
      if (!cor.pts || cor.pts.length < 2) continue;
      var halfW = (cor.w || defCW) * 0.5 + p;
      var cpoly = buildCorridorPoly(cor.pts, halfW, e);
      tracePolyPath(ctx, cpoly, SX, SY, 0, 0);
    }
  }

  /**
   * 船体 2.5D 南向厚度挤出与深空接触落影（在 base-lit 裁剪之前调用）：
   * 沿紧致船体与走廊轮廓向南 (+Y) 挤出深冷钢实体船壳下沿与柔和落影，消除纸片贴图浮空感。
   */
  function drawShipUndercut(ctx, M, SX, SY, scale, isBlackout) {
    if (!ctx || !M || !SX || !SY) return;
    var s = scale || 24;
    var extrudeY = Math.max(4, s * 0.34);
    var hullColor = isBlackout ? SKPal.n900 : SKPal.n750;
    var rimColor = isBlackout ? 'rgba(42, 58, 80, 0.32)' : 'rgba(76, 102, 134, 0.42)';

    ctx.save();
    /* 1. 柔和深空接触落影 + 实体船壳下沿 */
    ctx.shadowColor = 'rgba(3, 6, 12, 0.58)';
    ctx.shadowBlur = Math.max(8, s * 0.48);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, s * 0.16);
    ctx.fillStyle = hullColor;
    traceShipClipPath(ctx, M, SX, SY, { offsetY: extrudeY });
    ctx.fill();

    /* 2. 中段实体衔接（防止大缩放时上沿与下沿产生缝隙） */
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    traceShipClipPath(ctx, M, SX, SY, { offsetY: extrudeY * 0.5 });
    ctx.fill();

    /* 3. 外沿极细冷钢收口线 */
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.lineJoin = 'round';
    traceShipClipPath(ctx, M, SX, SY, { offsetY: extrudeY });
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 走廊内壁环境光遮蔽（AO）与纵深压暗（在 base-lit 绘制之后调用）：
   * 裁剪到走廊净空内部，沿左右两侧墙根向内绘制柔和 AO 渐变带（北侧峰值 0.36、南侧 0.22，深度 ~0.4 米），
   * 让走廊地面自然下沉于两侧立体墙面之间。
   */
  function drawCorridorRealism(ctx, M, SX, SY, scale, isBlackout) {
    if (!ctx || !M || !M.corridors || !SX || !SY) return;
    var defCW = (M.scale && M.scale.corridor_w) || 3.2;
    var dimK = isBlackout ? 0.72 : 1.0;

    var VW = global.innerWidth || 1280, VH = global.innerHeight || 720, VPAD = 340;
    ctx.save();
    traceCorridorsPath(ctx, M, SX, SY, 0, 0.45);
    ctx.clip();

    for (var ci = 0; ci < M.corridors.length; ci++) {
      var cor = M.corridors[ci];
      var pts = cor.pts;
      if (!pts || pts.length < 2) continue;
      var cwHalf = (cor.w || defCW) * 0.5;
      var aoDepth = Math.min(cwHalf * 0.85, 0.42);
      var tFrac = Math.min(0.48, aoDepth / (cwHalf * 2));

      for (var pj = 0; pj < pts.length - 1; pj++) {
        var ax = pts[pj][0], ay = pts[pj][1];
        var bx = pts[pj + 1][0], by = pts[pj + 1][1];
        var dx = bx - ax, dy = by - ay;
        var len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;
        var ux = dx / len, uy = dy / len;
        var nx = -uy, ny = ux; /* +n 右侧，-n 左侧 */
        var padEnd = 0.12;
        var x1 = ax - ux * padEnd, y1 = ay - uy * padEnd;
        var x2 = bx + ux * padEnd, y2 = by + uy * padEnd;
        /* 屏幕外走廊段直接跳过（裁剪区外零像素差异） */
        var sxA = SX(x1), syA = SY(y1), sxB = SX(x2), syB = SY(y2);
        var cHalf = cwHalf * scale + VPAD;
        var minSX = Math.min(sxA, sxB) - cHalf, maxSX = Math.max(sxA, sxB) + cHalf;
        var minSY = Math.min(syA, syB) - cHalf, maxSY = Math.max(syA, syB) + cHalf;
        if (maxSX < 0 || minSX > VW || maxSY < 0 || minSY > VH) continue;

        /* 判定哪一侧墙根更靠北（Y 更小），北墙根 AO 峰值 0.36，南墙根 0.22 */
        var peakLeft, peakRight;
        if (ny > 0.15) {
          peakLeft = 0.36 * dimK;  /* -n 偏北 */
          peakRight = 0.22 * dimK; /* +n 偏南 */
        } else if (ny < -0.15) {
          peakLeft = 0.22 * dimK;  /* -n 偏南 */
          peakRight = 0.36 * dimK; /* +n 偏北 */
        } else {
          peakLeft = 0.29 * dimK;
          peakRight = 0.25 * dimK;
        }

        var mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
        var gx0 = SX(mx - nx * cwHalf), gy0 = SY(my - ny * cwHalf);
        var gx1 = SX(mx + nx * cwHalf), gy1 = SY(my + ny * cwHalf);
        var grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
        grad.addColorStop(0, 'rgba(4, 8, 15, ' + peakLeft.toFixed(3) + ')');
        grad.addColorStop(tFrac, 'rgba(4, 8, 15, 0)');
        grad.addColorStop(1 - tFrac, 'rgba(4, 8, 15, 0)');
        grad.addColorStop(1, 'rgba(4, 8, 15, ' + peakRight.toFixed(3) + ')');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(SX(x1 - nx * cwHalf), SY(y1 - ny * cwHalf));
        ctx.lineTo(SX(x2 - nx * cwHalf), SY(y2 - ny * cwHalf));
        ctx.lineTo(SX(x2 + nx * cwHalf), SY(y2 + ny * cwHalf));
        ctx.lineTo(SX(x1 + nx * cwHalf), SY(y1 + ny * cwHalf));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* 尽早启动默认远景预加载，确保首次进入大厅或直接对局时立即可用 */
  loadSrc(SRC);

  global.SKHullBg = {
    SRC: SRC,
    getImage: getImage,
    isReady: isReady,
    drawBackground: drawBackground,
    buildCorridorPoly: buildCorridorPoly,
    traceShipClipPath: traceShipClipPath,
    traceCorridorsPath: traceCorridorsPath,
    drawShipUndercut: drawShipUndercut,
    drawCorridorRealism: drawCorridorRealism
  };
})(typeof window !== 'undefined' ? window : globalThis);

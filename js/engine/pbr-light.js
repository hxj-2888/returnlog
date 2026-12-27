/* =============================================================
 * SKPbrLight · 2.5D 立体轮廓投射阴影 + 顶光体积明暗引擎（100% file:// 安全）
 * -------------------------------------------------------------
 * 约束：
 *   · 绝不使用 getImageData()（file:// 下无 SecurityError）
 *   · 绝不在主画布画矩形阴影/暗角（彻底杜绝脚旁黑幕）
 *   · 离屏 source-in 生成实时人形轮廓斜拉投影（迈腿摆臂 1:1 同步）
 *   · 离屏 source-atop 在角色自身像素内部叠加顶光与背光阴影（零溢出）
 * ============================================================= */
(function (global) {
  'use strict';

  /* 复用离屏缓冲（零每帧 GC） */
  var _shC = null, _shCtx = null;
  var _litC = null, _litCtx = null;

  function ensureBuf(w, h) {
    var bw = Math.max(64, Math.min(256, Math.ceil(w * 1.4)));
    var bh = Math.max(64, Math.min(256, Math.ceil(h * 1.4)));
    if (!_shC) {
      _shC = document.createElement('canvas');
      _shCtx = _shC.getContext('2d');
      _litC = document.createElement('canvas');
      _litCtx = _litC.getContext('2d');
    }
    if (_shC.width !== bw || _shC.height !== bh) {
      _shC.width = bw; _shC.height = bh;
      _litC.width = bw; _litC.height = bh;
    }
    return { w: bw, h: bh };
  }

  /* 1. 真实人形轮廓投影 + 紧实鞋底 Contact AO + 角色内部立体明暗 */
  function drawVolumetricCrew(ctx, im, col, row, footX, footY, w, h, opts) {
    if (!im || !im.complete || !im.naturalWidth) return;
    opts = opts || {};
    var s = opts.scale || 36;
    var bob = opts.bob || 0;
    var stride = opts.stride || 0;
    var alpha = opts.alpha != null ? opts.alpha : 1;
    var cols = opts.cols || 4;
    var fw = im.naturalWidth / cols, fh = im.naturalHeight / 5;
    var skewX = opts.skewX != null ? opts.skewX : 0.42;
    var shadowAlpha = opts.shadowAlpha != null ? opts.shadowAlpha : 0.50;

    var buf = ensureBuf(w, h);
    var bw = buf.w, bh = buf.h;

    /* ---- A. 离屏生成当前帧的真实人形轮廓投影（含脚实头虚渐隐） ---- */
    _shCtx.clearRect(0, 0, bw, bh);
    _shCtx.globalCompositeOperation = 'source-over';
    _shCtx.drawImage(im, col * fw, row * fh, fw, fh, 0, 0, bw, bh);
    _shCtx.globalCompositeOperation = 'source-in';
    _shCtx.fillStyle = '#03060d';
    _shCtx.fillRect(0, 0, bw, bh);
    /* 阴影由脚底向头顶远处渐隐：近脚实黑、远处柔和 */
    _shCtx.globalCompositeOperation = 'destination-in';
    var fadeG = _shCtx.createLinearGradient(0, bh * 0.94, 0, bh * 0.04);
    fadeG.addColorStop(0, 'rgba(0,0,0,1)');
    fadeG.addColorStop(0.62, 'rgba(0,0,0,0.82)');
    fadeG.addColorStop(1, 'rgba(0,0,0,0.28)');
    _shCtx.fillStyle = fadeG;
    _shCtx.fillRect(0, 0, bw, bh);
    _shCtx.globalCompositeOperation = 'source-over';

    /* ---- B. 离屏生成带强烈顶光/背光立体明暗的角色本体（100% 裁剪在角色像素内） ---- */
    _litCtx.clearRect(0, 0, bw, bh);
    _litCtx.globalCompositeOperation = 'source-over';
    _litCtx.drawImage(im, col * fw, row * fh, fw, fh, 0, 0, bw, bh);
    /* B1. 右下背光面与脚踝立体深影压实（source-atop，绝不溢出地板） */
    _litCtx.globalCompositeOperation = 'source-atop';
    var shadeG = _litCtx.createLinearGradient(bw * 0.14, bh * 0.06, bw * 0.88, bh * 0.94);
    shadeG.addColorStop(0, 'rgba(255,255,255,0)');
    shadeG.addColorStop(0.45, 'rgba(14,22,38,0.16)');
    shadeG.addColorStop(0.78, 'rgba(8,14,26,0.38)');
    shadeG.addColorStop(1, 'rgba(4,8,16,0.58)');
    _litCtx.fillStyle = shadeG;
    _litCtx.fillRect(0, 0, bw, bh);
    /* B2. 头顶/左上肩强顶光高光（拉出 60° 高俯视头肩体积感） */
    var topRim = _litCtx.createRadialGradient(bw * 0.38, bh * 0.15, bw * 0.03, bw * 0.42, bh * 0.22, bw * 0.48);
    topRim.addColorStop(0, 'rgba(225,244,255,0.32)');
    topRim.addColorStop(0.55, 'rgba(165,215,250,0.10)');
    topRim.addColorStop(1, 'rgba(0,0,0,0)');
    _litCtx.fillStyle = topRim;
    _litCtx.fillRect(0, 0, bw, bh);
    _litCtx.globalCompositeOperation = 'source-over';

    ctx.save();

    /* ---- 1. 主画布绘制高存在感真实人形斜拉长投影（统一左上主顶光 → 往右下方投射） ---- */
    ctx.save();
    ctx.globalAlpha = alpha * Math.max(0.66, shadowAlpha);
    /* 固定以左上主顶光为主轴（+0.56 右下斜拉），再叠加局部圆桌微偏移，避免正下方影子缩成竖条 */
    var effSkew = 0.56 + (skewX || 0) * 0.25;
    var castScaleY = -(opts.scaleY != null ? Math.max(0.48, opts.scaleY * 1.45) : 0.52);
    var castSkew = -Math.max(-0.85, Math.min(0.85, effSkew));
    ctx.translate(footX, footY + 0.03 * s);
    ctx.transform(1, 0, castSkew, castScaleY, 0, 0);
    if (ctx.filter !== undefined) ctx.filter = 'blur(1.1px)';
    ctx.drawImage(_shC, 0, 0, bw, bh, -w * 0.5, -h * 0.88, w, h);
    if (ctx.filter !== undefined) ctx.filter = 'none';
    ctx.restore();

    /* ---- 2. 紧贴鞋底的高实度 Contact AO（彻底钉实双脚，杜绝漂浮感） ---- */
    var aoR = (opts.aoRadius || (w * 0.40)) * (1 - stride * 0.05);
    var aoG = ctx.createRadialGradient(footX + 0.06 * s, footY + 0.02 * s, aoR * 0.05, footX + 0.06 * s, footY + 0.02 * s, aoR);
    aoG.addColorStop(0, 'rgba(1, 3, 8, 0.88)');
    aoG.addColorStop(0.48, 'rgba(2, 5, 12, 0.52)');
    aoG.addColorStop(1, 'rgba(2, 5, 12, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = aoG;
    ctx.translate(footX + 0.06 * s, footY + 0.02 * s);
    ctx.scale(1.18, 0.42);
    ctx.beginPath();
    ctx.arc(0, 0, aoR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* ---- 3. 主画布绘制带立体明暗的角色本体 ---- */
    ctx.globalAlpha = alpha;
    ctx.drawImage(_litC, 0, 0, bw, bh, footX - w * 0.5, footY - h * 0.86 + bob, w, h);

    ctx.restore();
  }

  /* 2. 写实舱室顶光池与断电应急红光 */
  var ROOM_LIGHTS = {
    bridge:    { r: 120, g: 205, b: 245, a: 0.14, warm: [245, 200, 120, 0.11] },
    ecosys:    { r: 72,  g: 225, b: 148, a: 0.15 },
    airlock:   { r: 135, g: 210, b: 245, a: 0.14, warm: [240, 180, 88, 0.08] },
    engine:    { r: 245, g: 145, b: 68,  a: 0.18 },
    power:     { r: 240, g: 165, b: 78,  a: 0.16 },
    med:       { r: 175, g: 235, b: 245, a: 0.15 },
    cam:       { r: 95,  g: 185, b: 245, a: 0.14 },
    armory:    { r: 145, g: 190, b: 230, a: 0.13 },
    warehouse: { r: 225, g: 180, b: 115, a: 0.12 },
    transit:   { r: 220, g: 195, b: 145, a: 0.13 },
    fun:       { r: 195, g: 115, b: 235, a: 0.14 }
  };

  function drawRoomAtmosphere(ctx, mapData, litMap, isBlackout, sxFn, syFn, s, T) {
    if (!mapData || !mapData.rooms) return;
    var W = global.innerWidth, H = global.innerHeight;
    ctx.save();
    for (var i = 0; i < mapData.rooms.length; i++) {
      var r = mapData.rooms[i];
      var cx = sxFn(r.rect[0] + r.rect[2] * 0.5);
      var cy = syFn(r.rect[1] + r.rect[3] * 0.5);
      var rad = Math.max(r.rect[2], r.rect[3]) * 0.62 * s;
      if (cx + rad < 0 || cx - rad > W || cy + rad < 0 || cy - rad > H) continue;

      var isLit = !isBlackout && (!litMap || !!litMap[r.id]);
      if (isLit) {
        var cfg = ROOM_LIGHTS[r.id] || { r: 160, g: 210, b: 245, a: 0.12 };
        ctx.globalCompositeOperation = 'screen';
        var g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        g.addColorStop(0, 'rgba(' + cfg.r + ',' + cfg.g + ',' + cfg.b + ',' + cfg.a.toFixed(3) + ')');
        g.addColorStop(0.55, 'rgba(' + cfg.r + ',' + cfg.g + ',' + cfg.b + ',' + (cfg.a * 0.35).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();

        if (cfg.warm) {
          var wg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad * 0.42);
          wg.addColorStop(0, 'rgba(' + cfg.warm[0] + ',' + cfg.warm[1] + ',' + cfg.warm[2] + ',' + cfg.warm[3] + ')');
          wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (isBlackout) {
        var redPulse = 0.06 + 0.05 * Math.sin(T * 2.8 + i);
        ctx.globalCompositeOperation = 'screen';
        var rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad * 0.55);
        rg.addColorStop(0, 'rgba(220, 48, 38,' + redPulse.toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* 3. 写实手电筒体积光锥 */
  function drawFlashlightBeam(ctx, sx, sy, aimAng, radPx, spanRad) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(sx, sy);
    ctx.rotate(aimAng);

    var outer = ctx.createRadialGradient(0, 0, radPx * 0.04, 0, 0, radPx);
    outer.addColorStop(0, 'rgba(255, 244, 214, 0.24)');
    outer.addColorStop(0.35, 'rgba(195, 232, 255, 0.12)');
    outer.addColorStop(0.78, 'rgba(120, 190, 235, 0.04)');
    outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radPx, -spanRad * 0.52, spanRad * 0.52);
    ctx.closePath();
    ctx.fill();

    var core = ctx.createRadialGradient(0, 0, 2, 0, 0, radPx * 0.72);
    core.addColorStop(0, 'rgba(255, 250, 232, 0.22)');
    core.addColorStop(0.5, 'rgba(220, 240, 255, 0.07)');
    core.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radPx * 0.72, -spanRad * 0.24, spanRad * 0.24);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  global.SKPbrLight = Object.freeze({
    drawVolumetricCrew: drawVolumetricCrew,
    drawRoomAtmosphere: drawRoomAtmosphere,
    drawFlashlightBeam: drawFlashlightBeam
  });
})(window);

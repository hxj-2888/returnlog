/* =============================================================
 * SKPbrLight · 2.5D 写实明暗光照与贴地阴影融合引擎（100% file:// 安全）
 * -------------------------------------------------------------
 * 约束：
 *   · 绝不使用 getImageData()（file:// 协议下会触发 SecurityError 被静默跳过）
 *   · 绝不给 2D 角色加硬白描边（避免放大抠图贴纸感）
 *   · 纯 Canvas 硬件合成：柔和贴地接触暗影 + 极柔和自然投影 + 舱室写实色温光池 + 手电体积光束
 * ============================================================= */
(function (global) {
  'use strict';

  /* 1. 干净柔和的 2.5D 角色贴地绘制（零白边、零黑剪纸、file:// 与 http:// 表现完全一致） */
  function drawVolumetricCrew(ctx, im, col, row, footX, footY, w, h, opts) {
    if (!im || !im.complete || !im.naturalWidth) return;
    opts = opts || {};
    var s = opts.scale || 36;
    var bob = opts.bob || 0;
    var stride = opts.stride || 0;
    var alpha = opts.alpha != null ? opts.alpha : 1;
    var cols = opts.cols || 4;
    var fw = im.naturalWidth / cols, fh = im.naturalHeight / 5;

    ctx.save();
    /* A. 柔和方向偏移地影（无锐边剪纸，自然融入地板材质） */
    var shOffX = (opts.skewX != null ? opts.skewX : 0.35) * 0.28 * s;
    var shR = (opts.aoRadius || (w * 0.42)) * (1 - stride * 0.06);
    var shG = ctx.createRadialGradient(footX + shOffX, footY + 0.05 * s, shR * 0.05, footX + shOffX, footY + 0.05 * s, shR * 1.35);
    shG.addColorStop(0, 'rgba(2, 5, 10, 0.42)');
    shG.addColorStop(0.55, 'rgba(2, 5, 10, 0.16)');
    shG.addColorStop(1, 'rgba(2, 5, 10, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = shG;
    ctx.translate(footX + shOffX, footY + 0.05 * s);
    ctx.scale(1.15, 0.40);
    ctx.beginPath();
    ctx.arc(0, 0, shR * 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* B. 紧贴鞋底的 Contact AO（让双脚自然踩实钢板） */
    var aoR = (opts.aoRadius || (w * 0.32)) * (1 - stride * 0.08);
    var aoG = ctx.createRadialGradient(footX, footY + 0.02 * s, aoR * 0.05, footX, footY + 0.02 * s, aoR);
    aoG.addColorStop(0, 'rgba(1, 3, 7, 0.68)');
    aoG.addColorStop(0.55, 'rgba(2, 5, 10, 0.26)');
    aoG.addColorStop(1, 'rgba(2, 5, 10, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = aoG;
    ctx.translate(footX, footY + 0.02 * s);
    ctx.scale(1, 0.34);
    ctx.beginPath();
    ctx.arc(0, 0, aoR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* C. 角色本体（原图清晰绘制，绝不加假白边） */
    ctx.globalAlpha = alpha;
    ctx.drawImage(im, col * fw, row * fh, fw, fh, footX - w * 0.5, footY - h * 0.86 + bob, w, h);

    /* D. 脚踝底部柔和暗角压实（使用 multiply 让双脚融入地板环境阴影，file:// 100% 安全） */
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    var footShade = ctx.createLinearGradient(0, footY - h * 0.26 + bob, 0, footY + 0.04 * s);
    footShade.addColorStop(0, 'rgba(255, 255, 255, 1)');
    footShade.addColorStop(1, 'rgba(130, 145, 168, 1)');
    ctx.fillStyle = footShade;
    ctx.fillRect(footX - w * 0.36, footY - h * 0.26 + bob, w * 0.72, h * 0.30);
    ctx.restore();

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

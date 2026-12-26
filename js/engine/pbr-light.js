/* =============================================================
 * SKPbrLight · 2.5D 写实材质光影与 3D 体积法线人物引擎
 * -------------------------------------------------------------
 * 职责：
 *   1. 3D 体积法线人物重光烘焙（Sprite Volumetric Relighting）：
 *      对 4x5 船员精灵表逐帧逐像素计算 3D 圆柱/球面体积法线 + 表面凹凸梯度，
 *      实时烘焙 Lambert 立体明暗 + Blinn-Phong 护甲高光 + 菲涅尔边缘轮廓光 + 脚底 Height AO，
 *      彻底消除 2D 平光纸片贴图感（离屏一次性烘焙缓存，运行期 0 GC）。
 *   2. 柔焦物理衰减投影（Soft-Falloff Projected Shadow）：
 *      离屏生成模糊 + 脚实头虚渐变衰减剪影表，告别锐边黑剪纸。
 *   3. 写实舱室环境光池与手电筒体积光束（Volumetric Pools & Flashlight）：
 *      按各舱室真实功能色温打顶光池与局部金属反光，暗舱/断电时拉大真实明暗反差。
 * ============================================================= */
(function (global) {
  'use strict';

  var relitCache = {};
  var softShadowCache = {};

  /* 1. 逐像素 3D 体积法线重光烘焙（每个精灵图只算一次，永久缓存） */
  function getVolumetricSheet(im) {
    if (!im || !im.complete || !im.naturalWidth) return null;
    var key = im.src || 'inline';
    if (relitCache[key]) return relitCache[key];
    try {
      var W = im.naturalWidth, H = im.naturalHeight;
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      var imgData = g.getImageData(0, 0, W, H);
      var d = imgData.data;

      var cols = 4, rows = 5;
      var fw = W / cols, fh = H / rows;

      /* 主顶斜光源方向（左上高空 55° 俯射，严格匹配飞船 2.5D 顶灯视角） */
      var lx = -0.34, ly = -0.58, lz = 0.74;
      var ll = Math.hypot(lx, ly, lz);
      lx /= ll; ly /= ll; lz /= ll;
      /* 视角半程向量（用于 Blinn-Phong 护甲/头盔高光） */
      var hx = lx, hy = ly, hz = lz + 1.0;
      var hl = Math.hypot(hx, hy, hz);
      hx /= hl; hy /= hl; hz /= hl;

      /* 逐帧处理：先找每帧有效像素包围盒，再按真实局部坐标计算 3D 圆柱/球面法线 */
      for (var r = 0; r < rows; r++) {
        var y0 = Math.floor(r * fh), y1 = Math.floor((r + 1) * fh);
        for (var col = 0; col < cols; col++) {
          var x0 = Math.floor(col * fw), x1 = Math.floor((col + 1) * fw);
          var minX = x1, maxX = x0, minY = y1, maxY = y0;
          for (var py = y0; py < y1; py++) {
            for (var px = x0; px < x1; px++) {
              if (d[(py * W + px) * 4 + 3] > 28) {
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
              }
            }
          }
          if (maxX <= minX || maxY <= minY) continue;
          var bw = maxX - minX, bh = maxY - minY;
          var midX = (minX + maxX) * 0.5;

          for (var py2 = minY; py2 <= maxY; py2++) {
            var v = (py2 - minY) / Math.max(1, bh); /* 0=头顶, 1=鞋底 */
            /* 垂直环境光遮蔽（Height AO）：头顶/双肩亮，下半身与鞋底沉入地板阴影 */
            var heightAO = v < 0.28 ? (1.08 - v * 0.14) : (1.04 - Math.pow((v - 0.28) / 0.72, 1.35) * 0.42);

            for (var px2 = minX; px2 <= maxX; px2++) {
              var idx = (py2 * W + px2) * 4;
              var a = d[idx + 3];
              if (a < 18) continue;

              /* 局部水平归一化坐标 u ∈ [-1, 1] → 构造 3D 圆柱/球面法线 */
              var u = Math.max(-1, Math.min(1, (px2 - midX) / Math.max(1, bw * 0.46)));
              var nx = u * 0.84;
              /* 头部 (v<0.26) 呈球面向上隆起，肩部 (0.26~0.38) 呈斜面受顶光 */
              var ny = v < 0.26 ? ((v - 0.14) * 3.4) : (v < 0.38 ? -0.35 : 0.12);
              var nz2 = Math.max(0.08, 1 - nx * nx - ny * ny * 0.5);
              var nz = Math.sqrt(nz2);
              var nLen = Math.hypot(nx, ny, nz);
              nx /= nLen; ny /= nLen; nz /= nLen;

              /* 检测像素级外轮廓边缘（用于真实菲涅尔轮廓光，而非糊圆圈） */
              var aL = px2 > x0 ? d[(py2 * W + px2 - 1) * 4 + 3] : 0;
              var aR = px2 < x1 - 1 ? d[(py2 * W + px2 + 1) * 4 + 3] : 0;
              var aU = py2 > y0 ? d[((py2 - 1) * W + px2) * 4 + 3] : 0;
              var isTopLeftEdge = (aL < 90 || aU < 90) && v < 0.75;
              var isBackEdge = (aR < 90) && v < 0.85;

              /* Lambert 漫反射（半兰伯特柔和过渡，避免死黑） */
              var ndotl = nx * lx + ny * ly + nz * lz;
              var halfLamb = Math.max(0, ndotl * 0.5 + 0.5);
              var diffuse = (0.48 + 0.66 * Math.pow(halfLamb, 1.25)) * heightAO;

              /* Blinn-Phong 护甲/头盔高光（仅在上半身光泽区域生效） */
              var ndoth = Math.max(0, nx * hx + ny * hy + nz * hz);
              var spec = (v < 0.58) ? Math.pow(ndoth, 18) * 34 : 0;

              /* 轮廓菲涅尔边光（左上迎光冷白青 + 右下背光冷钢压暗） */
              var rimR = 0, rimG = 0, rimB = 0;
              if (isTopLeftEdge) {
                rimR = 26; rimG = 42; rimB = 54;
              } else if (isBackEdge) {
                diffuse *= 0.78;
              }

              /* 压低一点过平的暗部饱和度，叠加冷钢环境反光色温 */
              var rr = d[idx] * diffuse + spec * 0.92 + rimR;
              var gg = d[idx + 1] * diffuse + spec * 0.98 + rimG;
              var bb = d[idx + 2] * (diffuse * 1.03) + spec * 1.08 + rimB;

              d[idx]     = rr > 255 ? 255 : rr < 0 ? 0 : rr;
              d[idx + 1] = gg > 255 ? 255 : gg < 0 ? 0 : gg;
              d[idx + 2] = bb > 255 ? 255 : bb < 0 ? 0 : bb;
            }
          }
        }
      }
      g.putImageData(imgData, 0, 0);
      relitCache[key] = c;
      return c;
    } catch (e) {
      return im;
    }
  }

  /* 2. 柔焦渐变衰减投影表（脚底实、头顶虚，彻底告别锐边黑剪纸） */
  function getSoftShadowSheet(im) {
    if (!im || !im.complete || !im.naturalWidth) return null;
    var key = im.src || 'inline';
    if (softShadowCache[key]) return softShadowCache[key];
    try {
      var W = im.naturalWidth, H = im.naturalHeight;
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var g = c.getContext('2d');
      var cols = 4, rows = 5, fw = W / cols, fh = H / rows;

      /* 先画轻微模糊的纯暗蓝黑剪影 */
      g.save();
      if ('filter' in g) g.filter = 'blur(2.6px)';
      g.drawImage(im, 0, 0);
      g.restore();
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#02050C';
      g.fillRect(0, 0, W, H);

      /* 再用 destination-in 给每帧施加「脚底浓实 → 头顶渐隐」物理衰减遮罩 */
      g.globalCompositeOperation = 'destination-in';
      for (var r = 0; r < rows; r++) {
        var y0 = r * fh;
        var grad = g.createLinearGradient(0, y0, 0, y0 + fh);
        grad.addColorStop(0.0, 'rgba(0,0,0,0.08)');
        grad.addColorStop(0.45, 'rgba(0,0,0,0.52)');
        grad.addColorStop(0.88, 'rgba(0,0,0,1.0)');
        grad.addColorStop(1.0, 'rgba(0,0,0,0.95)');
        g.fillStyle = grad;
        g.fillRect(0, y0, W, fh);
      }
      g.globalCompositeOperation = 'source-over';
      softShadowCache[key] = c;
      return c;
    } catch (e) {
      return null;
    }
  }

  /* 3. 统一 2.5D 立体人物绘制（柔焦衰减长投影 + 双层接触 AO + 3D 体积法线重光本体） */
  function drawVolumetricCrew(ctx, im, col, row, footX, footY, w, h, opts) {
    if (!im || !im.complete || !im.naturalWidth) return;
    opts = opts || {};
    var s = opts.scale || 36;
    var skewX = opts.skewX != null ? opts.skewX : 0.44;
    var scaleY = opts.scaleY != null ? opts.scaleY : 0.34;
    var bob = opts.bob || 0;
    var stride = opts.stride || 0;
    var alpha = opts.alpha != null ? opts.alpha : 1;
    var fw = im.naturalWidth / 4, fh = im.naturalHeight / 5;

    ctx.save();
    /* A. 柔焦物理衰减长投影 */
    var sh = getSoftShadowSheet(im);
    if (sh) {
      ctx.save();
      ctx.globalAlpha = alpha * (opts.shadowAlpha != null ? opts.shadowAlpha : 0.48);
      ctx.translate(footX, footY + 0.04 * s);
      ctx.transform(1, 0, skewX, -scaleY, 0, 0);
      ctx.drawImage(sh, col * fw, row * fh, fw, fh, -w * 0.5, -h * 0.86, w, h);
      ctx.restore();
    }

    /* B. 双层鞋底 Contact AO（彻底焊死在钢地板上） */
    var aoR = (opts.aoRadius || (w * 0.36)) * (1 - stride * 0.08);
    var aoG = ctx.createRadialGradient(footX, footY + 0.03 * s, aoR * 0.08, footX, footY + 0.03 * s, aoR);
    aoG.addColorStop(0, 'rgba(1, 4, 9, 0.72)');
    aoG.addColorStop(0.50, 'rgba(2, 6, 13, 0.34)');
    aoG.addColorStop(1, 'rgba(2, 6, 13, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = aoG;
    ctx.translate(footX, footY + 0.03 * s);
    ctx.scale(1, 0.36);
    ctx.beginPath();
    ctx.arc(0, 0, aoR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* C. 3D 体积法线重光本体（带轻微 2.5D 俯视纵深压实） */
    var vol = getVolumetricSheet(im) || im;
    ctx.globalAlpha = alpha;
    var visH = h * 0.94; /* 6% 俯视纵深压缩，消除正平视拉长纸片感 */
    ctx.drawImage(vol, col * fw, row * fh, fw, fh, footX - w * 0.5, footY - visH * 0.86 + bob, w, visH);

    ctx.restore();
  }

  /* 4. 写实舱室顶光池与氛围光照叠加（让亮舱真正有金属高光与色温层次） */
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
        /* 亮舱：顶部聚光灯池 + 舱室专属材质反光色温（screen 叠加） */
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
        /* 断电：每间舱室角落呼吸式暗红应急警示反光 */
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

  /* 5. 写实手电筒体积光锥（带暖白核心光束 + 边缘冷青散射，不再是一刀切白洞） */
  function drawFlashlightBeam(ctx, sx, sy, aimAng, radPx, spanRad) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(sx, sy);
    ctx.rotate(aimAng);

    /* 外层体积散射光锥 */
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

    /* 内核高光聚束（照在钢板上产生金属高亮感） */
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
    getVolumetricSheet: getVolumetricSheet,
    getSoftShadowSheet: getSoftShadowSheet,
    drawVolumetricCrew: drawVolumetricCrew,
    drawRoomAtmosphere: drawRoomAtmosphere,
    drawFlashlightBeam: drawFlashlightBeam
  });
})(window);

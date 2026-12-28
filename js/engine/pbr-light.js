/* =============================================================
 * SKPbrLight · 物理多光源 2.5D 光影与超清抗糊合成引擎（100% file:// 安全）
 * -------------------------------------------------------------
 * 核心物理原则：
 *   1. 影子方向永远严格背离实际光源（全息台 / 舱室顶灯 / 手电筒光幕），
 *      绝不固定写死往角色背面拖影。
 *   2. 站在顶灯正下方影子自然收短；离光源越远影子沿射线方向自然拉长并柔和衰减；
 *      暗舱/断电无顶灯长影，仅在手电筒光幕扫中时沿光束方向投出实时动态长影。
 *   3. 角色受光面/背光面沿真实入射光向量动态着色，并融入当前舱室灯光的真实色温。
 *   4. 离屏合成强制使用 >=192x288（且适配 DPR）超清缓冲 + high 质量滤波，
 *      彻底杜绝角色缩小时二次降采样发糊。
 * ============================================================= */
(function (global) {
  'use strict';

  var _shC = null, _shCtx = null;
  var _litC = null, _litCtx = null;

  function ensureBufs(w, h, fw, fh) {
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    /* 超清角色本体缓冲：绝不低于 192x288，尽量贴近原图分辨率避免缩小发糊 */
    var litW = Math.min(Math.max(192, Math.ceil(w * dpr * 2)), Math.max(192, Math.ceil(fw)));
    var litH = Math.min(Math.max(288, Math.ceil(h * dpr * 2)), Math.max(288, Math.ceil(fh)));
    /* 投影轮廓缓冲：轻量即可，保持边缘柔和 */
    var shW = Math.max(96, Math.min(192, Math.ceil(w * dpr * 1.4)));
    var shH = Math.max(128, Math.min(256, Math.ceil(h * dpr * 1.4)));
    if (!_shC) {
      _shC = document.createElement('canvas');
      _shCtx = _shC.getContext('2d');
      _litC = document.createElement('canvas');
      _litCtx = _litC.getContext('2d');
    }
    if (_litC.width !== litW || _litC.height !== litH) {
      _litC.width = litW; _litC.height = litH;
    }
    if (_shC.width !== shW || _shC.height !== shH) {
      _shC.width = shW; _shC.height = shH;
    }
    _litCtx.imageSmoothingEnabled = true;
    _litCtx.imageSmoothingQuality = 'high';
    _shCtx.imageSmoothingEnabled = true;
    _shCtx.imageSmoothingQuality = 'high';
    return { litW: litW, litH: litH, shW: shW, shH: shH };
  }

  /* 舱室真实顶灯色温定义 */
  var ROOM_LIGHTS = {
    bridge:    { r: 165, g: 220, b: 255, a: 0.14, warm: [245, 205, 130, 0.11] },
    ecosys:    { r: 105, g: 235, b: 165, a: 0.15 },
    airlock:   { r: 160, g: 220, b: 250, a: 0.14, warm: [240, 185, 95, 0.08] },
    engine:    { r: 250, g: 165, b: 92,  a: 0.18 },
    power:     { r: 245, g: 180, b: 98,  a: 0.16 },
    med:       { r: 205, g: 245, b: 255, a: 0.15 },
    cam:       { r: 120, g: 198, b: 250, a: 0.14 },
    armory:    { r: 170, g: 208, b: 240, a: 0.13 },
    warehouse: { r: 235, g: 196, b: 135, a: 0.12 },
    transit:   { r: 232, g: 210, b: 165, a: 0.13 },
    fun:       { r: 210, g: 140, b: 245, a: 0.14 }
  };

  /* 走廊两侧真实壁灯缓存（按 M.corridors 几何每 4.2 格沿走廊两侧墙壁自动布灯） */
  var _corrLightsCache = null;
  var _corrLightsRef = null;
  function getCorridorLights(mapData) {
    if (!mapData || !mapData.corridors) return [];
    if (_corrLightsRef === mapData && _corrLightsCache) return _corrLightsCache;
    var out = [];
    var defW = (mapData.scale && mapData.scale.corridor_w) || 3.2;
    for (var i = 0; i < mapData.corridors.length; i++) {
      var cor = mapData.corridors[i];
      var halfW = (cor.w || defW) * 0.44;
      var pts = cor.pts;
      if (!pts || pts.length < 2) continue;
      for (var j = 0; j < pts.length - 1; j++) {
        var x0 = pts[j][0], y0 = pts[j][1];
        var x1 = pts[j + 1][0], y1 = pts[j + 1][1];
        var segLen = Math.hypot(x1 - x0, y1 - y0);
        if (segLen < 0.8) continue;
        var ux = (x1 - x0) / segLen, uy = (y1 - y0) / segLen;
        var nx = -uy, ny = ux; /* 走廊侧壁法向量 */
        var count = Math.max(1, Math.floor(segLen / 4.2));
        for (var k = 0; k < count; k++) {
          var t = (k + 0.5) / count;
          var mx = x0 + (x1 - x0) * t;
          var my = y0 + (y1 - y0) * t;
          /* 走廊两侧错位对称布设壁灯（z=2.4 低矮侧光，过灯时产生电影级动态扫地人影） */
          out.push({ x: mx + nx * halfW, y: my + ny * halfW, z: 2.35, r: 168, g: 222, b: 255 });
          out.push({ x: mx - nx * halfW, y: my - ny * halfW, z: 2.35, r: 168, g: 222, b: 255 });
        }
      }
    }
    _corrLightsRef = mapData;
    _corrLightsCache = out;
    return out;
  }

  /* 物理光源解析：根据角色世界坐标 (wx, wy) 与实际场景光源列表 / 房间顶灯 / 走廊壁灯 / 手电筒光幕计算真实投影向量与受光色 */
  function resolvePhysicalLight(opts) {
    var wx = opts.wx, wy = opts.wy;
    var best = null;
    var bestScore = 0;

    function consider(lx, ly, lz, r, g, b, intensity, radius) {
      var dx = wx - lx, dy = wy - ly;
      var dist = Math.hypot(dx, dy);
      if (radius > 0 && dist > radius) return;
      var atten = 1 / (1 + (dist * dist) / (lz * lz * 2.6 + 6));
      var score = intensity * atten;
      if (score > bestScore) {
        bestScore = score;
        best = { dx: dx, dy: dy, dist: dist, lz: lz, r: r, g: g, b: b, intensity: score };
      }
    }

    if (wx != null && wy != null) {
      /* 1. 显式场景光源（例如大厅中央全息圆桌与冰青发光立柱） */
      if (opts.lights && opts.lights.length) {
        for (var i = 0; i < opts.lights.length; i++) {
          var L = opts.lights[i];
          consider(L.x, L.y, L.z || 3.6, L.r || 180, L.g || 225, L.b || 255, L.intensity || 1, L.radius || 18);
        }
      }
      /* 2. 飞船各舱室真实顶灯光幕（仅亮灯房间有效，暗舱/断电自动熄灭） */
      if (opts.mapData && opts.mapData.rooms && !opts.isBlackout) {
        var rooms = opts.mapData.rooms;
        for (var j = 0; j < rooms.length; j++) {
          var rm = rooms[j];
          if (opts.litMap && !opts.litMap[rm.id]) continue;
          var rc = rm.rect;
          var cx = rc[0] + rc[2] * 0.5, cy = rc[1] + rc[3] * 0.5;
          var inRoom = (wx >= rc[0] - 1.8 && wx <= rc[0] + rc[2] + 1.8 && wy >= rc[1] - 1.8 && wy <= rc[1] + rc[3] + 1.8);
          if (!inRoom) continue;
          var cfg = ROOM_LIGHTS[rm.id] || { r: 185, g: 222, b: 250 };
          var rad = Math.max(rc[2], rc[3]) * 0.85;
          /* 房间顶灯高度约 5.2 格，站在中心正下方影子极短，走到角落沿背离中心方向自然拉出 */
          consider(cx, cy, 5.2, cfg.r, cfg.g, cfg.b, 0.92, rad);
        }
        /* 2.5 走廊两侧实体壁灯（仅走廊亮灯时生效，熄灯不穿帮） */
        if (opts.corrLit !== false) {
          var cLights = getCorridorLights(opts.mapData);
          for (var cl = 0; cl < cLights.length; cl++) {
            var clt = cLights[cl];
            if (Math.abs(wx - clt.x) > 5.8 || Math.abs(wy - clt.y) > 5.8) continue;
            consider(clt.x, clt.y, clt.z, clt.r, clt.g, clt.b, 0.88, 5.6);
          }
        }
      }
      /* 3. 手电筒光幕点光源（在暗舱或近距离扫射时成为强方向光源！） */
      if (opts.flashlight) {
        var fl = opts.flashlight;
        var fdx = wx - fl.x, fdy = wy - fl.y;
        var fdist = Math.hypot(fdx, fdy);
        if (fdist > 0.35 && fdist <= (fl.range || 10.5)) {
          var ang = Math.atan2(fdy, fdx);
          var diff = Math.atan2(Math.sin(ang - fl.ang), Math.cos(ang - fl.ang));
          if (Math.abs(diff) <= (fl.span || 0.72) * 0.55) {
            var coneFalloff = 1 - Math.abs(diff) / ((fl.span || 0.72) * 0.55);
            consider(fl.x, fl.y, 1.8, 255, 244, 214, 1.45 * coneFalloff, fl.range || 10.5);
          }
        }
      }
    }

    if (!best) {
      /* 暗舱无光源且未被手电照射：无虚空长影；亮区走廊/舱室过渡带保留极柔和顶棚微斜落地影，杜绝纸片感 */
      if (opts.isDark || opts.isBlackout) {
        return {
          hasCast: false,
          dirX: 0.18, dirY: 0.92, lenRatio: 0,
          r: 115, g: 150, b: 195,
          intensity: 0.08,
          isDark: true
        };
      }
      return {
        hasCast: true,
        dirX: 0.22, dirY: 0.88, lenRatio: 0.22,
        r: 165, g: 208, b: 242,
        intensity: 0.36,
        isDark: false
      };
    }

    var d = Math.max(0.001, best.dist);
    var dirX = best.dx / d;
    var dirY = best.dy / d;
    /* 几何投影长度：dist / lightHeight，站在光源正下方保留 0.14 柔和短影，远离光源自然拉长 */
    var lenRatio = Math.max(0.14, Math.min(0.72, best.dist / (best.lz * 1.48)));
    return {
      hasCast: best.intensity > 0.08,
      dirX: best.dist > 0.28 ? dirX : 0.20,
      dirY: best.dist > 0.28 ? dirY : 0.88,
      lenRatio: best.dist > 0.28 ? lenRatio : 0.16,
      r: best.r,
      g: best.g,
      b: best.b,
      intensity: Math.min(1, best.intensity),
      isDark: !!opts.isDark
    };
  }

  /* 通用物理多光源体积合成内核（支持单帧精灵与持枪迈步组合精灵，零 getImageData） */
  function renderVolumetric(ctx, drawSourceFn, footX, footY, w, h, fw, fh, opts) {
    opts = opts || {};
    var s = opts.scale || 36;
    var bob = opts.bob || 0;
    var stride = opts.stride || 0;
    var alpha = opts.alpha != null ? opts.alpha : 1;
    var footFrac = opts.footFrac != null ? opts.footFrac : 0.86;
    var shadowFootFrac = opts.shadowFootFrac != null ? opts.shadowFootFrac : (footFrac + 0.02);

    var L = resolvePhysicalLight(opts);
    var bufs = ensureBufs(w, h, fw, fh);

    /* ---- A. 超清离屏角色本体 + 物理环境光融合（背光压暗 + 色温高光 + 脚底甲板环境遮蔽 + 火光反光） ---- */
    _litCtx.clearRect(0, 0, bufs.litW, bufs.litH);
    _litCtx.globalCompositeOperation = 'source-over';
    drawSourceFn(_litCtx, bufs.litW, bufs.litH);

    /* 先用原始角色轮廓生成阴影缓冲（避免把受击白闪或光效混入投影） */
    if (L.hasCast) {
      _shCtx.clearRect(0, 0, bufs.shW, bufs.shH);
      _shCtx.globalCompositeOperation = 'source-over';
      _shCtx.drawImage(_litC, 0, 0, bufs.litW, bufs.litH, 0, 0, bufs.shW, bufs.shH);
      _shCtx.globalCompositeOperation = 'source-in';
      _shCtx.fillStyle = '#030711';
      _shCtx.fillRect(0, 0, bufs.shW, bufs.shH);
      _shCtx.globalCompositeOperation = 'destination-in';
      var fadeG = _shCtx.createLinearGradient(0, bufs.shH * 0.96, 0, bufs.shH * 0.04);
      fadeG.addColorStop(0, 'rgba(0,0,0,0.94)');
      fadeG.addColorStop(0.52, 'rgba(0,0,0,0.54)');
      fadeG.addColorStop(1, 'rgba(0,0,0,0.06)');
      _shCtx.fillStyle = fadeG;
      _shCtx.fillRect(0, 0, bufs.shW, bufs.shH);
      _shCtx.globalCompositeOperation = 'source-over';
    }

    _litCtx.globalCompositeOperation = 'source-atop';
    /* 入射光方向：从光源指向角色的对侧 (-dirX, -dirY) 是受光面，(+dirX, +dirY) 是背光面 */
    var lx0 = bufs.litW * (0.5 - L.dirX * 0.45);
    var ly0 = bufs.litH * (0.36 - L.dirY * 0.34);
    var lx1 = bufs.litW * (0.5 + L.dirX * 0.50);
    var ly1 = bufs.litH * (0.64 + L.dirY * 0.38);

    /* A1. 背光侧自然压暗（随真实光源方向旋转，融入暗调科幻船舱） */
    var darkAmt = L.isDark ? 0.40 : (0.16 + 0.20 * L.intensity);
    var shadeG = _litCtx.createLinearGradient(lx0, ly0, lx1, ly1);
    shadeG.addColorStop(0, 'rgba(255,255,255,0)');
    shadeG.addColorStop(0.52, 'rgba(8,16,30,' + (darkAmt * 0.44).toFixed(3) + ')');
    shadeG.addColorStop(1, 'rgba(5,10,22,' + darkAmt.toFixed(3) + ')');
    _litCtx.fillStyle = shadeG;
    _litCtx.fillRect(0, 0, bufs.litW, bufs.litH);

    /* A1.5 脚底甲板环境遮蔽（Foot Grounding AO）：消除鞋底像亮贴纸浮在暗地板上的边界割裂感 */
    var footAoG = _litCtx.createLinearGradient(0, bufs.litH, 0, bufs.litH * 0.72);
    footAoG.addColorStop(0, 'rgba(4,9,18,' + (L.isDark ? '0.46' : '0.32') + ')');
    footAoG.addColorStop(0.55, 'rgba(6,13,24,' + (L.isDark ? '0.20' : '0.13') + ')');
    footAoG.addColorStop(1, 'rgba(6,13,24,0)');
    _litCtx.fillStyle = footAoG;
    _litCtx.fillRect(0, bufs.litH * 0.70, bufs.litW, bufs.litH * 0.30);

    /* A2. 朝向实际光源一侧的真实色温受光边缘（全息台青白 / 引擎暖橙 / 生态翠绿 / 走廊冷蓝 / 手电暖白） */
    if (L.intensity > 0.12) {
      var rimAmt = Math.min(0.30, 0.25 * L.intensity);
      var rimG = _litCtx.createRadialGradient(lx0, ly0, bufs.litW * 0.04, lx0, ly0, bufs.litW * 0.68);
      rimG.addColorStop(0, 'rgba(' + L.r + ',' + L.g + ',' + L.b + ',' + rimAmt.toFixed(3) + ')');
      rimG.addColorStop(0.55, 'rgba(' + L.r + ',' + L.g + ',' + L.b + ',' + (rimAmt * 0.34).toFixed(3) + ')');
      rimG.addColorStop(1, 'rgba(0,0,0,0)');
      _litCtx.fillStyle = rimG;
      _litCtx.fillRect(0, 0, bufs.litW, bufs.litH);
    }

    /* A2.5 局部火池/爆炸暖光下照反光（靠近燃烧弹时下半身自然泛出暖橙火光） */
    var fireGlow = Math.max(0, Math.min(1, opts.fireGlow || 0));
    if (fireGlow > 0.05) {
      var fg = _litCtx.createLinearGradient(0, bufs.litH, 0, bufs.litH * 0.35);
      fg.addColorStop(0, 'rgba(255,132,48,' + (0.38 * fireGlow).toFixed(3) + ')');
      fg.addColorStop(0.55, 'rgba(255,96,32,' + (0.14 * fireGlow).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,80,20,0)');
      _litCtx.fillStyle = fg;
      _litCtx.fillRect(0, bufs.litH * 0.35, bufs.litW, bufs.litH * 0.65);
    }

    /* A3. 受击瞬间纯白闪光（source-atop 零 getImageData，100% file:// 安全） */
    var hitFlash = Math.max(0, Math.min(1, opts.hitFlash || 0));
    if (hitFlash > 0) {
      _litCtx.globalCompositeOperation = 'source-atop';
      _litCtx.fillStyle = 'rgba(255, 248, 232, ' + Math.min(0.9, hitFlash * 0.9).toFixed(3) + ')';
      _litCtx.fillRect(0, 0, bufs.litW, bufs.litH);
    }
    _litCtx.globalCompositeOperation = 'source-over';

    ctx.save();

    /* ---- 1. 物理方向人形轮廓投射阴影（严格背离实际光源！光源在下则影在上，光源在左则影在右） ---- */
    if (L.hasCast) {
      var lenPx = h * L.lenRatio;
      var c = -(L.dirX * lenPx) / h;
      var d = -(L.dirY * lenPx) / h;
      if (Math.abs(d) < 0.18) d = (L.dirY >= 0 ? -0.18 : 0.18);

      var castAlpha = Math.min(0.58, (opts.shadowAlpha || 0.52) * (0.42 + 0.58 * L.intensity));
      ctx.save();
      ctx.globalAlpha = alpha * castAlpha;
      ctx.translate(footX, footY + 0.02 * s);
      ctx.transform(1, 0, c, d, 0, 0);
      if (ctx.filter !== undefined) ctx.filter = 'blur(1.5px)';
      ctx.drawImage(_shC, 0, 0, bufs.shW, bufs.shH, -w * 0.5, -h * shadowFootFrac, w, h);
      if (ctx.filter !== undefined) ctx.filter = 'none';
      ctx.restore();
    }

    /* ---- 2. 双层写实接地阴影：外层柔和环境扩散影 + 内层紧贴鞋底 Contact AO ---- */
    var baseAoR = (opts.aoRadius || (w * 0.34)) * (1 - stride * 0.06);
    var aoOx = L.hasCast ? (L.dirX * 0.06 * s) : 0;
    var aoOy = L.hasCast ? (L.dirY * 0.04 * s) : (0.02 * s);
    /* 2a. 外层宽幅柔和环境落影 */
    var softR = baseAoR * 1.55;
    var softG = ctx.createRadialGradient(footX + aoOx, footY + 0.03 * s + aoOy, softR * 0.08, footX + aoOx, footY + 0.03 * s + aoOy, softR);
    softG.addColorStop(0, 'rgba(2, 5, 12, 0.40)');
    softG.addColorStop(0.58, 'rgba(3, 7, 16, 0.16)');
    softG.addColorStop(1, 'rgba(3, 7, 16, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = softG;
    ctx.translate(footX + aoOx, footY + 0.03 * s + aoOy);
    ctx.scale(1.24, 0.46);
    ctx.beginPath();
    ctx.arc(0, 0, softR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* 2b. 内层紧致鞋底接触暗影（Contact AO，踩实甲板核心锚点） */
    var aoG = ctx.createRadialGradient(footX + aoOx * 0.45, footY + 0.015 * s + aoOy * 0.45, baseAoR * 0.05, footX + aoOx * 0.45, footY + 0.015 * s + aoOy * 0.45, baseAoR);
    aoG.addColorStop(0, 'rgba(1, 3, 8, 0.80)');
    aoG.addColorStop(0.52, 'rgba(2, 6, 13, 0.38)');
    aoG.addColorStop(1, 'rgba(2, 6, 13, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = aoG;
    ctx.translate(footX + aoOx * 0.45, footY + 0.015 * s + aoOy * 0.45);
    ctx.scale(1.14, 0.38);
    ctx.beginPath();
    ctx.arc(0, 0, baseAoR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* ---- 3. 绘制超清角色本体（高质滤波，清晰锐利） ---- */
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = alpha;
    ctx.drawImage(_litC, 0, 0, bufs.litW, bufs.litH, footX - w * 0.5, footY - h * footFrac + bob, w, h);

    if (hitFlash > 0.15) {
      var burstR = 0.6 * s;
      var burstCy = footY - h * 0.45 + bob;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * Math.min(0.65, hitFlash * 0.65);
      var bg = ctx.createRadialGradient(footX, burstCy, 0, footX, burstCy, burstR);
      bg.addColorStop(0, 'rgba(255, 250, 232, 0.85)');
      bg.addColorStop(0.45, 'rgba(255, 198, 120, 0.35)');
      bg.addColorStop(1, 'rgba(255, 160, 80, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(footX, burstCy, burstR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /* 1. 物理多光源实时投影 + 贴地 Contact AO + 超清角色受光立体绘制（标准 5 行精灵表） */
  function drawVolumetricCrew(ctx, im, col, row, footX, footY, w, h, opts) {
    if (!im || !im.complete || !im.naturalWidth) return;
    opts = opts || {};
    var cols = opts.cols || 4;
    var rows = opts.rows || 5;
    var fw = im.naturalWidth / cols, fh = im.naturalHeight / rows;
    renderVolumetric(ctx, function (lctx, litW, litH) {
      lctx.drawImage(im, col * fw, row * fh, fw, fh, 0, 0, litW, litH);
    }, footX, footY, w, h, fw, fh, opts);
  }

  /* 1.5 物理多光源实时投影 + 受光融合（自定义绘制回调，专供持枪迈步组合精灵复用） */
  function drawVolumetricCustom(ctx, drawFn, footX, footY, w, h, opts) {
    if (typeof drawFn !== 'function') return;
    opts = opts || {};
    var fw = opts.srcW || 192;
    var fh = opts.srcH || 256;
    renderVolumetric(ctx, drawFn, footX, footY, w, h, fw, fh, opts);
  }

  /* 2. 写实舱室顶光池与断电应急红光 */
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
    /* 走廊两侧壁灯光池（让走廊两侧灯光真实亮起，断电时转为暗红应急闪烁） */
    var cLights = getCorridorLights(mapData);
    for (var ci = 0; ci < cLights.length; ci++) {
      var cl = cLights[ci];
      var lx = sxFn(cl.x), ly = syFn(cl.y);
      var lrad = 2.4 * s;
      if (lx + lrad < 0 || lx - lrad > W || ly + lrad < 0 || ly - lrad > H) continue;
      ctx.globalCompositeOperation = 'screen';
      var cg = ctx.createRadialGradient(lx, ly, 1, lx, ly, lrad);
      if (isBlackout) {
        var rp = 0.08 + 0.06 * Math.sin(T * 3.0 + ci);
        cg.addColorStop(0, 'rgba(235, 56, 44,' + rp.toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        cg.addColorStop(0, 'rgba(155, 224, 255, 0.24)');
        cg.addColorStop(0.45, 'rgba(115, 195, 240, 0.09)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
      }
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(lx, ly, lrad, 0, Math.PI * 2);
      ctx.fill();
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
    drawVolumetricCustom: drawVolumetricCustom,
    drawRoomAtmosphere: drawRoomAtmosphere,
    drawFlashlightBeam: drawFlashlightBeam,
    resolvePhysicalLight: resolvePhysicalLight
  });
})(window);

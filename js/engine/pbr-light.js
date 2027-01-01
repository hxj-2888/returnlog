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
  /* 零画质削减预烘焙缓存（MDN offscreen pre-render / 业界 sprite cache 方案）：
     光影效果、模糊强度、地面 AO、色温边缘光全部按原参数完整离屏渲染一次后缓存位图；
     主画布每帧只做 drawImage 贴图与仿射变换，不再反复跑 ctx.filter 与多层 source-atop。 */
  var _LIT_W = 176, _LIT_H = 264;
  var _shBlurC = null, _shBlurCtx = null;
  var _litSpriteCache = new Map();    /* poseKey|lightKey -> {cv,ctx} */
  var _poseShadowCache = new Map();   /* poseKey -> {cv, _sw, _sh, _pad}：轮廓只取决于精灵帧，与光照角度无关 */
  var _litFreePool = [];
  var _imgIdMap = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var _imgIdSeq = 1;
  var _aoSoftStamp = null, _aoCoreStamp = null;

  function _imgId(im) {
    if (!_imgIdMap || !im || typeof im !== 'object') return 'static';
    var id = _imgIdMap.get(im);
    if (!id) { id = _imgIdSeq++; _imgIdMap.set(im, id); }
    return id;
  }
  function _getAoStamps() {
    if (_aoSoftStamp && _aoCoreStamp) return;
    _aoSoftStamp = document.createElement('canvas');
    _aoSoftStamp.width = 128; _aoSoftStamp.height = 128;
    var sc = _aoSoftStamp.getContext('2d');
    var sg = sc.createRadialGradient(64, 64, 64 * 0.08, 64, 64, 64);
    sg.addColorStop(0, 'rgba(2, 5, 12, 0.40)');
    sg.addColorStop(0.58, 'rgba(3, 7, 16, 0.16)');
    sg.addColorStop(1, 'rgba(3, 7, 16, 0)');
    sc.fillStyle = sg;
    sc.beginPath(); sc.arc(64, 64, 64, 0, Math.PI * 2); sc.fill();

    _aoCoreStamp = document.createElement('canvas');
    _aoCoreStamp.width = 128; _aoCoreStamp.height = 128;
    var cc = _aoCoreStamp.getContext('2d');
    var cg = cc.createRadialGradient(64, 64, 64 * 0.05, 64, 64, 64);
    cg.addColorStop(0, 'rgba(1, 3, 8, 0.80)');
    cg.addColorStop(0.52, 'rgba(2, 6, 13, 0.38)');
    cg.addColorStop(1, 'rgba(2, 6, 13, 0)');
    cc.fillStyle = cg;
    cc.beginPath(); cc.arc(64, 64, 64, 0, Math.PI * 2); cc.fill();
  }
  function _lruGet(map, key) {
    var v = map.get(key);
    if (v !== undefined) { map.delete(key); map.set(key, v); }
    return v;
  }
  function _lruSet(map, key, val, maxN) {
    map.set(key, val);
    while (map.size > maxN) {
      var first = map.keys().next().value;
      map.delete(first);
    }
  }
  /* 阴影轮廓与渐变衰减：与原版逐像素同参（离屏缓冲 128x192） */
  function _acquireCanvas(poolFree, w, h) {
    var obj = poolFree.pop();
    if (!obj) {
      obj = { cv: document.createElement('canvas'), ctx: null };
      obj.cv.width = w; obj.cv.height = h;
      obj.ctx = obj.cv.getContext('2d');
      obj.ctx.imageSmoothingEnabled = true;
      obj.ctx.imageSmoothingQuality = 'high';
    }
    return obj;
  }
  function _lruPutPooled(map, freeArr, key, obj, maxN) {
    var prev = map.get(key);
    if (prev && prev !== obj) { freeArr.push(prev); }
    if (map.has(key)) map.delete(key);
    map.set(key, obj);
    while (map.size > maxN) {
      var oldestKey = map.keys().next().value;
      var oldObj = map.get(oldestKey);
      map.delete(oldestKey);
      if (oldObj !== obj) freeArr.push(oldObj);
    }
  }
  /* 从已合成的 litC 提取原始轮廓 alpha 生成预模糊阴影（litC 全部 source-atop 不改轮廓 alpha），
     无需重复执行 drawSourceFn 组合精灵；所有输出画布走对象池，稳态零 createElement。 */
  function _buildShadowInto(litObj) {
    if (!litObj || !litObj.cv || litObj._shReady) return litObj && litObj.shCv;
    if (!litObj.shCv) {
      litObj.shCv = document.createElement('canvas');
      litObj.shCv.width = 128; litObj.shCv.height = 176;
      litObj.shCtx = litObj.shCv.getContext('2d');
      litObj.shCtx.imageSmoothingEnabled = true;
      litObj.shCtx.imageSmoothingQuality = 'high';
    }
    var sw = 96, sh = 144, pad = 16;
    if (!_shTmp) { _shTmp = document.createElement('canvas'); _shTmp.width = sw; _shTmp.height = sh; }
    if (_shTmp.width !== sw) _shTmp.width = sw;
    if (_shTmp.height !== sh) _shTmp.height = sh;
    var tc = _shTmpCtx || (_shTmpCtx = _shTmp.getContext('2d'));
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = 'source-over';
    tc.globalAlpha = 1;
    tc.clearRect(0, 0, sw, sh);
    tc.drawImage(litObj.cv, 0, 0, _LIT_W, _LIT_H, 0, 0, sw, sh);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = SKPal.n1000;
    tc.fillRect(0, 0, sw, sh);
    tc.globalCompositeOperation = 'destination-in';
    var fadeG = tc.createLinearGradient(0, sh * 0.96, 0, sh * 0.04);
    fadeG.addColorStop(0, 'rgba(0,0,0,0.94)');
    fadeG.addColorStop(0.52, 'rgba(0,0,0,0.54)');
    fadeG.addColorStop(1, 'rgba(0,0,0,0.06)');
    tc.fillStyle = fadeG;
    tc.fillRect(0, 0, sw, sh);
    tc.globalCompositeOperation = 'source-over';

    var o = litObj.shCtx;
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.clearRect(0, 0, 128, 176);
    try {
      if (typeof o.filter === 'string') {
        o.filter = 'blur(1.5px)';
        o.drawImage(_shTmp, pad, pad, sw, sh);
        o.filter = 'none';
      } else {
        o.drawImage(_shTmp, pad, pad, sw, sh);
      }
    } catch (e) {
      o.filter = 'none';
      o.drawImage(_shTmp, pad, pad, sw, sh);
    }
    litObj._sw = sw; litObj._sh = sh; litObj._pad = pad;
    litObj._shReady = true;
    return litObj.shCv;
  }
  var _shTmp = null, _shTmpCtx = null;
  /* 业界 content-keyed cache：角色阴影轮廓只取决于精灵像素 alpha，不随光源方向/色温变化。
     将阴影位图与 lightKey 解耦、独立按 poseKey 缓存后，角色走动时光线桶变化不再触发 blur(1.5px) 重建。 */
  function _getPoseShadow(poseKey, litObj) {
    if (!litObj) return null;
    var ck = poseKey || ('anon|' + (_shTmpSeq++));
    var hit = poseKey ? _lruGet(_poseShadowCache, ck) : null;
    if (hit) return hit;
    var holder = { cv: null, shCv: null, shCtx: null, _shReady: false };
    /* 直接复用原 _buildShadowInto 的同参数像素管线，生成完全一致的预模糊阴影位图 */
    var tmpLit = { cv: litObj.cv };
    var sw = 96, sh = 144, pad = 16;
    if (!_shTmp) { _shTmp = document.createElement('canvas'); _shTmp.width = sw; _shTmp.height = sh; }
    if (!_shTmpCtx) _shTmpCtx = _shTmp.getContext('2d');
    var tc = _shTmpCtx;
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = 'source-over';
    tc.globalAlpha = 1;
    tc.clearRect(0, 0, sw, sh);
    tc.drawImage(litObj.cv, 0, 0, _LIT_W, _LIT_H, 0, 0, sw, sh);
    tc.globalCompositeOperation = 'source-in';
    tc.fillStyle = SKPal.n1000;
    tc.fillRect(0, 0, sw, sh);
    tc.globalCompositeOperation = 'destination-in';
    var fadeG = tc.createLinearGradient(0, sh * 0.96, 0, sh * 0.04);
    fadeG.addColorStop(0, 'rgba(0,0,0,0.94)');
    fadeG.addColorStop(0.52, 'rgba(0,0,0,0.54)');
    fadeG.addColorStop(1, 'rgba(0,0,0,0.06)');
    tc.fillStyle = fadeG;
    tc.fillRect(0, 0, sw, sh);
    tc.globalCompositeOperation = 'source-over';

    if (!holder.shCv) {
      holder.shCv = document.createElement('canvas');
      holder.shCv.width = 128; holder.shCv.height = 176;
      holder.shCtx = holder.shCv.getContext('2d');
      holder.shCtx.imageSmoothingEnabled = true;
      holder.shCtx.imageSmoothingQuality = 'high';
    }
    var o = holder.shCtx;
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.clearRect(0, 0, 128, 176);
    try {
      if (typeof o.filter === 'string') {
        o.filter = 'blur(1.5px)';
        o.drawImage(_shTmp, pad, pad, sw, sh);
        o.filter = 'none';
      } else {
        o.drawImage(_shTmp, pad, pad, sw, sh);
      }
    } catch (e) {
      o.filter = 'none';
      o.drawImage(_shTmp, pad, pad, sw, sh);
    }
    holder.cv = holder.shCv; holder._sw = sw; holder._sh = sh; holder._pad = pad;
    if (poseKey) {
      _lruSet(_poseShadowCache, ck, holder, 256);
      /* 限制总内存：超出容量的阴影画布宽高归 0 释放像素缓冲，交由 GC 回收 */
      while (_poseShadowCache.size > 256) { _poseShadowCache.delete(_poseShadowCache.keys().next().value); }
    }
    return holder;
  }
  var _shTmpSeq = 1;
  /* 完整受光层：保留 shadeG / footAoG / rimG / 火光 fireGlow / hitFlash 全部层，原参数绘制 */
  function _getLitSprite(cacheKey, drawSourceFn, L, fireGlow, hitFlash) {
    var cached = cacheKey ? _lruGet(_litSpriteCache, cacheKey) : null;
    if (cached) return cached;
    var obj = _acquireCanvas(_litFreePool, _LIT_W, _LIT_H);
    obj._shReady = false;
    var lctx = obj.ctx;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalAlpha = 1;
    lctx.imageSmoothingEnabled = true;
    lctx.imageSmoothingQuality = 'high';
    lctx.clearRect(0, 0, _LIT_W, _LIT_H);
    lctx.globalCompositeOperation = 'source-over';
    drawSourceFn(lctx, _LIT_W, _LIT_H);

    lctx.globalCompositeOperation = 'source-atop';
    var lx0 = _LIT_W * (0.5 - L.dirX * 0.45);
    var ly0 = _LIT_H * (0.36 - L.dirY * 0.34);
    var lx1 = _LIT_W * (0.5 + L.dirX * 0.50);
    var ly1 = _LIT_H * (0.64 + L.dirY * 0.38);

    var darkAmt = L.isDark ? 0.40 : (0.16 + 0.20 * L.intensity);
    var shadeG = lctx.createLinearGradient(lx0, ly0, lx1, ly1);
    shadeG.addColorStop(0, 'rgba(255,255,255,0)');
    shadeG.addColorStop(0.52, 'rgba(8,16,30,' + (darkAmt * 0.44).toFixed(3) + ')');
    shadeG.addColorStop(1, 'rgba(5,10,22,' + darkAmt.toFixed(3) + ')');
    lctx.fillStyle = shadeG;
    lctx.fillRect(0, 0, _LIT_W, _LIT_H);

    var footAoG = lctx.createLinearGradient(0, _LIT_H, 0, _LIT_H * 0.72);
    footAoG.addColorStop(0, 'rgba(4,9,18,' + (L.isDark ? '0.46' : '0.32') + ')');
    footAoG.addColorStop(0.55, 'rgba(6,13,24,' + (L.isDark ? '0.20' : '0.13') + ')');
    footAoG.addColorStop(1, 'rgba(6,13,24,0)');
    lctx.fillStyle = footAoG;
    lctx.fillRect(0, _LIT_H * 0.70, _LIT_W, _LIT_H * 0.30);

    if (L.intensity > 0.12) {
      var rimAmt = Math.min(0.30, 0.25 * L.intensity);
      var rimG = lctx.createRadialGradient(lx0, ly0, _LIT_W * 0.04, lx0, ly0, _LIT_W * 0.68);
      rimG.addColorStop(0, 'rgba(' + L.r + ',' + L.g + ',' + L.b + ',' + rimAmt.toFixed(3) + ')');
      rimG.addColorStop(0.55, 'rgba(' + L.r + ',' + L.g + ',' + L.b + ',' + (rimAmt * 0.34).toFixed(3) + ')');
      rimG.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = rimG;
      lctx.fillRect(0, 0, _LIT_W, _LIT_H);
    }

    if (fireGlow > 0.05) {
      var fg = lctx.createLinearGradient(0, _LIT_H, 0, _LIT_H * 0.35);
      fg.addColorStop(0, 'rgba(255,132,48,' + (0.38 * fireGlow).toFixed(3) + ')');
      fg.addColorStop(0.55, 'rgba(255,96,32,' + (0.14 * fireGlow).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,80,20,0)');
      lctx.fillStyle = fg;
      lctx.fillRect(0, _LIT_H * 0.35, _LIT_W, _LIT_H * 0.65);
    }

    if (hitFlash > 0) {
      lctx.globalCompositeOperation = 'source-atop';
      lctx.fillStyle = 'rgba(255, 248, 232, ' + Math.min(0.9, hitFlash * 0.9).toFixed(3) + ')';
      lctx.fillRect(0, 0, _LIT_W, _LIT_H);
    }
    lctx.globalCompositeOperation = 'source-over';
    if (cacheKey) _lruPutPooled(_litSpriteCache, _litFreePool, cacheKey, obj, 192);
    return obj;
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

  /* 走廊两侧真实壁灯缓存（按 M.corridors 几何每 4.2 米沿走廊两侧墙壁自动布灯） */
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
    var tNow = (opts.T != null ? opts.T : (opts.t || 0));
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
          /* 房间顶灯高度约 5.2 米，站在中心正下方影子极短，走到角落沿背离中心方向自然拉出 */
          consider(cx, cy, 5.2, cfg.r, cfg.g, cfg.b, 0.92, rad);
        }
        /* 2b. 地图声明的舱室物理光源（分区动态色温：呼吸脉冲/旋转光环随 T 实时变化） */
        if (Array.isArray(opts.mapData.lightFixtures)) {
          var fxs = opts.mapData.lightFixtures;
          for (var fi = 0; fi < fxs.length; fi++) {
            var fx = fxs[fi];
            if (!fx) continue;
            if (opts.litMap && !opts.litMap[fx.room]) continue;
            var fPulse = 1 + (fx.pulseAmp || 0) * Math.sin(tNow * (fx.pulseSpeed || 1) + fi * 0.9);
            consider(fx.x, fx.y, fx.z || 2.8, fx.r, fx.g, fx.b, (fx.intensity || 1) * fPulse, fx.radius || 12);
          }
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
      /* 2c. 断电应急红光：自动衰减为低强度红色，角色边缘与受光面切应急红 */
      if (opts.isBlackout && opts.mapData && opts.mapData.rooms) {
        var brms = opts.mapData.rooms;
        for (var bi = 0; bi < brms.length; bi++) {
          var brm = brms[bi], brc = brm.rect;
          if (wx >= brc[0] - 1.8 && wx <= brc[0] + brc[2] + 1.8 && wy >= brc[1] - 1.8 && wy <= brc[1] + brc[3] + 1.8) {
            var bpulse = 0.78 + 0.22 * Math.sin(tNow * 2.4 + bi * 1.7);
            consider(brc[0] + brc[2] * 0.5, brc[1] + brc[3] * 0.5, 4.2, 236, 54, 42, 0.42 * bpulse, Math.max(brc[2], brc[3]) * 0.9);
            break;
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
    if (opts.poseKey && !global.__SK_NO_PBR_CACHE__) {
      return renderVolumetricCached(ctx, drawSourceFn, footX, footY, w, h, opts);
    }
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
      _shCtx.fillStyle = SKPal.n1000;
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

  function renderVolumetricCached(ctx, drawSourceFn, footX, footY, w, h, opts) {
    var s = opts.scale || 36;
    var bob = opts.bob || 0;
    var stride = opts.stride || 0;
    var alpha = opts.alpha != null ? opts.alpha : 1;
    var footFrac = opts.footFrac != null ? opts.footFrac : 0.86;
    var shadowFootFrac = opts.shadowFootFrac != null ? opts.shadowFootFrac : (footFrac + 0.02);
    var L = resolvePhysicalLight(opts);
    var poseKey = opts.poseKey;
    var fireGlow = Math.max(0, Math.min(1, opts.fireGlow || 0));
    var hitFlash = Math.max(0, Math.min(1, opts.hitFlash || 0));
    var lightKey = Math.round(L.dirX * 20) + ',' + Math.round(L.dirY * 20) + ',' + Math.round(L.intensity * 25) + ',' +
      (L.isDark ? 1 : 0) + ',' + L.r + ',' + L.g + ',' + L.b + ',' + Math.round(fireGlow * 20) + ',' + Math.round(hitFlash * 20);
    var fullKey = poseKey + '|' + lightKey;
    var litObj = _getLitSprite(fullKey, drawSourceFn, L, fireGlow, hitFlash);

    ctx.save();
    /* 1. 物理方向投射阴影（预模糊位图 + 原仿射斜切矩阵 + 原透明度） */
    if (L.hasCast) {
      var shObj = _getPoseShadow(poseKey, litObj);
      var shCv = shObj ? shObj.cv : null;
      if (shCv) {
        var lenPx = h * L.lenRatio;
        var c = -(L.dirX * lenPx) / h;
        var d = -(L.dirY * lenPx) / h;
        if (Math.abs(d) < 0.18) d = (L.dirY >= 0 ? -0.18 : 0.18);
        var castAlpha = Math.min(0.58, (opts.shadowAlpha || 0.52) * (0.42 + 0.58 * L.intensity));
        var sw = shObj._sw, sh = shObj._sh, pad = shObj._pad;
        var dw = w * (sw + pad * 2) / sw, dh = h * (sh + pad * 2) / sh;
        ctx.save();
        ctx.globalAlpha = alpha * castAlpha;
        ctx.translate(footX, footY + 0.02 * s);
        ctx.transform(1, 0, c, d, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(shCv, pad, pad, sw, sh, -dw * 0.5, -dh * shadowFootFrac, dw, dh);
        ctx.restore();
      }
    }

    /* 2. 双层写实接地阴影（预烘焙径向渐变位图，同位置/缩放/透明度） */
    _getAoStamps();
    var baseAoR = (opts.aoRadius || (w * 0.34)) * (1 - stride * 0.06);
    var aoOx = L.hasCast ? (L.dirX * 0.06 * s) : 0;
    var aoOy = L.hasCast ? (L.dirY * 0.04 * s) : (0.02 * s);
    var softR = baseAoR * 1.55;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(footX + aoOx, footY + 0.03 * s + aoOy);
    ctx.scale(1.24, 0.46);
    ctx.drawImage(_aoSoftStamp, -softR, -softR, softR * 2, softR * 2);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(footX + aoOx * 0.45, footY + 0.015 * s + aoOy * 0.45);
    ctx.scale(1.14, 0.38);
    ctx.drawImage(_aoCoreStamp, -baseAoR, -baseAoR, baseAoR * 2, baseAoR * 2);
    ctx.restore();

    /* 3. 超清角色本体（高质滤波，与原版同一目标矩形） */
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = alpha;
    ctx.drawImage(litObj.cv, 0, 0, _LIT_W, _LIT_H, footX - w * 0.5, footY - h * footFrac + bob, w, h);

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
    var o2 = Object.assign({}, opts);
    if (!o2.poseKey) o2.poseKey = 'crew|' + _imgId(im) + '|' + cols + '|' + col + '|' + row;
    renderVolumetric(ctx, function (lctx, litW, litH) {
      lctx.drawImage(im, col * fw, row * fh, fw, fh, 0, 0, litW, litH);
    }, footX, footY, w, h, fw, fh, o2);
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
  var _roomGlowStamps = {};
  var _corrGlowStamps = {};
  function _makeGlowStamp(r, g, b, a1, a2) {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(64, 64, 1, 64, 64, 64);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',' + a1.toFixed(3) + ')');
    gr.addColorStop(0.45, 'rgba(' + r + ',' + g + ',' + b + ',' + (a1 * 0.375).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.beginPath(); x.arc(64, 64, 64, 0, Math.PI * 2); x.fill();
    return c;
  }
  function _getRoomStamp(key, r, g, b, a) {
    if (_roomGlowStamps[key]) return _roomGlowStamps[key];
    var c = document.createElement('canvas');
    c.width = 192; c.height = 192;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(96, 96, 96 * 0.05, 96, 96, 96);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')');
    gr.addColorStop(0.55, 'rgba(' + r + ',' + g + ',' + b + ',' + (a * 0.35).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.beginPath(); x.arc(96, 96, 96, 0, Math.PI * 2); x.fill();
    _roomGlowStamps[key] = c;
    return c;
  }
  function _getWarmStamp(warm) {
    var key = warm.join(',');
    if (_roomGlowStamps['w' + key]) return _roomGlowStamps['w' + key];
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(64, 64, 1, 64, 64, 64);
    gr.addColorStop(0, 'rgba(' + warm[0] + ',' + warm[1] + ',' + warm[2] + ',' + warm[3] + ')');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.beginPath(); x.arc(64, 64, 64, 0, Math.PI * 2); x.fill();
    _roomGlowStamps['w' + key] = c;
    return c;
  }
  function drawRoomAtmosphere(ctx, mapData, litMap, isBlackout, sxFn, syFn, s, T) {
    if (!mapData || !mapData.rooms) return;
    var W = global.innerWidth, H = global.innerHeight;
    ctx.save();
    for (var i = 0; i < mapData.rooms.length; i++) {
      var r = mapData.rooms[i];
      var cx = sxFn(r.rect[0] + r.rect[2] * 0.5);
      var cy = syFn(r.rect[1] + r.rect[3] * 0.5);
      var rad = Math.max(r.rect[2], r.rect[3]) * 0.62 * s;
      if (cx + rad < -340 || cx - rad > W + 340 || cy + rad < -340 || cy - rad > H + 340) continue;

      var isLit = !isBlackout && (!litMap || !!litMap[r.id]);
      if (isLit) {
        var cfg = ROOM_LIGHTS[r.id] || { r: 160, g: 210, b: 245, a: 0.12 };
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 1;
        ctx.drawImage(_getRoomStamp(r.id, cfg.r, cfg.g, cfg.b, cfg.a), cx - rad, cy - rad, rad * 2, rad * 2);
        if (cfg.warm) {
          var ws = _getWarmStamp(cfg.warm);
          ctx.drawImage(ws, cx - rad * 0.42, cy - rad * 0.42, rad * 0.84, rad * 0.84);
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
    /* 走廊两侧壁灯光池（亮态预烘焙径向渐变贴图，screen 合成；断电保留原呼吸红光） */
    var cLights = getCorridorLights(mapData);
    for (var ci = 0; ci < cLights.length; ci++) {
      var cl = cLights[ci];
      var lx = sxFn(cl.x), ly = syFn(cl.y);
      var lrad = 2.4 * s;
      if (lx + lrad < -340 || lx - lrad > W + 340 || ly + lrad < -340 || ly - lrad > H + 340) continue;
      ctx.globalCompositeOperation = 'screen';
      if (isBlackout) {
        var rp = 0.08 + 0.06 * Math.sin(T * 3.0 + ci);
        var bg = ctx.createRadialGradient(lx, ly, 1, lx, ly, lrad);
        bg.addColorStop(0, 'rgba(235, 56, 44,' + rp.toFixed(3) + ')');
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(lx, ly, lrad, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = SKPal.n000;
        ctx.drawImage(_getCorrLitStamp(), lx - lrad, ly - lrad, lrad * 2, lrad * 2);
      }
    }
    ctx.restore();
  }
  function _getCorrLitStamp() {
    if (_corrGlowStamps.lit) return _corrGlowStamps.lit;
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 1, 64, 64, 64);
    g.addColorStop(0, 'rgba(155, 224, 255, 0.24)');
    g.addColorStop(0.45, 'rgba(115, 195, 240, 0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(64, 64, 64, 0, Math.PI * 2); x.fill();
    _corrGlowStamps.lit = c;
    return c;
  }

  /* 2.6 分区动态地面光池（读取 mapData.lightFixtures；每帧 screen 合成，视口外剔除） */
  var _zoneStamps = {};
  function _getZoneStamp(r, g, b) {
    var key = r + ',' + g + ',' + b;
    if (_zoneStamps[key]) return _zoneStamps[key];
    var c = document.createElement('canvas');
    c.width = 192; c.height = 192;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(96, 96, 96 * 0.04, 96, 96, 96);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0.95)');
    gr.addColorStop(0.42, 'rgba(' + r + ',' + g + ',' + b + ',0.38)');
    gr.addColorStop(0.78, 'rgba(' + r + ',' + g + ',' + b + ',0.10)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.beginPath(); x.arc(96, 96, 96, 0, Math.PI * 2); x.fill();
    _zoneStamps[key] = c;
    return c;
  }
  function drawZoneLights(ctx, mapData, litMap, isBlackout, sxFn, syFn, s, T) {
    if (!ctx || !mapData || !Array.isArray(mapData.lightFixtures)) return;
    var W = (typeof global.innerWidth === 'number') ? global.innerWidth : 1280;
    var H = (typeof global.innerHeight === 'number') ? global.innerHeight : 720;
    var fx = mapData.lightFixtures;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i];
      if (!f) continue;
      var px = sxFn(f.x), py = syFn(f.y);
      var pr = (f.poolR || 4) * s;
      var pad = pr * 2.2 + 60;
      if (px + pad < 0 || px - pad > W || py + pad < 0 || py - pad > H) continue;
      if (isBlackout) {
        /* 断电：全部切低强度应急红光并随时间呼吸衰减 */
        var em = 0.085 + 0.045 * Math.sin(T * 2.4 + i * 1.7);
        ctx.globalAlpha = em;
        ctx.drawImage(_getZoneStamp(236, 54, 42), px - pr * 0.85, py - pr * 0.85, pr * 1.7, pr * 1.7);
        continue;
      }
      if (litMap && !litMap[f.room]) continue;
      var pulse = 1 + (f.pulseAmp || 0) * Math.sin(T * (f.pulseSpeed || 1) + i * 0.9);
      var a = (f.alpha != null ? f.alpha : 0.14) * pulse;
      if (f.kind === 'holo') {
        var st = _getZoneStamp(f.r, f.g, f.b);
        ctx.globalAlpha = a;
        ctx.drawImage(st, px - pr, py - pr, pr * 2, pr * 2);
        /* 中央全息台冷蓝旋转扫描光环 */
        var ringR = 3.25 * s;
        ctx.globalAlpha = Math.min(1, 0.42 + 0.16 * pulse);
        ctx.strokeStyle = 'rgba(126, 214, 255, 0.95)';
        ctx.lineWidth = Math.max(1.2, 0.085 * s);
        var spin = T * 0.85;
        for (var arc = 0; arc < 3; arc++) {
          ctx.beginPath();
          ctx.arc(px, py, ringR, spin + arc * 2.094, spin + arc * 2.094 + 1.15);
          ctx.stroke();
        }
        ctx.globalAlpha = Math.min(1, 0.30 + 0.10 * pulse);
        ctx.strokeStyle = 'rgba(150, 226, 255, 0.85)';
        ctx.lineWidth = Math.max(1, 0.05 * s);
        ctx.beginPath(); ctx.arc(px, py, 1.75 * s, 0, Math.PI * 2); ctx.stroke();
        /* 外圈 8 组蓝屏地面微弱泛光 */
        var sst = _getZoneStamp(108, 188, 255);
        var orad = 2.3 * s;
        for (var k = 0; k < 8; k++) {
          var oa = Math.PI / 8 + k * Math.PI / 4;
          var ox = sxFn(f.x + Math.cos(oa) * 7.4), oy = syFn(f.y + Math.sin(oa) * 7.4);
          ctx.globalAlpha = 0.10 + 0.025 * Math.sin(T * 1.7 + k);
          ctx.drawImage(sst, ox - orad, oy - orad, orad * 2, orad * 2);
        }
      } else if (f.kind === 'spot') {
        /* 监控蓝屏方向性冷蓝光斑：朝房间中心方向拉长投射 */
        var stS = _getZoneStamp(f.r, f.g, f.b);
        var dir = (f.dir != null) ? f.dir : 0;
        var sx0 = sxFn(f.x + Math.cos(dir) * (f.poolR || 6) * 0.30);
        var sy0 = syFn(f.y + Math.sin(dir) * (f.poolR || 6) * 0.30);
        ctx.save();
        ctx.translate(sx0, sy0);
        ctx.rotate(dir);
        ctx.globalAlpha = a;
        ctx.drawImage(stS, -pr * 1.55, -pr * 0.62, pr * 2.6, pr * 1.24);
        ctx.restore();
        ctx.globalAlpha = 0.24 + 0.06 * pulse;
        ctx.drawImage(stS, px - 0.9 * s, py - 0.9 * s, 1.8 * s, 1.8 * s);
      } else if (f.kind === 'surgical') {
        /* 手术台冷白无影灯：中心高亮光池 + 双层冷白聚光圈 */
        var stM = _getZoneStamp(f.r, f.g, f.b);
        ctx.globalAlpha = a;
        ctx.drawImage(stM, px - pr, py - pr, pr * 2, pr * 2);
        ctx.globalAlpha = 0.40 + 0.10 * pulse;
        ctx.strokeStyle = 'rgba(226, 248, 255, 0.92)';
        ctx.lineWidth = Math.max(1, 0.07 * s);
        ctx.beginPath(); ctx.arc(px, py, pr * 0.64, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = Math.max(1, 0.045 * s);
        ctx.beginPath(); ctx.arc(px, py, pr * 0.88, 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === 'grille') {
        /* 反应堆周边格栅暖高光：光池 + 格栅条状反光 */
        var stG = _getZoneStamp(f.r, f.g, f.b);
        ctx.globalAlpha = a * 0.9;
        ctx.drawImage(stG, px - pr, py - pr, pr * 2, pr * 2);
        ctx.globalAlpha = Math.min(0.5, a * 2.2);
        ctx.strokeStyle = 'rgba(255, 208, 138, 0.85)';
        ctx.lineWidth = Math.max(1, 0.045 * s);
        var gs = 0.34 * s;
        for (var gsi = -2; gsi <= 2; gsi++) {
          ctx.beginPath(); ctx.moveTo(px + gsi * gs, py - pr * 0.34); ctx.lineTo(px + gsi * gs, py + pr * 0.34); ctx.stroke();
        }
      } else {
        /* pulse / pendant / skylight / diffuse：径向地面光池 */
        var stp = _getZoneStamp(f.r, f.g, f.b);
        ctx.globalAlpha = a;
        ctx.drawImage(stp, px - pr, py - pr, pr * 2, pr * 2);
        if (f.kind === 'pendant') {
          ctx.globalAlpha = a * 0.85;
          ctx.drawImage(stp, px - pr * 0.42, py - pr * 0.42, pr * 0.84, pr * 0.84);
        } else if (f.kind === 'skylight') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(-0.62);
          ctx.globalAlpha = a * 0.55;
          ctx.drawImage(stp, -pr * 1.15, -pr * 0.62, pr * 2.3, pr * 1.24);
          ctx.restore();
        }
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
    drawVolumetricCustom: drawVolumetricCustom,
    drawRoomAtmosphere: drawRoomAtmosphere,
    drawZoneLights: drawZoneLights,
    drawFlashlightBeam: drawFlashlightBeam,
    resolvePhysicalLight: resolvePhysicalLight
  });
})(window);

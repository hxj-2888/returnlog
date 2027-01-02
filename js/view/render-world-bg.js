/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T3
 * domain    : Canvas 2.5D 世界底图与离屏缓存层
 * definedBy : 外太空底图 / WBG 静态离屏缓存 / 断电直绘 / 走廊顶灯 / SKMaps 渲染钩子
 * truth     : js/view/render-world-bg.js#SKRenderWorldBg
 * verify    : node --check js/view/render-world-bg.js
 * flag      : F
 * note      : A3 从 js/view/render.js 抽离；预留 SKMaps.current().renderHooks 钩子
 * ============================================================== */
(function (global) {
  "use strict";

  const BASE_DARK_IMG = null;

  function _resolveHullHooks() {
    const curMap = (global.SKMaps && typeof global.SKMaps.current === 'function')
      ? global.SKMaps.current() : null;
    const h = (curMap && curMap.renderHooks) || null;
    const fb = global.SKHullBg || null;
    return {
      drawBackground: (h && typeof h.drawBackground === 'function') ? h.drawBackground
        : (fb && typeof fb.drawBackground === 'function' ? fb.drawBackground : null),
      drawUndercut: (h && typeof h.drawUndercut === 'function') ? h.drawUndercut
        : (fb && typeof fb.drawShipUndercut === 'function' ? fb.drawShipUndercut : null),
      traceClipPath: (h && typeof h.traceClipPath === 'function') ? h.traceClipPath
        : (fb && typeof fb.traceShipClipPath === 'function' ? fb.traceShipClipPath : null),
      traceCorridorsPath: (h && typeof h.traceCorridorsPath === 'function') ? h.traceCorridorsPath
        : (fb && typeof fb.traceCorridorsPath === 'function' ? fb.traceCorridorsPath : null),
      drawCorridorRealism: (h && typeof h.drawCorridorRealism === 'function') ? h.drawCorridorRealism
        : (fb && typeof fb.drawCorridorRealism === 'function' ? fb.drawCorridorRealism : null)
    };
  }

  function create(deps) {
    const {
      cv, ctx, VIEW, SX, SY, CW, IMG,
      ready, mapReady, rtImg, furnSprite, corridorLampPos,
      getG, getM, getDpr
    } = deps;

    function curM() { return typeof getM === 'function' ? getM() : deps.M; }
    function curDpr() { return typeof getDpr === 'function' ? getDpr() : (global.devicePixelRatio || 1); }

    let PAT = {};
    const WBG = { c: null, key: '', mRef: null, ox0: 0, oy0: 0, Wo: 0, Ho: 0, margin: 0, baseImg: null };
    let _corrGlowSpr = null;
    let _corrLampCache = null;
    let _corrLampMRef = null;

    /* ---- 程序化 256×256 无缝工业金属微颗粒/细划痕纹理（仅生成一次，供 WBG 离屏构建叠加） ---- */
    let _microTex = null;
    function getMicroTexture() {
      if (_microTex) return _microTex;
      if (typeof document === 'undefined') return null;
      const size = 256;
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      if (!g) return null;
      /* 中性灰底：overlay 合成下 128 为不改色，仅提供微对比 */
      g.fillStyle = SKPal.n350;
      g.fillRect(0, 0, size, size);
      const img = g.getImageData(0, 0, size, size);
      const d = img.data;
      let seed = 20261230;
      const rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      for (let i = 0; i < d.length; i += 4) {
        const grain = (rnd() - 0.5) * 34;
        const v = Math.max(0, Math.min(255, 128 + grain));
        d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      /* 细划痕：半透明亮/暗细线，跨边界时平移 3×3 平铺绘制保证无缝 */
      g.save();
      g.lineCap = 'round';
      for (let n = 0; n < 28; n++) {
        const x0 = rnd() * size, y0 = rnd() * size;
        const len = 10 + rnd() * 52;
        const ang = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.85;
        const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
        const light = rnd() < 0.5;
        g.strokeStyle = light
          ? ('rgba(255,255,255,' + (0.10 + rnd() * 0.14).toFixed(3) + ')')
          : ('rgba(0,0,0,' + (0.10 + rnd() * 0.16).toFixed(3) + ')');
        g.lineWidth = 0.5 + rnd() * 0.9;
        for (let ox = -size; ox <= size; ox += size) {
          for (let oy = -size; oy <= size; oy += size) {
            if (Math.max(x0, x1) + ox < -4 || Math.min(x0, x1) + ox > size + 4 ||
                Math.max(y0, y1) + oy < -4 || Math.min(y0, y1) + oy > size + 4) continue;
            g.beginPath(); g.moveTo(x0 + ox, y0 + oy); g.lineTo(x1 + ox, y1 + oy); g.stroke();
          }
        }
      }
      /* 极淡钢板拉丝横纹 */
      g.strokeStyle = 'rgba(255,255,255,0.035)';
      g.lineWidth = 0.6;
      for (let y = 2; y < size; y += 5) {
        g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(size, y + 0.5); g.stroke();
      }
      g.restore();
      _microTex = c;
      return c;
    }
    /* 在 WBG 离屏底图缓存内叠加一层细颗粒纹理：overlay 0.07，仅构建时绘制一次 */
    function overlayMicroTexture(o, M, SXo, SYo, s, fullX, fullY, fullW, fullH) {
      const tex = getMicroTexture();
      if (!tex || !o || typeof o.createPattern !== 'function') return;
      const pat = o.createPattern(tex, 'repeat');
      if (!pat) return;
      const k = (6 * s) / 256;   // 一张 256 纹理平铺约 6 米，随 VIEW.s 自适应底图分辨率
      if (pat.setTransform && typeof DOMMatrix === 'function') {
        try { pat.setTransform(new DOMMatrix([k, 0, 0, k, SXo(0), SYo(0)])); } catch (_e) {}
      }
      o.save();
      o.beginPath();
      o.rect(fullX, fullY, fullW, fullH);
      o.clip();
      o.globalCompositeOperation = 'overlay';
      o.globalAlpha = 0.07;
      o.fillStyle = pat;
      o.fillRect(fullX, fullY, fullW, fullH);
      o.restore();
    }

    function patFor(r) {
      const key = r.id + '|' + VIEW.s.toFixed(2);
      if (PAT[key]) return PAT[key];
      const im = IMG['fl_' + r.id] || IMG['fl_transit'];
      if (!ready(im)) return null;
      const p = ctx.createPattern(im, 'repeat');
      const k = VIEW.s / 32;
      if (p && p.setTransform) p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      PAT[key] = p;
      return p;
    }

    function drawLegacyMap(G) {
      const M = curM();
      for (const c of M.corridors) {
        const cw = (c.w || CW);
        ctx.strokeStyle = SKPal.n750; ctx.lineWidth = cw * VIEW.s; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
        ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(SX(p[0]), SY(p[1])) : ctx.moveTo(SX(p[0]), SY(p[1]))); ctx.stroke();
        ctx.strokeStyle = SKPal.n650; ctx.lineWidth = 1;
        ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(SX(p[0]), SY(p[1])) : ctx.moveTo(SX(p[0]), SY(p[1]))); ctx.stroke();
      }
      for (const r of M.rooms) {
        const lit = G.lit[r.id];
        ctx.beginPath(); r.poly.forEach((p, i) => i ? ctx.lineTo(SX(p[0]), SY(p[1])) : ctx.moveTo(SX(p[0]), SY(p[1]))); ctx.closePath();
        ctx.save(); ctx.clip();
        const pat = patFor(r);
        if (pat) { ctx.fillStyle = pat; }
        else { ctx.fillStyle = lit ? SKPal.n700 : SKPal.n800; }
        ctx.fillRect(SX(r.rect[0]) - 2, SY(r.rect[1]) - 2, (r.rect[2] + 4) * VIEW.s, (r.rect[3] + 4) * VIEW.s);
        if (!lit) { ctx.fillStyle = 'rgba(3,5,9,.62)'; ctx.fillRect(SX(r.rect[0]) - 2, SY(r.rect[1]) - 2, (r.rect[2] + 4) * VIEW.s, (r.rect[3] + 4) * VIEW.s); }
        ctx.restore();
        ctx.strokeStyle = lit ? SKPal.n550 : SKPal.n700; ctx.lineWidth = 1.5; ctx.stroke();
      }
      for (const c of M.cover) {
        const im = IMG['fu_' + furnSprite(c.kind)];
        if (ready(im)) {
          const ar = im.naturalWidth / im.naturalHeight;
          let w = c.w * VIEW.s, h = w / ar;
          const maxH = (c.h + 0.9) * VIEW.s;
          if (h > maxH) { h = maxH; w = h * ar; }
          ctx.drawImage(im, SX(c.x + c.w / 2) - w / 2, SY(c.y + c.h) - h, w, h);
        } else {
          ctx.fillStyle = SKPal.n600; ctx.beginPath();
          ctx.rect(SX(c.x), SY(c.y), c.w * VIEW.s, c.h * VIEW.s); ctx.fill();
        }
      }
    }

    function getCorrGlowSpr() {
      if (_corrGlowSpr) return _corrGlowSpr;
      const c = document.createElement('canvas');
      c.width = 192; c.height = 104;
      const g = c.getContext('2d');
      g.save();
      g.translate(96, 52);
      g.scale(1, 1.25 / 2.35);
      const rad = g.createRadialGradient(0, 0, 0, 0, 0, 92);
      rad.addColorStop(0, 'rgba(220,226,232,.18)');
      rad.addColorStop(0.45, 'rgba(195,205,216,.08)');
      rad.addColorStop(1, 'rgba(160,170,182,0)');
      g.fillStyle = rad;
      g.beginPath(); g.arc(0, 0, 92, 0, 7); g.fill();
      g.restore();
      _corrGlowSpr = c;
      return c;
    }

    function drawCorridorLights(G, T) {
      if (!G) return;
      const M = curM();
      if (!_corrLampCache || _corrLampMRef !== M) {
        _corrLampCache = [];
        _corrLampMRef = M;
        for (const c of M.corridors) {
          for (const p of corridorLampPos(c)) _corrLampCache.push(p);
        }
      }
      const lit = !!G.corrLit;
      const s = VIEW.s;
      const glow = lit ? getCorrGlowSpr() : null;
      const gw = 4.7 * s, gh = 2.5 * s, ghw = gw * 0.5, ghh = gh * 0.5;
      const wScreen = typeof innerWidth === 'number' ? innerWidth : 1280;
      const hScreen = typeof innerHeight === 'number' ? innerHeight : 720;
      for (let i = 0; i < _corrLampCache.length; i++) {
        const p = _corrLampCache[i];
        const x = SX(p[0]), y = SY(p[1]);
        if (x < -gw || x > wScreen + gw || y < -gh || y > hScreen + gh) continue;
        if (lit) ctx.drawImage(glow, (x - ghw) | 0, (y - ghh) | 0, gw | 0, gh | 0);
        ctx.save(); ctx.translate(x, y); ctx.rotate(p[2]);
        ctx.fillStyle = lit ? 'rgba(196,246,255,.92)' : 'rgba(54,61,70,.95)';
        ctx.fillRect(-0.34 * s, -0.085 * s, 0.68 * s, 0.17 * s);
        if (lit) {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.55 + 0.25 * Math.sin(T * 3 + p[0])).toFixed(2) + ')';
          ctx.fillRect(-0.26 * s, -0.045 * s, 0.52 * s, 0.09 * s);
        }
        ctx.restore();
      }
    }

    function drawImgCropped(c, img, dx, dy, dw, dh, vwW, vwH) {
      if (!img || dw <= 0 || dh <= 0) return;
      const iw = img.naturalWidth || img.width || 0, ih = img.naturalHeight || img.height || 0;
      if (!iw || !ih) return;
      /* 只采样目标可视范围内的源图像素（外扩 2px 保证亚像素平滑边界与整图缩放完全一致） */
      const W = vwW || global.innerWidth || 1280, H = vwH || global.innerHeight || 720;
      const cx0 = Math.max(-2, dx), cy0 = Math.max(-2, dy);
      const cx1 = Math.min(W + 2, dx + dw), cy1 = Math.min(H + 2, dy + dh);
      if (cx1 <= cx0 || cy1 <= cy0) return;
      const u0 = (cx0 - dx) / dw, v0 = (cy0 - dy) / dh, u1 = (cx1 - dx) / dw, v1 = (cy1 - dy) / dh;
      c.drawImage(img, u0 * iw, v0 * ih, (u1 - u0) * iw, (v1 - v0) * ih, cx0, cy0, cx1 - cx0, cy1 - cy0);
    }

    function _resolveBaseTiles(M) {
      if (M && M.baseTiles && M.baseTiles.cols > 0 && M.baseTiles.rows > 0) {
        return { id: M.id || 'map', bt: M.baseTiles };
      }
      const curMap = (global.SKMaps && typeof global.SKMaps.current === 'function')
        ? global.SKMaps.current() : null;
      if (curMap && curMap.baseTiles && curMap.baseTiles.cols > 0 && curMap.baseTiles.rows > 0) {
        return { id: curMap.id || 'map', bt: curMap.baseTiles };
      }
      return null;
    }

    function _visibleTileRange(bt, fullX, fullY, fullW, fullH, vwW, vwH) {
      if (!bt || fullW <= 0 || fullH <= 0) return null;
      const W = vwW || global.innerWidth || 1280, H = vwH || global.innerHeight || 720;
      const tileW = fullW / bt.cols, tileH = fullH / bt.rows;
      if (tileW <= 0 || tileH <= 0) return null;
      const c0 = Math.max(0, Math.floor((-2 - fullX) / tileW));
      const c1 = Math.min(bt.cols - 1, Math.floor((W + 2 - fullX) / tileW));
      const r0 = Math.max(0, Math.floor((-2 - fullY) / tileH));
      const r1 = Math.min(bt.rows - 1, Math.floor((H + 2 - fullY) / tileH));
      if (c1 < c0 || r1 < r0) return null;
      return { r0: r0, r1: r1, c0: c0, c1: c1 };
    }

    function _tileReadySig(M, fullX, fullY, fullW, fullH, vwW, vwH) {
      const info = _resolveBaseTiles(M);
      const SA = global.SKAssets;
      if (!info || !SA || typeof SA.ensureBaseTile !== 'function') return '';
      const vis = _visibleTileRange(info.bt, fullX, fullY, fullW, fullH, vwW, vwH);
      if (!vis) return '';
      let mask = 0;
      for (let r = vis.r0; r <= vis.r1; r++) {
        for (let c = vis.c0; c <= vis.c1; c++) {
          if (SA.ensureBaseTile(info.id, info.bt, r, c)) {
            mask |= (1 << (r * info.bt.cols + c));
          }
        }
      }
      return info.id + ':' + mask;
    }

    function _drawTiledBase(ctx2d, base, M, fullX, fullY, fullW, fullH, vwW, vwH) {
      const info = _resolveBaseTiles(M);
      const SA = global.SKAssets;
      if (!info || !SA || typeof SA.ensureBaseTile !== 'function') {
        drawImgCropped(ctx2d, base, fullX, fullY, fullW, fullH, vwW, vwH);
        return;
      }
      const bt = info.bt;
      const vis = _visibleTileRange(bt, fullX, fullY, fullW, fullH, vwW, vwH);
      if (!vis) return;
      const readyTiles = [];
      let allReady = true;
      for (let r = vis.r0; r <= vis.r1; r++) {
        for (let c = vis.c0; c <= vis.c1; c++) {
          const im = SA.ensureBaseTile(info.id, bt, r, c);
          if (im) readyTiles.push({ r: r, c: c, im: im });
          else allReady = false;
        }
      }
      /* 瓦片未全量就绪前先绘单张 base 兜底，保证零黑块渐进清晰 */
      if (!allReady) {
        drawImgCropped(ctx2d, base, fullX, fullY, fullW, fullH, vwW, vwH);
      }
      for (let i = 0; i < readyTiles.length; i++) {
        const t = readyTiles[i];
        const tx0 = fullX + (t.c / bt.cols) * fullW;
        const ty0 = fullY + (t.r / bt.rows) * fullH;
        const tx1 = fullX + ((t.c + 1) / bt.cols) * fullW + (t.c < bt.cols - 1 ? 0.5 : 0);
        const ty1 = fullY + ((t.r + 1) / bt.rows) * fullH + (t.r < bt.rows - 1 ? 0.5 : 0);
        drawImgCropped(ctx2d, t.im, tx0, ty0, tx1 - tx0, ty1 - ty0, vwW, vwH);
      }
    }

    function drawBackground(G) {
      const M = curM();
      const hooks = _resolveHullHooks();
      if (hooks.drawBackground) {
        const hullOpts = {
          width: innerWidth, height: innerHeight, camX: VIEW.cx, camY: VIEW.cy,
          boundsW: M.bounds.w, boundsH: M.bounds.h,
          blackout: G.lightState === 2, alpha: G.lightState === 2 ? 0.48 : 0.96
        };
        /* 从当前地图 hullBg 透传背景真源（Map 2 近景 / Map 1 远景）；缺失自动回退默认远景 */
        const hb = (M && M.hullBg) || null;
        if (hb) {
          if (typeof hb.src === 'string' && hb.src) hullOpts.src = hb.src;
          if (typeof hb.scaleMul === 'number') hullOpts.scaleMul = hb.scaleMul;
          if (typeof hb.parallax === 'number') hullOpts.parallax = hb.parallax;
          if (typeof hb.maxShiftRatio === 'number') hullOpts.maxShiftRatio = hb.maxShiftRatio;
        }
        hooks.drawBackground(ctx, hullOpts);
      } else {
        ctx.fillStyle = G.lightState === 2 ? SKPal.n950 : SKPal.n800;
        ctx.fillRect(0, 0, innerWidth, innerHeight);
      }
    }

    function _resolveDarkImg() {
      const curMap = (global.SKMaps && typeof global.SKMaps.current === 'function')
        ? global.SKMaps.current() : null;
      if (curMap && !curMap.darkImg) return null;
      const dynDark = (typeof rtImg === 'function' ? rtImg('base_dark') : null) || (IMG && IMG.base_dark) || null;
      /* complete 守卫：未完整解码的暗图不参与绘制（防止半解码残图被叠进底图缓存） */
      if (dynDark && dynDark.complete === true && ((dynDark.naturalWidth || dynDark.width || 0) > 0) && ((dynDark.naturalHeight || dynDark.height || 0) > 0)) return dynDark;
      return null;
    }

    function _paintDarkOverlays(tctx, M, G, hooks, SXt, SYt, fullX, fullY, fullW, fullH, vwW, vwH, darkImg) {
      const hasDark = !!darkImg;
      if (!G.corrLit && hooks.traceCorridorsPath) {
        tctx.save();
        hooks.traceCorridorsPath(tctx, M, SXt, SYt, 0.26, 0.85);
        tctx.clip();
        if (hasDark) {
          drawImgCropped(tctx, darkImg, fullX, fullY, fullW, fullH, vwW, vwH);
          tctx.fillStyle = 'rgba(2,5,11,.22)';
          tctx.fillRect(fullX, fullY, fullW, fullH);
        } else {
          tctx.fillStyle = 'rgba(2,5,11,.68)';
          tctx.fill();
        }
        tctx.restore();
      }
      const unlitList = [];
      tctx.save();
      tctx.beginPath();
      for (const r of M.rooms) {
        if (G.lit[r.id]) continue;
        unlitList.push(r);
        r.poly.forEach((p, i) => i ? tctx.lineTo(SXt(p[0]), SYt(p[1])) : tctx.moveTo(SXt(p[0]), SYt(p[1])));
        tctx.closePath();
      }
      if (unlitList.length) {
        tctx.clip();
        if (hasDark) {
          drawImgCropped(tctx, darkImg, fullX, fullY, fullW, fullH, vwW, vwH);
          tctx.fillStyle = 'rgba(2,5,11,.28)';
          for (let ui = 0; ui < unlitList.length; ui++) {
            const rr = unlitList[ui].rect;
            tctx.fillRect(SXt(rr[0]), SYt(rr[1]), rr[2] * VIEW.s, rr[3] * VIEW.s);
          }
        } else {
          tctx.fillStyle = 'rgba(2,5,11,.72)'; tctx.fill();
        }
      }
      tctx.restore();
    }

    function drawWorldBg(state) {
      const G = (state && state.G) || (typeof getG === 'function' ? getG() : null);
      if (!G) return;
      const T = (state && state.T != null) ? state.T : 0;
      const dpr = (state && state.dpr != null) ? state.dpr : curDpr();
      const M = curM();
      const hooks = _resolveHullHooks();
      const base = rtImg('base');
      if (!mapReady(base)) {
        /* 2027-01-02 P0：切图瞬间新 base 未完整解码 —— 清掉旧地图缓存键并保持暗幕过渡，
           绝不回退绘制素模旧线框图（drawLegacyMap）闪帧；待 ok(base) 成立后再解锁首帧 */
        if (WBG.key) { WBG.key = ''; WBG.mRef = null; WBG.baseImg = null; }
        drawBackground(G);
        return;
      }
      const isBlackout = (G.lightState === 2);
      const darkImg = _resolveDarkImg();
      const hasDark = !!darkImg;
      /* 静态世界层位图缓存：3 组 o.save()/o.restore() 严格平衡 + 暗房合并单次 clip */
      const useBgCache = !isBlackout && !global.__SK_NO_BG_CACHE__;
      if (useBgCache) {
        /* Wo/Ho 以主画布真实像素为真源：innerWidth 与 cv.width/dpr 在系统缩放（125%/150%）、
           移动端地址栏伸缩下可能差 1px，曾导致裁切框判 false 落入整图硬贴回退（256px 错位） */
        const viewW = Math.max(1, Math.round(cv.width / dpr));
        const viewH = Math.max(1, Math.round(cv.height / dpr));
        const MARGIN = 256, Wo = viewW + MARGIN * 2, Ho = viewH + MARGIN * 2;
        const litSig = M.rooms.map(r => G.lit[r.id] ? 1 : 0).join(',');
        const curFullW = M.bounds.w * VIEW.s, curFullH = M.bounds.h * VIEW.s;
        /* 瓦片签名双基准：当前视口 + 已缓存覆盖区（WBG.ox0/oy0），任一区域新瓦片就绪立即触发重建 */
        const tileSigNow = _tileReadySig(M, VIEW.ox + MARGIN, VIEW.oy + MARGIN, curFullW, curFullH, Wo, Ho);
        const tileSigCache = _tileReadySig(M, (WBG.ox0 != null ? WBG.ox0 : VIEW.ox) + MARGIN, (WBG.oy0 != null ? WBG.oy0 : VIEW.oy) + MARGIN, curFullW, curFullH, Wo, Ho);
        const key = [Wo, Ho, dpr.toFixed(3), VIEW.s.toFixed(3), G.corrLit ? 1 : 0, G.lightState, hasDark ? 1 : 0, litSig, (M.hullBg && M.hullBg.src) || '', tileSigNow, tileSigCache].join('|');
        if (!WBG.c) WBG.c = document.createElement('canvas');
        if (WBG.c.width !== Math.round(Wo * dpr) || WBG.c.height !== Math.round(Ho * dpr)) {
          WBG.c.width = Math.round(Wo * dpr); WBG.c.height = Math.round(Ho * dpr); WBG.key = '';
        }
        let needBuild = (WBG.key !== key || WBG.mRef !== M || WBG.baseImg !== base);
        let shiftDevX = 0, shiftDevY = 0;
        if (!needBuild) {
          shiftDevX = Math.round((VIEW.ox - WBG.ox0) * dpr);
          shiftDevY = Math.round((VIEW.oy - WBG.oy0) * dpr);
          if (Math.abs(shiftDevX) > (MARGIN - 48) * dpr || Math.abs(shiftDevY) > (MARGIN - 48) * dpr) needBuild = true;
        }
        /* 裁切框合法性前置校验：越界直接纳入重建条件，从源头杜绝「越界后整图硬贴」的错误回退 */
        if (!needBuild) {
          const preSx = WBG.margin - shiftDevX, preSy = WBG.margin - shiftDevY;
          if (preSx < 0 || preSy < 0 || preSx + cv.width > WBG.c.width || preSy + cv.height > WBG.c.height) needBuild = true;
        }
        if (needBuild) {
          WBG.mRef = M; WBG.ox0 = VIEW.ox; WBG.oy0 = VIEW.oy;
          const o = WBG.c.getContext('2d');
          const SXo = x => x * VIEW.s + WBG.ox0 + MARGIN, SYo = y => y * VIEW.s + WBG.oy0 + MARGIN;
          o.setTransform(dpr, 0, 0, dpr, 0, 0);
          o.globalAlpha = 1; o.globalCompositeOperation = 'source-over'; o.filter = 'none';
          o.shadowBlur = 0; o.shadowOffsetX = 0; o.shadowOffsetY = 0; o.shadowColor = 'transparent';
          o.clearRect(0, 0, Wo, Ho);
          if (hooks.drawUndercut) hooks.drawUndercut(o, M, SXo, SYo, VIEW.s, false);
          o.save();
          if (hooks.traceClipPath) { hooks.traceClipPath(o, M, SXo, SYo); o.clip(); }
          const fullW = M.bounds.w * VIEW.s, fullH = M.bounds.h * VIEW.s, fullX = SXo(0), fullY = SYo(0);
          _drawTiledBase(o, base, M, fullX, fullY, fullW, fullH, Wo, Ho);
          /* 二图/通用底图微材质噪点层：按 M.bounds 自适应缩放的底图上叠一层 256 无缝金属细颗粒 */
          overlayMicroTexture(o, M, SXo, SYo, VIEW.s, fullX, fullY, fullW, fullH);
          _paintDarkOverlays(o, M, G, hooks, SXo, SYo, fullX, fullY, fullW, fullH, Wo, Ho, darkImg);
          if (hooks.drawCorridorRealism) hooks.drawCorridorRealism(o, M, SXo, SYo, VIEW.s, false);
          o.restore();
          if (global.SKPbrLight && SKPbrLight.drawRoomAtmosphere) {
            SKPbrLight.drawRoomAtmosphere(o, M, G.lit, false, SXo, SYo, VIEW.s, T);
          }
          WBG.key = key; WBG.Wo = Wo; WBG.Ho = Ho; WBG.margin = Math.round(MARGIN * dpr); WBG.baseImg = base;
          shiftDevX = 0; shiftDevY = 0;
        }
        const sxDev = WBG.margin - shiftDevX, syDev = WBG.margin - shiftDevY;
        const swDev = cv.width, shDev = cv.height;
        const prevSmooth = ctx.imageSmoothingEnabled, prevQ = ctx.imageSmoothingQuality;
        ctx.imageSmoothingEnabled = false;
        if (sxDev >= 0 && syDev >= 0 && sxDev + swDev <= WBG.c.width && syDev + shDev <= WBG.c.height) {
          ctx.drawImage(WBG.c, sxDev, syDev, swDev, shDev, 0, 0, swDev / dpr, shDev / dpr);
        } else {
          /* 理论不可达（越界已在上方提前触发重建）；兜底只裁合法交集，绝不整图硬贴造成 256px 错位露黑 */
          const sx = Math.max(0, Math.min(sxDev, WBG.c.width - 1));
          const sy = Math.max(0, Math.min(syDev, WBG.c.height - 1));
          const sw = Math.max(1, Math.min(swDev, WBG.c.width - sx));
          const sh = Math.max(1, Math.min(shDev, WBG.c.height - sy));
          ctx.drawImage(WBG.c, sx, sy, sw, sh, 0, 0, sw / dpr, sh / dpr);
        }
        ctx.imageSmoothingEnabled = prevSmooth;
        if (prevQ !== undefined) ctx.imageSmoothingQuality = prevQ;
        if (isBlackout && global.SKPbrLight && SKPbrLight.drawRoomAtmosphere) {
          SKPbrLight.drawRoomAtmosphere(ctx, M, G.lit, true, SX, SY, VIEW.s, T);
        }
        return;
      }

      /* 断电态原路径（逐帧红光脉冲） */
      if (hooks.drawUndercut) hooks.drawUndercut(ctx, M, SX, SY, VIEW.s, isBlackout);
      ctx.save();
      if (hooks.traceClipPath) { hooks.traceClipPath(ctx, M, SX, SY); ctx.clip(); }
      const fullW = M.bounds.w * VIEW.s, fullH = M.bounds.h * VIEW.s, fullX = SX(0), fullY = SY(0);
      if (isBlackout && hasDark) {
        drawImgCropped(ctx, darkImg, fullX, fullY, fullW, fullH);
      } else {
        _drawTiledBase(ctx, base, M, fullX, fullY, fullW, fullH);
        _paintDarkOverlays(ctx, M, G, hooks, SX, SY, fullX, fullY, fullW, fullH, undefined, undefined, darkImg);
      }
      if (hooks.drawCorridorRealism) hooks.drawCorridorRealism(ctx, M, SX, SY, VIEW.s, isBlackout);
      ctx.restore();
      if (global.SKPbrLight && SKPbrLight.drawRoomAtmosphere) {
        SKPbrLight.drawRoomAtmosphere(ctx, M, G.lit, false, SX, SY, VIEW.s, T);
      }
    }

    function resetWbg() {
      PAT = {};
      WBG.key = '';
      WBG.mRef = null;
      WBG.baseImg = null;
      _corrLampCache = null;
      _corrLampMRef = null;
    }

    return {
      drawBackground: drawBackground,
      drawWorldBg: drawWorldBg,
      drawCorridorLights: drawCorridorLights,
      drawImgCropped: drawImgCropped,
      resetWbg: resetWbg
    };
  }

  global.SKRenderWorldBg = { create: create };
})(window);

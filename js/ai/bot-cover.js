/* =============================================================
 * SKBotCover · 四级掩体感知、半身架枪与三态探头战术模块
 * 职责：SKGeo 四档掩体真源 / 零GC弹道遮挡 / low-knee贴背架枪 / 三态探头防抖状态机 / 走廊避障脱困
 * 规范：零构建 IIFE、严守 R20（不给 AI 任何额外属性/透视/减伤）。
 * ============================================================= */
(function (global) {
  'use strict';

  function coverCfg() {
    return (global.SKSanity && global.SKSanity.COVER_AI) || {
      agentRadius: 0.28, probeDist: 1.05, rayPad: 0.08, peekDists: [0.85, 1.15, 1.4],
      tacticalRange: 4.5, coverBackPad: 0.65, blastWarnRange: 6.2,
      stuckSec: 0.35, stuckMinMove: 0.09, unstuckPush: 1.05
    };
  }
  function getCorrCoverApi() { return global.SKCorridorCover || null; }
  function getCorrWalls() {
    var api = getCorrCoverApi();
    var ws = (api && typeof api.getWalls === 'function') ? api.getWalls() : null;
    return Array.isArray(ws) ? ws : [];
  }
  function _wCenter(w) { return [w.cx != null ? w.cx : (w.x + w.w * 0.5), w.cy != null ? w.cy : (w.y + w.h * 0.5)]; }
  function _finder(ctx) {
    return (ctx && typeof ctx.findPath === 'function') ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
  }

  function segHitsAABBLocal(x0, y0, x1, y1, minX, minY, maxX, maxY) {
    if (global.SKGeo && typeof global.SKGeo.segHitsAABB === 'function') {
      return global.SKGeo.segHitsAABB(x0, y0, x1, y1, minX, minY, maxX, maxY);
    }
    var dx = x1 - x0, dy = y1 - y0, tmin = 0.001, tmax = 0.999, t1, t2, tmp;
    if (Math.abs(dx) < 1e-9) { if (x0 < minX || x0 > maxX) return false; }
    else { t1 = (minX - x0) / dx; t2 = (maxX - x0) / dx; if (t1 > t2) { tmp = t1; t1 = t2; t2 = tmp; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    if (Math.abs(dy) < 1e-9) { if (y0 < minY || y0 > maxY) return false; }
    else { t1 = (minY - y0) / dy; t2 = (maxY - y0) / dy; if (t1 > t2) { tmp = t1; t1 = t2; t2 = tmp; } if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; if (tmin > tmax) return false; }
    return tmin <= tmax && tmax > 0.001 && tmin < 0.999;
  }

  var _VALID_TIERS = { high: 1, glass: 1, low: 1, knee: 1 };
  function getCoverTier(c) {
    if (!c) return null;
    if (typeof c.tier === 'string' && _VALID_TIERS[c.tier]) return c.tier;
    if (global.SKGeo && typeof global.SKGeo.coverMeta === 'function') {
      var meta = global.SKGeo.coverMeta(c.kind || c);
      if (meta && meta.tier && _VALID_TIERS[meta.tier]) return meta.tier;
    }
    return (c.mat === 'glass' || c.material === 'glass') ? 'glass' : (c.knee ? 'knee' : (c.low ? 'low' : 'high'));
  }
  function isBulletBlockingCover(c) {
    if (!c || c.passable || c.walkable) return false;
    var hasPoly = Array.isArray(c.poly) && c.poly.length >= 3, hasRect = (c.w > 0 && c.h > 0);
    if (!hasPoly && !hasRect) return false;
    if (global.SKGeo && typeof global.SKGeo.coverBlocksBullet === 'function' && hasRect) return !!global.SKGeo.coverBlocksBullet(c);
    var tier = getCoverTier(c);
    return tier === 'high' || tier === 'glass';
  }
  function isSolidStaticCover(c) { return isBulletBlockingCover(c); }

  function coverBounds(c) {
    if (!c) return null;
    if (Array.isArray(c.poly) && c.poly.length >= 3) {
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var i = 0; i < c.poly.length; i++) {
        var px = c.poly[i][0], py = c.poly[i][1];
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
      }
      return { x0: x0, y0: y0, x1: x1, y1: y1, cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5, hx: (x1 - x0) * 0.5, hy: (y1 - y0) * 0.5, poly: c.poly };
    }
    if (!(c.w > 0) || !(c.h > 0)) return null;
    return { x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h, cx: c.x + c.w * 0.5, cy: c.y + c.h * 0.5, hx: c.w * 0.5, hy: c.h * 0.5, poly: null };
  }

  /* 沿射线 (ox, oy) + t*(ux, uy) 求穿出多边形边界的最大正距离 t，用于弧形/斜向 polyCover 精确贴边 */
  function _polyRayExitDist(ox, oy, ux, uy, poly) {
    if (!Array.isArray(poly) || poly.length < 3) return -1;
    var maxT = -1;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var ax = poly[j][0], ay = poly[j][1];
      var ex = poly[i][0] - ax, ey = poly[i][1] - ay;
      var denom = ux * ey - uy * ex;
      if (Math.abs(denom) < 1e-8) continue;
      var qx = ax - ox, qy = ay - oy;
      var t = (qx * ey - qy * ex) / denom;
      var u = (qx * uy - qy * ux) / denom;
      if (t >= 0 && u >= -1e-4 && u <= 1 + 1e-4 && t > maxT) maxT = t;
    }
    return maxT;
  }

  function _coverEdgeDist(b, ux, uy) {
    if (b.poly) {
      var pt = _polyRayExitDist(b.cx, b.cy, ux, uy, b.poly);
      if (pt > 0.05) return pt;
    }
    return Math.min(
      (Math.abs(ux) * b.hy > Math.abs(uy) * b.hx) ? (b.hx / Math.max(1e-4, Math.abs(ux))) : (b.hy / Math.max(1e-4, Math.abs(uy))),
      Math.hypot(b.hx, b.hy)
    );
  }

  function segHitsCoverItem(x0, y0, x1, y1, c, pad) {
    var p = pad || 0;
    var b = coverBounds(c);
    if (!b) return false;
    var sMinX = (x0 < x1 ? x0 : x1) - p, sMaxX = (x0 > x1 ? x0 : x1) + p;
    var sMinY = (y0 < y1 ? y0 : y1) - p, sMaxY = (y0 > y1 ? y0 : y1) + p;
    if (b.x0 - p > sMaxX || b.x1 + p < sMinX || b.y0 - p > sMaxY || b.y1 + p < sMinY) return false;
    if (b.poly && global.SKGeo && typeof global.SKGeo.segHitsPoly === 'function') {
      return !!global.SKGeo.segHitsPoly(x0, y0, x1, y1, b.poly);
    }
    return segHitsAABBLocal(x0, y0, x1, y1, b.x0 - p, b.y0 - p, b.x1 + p, b.y1 + p);
  }

  function pointInCorrWall(px, py, pad) {
    var api = getCorrCoverApi(), ws = getCorrWalls(), p = pad != null ? pad : 0.22;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i]; if (!w) continue;
      if (api && typeof api.pointInWall === 'function') { if (api.pointInWall(w, px, py, p)) return true; }
      else if (w.w > 0 && w.h > 0 && px >= w.x - p && px <= w.x + w.w + p && py >= w.y - p && py <= w.y + w.h + p) return true;
    }
    return false;
  }

  function corrSegHits(x0, y0, x1, y1, pad) {
    var api = getCorrCoverApi(), p = pad != null ? pad : coverCfg().rayPad;
    if (api && typeof api.anySegHits === 'function') return !!api.anySegHits(x0, y0, x1, y1, p);
    var ws = getCorrWalls();
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i]; if (!w) continue;
      if (api && typeof api.segHitsWall === 'function') { if (api.segHitsWall(w, x0, y0, x1, y1, p)) return true; }
      else if (w.w > 0 && w.h > 0 && segHitsAABBLocal(x0, y0, x1, y1, w.x - p, w.y - p, w.x + w.w + p, w.y + w.h + p)) return true;
    }
    return false;
  }

  /* 弹道遮挡精确结果缓存（固定槽位零 GC，识别 high + glass 静物与走廊掩体） */
  var _cbsCache = new Float64Array(8192 * 7);
  var _cbsCoverRef = null, _cbsSeed = -999;
  function coverBlocksSeg(x0, y0, x1, y1, pad, M) {
    var p = pad != null ? pad : coverCfg().rayPad;
    var cc = global.SKCorridorCover;
    var seed = (cc && typeof cc.getSeed === 'function') ? cc.getSeed() : 0;
    var cref = (M && M.cover) ? M.cover : null;
    if (cref !== _cbsCoverRef || seed !== _cbsSeed) { _cbsCache.fill(0); _cbsCoverRef = cref; _cbsSeed = seed; }
    var slot = ((Math.imul(Math.round(x0 * 4096), 73856093) ^ Math.imul(Math.round(y0 * 4096), 19349663) ^
                 Math.imul(Math.round(x1 * 4096), 83492791) ^ Math.imul(Math.round(y1 * 4096), 2654435761) ^
                 Math.imul(Math.round(p * 10000), 97531)) >>> 0) & 8191;
    var b = slot * 7;
    if (_cbsCache[b + 6] === 1 && _cbsCache[b] === x0 && _cbsCache[b + 1] === y0 &&
        _cbsCache[b + 2] === x1 && _cbsCache[b + 3] === y1 && _cbsCache[b + 4] === p) {
      return _cbsCache[b + 5] === 1;
    }
    var res = _coverBlocksSegUncached(x0, y0, x1, y1, p, M);
    _cbsCache[b] = x0; _cbsCache[b + 1] = y0; _cbsCache[b + 2] = x1; _cbsCache[b + 3] = y1; _cbsCache[b + 4] = p;
    _cbsCache[b + 5] = res ? 1 : 0; _cbsCache[b + 6] = 1;
    return res;
  }

  function _coverBlocksSegUncached(x0, y0, x1, y1, p, M) {
    if (corrSegHits(x0, y0, x1, y1, p)) return true;
    if (typeof global.SKCoverBlocksRay === 'function' && global.SKCoverBlocksRay(x0, y0, x1, y1)) return true;
    if (M && M.cover) {
      var cov = M.cover;
      for (var i = 0; i < cov.length; i++) {
        var c = cov[i];
        if (!isBulletBlockingCover(c)) continue;
        if (segHitsCoverItem(x0, y0, x1, y1, c, p)) return true;
      }
    }
    return false;
  }

  function nearestCorrWall(px, py, maxDist) {
    var api = getCorrCoverApi(), lim = maxDist != null ? maxDist : coverCfg().tacticalRange;
    if (api && typeof api.nearestWall === 'function') {
      var res = api.nearestWall(px, py, lim);
      if (!res) return null;
      var w0 = res.wall || res, c0 = _wCenter(w0);
      return { wall: w0, dist: res.dist != null ? res.dist : Math.hypot(c0[0] - px, c0[1] - py) };
    }
    var ws = getCorrWalls(), best = null, bestD = lim;
    for (var i = 0; i < ws.length; i++) {
      if (!ws[i]) continue;
      var c = _wCenter(ws[i]), d = Math.hypot(c[0] - px, c[1] - py);
      if (d <= bestD) { bestD = d; best = ws[i]; }
    }
    return best ? { wall: best, dist: bestD } : null;
  }

  /* 计算走廊掩体开放通道方向（优先沿 -wallSide 侧，并以 free() 校验兜底） */
  function wallOpenDir(w, freeFn) {
    if (!w) return [1, 0];
    var nx = w.cos != null ? w.cos : Math.cos(w.normalAng || 0), ny = w.sin != null ? w.sin : Math.sin(w.normalAng || 0);
    var nl = Math.hypot(nx, ny);
    if (nl < 1e-6) { nx = 1; ny = 0; } else { nx /= nl; ny /= nl; }
    var side = (w.wallSide === 1 || w.wallSide === -1) ? -w.wallSide : 1;
    var dx = nx * side, dy = ny * side;
    if (typeof freeFn === 'function') {
      var c = _wCenter(w), span = (w.hx != null ? w.hx : Math.max(w.w || 0.8, w.h || 0.8) * 0.5) + 0.75;
      if (!freeFn(c[0] + dx * span, c[1] + dy * span) && freeFn(c[0] - dx * span, c[1] - dy * span)) return [-dx, -dy];
    }
    return [dx, dy];
  }

  /* 弹道被高掩体/防弹玻璃/走廊掩体阻挡时，沿开放侧探出 0.85~1.4 米（宽体高掩体自动追加端角探头位） */
  function computePeekSpot(ctx, a, tx, ty) {
    if (!a) return null;
    var api = getCorrCoverApi(), ws = getCorrWalls(), cfg = coverCfg(), pad = cfg.rayPad;
    var hitW = null, bestD = 1e9;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i]; if (!w) continue;
      var hit = (api && typeof api.segHitsWall === 'function') ? api.segHitsWall(w, a.x, a.y, tx, ty, pad)
        : (w.w > 0 && w.h > 0 && segHitsAABBLocal(a.x, a.y, tx, ty, w.x - pad, w.y - pad, w.x + w.w + pad, w.y + w.h + pad));
      if (!hit) continue;
      var wc = _wCenter(w), d = Math.hypot(wc[0] - a.x, wc[1] - a.y);
      if (d < bestD) { bestD = d; hitW = w; }
    }
    var freeFn = ctx && ctx.free, M = ctx && ctx.M, dirs = [];
    var hitC = null;
    if (!hitW && M && M.cover) {
      var bestCD = 1e9;
      for (var ci = 0; ci < M.cover.length; ci++) {
        var cv = M.cover[ci];
        if (!isBulletBlockingCover(cv) || !segHitsCoverItem(a.x, a.y, tx, ty, cv, pad)) continue;
        var cb = coverBounds(cv); if (!cb) continue;
        var cd = Math.hypot(cb.cx - a.x, cb.cy - a.y);
        if (cd < bestCD) { bestCD = cd; hitC = cb; }
      }
    }
    var ang = Math.atan2(ty - a.y, tx - a.x), px = -Math.sin(ang), py = Math.cos(ang);
    if (hitW) { var od = wallOpenDir(hitW, freeFn); dirs.push(od, [-od[0], -od[1]]); }
    else { dirs.push([px, py], [-px, -py]); }
    var dists = cfg.peekDists || [0.85, 1.15, 1.4], fallbackOpen = null;
    for (var di = 0; di < dirs.length; di++) {
      for (var k = 0; k < dists.length; k++) {
        var nx = a.x + dirs[di][0] * dists[k], ny = a.y + dirs[di][1] * dists[k];
        if ((freeFn && !freeFn(nx, ny)) || pointInCorrWall(nx, ny, cfg.agentRadius) || corrSegHits(a.x, a.y, nx, ny, cfg.agentRadius * 0.85)) continue;
        if (!fallbackOpen && di === 0) fallbackOpen = { x: nx, y: ny, wall: hitW, partial: true };
        if (!coverBlocksSeg(nx, ny, tx, ty, pad, M) && (!ctx || !ctx.losNow || ctx.losNow(nx, ny, tx, ty))) return { x: nx, y: ny, wall: hitW };
      }
    }
    /* 宽体静态高掩体（如仓库重型货架）中段：沿垂直视线方向测算左右端角外 0.6 米探头位 */
    if (hitC) {
      var minProj = 1e9, maxProj = -1e9;
      if (hitC.poly) {
        for (var pi = 0; pi < hitC.poly.length; pi++) {
          var pr = (hitC.poly[pi][0] - a.x) * px + (hitC.poly[pi][1] - a.y) * py;
          if (pr < minProj) minProj = pr; if (pr > maxProj) maxProj = pr;
        }
      } else {
        var cxs = [hitC.x0, hitC.x1], cys = [hitC.y0, hitC.y1];
        for (var xi = 0; xi < 2; xi++) for (var yi = 0; yi < 2; yi++) {
          var pr2 = (cxs[xi] - a.x) * px + (cys[yi] - a.y) * py;
          if (pr2 < minProj) minProj = pr2; if (pr2 > maxProj) maxProj = pr2;
        }
      }
      var edgeOffs = [maxProj + 0.6, minProj - 0.6];
      if (Math.abs(edgeOffs[1]) < Math.abs(edgeOffs[0])) { var sw = edgeOffs[0]; edgeOffs[0] = edgeOffs[1]; edgeOffs[1] = sw; }
      for (var ei = 0; ei < edgeOffs.length; ei++) {
        var off = edgeOffs[ei];
        if (Math.abs(off) <= 1.4 || Math.abs(off) > 4.2) continue;
        var ex = a.x + px * off, ey = a.y + py * off;
        if ((freeFn && !freeFn(ex, ey)) || pointInCorrWall(ex, ey, cfg.agentRadius)) continue;
        if (!coverBlocksSeg(ex, ey, tx, ty, pad, M) && (!ctx || !ctx.losNow || ctx.losNow(ex, ey, tx, ty))) {
          return { x: ex, y: ey, wall: null };
        }
      }
    }
    return fallbackOpen;
  }

  /* 移动避障：直奔目标前探测短射线是否命中走廊掩体，命中则重算 A* 或沿开口侧平滑侧滑 */
  function avoidCorridorCover(ctx, a, dt, tx, ty, opts) {
    if (!a || tx == null || ty == null) return false;
    var cfg = coverCfg(), dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
    if (d < 0.15) return false;
    var probe = Math.min(d, (opts && opts.probeDist) || cfg.probeDist), r = (opts && opts.agentRadius) || cfg.agentRadius;
    if (!corrSegHits(a.x, a.y, a.x + (dx / d) * probe, a.y + (dy / d) * probe, r)) return false;
    var finder = _finder(ctx);
    if (finder && (a._covRepathCD || 0) <= 0) {
      a._covRepathCD = 0.25;
      var p = finder(a.x, a.y, tx, ty);
      if (p && p.length > 1) { a.path = p; a._pathCD = 0.35; return true; }
    }
    var near = nearestCorrWall(a.x, a.y, 2.6);
    if (near && near.wall) {
      var od = wallOpenDir(near.wall, ctx && ctx.free), sp = (ctx && ctx.moveSpeed) ? ctx.moveSpeed(a) : 3.6;
      var slide = Math.min(0.95, Math.max(0.35, sp * (dt || 0.05) * 4));
      var sx = a.x + od[0] * slide, sy = a.y + od[1] * slide;
      if ((!ctx || !ctx.free || ctx.free(sx, sy)) && !pointInCorrWall(sx, sy, r)) { a.path = [[sx, sy], [tx, ty]]; a._pathCD = 0.25; return true; }
    }
    return false;
  }

  /* 停滞脱困：卡在走廊掩体角点时按多向候选微调脱困点并重建路径，连续停滞 >= 1.2s 强制推出碰撞壳 */
  function unstuckFromCover(ctx, a, dt, tx, ty) {
    if (!a) return false;
    var cfg = coverCfg(), dSec = dt > 0 ? dt : 0.05;
    if ((a._covRepathCD || 0) > 0) a._covRepathCD = Math.max(0, a._covRepathCD - dSec);
    if (!(a.moving || (a.path && a.path.length)) || a._covLastX == null || a._covLastY == null) {
      a._covStuckT = 0; a._covStuckTotalT = 0; a._covLastX = a.x; a._covLastY = a.y; return false;
    }
    if (Math.hypot(a.x - a._covLastX, a.y - a._covLastY) < cfg.stuckMinMove * (dSec / 0.35)) {
      a._covStuckT = (a._covStuckT || 0) + dSec;
      a._covStuckTotalT = (a._covStuckTotalT || 0) + dSec;
    } else {
      a._covStuckT = 0; a._covStuckTotalT = 0; a._covLastX = a.x; a._covLastY = a.y; return false;
    }
    var geo = global.SKGeo;
    if (a._covStuckTotalT >= 1.2) {
      a._covStuckTotalT = 0; a._covStuckT = 0; a._covLastX = a.x; a._covLastY = a.y;
      if (a.path && a.path.length) a.path.shift();
      var agentR = (geo && geo.AGENT_R) ? geo.AGENT_R : 0.30;
      if (geo && typeof geo.pushOutCorridor === 'function') {
        var po = geo.pushOutCorridor(a.x, a.y, agentR);
        if (po && po.hit) { a.x = po.x; a.y = po.y; }
      }
      var nfFn = (ctx && typeof ctx.nearestFree === 'function') ? ctx.nearestFree
        : (geo && typeof geo.nearestFree === 'function' ? geo.nearestFree : null);
      if (nfFn) {
        var nf = nfFn(a.x, a.y, agentR);
        if (nf && nf.length >= 2) { a.x = nf[0]; a.y = nf[1]; }
      }
      var fHard = _finder(ctx);
      if (tx != null && ty != null && fHard) {
        var rp = fHard(a.x, a.y, tx, ty);
        a.path = (rp && rp.length) ? rp : null;
      } else {
        a.path = null;
      }
      a._pathCD = 0.25;
      return true;
    }
    if (a._covStuckT < cfg.stuckSec) return false;
    a._covStuckT = 0; a._covLastX = a.x; a._covLastY = a.y;
    var ox0 = 0, oy0 = 0, hasNear = false;
    var near = nearestCorrWall(a.x, a.y, 2.4);
    if (near && near.wall) {
      var od = wallOpenDir(near.wall, ctx && ctx.free);
      ox0 = od[0]; oy0 = od[1]; hasNear = true;
    } else if (ctx && ctx.M && ctx.M.cover && ctx.M.cover.length) {
      /* 无走廊掩体（如 Map 2）时，按最近室内静物掩体外推法线触发 0.35s 轻度侧滑脱困 */
      var covs = ctx.M.cover, bestCD = 1.6, bestB = null;
      for (var ci = 0; ci < covs.length; ci++) {
        var cc = covs[ci];
        if (!cc || cc.passable || cc.walkable) continue;
        var cb = coverBounds(cc); if (!cb) continue;
        var clx = Math.max(cb.x0, Math.min(cb.x1, a.x)), cly = Math.max(cb.y0, Math.min(cb.y1, a.y));
        var cd = Math.hypot(a.x - clx, a.y - cly);
        if (cd < bestCD) { bestCD = cd; bestB = cb; }
      }
      if (bestB) {
        var ndx = a.x - bestB.cx, ndy = a.y - bestB.cy, ndl = Math.hypot(ndx, ndy);
        if (ndl > 1e-4) { ox0 = ndx / ndl; oy0 = ndy / ndl; } else { ox0 = 1; oy0 = 0; }
        hasNear = true;
      }
    }
    if (!hasNear) return false;
    var tx0 = -oy0, ty0 = ox0, S2 = Math.SQRT1_2;
    var dirs = [
      [ox0, oy0], [-ox0, -oy0], [tx0, ty0], [-tx0, -ty0],
      [(ox0 + tx0) * S2, (oy0 + ty0) * S2],
      [(ox0 - tx0) * S2, (oy0 - ty0) * S2],
      [(-ox0 + tx0) * S2, (-oy0 + ty0) * S2],
      [(-ox0 - tx0) * S2, (-oy0 - ty0) * S2]
    ];
    var dists = [0.65, 1.05, 1.45];
    var canStandFn = (ctx && typeof ctx.canStand === 'function') ? ctx.canStand
      : (geo && typeof geo.canStand === 'function' ? geo.canStand : null);
    for (var di = 0; di < dirs.length; di++) {
      for (var ki = 0; ki < dists.length; ki++) {
        var ux = a.x + dirs[di][0] * dists[ki], uy = a.y + dirs[di][1] * dists[ki];
        if (canStandFn ? !canStandFn(ux, uy, 0.32) : (ctx && ctx.free && !ctx.free(ux, uy))) continue;
        if (corrSegHits(a.x, a.y, ux, uy, 0.28)) continue;
        var finder = _finder(ctx), tail = (tx != null && ty != null && finder) ? finder(ux, uy, tx, ty) : null;
        a.path = (tail && tail.length) ? [[ux, uy]].concat(tail) : ((tx != null && ty != null) ? [[ux, uy], [tx, ty]] : [[ux, uy]]);
        a._pathCD = 0.35; return true;
      }
    }
    return false;
  }

  /* 通用高掩体/防弹玻璃/走廊掩体背面选点：找背离威胁一侧的掩护位 */
  function pickCoverPeekSpot(ctx, a, threat, stayFn, maxR) {
    var M = ctx && ctx.M, covers = (M && M.cover) ? M.cover : [], corrWalls = getCorrWalls();
    if (!a || !threat || (!covers.length && !corrWalls.length)) return null;
    var cfg = coverCfg(), rCap = maxR != null ? maxR : 5.5, rCapSq = rCap * rCap, best = null, bestD = 1e9;
    function evalBack(cx, cy, push, bonus, extra) {
      var dxMe = cx - a.x, dyMe = cy - a.y, dMeSq = dxMe * dxMe + dyMe * dyMe;
      if (dMeSq > rCapSq) return;
      var dMe = Math.sqrt(dMeSq);
      var vx = cx - threat.x, vy = cy - threat.y, vl = Math.hypot(vx, vy); if (vl < 0.4) return;
      var sx = cx + (vx / vl) * push, sy = cy + (vy / vl) * push;
      if ((ctx.free && !ctx.free(sx, sy)) || pointInCorrWall(sx, sy, cfg.agentRadius) || (stayFn && !stayFn(sx, sy))) return;
      var blocks = coverBlocksSeg(threat.x, threat.y, sx, sy, cfg.rayPad, M) || !!(ctx.losNow && !ctx.losNow(threat.x, threat.y, sx, sy));
      var sc = dMe - (blocks ? bonus : 0);
      if (sc < bestD) { bestD = sc; best = Object.assign({ x: sx, y: sy, blocks: blocks }, extra); }
    }
    for (var i = 0; i < covers.length; i++) {
      var cv = covers[i]; if (!isBulletBlockingCover(cv)) continue;
      var b = coverBounds(cv); if (!b) continue;
      var dx0 = b.cx - a.x, dy0 = b.cy - a.y;
      if (dx0 * dx0 + dy0 * dy0 > rCapSq) continue;
      var vx0 = b.cx - threat.x, vy0 = b.cy - threat.y, vl0 = Math.hypot(vx0, vy0);
      var edgeSpan = vl0 > 0.4 ? _coverEdgeDist(b, vx0 / vl0, vy0 / vl0) : Math.max(b.hx, b.hy);
      evalBack(b.cx, b.cy, edgeSpan + 0.72, 3.5, { tier: getCoverTier(cv) });
    }
    for (var j = 0; j < corrWalls.length; j++) {
      var cw = corrWalls[j]; if (!cw) continue;
      var wc = _wCenter(cw);
      var dx1 = wc[0] - a.x, dy1 = wc[1] - a.y;
      if (dx1 * dx1 + dy1 * dy1 > rCapSq) continue;
      var hy = cw.hy != null ? cw.hy : Math.min(cw.w || 0.6, cw.h || 0.6) * 0.5;
      evalBack(wc[0], wc[1], hy + (cfg.coverBackPad != null ? cfg.coverBackPad : 0.65), 4.0, { isCorridorCover: true, tier: 'high' });
    }
    return best;
  }

  /* 半身掩体（low / knee）贴背架枪选位：背离威胁贴边 0.45~0.75 米，确保越掩体可射且享受方向性 hitRMul */
  function pickHalfCoverSpot(ctx, a, threat, anchor, maxDist) {
    var M = ctx && ctx.M, covers = (M && M.cover) ? M.cover : null;
    if (!a || !threat || !covers || !covers.length) return null;
    var cfg = coverCfg(), lim = maxDist != null ? maxDist : 5.0, limSq = lim * lim, freeFn = ctx && ctx.free;
    var stayFn = (typeof anchor === 'function') ? anchor : null;
    var ancPt = (anchor && typeof anchor === 'object' && anchor.x != null && anchor.y != null) ? anchor : null;
    var ancMaxR = (ancPt && ancPt.maxR != null) ? ancPt.maxR : 6.0, ancMaxRSq = ancMaxR * ancMaxR;
    var best = null, bestSc = -1e9, edgePads = [0.55, 0.72], latOffs = [0, 0.35, -0.35];
    for (var i = 0; i < covers.length; i++) {
      var c = covers[i], tier = getCoverTier(c);
      if (tier !== 'low' && tier !== 'knee') continue;
      var b = coverBounds(c);
      if (!b) continue;
      var rLim = lim + Math.max(b.hx, b.hy), dxC = b.cx - a.x, dyC = b.cy - a.y;
      if (dxC * dxC + dyC * dyC > rLim * rLim) continue;
      var vx = b.cx - threat.x, vy = b.cy - threat.y, vl = Math.hypot(vx, vy);
      if (vl < 0.6) continue;
      var ux = vx / vl, uy = vy / vl, px = -uy, py = ux;
      var edgeD = _coverEdgeDist(b, ux, uy);
      for (var ep = 0; ep < edgePads.length; ep++) {
        var push = edgeD + edgePads[ep];
        for (var lo = 0; lo < latOffs.length; lo++) {
          var lat = latOffs[lo], nx = b.cx + ux * push + px * lat, ny = b.cy + uy * push + py * lat;
          var dxM = nx - a.x, dyM = ny - a.y, dToMeSq = dxM * dxM + dyM * dyM;
          if (dToMeSq > limSq) continue;
          var dAnc = 0;
          if (ancPt) {
            var dxA = nx - ancPt.x, dyA = ny - ancPt.y, dAncSq = dxA * dxA + dyA * dyA;
            if (dAncSq > ancMaxRSq) continue;
            dAnc = Math.sqrt(dAncSq);
          }
          if ((freeFn && !freeFn(nx, ny)) || pointInCorrWall(nx, ny, cfg.agentRadius) || (stayFn && !stayFn(nx, ny))) continue;
          if (coverBlocksSeg(nx, ny, threat.x, threat.y, cfg.rayPad, M) || (ctx && ctx.losNow && !ctx.losNow(nx, ny, threat.x, threat.y))) continue;
          if (!segHitsCoverItem(nx, ny, threat.x, threat.y, c, 0.04)) continue;
          var dToMe = Math.sqrt(dToMeSq);
          var sc = (tier === 'low' ? 2.4 : 1.1) - dToMe * 0.65 - dAnc * 0.35 - Math.abs(lat) * 0.25;
          if (sc > bestSc) { bestSc = sc; best = { x: nx, y: ny, cover: c, tier: tier, cx: b.cx, cy: b.cy, ux: ux, uy: uy }; }
        }
      }
    }
    return best;
  }

  /* 内部防抖移动：校验 _pathCD 且目标点变化 >=0.45 米或无路径时才重算路径，结合避障与脱困 */
  function _moveCombatSpot(ctx, a, dt, spot, speedMul) {
    if (!a || !spot) return;
    var dSec = dt > 0 ? dt : 0.05;
    if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dSec);
    var gx = spot.x, gy = spot.y;
    if (Math.hypot(gx - a.x, gy - a.y) <= 0.32) { a.moving = false; return; }
    var prev = a._covGoalPt;
    var needRepath = !prev || Math.hypot(gx - prev.x, gy - prev.y) >= 0.45 || !a.path || !a.path.length;
    if ((a._pathCD || 0) <= 0 && needRepath) {
      a._covGoalPt = { x: gx, y: gy };
      if (!avoidCorridorCover(ctx, a, dSec, gx, gy)) {
        var finder = _finder(ctx), p = finder ? finder(a.x, a.y, gx, gy) : null;
        a.path = (p && p.length) ? p : [[gx, gy]];
      }
      a._pathCD = 0.35;
    }
    unstuckFromCover(ctx, a, dSec, gx, gy);
    if (ctx && ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dSec, ctx.moveSpeed(a) * (speedMul != null ? speedMul : 1));
  }
  function _readAgentHp(a) { return !a ? 0 : (a._extHp != null ? a._extHp : (a._brawlHp != null ? a._brawlHp : (a.hp != null ? a.hp : 100))); }

  /* 统一交火掩体状态机（防抖、防鬼畜）：
     场景 A：low/knee 半身掩体贴背架枪（每 1.0~1.5s 背面 ±0.35 米微调）
     场景 B：high/glass/走廊掩体三态探头（hold 0.45~0.85s / peek 0.65~1.15s / duck 0.45~0.80s）
     场景 C：无掩体轻量战术横移（每 0.85~1.30s 切向） */
  function tickCoverCombat(ctx, a, dt, threat, opts) {
    if (!a || !threat) return { handled: false, canShoot: true, phase: 'none', spot: null };
    opts = opts || {};
    var dSec = dt > 0 ? dt : 0.05, M = ctx && ctx.M, cfg = coverCfg(), pad = cfg.rayPad;
    var maxDist = opts.maxDist != null ? opts.maxDist : 5.0, anchor = opts.anchor || null;
    var stayFn = opts.stayFn || (typeof anchor === 'function' ? anchor : null);
    var ancPt = (anchor && typeof anchor === 'object' && anchor.x != null) ? anchor : null;
    var ancMaxR = (ancPt && ancPt.maxR != null) ? ancPt.maxR : 6.0;
    var checkStay = function (x, y) { return (!stayFn || stayFn(x, y)) && (!ancPt || Math.hypot(x - ancPt.x, y - ancPt.y) <= ancMaxR); };

    /* 掉血与换弹状态追踪 */
    var curHp = _readAgentHp(a);
    if (a._covLastHp != null && curHp < a._covLastHp) { a._covDmgAcc = (a._covDmgAcc || 0) + (a._covLastHp - curHp); a._covHurtT = 0.65; }
    a._covLastHp = curHp;
    if ((a._covHurtT || 0) > 0) a._covHurtT = Math.max(0, a._covHurtT - dSec);
    var reloading = (a._rifleReloadT || 0) > 0, shotBlocked = coverBlocksSeg(a.x, a.y, threat.x, threat.y, pad, M);
    a._covPhaseT = Math.max(0, (a._covPhaseT || 0) - dSec);
    if ((a._covHalfScanCD || 0) > 0) a._covHalfScanCD = Math.max(0, a._covHalfScanCD - dSec);
    if ((a._covBackScanCD || 0) > 0) a._covBackScanCD = Math.max(0, a._covBackScanCD - dSec);
    if ((a._covPeekCD || 0) > 0) a._covPeekCD = Math.max(0, a._covPeekCD - dSec);

    /* 场景 A：半身掩体（low / knee）贴背架枪优先 */
    if (opts.preferHalfCover !== false) {
      var needHalf = !a._covHalfSpot || a._covPhase !== 'half_hold' || a._covPhaseT <= 0 ||
        (a._covHalfThreat && Math.hypot(threat.x - a._covHalfThreat.x, threat.y - a._covHalfThreat.y) > 1.8);
      if (needHalf && (a._covHalfScanCD || 0) <= 0) {
        var half = pickHalfCoverSpot(ctx, a, threat, anchor, maxDist);
        if (half) {
          if (a._covHalfSpot && a._covHalfSpot.cover === half.cover && a._covPhase === 'half_hold') {
            var sSign = (a._covMicroSign = -(a._covMicroSign || 1));
            var mx = half.x - half.uy * sSign * 0.35, my = half.y + half.ux * sSign * 0.35;
            if ((!ctx.free || ctx.free(mx, my)) && !pointInCorrWall(mx, my, cfg.agentRadius) && checkStay(mx, my) &&
                !coverBlocksSeg(mx, my, threat.x, threat.y, pad, M) && segHitsCoverItem(mx, my, threat.x, threat.y, half.cover, 0.04)) {
              half.x = mx; half.y = my;
            }
          }
          a._covHalfSpot = half; a._covHalfThreat = { x: threat.x, y: threat.y };
          a._covPhase = 'half_hold'; a._covPhaseT = 1.0 + Math.random() * 0.5;
          a._covHalfScanCD = 0;
        } else {
          a._covHalfScanCD = 0.45 + Math.random() * 0.25;
          if (a._covPhase === 'half_hold') { a._covHalfSpot = null; a._covPhase = 'hold'; a._covPhaseT = 0; }
        }
      }
      if (a._covPhase === 'half_hold' && a._covHalfSpot) {
        _moveCombatSpot(ctx, a, dSec, a._covHalfSpot, opts.moveSpeedMul);
        return { handled: true, canShoot: !shotBlocked && !reloading, phase: 'half_hold', spot: { x: a._covHalfSpot.x, y: a._covHalfSpot.y } };
      }
    }

    /* 场景 B：高掩体（high）/ 防弹玻璃（glass）/ 走廊掩体三态探头循环 */
    var backInvalid = !!(a._covBackSpot && (
      !checkStay(a._covBackSpot.x, a._covBackSpot.y) ||
      (ctx.free && !ctx.free(a._covBackSpot.x, a._covBackSpot.y)) ||
      pointInCorrWall(a._covBackSpot.x, a._covBackSpot.y, cfg.agentRadius)
    ));
    var backThreatMoved = !!(a._covBackThreat &&
      ((threat.x - a._covBackThreat.x) * (threat.x - a._covBackThreat.x) +
       (threat.y - a._covBackThreat.y) * (threat.y - a._covBackThreat.y)) > 3.24);
    if ((a._covBackScanCD || 0) <= 0 || backThreatMoved || backInvalid) {
      a._covBackSpot = pickCoverPeekSpot(ctx, a, threat, checkStay, maxDist);
      a._covBackThreat = { x: threat.x, y: threat.y };
      a._covBackScanCD = 0.35 + Math.random() * 0.20;
    }
    var backCov = a._covBackSpot;
    if (backCov || shotBlocked) {
      var tacHighCov = !!(ctx && ctx.G && global.SKBotBase && global.SKBotBase.isTacticalHigh && global.SKBotBase.isTacticalHigh(ctx.G, a));
      var tacUltCov = !!(ctx && ctx.G && global.SKBotBase && global.SKBotBase.isTacticalUltimate && global.SKBotBase.isTacticalUltimate(ctx.G, a));
      /* FIX-01 反透视：该分支正是缩在掩体后 / 枪线被掩体遮挡（shotBlocked）时执行——
         仅当 !shotBlocked 且通过统一可见性守卫（视野内 + 无烟雾 + 无掩体遮挡）时，才允许读取敌方血量与换弹计时；
         否则一律按「未知（满血、未换弹）」处理，enemyVuln 强制为 false */
      var canReadCov = !shotBlocked && !!(global.SKBotBase && typeof global.SKBotBase.canReadEnemyState === 'function' &&
        global.SKBotBase.canReadEnemyState(ctx, a, threat));
      var tHpMax = 100, tHpCur = 100, tReloading = false;
      if (canReadCov) {
        tHpMax = threat._extHpMax || threat._brawlHpMax || threat.maxHp || 100;
        tHpCur = (threat._extHp != null) ? threat._extHp : ((threat._brawlHp != null) ? threat._brawlHp : (threat.hp != null ? threat.hp : tHpMax));
        tReloading = (threat._rifleReloadT || 0) > 0.2;
      }
      var enemyVuln = !!(tacHighCov && canReadCov && (tReloading || tHpCur <= (tacUltCov ? 55 : 40)));
      var holdWait = enemyVuln ? (tacUltCov ? 0.10 : 0.18) : (tacUltCov ? (0.30 + Math.random() * 0.22) : (0.45 + Math.random() * 0.40));
      var phase = a._covPhase;
      if (phase !== 'hold' && phase !== 'peek' && phase !== 'duck') {
        phase = shotBlocked ? 'hold' : 'peek';
        a._covPhase = phase;
        a._covPhaseT = phase === 'hold' ? holdWait : (0.65 + Math.random() * 0.50);
      }
      if (reloading) {
        a._covPhase = 'hold'; a._covPhaseT = Math.max(a._covPhaseT, 0.35);
      } else if (phase === 'hold') {
        if ((a._covHurtT || 0) > 0) a._covPhaseT = Math.max(a._covPhaseT, enemyVuln ? 0.10 : 0.22);
        if (enemyVuln && a._covPhaseT > (tacUltCov ? 0.10 : 0.18)) a._covPhaseT = tacUltCov ? 0.10 : 0.18;
        if (a._covPhaseT <= 0) {
          var pk = computePeekSpot(ctx, a, threat.x, threat.y);
          if (pk && checkStay(pk.x, pk.y)) {
            a._covPeekPt = { x: pk.x, y: pk.y }; a._covPhase = 'peek';
            a._covPhaseT = enemyVuln ? (tacUltCov ? (1.15 + Math.random() * 0.35) : (0.95 + Math.random() * 0.40)) : (0.65 + Math.random() * 0.50); a._covDmgAcc = 0;
            a._covPeekCD = a._covPhaseT;
          } else a._covPhaseT = holdWait;
        }
      } else if (phase === 'peek') {
        var hpMax = a._extHpMax || a._brawlHpMax || a.maxHp || 100;
        var hpCur = (a._extHp != null) ? a._extHp : ((a._brawlHp != null) ? a._brawlHp : (a.hp != null ? a.hp : hpMax));
        var lowSelf = tacHighCov && (hpCur / Math.max(1, hpMax) < (tacUltCov ? 0.44 : 0.36));
        var dmgAbort = lowSelf ? Math.max(8, hpMax * (tacUltCov ? 0.07 : 0.09)) : Math.max(14, hpMax * (tacUltCov ? 0.11 : 0.14));
        if (a._covPhaseT <= 0 || ((a._covDmgAcc || 0) >= dmgAbort && a._covPhaseT < (lowSelf ? 0.72 : 0.40))) {
          a._covPhase = 'duck'; a._covPhaseT = enemyVuln ? (tacUltCov ? 0.16 : 0.26) : (tacUltCov ? (0.32 + Math.random() * 0.22) : (0.45 + Math.random() * 0.35)); a._covDmgAcc = 0;
          a._covPeekPt = null;
        }
      } else if (phase === 'duck' && a._covPhaseT <= 0) {
        a._covPhase = 'hold'; a._covPhaseT = holdWait;
      }
      var curP = a._covPhase;
      var targetPt = backCov;
      if (curP === 'peek') {
        if (!a._covPeekPt && (a._covPeekCD || 0) <= 0) {
          var pk2 = computePeekSpot(ctx, a, threat.x, threat.y);
          if (pk2 && checkStay(pk2.x, pk2.y)) a._covPeekPt = { x: pk2.x, y: pk2.y };
          a._covPeekCD = 0.35 + Math.random() * 0.20;
        }
        targetPt = a._covPeekPt || backCov;
      }
      if (targetPt && checkStay(targetPt.x, targetPt.y)) _moveCombatSpot(ctx, a, dSec, targetPt, opts.moveSpeedMul);
      var canShootB = tacUltCov ? (!shotBlocked && !reloading) : ((curP === 'peek') && !shotBlocked && !reloading);
      return { handled: true, canShoot: canShootB, phase: curP, spot: targetPt ? { x: targetPt.x, y: targetPt.y } : null };
    }

    /* 场景 C：周围无掩体；终极档直接委托 SKBotBase.combatFootwork（武器射程带 + 0.32s 反预判急停 + 2v1 切枪线 + 残血拉扯） */
    var tacUltC = !!(ctx && ctx.G && global.SKBotBase && global.SKBotBase.isTacticalUltimate && global.SKBotBase.isTacticalUltimate(ctx.G, a));
    if (tacUltC && global.SKBotBase && typeof global.SKBotBase.combatFootwork === 'function') {
      var dThreatC = Math.hypot(threat.x - a.x, threat.y - a.y);
      var fwOk = global.SKBotBase.combatFootwork(ctx, a, threat, dThreatC, dSec, {
        anchor: anchor,
        stayFn: checkStay,
        speedMul: opts.moveSpeedMul != null ? opts.moveSpeedMul : 0.96
      });
      if (fwOk) {
        a._covPhase = 'strafe';
        return { handled: true, canShoot: !shotBlocked && !reloading, phase: 'strafe', spot: a._cfGoal ? { x: a._cfGoal.x, y: a._cfGoal.y } : null };
      }
    }
    if (a._covPhase !== 'strafe' || a._covPhaseT <= 0 || !a._covStrafePt) {
      a._covPhase = 'strafe'; a._covPhaseT = 0.85 + Math.random() * 0.45; a._covStrafeDir = -(a._covStrafeDir || 1);
      var awayAng = Math.atan2(a.y - threat.y, a.x - threat.x), bias = opts.allowRetreat ? 0.95 : 1.25;
      var sAng = awayAng + a._covStrafeDir * bias, sAlt = awayAng - a._covStrafeDir * bias;
      var cand = { x: a.x + Math.cos(sAng) * 1.7, y: a.y + Math.sin(sAng) * 1.7 };
      var candAlt = { x: a.x + Math.cos(sAlt) * 1.7, y: a.y + Math.sin(sAlt) * 1.7 };
      var ok1 = (!ctx.free || ctx.free(cand.x, cand.y)) && !pointInCorrWall(cand.x, cand.y, cfg.agentRadius) && checkStay(cand.x, cand.y);
      var ok2 = (!ctx.free || ctx.free(candAlt.x, candAlt.y)) && !pointInCorrWall(candAlt.x, candAlt.y, cfg.agentRadius) && checkStay(candAlt.x, candAlt.y);
      a._covStrafePt = ok1 ? cand : (ok2 ? candAlt : null);
    }
    if (a._covStrafePt) _moveCombatSpot(ctx, a, dSec, a._covStrafePt, opts.moveSpeedMul);
    return { handled: !!a._covStrafePt, canShoot: !shotBlocked && !reloading, phase: 'strafe', spot: a._covStrafePt ? { x: a._covStrafePt.x, y: a._covStrafePt.y } : null };
  }

  global.SKBotCover = {
    coverCfg: coverCfg, getCoverTier: getCoverTier, isBulletBlockingCover: isBulletBlockingCover,
    isSolidStaticCover: isSolidStaticCover, pointInCorrWall: pointInCorrWall, corrSegHits: corrSegHits,
    coverBlocksSeg: coverBlocksSeg, nearestCorrWall: nearestCorrWall, wallOpenDir: wallOpenDir,
    computePeekSpot: computePeekSpot, avoidCorridorCover: avoidCorridorCover, unstuckFromCover: unstuckFromCover,
    pickCoverPeekSpot: pickCoverPeekSpot, pickHalfCoverSpot: pickHalfCoverSpot, tickCoverCombat: tickCoverCombat
  };
})(typeof window !== 'undefined' ? window : globalThis);

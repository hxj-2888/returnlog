/* =============================================================
 * SKModeUtils · 模式通用工具底座（P0 可复用基础层）
 * -------------------------------------------------------------
 * 职责：为多玩法模式提供零副作用、可独立加载的基础数学、洗牌、
 *       安全选点、跨浏览器圆角路径与工业风世界坐标信标绘制。
 * 依赖：可选使用 window.SKMaps / window.SKGeo / window.SKMapData，
 *       独立加载时不假设 G 或其他模块已初始化。
 * 对外：window.SKModeUtils = {
 *         clamp, dist, lerp, shuffle, shuffleInPlace,
 *         pickRoomSpot, safeRoundRect, drawWorldBeacon
 *       }
 * ============================================================= */
(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    if (lo > hi) {
      var tmp = lo;
      lo = hi;
      hi = tmp;
    }
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function shuffleInPlace(arr, rng) {
    if (!Array.isArray(arr)) return arr;
    var rand = typeof rng === 'function' ? rng : Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function shuffle(arr, rng) {
    if (!Array.isArray(arr)) return [];
    return shuffleInPlace(arr.slice(), rng);
  }

  function _pointInPoly(x, y, poly) {
    if (!Array.isArray(poly) || poly.length < 3) return true;
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1];
      var xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function _segDist(x, y, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var l2 = dx * dx + dy * dy;
    var t = l2 > 1e-9 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  }

  function _findRoom(map, tag) {
    var maps = global.SKMaps;
    if (maps && typeof maps.roomByTag === 'function') {
      var byRegistry = maps.roomByTag(tag);
      if (byRegistry) return byRegistry;
    }
    var rooms = (map && Array.isArray(map.rooms)) ? map.rooms : null;
    if (!rooms) return null;
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (!r) continue;
      if (r.id === tag || r.tag === tag || r.name === tag) return r;
      if (Array.isArray(r.tags) && r.tags.indexOf(tag) >= 0) return r;
    }
    return null;
  }

  function _roomBounds(rm) {
    if (Array.isArray(rm.rect) && rm.rect.length >= 4) {
      return { x: rm.rect[0], y: rm.rect[1], w: rm.rect[2], h: rm.rect[3] };
    }
    if (Array.isArray(rm.poly) && rm.poly.length) {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (var i = 0; i < rm.poly.length; i++) {
        var pt = rm.poly[i];
        if (pt[0] < minX) minX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] > maxY) maxY = pt[1];
      }
      return { x: minX, y: minY, w: Math.max(0.5, maxX - minX), h: Math.max(0.5, maxY - minY) };
    }
    return { x: 0, y: 0, w: 4, h: 4 };
  }

  function _isSpotSafe(x, y, rm, map, opts) {
    var geo = global.SKGeo;
    var pad = (opts && opts.pad != null) ? opts.pad : 0.35;
    if (Array.isArray(rm.poly) && rm.poly.length >= 3) {
      if (geo && typeof geo.inPoly === 'function') {
        if (!geo.inPoly(x, y, rm.poly)) return false;
      } else if (!_pointInPoly(x, y, rm.poly)) {
        return false;
      }
    }
    if (opts && typeof opts.walkable === 'function' && !opts.walkable(x, y, rm)) {
      return false;
    }
    if (geo) {
      if (typeof geo.walkable === 'function' && !geo.walkable(x, y)) return false;
      if (typeof geo.canStand === 'function' && !geo.canStand(x, y, pad)) return false;
      if (typeof geo.free === 'function' && !geo.free(x, y)) return false;
    }
    if (map && Array.isArray(map.cover)) {
      for (var i = 0; i < map.cover.length; i++) {
        var c = map.cover[i];
        if (!c) continue;
        if (x >= c.x - pad && x <= c.x + c.w + pad && y >= c.y - pad && y <= c.y + c.h + pad) {
          return false;
        }
      }
    }
    if (map && Array.isArray(map.walls)) {
      var wallPad = (opts && opts.wallPad != null) ? opts.wallPad : 0.42;
      var halfThick = (typeof map.wallHalfThick === 'number' && map.wallHalfThick > 0) ? map.wallHalfThick : 0;
      for (var w = 0; w < map.walls.length; w++) {
        var seg = map.walls[w];
        if (!Array.isArray(seg) || seg.length < 2 || !Array.isArray(seg[0]) || !Array.isArray(seg[1])) continue;
        if (_segDist(x, y, seg[0][0], seg[0][1], seg[1][0], seg[1][1]) < wallPad + halfThick) {
          return false;
        }
      }
    }
    if (opts && Array.isArray(opts.avoid)) {
      for (var a = 0; a < opts.avoid.length; a++) {
        var av = opts.avoid[a];
        if (!av) continue;
        var ar = av.r != null ? av.r : 1.0;
        if (Math.hypot(x - av.x, y - av.y) < ar) return false;
      }
    }
    return true;
  }

  function pickRoomSpot(map, tag, opts) {
    var m = map || global.SKMapData || (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || null;
    var rm = _findRoom(m, tag);
    if (!rm) return null;

    var o = opts || {};
    var rand = typeof o.rng === 'function' ? o.rng : Math.random;
    var box = _roomBounds(rm);
    var margin = o.margin != null ? o.margin : Math.min(0.9, box.w * 0.15, box.h * 0.15);
    var x0 = box.x + margin;
    var y0 = box.y + margin;
    var spanW = Math.max(0.2, box.w - margin * 2);
    var spanH = Math.max(0.2, box.h - margin * 2);
    var cx = box.x + box.w * 0.5;
    var cy = box.y + box.h * 0.5;

    if (o.preferCenter && _isSpotSafe(cx, cy, rm, m, o)) {
      return { x: +cx.toFixed(3), y: +cy.toFixed(3), room: rm };
    }

    var attempts = o.attempts != null ? o.attempts : 24;
    for (var k = 0; k < attempts; k++) {
      var tx = x0 + rand() * spanW;
      var ty = y0 + rand() * spanH;
      if (_isSpotSafe(tx, ty, rm, m, o)) {
        return { x: +tx.toFixed(3), y: +ty.toFixed(3), room: rm };
      }
    }

    var step = 0.6;
    for (var gx = x0; gx <= x0 + spanW; gx += step) {
      for (var gy = y0; gy <= y0 + spanH; gy += step) {
        if (_isSpotSafe(gx, gy, rm, m, o)) {
          return { x: +gx.toFixed(3), y: +gy.toFixed(3), room: rm };
        }
      }
    }

    var geo = global.SKGeo;
    if (geo && typeof geo.nearestFree === 'function') {
      var nf = geo.nearestFree(cx, cy);
      if (nf && Number.isFinite(nf[0]) && Number.isFinite(nf[1])) {
        return { x: +nf[0].toFixed(3), y: +nf[1].toFixed(3), room: rm };
      }
    }
    return { x: +cx.toFixed(3), y: +cy.toFixed(3), room: rm };
  }

  function safeRoundRect(ctx, x, y, w, h, r) {
    if (!ctx) return;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    var rad = clamp(Number(r) || 0, 0, Math.min(w, h) * 0.5);
    if (rad <= 0.01) {
      ctx.rect(x, y, w, h);
      return;
    }
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function _resolveViewPos(x, y, r, opts) {
    var o = opts || {};
    var cam = o.camera || null;
    var SX = o.SX || (cam && cam.SX);
    var SY = o.SY || (cam && cam.SY);
    var s = o.s != null ? o.s
      : (o.scale != null ? o.scale
        : (o.VIEW && o.VIEW.s != null ? o.VIEW.s
          : (cam && (cam.s != null ? cam.s : cam.zoom))));

    if (typeof SX === 'function' && typeof SY === 'function') {
      var scale = s != null ? s : 32;
      return { px: SX(x), py: SY(y), radPx: (r != null ? r : 1.0) * scale };
    }
    if (cam && cam.x != null && cam.y != null) {
      var cs = s != null ? s : 32;
      var ox = cam.ox || 0;
      var oy = cam.oy || 0;
      return {
        px: (x - cam.x) * cs + ox,
        py: (y - cam.y) * cs + oy,
        radPx: (r != null ? r : 1.0) * cs
      };
    }
    var directScale = s != null ? s : 1;
    var rawR = r != null ? r : (directScale === 1 ? 22 : 1.0);
    return { px: x, py: y, radPx: rawR * directScale };
  }

  function drawWorldBeacon(ctx, x, y, opts) {
    if (!ctx) return;
    var o = opts || {};
    var view = _resolveViewPos(x, y, o.r != null ? o.r : o.radius, o);
    var px = view.px;
    var py = view.py;
    var rad = Math.max(8, view.radPx);
    var color = o.color || SKPal.n150;
    var fill = o.fillColor || 'rgba(20, 28, 40, 0.34)';
    var lineW = o.lineWidth || 1.8;
    var pulseVal = 0;
    if (o.pulse === true) {
      var tNow = o.time != null ? o.time : (o.t != null ? o.t : 0);
      pulseVal = 0.5 + 0.5 * Math.sin(tNow * 3.6);
    } else if (typeof o.pulse === 'number') {
      pulseVal = clamp(o.pulse, 0, 1);
    }

    ctx.save();
    /* 工业冷钢底圈 */
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    /* 脉冲外框（克制细线，无高饱和霓虹辉光） */
    if (o.pulse) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.16 + 0.24 * (1 - pulseVal);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, rad * (1.06 + 0.16 * pulseVal), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* 主环与四向工业刻度 */
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.setLineDash(o.dashed ? [6, 5] : []);
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    var tickIn = Math.max(4, rad * 0.22);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px - rad - 3, py); ctx.lineTo(px - rad + tickIn, py);
    ctx.moveTo(px + rad - tickIn, py); ctx.lineTo(px + rad + 3, py);
    ctx.moveTo(px, py - rad - 3); ctx.lineTo(px, py - rad + tickIn);
    ctx.moveTo(px, py + rad - tickIn); ctx.lineTo(px, py + rad + 3);
    ctx.stroke();

    /* 内核心菱形/锚点 */
    var core = Math.max(3.5, Math.min(8, rad * 0.24));
    ctx.fillStyle = SKPal.n750;
    ctx.strokeStyle = SKPal.sand;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py - core);
    ctx.lineTo(px + core, py);
    ctx.lineTo(px, py + core);
    ctx.lineTo(px - core, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* 进度弧环（0..1） */
    if (typeof o.progress === 'number' && o.progress > 0) {
      var frac = clamp(o.progress, 0, 1);
      ctx.strokeStyle = o.progressColor || color;
      ctx.lineWidth = Math.max(2.5, lineW + 1.2);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(6, rad - 3), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
    }

    /* 工业钢牌标签 */
    if (o.label) {
      var txt = String(o.label);
      ctx.font = o.font || '600 11px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var tw = (typeof ctx.measureText === 'function' ? ctx.measureText(txt).width : txt.length * 10) + 14;
      var ly = py - rad - 13;
      ctx.fillStyle = 'rgba(14, 18, 24, 0.9)';
      ctx.beginPath();
      safeRoundRect(ctx, px - tw * 0.5, ly - 9, tw, 18, 2);
      ctx.fill();
      ctx.strokeStyle = o.borderColor || SKPal.sand;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = o.textColor || SKPal.n100;
      ctx.fillText(txt, px, ly + 0.5);
    }
    ctx.restore();
  }

  global.SKModeUtils = {
    clamp: clamp,
    dist: dist,
    lerp: lerp,
    shuffle: shuffle,
    shuffleInPlace: shuffleInPlace,
    pickRoomSpot: pickRoomSpot,
    safeRoundRect: safeRoundRect,
    drawWorldBeacon: drawWorldBeacon
  };
})(typeof window !== 'undefined' ? window : globalThis);

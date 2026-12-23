/* =============================================================
 * SKBotBase · 战术人机基座内核（Base Tactical Bot Kernel）
 * -------------------------------------------------------------
 * 职责：为写实战术/对抗模式（escort / control / extract / escape / br 等）
 *       提供零依赖、统一节流的原子 AI 能力：
 *         · profile(mode, role)     读取 SKSanity.AI_PROFILES 蒸馏权重
 *         · findNearestEnemy(...)   暗室衰减 + 视线校验统一索敌
 *         · engage(...)             统一朝向/近战/射击发射器
 *         · nearestDoor(...)        门洞拥堵探测
 *         · isCrowded(...)          防扎堆检测
 *         · scoreSpot(...)          禁停门框 + 防扎堆 + 射程拉扯打分
 *         · pathTo(...)             节流 A* 寻路
 *         · pickBestPipe(...)       绕前管道评估
 * 数值真源：SKSanity.AI_PROFILES（js/ai/sanity.js）
 * ============================================================= */
(function (global) {
  'use strict';

  function profile(mode, role) {
    var src = global.SKSanity && global.SKSanity.AI_PROFILES;
    var m = src && src[mode];
    return (m && m[role]) ? m[role] : {};
  }

  function inDarkRoom(ctx, x, y) {
    var G = ctx && ctx.G;
    if (!G || !G.lit || !ctx.roomIdAt) return false;
    var rid = ctx.roomIdAt(x, y);
    return !!(rid && G.lit[rid] === false);
  }

  function findNearestEnemy(ctx, a, maxRange, filterFn) {
    var G = ctx && ctx.G;
    if (!G || !G.agents) return { tgt: null, dist: 1e9 };
    var best = null;
    var bestD = maxRange != null ? maxRange : 7.5;
    var agents = G.agents;
    for (var i = 0; i < agents.length; i++) {
      var b = agents[i];
      if (!b || b === a || !b.alive || b.downed) continue;
      if (filterFn && !filterFn(b)) continue;
      var d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d <= bestD && (!ctx.losNow || ctx.losNow(a.x, a.y, b.x, b.y))) {
        /* 烟雾遮蔽 AI 索敌（不影响物理子弹/瞄准线，与 observerVisionAt 同源） */
        var clouds = G && G.smokeClouds;
        if (clouds && clouds.length && d > 1.35) {
          var sdx = b.x - a.x, sdy = b.y - a.y, sl2 = sdx * sdx + sdy * sdy;
          var smokeHit = false;
          for (var ci = 0; ci < clouds.length; ci++) {
            var cl = clouds[ci];
            if (!cl || !cl.active) continue;
            var cr = (cl.r || 2.4) * 0.88;
            var ct = Math.max(0, Math.min(1, ((cl.x - a.x) * sdx + (cl.y - a.y) * sdy) / sl2));
            var cpx = a.x + ct * sdx - cl.x, cpy = a.y + ct * sdy - cl.y;
            if (cpx * cpx + cpy * cpy < cr * cr) { smokeHit = true; break; }
          }
          if (smokeHit) continue;
        }
        bestD = d;
        best = b;
      }
    }
    return { tgt: best, dist: best ? bestD : 1e9 };
  }

  function updateFacing(a, tx, ty) {
    var ang = Math.atan2(ty - a.y, tx - a.x);
    a._aimAng = ang;
    if (Math.abs(Math.cos(ang)) >= Math.abs(Math.sin(ang))) {
      a.dir = Math.cos(ang) >= 0 ? 'right' : 'left';
    } else {
      a.dir = Math.sin(ang) >= 0 ? 'down' : 'up';
    }
    return ang;
  }

  function engage(ctx, a, tgt, dist, opts) {
    if (!a || !tgt) return 'none';
    opts = opts || {};
    updateFacing(a, tgt.x, tgt.y);
    var knifeRange = opts.knifeRange != null ? opts.knifeRange : ((global.SKSanity && global.SKSanity.REACH && global.SKSanity.REACH.knife) || 1.5);
    var fireRange = opts.fireRange != null ? opts.fireRange : 7.5;
    var fireCD = opts.fireCD != null ? opts.fireCD : 0.85;
    var knifeCD = opts.knifeCD != null ? opts.knifeCD : 1.0;

    if (opts.allowKnife && (a.knife | 0) > 0 && dist <= knifeRange && (a._aiKnifeCD || 0) <= 0 && ctx.knife) {
      a._aiKnifeCD = knifeCD;
      ctx.knife(a, tgt);
      return 'knife';
    }
    if ((a.bullet | 0) > 0 && dist <= fireRange && (a._aiFireCD || 0) <= 0 && ctx.fireShot) {
      a._aiFireCD = fireCD;
      ctx.fireShot(a, tgt);
      return 'shot';
    }
    return 'none';
  }

  function nearestDoor(G, x, y) {
    var doors = (G && G.doors) ? G.doors : [];
    var best = null;
    var bestD = 1e9;
    for (var i = 0; i < doors.length; i++) {
      var d = Math.hypot(x - doors[i].x, y - doors[i].y);
      if (d < bestD) {
        bestD = d;
        best = doors[i];
      }
    }
    return { door: best, dist: bestD };
  }

  function isCrowded(agents, a, minDist, peerFilter) {
    if (!agents || !agents.length) return false;
    var md = minDist != null ? minDist : 1.45;
    for (var i = 0; i < agents.length; i++) {
      var p = agents[i];
      if (!p || p === a || !p.alive || p.downed) continue;
      if (peerFilter && !peerFilter(p)) continue;
      if (Math.hypot(a.x - p.x, a.y - p.y) < md) return true;
    }
    return false;
  }

  function scoreSpot(ctx, a, px, py, opts) {
    if (ctx.free && !ctx.free(px, py)) return -1e9;
    opts = opts || {};
    var doors = (ctx.G && ctx.G.doors) ? ctx.G.doors : [];
    var doorPad = opts.doorPad != null ? opts.doorPad : 1.9;
    var doorPen = opts.doorPen != null ? opts.doorPen : 20;
    var crowdPad = opts.crowdPad != null ? opts.crowdPad : 1.9;
    var crowdPen = opts.crowdPen != null ? opts.crowdPen : 14;
    var peers = opts.peers || [];
    var sc = 0;

    for (var di = 0; di < doors.length; di++) {
      var dd = Math.hypot(px - doors[di].x, py - doors[di].y);
      if (dd < doorPad) sc -= (doorPad - dd) * doorPen;
    }
    for (var pi = 0; pi < peers.length; pi++) {
      var g = peers[pi];
      if (!g || g === a) continue;
      var dg = Math.hypot(px - g.x, py - g.y);
      if (dg < crowdPad) sc -= (crowdPad - dg) * crowdPen;
    }
    if (opts.anchor) {
      var dv = Math.hypot(px - opts.anchor.x, py - opts.anchor.y);
      var minR = opts.anchorMinR != null ? opts.anchorMinR : 1.5;
      var maxR = opts.anchorMaxR != null ? opts.anchorMaxR : 4.0;
      if (dv < minR) sc -= (minR - dv) * 8;
      else if (!opts.relaxAnchor && dv > maxR) sc -= (dv - maxR) * 10;
    }
    if (opts.enemy) {
      var de = Math.hypot(px - opts.enemy.x, py - opts.enemy.y);
      var prefMin = opts.prefMin != null ? opts.prefMin : 3.2;
      var prefMax = opts.prefMax != null ? opts.prefMax : 6.8;
      if (de >= prefMin && de <= prefMax) sc += 8;
      else if (de < 2.6) sc -= (2.6 - de) * 12;
    }
    return sc;
  }

  function pathTo(ctx, a, tx, ty, cdSec) {
    if (!a) return;
    if ((a._pathCD || 0) <= 0 || !a.path || !a.path.length) {
      a._pathCD = cdSec != null ? cdSec : 0.55;
      var finder = (ctx && typeof ctx.findPath === 'function')
        ? ctx.findPath
        : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
      var p = finder ? finder(a.x, a.y, tx, ty) : null;
      a.path = (p && p.length) ? p : [[tx, ty]];
    }
  }

  function pickBestPipe(ctx, a, tgt, minFromMe, minGain) {
    var pipes = (ctx && ctx.M && ctx.M.pipes) ? ctx.M.pipes : [];
    if (!a || !tgt || pipes.length < 2) return null;
    var dNow = Math.hypot(tgt.x - a.x, tgt.y - a.y);
    var best = null;
    var bestD = 1e9;
    var mf = minFromMe != null ? minFromMe : 3.5;
    var mg = minGain != null ? minGain : 3.0;
    for (var i = 0; i < pipes.length; i++) {
      var p = pipes[i];
      if (Math.hypot(p.x - a.x, p.y - a.y) < mf) continue;
      var dt = Math.hypot(p.x - tgt.x, p.y - tgt.y);
      if (dt < bestD) {
        bestD = dt;
        best = p;
      }
    }
    return (best && bestD + mg < dNow) ? best : null;
  }

  /* 通用躲子弹走位：扫描 G.bullets 中朝自己飞来的敌方子弹，沿垂线方向快速横移 */
  function dodgeBullet(ctx, a, dt, opts) {
    var G = ctx && ctx.G;
    if (!G || !G.bullets || !G.bullets.length || !a || !ctx.stepMove || !ctx.moveSpeed) return false;
    opts = opts || {};
    var maxD = opts.maxDist != null ? opts.maxDist : 6.5;
    var laneW = opts.laneW != null ? opts.laneW : 1.15;
    var stayFn = opts.stayFn || null;
    var best = null;
    var bestScore = 1e9;
    var bullets = G.bullets;
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b || b.owner === a.i) continue;
      if (ctx.isHostile && G.agents && G.agents[b.owner] && !ctx.isHostile(a, G.agents[b.owner])) continue;
      var dx = a.x - b.x, dy = a.y - b.y;
      var d = Math.hypot(dx, dy);
      if (d > maxD || d < 0.1) continue;
      var spd = Math.hypot(b.vx, b.vy);
      if (spd < 0.1) continue;
      var nx = b.vx / spd, ny = b.vy / spd;
      var along = dx * nx + dy * ny;
      if (along <= 0) continue; // 子弹已飞过或背离自己
      var perp = Math.abs(dx * (-ny) + dy * nx);
      if (perp > laneW) continue;
      var sc = d + perp * 2.0;
      if (sc < bestScore) { bestScore = sc; best = { nx: nx, ny: ny, dx: dx, dy: dy, perpSign: (dx * (-ny) + dy * nx) >= 0 ? 1 : -1 }; }
    }
    if (!best) return false;
    var px = -best.ny * best.perpSign;
    var py = best.nx * best.perpSign;
    var step = 1.6;
    var tx1 = a.x + px * step, ty1 = a.y + py * step;
    var tx2 = a.x - px * step, ty2 = a.y - py * step;
    var ok1 = (!ctx.free || ctx.free(tx1, ty1)) && (!stayFn || stayFn(tx1, ty1));
    var ok2 = (!ctx.free || ctx.free(tx2, ty2)) && (!stayFn || stayFn(tx2, ty2));
    var tx, ty;
    if (ok1) { tx = tx1; ty = ty1; }
    else if (ok2) { tx = tx2; ty = ty2; }
    else if (!ctx.free || ctx.free(tx1, ty1)) { tx = tx1; ty = ty1; }
    else if (!ctx.free || ctx.free(tx2, ty2)) { tx = tx2; ty = ty2; }
    else return false;
    a.path = [[tx, ty]];
    a._pathCD = 0.25;
    ctx.stepMove(a, dt, ctx.moveSpeed(a));
    return true;
  }

  /* 通用掩体背面选点：找 threat 与掩体连线外侧、合法可站立的掩护位 */
  function pickCoverPeekSpot(ctx, a, threat, stayFn, maxR) {
    var M = ctx && ctx.M;
    var covers = (M && M.cover) ? M.cover : [];
    if (!a || !threat || !covers.length) return null;
    var rCap = maxR != null ? maxR : 5.5;
    var best = null;
    var bestD = 1e9;
    for (var i = 0; i < covers.length; i++) {
      var cv = covers[i];
      if (!cv || cv.w == null || cv.h == null) continue;
      var cx = cv.x + cv.w * 0.5;
      var cy = cv.y + cv.h * 0.5;
      var dMe = Math.hypot(cx - a.x, cy - a.y);
      if (dMe > rCap) continue;
      var vx = cx - threat.x, vy = cy - threat.y;
      var vl = Math.hypot(vx, vy);
      if (vl < 0.5) continue;
      var push = Math.max(cv.w, cv.h) * 0.5 + 0.85;
      var sx = cx + (vx / vl) * push;
      var sy = cy + (vy / vl) * push;
      if (ctx.free && !ctx.free(sx, sy)) continue;
      if (stayFn && !stayFn(sx, sy)) continue;
      var blocks = !!(ctx.losNow && !ctx.losNow(threat.x, threat.y, sx, sy));
      var sc = dMe - (blocks ? 3.5 : 0);
      if (sc < bestD) { bestD = sc; best = { x: sx, y: sy, blocks: blocks }; }
    }
    return best;
  }

  global.SKBotBase = {
    profile: profile,
    inDarkRoom: inDarkRoom,
    findNearestEnemy: findNearestEnemy,
    updateFacing: updateFacing,
    engage: engage,
    nearestDoor: nearestDoor,
    isCrowded: isCrowded,
    scoreSpot: scoreSpot,
    pathTo: pathTo,
    pickBestPipe: pickBestPipe,
    dodgeBullet: dodgeBullet,
    pickCoverPeekSpot: pickCoverPeekSpot
  };
})(typeof window !== 'undefined' ? window : globalThis);

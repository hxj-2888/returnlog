/* =============================================================
 * SKRespawn · 安全复活选点底座
 * -------------------------------------------------------------
 * 职责：   为多模式（探险 / 对抗 / 生化 / 撤离）提供统一安全复活选点：
 *          · 优先在 preferredTags 对应舱室内采样候选点；
 *          · 过滤不可行走点（SKGeo.walkable / free）与墙缘净空；
 *          · 最大化到最近存活敌人的距离，规避敌方视线（los）与火区；
 *          · 极端情况下保证给出确定性安全回退点，绝不返回 null 或卡墙点。
 * 依赖：   可选 window.SKMaps / window.SKGeo / window.SKCoverBlocksRay /
 *          window.SKThrowables（无依赖时内置几何回退）。
 * 对外：   window.SKRespawn = { pickSafeSpot }
 * ============================================================= */
(function (global) {
  'use strict';

  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }

  function inPoly(x, y, poly) {
    if (!poly || poly.length < 3) return false;
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function d2seg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var l2 = dx * dx + dy * dy;
    var t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1x = bx - ax, d1y = by - ay;
    var d2x = dx - cx, d2y = dy - cy;
    var denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-8) return false;
    var t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
    var u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
    return t > 0.001 && t < 0.999 && u >= 0 && u <= 1;
  }

  function segHitsRect(x0, y0, x1, y1, rx0, ry0, rx1, ry1) {
    var dx = x1 - x0, dy = y1 - y0;
    var tmin = 0.001, tmax = 0.999;
    if (Math.abs(dx) < 1e-9) {
      if (x0 < rx0 || x0 > rx1) return false;
    } else {
      var invX = 1 / dx;
      var tx1 = (rx0 - x0) * invX, tx2 = (rx1 - x0) * invX;
      if (tx1 > tx2) { var tx = tx1; tx1 = tx2; tx2 = tx; }
      if (tx1 > tmin) tmin = tx1;
      if (tx2 < tmax) tmax = tx2;
      if (tmin > tmax) return false;
    }
    if (Math.abs(dy) < 1e-9) {
      if (y0 < ry0 || y0 > ry1) return false;
    } else {
      var invY = 1 / dy;
      var ty1 = (ry0 - y0) * invY, ty2 = (ry1 - y0) * invY;
      if (ty1 > ty2) { var ty = ty1; ty1 = ty2; ty2 = ty; }
      if (ty1 > tmin) tmin = ty1;
      if (ty2 < tmax) tmax = ty2;
      if (tmin > tmax) return false;
    }
    return tmin <= tmax && tmax > 0.001 && tmin < 0.999;
  }

  function resolveMap(map) {
    if (map && Array.isArray(map.rooms)) return map;
    if (global.SKMaps && typeof global.SKMaps.current === 'function') {
      var cur = global.SKMaps.current();
      if (cur && Array.isArray(cur.rooms)) return cur;
    }
    return global.SKMapData || null;
  }

  /* 结合 SKGeo.walkable / free 与地图壁面净空检测可行走性 */
  function isWalkablePoint(map, x, y, minWallClear) {
    var clear = Math.max(0, num(minWallClear, 0.35));
    var geo = global.SKGeo;
    if (geo) {
      var ok = true;
      if (typeof geo.walkable === 'function') ok = !!geo.walkable(x, y);
      else if (typeof geo.free === 'function') ok = !!geo.free(x, y);
      if (!ok) return false;
      if (clear > 0.25 && typeof geo.canStand === 'function') {
        if (!geo.canStand(x, y, Math.min(0.45, clear))) return false;
      }
    } else if (map) {
      var insideAny = false;
      var rooms = map.rooms || [];
      for (var ri = 0; ri < rooms.length; ri++) {
        var r = rooms[ri];
        if (r.poly && inPoly(x, y, r.poly)) { insideAny = true; break; }
        if (r.rect && x >= r.rect[0] && x <= r.rect[0] + r.rect[2] && y >= r.rect[1] && y <= r.rect[1] + r.rect[3]) {
          insideAny = true; break;
        }
      }
      if (rooms.length && !insideAny) return false;
      var cov = map.cover || [];
      for (var ci = 0; ci < cov.length; ci++) {
        var c = cov[ci];
        if (x >= c.x - 0.12 && x <= c.x + c.w + 0.12 && y >= c.y - 0.12 && y <= c.y + c.h + 0.12) {
          return false;
        }
      }
    }

    if (clear > 0 && map && Array.isArray(map.walls)) {
      var halfThick = (typeof map.wallHalfThick === 'number' && map.wallHalfThick > 0) ? map.wallHalfThick : 0;
      for (var wi = 0; wi < map.walls.length; wi++) {
        var w = map.walls[wi];
        if (!Array.isArray(w) || w.length < 2 || !Array.isArray(w[0]) || !Array.isArray(w[1])) continue;
        if (d2seg(x, y, w[0][0], w[0][1], w[1][0], w[1][1]) < clear + halfThick) return false;
      }
    }
    return true;
  }

  /* 视线校验：敌方 (ex, ey) 能否看到候选点 (px, py) */
  function enemyHasLos(map, ex, ey, px, py, opts) {
    if (opts && typeof opts.los === 'function') {
      return !!opts.los(ex, ey, px, py);
    }
    var geo = global.SKGeo;
    if (geo && typeof geo.los === 'function') {
      if (!geo.los(ex, ey, px, py)) return false;
    } else if (map) {
      var walls = map.walls || [];
      for (var wi = 0; wi < walls.length; wi++) {
        var w = walls[wi];
        if (Array.isArray(w) && w.length >= 2 && Array.isArray(w[0]) && segCross(ex, ey, px, py, w[0][0], w[0][1], w[1][0], w[1][1])) return false;
      }
      var cov = map.cover || [];
      for (var ci = 0; ci < cov.length; ci++) {
        var c = cov[ci];
        if (segHitsRect(ex, ey, px, py, c.x, c.y, c.x + c.w, c.y + c.h)) return false;
      }
    }
    var cbr = (opts && opts.coverBlocksRay) || global.SKCoverBlocksRay;
    if (typeof cbr === 'function' && cbr(ex, ey, px, py)) return false;
    if (opts && opts.throwCtx && global.SKThrowables && typeof global.SKThrowables.blocksSight === 'function') {
      if (global.SKThrowables.blocksSight(opts.throwCtx, ex, ey, px, py)) return false;
    }
    return true;
  }

  function extractEnemiesAndAllies(agents, opts) {
    var enemies = [];
    var allies = [];
    var list = Array.isArray(agents) ? agents : [];
    var hasTeam = opts && opts.team != null;
    var hasAlien = opts && opts.alien != null;

    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a || a.alive === false || a.downed || a.detained || a.ghost) continue;
      if (typeof a.hp === 'number' && a.hp <= 0) continue;
      if (typeof a._extHp === 'number' && a._extHp <= 0) continue;
      if (opts && opts.self && a === opts.self) continue;

      var hostile = true;
      if (hasTeam) {
        if (a.team != null) hostile = (a.team !== opts.team);
        else if (a.alien != null) hostile = (opts.team === 'alien') ? !a.alien : !!a.alien;
      } else if (hasAlien) {
        hostile = (!!a.alien !== !!opts.alien);
      }

      if (hostile) enemies.push(a);
      else allies.push(a);
    }
    return { enemies: enemies, allies: allies };
  }

  function collectDangerZones(opts) {
    var zones = [];
    if (opts && Array.isArray(opts.avoidDangerZones)) {
      for (var i = 0; i < opts.avoidDangerZones.length; i++) {
        var z = opts.avoidDangerZones[i];
        if (z && typeof z.x === 'number' && typeof z.y === 'number') {
          zones.push({ x: z.x, y: z.y, r: num(z.r, 2.5) });
        }
      }
    }
    var fires = (opts && opts.fires) || (opts && opts.throwCtx && opts.throwCtx.fires) || null;
    if (Array.isArray(fires)) {
      for (var fi = 0; fi < fires.length; fi++) {
        var fp = fires[fi];
        if (fp && (fp.t == null || fp.t > 0)) {
          zones.push({ x: fp.x, y: fp.y, r: num(fp.r, 2.35) + 0.5 });
        }
      }
    }
    return zones;
  }

  function inDangerZone(x, y, zones) {
    for (var i = 0; i < zones.length; i++) {
      var z = zones[i];
      if (Math.hypot(x - z.x, y - z.y) <= z.r) return true;
    }
    return false;
  }

  /* 收集优先舱室与其余兜底舱室 */
  function partitionRooms(map, preferredTags) {
    var allRooms = (map && Array.isArray(map.rooms)) ? map.rooms : [];
    var tags = Array.isArray(preferredTags) ? preferredTags : (preferredTags ? [preferredTags] : []);
    var pref = [];
    var seen = Object.create(null);

    if (tags.length) {
      if (global.SKMaps && typeof global.SKMaps.roomsByTag === 'function') {
        for (var ti = 0; ti < tags.length; ti++) {
          var matched = global.SKMaps.roomsByTag(tags[ti]) || [];
          for (var mi = 0; mi < matched.length; mi++) {
            var mr = matched[mi];
            if (mr && !seen[mr.id]) { seen[mr.id] = true; pref.push(mr); }
          }
        }
      }
      for (var ri = 0; ri < allRooms.length; ri++) {
        var r = allRooms[ri];
        if (!r || seen[r.id]) continue;
        var rTags = Array.isArray(r.tags) ? r.tags : [];
        for (var tj = 0; tj < tags.length; tj++) {
          if (r.id === tags[tj] || rTags.indexOf(tags[tj]) >= 0) {
            seen[r.id] = true;
            pref.push(r);
            break;
          }
        }
      }
    }

    var rest = [];
    for (var k = 0; k < allRooms.length; k++) {
      if (allRooms[k] && !seen[allRooms[k].id]) rest.push(allRooms[k]);
    }
    return { preferred: pref, rest: rest };
  }

  /* 采样房间内部可行走候选点 */
  function sampleRoomPoints(map, room, minWallClear, step) {
    var out = [];
    var s = step || 0.9;
    var rect = room.rect;
    if (!rect && Array.isArray(room.poly) && room.poly.length) {
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var pi = 0; pi < room.poly.length; pi++) {
        var pt = room.poly[pi];
        if (pt[0] < x0) x0 = pt[0]; if (pt[0] > x1) x1 = pt[0];
        if (pt[1] < y0) y0 = pt[1]; if (pt[1] > y1) y1 = pt[1];
      }
      rect = [x0, y0, x1 - x0, y1 - y0];
    }
    if (!rect) return out;
    var pad = Math.max(0.5, num(minWallClear, 0.35));
    for (var y = rect[1] + pad; y <= rect[1] + rect[3] - pad + 1e-6; y += s) {
      for (var x = rect[0] + pad; x <= rect[0] + rect[2] - pad + 1e-6; x += s) {
        if (room.poly && !inPoly(x, y, room.poly)) continue;
        if (isWalkablePoint(map, x, y, minWallClear)) {
          /* 2026-12-31：只取房间主连通域内的点，避免复活进被掩体/墙围死的边缘口袋 */
          if (global.SKGeo && typeof global.SKGeo.inRoomMain === 'function') {
            var rr = Math.max(0.30, Math.min(0.45, num(minWallClear, 0.35)));
            if (!global.SKGeo.inRoomMain(room, x, y, rr)) continue;
          }
          out.push({ x: x, y: y, room: room.id });
        }
      }
    }
    /* 若格点全被阻挡，尝试房间中心点 via nearestFree */
    if (!out.length) {
      var cx = rect[0] + rect[2] * 0.5;
      var cy = rect[1] + rect[3] * 0.5;
      if (global.SKGeo && typeof global.SKGeo.nearestFree === 'function') {
        var nf = global.SKGeo.nearestFree(cx, cy);
        if (nf && isWalkablePoint(map, nf[0], nf[1], 0)) {
          out.push({ x: nf[0], y: nf[1], room: room.id });
        }
      } else if (isWalkablePoint(map, cx, cy, 0)) {
        out.push({ x: cx, y: cy, room: room.id });
      }
    }
    return out;
  }

  /* 评估候选点安全性，返回最优安全点 */
  function evaluateCandidates(map, cands, enemies, allies, dangerZones, minEnemyDist, opts) {
    var best = null;
    var bestScore = -1e12;
    var minDistReq = num(minEnemyDist, 6.0);

    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      var danger = inDangerZone(c.x, c.y, dangerZones);
      var minEd = enemies.length ? 1e9 : 999;
      var losExposed = false;

      for (var ei = 0; ei < enemies.length; ei++) {
        var e = enemies[ei];
        var d = Math.hypot(e.x - c.x, e.y - c.y);
        if (d < minEd) minEd = d;
        if (enemyHasLos(map, e.x, e.y, c.x, c.y, opts)) {
          losExposed = true;
        }
      }

      var minAllyD = 999;
      for (var ai = 0; ai < allies.length; ai++) {
        var al = allies[ai];
        var da = Math.hypot(al.x - c.x, al.y - c.y);
        if (da < minAllyD) minAllyD = da;
      }

      var score = Math.min(minEd, 60);
      if (!danger) score += 10000;
      if (!losExposed) score += 2000;
      if (minEd >= minDistReq) score += 500;
      if (minAllyD < 0.8) score -= (0.8 - minAllyD) * 40;

      if (score > bestScore) {
        bestScore = score;
        best = {
          x: c.x,
          y: c.y,
          room: c.room || '',
          safe: !danger && !losExposed && minEd >= minDistReq,
          minEnemyDist: minEd,
          losExposed: losExposed,
          inDanger: danger
        };
      }
    }
    return best;
  }

  /* 安全复活选点主入口（绝不返回 null 或卡墙点） */
  function pickSafeSpot(map, agents, opts) {
    var o = opts || {};
    var M = resolveMap(map);
    var minWallClear = num(o.minWallClear, 0.35);
    var minEnemyDist = num(o.minEnemyDist, 6.0);
    var parts = extractEnemiesAndAllies(agents, o);
    var dangerZones = collectDangerZones(o);
    var grouped = partitionRooms(M, o.preferredTags);

    /* 1. 优先在 preferredTags 房间内选点 */
    if (grouped.preferred.length) {
      var prefCands = [];
      for (var i = 0; i < grouped.preferred.length; i++) {
        var pts = sampleRoomPoints(M, grouped.preferred[i], minWallClear, 0.85);
        for (var k = 0; k < pts.length; k++) prefCands.push(pts[k]);
      }
      var prefBest = evaluateCandidates(M, prefCands, parts.enemies, parts.allies, dangerZones, minEnemyDist, o);
      if (prefBest && prefBest.safe) return prefBest;

      /* 若 preferred 中无满足硬性安全要求的点，再搜索全图其它舱室寻找真正安全点 */
      if (grouped.rest.length) {
        var restCands = [];
        for (var r = 0; r < grouped.rest.length; r++) {
          var rpts = sampleRoomPoints(M, grouped.rest[r], minWallClear, 1.0);
          for (var rk = 0; rk < rpts.length; rk++) restCands.push(rpts[rk]);
        }
        var restBest = evaluateCandidates(M, restCands, parts.enemies, parts.allies, dangerZones, minEnemyDist, o);
        if (restBest && (restBest.safe || (!prefBest || (!restBest.inDanger && prefBest.inDanger) || (!restBest.losExposed && prefBest.losExposed) || restBest.minEnemyDist > prefBest.minEnemyDist + 4))) {
          return restBest;
        }
      }
      if (prefBest) return prefBest;
    }

    /* 2. 全图舱室选点 */
    if (grouped.rest.length) {
      var allCands = [];
      for (var j = 0; j < grouped.rest.length; j++) {
        var apts = sampleRoomPoints(M, grouped.rest[j], minWallClear, 1.0);
        for (var ak = 0; ak < apts.length; ak++) allCands.push(apts[ak]);
      }
      var allBest = evaluateCandidates(M, allCands, parts.enemies, parts.allies, dangerZones, minEnemyDist, o);
      if (allBest) return allBest;
    }

    /* 3. 确定性安全回退点 */
    var fb = o.fallbackSpot;
    if (fb && typeof fb.x === 'number' && typeof fb.y === 'number') {
      var fbx = fb.x, fby = fb.y;
      if (!isWalkablePoint(M, fbx, fby, 0) && global.SKGeo && typeof global.SKGeo.nearestFree === 'function') {
        var nf2 = global.SKGeo.nearestFree(fbx, fby);
        fbx = nf2[0]; fby = nf2[1];
      }
      return { x: fbx, y: fby, room: fb.room || '', safe: false, minEnemyDist: 0, losExposed: true, inDanger: false };
    }

    var rooms = (M && M.rooms) || [];
    if (rooms.length && rooms[0].rect) {
      var r0 = rooms[0].rect;
      var rx = r0[0] + r0[2] * 0.5, ry = r0[1] + r0[3] * 0.5;
      if (global.SKGeo && typeof global.SKGeo.nearestFree === 'function') {
        var nf0 = global.SKGeo.nearestFree(rx, ry);
        rx = nf0[0]; ry = nf0[1];
      }
      return { x: rx, y: ry, room: rooms[0].id || '', safe: false, minEnemyDist: 0, losExposed: true, inDanger: false };
    }

    return { x: 50, y: 33, room: '', safe: false, minEnemyDist: 0, losExposed: true, inDanger: false };
  }

  global.SKRespawn = Object.freeze({
    pickSafeSpot: pickSafeSpot
  });
})(typeof window !== 'undefined' ? window : globalThis);

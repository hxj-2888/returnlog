/* =============================================================
 * SKThrowables · 统一战术投掷物引擎（手雷 / 燃烧弹 / 烟雾弹）
 * -------------------------------------------------------------
 * 职责：   抽象复用自 control.js 战术投掷物体系：
 *          · 支持抛物线弹道与墙体/掩体反弹（调用 SKCoverBlocksRay / SKGeo）；
 *          · 手雷（范围伤害 + 径向击退 + 掩体 70% 减伤 + 驱散烟雾）；
 *          · 燃烧弹（蓝/橙阵营火区 + 持续灼烧 + 遇烟自动熄灭）；
 *          · 烟雾弹（立即熄灭重叠火区 + blocksSight 视野遮蔽查询）；
 *          · 支持 onThrow / onExplode / onFireTick / onSmokeBlock 四钩子；
 *          · 优先复用 SKAssets.IMG 贴图，无图时工业风粒子平滑回退。
 * 依赖：   可选 window.SKGeo / window.SKCoverBlocksRay / window.SKCorridorCover /
 *          window.SKSanity / window.SKAssets / window.SKEntities
 * 对外：   window.SKThrowables = { createState, throw, tick, draw, blocksSight }
 * ============================================================= */
(function (global) {
  'use strict';

  var _seq = 0;

  var DEFAULTS = {
    grenade: {
      id: 'grenade', name: '手雷',
      minDist: 0.4, maxDist: 9.0, chargeSec: 0.95, fuseSec: 0.50,
      radius: 2.5, innerR: 1.0, innerDmg: 68, outerDmg: 34,
      knockDist: 0.48, knockDur: 0.20
    },
    molotov: {
      id: 'molotov', name: '燃烧瓶',
      minDist: 0.4, maxDist: 8.5, chargeSec: 0.85, fuseSec: 0.05,
      radius: 2.35, durSec: 5.5, tickSec: 0.25, dmgPerTick: 8
    },
    smoke: {
      id: 'smoke', name: '烟雾弹',
      minDist: 0.4, maxDist: 9.5, chargeSec: 0.85, fuseSec: 0.35,
      radius: 2.6, durSec: 8.0, fadeInSec: 0.6, fadeOutSec: 1.8, closeSeeR: 1.35
    }
  };

  function getCfg(type) {
    var t = (type === 'molotov' || type === 'smoke') ? type : 'grenade';
    var base = DEFAULTS[t];
    var src = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES[t];
    return src ? Object.assign({}, base, src) : Object.assign({}, base);
  }

  /* 创建独立投掷物状态容器 */
  function createState() {
    return { proj: [], fires: [], smokes: [], blasts: [] };
  }

  /* 在传入 ctx 上自动初始化或获取状态容器 */
  function ensureState(ctx) {
    if (!ctx || typeof ctx !== 'object') return createState();
    if (Array.isArray(ctx.proj) && Array.isArray(ctx.fires) && Array.isArray(ctx.smokes)) {
      if (!Array.isArray(ctx.blasts)) ctx.blasts = [];
      return ctx;
    }
    var st = ctx._throwState || createState();
    ctx._throwState = st;
    ctx.proj = st.proj;
    ctx.fires = st.fires;
    ctx.smokes = st.smokes;
    ctx.blasts = st.blasts;
    if (ctx.G && typeof ctx.G === 'object') {
      ctx.G.smokeClouds = st.smokes;
    }
    return st;
  }

  function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1x = bx - ax, d1y = by - ay;
    var d2x = dx - cx, d2y = dy - cy;
    var denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-8) return false;
    var t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
    var u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  function getMap(ctx) {
    return (ctx && (ctx.M || ctx.map)) || global.SKMapData || null;
  }

  /* 结构墙与关闭的门（阻挡一切抛射与爆炸） */
  function wallOrDoorBlocked(ctx, x1, y1, x2, y2) {
    if (ctx && typeof ctx.doorBlockedSegment === 'function' && ctx.doorBlockedSegment(x1, y1, x2, y2)) {
      return true;
    }
    var M = getMap(ctx);
    var walls = (M && M.walls) || [];
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (w && w.poly && Array.isArray(w.poly) && w.poly.length >= 3) {
        if (global.SKGeo && typeof global.SKGeo.segHitsPoly === 'function' && global.SKGeo.segHitsPoly(x1, y1, x2, y2, w.poly)) return true;
        continue;
      }
      if (!Array.isArray(w) || w.length < 2 || !Array.isArray(w[0]) || !Array.isArray(w[1])) continue;
      if (segCross(x1, y1, x2, y2, w[0][0], w[0][1], w[1][0], w[1][1])) return true;
    }
    return false;
  }

  /* 掩体阻挡射线判定（调用 window.SKCoverBlocksRay / SKCorridorCover） */
  function coverRayBlocked(ctx, x0, y0, x1, y1, hooks) {
    var cbr = (hooks && hooks.coverBlocksRay) || (ctx && ctx.coverBlocksRay) ||
      (ctx && ctx.G && ctx.G.coverBlocksRay) || global.SKCoverBlocksRay || null;
    if (typeof cbr === 'function' && cbr(x0, y0, x1, y1)) return true;
    var cc = global.SKCorridorCover;
    if (cc && typeof cc.anySegHits === 'function' && cc.anySegHits(x0, y0, x1, y1, 0)) return true;
    return false;
  }

  function pointFree(ctx, x, y) {
    if (ctx && typeof ctx.free === 'function') return !!ctx.free(x, y);
    if (global.SKGeo && typeof global.SKGeo.free === 'function') return !!global.SKGeo.free(x, y);
    return true;
  }

  /* 碰撞点法线估算（用于墙体/掩体反弹） */
  function estimateNormal(ctx, px, py, nx, ny, dx, dy) {
    var M = getMap(ctx);
    var walls = (M && M.walls) || [];
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (!Array.isArray(w) || w.length < 2 || !Array.isArray(w[0]) || !Array.isArray(w[1])) continue;
      if (segCross(px, py, nx, ny, w[0][0], w[0][1], w[1][0], w[1][1])) {
        var wx = w[1][0] - w[0][0];
        var wy = w[1][1] - w[0][1];
        var wl = Math.hypot(wx, wy) || 1;
        var nrmX = -wy / wl, nrmY = wx / wl;
        if (nrmX * dx + nrmY * dy > 0) { nrmX = -nrmX; nrmY = -nrmY; }
        return [nrmX, nrmY];
      }
    }
    var freeX = pointFree(ctx, nx, py);
    var freeY = pointFree(ctx, px, ny);
    if (!freeX && freeY) return [dx > 0 ? -1 : 1, 0];
    if (freeX && !freeY) return [0, dy > 0 ? -1 : 1];
    return [-dx, -dy];
  }

  /* 计算含墙体/掩体反弹的起止弹道 */
  function traceTrajectory(ctx, sx, sy, wantX, wantY, tc, ratioOpt, hooks) {
    var rawDx = wantX - sx;
    var rawDy = wantY - sy;
    var rawDist = Math.hypot(rawDx, rawDy);
    var ang = rawDist > 1e-6 ? Math.atan2(rawDy, rawDx) : 0;
    var maxD = tc.maxDist != null ? tc.maxDist : 9.0;
    var minD = 0.1;
    var clampedDist = Math.max(minD, Math.min(maxD, rawDist));
    var ratio = ratioOpt != null
      ? Math.max(0, Math.min(1, ratioOpt))
      : Math.max(0, Math.min(1, (clampedDist - (tc.minDist || 1.4)) / Math.max(0.1, maxD - (tc.minDist || 1.4))));
    var lobbed = ratio >= 0.25;

    var curX = sx, curY = sy;
    var dirX = Math.cos(ang), dirY = Math.sin(ang);
    var remain = clampedDist;
    var step = 0.16;
    var waypoints = [[sx, sy]];
    var bounced = false;
    var bouncesLeft = 1;

    while (remain > 0.01) {
      var ds = Math.min(step, remain);
      var nx = curX + dirX * ds;
      var ny = curY + dirY * ds;
      var hitWall = wallOrDoorBlocked(ctx, curX, curY, nx, ny);
      var hitCover = !hitWall && !lobbed && (coverRayBlocked(ctx, curX, curY, nx, ny, hooks) || !pointFree(ctx, nx, ny));

      if (hitWall || hitCover) {
        if (bouncesLeft > 0 && remain > 0.25) {
          bouncesLeft--;
          bounced = true;
          waypoints.push([curX, curY]);
          var nrm = estimateNormal(ctx, curX, curY, nx, ny, dirX, dirY);
          var dot = dirX * nrm[0] + dirY * nrm[1];
          var rx = dirX - 2 * dot * nrm[0];
          var ry = dirY - 2 * dot * nrm[1];
          var rl = Math.hypot(rx, ry) || 1;
          dirX = rx / rl;
          dirY = ry / rl;
          remain *= (hitWall ? 0.42 : 0.35);
          continue;
        }
        break;
      }

      curX = nx;
      curY = ny;
      remain -= ds;
    }

    /* 高抛终点若落在掩体内，沿末段反向退至合法落点 */
    if (!pointFree(ctx, curX, curY)) {
      var lastWp = waypoints[waypoints.length - 1];
      var bdx = curX - lastWp[0], bdy = curY - lastWp[1];
      var bLen = Math.hypot(bdx, bdy);
      if (bLen > 0.1) {
        for (var bs = bLen; bs >= 0.1; bs -= 0.16) {
          var bx = lastWp[0] + (bdx / bLen) * bs;
          var by = lastWp[1] + (bdy / bLen) * bs;
          if (pointFree(ctx, bx, by)) { curX = bx; curY = by; break; }
        }
      }
    }

    waypoints.push([curX, curY]);
    return {
      x: curX,
      y: curY,
      ang: ang,
      dist: Math.hypot(curX - sx, curY - sy),
      ratio: ratio,
      arcH: 0.85 + ratio * 1.45,
      lobbed: lobbed,
      bounced: bounced,
      waypoints: waypoints
    };
  }

  function resolveTeam(obj) {
    if (!obj) return 'human';
    if (obj.team != null) return obj.team;
    if (obj.alien != null) return obj.alien ? 'alien' : 'human';
    return 'human';
  }

  function isFriendly(a, b) {
    if (!a || !b) return false;
    return resolveTeam(a) === resolveTeam(b);
  }

  function resolveAgents(ctx, hooks) {
    if (hooks && Array.isArray(hooks.agents)) return hooks.agents;
    if (ctx && Array.isArray(ctx.agents)) return ctx.agents;
    if (ctx && ctx.G && Array.isArray(ctx.G.agents)) return ctx.G.agents;
    return [];
  }

  /* 通用扣血与击退应用 */
  function applyTargetDamage(ctx, proj, tg, dmg, cause, gx, gy, knockMul, hooks) {
    if (dmg <= 0 || !tg) return 0;
    if (hooks && typeof hooks.onDamage === 'function') {
      var customRes = hooks.onDamage(tg, dmg, proj, cause);
      if (customRes === false) return 0;
    }

    var dealt = dmg;
    if (tg._skEntity && global.SKEntities && typeof global.SKEntities.damage === 'function') {
      var er = global.SKEntities.damage(tg, dmg, proj, hooks);
      dealt = er.dealt;
    } else if (typeof tg._extHp === 'number') {
      var maxH = Math.max(1, tg._extHpMax || 100);
      var remain = global.SKStatus && typeof global.SKStatus.absorbDamage === 'function'
        ? global.SKStatus.absorbDamage(tg, dmg) : dmg;
      dealt = Math.min(tg._extHp, remain);
      tg._extHp = Math.max(0, tg._extHp - remain);
      if (tg._extHp <= 0) {
        tg.downed = true;
        tg.alive = false;
      }
      tg._hpMax = maxH;
    } else if (typeof tg.hp === 'number') {
      var remain2 = global.SKStatus && typeof global.SKStatus.absorbDamage === 'function'
        ? global.SKStatus.absorbDamage(tg, dmg) : dmg;
      dealt = Math.min(tg.hp, remain2);
      tg.hp = Math.max(0, tg.hp - remain2);
      if (tg.hp <= 0) tg.alive = false;
    }

    if (cause === 'grenade' && knockMul > 0) {
      var tc = getCfg('grenade');
      var kAng = Math.atan2(tg.y - gy, tg.x - gx);
      var kDist = (tc.knockDist || 0.48) * knockMul;
      var kDur = tc.knockDur || 0.20;
      if (hooks && typeof hooks.applyKnockback === 'function') {
        hooks.applyKnockback(tg, kAng, kDist, kDur);
      } else {
        tg._knockVx = Math.cos(kAng) * (kDist / kDur);
        tg._knockVy = Math.sin(kAng) * (kDist / kDur);
        tg._knockT = kDur;
        /* 若目标不属于 game.js G.agents 物理循环（如独立实体/测试体），立即应用安全径向位移 */
        var gAgents = (ctx && ctx.G && Array.isArray(ctx.G.agents)) ? ctx.G.agents : null;
        if (!gAgents || gAgents.indexOf(tg) < 0) {
          var kx = tg.x + Math.cos(kAng) * kDist;
          var ky = tg.y + Math.sin(kAng) * kDist;
          if (pointFree(ctx, kx, ky) && !wallOrDoorBlocked(ctx, tg.x, tg.y, kx, ky)) {
            tg.x = kx;
            tg.y = ky;
          }
        }
      }
    }

    return dealt;
  }

  /* 烟雾熄灭重叠区域火区（烟灭火三角交互） */
  function extinguishFiresBySmoke(ctx, st, smoke, hooks) {
    var fires = st.fires;
    if (!fires || !fires.length) return 0;
    var removed = 0;
    for (var i = fires.length - 1; i >= 0; i--) {
      var fp = fires[i];
      if (!fp) continue;
      if (Math.hypot(fp.x - smoke.x, fp.y - smoke.y) <= (smoke.r || 2.6) + (fp.r || 2.35) * 0.55) {
        if (wallOrDoorBlocked(ctx, smoke.x, smoke.y, fp.x, fp.y)) continue;
        if (coverRayBlocked(ctx, smoke.x, smoke.y, fp.x, fp.y, hooks)) continue;
        fires.splice(i, 1);
        removed++;
        if (hooks && typeof hooks.onSmokeBlock === 'function') {
          hooks.onSmokeBlock({ reason: 'smoke_extinguished_fire', smoke: smoke, fire: fp }, ctx);
        }
      }
    }
    return removed;
  }

  /* 手雷吹散邻近烟雾（雷驱烟三角交互） */
  function disperseSmokesByGrenade(st, gx, gy, gRad) {
    var smokes = st.smokes;
    if (!smokes || !smokes.length) return 0;
    var removed = 0;
    for (var i = smokes.length - 1; i >= 0; i--) {
      var sc = smokes[i];
      if (!sc) continue;
      if (Math.hypot(sc.x - gx, sc.y - gy) <= (sc.r || 2.6) + (gRad || 2.5) * 0.65) {
        smokes.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  /* 投掷入口：支持 'grenade' | 'molotov' | 'smoke' */
  function throwItem(ctx, owner, type, target, hooks) {
    var st = ensureState(ctx);
    var tType = (type === 'molotov' || type === 'smoke') ? type : 'grenade';
    var tc = getCfg(tType);
    var ow = owner || { x: 0, y: 0, team: 'human' };
    var sx = ow.x || 0, sy = ow.y || 0;
    var txRaw = sx + 3, tyRaw = sy;
    var ratioOpt = null;
    if (Array.isArray(target)) {
      txRaw = Number(target[0]) || sx;
      tyRaw = Number(target[1]) || sy;
    } else if (target && typeof target === 'object') {
      if (target.x != null && target.y != null) {
        txRaw = Number(target.x);
        tyRaw = Number(target.y);
      } else if (target.ang != null) {
        var d0 = target.dist != null ? Number(target.dist) : (tc.maxDist || 8) * 0.6;
        txRaw = sx + Math.cos(target.ang) * d0;
        tyRaw = sy + Math.sin(target.ang) * d0;
      }
      if (target.ratio != null) ratioOpt = Number(target.ratio);
    }

    var traj = traceTrajectory(ctx, sx, sy, txRaw, tyRaw, tc, ratioOpt, hooks);
    var flyDur = (target && target.flyDur != null)
      ? Math.max(0.01, Number(target.flyDur))
      : (0.42 + Math.min(0.38, traj.dist * 0.036 + traj.ratio * 0.14));
    var fuseSec = (target && target.fuseSec != null)
      ? Math.max(0, Number(target.fuseSec))
      : (tc.fuseSec != null ? tc.fuseSec : 0.50);

    var proj = {
      id: 'proj_' + (++_seq),
      type: tType,
      tType: tType,
      owner: ow.i != null ? ow.i : (ow.id != null ? ow.id : -1),
      ownerObj: ow,
      team: resolveTeam(ow),
      alien: !!ow.alien || ow.team === 'alien',
      sx: sx, sy: sy,
      tx: traj.x, ty: traj.y,
      x: sx, y: sy,
      phase: 'fly',
      t: 0,
      dur: flyDur,
      arcH: traj.arcH,
      lobbed: traj.lobbed,
      bounced: traj.bounced,
      waypoints: traj.waypoints,
      fuseT: fuseSec,
      fuseMax: fuseSec,
      spin: Math.random() * Math.PI * 2
    };

    if (hooks && typeof hooks.onThrow === 'function') {
      if (hooks.onThrow(proj, ctx) === false) return null;
    }

    st.proj.push(proj);
    return proj;
  }

  /* 引爆/生效结算 */
  function detonate(ctx, st, p, hooks) {
    var tType = p.type || p.tType || 'grenade';
    var tc = getCfg(tType);
    var gx = p.tx, gy = p.ty;

    /* 燃烧弹：遇活跃烟雾落地自动熄灭 */
    if (tType === 'molotov') {
      var mRad = tc.radius || 2.35;
      for (var smi = 0; smi < st.smokes.length; smi++) {
        var smc = st.smokes[smi];
        if (!smc || smc.t <= 0) continue;
        if (Math.hypot(gx - smc.x, gy - smc.y) <= (smc.r || 2.6) + mRad * 0.45) {
          if (wallOrDoorBlocked(ctx, gx, gy, smc.x, smc.y)) continue;
          if (coverRayBlocked(ctx, gx, gy, smc.x, smc.y, hooks)) continue;
          if (hooks && typeof hooks.onSmokeBlock === 'function') {
            hooks.onSmokeBlock({ reason: 'molotov_blocked_on_land', smoke: smc, x: gx, y: gy, proj: p }, ctx);
          }
          if (hooks && typeof hooks.onExplode === 'function') {
            hooks.onExplode({ type: 'molotov', blockedBySmoke: true, x: gx, y: gy, proj: p }, ctx);
          }
          return;
        }
      }
      var fire = {
        id: 'fire_' + (++_seq),
        x: gx, y: gy,
        r: mRad,
        t: tc.durSec || 5.5,
        dur: tc.durSec || 5.5,
        tickSec: tc.tickSec || 0.25,
        dmgPerTick: tc.dmgPerTick || 8,
        tickAcc: 0,
        owner: p.owner,
        team: p.team,
        alien: !!p.alien
      };
      st.fires.push(fire);
      if (hooks && typeof hooks.onExplode === 'function') {
        hooks.onExplode({ type: 'molotov', fire: fire, x: gx, y: gy, proj: p }, ctx);
      }
      return;
    }

    /* 烟雾弹：展开烟云并立即熄灭重叠火区 */
    if (tType === 'smoke') {
      var sRad = tc.radius || 2.6;
      var smoke = {
        id: 'smoke_' + (++_seq),
        x: gx, y: gy,
        r: sRad,
        t: tc.durSec || 8.0,
        dur: tc.durSec || 8.0,
        fadeIn: tc.fadeInSec || 0.6,
        fadeOut: tc.fadeOutSec || 1.8,
        active: true,
        owner: p.owner,
        team: p.team,
        alien: !!p.alien
      };
      st.smokes.push(smoke);
      var extCount = extinguishFiresBySmoke(ctx, st, smoke, hooks);
      if (hooks && typeof hooks.onExplode === 'function') {
        hooks.onExplode({ type: 'smoke', smoke: smoke, x: gx, y: gy, firesExtinguished: extCount, proj: p }, ctx);
      }
      return;
    }

    /* 手雷：范围伤害 + 掩体 70% 减伤 + 径向击退 + 驱散烟雾 */
    var rad = tc.radius != null ? tc.radius : 2.5;
    var innerR = tc.innerR != null ? tc.innerR : 1.0;
    var innerDmg = tc.innerDmg != null ? tc.innerDmg : 68;
    var outerDmg = tc.outerDmg != null ? tc.outerDmg : 34;

    st.blasts.push({ x: gx, y: gy, r: rad, innerR: innerR, team: p.team, alien: !!p.alien, t: 0.85, dur: 0.85 });
    var dispersed = disperseSmokesByGrenade(st, gx, gy, rad);

    var agents = resolveAgents(ctx, hooks);
    var hits = [];
    for (var i = 0; i < agents.length; i++) {
      var tg = agents[i];
      if (!tg || tg.alive === false || tg.downed || tg.detained) continue;
      if (!(hooks && hooks.friendlyFire) && isFriendly(p, tg)) continue;
      var d = Math.hypot(tg.x - gx, tg.y - gy);
      if (d > rad) continue;
      if (wallOrDoorBlocked(ctx, gx, gy, tg.x, tg.y)) continue;
      if ((tg._extInvulnT || 0) > 0) continue;

      var coverBlocked = coverRayBlocked(ctx, gx, gy, tg.x, tg.y, hooks);
      var dmg;
      if (d <= innerR) {
        dmg = innerDmg;
      } else {
        var frac = Math.max(0, Math.min(1, (d - innerR) / Math.max(0.1, rad - innerR)));
        dmg = Math.round(innerDmg - (innerDmg - outerDmg) * frac);
      }
      var knockMul = 1;
      if (coverBlocked) {
        dmg = Math.max(1, Math.round(dmg * 0.3));
        knockMul = 0.3;
      }
      var dealt = applyTargetDamage(ctx, p, tg, dmg, 'grenade', gx, gy, knockMul, hooks);
      hits.push({ target: tg, dmg: dealt, coverBlocked: coverBlocked, dist: d });
    }

    if (hooks && typeof hooks.onExplode === 'function') {
      hooks.onExplode({
        type: 'grenade',
        x: gx, y: gy,
        radius: rad,
        hits: hits,
        smokesDispersed: dispersed,
        proj: p
      }, ctx);
    }
  }

  /* 沿折线弹道插值位置 */
  function sampleWaypoints(wps, u) {
    if (!wps || wps.length < 2) return wps && wps[0] ? wps[0] : [0, 0];
    if (wps.length === 2) {
      return [wps[0][0] + (wps[1][0] - wps[0][0]) * u, wps[0][1] + (wps[1][1] - wps[0][1]) * u];
    }
    var lens = [], total = 0;
    for (var i = 0; i < wps.length - 1; i++) {
      var l = Math.hypot(wps[i + 1][0] - wps[i][0], wps[i + 1][1] - wps[i][1]);
      lens.push(l);
      total += l;
    }
    if (total <= 1e-6) return wps[wps.length - 1];
    var targetD = u * total, acc = 0;
    for (var j = 0; j < lens.length; j++) {
      if (acc + lens[j] >= targetD || j === lens.length - 1) {
        var lu = lens[j] > 1e-6 ? Math.max(0, Math.min(1, (targetD - acc) / lens[j])) : 1;
        return [wps[j][0] + (wps[j + 1][0] - wps[j][0]) * lu, wps[j][1] + (wps[j + 1][1] - wps[j][1]) * lu];
      }
      acc += lens[j];
    }
    return wps[wps.length - 1];
  }

  /* 主步进：推进弹道、引信、火区 DoT、烟雾遮蔽与三角交互 */
  function tick(ctx, dt, hooks) {
    var st = ensureState(ctx);
    var stepDt = Math.max(0, Math.min(0.25, num(dt, 0)));
    var agents = resolveAgents(ctx, hooks);

    /* 1. 飞行与引信 */
    for (var i = st.proj.length - 1; i >= 0; i--) {
      var p = st.proj[i];
      if (p.phase === 'fuse') {
        p.fuseT -= stepDt;
        p.x = p.tx;
        p.y = p.ty;
        if (p.fuseT <= 0) {
          detonate(ctx, st, p, hooks);
          st.proj.splice(i, 1);
        }
        continue;
      }
      p.t += stepDt;
      var u = Math.min(1, p.t / Math.max(0.01, p.dur));
      var pos = sampleWaypoints(p.waypoints, u);
      p.x = pos[0];
      p.y = pos[1];
      if (u >= 1) {
        p.x = p.tx;
        p.y = p.ty;
        if (p.type === 'molotov' || p.fuseMax <= 0) {
          detonate(ctx, st, p, hooks);
          st.proj.splice(i, 1);
        } else {
          p.phase = 'fuse';
          p.fuseT = p.fuseMax;
        }
      }
    }

    /* 2. 爆炸圈动画衰减 */
    for (var b = st.blasts.length - 1; b >= 0; b--) {
      st.blasts[b].t -= stepDt;
      if (st.blasts[b].t <= 0) st.blasts.splice(b, 1);
    }

    /* 3. 火区持续伤害 */
    for (var f = st.fires.length - 1; f >= 0; f--) {
      var fp = st.fires[f];
      fp.t -= stepDt;
      if (fp.t <= 0) { st.fires.splice(f, 1); continue; }
      var tickSec = Math.max(0.05, fp.tickSec || 0.25);
      fp.tickAcc = (fp.tickAcc || 0) + stepDt;
      while (fp.tickAcc >= tickSec - 1e-6) {
        fp.tickAcc = Math.max(0, fp.tickAcc - tickSec);
        for (var ai = 0; ai < agents.length; ai++) {
          var tg = agents[ai];
          if (!tg || tg.alive === false || tg.downed || tg.detained) continue;
          if (!(hooks && hooks.friendlyFire) && isFriendly(fp, tg)) continue;
          if ((tg._extInvulnT || 0) > 0) continue;
          if (Math.hypot(tg.x - fp.x, tg.y - fp.y) > (fp.r || 2.35)) continue;
          if (wallOrDoorBlocked(ctx, fp.x, fp.y, tg.x, tg.y)) continue;
          if (coverRayBlocked(ctx, fp.x, fp.y, tg.x, tg.y, hooks)) continue;
          if (hooks && typeof hooks.onFireTick === 'function') {
            if (hooks.onFireTick(fp, tg, fp.dmgPerTick, ctx) === false) continue;
          }
          applyTargetDamage(ctx, fp, tg, fp.dmgPerTick, 'molotov', fp.x, fp.y, 0, hooks);
        }
      }
    }

    /* 4. 烟雾生命周期与持续灭火 */
    for (var s = st.smokes.length - 1; s >= 0; s--) {
      var sc = st.smokes[s];
      sc.t -= stepDt;
      if (sc.t <= 0) { st.smokes.splice(s, 1); continue; }
      var fOut = sc.fadeOut || 1.8;
      sc.active = sc.t >= Math.min(0.65, fOut * 0.36);
      if (sc.active && st.fires.length) {
        extinguishFiresBySmoke(ctx, st, sc, hooks);
      }
    }

    if (ctx && ctx.G && typeof ctx.G === 'object') {
      ctx.G.smokeClouds = st.smokes;
    }
    return st;
  }

  /* 视野遮蔽查询（供 AI 与渲染调用） */
  function blocksSight(ctx, x1, y1, x2, y2, hooks) {
    var st = ensureState(ctx);
    var smokes = st.smokes || [];
    if (!smokes.length) return false;
    var dx = x2 - x1, dy = y2 - y1;
    var l2 = dx * dx + dy * dy;
    var closeR = getCfg('smoke').closeSeeR || 1.35;
    if (l2 <= closeR * closeR) return false;

    for (var i = 0; i < smokes.length; i++) {
      var sc = smokes[i];
      if (!sc || !sc.active || sc.t <= 0) continue;
      var cr = (sc.r || 2.6) * 0.88;
      var ct = Math.max(0, Math.min(1, ((sc.x - x1) * dx + (sc.y - y1) * dy) / l2));
      var cpx = x1 + ct * dx - sc.x;
      var cpy = y1 + ct * dy - sc.y;
      if (cpx * cpx + cpy * cpy < cr * cr) {
        if (hooks && typeof hooks.onSmokeBlock === 'function') {
          hooks.onSmokeBlock({ reason: 'sight_blocked', smoke: sc, x1: x1, y1: y1, x2: x2, y2: y2 }, ctx);
        }
        return true;
      }
    }
    return false;
  }

  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }

  function imgReady(key) {
    var imgMap = global.SKAssets && global.SKAssets.IMG;
    var im = imgMap && imgMap[key];
    return !!(im && im.complete && im.naturalWidth > 0) ? im : null;
  }

  function isAllyVisual(item, me, spectMode) {
    if (me && !spectMode) {
      if (item.team != null && me.team != null) return item.team === me.team;
      return !!item.alien === !!me.alien;
    }
    if (item.team != null) return item.team === 'human' || item.team === 'ally';
    return !item.alien;
  }

  /* 渲染火区、烟雾、爆炸与飞行投掷物（优先复用 SKAssets.IMG，无图时工业风粒子平滑回退） */
  function draw(ctx, stateOrG, viewOpts) {
    if (!ctx) return;
    var vo = viewOpts || {};
    var st = stateOrG;
    if (st && !Array.isArray(st.proj) && st._throwState) st = st._throwState;
    if (!st) return;

    var hasScreen = typeof vo.SX === 'function' && typeof vo.SY === 'function';
    var SX = hasScreen ? vo.SX : function (wx) { return wx; };
    var SY = hasScreen ? vo.SY : function (wy) { return wy; };
    var S = num(vo.s, num(vo.scale, hasScreen ? Math.max(12, Math.abs(SX(1) - SX(0))) : 1));
    var T = num(vo.T, 0);
    var me = vo.me || (stateOrG && stateOrG.me) || null;
    var spectMode = !!(vo.spectMode || (stateOrG && stateOrG.spectMode));

    /* 1. 燃烧弹地面火区（蓝焰/橙焰区分） */
    var fires = st.fires || [];
    var fireImg = imgReady('fx_molotov_fire');
    var allyFireImg = imgReady('fx_molotov_blue');
    for (var f = 0; f < fires.length; f++) {
      var fp = fires[f];
      var fx = SX(fp.x), fy = SY(fp.y);
      var fr = (fp.r || 2.35) * S;
      var allyF = isAllyVisual(fp, me, spectMode);
      var activeImg = allyF ? allyFireImg : fireImg;
      var fAlpha = Math.max(0, Math.min(1, Math.min(((fp.dur || 5.5) - fp.t) / 0.25, fp.t / 0.8)));

      ctx.save();
      if (activeImg) {
        var fCols = 4, fTot = 16;
        var fIdx = Math.floor(((T * 9.0 + f * 3.7) % fTot));
        var fcw = activeImg.naturalWidth / fCols, fch = activeImg.naturalHeight / fCols;
        var fDraw = fr * 2.28;
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.9 * fAlpha;
        ctx.drawImage(activeImg, (fIdx % fCols) * fcw, Math.floor(fIdx / fCols) * fch, fcw, fch, fx - fDraw / 2, fy - fDraw / 2, fDraw, fDraw);
      } else {
        var grd = ctx.createRadialGradient(fx, fy, fr * 0.1, fx, fy, fr);
        if (allyF) {
          grd.addColorStop(0, 'rgba(186,230,253,' + (0.62 * fAlpha).toFixed(2) + ')');
          grd.addColorStop(0.55, 'rgba(56,189,248,' + (0.44 * fAlpha).toFixed(2) + ')');
          grd.addColorStop(1, 'rgba(14,165,233,0)');
        } else {
          grd.addColorStop(0, 'rgba(250,204,21,' + (0.60 * fAlpha).toFixed(2) + ')');
          grd.addColorStop(0.55, 'rgba(251,146,60,' + (0.42 * fAlpha).toFixed(2) + ')');
          grd.addColorStop(1, 'rgba(239,68,68,0)');
        }
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /* 2. 烟雾弹烟雾云 */
    var smokes = st.smokes || [];
    var smImg = imgReady('fx_smoke_cloud');
    for (var s = 0; s < smokes.length; s++) {
      var sc = smokes[s];
      var sx = SX(sc.x), sy = SY(sc.y);
      var sr = (sc.r || 2.6) * S;
      var el = (sc.dur || 8.0) - sc.t;
      var inK = Math.max(0.2, Math.min(1, el / Math.max(0.1, sc.fadeIn || 0.6)));
      var outK = Math.max(0, Math.min(1, sc.t / Math.max(0.1, sc.fadeOut || 1.8)));
      var alphaS = Math.min(inK, outK);

      ctx.save();
      if (smImg) {
        var sCols = 4;
        var sIdx = Math.min(15, Math.floor((el / Math.max(0.1, sc.dur || 8.0)) * 16));
        var scw = smImg.naturalWidth / sCols, sch = smImg.naturalHeight / sCols;
        var sDraw = sr * 2.28;
        ctx.globalAlpha = 0.9 * alphaS;
        ctx.drawImage(smImg, (sIdx % sCols) * scw, Math.floor(sIdx / sCols) * sch, scw, sch, sx - sDraw / 2, sy - sDraw / 2, sDraw, sDraw);
      } else {
        var sGrd = ctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr * inK);
        sGrd.addColorStop(0, 'rgba(203,213,225,' + (0.85 * alphaS).toFixed(2) + ')');
        sGrd.addColorStop(0.65, 'rgba(148,163,184,' + (0.72 * alphaS).toFixed(2) + ')');
        sGrd.addColorStop(1, 'rgba(100,116,139,0)');
        ctx.fillStyle = sGrd;
        ctx.beginPath();
        ctx.arc(sx, sy, sr * inK, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /* 3. 手雷爆炸波纹 */
    var blasts = st.blasts || [];
    var blastImg = imgReady('fx_nade_blast');
    for (var b = 0; b < blasts.length; b++) {
      var bl = blasts[b];
      var k = Math.max(0, Math.min(0.999, 1 - Math.max(0, bl.t / bl.dur)));
      var bx = SX(bl.x), by = SY(bl.y);
      var rad = bl.r * S;
      ctx.save();
      if (blastImg) {
        var bCols = 4, bIdx = Math.min(15, Math.floor(k * 16));
        var bcw = blastImg.naturalWidth / bCols, bch = blastImg.naturalHeight / bCols;
        var drawR = rad * 1.18;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (k - 0.72) / 0.28));
        ctx.drawImage(blastImg, (bIdx % bCols) * bcw, Math.floor(bIdx / bCols) * bch, bcw, bch, bx - drawR, by - drawR, drawR * 2, drawR * 2);
      } else {
        ctx.fillStyle = 'rgba(251,146,60,' + ((1 - k) * 0.34).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(bx, by, rad * (0.6 + 0.4 * k), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = isAllyVisual(bl, me, spectMode)
        ? ('rgba(111,227,242,' + ((1 - k) * 0.85).toFixed(2) + ')')
        : ('rgba(237,187,99,' + ((1 - k) * 0.85).toFixed(2) + ')');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    /* 4. 飞行中/引信中投掷物本体 */
    var projList = st.proj || [];
    for (var j = 0; j < projList.length; j++) {
      var p = projList[j];
      var px = SX(p.x), py = SY(p.y);
      var isFuse = p.phase === 'fuse';
      var u = isFuse ? 1 : Math.min(1, p.t / Math.max(0.01, p.dur));
      var arc = isFuse ? 0 : Math.sin(u * Math.PI) * (p.arcH || 1.4) * S;
      var allyP = isAllyVisual(p, me, spectMode);

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(px, py + 3, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(px, py - arc);
      ctx.fillStyle = p.type === 'molotov'
        ? (allyP ? SKPal.n300 : SKPal.sandDim)
        : (p.type === 'smoke' ? SKPal.n150 : SKPal.sand);
      ctx.strokeStyle = SKPal.n750;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, 0.22 * S), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  global.SKThrowables = Object.freeze({
    createState: createState,
    throw: throwItem,
    tick: tick,
    draw: draw,
    blocksSight: blocksSight
  });
})(typeof window !== 'undefined' ? window : globalThis);

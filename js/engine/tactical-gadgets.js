/* =============================================================
 * SKGadgets · V4.4+ 独立战术道具引擎（凝墙 wall / 绊雷 tripmine）
 * -------------------------------------------------------------
 * 真源：SKSanity.ITEM_SLOTS.tacticals.wall · SKSanity.ITEM_SLOTS.lethals.tripmine
 *       （兼容别名 SKSanity.GADGETS.wall / SKSanity.GADGETS.tripmine 指向同一对象）
 * 规则：
 *   · 凝墙：落地 1.5s 成型（期间半透明投影+倒计时）；1.0m × 0.25m 横向矩形，朝向自动垂直于投掷方向；
 *           hp 250 / 存在 12s；成型瞬间将重叠角色沿法线挤出；可挡子弹并被子弹破拆；手雷伤害 ×2；可被手雷爆炸摧毁。
 *   · 绊雷：可贴墙/贴地，0.25s 激活，hp 20（任意枪械 1–2 发或手雷范围爆炸拆除），激活后微弱红光；
 *           敌方进入 triggerRadius（默认 1.0m）且有视线触发：80 伤 + 90% 减速 1.0s，可波及范围内多名敌方；同主人 maxActive 上限。
 *   · R20：本模块所有判定只读 ctx/agents 与真源配置，玩家与 AI 共用 deploy / tick / bulletHit / grenadeBlast。
 * 对外：window.SKGadgets = { createState, ensureState, deploy, tick, draw, blocked, bulletHit,
 *                            grenadeBlast, tickAgentEffects, getSlowFactor, stats }
 * ============================================================= */
(function (global) {
  'use strict';
  /* SKPal guard：Node 单测直接 require 本模块时自动装载画布色板 */
  if (typeof SKPal === 'undefined' && typeof require === 'function') { try { require('./palette.js'); } catch (e) {} }

  var _seq = 0;
  var AGENT_R = 0.28;

  var WALL_DEF = {
    minDist: 1.2, maxDist: 8.0, deployDelaySec: 1.5,
    width: 1.0, thickness: 0.25, hp: 250, durSec: 12.0, grenadeDmgMul: 2.0,
  };
  var MINE_DEF = {
    deployDist: 2.5, armDelaySec: 0.25, hp: 20, triggerRadius: 1.0,
    requireLOS: true, aoeMultiTarget: true, dmg: 80, slowRatio: 0.90, slowSec: 1.0, maxActive: 1,
  };
  var GRENADE_DEF = { radius: 2.5, innerR: 1.0, innerDmg: 68, outerDmg: 34, wallDmgMul: 2.0 };

  function cfg() {
    var IS = (global.SKSanity && global.SKSanity.ITEM_SLOTS) || {};
    var G = (global.SKSanity && global.SKSanity.GADGETS) || {};
    var wall = Object.assign({}, WALL_DEF, (IS.tacticals && IS.tacticals.wall) || G.wall || {});
    var mine = Object.assign({}, MINE_DEF, (IS.lethals && IS.lethals.tripmine) || G.tripmine || {});
    var gren = Object.assign({}, GRENADE_DEF, (IS.lethals && IS.lethals.grenade) || {}, (global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.grenade) || {});
    return { wall: wall, tripmine: mine, grenade: gren };
  }

  function createState() { return { walls: [], mines: [], blasts: [] }; }

  function ensureState(ctx) {
    if (!ctx || typeof ctx !== 'object') return createState();
    var st = ctx._gadgetState;
    if (!st) {
      st = createState();
      ctx._gadgetState = st;
    }
    if (ctx.G && typeof ctx.G === 'object') ctx.G.gadgetState = st;
    return st;
  }

  function num(v, fb) { return (typeof v === 'number' && isFinite(v)) ? v : fb; }

  function resolveTeam(o) {
    if (!o) return 'human';
    if (o.team != null) return o.team;
    if (o.alien != null) return o.alien ? 'alien' : 'human';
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

  function pointFree(ctx, x, y) {
    if (ctx && typeof ctx.free === 'function') return !!ctx.free(x, y);
    if (ctx && ctx.G && typeof ctx.G.free === 'function') return !!ctx.G.free(x, y);
    if (global.SKGeo && typeof global.SKGeo.free === 'function') return !!global.SKGeo.free(x, y);
    return true;
  }

  function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy;
    var denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-8) return false;
    var t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
    var u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  function structBlocked(ctx, x1, y1, x2, y2) {
    if (ctx && typeof ctx.doorBlockedSegment === 'function' && ctx.doorBlockedSegment(x1, y1, x2, y2)) return true;
    var M = (ctx && (ctx.M || ctx.map)) || global.SKMapData || null;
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

  function coverBlocked(ctx, x0, y0, x1, y1, hooks) {
    var cbr = (hooks && hooks.coverBlocksRay) || (ctx && ctx.coverBlocksRay) || (ctx && ctx.G && ctx.G.coverBlocksRay) || global.SKCoverBlocksRay || null;
    if (typeof cbr === 'function' && cbr(x0, y0, x1, y1)) return true;
    var cc = global.SKCorridorCover;
    if (cc && typeof cc.anySegHits === 'function' && cc.anySegHits(x0, y0, x1, y1, 0)) return true;
    return false;
  }

  /* ---------- 凝墙几何：局部坐标 u 沿墙身、v 沿法线 ---------- */
  function toLocal(w, px, py) {
    var dx = px - w.x, dy = py - w.y;
    return [dx * w.dx + dy * w.dy, dx * w.nx + dy * w.ny];
  }
  /* Liang-Barsky：线段在旋转矩形内的参数 [t0,t1]，不相交返回 null */
  function segRect(ax, ay, bx, by, minx, maxx, miny, maxy) {
    var t0 = 0, t1 = 1;
    var dx = bx - ax, dy = by - ay;
    var p = [-dx, dx, -dy, dy];
    var q = [ax - minx, maxx - ax, ay - miny, maxy - ay];
    for (var i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) {
        if (q[i] < 0) return null;
      } else {
        var r = q[i] / p[i];
        if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
        else { if (r < t0) return null; if (r < t1) t1 = r; }
      }
    }
    return [t0, t1];
  }
  function segWallRange(w, x0, y0, x1, y1) {
    var a = toLocal(w, x0, y0), b = toLocal(w, x1, y1);
    var hl = (w.width || 1.0) * 0.5, ht = (w.thickness || 0.25) * 0.5;
    return segRect(a[0], a[1], b[0], b[1], -hl, hl, -ht, ht);
  }
  function segCircleT(ax, ay, bx, by, cx, cy, r) {
    var dx = bx - ax, dy = by - ay;
    var fx = ax - cx, fy = ay - cy;
    var A = dx * dx + dy * dy;
    if (A < 1e-10) return (fx * fx + fy * fy <= r * r) ? 0 : -1;
    var B = 2 * (fx * dx + fy * dy);
    var C = fx * fx + fy * fy - r * r;
    var disc = B * B - 4 * A * C;
    if (disc < 0) return -1;
    var s = Math.sqrt(disc);
    var t0 = (-B - s) / (2 * A), t1 = (-B + s) / (2 * A);
    if (t1 < 0 || t0 > 1) return -1;
    return Math.max(0, t0);
  }
  /* 点到凝墙矩形最近距离（局部坐标 clamp） */
  function distToWall(w, px, py) {
    var l = toLocal(w, px, py);
    var hl = (w.width || 1.0) * 0.5, ht = (w.thickness || 0.25) * 0.5;
    var du = Math.max(0, Math.abs(l[0]) - hl), dv = Math.max(0, Math.abs(l[1]) - ht);
    return Math.hypot(du, dv);
  }

  /* 成型挤出：重叠角色沿墙体法线（±投掷方向）平滑推出 */
  function ejectAgents(w, agents) {
    var hu = (w.width || 1.0) * 0.5 + AGENT_R;
    var hv = (w.thickness || 0.25) * 0.5 + AGENT_R;
    var moved = 0;
    for (var i = 0; i < agents.length; i++) {
      var ag = agents[i];
      if (!ag || ag.alive === false) continue;
      var l = toLocal(w, ag.x, ag.y);
      if (Math.abs(l[0]) < hu && Math.abs(l[1]) < hv) {
        var sign = l[1] >= 0 ? 1 : -1;
        var push = (hv - Math.abs(l[1])) + 0.02;
        ag.x += w.nx * sign * push;
        ag.y += w.ny * sign * push;
        if (ag.path) ag.path = null;
        ag._stuckT = 0;
        moved++;
      }
    }
    return moved;
  }

  function findFreePos(ctx, tx, ty, ox, oy) {
    if (pointFree(ctx, tx, ty)) return [tx, ty];
    var dx = ox - tx, dy = oy - ty;
    var len = Math.hypot(dx, dy);
    if (len < 1e-6) return [tx, ty];
    var ux = dx / len, uy = dy / len;
    for (var s = 0.25; s <= len; s += 0.25) {
      var nx = tx + ux * s, ny = ty + uy * s;
      if (pointFree(ctx, nx, ny)) return [nx, ny];
    }
    return [ox, oy];
  }

  /* 视线判定：结构墙/门 + 凝墙 + 掩体（可供绊雷 requireLOS 与 AI 复用） */
  function losOk(ctx, x0, y0, x1, y1, hooks) {
    if (structBlocked(ctx, x0, y0, x1, y1)) return false;
    if (coverBlocked(ctx, x0, y0, x1, y1, hooks)) return false;
    var st = ensureState(ctx);
    for (var i = 0; i < st.walls.length; i++) {
      var w = st.walls[i];
      if (w && w.state === 'active' && w.hp > 0 && segWallRange(w, x0, y0, x1, y1)) return false;
    }
    return true;
  }

  function applyDamage(ctx, tg, dmg, cause, srcObj, hooks) {
    if (!tg || !(dmg > 0)) return 0;
    if (hooks && typeof hooks.onDamage === 'function') {
      var r = hooks.onDamage(tg, dmg, srcObj, cause);
      if (r === false) return 0;
    }
    if (tg._skEntity && global.SKEntities && typeof global.SKEntities.damage === 'function') {
      var er = global.SKEntities.damage(tg, dmg, srcObj, hooks);
      return (er && er.dealt != null) ? er.dealt : dmg;
    }
    if (typeof tg._extHp === 'number') {
      var absorbed = (global.SKStatus && typeof global.SKStatus.absorbDamage === 'function') ? global.SKStatus.absorbDamage(tg, dmg) : dmg;
      var d1 = Math.min(tg._extHp, absorbed);
      tg._extHp = Math.max(0, tg._extHp - absorbed);
      if (tg._extHp <= 0) { tg.downed = true; tg.alive = false; }
      return d1;
    }
    if (typeof tg.hp === 'number') {
      var absorbed2 = (global.SKStatus && typeof global.SKStatus.absorbDamage === 'function') ? global.SKStatus.absorbDamage(tg, dmg) : dmg;
      var d2 = Math.min(tg.hp, absorbed2);
      tg.hp = Math.max(0, tg.hp - absorbed2);
      if (tg.hp <= 0) tg.alive = false;
      return d2;
    }
    return 0;
  }

  function applySlow(tg, ratio, sec) {
    if (!tg) return;
    tg._gadgetSlowT = Math.max(tg._gadgetSlowT || 0, sec);
    tg._gadgetSlowRatio = Math.max(tg._gadgetSlowRatio || 0, ratio);
  }
  function getSlowFactor(a) {
    if (!a || !((a._gadgetSlowT || 0) > 0)) return 1;
    return 1 - Math.min(0.95, Math.max(0, a._gadgetSlowRatio || 0));
  }
  function tickAgentEffects(a, dt) {
    if (!a) return;
    if ((a._gadgetSlowT || 0) > 0) {
      a._gadgetSlowT = Math.max(0, a._gadgetSlowT - Math.max(0, dt || 0));
      if (a._gadgetSlowT <= 0) a._gadgetSlowRatio = 0;
    }
  }

  /* ---------- 部署入口：kind = 'wall' | 'tripmine' | 'lethal' | 'tactical' ---------- */
  function deploy(ctx, owner, kindOrSlot, target, hooks) {
    var c = cfg();
    var ow = owner || { x: 0, y: 0, team: 'human' };
    var kind = kindOrSlot;
    if (kind === 'lethal') kind = (ow._lethalId) || 'tripmine';
    if (kind === 'tactical') kind = (ow._tacticalId) || 'wall';
    if (kind !== 'wall' && kind !== 'tripmine') return { ok: false, reason: 'not_gadget', kind: kind };
    var st = ensureState(ctx);
    var sx = Number(ow.x) || 0, sy = Number(ow.y) || 0;
    var tx = sx + 3, ty = sy, ratioOpt = null;
    if (Array.isArray(target)) { tx = Number(target[0]) || sx; ty = Number(target[1]) || sy; }
    else if (target && typeof target === 'object') {
      if (target.x != null && target.y != null) { tx = Number(target.x); ty = Number(target.y); }
      else if (target.ang != null) {
        var d0 = target.dist != null ? Number(target.dist) : 3.0;
        tx = sx + Math.cos(target.ang) * d0; ty = sy + Math.sin(target.ang) * d0;
      }
      if (target.ratio != null) ratioOpt = Number(target.ratio);
    }
    var vx = tx - sx, vy = ty - sy;
    var dist = Math.hypot(vx, vy) || 0.001;
    var ux = vx / dist, uy = vy / dist;
    var ownerId = (ow.i != null) ? ow.i : ((ow.id != null) ? ow.id : -1);

    if (kind === 'wall') {
      var wd = c.wall;
      var maxD = num(wd.maxDist, 8.0), minD = num(wd.minDist, 1.2);
      var want = dist;
      if (ratioOpt != null) want = minD + Math.max(0, Math.min(1, ratioOpt)) * (maxD - minD);
      want = Math.max(minD, Math.min(maxD, want));
      var px = sx + ux * want, py = sy + uy * want;
      var free = findFreePos(ctx, px, py, sx, sy);
      /* 朝向自动垂直于投掷方向：墙身方向 dx,dy ⊥ 投掷方向；法线 nx,ny = 投掷方向 */
      var nx = ux, ny = uy, dx = -uy, dy = ux;
      var hpMax = num(wd.hp, 250);
      var wall = {
        id: 'wall_' + (++_seq), kind: 'wall', state: 'pending',
        x: free[0], y: free[1],
        dx: dx, dy: dy, nx: nx, ny: ny, ang: Math.atan2(dy, dx),
        width: num(wd.width, 1.0), thickness: num(wd.thickness, 0.25),
        hp: hpMax, hpMax: hpMax,
        dur: num(wd.durSec, 12.0), durMax: num(wd.durSec, 12.0),
        pendingT: num(wd.deployDelaySec, 1.5), delay: num(wd.deployDelaySec, 1.5),
        t: 0, flashT: 0, over: false,
        owner: ownerId, ownerObj: ow, team: resolveTeam(ow), alien: !!ow.alien,
      };
      st.walls.push(wall);
      if (hooks && typeof hooks.onDeploy === 'function') hooks.onDeploy({ kind: 'wall', wall: wall }, ctx);
      return { ok: true, kind: 'wall', wall: wall };
    }
    /* tripmine */
    var md = c.tripmine;
    var depD = num(md.deployDist, 2.5);
    var distC = Math.min(depD, dist);
    var mx = sx + ux * distC, my = sy + uy * distC;
    var mfree = findFreePos(ctx, mx, my, sx, sy);
    var attach = 'floor';
    if (md.canAttachWall !== false && ctx && typeof ctx.wallNormalAt === 'function') {
      var wn = ctx.wallNormalAt(mfree[0], mfree[1], 0.45);
      if (wn) attach = 'wall';
    }
    /* 同主人场上上限：超出自动销毁最早一颗，防堆叠连环秒杀 */
    var maxActive = Math.max(1, num(md.maxActive, 1));
    var mineCount = 0;
    for (var i = 0; i < st.mines.length; i++) if (st.mines[i] && st.mines[i].owner === ownerId) mineCount++;
    while (mineCount >= maxActive) {
      var oldestIdx = -1;
      for (var j = 0; j < st.mines.length; j++) {
        if (st.mines[j] && st.mines[j].owner === ownerId) { oldestIdx = j; break; }
      }
      if (oldestIdx < 0) break;
      var old = st.mines[oldestIdx];
      old.over = true;
      st.mines.splice(oldestIdx, 1);
      mineCount--;
      if (hooks && typeof hooks.onMineDestroyed === 'function') hooks.onMineDestroyed(old, 'replaced', ctx);
    }
    var hpM = num(md.hp, 20);
    var mine = {
      id: 'mine_' + (++_seq), kind: 'tripmine', state: 'arming',
      x: mfree[0], y: mfree[1], attach: attach,
      hp: hpM, hpMax: hpM, armT: num(md.armDelaySec, 0.25), delay: num(md.armDelaySec, 0.25),
      t: 0, flashT: 0, over: false,
      owner: ownerId, ownerObj: ow, team: resolveTeam(ow), alien: !!ow.alien,
    };
    st.mines.push(mine);
    if (hooks && typeof hooks.onDeploy === 'function') hooks.onDeploy({ kind: 'tripmine', mine: mine }, ctx);
    return { ok: true, kind: 'tripmine', mine: mine };
  }

  function detonateMine(ctx, st, mi, hooks) {
    var md = cfg().tripmine;
    var r = num(md.triggerRadius, 1.0);
    var dmgBase = num(md.dmg, 80);
    var slowRatio = num(md.slowRatio, 0.90), slowSec = num(md.slowSec, 1.0);
    var agents = resolveAgents(ctx, hooks);
    var hits = [];
    for (var i = 0; i < agents.length; i++) {
      var ag = agents[i];
      if (!ag || ag === mi.ownerObj || ag.alive === false || ag.downed || ag.detained) continue;
      if (!(hooks && hooks.friendlyFire) && isFriendly(mi, ag)) continue;
      if ((ag._extInvulnT || 0) > 0) continue;
      var d = Math.hypot(ag.x - mi.x, ag.y - mi.y);
      if (d > r + 0.05) continue;
      if (md.requireLOS !== false && !losOk(ctx, mi.x, mi.y, ag.x, ag.y, hooks)) continue;
      var dealt = applyDamage(ctx, ag, dmgBase, 'tripmine', mi, hooks);
      applySlow(ag, slowRatio, slowSec);
      hits.push({ target: ag, dmg: dealt, dist: d });
      if (md.aoeMultiTarget === false) break;
    }
    mi.hp = 0; mi.over = true;
    st.blasts.push({ x: mi.x, y: mi.y, r: r, kind: 'tripmine', t: 0.35, dur: 0.35, team: mi.team, alien: mi.alien });
    var idx = st.mines.indexOf(mi);
    if (idx >= 0) st.mines.splice(idx, 1);
    if (hooks && typeof hooks.onMineDetonate === 'function') hooks.onMineDetonate(mi, hits, ctx);
    return hits;
  }

  /* ---------- 主步进：成型延迟 / 存在时长 / 激活与感应 / 爆炸动画 ---------- */
  function tick(ctx, dt, hooks) {
    var st = ensureState(ctx);
    var step = Math.max(0, Math.min(0.25, num(dt, 0)));
    var agents = resolveAgents(ctx, hooks);
    var md = cfg().tripmine;
    var i;
    for (i = st.walls.length - 1; i >= 0; i--) {
      var w = st.walls[i];
      if (!w) { st.walls.splice(i, 1); continue; }
      if (w.flashT > 0) w.flashT = Math.max(0, w.flashT - step);
      w.t += step;
      if (w.state === 'pending') {
        w.pendingT -= step;
        if (w.pendingT <= 0) {
          w.pendingT = 0;
          w.state = 'active';
          var moved = ejectAgents(w, agents);
          if (hooks && typeof hooks.onForm === 'function') hooks.onForm(w, ctx, moved);
        }
        continue;
      }
      w.dur -= step;
      if (w.hp <= 0 || w.dur <= 0) {
        w.over = true;
        st.walls.splice(i, 1);
        if (hooks && typeof hooks.onWallEnd === 'function') hooks.onWallEnd(w, ctx, w.hp <= 0 ? 'destroyed' : 'expired');
      }
    }
    for (i = st.mines.length - 1; i >= 0; i--) {
      var mi = st.mines[i];
      if (!mi) { st.mines.splice(i, 1); continue; }
      if (mi.flashT > 0) mi.flashT = Math.max(0, mi.flashT - step);
      mi.t += step;
      if (mi.state === 'arming') {
        mi.armT -= step;
        if (mi.armT <= 0) {
          mi.armT = 0;
          mi.state = 'armed';
          if (hooks && typeof hooks.onArm === 'function') hooks.onArm(mi, ctx);
        }
        continue;
      }
      var trigR = num(md.triggerRadius, 1.0);
      var trig = false;
      for (var ai = 0; ai < agents.length; ai++) {
        var ag = agents[ai];
        if (!ag || ag === mi.ownerObj || ag.alive === false || ag.downed || ag.detained) continue;
        if (!(hooks && hooks.friendlyFire) && isFriendly(mi, ag)) continue;
        if ((ag._extInvulnT || 0) > 0) continue;
        if (Math.hypot(ag.x - mi.x, ag.y - mi.y) > trigR) continue;
        if (md.requireLOS !== false && !losOk(ctx, mi.x, mi.y, ag.x, ag.y, hooks)) continue;
        trig = true;
        break;
      }
      if (trig) detonateMine(ctx, st, mi, hooks);
    }
    for (i = st.blasts.length - 1; i >= 0; i--) {
      st.blasts[i].t -= step;
      if (st.blasts[i].t <= 0) st.blasts.splice(i, 1);
    }
    return st;
  }

  /* ---------- 查询：凝墙阻挡线段（子弹 / 视线 / 寻路共用） ---------- */
  function blocked(ctx, x0, y0, x1, y1) {
    var st = ensureState(ctx);
    for (var i = 0; i < st.walls.length; i++) {
      var w = st.walls[i];
      if (!w || w.state !== 'active' || w.hp <= 0) continue;
      if (segWallRange(w, x0, y0, x1, y1)) return true;
    }
    return false;
  }

  /* 子弹命中结算：返回最近被击中的凝墙/绊雷；凝墙扣血可破拆，绊雷 1–2 发拆除（不引爆） */
  function bulletHit(ctx, x0, y0, x1, y1, opts) {
    var o = opts || {};
    var st = ensureState(ctx);
    var wdmg = o.dmg != null ? Number(o.dmg) : 20;
    var best = null, i;
    for (i = 0; i < st.walls.length; i++) {
      var w = st.walls[i];
      if (!w || w.state !== 'active' || w.hp <= 0) continue;
      var rg = segWallRange(w, x0, y0, x1, y1);
      if (rg && (!best || rg[0] < best.t)) best = { t: rg[0], kind: 'wall', wall: w };
    }
    for (i = 0; i < st.mines.length; i++) {
      var mi = st.mines[i];
      if (!mi) continue;
      var t = segCircleT(x0, y0, x1, y1, mi.x, mi.y, 0.24);
      if (t >= 0 && (!best || t < best.t)) best = { t: t, kind: 'mine', mine: mi };
    }
    if (!best) return null;
    if (best.kind === 'wall') {
      var wall = best.wall;
      wall.hp = Math.max(0, wall.hp - wdmg * (wall.state === 'pending' ? 0.5 : 1));
      wall.flashT = 0.15;
      var destroyed = wall.hp <= 0;
      if (destroyed) {
        wall.over = true;
        var wi = st.walls.indexOf(wall);
        if (wi >= 0) st.walls.splice(wi, 1);
        if (o.hooks && typeof o.hooks.onWallEnd === 'function') o.hooks.onWallEnd(wall, ctx, 'destroyed');
      }
      return { hit: true, kind: 'wall', wall: wall, destroyed: destroyed, x: x0 + (x1 - x0) * best.t, y: y0 + (y1 - y0) * best.t };
    }
    var mine = best.mine;
    var mDmg = Math.max(10, Math.round(wdmg * 0.5));
    mine.hp = Math.max(0, mine.hp - mDmg);
    mine.flashT = 0.15;
    var mDead = mine.hp <= 0;
    if (mDead) {
      mine.over = true;
      var mi2 = st.mines.indexOf(mine);
      if (mi2 >= 0) st.mines.splice(mi2, 1);
      if (o.hooks && typeof o.hooks.onMineDestroyed === 'function') o.hooks.onMineDestroyed(mine, 'bullet', ctx);
    }
    return { hit: true, kind: 'mine', mine: mine, destroyed: mDead, x: x0 + (x1 - x0) * best.t, y: y0 + (y1 - y0) * best.t };
  }

  /* 手雷爆炸对凝墙（×2 伤害）与绊雷（直接摧毁）的联动结算；blast 即 SKThrowables onExplode 的 payload */
  function grenadeBlast(ctx, blast, hooks) {
    var out = { wallsHit: 0, wallsDestroyed: 0, minesDestroyed: 0 };
    if (!blast) return out;
    var st = ensureState(ctx);
    var c = cfg();
    var bx = Number(blast.x) || 0, by = Number(blast.y) || 0;
    var R = num(blast.radius, c.grenade.radius || 2.5);
    var innerR = num(blast.innerR, c.grenade.innerR || 1.0);
    var innerDmg = num(blast.innerDmg, c.grenade.innerDmg || 68);
    var outerDmg = num(blast.outerDmg, c.grenade.outerDmg || 34);
    var wallMul = num(c.grenade.wallDmgMul, 2.0);
    var i;
    for (i = st.walls.length - 1; i >= 0; i--) {
      var w = st.walls[i];
      if (!w) continue;
      var d = distToWall(w, bx, by);
      if (d > R) continue;
      var base = (d <= innerR) ? innerDmg : Math.round(innerDmg - (innerDmg - outerDmg) * Math.min(1, (d - innerR) / Math.max(0.1, R - innerR)));
      var dmg = Math.round(base * wallMul);
      w.hp = Math.max(0, w.hp - dmg);
      w.flashT = 0.25;
      out.wallsHit++;
      if (w.hp <= 0) {
        w.over = true;
        st.walls.splice(i, 1);
        out.wallsDestroyed++;
        if (hooks && typeof hooks.onWallEnd === 'function') hooks.onWallEnd(w, ctx, 'grenade');
      }
    }
    for (i = st.mines.length - 1; i >= 0; i--) {
      var mi = st.mines[i];
      if (!mi) continue;
      if (Math.hypot(mi.x - bx, mi.y - by) <= R) {
        mi.hp = 0; mi.over = true;
        st.mines.splice(i, 1);
        out.minesDestroyed++;
        if (hooks && typeof hooks.onMineDestroyed === 'function') hooks.onMineDestroyed(mi, 'grenade', ctx);
      }
    }
    return out;
  }

  /* ---------- 渲染（工业风占位体；待美术资源到位后可替换为 sprite） ---------- */
  function draw(ctx, stateOrG, viewOpts) {
    if (!ctx) return;
    var vo = viewOpts || {};
    var st = stateOrG;
    if (st && !Array.isArray(st.walls) && st._gadgetState) st = st._gadgetState;
    if (!st) return;
    var hasScreen = typeof vo.SX === 'function' && typeof vo.SY === 'function';
    var SX = hasScreen ? vo.SX : function (wx) { return wx; };
    var SY = hasScreen ? vo.SY : function (wy) { return wy; };
    var S = num(vo.s, num(vo.scale, 1));
    var T = num(vo.T, 0);
    var me = vo.me || (stateOrG && stateOrG.me) || null;
    var i;
    /* 1. 凝墙 */
    for (i = 0; i < (st.walls || []).length; i++) {
      var w = st.walls[i];
      if (!w) continue;
      var cx = SX(w.x), cy = SY(w.y);
      var hl = (w.width || 1.0) * 0.5 * S, ht = (w.thickness || 0.25) * 0.5 * S;
      var ally = me ? isFriendly(w, me) : true;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(w.dy, w.dx));
      if (w.state === 'pending') {
        /* 投影轮廓 + 倒计时读条 */
        var k = 1 - Math.max(0, Math.min(1, w.pendingT / Math.max(0.01, w.delay || 1.5)));
        ctx.globalAlpha = 0.28 + 0.18 * Math.sin(T * 10);
        ctx.fillStyle = ally ? SKPal.n250 : SKPal.sand;
        ctx.fillRect(-hl, -ht, hl * 2, ht * 2);
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = SKPal.sand;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-hl, -ht, hl * 2, ht * 2);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(13,18,24,0.8)';
        ctx.fillRect(-hl, -ht - 7, hl * 2, 4);
        ctx.fillStyle = SKPal.sandBright;
        ctx.fillRect(-hl, -ht - 7, hl * 2 * k, 4);
      } else {
        var hurt = w.flashT > 0 ? 1 : 0;
        ctx.fillStyle = hurt ? 'rgba(243,223,184,0.92)' : (ally ? 'rgba(130,170,198,0.78)' : 'rgba(190,140,110,0.78)');
        ctx.fillRect(-hl, -ht, hl * 2, ht * 2);
        ctx.strokeStyle = 'rgba(13,18,24,0.85)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-hl, -ht, hl * 2, ht * 2);
        /* 晶体纹路 */
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-hl * 0.55, -ht); ctx.lineTo(-hl * 0.3, ht);
        ctx.moveTo(0, -ht); ctx.lineTo(hl * 0.18, ht);
        ctx.moveTo(hl * 0.55, -ht); ctx.lineTo(hl * 0.35, ht);
        ctx.stroke();
        /* 剩余时长不足 2s 闪烁 */
        if (w.dur < 2 && Math.sin(T * 16) > 0) {
          ctx.fillStyle = 'rgba(217,83,74,0.35)';
          ctx.fillRect(-hl, -ht, hl * 2, ht * 2);
        }
        /* 耐久条 */
        var hf = Math.max(0, Math.min(1, w.hp / Math.max(1, w.hpMax || 250)));
        ctx.fillStyle = 'rgba(13,18,24,0.8)';
        ctx.fillRect(-hl, -ht - 7, hl * 2, 4);
        ctx.fillStyle = hf > 0.5 ? SKPal.sand : (hf > 0.25 ? SKPal.sandDim : SKPal.red);
        ctx.fillRect(-hl, -ht - 7, hl * 2 * hf, 4);
      }
      ctx.restore();
    }
    /* 2. 绊雷 */
    for (i = 0; i < (st.mines || []).length; i++) {
      var mi = st.mines[i];
      if (!mi) continue;
      var mx = SX(mi.x), my = SY(mi.y);
      var armed = mi.state === 'armed';
      ctx.save();
      if (armed) {
        var pulse = 0.5 + 0.5 * Math.sin(T * 6);
        ctx.globalAlpha = 0.10 + 0.06 * pulse;
        ctx.fillStyle = SKPal.red;
        ctx.beginPath();
        ctx.arc(mx, my, 1.0 * S, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.55 + 0.45 * pulse;
        ctx.fillStyle = SKPal.red;
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(2.5, 0.07 * S), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 18);
        ctx.fillStyle = SKPal.sandBright;
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(2.5, 0.08 * S), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = SKPal.n750;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(4, 0.13 * S), 0, Math.PI * 2);
      ctx.stroke();
      if (mi.flashT > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(5, 0.18 * S), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    /* 3. 爆炸圈 */
    for (i = 0; i < (st.blasts || []).length; i++) {
      var bl = st.blasts[i];
      if (!bl) continue;
      var kk = Math.max(0, Math.min(1, 1 - bl.t / Math.max(0.01, bl.dur || 0.35)));
      var bx = SX(bl.x), by = SY(bl.y), br = (bl.r || 1.0) * S;
      ctx.save();
      ctx.globalAlpha = 1 - kk;
      ctx.strokeStyle = SKPal.red;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, br * (0.5 + 0.5 * kk), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(217,83,74,0.16)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function stats(ctx) {
    var st = ensureState(ctx);
    var activeWalls = 0, pendingWalls = 0;
    for (var i = 0; i < st.walls.length; i++) {
      if (st.walls[i].state === 'active') activeWalls++; else pendingWalls++;
    }
    return { walls: st.walls.length, activeWalls: activeWalls, pendingWalls: pendingWalls, mines: st.mines.length };
  }

  global.SKGadgets = Object.freeze({
    createState: createState,
    ensureState: ensureState,
    deploy: deploy,
    tick: tick,
    draw: draw,
    blocked: blocked,
    bulletHit: bulletHit,
    grenadeBlast: grenadeBlast,
    losOk: losOk,
    tickAgentEffects: tickAgentEffects,
    applySlow: applySlow,
    getSlowFactor: getSlowFactor,
    stats: stats,
    distToWall: distToWall,
  });
})(typeof window !== 'undefined' ? window : globalThis);

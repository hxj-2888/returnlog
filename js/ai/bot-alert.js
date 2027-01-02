/* =============================================================
 * SKBotAlert · 竞技模式受袭线索与还击辅助（母底）
 * -------------------------------------------------------------
 * 职责：记录敌方枪声 / 枪口焰 / 中弹事件；为 AI 生成"带误差的方向线索"
 *       （不新增视野、不给精确坐标），并提供反应延迟、追兵分工、盲射压制、
 *       转向扫掠与推进等通用还击动作；精确开火仍由各模式走 SKBotBase.engage。
 * 真源：SKSanity.ALERT（基础值）+ SKSanity.AI_DIFFICULTY[*].alert*（难度档）
 * 依赖：SKBotBase（可选）、SKWeaponEcon（盲射耗弹）、ctx.spawnBullet（盲射弹道）
 * 对外：window.SKBotAlert = { noteShot, noteHit, tick, respondGuard, clear, sweepAng }
 * ============================================================= */
(function (global) {
  'use strict';

  var RING_MAX = 32;

  function alertCfg() {
    var S = global.SKSanity || {};
    return S.ALERT || {
      clueTtlSec: 5.0, flashRange: 12.0, hearRange: 18.0, hitShareRange: 9.0, hitShareAura: 4.5,
      errFlash: 0.16, errHear: 0.36, errHit: 0.24, refineMul: 0.86,
      assaultCount: 2, leashR: 7.0, advanceStep: 2.2, sweepPeriodSec: 1.3,
      blindMaxAgeSec: 0.75, blindBurst: 2, blindSpreadRad: 0.17, blindCDSec: 1.6, blindLosProbe: 5.0
    };
  }

  function diffOf(G, a, diff) {
    if (diff) return diff;
    if (global.SKBotBase && typeof global.SKBotBase.getDiffProfile === 'function') {
      return global.SKBotBase.getDiffProfile(G, a) || {};
    }
    return {};
  }

  function nowOf(G) {
    if (G && typeof G.playT === 'number') return G.playT;
    if (typeof performance !== 'undefined' && performance.now) return performance.now() / 1000;
    return Date.now() / 1000;
  }

  function normAng(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function angDiff(x, y) { return Math.abs(normAng(x - y)); }
  function sameSide(a, b) { return !!a.alien === !!b.alien; }

  function pushEvent(G, key, ev) {
    if (!G[key]) G[key] = [];
    G._alertSeq = (G._alertSeq || 0) + 1;
    ev.q = G._alertSeq;
    G[key].push(ev);
    while (G[key].length > RING_MAX) G[key].shift();
  }

  /* 枪声 / 枪口焰事件：spawnBullet 单点写入（玩家与 AI 同源） */
  function noteShot(G, shooter, ang, x, y, isRifle) {
    if (!G || !shooter || shooter.i == null) return;
    pushEvent(G, '_alertShots', {
      i: shooter.i,
      x: (x != null ? x : shooter.x),
      y: (y != null ? y : shooter.y),
      ang: ang || 0,
      t: nowOf(G),
      rifle: !!isRifle
    });
  }

  /* 中弹事件：ang = 来向（攻击者 → 受害者，子弹飞行角 / 爆炸中心 → 受害者） */
  function noteHit(G, victim, attacker, cause, ang) {
    if (!G || !victim || !attacker || victim === attacker) return;
    pushEvent(G, '_alertHits', {
      v: victim.i,
      by: attacker.i,
      cause: cause || 'bullet',
      ang: (Number.isFinite(ang) ? ang : 0),
      t: nowOf(G)
    });
  }

  /* 单个线索融合：同向 0.45s 内取圆均值并收敛误差；异向时强者覆盖、弱者仅续时 */
  function consider(a, now, ang, err, src, fresh, C) {
    if (!Number.isFinite(ang)) return;
    err = Math.max(0.06, err);
    var prev = (a._alertClue && (now - a._alertClue.t) <= 0.45) ? a._alertClue : null;
    if (prev && angDiff(prev.ang, ang) < 0.7) {
      var w1 = 1 / (prev.err * prev.err + 1e-4);
      var w2 = 1 / (err * err + 1e-4);
      var vx = Math.cos(prev.ang) * w1 + Math.cos(ang) * w2;
      var vy = Math.sin(prev.ang) * w1 + Math.sin(ang) * w2;
      a._alertClue = {
        ang: Math.atan2(vy, vx),
        err: Math.max(0.06, Math.min(prev.err, err) * (C.refineMul != null ? C.refineMul : 0.86)),
        src: src,
        t: now,
        freshT: fresh ? now : (prev.freshT != null ? prev.freshT : now),
        n: (prev.n || 1) + 1
      };
    } else if (!prev || err <= prev.err + 0.06 || (now - prev.t) > 0.6) {
      a._alertClue = { ang: ang, err: err, src: src, t: now, freshT: now, n: 1 };
    } else {
      prev.t = now;
      if (fresh) prev.freshT = now;
    }
  }

  /* 每帧线索处理 + 计时：返回 {active, reacting, ang, err, age, fresh, src} 或 null */
  function tick(ctx, a, dt, diff) {
    if (!ctx || !a || !a.alive || a.downed || a.detained) return null;
    var G = ctx.G;
    if (!G) return null;
    var C = alertCfg();
    diff = diffOf(G, a, diff);
    var errMul = diff.alertErrMul != null ? diff.alertErrMul : 1;
    var now = nowOf(G);
    var d = dt > 0 ? dt : 0.016;
    if (a._alertSeenSeq == null) a._alertSeenSeq = G._alertSeq || 0;
    var seqSeen = a._alertSeenSeq || 0;
    var maxSeq = seqSeen;
    var agents = G.agents || [];

    /* 1) 枪声 / 枪口焰：只对敌对枪声起反应；同舱 / 手电可及 / 隔墙听声分级给误差 */
    var shots = G._alertShots || [];
    for (var i = 0; i < shots.length; i++) {
      var e = shots[i];
      if (e.q <= seqSeen) continue;
      if (e.q > maxSeq) maxSeq = e.q;
      if (e.i === a.i) continue;
      var s = agents[e.i];
      if (!s || !s.alive || s.downed || s.i === a.i) continue;
      if (sameSide(a, s)) continue;
      var dx = s.x - a.x, dy = s.y - a.y;
      var dist = Math.hypot(dx, dy);
      if (dist > (C.hearRange != null ? C.hearRange : 18.0)) continue;
      var ang = Math.atan2(dy, dx);
      var los = ctx.losNow ? !!ctx.losNow(a.x, a.y, s.x, s.y) : true;
      if (dist <= (C.flashRange != null ? C.flashRange : 12.0) && los) {
        consider(a, now, ang, (C.errFlash != null ? C.errFlash : 0.16) * errMul, 'flash', true, C);
      } else {
        var sameRoom = ctx.roomIdAt ? (ctx.roomIdAt(a.x, a.y) === ctx.roomIdAt(s.x, s.y)) : true;
        var nearEcho = dist <= (C.hearRange != null ? C.hearRange : 18.0) * 0.55;
        if (sameRoom || los || nearEcho) {
          consider(a, now, ang, (C.errHear != null ? C.errHear : 0.36) * errMul, 'sound', true, C);
        }
      }
    }

    /* 2) 中弹：同阵营受害者（自己 / 博士 / 队友）中弹时按距离/光环共享方位线索 */
    var hits = G._alertHits || [];
    for (var j = 0; j < hits.length; j++) {
      var h = hits[j];
      if (h.q <= seqSeen) continue;
      if (h.q > maxSeq) maxSeq = h.q;
      if (h.by === a.i) continue;
      var atk = agents[h.by], vic = agents[h.v];
      if (!atk || !vic) continue;
      if (sameSide(a, atk)) continue;
      if (!sameSide(a, vic)) continue;
      var dv = Math.hypot(vic.x - a.x, vic.y - a.y);
      var isVip = !!vic._isVip;
      var inAura = isVip && vic.alive && !vic.downed && dv <= (C.hitShareAura != null ? C.hitShareAura : 4.5);
      if (vic !== a && dv > (C.hitShareRange != null ? C.hitShareRange : 9.0) && !inAura) continue;
      var bearing;
      if (vic === a) bearing = normAng(h.ang + Math.PI);
      else bearing = Math.atan2(atk.y - a.y, atk.x - a.x);
      var errHit = (C.errHit != null ? C.errHit : 0.24) * (h.cause === 'grenade' ? 1.35 : 1);
      consider(a, now, bearing, errHit * errMul, 'hit', true, C);
    }
    a._alertSeenSeq = maxSeq;

    /* 3) 线索保鲜与反应延迟 */
    var clue = a._alertClue;
    if (clue && (now - clue.t) > (C.clueTtlSec != null ? C.clueTtlSec : 5.0)) {
      a._alertClue = null;
      a._alertActive = false;
      a._alertReactT = 0;
      a._blindLeft = 0;
      clue = null;
    }
    if (!clue) {
      a._alertActive = false;
      return null;
    }
    if (!a._alertActive) {
      a._alertActive = true;
      var rMin = Math.max(0, Number(diff.alertReactMin != null ? diff.alertReactMin : 0.35));
      var rMax = Math.max(rMin, Number(diff.alertReactMax != null ? diff.alertReactMax : 0.6));
      a._alertReactT = (rMax > rMin) ? (rMin + Math.random() * (rMax - rMin)) : rMin;
      a._alertStartT = now;
      a._blindLeft = 0;
    }
    if ((a._alertReactT || 0) > 0) a._alertReactT = Math.max(0, a._alertReactT - d);
    var age = now - clue.t;
    return {
      active: true,
      reacting: (a._alertReactT || 0) > 1e-6,
      ang: clue.ang,
      err: clue.err,
      age: age,
      t: clue.t,
      src: clue.src,
      fresh: (now - (clue.freshT != null ? clue.freshT : clue.t)) <= (C.blindMaxAgeSec != null ? C.blindMaxAgeSec : 0.75)
    };
  }

  function clear(a) {
    if (!a) return;
    a._alertClue = null;
    a._alertActive = false;
    a._alertReactT = 0;
    a._blindLeft = 0;
    a._blindCD = 0;
  }

  /* 扫掠角：在线索方位 ±err 之间正弦摆动 */
  function sweepAng(info, tSec, C) {
    C = C || alertCfg();
    var period = C.sweepPeriodSec != null ? C.sweepPeriodSec : 1.3;
    return info.ang + info.err * Math.sin((tSec || 0) * (Math.PI * 2 / Math.max(0.2, period)));
  }

  /* 追兵分工（队伍级缓存）：每次警戒波次固定取离博士最近的 K 名存活护卫为追兵，
     其余留在光环内守位；同一波次内不随移动重排，避免"谁离博士近谁出去"的循环抖动。 */
  function pickAssaultSet(G, guards, vip, k, now) {
    var st = G && G.modeState;
    if (st) {
      var cur = st._escAssaultSet;
      if (cur && cur.k === k) {
        var aliveOk = false;
        if (cur.ids) {
          for (var q = 0; q < guards.length; q++) if (guards[q] && cur.ids[guards[q].i]) { aliveOk = true; break; }
        }
        if (aliveOk) return cur.ids;
      }
    }
    var list = (guards || []).filter(function (g) { return g && g.alive; });
    list.sort(function (a, b) {
      var da = vip ? Math.hypot(a.x - vip.x, a.y - vip.y) : a.i;
      var db = vip ? Math.hypot(b.x - vip.x, b.y - vip.y) : b.i;
      return (da - db) || (a.i - b.i);
    });
    var ids = {};
    for (var i = 0; i < list.length && i < k; i++) ids[list[i].i] = 1;
    if (st) st._escAssaultSet = { k: k, ids: ids, t: now, seenT: now };
    return ids;
  }
  function isAssaulter(G, a, guards, vip, diff, C, now) {
    var k = Math.max(1, Math.round(diff.alertAssault != null ? diff.alertAssault : (C.assaultCount != null ? C.assaultCount : 2)));
    if (!guards || guards.length <= k) return true;
    var ids = pickAssaultSet(G, guards, vip, k, now);
    return !!(ids && ids[a.i]);
  }

  /* 盲射压制：沿线索方位打单发（大散布、耗弹走 SKWeaponEcon 同源消费、弹道走 spawnBullet） */
  function blindBurst(ctx, a, ang, diff) {
    var G = ctx && ctx.G, econ = global.SKWeaponEcon;
    if (!G || !a || !econ || typeof econ.consumeShot !== 'function' || typeof ctx.spawnBullet !== 'function') return false;
    if ((a._aiFireCD || 0) > 0) return false;
    var C = alertCfg();
    var res = econ.consumeShot(G, a);
    if (!res || !res.ok) return false;
    var mul = (diff && diff.alertBlindSpreadMul != null) ? diff.alertBlindSpreadMul : 1;
    var spread = (C.blindSpreadRad != null ? C.blindSpreadRad : 0.17) * mul;
    var shotAng = ang + (Math.random() * 2 - 1) * spread;
    ctx.spawnBullet(a, shotAng, false, {
      isRifle: !!res.isRifle,
      dmg: res.dmg,
      weaponSlot: res.slot || 1,
      weaponId: res.weaponId || 'rifle',
      noHead: true,
      bulletSpeed: res.bulletSpeed,
      halfDmgDist: res.halfDmgDist,
      maxDist: res.maxDist,
      minDmgRatio: res.minDmgRatio,
      falloffBands: res.falloffBands
    });
    a._aiFireCD = res.interval || (res.isRifle ? 0.125 : 0.34);
    G._aiBlindShots = (G._aiBlindShots || 0) + 1;
    a._blindShots = (a._blindShots || 0) + 1;
    a._lastBlindShotT = nowOf(G);
    return true;
  }

  function moveToward(ctx, a, tx, ty, dt) {
    var B = global.SKBotBase;
    /* 目标点若落在掩体/墙上，先吸附到最近可站点，避免 A* 失败后卡死原地 */
    if (ctx.free && !ctx.free(tx, ty) && ctx.nearestFree) {
      var nf = ctx.nearestFree(tx, ty);
      if (nf) { tx = nf[0]; ty = nf[1]; }
    }
    if (B) {
      if (B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
      if (B.pathTo) B.pathTo(ctx, a, tx, ty, 0.35);
      if (B.unstuckFromCover) B.unstuckFromCover(ctx, a, dt, tx, ty);
    } else if (ctx.findPath) {
      a.path = ctx.findPath(a.x, a.y, tx, ty) || [[tx, ty]];
    }
    if (ctx.stepMove) {
      var spd = ctx.moveSpeed ? ctx.moveSpeed(a) : 4.0;
      ctx.stepMove(a, dt, spd);
    }
  }

  /* 护卫受袭还击分支（escort 等"护卫/保镖"型单位复用）：
     opts = { vip, gp, diff, guards, bestEnemy, bestDist, bestDistCap, slotPt, cfg, burst(fn) }
     返回 true 表示本帧由还击逻辑接管（调用方跳过阵型/防区）。 */
  function respondGuard(ctx, a, dt, info, opts) {
    if (!ctx || !a || !info || !info.active) return false;
    opts = opts || {};
    var G = ctx.G, B = global.SKBotBase, C = alertCfg();
    var diff = diffOf(G, a, opts.diff);
    var vip = opts.vip || null;
    var bestEnemy = opts.bestEnemy || null;
    var bestDist = opts.bestDist != null ? opts.bestDist : 1e9;
    var bestDistCap = opts.bestDistCap != null ? opts.bestDistCap : 1e9;
    var shotBlocked = !!(bestEnemy && B && B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, bestEnemy.x, bestEnemy.y, null, ctx.M));

    /* 0) 反应延迟：原地戒备；若目标已在真视野内则照常还击 */
    if (info.reacting) {
      if (bestEnemy && bestDist <= bestDistCap && !shotBlocked && typeof opts.burst === 'function') {
        opts.burst(bestEnemy, bestDist, bestDistCap);
        if (B && B.combatFootwork && vip && vip.alive && !vip.downed) {
          B.combatFootwork(ctx, a, bestEnemy, bestDist, dt, {
            anchor: { x: vip.x, y: vip.y, maxR: (C.leashR != null ? C.leashR : 7.0) },
            prefMin: 3.5, prefMax: 8.0
          });
        }
      }
      return true;
    }

    /* 1) 真视野内目标优先：交给模式既有 aiBurstFire / engage（仍走 observerVisionAt + 反应 + 掩体） */
    if (bestEnemy && bestDist <= bestDistCap) {
      if (B && B.updateFacing) B.updateFacing(a, bestEnemy.x, bestEnemy.y);
      if (!shotBlocked) {
        if (typeof opts.burst === 'function') opts.burst(bestEnemy, bestDist, bestDistCap);
        /* 2026-12-31：警戒接敌同样边移动边射击（围绕博士 leash 内稳定横移），不原地站桩 */
        if (B && B.combatFootwork && vip && vip.alive && !vip.downed) {
          B.combatFootwork(ctx, a, bestEnemy, bestDist, dt, {
            anchor: { x: vip.x, y: vip.y, maxR: (C.leashR != null ? C.leashR : 7.0) },
            prefMin: 3.5, prefMax: 8.0
          });
        }
        return true;
      }
    }

    /* 2) 追兵分工 + 盲射压制（仅追兵、线索新鲜、射线前方未被墙挡） */
    var nowT = nowOf(G);
    var guards = opts.guards || [a];
    var tacUlt = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
    if ((a._blindCD || 0) > 0) a._blindCD = Math.max(0, a._blindCD - dt);
    var assault = tacUlt
      ? (function () {
          var kU = Math.min(3, Math.max(2, guards.length - 2));
          if (guards.length <= kU) return true;
          var idsU = pickAssaultSet(G, guards, vip, kU, nowT);
          return !!(idsU && idsU[a.i]);
        })()
      : isAssaulter(G, a, guards, vip, diff, C, nowT);
    if (assault && info.fresh) {
      if ((a._blindLeft || 0) <= 0 && (a._blindCD || 0) <= 0) {
        var probe = C.blindLosProbe != null ? C.blindLosProbe : 5.0;
        var px = a.x + Math.cos(info.ang) * probe, py = a.y + Math.sin(info.ang) * probe;
        var rayOk = !ctx.losNow || !!ctx.losNow(a.x, a.y, px, py);
        if (rayOk) {
          a._blindLeft = Math.max(1, Math.round(diff.alertBlind != null ? diff.alertBlind : (C.blindBurst || 2)));
          a._blindCD = C.blindCDSec != null ? C.blindCDSec : 1.6;
        }
      }
      if ((a._blindLeft || 0) > 0 && blindBurst(ctx, a, info.ang, diff)) a._blindLeft--;
    }

    /* 3) 朝向与位移：追兵沿线索射线推进（leash 在博士周围）；留守护卫贴回光环内 */
    var now = nowT;
    var aimAng = sweepAng(info, now, C);
    var advStep = C.advanceStep != null ? C.advanceStep : 2.2;
    var leashR = tacUlt ? 10.5 : (C.leashR != null ? C.leashR : 7.0);
    if (assault && vip && vip.alive && !vip.downed) {
      var dVipNow = Math.hypot(a.x - vip.x, a.y - vip.y);
      var tx = a.x + Math.cos(info.ang) * advStep;
      var ty = a.y + Math.sin(info.ang) * advStep;
      if (dVipNow > leashR + 0.15) {
        var backA = Math.atan2(vip.y - a.y, vip.x - a.x);
        var backD = Math.min(2.4, dVipNow - leashR + 0.6);
        tx = a.x + Math.cos(backA) * backD;
        ty = a.y + Math.sin(backA) * backD;
      } else {
        var dT = Math.hypot(tx - vip.x, ty - vip.y);
        if (dT > leashR) {
          tx = vip.x + (tx - vip.x) / dT * leashR;
          ty = vip.y + (ty - vip.y) / dT * leashR;
        }
      }
      if (Math.hypot(tx - a.x, ty - a.y) > 0.35) moveToward(ctx, a, tx, ty, dt);
      else { a.path = null; a.moving = false; }
    } else if (vip && vip.alive && !vip.downed) {
      var auraR = (opts.cfg && opts.cfg.vipAuraRadius != null) ? opts.cfg.vipAuraRadius : 4.5;
      var dV = Math.hypot(a.x - vip.x, a.y - vip.y);
      var holdPt = opts.slotPt || [vip.x, vip.y];
      if (tacUlt) {
        /* 终极留守护卫前置到博士与威胁方位之间（2.4m 光环内卡线接敌），既保推进速度又抢先手视野 */
        var lat = ((a.i % 2 === 0) ? 1 : -1) * 0.9;
        var sx = vip.x + Math.cos(info.ang) * 2.4 - Math.sin(info.ang) * lat;
        var sy = vip.y + Math.sin(info.ang) * 2.4 + Math.cos(info.ang) * lat;
        if (ctx.free && ctx.free(sx, sy)) holdPt = [sx, sy];
        if (Math.hypot(holdPt[0] - a.x, holdPt[1] - a.y) > 0.8) moveToward(ctx, a, holdPt[0], holdPt[1], dt);
        else { a.path = null; a.moving = false; }
      } else if (dV > auraR * 0.95) moveToward(ctx, a, holdPt[0], holdPt[1], dt);
      else { a.path = null; a.moving = false; }
    } else {
      a.path = null; a.moving = false;
    }
    if (B && B.updateFacing) B.updateFacing(a, a.x + Math.cos(aimAng) * 3, a.y + Math.sin(aimAng) * 3);
    return true;
  }

  global.SKBotAlert = {
    noteShot: noteShot,
    noteHit: noteHit,
    tick: tick,
    respondGuard: respondGuard,
    sweepAng: sweepAng,
    clear: clear
  };
})(typeof window !== 'undefined' ? window : globalThis);

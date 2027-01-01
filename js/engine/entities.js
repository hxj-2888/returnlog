/* =============================================================
 * SKEntities · PvE 通用实体底座（Boss / 无人机 / 守卫）
 * -------------------------------------------------------------
 * 职责：   提供与具体模式解耦的 PvE 实体生命周期管理：
 *          实体生成、护盾与扣血结算、索敌/寻路/避障/冷却攻击 AI、
 *          死亡清理及工业风 Canvas 2D 绘制。
 * 依赖：   可选 window.SKStatus / window.SKGeo / window.SKCoverBlocksRay
 *          （无外部依赖时自动退化为本地纯几何与基础数值结算）。
 * 对外：   window.SKEntities = { spawn, damage, tick, draw }
 * ============================================================= */
(function (global) {
  'use strict';

  var _seqId = 0;

  function num(v, fallback) {
    return (typeof v === 'number' && isFinite(v)) ? v : fallback;
  }

  /* 创建标准 PvE 实体 */
  function spawn(cfg) {
    var c = cfg || {};
    var maxHp = Math.max(1, num(c.maxHp, num(c.hp, 100)));
    var hp = Math.max(0, Math.min(maxHp, num(c.hp, maxHp)));
    var x = num(c.x, 0);
    var y = num(c.y, 0);
    var meta = (c.meta && typeof c.meta === 'object') ? Object.assign({}, c.meta) : {};

    return {
      id: c.id != null ? c.id : ('ent_' + (++_seqId)),
      kind: c.kind || 'guard',
      name: c.name || (c.kind === 'boss' ? '首领' : (c.kind === 'drone' ? '无人机' : '守卫')),
      x: x,
      y: y,
      vx: num(c.vx, 0),
      vy: num(c.vy, 0),
      r: Math.max(0.15, num(c.r, num(c.radius, 0.45))),
      hp: hp,
      maxHp: maxHp,
      speed: Math.max(0, num(c.speed, 2.2)),
      dmg: Math.max(0, num(c.dmg, 15)),
      attackRange: Math.max(0.3, num(c.attackRange, 6.0)),
      attackCd: Math.max(0.05, num(c.attackCd, 1.2)),
      aggroRange: Math.max(0.5, num(c.aggroRange, 10.0)),
      team: c.team != null ? c.team : 'pve',
      aiState: c.aiState || 'idle',
      alive: c.alive !== undefined ? !!c.alive : (hp > 0),
      meta: meta,
      /* 内部运行态字段（与冻结结构并存，不破坏契约字段） */
      ang: num(c.ang, 0),
      homeX: num(c.homeX, x),
      homeY: num(c.homeY, y),
      _atkT: num(c.initCd, 0),
      _hitFlash: 0,
      _hpTrail: hp,
      _hpHitT: 0,
      _deadT: 0,
      _corpseTtl: num(c.corpseTtl, num(meta.corpseTtl, 2.5)),
      _path: null,
      _pathT: 0,
      _targetId: null,
      _skEntity: true
    };
  }

  /* 结算伤害：如存在 SKStatus 则先经 SKStatus.absorbDamage 消耗护盾 */
  function damage(ent, dmg, src, hooks) {
    if (!ent || !ent.alive) {
      return { dealt: 0, hp: ent ? ent.hp : 0, dead: false, absorbed: 0 };
    }
    var raw = Math.max(0, num(dmg, 0));
    if (raw <= 0) {
      return { dealt: 0, hp: ent.hp, dead: false, absorbed: 0 };
    }

    var remain = raw;
    if (global.SKStatus && typeof global.SKStatus.absorbDamage === 'function') {
      remain = Math.max(0, num(global.SKStatus.absorbDamage(ent, raw), raw));
    } else if (ent._extShield > 0) {
      var shUsed = Math.min(ent._extShield, remain);
      ent._extShield -= shUsed;
      remain -= shUsed;
    }
    var absorbed = Math.max(0, raw - remain);

    var prevHp = Math.max(0, num(ent.hp, 0));
    var dealt = Math.min(prevHp, remain);
    ent.hp = Math.max(0, prevHp - remain);
    if (dealt > 0 || absorbed > 0) {
      ent._hitFlash = 0.16;
      ent._hpHitT = 0.48;
    }

    if (hooks && typeof hooks.onHit === 'function') {
      hooks.onHit(ent, dealt, src, { raw: raw, remain: remain, absorbed: absorbed });
    }

    if (ent.hp <= 0) {
      ent.hp = 0;
      ent.alive = false;
      ent.vx = 0;
      ent.vy = 0;
      ent.aiState = 'dead';
      ent._deadT = 0;
      if (hooks && typeof hooks.onDeath === 'function') {
        hooks.onDeath(ent, src, { dealt: dealt, absorbed: absorbed });
      }
    }

    return { dealt: dealt, hp: ent.hp, dead: !ent.alive, absorbed: absorbed };
  }

  /* 阵营敌对判定 */
  function isHostile(ent, target, hooks) {
    if (!ent || !target || ent === target) return false;
    if (hooks && typeof hooks.isTargetValid === 'function') {
      return !!hooks.isTargetValid(ent, target);
    }
    if (ent.team != null && target.team != null) {
      return ent.team !== target.team;
    }
    if (target.alien != null) {
      if (ent.team === 'human') return !!target.alien;
      if (ent.team === 'alien') return !target.alien;
      return true;
    }
    return true;
  }

  function isTargetAlive(t) {
    if (!t) return false;
    if (t.alive === false || t.downed || t.detained || t.ghost) return false;
    if (typeof t.hp === 'number' && t.hp <= 0) return false;
    if (typeof t._extHp === 'number' && t._extHp <= 0) return false;
    return true;
  }

  /* 视线校验：墙体（SKGeo.losWalls/los）+ 实心掩体（SKCoverBlocksRay）+ 可选烟雾遮蔽 */
  function hasLos(x1, y1, x2, y2, hooks) {
    if (hooks && typeof hooks.los === 'function') {
      if (!hooks.los(x1, y1, x2, y2)) return false;
    } else if (global.SKGeo) {
      if (typeof global.SKGeo.losWalls === 'function') {
        if (!global.SKGeo.losWalls(x1, y1, x2, y2)) return false;
      } else if (typeof global.SKGeo.los === 'function') {
        if (!global.SKGeo.los(x1, y1, x2, y2)) return false;
      }
    }
    var cbr = (hooks && hooks.coverBlocksRay) || global.SKCoverBlocksRay;
    if (typeof cbr === 'function' && cbr(x1, y1, x2, y2)) return false;
    if (hooks && hooks.throwCtx && global.SKThrowables && typeof global.SKThrowables.blocksSight === 'function') {
      if (global.SKThrowables.blocksSight(hooks.throwCtx, x1, y1, x2, y2)) return false;
    }
    return true;
  }

  /* 索敌最近存活合法目标 */
  function findNearestTarget(ent, targets, hooks) {
    if (!Array.isArray(targets) || !targets.length) return null;
    var maxR = ent.aggroRange;
    var requireLos = !(hooks && hooks.requireLos === false) && !(ent.meta && ent.meta.ignoreLos);
    var bestVis = null, bestVisD = maxR;
    var bestAny = null, bestAnyD = maxR;

    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (!isTargetAlive(t) || !isHostile(ent, t, hooks)) continue;
      var d = Math.hypot(t.x - ent.x, t.y - ent.y);
      if (d > maxR) continue;
      var vis = !requireLos || hasLos(ent.x, ent.y, t.x, t.y, hooks);
      if (vis && d < bestVisD) {
        bestVisD = d;
        bestVis = { target: t, dist: d, visible: true };
      } else if (!vis && d < bestAnyD) {
        bestAnyD = d;
        bestAny = { target: t, dist: d, visible: false };
      }
    }
    if (bestVis) return bestVis;
    /* 若被掩体/墙阻挡但处于听觉/近距感知半径内，允许寻路绕障追击 */
    if (bestAny && (!requireLos || bestAny.dist <= Math.min(maxR, (ent.meta && ent.meta.senseRange) || maxR * 0.65))) {
      return bestAny;
    }
    return null;
  }

  /* 结合 SKGeo / SKCoverBlocksRay 的寻路与避障移动 */
  function stepToward(ent, tx, ty, speed, dt) {
    if (speed <= 0 || dt <= 0) {
      ent.vx = 0;
      ent.vy = 0;
      return;
    }
    var geo = global.SKGeo;
    var gx = tx, gy = ty;

    if (geo && typeof geo.astar === 'function') {
      var directOk = typeof geo.pathClear === 'function'
        ? geo.pathClear(ent.x, ent.y, tx, ty)
        : !((typeof global.SKCoverBlocksRay === 'function') && global.SKCoverBlocksRay(ent.x, ent.y, tx, ty));
      if (directOk) {
        ent._path = null;
      } else {
        ent._pathT = Math.max(0, (ent._pathT || 0) - dt);
        if (!ent._path || !ent._path.length || ent._pathT <= 0) {
          ent._path = geo.astar(ent.x, ent.y, tx, ty);
          ent._pathT = 0.35;
        }
        if (ent._path && ent._path.length) {
          while (ent._path.length > 1 && Math.hypot(ent._path[0][0] - ent.x, ent._path[0][1] - ent.y) < 0.45) {
            ent._path.shift();
          }
          gx = ent._path[0][0];
          gy = ent._path[0][1];
        }
      }
    }

    var dx = gx - ent.x;
    var dy = gy - ent.y;
    var d = Math.hypot(dx, dy);
    if (d < 1e-4) {
      ent.vx = 0;
      ent.vy = 0;
      return;
    }
    var ux = dx / d;
    var uy = dy / d;
    ent.ang = Math.atan2(uy, ux);
    var step = Math.min(d, speed * dt);
    var nx = ent.x + ux * step;
    var ny = ent.y + uy * step;

    if (geo) {
      if (typeof geo.resolveMove === 'function') {
        var rm = geo.resolveMove(ent.x, ent.y, nx, ny, ent.r);
        if (rm && (!rm.hit || Math.hypot(rm.x - ent.x, rm.y - ent.y) > 1e-4)) {
          ent.vx = (rm.x - ent.x) / dt;
          ent.vy = (rm.y - ent.y) / dt;
          ent.x = rm.x;
          ent.y = rm.y;
          return;
        }
      }
      if (typeof geo.free === 'function') {
        if (geo.free(nx, ny)) {
          ent.vx = (nx - ent.x) / dt;
          ent.vy = (ny - ent.y) / dt;
          ent.x = nx;
          ent.y = ny;
          return;
        }
        if (geo.free(nx, ent.y)) {
          ent.vx = (nx - ent.x) / dt;
          ent.vy = 0;
          ent.x = nx;
          return;
        }
        if (geo.free(ent.x, ny)) {
          ent.vx = 0;
          ent.vy = (ny - ent.y) / dt;
          ent.y = ny;
          return;
        }
        /* 贴墙滑行脱困：尝试切向侧移 */
        var sideX = ent.x - uy * step * 0.7;
        var sideY = ent.y + ux * step * 0.7;
        if (geo.free(sideX, sideY)) {
          ent.vx = (sideX - ent.x) / dt;
          ent.vy = (sideY - ent.y) / dt;
          ent.x = sideX;
          ent.y = sideY;
          return;
        }
        ent.vx = 0;
        ent.vy = 0;
        return;
      }
    }

    ent.vx = ux * (step / dt);
    ent.vy = uy * (step / dt);
    ent.x = nx;
    ent.y = ny;
  }

  /* 默认攻击结算（当调用方未在 hooks.onAttack 接管子弹/特效时兜底） */
  function defaultAttack(ent, target, effDmg, hooks) {
    if (!target || effDmg <= 0) return;
    if (target._skEntity) {
      damage(target, effDmg, ent, hooks);
      return;
    }
    if (typeof target._extHp === 'number') {
      target._extHp = Math.max(0, target._extHp - effDmg);
      if (target._extHp <= 0) target.downed = true;
    } else if (typeof target.hp === 'number') {
      target.hp = Math.max(0, target.hp - effDmg);
      if (target.hp <= 0) target.alive = false;
    }
  }

  /* 驱动所有 PvE 实体 AI、状态与尸体清理 */
  function tick(list, targets, dt, hooks) {
    if (!Array.isArray(list)) return;
    var stepDt = Math.max(0, Math.min(0.25, num(dt, 0)));
    var keepCorpses = !!(hooks && hooks.keepCorpses);

    for (var i = list.length - 1; i >= 0; i--) {
      var ent = list[i];
      if (!ent) {
        list.splice(i, 1);
        continue;
      }

      /* 1. 死亡尸体定时清理 */
      if (!ent.alive || ent.hp <= 0) {
        if (ent.alive) {
          ent.alive = false;
          ent.hp = 0;
          ent.vx = 0;
          ent.vy = 0;
          ent.aiState = 'dead';
          if (hooks && typeof hooks.onDeath === 'function') {
            hooks.onDeath(ent, null, { dealt: 0 });
          }
        }
        ent._deadT = (ent._deadT || 0) + stepDt;
        var ttl = (hooks && hooks.corpseTtl != null) ? hooks.corpseTtl : num(ent._corpseTtl, 2.5);
        if (!keepCorpses && ent._deadT >= ttl) {
          list.splice(i, 1);
        }
        continue;
      }

      /* 2. 积分状态效果（若已加载 SKStatus） */
      var speedMul = 1;
      var dmgMul = 1;
      if (global.SKStatus) {
        if (typeof global.SKStatus.tick === 'function' && ent._skStatuses) {
          global.SKStatus.tick(ent, stepDt, hooks);
          if (ent.hp <= 0) {
            ent.hp = 0;
            ent.alive = false;
            ent.vx = 0;
            ent.vy = 0;
            ent.aiState = 'dead';
            if (hooks && typeof hooks.onDeath === 'function') {
              hooks.onDeath(ent, null, { dealt: 0, cause: 'status' });
            }
            continue;
          }
        }
        if (typeof global.SKStatus.getModifiers === 'function') {
          var mods = global.SKStatus.getModifiers(ent);
          if (mods) {
            speedMul = num(mods.speedMul, 1);
            dmgMul = num(mods.dmgMul, 1);
          }
        }
      }

      /* 3. 集成击退位移（独立运转时生效） */
      if ((ent._knockT || 0) > 0 && stepDt > 0) {
        var kt = Math.min(ent._knockT, stepDt);
        var knx = ent.x + (ent._knockVx || 0) * kt;
        var kny = ent.y + (ent._knockVy || 0) * kt;
        if (!global.SKGeo || typeof global.SKGeo.free !== 'function' || global.SKGeo.free(knx, kny)) {
          ent.x = knx;
          ent.y = kny;
        }
        ent._knockT = Math.max(0, ent._knockT - stepDt);
        if (ent._knockT <= 0) { ent._knockVx = 0; ent._knockVy = 0; }
      }

      /* 4. 冷却与受击表现计时 */
      ent._hitFlash = Math.max(0, (ent._hitFlash || 0) - stepDt);
      ent._hpHitT = Math.max(0, (ent._hpHitT || 0) - stepDt);
      ent._atkT = Math.max(0, (ent._atkT || 0) - stepDt);
      if (ent._hpHitT <= 0) {
        ent._hpTrail = ent.hp;
      }

      /* 5. 允许外部 onThink 自定义接管 */
      if (hooks && typeof hooks.onThink === 'function') {
        if (hooks.onThink(ent, targets, stepDt) === false) continue;
      }

      /* 6. 索敌与状态机驱动 */
      var found = findNearestTarget(ent, targets, hooks);
      if (!found) {
        ent._targetId = null;
        if (ent.meta && ent.meta.returnHome && Math.hypot(ent.homeX - ent.x, ent.homeY - ent.y) > 0.6) {
          ent.aiState = 'return';
          stepToward(ent, ent.homeX, ent.homeY, ent.speed * speedMul * 0.85, stepDt);
        } else {
          ent.aiState = 'idle';
          ent.vx = 0;
          ent.vy = 0;
        }
        continue;
      }

      var tgt = found.target;
      var dist = found.dist;
      ent._targetId = tgt.id != null ? tgt.id : (tgt.i != null ? tgt.i : null);
      ent.ang = Math.atan2(tgt.y - ent.y, tgt.x - ent.x);

      var attackLosOk = found.visible || !!(ent.meta && ent.meta.ignoreLos) || !!(hooks && hooks.requireLos === false);
      if (dist <= ent.attackRange && attackLosOk) {
        ent.aiState = 'attack';
        ent.vx = 0;
        ent.vy = 0;
        if (ent._atkT <= 0) {
          ent._atkT = Math.max(0.05, ent.attackCd || 1.0);
          var effDmg = Math.max(0, Math.round(ent.dmg * dmgMul));
          if (hooks && typeof hooks.onAttack === 'function') {
            hooks.onAttack(ent, tgt, effDmg, stepDt);
          } else {
            defaultAttack(ent, tgt, effDmg, hooks);
          }
        }
      } else {
        ent.aiState = 'chase';
        stepToward(ent, tgt.x, tgt.y, ent.speed * speedMul, stepDt);
      }
    }
  }

  /* 工业风实心绘制（支持 SX/SY/s 或直接世界坐标 ctx） */
  function draw(ctx, list, viewOpts) {
    if (!ctx || !Array.isArray(list) || !list.length) return;
    var vo = viewOpts || {};
    var hasScreen = typeof vo.SX === 'function' && typeof vo.SY === 'function';
    var SX = hasScreen ? vo.SX : function (wx) { return wx; };
    var SY = hasScreen ? vo.SY : function (wy) { return wy; };
    var scale = num(vo.s, num(vo.scale, hasScreen ? Math.max(12, Math.abs(SX(1) - SX(0))) : 1));
    var visibleAt = typeof vo.visibleAt === 'function' ? vo.visibleAt : null;

    for (var i = 0; i < list.length; i++) {
      var ent = list[i];
      if (!ent) continue;
      if (ent.alive && visibleAt && !vo.showAll && !visibleAt(ent.x, ent.y)) continue;

      var px = SX(ent.x);
      var py = SY(ent.y);
      var r = Math.max(4, ent.r * scale);

      if (!ent.alive) {
        ctx.save();
        ctx.globalAlpha = 0.36;
        ctx.strokeStyle = SKPal.n350;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(px, py, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = SKPal.n250;
        ctx.font = '600 10px system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('已摧毁', px, py + 3);
        ctx.restore();
        continue;
      }

      var isBoss = ent.kind === 'boss';
      var isDrone = ent.kind === 'drone';
      var baseCol = (ent.meta && ent.meta.color) || (ent.team === 'human' ? SKPal.n250 : (isBoss ? SKPal.red : (isDrone ? SKPal.n150 : SKPal.sand)));
      var rimCol = (ent.meta && ent.meta.rim) || (isBoss ? SKPal.sandBright : SKPal.n250);

      ctx.save();
      /* 接地阴影 */
      ctx.fillStyle = 'rgba(5, 8, 14, 0.45)';
      ctx.beginPath();
      ctx.ellipse(px, py + r * 0.32, r * 0.92, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      /* 本体轮廓（冷钢装甲/多边核心） */
      ctx.translate(px, py);
      var sides = isBoss ? 8 : (isDrone ? 4 : 6);
      ctx.beginPath();
      for (var k = 0; k < sides; k++) {
        var a = ent.ang + k * (Math.PI * 2 / sides);
        var rad = (isBoss && k % 2 === 1) ? r * 0.80 : r;
        if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = ent._hitFlash > 0 ? SKPal.n000 : SKPal.n700;
      ctx.fill();
      ctx.lineWidth = isBoss ? 2.4 : 1.6;
      ctx.strokeStyle = ent._hitFlash > 0 ? SKPal.n000 : baseCol;
      ctx.stroke();

      /* 内部能量核 */
      ctx.fillStyle = baseCol;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fill();

      /* 方向指示枪管/探头 */
      var dirX = Math.cos(ent.ang);
      var dirY = Math.sin(ent.ang);
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = Math.max(2, r * 0.18);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(dirX * r * 0.35, dirY * r * 0.35);
      ctx.lineTo(dirX * r * 1.18, dirY * r * 1.18);
      ctx.stroke();
      ctx.restore();

      /* 工业风血条与名称标签 */
      var bw = Math.max(40, r * 2.2);
      var bh = isBoss ? 6 : 4.5;
      var bx = px - bw / 2;
      var by = py - r - (isBoss ? 18 : 13);
      var ratio = Math.max(0, Math.min(1, ent.hp / Math.max(1, ent.maxHp)));
      var trailRatio = Math.max(ratio, Math.min(1, (ent._hpTrail != null ? ent._hpTrail : ent.hp) / Math.max(1, ent.maxHp)));

      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 20, 0.86)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.strokeStyle = 'rgba(184, 155, 110, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
      if (trailRatio > ratio + 0.002 && ent._hpHitT > 0) {
        ctx.fillStyle = 'rgba(237,187,99, 0.8)';
        ctx.fillRect(bx + bw * ratio, by, bw * (trailRatio - ratio), bh);
      }
      ctx.fillStyle = baseCol;
      ctx.fillRect(bx, by, bw * ratio, bh);

      ctx.font = (isBoss ? '700 11px' : '600 10px') + ' system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(8, 12, 18, 0.9)';
      ctx.strokeText(ent.name, px, by - 3);
      ctx.fillStyle = isBoss ? SKPal.sandBright : SKPal.n100;
      ctx.fillText(ent.name, px, by - 3);
      ctx.restore();
    }
  }

  global.SKEntities = Object.freeze({
    spawn: spawn,
    damage: damage,
    tick: tick,
    draw: draw
  });
})(typeof window !== 'undefined' ? window : globalThis);

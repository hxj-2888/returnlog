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

  function coverCfg() {
    return (global.SKSanity && global.SKSanity.COVER_AI) || {
      agentRadius: 0.28,
      probeDist: 1.05,
      rayPad: 0.08,
      peekDists: [0.85, 1.15, 1.4],
      tacticalRange: 4.5,
      coverBackPad: 0.65,
      blastWarnRange: 6.2,
      stuckSec: 0.35,
      stuckMinMove: 0.09,
      unstuckPush: 1.05
    };
  }

  function getCorrCoverApi() {
    return global.SKCorridorCover || null;
  }

  function getCorrWalls() {
    var api = getCorrCoverApi();
    if (!api || typeof api.getWalls !== 'function') return [];
    var ws = api.getWalls();
    return Array.isArray(ws) ? ws : [];
  }

  function segHitsAABBLocal(x0, y0, x1, y1, minX, minY, maxX, maxY) {
    if (global.SKGeo && typeof global.SKGeo.segHitsAABB === 'function') {
      return global.SKGeo.segHitsAABB(x0, y0, x1, y1, minX, minY, maxX, maxY);
    }
    return false;
  }

  function isSolidStaticCover(c) {
    if (!c || !(c.w > 0) || !(c.h > 0)) return false;
    if (c.walkable || c.passable || c.low) return false;
    if (c.tier === 'low' || c.tier === 'knee') return false;
    if (typeof c.blocksBullet === 'boolean') return c.blocksBullet;
    /* 优先与 SKGeo.coverBlocksBullet / SKMaps.coverMeta 四档元数据对齐，不把 low/knee 误判为阻断视线的实心墙 */
    if (!c.kind && c.mat === 'glass') return false;
    if (global.SKGeo && typeof global.SKGeo.coverBlocksBullet === 'function') {
      return !!global.SKGeo.coverBlocksBullet(c);
    }
    if (global.SKMaps && typeof global.SKMaps.coverMeta === 'function' && c.kind) {
      var meta = global.SKMaps.coverMeta(c.kind);
      if (meta) {
        if (meta.tier === 'low' || meta.tier === 'knee') return false;
        if (typeof meta.blocksBullet === 'boolean') return meta.blocksBullet;
      }
    }
    if (c.mat === 'glass') return false;
    return true;
  }

  function pointInCorrWall(px, py, pad) {
    var api = getCorrCoverApi();
    var ws = getCorrWalls();
    if (!ws.length) return false;
    var p = pad != null ? pad : 0.22;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w) continue;
      if (api && typeof api.pointInWall === 'function') {
        if (api.pointInWall(w, px, py, p)) return true;
      } else if (w.w > 0 && w.h > 0) {
        if (px >= w.x - p && px <= w.x + w.w + p && py >= w.y - p && py <= w.y + w.h + p) return true;
      }
    }
    return false;
  }

  function corrSegHits(x0, y0, x1, y1, pad) {
    var api = getCorrCoverApi();
    var p = pad != null ? pad : coverCfg().rayPad;
    if (api && typeof api.anySegHits === 'function') {
      return !!api.anySegHits(x0, y0, x1, y1, p);
    }
    var ws = getCorrWalls();
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w) continue;
      if (api && typeof api.segHitsWall === 'function') {
        if (api.segHitsWall(w, x0, y0, x1, y1, p)) return true;
      } else if (w.w > 0 && w.h > 0) {
        if (segHitsAABBLocal(x0, y0, x1, y1, w.x - p, w.y - p, w.x + w.w + p, w.y + w.h + p)) return true;
      }
    }
    return false;
  }

  function coverBlocksSeg(x0, y0, x1, y1, pad, M) {
    var p = pad != null ? pad : coverCfg().rayPad;
    if (corrSegHits(x0, y0, x1, y1, p)) return true;
    if (typeof global.SKCoverBlocksRay === 'function' && global.SKCoverBlocksRay(x0, y0, x1, y1)) return true;
    if (M && M.cover) {
      for (var i = 0; i < M.cover.length; i++) {
        var c = M.cover[i];
        if (!isSolidStaticCover(c)) continue;
        if (segHitsAABBLocal(x0, y0, x1, y1, c.x - p, c.y - p, c.x + c.w + p, c.y + c.h + p)) return true;
      }
    }
    return false;
  }

  function nearestCorrWall(px, py, maxDist) {
    var api = getCorrCoverApi();
    var lim = maxDist != null ? maxDist : coverCfg().tacticalRange;
    if (api && typeof api.nearestWall === 'function') {
      var res = api.nearestWall(px, py, lim);
      if (!res) return null;
      if (res.wall) return { wall: res.wall, dist: res.dist != null ? res.dist : Math.hypot((res.wall.cx != null ? res.wall.cx : res.wall.x + res.wall.w * 0.5) - px, (res.wall.cy != null ? res.wall.cy : res.wall.y + res.wall.h * 0.5) - py) };
      var rcx = res.cx != null ? res.cx : (res.x + res.w * 0.5);
      var rcy = res.cy != null ? res.cy : (res.y + res.h * 0.5);
      return { wall: res, dist: Math.hypot(rcx - px, rcy - py) };
    }
    var ws = getCorrWalls();
    var best = null, bestD = lim;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w) continue;
      var cx = w.cx != null ? w.cx : (w.x + w.w * 0.5);
      var cy = w.cy != null ? w.cy : (w.y + w.h * 0.5);
      var d = Math.hypot(cx - px, cy - py);
      if (d <= bestD) { bestD = d; best = w; }
    }
    return best ? { wall: best, dist: bestD } : null;
  }

  /* 计算走廊掩体的开放通道方向（优先沿 -wallSide 侧，并以 free() 校验兜底） */
  function wallOpenDir(w, freeFn) {
    if (!w) return [1, 0];
    var nx = w.cos != null ? w.cos : Math.cos(w.normalAng || 0);
    var ny = w.sin != null ? w.sin : Math.sin(w.normalAng || 0);
    var nl = Math.hypot(nx, ny);
    if (nl < 1e-6) { nx = 1; ny = 0; } else { nx /= nl; ny /= nl; }
    var side = (w.wallSide === 1 || w.wallSide === -1) ? -w.wallSide : 1;
    var dx = nx * side, dy = ny * side;
    if (typeof freeFn === 'function') {
      var cx = w.cx != null ? w.cx : (w.x + w.w * 0.5);
      var cy = w.cy != null ? w.cy : (w.y + w.h * 0.5);
      var span = (w.hx != null ? w.hx : Math.max(w.w || 0.8, w.h || 0.8) * 0.5) + 0.75;
      var okA = freeFn(cx + dx * span, cy + dy * span);
      var okB = freeFn(cx - dx * span, cy - dy * span);
      if (!okA && okB) return [-dx, -dy];
    }
    return [dx, dy];
  }

  /* 当弹道被走廊掩体阻挡时，计算沿开放通道侧 0.85~1.4 格探头点 */
  function computePeekSpot(ctx, a, tx, ty) {
    if (!a) return null;
    var api = getCorrCoverApi();
    var ws = getCorrWalls();
    var cfg = coverCfg();
    var pad = cfg.rayPad;
    var hitW = null, bestD = 1e9;
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w) continue;
      var hit = (api && typeof api.segHitsWall === 'function')
        ? api.segHitsWall(w, a.x, a.y, tx, ty, pad)
        : (w.w > 0 && w.h > 0 && segHitsAABBLocal(a.x, a.y, tx, ty, w.x - pad, w.y - pad, w.x + w.w + pad, w.y + w.h + pad));
      if (!hit) continue;
      var cx = w.cx != null ? w.cx : (w.x + w.w * 0.5);
      var cy = w.cy != null ? w.cy : (w.y + w.h * 0.5);
      var d = Math.hypot(cx - a.x, cy - a.y);
      if (d < bestD) { bestD = d; hitW = w; }
    }
    var freeFn = ctx && ctx.free;
    var M = ctx && ctx.M;
    var dirs = [];
    if (hitW) {
      var od = wallOpenDir(hitW, freeFn);
      dirs.push(od, [-od[0], -od[1]]);
    } else {
      var ang = Math.atan2(ty - a.y, tx - a.x);
      var px = -Math.sin(ang), py = Math.cos(ang);
      dirs.push([px, py], [-px, -py]);
    }
    var dists = cfg.peekDists || [0.85, 1.15, 1.4];
    var fallbackOpen = null;
    for (var di = 0; di < dirs.length; di++) {
      var vx = dirs[di][0], vy = dirs[di][1];
      for (var k = 0; k < dists.length; k++) {
        var step = dists[k];
        var nx = a.x + vx * step, ny = a.y + vy * step;
        if (freeFn && !freeFn(nx, ny)) continue;
        if (pointInCorrWall(nx, ny, cfg.agentRadius)) continue;
        if (corrSegHits(a.x, a.y, nx, ny, cfg.agentRadius * 0.85)) continue;
        if (!fallbackOpen && di === 0) fallbackOpen = { x: nx, y: ny, wall: hitW, partial: true };
        if (!coverBlocksSeg(nx, ny, tx, ty, pad, M) && (!ctx || !ctx.losNow || ctx.losNow(nx, ny, tx, ty))) {
          return { x: nx, y: ny, wall: hitW };
        }
      }
    }
    return fallbackOpen;
  }

  /* 移动避障：直奔目标前探测短射线是否命中 OBB 走廊掩体，命中则重算 A* 或沿开口侧平滑侧滑 */
  function avoidCorridorCover(ctx, a, dt, tx, ty, opts) {
    if (!a || tx == null || ty == null) return false;
    var cfg = coverCfg();
    var dx = tx - a.x, dy = ty - a.y;
    var d = Math.hypot(dx, dy);
    if (d < 0.15) return false;
    var probe = Math.min(d, (opts && opts.probeDist) || cfg.probeDist);
    var nx = a.x + (dx / d) * probe, ny = a.y + (dy / d) * probe;
    var r = (opts && opts.agentRadius) || cfg.agentRadius;
    if (!corrSegHits(a.x, a.y, nx, ny, r)) return false;

    var finder = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
    if (finder && (a._covRepathCD || 0) <= 0) {
      a._covRepathCD = 0.25;
      var p = finder(a.x, a.y, tx, ty);
      if (p && p.length > 1) {
        a.path = p;
        a._pathCD = 0.35;
        return true;
      }
    }
    var near = nearestCorrWall(a.x, a.y, 2.6);
    if (near && near.wall) {
      var od = wallOpenDir(near.wall, ctx && ctx.free);
      var sp = (ctx && ctx.moveSpeed) ? ctx.moveSpeed(a) : 3.6;
      var slide = Math.min(0.95, Math.max(0.35, sp * (dt || 0.05) * 4));
      var sx = a.x + od[0] * slide, sy = a.y + od[1] * slide;
      if ((!ctx || !ctx.free || ctx.free(sx, sy)) && !pointInCorrWall(sx, sy, r)) {
        a.path = [[sx, sy], [tx, ty]];
        a._pathCD = 0.25;
        return true;
      }
    }
    return false;
  }

  /* 停滞脱困：检测卡在走廊掩体角点或窄廊/门框拥堵时，按开口侧或侧向让道点微调脱困并重建路径 */
  function unstuckFromCover(ctx, a, dt, tx, ty) {
    if (!a) return false;
    var cfg = coverCfg();
    var dSec = (dt != null && dt > 0) ? dt : 0.05;
    if ((a._covRepathCD || 0) > 0) a._covRepathCD = Math.max(0, a._covRepathCD - dSec);
    if ((a._yieldCD || 0) > 0) a._yieldCD = Math.max(0, a._yieldCD - dSec);
    var movingIntent = !!(a.moving || (a.path && a.path.length));
    if (!movingIntent) {
      a._covStuckT = 0;
      a._covLastX = a.x;
      a._covLastY = a.y;
      return false;
    }
    if (a._covLastX == null || a._covLastY == null) {
      a._covLastX = a.x;
      a._covLastY = a.y;
      a._covStuckT = 0;
      return false;
    }
    var moved = Math.hypot(a.x - a._covLastX, a.y - a._covLastY);
    if (moved < cfg.stuckMinMove * (dSec / 0.35)) {
      a._covStuckT = (a._covStuckT || 0) + dSec;
    } else {
      a._covStuckT = 0;
      a._covLastX = a.x;
      a._covLastY = a.y;
      return false;
    }
    if (a._covStuckT < cfg.stuckSec) return false;

    a._covStuckT = 0;
    a._covLastX = a.x;
    a._covLastY = a.y;
    var near = nearestCorrWall(a.x, a.y, 2.4);
    var finder = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);

    if (near && near.wall) {
      var od = wallOpenDir(near.wall, ctx && ctx.free);
      var push = cfg.unstuckPush || 1.05;
      var ux = a.x + od[0] * push, uy = a.y + od[1] * push;
      if (ctx && ctx.free && !ctx.free(ux, uy)) {
        ux = a.x + od[0] * 0.65;
        uy = a.y + od[1] * 0.65;
      }
      if (!ctx || !ctx.free || ctx.free(ux, uy)) {
        var tail = (tx != null && ty != null && finder) ? finder(ux, uy, tx, ty) : null;
        if (tail && tail.length) {
          a.path = [[ux, uy]].concat(tail);
        } else if (tx != null && ty != null) {
          a.path = [[ux, uy], [tx, ty]];
        } else {
          a.path = [[ux, uy]];
        }
        a._pathCD = 0.35;
        return true;
      }
    }

    /* 门洞或窄廊停滞脱困：通过侧向让道偏移向量打破门框/窄廊对顶卡死 */
    if ((a._yieldCD || 0) <= 0) {
      var yieldPt = computeAvoidanceOffset(ctx, a, tx, ty, { force: true });
      if (yieldPt) {
        a._yieldCD = 0.45;
        var yTail = (tx != null && ty != null && finder) ? finder(yieldPt.x, yieldPt.y, tx, ty) : null;
        if (yTail && yTail.length) {
          a.path = [[yieldPt.x, yieldPt.y]].concat(yTail);
        } else if (tx != null && ty != null) {
          a.path = [[yieldPt.x, yieldPt.y], [tx, ty]];
        } else {
          a.path = [[yieldPt.x, yieldPt.y]];
        }
        a._pathCD = 0.35;
        return true;
      }
    }
    return false;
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
        /* 烟雾遮蔽 AI 索敌（与 observerVisionAt 同源；closeSeeR 由 configuration 单一真源提供） */
        if (ctx.smokeBlocks) {
          if (ctx.smokeBlocks(a.x, a.y, b.x, b.y)) continue;
        } else if (global.SKCognition && global.SKCognition.smokeBlocksAt &&
                   global.SKCognition.smokeBlocksAt(G.smokeClouds, a.x, a.y, b.x, b.y)) {
          continue;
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

  function isRifleMode(G) {
    var econ = global.SKWeaponEcon;
    return !!(econ && typeof econ.isRifleMode === 'function' && G && econ.isRifleMode(G));
  }

  function weaponEconCfg() {
    var econ = global.SKWeaponEcon;
    var cfg = (econ && typeof econ.getConfig === 'function' ? econ.getConfig() : null) ||
              (global.SKSanity && global.SKSanity.WEAPON_ECON) || {};
    var rf = cfg.rifle || {};
    var pi = cfg.pistol || {};
    var sh = cfg.shop || {};
    return {
      rifleInterval: rf.fireInterval != null ? rf.fireInterval : 0.125,
      pistolInterval: pi.fireInterval != null ? pi.fireInterval : 0.34,
      pistolCloseDist: 5.5,
      ammoCost: sh.ammoCost != null ? sh.ammoCost : 50,
      throwCost: sh.throwCost != null ? sh.throwCost : 50,
      lowAmmoThreshold: sh.lowAmmoThreshold != null ? sh.lowAmmoThreshold : 30
    };
  }

  function switchAgentSlot(G, a, slot) {
    var econ = global.SKWeaponEcon;
    if (econ && typeof econ.switchSlot === 'function') {
      econ.switchSlot(G, a, slot);
    } else if (a) {
      a._weaponSlot = slot;
      a._activeSlot = slot;
    }
  }

  function hasEnemyFirePool(G, a) {
    var pools = G && G.modeState && G.modeState.firePools;
    if (!Array.isArray(pools) || !pools.length || !a) return false;
    for (var i = 0; i < pools.length; i++) {
      var fp = pools[i];
      if (!fp) continue;
      if (fp.t != null && fp.t <= 0) continue;
      if (fp.owner != null && fp.owner === a.i) continue;
      if (fp.alien != null && a.alien != null && fp.alien === a.alien) continue;
      return true;
    }
    return false;
  }

  function pickEconThrowableType(G, a) {
    var bag = (a && a._throwBag) || {};
    var totalInBag = (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0);
    function cnt(t) { return (bag[t] | 0); }

    /* 1. 灭火优先：12 格内有敌方活跃火场且身上无烟 -> 买烟雾弹灭火 */
    var pools = G && G.modeState && G.modeState.firePools;
    var fireNear = false;
    if (Array.isArray(pools)) {
      for (var i = 0; i < pools.length; i++) {
        var fp = pools[i];
        if (!fp || (fp.t != null && fp.t <= 0)) continue;
        if (fp.owner != null && fp.owner === a.i) continue;
        if (fp.alien != null && a.alien != null && fp.alien === a.alien) continue;
        if (Math.hypot(fp.x - a.x, fp.y - a.y) <= 12) { fireNear = true; break; }
      }
    }
    if (fireNear && cnt('smoke') <= 0) return 'smoke';

    /* 2. 爆破战术封烟：自己带包接近目标包点 / 已下包炸弹在身旁，身上无烟优先买烟（与爆破下包/拆包/前压扔烟分支同源） */
    if (G && G.extMode === 'demolition' && G.modeState) {
      var st = G.modeState, b = st.bomb;
      if (b && cnt('smoke') <= 0) {
        if (b.state === 'carried' && b.carrier === a.i && st.sites && st.sites.length) {
          var site = st.sites[(st.atkTargetIdx | 0) % st.sites.length];
          if (site && Math.hypot(site.x - a.x, site.y - a.y) <= 7.5) return 'smoke';
        }
        if (b.state === 'planted' && Math.hypot((b.x || 0) - a.x, (b.y || 0) - a.y) <= 7.5) return 'smoke';
      }
    }

    /* 3. 基础分工：热点按 _ctrlRole 分工，爆破等无 _ctrlRole 模式按席位均匀分配（雷/火/烟各占 1/3，不再守方全雷） */
    var want, role = a && a._ctrlRole;
    if (role === 'rotate') want = 'smoke';
    else if (role === 'anchor') want = 'molotov';
    else if (role === 'push') want = 'grenade';
    else {
      var seq = ['grenade', 'molotov', 'smoke'];
      want = seq[Math.abs((a && a.i) | 0) % 3];
    }

    /* 4. 1+1 双道具搭配：首选已在包里且背包还有空位（<2）时，按轮转顺序补一件身上没有的战术道具 */
    if (totalInBag > 0 && totalInBag < 2 && cnt(want) > 0) {
      var rot = ['grenade', 'molotov', 'smoke'];
      var wi = rot.indexOf(want);
      for (var k = 1; k <= 2; k++) {
        var cand = rot[(wi + k) % 3];
        if (cnt(cand) <= 0) return cand;
      }
    }
    return want;
  }

  /* AI 积分自动消费决策（节流 0.7~1.0s，玩家与 AI 公平共用 50 积分汇率） */
  /* ---------------- 母体 AI 统一帧入口与模式子体适配器注册表 ----------------
     架构：母体 SKBotBase 负责所有非经典模式 AI 的公共帧前置（冷却推进 + 积分购买 + 难度感知 + 开火原语），
     各模式作为子体只注册一个 think(ctx, a, dt) 钩子承接特化决策（走位/角色/下包/管道/生化等）。
     game.js AI 主循环单点调度：tickCommon → getModeAdapter(mode).think → 回退旧 aiTick。 */
  var MODE_ADAPTERS = Object.create(null);

  function hasUnifiedHooks(ad) {
    if (!ad || typeof ad !== 'object') return false;
    return !!(
      ad.preTick || ad.targetPolicy || ad.objectivePolicy ||
      ad.throwablePolicy || ad.combatStyle || ad.econEnabled !== undefined
    );
  }

  function registerModeAdapter(id, adapter) {
    if (!id || !adapter || typeof adapter !== 'object') return null;
    var existing = MODE_ADAPTERS[id];
    /* 兼容 SKModes.register 自动包裹的 { think, impl } 与独立 registerModeAdapter 统一管线策略对象的注册顺序 */
    if (existing && adapter.impl && typeof adapter.think === 'function' && !hasUnifiedHooks(adapter) && hasUnifiedHooks(existing)) {
      var mergedA = Object.assign({}, existing, adapter);
      if (!adapter.econPolicy && existing.econPolicy) mergedA.econPolicy = existing.econPolicy;
      MODE_ADAPTERS[id] = mergedA;
      return mergedA;
    }
    if (existing && existing.impl && typeof existing.think === 'function' && !adapter.think && hasUnifiedHooks(adapter)) {
      var mergedB = Object.assign({}, existing, adapter, {
        think: existing.think,
        impl: existing.impl
      });
      if (!adapter.econPolicy && existing.econPolicy) mergedB.econPolicy = existing.econPolicy;
      MODE_ADAPTERS[id] = mergedB;
      return mergedB;
    }
    MODE_ADAPTERS[id] = adapter;
    return adapter;
  }

  function getModeAdapter(id) {
    return (id && MODE_ADAPTERS[id]) || null;
  }

  function listModeAdapters() {
    return Object.keys(MODE_ADAPTERS);
  }

  /* 所有非经典模式 AI 的公共帧前置：
     1) 统一递减 _aiFireCD / _aiBurstPauseT / _yieldCD（各模式 aiTick 不再自行递减，避免重复或漏减）；
     2) 统一触发积分购买 tickWeaponEconAI（内部 0.7~1.0s 节流 + isShopEnabled 门禁）。
     经典推理模式不经过此入口，保持原 aiHuman/aiAlien 逻辑不变。 */
  function tickCommon(ctx, a, dt) {
    if (!a) return null;
    var G = ctx && ctx.G;
    var d = (dt > 0) ? dt : 0.05;
    if (G && typeof G.playT === 'number') a._aiCommonPlayT = G.playT;
    if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - d);
    if ((a._aiBurstPauseT || 0) > 0) a._aiBurstPauseT = Math.max(0, a._aiBurstPauseT - d);
    if ((a._yieldCD || 0) > 0) a._yieldCD = Math.max(0, a._yieldCD - d);
    if (G && a.alive && !a.downed && !a.detained) {
      tickWeaponEconAI(ctx, a, d);
    }
    return null;
  }

  /* AI 积分自动购买（统一挂 game.js AI 帧入口，内部 0.7~1.0s 节流）：
     · 严格遵从商城开放开关 isShopEnabled(G)（护送模式与经典推理未开放商城时一律不买）；
     · 价格/数量/得分倍率全部复用 SKWeaponEcon.buyAmmo / buyThrowable，与玩家完全同规则；
     · 子弹：步枪总余弹 < lowAmmoThreshold（默认 30）且积分够即补弹；
     · 投掷物：仅在 AI 具备 _throwBag 投掷消费链路的模式（热点 control / 爆破 demolition）
       按目标类型余量判断补购，总持有 < 2 颗防囤雷浪费积分。 */
  function tickWeaponEconAI(ctx, a, dt, opts) {
    var G = ctx && ctx.G;
    opts = opts || {};
    if (opts.allowBuy === false) return null;
    if (!a || !a.alive || a.downed || a.detained || !isRifleMode(G)) return null;
    var econ = global.SKWeaponEcon;
    if (!econ || (typeof econ.isShopEnabled === 'function' && !econ.isShopEnabled(G))) return null;
    var dSec = dt > 0 ? dt : 0.05;
    a._aiEconCD = (a._aiEconCD || 0) - dSec;
    if (a._aiEconCD > 0) return null;
    a._aiEconCD = 0.7 + Math.random() * 0.3;

    /* 生化人类商城（2026-12-28，玩家与 AI 同规则，价格/发货全部来自 SKWeaponEcon）：
       补给包 50 分 = 备弹 +20 并补满三栏投掷物；升级 100 分/次 = 伤害+5 / 血量+60 / 移速+10%，各上限 2 次。
       僵尸彻底屏蔽商城；人类 AI 各自持有偏好权重（每次 ±25% 抖动），同类局面下会分化出
       补子弹 / 强化血量 / 强化伤害 / 强化移速 的不同选择。 */
    if (G && G.bioMode) {
      if (a.alien) return null;
      if (a._brawlUlt) return null; /* 英雄不继承人类升级，也不消耗补给包 */
      if (typeof econ.isAgentShopAllowed === 'function' && !econ.isAgentShopAllowed(G, a)) return null;
      var bioCfg = (econ.getConfig ? (econ.getConfig() || {}) : {}).bio || {};
      var bCost = bioCfg.bundleCost != null ? bioCfg.bundleCost : 50;
      var uCost = bioCfg.upgCost != null ? bioCfg.upgCost : 100;
      var uMax = bioCfg.upgMax != null ? bioCfg.upgMax : 2;
      var bCredits = a._credits | 0;
      if (bCredits < Math.min(bCost, uCost)) return null;
      var bResMax = bioCfg.reserveMax != null ? bioCfg.reserveMax : 60;
      var bMagMax = bioCfg.magMax != null ? bioCfg.magMax : 20;
      var bagB = a._throwBag || {};
      var bagShort = ((bagB.grenade | 0) < 1) || ((bagB.molotov | 0) < 1) || ((bagB.smoke | 0) < 1);
      var totalAmmoB = (a._rifleMag | 0) + (a._rifleReserve | 0);
      /* 补给包触发：三栏有空格 / 备弹见底(≤30) / 总弹 ≤40；满弹附近不抢着补，留出积分竞争三项升级 */
      var needBundle = bagShort || (a._rifleReserve | 0) <= 30 || totalAmmoB <= 40;
      var upgB = a._bioUpg || {};
      var cList = [];
      if (needBundle && bCredits >= bCost) cList.push('bundle');
      if ((upgB.dmg | 0) < uMax && bCredits >= uCost) cList.push('dmg');
      if ((upgB.hp | 0) < uMax && bCredits >= uCost) cList.push('hp');
      if ((upgB.spd | 0) < uMax && bCredits >= uCost) cList.push('spd');
      if (!cList.length) return null;
      var pickB = null;
      if ((totalAmmoB <= 20 || bagShort) && cList.indexOf('bundle') >= 0) {
        /* 弹药/投掷物见底的硬保底：优先补给包，避免拿小刀硬拼 */
        pickB = 'bundle';
      } else {
        if (!a._bioShopW) {
          a._bioShopW = {
            bundle: 0.5 + Math.random() * 1.3,
            dmg: 0.5 + Math.random() * 1.3,
            hp: 0.5 + Math.random() * 1.2,
            spd: 0.35 + Math.random() * 1.0
          };
        }
        var wSum = 0, wList = [];
        for (var ci = 0; ci < cList.length; ci++) {
          var k = cList[ci];
          var wv = a._bioShopW[k] != null ? a._bioShopW[k] : 0.6;
          wv *= (0.75 + Math.random() * 0.5);
          if (k === 'bundle') {
            if ((a._rifleReserve | 0) <= 20) wv *= 1.8;
            wv *= 0.7;
          } else if (k === 'hp') {
            var hpM = a._brawlHpMax || 100, hpN = a._brawlHp == null ? hpM : a._brawlHp;
            if (hpN / hpM < 0.55) wv *= 1.5;
          }
          wList.push({ k: k, w: wv });
          wSum += wv;
        }
        var roll = Math.random() * wSum;
        for (var wi = 0; wi < wList.length; wi++) {
          roll -= wList[wi].w;
          if (roll <= 0) { pickB = wList[wi].k; break; }
        }
        if (!pickB) pickB = wList[0].k;
      }
      var resB = (pickB === 'bundle')
        ? ((typeof econ.buyBioBundle === 'function') ? econ.buyBioBundle(G, a) : null)
        : ((typeof econ.buyUpgrade === 'function') ? econ.buyUpgrade(G, a, pickB) : null);
      if (resB && resB.ok) return { action: pickB, res: resB };
      return null;
    }

    var cfg = weaponEconCfg();
    var ecRead = (global.SKWeaponEcon && typeof econ.getConfig === 'function') ? (econ.getConfig() || {}) : {};
    var rifleResMax = (ecRead.rifle && ecRead.rifle.reserveMax) || 80;

    /* 模式子体可选特化：尊重 adapter.econEnabled 开关，adapter.econPolicy 返回消费阈值偏好，
       实际扣费与发货仍唯一走下方 econ.buyAmmo / econ.buyThrowable（同价同源，不在模式里重复造购买轮子）。 */
    var policy = opts.policy !== undefined ? opts.policy : null;
    var modeId = opts.modeId || (G && (G.extMode || (G.bioMode ? 'bio' : (G.brawlMode ? 'brawl' : null))));
    var adapter = (modeId && typeof getModeAdapter === 'function') ? getModeAdapter(modeId) : null;
    if (adapter && adapter.econEnabled !== undefined) {
      var econAllow = true;
      try {
        econAllow = typeof adapter.econEnabled === 'function' ? !!adapter.econEnabled(ctx, a) : !!adapter.econEnabled;
      } catch (_) { econAllow = false; }
      if (!econAllow) return null;
    }
    if (policy === null && adapter && typeof adapter.econPolicy === 'function') {
      try { policy = adapter.econPolicy(ctx, a, { reserveMax: rifleResMax, ammoCost: cfg.ammoCost, throwCost: cfg.throwCost }) || null; } catch (e) { policy = null; }
    }

    var credits = a._credits | 0;
    if (credits < Math.min(cfg.ammoCost, cfg.throwCost)) return null;

    var totalRifle = (a._rifleMag | 0) + (a._rifleReserve | 0);
    var lowAmmoTh = (policy && policy.lowAmmoThreshold != null) ? policy.lowAmmoThreshold : cfg.lowAmmoThreshold;
    var reserveTarget = (policy && policy.reserveTarget != null) ? policy.reserveTarget : Math.floor(rifleResMax / 2);
    if (reserveTarget > rifleResMax) reserveTarget = rifleResMax;
    if (reserveTarget < 0) reserveTarget = 0;
    var reserveLow = (a._rifleReserve | 0) < reserveTarget;
    if ((totalRifle < lowAmmoTh || reserveLow) && credits >= cfg.ammoCost && typeof econ.buyAmmo === 'function') {
      var resAmmo = econ.buyAmmo(G, a);
      if (resAmmo && resAmmo.ok) return { action: 'ammo', res: resAmmo };
    }
    var canUseBagNades = !!(G && (G.extMode === 'control' || G.extMode === 'demolition'));
    if (canUseBagNades) {
      var bagTarget = (policy && policy.bagTarget != null) ? Math.max(0, policy.bagTarget | 0) : 2;
      var tType = (policy && typeof policy.throwableType === 'function' ? policy.throwableType(ctx, a) : null) || pickEconThrowableType(G, a);
      var bag = a._throwBag || {};
      var bagTotal = (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0);
      var typeLeft = bag[tType] | 0;
      if (typeLeft <= 0 && bagTotal < bagTarget && credits >= cfg.throwCost && typeof econ.buyThrowable === 'function') {
        var resThrow = econ.buyThrowable(G, a, tType);
        if (resThrow && resThrow.ok) return { action: 'throwable', type: tType, res: resThrow };
      }
    }
    return null;
  }

  /* 智能切副手枪 vs 缩掩体换弹 + 换弹完成/脱离危急后自动切回主步枪 */
  function manageWeaponState(ctx, a, tgt, dist) {
    var G = ctx && ctx.G;
    if (!a || !isRifleMode(G)) {
      return {
        rifleMode: false,
        slot: a ? (a._weaponSlot || 1) : 1,
        reloading: false,
        needsCover: false,
        canFire: !!(a && (a.bullet | 0) > 0),
        fireInterval: 0.85,
        outOfAmmo: !!(a && (a.bullet | 0) <= 0)
      };
    }
    var econ = global.SKWeaponEcon;
    var cfg = weaponEconCfg();
    var mag = a._rifleMag | 0;
    var res = a._rifleReserve | 0;
    var pistol = a._pistolAmmo | 0;
    var reloading = (a._rifleReloadT || 0) > 0;
    var d = dist != null ? dist : (tgt ? Math.hypot(tgt.x - a.x, tgt.y - a.y) : 1e9);
    var closeEnemy = !!(tgt && d < cfg.pistolCloseDist);

    /* 1. 正在换弹中：近身危急且副手枪有弹立刻切手枪补刀，否则缩掩体等换弹 */
    if (reloading) {
      if (closeEnemy && pistol > 0) {
        if (a._weaponSlot !== 2) switchAgentSlot(G, a, 2);
        return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
      }
      if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
      return { rifleMode: true, slot: 1, reloading: true, needsCover: true, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
    }

    /* 2. 步枪弹匣有弹：换弹完成或脱离近身危急后自动切回主步枪 */
    if (mag > 0) {
      if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
      return { rifleMode: true, slot: 1, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.rifleInterval, outOfAmmo: false };
    }

    /* 3. 步枪弹匣打空（mag <= 0） */
    if (closeEnemy && pistol > 0) {
      if (a._weaponSlot !== 2) switchAgentSlot(G, a, 2);
      return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
    }
    if (res > 0) {
      if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
      if (econ && typeof econ.startReload === 'function') econ.startReload(G, a);
      return { rifleMode: true, slot: 1, reloading: true, needsCover: true, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
    }
    if (pistol > 0) {
      if (a._weaponSlot !== 2) switchAgentSlot(G, a, 2);
      return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
    }

    /* 4. 步枪与副手枪全空 */
    return { rifleMode: true, slot: a._weaponSlot || 1, reloading: false, needsCover: false, canFire: false, fireInterval: cfg.pistolInterval, outOfAmmo: true };
  }

  /* 查找地上掉落的子弹包/弹药箱/可搜弹药尸体 */
  function findNearestAmmoPack(ctx, a, maxRange) {
    var G = ctx && ctx.G;
    if (!G || !a) return null;
    var lim = maxRange != null ? maxRange : 14;
    var best = null;
    var bestD = lim;
    var i, item, d;

    /* 1. 通用掉落数组（G.ammoPacks / G.drops / G.pickups） */
    var lists = [G.ammoPacks, G.drops, G.pickups];
    for (var li = 0; li < lists.length; li++) {
      var arr = lists[li];
      if (!Array.isArray(arr)) continue;
      for (i = 0; i < arr.length; i++) {
        item = arr[i];
        if (!item || item.taken || item.collected) continue;
        if (item.kind && item.kind !== 'ammo' && item.kind !== 'supply' && item.kind !== 'bullet') continue;
        if (item.type && item.type !== 'ammo' && item.type !== 'supply' && item.type !== 'bullet') continue;
        if (item.x == null || item.y == null) continue;
        d = Math.hypot(item.x - a.x, item.y - a.y);
        if (d < bestD) { bestD = d; best = { x: item.x, y: item.y, dist: d, target: item, kind: 'drop' }; }
      }
    }

    /* 2. 模式补给箱（如 BR 模式 G.modeState.crates） */
    var crates = G.modeState && G.modeState.crates;
    if (Array.isArray(crates)) {
      for (i = 0; i < crates.length; i++) {
        item = crates[i];
        if (!item || item.x == null || item.y == null) continue;
        if (item.kind && item.kind !== 'ammo' && item.kind !== 'supply') continue;
        d = Math.hypot(item.x - a.x, item.y - a.y);
        if (d < bestD) { bestD = d; best = { x: item.x, y: item.y, dist: d, target: item, kind: 'crate' }; }
      }
    }

    /* 3. 倒地或阵亡单位掉落子弹包（如 control 模式 !_ammoLooted） */
    if (Array.isArray(G.agents)) {
      for (i = 0; i < G.agents.length; i++) {
        var b = G.agents[i];
        if (!b || b === a || b._ctrlBench) continue;
        var hasCtrlPack = !!(b.downed && b.alive && !b._ammoLooted);
        var hasDeadPack = !!(!b.alive && !b._ammoLooted && ((b.bullet | 0) > 0 || (b._rifleReserve | 0) > 0));
        if (!hasCtrlPack && !hasDeadPack) continue;
        var bx = b.bx != null ? b.bx : b.x;
        var by = b.by != null ? b.by : b.y;
        if (bx == null || by == null) continue;
        d = Math.hypot(bx - a.x, by - a.y);
        if (d < bestD) { bestD = d; best = { x: bx, y: by, dist: d, target: b, kind: 'body' }; }
      }
    }
    return best;
  }

  /* 换弹缩掩体 + 弹药告急降级（步枪与手枪全空且积分 < 50 时优先拾取子弹包，否则近战周旋） */
  function handleReloadOrLowAmmo(ctx, a, dt, threat, dist) {
    var G = ctx && ctx.G;
    if (!a || !isRifleMode(G)) return null;
    var ws = manageWeaponState(ctx, a, threat, dist);
    if (ws.needsCover) {
      if (threat) {
        var cov = pickCoverPeekSpot(ctx, a, threat, null, 5.5);
        if (cov && Math.hypot(cov.x - a.x, cov.y - a.y) > 0.45) {
          pathTo(ctx, a, cov.x, cov.y, 0.35);
          if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt || 0.05, ctx.moveSpeed(a));
        }
      }
      return 'reload_cover';
    }
    var cfg = weaponEconCfg();
    if (ws.outOfAmmo && (a._credits | 0) < cfg.ammoCost) {
      var pack = findNearestAmmoPack(ctx, a, 14);
      if (pack) {
        pathTo(ctx, a, pack.x, pack.y, 0.4);
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt || 0.05, ctx.moveSpeed(a));
        return 'seek_ammo';
      }
      var hpOk = !(a.hp != null && a.maxHp && a.hp / a.maxHp < 0.35);
      if (threat && hpOk) {
        pathTo(ctx, a, threat.x, threat.y, 0.35);
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt || 0.05, ctx.moveSpeed(a));
        return 'melee_fallback';
      }
    }
    return null;
  }

  /* ---------------- AI 难度归属与拟人反应延迟（真源 SKSanity.AI_DIFFICULTY） ---------------- */
  var DEFAULT_MEDIUM_PROFILE = {
    label: '中', reactMin: 0.10, reactMax: 0.16, burstCount: 0, fireIntervalMul: 1.0,
    burstPauseSec: 0.0, extraSpreadRad: 0.12, aimLagSec: 0.05, allowHeadshot: true, nonRifleFireCdMul: 1.0,
    backTurnMin: 0.22, backTurnMax: 0.28
  };

  function normAiDiffKey(v) {
    return (v === 'low' || v === 'medium' || v === 'high') ? v : 'medium';
  }

  function readAiDiffSetting(kind) {
    var key = kind === 'ally' ? 'allyAiDiff' : 'enemyAiDiff';
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem) {
        var raw = JSON.parse(localStorage.getItem('sk.settings.v1') || '{}');
        if (raw && raw[key]) return normAiDiffKey(raw[key]);
      }
    } catch (_) {}
    try {
      if (global.SKSettings && typeof global.SKSettings.get === 'function') {
        var s = global.SKSettings.get();
        if (s && s[key]) return normAiDiffKey(s[key]);
      }
    } catch (_) {}
    return 'medium';
  }

  /* 敌我档位归属：旁观/混战/无玩家视角统一用 enemyAiDiff；否则同阵营（a.alien === G.me.alien）用 allyAiDiff，敌方用 enemyAiDiff */
  function getDiffProfile(G, a) {
    var key;
    if (!G || G.spectMode || !G.me || G.ffaMode || !a) {
      key = readAiDiffSetting('enemy');
    } else {
      key = (!!a.alien === !!G.me.alien) ? readAiDiffSetting('ally') : readAiDiffSetting('enemy');
    }
    var table = global.SKSanity && global.SKSanity.AI_DIFFICULTY;
    return (table && (table[key] || table.medium)) || DEFAULT_MEDIUM_PROFILE;
  }

  /* 目标首次发现 / 视线重获反应延迟：返回 true 表示仍在反应窗口内（可转身但暂不开火）。
     dtHint 不传时优先按对局单调时钟 G.playT 差值扣减；同一帧重复调用 dt 取 0，避免重复扣减。 */
  function tickAiReaction(ctx, a, tgt, diff, dtHint, keyOverride) {
    if (!a || !tgt || !diff) return false;
    var G = ctx && ctx.G;
    var nowP = (G && typeof G.playT === 'number') ? G.playT : null;
    var dt;
    if (dtHint != null) {
      dt = Math.max(0, Math.min(0.25, Number(dtHint) || 0));
    } else if (nowP != null && a._aiReactPlayT != null) {
      dt = (nowP === a._aiReactPlayT) ? 0 : Math.max(0, Math.min(0.25, nowP - a._aiReactPlayT));
    } else {
      dt = Math.max(0, Math.min(0.25, (ctx && ctx.dt) || 0.05));
    }
    if (nowP != null) a._aiReactPlayT = nowP;

    var tid = keyOverride != null ? keyOverride : (tgt.i != null ? tgt.i : '_anon');
    var hasLos = true;
    if (ctx && typeof ctx.losNow === 'function') {
      hasLos = !!ctx.losNow(a.x, a.y, tgt.x, tgt.y);
    }
    var changed = (a._aiLastTgtId !== tid) || (hasLos && a._aiLosOk === false) || (a._aiLosOk === undefined);
    a._aiLastTgtId = tid;
    a._aiLosOk = hasLos;
    if (changed) {
      var rMin = Math.max(0, Number(diff.reactMin) || 0);
      var rMax = Math.max(rMin, Number(diff.reactMax) || 0);
      a._aiReactT = (rMax > rMin) ? (rMin + Math.random() * (rMax - rMin)) : rMin;
    } else if ((a._aiReactT || 0) > 0) {
      a._aiReactT = Math.max(0, a._aiReactT - dt);
    }
    return a._aiReactT > 1e-6;
  }

  /* 背身转身延迟（仅非经典推理模式 G.extMode / G.brawlMode / G.bioMode 生效）：
     - 仅首次发现 / 失视后重获 / 超过 0.6s 未交战且目标处于背身扇区（夹角 > 90°）时触发一次；
     - 窗口内按 dt 递减、保持原朝向（不调用 updateFacing、不改 dir），并同步并行扣减首次反应计时；
     - 倒计时归零瞬间调用 updateFacing 转身并放行（返回 false）；
     - 持续交战（同目标且在有效交战时间窗内）即使玩家绕到身后也不重复重置，防近身绕圈锁死。 */
  function tickBackTurn(ctx, a, tgt, diff, dtHint, keyOverride) {
    if (!a || !tgt) return false;
    var G = ctx && ctx.G;
    a._aiBackJustTurned = false;
    if (!G || !(G.extMode || G.brawlMode || G.bioMode)) {
      a._aiBackTurnT = 0;
      return false;
    }
    if (!diff) diff = getDiffProfile(G, a);

    var nowP = (typeof G.playT === 'number') ? G.playT : (G.t != null ? G.t : 0);
    var dt;
    if (dtHint != null) {
      dt = Math.max(0, Math.min(0.25, Number(dtHint) || 0));
    } else if (a._aiBackLastDtP != null) {
      dt = (nowP === a._aiBackLastDtP) ? 0 : Math.max(0, Math.min(0.25, nowP - a._aiBackLastDtP));
    } else {
      dt = Math.max(0, Math.min(0.25, (ctx && ctx.dt) || 0.05));
    }
    a._aiBackLastDtP = nowP;

    var tid = keyOverride != null ? keyOverride : (tgt.i != null ? tgt.i : '_anon');

    /* 1. 窗口外：判新索敌与背身夹角（[0, π] 归一化），决定是否起新一轮背身延迟 */
    if ((a._aiBackTurnT || 0) <= 0) {
      var hasLos = true;
      if (ctx && typeof ctx.losNow === 'function') hasLos = !!ctx.losNow(a.x, a.y, tgt.x, tgt.y);
      var lastEngP = (a._aiBackLastEngP != null) ? a._aiBackLastEngP : -99;
      var isNewAcquire = (a._aiBackTgtId !== tid)
        || (hasLos && a._aiBackLosOk === false)
        || ((nowP - lastEngP) > 0.6);

      var toTgtAng = Math.atan2(tgt.y - a.y, tgt.x - a.x);
      var curAng = (a._brawlFaceAng != null ? a._brawlFaceAng : (a._aimAng != null ? a._aimAng : 0));
      var dAng = toTgtAng - curAng;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      var angDiff = Math.abs(dAng);

      a._aiBackLosOk = hasLos;
      a._aiBackTgtId = tid;

      if (isNewAcquire && angDiff > (Math.PI / 2)) {
        var bMin = Math.max(0, Number(diff.backTurnMin) || 0);
        var bMax = Math.max(bMin, Number(diff.backTurnMax) || 0);
        var delay = (bMax > bMin) ? (bMin + Math.random() * (bMax - bMin)) : bMin;
        a._aiBackInitDur = delay;
        a._aiLastEngageT = nowP;
        if (delay > 1e-6) a._aiBackTurnT = delay;
      } else if (hasLos) {
        /* 非背身新索敌或持续交战中：刷新交战时间窗（防近身绕圈重复触发） */
        a._aiBackLastEngP = nowP;
        a._aiLastEngageT = nowP;
        return false;
      } else {
        return false;
      }
    }

    /* 2. 背身窗口统一递减（含触发帧当次 dt，不白送一整帧）：期间保持原朝向 */
    if ((a._aiBackTurnT || 0) > 0) {
      a._aiBackTurnT = Math.max(0, a._aiBackTurnT - dt);
      a._aiBackTgtId = tid;
      if (a._aiBackTurnT > 1e-6) {
        a._aiLastEngageT = nowP;
        tickAiReaction(ctx, a, tgt, diff, dt, keyOverride);
        return true;
      }
      a._aiBackTurnT = 0;
      updateFacing(a, tgt.x, tgt.y);
      if (a._brawlFaceAng != null) a._brawlFaceAng = a._aimAng;
      if (typeof a.face === 'number') a.face = Math.cos(a._aimAng) >= 0 ? 1 : -1;
      a._aiBackJustTurned = true;
      a._aiBackLosOk = true;
      a._aiBackLastEngP = nowP;
      a._aiLastEngageT = nowP;
    }
    return false;
  }

  /* 母体共享难度瞄准角：对移动目标按 aimLagSec 回退瞄准点（无位置历史时按单帧位移折算），
     game.js fireShot 与 boss.js 等自定义弹道共用同一口径。返回修正后的基准角。 */
  function aimTargetAngle(G, shooter, target, baseAng) {
    var diff = getDiffProfile(G, shooter);
    var ang = Number.isFinite(baseAng) ? baseAng : (target ? Math.atan2(target.y - shooter.y, target.x - shooter.x) : 0);
    if (diff.aimLagSec > 0 && target) {
      var nowP = (G && G.playT != null) ? G.playT : 0;
      var lagSec = Math.min(0.5, diff.aimLagSec);
      var hist = target._posHist;
      var lx = target.x, ly = target.y;
      if (Array.isArray(hist) && hist.length) {
        var cut = nowP - lagSec;
        var prev = null, next = null;
        for (var hi = hist.length - 1; hi >= 0; hi--) {
          if (hist[hi].t <= cut + 1e-6) { prev = hist[hi]; next = hist[hi + 1] || prev; break; }
        }
        if (prev) {
          if (next && next.t > prev.t) {
            var u = Math.max(0, Math.min(1, (cut - prev.t) / (next.t - prev.t)));
            lx = prev.x + (next.x - prev.x) * u; ly = prev.y + (next.y - prev.y) * u;
          } else { lx = prev.x; ly = prev.y; }
        } else { lx = hist[0].x; ly = hist[0].y; }
      } else {
        var k = Math.min(4, lagSec / 0.05);
        lx = target.x - (target._vx || 0) * k; ly = target.y - (target._vy || 0) * k;
      }
      var lagD = Math.hypot(lx - target.x, ly - target.y);
      if (lagD > 0.001 && lagD <= 2.5) ang = Math.atan2(ly - shooter.y, lx - shooter.x);
    }
    return { ang: ang, diff: diff, noHead: !diff.allowHeadshot };
  }

  function engage(ctx, a, tgt, dist, opts) {
    if (!a || !tgt) return 'none';
    opts = opts || {};
    var G = ctx && ctx.G;
    var diff = getDiffProfile(G, a);
    var backDt = opts.dt != null ? opts.dt : undefined;
    /* 背身延迟期间保持原朝向（先判背身、后 updateFacing），倒计时归零由 tickBackTurn 转身 */
    if (tickBackTurn(ctx, a, tgt, diff, backDt)) {
      return 'backturn';
    }
    updateFacing(a, tgt.x, tgt.y);
    var knifeRange = opts.knifeRange != null ? opts.knifeRange : ((global.SKSanity && global.SKSanity.REACH && global.SKSanity.REACH.knife) || 1.5);
    var fireRange = opts.fireRange != null ? opts.fireRange : 7.5;
    var fireCD = opts.fireCD != null ? opts.fireCD : 0.85;
    var knifeCD = opts.knifeCD != null ? opts.knifeCD : 1.0;

    var M = ctx && ctx.M;
    var rayPad = coverCfg().rayPad;
    var blockedByCover = coverBlocksSeg(a.x, a.y, tgt.x, tgt.y, rayPad, M);

    /* 首次发现/重获视线反应延迟：期间允许 updateFacing 转向目标，但暂不开火/出刀 */
    if (tickAiReaction(ctx, a, tgt, diff, opts.dt != null ? opts.dt : undefined)) {
      return 'react';
    }

    if (isRifleMode(G)) {
      var ws = manageWeaponState(ctx, a, tgt, dist);
      /* 护送模式已移除伏击方出刀：AI 全程以步枪/手枪交火（手雷由 escort.aiTick 决策），即使全空也不近战 */
      var noKnifeMode = !!(G && G.extMode === 'escort');
      var allowMelee = !noKnifeMode && (opts.allowKnife || ws.outOfAmmo);
      if (allowMelee && ((a.knife | 0) > 0 || ws.outOfAmmo) && dist <= knifeRange && (a._aiKnifeCD || 0) <= 0 && ctx.knife) {
        if (!blockedByCover) {
          a._aiKnifeCD = knifeCD;
          ctx.knife(a, tgt);
          return 'knife';
        }
      }
      if (ws.needsCover) {
        var cov = pickCoverPeekSpot(ctx, a, tgt, null, 5.5);
        if (cov && Math.hypot(cov.x - a.x, cov.y - a.y) > 0.45) {
          a.path = [[cov.x, cov.y]];
          a._pathCD = 0.3;
        }
        return 'reload';
      }
      var rangedMax = (opts.rangedMax != null) ? opts.rangedMax : Math.max(fireRange, ws.slot === 1 ? 16.5 : 11.5);
      if (ws.canFire && dist <= rangedMax && (a._aiFireCD || 0) <= 0 && ctx.fireShot) {
        if (blockedByCover) {
          /* 弹道被走廊 OBB 掩体或实体掩体遮挡：禁止对墙空射打空 20 发弹匣，先向开放侧探头 */
          var peekR = computePeekSpot(ctx, a, tgt.x, tgt.y);
          if (peekR) {
            a.path = [[peekR.x, peekR.y]];
            a._pathCD = 0.25;
          }
          return 'none';
        }
        /* 射速三档完全平等：统一使用武器原生射击间隔（步枪 0.125s / 手枪 0.34s），
           不按难度加减射速、不设点射停顿、远程也不乘 1.55 压制间隔 */
        a._aiFireCD = ws.fireInterval;
        ctx.fireShot(a, tgt);
        return 'shot';
      }
      return 'none';
    }

    if (opts.allowKnife && (a.knife | 0) > 0 && dist <= knifeRange && (a._aiKnifeCD || 0) <= 0 && ctx.knife) {
      if (!blockedByCover) {
        a._aiKnifeCD = knifeCD;
        ctx.knife(a, tgt);
        return 'knife';
      }
    }
    if ((a.bullet | 0) > 0 && dist <= fireRange && (a._aiFireCD || 0) <= 0 && ctx.fireShot) {
      if (blockedByCover) {
        /* 弹道被走廊 OBB 掩体或实体掩体遮挡：禁止对墙空射，先向掩体开放通道侧探头 0.85~1.4 格 */
        var peek = computePeekSpot(ctx, a, tgt.x, tgt.y);
        if (peek) {
          a.path = [[peek.x, peek.y]];
          a._pathCD = 0.25;
        }
        return 'none';
      }
      a._aiFireCD = fireCD * diff.nonRifleFireCdMul;
      ctx.fireShot(a, tgt);
      return 'shot';
    }
    return 'none';
  }

  /* 母体统一「对机器人目标开火」：医疗无人机 / 保安机器人等非特工目标共用同一套
     背身/首次反应/难度射速/弹药结算/特效音效/aim 朝向逻辑（escort 等模式直接调用，不再各自复制） */
  function engageBot(ctx, a, kind, bp, dist, opts) {
    if (!bp || !a || !ctx || !ctx.damageBot) return false;
    var G = ctx.G;
    var econ = global.SKWeaponEcon;
    if (!econ || typeof econ.canFire !== 'function' || typeof econ.consumeShot !== 'function') return false;
    var diff = getDiffProfile(G, a);
    opts = opts || {};
    var fRange = opts.fireRange != null ? opts.fireRange : 11.0;
    if (dist > fRange) return false;
    if (ctx.losNow && !ctx.losNow(a.x, a.y, bp.x, bp.y)) return false;
    if (ctx.smokeBlocks && ctx.smokeBlocks(a.x, a.y, bp.x, bp.y)) return false;
    var key = 'bot:' + kind;
    var dtHint = opts.dt != null ? opts.dt : undefined;
    /* 背身延迟：期间保持原朝向；首次反应延迟：允许 updateFacing 转向但不开火 */
    if (tickBackTurn(ctx, a, bp, diff, dtHint, key)) return false;
    if (tickAiReaction(ctx, a, bp, diff, dtHint, key)) {
      updateFacing(a, bp.x, bp.y);
      if (typeof a.face === 'number') a.face = Math.cos(a._aimAng) >= 0 ? 1 : -1;
      return false;
    }
    if ((a._aiFireCD || 0) > 0) return false;
    if (!econ.canFire(G, a)) return false;
    var res = econ.consumeShot(G, a);
    if (!res || !res.ok) return false;
    var ang = Math.atan2(bp.y - a.y, bp.x - a.x);
    updateFacing(a, bp.x, bp.y);
    if (typeof a.face === 'number') a.face = Math.cos(a._aimAng) >= 0 ? 1 : -1;
    if (G && G.fx) {
      G.fx.push({ type: 'muzzle', x: a.x + Math.cos(ang) * 0.55, y: a.y + Math.sin(ang) * 0.55, t: 0.14, dur: 0.14, ang: ang });
      G.fx.push({ type: 'tracer', x1: a.x, y1: a.y, x2: bp.x, y2: bp.y, t: 0.3, dur: 0.3, ang: ang });
      G.fx.push({ type: 'impact', x: bp.x, y: bp.y, t: 0.32, dur: 0.32 });
    }
    if (G && !G.simMode && global.SKSound && typeof global.SKSound.shot === 'function') {
      var vol = typeof global.SKSound.volAt === 'function' ? global.SKSound.volAt(a.x, a.y, 0.75) : 0.5;
      if (vol > 0.02) global.SKSound.shot(vol);
    }
    ctx.damageBot(kind, a, 'shot');
    /* 射速三档完全平等：统一按武器原生间隔 */
    var ecCfg = econ.getConfig ? econ.getConfig() : {};
    var baseIntv = (a._weaponSlot === 2
      ? ((ecCfg.pistol && ecCfg.pistol.fireInterval) || 0.34)
      : ((ecCfg.rifle && ecCfg.rifle.fireInterval) || (res.interval || 0.125)));
    a._aiFireCD = baseIntv * ((diff && diff.fireIntervalMul != null) ? diff.fireIntervalMul : 1);
    a._aiBurstPauseT = 0;
    return true;
  }

  function resolveMapData(ctx) {
    return (ctx && (ctx.M || ctx.map)) ||
      (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) ||
      global.SKMapData || null;
  }

  function d2segLocal(x, y, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var l2 = dx * dx + dy * dy;
    var t = l2 > 1e-9 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  }

  /* 判定坐标所处走廊及是否属于窄廊（宽度 <= 3.4 格） */
  function corridorAt(ctx, x, y) {
    var M = resolveMapData(ctx);
    var corrs = (M && Array.isArray(M.corridors)) ? M.corridors : [];
    if (!corrs.length) return null;
    var defW = (M.scale && M.scale.corridor_w) || 3.2;
    for (var i = 0; i < corrs.length; i++) {
      var c = corrs[i];
      if (!c || !Array.isArray(c.pts) || c.pts.length < 2) continue;
      var w = (typeof c.w === 'number' && c.w > 0) ? c.w : defW;
      var hw = w * 0.5 + 0.35;
      for (var k = 0; k < c.pts.length - 1; k++) {
        var p0 = c.pts[k], p1 = c.pts[k + 1];
        if (d2segLocal(x, y, p0[0], p0[1], p1[0], p1[1]) <= hw) {
          return { corr: c, width: w, narrow: w <= 3.4 };
        }
      }
    }
    return null;
  }

  /* 收集门列表（优先 G.doors，其次 M.doors，无运行时门列表时从房间 doors 元数据推导） */
  function collectDoors(ctx, G) {
    var gObj = (G && G.G) ? G.G : G;
    if (gObj && Array.isArray(gObj.doors) && gObj.doors.length) return gObj.doors;
    var M = resolveMapData(ctx);
    if (M && Array.isArray(M.doors) && M.doors.length) return M.doors;
    if (M && Array.isArray(M.rooms)) {
      if (M._cachedDoors) return M._cachedDoors;
      var derived = [];
      for (var ri = 0; ri < M.rooms.length; ri++) {
        var r = M.rooms[ri];
        if (!r || !Array.isArray(r.doors) || !Array.isArray(r.rect)) continue;
        for (var di = 0; di < r.doors.length; di++) {
          var d = r.doors[di];
          if (d && typeof d === 'object' && !Array.isArray(d) && d.x != null && d.y != null) {
            derived.push(d);
            continue;
          }
          if (!Array.isArray(d) || d.length < 2) continue;
          var axis = d[0], v = d[1];
          var horiz = (axis === 't' || axis === 'b');
          var dx = horiz ? v : (axis === 'l' ? r.rect[0] : r.rect[0] + r.rect[2]);
          var dy = horiz ? (axis === 't' ? r.rect[1] : r.rect[1] + r.rect[3]) : v;
          derived.push({ id: (r.id || ri) + ':' + di, x: dx, y: dy, horiz: horiz, room: r.id });
        }
      }
      M._cachedDoors = derived;
      return derived;
    }
    return [];
  }

  function nearestDoor(G, x, y) {
    var gObj = (G && G.G) ? G.G : G;
    var doors = (gObj && Array.isArray(gObj.doors)) ? gObj.doors : collectDoors(G, gObj);
    var best = null;
    var bestD = 1e9;
    for (var i = 0; i < doors.length; i++) {
      var dr = doors[i];
      if (!dr || dr.x == null || dr.y == null) continue;
      var d = Math.hypot(x - dr.x, y - dr.y);
      if (d < bestD) {
        bestD = d;
        best = dr;
      }
    }
    return { door: best, dist: bestD };
  }

  /* 综合门洞与多门交汇中心上下文（识别如 Map 1 中央会议室、Map 2 同心圆环站中央四门等枢纽） */
  function doorContextAt(ctx, G, x, y) {
    var doors = collectDoors(ctx, G);
    var best = null;
    var bestD = 1e9;
    var hubNear = 0;
    for (var i = 0; i < doors.length; i++) {
      var dr = doors[i];
      if (!dr || dr.x == null || dr.y == null) continue;
      var d = Math.hypot(x - dr.x, y - dr.y);
      if (d < bestD) {
        bestD = d;
        best = dr;
      }
      if (d <= 7.2) hubNear++;
    }
    /* 若附近 7.2 格内聚拢 >= 3 扇门（或所处房间有 >= 4 扇门），判定为多门交汇枢纽 */
    var M = resolveMapData(ctx);
    var roomDoorCount = 0;
    if (M && Array.isArray(M.rooms)) {
      var rm = (ctx && typeof ctx.roomAt === 'function') ? ctx.roomAt(x, y)
        : ((global.SKGeo && typeof global.SKGeo.roomAt === 'function') ? global.SKGeo.roomAt(x, y) : null);
      if (rm && Array.isArray(rm.doors)) roomDoorCount = rm.doors.length;
    }
    var isHub = hubNear >= 3 || roomDoorCount >= 4;
    return {
      door: best,
      dist: bestD,
      nearDoor: bestD < 2.2,
      hubDoors: Math.max(hubNear, roomDoorCount),
      isHub: isHub
    };
  }

  /* 强化拥堵检测：同时兼容
       1) isCrowded(agentsArray, a, minDist, peerFilter)
       2) isCrowded(ctxOrG, a, minDist, peerFilter)
       3) isCrowded(ctxOrG, a, px, py, minDist, peerFilter)
     在窄廊（宽度 <= 3.4）及门洞附近自动上调防堵阈值，避免多人挤在窄廊与门框内对顶。 */
  function isCrowded(agentsOrCtx, a, arg2, arg3, arg4, arg5) {
    var agents = null;
    var ctx = null;
    var G = null;
    var px, py, md, peerFilter;

    if (Array.isArray(agentsOrCtx)) {
      agents = agentsOrCtx;
      if (!a) return false;
      px = a.x; py = a.y;
      md = arg2;
      peerFilter = arg3;
    } else if (agentsOrCtx && typeof agentsOrCtx === 'object') {
      ctx = agentsOrCtx.G ? agentsOrCtx : null;
      G = agentsOrCtx.G || agentsOrCtx;
      agents = (G && Array.isArray(G.agents)) ? G.agents : [];
      if (!a) return false;
      if (typeof arg2 === 'number' && typeof arg3 === 'number') {
        px = arg2; py = arg3;
        md = arg4;
        peerFilter = arg5;
      } else {
        px = a.x; py = a.y;
        md = arg2;
        peerFilter = arg3;
      }
    } else {
      return false;
    }

    if (!agents || !agents.length) return false;
    var baseMd = (typeof md === 'number' && isFinite(md)) ? md : 1.45;
    var corr = corridorAt(ctx || { G: G }, px, py);
    var dCtx = doorContextAt(ctx || { G: G }, G, px, py);
    var effMd = baseMd;
    if (corr && corr.narrow) effMd = Math.max(effMd, baseMd + 0.38);
    if (dCtx.nearDoor || dCtx.isHub) effMd = Math.max(effMd, baseMd + (dCtx.isHub ? 0.42 : 0.3));

    for (var i = 0; i < agents.length; i++) {
      var p = agents[i];
      if (!p || p === a || p.alive === false || p.downed) continue;
      if (peerFilter && !peerFilter(p)) continue;
      if (Math.hypot(px - p.x, py - p.y) < effMd) return true;
    }
    return false;
  }

  /* 查找前方阻挡（对面来人、门框停滞友军或贴脸同队） */
  function findBlockingPeer(ctx, a, tx, ty, range) {
    var G = ctx && ctx.G;
    var agents = (G && Array.isArray(G.agents)) ? G.agents : [];
    if (!a || !agents.length) return null;
    var maxR = range != null ? range : 1.8;
    var fx = 0, fy = 0;
    if (tx != null && ty != null) {
      var fl = Math.hypot(tx - a.x, ty - a.y);
      if (fl > 1e-4) { fx = (tx - a.x) / fl; fy = (ty - a.y) / fl; }
    } else if (a.path && a.path.length) {
      var wp = a.path[0];
      var wl = Math.hypot(wp[0] - a.x, wp[1] - a.y);
      if (wl > 1e-4) { fx = (wp[0] - a.x) / wl; fy = (wp[1] - a.y) / wl; }
    }
    var hasDir = (fx !== 0 || fy !== 0);
    var best = null, bestD = maxR;
    for (var i = 0; i < agents.length; i++) {
      var p = agents[i];
      if (!p || p === a || p.alive === false || p.downed) continue;
      var dx = p.x - a.x, dy = p.y - a.y;
      var d = Math.hypot(dx, dy);
      if (d > maxR || d < 1e-4) continue;
      var dotFwd = hasDir ? ((dx / d) * fx + (dy / d) * fy) : 1;
      var pMoving = !!(p.moving || Math.hypot(p._vx || 0, p._vy || 0) > 0.15);
      /* 同方向顺畅排队的较远队友不频繁打断；迎面顶牛、门框静止阻挡或极近接触立即触发侧向让道 */
      var pDirOpp = hasDir && pMoving && ((p._vx || 0) * fx + (p._vy || 0) * fy <= 0.15);
      if (d < 1.05 || (dotFwd > 0.35 && (!pMoving || pDirOpp || d < 1.45))) {
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    return best;
  }

  /* 计算窄廊 / 多门枢纽侧向让道偏移向量（避免多名 AI 在门洞对顶卡死） */
  function computeAvoidanceOffset(ctx, a, tx, ty, opts) {
    if (!a) return null;
    opts = opts || {};
    var G = ctx && ctx.G;
    var corr = corridorAt(ctx, a.x, a.y);
    var dCtx = doorContextAt(ctx, G, a.x, a.y);
    var inTight = !!(opts.force || (corr && corr.narrow) || dCtx.nearDoor || dCtx.isHub);
    if (!inTight) return null;

    var scanR = (corr && corr.narrow) ? 2.0 : (dCtx.isHub ? 2.1 : 1.75);
    var peer = findBlockingPeer(ctx, a, tx, ty, scanR);
    if (!peer && !opts.force && !(dCtx.dist < 1.15)) return null;

    /* 确定主行进方向 (fx, fy) 与右侧法线 (rx, ry) */
    var fx = 1, fy = 0;
    if (tx != null && ty != null && Math.hypot(tx - a.x, ty - a.y) > 0.1) {
      var gl = Math.hypot(tx - a.x, ty - a.y);
      fx = (tx - a.x) / gl;
      fy = (ty - a.y) / gl;
    } else if (a.path && a.path.length) {
      var wp = a.path[0];
      var pl = Math.hypot(wp[0] - a.x, wp[1] - a.y);
      if (pl > 0.05) { fx = (wp[0] - a.x) / pl; fy = (wp[1] - a.y) / pl; }
    } else if (a._aimAng != null) {
      fx = Math.cos(a._aimAng);
      fy = Math.sin(a._aimAng);
    } else if (peer) {
      var al = Math.hypot(a.x - peer.x, a.y - peer.y) || 1;
      fx = (a.x - peer.x) / al;
      fy = (a.y - peer.y) / al;
    }

    var rx = -fy, ry = fx; /* 局部右手侧向量：相向对顶两人天然分走走廊左右两侧 */
    var sideSign = 1;
    if (peer) {
      var px = peer.x - a.x, py = peer.y - a.y;
      var cross = fx * py - fy * px;
      if (Math.abs(cross) > 0.18) {
        sideSign = cross > 0 ? -1 : 1; /* 友军在左侧则向右侧让道，反之向左侧让道 */
      } else {
        /* 严格正面共线对顶：利用右手定则（正侧），仅当静止或同向时按席位奇偶分流 */
        var pMoving = !!(peer.moving || Math.hypot(peer._vx || 0, peer._vy || 0) > 0.15);
        var pOpp = pMoving && ((peer._vx || 0) * fx + (peer._vy || 0) * fy < -0.1);
        sideSign = pOpp ? 1 : ((((a.i | 0) % 2) === 0) ? 1 : -1);
      }
    } else if (dCtx.door) {
      /* 仅贴门框卡死：沿门切线方向侧滑出框 */
      var ddx = a.x - dCtx.door.x, ddy = a.y - dCtx.door.y;
      sideSign = (rx * ddx + ry * ddy) >= 0 ? 1 : -1;
    }

    var rPad = coverCfg().agentRadius;
    var steps = [0.85, 1.2, 0.55];
    var signs = [sideSign, -sideSign];
    var fwdBias = peer ? -0.18 : 0.35; /* 窄廊让道略微卸力避让，出框则前推 */

    for (var si = 0; si < signs.length; si++) {
      var sg = signs[si];
      for (var ki = 0; ki < steps.length; ki++) {
        var stLen = steps[ki];
        var cx = a.x + rx * sg * stLen + fx * (fwdBias * stLen);
        var cy = a.y + ry * sg * stLen + fy * (fwdBias * stLen);
        if (ctx && typeof ctx.free === 'function' && !ctx.free(cx, cy)) continue;
        if (pointInCorrWall(cx, cy, rPad)) continue;
        if (corrSegHits(a.x, a.y, cx, cy, rPad * 0.85)) continue;
        if (ctx && typeof ctx.doorBlockedSegment === 'function' && ctx.doorBlockedSegment(a.x, a.y, cx, cy)) continue;
        return {
          x: cx,
          y: cy,
          dx: cx - a.x,
          dy: cy - a.y,
          crowded: !!peer,
          narrow: !!(corr && corr.narrow),
          nearDoor: dCtx.nearDoor,
          isHub: dCtx.isHub,
          reason: dCtx.nearDoor ? 'door_yield' : (corr && corr.narrow ? 'narrow_yield' : 'crowd_yield')
        };
      }
    }
    return null;
  }

  function scoreSpot(ctx, a, px, py, opts, extraOpts) {
    if (ctx && ctx.free && !ctx.free(px, py)) return -1e9;
    if (pointInCorrWall(px, py, coverCfg().agentRadius)) return -1e9;
    /* 兼容 scoreSpot(ctx, a, px, py, threat, { minPeerDist }) 旧式六参调用 */
    if (opts && (opts.x != null && opts.y != null) && !opts.peers && !opts.enemy) {
      opts = Object.assign({ enemy: opts }, extraOpts || {});
    } else {
      opts = opts || {};
    }
    var G = ctx && ctx.G;
    var doors = collectDoors(ctx, G);
    var corr = corridorAt(ctx, px, py);
    var dCtx = doorContextAt(ctx, G, px, py);
    var isNarrow = !!(corr && corr.narrow);
    var isHub = dCtx.isHub;

    var doorPad = opts.doorPad != null ? opts.doorPad : 1.9;
    var doorPen = opts.doorPen != null ? opts.doorPen : 20;
    if (isNarrow) {
      doorPad = Math.max(doorPad, 2.3);
      doorPen *= 1.45;
    }
    if (isHub) {
      doorPad = Math.max(doorPad, 2.45);
      doorPen *= 1.5;
    }

    var crowdPad = opts.crowdPad != null ? opts.crowdPad : (opts.minPeerDist != null ? opts.minPeerDist : 1.9);
    var crowdPen = opts.crowdPen != null ? opts.crowdPen : 14;
    if (isNarrow || isHub) {
      crowdPad = Math.max(crowdPad, 2.35);
      crowdPen *= 1.4;
    }

    var peers = opts.peers || (G && Array.isArray(G.agents) ? G.agents : []);
    var sc = 0;

    if (isNarrow) sc -= 6;
    for (var di = 0; di < doors.length; di++) {
      var dr = doors[di];
      if (!dr || dr.x == null || dr.y == null) continue;
      var dd = Math.hypot(px - dr.x, py - dr.y);
      if (dd < doorPad) sc -= (doorPad - dd) * doorPen;
    }
    for (var pi = 0; pi < peers.length; pi++) {
      var g = peers[pi];
      if (!g || g === a || g.alive === false || g.downed) continue;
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
    if (!a || tx == null || ty == null || !isFinite(tx) || !isFinite(ty)) return;
    /* 监测掩体角点与门洞/窄廊停滞：连续停滞时先插入脱困或侧向让道中继点并重算 A* */
    if (unstuckFromCover(ctx, a, 0.05, tx, ty)) return;
    var cfg = coverCfg();
    var finder = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);

    /* 窄廊与多门交汇处防堵门避让：迎面顶牛或门框遇堵时主动插入侧向让道偏移点 */
    if ((a._yieldCD || 0) <= 0) {
      var yieldPt = computeAvoidanceOffset(ctx, a, tx, ty);
      if (yieldPt) {
        a._yieldCD = 0.45;
        a._pathCD = 0.3;
        var yTail = finder ? finder(yieldPt.x, yieldPt.y, tx, ty) : null;
        if (yTail && yTail.length) {
          a.path = [[yieldPt.x, yieldPt.y]].concat(yTail);
        } else {
          a.path = [[yieldPt.x, yieldPt.y], [tx, ty]];
        }
        return;
      }
    }

    /* 直奔单点路径若前方短射线命中走廊 OBB 掩体，立即打破冷却强制重算 A* 绕行 */
    var forceRepath = false;
    if (a.path && a.path.length) {
      var wp = a.path[0];
      if (wp && corrSegHits(a.x, a.y, wp[0], wp[1], cfg.agentRadius)) {
        forceRepath = true;
      }
    }
    if (forceRepath || (a._pathCD || 0) <= 0 || !a.path || !a.path.length) {
      a._pathCD = cdSec != null ? cdSec : 0.55;
      var p = finder ? finder(a.x, a.y, tx, ty) : null;
      if (p && p.length) {
        a.path = p;
      } else if (corrSegHits(a.x, a.y, tx, ty, cfg.agentRadius)) {
        var near = nearestCorrWall(a.x, a.y, 2.8);
        if (near && near.wall) {
          var od = wallOpenDir(near.wall, ctx && ctx.free);
          var sx = a.x + od[0] * 1.1, sy = a.y + od[1] * 1.1;
          if (!ctx || !ctx.free || ctx.free(sx, sy)) {
            a.path = [[sx, sy], [tx, ty]];
            return;
          }
        }
        a.path = [[tx, ty]];
      } else {
        a.path = [[tx, ty]];
      }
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
    var rPad = coverCfg().agentRadius;
    var clear1 = !corrSegHits(a.x, a.y, tx1, ty1, rPad) && !pointInCorrWall(tx1, ty1, rPad);
    var clear2 = !corrSegHits(a.x, a.y, tx2, ty2, rPad) && !pointInCorrWall(tx2, ty2, rPad);
    var ok1 = clear1 && (!ctx.free || ctx.free(tx1, ty1)) && (!stayFn || stayFn(tx1, ty1));
    var ok2 = clear2 && (!ctx.free || ctx.free(tx2, ty2)) && (!stayFn || stayFn(tx2, ty2));
    var tx, ty;
    if (ok1) { tx = tx1; ty = ty1; }
    else if (ok2) { tx = tx2; ty = ty2; }
    else if (clear1 && (!ctx.free || ctx.free(tx1, ty1))) { tx = tx1; ty = ty1; }
    else if (clear2 && (!ctx.free || ctx.free(tx2, ty2))) { tx = tx2; ty = ty2; }
    else return false;
    a.path = [[tx, ty]];
    a._pathCD = 0.25;
    ctx.stepMove(a, dt, ctx.moveSpeed(a));
    return true;
  }

  /* 通用掩体背面选点：同时涵盖静态 M.cover 与动态全方向 OBB 走廊掩体，找背离威胁一侧的掩护位 */
  function pickCoverPeekSpot(ctx, a, threat, stayFn, maxR) {
    var M = ctx && ctx.M;
    var covers = (M && M.cover) ? M.cover : [];
    var corrWalls = getCorrWalls();
    if (!a || !threat || (!covers.length && !corrWalls.length)) return null;
    var cfg = coverCfg();
    var rCap = maxR != null ? maxR : 5.5;
    var best = null;
    var bestD = 1e9;
    var i, cv, cx, cy, dMe, vx, vy, vl, push, sx, sy, blocks, sc;

    for (i = 0; i < covers.length; i++) {
      cv = covers[i];
      if (!cv || cv.w == null || cv.h == null) continue;
      cx = cv.x + cv.w * 0.5;
      cy = cv.y + cv.h * 0.5;
      dMe = Math.hypot(cx - a.x, cy - a.y);
      if (dMe > rCap) continue;
      vx = cx - threat.x; vy = cy - threat.y;
      vl = Math.hypot(vx, vy);
      if (vl < 0.5) continue;
      push = Math.max(cv.w, cv.h) * 0.5 + 0.85;
      sx = cx + (vx / vl) * push;
      sy = cy + (vy / vl) * push;
      if (ctx.free && !ctx.free(sx, sy)) continue;
      if (pointInCorrWall(sx, sy, cfg.agentRadius)) continue;
      if (stayFn && !stayFn(sx, sy)) continue;
      blocks = coverBlocksSeg(threat.x, threat.y, sx, sy, cfg.rayPad, M) || !!(ctx.losNow && !ctx.losNow(threat.x, threat.y, sx, sy));
      sc = dMe - (blocks ? 3.5 : 0);
      if (sc < bestD) { bestD = sc; best = { x: sx, y: sy, blocks: blocks }; }
    }

    for (i = 0; i < corrWalls.length; i++) {
      cv = corrWalls[i];
      if (!cv) continue;
      cx = cv.cx != null ? cv.cx : (cv.x + cv.w * 0.5);
      cy = cv.cy != null ? cv.cy : (cv.y + cv.h * 0.5);
      dMe = Math.hypot(cx - a.x, cy - a.y);
      if (dMe > rCap) continue;
      vx = cx - threat.x; vy = cy - threat.y;
      vl = Math.hypot(vx, vy);
      if (vl < 0.4) continue;
      var hy = cv.hy != null ? cv.hy : Math.min(cv.w || 0.6, cv.h || 0.6) * 0.5;
      push = hy + (cfg.coverBackPad != null ? cfg.coverBackPad : 0.65);
      sx = cx + (vx / vl) * push;
      sy = cy + (vy / vl) * push;
      if (ctx.free && !ctx.free(sx, sy)) continue;
      if (pointInCorrWall(sx, sy, cfg.agentRadius)) continue;
      if (stayFn && !stayFn(sx, sy)) continue;
      blocks = coverBlocksSeg(threat.x, threat.y, sx, sy, cfg.rayPad, M) || !!(ctx.losNow && !ctx.losNow(threat.x, threat.y, sx, sy));
      sc = dMe - (blocks ? 4.0 : 0);
      if (sc < bestD) { bestD = sc; best = { x: sx, y: sy, blocks: blocks, isCorridorCover: true }; }
    }
    return best;
  }

  /* 受击远程威胁记忆：记录偷枪者最后位置，供 AI 在 4.5s 内转头反击或前压访问 */
  function recordHitThreat(victim, shooter, nowSec) {
    if (!victim || !shooter || victim === shooter) return;
    victim._lastThreat = {
      id: shooter.i,
      x: shooter.x,
      y: shooter.y,
      t: nowSec != null ? nowSec : 0
    };
  }

  function getRecentThreat(a, nowSec, maxAgeSec) {
    if (!a || !a._lastThreat) return null;
    var lim = maxAgeSec != null ? maxAgeSec : 4.5;
    var age = (nowSec != null ? nowSec : 0) - (a._lastThreat.t || 0);
    if (age < 0 || age > lim) return null;
    return a._lastThreat;
  }

  /* ---------------- 统一战术管线入口 tickUnified ----------------
     执行顺序：
       1. 存活/晕眩/控制状态检查（兼容 SKStatus.getModifiers）与 adapter.preTick
       2. 经济策略（econEnabled 为真时优先 adapter.econPolicy 或默认 SKWeaponEcon）
       3. 索敌策略（adapter.targetPolicy 或默认 findNearestEnemy + R20 反应/背身延迟）
       4. 投掷物策略（adapter.throwablePolicy）
       5. 战斗与目标点移动融合（combatStyle + objectivePolicy + 掩体探头 + 窄廊/门洞防堵避让 + pathTo + engage）
     返回轻量调试状态 { state, targetId, goal }，零抛错保证。 */
  function readStatusMods(agent) {
    if (global.SKStatus && typeof global.SKStatus.getModifiers === 'function') {
      try {
        var m = global.SKStatus.getModifiers(agent);
        if (m && typeof m === 'object') return m;
      } catch (_) {}
    }
    return { speedMul: 1, knockbackMult: 1, ccImmune: false, shieldTotal: 0, dmgMul: 1, activeIds: [] };
  }

  function hasControlStatus(statusMod) {
    if (!statusMod || statusMod.ccImmune) return false;
    var ids = statusMod.activeIds;
    if (!Array.isArray(ids) || !ids.length) return false;
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i] || '').toLowerCase();
      if (id === 'stun' || id === 'stunned' || id === 'freeze' || id === 'frozen' || id === 'sleep') {
        return true;
      }
    }
    return false;
  }

  function moveAgentToward(ctx, agent, dt, gx, gy, speedMul, cdSec) {
    if (!agent || gx == null || gy == null || !isFinite(gx) || !isFinite(gy)) return false;
    var sm = speedMul != null ? Math.max(0, speedMul) : 1;
    if (sm <= 0) {
      agent.moving = false;
      return false;
    }
    pathTo(ctx, agent, gx, gy, cdSec != null ? cdSec : 0.45);
    if (ctx && typeof ctx.stepMove === 'function') {
      var baseSpd = typeof ctx.moveSpeed === 'function' ? ctx.moveSpeed(agent) : (agent.speed != null ? agent.speed : 3.8);
      ctx.stepMove(agent, dt, baseSpd * sm);
    }
    return true;
  }

  function pickTacticalStrafeSpot(ctx, agent, tgt, obj, preferDist) {
    var best = null, bestSc = -1e9;
    var peers = (ctx && ctx.G && Array.isArray(ctx.G.agents)) ? ctx.G.agents : [];
    var baseAng = Math.atan2(agent.y - tgt.y, agent.x - tgt.x);
    var salt = ((agent._uniSalt | 0) % 2 === 0) ? 1 : -1;
    var candAngs = [
      baseAng + salt * 0.95,
      baseAng - salt * 0.95,
      baseAng + salt * 1.45,
      baseAng - salt * 1.45
    ];
    for (var i = 0; i < candAngs.length; i++) {
      var ang = candAngs[i];
      var rad = Math.max(2.0, Math.min(7.5, preferDist || 5.2));
      var sx = tgt.x + Math.cos(ang) * rad;
      var sy = tgt.y + Math.sin(ang) * rad;
      if (Math.hypot(sx - agent.x, sy - agent.y) > 4.5) {
        var d2a = Math.hypot(sx - agent.x, sy - agent.y);
        sx = agent.x + ((sx - agent.x) / d2a) * 2.4;
        sy = agent.y + ((sy - agent.y) / d2a) * 2.4;
      }
      if (ctx && typeof ctx.free === 'function' && !ctx.free(sx, sy)) continue;
      if (pointInCorrWall(sx, sy, coverCfg().agentRadius)) continue;
      var sc = scoreSpot(ctx, agent, sx, sy, {
        peers: peers,
        enemy: tgt,
        anchor: obj || null,
        relaxAnchor: !(obj && obj.hold),
        prefMin: Math.max(1.8, (preferDist || 5.2) - 1.6),
        prefMax: (preferDist || 5.2) + 1.8
      });
      if (sc > bestSc) { bestSc = sc; best = { x: sx, y: sy }; }
    }
    return best;
  }

  function tickUnified(ctx, agent, dt, modeId) {
    ctx = ctx || {};
    if (!agent || typeof agent !== 'object') {
      return { state: 'invalid', targetId: null, goal: null };
    }
    var G = ctx.G || null;
    var d = (typeof dt === 'number' && isFinite(dt) && dt > 0) ? Math.min(0.25, dt) : 0.05;
    var mid = modeId || (G && (G.extMode || (G.bioMode ? 'bio' : (G.brawlMode ? 'brawl' : null)))) || null;
    var adapter = mid ? getModeAdapter(mid) : null;

    var alreadyCommon = !!(G && typeof G.playT === 'number' && agent._aiCommonPlayT === G.playT);
    if (!alreadyCommon) {
      if ((agent._aiFireCD || 0) > 0) agent._aiFireCD = Math.max(0, agent._aiFireCD - d);
      if ((agent._aiBurstPauseT || 0) > 0) agent._aiBurstPauseT = Math.max(0, agent._aiBurstPauseT - d);
      if ((agent._yieldCD || 0) > 0) agent._yieldCD = Math.max(0, agent._yieldCD - d);
    }
    if ((agent._aiKnifeCD || 0) > 0) agent._aiKnifeCD = Math.max(0, agent._aiKnifeCD - d);
    if ((agent._pathCD || 0) > 0) agent._pathCD = Math.max(0, agent._pathCD - d);
    if ((agent._uniStrafeT || 0) > 0) agent._uniStrafeT = Math.max(0, agent._uniStrafeT - d);

    /* 1. 存活 / 晕眩 / 控制状态检查（兼容 SKStatus.getModifiers） */
    if (agent.alive === false ||
        (typeof agent.hp === 'number' && agent.hp <= 0) ||
        (typeof agent._extHp === 'number' && agent._extHp <= 0)) {
      agent.moving = false;
      return { state: 'dead', targetId: null, goal: null };
    }
    if (agent.downed) {
      agent.moving = false;
      return { state: 'downed', targetId: null, goal: null };
    }
    var statusMod = readStatusMods(agent);
    if (agent.detained) {
      agent.moving = false;
      return { state: 'detained', targetId: null, goal: null };
    }
    if ((!statusMod.ccImmune && ((agent.stunT || 0) > 0 || hasControlStatus(statusMod))) || agent._frozen) {
      agent.moving = false;
      return { state: 'stunned', targetId: null, goal: null };
    }

    var diff = getDiffProfile(G, agent);
    var inDark = inDarkRoom(ctx, agent.x, agent.y);
    var helpers = {
      botBase: global.SKBotBase,
      modeId: mid,
      profile: mid ? profile(mid, agent.alien ? 'alien' : 'human') : {},
      diff: diff,
      inDark: inDark,
      status: statusMod,
      findNearestEnemy: function (maxR, filterFn) { return findNearestEnemy(ctx, agent, maxR, filterFn); },
      nearestDoor: function (x, y) { return nearestDoor(G, x != null ? x : agent.x, y != null ? y : agent.y); },
      isCrowded: function (minDist, peerFilter) { return isCrowded(ctx, agent, minDist, peerFilter); },
      scoreSpot: function (px, py, opts, ex) { return scoreSpot(ctx, agent, px, py, opts, ex); },
      pickCoverPeekSpot: function (threat, stayFn, maxR) { return pickCoverPeekSpot(ctx, agent, threat, stayFn, maxR); },
      computePeekSpot: function (tx, ty) { return computePeekSpot(ctx, agent, tx, ty); },
      computeAvoidanceOffset: function (tx, ty, opts) { return computeAvoidanceOffset(ctx, agent, tx, ty, opts); },
      corridorAt: function (x, y) { return corridorAt(ctx, x != null ? x : agent.x, y != null ? y : agent.y); },
      doorContextAt: function (x, y) { return doorContextAt(ctx, G, x != null ? x : agent.x, y != null ? y : agent.y); }
    };

    if (adapter && typeof adapter.preTick === 'function') {
      var preRes = false;
      try { preRes = adapter.preTick(ctx, agent, d, helpers); } catch (_) { preRes = false; }
      if (preRes === true) {
        return { state: 'preTick', targetId: null, goal: null };
      }
      if (preRes && typeof preRes === 'object' && preRes.handled === true) {
        return {
          state: preRes.state || 'preTick',
          targetId: preRes.targetId != null ? preRes.targetId : null,
          goal: preRes.goal || null
        };
      }
    }

    /* 2. 经济策略（若 econEnabled 为真，优先调用 adapter.econPolicy 或默认 SKWeaponEcon 逻辑） */
    var econOn = false;
    if (adapter && adapter.econEnabled !== undefined) {
      try {
        econOn = typeof adapter.econEnabled === 'function' ? !!adapter.econEnabled(ctx, agent) : !!adapter.econEnabled;
      } catch (_) { econOn = false; }
    } else if (adapter && typeof adapter.econPolicy === 'function') {
      econOn = true;
    } else {
      econOn = isRifleMode(G);
    }
    if (econOn) {
      if (adapter && typeof adapter.econPolicy === 'function') {
        var econRes = null;
        try { econRes = adapter.econPolicy(ctx, agent, d); } catch (_) { econRes = null; }
        if (econRes !== true && !(econRes && (econRes.handled || econRes.action))) {
          tickWeaponEconAI(ctx, agent, d, {
            modeId: mid,
            policy: (econRes && typeof econRes === 'object') ? econRes : null
          });
        }
      } else {
        tickWeaponEconAI(ctx, agent, d, { modeId: mid });
      }
    }

    /* 3. 索敌策略（调用 adapter.targetPolicy，缺省走 findNearestEnemy + R20 反应/背身延迟） */
    var targetInfo = { target: null, dist: 1e9, los: false };
    if (adapter && typeof adapter.targetPolicy === 'function') {
      var tp = null;
      try { tp = adapter.targetPolicy(ctx, agent, d, helpers); } catch (_) { tp = null; }
      if (tp && typeof tp === 'object') {
        var tpTgt = tp.target || tp.tgt || ((tp.x != null && tp.y != null && tp.id != null) ? tp : null);
        if (tpTgt) {
          var tpDist = (typeof tp.dist === 'number' && isFinite(tp.dist))
            ? tp.dist
            : Math.hypot((tpTgt.x || 0) - agent.x, (tpTgt.y || 0) - agent.y);
          var tpLos = (typeof tp.los === 'boolean')
            ? tp.los
            : (!ctx.losNow || !!ctx.losNow(agent.x, agent.y, tpTgt.x, tpTgt.y));
          targetInfo = { target: tpTgt, dist: tpDist, los: tpLos, meta: tp };
        }
      }
    } else {
      var senseRange = inDark ? 6.5 : 14.0;
      var defFilter = (typeof ctx.isHostile === 'function')
        ? function (b) { return !!ctx.isHostile(agent, b); }
        : function (b) { return !!b.alien !== !!agent.alien; };
      var found = findNearestEnemy(ctx, agent, senseRange, defFilter);
      if (found && found.tgt) {
        targetInfo = {
          target: found.tgt,
          dist: found.dist,
          los: !ctx.losNow || !!ctx.losNow(agent.x, agent.y, found.tgt.x, found.tgt.y)
        };
      }
    }

    var tgt = targetInfo.target;
    var targetId = tgt ? (tgt.id != null ? tgt.id : (tgt.i != null ? tgt.i : null)) : null;
    var backTurning = tgt ? tickBackTurn(ctx, agent, tgt, diff, d) : false;
    var reacting = (tgt && !backTurning) ? tickAiReaction(ctx, agent, tgt, diff, d) : false;
    targetInfo.backTurning = backTurning;
    targetInfo.reacting = reacting;

    /* 4. 投掷物策略（调用 adapter.throwablePolicy，兼容直接投掷或返回投掷意图对象） */
    if (adapter && typeof adapter.throwablePolicy === 'function') {
      var throwRes = null;
      try { throwRes = adapter.throwablePolicy(ctx, agent, d, targetInfo); } catch (_) { throwRes = null; }
      if (throwRes && typeof throwRes === 'object' && throwRes.type &&
          (throwRes.target || (throwRes.x != null && throwRes.y != null)) &&
          global.SKThrowables && typeof global.SKThrowables.throw === 'function') {
        try {
          global.SKThrowables.throw(
            throwRes.throwCtx || ctx,
            agent,
            throwRes.type,
            throwRes.target || { x: throwRes.x, y: throwRes.y },
            throwRes.hooks
          );
        } catch (_) {}
      }
    }

    /* 5. 战斗与目标点移动融合（combatStyle + objectivePolicy + 掩体探头 + 窄廊/门洞防堵避让 + pathTo + engage） */
    var styleRaw = null;
    if (adapter) {
      if (typeof adapter.combatStyle === 'function') {
        try { styleRaw = adapter.combatStyle(ctx, agent, d, targetInfo); } catch (_) { styleRaw = null; }
      } else if (adapter.combatStyle && typeof adapter.combatStyle === 'object') {
        styleRaw = adapter.combatStyle;
      }
    }
    var style = Object.assign({
      preferDist: 5.5,
      strafe: true,
      useCover: true,
      allowMelee: false,
      fireRange: inDark ? 6.0 : 8.5,
      rangedMax: undefined,
      fireCD: 0.75,
      knifeCD: 1.0,
      knifeRange: 1.5
    }, styleRaw || {});

    var obj = null;
    if (adapter && typeof adapter.objectivePolicy === 'function') {
      try { obj = adapter.objectivePolicy(ctx, agent, d, helpers); } catch (_) { obj = null; }
    }
    var hasObj = !!(obj && typeof obj.x === 'number' && isFinite(obj.x) && typeof obj.y === 'number' && isFinite(obj.y));
    var urgency = hasObj && typeof obj.urgency === 'number' && isFinite(obj.urgency) ? obj.urgency : 0.5;
    var holdObj = !!(hasObj && obj.hold);
    var holdR = (hasObj && typeof obj.holdRadius === 'number' && obj.holdRadius > 0) ? obj.holdRadius : 0.9;
    var objGoal = hasObj ? { x: obj.x, y: obj.y } : null;
    var speedMul = statusMod.speedMul != null ? Math.max(0, statusMod.speedMul) : 1;

    /* 5a. 紧急子弹横移躲避 */
    if (urgency < 0.95 && speedMul > 0 && dodgeBullet(ctx, agent, d, { maxDist: 6.0, laneW: 1.1 })) {
      return { state: 'dodge', targetId: targetId, goal: objGoal };
    }

    /* 5b. 步枪换弹缩掩体 / 弹药告急拾取弹药包 */
    if (tgt && isRifleMode(G)) {
      var wsPre = manageWeaponState(ctx, agent, tgt, targetInfo.dist);
      if (wsPre.needsCover) {
        var covGoal = null;
        if (style.useCover && speedMul > 0) {
          var covSpot = pickCoverPeekSpot(ctx, agent, tgt, null, 5.5);
          if (covSpot && Math.hypot(covSpot.x - agent.x, covSpot.y - agent.y) > 0.45) {
            covGoal = { x: covSpot.x, y: covSpot.y };
            moveAgentToward(ctx, agent, d, covSpot.x, covSpot.y, speedMul, 0.35);
          } else {
            agent.moving = false;
          }
        }
        return { state: 'reload_cover', targetId: targetId, goal: covGoal || objGoal };
      }
      var eCfg = weaponEconCfg();
      if (wsPre.outOfAmmo && (agent._credits | 0) < eCfg.ammoCost && speedMul > 0) {
        var pack = findNearestAmmoPack(ctx, agent, 14);
        if (pack) {
          moveAgentToward(ctx, agent, d, pack.x, pack.y, speedMul, 0.4);
          return { state: 'seek_ammo', targetId: targetId, goal: { x: pack.x, y: pack.y } };
        }
      }
    }

    /* 5c. 统一开火 / 近战 / 掩体遮挡探头（dt: 0 避免重复扣减 Stage 3 的反应与背身计时） */
    var engageAct = 'none';
    if (tgt) {
      engageAct = engage(ctx, agent, tgt, targetInfo.dist, {
        dt: 0,
        allowKnife: !!style.allowMelee,
        fireRange: style.fireRange,
        rangedMax: style.rangedMax,
        fireCD: style.fireCD,
        knifeCD: style.knifeCD,
        knifeRange: style.knifeRange
      });
    }

    /* 5d. 移动融合决策 */
    if (speedMul <= 0) {
      agent.moving = false;
      return { state: tgt ? 'combat' : 'hold', targetId: targetId, goal: objGoal };
    }

    /* 情况 A：高紧急度目标点（或脱战赶路），优先向目标点推进 */
    if (hasObj && (urgency >= 0.75 || !tgt)) {
      var dGoal = Math.hypot(obj.x - agent.x, obj.y - agent.y);
      if (dGoal > holdR) {
        moveAgentToward(ctx, agent, d, obj.x, obj.y, speedMul, 0.45);
        return { state: tgt ? 'combat' : 'move', targetId: targetId, goal: objGoal };
      }
      /* 已到达目标点：若靠近门洞或窄廊拥堵，自动微调让道避免堵门 */
      var yieldAtGoal = computeAvoidanceOffset(ctx, agent, obj.x, obj.y);
      if (yieldAtGoal) {
        moveAgentToward(ctx, agent, d, yieldAtGoal.x, yieldAtGoal.y, speedMul * 0.85, 0.35);
        return { state: 'yield', targetId: targetId, goal: { x: yieldAtGoal.x, y: yieldAtGoal.y } };
      }
      if (tgt && targetInfo.los && style.strafe) {
        if ((agent._uniStrafeT || 0) <= 0) {
          agent._uniStrafeT = 0.9 + Math.random() * 0.4;
          agent._uniSalt = ((agent._uniSalt | 0) + 1) % 7;
          agent._uniStrafePt = pickTacticalStrafeSpot(ctx, agent, tgt, obj, style.preferDist);
        }
        if (agent._uniStrafePt && Math.hypot(agent._uniStrafePt.x - agent.x, agent._uniStrafePt.y - agent.y) > 0.55) {
          moveAgentToward(ctx, agent, d, agent._uniStrafePt.x, agent._uniStrafePt.y, speedMul * 0.8, 0.35);
          return { state: 'combat', targetId: targetId, goal: { x: agent._uniStrafePt.x, y: agent._uniStrafePt.y } };
        }
      }
      agent.moving = false;
      return { state: holdObj ? 'hold' : 'idle', targetId: targetId, goal: objGoal };
    }

    /* 情况 B：存在交战目标（非高紧急度目标点） */
    if (tgt) {
      var prefD = style.preferDist != null ? style.preferDist : 5.5;
      /* 若 engage 检测到实心/走廊掩体阻挡弹道并写入了探头点，立即沿探头路径移动 */
      if (engageAct === 'none' && agent.path && agent.path.length && coverBlocksSeg(agent.x, agent.y, tgt.x, tgt.y, coverCfg().rayPad, ctx.M)) {
        var pkPt = agent.path[0];
        if (ctx.stepMove) {
          var pkSpd = ctx.moveSpeed ? ctx.moveSpeed(agent) : (agent.speed || 3.8);
          ctx.stepMove(agent, d, pkSpd * speedMul);
        }
        return { state: 'combat', targetId: targetId, goal: pkPt ? { x: pkPt[0], y: pkPt[1] } : objGoal };
      }

      if (!targetInfo.los) {
        if (style.useCover && targetInfo.dist <= (style.fireRange || 8.5)) {
          var peekCov = pickCoverPeekSpot(ctx, agent, tgt, null, 5.5);
          if (peekCov && Math.hypot(peekCov.x - agent.x, peekCov.y - agent.y) > 0.5) {
            moveAgentToward(ctx, agent, d, peekCov.x, peekCov.y, speedMul, 0.4);
            return { state: 'combat', targetId: targetId, goal: { x: peekCov.x, y: peekCov.y } };
          }
        }
        if (holdObj && hasObj && Math.hypot(obj.x - agent.x, obj.y - agent.y) > 2.2) {
          moveAgentToward(ctx, agent, d, obj.x, obj.y, speedMul, 0.45);
          return { state: 'move', targetId: targetId, goal: objGoal };
        }
        moveAgentToward(ctx, agent, d, tgt.x, tgt.y, speedMul, 0.45);
        return { state: 'combat', targetId: targetId, goal: { x: tgt.x, y: tgt.y } };
      }

      /* 目标有视线：按 preferDist 进行拉扯 / 近战贴身 / 掩体横移 */
      if (targetInfo.dist > prefD + 1.8) {
        moveAgentToward(ctx, agent, d, tgt.x, tgt.y, speedMul, 0.45);
        return { state: 'combat', targetId: targetId, goal: { x: tgt.x, y: tgt.y } };
      }
      if (targetInfo.dist < Math.max(1.4, prefD - 1.6)) {
        if (style.allowMelee && targetInfo.dist <= 2.3) {
          moveAgentToward(ctx, agent, d, tgt.x, tgt.y, speedMul, 0.35);
          return { state: 'combat', targetId: targetId, goal: { x: tgt.x, y: tgt.y } };
        }
        var backAng = Math.atan2(agent.y - tgt.y, agent.x - tgt.x);
        var bx = agent.x + Math.cos(backAng) * 2.0;
        var by = agent.y + Math.sin(backAng) * 2.0;
        if ((!ctx.free || ctx.free(bx, by)) && !pointInCorrWall(bx, by, coverCfg().agentRadius)) {
          moveAgentToward(ctx, agent, d, bx, by, speedMul * 0.9, 0.35);
          return { state: 'combat', targetId: targetId, goal: { x: bx, y: by } };
        }
      }
      if (style.strafe) {
        if ((agent._uniStrafeT || 0) <= 0) {
          agent._uniStrafeT = 0.85 + Math.random() * 0.45;
          agent._uniSalt = ((agent._uniSalt | 0) + 1) % 7;
          agent._uniStrafePt = (style.useCover && pickCoverPeekSpot(ctx, agent, tgt, null, 4.8)) ||
            pickTacticalStrafeSpot(ctx, agent, tgt, obj, prefD);
        }
        if (agent._uniStrafePt && Math.hypot(agent._uniStrafePt.x - agent.x, agent._uniStrafePt.y - agent.y) > 0.55) {
          moveAgentToward(ctx, agent, d, agent._uniStrafePt.x, agent._uniStrafePt.y, speedMul * 0.85, 0.35);
          return { state: 'combat', targetId: targetId, goal: { x: agent._uniStrafePt.x, y: agent._uniStrafePt.y } };
        }
      }
      if (hasObj && Math.hypot(obj.x - agent.x, obj.y - agent.y) > holdR + 0.6) {
        moveAgentToward(ctx, agent, d, obj.x, obj.y, speedMul, 0.45);
        return { state: 'combat', targetId: targetId, goal: objGoal };
      }
      agent.moving = false;
      return { state: 'combat', targetId: targetId, goal: objGoal || { x: tgt.x, y: tgt.y } };
    }

    /* 情况 C：既无敌人也无目标点时，检查是否堵在门洞或窄廊，若堵门则主动侧让 */
    var idleYield = computeAvoidanceOffset(ctx, agent, null, null);
    if (idleYield) {
      moveAgentToward(ctx, agent, d, idleYield.x, idleYield.y, speedMul * 0.8, 0.35);
      return { state: 'yield', targetId: null, goal: { x: idleYield.x, y: idleYield.y } };
    }
    agent.moving = false;
    return { state: 'idle', targetId: null, goal: null };
  }

  global.SKBotBase = {
    profile: profile,
    getDiffProfile: getDiffProfile,
    tickAiReaction: tickAiReaction,
    tickBackTurn: tickBackTurn,
    aimTargetAngle: aimTargetAngle,
    engageBot: engageBot,
    tickCommon: tickCommon,
    tickUnified: tickUnified,
    registerModeAdapter: registerModeAdapter,
    getModeAdapter: getModeAdapter,
    listModeAdapters: listModeAdapters,
    inDarkRoom: inDarkRoom,
    findNearestEnemy: findNearestEnemy,
    updateFacing: updateFacing,
    engage: engage,
    nearestDoor: nearestDoor,
    doorContextAt: doorContextAt,
    corridorAt: corridorAt,
    computeAvoidanceOffset: computeAvoidanceOffset,
    isCrowded: isCrowded,
    scoreSpot: scoreSpot,
    pathTo: pathTo,
    pickBestPipe: pickBestPipe,
    dodgeBullet: dodgeBullet,
    pickCoverPeekSpot: pickCoverPeekSpot,
    isSolidStaticCover: isSolidStaticCover,
    pointInCorrWall: pointInCorrWall,
    corrSegHits: corrSegHits,
    coverBlocksSeg: coverBlocksSeg,
    nearestCorrWall: nearestCorrWall,
    wallOpenDir: wallOpenDir,
    computePeekSpot: computePeekSpot,
    avoidCorridorCover: avoidCorridorCover,
    unstuckFromCover: unstuckFromCover,
    isRifleMode: isRifleMode,
    weaponEconCfg: weaponEconCfg,
    hasEnemyFirePool: hasEnemyFirePool,
    pickEconThrowableType: pickEconThrowableType,
    tickWeaponEconAI: tickWeaponEconAI,
    manageWeaponState: manageWeaponState,
    findNearestAmmoPack: findNearestAmmoPack,
    handleReloadOrLowAmmo: handleReloadOrLowAmmo,
    recordHitThreat: recordHitThreat,
    getRecentThreat: getRecentThreat
  };
})(typeof window !== 'undefined' ? window : globalThis);

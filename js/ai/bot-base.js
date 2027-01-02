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

  /* ---- 掩体 / 探头 / 避障 / 脱困薄代理（实现已外提至 js/ai/bot-cover.js） ---- */
  function _covMod() { return global.SKBotCover || null; }

  function coverCfg() {
    var m = _covMod();
    return (m && m.coverCfg) ? m.coverCfg() : ((global.SKSanity && global.SKSanity.COVER_AI) || {
      agentRadius: 0.28, probeDist: 1.05, rayPad: 0.08, peekDists: [0.85, 1.15, 1.4],
      tacticalRange: 4.5, coverBackPad: 0.65, blastWarnRange: 6.2,
      stuckSec: 0.35, stuckMinMove: 0.09, unstuckPush: 1.05
    });
  }

  function isBulletBlockingCover(c) {
    var m = _covMod();
    return (m && m.isBulletBlockingCover) ? m.isBulletBlockingCover(c) : !!(c && !c.passable && !c.walkable && c.w > 0 && c.h > 0 && !c.low);
  }
  function pointInCorrWall(px, py, pad) {
    var m = _covMod(); return (m && m.pointInCorrWall) ? m.pointInCorrWall(px, py, pad) : false;
  }
  function corrSegHits(x0, y0, x1, y1, pad) {
    var m = _covMod(); return (m && m.corrSegHits) ? m.corrSegHits(x0, y0, x1, y1, pad) : false;
  }
  function coverBlocksSeg(x0, y0, x1, y1, pad, M) {
    var m = _covMod(); return (m && m.coverBlocksSeg) ? m.coverBlocksSeg(x0, y0, x1, y1, pad, M) : false;
  }
  function nearestCorrWall(px, py, maxDist) {
    var m = _covMod(); return (m && m.nearestCorrWall) ? m.nearestCorrWall(px, py, maxDist) : null;
  }
  function wallOpenDir(w, freeFn) {
    var m = _covMod(); return (m && m.wallOpenDir) ? m.wallOpenDir(w, freeFn) : [1, 0];
  }
  function computePeekSpot(ctx, a, tx, ty) {
    var m = _covMod(); return (m && m.computePeekSpot) ? m.computePeekSpot(ctx, a, tx, ty) : null;
  }
  function avoidCorridorCover(ctx, a, dt, tx, ty, opts) {
    var m = _covMod(); return (m && m.avoidCorridorCover) ? m.avoidCorridorCover(ctx, a, dt, tx, ty, opts) : false;
  }
  function unstuckFromCover(ctx, a, dt, tx, ty) {
    var m = _covMod(); return (m && m.unstuckFromCover) ? m.unstuckFromCover(ctx, a, dt, tx, ty) : false;
  }
  function pickCoverPeekSpot(ctx, a, threat, stayFn, maxR) {
    var m = _covMod(); return (m && m.pickCoverPeekSpot) ? m.pickCoverPeekSpot(ctx, a, threat, stayFn, maxR) : null;
  }
  function pickHalfCoverSpot(ctx, a, threat, anchor, maxDist) {
    var m = _covMod(); return (m && m.pickHalfCoverSpot) ? m.pickHalfCoverSpot(ctx, a, threat, anchor, maxDist) : null;
  }
  function tickCoverCombat(ctx, a, dt, threat, opts) {
    var m = _covMod();
    return (m && m.tickCoverCombat) ? m.tickCoverCombat(ctx, a, dt, threat, opts) : { handled: false, canShoot: true, phase: 'none', spot: null };
  }

  /* R20 侦察朝向：_aimAng > 显式 aim > 动作朝向 > 下一段路径 > 移动方向 */
  function _visionAimAng(a) {
    if (a._aimAng != null) return a._aimAng;
    if (a.act && Number.isFinite(a.act.ang)) return a.act.ang;
    if (a.path && a.path.length) return Math.atan2(a.path[0][1] - a.y, a.path[0][0] - a.x);
    if (a.dir === 'left') return Math.PI;
    if (a.dir === 'right') return 0;
    if (a.dir === 'up') return -Math.PI / 2;
    if (a.dir === 'down') return Math.PI / 2;
    if (a.aim != null) return a.aim;
    return 0;
  }
  /* 只读血量读取（支持 _extHp / _brawlHp / hp，用于高强度残血斩杀与保命判定） */
  function _readHpPair(b) {
    if (!b) return { hp: 100, max: 100, frac: 1 };
    var mx = (b._extHpMax > 0) ? b._extHpMax : ((b._brawlHpMax > 0) ? b._brawlHpMax : (b.maxHp > 0 ? b.maxHp : 100));
    var cur = (b._extHp != null) ? b._extHp : ((b._brawlHp != null) ? b._brawlHp : (b.hp != null ? b.hp : mx));
    return { hp: cur, max: mx, frac: mx > 0 ? (cur / mx) : 1 };
  }
  /* 反透视统一守卫（2027-01-02 · FIX-01~04）：只有同时满足「视野内 + 无烟雾遮挡 + 无实体掩体遮挡」，
     才允许读取敌方内部状态（_extHp / _brawlHp / _armorHp / _rifleReloadT 等）。
     任一条件不满足一律返回 false，调用方按「未知（满血、未换弹）」处理，绝不隔墙/隔掩体读实时数值。 */
  function canReadEnemyState(ctx, a, b) {
    if (!ctx || !a || !b) return false;
    var G = ctx && ctx.G;
    if (ctx.observerVisionAt) {
      var alVis = (G && (G.extMode === 'control' || G.extMode === 'demolition')) ? false : !!(a.alien || (G && G.bioMode && a._brawlUlt));
      if (!ctx.observerVisionAt(a.x, a.y, alVis, _visionAimAng(a), b.x, b.y)) return false;
    } else if (ctx.losNow && !ctx.losNow(a.x, a.y, b.x, b.y)) {
      return false;
    }
    if (ctx.losNow && !ctx.losNow(a.x, a.y, b.x, b.y)) return false;
    if (ctx.smokeBlocks) {
      if (ctx.smokeBlocks(a.x, a.y, b.x, b.y)) return false;
    } else if (global.SKCognition && global.SKCognition.smokeBlocksAt &&
               global.SKCognition.smokeBlocksAt(G && G.smokeClouds, a.x, a.y, b.x, b.y)) {
      return false;
    }
    var rayPad = isTacticalHigh(G, a) ? coverCfg().rayPad : 0.08;
    if (coverBlocksSeg(a.x, a.y, b.x, b.y, rayPad, ctx.M)) return false;
    return true;
  }
  /* 武器最佳交战距离带（纯走位策略，不改任何武器数值；FIX-05：2 号位按 _secondaryId 区分沙鹰/左轮） */
  function _weaponRangeBand(a) {
    var wid = (a && a._weaponSlot === 2) ? ((a && a._secondaryId) || 'pistol') : ((a && a._primaryId) || 'rifle');
    if (wid === 'shotgun') return { min: 2.0, max: 4.6 };
    if (wid === 'smg') return { min: 3.0, max: 5.8 };
    if (wid === 'lmg') return { min: 5.6, max: 9.5 };
    if (wid === 'dmr') return { min: 7.0, max: 10.4 };
    if (wid === 'revolver') return { min: 2.4, max: 6.8 };
    if (wid === 'pistol') return { min: 3.2, max: 6.5 };
    return { min: 4.4, max: 7.8 };
  }
  function findNearestEnemy(ctx, a, maxRange, filterFn) {
    var G = ctx && ctx.G;
    if (!G || !G.agents) return { tgt: null, dist: 1e9 };
    var capD = maxRange != null ? maxRange : 7.5;
    var best = null;
    var bestD = capD;
    var bestRealD = 1e9;
    var bestScore = 1e9;
    var tacHigh = isTacticalHigh(G, a);
    var tacUlt = isTacticalUltimate(G, a);
    var nowP = (G && typeof G.playT === 'number') ? G.playT : 0;
    var focusSide = a && a.alien ? 'alien' : 'human';
    var focusEntry = (tacHigh && G._aiFocusTarget && G._aiFocusTarget[focusSide]) ? G._aiFocusTarget[focusSide] : null;
    var focusId = (focusEntry && (nowP - (focusEntry.t || 0)) <= 1.2) ? focusEntry.id : null;
    /* 终极档多目标局部集火板：统计最近 0.9s 内同阵营各队员合法锁定目标，避免全局单槽互覆盖 */
    var ultBoard = (tacUlt && G._aiUltFocus && G._aiUltFocus[focusSide]) ? G._aiUltFocus[focusSide] : null;
    var rayPad = tacHigh ? coverCfg().rayPad : 0.08;
    var M = ctx && ctx.M;
    var st = G && G.modeState;
    var vip = null;
    if (tacHigh && G.extMode === 'escort' && !a.alien) {
      for (var vi = 0; vi < G.agents.length; vi++) { if (G.agents[vi] && G.agents[vi]._isVip) { vip = G.agents[vi]; break; } }
    }
    var agents = G.agents;
    for (var i = 0; i < agents.length; i++) {
      var b = agents[i];
      if (!b || b === a || !b.alive || b.downed) continue;
      if (filterFn && !filterFn(b)) continue;
      var d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > (tacHigh ? capD : bestD)) continue;
      /* R20：强制与玩家共用 observerVisionAt 视野（视口矩形 10.5×6.5 / 亮区 / 门口扇形 / 手电锥 / 暗处近身圆） */
      var _SG = (global.SKSanity && global.SKSanity.SIGHT) || null;
      if (_SG && (Math.abs(b.x - a.x) > _SG.litViewHalfW || Math.abs(b.y - a.y) > _SG.litViewHalfH)) continue;
      if (ctx.observerVisionAt) {
        var _Gv = ctx.G;
        var _alVis = (_Gv && (_Gv.extMode === 'control' || _Gv.extMode === 'demolition')) ? false : !!(a.alien || (_Gv && _Gv.bioMode && a._brawlUlt));
        if (!ctx.observerVisionAt(a.x, a.y, _alVis, _visionAimAng(a), b.x, b.y)) continue;
      } else if (ctx.losNow && !ctx.losNow(a.x, a.y, b.x, b.y)) continue;
      if (ctx.losNow && !ctx.losNow(a.x, a.y, b.x, b.y)) continue;
      /* 烟雾遮蔽 AI 索敌（与 observerVisionAt 同源；closeSeeR 由 configuration 单一真源提供） */
      if (ctx.smokeBlocks) {
        if (ctx.smokeBlocks(a.x, a.y, b.x, b.y)) continue;
      } else if (global.SKCognition && global.SKCognition.smokeBlocksAt &&
                 global.SKCognition.smokeBlocksAt(G.smokeClouds, a.x, a.y, b.x, b.y)) {
        continue;
      }
      if (!tacHigh) {
        bestD = d;
        best = b;
        bestRealD = d;
      } else {
        /* 高强度 / 终极战术目标评分（纯合法可见目标间排序，零数值/零透视）：
           避开无敌保护期、避开掩体死角、优先残血斩杀 + 队内集火 + 换弹空窗 + 关键目标 */
        var sc = d;
        var invuln = ((b._extInvulnT || 0) > 0.10 || (b._brawlInvulnT || 0) > 0.10);
        if (invuln) sc += (tacUlt ? 40.0 : 18.0);
        /* FIX-02 反透视：被实体掩体遮挡（coverBlocksSeg）的目标，不读取其血量/护甲/换弹计时，仅保留距离与集火等合法信息 */
        var occluded = coverBlocksSeg(a.x, a.y, b.x, b.y, rayPad, M);
        if (occluded) sc += (tacUlt ? 7.5 : 5.5);
        if (G.extMode === 'escort' && a.alien && b._isVip) {
          /* 护送伏击方：医疗盾开启期间全力集火破盾（废掉 1500 回血）；平时也避免被中距离护卫带偏火力 */
          if (st && st.medHealing && (st.medShieldHp || 0) > 0) sc -= (tacUlt ? 5.8 : 3.8);
          else sc -= (tacUlt ? 2.2 : 1.6);
        } else if (!occluded) {
          var hpB = _readHpPair(b);
          var effHp = hpB.hp + (b._armorHp | 0);
          if (tacUlt) {
            /* 终极 TTK 斩杀模型：有效血量（含甲）越低越优先拔除，制造 5v4 人数雪崩 */
            if (effHp <= 48 || hpB.frac <= 0.40) sc -= 4.8;
            else if (effHp <= 76 || hpB.frac <= 0.65) sc -= 2.4;
            else if (effHp <= 98) sc -= 0.8;
          } else {
            if (hpB.hp <= 38 || hpB.frac <= 0.35) sc -= 2.6;
            else if (hpB.frac <= 0.55) sc -= 1.1;
          }
        }
        if (tacUlt && ultBoard) {
          /* 统计同队其他成员在最近 0.9s 内锁定同一目标的人数，强效同步集火 */
          var mateLocks = 0;
          for (var mk in ultBoard) {
            if (!Object.prototype.hasOwnProperty.call(ultBoard, mk)) continue;
            var rec = ultBoard[mk];
            if (!rec || rec.shooter === a.i) continue;
            if ((nowP - (rec.t || 0)) <= 0.9 && rec.id === b.i) mateLocks++;
          }
          if (mateLocks > 0) sc -= Math.min(5.6, mateLocks * 2.8);
          /* 持续锁定粘性（防多目标间每帧抖动切换损失 DPS） */
          if (a._aiLastTgtId === b.i && !invuln) sc -= 0.95;
        } else if (focusId != null && b.i === focusId) {
          sc -= 1.7;
        }
        if (!occluded && (b._rifleReloadT || 0) > 0.2) sc -= (tacUlt ? 1.8 : 1.0);
        if (G.extMode === 'demolition' && st && st.bomb) {
          if ((st.bomb.state === 'carried' && st.bomb.carrier === b.i) || b._demoAction === 'plant' || b._demoAction === 'defuse') sc -= (tacUlt ? 5.0 : 3.2);
        } else if (vip) {
          if (Math.hypot(b.x - vip.x, b.y - vip.y) < 7.5) sc -= (tacUlt ? 3.2 : 2.0);
          var vc = vip._vipHurtClue;
          if (vc && vc.idx === b.i && ((G.playT || 0) - (vc.t || 0)) < 3.5) sc -= (tacUlt ? 3.6 : 2.6);
        }
        if (sc < bestScore) {
          bestScore = sc;
          best = b;
          bestRealD = d;
        }
      }
    }
    if (tacHigh && best) {
      if (!G._aiFocusTarget) G._aiFocusTarget = {};
      if ((best._extInvulnT || 0) <= 0.12 && (best._brawlInvulnT || 0) <= 0.12) {
        G._aiFocusTarget[focusSide] = { id: best.i, t: nowP };
        if (tacUlt) {
          if (!G._aiUltFocus) G._aiUltFocus = {};
          if (!G._aiUltFocus[focusSide]) G._aiUltFocus[focusSide] = {};
          G._aiUltFocus[focusSide][a.i] = { shooter: a.i, id: best.i, t: nowP };
        }
      }
    }
    return { tgt: best, dist: best ? bestRealD : 1e9 };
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
      ammoCost: sh.magPackCost != null ? sh.magPackCost : (sh.ammoCost != null ? sh.ammoCost : 100),
      throwCost: sh.supplyCost != null ? sh.supplyCost : (sh.throwCost != null ? sh.throwCost : 100),
      armorCost: sh.armorCost != null ? sh.armorCost : 100,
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

    /* 1. 灭火优先：12 米内有敌方活跃火场且身上无烟 -> 买烟雾弹灭火 */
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

  /* AI 积分自动消费决策（节流 0.7~1.0s，玩家与 AI 公平共用三件套 100 积分汇率） */
  /* ---------------- 母体 AI 统一帧入口与模式子体适配器注册表 ----------------
     架构：母体 SKBotBase 负责所有非经典模式 AI 的公共帧前置（冷却推进 + 积分购买 + 难度感知 + 开火原语），
     各模式作为子体只注册一个 think(ctx, a, dt) 钩子承接特化决策（走位/角色/下包/管道/生化等）。
     game.js AI 主循环单点调度：tickCommon → getModeAdapter(mode).think → 回退旧 aiTick。 */
  var MODE_ADAPTERS = Object.create(null);

  function registerModeAdapter(id, adapter) {
    if (!id || !adapter) return null;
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
     1) 统一递减 _aiFireCD / _aiBurstPauseT（各模式 aiTick 不再自行递减，避免重复或漏减）；
     2) 统一触发积分购买 tickWeaponEconAI（内部 0.7~1.0s 节流 + isShopEnabled 门禁）。
     经典推理模式不经过此入口，保持原 aiHuman/aiAlien 逻辑不变。 */
  function tickCommon(ctx, a, dt) {
    if (!a) return null;
    var G = ctx && ctx.G;
    var d = (dt > 0) ? dt : 0.05;
    if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - d);
    if ((a._aiBurstPauseT || 0) > 0) a._aiBurstPauseT = Math.max(0, a._aiBurstPauseT - d);
    if (G && a.alive && !a.downed && !a.detained) {
      tickWeaponEconAI(ctx, a, d);
      /* 高强度 / 终极战术预换弹：脱离交战后弹匣不满且备弹充足时提前换满（与玩家按 R 同规则） */
      if (isTacticalHigh(G, a) && isRifleMode(G) && (a._rifleReloadT || 0) <= 0) {
        var _ultR = isTacticalUltimate(G, a);
        var _nowR = (typeof G.playT === 'number') ? G.playT : 0;
        var _lastEng = (a._aiLastEngageT != null) ? a._aiLastEngageT : -99;
        var _idleNeed = _ultR ? 0.70 : 1.5;
        var _magFrac = _ultR ? 0.58 : 0.35;
        if ((_nowR - _lastEng) > _idleNeed && (a._rifleReserve | 0) > 0) {
          var _econR = global.SKWeaponEcon;
          var _specR = (_econR && typeof _econR.getRifleSpec === 'function') ? (_econR.getRifleSpec(G, a) || {}) : {};
          var _mMaxR = Math.max(2, Number(_specR.magMax) || 20);
          var _magR = a._rifleMag | 0;
          if (_magR > 0 && _magR <= Math.max(1, Math.floor(_mMaxR * _magFrac))) {
            if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
            if (_econR && typeof _econR.startReload === 'function') _econR.startReload(G, a);
          }
        }
      }
    }
    if (a._aiAds) {
      var _adsNow = (G && G.playT != null) ? G.playT : 0;
      var _adsStale = (aiAdsCfg().staleSec != null ? aiAdsCfg().staleSec : 0.4);
      if (!a.alive || a.downed || a.detained ||
          (a._aiAdsTouchT != null && _adsNow - a._aiAdsTouchT > _adsStale)) {
        clearAiAds(a);
      }
    }
    return null;
  }

  /* AI 积分自动购买（统一挂 game.js AI 帧入口，内部 0.7~1.0s 节流）：
     · 严格遵从商城开放开关 isShopEnabled(G)（护送模式与经典推理未开放商城时一律不买）；
     · V4.8 三件套：econ.buyAmmo（两个弹匣 100）/ buySupplies（伤害+战术道具各 +1，100）/ buyArmor（护甲板 +15，最多 2 层，100），
       与玩家同价同规则；选品由 SKAiTactics.chooseShopAction 按缺弹 / 缺道具 / 护甲层数 / 职责 / 敌方火圈加权，
       不再固定顺序买弹；保护期（复活未开火）还会按当前态势即时换包（同人类 B 键切包规则）。 */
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

    /* 保护期内（复活未开火）按当前态势即时换包：与人类按 B 切包同规则（initAgent 重刷弹药，保留积分/护甲） */
    var tactMod = global.SKAiTactics;
    if (tactMod && typeof tactMod.maybeSwapBag === 'function') {
      try { if (tactMod.maybeSwapBag(G, a)) return { action: 'swapbag', res: { ok: true } }; } catch (e) {}
    }

    var cfg = weaponEconCfg();
    var ecRead = (global.SKWeaponEcon && typeof econ.getConfig === 'function') ? (econ.getConfig() || {}) : {};
    var rifleResMax = (ecRead.rifle && ecRead.rifle.reserveMax) || 80;

    /* 模式子体可选特化：adapter.econPolicy 只返回消费阈值偏好（备弹目标 / 补弹线 / 道具上限 / 护甲目标），
       实际选品由 SKAiTactics.chooseShopAction 加权，扣费与发货仍唯一走 econ.buyAmmo / buySupplies / buyArmor。 */
    var policy = null;
    var modeId = G && (G.extMode || (G.bioMode ? 'bio' : (G.brawlMode ? 'brawl' : null)));
    var adapter = (modeId && typeof getModeAdapter === 'function') ? getModeAdapter(modeId) : null;
    if (adapter && typeof adapter.econPolicy === 'function') {
      try { policy = adapter.econPolicy(ctx, a, { reserveMax: rifleResMax, ammoCost: cfg.ammoCost, throwCost: cfg.throwCost, armorCost: cfg.armorCost }) || null; } catch (e) { policy = null; }
    }

    var credits = a._credits | 0;
    var minCost = Math.min(cfg.ammoCost, cfg.throwCost, cfg.armorCost);
    if (credits < minCost) return null;

    var tryAction = function (act) {
      if (!act) return null;
      if (act === 'ammo') {
        if (typeof econ.buyAmmo !== 'function') return null;
        var rA = econ.buyAmmo(G, a);
        return (rA && rA.ok) ? { action: 'ammo', res: rA } : null;
      }
      if (act === 'supplies') {
        if (typeof econ.buySupplies !== 'function') return null;
        var rS = econ.buySupplies(G, a);
        return (rS && rS.ok) ? { action: 'supplies', res: rS } : null;
      }
      if (act === 'armor') {
        if (typeof econ.buyArmor !== 'function') return null;
        var rR = econ.buyArmor(G, a);
        return (rR && rR.ok) ? { action: 'armor', res: rR } : null;
      }
      return null;
    };

    var pickAct = (tactMod && typeof tactMod.chooseShopAction === 'function')
      ? tactMod.chooseShopAction(G, a, policy) : null;
    var out = tryAction(pickAct);
    if (out) return out;
    /* 选中项临时不可买（如刚好满了/并发消耗）→ 顺延尝试其余两件，避免整拍空过 */
    var fallbackOrder = ['ammo', 'supplies', 'armor'];
    for (var fi = 0; fi < fallbackOrder.length; fi++) {
      if (fallbackOrder[fi] === pickAct) continue;
      out = tryAction(fallbackOrder[fi]);
      if (out) return out;
    }
    return null;
  }

  /* 估算 AI 当前剩余寻路距离（上限采样前 12 个路点，零分配、O(1)） */
  function _remainingPathDist(a) {
    if (!a || !Array.isArray(a.path) || !a.path.length) return 0;
    var sum = 0;
    var px = a.x, py = a.y;
    var lim = Math.min(a.path.length, 12);
    for (var i = 0; i < lim; i++) {
      var pt = a.path[i];
      if (!pt) break;
      var nx = pt[0], ny = pt[1];
      sum += Math.hypot(nx - px, ny - py);
      px = nx; py = ny;
    }
    return sum;
  }

  /* 手枪机动策略（持手枪 +0.8 m/s 移速增益 → 脱战转点 / 躲雷撤离 / 重枪跑图 / 生化守卫拉扯）：
     - 全四档（low / medium / high / ultimate）均享受手枪跑图策略红利，按档位分级触发积极度；
     - 终极档在爆破/据点/护送/生化中吃满重枪（LMG/步枪）跑图红利，遇敌零延迟秒切主枪。 */
  function shouldUsePistolMobility(ctx, a, tgt, nowW) {
    var G = ctx && ctx.G;
    if (!G || !a || G._disablePistolMobility || global._SK_DISABLE_PISTOL_MOBILITY) return false;
    var disSide = G._disablePistolMobilitySide || global._SK_DISABLE_PISTOL_MOBILITY_SIDE;
    if (disSide && (a.alien ? 'alien' : 'human') === disSide) return false;
    var econ = global.SKWeaponEcon;
    if (!econ || (typeof econ.isBioHero === 'function' && econ.isBioHero(G, a))) return false;
    if ((a._rifleReloadT || 0) > 0) return false;

    /* 校验副手枪移速确实高于当前主武器 */
    var cfg = (typeof econ.getConfig === 'function') ? econ.getConfig() : null;
    var primSpec = (typeof econ.getRifleSpec === 'function') ? econ.getRifleSpec(G, a) : null;
    var secId = (typeof econ.getSecondaryId === 'function') ? econ.getSecondaryId(G, a) : (a._secondaryId || 'pistol');
    var secSpec = (cfg && cfg.secondaries && cfg.secondaries[secId]) || (cfg && cfg.pistol) || null;
    var primDelta = primSpec ? (Number(primSpec.moveSpeedDelta) || 0) : 0;
    var secDelta = secSpec ? (Number(secSpec.moveSpeedDelta) || 0) : 0;
    var speedGain = secDelta - primDelta;
    if (!(speedGain > 0.1)) return false;

    var isUlt = isTacticalUltimate(G, a);
    var isHigh = isTacticalHigh(G, a);
    var diffP = getDiffProfile(G, a);
    var isLow = !!(diffP && diffP.label === '低');
    var isDemo = (G.extMode === 'demolition');
    var isEscort = (G.extMode === 'escort');
    var isBrawlBio = !!G.brawlMode;
    var dodgingBlast = !!(a._covPhase === 'blast' || (a._nadeDodgePt && (a._nadeDodgeT || 0) > 0.08));
    var brawlFlee = !!(isBrawlBio && ctx && ctx._brawlFleeing);

    /* 有可见敌人：非终极绝不切手枪（生化/守卫纯拉扯逃命除外）；终极仅在躲雷撤离或生化/守卫拉扯逃跑时加速 */
    if (tgt) {
      if (brawlFlee && !a._aiAds) return true;
      if (isUlt && dodgingBlast && !a._aiAds && !isEscort) return true;
      return false;
    }

    /* 近期受袭警报：切回主枪戒备（终极躲雷/生化拉扯除外；护送贴车交火密，适当延长警戒窗口） */
    var alertWin = isDemo
      ? (isUlt ? 1.05 : (isHigh ? 1.45 : 1.75))
      : (isEscort
        ? (isUlt ? 1.85 : (isHigh ? 2.15 : 2.45))
        : (isUlt ? 1.25 : (isHigh ? 1.75 : 2.10)));
    var alertHot = !!(a._aiAlert && (nowW - (a._aiAlert.t || -99)) < alertWin);
    if (alertHot && !(isUlt && dodgingBlast && !isEscort) && !brawlFlee) return false;

    var remDist = _remainingPathDist(a);
    var inPistolRun = (a._weaponSlot === 2 && a._aiPistolRun === true);
    if (brawlFlee && remDist >= 1.5) return true;

    var enterD, exitD, minOut;
    if (isUlt) {
      if (dodgingBlast && remDist >= (isEscort ? 2.6 : 1.2)) return true;
      var outSec = nowW - (a._aiLastCombatT || -99);
      var hpPair = _readHpPair(a);
      /* 残血脱战快撤：优先用手枪移速脱离危险区回掩体/医疗光环（护送需明确脱战且长距离才切） */
      if (hpPair.frac < (isDemo ? 0.48 : 0.44) && outSec > (isEscort ? 0.95 : 0.30) && remDist >= (isEscort ? 4.8 : 2.0)) return true;
      if (isDemo) {
        enterD = speedGain >= 1.15 ? 2.2 : (speedGain >= 0.75 ? 3.0 : 4.4);
        exitD  = speedGain >= 1.15 ? 1.1 : (speedGain >= 0.75 ? 1.5 : 2.1);
        minOut = speedGain >= 1.15 ? 0.35 : (speedGain >= 0.75 ? 0.45 : 0.65);
      } else if (isBrawlBio) {
        enterD = speedGain >= 1.15 ? 2.2 : (speedGain >= 0.75 ? 2.8 : 4.2);
        exitD  = speedGain >= 1.15 ? 1.1 : (speedGain >= 0.75 ? 1.4 : 2.0);
        minOut = speedGain >= 1.15 ? 0.30 : (speedGain >= 0.75 ? 0.40 : 0.60);
      } else if (isEscort) {
        /* 护送模式：贴车高密度交火，收紧切手枪阈值，仅在长距离返场/转点且明确脱战后切手枪 */
        enterD = speedGain >= 1.15 ? 5.8 : (speedGain >= 0.75 ? 7.6 : 9.8);
        exitD  = speedGain >= 1.15 ? 2.8 : (speedGain >= 0.75 ? 3.8 : 4.8);
        minOut = speedGain >= 1.15 ? 1.15 : (speedGain >= 0.75 ? 1.45 : 1.80);
      } else {
        /* 热点争夺：LMG（speedGain=1.6）更积极切手枪抵消慢腿，步枪中长距转点切手枪 */
        enterD = speedGain >= 1.15 ? 3.8 : (speedGain >= 0.75 ? 5.2 : 7.0);
        exitD  = speedGain >= 1.15 ? 1.8 : (speedGain >= 0.75 ? 2.4 : 3.2);
        minOut = speedGain >= 1.15 ? 0.60 : (speedGain >= 0.75 ? 0.80 : 1.00);
      }
      if (outSec < minOut) return false;
      if (inPistolRun) {
        if ((nowW - (a._aiPistolRunT || -99)) < 0.35 && remDist >= (isEscort ? 2.4 : 1.1)) return true;
        return remDist >= exitD;
      }
      return remDist >= enterD;
    }

    var outSecN = nowW - (a._aiLastCombatT || -99);
    if (isHigh) {
      if (isDemo || isBrawlBio) {
        if (outSecN < 0.80) return false;
        return inPistolRun ? (remDist >= 1.9) : (remDist >= 3.8);
      }
      if (isEscort) {
        if (outSecN < 1.65) return false;
        var ehEnter = speedGain >= 1.15 ? 6.8 : 8.5;
        var ehExit  = speedGain >= 1.15 ? 3.4 : 4.2;
        return inPistolRun ? (remDist >= ehExit) : (remDist >= ehEnter);
      }
      if (outSecN < 1.25) return false;
      var hEnter = speedGain >= 1.15 ? 5.0 : 6.5;
      var hExit  = speedGain >= 1.15 ? 2.4 : 3.2;
      return inPistolRun ? (remDist >= hExit) : (remDist >= hEnter);
    }

    /* 中档 / 低档共享手枪跑图策略红利（分层阈值：中档比低档略更积极；护送更保守） */
    var minOutML = isEscort ? (isLow ? 1.85 : 1.55) : (isLow ? 1.35 : 1.05);
    if (outSecN < minOutML) return false;
    if (isDemo || isBrawlBio) {
      var mlEnterD = isLow ? 5.6 : 4.6;
      var mlExitD  = isLow ? 2.8 : 2.3;
      return inPistolRun ? (remDist >= mlExitD) : (remDist >= mlEnterD);
    }
    var mlEnterO = isEscort
      ? (isLow ? (speedGain >= 1.15 ? 8.6 : 10.0) : (speedGain >= 1.15 ? 7.6 : 9.0))
      : (isLow ? (speedGain >= 1.15 ? 6.8 : 8.2) : (speedGain >= 1.15 ? 5.8 : 7.2));
    var mlExitO  = isEscort ? (isLow ? 4.4 : 3.8) : (isLow ? 3.6 : 3.0);
    return inPistolRun ? (remDist >= mlExitO) : (remDist >= mlEnterO);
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
    var isUltW = isTacticalUltimate(G, a);
    var isHighW = isTacticalHigh(G, a);
    /* 新数值手枪红利（沙鹰 0-7.5m 满伤 35×8 发，左轮 0-8m 满伤 55×5 发）：
       主武器换弹/空匣时，近中距直接切手枪反打收割（尤其 LMG 3.4s 长换弹） */
    var pistolCloseR = isUltW ? ((a._primaryId === 'lmg') ? 8.5 : 7.5) : (isHighW ? 6.5 : 5.8);
    var closeEnemy = !!(tgt && d < pistolCloseR);
    var finishPistol = false;
    if (!closeEnemy && tgt && pistol > 0) {
      var finDist = isUltW ? 11.5 : (isHighW ? 9.0 : 7.2);
      var finHp = isUltW ? 72 : (isHighW ? 48 : 35);
      if (d < finDist && canReadEnemyState(ctx, a, tgt)) {
        var tPair = _readHpPair(tgt);
        if ((tPair.hp + (tgt._armorHp | 0)) <= finHp) finishPistol = true;
      }
    }

    /* 1. 正在换弹中：近身危急或残血斩杀且副手枪有弹立刻切手枪补刀，否则缩掩体等换弹 */
    if (reloading) {
      if ((closeEnemy || finishPistol) && pistol > 0) {
        if (a._weaponSlot !== 2) switchAgentSlot(G, a, 2);
        return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
      }
      if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
      return { rifleMode: true, slot: 1, reloading: true, needsCover: true, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
    }

    var nowW = (G && G.playT != null) ? G.playT : 0;
    if (tgt) a._aiLastCombatT = nowW;
    /* 2. 步枪弹匣有弹：换弹完成或脱离近身危急后自动切回主步枪；
          终极档真正脱战（>2.2s 无可见目标）且弹匣 <=35% 时才安全战术换弹，绝不在对枪掩体闪烁间误换弹送头；
          脱战长距离赶路 / 躲雷撤离时，高/终极按手枪 +1.0 m/s 移速策略切 2 号位提速 */
    if (mag > 0) {
      if (!tgt && res > 0 && isTacticalUltimate(G, a) && (nowW - (a._aiLastCombatT || -99)) > 2.2 && econ && typeof econ.startReload === 'function') {
        var rSpecU = (typeof econ.getRifleSpec === 'function') ? econ.getRifleSpec(G, a) : null;
        var mMaxU = (rSpecU && rSpecU.magMax > 0) ? rSpecU.magMax : 20;
        if (mag <= Math.floor(mMaxU * 0.35)) {
          a._aiPistolRun = false;
          if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
          econ.startReload(G, a);
          return { rifleMode: true, slot: 1, reloading: true, needsCover: false, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
        }
      }
      if (shouldUsePistolMobility(ctx, a, tgt, nowW)) {
        if (!a._aiPistolRun) a._aiPistolRunT = nowW;
        a._aiPistolRun = true;
        a._aiAds = false;
        if (a._weaponSlot !== 2) switchAgentSlot(G, a, 2);
        return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: false, pistolRun: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
      }
      a._aiPistolRun = false;
      if (a._weaponSlot !== 1) switchAgentSlot(G, a, 1);
      return { rifleMode: true, slot: 1, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.rifleInterval, outOfAmmo: false };
    }
    a._aiPistolRun = false;

    /* 3. 步枪弹匣打空（mag <= 0） */
    if ((closeEnemy || finishPistol) && pistol > 0) {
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
    backTurnMin: 0.22, backTurnMax: 0.28,
    alertReactMin: 0.28, alertReactMax: 0.48, alertErrMul: 1.0,
    alertAssault: 2, alertBlind: 3, alertBlindSpreadMul: 1.0
  };

  function normAiDiffKey(v) {
    return (v === 'low' || v === 'medium' || v === 'high' || v === 'ultimate') ? v : 'low';
  }

  var _aiDiffCache = { ally: '', enemy: '', ts: -1e9 };
  function readAiDiffSetting(kind) {
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if ((kind === 'ally' || kind === 'enemy') && _aiDiffCache[kind] && (now - _aiDiffCache.ts) < 250) {
      return kind === 'ally' ? _aiDiffCache.ally : _aiDiffCache.enemy;
    }
    var skey = kind === 'ally' ? 'allyAiDiff' : 'enemyAiDiff';
    var result = _readAiDiffSettingUncached(kind, skey);
    if (kind === 'ally') _aiDiffCache.ally = result; else _aiDiffCache.enemy = result;
    _aiDiffCache.ts = now;
    return result;
  }
  function _readAiDiffSettingUncached(kind, key) {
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
    return 'low';
  }

  /* 敌我档位归属：旁观/混战/无玩家视角统一用 enemyAiDiff；否则同阵营（a.alien === G.me.alien）用 allyAiDiff，敌方用 enemyAiDiff。
     支持无头对战基准注入 G._teamDiffOverride = { human: keyOrObj, alien: keyOrObj }（正常对局未设置时零开销跳过）。 */
  function getDiffProfile(G, a) {
    var table = global.SKSanity && global.SKSanity.AI_DIFFICULTY;
    var ovMap = (G && G._teamDiffOverride) || global._SK_TEAM_DIFF_OVERRIDE;
    if (ovMap && a) {
      var ov = a.alien ? ovMap.alien : ovMap.human;
      if (ov) {
        if (typeof ov === 'object') return ov;
        if (table && table[ov]) return table[ov];
      }
    }
    var key;
    if (!G || G.spectMode || !G.me || G.ffaMode || !a) {
      key = readAiDiffSetting('enemy');
    } else {
      key = (!!a.alien === !!G.me.alien) ? readAiDiffSetting('ally') : readAiDiffSetting('enemy');
    }
    return (table && (table[key] || table.medium)) || DEFAULT_MEDIUM_PROFILE;
  }

  /* 高强度战术脑开关：high 与 ultimate 档开启（基准对比中可通过 diff.tacticalBrain = false 精准隔离） */
  function isTacticalHigh(G, a) {
    if (!a) return false;
    var diff = getDiffProfile(G, a);
    if (!diff) return false;
    if (diff.tacticalBrain === false) return false;
    return diff.tacticalBrain === true || diff.ultimateBrain === true || diff.label === '高' || diff.label === '终极';
  }

  /* 终极战术脑开关：仅 ultimate 档开启（零改数值/零透视，纯算法协同/急停稳枪/威胁场走位） */
  function isTacticalUltimate(G, a) {
    if (!a) return false;
    var diff = getDiffProfile(G, a);
    if (!diff) return false;
    if (diff.ultimateBrain === false) return false;
    return diff.ultimateBrain === true || diff.label === '终极';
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
    } else if (target && isTacticalHigh(G, shooter)) {
      /* 高强度 / 终极弹道拦截预判（零改数值、仅基于目标当前合法可见轨迹与真实弹速）：
         终极档额外引入近 3 帧速度滤波与变向抑制（匀速取 0.98 精确拦截，急变向平滑衰减防过冲） */
      var isUltA = isTacticalUltimate(G, shooter);
      var distP = Math.hypot(target.x - shooter.x, target.y - shooter.y);
      if (distP > (isUltA ? 1.4 : 1.8)) {
        var vx = Number(target._vx) || 0, vy = Number(target._vy) || 0;
        var turnDamp = 1.0;
        if (Array.isArray(target._posHist) && target._posHist.length >= 2) {
          var hLen = target._posHist.length;
          var h1 = target._posHist[hLen - 1];
          var h0 = target._posHist[hLen - 2];
          var hdt = (h1 && h0) ? (h1.t - h0.t) : 0;
          if (hdt > 0.008 && hdt < 0.35) {
            var hvx = (h1.x - h0.x) / hdt, hvy = (h1.y - h0.y) / hdt;
            if (isUltA) {
              vx = hvx; vy = hvy;
              if (hLen >= 3) {
                var hPrev = target._posHist[hLen - 3];
                var hdt0 = (h0 && hPrev) ? (h0.t - hPrev.t) : 0;
                if (hdt0 > 0.008 && hdt0 < 0.35) {
                  var pvx = (h0.x - hPrev.x) / hdt0, pvy = (h0.y - hPrev.y) / hdt0;
                  var sp1 = Math.hypot(hvx, hvy), sp0 = Math.hypot(pvx, pvy);
                  if (sp1 > 0.2 && sp0 > 0.2) {
                    var cosTurn = (hvx * pvx + hvy * pvy) / (sp1 * sp0);
                    if (cosTurn < 0.5) turnDamp = 0.58;
                    else if (cosTurn < 0.85) turnDamp = 0.80;
                  }
                }
              }
            } else if (Math.hypot(vx, vy) < 0.05) {
              vx = hvx; vy = hvy;
            }
          }
        }
        var spdT = Math.hypot(vx, vy);
        if (spdT > 0.20) {
          if (spdT > 6.5) { vx = vx / spdT * 6.5; vy = vy / spdT * 6.5; }
          var bSpd = 42;
          var econP = global.SKWeaponEcon;
          if (econP && typeof econP.getBallisticProfile === 'function') {
            var profP = econP.getBallisticProfile(G, shooter);
            if (profP && profP.bulletSpeed > 5) bSpd = profP.bulletSpeed;
          }
          var tFlight = Math.min(0.32, distP / bSpd);
          var leadK = isUltA ? (0.98 * turnDamp) : 0.85;
          var px = target.x + vx * tFlight * leadK;
          var py = target.y + vy * tFlight * leadK;
          var M0 = (G && G.M) || global.SKMapData || null;
          if (coverBlocksSeg(shooter.x, shooter.y, px, py, coverCfg().rayPad, M0)) {
            px = target.x + vx * tFlight * 0.4;
            py = target.y + vy * tFlight * 0.4;
          }
          if (!coverBlocksSeg(shooter.x, shooter.y, px, py, coverCfg().rayPad, M0)) {
            ang = Math.atan2(py - shooter.y, px - shooter.x);
          }
        }
      }
    }
    return { ang: ang, diff: diff, noHead: !diff.allowHeadshot };
  }

  /* ---------------- AI 开镜（ADS）试点（2026-12-31，真源 SKSanity.AI_ADS） ----------------
     · 仅远距离触发：步枪 > 7 米 / 手枪 > 5 米；
     · 开镜期间 a._ads = a._aiAds = true：移速 ×0.78（game.js getMoveSpeed 统一生效，-22%），
       散布在 SKWeaponEcon.getCurrentScatter 中按 AI 专属 ×0.5 削减（不套用玩家 0.28 收束与增长折扣）；
     · 决策门槛：按 rollIntervalSec 周期掷 enterChance，命中后保持 holdMin~holdMax 秒，
       长期开镜时间占比约 14%（目标 10%~20%）；近距离/换弹/脱战自动退出。 */
  function aiAdsCfg() {
    var C = (global.SKSanity && global.SKSanity.AI_ADS) || null;
    return C || {
      rifleMinDist: 7.0, pistolMinDist: 5.0, spreadMul: 0.5, moveMul: 0.78,
      rollIntervalSec: 2.0, enterChance: 0.30, holdMinSec: 0.8, holdMaxSec: 1.4,
      exitHysteresis: 1.0, staleSec: 0.4
    };
  }

  function clearAiAds(a) {
    if (!a) return;
    if (a._aiAds) {
      a._aiAds = false;
      a._ads = false;
    }
    a._aiAdsTouchT = null;
  }

  function updateAiAds(G, a, dist, slot) {
    if (!a) return false;
    var C = aiAdsCfg();
    var now = (G && G.playT != null) ? G.playT : 0;
    if (isTacticalUltimate(G, a)) {
      /* 终极武器感知确定性 ADS：DMR(0.06)/LMG(0.26) 几乎全程吃满散布折减；
         SMG/霰弹绝不开镜保留跑打机动；步枪/手枪中远距开镜、近距满速横移躲弹 */
      var widU = (slot === 2) ? ((a._secondaryId) || 'pistol') : (a._primaryId || 'rifle');
      var hpLowU = _readHpPair(a).frac < 0.28;
      var dodgingU = (a._dodgeT || 0) > 0;
      if (widU === 'shotgun' || widU === 'smg' || hpLowU || dodgingU) { clearAiAds(a); return false; }
      var thU = (widU === 'dmr') ? 3.2 : ((widU === 'lmg') ? 3.5 : ((widU === 'pistol' || widU === 'revolver') ? 4.5 : 4.8));
      var exitU = Math.max(2.2, thU - 0.8);
      if (a._aiAds) {
        a._aiAdsTouchT = now;
        if (dist < exitU) { clearAiAds(a); return false; }
        a._aiAdsUntil = now + 2.2;
        return true;
      }
      if (dist < thU) return false;
      a._aiAds = true; a._ads = true;
      a._aiAdsUntil = now + 2.2;
      a._aiAdsTouchT = now;
      return true;
    }
    if (isTacticalHigh(G, a)) {
      /* 高强度武器感知主动开镜：尊重 AI_ADS.forWeapon(wid) 性格与原版移速/散布倍率，零数值改动 */
      var wid = (slot === 2) ? ((a._secondaryId) || 'pistol') : (a._primaryId || 'rifle');
      var wCfg = (typeof C.forWeapon === 'function') ? C.forWeapon(wid) : { minDist: (slot === 2 ? C.pistolMinDist : C.rifleMinDist), enterChance: C.enterChance };
      var hpLow = _readHpPair(a).frac < 0.35;
      var dodging = (a._dodgeT || 0) > 0;
      if (wid === 'shotgun' || wid === 'smg' || hpLow || dodging) {
        clearAiAds(a);
        return false;
      }
      var thW = (wid === 'dmr') ? 6.0 : ((wid === 'lmg') ? 5.8 : ((wid === 'pistol' || wid === 'revolver') ? 5.0 : 6.8));
      var exitTh = thW - (C.exitHysteresis || 1.0);
      if (a._aiAds) {
        a._aiAdsTouchT = now;
        if (dist < exitTh) { clearAiAds(a); return false; }
        /* DMR / LMG 只要在架枪距离内持续保持开镜；步枪/手枪维持至窗口结束 */
        if (wid === 'dmr' || wid === 'lmg' || now < (a._aiAdsUntil || 0)) return true;
        clearAiAds(a);
      }
      if (dist < thW) return false;
      if (wid === 'dmr' || wid === 'lmg') {
        a._aiAds = true; a._ads = true;
        a._aiAdsUntil = now + 2.5;
        a._aiAdsTouchT = now;
        return true;
      }
      if (a._aiAdsNextT == null || now >= a._aiAdsNextT) {
        a._aiAdsNextT = now + 0.9;
        if (Math.random() < 0.82) {
          a._aiAds = true; a._ads = true;
          a._aiAdsUntil = now + 1.5 + Math.random() * 0.7;
          a._aiAdsTouchT = now;
          a._aiAdsNextT = a._aiAdsUntil + 0.5;
          return true;
        }
      }
      return false;
    }
    var th = (slot === 2) ? C.pistolMinDist : C.rifleMinDist;
    if (a._aiAds) {
      a._aiAdsTouchT = now;
      if (dist < th - (C.exitHysteresis || 0) || now >= (a._aiAdsUntil || 0)) {
        clearAiAds(a);
      } else {
        return true;
      }
    }
    if (dist <= th) return false;
    if (a._aiAdsNextT == null) {
      a._aiAdsNextT = now + (C.rollIntervalSec || 2.0) * (0.5 + Math.random() * 0.5);
    }
    if (now < a._aiAdsNextT) return false;
    a._aiAdsNextT = now + (C.rollIntervalSec || 2.0);
    if (Math.random() < (C.enterChance != null ? C.enterChance : 0.30)) {
      var hMin = C.holdMinSec != null ? C.holdMinSec : 0.8;
      var hMax = C.holdMaxSec != null ? C.holdMaxSec : 1.4;
      var hold = hMin + Math.random() * Math.max(0, hMax - hMin);
      a._aiAds = true;
      a._ads = true;
      a._aiAdsUntil = now + hold;
      a._aiAdsTouchT = now;
      a._aiAdsNextT = a._aiAdsUntil + (C.rollIntervalSec || 2.0);
      return true;
    }
    return false;
  }

  /* 边移动边射击（2026-12-31）：交火/开火期间保持稳定侧移与距离拉扯，替代原地站桩。
     · 方向每 1.05~1.70s 才切换一次，目标点取 1.45 米（带 0.9 米回退），避免逐帧改目标导致抖动；
     · 支持 anchor（围绕点位/队友限半径）、stayFn、prefMin/prefMax 距离带；
     · 走 pathTo + stepMove，与玩家同源移动/碰撞，不改任何伤害与散布规则。 */
  function combatFootwork(ctx, a, tgt, dist, dt, opts) {
    if (!a || !tgt || !ctx || !ctx.stepMove || !ctx.moveSpeed) return false;
    opts = opts || {};
    var dSec = dt > 0 ? dt : 0.05;
    var G = ctx.G;
    var now = (G && G.playT != null) ? G.playT : 0;
    var cfgC = coverCfg();
    var rPad = cfgC.agentRadius;
    var anchor = opts.anchor || null;
    var stayFn = opts.stayFn || null;
    var prefMin = opts.prefMin != null ? opts.prefMin : 4.0;
    var prefMax = opts.prefMax != null ? opts.prefMax : 7.2;
    var tacUltF = isTacticalUltimate(G, a);
    if (isTacticalHigh(G, a)) {
      var wb = _weaponRangeBand(a);
      prefMin = wb.min;
      prefMax = wb.max;
    }
    /* 终极反预判急变向横移 + 残血换血止损：
       严禁在敌方火力下原地站桩吃满弹匣；血量落后时主动拉扯止损，由满血队友接管枪线 */
    var ultKiteBack = false;
    if (tacUltF && !tgt._isVip && !(G && G.extMode === 'escort' && !a.alien)) {
      /* FIX-04 反透视：自身血量恒可读；敌方血量仅在当前无遮挡可见（canReadEnemyState）时才读取，
         不可见时按「未知」保守处理——自身残血即拉扯止损，不隔墙比较敌方血量 */
      var selfHpF = _readHpPair(a);
      if (selfHpF.frac < 0.40) {
        var tgtKnownF = canReadEnemyState(ctx, a, tgt);
        var tgtHpF = tgtKnownF ? _readHpPair(tgt) : null;
        if (!tgtKnownF || (tgtHpF.frac - selfHpF.frac) >= 0.22) {
          ultKiteBack = true;
          prefMin = Math.max(prefMin, 6.2);
          prefMax = Math.max(prefMax, 9.6);
        }
      }
    }
    var radius = opts.radius != null ? opts.radius : 1.45;
    var spMul = opts.speedMul != null ? opts.speedMul : 0.92;
    var okPt = function (x, y) {
      if (isNaN(x) || isNaN(y)) return false;
      if (ctx.free && !ctx.free(x, y)) return false;
      if (pointInCorrWall(x, y, rPad)) return false;
      if (stayFn && !stayFn(x, y)) return false;
      if (anchor && anchor.x != null) {
        var maxR = anchor.maxR != null ? anchor.maxR : 6.0;
        if (Math.hypot(x - anchor.x, y - anchor.y) > maxR) return false;
      }
      return true;
    };
    var goal = a._cfGoal;
    var aliveGoal = !!(goal && now < (goal.until || 0) && Math.hypot(goal.x - a.x, goal.y - a.y) > 0.35 && okPt(goal.x, goal.y));
    if (!aliveGoal) {
      if (!(a._cfDirUntil > now)) {
        a._cfDir = -(a._cfDir || 1);
        a._cfDirUntil = now + (tacUltF ? (0.32 + Math.random() * 0.20) : (1.05 + Math.random() * 0.65));
      }
      var away = Math.atan2(a.y - tgt.y, a.x - tgt.x);
      var toT = Math.atan2(tgt.y - a.y, tgt.x - a.x);
      var dirs = [];
      if (dist < prefMin) { dirs.push(away, away + 0.7 * a._cfDir, away - 0.7 * a._cfDir); }
      else if (dist > prefMax) { dirs.push(toT, toT + 0.6 * a._cfDir, toT - 0.6 * a._cfDir); }
      else { dirs.push(away + 1.30 * a._cfDir, away - 1.30 * a._cfDir, away + 0.75 * a._cfDir, away - 0.75 * a._cfDir); }
      if (tacUltF) dirs.push(away + 1.57, away - 1.57, away);
      /* 兜底：若锚点边缘候选都不可用，朝锚点中心回缩一小步，避免原地停住 */
      if (anchor && anchor.x != null) dirs.push(Math.atan2(anchor.y - a.y, anchor.x - a.x));
      var picked = null;
      if (tacUltF) {
        /* 终极威胁场候选打分：惩罚暴露给 >=2 名可见敌人的交叉火力点、避火圈、保射程带与主目标直通线 */
        var bestCandSc = 1e9;
        var poolsC = G && G.modeState && G.modeState.firePools;
        var prefMid = (prefMin + prefMax) * 0.5;
        for (var diU = 0; diU < dirs.length; diU++) {
          var angU = dirs[diU];
          var cxU = a.x + Math.cos(angU) * radius, cyU = a.y + Math.sin(angU) * radius;
          if (!okPt(cxU, cyU) || corrSegHits(a.x, a.y, cxU, cyU, rPad)) {
            cxU = a.x + Math.cos(angU) * (radius * 0.62);
            cyU = a.y + Math.sin(angU) * (radius * 0.62);
            if (!okPt(cxU, cyU) || corrSegHits(a.x, a.y, cxU, cyU, rPad)) continue;
          }
          var dTgtU = Math.hypot(cxU - tgt.x, cyU - tgt.y);
          var cSc = Math.abs(dTgtU - prefMid) * 0.65;
          if (ultKiteBack) {
            /* 残血止损：强烈偏好拉远 + 借掩体避开交火，避免硬刚送头 */
            if (dTgtU < dist) cSc += 3.5;
            if (coverBlocksSeg(cxU, cyU, tgt.x, tgt.y, cfgC.rayPad, ctx.M)) cSc -= 1.8;
          } else if (coverBlocksSeg(cxU, cyU, tgt.x, tgt.y, cfgC.rayPad, ctx.M)) {
            cSc += 2.2;
          }
          /* 统计在该点暴露给多少名可见敌人：>=2 严重惩罚（切 1v1 枪线） */
          var exposedCnt = 0;
          if (G && Array.isArray(G.agents)) {
            for (var eiU = 0; eiU < G.agents.length; eiU++) {
              var ebU = G.agents[eiU];
              if (!ebU || ebU === a || !ebU.alive || ebU.downed) continue;
              if (ctx.isHostile ? !ctx.isHostile(a, ebU) : (!!ebU.alien === !!a.alien)) continue;
              if (Math.hypot(ebU.x - cxU, ebU.y - cyU) > 11.5) continue;
              if (ctx.losNow && !ctx.losNow(cxU, cyU, ebU.x, ebU.y)) continue;
              if (!coverBlocksSeg(cxU, cyU, ebU.x, ebU.y, cfgC.rayPad, ctx.M)) exposedCnt++;
            }
          }
          if (exposedCnt >= 2) cSc += (exposedCnt - 1) * 5.8;
          if (Array.isArray(poolsC)) {
            for (var piU = 0; piU < poolsC.length; piU++) {
              var fpU = poolsC[piU];
              if (fpU && (fpU.t == null || fpU.t > 0) && !!fpU.alien !== !!a.alien && Math.hypot(fpU.x - cxU, fpU.y - cyU) < (fpU.r || 2.2) + 0.7) {
                cSc += 12.0;
              }
            }
          }
          if (cSc < bestCandSc) {
            bestCandSc = cSc;
            picked = { x: cxU, y: cyU, until: now + 0.38 + Math.random() * 0.18 };
          }
        }
      } else {
        for (var di = 0; di < dirs.length && !picked; di++) {
          var ang = dirs[di];
          for (var ri = 0; ri < 3; ri++) {
            var rr = radius * (ri === 0 ? 1.0 : (ri === 1 ? 0.62 : 0.38));
            var cx = a.x + Math.cos(ang) * rr, cy = a.y + Math.sin(ang) * rr;
            if (!okPt(cx, cy)) continue;
            if (corrSegHits(a.x, a.y, cx, cy, rPad)) continue;
            picked = { x: cx, y: cy, until: now + 0.85 + Math.random() * 0.45 };
            break;
          }
        }
      }
      if (!picked) { a._cfGoal = null; return false; }
      a._cfGoal = picked;
      goal = picked;
    }
    pathTo(ctx, a, goal.x, goal.y, opts.pathCD != null ? opts.pathCD : 0.35);
    ctx.stepMove(a, dSec, ctx.moveSpeed(a) * spMul);
    return true;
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
      /* AI 开镜试点：仅在可开火且远距时按决策门槛进入；换弹/空匣/掩体后撤时立刻退出 */
      if (!ws || !ws.canFire || ws.needsCover || ws.reloading) clearAiAds(a);
      else updateAiAds(G, a, dist, ws.slot || 1);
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
      var rangedMax = (opts.rangedMax != null) ? opts.rangedMax : Math.min(10.0, Math.max(fireRange, ws.slot === 1 ? 10.0 : 8.5));
      if (ws.canFire && dist <= rangedMax && (a._aiFireCD || 0) <= 0 && ctx.fireShot) {
        /* 终极档禁打无敌保护期：目标处于 1.5s 复活保护时停火省弹，绝不白白打空弹匣 */
        if (isTacticalUltimate(G, a) && ((tgt._extInvulnT || 0) > 0.08 || (tgt._brawlInvulnT || 0) > 0.08)) {
          return 'none';
        }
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
        /* 弹道被走廊 OBB 掩体或实体掩体遮挡：禁止对墙空射，先向掩体开放通道侧探头 0.85~1.4 米 */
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
    /* 枪声走局内音频实例 ctx.SND（BUG-06：原 global.SKSound 全仓不存在，AI 对射永久静音） */
    var snd = ctx && ctx.SND;
    if (G && !G.simMode && snd && typeof snd.shot === 'function') {
      var sndRange = (global.SKSanity && global.SKSanity.SOUND && global.SKSanity.SOUND.shotR) || 20;
      var vol = typeof snd.volAt === 'function' ? snd.volAt(a.x, a.y, 0.78, sndRange) : 0.5;
      if (vol > 0.02) snd.shot(vol);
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
    if (pointInCorrWall(px, py, coverCfg().agentRadius)) return -1e9;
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

  /* 直连路径兜底校验（2027-01-01）：A* 失败时不再无条件写 [[tx,ty]]（会直穿墙体/掩体，
     走到薄墙或墙角就顶死原地）；仅当直线全程按角色半径可站时才采用，否则取一个朝目标方向
     1.2m 内可站且直线可达的中继点，实在没有则返回 null 让 AI 等待下次重寻路。 */
  function _directLineOk(ax, ay, bx, by) {
    var geo = global.SKGeo;
    if (!geo || typeof geo.canStand !== 'function') return false;
    var rad = (geo.AGENT_R || 0.30);
    var d = Math.hypot(bx - ax, by - ay);
    if (d < 0.05) return true;
    var n = Math.max(2, Math.ceil(d / 0.12));
    for (var i = 1; i <= n; i++) {
      var t = i / n;
      if (!geo.canStand(ax + (bx - ax) * t, ay + (by - ay) * t, rad)) return false;
    }
    return true;
  }
  function _fallbackPath(a, tx, ty) {
    if (_directLineOk(a.x, a.y, tx, ty)) return [[tx, ty]];
    var geo = global.SKGeo;
    if (!geo || typeof geo.canStand !== 'function') return null;
    var rad = (geo.AGENT_R || 0.30), d = Math.hypot(tx - a.x, ty - a.y) || 1;
    var r = Math.min(d, 1.2), best = null, bestD = 1e9;
    for (var k = 0; k < 16; k++) {
      var th = k * Math.PI / 8;
      var qx = a.x + Math.cos(th) * r, qy = a.y + Math.sin(th) * r;
      if (!geo.canStand(qx, qy, rad)) continue;
      if (!_directLineOk(a.x, a.y, qx, qy)) continue;
      var nd = Math.hypot(tx - qx, ty - qy);
      if (nd < bestD - 0.05) { bestD = nd; best = [qx, qy]; }
    }
    return best ? [best] : null;
  }
  function pathTo(ctx, a, tx, ty, cdSec) {
    if (!a) return;
    /* 监测掩体角点卡死：连续停滞时先插入沿掩体开口侧的脱困中继点并重算 A* */
    if (unstuckFromCover(ctx, a, 0.05, tx, ty)) return;
    /* 直奔单点路径若前方短射线命中走廊 OBB 掩体，立即打破冷却强制重算 A* 绕行 */
    var cfg = coverCfg();
    var forceRepath = false;
    if (a.path && a.path.length) {
      var wp = a.path[0];
      if (wp && corrSegHits(a.x, a.y, wp[0], wp[1], cfg.agentRadius)) {
        forceRepath = true;
      }
    }
    if (forceRepath || (a._pathCD || 0) <= 0 || !a.path || !a.path.length) {
      a._pathCD = cdSec != null ? cdSec : 0.55;
      var finder = (ctx && typeof ctx.findPath === 'function')
        ? ctx.findPath
        : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
      var p = finder ? finder(a.x, a.y, tx, ty) : null;
      if (p && p.length) {
        a.path = p;
      } else if (corrSegHits(a.x, a.y, tx, ty, cfg.agentRadius)) {
        var near = nearestCorrWall(a.x, a.y, 2.8);
        if (near && near.wall) {
          var od = wallOpenDir(near.wall, ctx && ctx.free);
          var sx = a.x + od[0] * 1.1, sy = a.y + od[1] * 1.1;
          if (!ctx || !ctx.free || ctx.free(sx, sy)) {
            a.path = _directLineOk(sx, sy, tx, ty) ? [[sx, sy], [tx, ty]] : [[sx, sy]];
            return;
          }
        }
        a.path = _fallbackPath(a, tx, ty);
      } else {
        a.path = _fallbackPath(a, tx, ty);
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
    var dSec = dt > 0 ? dt : 0.05;
    /* 防抖动（2026-12-31）：一次闪避锁定同一个横向目标点 0.30s，期间不再逐帧重选左右侧 */
    if ((a._dodgeT || 0) > 0) {
      a._dodgeT = Math.max(0, a._dodgeT - dSec);
      if (a._dodgeGoal && Math.hypot(a._dodgeGoal[0] - a.x, a._dodgeGoal[1] - a.y) > 0.35) {
        a.path = [[a._dodgeGoal[0], a._dodgeGoal[1]]];
        a._pathCD = 0.2;
        ctx.stepMove(a, dSec, ctx.moveSpeed(a));
        return true;
      }
      a._dodgeT = 0; a._dodgeGoal = null;
    }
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
    a._dodgeGoal = [tx, ty];
    a._dodgeT = 0.30;
    ctx.stepMove(a, dSec, ctx.moveSpeed(a));
    return true;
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

  global.SKBotBase = {
    profile: profile,
    getDiffProfile: getDiffProfile,
    isTacticalHigh: isTacticalHigh,
    isTacticalUltimate: isTacticalUltimate,
    canReadEnemyState: canReadEnemyState,
    tickAiReaction: tickAiReaction,
    tickBackTurn: tickBackTurn,
    aimTargetAngle: aimTargetAngle,
    engageBot: engageBot,
    tickCommon: tickCommon,
    registerModeAdapter: registerModeAdapter,
    getModeAdapter: getModeAdapter,
    listModeAdapters: listModeAdapters,
    inDarkRoom: inDarkRoom,
    findNearestEnemy: findNearestEnemy,
    updateFacing: updateFacing,
    engage: engage,
    combatFootwork: combatFootwork,
    updateAiAds: updateAiAds,
    clearAiAds: clearAiAds,
    aiAdsCfg: aiAdsCfg,
    nearestDoor: nearestDoor,
    isCrowded: isCrowded,
    scoreSpot: scoreSpot,
    pathTo: pathTo,
    pickBestPipe: pickBestPipe,
    dodgeBullet: dodgeBullet,
    pickCoverPeekSpot: pickCoverPeekSpot,
    pickHalfCoverSpot: pickHalfCoverSpot,
    tickCoverCombat: tickCoverCombat,
    isBulletBlockingCover: isBulletBlockingCover,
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

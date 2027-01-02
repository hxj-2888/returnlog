/* =============================================================
 * SKModes · 暗舱搜打撤（extract）
 * -------------------------------------------------------------
 * 规则：全员互为敌人（FFA），在船舱中搜刮高/中/低价值物资装包，
 *       前往随机撤离舱启动撤离门倒计时并坚守撤离。
 *       击倒对手会掉落其携带的所有物资（高价值掉落箱）。
 * 真源：SKSanity.MODES_EXT.extract
 * ============================================================= */
(function (global) {
  'use strict';

  function getCfg(ctx) {
    return (ctx && ctx.cfg && Object.keys(ctx.cfg).length)
      ? ctx.cfg
      : ((global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.extract) || {
        durSec: 180,
        lootSpawnCount: 18,
        highValueRooms: ['warehouse', 'armory', 'engine'],
        midValueRooms: ['med', 'cam', 'power', 'ecosys'],
        extractRoom: 'transit',
        extractHoldSec: 12,
        extractRadius: 3.2,
        bagCap: 5,
        dropRatioOnDeath: 1.0,
        bulletStart: 3,
        bulletMax: 4,
        bulletRegenSec: 6,
        medStart: 1,
        values: { high: 120, mid: 60, low: 30 }
      });
  }

  function useKey() {
    var isW = !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
    return isW ? 'E' : 'W';
  }

  function shuffleCopy(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function setAiPath(ctx, a, tx, ty) {
    if ((a._extPathCD || 0) > 0 && a.path && a.path.length) return;
    a._extPathCD = 0.55;
    var fp = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && global.SKGeo.astar);
    var p = fp ? fp(a.x, a.y, tx, ty) : null;
    a.path = (p && p.length) ? p : [[tx, ty]];
  }

  function tierMeta(tier, cfg) {
    var vals = (cfg && cfg.values) || { high: 120, mid: 60, low: 30 };
    if (tier === 'high') return { val: vals.high || 120, col: SKPal.sand, label: '高价值' };
    if (tier === 'mid') return { val: vals.mid || 60, col: SKPal.n250, label: '中价值' };
    return { val: vals.low || 30, col: SKPal.n100, label: '普通' };
  }

  function drawRoundRect(c, x, y, w, h, r) {
    var cut = Math.min(4, Math.abs(w) * 0.25, Math.abs(h) * 0.25);
    c.moveTo(x + cut, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w, y + h - cut);
    c.lineTo(x + w - cut, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y + cut);
    c.closePath();
  }

  function startExtractCountdown(ctx, st, actor, cfg) {
    if (!st || !st.extractPt || !actor || st.extractActiveBy != null) return false;
    st.extractActiveBy = actor.i;
    st.extractT = 0;
    var rName = ctx.roomNameById ? ctx.roomNameById(st.extractPt.room) : st.extractPt.room;
    ctx.banner(actor.name + ' 在「' + rName + '」启动了撤离门倒计时（' + (cfg.extractHoldSec || 12) + 's）！', 3.5);
    return true;
  }

  global.SKModes.register('extract', {
    noMeeting: true,

    init: function (ctx, opts) {
      var G = ctx.G;
      var M = ctx.M;
      var cfg = getCfg(ctx);
      var dur = cfg.durSec || 180;

      G.ffaMode = true;
      G.revealAll = false;

      var extractRm = (!cfg.extractRoom || cfg.extractRoom === 'random')
        ? M.rooms[Math.floor(Math.random() * M.rooms.length)]
        : (ctx.roomById(cfg.extractRoom) || M.rooms[0]);
      var ep = ctx.randIn(extractRm);
      var extractPt = { x: ep[0], y: ep[1], room: extractRm.id };

      var st = {
        timeLeft: dur,
        loots: [],
        extractPt: extractPt,
        extractActiveBy: null,
        extractT: 0,
        extractedCount: 0,
        highValTotal: 0
      };
      G.modeState = st;
      G.t = dur;

      // 将 15 名角色分散到各舱室出生
      var rooms = shuffleCopy(M.rooms);
      var bStart = cfg.bulletStart != null ? cfg.bulletStart : 3;
      var mStart = cfg.medStart != null ? cfg.medStart : 1;
      var bRegen = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 6;

      for (var i = 0; i < G.agents.length; i++) {
        var a = G.agents[i];
        var rm = rooms[i % rooms.length];
        var sp = ctx.randIn(rm);
        a.x = sp[0];
        a.y = sp[1];
        a.tasks = [];
        a.tIdx = 0;
        a.alien = false;
        a.knife = 0;
        a.knifeCD = 0;
        a.alive = true;
        a.downed = false;
        a.exiled = false;
        a.detained = false;
        a.detainedT = 0;
        a.ghost = false;
        a.bodyGone = false;
        a.deathCause = null;
        a.killedBy = null;
        a.path = null;
        a.moving = false;
        a.doing = 0;
        a._doing = null;
        a.bullet = bStart;
        a.medkit = mStart;
        a._extHp = cfg.hpStart != null ? cfg.hpStart : 100;
        a._extHpMax = cfg.hpMax != null ? cfg.hpMax : 100;
        a._bagVal = 0;
        a._bagN = 0;
        a._extracted = false;
        a._bRegenT = 0;
        a._extPathCD = 0;
        a._extShootCD = 0;
        a._roamPt = null;
        a._aimAng = Math.random() * Math.PI * 2;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
          global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
        }
      }

      if (G.me) {
        G.aimX = G.me.x + 1;
        G.aimY = G.me.y;
      }

      // 分层生成物资箱：高价值 / 中价值 / 普通（优先经 SKMaps.roomByTag 解析，未命中回退 roomById）
      function resolveRoom(tagOrId) {
        if (!tagOrId) return null;
        if (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') {
          var byTag = global.SKMaps.roomByTag(tagOrId);
          if (byTag) return byTag;
        }
        return ctx.roomById ? ctx.roomById(tagOrId) : null;
      }
      var highIds = cfg.highValueRooms || ['warehouse', 'armory', 'engine'];
      var midIds = cfg.midValueRooms || ['med', 'cam', 'power', 'ecosys'];
      var highRooms = highIds.map(resolveRoom).filter(Boolean);
      var midRooms = midIds.map(resolveRoom).filter(Boolean);
      var specialSet = Object.create(null);
      for (var hi = 0; hi < highRooms.length; hi++) specialSet[highRooms[hi].id] = true;
      for (var mi = 0; mi < midRooms.length; mi++) specialSet[midRooms[mi].id] = true;
      var lowRooms = M.rooms.filter(function (r) { return !specialSet[r.id]; });
      if (!highRooms.length) highRooms = M.rooms;
      if (!midRooms.length) midRooms = M.rooms;
      if (!lowRooms.length) lowRooms = M.rooms;

      var total = cfg.lootSpawnCount != null ? cfg.lootSpawnCount : 18;
      var highN = Math.min(total, Math.round(total / 3));
      var midN = Math.min(total - highN, Math.round(total / 3));
      var lowN = Math.max(0, total - highN - midN);

      function spawnTier(tier, count, pool) {
        var meta = tierMeta(tier, cfg);
        for (var k = 0; k < count; k++) {
          var r = pool[k % pool.length];
          var pt = ctx.randIn(r);
          st.loots.push({
            id: st.loots.length,
            x: pt[0],
            y: pt[1],
            room: r.id,
            tier: tier,
            val: meta.val,
            col: meta.col,
            picked: false,
            dropped: false,
            t: Math.random() * 6
          });
          if (tier === 'high') st.highValTotal += meta.val;
        }
      }

      spawnTier('high', highN, shuffleCopy(highRooms));
      spawnTier('mid', midN, shuffleCopy(midRooms));
      spawnTier('low', lowN, shuffleCopy(lowRooms));

      var exName = ctx.roomNameById ? ctx.roomNameById(extractRm.id) : extractRm.name;
      ctx.banner('暗舱搜打撤：全员敌对 · 搜刮物资装包，到「' + exName + '」启动撤离门倒计时 ' + (cfg.extractHoldSec || 12) + 's 并撤离', 4.5);
    },

    tick: function (ctx, dt) {
      var G = ctx.G;
      var st = G && G.modeState;
      if (!st || G.over) return;
      var cfg = getCfg(ctx);

      st.timeLeft = Math.max(0, (st.timeLeft || 0) - dt);
      G.t = st.timeLeft;

      for (var li = 0; li < st.loots.length; li++) {
        if (!st.loots[li].picked) st.loots[li].t = (st.loots[li].t || 0) + dt;
      }

      // 试点武器经济：取消自动回弹，仅驱动步枪换弹倒计时
      for (var i = 0; i < G.agents.length; i++) {
        var a = G.agents[i];
        if (!a.alive || a.downed || a._extracted) continue;
        a._bRegenT = 0;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.tickReload === 'function') {
          global.SKWeaponEcon.tickReload(G, a, dt);
        }
      }

      // 撤离门倒计时逻辑
      if (st.extractActiveBy != null && st.extractPt) {
        var act = G.agents[st.extractActiveBy];
        var extR = cfg.extractRadius || 3.2;
        var holdSec = cfg.extractHoldSec || 12;
        var inZone = !!(act && act.alive && !act.downed && !act._extracted &&
          Math.hypot(act.x - st.extractPt.x, act.y - st.extractPt.y) <= extR);

        if (!inZone) {
          st.extractActiveBy = null;
          st.extractT = 0;
          ctx.toast('撤离启动者离开区域或倒地，撤离倒计时中断！');
          return;
        }

        st.extractT = (st.extractT || 0) + dt;
        if (st.extractT >= holdSec) {
          var names = [];
          var playerOut = false;
          for (var j = 0; j < G.agents.length; j++) {
            var ag = G.agents[j];
            if (!ag.alive || ag.downed || ag._extracted) continue;
            var d = Math.hypot(ag.x - st.extractPt.x, ag.y - st.extractPt.y);
            if (d <= extR && ((ag._bagVal || 0) > 0 || ag === act)) {
              ag._extracted = true;
              ag.alive = false;
              ag.exiled = true;
              ag.downed = false;
              ag.ghost = false;
              ag.bodyGone = true;
              ag.path = null;
              ag.moving = false;
              ag.doing = 0;
              ag._doing = null;
              st.extractedCount = (st.extractedCount || 0) + 1;
              ctx.addStat(ag, Math.round((ag._bagVal || 0) / 10), 'crate', ag._bagN || 0);
              if (ctx.logEvent) {
                ctx.logEvent('extract', { actor: ag.i, val: ag._bagVal || 0, count: ag._bagN || 0 });
              }
              names.push(ag.name + '($' + (ag._bagVal || 0) + ')');
              if (!G.spectMode && ag === G.me) playerOut = true;
            }
          }
          st.extractActiveBy = null;
          st.extractT = 0;
          if (!playerOut && names.length) {
            ctx.banner(names.join('、') + ' 已撤离！撤离门已重置', 3.0);
          }
        }
      }
    },

    collectInteractions: function (ctx, me, out) {
      if (!Array.isArray(out) || !me || typeof me !== 'object' || !me.alive || me.downed || me.detained || me._extracted) return;
      var G = ctx.G;
      var st = G && G.modeState;
      if (!st) return;
      var cfg = getCfg(ctx);
      var k = useKey();
      var bagCap = cfg.bagCap != null ? cfg.bagCap : 5;

      // 附近未拾取物资箱（< 1.8 米）
      if ((me._bagN | 0) < bagCap && Array.isArray(st.loots)) {
        for (var i = 0; i < st.loots.length; i++) {
          var l = st.loots[i];
          if (!l || l.picked) continue;
          if (Math.hypot(l.x - me.x, l.y - me.y) < 1.8) {
            (function (item) {
              var tm = tierMeta(item.tier, cfg);
              var accent = item.tier === 'high'
                ? 'rgba(237,187,99,.88)'
                : (item.tier === 'mid' ? 'rgba(154,166,180,.85)' : 'rgba(229,231,235,.75)');
              out.push({
                id: 'ext-loot-' + item.id,
                x: item.x,
                y: item.y,
                short: '拾取 $' + item.val,
                pill: '[' + k + '] 拾取' + (item.dropped ? '掉落' : tm.label) + '物资 $' + item.val + '（背包 ' + (me._bagN | 0) + '/' + bagCap + '）',
                accent: accent,
                fg: item.col || tm.col,
                run: function () {
                  if (item.picked || !me.alive || me.downed || me._extracted) return;
                  if ((me._bagN | 0) >= bagCap) {
                    ctx.toast('背包已满（' + bagCap + '/' + bagCap + '）');
                    return;
                  }
                  item.picked = true;
                  me._bagVal = (me._bagVal || 0) + item.val;
                  me._bagN = (me._bagN | 0) + 1;
                  var ammoMsg = '';
                  if (global.SKWeaponEcon) {
                    if (typeof global.SKWeaponEcon.pickupAmmoPack === 'function') {
                      var gA = global.SKWeaponEcon.pickupAmmoPack(G, me) | 0;
                      if (gA > 0) ammoMsg = ' · 步枪备弹 +' + gA;
                    }
                    if (typeof global.SKWeaponEcon.awardScore === 'function') {
                      global.SKWeaponEcon.awardScore(G, me, Math.max(2, Math.round(item.val / 20)), 'loot');
                    }
                  }
                  ctx.toast('拾取物资 +$' + item.val + ammoMsg + ' · 背包 ' + me._bagN + '/' + bagCap + '（总值 $' + me._bagVal + '）');
                }
              });
            })(l);
          }
        }
      }

      // 靠近撤离点且尚未开启撤离倒计时
      var extR = cfg.extractRadius || 3.2;
      if (st.extractPt && st.extractActiveBy == null &&
          Math.hypot(st.extractPt.x - me.x, st.extractPt.y - me.y) < extR) {
        out.push({
          id: 'ext-door',
          x: st.extractPt.x,
          y: st.extractPt.y,
          short: '启动撤离门',
          pill: '[' + k + '] 启动撤离门倒计时（坚守 ' + (cfg.extractHoldSec || 12) + 's）',
          accent: 'rgba(143,168,107,.88)',
          fg: SKPal.greenBright,
          run: function () {
            if (!me.alive || me.downed || me._extracted || st.extractActiveBy != null) return;
            startExtractCountdown(ctx, st, me, cfg);
          }
        });
      }
    },

    onKill: function (ctx, killer, victim, cause) {
      var G = ctx.G;
      var st = G && G.modeState;
      if (!st || !victim) return;
      var cfg = getCfg(ctx);
      var ratio = cfg.dropRatioOnDeath != null ? cfg.dropRatioOnDeath : 1.0;
      var dropVal = Math.round((victim._bagVal || 0) * ratio);

      if (dropVal > 0) {
        var pt = ctx.nearestFree ? ctx.nearestFree(victim.x, victim.y) : [victim.x, victim.y];
        st.loots.push({
          id: st.loots.length,
          x: pt[0],
          y: pt[1],
          room: ctx.roomIdAt ? ctx.roomIdAt(pt[0], pt[1]) : 'corridor',
          tier: 'high',
          val: dropVal,
          col: SKPal.sandBright,
          picked: false,
          dropped: true,
          t: 0
        });
      }
      victim._bagVal = 0;
      victim._bagN = 0;

      if (st.extractActiveBy === victim.i) {
        st.extractActiveBy = null;
        st.extractT = 0;
      }
    },

    aiTick: function (ctx, a, dt) {
      if (!a || a._extracted || !a.alive || a.downed || a.detained || (a.stunT || 0) > 0) return true;
      var G = ctx.G;
      var st = G && G.modeState;
      if (!st) return true;
      var cfg = getCfg(ctx);
      var B = global.SKBotBase;
      var prof = B ? B.profile('extract', 'raider') : {};

      a._extPathCD = Math.max(0, (a._extPathCD || 0) - dt);
      /* _aiFireCD 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */
      a._pathCD = Math.max(0, (a._pathCD || 0) - dt);

      // 1. 基座索敌交火（暗室衰减 + 统一射速冷却 + 四级掩体防盲射）
      var inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
      var fireRange = inDark
        ? (prof.fireRangeDark != null ? prof.fireRangeDark : 4.8)
        : (prof.fireRangeLit != null ? prof.fireRangeLit : 7.0);
      var scan = B
        ? B.findNearestEnemy(ctx, a, fireRange, function (b) { return !b._extracted; })
        : { tgt: null, dist: 1e9 };
      if (B && B.manageWeaponState) {
        B.manageWeaponState(ctx, a, scan.tgt, scan.tgt ? scan.dist : 1e9);
      }
      if (B && scan.tgt) {
        var covBlocked = !!(B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, scan.tgt.x, scan.tgt.y, null, ctx.M));
        if (!covBlocked && a._covPhase !== 'duck') {
          B.engage(ctx, a, scan.tgt, scan.dist, {
            allowKnife: false,
            fireRange: fireRange,
            fireCD: prof.fireCD != null ? prof.fireCD : 0.65
          });
        }
      }

      // 2. 决策：撤离 vs 搜刮（权重读自 AI_PROFILES.extract.raider）
      var bagCap = cfg.bagCap != null ? cfg.bagCap : 5;
      var extR = cfg.extractRadius || 3.2;
      var hasUnpicked = false;
      for (var li = 0; li < st.loots.length; li++) {
        if (!st.loots[li].picked) { hasUnpicked = true; break; }
      }

      var minBag = prof.extractBagMin != null ? prof.extractBagMin : 3;
      var urgentSec = prof.extractUrgentSec != null ? prof.extractUrgentSec : 35;
      var wantExtract = ((a._bagN | 0) >= minBag) ||
        (st.timeLeft < urgentSec && (a._bagVal || 0) > 0) ||
        (!hasUnpicked && (a._bagVal || 0) > 0) ||
        (st.extractActiveBy != null && (a._bagVal || 0) > 0);

      /* 交火掩体走位：非紧急撤离读条圈内时优先依托四级掩体对枪/拉扯 */
      var inExtractHold = !!(wantExtract && st.extractPt && Math.hypot(st.extractPt.x - a.x, st.extractPt.y - a.y) <= extR * 0.85);
      if (B && scan.tgt && !inExtractHold && B.tickCoverCombat) {
        var extAnchor = (wantExtract && st.extractPt) ? { x: st.extractPt.x, y: st.extractPt.y, maxR: Math.max(6.5, extR * 2.4) } : null;
        var covRes = B.tickCoverCombat(ctx, a, dt, scan.tgt, {
          anchor: extAnchor,
          maxDist: 5.5,
          allowRetreat: (a._bagN | 0) >= 2,
          preferHalfCover: true
        });
        if (covRes && covRes.handled) return true;
      }

      function moveSafe(tx, ty) {
        if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dt, tx, ty)) return;
        if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
        if (B) B.pathTo(ctx, a, tx, ty, 0.55);
        else setAiPath(ctx, a, tx, ty);
        ctx.stepMove(a, dt, ctx.moveSpeed(a));
      }

      if (wantExtract && st.extractPt) {
        var dExt = Math.hypot(st.extractPt.x - a.x, st.extractPt.y - a.y);
        if (dExt <= extR * 0.85) {
          if (st.extractActiveBy == null) {
            startExtractCountdown(ctx, st, a, cfg);
          }
          if (dExt > 1.0) {
            moveSafe(st.extractPt.x, st.extractPt.y);
          } else if (scan.tgt && B && B.combatFootwork) {
            /* 撤离圈内接敌：围绕撤离点小半径横移射击 */
            B.combatFootwork(ctx, a, scan.tgt, scan.dist, dt, {
              anchor: { x: st.extractPt.x, y: st.extractPt.y, maxR: 0.9 }, radius: 0.5, prefMin: 3.2, prefMax: 6.8
            });
          } else {
            a.path = null;
            a.moving = false;
          }
        } else {
          moveSafe(st.extractPt.x, st.extractPt.y);
        }
        return true;
      }

      // 3. 搜刮最近未拾取物资（优先高价值）
      if ((a._bagN | 0) < bagCap && hasUnpicked) {
        var bestLoot = null;
        var bestScore = 1e9;
        var highBonus = prof.lootHighBonus != null ? prof.lootHighBonus : 12;
        var midBonus = prof.lootMidBonus != null ? prof.lootMidBonus : 5;
        for (var k = 0; k < st.loots.length; k++) {
          var l = st.loots[k];
          if (!l || l.picked) continue;
          var ld = Math.hypot(l.x - a.x, l.y - a.y);
          var bonus = l.tier === 'high' ? highBonus : (l.tier === 'mid' ? midBonus : 0);
          var score = ld - bonus;
          if (score < bestScore) {
            bestScore = score;
            bestLoot = l;
          }
        }
        if (bestLoot) {
          var distLoot = Math.hypot(bestLoot.x - a.x, bestLoot.y - a.y);
          if (distLoot <= 1.4) {
            bestLoot.picked = true;
            a._bagVal = (a._bagVal || 0) + bestLoot.val;
            a._bagN = (a._bagN | 0) + 1;
            if (global.SKWeaponEcon) {
              if (typeof global.SKWeaponEcon.pickupAmmoPack === 'function') global.SKWeaponEcon.pickupAmmoPack(G, a);
              if (typeof global.SKWeaponEcon.awardScore === 'function') global.SKWeaponEcon.awardScore(G, a, Math.max(2, Math.round(bestLoot.val / 20)), 'loot');
            }
            a.path = null;
            a.moving = false;
          } else {
            moveSafe(bestLoot.x, bestLoot.y);
          }
          return true;
        }
      }

      // 4. 兜底：无事可做时随机巡游
      if (!a._roamPt || Math.hypot(a._roamPt[0] - a.x, a._roamPt[1] - a.y) < 1.2 || !a.path || !a.path.length) {
        var rPool = ctx.M && ctx.M.rooms;
        if (rPool && rPool.length) {
          a._roamPt = ctx.randIn(rPool[Math.floor(Math.random() * rPool.length)]);
        }
      }
      if (a._roamPt) {
        moveSafe(a._roamPt[0], a._roamPt[1]);
      }
      return true;
    },

    isOver: function (ctx) {
      var G = ctx.G;
      var st = G && G.modeState;
      if (!st) return null;

      var playerExtracted = !!(!G.spectMode && G.me && G.me._extracted);
      var aliveNonExt = 0;
      for (var i = 0; i < G.agents.length; i++) {
        var a = G.agents[i];
        if (a.alive && !a.downed && !a._extracted) aliveNonExt++;
      }

      if (playerExtracted) {
        return {
          humanWin: true,
          reason: '成功携 $' + (G.me._bagVal || 0) + ' 物资撤离'
        };
      }
      var playerWin = !!(G.me && (G.me._extracted || (!G.me.downed && G.me.alive && (G.me._bagVal || 0) > 0)));
      if ((st.timeLeft || 0) <= 0) {
        return {
          humanWin: playerWin,
          reason: '撤离时间耗尽（共撤离 ' + (st.extractedCount || 0) + ' 人）'
        };
      }
      if (aliveNonExt <= 1) {
        return {
          humanWin: playerWin,
          reason: '全场仅余最后幸存者（共撤离 ' + (st.extractedCount || 0) + ' 人）'
        };
      }
      return null;
    },

    hudMeta: function (ctx) {
      var G = ctx.G;
      var st = G && G.modeState;
      var me = G && G.me;
      if (!st || !me) return null;
      var cfg = getCfg(ctx);
      var cap = cfg.bagCap != null ? cfg.bagCap : 5;
      var hold = cfg.extractHoldSec || 12;
      var extLeft = st.extractActiveBy != null ? Math.max(0, hold - (st.extractT || 0)) : null;
      var _extRid = st.extractPt ? st.extractPt.room : (cfg.extractRoom || 'transit');
      var _extRm = (ctx.M && ctx.M.rooms) ? ctx.M.rooms.find(function (r) { return r.id === _extRid; }) : null;
      var extTxt = extLeft != null
        ? ('撤离倒计时 ' + Math.ceil(extLeft) + 's')
        : ('撤离点 ' + (ctx.roomNameById ? ctx.roomNameById(_extRid) : (_extRm ? _extRm.name : _extRid)));
      return {
        title: '暗舱搜打撤',
        bagVal: me._bagVal || 0,
        bagN: me._bagN | 0,
        bagCap: cap,
        extractLeft: extLeft,
        text: '背包 $' + (me._bagVal || 0) + ' (' + (me._bagN | 0) + '/' + cap + ') · ' + extTxt,
        roleText: (me.name || '') + ' · ' + (me._extracted ? '已撤离' : ((!me.alive || me.downed) ? '已倒下' : '搜刮者')),
        hideProgress: true,
        hideTimer: true,
        hideNight: true,
        hidePersonal: true,
        hideTasks: true,
        hideSurv: true,
        tip: '搜刮物资装包 · 空格 开枪 · E 交互/拾取 · 活着把背包送到撤离点并守满倒计时',
        downedTip: '你已倒下 · 背包会掉落在原地，等待本局结束',
        deadTip: '你已阵亡 · 背包物资已掉落，等待本局结束'
      };
    },

    scoreMeta: function (ctx, a) {
      if (!a) return null;
      return {
        camp: a._extracted ? '已撤离' : '搜刮者',
        campCol: a._extracted ? SKPal.endExtract : SKPal.endGold,
        extra: '价值 $' + (a._bagVal || 0)
      };
    },

    drawOverlay: function (rc, phase, T) {
      var G = rc && rc.G;
      var st = G && G.modeState;
      if (!st) return;
      var c = rc.ctx;
      var s = rc.VIEW ? rc.VIEW.s : 32;
      var cfg = (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.extract) || {};
      var extR = cfg.extractRadius || 3.2;
      var hold = cfg.extractHoldSec || 12;

      if (phase === 'world') {
        // 撤离区：绿色虚线圆 + 倒计时进度弧
        if (st.extractPt) {
          var ex = rc.SX(st.extractPt.x);
          var ey = rc.SY(st.extractPt.y);
          var rr = extR * s;
          var active = st.extractActiveBy != null;
          var prog = active ? Math.max(0, Math.min(1, (st.extractT || 0) / hold)) : 0;

          c.save();
          c.fillStyle = active ? 'rgba(143,168,107,.14)' : 'rgba(143,168,107,.06)';
          c.beginPath();
          c.arc(ex, ey, rr, 0, Math.PI * 2);
          c.fill();

          c.setLineDash([7, 5]);
          c.lineDashOffset = -T * 16;
          c.strokeStyle = active ? 'rgba(200,162,82,.9)' : 'rgba(143,168,107,.6)';
          c.lineWidth = active ? 2.2 : 1.6;
          c.beginPath();
          c.arc(ex, ey, rr, 0, Math.PI * 2);
          c.stroke();
          c.setLineDash([]);

          if (active && prog > 0) {
            c.strokeStyle = SKPal.sand;
            c.lineWidth = 4;
            c.lineCap = 'butt';
            c.beginPath();
            c.arc(ex, ey, rr + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
            c.stroke();
          }

          c.font = '600 10.5px system-ui';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          var lbl = active ? ('撤离门开启 ' + Math.max(0, Math.ceil(hold - (st.extractT || 0))) + 's') : '撤离点';
          c.lineWidth = 3;
          c.strokeStyle = 'rgba(6,10,16,.88)';
          c.strokeText(lbl, ex, ey - rr - 10);
          c.fillStyle = SKPal.greenBright;
          c.fillText(lbl, ex, ey - rr - 10);
          c.restore();
        }

        // 未拾取物资箱（遵守视野可见性）
        var omniscient = !!(G.dev || G.spectMode || G.extVis === 0);
        for (var i = 0; i < st.loots.length; i++) {
          var l = st.loots[i];
          if (!l || l.picked) continue;
          if (!omniscient && rc.visibleAt && !rc.visibleAt(l.x, l.y)) continue;

          var lx = rc.SX(l.x);
          var ly = rc.SY(l.y);
          var pulse = 0.45 + 0.35 * Math.sin((l.t || 0) * 4.5 + T * 2);
          var col = l.col || SKPal.n050;
          var bgCol = l.tier === 'high' ? SKPal.sand950 : (l.tier === 'mid' ? SKPal.n750 : SKPal.n800);
          var ringRgb = l.tier === 'high' ? '212,168,98' : (l.tier === 'mid' ? '154,166,180' : '229,231,235');

          c.save();
          if (l.tier === 'high' || l.dropped) {
            c.strokeStyle = 'rgba(' + ringRgb + ',' + pulse.toFixed(2) + ')';
            c.lineWidth = 1.6;
            c.beginPath();
            c.arc(lx, ly, 12.5, 0, Math.PI * 2);
            c.stroke();
          }
          c.fillStyle = bgCol;
          c.strokeStyle = col;
          c.lineWidth = 1.5;
          c.beginPath();
          drawRoundRect(c, lx - 8, ly - 7, 16, 14, 3);
          c.fill();
          c.stroke();

          c.fillStyle = col;
          c.fillRect(lx - 4, ly - 1.5, 8, 3);
          c.font = '600 9.5px system-ui';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.lineWidth = 2.5;
          c.strokeStyle = 'rgba(6,10,16,.88)';
          var vTxt = (l.dropped ? '掉落 ' : '') + '$' + l.val;
          c.strokeText(vTxt, lx, ly - 13);
          c.fillStyle = col;
          c.fillText(vTxt, lx, ly - 13);
          c.restore();
        }
      } else if (phase === 'hud') {
        var W = typeof innerWidth === 'number' ? innerWidth : (c.canvas ? c.canvas.width : 1280);
        var H = typeof innerHeight === 'number' ? innerHeight : (c.canvas ? c.canvas.height : 720);

        if (st.extractActiveBy != null) {
          var actAg = G.agents[st.extractActiveBy];
          var leftSec = Math.max(0, hold - (st.extractT || 0));
          var _extRmH = (st.extractPt && rc.M && rc.M.rooms) ? rc.M.rooms.find(function (r) { return r.id === st.extractPt.room; }) : null;
          var rNm = (st.extractPt && rc.roomNameById) ? rc.roomNameById(st.extractPt.room) : (_extRmH ? _extRmH.name : (st.extractPt ? st.extractPt.room : '撤离点'));
          var txt = '撤离门开启中 · ' + leftSec.toFixed(1) + 's · ' + rNm + (actAg ? ('（' + actAg.name + '）') : '');
          c.save();
          c.font = '600 12.5px system-ui';
          var tw = c.measureText(txt).width + 28;
          var px = W / 2;
          var py = 54;
          c.fillStyle = 'rgba(17,21,28,.92)';
          c.strokeStyle = 'rgba(143,168,107,.88)';
          c.lineWidth = 1.4;
          c.beginPath();
          drawRoundRect(c, px - tw / 2, py - 13, tw, 26, 0);
          c.fill();
          c.stroke();
          c.fillStyle = SKPal.greenBright;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(txt, px, py);
          c.restore();
        }

        // 迷雾之上始终渲染撤离点世界信标 / 屏幕边缘方向指示
        if (st.extractPt) {
          var ex = rc.SX(st.extractPt.x);
          var ey = rc.SY(st.extractPt.y);
          var _extRmL = (rc.M && rc.M.rooms) ? rc.M.rooms.find(function (r) { return r.id === st.extractPt.room; }) : null;
          var roomLabel = rc.roomNameById ? rc.roomNameById(st.extractPt.room) : (_extRmL ? _extRmL.name : (st.extractPt.room || '撤离点'));
          var refAgent = G.me;
          var dist = refAgent ? Math.round(Math.hypot(st.extractPt.x - refAgent.x, st.extractPt.y - refAgent.y)) : 0;
          var activeExt = st.extractActiveBy != null;
          var extPulse = 0.5 + 0.5 * Math.sin(T * (activeExt ? 8.5 : 4.2));
          var inView = ex >= 20 && ex <= W - 20 && ey >= 20 && ey <= H - 20;

          c.save();
          if (inView) {
            // 视口内：在迷雾之上绘制脉冲定位菱形 + 清晰绿色悬浮标签
            c.strokeStyle = 'rgba(74,222,128,' + (0.45 + 0.45 * extPulse).toFixed(2) + ')';
            c.lineWidth = 1.8;
            c.beginPath();
            c.arc(ex, ey, 11 + 4 * extPulse, 0, Math.PI * 2);
            c.stroke();

            c.fillStyle = activeExt ? SKPal.sand : SKPal.green;
            c.strokeStyle = 'rgba(6,10,16,.92)';
            c.lineWidth = 1.4;
            c.beginPath();
            c.moveTo(ex, ey - 6);
            c.lineTo(ex + 6, ey);
            c.lineTo(ex, ey + 6);
            c.lineTo(ex - 6, ey);
            c.closePath();
            c.fill();
            c.stroke();

            var tagTxt = '▲ 撤离点 · ' + roomLabel + ' (' + dist + '米)';
            c.font = '700 11.5px system-ui';
            var tagW = c.measureText(tagTxt).width + 18;
            var tagH = 22;
            var tagX = Math.max(tagW / 2 + 10, Math.min(W - tagW / 2 - 10, ex));
            var tagY = Math.max(22, ey - Math.max(26, 0.9 * s));

            c.fillStyle = 'rgba(17,21,28,.92)';
            c.strokeStyle = 'rgba(143,168,107,.88)';
            c.lineWidth = 1.4;
            c.beginPath();
            drawRoundRect(c, tagX - tagW / 2, tagY - tagH / 2, tagW, tagH, 0);
            c.fill();
            c.stroke();

            c.fillStyle = SKPal.green;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(tagTxt, tagX, tagY);
          } else {
            // 视口外：夹紧到距屏幕边缘 ~48px 处的方向箭头 + 胶囊标签
            var cx = W / 2;
            var cy = H / 2;
            var dx = ex - cx;
            var dy = ey - cy;
            var ang = Math.atan2(dy, dx);
            var pad = 48;
            var hx = Math.max(32, W / 2 - pad);
            var hy = Math.max(32, H / 2 - pad);
            var scale = Math.min(
              Math.abs(dx) > 1e-4 ? hx / Math.abs(dx) : 1e9,
              Math.abs(dy) > 1e-4 ? hy / Math.abs(dy) : 1e9
            );
            var ax = cx + dx * scale;
            var ay = cy + dy * scale;

            // 脉冲外环 + 指向箭头
            c.save();
            c.translate(ax, ay);
            c.rotate(ang);
            c.fillStyle = 'rgba(74,222,128,' + (0.20 + 0.20 * extPulse).toFixed(2) + ')';
            c.beginPath();
            c.arc(0, 0, 14 + 3 * extPulse, 0, Math.PI * 2);
            c.fill();

            c.fillStyle = activeExt ? SKPal.sand : SKPal.green;
            c.strokeStyle = 'rgba(6,10,16,.95)';
            c.lineWidth = 1.6;
            c.beginPath();
            c.moveTo(11, 0);
            c.lineTo(-7, -7.5);
            c.lineTo(-3.5, 0);
            c.lineTo(-7, 7.5);
            c.closePath();
            c.fill();
            c.stroke();
            c.restore();

            // 紧贴箭头内侧的胶囊标签（防止超出屏幕）
            var pillTxt = '撤离点 · ' + roomLabel + ' ' + dist + '米';
            c.font = '700 11.5px system-ui';
            var pillW = c.measureText(pillTxt).width + 20;
            var pillH = 24;
            var pillX = ax - Math.cos(ang) * (pillW / 2 + 18);
            var pillY = ay - Math.sin(ang) * (pillH / 2 + 18);
            pillX = Math.max(16 + pillW / 2, Math.min(W - 16 - pillW / 2, pillX));
            pillY = Math.max(16 + pillH / 2, Math.min(H - 16 - pillH / 2, pillY));

            c.fillStyle = activeExt ? 'rgba(28,22,12,.92)' : 'rgba(17,21,28,.92)';
            c.strokeStyle = activeExt ? 'rgba(237,187,99,.92)' : 'rgba(143,168,107,.88)';
            c.lineWidth = 1.4;
            c.beginPath();
            drawRoundRect(c, pillX - pillW / 2, pillY - pillH / 2, pillW, pillH, 0);
            c.fill();
            c.stroke();

            c.fillStyle = activeExt ? SKPal.sand : SKPal.greenBright;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(pillTxt, pillX, pillY);
          }
          c.restore();
        }
      }
    },

    drawMiniOverlay: function (mc, T) {
      var G = mc && mc.G;
      var st = G && G.modeState;
      if (!st || !mc.ctx) return;
      var c = mc.ctx;

      // 高价值未拾取物资点（含掉落高价值箱）
      if (Array.isArray(st.loots)) {
        c.save();
        for (var i = 0; i < st.loots.length; i++) {
          var l = st.loots[i];
          if (!l || l.picked || l.tier !== 'high') continue;
          var lx = mc.x + l.x * mc.k;
          var ly = mc.y + l.y * mc.k;
          c.fillStyle = 'rgba(237,187,99,0.30)';
          c.beginPath();
          c.arc(lx, ly, 3.2, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = SKPal.sandBright;
          c.beginPath();
          c.arc(lx, ly, 1.7, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }

      // 撤离点高亮菱形 + 脉冲圈 + "撤离点"标签（倒计时激活时变亮金且脉冲加快）
      if (st.extractPt) {
        var ex = mc.x + st.extractPt.x * mc.k;
        var ey = mc.y + st.extractPt.y * mc.k;
        var active = st.extractActiveBy != null;
        var speed = active ? 8.5 : 4.2;
        var p = 0.5 + 0.5 * Math.sin(T * speed);
        var col = active ? SKPal.sand : SKPal.green;

        c.save();
        c.strokeStyle = active
          ? ('rgba(250,204,21,' + (0.48 + 0.45 * p).toFixed(2) + ')')
          : ('rgba(74,222,128,' + (0.42 + 0.45 * p).toFixed(2) + ')');
        c.lineWidth = active ? 1.8 : 1.3;
        c.beginPath();
        c.arc(ex, ey, (active ? 6.4 : 5.4) + 2.4 * p, 0, Math.PI * 2);
        c.stroke();

        var dr = active ? 4.8 : 4.2;
        c.fillStyle = col;
        c.strokeStyle = 'rgba(6,10,16,0.92)';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(ex, ey - dr);
        c.lineTo(ex + dr, ey);
        c.lineTo(ex, ey + dr);
        c.lineTo(ex - dr, ey);
        c.closePath();
        c.fill();
        c.stroke();

        c.fillStyle = SKPal.n000;
        c.beginPath();
        c.arc(ex, ey, 1.3, 0, Math.PI * 2);
        c.fill();

        c.font = '700 9.5px system-ui';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        var lblX = Math.max(mc.x + 16, Math.min(mc.x + mc.w - 16, ex));
        var lblY = (ey - 10 < mc.y + 6) ? (ey + 11) : (ey - 10);
        c.lineWidth = 2.6;
        c.strokeStyle = 'rgba(6,10,16,0.92)';
        c.strokeText('撤离点', lblX, lblY);
        c.fillStyle = col;
        c.fillText('撤离点', lblX, lblY);
        c.restore();
      }
    }
  });
})(window);

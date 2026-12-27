/* =============================================================
 * SKModes · br（全船失压大乱斗 · 15 人自由混战）
 * -------------------------------------------------------------
 * 职责：注册 'br' 扩展模式，实现 15 人 Free-For-All 吃鸡逻辑：
 *       全员分散出生、分阶段舱室断电失压缩圈、空投补给箱、
 *       淘汰排名（#1~#15）、AI 避圈/索敌/拾取与失压视觉叠加。
 * 数值真源：SKSanity.MODES_EXT.br（js/ai/sanity.js）
 * 依赖：js/modes/registry.js (window.SKModes)
 * ============================================================= */
(function (global) {
  'use strict';

  if (!global.SKModes || typeof global.SKModes.register !== 'function') return;

  var DEFAULT_CFG = {
    durSec: 180,
    ringStartR: 68,
    ringEndR: 11,
    ringShrinkStartSec: 10,
    ringShrinkDurSec: 155,
    shrinkStages: [25, 60, 95, 130],
    stageLockOrder: [
      ['cam', 'engine'],
      ['warehouse', 'armory'],
      ['ecosys', 'power', 'fun'],
      ['transit', 'med']
    ],
    safeCenterRoom: 'bridge',
    depressureDps: 0.40,
    hpStart: 3,
    bulletStart: 2,
    bulletMax: 4,
    bulletRegenSec: 5,
    medStart: 1,
    lootWaveSec: 22,
    lootPerWave: 6,
    visDefault: 1
  };

  function _cfg(ctx) {
    var s = (ctx && ctx.cfg) || (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.br) || {};
    return {
      durSec: s.durSec != null ? s.durSec : DEFAULT_CFG.durSec,
      ringStartR: s.ringStartR != null ? s.ringStartR : DEFAULT_CFG.ringStartR,
      ringEndR: s.ringEndR != null ? s.ringEndR : DEFAULT_CFG.ringEndR,
      ringShrinkStartSec: s.ringShrinkStartSec != null ? s.ringShrinkStartSec : DEFAULT_CFG.ringShrinkStartSec,
      ringShrinkDurSec: s.ringShrinkDurSec != null ? s.ringShrinkDurSec : DEFAULT_CFG.ringShrinkDurSec,
      shrinkStages: Array.isArray(s.shrinkStages) ? s.shrinkStages : DEFAULT_CFG.shrinkStages,
      stageLockOrder: Array.isArray(s.stageLockOrder) ? s.stageLockOrder : DEFAULT_CFG.stageLockOrder,
      safeCenterRoom: s.safeCenterRoom || DEFAULT_CFG.safeCenterRoom,
      depressureDps: s.depressureDps != null ? s.depressureDps : DEFAULT_CFG.depressureDps,
      hpStart: s.hpStart != null ? s.hpStart : DEFAULT_CFG.hpStart,
      bulletStart: s.bulletStart != null ? s.bulletStart : DEFAULT_CFG.bulletStart,
      bulletMax: s.bulletMax != null ? s.bulletMax : DEFAULT_CFG.bulletMax,
      bulletRegenSec: s.bulletRegenSec != null ? s.bulletRegenSec : DEFAULT_CFG.bulletRegenSec,
      medStart: s.medStart != null ? s.medStart : DEFAULT_CFG.medStart,
      lootWaveSec: s.lootWaveSec != null ? s.lootWaveSec : DEFAULT_CFG.lootWaveSec,
      lootPerWave: s.lootPerWave != null ? s.lootPerWave : DEFAULT_CFG.lootPerWave
    };
  }

  function _ringCenter(ctx, M, cfg) {
    var rid = (cfg && cfg.safeCenterRoom) || 'bridge';
    var rm = (ctx && ctx.roomById) ? ctx.roomById(rid) : null;
    if (!rm && M && Array.isArray(M.rooms)) {
      for (var i = 0; i < M.rooms.length; i++) {
        if (M.rooms[i].id === rid) { rm = M.rooms[i]; break; }
      }
    }
    if (rm && rm.rect) return [rm.rect[0] + rm.rect[2] / 2, rm.rect[1] + rm.rect[3] / 2];
    if (rm && rm.label) return [rm.label[0], rm.label[1]];
    return [53, 33];
  }

  function _shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  function _inPoly(x, y, poly) {
    if (!poly || !poly.length) return false;
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1];
      var xj = poly[j][0], yj = poly[j][1];
      var intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function _roomIdAt(ctx, M, x, y) {
    if (ctx && typeof ctx.roomIdAt === 'function') return ctx.roomIdAt(x, y);
    if (global.SKGeo && typeof global.SKGeo.roomAt === 'function') {
      var r = global.SKGeo.roomAt(x, y);
      if (r) return r.id;
      if (typeof global.SKGeo.inCorr === 'function' && global.SKGeo.inCorr(x, y)) return 'corridor';
      return 'unknown';
    }
    if (M && Array.isArray(M.rooms)) {
      for (var i = 0; i < M.rooms.length; i++) {
        var rm = M.rooms[i];
        if (rm.poly && _inPoly(x, y, rm.poly)) return rm.id;
      }
    }
    return 'unknown';
  }

  function _findPath(ctx, sx, sy, tx, ty) {
    if (ctx && typeof ctx.findPath === 'function') return ctx.findPath(sx, sy, tx, ty);
    if (ctx && typeof ctx.astar === 'function') return ctx.astar(sx, sy, tx, ty);
    if (global.SKGeo && typeof global.SKGeo.astar === 'function') return global.SKGeo.astar(sx, sy, tx, ty);
    return null;
  }

  function _recordElim(st, a) {
    if (!st || !a) return;
    if ((a._brRank | 0) > 0) return;
    var rank = Math.max(1, (st.aliveCount | 0) || 1);
    a._brRank = rank;
    st.elimOrder = (st.elimOrder | 0) + 1;
    st.aliveCount = Math.max(0, rank - 1);
  }

  function _spawnCrates(ctx, st, count) {
    var M = ctx && ctx.M;
    if (!M || !Array.isArray(M.rooms) || !M.rooms.length) return 0;
    var dead = st.deadRooms || {};
    var safeRooms = M.rooms.filter(function (r) {
      if (dead[r.id]) return false;
      if (st.ringX != null && st.ringY != null && st.ringR != null && r.rect) {
        var cx = r.rect[0] + r.rect[2] / 2;
        var cy = r.rect[1] + r.rect[3] / 2;
        var pad = Math.max(r.rect[2], r.rect[3]) * 0.4;
        if (Math.hypot(cx - st.ringX, cy - st.ringY) > st.ringR + pad) return false;
      }
      return true;
    });
    if (!safeRooms.length) {
      safeRooms = M.rooms.filter(function (r) { return !dead[r.id]; });
    }
    if (!safeRooms.length) safeRooms = M.rooms.slice();
    _shuffle(safeRooms);

    st.crates = st.crates || [];
    var maxCrates = Math.max(18, (count | 0) * 3);
    var spawned = 0;
    var kinds = ['supply', 'ammo', 'med'];
    for (var i = 0; i < count && st.crates.length < maxCrates; i++) {
      var rm = safeRooms[i % safeRooms.length];
      var sp = ctx.randIn ? ctx.randIn(rm) : [rm.rect[0] + rm.rect[2] / 2, rm.rect[1] + rm.rect[3] / 2];
      if (ctx.randIn && st.ringX != null && st.ringY != null && st.ringR != null) {
        for (var tries = 0; tries < 4; tries++) {
          if (Math.hypot(sp[0] - st.ringX, sp[1] - st.ringY) <= st.ringR) break;
          sp = ctx.randIn(rm);
        }
      }
      st._crateSeq = (st._crateSeq | 0) + 1;
      st.crates.push({
        id: st._crateSeq,
        x: sp[0],
        y: sp[1],
        room: rm.id,
        kind: kinds[Math.floor(Math.random() * kinds.length)],
        t: 0
      });
      spawned++;
    }
    return spawned;
  }

  function _pickupCrate(ctx, st, a, idx) {
    if (!st || !Array.isArray(st.crates) || idx < 0 || idx >= st.crates.length || !a) return false;
    var sc = st.crates.splice(idx, 1)[0];
    var cfg = _cfg(ctx);
    var G = ctx.G;

    var cratePts = (global.SKSanity && global.SKSanity.SCORE && global.SKSanity.SCORE.crate) || 3;
    if (ctx.addStat) ctx.addStat(a, cratePts, 'crate', 1);

    var bGain = 0;
    if (global.SKWeaponEcon && typeof global.SKWeaponEcon.pickupAmmoPack === 'function') {
      bGain = global.SKWeaponEcon.pickupAmmoPack(G, a) | 0;
    } else {
      var bMax = cfg.bulletMax || 4;
      var bBefore = a.bullet | 0;
      a.bullet = Math.min(bMax, bBefore + 2);
      bGain = a.bullet - bBefore;
    }

    var hpMax = a._extHpMax || cfg.hpStart || 100;
    var healAmt = cfg.crateHealAmt != null ? cfg.crateHealAmt : 34;
    var hRes = (global.SKSanity && global.SKSanity.hpHeal)
      ? global.SKSanity.hpHeal(a._extHp, healAmt, hpMax)
      : { hp: Math.min(hpMax, (a._extHp | 0) + healAmt), gained: Math.max(0, Math.min(hpMax, (a._extHp | 0) + healAmt) - (a._extHp | 0)) };
    a._extHp = hRes.hp;
    var hpGain = hRes.gained;

    var mGain = 0;
    if ((sc.kind === 'med' || hpGain === 0) && (a.medkit | 0) < 2) {
      a.medkit = (a.medkit | 0) + 1;
      mGain = 1;
    }

    if (G && Array.isArray(G.fx)) {
      G.fx.push({ type: 'heal', x: sc.x, y: sc.y, t: 0.7, dur: 0.7 });
    }
    if (G && a === G.me && !G.spectMode && ctx.toast) {
      var parts = [];
      if (bGain > 0) parts.push('步枪备弹 +' + bGain);
      if (hpGain > 0) parts.push('生命 +' + hpGain + '（' + a._extHp + '/' + hpMax + '）');
      if (mGain > 0) parts.push('医疗包 +1');
      if (!parts.length) parts.push('物资已满（积分 +' + cratePts + '）');
      ctx.toast('拾取空投箱 · ' + parts.join(' · '));
    }
    return true;
  }

  function _walkTo(ctx, a, tx, ty) {
    if (!a) return false;
    if ((a._pathCD || 0) > 0 && a._brFailX != null && Math.hypot(tx - a._brFailX, ty - a._brFailY) < 0.9) {
      return false;
    }
    var p = _findPath(ctx, a.x, a.y, tx, ty);
    if (p && p.length) {
      a._brFailX = null;
      a._brFailY = null;
      a._pathCD = 0;
      a.path = p;
      return true;
    }
    a._pathCD = 0.9;
    a._brFailX = tx;
    a._brFailY = ty;
    return false;
  }

  function _moveAlong(ctx, a, dt) {
    if (!a || !a.path || !a.path.length) return false;
    var ox = a.x, oy = a.y;
    var sp = ctx.moveSpeed ? ctx.moveSpeed(a) : 4.2;
    ctx.stepMove(a, dt, sp);
    if ((a._doorWaitT || 0) <= 0 && Math.hypot(a.x - ox, a.y - oy) < 1e-4) {
      a.path = null;
      a._brPathT = Math.max(a._brPathT || 0, 0.45);
      return false;
    }
    return true;
  }

  var brMode = {
    noMeeting: true,

    init: function (ctx, opts) {
      var G = ctx.G, M = ctx.M;
      var cfg = _cfg(ctx);
      G.ffaMode = true;

      var rooms = (M && Array.isArray(M.rooms) && M.rooms.length) ? _shuffle(M.rooms.slice()) : [];
      for (var i = 0; i < G.agents.length; i++) {
        var a = G.agents[i];
        if (rooms.length) {
          var rm = rooms[i % rooms.length];
          var sp = ctx.randIn ? ctx.randIn(rm) : [rm.rect[0] + rm.rect[2] / 2, rm.rect[1] + rm.rect[3] / 2];
          a.x = sp[0];
          a.y = sp[1];
        }
        a.tasks = [];
        a.tIdx = 0;
        a.doing = 0;
        a._doing = null;
        a.path = null;
        a.moving = false;
        a.qual = 0;
        a.qualPending = 0;
        a.alien = false;
        a.knife = 0;
        a.knifeCD = 0;
        a._extHp = cfg.hpStart;
        a._extHpMax = cfg.hpStart;
        a._brHpFloat = cfg.hpStart;
        a.bullet = cfg.bulletStart;
        a.medkit = cfg.medStart;
        a._bRegenT = 0;
        a._brRank = 0;
        a._brGoalKind = null;
        a._brPathT = 0;
        a._brShotCD = 0;
        a._brAimT = 0;
        a._brAimTgt = null;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
          global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
        }
      }

      var center = _ringCenter(ctx, M, cfg);
      var startR = cfg.ringStartR != null ? cfg.ringStartR : 68;
      var endR = cfg.ringEndR != null ? cfg.ringEndR : 11;

      G.modeState = {
        elapsed: 0,
        timeLeft: cfg.durSec,
        stageIdx: 0,
        deadRooms: {},
        ringX: center[0],
        ringY: center[1],
        ringR: startR,
        targetR: endR,
        _ringStarted: false,
        crates: [],
        lootT: cfg.lootWaveSec,
        aliveCount: G.agents.length,
        elimOrder: 0,
        _crateSeq: 0
      };
      G.t = cfg.durSec;

      _spawnCrates(ctx, G.modeState, cfg.lootPerWave);

      if (ctx.banner && !G.simMode) {
        var centerName = ctx.roomNameById ? ctx.roomNameById(cfg.safeCenterRoom) : cfg.safeCenterRoom;
        ctx.banner('全船失压大乱斗 · 15 人各自为战，毒圈与外围舱室将持续收缩，向' + centerName + '集结！', 4.5);
      }
    },

    tick: function (ctx, dt) {
      var G = ctx.G;
      if (!G || G.over) return;
      var cfg = _cfg(ctx);
      var st = G.modeState;
      if (!st) return;

      st.elapsed += dt;
      st.timeLeft = Math.max(0, cfg.durSec - st.elapsed);
      G.t = st.timeLeft;

      // 连续缩圈：从 ringShrinkStartSec 起在 ringShrinkDurSec 内从 ringStartR 平滑缩至 ringEndR
      var startR = cfg.ringStartR != null ? cfg.ringStartR : 68;
      var endR = cfg.ringEndR != null ? cfg.ringEndR : 11;
      var shrinkStart = cfg.ringShrinkStartSec != null ? cfg.ringShrinkStartSec : 10;
      var shrinkDur = Math.max(1, cfg.ringShrinkDurSec != null ? cfg.ringShrinkDurSec : 155);
      st.targetR = endR;
      if (st.elapsed >= shrinkStart) {
        var progress = Math.max(0, Math.min(1, (st.elapsed - shrinkStart) / shrinkDur));
        st.ringR = startR + (endR - startR) * progress;
        if (!st._ringStarted) {
          st._ringStarted = true;
          if (ctx.toast && !G.simMode) {
            var centerNameT = ctx.roomNameById ? ctx.roomNameById(cfg.safeCenterRoom) : cfg.safeCenterRoom;
            ctx.toast('⚠ 毒圈/失压圈开始收缩！向' + centerNameT + '撤离');
          }
        }
      } else {
        st.ringR = startR;
      }

      // 分阶段断电失压缩圈
      while (st.stageIdx < cfg.shrinkStages.length && st.elapsed >= cfg.shrinkStages[st.stageIdx]) {
        var lockRooms = cfg.stageLockOrder[st.stageIdx] || [];
        var names = [];
        for (var i = 0; i < lockRooms.length; i++) {
          var rid = lockRooms[i];
          st.deadRooms[rid] = true;
          if (ctx.setRoomLit) ctx.setRoomLit(rid, false);
          names.push(ctx.roomNameById ? ctx.roomNameById(rid) : rid);
        }
        st.stageIdx++;
        if (ctx.banner && !G.simMode && names.length) {
          var safeName = ctx.roomNameById ? ctx.roomNameById(cfg.safeCenterRoom) : cfg.safeCenterRoom;
          ctx.banner('失压警报：' + names.join('、') + ' 已断电失压！向' + safeName + '撤离！', 4.2);
        }
      }

      // 空投箱寿命计时与周期刷新
      st.crates = st.crates || [];
      for (var ci = 0; ci < st.crates.length; ci++) {
        st.crates[ci].t = (st.crates[ci].t || 0) + dt;
      }
      st.lootT = (st.lootT != null ? st.lootT : cfg.lootWaveSec) - dt;
      if (st.lootT <= 0) {
        st.lootT = cfg.lootWaveSec;
        var added = _spawnCrates(ctx, st, cfg.lootPerWave);
        if (added > 0 && !G.simMode && ctx.toast) {
          ctx.toast('安全舱室空投 ' + added + ' 个补给箱（+子弹/回血/医疗包）');
        }
      }

      // 失压持续掉血 + 子弹缓回
      var bMax = cfg.bulletMax || 4;
      var bRegen = cfg.bulletRegenSec || 5;
      var dps = cfg.depressureDps || 0.35;

      for (var ai = 0; ai < G.agents.length; ai++) {
        var a = G.agents[ai];
        if (!a || !a.alive) continue;

        // 若玩家用医疗包自救站起，恢复至少 34 点血并清除已记淘汰名次
        if (!a.downed && (a._brRank | 0) > 0) {
          a._brRank = 0;
          if ((a._extHp | 0) <= 0) {
            a._extHp = Math.min(a._extHpMax || cfg.hpStart || 100, cfg.crateHealAmt || 34);
          }
        }
        if (a.downed) continue;

        var curRid = _roomIdAt(ctx, ctx.M, a.x, a.y);
        var outOfRing = (st.ringX != null && st.ringY != null && st.ringR != null)
          ? (Math.hypot(a.x - st.ringX, a.y - st.ringY) > st.ringR)
          : false;
        var inDeadRoom = !!(curRid && st.deadRooms && st.deadRooms[curRid]);
        if (outOfRing || inDeadRoom) {
          if (!G.spectMode && a === G.me && G.dev) {
            a._extHp = Math.max(1, a._extHp | 0);
          } else {
            var tickSec = cfg.depressureTickSec != null ? cfg.depressureTickSec : 0.25;
            var dmgTick = cfg.depressureDmgPerTick != null ? cfg.depressureDmgPerTick : Math.max(1, Math.round((dps || 16) * tickSec));
            a._brDotAcc = (a._brDotAcc || 0) + dt;
            while (a._brDotAcc >= tickSec - 1e-6) {
              a._brDotAcc = Math.max(0, a._brDotAcc - tickSec);
              var dRes = (global.SKSanity && global.SKSanity.hpDamage)
                ? global.SKSanity.hpDamage(a._extHp, dmgTick, a._extHpMax || cfg.hpStart || 100)
                : { hp: Math.max(0, (a._extHp | 0) - dmgTick), dealt: dmgTick, dead: (a._extHp | 0) - dmgTick <= 0 };
              a._extHp = dRes.hp;
              a._hpHitT = Math.max(a._hpHitT || 0, 0.25);
              if (dRes.dead) break;
            }
            if ((a._extHp | 0) <= 0) {
              a._extHp = 0;
              a._brDotAcc = 0;
              a.downed = true;
              a.downAt = G.t;
              a.downSeq = (a.downSeq || 0) + 1;
              a.downX = a.x;
              a.downY = a.y;
              a.downRoom = curRid;
              a.woundCause = 'depressure';
              a.path = null;
              a.moving = false;
              a.doing = 0;
              a._doing = null;
              if (ctx.markDownedVisual) ctx.markDownedVisual(a, Math.PI / 2);
              if (ctx.pushDmgPopup) ctx.pushDmgPopup(a, '失压倒地!', { crit: true });
              _recordElim(st, a);
              if (ctx.addStat) ctx.addStat(a, 0, 'd', 1);
              if (ctx.logEvent) ctx.logEvent('depressure_down', { victim: a.i, room: curRid, outOfRing: outOfRing, rank: a._brRank });
              if (a === G.me && !G.spectMode && ctx.toast) {
                ctx.toast('你因失压/毒圈倒下！（第 #' + a._brRank + ' 名）');
              }
              continue;
            }
          }
        } else {
          a._brDotAcc = 0;
        }

        a._bRegenT = 0;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.tickReload === 'function') {
          global.SKWeaponEcon.tickReload(G, a, dt);
        }
      }

      st.aliveCount = G.agents.filter(function (x) { return x.alive && !x.downed; }).length;
    },

    collectInteractions: function (ctx, me, out) {
      if (!ctx || !ctx.G || !me || !Array.isArray(out)) return;
      if (!me.alive || me.downed || me.detained || (me.stunT || 0) > 0) return;
      if (typeof me.x !== 'number' || typeof me.y !== 'number') return;

      var st = ctx.G.modeState;
      if (!st || !Array.isArray(st.crates) || !st.crates.length) return;

      var best = null, bd = 1.8;
      for (var i = 0; i < st.crates.length; i++) {
        var sc = st.crates[i];
        var d = Math.hypot(sc.x - me.x, sc.y - me.y);
        if (d < bd) {
          bd = d;
          best = sc;
        }
      }
      if (best) {
        var targetId = best.id;
        out.push({
          id: 'br-crate-' + targetId,
          x: best.x,
          y: best.y,
          short: '拾取空投箱',
          pill: '[E] 拾取空投箱（+2子弹 / 回血）',
          accent: 'rgba(143,168,107,.88)',
          fg: '#D4E0B8',
          run: function () {
            var curSt = ctx.G && ctx.G.modeState;
            if (!curSt || !Array.isArray(curSt.crates)) return;
            for (var k = 0; k < curSt.crates.length; k++) {
              if (curSt.crates[k].id === targetId) {
                _pickupCrate(ctx, curSt, me, k);
                break;
              }
            }
          }
        });
      }
    },

    onKill: function (ctx, killer, victim, cause) {
      if (!ctx || !ctx.G || !victim) return;
      var st = ctx.G.modeState;
      if (!st) return;
      victim._extHp = 0;
      victim._brHpFloat = 0;
      _recordElim(st, victim);
    },

    aiTick: function (ctx, a, dt) {
      if (!a || !a.alive || a.downed || a.detained || (a.stunT || 0) > 0) return true;
      var G = ctx.G, M = ctx.M;
      var cfg = _cfg(ctx);
      var st = G.modeState || {};

      if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dt);
      if ((a._brPathT || 0) > 0) a._brPathT = Math.max(0, a._brPathT - dt);
      if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - dt);
      var B = global.SKBotBase;
      var prof = B ? B.profile('br', 'survivor') : {};

      // 路过空投箱顺手拾取
      if (Array.isArray(st.crates)) {
        for (var ci = st.crates.length - 1; ci >= 0; ci--) {
          var sc = st.crates[ci];
          if (Math.hypot(sc.x - a.x, sc.y - a.y) <= 1.25) {
            _pickupCrate(ctx, st, a, ci);
            break;
          }
        }
      }

      // 基座索敌开枪（暗室视野衰减 + 瞄准延迟 + 统一射速冷却）
      var inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
      var fireRange = inDark
        ? (prof.fireRangeDark != null ? prof.fireRangeDark : 5.2)
        : (prof.fireRangeLit != null ? prof.fireRangeLit : 7.5);
      var scan = B
        ? B.findNearestEnemy(ctx, a, fireRange, function (opp) { return !opp.detained; })
        : { tgt: null, dist: 1e9 };
      var bestOpp = scan.tgt;

      if (bestOpp && (a.bullet | 0) > 0) {
        if (B) {
          var fAng = B.updateFacing(a, bestOpp.x, bestOpp.y);
          a._faceAng = fAng;
        }
        if (a._brAimTgt !== bestOpp.i) {
          a._brAimTgt = bestOpp.i;
          a._brAimT = 0;
        }
        a._brAimT = (a._brAimT || 0) + dt;
        var aimNeed = prof.aimDelaySec != null ? prof.aimDelaySec : 0.25;
        if (a._brAimT >= aimNeed && B) {
          B.engage(ctx, a, bestOpp, scan.dist, {
            allowKnife: false,
            fireRange: fireRange,
            fireCD: prof.fireCD != null ? prof.fireCD : 0.7
          });
          a._brAimT = 0;
        }
      } else {
        a._brAimT = 0;
        a._brAimTgt = null;
      }

      var curRid = _roomIdAt(ctx, M, a.x, a.y);
      var inDead = !!(curRid && st.deadRooms && st.deadRooms[curRid]);
      var ringX = st.ringX != null ? st.ringX : 53;
      var ringY = st.ringY != null ? st.ringY : 33;
      var ringR = st.ringR != null ? st.ringR : 68;
      var ringPad = prof.ringPad != null ? prof.ringPad : 3.0;
      var nearRingEdge = Math.hypot(a.x - ringX, a.y - ringY) > Math.max(2, ringR - ringPad);
      var safeRm = ctx.roomById ? ctx.roomById(cfg.safeCenterRoom) : null;

      // 1. 若当前在失压舱室内或接近/处于毒圈外（ringR - 3），立即向安全中心 (ringX, ringY) 撤离
      if (inDead || nearRingEdge) {
        if (a._brGoalKind !== 'evac' || !a.path || !a.path.length || a._brPathT <= 0) {
          var okEvac = _walkTo(ctx, a, ringX, ringY);
          if (!okEvac && safeRm) {
            var evSp = ctx.randIn ? ctx.randIn(safeRm) : [safeRm.rect[0] + safeRm.rect[2] / 2, safeRm.rect[1] + safeRm.rect[3] / 2];
            okEvac = _walkTo(ctx, a, evSp[0], evSp[1]);
          }
          if (okEvac) {
            a._brGoalKind = 'evac';
            a._brPathT = 0.9;
          }
        }
        _moveAlong(ctx, a, dt);
        return true;
      }

      // 2. 附近 14 格内有位于安全圈与安全舱室内的空投箱时前往拾取
      var nearCrate = null, crateD = 14;
      if (Array.isArray(st.crates)) {
        for (var k = 0; k < st.crates.length; k++) {
          var cr = st.crates[k];
          if (st.deadRooms && st.deadRooms[cr.room]) continue;
          if (Math.hypot(cr.x - ringX, cr.y - ringY) > Math.max(2, ringR - 2)) continue;
          var cd = Math.hypot(cr.x - a.x, cr.y - a.y);
          if (cd < crateD) {
            crateD = cd;
            nearCrate = cr;
          }
        }
      }
      if (nearCrate) {
        if (a._brGoalKind !== 'crate' || !a.path || !a.path.length || a._brPathT <= 0) {
          if (_walkTo(ctx, a, nearCrate.x, nearCrate.y)) {
            a._brGoalKind = 'crate';
            a._brPathT = 0.85;
          }
        }
        _moveAlong(ctx, a, dt);
        return true;
      }

      // 3. 巡逻 / 向安全中心集结（只选仍在毒圈与安全舱室内的点位）
      if (!a.path || !a.path.length || a._brPathT <= 0 || a._brGoalKind === 'evac') {
        var targetRm = safeRm;
        if (!targetRm || (ringR > 22 && st.stageIdx < 2 && Math.random() < 0.45 && M && M.rooms)) {
          var safePool = M.rooms.filter(function (r) {
            if (st.deadRooms && st.deadRooms[r.id]) return false;
            if (r.rect) {
              var rcx = r.rect[0] + r.rect[2] / 2;
              var rcy = r.rect[1] + r.rect[3] / 2;
              if (Math.hypot(rcx - ringX, rcy - ringY) > Math.max(4, ringR - 2)) return false;
            }
            return true;
          });
          if (safePool.length) targetRm = safePool[Math.floor(Math.random() * safePool.length)];
        }
        if (targetRm) {
          var pSp = ctx.randIn ? ctx.randIn(targetRm) : [targetRm.rect[0] + targetRm.rect[2] / 2, targetRm.rect[1] + targetRm.rect[3] / 2];
          if (Math.hypot(pSp[0] - ringX, pSp[1] - ringY) > Math.max(2, ringR - 2)) {
            pSp = [ringX, ringY];
          }
          if (_walkTo(ctx, a, pSp[0], pSp[1])) {
            a._brGoalKind = 'patrol';
            a._brPathT = 2.4;
          }
        }
      }
      _moveAlong(ctx, a, dt);
      return true;
    },

    isOver: function (ctx) {
      var G = ctx && ctx.G;
      if (!G || !G.agents) return null;
      var st = G.modeState || {};
      var alive = G.agents.filter(function (a) { return a.alive && !a.downed; });

      if (alive.length <= 1) {
        var winner = alive[0] || null;
        if (winner) {
          winner._brRank = 1;
          if (ctx.addStat) {
            var winPts = (global.SKSanity && global.SKSanity.SCORE && global.SKSanity.SCORE.win) || 15;
            ctx.addStat(winner, winPts, null, 0);
          }
        }
        return {
          humanWin: !!(G.me && G.me.alive && !G.me.downed),
          reason: winner ? (winner.name + ' 吃鸡获胜！') : '全员失压阵亡！'
        };
      }

      if ((st.timeLeft != null ? st.timeLeft : 1) <= 0) {
        var sorted = alive.slice().sort(function (a, b) {
          var hpDiff = (b._extHp | 0) - (a._extHp | 0);
          if (hpDiff !== 0) return hpDiff;
          var sa = ctx.ensureStat ? ctx.ensureStat(a) : (a._stat || {});
          var sb = ctx.ensureStat ? ctx.ensureStat(b) : (b._stat || {});
          var kDiff = (sb.k | 0) - (sa.k | 0);
          if (kDiff !== 0) return kDiff;
          return (sb.dmg | 0) - (sa.dmg | 0);
        });
        for (var i = 0; i < sorted.length; i++) {
          sorted[i]._brRank = i + 1;
        }
        var top = sorted[0] || null;
        if (top && ctx.addStat) {
          var winPts2 = (global.SKSanity && global.SKSanity.SCORE && global.SKSanity.SCORE.win) || 15;
          ctx.addStat(top, winPts2, null, 0);
        }
        return {
          humanWin: !!(G.me && top === G.me),
          reason: top ? (top.name + ' 吃鸡获胜！') : '全员失压阵亡！'
        };
      }

      return null;
    },

    hudMeta: function (ctx) {
      var G = ctx && ctx.G;
      var st = (G && G.modeState) || {};
      var cfg = _cfg(ctx);
      var me = G && G.me;
      var total = (G && G.agents) ? G.agents.length : 15;
      var alive = st.aliveCount != null ? st.aliveCount : 0;
      var shrinkStart = cfg.ringShrinkStartSec != null ? cfg.ringShrinkStartSec : 10;
      var endR = cfg.ringEndR != null ? cfg.ringEndR : 11;
      var curR = st.ringR != null ? Math.round(st.ringR) : Math.round(cfg.ringStartR || 68);
      var nextShrink = (st.elapsed || 0) < shrinkStart
        ? Math.max(0, Math.ceil(shrinkStart - (st.elapsed || 0)))
        : null;
      var rid = (me && ctx && ctx.M) ? _roomIdAt(ctx, ctx.M, me.x, me.y) : '';
      var outOfRing = !!(me && st.ringX != null && st.ringY != null && st.ringR != null
        && Math.hypot(me.x - st.ringX, me.y - st.ringY) > st.ringR);
      var inHazard = !!((rid && st.deadRooms && st.deadRooms[rid]) || outOfRing);
      var ringLabel = nextShrink != null
        ? ('距离缩圈 ' + nextShrink + 's')
        : ((st.ringR != null && st.ringR > endR + 0.5) ? ('毒圈收缩中 · 半径 ' + curR + '格') : ('终圈决战 · 半径 ' + curR + '格'));
      return {
        title: '失压大乱斗',
        alive: alive,
        total: total,
        timeLeft: Math.ceil(st.timeLeft || 0),
        nextShrinkSec: nextShrink,
        ringR: curR,
        stageIdx: st.stageIdx | 0,
        hp: me ? (me._extHp | 0) : 0,
        hpMax: me ? (me._extHpMax || cfg.hpStart) : cfg.hpStart,
        inHazard: inHazard,
        text: '存活 ' + alive + '/' + total
          + ' · ' + ringLabel
          + (me ? (' · 生命 ' + (me._extHp | 0) + '/' + (me._extHpMax || cfg.hpStart)) : '')
          + (inHazard ? ' · ⚠毒圈/失压区' : ''),
        roleText: me ? ((me.name || '') + ' · 乱斗者') : '',
        hideProgress: true,
        hideTimer: true,
        hideNight: true,
        hidePersonal: true,
        hideTasks: true,
        hideSurv: true,
        tip: '失压大乱斗：15 人各自为战 · 空格 开枪 · E 交互 · 躲开毒圈与失压舱室，活到最后',
        downedTip: '你已倒地 · 等待本局结算',
        deadTip: '你已淘汰 · 观战至大乱斗结束'
      };
    },

    scoreMeta: function (ctx, a) {
      if (!a) return null;
      var rank = (a._brRank | 0) > 0 ? (a._brRank | 0) : null;
      var alive = !!(a.alive && !a.downed);
      var col = rank === 1 ? '#E0B66E' : (rank && rank <= 3 ? '#8FA86B' : (alive ? '#9AA6B4' : '#FF8A7A'));
      return {
        camp: rank ? ('#' + rank) : (alive ? '存活' : '淘汰'),
        campCol: col,
        extra: rank ? ('第' + rank + '名') : ''
      };
    },

    drawOverlay: function (rc, phase, T) {
      if (!rc || !rc.G || !rc.ctx) return;
      var G = rc.G, M = rc.M, ctx = rc.ctx, SX = rc.SX, SY = rc.SY;
      var st = G.modeState || {};
      var cfg = _cfg({ cfg: global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.br });

      if (phase === 'world') {
        // 1. 失压舱室脉冲红雾遮罩
        if (M && Array.isArray(M.rooms) && st.deadRooms) {
          var pulse = 0.16 + 0.10 * Math.sin(T * 4.2);
          for (var i = 0; i < M.rooms.length; i++) {
            var r = M.rooms[i];
            if (!st.deadRooms[r.id] || !r.poly || !r.poly.length) continue;
            ctx.save();
            ctx.beginPath();
            for (var p = 0; p < r.poly.length; p++) {
              var px = SX(r.poly[p][0]), py = SY(r.poly[p][1]);
              if (p === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(224, 52, 48, ' + pulse.toFixed(3) + ')';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 96, 88, 0.72)';
            ctx.lineWidth = 2;
            ctx.stroke();
            if (r.label) {
              ctx.font = '700 11px system-ui';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = 'rgba(255, 165, 158, 0.9)';
              ctx.fillText('⚠ 失压区', SX(r.label[0]), SY(r.label[1]) + 16);
            }
            ctx.restore();
          }
        }

        // 2. 空投补给箱
        if (Array.isArray(st.crates) && st.crates.length) {
          for (var c = 0; c < st.crates.length; c++) {
            var sc = st.crates[c];
            if (G.fogOn && G.extVis !== 0 && !G.dev && !G.spectMode && G.me && G.me.alive && rc.visibleAt && !rc.visibleAt(sc.x, sc.y)) {
              continue;
            }
            var sx = SX(sc.x), sy = SY(sc.y);
            var cp = 0.5 + 0.4 * Math.sin((sc.t || 0) * 4.5);
            var isMed = sc.kind === 'med';
            var ringRgb = isMed ? '143,168,107' : '212,168,98';
            var hex = isMed ? '#8FA86B' : '#D4A862';
            ctx.save();
            ctx.strokeStyle = 'rgba(' + ringRgb + ',' + cp.toFixed(2) + ')';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(sx, sy, 13, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = isMed ? '#1B241A' : '#262015';
            ctx.strokeStyle = hex;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.rect(sx - 9, sy - 8, 18, 16);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = hex;
            ctx.fillRect(sx - 1.5, sy - 5, 3, 10);
            ctx.fillRect(sx - 5, sy - 1.5, 10, 3);
            ctx.font = '600 9px system-ui';
            ctx.textAlign = 'center';
            ctx.fillStyle = isMed ? '#D4E0B8' : '#F3DFB6';
            ctx.fillText('空投箱', sx, sy - 13);
            ctx.restore();
          }
        }

        // 3. 可见存活人员连续血条（主渲染器 render.js 已统一绘制顶部连续血条，此处保留轻量脚底指示）
        if (Array.isArray(G.agents) && rc.VIEW) {
          var s = rc.VIEW.s;
          for (var ai = 0; ai < G.agents.length; ai++) {
            var ag = G.agents[ai];
            if (!ag || !ag.alive || ag.downed) continue;
            if (ag !== G.me && !G.spectMode && !G.dev && rc.canSee && !rc.canSee(ag)) continue;
            var hpMax = Math.max(1, (ag._extHpMax | 0) || cfg.hpStart || 100);
            var hpCur = Math.max(0, Math.min(hpMax, ag._extHp == null ? hpMax : (ag._extHp | 0)));
            var _ial = (typeof G._interpAlpha === 'number') ? G._interpAlpha : 1;
            var _agx = (ag._px != null && ag._py != null && Math.hypot(ag.x - ag._px, ag.y - ag._py) <= 2.5) ? (ag._px + (ag.x - ag._px) * _ial) : ag.x;
            var _agy = (ag._px != null && ag._py != null && Math.hypot(ag.x - ag._px, ag.y - ag._py) <= 2.5) ? (ag._py + (ag.y - ag._py) * _ial) : ag.y;
            var ax = SX(_agx), ay = SY(_agy) + 0.16 * s;
            var bw = 30;
            ctx.save();
            ctx.fillStyle = 'rgba(20,26,34,0.85)';
            ctx.fillRect(ax - bw / 2, ay, bw, 4);
            ctx.fillStyle = (hpCur / hpMax <= 0.35) ? '#C9443A' : '#8FA86B';
            ctx.fillRect(ax - bw / 2, ay, bw * (hpCur / hpMax), 4);
            ctx.restore();
          }
        }
        return;
      }

      if (phase === 'hud') {
        var cw = (ctx.canvas && ctx.canvas.clientWidth) || global.innerWidth || 1280;
        var ch = (ctx.canvas && ctx.canvas.clientHeight) || global.innerHeight || 720;

        // 0. 连续毒圈遮罩与边界（画在迷雾之上，保证第 0 秒起及暗室中都清晰可见）
        if (st.ringX != null && st.ringY != null && st.ringR != null && rc.VIEW) {
          var rx = SX(st.ringX);
          var ry = SY(st.ringY);
          var rPx = Math.max(2, st.ringR * rc.VIEW.s);
          var tR = st.targetR != null ? st.targetR : (cfg.ringEndR || 11);
          var targetPx = Math.max(2, tR * rc.VIEW.s);
          var ringPulse = 0.19 + 0.05 * Math.sin(T * 3.6);

          ctx.save();
          ctx.beginPath();
          ctx.rect(-24, -24, cw + 48, ch + 48);
          ctx.moveTo(rx + rPx, ry);
          ctx.arc(rx, ry, rPx, 0, Math.PI * 2, true);
          ctx.fillStyle = 'rgba(220, 38, 38, ' + ringPulse.toFixed(3) + ')';
          ctx.fill('evenodd');

          // 当前安全区亮红发光边界
          ctx.save();
          ctx.shadowColor = 'rgba(255, 77, 79, 0.85)';
          ctx.shadowBlur = 10;
          ctx.strokeStyle = '#FF4D4F';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(rx, ry, rPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // 最终安全目标圈（虚线白圈）
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(rx, ry, targetPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        var me = G.me;
        var myRid = me ? _roomIdAt(null, M, me.x, me.y) : '';
        var myOutOfRing = !!(me && st.ringX != null && st.ringY != null && st.ringR != null
          && Math.hypot(me.x - st.ringX, me.y - st.ringY) > st.ringR);
        var myInDead = !!(myRid && st.deadRooms && st.deadRooms[myRid]);
        var inHazard = !!(me && me.alive && !me.downed && !G.spectMode && (myOutOfRing || myInDead));

        if (inHazard) {
          var edgeAlpha = 0.28 + 0.14 * Math.sin(T * 6.0);
          ctx.save();
          var grad = ctx.createRadialGradient(
            cw / 2, ch / 2, Math.min(cw, ch) * 0.28,
            cw / 2, ch / 2, Math.max(cw, ch) * 0.68
          );
          grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
          grad.addColorStop(1, 'rgba(220, 38, 38, ' + edgeAlpha.toFixed(3) + ')');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, cw, ch);

          ctx.strokeStyle = 'rgba(255, 82, 82, ' + (edgeAlpha + 0.25).toFixed(3) + ')';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, cw - 6, ch - 6);

          var safeLbl = rc.roomNameById ? rc.roomNameById(cfg.safeCenterRoom) : '安全区';
          var warnTxt = '⚠ 处于毒圈/失压区！正在持续掉血，向' + safeLbl + '撤离！';
          ctx.font = '700 13px system-ui';
          var ww = ctx.measureText(warnTxt).width + 24;
          ctx.fillStyle = 'rgba(48, 10, 12, 0.92)';
          ctx.beginPath();
          ctx.rect(cw / 2 - ww / 2, 74, ww, 26);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 107, 97, 0.85)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#FFB3AC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(warnTxt, cw / 2, 87);
          ctx.restore();
        }

        // 顶部战况胶囊（存活人数 · 毒圈收缩状态 · 当前生命）
        var shrinkStart = cfg.ringShrinkStartSec != null ? cfg.ringShrinkStartSec : 10;
        var endR = cfg.ringEndR != null ? cfg.ringEndR : 11;
        var curR = st.ringR != null ? Math.round(st.ringR) : Math.round(cfg.ringStartR || 68);
        var ringTxt;
        if ((st.elapsed || 0) < shrinkStart) {
          ringTxt = '距离缩圈 ' + Math.max(0, Math.ceil(shrinkStart - (st.elapsed || 0))) + 's';
        } else if (st.ringR != null && st.ringR > endR + 0.5) {
          ringTxt = '毒圈收缩中 · 半径 ' + curR + '格';
        } else {
          ringTxt = '终圈决战 · 半径 ' + curR + '格';
        }
        var aliveN = st.aliveCount != null ? st.aliveCount : 0;
        var totalN = (G && G.agents) ? G.agents.length : 15;
        var hpTxt = me ? (' · 生命 ' + (me._extHp | 0) + '/' + (me._extHpMax || cfg.hpStart)) : '';
        var pillTxt = '失压大乱斗 · 存活 ' + aliveN + '/' + totalN
          + ' · ' + ringTxt
          + hpTxt;

        ctx.save();
        ctx.font = '600 12px system-ui';
        var pw = ctx.measureText(pillTxt).width + 22;
        ctx.fillStyle = inHazard ? 'rgba(46, 12, 14, 0.92)' : 'rgba(17, 21, 28, 0.90)';
        ctx.beginPath();
        ctx.rect(cw / 2 - pw / 2, 44, pw, 24);
        ctx.fill();
        ctx.strokeStyle = inHazard ? 'rgba(201, 68, 58, 0.82)' : 'rgba(184, 139, 74, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = inHazard ? '#FFD2CD' : '#E5E7EB';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillTxt, cw / 2, 56);
        ctx.restore();
      }
    },

    drawMiniOverlay: function (mc, T) {
      if (!mc || !mc.G || !mc.ctx) return;
      var G = mc.G, M = mc.M, ctx = mc.ctx;
      var x = mc.x, y = mc.y, k = mc.k, w = mc.w, mh = mc.mh;
      var st = G.modeState || {};

      ctx.save();

      // 1. 小地图失压舱室红雾染色
      if (M && Array.isArray(M.rooms) && st.deadRooms) {
        for (var i = 0; i < M.rooms.length; i++) {
          var r = M.rooms[i];
          if (!st.deadRooms[r.id] || !r.poly || !r.poly.length) continue;
          ctx.beginPath();
          for (var p = 0; p < r.poly.length; p++) {
            var px = x + r.poly[p][0] * k;
            var py = y + r.poly[p][1] * k;
            if (p === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(224, 52, 48, 0.38)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 96, 88, 0.85)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // 2. 小地图毒圈：圈外红区 + 亮红当前安全圈 + 白色虚线最终目标圈
      if (st.ringX != null && st.ringY != null && st.ringR != null) {
        var mx = x + st.ringX * k;
        var my = y + st.ringY * k;
        var mr = Math.max(1, st.ringR * k);
        var tr = Math.max(1, (st.targetR != null ? st.targetR : 11) * k);

        ctx.beginPath();
        ctx.rect(x - 4, y - 2, w + 8, mh + 4);
        ctx.moveTo(mx + mr, my);
        ctx.arc(mx, my, mr, 0, Math.PI * 2, true);
        ctx.fillStyle = 'rgba(224, 58, 58, 0.30)';
        ctx.fill('evenodd');

        ctx.strokeStyle = '#FF5252';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(mx, my, tr, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  };

  global.SKModes.register('br', brMode);
})(typeof window !== 'undefined' ? window : globalThis);

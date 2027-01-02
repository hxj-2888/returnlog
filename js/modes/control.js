/* =============================================================
 * SKModes['control'] · 热点争夺（Hotspot / Hardpoint Mode）
 * -------------------------------------------------------------
 * 规则（2026-12-22 用户裁定：据点夺电 → 热点争夺）：
 *   · 默认 7v7 + 1 替补（大厅竞技对抗可选 5v5 / 6v6 / 7v7）；建制军 vs 反叛军（双方同为人类，视野/数值/计分完全对称，双方无刀）。
 *   · 候选池 7 舱开局抽 4 间、排成一条固定路线（避开"复活舱紧跟"禁令），
 *     整局按 1→2→3→4→1 循环；每个热点 60s；同一时刻只有 1 个激活。
 *   · 纯血计分：热点 = 热点舱内一片手工摆好的"带掩体区域"（多边形，主流做法同 CoD Hardpoint 的
 *     hill 边界：形状写死在 zones[id]，矩形/多边形都行，不限定圆形、不强制居中、也不是整舱）；
 *     区域内只剩一方存活成员时该队 +1 分/秒（与人数无关）；
 *     争夺中 / 无人 双方均不得分；先到 150 分胜；8 分钟保底（平分骤死）。
 *   · 站点分：队伍每拿到 1 个完整分（每秒 +1 的那一刻），仍在热点区域内且存活的
 *     该队每名队员各 +1 站点分（与队伍总分分开计，复活不清零；结算表与 HUD 显示）。
 *     站点分同时累加到个人结算总分（_stat.score 的 siteScore 项），参与结算榜排序。
 *   · 复活：热点区域内人数少的一方拿优活区，多的一方拿劣活区；只有开局抛一次硬币，
 *     之后人数相等沿用上一次归属。复活点按区采样并做三层安全过滤
 *     （最坏朝向不可见 / 离敌 ≥6 米 / 不叠人），永不卡死。
 *   · 每人 100 HP 连续血量（枪伤 34，3 枪倒）；连续 5s 未受伤后每 0.25s 回 3 HP（12 HP/s）；
 *     弹匣上限 4 发、每 4s 回充 1 发；靠近尸体按交互键读条 0.6s 搜刮 +2 发。
 *     投掷物为单槽三选一（手雷 / 燃烧弹 / 烟雾弹），按 3/4/5 切换或 G 快捷抛投。
 *   · 管道双方开放：每人 20s 冷却，不随复活重置；钻出无加速。
 * 数值真源：SKSanity.MODES_EXT.control（+ AI_PROFILES.control）
 * ============================================================= */
(function (global) {
  'use strict';

  if (!global.SKModes) return;

  /* 队伍规模 → 战术分工人数：7v7 沿用 AI_PROFILES 原配比（2 锚点 / 3 前压 / 2 转点）；
     5v5 / 6v6 等比收缩并保证三角色都有人（5v5 → 2/2/1，6v6 → 2/3/1），不超出参战人数。 */
  function roleCounts(cfg, prof) {
    var n = Math.max(2, Math.min(7, (cfg && cfg.teamSize) || 7));
    var anchorN = prof && prof.anchorCount != null ? prof.anchorCount : 2;
    var pushN = prof && prof.pushCount != null ? prof.pushCount : 3;
    var rotN = prof && prof.rotateCount != null ? prof.rotateCount : 2;
    if (n < 7) {
      rotN = Math.max(1, n - 5);
      anchorN = Math.max(1, Math.min(anchorN, n - rotN - 1));
      pushN = Math.max(1, Math.min(pushN, n - anchorN - rotN));
    }
    return { anchorN: anchorN, pushN: pushN, rotN: rotN };
  }

  function getCfg(ctx) {
    var src = (ctx && ctx.cfg) ||
      (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.control) || {};
    var curMap = (global.SKMaps && typeof global.SKMaps.current === 'function' ? global.SKMaps.current() : null) || global.SKMapData || (ctx && ctx.M);
    var ma = (curMap && curMap.id && curMap.id !== 'map1' && curMap.modeAnchors && curMap.modeAnchors.control) || null;
    return {
      teamSize: src.teamSize != null ? src.teamSize : 7,
      winScore: src.winScore != null ? src.winScore : 150,
      durSec: src.durSec != null ? src.durSec : 480,
      hotspotPool: (ma && Array.isArray(ma.hotspotPool) && ma.hotspotPool.length) ? ma.hotspotPool : (Array.isArray(src.hotspotPool) && src.hotspotPool.length ? src.hotspotPool : ['bridge', 'armory', 'med', 'fun', 'ecosys', 'warehouse', 'airlock']),
      hotspotPick: (ma && ma.hotspotPick != null) ? ma.hotspotPick : (src.hotspotPick != null ? src.hotspotPick : 4),
      hotspotSec: src.hotspotSec != null ? src.hotspotSec : 60,
      hotspotWarnSec: src.hotspotWarnSec != null ? src.hotspotWarnSec : 10,
      routeBans: (ma && Array.isArray(ma.routeBans)) ? ma.routeBans : (Array.isArray(src.routeBans) ? src.routeBans : [['bridge', 'transit'], ['armory', 'med'], ['med', 'armory'], ['warehouse', 'bridge'], ['fun', 'armory'], ['airlock', 'ecosys'], ['airlock', 'med']]),
      seCluster: (ma && Array.isArray(ma.seCluster)) ? ma.seCluster : (Array.isArray(src.seCluster) ? src.seCluster : ['med', 'armory', 'fun']),
      zones: (ma && ma.zones) ? ma.zones : (src.zones || {}),
      scorePerSec: src.scorePerSec != null ? src.scorePerSec : 1,
      siteScorePerTeamPoint: src.siteScorePerTeamPoint != null ? src.siteScorePerTeamPoint : 2,
      siteScoreStatPerPoint: src.siteScoreStatPerPoint != null ? src.siteScoreStatPerPoint : 1,
      holdBonusPts: src.holdBonusPts != null ? src.holdBonusPts : 4,
      respawnSec: src.respawnSec != null ? src.respawnSec : 5,
      respawnInvulnSec: src.respawnInvulnSec != null ? src.respawnInvulnSec : 1.5,
      spawns: (ma && ma.spawns) ? ma.spawns : (src.spawns || {}),
      openSpawns: (ma && ma.openSpawns) ? ma.openSpawns : (src.openSpawns || {}),
      openPrepSec: src.openPrepSec != null ? src.openPrepSec : 3.0,
      spawnTactics: src.spawnTactics || null,
      firstWave: src.firstWave || null,
      pipeFlank: src.pipeFlank || null,
      spawnSafeDist: src.spawnSafeDist != null ? src.spawnSafeDist : 6,
      spawnSpacing: src.spawnSpacing != null ? src.spawnSpacing : 0.9,
      hpMax: src.hpMax != null ? src.hpMax : 100,
      hpStart: src.hpStart != null ? src.hpStart : 100,
      regenDelaySec: src.regenDelaySec != null ? src.regenDelaySec : 5,
      regenTickSec: src.regenTickSec != null ? src.regenTickSec : 0.25,
      regenPerTick: src.regenPerTick != null ? src.regenPerTick : 3,
      throwableWeights: src.throwableWeights || null,
      throwableDynamic: src.throwableDynamic || null,
      bulletStart: src.bulletStart != null ? src.bulletStart : 4,
      bulletMax: src.bulletMax != null ? src.bulletMax : 4,
      bulletRegenSec: src.bulletRegenSec != null ? src.bulletRegenSec : 4,
      corpseAmmo: src.corpseAmmo != null ? src.corpseAmmo : 2,
      corpseLootSec: src.corpseLootSec != null ? src.corpseLootSec : 0.6,
      corpseLootRadius: src.corpseLootRadius != null ? src.corpseLootRadius : 1.5,
      corpseSearchDist: src.corpseSearchDist != null ? src.corpseSearchDist : 10,
      medStart: src.medStart != null ? src.medStart : 0,
      pipeCooldownSec: src.pipeCooldownSec != null ? src.pipeCooldownSec : 20,
      pipeTriggerDist: src.pipeTriggerDist != null ? src.pipeTriggerDist : 14,
      pipeMaxEntryDist: src.pipeMaxEntryDist != null ? src.pipeMaxEntryDist : 9,
      pipeMinGain: src.pipeMinGain != null ? src.pipeMinGain : 8
    };
  }

  function shuffleArr(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /* 仿真遥测（蒙特卡洛数据采集，不参与任何胜负/伤害判定）：只增不改玩法 */
  function makeTel() {
    return {
      bullet: { hits: { human: 0, alien: 0 }, dmg: { human: 0, alien: 0 }, kills: { human: 0, alien: 0 },
        blocked: { human: 0, alien: 0 }, blockedOn: { human: 0, alien: 0, vip: 0 },
        hitsOn: { human: 0, alien: 0, vip: 0 }, dmgOn: { human: 0, alien: 0, vip: 0 }, killsOn: { human: 0, alien: 0, vip: 0 } },
      knife: { hits: { human: 0, alien: 0 }, dmg: { human: 0, alien: 0 }, kills: { human: 0, alien: 0 },
        hitsOn: { human: 0, alien: 0, vip: 0 }, dmgOn: { human: 0, alien: 0, vip: 0 }, killsOn: { human: 0, alien: 0, vip: 0 }, slowVip: 0 },
      throw: {
        grenade: { thrown: 0, detonated: 0, hits: 0, dmg: 0, kills: 0, smokesDispersed: 0,
          byTeam: { human: 0, alien: 0 }, hitsByTeam: { human: 0, alien: 0 }, dmgByTeam: { human: 0, alien: 0 }, killsByTeam: { human: 0, alien: 0 } },
        molotov: { thrown: 0, detonated: 0, fires: 0, ticks: 0, fireSec: 0, hits: 0, dmg: 0, kills: 0, smokeBlockedOnLand: 0,
          byTeam: { human: 0, alien: 0 }, hitsByTeam: { human: 0, alien: 0 }, dmgByTeam: { human: 0, alien: 0 }, killsByTeam: { human: 0, alien: 0 } },
        smoke: { thrown: 0, detonated: 0, firesExtinguished: 0, smokeSec: 0,
          byTeam: { human: 0, alien: 0 } }
      },
      respawn: { total: 0, good: 0, bad: 0, flips: 0, byTeam: { human: 0, alien: 0 } },
      pipe: { uses: 0, byTeam: { human: 0, alien: 0 } },
      flank: { plans: 0, assigned: 0, completed: 0, cancelled: 0 },
      loot: 0,
      hot: { time: { human: 0, alien: 0, contested: 0, empty: 0 }, roomTime: {}, rotations: 0 }
    };
  }

  /* ---------------- 路线：7 抽 4 + 禁止相邻（复活舱 = 下一热点） ---------------- */

  function routeBanned(cfg, a, b) {
    var bans = cfg.routeBans || [];
    for (var i = 0; i < bans.length; i++) {
      if (bans[i][0] === a && bans[i][1] === b) return true;
    }
    return false;
  }

  function validCycle(cfg, arr) {
    var n = arr.length;
    for (var i = 0; i < n; i++) {
      if (routeBanned(cfg, arr[i], arr[(i + 1) % n])) return false;
    }
    return true;
  }

  function findValidPerm(arr, cfg) {
    var n = arr.length;
    var used = [];
    var cur = [];
    function rec() {
      if (cur.length === n) return validCycle(cfg, cur) ? cur.slice() : null;
      for (var i = 0; i < n; i++) {
        if (used[i]) continue;
        used[i] = true;
        cur.push(arr[i]);
        var r = rec();
        if (r) return r;
        cur.pop();
        used[i] = false;
      }
      return null;
    }
    return rec();
  }

  function hasSeTripleCluster(cfg, arr) {
    var se = cfg.seCluster || ['med', 'armory', 'fun'];
    if (!se.length || arr.length < 3) return false;
    var n = arr.length;
    for (var i = 0; i < n; i++) {
      if (se.indexOf(arr[i]) >= 0 && se.indexOf(arr[(i + 1) % n]) >= 0 && se.indexOf(arr[(i + 2) % n]) >= 0) {
        return true;
      }
    }
    return false;
  }

  function validPath(cfg, arr) {
    var n = arr.length;
    for (var i = 0; i < n - 1; i++) {
      if (routeBanned(cfg, arr[i], arr[i + 1])) return false;
    }
    return true;
  }

  function findValidPath(arr, cfg) {
    var n = arr.length;
    var used = [];
    var cur = [];
    function rec() {
      if (cur.length === n) return validPath(cfg, cur) ? cur.slice() : null;
      for (var i = 0; i < n; i++) {
        if (used[i]) continue;
        if (cur.length > 0 && routeBanned(cfg, cur[cur.length - 1], arr[i])) continue;
        used[i] = true;
        cur.push(arr[i]);
        var r = rec();
        if (r) return r;
        cur.pop();
        used[i] = false;
      }
      return null;
    }
    return rec();
  }

  function buildRoute(cfg) {
    var pickN = Math.min(cfg.hotspotPick || 4, cfg.hotspotPool.length);
    var picked = null;
    var best = null;
    var isCycle = false;
    /* 优先抽「东南角三点不全部扎堆」且存在 0 冲突路线（闭合环或线性路径）的组合；最多尝试 36 次 */
    var se = cfg.seCluster || ['med', 'armory', 'fun'];
    for (var t = 0; t < 36; t++) {
      var pool = cfg.hotspotPool.slice();
      shuffleArr(pool);
      var cand = pool.slice(0, pickN);
      var seCnt = 0;
      for (var si = 0; si < cand.length; si++) if (se.indexOf(cand[si]) >= 0) seCnt++;
      picked = cand;
      if (seCnt > 2 && t < 24) continue;
      var cyc = null;
      for (var attempt = 0; attempt < 120; attempt++) {
        shuffleArr(cand);
        if (validCycle(cfg, cand) && !hasSeTripleCluster(cfg, cand)) { cyc = cand.slice(); break; }
      }
      if (!cyc) cyc = findValidPerm(cand, cfg);
      if (cyc) { best = cyc; isCycle = true; break; }
      var lin = findValidPath(cand, cfg);
      if (lin) { best = lin; isCycle = false; break; }
    }
    if (!best) {
      best = findValidPerm(picked, cfg);
      if (best) isCycle = true;
    }
    if (!best) {
      best = findValidPath(picked, cfg);
      isCycle = false;
    }
    if (!best) {
      /* 若所抽子集因禁令过密不存在 0 冲突路径，回退为冲突边最少的排列 */
      var minBans = 1e9, bestMin = null, usedM = [], curM = [];
      (function recMin() {
        if (curM.length === picked.length) {
          var bc = 0;
          for (var bi = 0; bi < curM.length - 1; bi++) {
            if (routeBanned(cfg, curM[bi], curM[bi + 1])) bc++;
          }
          if (bc < minBans) { minBans = bc; bestMin = curM.slice(); }
          return;
        }
        for (var mi = 0; mi < picked.length; mi++) {
          if (usedM[mi]) continue;
          usedM[mi] = true;
          curM.push(picked[mi]);
          recMin();
          curM.pop();
          usedM[mi] = false;
        }
      })();
      best = bestMin || picked.slice();
      isCycle = false;
    }
    /* 仅当闭合环 0 冲突时任选起点；线性路径保持首尾顺序避免把回环边转到中间 */
    if (isCycle) {
      var rot = Math.floor(Math.random() * best.length);
      return best.slice(rot).concat(best.slice(0, rot));
    }
    return best;
  }

  /* ---------------- 基础工具 ---------------- */

  function hotspotCenter(ctx, rid) {
    var r = ctx.roomById ? ctx.roomById(rid) : null;
    var cx = r ? (r.rect[0] + r.rect[2] / 2) : 50;
    var cy = r ? (r.rect[1] + r.rect[3] / 2) : 50;
    var pos = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
    return pos;
  }

  function setRoomLit(ctx, rid, on) {
    if (ctx.setRoomLit) ctx.setRoomLit(rid, !!on);
    if (ctx.G && ctx.G.litBase) ctx.G.litBase[rid] = !!on;
  }

  function computePath(ctx, ax, ay, tx, ty) {
    var finder = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
    return finder ? finder(ax, ay, tx, ty) : null;
  }

  function getThrowCfg(type) {
    var TH = (global.SKSanity && global.SKSanity.THROWABLES) || {};
    return TH[type] || TH.grenade || {
      id: 'grenade', name: '破片手雷', shortName: '手雷',
      max: 1, regenSec: 15.0, chargeSec: 0.95, minDist: 1.4, maxDist: 9.0,
      fuseSec: 0.50, radius: 2.5, innerR: 1.0, innerDmg: 68, outerDmg: 34
    };
  }

  function pickAiThrowable(ctx, cfg, a) {
    var tw = (cfg && cfg.throwableWeights) || {};
    var role = (a && a._ctrlRole) || 'default';
    var w = tw[role] || tw.default || { grenade: 0.36, molotov: 0.32, smoke: 0.32 };
    var g = w.grenade != null ? w.grenade : 0.34;
    var m = w.molotov != null ? w.molotov : 0.33;
    var s = w.smoke != null ? w.smoke : 0.33;

    /* 战局动态调整（蓝红两队完全对称）：按当前热点归属、争夺状态、转点时机与队内分流实时重算权重 */
    var G = ctx && ctx.G;
    var st = G && G.modeState;
    var dyn = (cfg && cfg.throwableDynamic) || null;
    if (st && dyn && a) {
      var hot = st.points && st.points[st.hotIdx];
      var myTeam = a.alien ? 'alien' : 'human';
      var enemyTeam = a.alien ? 'human' : 'alien';
      if (hot) {
        if (hot.contested && dyn.contested) {
          g += dyn.contested.grenade || 0;
          m += dyn.contested.molotov || 0;
          s += dyn.contested.smoke || 0;
        } else if (hot.controller === enemyTeam && dyn.enemyOwned) {
          g += dyn.enemyOwned.grenade || 0;
          m += dyn.enemyOwned.molotov || 0;
          s += dyn.enemyOwned.smoke || 0;
        } else if (hot.controller === myTeam && dyn.myOwned) {
          g += dyn.myOwned.grenade || 0;
          m += dyn.myOwned.molotov || 0;
          s += dyn.myOwned.smoke || 0;
        }
      }
      if ((st.hotT || 99) <= 15 && dyn.rotateSoon) {
        g += dyn.rotateSoon.grenade || 0;
        m += dyn.rotateSoon.molotov || 0;
        s += dyn.rotateSoon.smoke || 0;
      }
      /* 队内防扎堆：同队已有 ≥teamCapSoft 名队友带同一种道具时，按 teamCapMul 压低权重自然分流 */
      var capSoft = dyn.teamCapSoft != null ? dyn.teamCapSoft : 3;
      var capMul = dyn.teamCapMul != null ? dyn.teamCapMul : 0.45;
      var cntG = 0, cntM = 0, cntS = 0;
      var agents = (G && G.agents) || [];
      for (var i = 0; i < agents.length; i++) {
        var peer = agents[i];
        if (!peer || peer === a || peer._ctrlBench || peer.alien !== a.alien) continue;
        if (peer._throwType === 'grenade') cntG++;
        else if (peer._throwType === 'molotov') cntM++;
        else if (peer._throwType === 'smoke') cntS++;
      }
      if (cntG >= capSoft) g *= capMul;
      if (cntM >= capSoft) m *= capMul;
      if (cntS >= capSoft) s *= capMul;
    }

    var sum = Math.max(0.001, g + m + s);
    var r = Math.random() * sum;
    if (r < g) return 'grenade';
    if (r < g + m) return 'molotov';
    return 'smoke';
  }

  function getPlayerSavedThrowType() {
    /* V4.7：局内外真源唯一——直接读取当前出战背包的伤害/战术道具，不再使用旧 SKLoadoutChoice */
    if (global.SKLoadout && typeof global.SKLoadout.getActiveBag === 'function') {
      var _bag = global.SKLoadout.getActiveBag() || {};
      if (_bag.lethal === 'grenade' || _bag.lethal === 'molotov' || _bag.lethal === 'smoke') return _bag.lethal;
      if (_bag.tactical === 'smoke') return _bag.tactical;
    }
    return 'grenade';
  }

  function setPlayerThrowType(ctx, a, nextType) {
    if (nextType !== 'grenade' && nextType !== 'molotov' && nextType !== 'smoke') return false;
    /* V4.7：写回 SKLoadout 当前出战背包对应槽位（smoke → tactical，grenade/molotov → lethal），保证局内外同源 */
    if (global.SKLoadout && typeof global.SKLoadout.setBagField === 'function') {
      var _idx = (typeof global.SKLoadout.getActiveBagIndex === 'function') ? global.SKLoadout.getActiveBagIndex() : 0;
      var _slot = (nextType === 'smoke') ? 'tactical' : 'lethal';
      global.SKLoadout.setBagField(_idx, _slot, nextType);
    }
    if (!a) return true;
    a._wantThrowType = nextType;
    var tc = getThrowCfg(nextType);
    /* 开局准备期（原地待命、投掷入口已锁）：直接换好本局开局投掷物，不必等下次复活 */
    var stNow = ctx && ctx.G && ctx.G.modeState;
    if (stNow && (stNow.openT || 0) > 0 && a.alive && !a.downed && !a.detained) {
      a._throwType = nextType;
      a._activeSlot = 1;
      a._ctrlNades = tc.max != null ? tc.max : 1;
      a._nadeRegenT = 0;
      a._nadeCharge = null;
      if (ctx && ctx.G && !ctx.G.spectMode && a === ctx.G.me && ctx.toast) {
        ctx.toast('开局已切换战术道具：' + tc.name);
      }
      syncLoadoutBar(ctx);
      return true;
    }
    var isDead = (!a.alive || a.downed);
    if (isDead) {
      if (ctx && ctx.G && !ctx.G.spectMode && a === ctx.G.me && ctx.toast) {
        ctx.toast('已切换复活战术道具：' + tc.name + '（复活立即生效）');
      }
    } else if (ctx && ctx.G && !ctx.G.spectMode && a === ctx.G.me && ctx.toast) {
      ctx.toast('已预约下次复活切换为：' + tc.name + '（当前持有 ' + getThrowCfg(a._throwType || 'grenade').name + '）');
    }
    syncLoadoutBar(ctx);
    return true;
  }

  function syncLoadoutBar(ctx) {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('ctrl-loadout-bar');
    if (el) el.style.display = 'none';
  }

  function resetCombatStats(ctx, agent, cfg, isInit) {
    var G = ctx && ctx.G;
    var isPlayer = !!(G && !G.spectMode && agent === G.me);
    agent.alive = true;
    agent.downed = false;
    agent.exiled = false;
    agent.detained = false;
    agent.ghost = false;
    agent.path = null;
    agent.moving = false;
    agent.doing = 0;
    agent._doing = null;
    agent.stunT = 0;
    agent.drag = null;
    agent.draggedBy = null;
    agent.bullet = cfg.bulletStart;
    agent.medkit = cfg.medStart;
    agent.knife = 0;
    agent.knifeCD = 0;
    agent._extHp = cfg.hpStart;
    agent._extHpMax = cfg.hpMax;
    agent._activeSlot = 1;
    agent._throwType = isPlayer ? (agent._wantThrowType || getPlayerSavedThrowType()) : pickAiThrowable(ctx, cfg, agent);
    if (isPlayer) agent._wantThrowType = agent._throwType;
    agent._ctrlNades = 1;
    agent._nadeAmmo = 1;
    agent._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
    agent._throwBag[agent._throwType] = 1;
    agent._nadeRegenT = 0;
    agent._nadeCharge = null;
    agent._aiNadeCD = 3.0 + Math.random() * 4.0;
    agent._respawnT = 0;
    agent._respawnNoFire = true; /* V4.7：刚复活未开火前属于保护期，可按 B 立即换包 */
    agent._bRegenT = 0;
    agent._lastHp = cfg.hpStart;
    agent._regenDelay = cfg.regenDelaySec;
    agent._regenAcc = 0;
    agent._lootTarget = null;
    agent._lootT = 0;
    agent._lootX = 0;
    agent._lootY = 0;
    agent._ammoLooted = false;
    agent._ctrlPathT = 0;
    agent._ctrlHotIdx = -1;
    agent._ctrlPtId = null;
    agent._pipeGoal = null;
    agent._extInvulnT = cfg.respawnInvulnSec != null ? cfg.respawnInvulnSec : 1.5;
    agent._extShield = 0;
    agent.rushT = 0;
    agent.pipeRushT = 0;
    if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
      /* V4.7 复活换背包：开局初始化重置积分；阵亡复活强制重跑 initAgent(resetCredits:false) 保留本局积分并应用最新背包 */
      if (isInit) global.SKWeaponEcon.initAgent(G, agent, { resetCredits: true });
      else global.SKWeaponEcon.initAgent(G, agent, { resetCredits: false });
      /* V4.8 补充：每次复活按当前背包各持 1 件伤害道具与战术道具（如 手雷 + 烟雾弹），不再只带单一种类 */
      var _spawnThrow = isPlayer ? (agent._wantThrowType || getPlayerSavedThrowType()) : agent._throwType;
      if (typeof global.SKWeaponEcon.initBagThrowables === 'function') {
        global.SKWeaponEcon.initBagThrowables(G, agent, { throwType: _spawnThrow });
      } else {
        agent._throwType = _spawnThrow;
        agent._nadeAmmo = 1;
        agent._ctrlNades = 1;
        agent._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
        agent._throwBag[agent._throwType || 'grenade'] = 1;
      }
    }
    agent._aiSwappedLife = false; /* V4.8：每条命保护期仅允许 AI 即时换包一次（同人类 B 键规则） */
    /* 注意：_pipeCD 不在这里清零——管道冷却不随复活重置 */
  }

  function placeAgent(ctx, a, pt) {
    if (ctx.respawnAgent) ctx.respawnAgent(a, pt.room);
    a.x = pt.x;
    a.y = pt.y;
  }

  function agentIdx(G, body) {
    var agents = G.agents || [];
    for (var i = 0; i < agents.length; i++) if (agents[i] === body) return i;
    return -1;
  }

  /* ---------------- 复活点：优/劣区 + 三层安全过滤 ---------------- */

  function pointSafe(ctx, x, y, enemies, safeDist) {
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      var dx = x - e.x, dy = y - e.y;
      /* 任何视野规则（亮区视口/手电锥/近身圆/亮走廊）都要求落在 10.5×6.5 视口内 */
      if (Math.abs(dx) > 10.6 || Math.abs(dy) > 6.6) continue;
      if (dx * dx + dy * dy < safeDist * safeDist) return false;
      if (ctx.seenBy && ctx.seenBy(e, x, y)) return false;
    }
    /* 避让活跃燃烧瓶火圈与即将引爆手雷杀伤半径，防止复活在火里或雷上 */
    var st = ctx && ctx.G && ctx.G.modeState;
    if (st) {
      var fires = st.firePools;
      if (fires && fires.length) {
        for (var fi = 0; fi < fires.length; fi++) {
          var fp = fires[fi];
          if (!fp || (fp.t != null && fp.t <= 0)) continue;
          var fr = (fp.r || 2.35) + 0.55;
          var fdx = x - fp.x, fdy = y - fp.y;
          if (fdx * fdx + fdy * fdy <= fr * fr) return false;
        }
      }
      var nades = st.grenades;
      if (nades && nades.length) {
        for (var gi = 0; gi < nades.length; gi++) {
          var gr = nades[gi];
          if (!gr || gr.tType === 'smoke') continue;
          if (gr.phase !== 'fuse' && gr.phase !== 'fly') continue;
          var gRad = (gr.r || 2.5) + 0.7;
          var gx = gr.tx != null ? gr.tx : gr.x;
          var gy = gr.ty != null ? gr.ty : gr.y;
          var gdx = x - gx, gdy = y - gy;
          if (gdx * gdx + gdy * gdy <= gRad * gRad) return false;
          if (gr.x != null && gr.y != null && (gr.x !== gx || gr.y !== gy)) {
            var gcx = x - gr.x, gcy = y - gr.y;
            if (gcx * gcx + gcy * gcy <= gRad * gRad) return false;
          }
        }
      }
      var blasts = st.nadeBlasts;
      if (blasts && blasts.length) {
        for (var bi2 = 0; bi2 < blasts.length; bi2++) {
          var nb = blasts[bi2];
          if (!nb || (nb.t != null && nb.t <= 0)) continue;
          var br = (nb.r || 2.5) + 0.5;
          var bdx = x - nb.x, bdy = y - nb.y;
          if (bdx * bdx + bdy * bdy <= br * br) return false;
        }
      }
    }
    return true;
  }

  function gapToLiving(a, living, x, y) {
    var best = 1e9;
    for (var i = 0; i < living.length; i++) {
      var o = living[i];
      if (o === a) continue;
      var d = Math.hypot(o.x - x, o.y - y);
      if (d < best) best = d;
    }
    return best;
  }

  function zonePoints(ctx, zone) {
    var pts = [];
    var r = zone.r != null ? zone.r : 1.0;
    var step = 0.3;
    var n = Math.ceil(r / step);
    var geo = global.SKGeo;
    var zrm = (zone && zone.room && ctx.roomById) ? ctx.roomById(zone.room) : null;
    for (var iy = -n; iy <= n; iy++) {
      for (var ix = -n; ix <= n; ix++) {
        var dx = ix * step, dy = iy * step;
        if (dx * dx + dy * dy > r * r + 1e-6) continue;
        var x = zone.x + dx, y = zone.y + dy;
        if (ctx.free && !ctx.free(x, y)) continue;
        if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.32)) continue;
        /* 2026-12-31：只接受舱内主连通域，拒绝被掩体/墙围死的边缘口袋（可站立但走不出去） */
        if (geo && zrm && typeof geo.inRoomMain === 'function' && !geo.inRoomMain(zrm, x, y, 0.32)) continue;
        pts.push([x, y]);
      }
    }
    if (!pts.length) {
      var mp = (geo && zrm && typeof geo.roomMainPoint === 'function') ? geo.roomMainPoint(zrm, 0.32) : null;
      if (mp) pts.push([mp[0], mp[1]]);
      else {
        var nf = ctx.nearestFree ? ctx.nearestFree(zone.x, zone.y) : [zone.x, zone.y];
        pts.push(nf);
      }
    }
    return pts;
  }

  /* 开局均匀铺开：在 zone 内用最远点采样（farthest-point sampling）取 n 个落点。
     · 首个点取在随机方位角 θ 的 0.7r 环上（每局角度不同，避免机械重复）；
     · 之后每次取「到已选点集合最近距离最大」的候选，最终 n 个点在整个圈内均匀分散；
     · 只从 zonePoints（free 过滤后的格点）里选，天然避开墙体/家具。 */
  function spreadPointsInZone(ctx, zone, n, seedAng) {
    if (!zone || !(n > 0)) return [];
    var pts = zonePoints(ctx, zone);
    var r = zone.r != null ? zone.r : 1.0;
    var a0 = (seedAng != null && isFinite(seedAng)) ? seedAng : Math.random() * Math.PI * 2;
    var sx = zone.x + Math.cos(a0) * r * 0.7, sy = zone.y + Math.sin(a0) * r * 0.7;
    var bi = 0, bd = 1e9;
    for (var i = 0; i < pts.length; i++) {
      var d0 = Math.hypot(pts[i][0] - sx, pts[i][1] - sy);
      if (d0 < bd) { bd = d0; bi = i; }
    }
    var chosen = [pts[bi]];
    while (chosen.length < n && chosen.length < pts.length) {
      var best = -1, bestD = -1;
      for (var j = 0; j < pts.length; j++) {
        var p = pts[j], md = 1e9;
        for (var k = 0; k < chosen.length; k++) {
          var dd = Math.hypot(p[0] - chosen[k][0], p[1] - chosen[k][1]);
          if (dd < md) md = dd;
        }
        if (md > bestD + 1e-9) { bestD = md; best = j; }
      }
      if (best < 0) break;
      chosen.push(pts[best]);
    }
    return chosen;
  }

  function roomPoints(ctx, room, step) {
    var rect = room.rect, pad = 0.7;
    var out = [];
    for (var y = rect[1] + pad; y <= rect[1] + rect[3] - pad; y += step) {
      for (var x = rect[0] + pad; x <= rect[0] + rect[2] - pad; x += step) {
        if (!ctx.free || ctx.free(x, y)) {
          if (!global.SKGeo || typeof global.SKGeo.canStand !== 'function' || global.SKGeo.canStand(x, y, 0.32)) {
            if (!global.SKGeo || typeof global.SKGeo.inRoomMain !== 'function' || global.SKGeo.inRoomMain(room, x, y, 0.32)) out.push([x, y]);
          }
        }
      }
    }
    return out;
  }

  /* ---------------- 正统“抢活”：优势复活点由双方站位动态争夺 ----------------
     CoD Hardpoint 式机制（2026-12-23 用户裁定）：
       · 不再给某队永久固定优/劣身份；每次复活都按「热点内人少方默认拿较近优活
         + 敌方对两侧复活区的逼近压力」重算，默认侧被压到就翻边（spawn flip）。
       · 敌方踩在复活区附近 / 架住复活区出口时压力升高：谁推进到对方复活区，
         谁就把对方从这一侧“抢”走；被抢方退到另一侧，若另一侧也被压则取压力
         更低的一侧。
       · 压力只是选侧依据；落点仍必须通过原有的离敌 ≥6 米、24 朝向不可见、
         0.9 米间距过滤，不允许“抢活”把玩家/AI 生成在敌人脸上。 */
  var SPAWN_PUSH_R = 11.0;   /* 敌方从复活区边缘量起 11 米内开始计入抢活压力 */
  function spawnPressureAt(ctx, zone, enemies) {
    if (!zone || !enemies || !enemies.length) return 0;
    var zr = zone.r != null ? zone.r : 1.0;
    var sum = 0;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e || !e.alive || e.downed || e.detained) continue;
      var d = Math.hypot(e.x - zone.x, e.y - zone.y) - zr;
      if (d > SPAWN_PUSH_R) continue;
      var w = 1 - Math.max(0, d) / SPAWN_PUSH_R;
      if (d <= 1.5) w = 1.25;                  /* 已踩到复活区：强抢占 */
      if (ctx.seenBy && ctx.seenBy(e, zone.x, zone.y)) w *= 1.35; /* 能架住复活区出口：压力更高 */
      sum += w;
    }
    return sum;
  }

  function zoneHasSpawnPoint(ctx, cfg, zone, a, living) {
    if (!zone) return false;
    var enemies = [];
    for (var i = 0; i < living.length; i++) {
      if (ctx.isHostile && ctx.isHostile(a, living[i])) enemies.push(living[i]);
    }
    var safeDist = cfg.spawnSafeDist != null ? cfg.spawnSafeDist : 6;
    var minGap = (cfg.spawnSpacing != null ? cfg.spawnSpacing : 0.9) * 0.45;
    var pts = zonePoints(ctx, zone);
    for (var pi = 0; pi < pts.length; pi++) {
      var x = pts[pi][0], y = pts[pi][1];
      if (!pointSafe(ctx, x, y, enemies, safeDist)) continue;
      if (gapToLiving(a, living, x, y) < minGap) continue;
      return true;
    }
    return false;
  }

  function chooseSpawnRole(ctx, cfg, st, a, hot, living) {
    var set = (cfg.spawns && cfg.spawns[hot.id]) || {};
    var zoneGood = set.good || set.bad, zoneBad = set.bad || set.good;
    if (!zoneGood || !zoneBad) return { role: 'good', base: 'good' };
    /* 默认侧：热点内人少的一方拿较近的优活；人数相等沿用上次归属（开局不再分优劣，
       首次需要默认侧时才抛一次硬币，之后人数相等沿用）。 */
    var cnt = hillCounts(ctx, cfg, hot);
    if (cnt.hum < cnt.ali) st.goodTeam = 'human';
    else if (cnt.ali < cnt.hum) st.goodTeam = 'alien';
    if (st.goodTeam !== 'human' && st.goodTeam !== 'alien') st.goodTeam = Math.random() < 0.5 ? 'human' : 'alien';
    var team = a.alien ? 'alien' : 'human';
    var base = (team === st.goodTeam) ? 'good' : 'bad';
    var other = base === 'good' ? 'bad' : 'good';
    var zBase = base === 'good' ? zoneGood : zoneBad;
    var zOther = other === 'good' ? zoneGood : zoneBad;
    var enemies = [];
    for (var i = 0; i < living.length; i++) {
      if (ctx.isHostile && ctx.isHostile(a, living[i])) enemies.push(living[i]);
    }
    /* 多复活点池动态轮散（如 Map 2 配置了 3+ 活跃复活区）：
       安全硬条件 + 敌方压制惩罚 + 同队最近 2 次刷点降温 + 避开敌方刚刷新的同一舱室；
       未配置 set.pool（如 Map 1）时 100% 走原有双区逻辑。 */
    if (Array.isArray(set.pool) && set.pool.length >= 3) {
      var enemyTeam = team === 'human' ? 'alien' : 'human';
      if (!st._lastSpawnRoom) st._lastSpawnRoom = { human: [], alien: [] };
      var ownHist = st._lastSpawnRoom[team] || [];
      var eneHist = st._lastSpawnRoom[enemyTeam] || [];
      var bestIdx = 0;
      var bestScore = -1e9;
      for (var pi = 0; pi < set.pool.length; pi++) {
        var pz = set.pool[pi];
        if (!pz) continue;
        var hasPt = zoneHasSpawnPoint(ctx, cfg, pz, a, living);
        var pres = spawnPressureAt(ctx, pz, enemies);
        var sc = (hasPt ? 1.0 : -3.0) - pres;
        /* 距离衰减：近点无敌情时优先近点，避免池内被随机/噪声甩去跨图远点 */
        sc -= Math.hypot(pz.x - hot.x, pz.y - hot.y) / 50;
        /* 默认优活区亲和：当前队伍默认侧保留 +0.25 的稳定偏好 */
        if (zBase && pz.room === zBase.room) sc += 0.25;
        /* 同队最近刷点只做轻度轮散（-0.15 / -0.08），不再把下一名队友赶去远角 */
        if (ownHist.length > 0 && ownHist[ownHist.length - 1] === pz.room) sc -= 0.15;
        else if (ownHist.length > 1 && ownHist[ownHist.length - 2] === pz.room) sc -= 0.08;
        if (eneHist.length > 0 && eneHist[eneHist.length - 1] === pz.room) sc -= 0.65;
        else if (eneHist.length > 1 && eneHist[eneHist.length - 2] === pz.room) sc -= 0.30;
        sc += (Math.random() - 0.5) * 0.08;
        if (sc > bestScore) { bestScore = sc; bestIdx = pi; }
      }
      var chosenPoolZone = set.pool[bestIdx] || zBase;
      var poolRole = 'pool:' + bestIdx;
      if (chosenPoolZone.room === zoneGood.room) poolRole = 'good';
      else if (chosenPoolZone.room === zoneBad.room) poolRole = 'bad';
      return {
        role: poolRole,
        base: base,
        poolZone: chosenPoolZone,
        poolIdx: bestIdx,
        pBase: spawnPressureAt(ctx, zBase, enemies),
        pOther: spawnPressureAt(ctx, zOther, enemies)
      };
    }
    var pBase = spawnPressureAt(ctx, zBase, enemies);
    var pOther = spawnPressureAt(ctx, zOther, enemies);
    var sBase = (zoneHasSpawnPoint(ctx, cfg, zBase, a, living) ? 0.35 : -2.0) - pBase;
    var sOther = (zoneHasSpawnPoint(ctx, cfg, zOther, a, living) ? 0.35 : -2.0) - pOther;
    /* 默认侧有 0.35 的守位偏好：只有另一侧明显更安全（压差 > 0.35）或默认侧已没有
       安全落点时才翻边；这就是“抢活”——把敌人从默认侧逼走/顶回另一侧。 */
    var role = (sOther > sBase + 0.35) ? other : base;
    /* 三档复活防堵：仅当热点配置了可选 set.fallback 且主/副两侧均受高压或无安全落点时启用 */
    if (set.fallback && sBase <= 0 && sOther <= 0) {
      var pFallback = spawnPressureAt(ctx, set.fallback, enemies);
      var hasFallback = zoneHasSpawnPoint(ctx, cfg, set.fallback, a, living);
      var sFallback = (hasFallback ? 0.35 : -2.0) - pFallback;
      if (hasFallback && sFallback > Math.max(sBase, sOther)) {
        return { role: 'fallback', base: base, pBase: pBase, pOther: pOther, pFallback: pFallback };
      }
    }
    return { role: role, base: base, pBase: pBase, pOther: pOther };
  }

  /* ---------------- 抢活 AI：队伍级复活区压力档位（只给档位/布尔，不暴露敌方坐标） ---------------- */
  function updateSpawnTactics(ctx, cfg, st, hot, dt) {
    if (!st || !hot) return;
    /* 开局阶段尚未确定默认侧（goodTeam=null）：不计算压力档位，避免把两队都当成“劣活” */
    if (st.goodTeam !== 'human' && st.goodTeam !== 'alien') { st.spawnTactics = null; return; }
    if (st.spawnTacticsT > 0) { st.spawnTacticsT -= dt; return; }
    st.spawnTacticsT = 0.4;
    var ST = cfg.spawnTactics || {};
    var G = ctx.G, agents = (G && G.agents) || [];
    var set = (cfg.spawns && cfg.spawns[hot.id]) || {};
    var good = set.good, bad = set.bad;
    /* 多复活池（3+ 活跃区）：护活/抢活压力评估读取整个池，不再只看 good/bad 双区 */
    var pool = (Array.isArray(set.pool) && set.pool.length >= 3) ? set.pool : null;
    if ((!good || !bad) && !pool) { st.spawnTactics = null; return; }
    var liveH = [], liveA = [];
    for (var i = 0; i < agents.length; i++) {
      var ag = agents[i];
      if (!ag || ag._ctrlBench || !ag.alive || ag.downed || ag.detained) continue;
      if (ag.alien) liveA.push(ag); else liveH.push(ag);
    }
    /* p[team]：敌对 team 的存活成员对两侧复活区造成的逼近压力 */
    var p = {
      human: { good: spawnPressureAt(ctx, good, liveA), bad: spawnPressureAt(ctx, bad, liveA) },
      alien: { good: spawnPressureAt(ctx, good, liveH), bad: spawnPressureAt(ctx, bad, liveH) }
    };
    var defP = ST.ownDefendPressure != null ? ST.ownDefendPressure : 0.75;
    var vulnP = ST.enemyPushPressure != null ? ST.enemyPushPressure : 0.35;
    function info(team, enemy) {
      var base = (team === st.goodTeam) ? 'good' : 'bad';
      var enemyBase = (enemy === st.goodTeam) ? 'good' : 'bad';
      var baseP = p[team][base];
      var enemyBaseP = p[enemy][enemyBase];   /* 我方对“敌方默认侧”的逼近压力 */
      var guardZone = (base === 'good') ? good : bad;
      var weakZone = (enemyBase === 'good') ? good : bad;
      if (pool) {
        /* 我方复活池里被敌方压得最重的一区 = 护活目标；
           敌方复活池里我方压得最轻的一区 = 逼抢（spawnFlip）目标 */
        var enemiesOfTeam = (team === 'human') ? liveA : liveH;
        var ours = (team === 'human') ? liveH : liveA;
        var maxP = -1, minP = 1e9, maxZ = guardZone, minZ = weakZone;
        for (var zi = 0; zi < pool.length; zi++) {
          var pz = pool[zi];
          if (!pz) continue;
          var prT = spawnPressureAt(ctx, pz, enemiesOfTeam);
          if (prT > maxP) { maxP = prT; maxZ = pz; }
          var prO = spawnPressureAt(ctx, pz, ours);
          if (prO < minP) { minP = prO; minZ = pz; }
        }
        if (maxP >= 0) { baseP = maxP; guardZone = maxZ; }
        if (minP < 1e9) { enemyBaseP = minP; weakZone = minZ; }
      }
      return {
        base: base,
        pGood: +p[team].good.toFixed(2), pBad: +p[team].bad.toFixed(2),
        basePressure: +baseP.toFixed(2),
        threatened: baseP >= defP,
        enemyBasePressure: +enemyBaseP.toFixed(2),
        vulnerable: enemyBaseP <= vulnP,
        zone: guardZone || null,
        enemyZone: weakZone || null,
        usingPool: !!pool
      };
    }
    st.spawnTactics = { hotId: hot.id, human: info('human', 'alien'), alien: info('alien', 'human') };
  }

  /* 护活目标：己方默认复活区附近、真实可见（墙/烟挡住不算）的敌人 */
  function findGuardTarget(ctx, hot, a, zone, clearR) {
    var G = ctx.G, agents = (G && G.agents) || [];
    var best = null, bd = 1e9;
    var rr = (zone.r != null ? zone.r : 1.0) + clearR;
    for (var i = 0; i < agents.length; i++) {
      var e = agents[i];
      if (!e || e === a || e._ctrlBench || !e.alive || e.downed || e.detained) continue;
      if (!ctx.isHostile || !ctx.isHostile(a, e)) continue;
      var dz = Math.hypot(e.x - zone.x, e.y - zone.y);
      if (dz > rr) continue;
      var da = Math.hypot(e.x - a.x, e.y - a.y);
      if (da >= bd) continue;
      if (ctx.losNow && !ctx.losNow(a.x, a.y, e.x, e.y)) continue;
      if (smokeBlocked(ctx, a.x, a.y, e.x, e.y)) continue;
      bd = da; best = e;
    }
    return best;
  }

  /* 护活站位：复活区朝热点方向的外环，按序号左右错开 */
  function guardHoldSpot(ctx, hot, zone, idx) {
    var r = zone.r != null ? zone.r : 1.0;
    var dx = hot.x - zone.x, dy = hot.y - zone.y, L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    var back = r + 2.8 + (idx | 0) * 1.2;
    var lat = (idx | 0) === 0 ? 0 : ((idx | 0) === 1 ? 1.8 : -1.8);
    var x = zone.x + dx * back - dy * lat;
    var y = zone.y + dy * back + dx * lat;
    if (ctx.free && !ctx.free(x, y)) {
      var pr = ctx.nearestFree ? ctx.nearestFree(x, y) : [x, y];
      return { x: pr[0], y: pr[1] };
    }
    return { x: x, y: y };
  }

  /* 首轮错峰待机点：热点区外 3.5 米、朝己方复活区方向、按 lane 0/1/2 横向错开 */
  function waveHoldSpot(ctx, cfg, st, hot, a, lane) {
    var team = a.alien ? 'alien' : 'human';
    var set = (cfg.spawns && cfg.spawns[hot.id]) || {};
    var baseRole = (team === st.goodTeam) ? 'good' : 'bad';
    var z = set[baseRole] || set.good || set.bad;
    /* 多复活池：待机方向优先跟随队伍最近一次真实刷点所在的活跃池区，其次取离默认侧最近的池区 */
    if (Array.isArray(set.pool) && set.pool.length >= 3) {
      var poolZ = null;
      var hist0 = st && st._lastSpawnRoom && st._lastSpawnRoom[team];
      if (hist0 && hist0.length) {
        var lastRoom = hist0[hist0.length - 1];
        for (var pj = 0; pj < set.pool.length; pj++) {
          if (set.pool[pj] && set.pool[pj].room === lastRoom) { poolZ = set.pool[pj]; break; }
        }
      }
      if (!poolZ && z) {
        var bestPoolD = 1e9;
        for (var pk = 0; pk < set.pool.length; pk++) {
          var pzk = set.pool[pk];
          if (!pzk) continue;
          var pd = Math.hypot(pzk.x - z.x, pzk.y - z.y);
          if (pd < bestPoolD) { bestPoolD = pd; poolZ = pzk; }
        }
      }
      if (poolZ) z = poolZ;
    }
    if (!z || !hot.poly || !hot.poly.length) return { x: a.x, y: a.y };
    var dx = z.x - hot.x, dy = z.y - hot.y, L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    var dOut = 0;
    for (var rr = 0; rr <= 30; rr += 0.5) {
      if (!pointInPoly(hot.x + dx * rr, hot.y + dy * rr, hot.poly)) { dOut = rr; break; }
    }
    if (dOut <= 0) dOut = zoneDist(hot, hot.x, hot.y) + 6;
    var dist = dOut + 3.5;
    var lat = ((lane != null ? lane : 1) - 1) * 2.4;
    var x = hot.x + dx * dist - dy * lat;
    var y = hot.y + dy * dist + dx * lat;
    if (ctx.free && !ctx.free(x, y)) {
      var pr = ctx.nearestFree ? ctx.nearestFree(x, y) : [x, y];
      x = pr[0]; y = pr[1];
    }
    return { x: x, y: y };
  }

  function pickSpawnPoint(ctx, cfg, st, a, role, living, overrideZone) {
    var hot = st.points[st.hotIdx] || st.points[0];
    var set = cfg.spawns[hot.id] || {};
    var poolZone = overrideZone || null;
    if (!poolZone && typeof role === 'string' && role.indexOf('pool:') === 0 && Array.isArray(set.pool)) {
      var pIdx = parseInt(role.slice(5), 10);
      if (pIdx >= 0 && pIdx < set.pool.length) poolZone = set.pool[pIdx];
    }
    var zone = poolZone || set[role] || set.good || set.bad || { room: hot.id, x: hot.x, y: hot.y, r: 1.5 };
    var enemies = [];
    for (var i = 0; i < living.length; i++) {
      if (ctx.isHostile && ctx.isHostile(a, living[i])) enemies.push(living[i]);
    }
    var safeDist = cfg.spawnSafeDist;
    var spacing = cfg.spawnSpacing;

    /* 1) 优/劣复活区内：硬过滤（不可见 + 不贴脸），再按间距分档 */
    var pts = zonePoints(ctx, zone);
    var goodPts = [], okPts = [];
    for (var p = 0; p < pts.length; p++) {
      var x = pts[p][0], y = pts[p][1];
      if (!pointSafe(ctx, x, y, enemies, safeDist)) continue;
      var gap = gapToLiving(a, living, x, y);
      if (gap >= spacing) goodPts.push(pts[p]);
      else if (gap >= spacing * 0.45) okPts.push(pts[p]);
    }
    var arr = goodPts.length ? goodPts : okPts;
    if (arr.length) {
      /* 复活圈扩大（r=2.4）后按“铺开”选点：优先取与最近存活角色距离最大的一档；
         距离超过 2.6 米后视为并列、从中随机取一个（既均匀又保留随机性）。 */
      var cap = 2.6, spreadCands = [], bestGc = -1;
      for (var ai2 = 0; ai2 < arr.length; ai2++) {
        var gc = Math.min(gapToLiving(a, living, arr[ai2][0], arr[ai2][1]), cap);
        if (gc > bestGc + 1e-6) { bestGc = gc; spreadCands = [arr[ai2]]; }
        else if (gc > bestGc - 1e-6) spreadCands.push(arr[ai2]);
      }
      var pick = spreadCands[Math.floor(Math.random() * spreadCands.length)];
      return { x: pick[0], y: pick[1], room: zone.room };
    }

    /* 2) 同舱兜底：整个房间撒点找安全点，取离区心最近 */
    var room = ctx.roomById ? ctx.roomById(zone.room) : null;
    var best = null, bestD = 1e9, bestAny = null, bestAnyD = 1e9;
    if (room) {
      var rp = roomPoints(ctx, room, 0.65);
      for (var q = 0; q < rp.length; q++) {
        var qx = rp[q][0], qy = rp[q][1];
        if (!pointSafe(ctx, qx, qy, enemies, safeDist)) continue;
        var d = Math.hypot(qx - zone.x, qy - zone.y);
        var g2 = gapToLiving(a, living, qx, qy);
        if (g2 >= spacing && d < bestD) { bestD = d; best = rp[q]; }
        if (d < bestAnyD) { bestAnyD = d; bestAny = rp[q]; }
      }
    }
    if (best) return { x: best[0], y: best[1], room: zone.room };

    /* 3) 换舱：按到热点的直线距离由近到远，找第一个有安全点的舱。
       第一轮必须跳过当前热点房本身与距热点中心 < 18 米的紧邻房（防贴脸复活）；
       只有全船无解时才放开限制做第二轮。 */
    var hx = hot.x, hy = hot.y;
    var rooms = (ctx.M && ctx.M.rooms ? ctx.M.rooms : []).slice();
    rooms.sort(function (r1, r2) {
      var c1x = r1.rect[0] + r1.rect[2] / 2, c1y = r1.rect[1] + r1.rect[3] / 2;
      var c2x = r2.rect[0] + r2.rect[2] / 2, c2y = r2.rect[1] + r2.rect[3] / 2;
      return Math.hypot(c1x - hx, c1y - hy) - Math.hypot(c2x - hx, c2y - hy);
    });
    function scanRoomsForSpawn(guardHot) {
      for (var ri = 0; ri < rooms.length; ri++) {
        var rm = rooms[ri];
        if (rm.id === zone.room) continue;
        if (guardHot) {
          if (rm.id === hot.id) continue;
          var rcx = rm.rect[0] + rm.rect[2] / 2, rcy = rm.rect[1] + rm.rect[3] / 2;
          if (Math.hypot(rcx - hx, rcy - hy) < 18) continue;
        }
        var pts2 = roomPoints(ctx, rm, 0.8);
        var rb = null, rbd = 1e9;
        for (var j = 0; j < pts2.length; j++) {
          if (!pointSafe(ctx, pts2[j][0], pts2[j][1], enemies, safeDist)) continue;
          if (gapToLiving(a, living, pts2[j][0], pts2[j][1]) < 0.5) continue;
          var dd = Math.hypot(pts2[j][0] - hx, pts2[j][1] - hy);
          if (dd < rbd) { rbd = dd; rb = pts2[j]; }
        }
        if (rb) return { x: rb[0], y: rb[1], room: rm.id };
      }
      return null;
    }
    var roomFallback = scanRoomsForSpawn(true) || scanRoomsForSpawn(false);
    if (roomFallback) return roomFallback;

    /* 4) 同舱有安全点但都贴人 → 仍取同舱；否则全图取离最近敌人最远的点，保证不卡死 */
    if (bestAny) return { x: bestAny[0], y: bestAny[1], room: zone.room };
    var gBest = null, gBestD = -1, gRoom = zone.room;
    for (var ri2 = 0; ri2 < rooms.length; ri2++) {
      var rm2 = rooms[ri2];
      var pts3 = roomPoints(ctx, rm2, 1.0);
      for (var k = 0; k < pts3.length; k++) {
        var mind = 1e9;
        for (var e2 = 0; e2 < enemies.length; e2++) {
          var de = Math.hypot(enemies[e2].x - pts3[k][0], enemies[e2].y - pts3[k][1]);
          if (de < mind) mind = de;
        }
        if (mind > gBestD) { gBestD = mind; gBest = pts3[k]; gRoom = rm2.id; }
      }
    }
    if (gBest) return { x: gBest[0], y: gBest[1], room: gRoom };
    return { x: zone.x, y: zone.y, room: zone.room };
  }

  /* ---------------- 热点区域内人数 / 控点记账 ---------------- */

  /* 2026-12-22 用户裁定 v3：热点 = 舱内一片带掩体的闭合区域（多边形/矩形，zones[id] 配置），
     不再限定圆形；同舱但区域外不算。 */
  function pointInPoly(px, py, poly) {
    var inside = false;
    if (!poly || poly.length < 3) return false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function polyBBox(poly) {
    var b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    if (!poly || !poly.length) return b;
    for (var i = 0; i < poly.length; i++) {
      var x = poly[i][0], y = poly[i][1];
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    }
    return b;
  }

  /* 配置里的区域 → 顶点数组：rect[x0,y0,x1,y1]（顺序 x0,y0,x1,y1）或 poly[[x,y],...] */
  function zonePoly(zn) {
    if (!zn) return null;
    if (zn.rect && zn.rect.length === 4) {
      var r = zn.rect;
      return [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
    }
    if (zn.poly && zn.poly.length >= 3) {
      var out = [];
      for (var i = 0; i < zn.poly.length; i++) out.push([zn.poly[i][0], zn.poly[i][1]]);
      return out;
    }
    return null;
  }

  /* 点到热点区域的近似距离（在区域内为 0，否则到包围盒的最近距离） */
  function zoneDist(hot, x, y) {
    if (!hot) return 0;
    if (hot.poly && hot.poly.length) {
      if (pointInPoly(x, y, hot.poly)) return 0;
      var b = polyBBox(hot.poly);
      var dx = Math.max(b.x0 - x, 0, x - b.x1);
      var dy = Math.max(b.y0 - y, 0, y - b.y1);
      return Math.hypot(dx, dy);
    }
    return Math.hypot(hot.x - x, hot.y - y);
  }

  function inHotspot(ctx, hot, a) {
    if (!a || !hot) return false;
    if (hot.poly && hot.poly.length) return pointInPoly(a.x, a.y, hot.poly);
    return false;
  }

  function hillCounts(ctx, cfg, hot) {
    var agents = (ctx.G && ctx.G.agents) || [];
    var h = 0, al = 0;
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (!a || a._ctrlBench || !a.alive || a.downed || a.detained) continue;
      if (inHotspot(ctx, hot, a)) {
        if (a.alien) al++; else h++;
      }
    }
    return { hum: h, ali: al };
  }

  function markHold(ctx, agents, hot, cfg, alienSide) {
    var bonus = cfg.holdBonusPts != null ? cfg.holdBonusPts : 4;
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (!a || a._ctrlBench || !a.alive || a.downed || a.detained) continue;
      if (!!a.alien !== !!alienSide) continue;
      if (inHotspot(ctx, hot, a)) {
        a._ctrlHold = (a._ctrlHold | 0) + 1;
        if (ctx.addStat && bonus > 0) ctx.addStat(a, bonus, 'hold', 1);
      }
    }
  }

  /* 站点分（2026-12-23 权重抬高）：每当某队「拿到一个完整的队伍分（+1）」的那一刻，
     仍在当前热点区域内、存活的该队每名队员站点分计数 +1、个人总分 +siteScorePerTeamPoint（默认 2）。 */
  function creditSiteScore(ctx, cfg, agents, hot, alienSide, st) {
    var scoreKey = alienSide ? 'aliScore' : 'humScore';
    var ptKey = alienSide ? '_aliPts' : '_humPts';
    var nowPts = Math.floor((st[scoreKey] || 0) + 1e-6);
    var oldPts = st[ptKey] | 0;
    if (nowPts <= oldPts) return;
    st[ptKey] = nowPts;
    var delta = nowPts - oldPts;
    var statMul = cfg.siteScoreStatPerPoint != null ? cfg.siteScoreStatPerPoint : 1;
    var ptsMul = cfg.siteScorePerTeamPoint != null ? cfg.siteScorePerTeamPoint : 2;
    var statGain = delta * statMul;
    var ptsGain = delta * ptsMul;
    if (!statGain && !ptsGain) return;
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (!a || a._ctrlBench || !a.alive || a.downed || a.detained) continue;
      if (!!a.alien !== !!alienSide) continue;
      if (!inHotspot(ctx, hot, a)) continue;
      a._siteScore = (a._siteScore | 0) + statGain;
      if (ctx.addStat) ctx.addStat(a, ptsGain, 'siteScore', statGain);
    }
  }

  /* ---------------- 初始化 ---------------- */

  function init(ctx, opts) {
    var G = ctx.G;
    var M = ctx.M;
    var cfg = getCfg(ctx);
    var agents = (G && G.agents) ? G.agents : [];
    var teamSize = cfg.teamSize;
    var wantActive = Math.min(agents.length, teamSize * 2);
    var wantAliens = Math.floor(wantActive / 2);
    var hasFixedMe = !!(G && !G.spectMode && G.me);
    var curAliens = (hasFixedMe && G.me.alien) ? 1 : 0;

    var pool = [];
    for (var i = 0; i < agents.length; i++) {
      agents[i]._ctrlBench = false;
      if (hasFixedMe && agents[i] === G.me) continue;
      pool.push(agents[i]);
    }
    shuffleArr(pool);
    var benchNeed = Math.max(0, agents.length - wantActive);
    for (var bIdx = 0; bIdx < benchNeed && pool.length > 0; bIdx++) {
      var benched = pool.pop();
      benched._ctrlBench = true;
    }
    for (var j = 0; j < pool.length; j++) {
      var ag = pool[j];
      if (curAliens < wantAliens) { ag.alien = true; curAliens++; }
      else ag.alien = false;
    }

    for (var k = 0; k < agents.length; k++) {
      var a = agents[k];
      a.tasks = [];
      a.tIdx = 0;
      a.qual = 0;
      a.qualPending = 0;
      a._ctrlHold = 0;
      a._siteScore = 0;
      a._ctrlCap = 0;
      a._pipeCD = 0;
      a._pipeGoal = null;
      a._lootTarget = null;
      a._lootT = 0;
      a._ammoLooted = false;
      a._extInvulnT = 0;
      a._extShield = 0;
      a._ctrlNades = 1;
      a._nadeRegenT = 0;
      a._nadeCharge = null;
      a._aiNadeCD = 3.0 + Math.random() * 4.0;
      if (a._ctrlBench) {
        a.alive = false;
        a.downed = false;
        a.exiled = true;
        a.bodyGone = true;
        a.ghost = false;
        a.path = null;
        a.moving = false;
        a.doing = 0;
        a._doing = null;
        a._respawnT = 0;
        a.knife = 0;
        a.knifeCD = 0;
        a.bullet = 0;
        a.medkit = 0;
        continue;
      }
      /* 开局配装：resetCombatStats 里 pickAiThrowable 依据 _ctrlRole 取角色权重，
         开局时角色还没在 aiTick 里分配，这里先按队内排位预置（与 teamSlotRank 同口径） */
      var _rk0 = 0;
      for (var _pk0 = 0; _pk0 < k; _pk0++) {
        var _pa0 = agents[_pk0];
        if (!_pa0 || _pa0._ctrlBench || _pa0.alien !== a.alien) continue;
        _rk0++;
      }
      var _prof0 = global.SKBotBase ? global.SKBotBase.profile('control', a.alien ? 'alien' : 'human') : {};
      var _rc0 = roleCounts(cfg, _prof0);
      var _an0 = _rc0.anchorN;
      var _pu0 = _rc0.pushN;
      a._ctrlRole = _rk0 < _an0 ? 'anchor' : (_rk0 < _an0 + _pu0 ? 'push' : 'rotate');
      resetCombatStats(ctx, a, cfg, true);
    }

    /* 开局抽 4 个热点 + 固定路线（6→4，避开 4 条禁令；起点随机）。
       每个热点 = 舱内一片带掩体的闭合区域（zones[id] 的 rect/poly；圆心改用区域包围盒中心作标签与寻路锚点）。 */
    var route = buildRoute(cfg);
    var points = [];
    for (var hIdx = 0; hIdx < route.length; hIdx++) {
      var rid = route[hIdx];
      var zn = cfg.zones && cfg.zones[rid] ? cfg.zones[rid] : null;
      var poly = zonePoly(zn);
      var pos;
      if (poly) {
        var bb0 = polyBBox(poly);
        pos = [(bb0.x0 + bb0.x1) / 2, (bb0.y0 + bb0.y1) / 2];
      } else {
        pos = hotspotCenter(ctx, rid);
        var rm0 = ctx.roomById ? ctx.roomById(rid) : null;
        if (rm0) {
          var rr0 = rm0.rect;
          poly = [[rr0[0] + 0.8, rr0[1] + 0.8], [rr0[0] + rr0[2] - 0.8, rr0[1] + 0.8],
                  [rr0[0] + rr0[2] - 0.8, rr0[1] + rr0[3] - 0.8], [rr0[0] + 0.8, rr0[1] + rr0[3] - 0.8]];
          pos = [(rr0[0] + rr0[2] / 2), (rr0[1] + rr0[3] / 2)];
        }
      }
      var rName = ctx.roomNameById ? ctx.roomNameById(rid) : rid;
      points.push({
        id: rid, name: rName, x: pos[0], y: pos[1], poly: poly,
        owner: null, cap: 0, contested: false, humN: 0, aliN: 0,
        controller: 'empty',
        origLit: !!(G.litBase && G.litBase[rid])
      });
    }

    /* 开局不再分优/劣：双生点 A/B 两侧等价，随机分侧；goodTeam 留空，准备期结束才抛默认侧 */
    var sideFlip = Math.random() < 0.5;
    G.modeState = {
      timeLeft: cfg.durSec,
      humScore: 0,
      aliScore: 0,
      winScore: cfg.winScore,
      points: points,
      hotIdx: 0,
      hotT: cfg.hotspotSec,
      rotCount: 0,
      warned: false,
      suddenDeath: false,
      _humPts: 0,
      _aliPts: 0,
      goodTeam: null,
      coin: null,
      openSide: { human: sideFlip ? 'A' : 'B', alien: sideFlip ? 'B' : 'A' },
      openT: cfg.openPrepSec != null ? cfg.openPrepSec : 3.0,
      spawnFlips: 0,
      wave: { hotId: points[0].id, open: false },
      contestStreak: 0,
      spawnTacticsT: 0,
      spawnTactics: null,
      flankPlan: null,
      route: route.slice(),
      tel: makeTel()
    };
    G.t = cfg.durSec;

    /* 1 号热点房间亮灯 */
    setRoomLit(ctx, points[0].id, true);

    /* 开局出生（2026-12-24）：首点双生点分侧 + 同队均匀铺开；3s 准备期原地待命
       · 每侧出生区用最远点采样取 n 个落点（n = 该队本局参战人数），同队最小间距约 1.2~2.0 米；
       · 未配 openSpawns 时回退到旧的优/劣分区落位（蓝优红劣）。 */
    var openSet0 = (cfg.openSpawns && cfg.openSpawns[points[0].id]) || null;
    var teamSlots = { human: [], alien: [] };
    if (openSet0) {
      var _teamKeys = ['human', 'alien'];
      for (var tk0 = 0; tk0 < 2; tk0++) {
        var tName0 = _teamKeys[tk0];
        var side0 = G.modeState.openSide[tName0] || (tk0 === 0 ? 'A' : 'B');
        var oz0 = openSet0[side0] || openSet0.A || openSet0.B;
        var nTeam0 = 0;
        for (var c00 = 0; c00 < agents.length; c00++) {
          var ca00 = agents[c00];
          if (!ca00 || ca00._ctrlBench) continue;
          if ((ca00.alien ? 'alien' : 'human') !== tName0) continue;
          nTeam0++;
        }
        teamSlots[tName0] = oz0 ? spreadPointsInZone(ctx, oz0, nTeam0, Math.random() * Math.PI * 2) : [];
      }
    }
    var teamIdx0 = { human: 0, alien: 0 };
    var placed = [];
    for (var s = 0; s < agents.length; s++) {
      var ag2 = agents[s];
      if (ag2._ctrlBench) continue;
      var team = ag2.alien ? 'alien' : 'human';
      var si0 = teamIdx0[team]++;
      var pt = null;
      var slots0 = teamSlots[team];
      if (slots0 && slots0.length > si0) {
        var sp0 = slots0[si0];
        var sideNow = G.modeState.openSide[team] || 'A';
        var ozNow = openSet0 ? (openSet0[sideNow] || openSet0.A || openSet0.B) : null;
        pt = { x: sp0[0], y: sp0[1], room: (ozNow && ozNow.room) || points[0].id };
      } else {
        var roleFb = (team === 'human') ? 'good' : 'bad';
        pt = pickSpawnPoint(ctx, cfg, G.modeState, ag2, roleFb, placed);
      }
      placeAgent(ctx, ag2, pt);
      placed.push(ag2);
    }

    if (G && G.me) {
      /* 开局面向首点方向（不再固定朝 +x） */
      var _hx0 = points[0].x, _hy0 = points[0].y;
      var _hd0 = Math.hypot(_hx0 - G.me.x, _hy0 - G.me.y) || 1;
      G.aimX = G.me.x + (_hx0 - G.me.x) / _hd0 * 4;
      G.aimY = G.me.y + (_hy0 - G.me.y) / _hd0 * 4;
    }
    if (G && G.modeState) {
      G.modeState.grenades = [];
      G.modeState.nadeBlasts = [];
      G.modeState.firePools = [];
      G.modeState.smokeClouds = [];
      G.modeState._lastSpawnRoom = { human: [], alien: [] };
      G.smokeClouds = G.modeState.smokeClouds;
    }

    if (!G.simMode && ctx.banner) {
      /* 路线 4 个舱名放进顶部胶囊按序显示；横幅只留短句，避免超宽溢出 */
      ctx.banner('热点争夺 ' + teamSize + 'v' + teamSize + ' · 准备 ' + Math.round(cfg.openPrepSec != null ? cfg.openPrepSec : 3) + 's · 先达 ' + cfg.winScore + ' 分 · 首点 ' + points[0].name, 4.0);
    }
    syncLoadoutBar(ctx);
  }

  /* ---------------- 每帧逻辑 ---------------- */

  /* 开局准备期结束（openT 归零）：才开始抛默认侧、掷绕后，进入正常对局 */
  function finishOpenPrep(ctx, cfg, st, hot) {
    var G = ctx && ctx.G;
    if (!st) return;
    st.openT = 0;
    if (st.goodTeam !== 'human' && st.goodTeam !== 'alien') {
      st.goodTeam = Math.random() < 0.5 ? 'human' : 'alien';
    }
    if (!st.flankPlan && hot) resetFlankPlan(ctx, cfg, st, hot);
    if (G && !G.simMode && ctx.toast) ctx.toast('准备结束 · 开战');
    if (ctx.logEvent) ctx.logEvent('ctrl_open_end', { hot: hot ? hot.id : null });
  }

  function tick(ctx, dt) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || G.over) { syncLoadoutBar(ctx); return; }
    syncLoadoutBar(ctx);
    var cfg = getCfg(ctx);
    var agents = G.agents || [];

    /* 0) 开局准备期（默认 3s）：双方停在出生区原地待命，热点不计时、不计分、不推进全场时钟 */
    if ((st.openT || 0) > 0) {
      st.openT = Math.max(0, st.openT - dt);
      var hot0 = st.points[st.hotIdx];
      if (st.openT <= 0 && hot0) finishOpenPrep(ctx, cfg, st, hot0);
      return;
    }

    /* 1) 保底总时间 */
    if (st.timeLeft > 0) {
      st.timeLeft = Math.max(0, st.timeLeft - dt);
      G.t = st.timeLeft;
    }

    /* 2) 热点计时 / 预警 / 轮换 */
    var hot = st.points[st.hotIdx];
    if (!hot) return;
    st.hotT -= dt;
    var warnSec = cfg.hotspotWarnSec;
    if (!st.warned && st.hotT <= warnSec && st.hotT > 0) {
      st.warned = true;
      var nxt0 = st.points[(st.hotIdx + 1) % st.points.length];
      if (nxt0 && !G.simMode && ctx.toast) {
        ctx.toast('热点即将转移 → ' + nxt0.name + '（' + Math.ceil(st.hotT) + 's）');
      }
      if (ctx.logEvent) ctx.logEvent('hot_warn', { next: nxt0 ? nxt0.id : null });
    }
    if (st.hotT <= 0) {
      var prevIdx = st.hotIdx;
      var oldP = st.points[prevIdx];
      var cOld = hillCounts(ctx, cfg, oldP);
      if (cOld.hum > 0 && cOld.ali === 0) markHold(ctx, agents, oldP, cfg, false);
      else if (cOld.ali > 0 && cOld.hum === 0) markHold(ctx, agents, oldP, cfg, true);

      st.hotIdx = (st.hotIdx + 1) % st.points.length;
      st.rotCount = (st.rotCount | 0) + 1;
      st.hotT = cfg.hotspotSec;
      st.warned = false;
      var newP = st.points[st.hotIdx];

      /* 旧热点恢复原灯况，新热点亮灯 */
      setRoomLit(ctx, oldP.id, oldP.origLit);
      if (newP.id !== oldP.id) setRoomLit(ctx, newP.id, true);

      oldP.humN = 0; oldP.aliN = 0; oldP.contested = false; oldP.controller = 'empty'; oldP.owner = null;
      hot = newP;
      /* 新热点重置首轮错峰窗口与绕后计划（每热点独立掷骰，较高概率但不必出） */
      st.wave = { hotId: newP.id, open: true };
      st.contestStreak = 0;
      resetFlankPlan(ctx, cfg, st, newP);

      if (!G.simMode && ctx.banner) {
        ctx.banner('热点转移：' + newP.name + ' · ' + Math.round(cfg.hotspotSec) + 's', 2.2);
      }
      if (ctx.logEvent) ctx.logEvent('hot_rotate', { idx: st.hotIdx, room: newP.id });
      if (st.tel && st.tel.hot) st.tel.hot.rotations++;
    }

    /* 抢活 AI 队伍级压力档位（每 0.4s 刷新一次；只给档位/布尔，不给敌方坐标） */
    updateSpawnTactics(ctx, cfg, st, hot, dt);

    /* 手雷蓄力、飞行与爆炸结算（每次复活 2 颗；2.5 米半径：中心 ≤1.0 米 2 伤，外围 1 伤） */
    tickGrenades(ctx, st, dt);

    /* 3) 逐角色：复活 / 回弹 / 呼吸回血 / 搜刮读条 */
    var maxHp = cfg.hpMax;
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (!a || a._ctrlBench) continue;

      if (a.downed || !a.alive) {
        a._lootTarget = null;
        a._lootT = 0;
        if (!(a._respawnT > 0)) a._respawnT = cfg.respawnSec;
        a._respawnT -= dt;
        if (a._respawnT <= 0) {
          if (G.drag === a.i) G.drag = null;
          a.draggedBy = null;

          var living = [];
          for (var li = 0; li < agents.length; li++) {
            var la = agents[li];
            if (la === a || la._ctrlBench || !la.alive || la.downed || la.detained) continue;
            living.push(la);
          }
          /* 正统抢活：每次复活按“热点内人数默认侧 + 敌方对复活区压力”动态选侧（可翻边） */
          var spInfo = chooseSpawnRole(ctx, cfg, st, a, hot, living);
          var role = spInfo.role;
          var flipped = role !== spInfo.base;
          if (flipped) st.spawnFlips = (st.spawnFlips || 0) + 1;
          if (st.tel && st.tel.respawn) {
            var _rpT = st.tel.respawn, _rpK = a.alien ? 'alien' : 'human';
            _rpT.total++; _rpT.byTeam[_rpK]++;
            if (role === 'good') _rpT.good++; else _rpT.bad++;
            if (flipped) _rpT.flips++;
          }
          var pt = pickSpawnPoint(ctx, cfg, st, a, role, living, spInfo.poolZone);
          if (pt && pt.room) {
            if (!st._lastSpawnRoom) st._lastSpawnRoom = { human: [], alien: [] };
            var _teamHist = st._lastSpawnRoom[a.alien ? 'alien' : 'human'];
            _teamHist.push(pt.room);
            if (_teamHist.length > 2) _teamHist.shift();
          }
          placeAgent(ctx, a, pt);
          resetCombatStats(ctx, a, cfg, false);
          if (G.fx && (a._extInvulnT || 0) > 0) {
            G.fx.push({ type: 'shield', x: a.x, y: a.y, t: a._extInvulnT, dur: a._extInvulnT });
          }
          if (!G.spectMode && a === G.me) {
            G.aimX = a.x + 1;
            G.aimY = a.y;
            if (ctx.toast) ctx.toast('已复活 · 携带 ' + getThrowCfg(a._throwType || 'grenade').name);
          }
          if (ctx.logEvent) ctx.logEvent('ctrl_respawn', { actor: a.i, room: pt.room, role: role, base: spInfo.base, flip: flipped, throwType: a._throwType || 'grenade' });
        }
        continue;
      }
      a._respawnT = 0;
      if ((a._extInvulnT || 0) > 0) a._extInvulnT = Math.max(0, a._extInvulnT - dt);

      /* 试点武器经济：取消自动回弹与免费定时回雷，仅驱动步枪换弹倒计时 */
      a._bRegenT = 0;
      a._nadeRegenT = 0;
      if (global.SKWeaponEcon && typeof global.SKWeaponEcon.tickReload === 'function') {
        global.SKWeaponEcon.tickReload(G, a, dt);
      }
      /* 同步战术道具数量（含积分兑换入包） */
      if (a._throwBag) {
        var _curT = a._throwType || 'grenade';
        a._ctrlNades = Math.max(0, a._throwBag[_curT] | 0);
        a._nadeAmmo = Math.max(0, (a._throwBag.grenade | 0) + (a._throwBag.molotov | 0) + (a._throwBag.smoke | 0));
      }

      /* 呼吸回血（连续血固定 tick 整数结算）：掉血 → 重置；连续 5s 未受伤 → 每 0.25s 回 3 HP，严格钳位至满血 */
      var hp = (global.SKSanity && global.SKSanity.hpClamp) ? global.SKSanity.hpClamp(a._extHp, maxHp) : Math.max(0, Math.min(maxHp, Math.round(a._extHp || 0)));
      a._extHp = hp;
      if (hp < (a._lastHp != null ? a._lastHp : hp)) {
        a._regenDelay = cfg.regenDelaySec;
        a._regenAcc = 0;
        if (st.wave) st.wave.open = false;   /* 首轮首次掉血即判定接触，解除错峰等待 */
      }
      if (hp > 0 && hp < maxHp) {
        if ((a._regenDelay || 0) > 0) {
          a._regenDelay = Math.max(0, (a._regenDelay != null ? a._regenDelay : cfg.regenDelaySec) - dt);
        } else {
          var rTick = cfg.regenTickSec != null ? cfg.regenTickSec : 0.25;
          a._regenAcc = (a._regenAcc || 0) + dt;
          while (a._regenAcc >= rTick - 1e-6) {
            a._regenAcc = Math.max(0, a._regenAcc - rTick);
            var _hpPrevR = a._extHp;
            var hRes = (global.SKSanity && global.SKSanity.hpHeal)
              ? global.SKSanity.hpHeal(a._extHp, cfg.regenPerTick || 3, maxHp)
              : { hp: Math.min(maxHp, (a._extHp | 0) + (cfg.regenPerTick || 3)), gained: 0, full: false };
            a._extHp = hRes.hp;
            var _regenGain = (hRes.gained != null ? hRes.gained : Math.max(0, a._extHp - _hpPrevR));
            if (_regenGain > 0 && ctx.pushHealPopup) ctx.pushHealPopup(a, _regenGain, { winSec: 0.45 });
            if (hRes.full) { a._regenAcc = 0; break; }
          }
        }
      } else {
        a._regenDelay = cfg.regenDelaySec;
        a._regenAcc = 0;
      }
      a._lastHp = a._extHp;

      /* 自动拾取子弹包：走过即通过 SKWeaponEcon.pickupAmmoPack 恢复 +20 发步枪备弹并补满 4 发副手枪 */
      a._lootTarget = null;
      a._lootT = 0;
      var _econLoot = global.SKWeaponEcon;
      var _rResMax = (_econLoot && _econLoot.getConfig) ? ((_econLoot.getConfig().rifle && _econLoot.getConfig().rifle.reserveMax) || 80) : 80;
      var _pMagMax = (_econLoot && _econLoot.getConfig) ? ((_econLoot.getConfig().pistol && _econLoot.getConfig().pistol.magMax) || 4) : 4;
      var _needAmmo = _econLoot
        ? ((a._rifleReserve | 0) < _rResMax || (a._pistolAmmo | 0) < _pMagMax)
        : ((a.bullet | 0) < cfg.bulletMax);
      if (_needAmmo) {
        for (var bi = 0; bi < agents.length; bi++) {
          var pack = agents[bi];
          if (!pack || pack === a || pack._ctrlBench || !pack.downed || !pack.alive || pack._ammoLooted) continue;
          if (Math.hypot(pack.x - a.x, pack.y - a.y) <= cfg.corpseLootRadius) {
            pack._ammoLooted = true;
            var gained = 0;
            if (_econLoot && typeof _econLoot.pickupAmmoPack === 'function') {
              gained = _econLoot.pickupAmmoPack(G, a) | 0;
            } else {
              var beforeB = a.bullet | 0;
              a.bullet = Math.min(cfg.bulletMax, beforeB + cfg.corpseAmmo);
              gained = (a.bullet | 0) - beforeB;
            }
            if (G.fx) G.fx.push({ type: 'search', x: pack.x, y: pack.y, t: 0.45, dur: 0.45 });
            if (!G.spectMode && a === G.me && ctx.toast) {
              ctx.toast('拾取子弹包：步枪备弹 +' + gained + '（' + (a._rifleMag | 0) + '/' + (a._rifleReserve | 0) + '）· 手枪已满');
            }
            if (ctx.logEvent) ctx.logEvent('ctrl_loot', { actor: a.i, victim: pack.i, auto: true });
            if (st.tel) st.tel.loot = (st.tel.loot || 0) + 1;
            if (_econLoot ? ((a._rifleReserve | 0) >= _rResMax && (a._pistolAmmo | 0) >= _pMagMax) : ((a.bullet | 0) >= cfg.bulletMax)) break;
          }
        }
      }
    }

    /* 4) 计分：纯血——热点舱内只剩一方存活成员时该队 +scorePerSec/秒（与人数无关） */
    var cs = hillCounts(ctx, cfg, hot);
    hot.humN = cs.hum;
    hot.aliN = cs.ali;
    hot.contested = cs.hum > 0 && cs.ali > 0;
    hot.controller = hot.contested ? 'contested' : (cs.hum > 0 ? 'human' : (cs.ali > 0 ? 'alien' : 'empty'));
    hot.owner = (hot.controller === 'human' || hot.controller === 'alien') ? hot.controller : null;
    if (st.tel && st.tel.hot) {
      var _htT = st.tel.hot;
      if (hot.contested) _htT.time.contested += dt;
      else if (hot.controller === 'human') _htT.time.human += dt;
      else if (hot.controller === 'alien') _htT.time.alien += dt;
      else _htT.time.empty += dt;
      _htT.roomTime[hot.id] = (_htT.roomTime[hot.id] || 0) + dt;
    }
    /* 僵持补掷绕后：开场未触发且连续争夺 ≥stallT，每热点只补掷一次 */
    if (hot.contested) st.contestStreak = (st.contestStreak || 0) + dt;
    else st.contestStreak = 0;
    var _FP = cfg.pipeFlank || {};
    if (st.contestStreak >= (_FP.stallT != null ? _FP.stallT : 4) && st.flankPlan && !st.flankPlan.triggered &&
        !st.flankPlan.stallTried && (st.hotT || 0) > (_FP.noFlankBeforeRotateSec != null ? _FP.noFlankBeforeRotateSec : 8)) {
      st.flankPlan.stallTried = true;
      if (Math.random() < (_FP.stallChance != null ? _FP.stallChance : 0.15)) rollFlankPlan(ctx, cfg, st, hot, true);
    }
    if (cs.hum > 0 && cs.ali === 0) {
      st.humScore = Math.min(st.winScore, st.humScore + cfg.scorePerSec * dt);
      creditSiteScore(ctx, cfg, agents, hot, false, st);
    } else if (cs.ali > 0 && cs.hum === 0) {
      st.aliScore = Math.min(st.winScore, st.aliScore + cfg.scorePerSec * dt);
      creditSiteScore(ctx, cfg, agents, hot, true, st);
    }
    for (var pi = 0; pi < st.points.length; pi++) {
      var pp = st.points[pi];
      if (pp === hot) continue;
      pp.humN = 0; pp.aliN = 0; pp.contested = false; pp.controller = 'empty'; pp.owner = null;
    }

    /* 5) 8 分钟到点仍平分 → 骤死（下一分获胜） */
    if (st.timeLeft <= 0 && st.humScore === st.aliScore) st.suddenDeath = true;
  }

  function onKill(ctx, killer, victim, cause) {
    if (!victim) return;
    var cfg = getCfg(ctx);
    var _st = ctx && ctx.G && ctx.G.modeState;
    if (_st && _st.wave) _st.wave.open = false;   /* 首轮出现倒地立即解除错峰等待 */
    victim._respawnT = cfg.respawnSec;
    victim.path = null;
    victim.moving = false;
    victim._lootTarget = null;
    victim._lootT = 0;
  }

  /* ---------------- AI：全员抢当前热点 / 缺弹搜尸 / 管道转点 ---------------- */

  function findLootCorpse(ctx, cfg, a) {
    var G = ctx.G, agents = G.agents || [];
    var best = null, bd = cfg.corpseSearchDist;
    for (var i = 0; i < agents.length; i++) {
      var b = agents[i];
      if (!b || b === a || b._ctrlBench || !b.downed || !b.alive || b._ammoLooted) continue;
      var d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  function choosePipeRoute(ctx, cfg, a, hot) {
    var pipes = (ctx.M && ctx.M.pipes) || [];
    if (pipes.length < 2) return null;
    var best = null, bestGain = 0;
    var dHot = zoneDist(hot, a.x, a.y);
    for (var i = 0; i < pipes.length; i++) {
      var en = pipes[i];
      var dA = Math.hypot(en.x - a.x, en.y - a.y);
      if (dA > cfg.pipeMaxEntryDist) continue;
      var ex = null, exD = 1e9;
      for (var j = 0; j < pipes.length; j++) {
        if (j === i) continue;
        var p2 = pipes[j];
        var d2 = zoneDist(hot, p2.x, p2.y);
        if (d2 < exD) { exD = d2; ex = p2; }
      }
      if (!ex) continue;
      var gain = dHot - (dA + exD);
      if (gain >= cfg.pipeMinGain && gain > bestGain) {
        bestGain = gain;
        best = { entry: en, exit: ex, hot: hot.id };
      }
    }
    return best;
  }

  /* ---------------- 管道绕后计划（偶尔 1~3 人，不每次/不固定 3 人） ---------------- */
  function resetFlankPlan(ctx, cfg, st, hot) {
    if (!st || !hot) return;
    var F = cfg.pipeFlank || {};
    st.flankPlan = { hot: hot.id, n: 0, triggered: false, assigned: {}, count: 0, exitKeys: {}, stallTried: false, done: false, rollN: 0 };
    /* 每热点独立掷骰：较高概率（默认 68%）触发，但约 1/3 热点不会绕后 */
    rollFlankPlan(ctx, cfg, st, hot, false);
  }

  function rollFlankPlan(ctx, cfg, st, hot, forced) {
    if (!st || !hot || !st.flankPlan || st.flankPlan.hot !== hot.id) return false;
    var plan = st.flankPlan;
    if (plan.triggered) return false;
    var F = cfg.pipeFlank || {};
    if (!forced && Math.random() >= (F.chance != null ? F.chance : 0.68)) return false;
    var minN = F.minCount != null ? F.minCount : 1;
    var maxN = F.maxCount != null ? F.maxCount : 3;
    /* 绕后只从 push 位抽人：5v5 / 6v6 时 push 位少于 maxCount，按当前队伍规模收敛上限 */
    var _profF = (global.SKBotBase && typeof SKBotBase.profile === 'function') ? SKBotBase.profile('control', 'human') : null;
    var _rcF = roleCounts(cfg, _profF);
    if (maxN > _rcF.pushN) maxN = _rcF.pushN;
    if (maxN < minN) maxN = minN;
    /* 随机 1..3 等概率：1 + floor(rand * (max-min+1))，绝不直接取 maxN */
    var K = minN + Math.floor(Math.random() * (maxN - minN + 1));
    K = Math.min(maxN, Math.max(minN, K));
    plan.triggered = true;
    plan.n = K;
    plan.rollN = (plan.rollN | 0) + 1;
    if (ctx.logEvent) ctx.logEvent('ctrl_flank_plan', { hot: hot.id, n: K, hotT: +(st.hotT || 0).toFixed(1) });
    if (st.tel && st.tel.flank) st.tel.flank.plans++;
    return true;
  }

  /* 绕后路线：入口在附近，出口靠近热点且方位与己方主推进方向（热点→敌方默认优活）夹角 ≥ exitSideMinDeg */
  function chooseFlankRoute(ctx, cfg, st, hot, a, plan) {
    var F = cfg.pipeFlank || {};
    var pipes = (ctx.M && ctx.M.pipes) || [];
    if (pipes.length < 2) return null;
    var set = (cfg.spawns && cfg.spawns[hot.id]) || {};
    var myTeam = a.alien ? 'alien' : 'human';
    var enemyBase = (myTeam === st.goodTeam) ? 'bad' : 'good';
    var ez = set[enemyBase] || null;
    var mainAng = ez ? Math.atan2(ez.y - hot.y, ez.x - hot.x) : Math.atan2(a.y - hot.y, a.x - hot.x);
    var minDeg = F.exitSideMinDeg != null ? F.exitSideMinDeg : 60;
    var maxCos = Math.cos(minDeg * Math.PI / 180);
    var entryR = cfg.pipeMaxEntryDist || 9;
    var best = null, bestSc = -1e9;
    for (var i = 0; i < pipes.length; i++) {
      var en = pipes[i];
      var dA = Math.hypot(en.x - a.x, en.y - a.y);
      if (dA > entryR) continue;
      for (var j = 0; j < pipes.length; j++) {
        if (j === i) continue;
        var ex = pipes[j];
        var key = ex.x.toFixed(1) + ',' + ex.y.toFixed(1);
        if (plan && plan.exitKeys && plan.exitKeys[key]) continue;
        var exitAng = Math.atan2(ex.y - hot.y, ex.x - hot.x);
        var dd = Math.abs(exitAng - mainAng);
        if (dd > Math.PI) dd = 2 * Math.PI - dd;
        if (Math.cos(dd) > maxCos) continue;    /* 出口太靠主推进方向，不算绕后 */
        var dHotExit = zoneDist(hot, ex.x, ex.y);
        if (dHotExit < 1.6 || dHotExit > 16) continue;
        var sc = -dA * 0.8 - dHotExit * 0.35 + Math.cos(dd) * 3.0;
        if (sc > bestSc) { bestSc = sc; best = { entry: en, exit: ex, key: key, hot: hot.id }; }
      }
    }
    return best;
  }

  function abortFlank(ctx, st, a, why) {
    if (!a || !a._ctrlFlank) return;
    if (ctx && ctx.logEvent) ctx.logEvent('ctrl_flank_cancel', { actor: a.i, why: why || null, hot: a._ctrlFlank.hot });
    var _csG = ctx && ctx.G && ctx.G.modeState;
    if (_csG && _csG.tel && _csG.tel.flank) _csG.tel.flank.cancelled++;
    a._ctrlFlank = null;
    if (a._ctrlSubRole === 'flank') a._ctrlSubRole = null;
  }

  function flankTick(ctx, cfg, st, a, hot, dt) {
    var F = cfg.pipeFlank || {};
    var fl = a._ctrlFlank;
    if (!fl || fl.hot !== hot.id) { abortFlank(ctx, st, a, 'hot'); return false; }
    if ((st.hotT || 0) <= (F.noFlankBeforeRotateSec != null ? F.noFlankBeforeRotateSec : 8)) {
      abortFlank(ctx, st, a, 'rotate'); return false;
    }
    var B = global.SKBotBase;
    if (fl.stage === 'entry') {
      var dIn = Math.hypot(fl.entry.x - a.x, fl.entry.y - a.y);
      if (dIn <= (F.entryNear != null ? F.entryNear : 2.2)) {
        /* 入口附近有敌人守株待兔就放弃，不送人头 */
        var agents = (ctx.G && ctx.G.agents) || [];
        for (var i = 0; i < agents.length; i++) {
          var e = agents[i];
          if (!e || e === a || e._ctrlBench || !e.alive || e.downed || e.detained) continue;
          if (!ctx.isHostile || !ctx.isHostile(a, e)) continue;
          if (Math.hypot(e.x - a.x, e.y - a.y) <= 3.6) { abortFlank(ctx, st, a, 'entry_busy'); return false; }
        }
        a.x = fl.exit.x; a.y = fl.exit.y; a.path = null; a.moving = false;
        a._pipeCD = cfg.pipeCooldownSec;
        fl.stage = 'wait';
        fl.waitT = fl.exitDelay != null ? fl.exitDelay : 1.0;
        if (ctx.G && ctx.G.fx) ctx.G.fx.push({ type: 'pipefx', x: fl.exit.x, y: fl.exit.y, t: 0.8, dur: 0.8 });
        if (ctx.logEvent) ctx.logEvent('ctrl_flank', { actor: a.i, hot: hot.id, exit: fl.exit.room || null, n: st.flankPlan ? st.flankPlan.n : 0 });
        if (st.tel && st.tel.flank) st.tel.flank.completed++;
        return true;
      }
      fl.t = (fl.t || 0) + dt;
      if (fl.t > 12) { abortFlank(ctx, st, a, 'timeout'); return false; }
      if (B) B.pathTo(ctx, a, fl.entry.x, fl.entry.y, 0.45);
      else a.path = computePath(ctx, a.x, a.y, fl.entry.x, fl.entry.y);
      if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      return true;
    }
    /* 出管后错峰等待（接在首轮正面接触之后），等待结束自动回 push */
    if (fl.waitT > 0) {
      fl.waitT = Math.max(0, fl.waitT - dt);
      a.moving = false;
      return true;
    }
    a._ctrlFlank = null;
    if (a._ctrlSubRole === 'flank') a._ctrlSubRole = null;
    return false;
  }

  function aiTick(ctx, a, dt) {
    if (!a || !a.alive || a.downed || a.detained || (a.stunT || 0) > 0) return true;
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st) return true;
    var cfg = getCfg(ctx);
    var B = global.SKBotBase;
    var prof = B ? B.profile('control', a.alien ? 'alien' : 'human') : {};

    if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dt);
    if ((a._ctrlPathT || 0) > 0) a._ctrlPathT = Math.max(0, a._ctrlPathT - dt);
    /* _aiFireCD 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */
    if ((a._aiKnifeCD || 0) > 0) a._aiKnifeCD = Math.max(0, a._aiKnifeCD - dt);

    var hot = st.points[st.hotIdx];
    if (!hot) return true;
    /* 开局准备期：所有人停在出生区原地待命（不移动、不开枪、不扔道具、不抢点） */
    if ((st.openT || 0) > 0) { a.moving = false; a.path = null; return true; }
    var agents = (G && G.agents) || [];
    /* 每帧先清掉上一帧行为子标签（flank 由自身状态维持），避免护活/抢活/错峰结束后残留 */
    if (a._ctrlSubRole && a._ctrlSubRole !== 'flank') a._ctrlSubRole = null;
    a._ctrlPushMode = null;

    /* V4.8：与人类一致的背包投掷物切换——按实有道具有无与当前态势（灭火 / 争夺 / 职责）动态选型 */
    if (global.SKAiTactics && a._throwBag) {
      var _pt = SKAiTactics.pickThrowType(G, a, hot);
      if (_pt && (a._throwBag[_pt] | 0) > 0) {
        a._throwType = _pt;
        a._ctrlNades = a._throwBag[_pt] | 0;
      } else if (a._throwType && (a._throwBag[a._throwType] | 0) <= 0) {
        a._ctrlNades = 0;
      }
    }
    /* 克制使用手雷：≥2 敌聚集或热点内残血敌人时投掷（每人每命 1 颗） */
    aiTryThrowGrenade(ctx, st, a, hot, dt);

    /* 优先规避脚下 3.2 米内的敌方手雷预警圈或敌方燃烧瓶火圈 */
    if (st.grenades && st.grenades.length) {
      for (var gi = 0; gi < st.grenades.length; gi++) {
        var gr = st.grenades[gi];
        if (!gr || !!gr.alien === !!a.alien) continue;
        if (gr.tType === 'smoke') continue;
        if (gr.phase !== 'fuse') continue;
        var fuseElapsed = (gr.fuseMax || NADE_FUSE_SEC) - (gr.fuseT || 0);
        if (fuseElapsed < 0.15) continue;
        var gd = Math.hypot(a.x - gr.tx, a.y - gr.ty);
        if (gd <= 3.2) {
          var edx = a.x - gr.tx, edy = a.y - gr.ty;
          var elen = Math.max(0.01, Math.hypot(edx, edy));
          var escX = a.x + (edx / elen) * 3.0;
          var escY = a.y + (edy / elen) * 3.0;
          if (ctx.findPath && ctx.stepMove) {
            a.path = ctx.findPath(a.x, a.y, escX, escY) || [[escX, escY]];
            ctx.stepMove(a, dt, ctx.moveSpeed ? ctx.moveSpeed(a) : 3.6);
          }
          return true;
        }
      }
    }
    if (st.firePools && st.firePools.length) {
      for (var fi = 0; fi < st.firePools.length; fi++) {
        var fp = st.firePools[fi];
        if (!fp || !!fp.alien === !!a.alien) continue;
        var fd = Math.hypot(a.x - fp.x, a.y - fp.y);
        if (fd <= (fp.r || 2.35) + 0.45) {
          /* 穿火风险评估：血量健康且热点紧迫（敌控/争夺/火快熄）时允许硬穿进点；否则立刻撤出火圈 */
          if (shouldBraveEnemyFire(ctx, st, hot, a, fp)) continue;
          var fdx = a.x - fp.x, fdy = a.y - fp.y;
          var flen = Math.max(0.01, Math.hypot(fdx, fdy));
          var fEscX = a.x + (fdx / flen) * 2.6;
          var fEscY = a.y + (fdy / flen) * 2.6;
          if (ctx.findPath && ctx.stepMove) {
            a.path = ctx.findPath(a.x, a.y, fEscX, fEscY) || [[fEscX, fEscY]];
            ctx.stepMove(a, dt, ctx.moveSpeed ? ctx.moveSpeed(a) : 3.8);
          }
          return true;
        }
      }
    }

    /* 绕后在途：优先执行赶管道/出管错峰等待，不被索敌/搜刮/常规管道分心 */
    if (a._ctrlFlank) {
      if (flankTick(ctx, cfg, st, a, hot, dt)) return true;
    }

    /* 0) 正在读条搜刮：站定；3.2 米内出现敌人则放弃读条 */
    if (a._lootTarget != null) {
      var nearThreat = B ? B.findNearestEnemy(ctx, a, 3.2, function (b) {
        return !!(ctx.isHostile && ctx.isHostile(a, b));
      }) : { tgt: null };
      if (nearThreat.tgt) { a._lootTarget = null; a._lootT = 0; }
      else return true;
    }

    /* 1) 索敌交火（纯枪战：无刀） */
    var inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
    var fireRange = inDark
      ? (prof.fireRangeDark != null ? prof.fireRangeDark : 5.2)
      : (prof.fireRangeLit != null ? prof.fireRangeLit : 7.5);
    var tacHigh = !!(B && B.isTacticalHigh && B.isTacticalHigh(G, a));
    var tacUlt = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
    if (tacHigh && !inDark) {
      var widC = (a._weaponSlot === 2) ? 'pistol' : (a._primaryId || 'rifle');
      if (widC === 'dmr' || widC === 'lmg') fireRange = Math.max(fireRange, 10.4);
      else if (widC === 'rifle') fireRange = Math.max(fireRange, tacUlt ? 10.4 : 9.5);
    }
    var res = B
      ? B.findNearestEnemy(ctx, a, fireRange, function (b) { return !!(ctx.isHostile && ctx.isHostile(a, b)); })
      : { tgt: null, dist: 1e9 };
    var tgt = res.tgt;
    var bd = res.dist;
    /* 高强度受袭警觉（零透视：仅用 SKBotAlert 带误差方向线索转头扫掠反偷袭） */
    if (!tgt && tacHigh && global.SKBotAlert && typeof global.SKBotAlert.tick === 'function') {
      var _alC = global.SKBotAlert.tick(ctx, a, dt);
      if (_alC && _alC.active && !_alC.reacting && _alC.age < 1.6 && B && B.updateFacing) {
        var _swC = global.SKBotAlert.sweepAng ? global.SKBotAlert.sweepAng(_alC, G.playT || 0) : _alC.ang;
        B.updateFacing(a, a.x + Math.cos(_swC) * 4, a.y + Math.sin(_swC) * 4);
      }
    }
    if (B && B.manageWeaponState) {
      B.manageWeaponState(ctx, a, tgt || null, tgt ? bd : 1e9);
    }
    if (tgt && B) {
      var covShotBlocked = !!(B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, tgt.x, tgt.y, null, ctx.M));
      if (!covShotBlocked && (tacHigh || a._covPhase !== 'duck')) {
        B.engage(ctx, a, tgt, bd, {
          allowKnife: false,
          fireRange: fireRange,
          fireCD: prof.fireCD != null ? prof.fireCD : 0.68
        });
      }
    }

    /* 1b) 躲子弹本能反应：发现朝自己飞来的敌方子弹时优先横移闪避（不死站原地挨打） */
    if (B && B.dodgeBullet) {
      var stayInHot = inHotspot(ctx, hot, a)
        ? function (x, y) { return pointInPoly(x, y, hot.poly || []); }
        : null;
      if (B.dodgeBullet(ctx, a, dt, { maxDist: 6.5, laneW: 1.15, stayFn: stayInHot })) {
        return true;
      }
    }

    /* 2) 缺弹（≤1 发）→ 就近走过子弹包自动补弹（优先于回点，无需站桩） */
    if ((a.bullet | 0) <= 1 && (!tgt || bd > 6)) {
      var corpse = findLootCorpse(ctx, cfg, a);
      if (corpse) {
        if (B) B.pathTo(ctx, a, corpse.x, corpse.y, 0.45);
        else a.path = computePath(ctx, a.x, a.y, corpse.x, corpse.y);
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
        return true;
      }
    }

    /* 3) 管道转点：无交火目标 && 离热点远 && 冷却就绪 && 走管道明显更快 */
    if (!tgt && (a._pipeCD || 0) <= 0 && ctx.M && ctx.M.pipes && ctx.M.pipes.length >= 2) {
      var dHotP = zoneDist(hot, a.x, a.y);
      if (dHotP > cfg.pipeTriggerDist) {
        if (!a._pipeGoal || a._pipeGoal.hot !== hot.id) {
          a._pipeGoal = choosePipeRoute(ctx, cfg, a, hot);
        }
        var pg = a._pipeGoal;
        if (pg) {
          var dIn = Math.hypot(pg.entry.x - a.x, pg.entry.y - a.y);
          if (dIn <= 1.35) {
            a.x = pg.exit.x;
            a.y = pg.exit.y;
            a.path = null;
            a.moving = false;
            a._pipeCD = cfg.pipeCooldownSec;
            a._pipeGoal = null;
            if (G.fx) G.fx.push({ type: 'pipefx', x: pg.exit.x, y: pg.exit.y, t: 0.8, dur: 0.8 });
            if (ctx.logEvent) ctx.logEvent('ctrl_pipe', { actor: a.i, to: pg.exit.room || null });
            if (st.tel && st.tel.pipe) { st.tel.pipe.uses++; st.tel.pipe.byTeam[a.alien ? 'alien' : 'human']++; }
            return true;
          }
          if (B) B.pathTo(ctx, a, pg.entry.x, pg.entry.y, 0.55);
          else if (!a.path || !a.path.length || a._ctrlPathT <= 0) {
            a._ctrlPathT = 0.55;
            a.path = computePath(ctx, a.x, a.y, pg.entry.x, pg.entry.y);
          }
          if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
          return true;
        }
      } else if (a._pipeGoal) {
        a._pipeGoal = null;
      }
    }

    /* 4) 动态战术分工（占点锚点 / 控点前压逼退复活线 / 最后 14s 提前转点） */
    if (a._ctrlHotIdx !== st.hotIdx) {
      a._ctrlHotIdx = st.hotIdx;
      a._ctrlPathT = 0;
      a.path = null;
      a._pipeGoal = null;
      a._ctrlSpot = null;
      a._ctrlPushSpot = null;
      a._ctrlPushCD = 0;
      a._ctrlHuntRef = null;
      a._ctrlHuntTgt = null;
      a._ctrlSalt = 0;
      a._ctrlHoldT = 0;
    }
    var myTeam = a.alien ? 'alien' : 'human';
    var rank = teamSlotRank(G, a);
    var rc = roleCounts(cfg, prof);
    var anchorN = rc.anchorN;
    var pushN = rc.pushN;
    var rotN = rc.rotN;
    var rotLead = prof.rotateLeadSec != null ? prof.rotateLeadSec : 14;
    var ownedByMe = (hot.controller === myTeam && !hot.contested);
    var spT = st.spawnTactics && st.spawnTactics[myTeam];
    var nextHot = (st.points && st.points.length > 1)
      ? st.points[(st.hotIdx + 1) % st.points.length]
      : null;

    var myScoreNow = a.alien ? (st.aliScore || 0) : (st.humScore || 0);
    var enemyOwnsHot = !!(hot.controller && hot.controller !== myTeam && hot.controller !== 'empty');
    var hillNowC = hillCounts(ctx, cfg, hot);
    var ownInHotNow = a.alien ? hillNowC.ali : hillNowC.hum;
    var hotCanFinish = !!(ownedByMe && (myScoreNow + (st.hotT || 0) >= cfg.winScore - 2));
    /* 4a) 提前转点（rotate）：
       - 终极档：若当前热点稳守即可直接凑满 150 分则不提前转点；若敌方已控死当前点且剩余 ≤17s 则提早转点抢下一热点优活区；
       - 常规/高档：剩余时间 ≤ rotateLeadSec 时抽队尾转点卡先手 */
    var effRotLead = rotLead;
    if (tacUlt) {
      if (hotCanFinish) effRotLead = 0;
      else if (enemyOwnsHot) effRotLead = Math.max(rotLead, 17);
      else if (ownedByMe && ownInHotNow >= 2) effRotLead = Math.max(rotLead, 15);
      else effRotLead = Math.min(rotLead, 11);
    } else if (tacHigh && hotCanFinish) {
      effRotLead = 0;
    }
    var wantRotate = !!(nextHot && effRotLead > 0 && (st.hotT || 0) <= effRotLead && rank >= (anchorN + pushN) && rank < (anchorN + pushN + rotN));
    if (wantRotate) {
      a._ctrlRole = 'rotate';
      var inNext = inHotspot(ctx, nextHot, a);
      var dNext = zoneDist(nextHot, a.x, a.y);
      if (!a._ctrlRotSpot || a._ctrlRotSpot.hot !== nextHot.id) {
        var rSp = hotSpreadPoint(ctx, nextHot, a);
        rSp.hot = nextHot.id;
        a._ctrlRotSpot = rSp;
      }
      if (!inNext || Math.hypot(a._ctrlRotSpot.x - a.x, a._ctrlRotSpot.y - a.y) > 1.2) {
        if (dNext > cfg.pipeTriggerDist && (a._pipeCD || 0) <= 0 && !tgt && ctx.M && ctx.M.pipes && ctx.M.pipes.length >= 2) {
          var rpg = choosePipeRoute(ctx, cfg, a, nextHot);
          if (rpg && Math.hypot(rpg.entry.x - a.x, rpg.entry.y - a.y) <= 1.35) {
            a.x = rpg.exit.x; a.y = rpg.exit.y; a.path = null; a._pipeCD = cfg.pipeCooldownSec;
            if (G.fx) G.fx.push({ type: 'pipefx', x: rpg.exit.x, y: rpg.exit.y, t: 0.8, dur: 0.8 });
            return true;
          }
          if (rpg && B) {
            B.pathTo(ctx, a, rpg.entry.x, rpg.entry.y, 0.55);
            if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
            return true;
          }
        }
        if (B) B.pathTo(ctx, a, a._ctrlRotSpot.x, a._ctrlRotSpot.y, 0.5);
        else a.path = computePath(ctx, a.x, a.y, a._ctrlRotSpot.x, a._ctrlRotSpot.y);
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      } else {
        /* 转点到位后若已接敌：边横向移动边射击，不再原地站桩 */
        if (tgt && B && B.combatFootwork) {
          B.combatFootwork(ctx, a, tgt, bd, dt, { anchor: { x: a._ctrlRotSpot.x, y: a._ctrlRotSpot.y, maxR: 1.05 }, radius: 0.6, prefMin: 3.2, prefMax: 6.8 });
        } else {
          a.moving = false;
        }
      }
      return true;
    }

    /* 4a2) 抢活 AI · 护活：己方默认复活区被压 -> 最多 maxClearers 名非锚点就近回防 */
    var STc = cfg.spawnTactics || {};
    var guardSel = null;
    if (spT && spT.threatened) {
      var gz = (spT && spT.zone) || ((cfg.spawns && cfg.spawns[hot.id]) ? cfg.spawns[hot.id][spT.base] : null);
      if (gz) {
        var glist = [];
        for (var ggi = 0; ggi < agents.length; ggi++) {
          var gb = agents[ggi];
          if (!gb || gb._ctrlBench || !gb.alive || gb.downed || gb.detained || gb.alien !== a.alien) continue;
          if (gb._ctrlFlank) continue;   /* 已在执行绕后的人不抽去护活，护活另派其他人 */
          var grank = teamSlotRank(G, gb);
          if (grank < anchorN) continue;
          glist.push({ ag: gb, r: grank, d: Math.hypot(gb.x - gz.x, gb.y - gz.y) });
        }
        glist.sort(function (x, y) { return x.d - y.d || x.r - y.r; });
        var gLimit = STc.maxClearers != null ? STc.maxClearers : 2;
        for (var ggi2 = 0; ggi2 < glist.length && ggi2 < gLimit; ggi2++) {
          if (glist[ggi2].ag === a) { guardSel = { zone: gz, idx: ggi2 }; break; }
        }
      }
    }
    if (guardSel) {
      if (a._ctrlFlank) abortFlank(ctx, st, a, 'guard');
      a._ctrlSubRole = 'guardSpawn';
      a._ctrlRole = ownedByMe ? 'push' : 'anchor';
      var gTgt = findGuardTarget(ctx, hot, a, guardSel.zone, STc.clearR != null ? STc.clearR : 9);
      var gPt = gTgt ? { x: gTgt.x, y: gTgt.y } : guardHoldSpot(ctx, hot, guardSel.zone, guardSel.idx);
      if (gTgt && a._ctrlRole !== 'push') a._ctrlRole = 'push';
      var _gkey = hot.id + ':' + (st.rotCount | 0) + ':' + a.i;
      if (a._ctrlGuardLogKey !== _gkey) {
        a._ctrlGuardLogKey = _gkey;
        if (ctx.logEvent) ctx.logEvent('ctrl_guard_spawn', { actor: a.i, hot: hot.id, target: !!gTgt, idx: guardSel.idx });
      }
      var _gPtD = Math.hypot(gPt.x - a.x, gPt.y - a.y);
      if (_gPtD <= 1.8 && !gTgt && tgt && B && B.combatFootwork) {
        /* 护活到位接敌：围绕守位稳定横移射击 */
        B.combatFootwork(ctx, a, tgt, bd, dt, { anchor: { x: gPt.x, y: gPt.y, maxR: 1.6 }, radius: 0.75, prefMin: 3.2, prefMax: 6.8 });
        return true;
      }
      if (!a.path || !a.path.length || a._ctrlPathT <= 0) {
        a._ctrlPathT = 0.45;
        if (B) B.pathTo(ctx, a, gPt.x, gPt.y, 0.35);
        else a.path = computePath(ctx, a.x, a.y, gPt.x, gPt.y);
      }
      if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      return true;
    }

    /* 4a3) 管道绕后分配：每热点已由 resetFlankPlan/rollFlankPlan 掷骰决定是否触发及 1~3 人数 */
    var FPc = cfg.pipeFlank || {};
    var plan = st.flankPlan;
    if (plan && plan.triggered && !plan.done && plan.hot === hot.id && plan.count < plan.n &&
        (st.hotT || 0) > (FPc.noFlankBeforeRotateSec != null ? FPc.noFlankBeforeRotateSec : 8) &&
        rank >= anchorN && rank < (anchorN + pushN) && (a._pipeCD || 0) <= 0 && !plan.assigned[a.i] && !a._ctrlFlank) {
      var fr = chooseFlankRoute(ctx, cfg, st, hot, a, plan);
      if (fr) {
        plan.assigned[a.i] = true;
        plan.exitKeys[fr.key] = 1;
        plan.count++;
        var exMin = FPc.exitDelayMin != null ? FPc.exitDelayMin : 0.8;
        var exMax = FPc.exitDelayMax != null ? FPc.exitDelayMax : 1.6;
        a._ctrlSubRole = 'flank';
        a._ctrlFlank = { hot: hot.id, entry: fr.entry, exit: fr.exit, stage: 'entry', waitT: 0, exitDelay: exMin + Math.random() * Math.max(0, exMax - exMin), t: 0 };
        if (ctx.logEvent) ctx.logEvent('ctrl_flank_assign', { actor: a.i, hot: hot.id, n: plan.n, idx: plan.count });
        if (st && st.tel && st.tel.flank) st.tel.flank.assigned++;
        if (flankTick(ctx, cfg, st, a, hot, dt)) return true;
      }
    }

    /* 4a4) 首轮交锋错峰：仅热点开启前 windowSec 秒；终极档跳过点外罚站直接多路同步压进热点形成交叉火力 */
    var Wcfg = cfg.firstWave || {};
    var waveSec = Wcfg.windowSec != null ? Wcfg.windowSec : 6.0;
    var waveKey = st.hotIdx + ':' + (st.rotCount | 0);
    if (!tacUlt && st.wave && st.wave.hotId === hot.id && st.wave.open && (st.hotT || 0) > (cfg.hotspotSec - waveSec)) {
      var inZoneW = inHotspot(ctx, hot, a);
      if (!inZoneW && rank >= anchorN) {
        if (a._ctrlWaveKey !== waveKey) {
          a._ctrlWaveKey = waveKey;
          a._ctrlWaveLane = rank % 3;
          var dMinW = Wcfg.delayMin != null ? Wcfg.delayMin : 0.35;
          var dStepW = Wcfg.delayStep != null ? Wcfg.delayStep : 0.35;
          var dMaxW = Wcfg.delayMax != null ? Wcfg.delayMax : 1.25;
          a._ctrlWaveT = Math.min(dMaxW, dMinW + dStepW * (((rank - anchorN) + a._ctrlWaveLane) % 3));
        }
        if (a._ctrlWaveT > 0) a._ctrlWaveT = Math.max(0, a._ctrlWaveT - dt);
        var wCnt = hillCounts(ctx, cfg, hot);
        var ownIn = a.alien ? wCnt.ali : wCnt.hum;
        var wMax = Wcfg.maxInside != null ? Wcfg.maxInside : 2;
        if (a._ctrlWaveT > 0 || ownIn >= wMax) {
          a._ctrlSubRole = 'waveHold';
          if (a._ctrlWaveLogKey !== waveKey) {
            a._ctrlWaveLogKey = waveKey;
            if (ctx.logEvent) ctx.logEvent('ctrl_wave_hold', { actor: a.i, hot: hot.id, lane: a._ctrlWaveLane | 0, delayT: +((a._ctrlWaveT || 0).toFixed(2)), ownIn: ownIn });
          }
          var wh = waveHoldSpot(ctx, cfg, st, hot, a, a._ctrlWaveLane | 0);
          var dHold = Math.hypot(wh.x - a.x, wh.y - a.y);
          if (dHold > 1.1) {
            if (!a.path || !a.path.length || (a._ctrlWavePT || 0) <= 0) {
              a._ctrlWavePT = 0.7;
              if (B) B.pathTo(ctx, a, wh.x, wh.y, 0.45);
              else a.path = computePath(ctx, a.x, a.y, wh.x, wh.y);
            }
            if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
          } else {
            if (tgt && B && B.combatFootwork) {
              B.combatFootwork(ctx, a, tgt, bd, dt, { anchor: { x: wh.x, y: wh.y, maxR: 0.95 }, radius: 0.55, prefMin: 3.2, prefMax: 6.8 });
            } else {
              a.moving = false;
            }
          }
          if ((a._ctrlWavePT || 0) > 0) a._ctrlWavePT = Math.max(0, a._ctrlWavePT - dt);
          return true;
        }
      }
    }

    /* 4b) 前压逼退复活线（push）或人数压制下清点追击落单敌人 */
    var awareRange = inDark ? fireRange : (prof.awareRangeLit != null ? prof.awareRangeLit : 18.0);
    var huntTgt = null;
    if (a._ctrlHuntRef && a._ctrlHuntRef.alive && !a._ctrlHuntRef.downed && !a._ctrlHuntRef.detained &&
        Math.hypot(a._ctrlHuntRef.x - a.x, a._ctrlHuntRef.y - a.y) <= awareRange + 2 &&
        (!ctx.isHostile || ctx.isHostile(a, a._ctrlHuntRef))) {
      huntTgt = a._ctrlHuntRef;
    } else if (!tgt && !wantRotate) {
      huntTgt = findHuntTarget(ctx, a, hot, prof, awareRange);
    }
    a._ctrlHuntRef = huntTgt;
    if (huntTgt) {
      /* 在人数优势或敌人落单时，主动拉近到合法射程内清掉该目标以保证推进 */
      a._ctrlRole = ownedByMe ? 'push' : 'anchor';
      if (B) B.pathTo(ctx, a, huntTgt.x, huntTgt.y, 0.35);
      else a.path = computePath(ctx, a.x, a.y, huntTgt.x, huntTgt.y);
      if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      return true;
    }

    /* 终极档稳控防扎堆：己方独占热点时只需 1~2 名锚点稳守点内（与人数无关每秒 +1 分），
       其余非转点窗口的队员自动外扩前压截杀敌方增援；反之点空或被敌占领时不分散，全员压点 */
    var wantPush;
    if (tacUlt) {
      var ultAnchorKeep = (ownInHotNow >= 1) ? 1 : anchorN;
      wantPush = !!(ownedByMe && rank >= ultAnchorKeep);
    } else {
      wantPush = !!(ownedByMe && rank >= anchorN && rank < (anchorN + pushN));
    }
    if (wantPush) {
      a._ctrlRole = 'push';
      /* 抢活·逼抢：敌方默认优活区压力低且我方控点时，指定首位 push 前压到敌方复活区外环，逼其翻边 */
      var canFlipPush = !!(spT && spT.vulnerable && ownedByMe && (st.hotT || 0) > 8 && rank === anchorN);
      a._ctrlPushMode = canFlipPush ? 'spawnFlip' : null;
      a._ctrlFlipZone = canFlipPush ? ((spT && spT.enemyZone) || null) : null;
      if (canFlipPush) a._ctrlSubRole = 'flipPush';
      a._ctrlPushCD = Math.max(0, (a._ctrlPushCD || 0) - dt);
      /* 前压点防抖（2026-12-31）：在途期间不重选落点，只有没有点位/换热点/换前压索引，
         或已到位且停留计时到点时才重选（避免每 1.6s 改目标来回折返） */
      var _pushOldD = (a._ctrlPushSpot && a._ctrlPushSpot.hot === hot.id && a._ctrlPushSpot.role === rank)
        ? Math.hypot(a._ctrlPushSpot.x - a.x, a._ctrlPushSpot.y - a.y) : 1e9;
      if (!a._ctrlPushSpot || a._ctrlPushSpot.hot !== hot.id || a._ctrlPushSpot.role !== rank ||
          (_pushOldD <= 1.35 && a._ctrlPushCD <= 0)) {
        a._ctrlPushCD = 1.6 + Math.random() * 0.6;
        var pSp = pickPushSpot(ctx, cfg, st, hot, a, rank - anchorN, prof, tgt);
        pSp.hot = hot.id;
        pSp.role = rank;
        a._ctrlPushSpot = pSp;
      }
      var ps = a._ctrlPushSpot;
      var dPush = Math.hypot(ps.x - a.x, ps.y - a.y);
      if (dPush > 1.35) {
        if (!a.path || !a.path.length || a._ctrlPathT <= 0) {
          a._ctrlPathT = 0.75 + Math.random() * 0.35;
          if (B) B.pathTo(ctx, a, ps.x, ps.y, 0.5);
          else a.path = computePath(ctx, a.x, a.y, ps.x, ps.y);
        }
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      } else {
        /* 已就位前压卡点：接敌时边横向移动边射击（稳定目标点防抖），无敌人则稳守 */
        if (tgt && bd <= fireRange + 1.5 && B && B.combatFootwork) {
          B.combatFootwork(ctx, a, tgt, bd, dt, { anchor: { x: ps.x, y: ps.y, maxR: 1.2 }, radius: 0.7, prefMin: 3.2, prefMax: 6.8 });
        } else {
          a.moving = false;
        }
      }
      return true;
    }

    /* 4c) 占点锚点 / 回防争夺（anchor） */
    a._ctrlRole = 'anchor';
    var inZone = inHotspot(ctx, hot, a);
    if (inZone && !tgt) {
      /* 巡视换位防抖（2026-12-31）：只有真正站到当前驻守点才开始累计停留计时；
         路途中的累计不再触发换点，杜绝「还没走到就换目标」式原地徘徊 */
      var _atHoldSpot = !!(a._ctrlSpot && a._ctrlSpot.hot === hot.id &&
        Math.hypot(a._ctrlSpot.x - a.x, a._ctrlSpot.y - a.y) <= 1.05);
      if (_atHoldSpot) {
        a._ctrlHoldT = (a._ctrlHoldT || 0) + dt;
        var shiftSec = hot.contested ? 1.6 : 3.0;
        if (a._ctrlHoldT >= shiftSec) {
          a._ctrlHoldT = 0;
          a._ctrlSalt = ((a._ctrlSalt | 0) + 1) % 7;
          a._ctrlSpot = null;
          a.path = null;
          a._ctrlPathT = 0;
        }
      } else {
        a._ctrlHoldT = 0;
      }
    } else if (inZone && tgt && B) {
      /* 交火中统一接入母底四级掩体状态机（low/knee 半身架枪 + high/glass 三态探头 + 防抖横移） */
      var zoneStay = function (x, y) { return pointInPoly(x, y, hot.poly || []); };
      if (B.manageWeaponState) B.manageWeaponState(ctx, a, tgt, bd);
      var covRes = B.tickCoverCombat
        ? B.tickCoverCombat(ctx, a, dt, tgt, { anchor: zoneStay, maxDist: 5.5, preferHalfCover: true })
        : null;
      if (covRes && covRes.handled) {
        if (covRes.spot) a._ctrlSpot = { x: covRes.spot.x, y: covRes.spot.y, hot: hot.id };
        return true;
      }
    } else {
      a._ctrlHoldT = 0;
    }
    if (!a._ctrlSpot || a._ctrlSpot.hot !== hot.id) {
      var sp2 = hotSpreadPoint(ctx, hot, a);
      sp2.hot = hot.id;
      a._ctrlSpot = sp2;
    }
    var tg2 = a._ctrlSpot;
    var dS = Math.hypot(tg2.x - a.x, tg2.y - a.y);
    var nearDoor = B ? (B.nearestDoor(G, a.x, a.y).dist < 1.35) : false;
    var needMove = !inZone || dS > 1.05 || (nearDoor && dS > 0.6);
    if (needMove) {
      if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tg2.x, tg2.y);
      if (!a.path || !a.path.length || a._ctrlPathT <= 0 || a._ctrlPtId !== hot.id) {
        a._ctrlPtId = hot.id;
        a._ctrlPathT = 0.9 + Math.random() * 0.4;
        if (B) B.pathTo(ctx, a, tg2.x, tg2.y, 0.45);
        else a.path = computePath(ctx, a.x, a.y, tg2.x, tg2.y);
      }
      if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
    } else {
      /* 驻守到位：接敌时围绕驻守点做稳定横向移动射击，不原地站桩 */
      if (tgt && bd <= fireRange + 1.5 && B && B.combatFootwork) {
        B.combatFootwork(ctx, a, tgt, bd, dt, {
          anchor: { x: tg2.x, y: tg2.y, maxR: 0.95 }, radius: 0.55,
          stayFn: function (x, y) { return pointInPoly(x, y, hot.poly || []); },
          prefMin: 3.2, prefMax: 6.8
        });
      } else {
        a.moving = false;
      }
    }
    return true;
  }

  /* 烟雾遮蔽（与 observerVisionAt / bot-base.findNearestEnemy 共用唯一判据）：
     AI 的追击、补烟、扔雷都不得隔烟锁敌；ctx.smokeBlocks 由 game.js _extCtx 提供。 */
  function smokeBlocked(ctx, x1, y1, x2, y2) {
    if (!ctx) return false;
    if (ctx.smokeBlocks) return !!ctx.smokeBlocks(x1, y1, x2, y2);
    var G = ctx.G;
    var clouds = (G && G.smokeClouds) || [];
    return !!(global.SKCognition && global.SKCognition.smokeBlocksAt &&
      global.SKCognition.smokeBlocksAt(clouds, x1, y1, x2, y2));
  }

  /* 亮舱/合法视线内清剿落单目标：只在局部人数占优或敌方确实落单时主动追击（绝不穿墙/暗室/烟雾作弊） */
  function findHuntTarget(ctx, a, hot, prof, maxRange) {
    var G = ctx.G;
    var agents = (G && G.agents) || [];
    var soloR = prof.soloEnemyRadius != null ? prof.soloEnemyRadius : 6.5;
    var outMin = prof.huntOutnumberMin != null ? prof.huntOutnumberMin : 1;
    var myNear = 0, enNear = 0;
    for (var i = 0; i < agents.length; i++) {
      var u = agents[i];
      if (!u || u._ctrlBench || !u.alive || u.downed || u.detained) continue;
      if (Math.hypot(u.x - a.x, u.y - a.y) <= maxRange) {
        if (u.alien === a.alien) myNear++;
        else enNear++;
      }
    }
    var hasAdvantage = (myNear >= enNear + outMin);
    var best = null, bestSc = -1e9;
    for (var j = 0; j < agents.length; j++) {
      var e = agents[j];
      if (!e || e._ctrlBench || !e.alive || e.downed || e.detained) continue;
      if (!ctx.isHostile || !ctx.isHostile(a, e)) continue;
      var d = Math.hypot(e.x - a.x, e.y - a.y);
      if (d > maxRange) continue;
      /* R20：与玩家共用 observerVisionAt 与视口上限，禁止屏幕外/隔房未露头/暗处背身锁敌 */
      var _SG = (global.SKSanity && global.SKSanity.SIGHT) || null;
      if (_SG && (Math.abs(e.x - a.x) > _SG.litViewHalfW || Math.abs(e.y - a.y) > _SG.litViewHalfH)) continue;
      if (ctx.observerVisionAt) {
        var _aim0 = (a._aimAng != null) ? a._aimAng
          : ((a.path && a.path.length) ? Math.atan2(a.path[0][1] - a.y, a.path[0][0] - a.x)
            : ((a.aim != null) ? a.aim : 0));
        if (!ctx.observerVisionAt(a.x, a.y, false, _aim0, e.x, e.y)) continue;
      }
      /* 严格遵守合法视线：必须真实可见（亮舱/无墙遮挡），不穿墙开挂 */
      if (ctx.losNow && !ctx.losNow(a.x, a.y, e.x, e.y)) continue;
      if (smokeBlocked(ctx, a.x, a.y, e.x, e.y)) continue;
      /* 检查目标是否落单（周围 soloR 米内无其他敌方队友） */
      var eAllies = 0;
      for (var k = 0; k < agents.length; k++) {
        var e2 = agents[k];
        if (!e2 || e2 === e || e2._ctrlBench || !e2.alive || e2.downed || e2.alien !== e.alien) continue;
        if (Math.hypot(e2.x - e.x, e2.y - e.y) <= soloR) eAllies++;
      }
      var isSolo = (eAllies === 0);
      if (!hasAdvantage && !isSolo) continue;
      var inHot = inHotspot(ctx, hot, e);
      var sc = (isSolo ? 20 : 0) + (inHot ? 15 : 0) + (hasAdvantage ? 8 : 0) - d;
      if (sc > bestSc) { bestSc = sc; best = e; }
    }
    return best;
  }

  /* 本队内确定性 0..6 排位（保证角色分配稳定不抽搐） */
  function teamSlotRank(G, a) {
    var list = (G && G.agents) || [];
    var rank = 0;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b || b._ctrlBench || !b.alive || b.downed || b.alien !== a.alien) continue;
      if (b === a) return rank;
      rank++;
    }
    return rank;
  }

  /* 前压逼退复活线选点：朝敌方本热点复活区方向推出 6.5–12.5 米，避门框防扎堆 */
  function pickPushSpot(ctx, cfg, st, hot, a, pushIdx, prof, tgt) {
    var G = ctx.G;
    var B = global.SKBotBase;
    var myTeam = a.alien ? 'alien' : 'human';
    var spSet = (cfg.spawns && cfg.spawns[hot.id]) || {};
    var mySpT = st.spawnTactics && st.spawnTactics[myTeam];
    var enemyRole = (myTeam === st.goodTeam) ? 'bad' : 'good';
    var enemyRoomId = spSet[enemyRole] || null;
    var tx = hot.x, ty = hot.y;
    if (enemyRoomId && ctx.roomById) {
      var erm = ctx.roomById(enemyRoomId);
      if (erm && erm.rect) {
        tx = erm.rect[0] + erm.rect[2] / 2;
        ty = erm.rect[1] + erm.rect[3] / 2;
      }
    }
    var baseAng = Math.atan2(ty - hot.y, tx - hot.x);
    if (!Number.isFinite(baseAng) || Math.hypot(tx - hot.x, ty - hot.y) < 1) {
      baseAng = (pushIdx * 2.09) + 0.4;
    }
    var minD = prof.pushMinDist != null ? prof.pushMinDist : 6.5;
    var maxD = prof.pushMaxDist != null ? prof.pushMaxDist : 12.5;
    var fanOffsets = [-0.52, 0.0, 0.52, -0.95, 0.95];
    var ang = baseAng + (fanOffsets[pushIdx % fanOffsets.length] || 0);

    var peers = [];
    var agents = (G && G.agents) || [];
    for (var i = 0; i < agents.length; i++) {
      var p = agents[i];
      if (!p || p._ctrlBench || !p.alive || p.downed || p.alien !== a.alien) continue;
      peers.push(p);
    }

    /* 抢活·逼抢：目标点改到“敌方默认优活区朝热点方向的外环”（edge + 3.5~5.5 米），
       到位后以站位压力逼对方翻边；不直接读敌方复活后的实时落点。 */
    var ezp = null;
    if (a._ctrlPushMode === 'spawnFlip') ezp = a._ctrlFlipZone || (mySpT && mySpT.enemyZone) || spSet[enemyRole] || null;
    if (a._ctrlPushMode === 'spawnFlip' && ezp) {
      var STp = cfg.spawnTactics || {};
      var apMin = STp.pushApproachMin != null ? STp.pushApproachMin : 3.5;
      var apMax = STp.pushApproachMax != null ? STp.pushApproachMax : 5.5;
      var apD = apMin + (apMax - apMin) * 0.5;
      var euzx = hot.x - ezp.x, euzy = hot.y - ezp.y, euzL = Math.hypot(euzx, euzy) || 1;
      euzx /= euzL; euzy /= euzL;
      var ebx = ezp.x + euzx * ((ezp.r != null ? ezp.r : 1.0) + apD);
      var eby = ezp.y + euzy * ((ezp.r != null ? ezp.r : 1.0) + apD);
      var flipBest = null, flipSc = -1e9;
      for (var fs = 0; fs < 3; fs++) {
        var side = fs === 0 ? 0 : (fs === 1 ? 1.8 : -1.8);
        var frawX = ebx - euzy * side, frawY = eby + euzx * side;
        var fcp = (ctx.nearestFree && !(ctx.free && ctx.free(frawX, frawY))) ? ctx.nearestFree(frawX, frawY) : [frawX, frawY];
        var fsc = B ? B.scoreSpot(ctx, a, fcp[0], fcp[1], {
          doorPad: prof.doorAvoidR != null ? prof.doorAvoidR : 1.6,
          crowdPad: prof.crowdAvoidR != null ? prof.crowdAvoidR : 1.5,
          peers: peers,
          enemy: tgt || null,
          prefMin: 3.0,
          prefMax: 6.5
        }) : 0;
        if (fsc > flipSc) { flipSc = fsc; flipBest = { x: fcp[0], y: fcp[1] }; }
      }
      if (flipBest) return flipBest;
    }

    var STn = cfg.spawnTactics || {};
    var avoidR = STn.avoidR != null ? STn.avoidR : 8.0;
    var enemyZone = (mySpT && mySpT.enemyZone) || spSet[enemyRole] || null;
    var bestPt = null, bestSc = -1e9;
    for (var s = 0; s < 3; s++) {
      var dist = minD + (maxD - minD) * (s === 0 ? 0.55 : (s === 1 ? 0.25 : 0.85));
      var off = s === 0 ? 0 : (s === 1 ? 0.32 : -0.32);
      var rawX = hot.x + Math.cos(ang + off) * dist;
      var rawY = hot.y + Math.sin(ang + off) * dist;
      var cp = (ctx.nearestFree && !(ctx.free && ctx.free(rawX, rawY))) ? ctx.nearestFree(rawX, rawY) : [rawX, rawY];
      var sc = B ? B.scoreSpot(ctx, a, cp[0], cp[1], {
        doorPad: prof.doorAvoidR != null ? prof.doorAvoidR : 1.6,
        crowdPad: prof.crowdAvoidR != null ? prof.crowdAvoidR : 1.5,
        peers: peers,
        enemy: tgt || null,
        prefMin: 3.5,
        prefMax: 7.5
      }) : 0;
      /* 避实：普通 push 选点不主动钻进敌方默认优活区（软惩罚，仍保留兜底点） */
      if (enemyZone && Math.hypot(cp[0] - enemyZone.x, cp[1] - enemyZone.y) < avoidR) sc -= 40;
      if (sc > bestSc) { bestSc = sc; bestPt = { x: cp[0], y: cp[1] }; }
    }
    return bestPt || { x: hot.x + Math.cos(baseAng) * minD, y: hot.y + Math.sin(baseAng) * minD };
  }

  /* 热点区域内的分散驻守点：在区域包围盒里按角色编号（+搜清换位 salt）散点取样，
     只收落在区域内的可站点点（贴近掩体、绝不越出区域） */
  function hotSpreadPoint(ctx, hot, a) {
    var poly = hot.poly || [];
    var salt = a._ctrlSalt | 0;
    var bb = polyBBox(poly);
    for (var k = 0; k < 16; k++) {
      var seed = ((a.i | 0) + 1) * 37 + salt * 17 + k * 53;
      var fx = (seed * 0.6180339887) % 1;
      var fy = (seed * 0.7548776662) % 1;
      if (fx < 0) fx += 1; if (fy < 0) fy += 1;
      var gx = bb.x0 + (0.26 + 0.48 * fx) * (bb.x1 - bb.x0);
      var gy = bb.y0 + (0.26 + 0.48 * fy) * (bb.y1 - bb.y0);
      if (!pointInPoly(gx, gy, poly)) continue;
      var p = ctx.nearestFree ? ctx.nearestFree(gx, gy) : [gx, gy];
      if (!pointInPoly(p[0], p[1], poly)) continue;
      return { x: p[0], y: p[1] };
    }
    /* 兜底：在包围盒网格上找区域内离中心最近的可站点 */
    var cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
    var best = null, bestD = 1e9;
    for (var gy2 = bb.y0 + 0.35; gy2 <= bb.y1 - 0.35 + 1e-6; gy2 += 0.6) {
      for (var gx2 = bb.x0 + 0.35; gx2 <= bb.x1 - 0.35 + 1e-6; gx2 += 0.6) {
        if (!pointInPoly(gx2, gy2, poly)) continue;
        var q = ctx.nearestFree ? ctx.nearestFree(gx2, gy2) : [gx2, gy2];
        if (!pointInPoly(q[0], q[1], poly)) continue;
        var d = Math.hypot(q[0] - cx, q[1] - cy);
        if (d < bestD) { bestD = d; best = q; }
      }
    }
    if (best) return { x: best[0], y: best[1] };
    var p2 = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
    return { x: p2[0], y: p2[1] };
  }

  /* ---------------- 结算与 HUD ---------------- */

  function isOver(ctx) {
    var st = ctx && ctx.G && ctx.G.modeState;
    if (!st) return null;
    var cfg = getCfg(ctx);
    var ws = cfg.winScore;
    if (st.humScore >= ws) return { humanWin: true, reason: '建制军率先拿到 ' + ws + ' 分！' };
    if (st.aliScore >= ws) return { humanWin: false, reason: '反叛军率先拿到 ' + ws + ' 分！' };
    if (st.timeLeft <= 0 && st.humScore !== st.aliScore) {
      var hs = Math.floor(st.humScore), as = Math.floor(st.aliScore);
      return {
        humanWin: st.humScore > st.aliScore,
        reason: (st.suddenDeath ? '加时骤死 · ' : '时间到 · ') + '建制军 ' + hs + ' : ' + as + ' 反叛军'
      };
    }
    return null;
  }

  function hudMeta(ctx) {
    var st = ctx && ctx.G && ctx.G.modeState;
    if (!st) return null;
    var cfg = getCfg(ctx);
    var pts = st.points || [];
    return {
      title: '热点争夺',
      humLabel: '建制军',
      aliLabel: '反叛军',
      roleText: (ctx.G && ctx.G.me && ctx.G.me.alien) ? '反叛军' : '建制军',
      tip: '占住当前热点区域每秒 +1 分 · [1]主武器 [2]副武器 [3]手雷 [4]燃烧瓶 [5]烟雾弹 · 左键开枪 · 右键开镜 · G 快捷扔雷 · E 钻管道',
      hideTip: true,
      downedTip: '你已濒死 · ' + Math.ceil(Math.max(0, (ctx.G && ctx.G.me && ctx.G.me._respawnT) || 0)) + 's 后自动复活',
      deadTip: '你已阵亡 · ' + Math.ceil(Math.max(0, (ctx.G && ctx.G.me && ctx.G.me._respawnT) || 0)) + 's 后自动复活',
      hideProgress: true,
      hidePersonal: true,
      hideTimer: true,
      hideNight: true,
      hideTasks: true,
      timeLeft: Math.ceil(Math.max(0, st.timeLeft || 0)),
      hotT: Math.ceil(Math.max(0, st.hotT || 0)),
      hotIdx: st.hotIdx | 0,
      hotCount: pts.length,
      humScore: Math.floor(st.humScore || 0),
      aliScore: Math.floor(st.aliScore || 0),
      winScore: cfg.winScore,
      points: pts.map(function (p) {
        return {
          id: p.id, name: p.name, controller: p.controller || 'empty',
          contested: !!p.contested, humN: p.humN | 0, aliN: p.aliN | 0,
          hot: p === pts[st.hotIdx]
        };
      }),
      text: '建制军 ' + Math.floor(st.humScore || 0) + ' : ' + Math.floor(st.aliScore || 0) + ' 反叛军'
    };
  }

  function endMeta(ctx, win, why) {
    var st = (ctx && ctx.G && ctx.G.modeState) || {};
    var cfg = getCfg(ctx);
    var total = cfg.durSec || 480;
    var used = Math.max(0, Math.round(total - (st.timeLeft || 0)));
    var hs = Math.floor(st.humScore || 0);
    var as = Math.floor(st.aliScore || 0);
    return {
      title: win ? '建制军胜利' : '反叛军胜利',
      summary: (why ? (String(why) + ' · ') : '') + '建制军 ' + hs + ' : ' + as + ' 反叛军 · 用时 ' + used + 's',
      hideIdentity: true,
      hideVotes: true
    };
  }

  function badgeFor(ctx, a, st, info) {
    if (!a || !info) return null;
    var site = a._siteScore | 0;
    if (info.maxSite >= 10 && site === info.maxSite) return '据点之王';
    return null;
  }

  function scoreMeta(ctx, a) {
    if (!a) return null;
    var holds = a._ctrlHold | 0;
    var site = a._siteScore | 0;
    var ex = ['站点分' + site];
    if (holds > 0) ex.push('控点' + holds);
    return {
      camp: a.alien ? '反叛军' : '建制军',
      campCol: a.alien ? SKPal.endRebel : SKPal.endBlueTeam,
      extra: ex.join(' · ')
    };
  }

  function collectInteractions(ctx, me, out) {
    /* 热点模式子弹包改为走过自动拾取，无需按 E 交互 */
    return;
  }

  /* ---------------- 叠加层 ---------------- */

  function ctrlColor(ctrl) {
    if (ctrl === 'human') return SKPal.teamBlue;
    if (ctrl === 'alien') return SKPal.red;
    if (ctrl === 'contested') return SKPal.sandBright;
    return SKPal.n250;
  }

  function ctrlFill(ctrl) {
    if (ctrl === 'human') return SKPal.teamBlueA(0.14);
    if (ctrl === 'alien') return 'rgba(224,87,79,.14)';
    if (ctrl === 'contested') return 'rgba(237,187,99,.13)';
    return 'rgba(143,166,192,.07)';
  }

  function drawLootRings(rc, G, cfg) {
    var agents = (G && G.agents) || [];
    var c = rc.ctx;
    var S = rc.VIEW.s;
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (!a || a._lootTarget == null) continue;
      var k = Math.max(0, Math.min(1, (a._lootT || 0) / cfg.corpseLootSec));
      var x = rc.SX(a.x), y = rc.SY(a.y) - 1.15 * S;
      var rr = 0.55 * S;
      c.save();
      c.lineWidth = 4.5;
      c.strokeStyle = 'rgba(6,10,16,.6)';
      c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.stroke();
      if (k > 0.005) {
        c.strokeStyle = SKPal.sandBright;
        c.lineWidth = 3.2;
        c.lineCap = 'round';
        c.beginPath(); c.arc(x, y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); c.stroke();
      }
      c.restore();
    }
  }

  /* 把热点区域（多边形/矩形）按屏幕坐标描成闭合路径；mapFn(x,y)->[sx,sy] */
  function traceZone(c, poly, mapFn) {
    c.beginPath();
    if (!poly || !poly.length) return;
    for (var i = 0; i < poly.length; i++) {
      var pt = mapFn(poly[i][0], poly[i][1]);
      if (i === 0) c.moveTo(pt[0], pt[1]); else c.lineTo(pt[0], pt[1]);
    }
    c.closePath();
  }

  function drawWorldOverlay(rc, st, cfg, T) {
    var c = rc.ctx;
    var pts = st.points || [];
    if (!pts.length) return;
    var hot = pts[st.hotIdx] || pts[0];
    var warnSec = cfg.hotspotWarnSec;
    var n = pts.length;
    var S = rc.VIEW.s;
    var _cw = (c && c.canvas && c.canvas.clientWidth) || global.innerWidth || 960;
    var _ch = (c && c.canvas && c.canvas.clientHeight) || global.innerHeight || 720;
    var _panelBottom = ((rc.G && (rc.G.dev || rc.G.spectMode)) ? 98 : 12) + 86;
    /* 世界区名标签让出顶部计分板下方与底部槽位栏/提示行之间的独立带 */
    var _tagMinY = _panelBottom + 22, _tagMaxY = _ch - 146;
    var toScreen = function (wx, wy) { return [rc.SX(wx), rc.SY(wy)]; };

    /* 最后 warnSec 秒：下一个热点的虚线预览区域 */
    if (st.hotT <= warnSec && n > 1) {
      var nx = pts[(st.hotIdx + 1) % n];
      if (nx.poly && nx.poly.length) {
        var nbb = polyBBox(nx.poly);
        var ntx = Math.max(96, Math.min(_cw - 96, rc.SX((nbb.x0 + nbb.x1) / 2)));
        var nty = Math.max(_tagMinY, Math.min(_tagMaxY, rc.SY(nbb.y0) + 16));
        c.save();
        traceZone(c, nx.poly, toScreen);
        c.setLineDash([7, 5]);
        c.lineWidth = 2;
        c.strokeStyle = 'rgba(143,166,192,' + (0.45 + 0.22 * Math.sin(T * 6)).toFixed(2) + ')';
        c.stroke();
        c.setLineDash([]);
        c.font = '600 12px system-ui';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineWidth = 3;
        c.strokeStyle = 'rgba(8,12,18,.88)';
        var ntag = '下一热点 · ' + (nx.name || nx.id) + ' · ' + Math.ceil(st.hotT) + 's';
        c.strokeText(ntag, ntx, nty);
        c.fillStyle = SKPal.n250;
        c.fillText(ntag, ntx, nty);
        c.restore();
      }
    }

    /* 当前热点：舱内一片带掩体的闭合区域（矩形/多边形，边界标记 + 顶点白点；纯在场，无占领进度弧） */
    if (hot.poly && hot.poly.length) {
      var ctrl = hot.controller || 'empty';
      var col = ctrlColor(ctrl);
      var hN = hot.humN | 0, aN = hot.aliN | 0;
      c.save();
      traceZone(c, hot.poly, toScreen);
      c.fillStyle = ctrlFill(ctrl);
      c.fill();
      c.lineWidth = 2.4;
      c.strokeStyle = ctrl === 'contested'
        ? 'rgba(237,187,99,' + (0.55 + 0.4 * Math.sin(T * 8)).toFixed(2) + ')'
        : col;
      c.stroke();
      /* CoD 式边界标记点：每条边的顶点画小圆点，强调这是"区域边界"而不是圆形光圈 */
      for (var vi = 0; vi < hot.poly.length; vi++) {
        var vp = toScreen(hot.poly[vi][0], hot.poly[vi][1]);
        c.beginPath();
        c.arc(vp[0], vp[1], Math.max(2.2, 0.11 * S), 0, Math.PI * 2);
        c.fillStyle = col;
        c.fill();
        c.lineWidth = 1.2;
        c.strokeStyle = 'rgba(8,12,18,.85)';
        c.stroke();
      }
      var hbb = polyBBox(hot.poly);
      var lx = Math.max(96, Math.min(_cw - 96, rc.SX((hbb.x0 + hbb.x1) / 2)));
      var ly = Math.max(_tagMinY, Math.min(_tagMaxY, rc.SY(hbb.y0) + 16));
      var stateTxt = ctrl === 'contested'
        ? ('争夺中 ' + hN + ':' + aN)
        : (ctrl === 'human' ? ('建制军控制 ' + hN + ':' + aN)
          : (ctrl === 'alien' ? ('反叛军控制 ' + hN + ':' + aN) : '无人控制'));
      var tag = '热点 · ' + (hot.name || hot.id) + ' · ' + stateTxt;
      c.font = '600 12px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(8,12,18,.88)';
      c.strokeText(tag, lx, ly);
      c.fillStyle = ctrl === 'contested' ? SKPal.sandBright : col;
      c.fillText(tag, lx, ly);
      c.restore();
    }

    drawLootRings(rc, rc.G, cfg);
    drawGrenades(rc, st, T);
  }

  /* ================= 共享投掷物槽位：手雷 / 燃烧瓶 / 烟雾弹 ================= */
  var NADE_MAX = 1;
  var NADE_REGEN_SEC = 15.0;
  var NADE_CHARGE_SEC = 0.95;
  var NADE_MIN_DIST = 1.4;
  var NADE_MAX_DIST = 9.0;
  var NADE_RADIUS = 2.5;
  var NADE_INNER_R = 1.0;
  var NADE_FUSE_SEC = 0.50;

  var _imgCache = Object.create(null);
  function _lazyImg(src) {
    if (!src || typeof Image === 'undefined') return null;
    if (_imgCache[src]) return _imgCache[src];
    var im = new Image();
    im.src = src;
    _imgCache[src] = im;
    return im;
  }
  function getNadeImg() { return _lazyImg('assets/grenade-sprite.webp'); }
  function getNadeFuseImg() { return _lazyImg('assets/grenade-fuse-sheet.webp'); }
  function getNadeBlastImg() { return _lazyImg('assets/grenade-blast-sheet.webp'); }
  function getMoloImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.molotov && global.SKSanity.THROWABLES.molotov.assets;
    return _lazyImg((a && a.sprite) || 'assets/molotov-sprite.webp');
  }
  function getMoloFireImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.molotov && global.SKSanity.THROWABLES.molotov.assets;
    return _lazyImg((a && a.effectSheet) || 'assets/molotov-fire-sheet.webp');
  }
  function getAllyMoloImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.molotov && global.SKSanity.THROWABLES.molotov.assets;
    return _lazyImg((a && a.allySprite) || 'assets/molotov-sprite-blue.webp');
  }
  function getAllyMoloFireImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.molotov && global.SKSanity.THROWABLES.molotov.assets;
    return _lazyImg((a && a.allyEffectSheet) || 'assets/molotov-fire-blue-sheet.webp');
  }
  /* 己方/建制军燃烧弹判定：玩家局与 G.me 同阵营为蓝焰；旁观模式建制军(!alien)为蓝焰、反叛军(alien)为橙黄焰 */
  function _isAllyFire(G, alien) {
    if (G && G.me && !G.spectMode) return (!!alien === !!G.me.alien);
    return !alien;
  }
  function getSmokeImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.smoke && global.SKSanity.THROWABLES.smoke.assets;
    return _lazyImg(a && a.sprite);
  }
  function getSmokeCloudImg() {
    var a = global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.smoke && global.SKSanity.THROWABLES.smoke.assets;
    return _lazyImg(a && a.effectSheet);
  }

  function _segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1x = bx - ax, d1y = by - ay;
    var d2x = dx - cx, d2y = dy - cy;
    var denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-8) return false;
    var t = ((cx - ax) * d2y - (cy - ay) * d2x) / denom;
    var u = ((cx - ax) * d1y - (cy - ay) * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  /* 仅检测舱室结构墙（M.walls）与关闭的门（doorBlockedSegment），不阻挡室内矮掩体（M.cover）。
     地图声明 throwablesCrossInternalWalls=true 时，投掷物轨迹（forThrow=true）只被外船壳墙 outerWalls 拦截，
     内部舱室隔墙视作高掩体隔断可被高抛越过；爆炸伤害/火池/烟雾等其它调用不传 forThrow，仍按真实全墙遮挡。 */
  function wallOrDoorBlocked(ctx, x1, y1, x2, y2, forThrow) {
    if (ctx && ctx.doorBlockedSegment && ctx.doorBlockedSegment(x1, y1, x2, y2)) return true;
    var M = ctx && ctx.M;
    var crossInternal = !!(forThrow && M && M.throwablesCrossInternalWalls === true);
    var walls = crossInternal && Array.isArray(M.outerWalls) && M.outerWalls.length
      ? M.outerWalls
      : ((M && M.walls) || []);
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i];
      if (w && w.poly && Array.isArray(w.poly) && w.poly.length >= 3) {
        if (global.SKGeo && typeof global.SKGeo.segHitsPoly === 'function' && global.SKGeo.segHitsPoly(x1, y1, x2, y2, w.poly)) return true;
        continue;
      }
      if (!Array.isArray(w) || w.length < 2 || !Array.isArray(w[0]) || !Array.isArray(w[1])) continue;
      if (_segCross(x1, y1, x2, y2, w[0][0], w[0][1], w[1][0], w[1][1])) return true;
    }
    return false;
  }

  function calcNadeTargetAt(ctx, a, ang, wantDist, ratio) {
    var r = (ratio != null) ? Math.max(0, Math.min(1, ratio)) : Math.max(0, Math.min(1, (wantDist - NADE_MIN_DIST) / (NADE_MAX_DIST - NADE_MIN_DIST)));
    var crossInner = !!(ctx && ctx.M && ctx.M.throwablesCrossInternalWalls === true);
    var canLob = crossInner || r >= 0.25; // 中高抛蓄力可越过房间内的矮掩体/内部隔墙，但不能穿外船壳墙/关着的门
    var tx = a.x, ty = a.y;
    var hitWall = false;
    var prevX = a.x, prevY = a.y;

    for (var s = 0.2; s <= wantDist + 0.001; s += 0.2) {
      var ds = Math.min(s, wantDist);
      var nx = a.x + Math.cos(ang) * ds;
      var ny = a.y + Math.sin(ang) * ds;
      // 外船壳墙/关闭的门必挡；内部隔墙仅在非跨墙模式算墙
      if (wallOrDoorBlocked(ctx, prevX, prevY, nx, ny, true)) {
        hitWall = true;
        break;
      }
      // 低抛（ratio < 0.25）额外会被室内矮掩体拦截；跨内墙地图统一按高抛落点回退处理
      if (!canLob && ctx.free && !ctx.free(nx, ny)) {
        break;
      }
      tx = nx; ty = ny;
      prevX = nx; prevY = ny;
    }

    // 若高抛终点刚好落在矮掩体内部，沿射线回退到最近合法落点
    if (canLob && ctx.free && !ctx.free(tx, ty)) {
      var curDist = Math.hypot(tx - a.x, ty - a.y);
      for (var bs = curDist; bs >= 0.2; bs -= 0.2) {
        var bx = a.x + Math.cos(ang) * bs;
        var by = a.y + Math.sin(ang) * bs;
        if (ctx.free(bx, by)) { tx = bx; ty = by; break; }
      }
    }

    var arcH = 0.85 + r * 1.45; // 随蓄力增加抛物线高度（0.85 ~ 2.30 米）
    return { x: tx, y: ty, ang: ang, dist: Math.hypot(tx - a.x, ty - a.y), ratio: r, arcH: arcH, lobbed: canLob, hitWall: hitWall };
  }

  function calcNadeTarget(ctx, a, chargeT) {
    var G = ctx.G || {};
    var tc = getThrowCfg(a && a._throwType ? a._throwType : 'grenade');
    var cSec = tc.chargeSec || NADE_CHARGE_SEC;
    var minD = tc.minDist != null ? tc.minDist : NADE_MIN_DIST;
    var maxD = tc.maxDist != null ? tc.maxDist : NADE_MAX_DIST;
    var ratio = Math.max(0, Math.min(1, (chargeT || 0) / cSec));
    var wantDist = minD + (maxD - minD) * ratio;
    var ax = (G.aimX != null ? G.aimX : (a.x + 1)) - a.x;
    var ay = (G.aimY != null ? G.aimY : a.y) - a.y;
    var ang = (Math.hypot(ax, ay) > 0.05) ? Math.atan2(ay, ax) : 0;
    return calcNadeTargetAt(ctx, a, ang, wantDist, ratio);
  }

  function throwGrenadeTo(ctx, st, a, tx, ty, ratioOpt) {
    var G = ctx.G;
    var tType = a._throwType || 'grenade';
    var left = (a._throwBag && a._throwBag[tType] != null) ? (a._throwBag[tType] | 0) : (a._ctrlNades | 0);
    if (left <= 0) return false;
    var tc = getThrowCfg(tType);
    var minD = tc.minDist != null ? tc.minDist : NADE_MIN_DIST;
    var maxD = tc.maxDist != null ? tc.maxDist : NADE_MAX_DIST;
    var d = Math.hypot(tx - a.x, ty - a.y);
    var ang = Math.atan2(ty - a.y, tx - a.x);
    var clampedDist = Math.max(minD, Math.min(maxD, d));
    var tgt = calcNadeTargetAt(ctx, a, ang, clampedDist, ratioOpt);
    if (a._throwBag) {
      a._throwBag[tType] = Math.max(0, (a._throwBag[tType] | 0) - 1);
      a._ctrlNades = a._throwBag[tType];
      a._nadeAmmo = Math.max(0, (a._throwBag.grenade | 0) + (a._throwBag.molotov | 0) + (a._throwBag.smoke | 0));
    } else {
      a._ctrlNades = Math.max(0, left - 1);
      a._nadeAmmo = Math.max(0, (a._nadeAmmo != null ? a._nadeAmmo : left) - 1);
    }
    a._nadeRegenT = 0;
    if (st && st.tel && st.tel.throw && st.tel.throw[tType]) {
      st.tel.throw[tType].thrown++;
      st.tel.throw[tType].byTeam[a.alien ? 'alien' : 'human']++;
    }
    st.grenades = st.grenades || [];
    var flyDur = 0.45 + Math.min(0.38, tgt.dist * 0.036 + tgt.ratio * 0.14);
    var fuseSec = tc.fuseSec != null ? tc.fuseSec : NADE_FUSE_SEC;
    st.grenades.push({
      tType: tType,
      owner: a.i,
      alien: !!a.alien,
      sx: a.x, sy: a.y,
      tx: tgt.x, ty: tgt.y,
      x: a.x, y: a.y,
      phase: 'fly',
      t: 0,
      dur: flyDur,
      arcH: tgt.arcH,
      lobbed: tgt.lobbed,
      fuseT: fuseSec,
      fuseMax: fuseSec,
      spin: Math.random() * Math.PI * 2
    });
    if (!G.spectMode && a === G.me && ctx.toast) {
      ctx.toast('投出' + (tc.name || '手雷') + '！（剩余 ' + a._ctrlNades + '/' + (tc.max || NADE_MAX) + '）');
    }
    return true;
  }

  var SLOT_THROW_MAP = { 3: 'grenade', 4: 'molotov', 5: 'smoke' };

  function onSlotKey(ctx, a, slotNum) {
    if (!a) return false;
    var throwId = SLOT_THROW_MAP[slotNum];
    if (throwId) {
      var isDead = (!a.alive || a.downed);
      if (isDead) {
        setPlayerThrowType(ctx, a, throwId);
        a._activeSlot = slotNum;
        return true;
      }
      var hasInBag = !!(a._throwBag && (a._throwBag[throwId] | 0) > 0);
      if ((a._throwType || 'grenade') === throwId || hasInBag) {
        a._throwType = throwId;
        a._ctrlNades = a._throwBag ? (a._throwBag[throwId] | 0) : (a._ctrlNades | 0);
        a._activeSlot = slotNum;
        a._nadeCharge = null; /* BUG-04：切投掷物槽即取消旧蓄力，松键不再误投旧投掷物 */
        return true;
      }
      /* 活着按了未持有的投掷物槽位：预约下次复活换装，或提示用积分兑换 */
      setPlayerThrowType(ctx, a, throwId);
      return true;
    }
    if ((slotNum === 1 || slotNum === 2) && global.SKWeaponEcon && typeof global.SKWeaponEcon.switchSlot === 'function') {
      global.SKWeaponEcon.switchSlot(ctx && ctx.G, a, slotNum);
    }
    a._activeSlot = slotNum;
    if ((slotNum === 1 || slotNum === 2) && a._nadeCharge) a._nadeCharge = null;
    return true;
  }

  function onPrimaryDown(ctx, a) {
    if (!a || !SLOT_THROW_MAP[a._activeSlot]) return false;
    return onAltDown(ctx, a);
  }

  function onPrimaryUp(ctx, a) {
    if (!a || !a._nadeCharge) return false;
    var ok = onAltUp(ctx, a);
    if (SLOT_THROW_MAP[a._activeSlot]) a._activeSlot = (a._weaponSlot === 2 ? 2 : 1);
    return ok;
  }

  function onAltDown(ctx, a) {
    if (!a || !a.alive || a.downed || a.detained) return false;
    if (ctx && ctx.G && ctx.G.modeState && (ctx.G.modeState.openT || 0) > 0) return false; /* 开局准备期不可投掷 */
    var tType = a._throwType || 'grenade';
    var tc = getThrowCfg(tType);
    var left = (a._throwBag && a._throwBag[tType] != null) ? (a._throwBag[tType] | 0) : (a._ctrlNades | 0);
    if (left <= 0) {
      if (ctx.G && !ctx.G.spectMode && a === ctx.G.me && ctx.toast) {
        ctx.toast((tc.name || '投掷物') + '已耗尽（按 X 花 100 积分补齐伤害与战术道具各 1 件）');
      }
      return false;
    }
    a._nadeCharge = { t: 0, tType: tType };
    return true;
  }

  function onAltUp(ctx, a) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || !a || !a._nadeCharge) return false;
    var ch = a._nadeCharge;
    a._nadeCharge = null;
    if (!a.alive || a.downed || a.detained) return false;
    var tgt = calcNadeTarget(ctx, a, ch.t);
    return throwGrenadeTo(ctx, st, a, tgt.x, tgt.y, tgt.ratio);
  }

  /* AI 穿火风险评估：估算穿火预计扣血 vs 当前血量与抢点紧迫度，决定是硬穿还是撤离 */
  function shouldBraveEnemyFire(ctx, st, hot, a, fp) {
    if (!a || !fp) return false;
    var hpMax = Math.max(1, a._extHpMax || 100);
    var curHp = a._extHp != null ? a._extHp : hpMax;
    var spd = (ctx && ctx.moveSpeed) ? Math.max(2.5, ctx.moveSpeed(a)) : 4.0;
    var crossSec = Math.min(fp.t || 0, ((fp.r || 2.35) * 1.35) / spd);
    var ticks = Math.max(1, Math.ceil(crossSec / (fp.tickSec || 0.25)));
    var estDmg = ticks * (fp.dmgPerTick || 8);
    /* 风险红线：穿火后血量不足 32 HP 或自身本就低于 60% 血 → 绝不硬穿 */
    if (curHp - estDmg < 32 || curHp < hpMax * 0.60) return false;
    /* 火快熄灭（≤1.2s）且血量安全 → 直接硬穿 */
    if ((fp.t || 0) <= 1.2) return true;
    /* 热点抢点紧迫：敌方控点得分中 / 争夺焦灼 / 自身正要进热点，且血量充裕（≥72 HP）才冒风险硬穿 */
    if (hot && curHp >= 72) {
      var myTeam = a.alien ? 'alien' : 'human';
      var urgent = !!(hot.contested || (hot.controller && hot.controller !== myTeam && hot.controller !== 'empty'));
      var nearHot = zoneDist(hot, a.x, a.y) <= 4.5;
      if (urgent && nearHot && !inHotspot(ctx, hot, a)) return true;
    }
    return false;
  }

  function _coverRayBlocked(cbr, x0, y0, x1, y1) {
    if (typeof cbr === 'function' && cbr(x0, y0, x1, y1)) return true;
    var cc = global.SKCorridorCover;
    if (cc && typeof cc.anySegHits === 'function' && cc.anySegHits(x0, y0, x1, y1, 0)) return true;
    return false;
  }

  function pointCoveredBySmoke(st, x, y, extraR) {
    var smokes = (st && st.smokeClouds) || [];
    var cbr = (global.SKV3 && global.SKV3._t && global.SKV3._t.coverBlocksRay) || global.SKCoverBlocksRay || null;
    for (var i = 0; i < smokes.length; i++) {
      var sc = smokes[i];
      if (!sc || sc.t <= 0) continue;
      if (Math.hypot(x - sc.x, y - sc.y) <= (sc.r || 2.6) + (extraR || 0)) {
        if (_coverRayBlocked(cbr, sc.x, sc.y, x, y)) continue;
        return true;
      }
    }
    return false;
  }

  /* AI 共享投掷物战术决策（含反制链：烟灭火 · 雷炸烟 · 不往烟里白扔火） */
  function aiTryThrowGrenade(ctx, st, a, hot, dt) {
    if (!a || !st || (a._ctrlNades | 0) <= 0) return false;
    if ((a._aiNadeCD || 0) > 0) { a._aiNadeCD = Math.max(0, a._aiNadeCD - dt); return false; }
    var G = ctx.G;
    var B = global.SKBotBase;
    var tacUltT = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
    var tacHighT = !!(B && B.isTacticalHigh && B.isTacticalHigh(G, a));
    var agents = G.agents || [];
    var tType = a._throwType || 'grenade';
    var tc = getThrowCfg(tType);
    var maxD = tc.maxDist != null ? tc.maxDist : NADE_MAX_DIST;
    var rad = tc.radius != null ? tc.radius : NADE_RADIUS;
    var bestScore = 0, bestX = 0, bestY = 0;

    if (tType === 'smoke') {
      /* 反制优先：发现热点内或附近有敌方燃烧弹火圈（剩余 ≥1.2s）→ 主动扔烟灭火 */
      var fires = st.firePools || [];
      for (var fi = 0; fi < fires.length; fi++) {
        var fp = fires[fi];
        if (!fp || !!fp.alien === !!a.alien || (fp.t || 0) < 1.2) continue;
        var fd = Math.hypot(fp.x - a.x, fp.y - a.y);
        if (fd < 1.6 || fd > maxD) continue;
        var fireNearHot = !hot || zoneDist(hot, fp.x, fp.y) <= 4.5;
        if (!fireNearHot && fd > 5.0) continue;
        var scFire = fireNearHot ? 28 : 20;
        if (scFire > bestScore) { bestScore = scFire; bestX = fp.x; bestY = fp.y; }
      }
      /* 常规烟雾：推进/转点遭遇敌方火力，或热点争夺中在敌我之间扔烟遮蔽视线；
         终极/高档在己方稳控热点且血量充裕时不乱封烟遮挡自家枪线 */
      var myTeamS = a.alien ? 'alien' : 'human';
      var ownedSmokeHold = !!(hot && hot.controller === myTeamS && !hot.contested);
      var hpMaxS = Math.max(1, a._extHpMax || 100);
      var hpFracS = (a._extHp != null ? a._extHp : hpMaxS) / hpMaxS;
      var skipOffenseSmoke = !!(tacHighT && ownedSmokeHold && hpFracS > 0.55);
      if (!skipOffenseSmoke) {
        for (var si = 0; si < agents.length; si++) {
          var se = agents[si];
          if (!se || se._ctrlBench || !se.alive || se.downed || se.alien === a.alien) continue;
          var sd = Math.hypot(se.x - a.x, se.y - a.y);
          if (sd < 3.0 || sd > maxD + 1.5) continue;
          if (ctx.losNow && !ctx.losNow(a.x, a.y, se.x, se.y)) continue;
          if (smokeBlocked(ctx, a.x, a.y, se.x, se.y)) continue;
          var inHotS = hot && hot.poly && pointInPoly(se.x, se.y, hot.poly);
          var scS = (inHotS ? 18 : 12) + (hot && hot.contested ? 8 : 0);
          if (scS > bestScore) {
            bestScore = scS;
            bestX = a.x + (se.x - a.x) * 0.55;
            bestY = a.y + (se.y - a.y) * 0.55;
          }
        }
      }
      if (bestScore >= 16) {
        var okS = throwGrenadeTo(ctx, st, a, bestX, bestY);
        a._aiNadeCD = 0;
        return okS;
      }
      a._aiNadeCD = tacUltT ? 0.7 : 1.4;
      return false;
    }

    /* 手雷反制：若热点内/入口存在活跃敌方烟雾云（剩余 ≥1.8s），纳入炸烟候选 */
    if (tType === 'grenade') {
      var smokes = st.smokeClouds || [];
      for (var smi = 0; smi < smokes.length; smi++) {
        var smc = smokes[smi];
        if (!smc || !smc.active || !!smc.alien === !!a.alien || (smc.t || 0) < 1.8) continue;
        var smd = Math.hypot(smc.x - a.x, smc.y - a.y);
        if (smd < 2.2 || smd > maxD) continue;
        if (hot && zoneDist(hot, smc.x, smc.y) <= 4.0) {
          var scSm = 18;
          if (scSm > bestScore) { bestScore = scSm; bestX = smc.x; bestY = smc.y; }
        }
      }
    }

    for (var i = 0; i < agents.length; i++) {
      var e = agents[i];
      if (!e || e._ctrlBench || !e.alive || e.downed || e.alien === a.alien) continue;
      var d = Math.hypot(e.x - a.x, e.y - a.y);
      if (d < 2.2 || d > maxD) continue;
      /* 燃烧弹不往已有烟雾覆盖处白扔（落地会被直接熄灭） */
      if (tType === 'molotov' && pointCoveredBySmoke(st, e.x, e.y, rad * 0.45)) continue;
      var inHot = hot && hot.poly && pointInPoly(e.x, e.y, hot.poly);
      /* 热点内同样必须真实可见：不允许隔着内壁/门/烟雾直接锁精确坐标砸雷（与玩家视野同源） */
      if (ctx.losNow && !ctx.losNow(a.x, a.y, e.x, e.y)) continue;
      if (smokeBlocked(ctx, a.x, a.y, e.x, e.y)) continue;
      var cluster = 0;
      for (var j = 0; j < agents.length; j++) {
        var e2 = agents[j];
        if (!e2 || e2._ctrlBench || !e2.alive || e2.downed || e2.alien === a.alien) continue;
        if (Math.hypot(e2.x - e.x, e2.y - e.y) <= rad) cluster++;
      }
      var hpMax = Math.max(1, e._extHpMax || 100);
      var hpFrac = (e._extHp != null ? e._extHp : hpMax) / hpMax;
      var score = 0;
      if (tType === 'molotov') {
        if (inHot) score = 16 + cluster * 7;
        else if (cluster >= 2) score = 18 + cluster * 6;
      } else {
        if (cluster >= 2) score = 20 + cluster * 8 + (inHot ? 10 : 0);
        else if (inHot && hpFrac <= (tacUltT ? 0.90 : 0.68)) score = 15;
        else if (tacUltT && hpFrac <= 0.55 && d >= 3.2) score = 14;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = e.x;
        bestY = e.y;
      }
    }

    if (bestScore >= 14) {
      var ok = throwGrenadeTo(ctx, st, a, bestX, bestY);
      a._aiNadeCD = 0;
      return ok;
    }
    a._aiNadeCD = tacUltT ? 0.45 : 1.1; // 节流，不必每帧扫
    return false;
  }

  function applyThrowableDamage(ctx, owner, tg, dmg, cause, label, gx, gy, opts) {
    var G = ctx.G;
    var knockMul = (opts && opts.knockMul != null) ? opts.knockMul : 1;
    var coverBlocked = !!(opts && opts.coverBlocked);
    var hpMax = Math.max(1, Math.round(tg._extHpMax || getCfg(ctx).hpMax || 100));
    /* V4.8 护甲板：先扣不可回复的额外护盾，溢出伤害才结算本体血量 */
    if (global.SKWeaponEcon && typeof SKWeaponEcon.absorbArmor === 'function' && (tg._armorHp | 0) > 0) {
      var _armHit = SKWeaponEcon.absorbArmor(tg, dmg);
      if (_armHit && _armHit.absorbed > 0) {
        dmg = _armHit.remain;
        var _armAng = Math.atan2(tg.y - gy, tg.x - gx);
        if (ctx.triggerHitFeedback) ctx.triggerHitFeedback(tg, _armAng, { shield: true, text: '护甲 -' + _armHit.absorbed, knockDist: 0, knockDur: 0, muteSnd: true });
        if (!G.spectMode && tg === G.me && ctx.toast) ctx.toast('护甲板吸收 -' + _armHit.absorbed + '（剩余护甲 ' + (tg._armorHp | 0) + '）');
        if (dmg <= 0) return;
      }
    }
    var dRes = (global.SKSanity && global.SKSanity.hpDamage)
      ? global.SKSanity.hpDamage(tg._extHp == null ? hpMax : tg._extHp, dmg, hpMax)
      : { hp: Math.max(0, Math.round((tg._extHp == null ? hpMax : tg._extHp) - dmg)), dealt: Math.round(dmg), dead: false };
    if (dRes.dealt <= 0 || !dRes.dealt) return;
    tg._extHp = dRes.hp;
    {
      var _telT = G.modeState && G.modeState.tel;
      var _ttT = _telT && _telT.throw && _telT.throw[cause];
      if (_ttT) {
        var _tkT = (owner && owner.alien) ? 'alien' : 'human';
        _ttT.hits++; _ttT.dmg += dRes.dealt;
        _ttT.hitsByTeam[_tkT]++; _ttT.dmgByTeam[_tkT] += dRes.dealt;
        if (dRes.dead) { _ttT.kills++; _ttT.killsByTeam[_tkT]++; }
      }
    }
    tg._regenDelay = (getCfg(ctx).regenDelaySec != null) ? getCfg(ctx).regenDelaySec : 5;
    tg._regenAcc = 0;
    var hitAng = Math.atan2(tg.y - gy, tg.x - gx);
    if (G.fx) G.fx.push({ type: 'blood', x: tg.x, y: tg.y, t: 0.5, dur: 0.5, ang: hitAng });
    var dPts = ctx.scoreDmgFor ? ctx.scoreDmgFor(owner, tg, dRes.dealt) : 0;
    if (owner && ctx.addStat) ctx.addStat(owner, dPts, 'dmg', dRes.dealt);
    if (owner && ctx.recordAssistDmg) ctx.recordAssistDmg(owner, tg);

    if (dRes.dead) {
      tg.downed = true;
      tg.downAt = G.t;
      tg.path = null;
      tg.doing = 0;
      tg.downX = tg.x;
      tg.downY = tg.y;
      tg.killedBy = owner ? owner.i : -1;
      tg.woundCause = cause || 'grenade';
      tg.downRoom = ctx.roomIdAt ? ctx.roomIdAt(tg.x, tg.y) : '';
      tg._ammoLooted = false;
      if (ctx.triggerHitFeedback) ctx.triggerHitFeedback(tg, hitAng, { lethal: true, dmg: dRes.dealt, knockDist: 0.55 * knockMul, knockDur: 0.22 });
      var kPts = ctx.scoreKillFor ? ctx.scoreKillFor(owner, tg) : ((global.SKSanity && global.SKSanity.SCORE && global.SKSanity.SCORE.killHuman) || 10);
      if (owner && ctx.addStat) ctx.addStat(owner, kPts, 'k', 1);
      if (ctx.addStat) ctx.addStat(tg, 0, 'd', 1);
      if (ctx.grantAssists) ctx.grantAssists(tg, owner);
      var _kGain = Math.max(0, Math.round((Number(dPts) || 0) + (Number(kPts) || 0)));
      var _wName = label || (cause === 'molotov' ? '燃烧瓶' : '手雷');
      if (ctx.pushKillFeed) ctx.pushKillFeed(owner, tg, cause || 'grenade', _kGain);
      if (!G.spectMode && owner === G.me && ctx.pushCombatFeedback) {
        ctx.pushCombatFeedback('kill', _wName + '击倒 ' + tg.name + (_kGain > 0 ? (' · +' + _kGain + ' 分') : ''));
      }
      onKill(ctx, owner, tg, cause || 'grenade');
    } else {
      if (ctx.triggerHitFeedback) {
        if (cause === 'molotov') {
          var moloAllyHit = _isAllyFire(G, owner && owner.alien);
          ctx.triggerHitFeedback(tg, hitAng, { dmg: dRes.dealt, knockDist: 0, knockDur: 0, muteSnd: true, color: moloAllyHit ? SKPal.n300 : SKPal.sandDim });
        } else {
          ctx.triggerHitFeedback(tg, hitAng, { dmg: dRes.dealt, knockDist: 0.48 * knockMul, knockDur: 0.20 });
        }
      }
      if (!G.spectMode && owner === G.me && ctx.pushCombatFeedback && (cause === 'grenade' || (cause === 'molotov' && dPts > 0))) {
        ctx.pushCombatFeedback('hit', (label || '手雷') + (cause === 'molotov' ? '灼烧 ' : (coverBlocked ? '冲击波 ' : '命中 ')) + tg.name + (cause === 'grenade' ? (' -' + dRes.dealt) : '') + (dPts > 0 ? ('（+' + dPts + ' 分）') : ''), cause === 'molotov' ? SKPal.n300 : (dRes.dealt >= 50 ? SKPal.sandDim : SKPal.sandBright));
      } else if (!G.spectMode && tg === G.me && ctx.toast && cause === 'grenade') {
        ctx.toast((coverBlocked ? '掩体抵挡 70% 爆炸伤害 -' : '被手雷炸中 -') + dRes.dealt + '！剩余生命 ' + tg._extHp + '/' + hpMax);
      }
    }
  }

  function detonateGrenade(ctx, st, g) {
    var G = ctx.G;
    var owner = (G.agents && g.owner >= 0) ? G.agents[g.owner] : null;
    var tType = g.tType || 'grenade';
    var tc = getThrowCfg(tType);

    if (tType === 'molotov') {
      /* 克制关系：若落点已处于活跃烟雾云内（且未被墙/实心掩体隔开），火焰落地即被熄灭 */
      var activeSmokes = st.smokeClouds || [];
      for (var smi = 0; smi < activeSmokes.length; smi++) {
        var smc = activeSmokes[smi];
        if (!smc || smc.t <= 0) continue;
        if (Math.hypot(g.tx - smc.x, g.ty - smc.y) <= (smc.r || 2.6) + (tc.radius || 2.35) * 0.45) {
          if (wallOrDoorBlocked(ctx, g.tx, g.ty, smc.x, smc.y)) continue;
          if (_coverRayBlocked(ctx && ctx.coverBlocksRay, g.tx, g.ty, smc.x, smc.y)) continue;
          if (st.tel && st.tel.throw && st.tel.throw.molotov) st.tel.throw.molotov.smokeBlockedOnLand++;
          return;
        }
      }
      st.firePools = st.firePools || [];
      if (st.tel && st.tel.throw && st.tel.throw.molotov) { st.tel.throw.molotov.detonated++; st.tel.throw.molotov.fires++; }
      st.firePools.push({
        x: g.tx, y: g.ty,
        r: tc.radius || 2.35,
        t: tc.durSec || 5.5,
        dur: tc.durSec || 5.5,
        tickSec: tc.tickSec || 0.25,
        dmgPerTick: tc.dmgPerTick || 8,
        tickAcc: 0,
        owner: g.owner,
        alien: !!g.alien
      });
      if (G.fx) G.fx.push({ type: 'impact', x: g.tx, y: g.ty, t: 0.45, dur: 0.45 });
      if (!G.simMode && ctx.SND && ctx.SND.nadeBounce) {
        var mv = ctx.SND.volAt ? ctx.SND.volAt(g.tx, g.ty, 0.9, 18) : 0.7;
        if (mv > 0) ctx.SND.nadeBounce(mv);
      }
      return;
    }

    if (tType === 'smoke') {
      st.smokeClouds = st.smokeClouds || [];
      G.smokeClouds = st.smokeClouds;
      var sRadNew = tc.radius || 2.6;
      if (st.tel && st.tel.throw && st.tel.throw.smoke) st.tel.throw.smoke.detonated++;
      st.smokeClouds.push({
        x: g.tx, y: g.ty,
        r: sRadNew,
        t: tc.durSec || 8.0,
        dur: tc.durSec || 8.0,
        fadeIn: tc.fadeInSec || 0.6,
        fadeOut: tc.fadeOutSec || 1.8,
        active: true,
        alien: !!g.alien
      });
      /* 克制关系：烟雾弹展开瞬间熄灭覆盖范围内的所有燃烧弹火圈 */
      var _sExt = extinguishFiresBySmoke(ctx, st, g.tx, g.ty, sRadNew);
      if (st.tel && st.tel.throw && st.tel.throw.smoke) st.tel.throw.smoke.firesExtinguished += _sExt;
      if (!G.simMode && ctx.SND && ctx.SND.nadeBounce) {
        var sv = ctx.SND.volAt ? ctx.SND.volAt(g.tx, g.ty, 0.8, 16) : 0.6;
        if (sv > 0) ctx.SND.nadeBounce(sv);
      }
      return;
    }

    var rad = tc.radius != null ? tc.radius : NADE_RADIUS;
    var innerR = tc.innerR != null ? tc.innerR : NADE_INNER_R;
    var innerDmg = tc.innerDmg != null ? tc.innerDmg : 68;
    var outerDmg = tc.outerDmg != null ? tc.outerDmg : 34;

    st.nadeBlasts = st.nadeBlasts || [];
    st.nadeBlasts.push({ x: g.tx, y: g.ty, r: rad, innerR: innerR, alien: !!g.alien, t: 0.85, dur: 0.85 });
    /* 克制关系：手雷爆炸炸碎/驱散覆盖范围内的烟雾云 */
    var _smokeDisp = disperseSmokesByGrenade(ctx, st, g.tx, g.ty, rad);
    if (st.tel && st.tel.throw && st.tel.throw.grenade) { st.tel.throw.grenade.detonated++; st.tel.throw.grenade.smokesDispersed += _smokeDisp; }
    if (G.fx) G.fx.push({ type: 'impact', x: g.tx, y: g.ty, t: 0.65, dur: 0.65 });
    if (!G.simMode && ctx.SND && ctx.SND.explosion) {
      var ev = ctx.SND.volAt ? ctx.SND.volAt(g.tx, g.ty, 1.0, 22) : 0.85;
      if (ev > 0) ctx.SND.explosion(ev);
    }
    if (!G.simMode && G.me) {
      var distMe = Math.hypot(G.me.x - g.tx, G.me.y - g.ty);
      if (distMe < 12) G.shakeT = Math.max(G.shakeT || 0, 0.28);
    }

    var agents = G.agents || [];
    for (var i = 0; i < agents.length; i++) {
      var tg = agents[i];
      if (!tg || tg._ctrlBench || !tg.alive || tg.downed) continue;
      if (!!tg.alien === !!g.alien) continue; // 不误伤友方
      var d = Math.hypot(tg.x - g.tx, tg.y - g.ty);
      if (d > rad) continue;
      if (wallOrDoorBlocked(ctx, g.tx, g.ty, tg.x, tg.y)) continue;
      if ((tg._extInvulnT || 0) > 0) {
        if (G.fx) G.fx.push({ type: 'shield', x: tg.x, y: tg.y, t: 0.45, dur: 0.45 });
        continue;
      }
      var coverBlocked = _coverRayBlocked(ctx && ctx.coverBlocksRay, g.tx, g.ty, tg.x, tg.y);
      var dmg;
      if (d <= innerR) {
        dmg = innerDmg;
      } else {
        var fallFrac = Math.max(0, Math.min(1, (d - innerR) / Math.max(0.1, rad - innerR)));
        dmg = Math.round(innerDmg - (innerDmg - outerDmg) * fallFrac);
      }
      if (coverBlocked) {
        /* 掩体阻挡爆炸：减伤 70%（仅受 30% 冲击波伤害），击退同步减少 70% */
        dmg = Math.max(1, Math.round(dmg * 0.3));
      }
      applyThrowableDamage(ctx, owner, tg, dmg, 'grenade', '手雷', g.tx, g.ty, {
        coverBlocked: coverBlocked,
        knockMul: coverBlocked ? 0.3 : 1
      });
    }
  }

  function disperseSmokesByGrenade(ctx, st, gx, gy, gRad) {
    var smokes = st && st.smokeClouds;
    if (!smokes || !smokes.length) return 0;
    var G = ctx && ctx.G;
    var removed = 0;
    for (var i = smokes.length - 1; i >= 0; i--) {
      var sc = smokes[i];
      if (!sc) continue;
      if (Math.hypot(sc.x - gx, sc.y - gy) <= (sc.r || 2.6) + (gRad || 2.5) * 0.65) {
        smokes.splice(i, 1);
        removed++;
      }
    }
    if (G) G.smokeClouds = smokes;
    return removed;
  }

  function extinguishFiresBySmoke(ctx, st, sx, sy, sRad) {
    var fires = st && st.firePools;
    if (!fires || !fires.length) return 0;
    var G = ctx && ctx.G;
    var removed = 0;
    for (var i = fires.length - 1; i >= 0; i--) {
      var fp = fires[i];
      if (!fp) continue;
      if (Math.hypot(fp.x - sx, fp.y - sy) <= (sRad || 2.6) + (fp.r || 2.35) * 0.55) {
        if (wallOrDoorBlocked(ctx, sx, sy, fp.x, fp.y)) continue;
        if (_coverRayBlocked(ctx && ctx.coverBlocksRay, sx, sy, fp.x, fp.y)) continue;
        fires.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  function tickGrenades(ctx, st, dt) {
    var G = ctx.G;
    if (G && G.me && G.me._nadeCharge) {
      var chCfg = getThrowCfg(G.me._nadeCharge.tType || G.me._throwType || 'grenade');
      if (!G.me.alive || G.me.downed || G.me.detained) G.me._nadeCharge = null;
      else G.me._nadeCharge.t = Math.min(chCfg.chargeSec || NADE_CHARGE_SEC, G.me._nadeCharge.t + dt);
    }
    var list = st.grenades || [];
    for (var i = list.length - 1; i >= 0; i--) {
      var g = list[i];
      if (g.phase === 'fuse') {
        g.fuseT -= dt;
        g.x = g.tx;
        g.y = g.ty;
        if (g.fuseT <= 0) {
          detonateGrenade(ctx, st, g);
          list.splice(i, 1);
        }
        continue;
      }
      g.t += dt;
      var u = Math.min(1, g.t / Math.max(0.05, g.dur));
      g.x = g.sx + (g.tx - g.sx) * u;
      g.y = g.sy + (g.ty - g.sy) * u;
      if (u >= 1) {
        g.phase = 'fuse';
        g.fuseT = (g.fuseMax != null) ? g.fuseMax : NADE_FUSE_SEC;
        g.x = g.tx; g.y = g.ty;
        if (g.tType === 'molotov') {
          detonateGrenade(ctx, st, g);
          list.splice(i, 1);
          continue;
        }
        if (!g.bounced) {
          g.bounced = true;
          if (!G.simMode && ctx.SND && ctx.SND.nadeBounce) {
            var bv = ctx.SND.volAt ? ctx.SND.volAt(g.x, g.y, 0.9, 16) : 0.6;
            if (bv > 0) ctx.SND.nadeBounce(bv);
          }
        }
      }
    }
    var blasts = st.nadeBlasts || [];
    for (var j = blasts.length - 1; j >= 0; j--) {
      blasts[j].t -= dt;
      if (blasts[j].t <= 0) blasts.splice(j, 1);
    }
    /* 燃烧瓶火圈：固定 tick 整数 DoT 结算（无浮点尾数） */
    var fires = st.firePools || [];
    var agents = (G && G.agents) || [];
    for (var f = fires.length - 1; f >= 0; f--) {
      var fp = fires[f];
      fp.t -= dt;
      if (fp.t <= 0) { fires.splice(f, 1); continue; }
      var fTick = fp.tickSec || 0.25;
      if (st.tel && st.tel.throw && st.tel.throw.molotov) st.tel.throw.molotov.fireSec += dt;
      fp.tickAcc = (fp.tickAcc || 0) + dt;
      while (fp.tickAcc >= fTick - 1e-6) {
        fp.tickAcc = Math.max(0, fp.tickAcc - fTick);
        if (st.tel && st.tel.throw && st.tel.throw.molotov) st.tel.throw.molotov.ticks++;
        var fOwner = (G.agents && fp.owner >= 0) ? G.agents[fp.owner] : null;
        for (var ai = 0; ai < agents.length; ai++) {
          var tg = agents[ai];
          if (!tg || tg._ctrlBench || !tg.alive || tg.downed) continue;
          if (!!tg.alien === !!fp.alien) continue;
          if ((tg._extInvulnT || 0) > 0) continue;
          if (Math.hypot(tg.x - fp.x, tg.y - fp.y) > (fp.r || 2.35)) continue;
          if (wallOrDoorBlocked(ctx, fp.x, fp.y, tg.x, tg.y)) continue;
          if (_coverRayBlocked(ctx && ctx.coverBlocksRay, fp.x, fp.y, tg.x, tg.y)) continue;
          applyThrowableDamage(ctx, fOwner, tg, fp.dmgPerTick || 8, 'molotov', '燃烧瓶', fp.x, fp.y);
        }
      }
    }
    /* 烟雾弹烟雾云：更新生命周期、视野遮蔽状态，并持续熄灭重叠的燃烧弹火圈 */
    var smokes = st.smokeClouds || [];
    for (var sm = smokes.length - 1; sm >= 0; sm--) {
      var sc = smokes[sm];
      sc.t -= dt;
      if (sc.t <= 0) { smokes.splice(sm, 1); continue; }
      var elapsed = (sc.dur || 8.0) - sc.t;
      var fIn = sc.fadeIn || 0.6;
      var fOut = sc.fadeOut || 1.8;
      if (st.tel && st.tel.throw && st.tel.throw.smoke) st.tel.throw.smoke.smokeSec += dt;
      /* 展开 0.25s 后开始遮蔽；最后 0.65s 烟雾稀薄消散时提前恢复视线 */
      sc.active = (elapsed >= fIn * 0.4) && (sc.t >= Math.min(0.65, fOut * 0.36));
      if (sc.active && st.firePools && st.firePools.length) {
        var _fExt = extinguishFiresBySmoke(ctx, st, sc.x, sc.y, sc.r || 2.6);
        if (st.tel && st.tel.throw && st.tel.throw.smoke) st.tel.throw.smoke.firesExtinguished += _fExt;
      }
    }
    G.smokeClouds = smokes;
  }

  function clipZoneByCoverFallback(rc, wx, wy, wr) {
    var c = rc.ctx;
    if (rc.clipZoneByCover) {
      rc.clipZoneByCover(c, wx, wy, wr);
      return;
    }
    var G = rc.G;
    var cbr = (G && G.coverBlocksRay) || global.SKCoverBlocksRay || null;
    var M = rc.M || global.SKMapData;
    var walls = (M && M.walls) || [];
    var blocked = function (tx, ty) {
      if (_coverRayBlocked(cbr, wx, wy, tx, ty)) return true;
      for (var wi = 0; wi < walls.length; wi++) {
        var w = walls[wi];
        if (Array.isArray(w) && w.length >= 2 && Array.isArray(w[0]) && _segCross(wx, wy, tx, ty, w[0][0], w[0][1], w[1][0], w[1][1])) return true;
      }
      return false;
    };
    var rays = 48;
    c.beginPath();
    for (var i = 0; i < rays; i++) {
      var ang = (i / rays) * Math.PI * 2;
      var ca = Math.cos(ang), sa = Math.sin(ang);
      var ex = wx + ca * wr, ey = wy + sa * wr;
      var dist = wr;
      if (blocked(ex, ey)) {
        var lo = 0, hi = wr;
        for (var it = 0; it < 6; it++) {
          var mid = (lo + hi) * 0.5;
          if (blocked(wx + ca * mid, wy + sa * mid)) hi = mid;
          else lo = mid;
        }
        dist = lo;
      }
      var px = rc.SX(wx + ca * dist), py = rc.SY(wy + sa * dist);
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.clip();
  }

  function drawGrenades(rc, st, T) {
    var G = rc.G;
    var c = rc.ctx;
    var S = rc.VIEW.s;

    /* 1) 燃烧弹地面火圈（按敌我/蓝反叛军区分：己方/建制军冰蓝冷焰 vs 敌方/反叛军橙黄烈焰，file:// 下直接加载原生蓝焰图集） */
    var fires = st.firePools || [];
    var fireImg = getMoloFireImg();
    var allyFireImg = getAllyMoloFireImg();
    for (var f = 0; f < fires.length; f++) {
      var fp = fires[f];
      var fx = rc.SX(fp.x), fy = rc.SY(fp.y);
      var fr = (fp.r || 2.35) * S;
      var fade = Math.max(0.15, Math.min(1, fp.t / Math.min(0.8, fp.dur || 5.5)));
      var isAllyFire = _isAllyFire(G, fp.alien);
      var activeFireImg = isAllyFire ? allyFireImg : fireImg;
      var fEl = (fp.dur || 5.5) - fp.t;
      var fInA = Math.min(1, fEl / 0.25);
      var fOutA = Math.min(1, fp.t / 0.8);
      var fAlpha = Math.max(0, Math.min(1, Math.min(fInA, fOutA)));
      c.save();
      clipZoneByCoverFallback(rc, fp.x, fp.y, (fp.r || 2.35) * 1.04);
      /* 底层地面光晕：强化阵营火海辨识度（己方钴蓝/冰蓝 vs 敌方橙黄） */
      var glowGrd = c.createRadialGradient(fx, fy, fr * 0.08, fx, fy, fr);
      if (isAllyFire) {
        glowGrd.addColorStop(0, 'rgba(186,230,253,' + (0.28 * fAlpha).toFixed(2) + ')');
        glowGrd.addColorStop(0.55, 'rgba(56,189,248,' + (0.24 * fAlpha).toFixed(2) + ')');
        glowGrd.addColorStop(1, 'rgba(14,165,233,0)');
      } else {
        glowGrd.addColorStop(0, 'rgba(250,204,21,' + (0.26 * fAlpha).toFixed(2) + ')');
        glowGrd.addColorStop(0.55, 'rgba(251,146,60,' + (0.22 * fAlpha).toFixed(2) + ')');
        glowGrd.addColorStop(1, 'rgba(239,68,68,0)');
      }
      c.fillStyle = glowGrd;
      c.beginPath(); c.arc(fx, fy, fr, 0, Math.PI * 2); c.fill();
      if (activeFireImg && activeFireImg.complete && activeFireImg.naturalWidth > 0) {
        var fCols = 4, fRows = 4, fTot = fCols * fRows;
        /* 往返平滑播放 + 相邻帧交叉淡入淡出 + 严格圆形裁剪，画幅按 1/0.88 对齐真实伤害半径 */
        var span = fTot - 1;
        var phase = ((T || 0) * 9.0 + f * 3.7) % (span * 2);
        var fPos = phase <= span ? phase : (span * 2 - phase);
        var fA = Math.floor(fPos);
        var fB = Math.min(span, fA + 1);
        var fMix = fPos - fA;
        var imgW = activeFireImg.naturalWidth;
        var imgH = activeFireImg.naturalHeight;
        var fcw = imgW / fCols, fch = imgH / fRows;
        var fDraw = fr * 2.28;
        c.save();
        /* 滤色叠加，绝不把踩在火上的人物遮暗 */
        c.globalCompositeOperation = 'screen';
        c.globalAlpha = 0.92 * fAlpha * (1 - fMix);
        c.drawImage(activeFireImg, (fA % fCols) * fcw, Math.floor(fA / fCols) * fch, fcw, fch, fx - fDraw / 2, fy - fDraw / 2, fDraw, fDraw);
        if (fMix > 0.02) {
          c.globalAlpha = 0.92 * fAlpha * fMix;
          c.drawImage(activeFireImg, (fB % fCols) * fcw, Math.floor(fB / fCols) * fch, fcw, fch, fx - fDraw / 2, fy - fDraw / 2, fDraw, fDraw);
        }
        c.restore();
        c.globalAlpha = 1;
      } else {
        var grd = c.createRadialGradient(fx, fy, fr * 0.12, fx, fy, fr);
        if (isAllyFire) {
          grd.addColorStop(0, 'rgba(186,230,253,' + (0.60 * fade).toFixed(2) + ')');
          grd.addColorStop(0.55, 'rgba(56,189,248,' + (0.46 * fade).toFixed(2) + ')');
          grd.addColorStop(1, 'rgba(14,165,233,' + (0.14 * fade).toFixed(2) + ')');
        } else {
          grd.addColorStop(0, 'rgba(250,204,21,' + (0.58 * fade).toFixed(2) + ')');
          grd.addColorStop(0.55, 'rgba(251,146,60,' + (0.44 * fade).toFixed(2) + ')');
          grd.addColorStop(1, 'rgba(239,68,68,' + (0.12 * fade).toFixed(2) + ')');
        }
        c.fillStyle = grd;
        c.beginPath(); c.arc(fx, fy, fr, 0, Math.PI * 2); c.fill();
      }
      /* 上升火星粒子（己方冰蓝/钴蓝 vs 敌方金黄/橙色） */
      var sparkCount = 7;
      for (var spk = 0; spk < sparkCount; spk++) {
        var spLife = (((T || 0) * (0.95 + (spk % 3) * 0.25) + spk * 0.37 + f * 0.53) % 1);
        var spAng = spk * 2.39996 + f * 1.7 + Math.sin((T || 0) * 2.4 + spk) * 0.25;
        var spDist = fr * (0.18 + 0.62 * ((spk * 0.31 + 0.17) % 1));
        var spX = fx + Math.cos(spAng) * spDist + Math.sin(spLife * Math.PI * 2 + spk) * 3.0;
        var spY = fy + Math.sin(spAng) * spDist * 0.85 - spLife * (fr * 0.42);
        var spA = Math.sin(spLife * Math.PI) * 0.85 * fAlpha;
        if (spA <= 0.04) continue;
        c.globalAlpha = spA;
        c.fillStyle = isAllyFire
          ? (spk % 3 === 0 ? SKPal.n150 : (spk % 3 === 1 ? SKPal.n300 : SKPal.n350))
          : (spk % 2 === 0 ? SKPal.sandBright : SKPal.sandDim);
        c.beginPath();
        c.arc(spX, spY, 1.4 + (1 - spLife) * 1.6, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }

    /* 2) 烟雾弹烟雾云（视野遮蔽，贴图就绪时播放序列帧，否则多层浓烟粒子渲染） */
    var smokes = st.smokeClouds || [];
    var smImg = getSmokeCloudImg();
    for (var sm = 0; sm < smokes.length; sm++) {
      var sc = smokes[sm];
      var sx = rc.SX(sc.x), sy = rc.SY(sc.y);
      var sr2 = (sc.r || 2.6) * S;
      var el = (sc.dur || 8.0) - sc.t;
      var inK = Math.max(0.2, Math.min(1, el / Math.max(0.1, sc.fadeIn || 0.5)));
      var outK = Math.max(0, Math.min(1, sc.t / Math.max(0.1, sc.fadeOut || 0.9)));
      var alphaS = Math.min(inK, outK);
      c.save();
      if (smImg && smImg.complete && smImg.naturalWidth > 0) {
        var sCols = 4, sRows = 4;
        var fInS = sc.fadeIn || 0.6;
        var fOutS = sc.fadeOut || 1.8;
        var sPos;
        /* 平滑三段：前 0.6s 展开(0→4) → 中段浓烟极轻柔往返(4↔7，无大小跳变) → 最后 1.8s 逐渐消散(8→15 + alpha平滑淡出) */
        if (el < fInS) {
          sPos = (el / Math.max(0.1, fInS)) * 4.0;
        } else if (sc.t < fOutS) {
          var dProg = 1 - Math.max(0, sc.t / Math.max(0.1, fOutS));
          sPos = 8.0 + dProg * 7.0;
        } else {
          var mSpan = 3.0; /* 4..7 之间柔和往返 */
          var mPh = ((el - fInS) * 2.8) % (mSpan * 2);
          sPos = 4.0 + (mPh <= mSpan ? mPh : (mSpan * 2 - mPh));
        }
        var sA = Math.max(0, Math.min(15, Math.floor(sPos)));
        var sB = Math.max(0, Math.min(15, Math.ceil(sPos)));
        var sMix = sPos - Math.floor(sPos);
        var scw = smImg.naturalWidth / sCols, sch = smImg.naturalHeight / sRows;
        var sDraw = sr2 * 2.28;
        /* 消散期叠加平滑缓动透明度（先慢后快淡出）+ 严格圆形裁剪，不画指示圈，凭视野自然判断 */
        var outEase = sc.t < fOutS ? Math.pow(Math.max(0, sc.t / Math.max(0.1, fOutS)), 1.35) : 1.0;
        var baseA = 0.92 * Math.min(inK, outEase);
        c.save();
        clipZoneByCoverFallback(rc, sc.x, sc.y, (sc.r || 2.6) * 1.04);
        c.globalAlpha = baseA * (1 - sMix);
        c.drawImage(smImg, (sA % sCols) * scw, Math.floor(sA / sCols) * sch, scw, sch, sx - sDraw / 2, sy - sDraw / 2, sDraw, sDraw);
        if (sMix > 0.02 && sB !== sA) {
          c.globalAlpha = baseA * sMix;
          c.drawImage(smImg, (sB % sCols) * scw, Math.floor(sB / sCols) * sch, scw, sch, sx - sDraw / 2, sy - sDraw / 2, sDraw, sDraw);
        }
        c.restore();
        c.globalAlpha = 1;
      } else {
        var sGrd = c.createRadialGradient(sx, sy, sr2 * 0.1, sx, sy, sr2 * inK);
        sGrd.addColorStop(0, 'rgba(203,213,225,' + (0.86 * alphaS).toFixed(2) + ')');
        sGrd.addColorStop(0.65, 'rgba(148,163,184,' + (0.74 * alphaS).toFixed(2) + ')');
        sGrd.addColorStop(1, 'rgba(100,116,139,0)');
        c.fillStyle = sGrd;
        c.beginPath(); c.arc(sx, sy, sr2 * inK, 0, Math.PI * 2); c.fill();
        for (var p = 0; p < 6; p++) {
          var pang = p * (Math.PI / 3) + (T || 0) * 0.35;
          var pr = sr2 * 0.42 * inK;
          c.fillStyle = 'rgba(226,232,240,' + (0.34 * alphaS).toFixed(2) + ')';
          c.beginPath(); c.arc(sx + Math.cos(pang) * pr, sy + Math.sin(pang) * pr, sr2 * 0.42 * inK, 0, Math.PI * 2); c.fill();
        }
      }
      c.restore();
    }

    var blasts = st.nadeBlasts || [];
    var blastImg = getNadeBlastImg();
    for (var i = 0; i < blasts.length; i++) {
      var b = blasts[i];
      var k = Math.max(0, Math.min(0.999, 1 - Math.max(0, b.t / b.dur)));
      var bx = rc.SX(b.x), by = rc.SY(b.y);
      var rad = b.r * S;
      var ir = b.innerR * S;
      c.save();
      if (blastImg && blastImg.complete && blastImg.naturalWidth > 0) {
        var bCols = 4, bRows = 4, bTotal = bCols * bRows;
        var bFrame = Math.min(bTotal - 1, Math.floor(k * bTotal));
        var bcw = blastImg.naturalWidth / bCols;
        var bch = blastImg.naturalHeight / bRows;
        var bsx = (bFrame % bCols) * bcw;
        var bsy = Math.floor(bFrame / bCols) * bch;
        var drawR = rad * 1.18;
        c.globalAlpha = Math.max(0, Math.min(0.95, 1.0 - Math.max(0, (k - 0.72) / 0.28)));
        c.drawImage(blastImg, bsx, bsy, bcw, bch, bx - drawR, by - drawR, drawR * 2, drawR * 2);
        c.globalAlpha = 1;
      } else {
        c.fillStyle = 'rgba(251,146,60,' + ((1 - k) * 0.32).toFixed(2) + ')';
        c.beginPath(); c.arc(bx, by, rad * (0.65 + 0.35 * k), 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,77,79,' + ((1 - k) * 0.45).toFixed(2) + ')';
        c.beginPath(); c.arc(bx, by, ir * (0.8 + 0.25 * k), 0, Math.PI * 2); c.fill();
      }
      // 友方爆炸圈为蓝色，敌方为黄色/红色
      var blastAlly = !!(G && G.me && !G.spectMode && (!!b.alien === !!G.me.alien));
      c.strokeStyle = blastAlly
        ? ('rgba(56,189,248,' + ((1 - k) * 0.88).toFixed(2) + ')')
        : ('rgba(253,224,71,' + ((1 - k) * 0.85).toFixed(2) + ')');
      c.lineWidth = 2.0 * (1 - k * 0.5);
      c.beginPath(); c.arc(bx, by, rad, 0, Math.PI * 2); c.stroke();
      c.restore();
    }

    var list = st.grenades || [];
    for (var j = 0; j < list.length; j++) {
      var g = list[j];
      var isFuse = (g.phase === 'fuse');
      var gx = rc.SX(g.x), gy = rc.SY(g.y);
      var isAlly = !!(G && G.me && !G.spectMode && (!!g.alien === !!G.me.alien));
      var isAllyFire = (g.tType === 'molotov') ? _isAllyFire(G, g.alien) : isAlly;
      var img = g.tType === 'molotov'
        ? (isAllyFire ? getAllyMoloImg() : getMoloImg())
        : (g.tType === 'smoke' ? getSmokeImg() : getNadeImg());
      var arc = 0;
      var u = 1;
      var gArcH = g.arcH || 1.55;
      if (!isFuse) {
        u = Math.min(1, g.t / Math.max(0.05, g.dur));
        arc = Math.sin(u * Math.PI) * gArcH * S;
      } else {
        // 落地短引信：原地轻微弹跳两下
        var fk = 1 - Math.max(0, g.fuseT / Math.max(0.05, g.fuseMax || NADE_FUSE_SEC));
        arc = Math.abs(Math.sin(fk * Math.PI * 2.5)) * (1 - fk) * 0.42 * S;
      }

      // 落地预警圈：手雷保留高危双圈预警；燃烧弹/烟雾弹仅在飞行与落地瞬间画轻量次级虚线预警圈，生效后立即消失
      if (isFuse || u >= 0.45) {
        var fRatio = isFuse ? Math.max(0, g.fuseT / Math.max(0.05, g.fuseMax || NADE_FUSE_SEC)) : 1;
        var txp0 = rc.SX(g.tx), typ0 = rc.SY(g.ty);
        if (g.tType === 'molotov' || g.tType === 'smoke') {
          var tCfgW = getThrowCfg(g.tType);
          var wRad = (tCfgW.radius != null ? tCfgW.radius : (g.tType === 'molotov' ? 2.35 : 2.6)) * S;
          var wStroke = g.tType === 'molotov'
            ? (isAllyFire ? 'rgba(56,189,248,0.56)' : 'rgba(251,146,60,0.52)')
            : (isAlly ? 'rgba(56,189,248,0.42)' : 'rgba(203,213,225,0.42)');
          var wFill = g.tType === 'molotov'
            ? (isAllyFire ? 'rgba(14,165,233,0.08)' : 'rgba(251,146,60,0.07)')
            : (isAlly ? 'rgba(56,189,248,0.05)' : 'rgba(148,163,184,0.05)');
          c.save();
          c.fillStyle = wFill;
          c.strokeStyle = wStroke;
          c.lineWidth = g.tType === 'molotov' ? 1.5 : 1.2;
          c.setLineDash([4, 5]);
          c.beginPath(); c.arc(txp0, typ0, wRad, 0, Math.PI * 2); c.fill(); c.stroke();
          c.setLineDash([]);
          c.fillStyle = wStroke;
          c.beginPath(); c.arc(txp0, typ0, 2.4, 0, Math.PI * 2); c.fill();
          c.restore();
        } else {
        var pulse = 0.5 + 0.5 * Math.sin((T || 0) * (isFuse ? 24 : 10));
        c.save();
        if (isAlly) {
          // 友方：蓝色外圈 + 亮蓝内圈
          c.fillStyle = 'rgba(56,189,248,' + (0.08 + 0.08 * pulse).toFixed(2) + ')';
          c.strokeStyle = 'rgba(56,189,248,' + (0.62 + 0.28 * pulse).toFixed(2) + ')';
          c.lineWidth = isFuse ? 2.0 : 1.4;
          c.setLineDash([6, 4]);
          c.beginPath(); c.arc(txp0, typ0, NADE_RADIUS * S, 0, Math.PI * 2); c.fill(); c.stroke();
          c.setLineDash([]);
          c.fillStyle = 'rgba(59,130,246,' + (0.14 + 0.12 * pulse).toFixed(2) + ')';
          c.strokeStyle = 'rgba(96,165,250,0.92)';
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(txp0, typ0, NADE_INNER_R * S, 0, Math.PI * 2); c.fill(); c.stroke();
          if (isFuse) {
            c.strokeStyle = SKPal.n250;
            c.lineWidth = 2.2;
            c.beginPath(); c.arc(txp0, typ0, NADE_RADIUS * S * fRatio, 0, Math.PI * 2); c.stroke();
          }
        } else {
          // 敌方：黄色外圈 + 红色中心高伤圈 + 危险感叹号
          c.fillStyle = 'rgba(250,204,21,' + (0.10 + 0.10 * pulse).toFixed(2) + ')';
          c.strokeStyle = 'rgba(250,204,21,' + (0.68 + 0.28 * pulse).toFixed(2) + ')';
          c.lineWidth = isFuse ? 2.0 : 1.4;
          c.setLineDash([6, 4]);
          c.beginPath(); c.arc(txp0, typ0, NADE_RADIUS * S, 0, Math.PI * 2); c.fill(); c.stroke();
          c.setLineDash([]);
          c.fillStyle = 'rgba(255,77,79,' + (0.18 + 0.14 * pulse).toFixed(2) + ')';
          c.strokeStyle = 'rgba(255,77,79,0.94)';
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(txp0, typ0, NADE_INNER_R * S, 0, Math.PI * 2); c.fill(); c.stroke();
          if (isFuse) {
            c.strokeStyle = SKPal.sand;
            c.lineWidth = 2.4;
            c.beginPath(); c.arc(txp0, typ0, NADE_RADIUS * S * fRatio, 0, Math.PI * 2); c.stroke();
            c.fillStyle = SKPal.red;
            c.font = '800 13px system-ui';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('!', txp0, typ0 - NADE_INNER_R * S - 9);
          }
        }
        c.restore();
        }
      }

      c.save();
      // 地面影子
      c.fillStyle = 'rgba(0,0,0,.48)';
      c.beginPath(); c.ellipse(gx, gy + 3, isFuse ? 8 : 7, 4, 0, 0, Math.PI * 2); c.fill();
      // 飞行拖尾烟迹（加粗高对比，燃烧弹按己方钴蓝/冰蓝 vs 敌方橙黄区分）
      if (!isFuse) {
        for (var tr = 1; tr <= 6; tr++) {
          var tu = Math.max(0, u - tr * 0.05);
          var txp = rc.SX(g.sx + (g.tx - g.sx) * tu);
          var typ = rc.SY(g.sy + (g.ty - g.sy) * tu) - Math.sin(tu * Math.PI) * gArcH * S;
          var trA = Math.max(0.08, 0.52 - tr * 0.075).toFixed(2);
          if (g.tType === 'molotov') {
            c.fillStyle = isAllyFire
              ? ('rgba(56,189,248,' + trA + ')')
              : ('rgba(251,146,60,' + trA + ')');
          } else {
            c.fillStyle = 'rgba(253,224,71,' + trA + ')';
          }
          c.beginPath(); c.arc(txp, typ, Math.max(1.8, 5.5 - tr * 0.65), 0, Math.PI * 2); c.fill();
        }
      }
      c.translate(gx, gy - arc);
      c.rotate(isFuse ? (g.spin || 0) : ((g.spin || 0) + u * Math.PI * 5));
      var fuseImg = isFuse ? getNadeFuseImg() : null;
      if (isFuse && fuseImg && fuseImg.complete && fuseImg.naturalWidth > 0) {
        var fCols = 4, fRows = 2, fTotal = fCols * fRows;
        var fProg = Math.max(0, Math.min(0.999, 1 - Math.max(0, g.fuseT / Math.max(0.05, g.fuseMax || NADE_FUSE_SEC))));
        var fFrame = Math.min(fTotal - 1, Math.floor(fProg * fTotal));
        var fcw = fuseImg.naturalWidth / fCols;
        var fch = fuseImg.naturalHeight / fRows;
        var fsx = (fFrame % fCols) * fcw;
        var fsy = Math.floor(fFrame / fCols) * fch;
        // 底层柔和引信光晕（压低透明度避免光污染）
        c.globalCompositeOperation = 'screen';
        c.globalAlpha = 0.48;
        c.drawImage(fuseImg, fsx, fsy, fcw, fch, -30, -30, 60, 60);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 1;
      }
      // 空中与落地都原样绘制完整的透明底实体贴图，绝不遮挡或发虚
      if (img && img.complete && img.naturalWidth > 0) {
        var spSize = isFuse ? 30 : 34;
        c.drawImage(img, -spSize / 2, -spSize / 2, spSize, spSize);
      } else if (g.tType === 'molotov') {
        c.fillStyle = isAllyFire ? SKPal.n350 : SKPal.sandDim;
        c.strokeStyle = isAllyFire ? SKPal.n150 : SKPal.sandBright;
        c.lineWidth = 2.0;
        c.beginPath(); c.arc(0, 0, 8.0, 0, Math.PI * 2); c.fill(); c.stroke();
      } else if (g.tType === 'smoke') {
        c.fillStyle = SKPal.n150;
        c.strokeStyle = SKPal.n350;
        c.lineWidth = 2.0;
        c.beginPath(); c.arc(0, 0, 8.0, 0, Math.PI * 2); c.fill(); c.stroke();
      } else {
        c.fillStyle = SKPal.green;
        c.strokeStyle = SKPal.sandBright;
        c.lineWidth = 2.0;
        c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      if (Math.sin((T || 0) * (isFuse ? 40 : 28)) > 0) {
        if (g.tType === 'molotov') {
          c.fillStyle = isAllyFire ? (isFuse ? SKPal.n150 : SKPal.n300) : (isFuse ? SKPal.sandBright : SKPal.sandDim);
        } else {
          c.fillStyle = isFuse ? SKPal.sandBright : SKPal.red;
        }
        c.beginPath(); c.arc(0, -3, isFuse ? 2.8 : 2.2, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }

    var me = G && G.me;
    if (me && !G.spectMode && me.alive && !me.downed && me._nadeCharge) {
      var chargeType = (me._nadeCharge && me._nadeCharge.tType) || me._throwType || 'grenade';
      var isMoloCharge = (chargeType === 'molotov');
      var chCfg = getThrowCfg(chargeType);
      var chSec = chCfg.chargeSec || NADE_CHARGE_SEC;
      var chMinD = chCfg.minDist != null ? chCfg.minDist : NADE_MIN_DIST;
      var chMaxD = chCfg.maxDist != null ? chCfg.maxDist : NADE_MAX_DIST;
      var chRad = chCfg.radius != null ? chCfg.radius : NADE_RADIUS;
      var ratio = Math.max(0, Math.min(1, me._nadeCharge.t / chSec));
      var wantDist = chMinD + (chMaxD - chMinD) * ratio;
      var ax = (G.aimX != null ? G.aimX : (me.x + 1)) - me.x;
      var ay = (G.aimY != null ? G.aimY : me.y) - me.y;
      var ang = (Math.hypot(ax, ay) > 0.05) ? Math.atan2(ay, ax) : 0;
      var prevTgt = calcNadeTargetAt({ G: G, M: rc.M, free: rc.free, doorBlockedSegment: rc.doorBlockedSegment }, me, ang, wantDist, ratio);
      var tx = prevTgt.x, ty = prevTgt.y;
      var mx = rc.SX(me.x), my = rc.SY(me.y);
      var ex = rc.SX(tx), ey = rc.SY(ty);
      var cpx = (mx + ex) / 2, cpy = (my + ey) / 2 - prevTgt.arcH * S;

      c.save();
      c.fillStyle = isMoloCharge ? 'rgba(14,165,233,.12)' : 'rgba(251,146,60,.12)';
      c.strokeStyle = isMoloCharge ? 'rgba(56,189,248,.86)' : 'rgba(251,146,60,.82)';
      c.lineWidth = 1.6;
      c.setLineDash([6, 4]);
      c.beginPath(); c.arc(ex, ey, chRad * S, 0, Math.PI * 2); c.fill(); c.stroke();
      if (!isMoloCharge) {
        c.fillStyle = 'rgba(255,77,79,.22)';
        c.strokeStyle = 'rgba(255,77,79,.90)';
        c.setLineDash([]);
        c.lineWidth = 1.4;
        c.beginPath(); c.arc(ex, ey, NADE_INNER_R * S, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      c.strokeStyle = isMoloCharge ? 'rgba(56,189,248,.90)' : 'rgba(253,224,71,.88)';
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      c.beginPath(); c.moveTo(mx, my); c.quadraticCurveTo(cpx, cpy, ex, ey); c.stroke();
      c.setLineDash([]);
      // 抛物线滚动方向光点 + 落点距离读数
      for (var dot = 0; dot < 3; dot++) {
        var tt = (((T || 0) * 1.15) + dot / 3) % 1;
        var it = 1 - tt;
        var dxp = it * it * mx + 2 * it * tt * cpx + tt * tt * ex;
        var dyp = it * it * my + 2 * it * tt * cpy + tt * tt * ey;
        c.fillStyle = isMoloCharge ? SKPal.n150 : SKPal.sandBright;
        c.beginPath(); c.arc(dxp, dyp, 2.5, 0, Math.PI * 2); c.fill();
      }
      var previewDist = Math.hypot(tx - me.x, ty - me.y).toFixed(1) + 'm';
      c.font = '700 11px system-ui';
      c.textAlign = 'center';
      c.fillStyle = SKPal.n950;
      c.fillText(previewDist, ex + 1, ey - 10);
      c.fillStyle = isMoloCharge ? SKPal.n150 : SKPal.sandBright;
      c.fillText(previewDist, ex, ey - 11);
      var bw = 42, bh = 5;
      c.fillStyle = 'rgba(0,0,0,.65)';
      c.fillRect(mx - bw / 2, my + 24, bw, bh);
      c.fillStyle = isMoloCharge ? (ratio > 0.75 ? SKPal.n300 : SKPal.n350) : (ratio > 0.75 ? SKPal.red : SKPal.sandBright);
      c.fillRect(mx - bw / 2, my + 24, bw * ratio, bh);
      c.restore();
    }
  }

  function drawHudOverlay(rc, st, cfg, T) {
    var G = rc.G;
    var c = rc.ctx;
    var cw = (c.canvas && c.canvas.clientWidth) || global.innerWidth || 960;
    var ch = (c.canvas && c.canvas.clientHeight) || global.innerHeight || 720;
    /* 顶部面板只占中间独立列：左边让出 #hud（224px）、右边让出小地图列，三者互不相交 */
    var sideL = 224, sideR = Math.min(300, Math.max(220, Math.round(cw * 0.19))) + 28;
    var w, x0;
    if (cw < 760) { w = Math.min(390, cw - 16); x0 = (cw - w) / 2; }
    else { var availW = cw - sideL - sideR; w = Math.min(430, Math.max(260, availW)); x0 = sideL + (availW - w) / 2; }
    var h = 86;
    var y0 = (G.dev || G.spectMode) ? 98 : 12;
    var pts = st.points || [];
    if (!pts.length) return;
    var hot = pts[st.hotIdx] || pts[0];
    var humS = Math.floor(st.humScore || 0);
    var aliS = Math.floor(st.aliScore || 0);
    var winS = Math.max(1, cfg.winScore);
    var n = pts.length;

    c.save();
    c.fillStyle = 'rgba(17,21,28,.92)';
    c.strokeStyle = 'rgba(143,134,118,.45)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.rect(x0, y0, w, h);
    c.fill();
    c.stroke();

    /* 第一行：建制军比分 / 热点进度与时间 / 反叛军比分 */
    c.font = '700 12.5px system-ui';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = SKPal.teamBlue;
    c.fillText('建制军 ' + humS, x0 + 12, y0 + 14);
    c.textAlign = 'right';
    c.fillStyle = SKPal.red;
    c.fillText(aliS + ' 反叛军', x0 + w - 12, y0 + 14);
    c.textAlign = 'center';
    c.fillStyle = SKPal.n100;
    c.font = '600 11.5px system-ui';
    var tShown = st.timeLeft <= 0 ? 0 : Math.ceil(st.timeLeft || 0);
    c.fillText('热点 ' + ((st.hotIdx | 0) + 1) + '/' + n + ' · ' + Math.max(0, Math.ceil(st.hotT || 0)) + 's · 全场 ' + tShown + 's', x0 + w / 2, y0 + 14);

    /* 双方比分进度条（从两侧向中间，满 150） */
    var barW = w - 24;
    var bx = x0 + 12;
    var by = y0 + 24;
    c.fillStyle = 'rgba(34,42,54,.95)';
    c.fillRect(bx, by, barW, 4);
    var hFill = Math.min(0.5, (st.humScore || 0) / winS * 0.5) * barW;
    var aFill = Math.min(0.5, (st.aliScore || 0) / winS * 0.5) * barW;
    if (hFill > 0) { c.fillStyle = SKPal.teamBlue; c.fillRect(bx, by, hFill, 4); }
    if (aFill > 0) { c.fillStyle = SKPal.red; c.fillRect(bx + barW - aFill, by, aFill, 4); }

    /* 4 个热点胶囊（轮转顺序）：当前高亮 / 下一个带箭头 / 其余暗 */
    var gap = 5;
    var pw = (barW - gap * (n - 1)) / n;
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var px = bx + i * (pw + gap);
      var py = y0 + 34;
      var ph = 18;
      var isHot = i === st.hotIdx;
      var isNext = i === ((st.hotIdx + 1) % n);
      var pc = isHot ? ctrlColor(p.controller || 'empty')
        : (isNext ? 'rgba(143,166,192,.58)' : 'rgba(143,166,192,.30)');
      var pbg = isHot
        ? (p.controller === 'human' ? 'rgba(90,169,255,.20)'
          : (p.controller === 'alien' ? 'rgba(224,87,79,.20)'
            : (p.controller === 'contested' ? 'rgba(237,187,99,.20)' : 'rgba(255,255,255,.06)')))
        : (isNext ? 'rgba(143,166,192,.07)' : 'rgba(255,255,255,.03)');
      c.fillStyle = pbg;
      c.strokeStyle = pc;
      c.lineWidth = isHot ? 1.8 : 1;
      c.beginPath();
      c.rect(px, py, pw, ph);
      c.fill();
      c.stroke();

      var nm = p.name || p.id || '';
      var label = (i + 1) + ' ' + nm;
      if (isHot) label += ' ' + Math.max(0, Math.ceil(st.hotT || 0)) + 's';
      else if (isNext) label = '▶ ' + (i + 1) + ' ' + nm;
      c.font = '600 10px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      while (label.length > 2 && c.measureText(label).width > pw - 6) label = label.slice(0, -1);
      c.fillStyle = isHot ? pc : (isNext ? SKPal.n250 : SKPal.n300);
      c.fillText(label, px + pw / 2, py + ph / 2 + 0.5);
    }

    /* 提示行：加时骤死 / 即将转移 / 实时热点状态 + 玩家状态 + 本人站点分 */
    c.font = '600 10.5px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    var siteTxt = (!G.spectMode && G.me) ? ('站点分 ' + (G.me._siteScore | 0)) : '';
    var drawSiteRight = function () {
      if (!siteTxt) return;
      c.font = '600 10px system-ui';
      c.textAlign = 'right';
      c.fillStyle = SKPal.n250;
      c.fillText(siteTxt, x0 + w - 10, y0 + 66);
      c.textAlign = 'center';
      c.font = '600 10.5px system-ui';
    };
    if ((st.openT || 0) > 0) {
      c.fillStyle = SKPal.sandBright;
      c.fillText('准备阶段 ' + Math.max(0, st.openT).toFixed(1) + 's · 双方原地待命', x0 + w / 2, y0 + 66);
      drawSiteRight();
    } else if (st.timeLeft <= 0) {
      c.fillStyle = SKPal.sandBright;
      c.fillText('加时骤死 · 下一分获胜', x0 + w / 2, y0 + 66);
      drawSiteRight();
    } else if (st.hotT <= cfg.hotspotWarnSec) {
      var nxt = pts[(st.hotIdx + 1) % n];
      if (nxt) {
        c.fillStyle = SKPal.sandBright;
        c.fillText('即将转移 → ' + (nxt.name || nxt.id) + '（' + Math.ceil(st.hotT) + 's）', x0 + w / 2, y0 + 66);
        drawSiteRight();
      }
    } else {
      var hN = hot.humN | 0, aN = hot.aliN | 0;
      var stCol = SKPal.n250;
      var stTxt = '◆ 热点无人占领 · 前往抢点';
      if (hot.contested) {
        stCol = SKPal.sandBright;
        stTxt = '◆ 热点争夺中（建制军 ' + hN + ' : ' + aN + ' 反叛军）· 双方停分';
      } else if (hot.controller === 'human') {
        stCol = SKPal.teamBlue;
        stTxt = '◆ 建制军控点 +1/s（建制军 ' + hN + ' : 0 反叛军）';
      } else if (hot.controller === 'alien') {
        stCol = SKPal.red;
        stTxt = '◆ 反叛军控点 +1/s（0 : ' + aN + ' 反叛军）';
      }
      if (!G.spectMode && G.me && G.me.alive && !G.me.downed) {
        if (G.me._lootTarget != null) stTxt += ' · 搜刮中';
        else if (inHotspot(rc, hot, G.me)) stTxt += ' · 已入点';
        else if ((G.me._pipeCD || 0) > 0) stTxt += ' · 管道' + Math.ceil(G.me._pipeCD) + 's';
      }
      if (siteTxt) stTxt += ' · ' + siteTxt;
      c.fillStyle = stCol;
      c.fillText(stTxt, x0 + w / 2, y0 + 66);
    }

    /* 玩家倒地复活倒计时提示 */
    if (!G.spectMode && G.me && (G.me.downed || !G.me.alive) && (G.me._respawnT || 0) > 0) {
      var rx = cw / 2;
      var ry = ch - 96;   /* 位于唯一底栏 #tac-hud 上方，绝不叠压 */
      c.fillStyle = 'rgba(17,21,28,.92)';
      c.strokeStyle = 'rgba(237,187,99,.65)';
      c.beginPath();
      c.rect(rx - 90, ry - 14, 180, 28);
      c.fill();
      c.stroke();
      c.font = '600 12px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = SKPal.sandBright;
      c.fillText('复活倒计时 ' + Math.ceil(G.me._respawnT) + 's', rx, ry);
    }

    /* 热点离屏时，屏幕边缘画方向箭头 + 名字 */
    if (hot) {
      var hx2 = rc.SX(hot.x), hy2 = rc.SY(hot.y);
      if (hx2 < 30 || hx2 > cw - 30 || hy2 < 60 || hy2 > ch - 30) {
        var ccx = cw / 2, ccy = ch / 2;
        var ang = Math.atan2(hy2 - ccy, hx2 - ccx);
        var mx = Math.cos(ang), my = Math.sin(ang);
        var tEdge = 1e9;
        var _edgeBot = (G && G.extMode === 'control') ? 158 : 60;
        if (mx > 1e-3) tEdge = Math.min(tEdge, (cw - 46 - ccx) / mx);
        if (mx < -1e-3) tEdge = Math.min(tEdge, (46 - ccx) / mx);
        if (my > 1e-3) tEdge = Math.min(tEdge, (ch - _edgeBot - ccy) / my);
        if (my < -1e-3) tEdge = Math.min(tEdge, (y0 + 122 - ccy) / my);
        if (tEdge > 0 && tEdge < 1e8) {
          var ax = ccx + mx * tEdge, ay = ccy + my * tEdge;
          c.save();
          c.translate(ax, ay);
          c.rotate(ang);
          c.fillStyle = SKPal.sandBright;
          c.beginPath();
          c.moveTo(13, 0); c.lineTo(-7, -8); c.lineTo(-3, 0); c.lineTo(-7, 8);
          c.closePath();
          c.fill();
          c.restore();
          var lab = '热点 · ' + (hot.name || hot.id);
          c.font = '600 11px system-ui';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          var _labW = c.measureText(lab).width;
          var _labX = Math.max(_labW / 2 + 16, Math.min(cw - 16 - _labW / 2, ax));
          c.lineWidth = 3;
          c.strokeStyle = 'rgba(8,12,18,.85)';
          c.strokeText(lab, _labX, ay + 18);
          c.fillStyle = SKPal.sandBright;
          c.fillText(lab, _labX, ay + 18);
        }
      }
    }

    /* PC 端底部 1-5 战术槽位栏已统一收敛至 DOM #tac-hud（js/view/hud.js），此处不再在 Canvas 重复绘制以彻底消除叠压 */

    c.restore();
  }

  function drawOverlay(rc, phase, T) {
    var st = rc && rc.G && rc.G.modeState;
    if (!st) return;
    var cfg = getCfg(null);
    if (phase === 'world') drawWorldOverlay(rc, st, cfg, T || 0);
    else if (phase === 'hud') drawHudOverlay(rc, st, cfg, T || 0);
  }

  function drawMiniOverlay(mc, T) {
    if (!mc || !mc.G || !mc.ctx) return;
    var G = mc.G;
    var st = G.modeState;
    if (!st) return;
    var c = mc.ctx;
    var pts = st.points || [];
    var cfg = getCfg(null);
    var n = pts.length || 1;
    c.save();
    var toMini = function (wx, wy) { return [mc.x + wx * mc.k, mc.y + wy * mc.k]; };
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (!p.poly || !p.poly.length) continue;
      if (i === st.hotIdx) {
        var col = ctrlColor(p.controller || 'empty');
        var pulse = 0.55 + 0.35 * Math.sin((T || 0) * 6);
        c.fillStyle = p.controller === 'human' ? ('rgba(90,169,255,' + (0.24 + 0.16 * pulse).toFixed(2) + ')')
          : (p.controller === 'alien' ? ('rgba(224,87,79,' + (0.24 + 0.16 * pulse).toFixed(2) + ')')
            : (p.controller === 'contested' ? ('rgba(237,187,99,' + (0.24 + 0.16 * pulse).toFixed(2) + ')')
              : 'rgba(220,228,240,.16)'));
        traceZone(c, p.poly, toMini);
        c.fill();
        c.strokeStyle = col; c.lineWidth = 1.7; c.stroke();
      } else {
        var isNext = i === ((st.hotIdx + 1) % n);
        var warn = st.hotT <= cfg.hotspotWarnSec;
        if (isNext && warn) c.setLineDash([3, 2]);
        traceZone(c, p.poly, toMini);
        c.strokeStyle = (isNext && warn) ? 'rgba(237,187,99,.95)' : (isNext ? 'rgba(220,228,240,.8)' : 'rgba(220,228,240,.42)');
        c.lineWidth = isNext ? 1.3 : 0.9;
        c.stroke();
        c.setLineDash([]);
      }
    }
    c.restore();
  }

  global.SKModes.register('control', {
    noMeeting: true,
    init: init,
    tick: tick,
    onKill: onKill,
    aiTick: aiTick,
    isOver: isOver,
    hudMeta: hudMeta,
    endMeta: endMeta,
    badgeFor: badgeFor,
    scoreMeta: scoreMeta,
    collectInteractions: collectInteractions,
    onSlotKey: onSlotKey,
    onPrimaryDown: onPrimaryDown,
    onPrimaryUp: onPrimaryUp,
    onAltDown: onAltDown,
    onAltUp: onAltUp,
    drawOverlay: drawOverlay,
    drawMiniOverlay: drawMiniOverlay,
    drawThrowables: drawGrenades
  });
})(typeof window !== 'undefined' ? window : globalThis);

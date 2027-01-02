/* =============================================================
 * SKModes['demolition'] · 硬核战术 · 爆破模式（Search & Destroy · BO7）
 * -------------------------------------------------------------
 * 1. 完全对称纯枪战：默认 7v7（建制军 vs 反叛军），可选队伍规模 5v5 / 6v6 / 7v7（替补席随人数变化），
 *    无推理任务/无故障/无破坏/无内鬼刀/无管道/无机器人/无异形夜视/无击杀加速，双方移速、视野、血量、
 *    武器、投掷物 100% 对称。
 * 2. BO7 多回合单命制 + 半场换边（Halftime Switch）：先赢 4 回合胜；
 *    第 4 回合起强制攻防对调。
 * 3. 基于 SKBotBase 基底战斗逻辑清洗+特化的战术 AI：
 *    - 交火：B.findNearestEnemy（合法视线/烟雾遮蔽）+ B.dodgeBullet 躲子弹 +
 *      B.engage（掩体探头 computePeekSpot / 不对墙空射）+ B.handleReloadOrLowAmmo（缩掩体换弹）+
 *      掩体卡位与左右横移（strafe）；
 *    - 投掷物：对称手雷 / 烟雾弹 / 燃烧弹，AI 自动躲雷躲火，下包/拆包前封烟掩护；
 *    - 战术协同：进攻方主攻 + 中路佯攻（7v7 = 5+2、6v6 = 4+2、5v5 = 4+1，受阻 18s 自动转点，掉包就近捡包），
 *      防守方 A/B/中 分点卡位（7v7 = 3-2-2、6v6 = 2-2-2、5v5 = 2-2-1，见敌情报/下包警报全员联动回防，1 人拆包 + 队友架枪）。
 * ============================================================= */
(function (global) {
  'use strict';
  if (!global.SKModes) return;

  /* 2027-01-02 废弃爆破 C4 视频小窗：原 assets/minigame/raw/c4-plant.mp4 资源不存在且 #v3-root 层级遮挡，
     安包/拆包进度统一由 HUD 进度条承载（见 drawOverlay），此处不再创建任何 <video> 或请求外部视频。 */

  function getCfg(ctx) {
    var src = (ctx && ctx.cfg) ||
      (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.demolition) || {};
    /* 2027-01-01：优先合并当前地图 modeAnchors.demolition 的 sites/defSpawn/atkSpawn/midRoom——
       修复此前只读 MODES_EXT 导致 Map 2 包点与出生舱回退 Map 1 transit 的 bug */
    var curMap = (global.SKMaps && typeof global.SKMaps.current === 'function' ? global.SKMaps.current() : null) || global.SKMapData || (ctx && ctx.M);
    var ma = (curMap && curMap.id && curMap.id !== 'map1' && curMap.modeAnchors && curMap.modeAnchors.demolition) || null;
    var sites = (ma && Array.isArray(ma.sites) && ma.sites.length) ? ma.sites
      : (Array.isArray(src.sites) && src.sites.length ? src.sites : [
        { key: 'A', room: 'ecosys', label: 'A 点 · 生态舱', coverKind: 'ecosys_tree' },
        { key: 'B', room: 'cam', label: 'B 点 · 监控室', coverKind: 'cam_screenwall' }
      ]);
    return {
      teamSize: src.teamSize != null ? src.teamSize : 7,
      winRounds: src.winRounds != null ? src.winRounds : 4,
      halftimeRound: src.halftimeRound != null ? src.halftimeRound : 4,
      roundSec: src.roundSec != null ? src.roundSec : 90,
      prepSec: src.prepSec != null ? src.prepSec : 6.0,
      betweenSec: src.betweenSec != null ? src.betweenSec : 3.0,
      plantSec: src.plantSec != null ? src.plantSec : 4.0,
      defuseSec: src.defuseSec != null ? src.defuseSec : 5.0,
      bombFuseSec: src.bombFuseSec != null ? src.bombFuseSec : 35,
      siteRadius: src.siteRadius != null ? src.siteRadius : 2.6,
      pickupRadius: src.pickupRadius != null ? src.pickupRadius : 1.7,
      hpMax: src.hpMax != null ? src.hpMax : 100,
      durSec: src.durSec != null ? src.durSec : 600,
      /* 2027-01-01 经济路线 A · 轻量补给制（数值真源在 MODES_EXT.demolition） */
      ecoStartCredits: src.ecoStartCredits != null ? src.ecoStartCredits : 100,
      ecoRoundWin: src.ecoRoundWin != null ? src.ecoRoundWin : 150,
      ecoRoundLoss: src.ecoRoundLoss != null ? src.ecoRoundLoss : 50,
      ecoPlantBonus: src.ecoPlantBonus != null ? src.ecoPlantBonus : 50,
      ecoDefuseBonus: src.ecoDefuseBonus != null ? src.ecoDefuseBonus : 50,
      sites: sites,
      defSpawn: (ma && ma.defSpawn) || null,
      atkSpawn: (ma && ma.atkSpawn) || null,
      defSpawnRoom: (ma && ma.defSpawnRoom) || src.defSpawnRoom || 'warehouse',
      atkSpawnRoom: (ma && ma.atkSpawnRoom) || src.atkSpawnRoom || 'armory',
      midRoom: (ma && ma.midRoom) || src.midRoom || 'transit'
    };
  }

  function getProf(isAtk) {
    var ap = global.SKSanity && global.SKSanity.AI_PROFILES && global.SKSanity.AI_PROFILES.demolition;
    var raw = ap ? (isAtk ? ap.attacker : ap.defender) : null;
    return raw || { fireRangeLit: 8.0, fireRangeDark: 5.2, fireCD: 0.48 };
  }

  /* 优先经 SKMaps.roomByTag 解析语义房间，找不到再回退 ctx.roomById（Map 1 零变化、Map 2 通用） */
  function resolveRoom(ctx, tagOrId) {
    if (!tagOrId) return null;
    if (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') {
      var byTag = global.SKMaps.roomByTag(tagOrId);
      if (byTag) return byTag;
    }
    return (ctx && ctx.roomById) ? ctx.roomById(tagOrId) : null;
  }

  /* 为包点挑选该舱室内的核心实体掩体（依托掩体展开，不做虚空圆） */
  function pickSiteCover(ctx, roomId, preferKind) {
    var M = ctx && ctx.M;
    var covers = (M && M.cover) || [];
    var rm = resolveRoom(ctx, roomId);
    var targetRoomId = rm ? rm.id : roomId;
    var rcx = rm ? (rm.rect[0] + rm.rect[2] * 0.5) : 0;
    var rcy = rm ? (rm.rect[1] + rm.rect[3] * 0.5) : 0;
    var best = null, bestSc = -1e9;
    for (var i = 0; i < covers.length; i++) {
      var cv = covers[i];
      if (!cv || cv.room !== targetRoomId) continue;
      var cx = cv.x + cv.w * 0.5, cy = cv.y + cv.h * 0.5;
      var sc = (cv.w * cv.h) * 2.0 - Math.hypot(cx - rcx, cy - rcy) * 0.45;
      if (preferKind && cv.kind === preferKind) sc += 30;
      if (cv.tier === 'anchor') sc += 12;
      if (sc > bestSc) { bestSc = sc; best = cv; }
    }
    if (!best) return null;
    /* 沿掩体四周寻找最近的可站立点作为 AI 寻路入口锚点 */
    var cx0 = best.x + best.w * 0.5, cy0 = best.y + best.h * 0.5;
    var standCandidates = [
      [cx0, best.y + best.h + 0.85],
      [cx0, best.y - 0.85],
      [best.x - 0.85, cy0],
      [best.x + best.w + 0.85, cy0]
    ];
    var stand = null;
    for (var k = 0; k < standCandidates.length; k++) {
      var pt = standCandidates[k];
      if (!ctx.free || ctx.free(pt[0], pt[1])) { stand = pt; break; }
    }
    if (!stand) stand = ctx.nearestFree ? ctx.nearestFree(cx0, cy0) : [cx0, cy0];
    return {
      x: +stand[0].toFixed(2),
      y: +stand[1].toFixed(2),
      cover: { x: best.x, y: best.y, w: best.w, h: best.h, label: best.label || '' }
    };
  }

  function distToRect(px, py, rect) {
    var dx = Math.max(rect.x - px, 0, px - (rect.x + rect.w));
    var dy = Math.max(rect.y - py, 0, py - (rect.y + rect.h));
    return Math.hypot(dx, dy);
  }

  function grantCredits(a, amount, reason) {
    if (!a || !amount || amount <= 0) return 0;
    var delta = Math.round(amount);
    a._credits = Math.max(0, Math.round(a._credits || 0)) + delta;
    a._creditsEarned = Math.max(0, Math.round(a._creditsEarned || 0)) + delta;
    a._lastCreditReason = reason || '';
    return delta;
  }

  function roomCenterFree(ctx, rid) {
    var rm = resolveRoom(ctx, rid);
    if (!rm) return [45, 35];
    var cx = rm.rect[0] + rm.rect[2] * 0.5;
    var cy = rm.rect[1] + rm.rect[3] * 0.5;
    var p = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
    if (p && (!ctx.free || ctx.free(p[0], p[1]))) return [+p[0].toFixed(2), +p[1].toFixed(2)];
    var rp = ctx.randIn ? ctx.randIn(rm) : [cx, cy];
    return [+rp[0].toFixed(2), +rp[1].toFixed(2)];
  }

  function spawnInRoom(ctx, rid, used) {
    var rm = resolveRoom(ctx, rid);
    if (!rm) return [45, 35];
    var best = null;
    var bestMinD = -1;
    for (var k = 0; k < 28; k++) {
      var p = ctx.randIn ? ctx.randIn(rm) : [rm.rect[0] + rm.rect[2] * 0.5, rm.rect[1] + rm.rect[3] * 0.5];
      if (!p) continue;
      var md = 999;
      for (var i = 0; i < used.length; i++) {
        var d = Math.hypot(p[0] - used[i][0], p[1] - used[i][1]);
        if (d < md) md = d;
      }
      if (md >= 1.15) { used.push(p); return p; }
      if (md > bestMinD) { bestMinD = md; best = p; }
    }
    var fb = best || roomCenterFree(ctx, rid);
    used.push(fb);
    return fb;
  }

  /* 2027-01-01：精确锚点刷人——围绕出生锚点半径 r 内按黄金角环采样，找合法可站立点并保持队友间距；
     废弃全房间随机 spawnInRoom（仅当锚点缺失/非法时回退） */
  function spawnAroundAnchor(ctx, anchor, used, fallbackRoom) {
    if (!anchor || !isFinite(anchor.x) || !isFinite(anchor.y)) return spawnInRoom(ctx, fallbackRoom, used);
    var rad = anchor.r != null ? anchor.r : 2.0;
    var best = null, bestMinD = -1;
    for (var k = 0; k < 28; k++) {
      var ang = k * 2.39996;
      var rr = rad * (0.2 + 0.8 * ((k * 0.618) % 1));
      var px = anchor.x + Math.cos(ang) * rr;
      var py = anchor.y + Math.sin(ang) * rr;
      var np = ctx.nearestFree ? ctx.nearestFree(px, py) : [px, py];
      if (!np || !isFinite(np[0]) || !isFinite(np[1]) || (ctx.free && !ctx.free(np[0], np[1]))) continue;
      var md = 999;
      for (var i = 0; i < used.length; i++) {
        var d = Math.hypot(np[0] - used[i][0], np[1] - used[i][1]);
        if (d < md) md = d;
      }
      if (md >= 1.15) { used.push(np); return np; }
      if (md > bestMinD) { bestMinD = md; best = np; }
    }
    var fb = best || (ctx.nearestFree ? ctx.nearestFree(anchor.x, anchor.y) : [anchor.x, anchor.y]);
    used.push(fb);
    return fb;
  }

  function isAliveActive(a) {
    return !!(a && !a._bench && !a._ctrlBench && a.alive && !a.downed && !a.detained && !a.exiled);
  }

  function isAttacker(st, a) {
    if (!st || !a) return false;
    var team = a.alien ? 'red' : 'blue';
    return team === st.atkSide;
  }

  /* 队伍规模 → 战术分工（7v7 保持原配比：攻 5 主攻 + 2 中路佯攻、守 A/B/中 3-2-2）：
     6v6 → 攻 4 主攻 + 2 佯攻、守 2-2-2；5v5 → 攻 4 主攻 + 1 佯攻、守 2-2-1。 */
  function squadLanes(teamN) {
    var n = Math.max(2, Math.min(7, teamN || 7));
    var lurk = Math.max(1, Math.floor(n / 3));
    if (lurk > n - 1) lurk = Math.max(0, n - 1);
    var main = n - lurk;
    var base = Math.floor(n / 3), rem = n - base * 3;
    var aN = base + (rem >= 1 ? 1 : 0);
    var bN = base + (rem >= 2 ? 1 : 0);
    var midN = n - aN - bN;
    return { n: n, main: main, lurk: lurk, aN: aN, bN: bN, midN: midN };
  }

  /* 从某位置附近选一个分散站位点（使用 SKBotBase.scoreSpot 避开门框和队友扎堆） */
  function pickTacticalSpot(ctx, a, cx, cy, minR, maxR, enemyRef) {
    var B = global.SKBotBase;
    var G = ctx.G;
    var peers = [];
    for (var i = 0; i < G.agents.length; i++) {
      var p = G.agents[i];
      if (!isAliveActive(p) || p === a || p.alien !== a.alien) continue;
      peers.push(p);
    }
    var best = null, bestSc = -1e9;
    var baseAng = ((a.i * 2.39996) % (Math.PI * 2));
    for (var k = 0; k < 10; k++) {
      var ang = baseAng + k * (Math.PI * 2 / 10);
      var rad = minR + ((k % 3) / 2) * (maxR - minR);
      var px = cx + Math.cos(ang) * rad;
      var py = cy + Math.sin(ang) * rad;
      var nf = ctx.nearestFree ? ctx.nearestFree(px, py) : [px, py];
      if (!nf) continue;
      var sc = B && B.scoreSpot
        ? B.scoreSpot(ctx, a, nf[0], nf[1], { peers: peers, enemy: enemyRef, doorPad: 1.8, crowdPad: 1.7 })
        : 0;
      if (sc > bestSc) { bestSc = sc; best = { x: nf[0], y: nf[1] }; }
    }
    return best || { x: cx, y: cy };
  }

  /* ---------------- 对称战术投掷物引擎（手雷 / 烟雾 / 燃烧弹） ---------------- */
  function throwCfg(tType) {
    var th = (global.SKSanity && global.SKSanity.THROWABLES) || {};
    return th[tType] || {
      grenade: { radius: 2.9, maxDmg: 68, minDmg: 18, fuseSec: 1.25, flightSec: 0.42 },
      smoke: { radius: 3.1, durSec: 11, fuseSec: 0.5, flightSec: 0.42 },
      molotov: { radius: 2.35, durSec: 6.5, tickDmg: 8, tickSec: 0.5, fuseSec: 0.35, flightSec: 0.42 }
    }[tType] || { radius: 2.8, maxDmg: 65, fuseSec: 1.2, flightSec: 0.42 };
  }

  function _demoSegHitsWalls(x1, y1, x2, y2, walls) {
    var rx = x2 - x1, ry = y2 - y1;
    for (var i = 0; i < walls.length; i++) {
      var w = walls[i]; if (!Array.isArray(w) || !w[0] || !w[1]) continue;
      var ax = w[0][0], ay = w[0][1], bx = w[1][0], by = w[1][1];
      var sx = bx - ax, sy = by - ay;
      var den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) continue;
      var t = ((ax - x1) * sy - (ay - y1) * sx) / den;
      var u = ((ax - x1) * ry - (ay - y1) * rx) / den;
      if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) return true;
    }
    return false;
  }
  function launchThrow(ctx, a, tType, tx, ty) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || !isAliveActive(a)) return false;
    var bag = a._throwBag || {};
    if ((bag[tType] | 0) <= 0) return false;
    var d = Math.hypot(tx - a.x, ty - a.y);
    var maxRange = 9.5;
    if (d > maxRange) {
      tx = a.x + ((tx - a.x) / d) * maxRange;
      ty = a.y + ((ty - a.y) / d) * maxRange;
    }
    var _M = ctx && ctx.M;
    if (_M && _M.throwablesCrossInternalWalls === true) {
      /* 二图：跨内部隔墙抛入邻房；外船壳墙仍严格拦截，非法落点沿射线回退最近 free 点 */
      var _ang = Math.atan2(ty - a.y, tx - a.x), _dist = Math.hypot(tx - a.x, ty - a.y);
      var _steps = Math.max(4, Math.ceil(_dist / 0.2));
      var _outer = Array.isArray(_M.outerWalls) ? _M.outerWalls : (_M.walls || []);
      var _lx = a.x, _ly = a.y;
      for (var _i = 1; _i <= _steps; _i++) {
        var _nx = a.x + Math.cos(_ang) * (_dist * (_i / _steps));
        var _ny = a.y + Math.sin(_ang) * (_dist * (_i / _steps));
        if (ctx.doorBlockedSegment && ctx.doorBlockedSegment(_lx, _ly, _nx, _ny)) break;
        if (_demoSegHitsWalls(_lx, _ly, _nx, _ny, _outer)) break;
        _lx = _nx; _ly = _ny;
      }
      if (ctx.free && !ctx.free(_lx, _ly)) {
        var _curD = Math.hypot(_lx - a.x, _ly - a.y);
        for (var _bs = _curD; _bs >= 0; _bs -= 0.2) {
          var _bx = a.x + Math.cos(_ang) * _bs, _by = a.y + Math.sin(_ang) * _bs;
          if (ctx.free(_bx, _by)) { _lx = _bx; _ly = _by; break; }
        }
      }
      tx = _lx; ty = _ly;
    }
    bag[tType] = (bag[tType] | 0) - 1;
    a._ctrlNades = (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0);
    var tc = throwCfg(tType);
    st.grenades.push({
      owner: a.i,
      alien: !!a.alien,
      tType: tType,
      sx: a.x, sy: a.y,
      x: a.x, y: a.y,
      tx: tx, ty: ty,
      phase: 'flight',
      t: 0,
      dur: tc.flightSec || 0.42,
      arcH: 1.55,
      flightT: 0,
      flightDur: tc.flightSec || 0.42,
      fuseT: tc.fuseSec != null ? tc.fuseSec : 1.2,
      fuseMax: tc.fuseSec != null ? tc.fuseSec : 1.2
    });
    if (ctx.SND && ctx.SND.interact) ctx.SND.interact();
    return true;
  }

  function isDamageImmune(G, ag) {
    if (!ag) return true;
    if (!G.spectMode && ag === G.me && G.dev) return true;
    if ((ag._extInvulnT || 0) > 0) return true;
    return false;
  }

  function isInEnemyFire(st, a, x, y, pad) {
    var p = pad != null ? pad : 0.45;
    var fires = (st && st.firePools) || [];
    for (var i = 0; i < fires.length; i++) {
      var fp = fires[i];
      if (!fp || !!fp.alien === !!a.alien) continue;
      if (Math.hypot(x - fp.x, y - fp.y) <= (fp.r || 2.35) + p) return fp;
    }
    return null;
  }

  function findSafeEscapeSpot(ctx, st, a, dangerX, dangerY, dangerR) {
    var B = global.SKBotBase;
    var baseAng = Math.atan2(a.y - dangerY, a.x - dangerX);
    var offs = [0, 0.52, -0.52, 1.05, -1.05, 1.57, -1.57, 2.09, -2.09, 2.62, -2.62, Math.PI];
    var dists = [Math.max(2.6, (dangerR || 2.5) + 0.9), 3.6, 4.6];
    var best = null, bestSc = -1e9;
    for (var di = 0; di < dists.length; di++) {
      var dist = dists[di];
      for (var oi = 0; oi < offs.length; oi++) {
        var ang = baseAng + offs[oi];
        var tx = a.x + Math.cos(ang) * dist;
        var ty = a.y + Math.sin(ang) * dist;
        if (ctx.free && !ctx.free(tx, ty)) continue;
        if (B && B.pointInCorrWall && B.pointInCorrWall(tx, ty, 0.34)) continue;
        if (isInEnemyFire(st, a, tx, ty, 0.55)) continue;
        var dFromDanger = Math.hypot(tx - dangerX, ty - dangerY);
        var sc = dFromDanger * 1.4 - Math.abs(offs[oi]) * 0.65;
        if (sc > bestSc) {
          bestSc = sc;
          best = { x: tx, y: ty };
        }
      }
      if (best) return best;
    }
    return null;
  }

  function tickThrowables(ctx, st, dt) {
    var G = ctx.G;
    /* 1. 烟雾云衰减 + 烟雾灭火联动（覆盖任意火池即熄灭，与 control 模式一致） */
    G.smokeClouds = G.smokeClouds || [];
    st.smokeClouds = G.smokeClouds;
    for (var si = G.smokeClouds.length - 1; si >= 0; si--) {
      var sc = G.smokeClouds[si];
      sc.t -= dt;
      if (sc.t <= 0) { G.smokeClouds.splice(si, 1); continue; }
      for (var sfi = st.firePools.length - 1; sfi >= 0; sfi--) {
        var sfp = st.firePools[sfi];
        if (Math.hypot(sc.x - sfp.x, sc.y - sfp.y) <= (sc.r || 2.8) + (sfp.r || 2.35) * 0.75) {
          st.firePools.splice(sfi, 1);
        }
      }
    }

    /* 1b. 破片手雷爆炸序列帧衰减 */
    st.nadeBlasts = st.nadeBlasts || [];
    for (var bi = st.nadeBlasts.length - 1; bi >= 0; bi--) {
      st.nadeBlasts[bi].t -= dt;
      if (st.nadeBlasts[bi].t <= 0) st.nadeBlasts.splice(bi, 1);
    }

    /* 2. 火池衰减与灼烧伤害（严格遵守 DEV 无敌 G.dev 与 _extInvulnT 免疫） */
    for (var fi = st.firePools.length - 1; fi >= 0; fi--) {
      var fp = st.firePools[fi];
      fp.t -= dt;
      fp.tickT = (fp.tickT || 0) - dt;
      if (fp.tickT <= 0) {
        fp.tickT = fp.tickSec || 0.5;
        for (var ai = 0; ai < G.agents.length; ai++) {
          var ag = G.agents[ai];
          if (!isAliveActive(ag) || ag.alien === fp.alien) continue;
          if (isDamageImmune(G, ag)) continue;
          if (Math.hypot(ag.x - fp.x, ag.y - fp.y) <= fp.r) {
            var owner = G.agents[fp.owner];
            var _fdmg = fp.dmg || 8;
            if (global.SKWeaponEcon && typeof SKWeaponEcon.absorbArmor === 'function' && (ag._armorHp | 0) > 0) {
              var _fa = SKWeaponEcon.absorbArmor(ag, _fdmg);
              _fdmg = _fa.remain;
              if (_fa.absorbed > 0 && ctx.pushDmgPopup) ctx.pushDmgPopup(ag, '护甲 -' + _fa.absorbed, { color: SKPal.n250 });
              if (_fdmg <= 0) continue;
            }
            var res = global.SKSanity.hpDamage(ag._extHp, _fdmg, ag._extHpMax || 100);
            ag._extHp = res.hp;
            if (res.dealt > 0 && ctx.pushDmgPopup) {
              ctx.pushDmgPopup(ag, res.dead ? ('-' + res.dealt + ' 击倒!') : res.dealt, { crit: !!res.dead, color: res.dead ? SKPal.sandBright : SKPal.redBright });
            }
            if (owner && ctx.addStat) ctx.addStat(owner, 1, 'dmg', res.dealt);
            if (res.dead) {
              if (owner && ctx.pushKillFeed) ctx.pushKillFeed(owner, ag, 'molotov', 10);
              onKill(ctx, owner, ag);
            }
          }
        }
      }
      if (fp.t <= 0) st.firePools.splice(fi, 1);
    }

    /* 3. 飞行与引信投掷物 */
    for (var gi = st.grenades.length - 1; gi >= 0; gi--) {
      var gr = st.grenades[gi];
      if (gr.phase === 'flight') {
        gr.flightT += dt;
        gr.t = gr.flightT;
        var p = Math.min(1, gr.flightT / Math.max(0.05, gr.flightDur));
        gr.x = gr.sx + (gr.tx - gr.sx) * p;
        gr.y = gr.sy + (gr.ty - gr.sy) * p;
        if (p >= 1) {
          gr.phase = 'fuse';
          if (gr.tType === 'smoke' || gr.tType === 'molotov') gr.fuseT = Math.min(gr.fuseT, 0.2);
        }
        continue;
      }
      gr.fuseT -= dt;
      if (gr.fuseT <= 0) {
        var tc = throwCfg(gr.tType);
        var ownerA = G.agents[gr.owner];
        if (gr.tType === 'smoke') {
          var smDur = tc.durSec || 11;
          G.smokeClouds.push({ x: gr.tx, y: gr.ty, r: tc.radius || 3.1, t: smDur, dur: smDur, alien: gr.alien });
        } else if (gr.tType === 'molotov') {
          var fpDur = tc.durSec || 6.5;
          st.firePools.push({ x: gr.tx, y: gr.ty, r: tc.radius || 2.35, t: fpDur, dur: fpDur, tickSec: tc.tickSec || 0.5, tickT: 0.1, dmg: tc.tickDmg || 8, owner: gr.owner, alien: gr.alien });
        } else {
          /* 高爆手雷：复用原生 grenade-blast-sheet.webp 序列帧，遵守 DEV 无敌与 _extInvulnT 免疫 */
          var rad = tc.radius || 2.9;
          st.nadeBlasts.push({ x: gr.tx, y: gr.ty, r: rad, innerR: rad * 0.52, t: 0.65, dur: 0.65, alien: gr.alien });
          /* 仅在玩家处于爆炸近距（≤10 米）时按距离衰减微震，杜绝屏幕外 AI 手雷引发全图莫名颤屏 */
          if (G.me && !G.spectMode) {
            var dMe = Math.hypot(G.me.x - gr.tx, G.me.y - gr.ty);
            if (dMe <= 10) {
              var sAtt = Math.max(0.25, 1 - dMe / 10);
              G._shakeT = Math.max(G._shakeT || 0, 0.22 * sAtt);
              G._shakeDur = Math.max(G._shakeDur || 0.22, 0.22 * sAtt);
              G._shakeMag = Math.max(G._shakeMag || 0, 4.5 * sAtt);
            }
          }
          for (var vi = 0; vi < G.agents.length; vi++) {
            var tg = G.agents[vi];
            if (!isAliveActive(tg) || tg.alien === gr.alien) continue;
            if (isDamageImmune(G, tg)) continue;
            var dist = Math.hypot(tg.x - gr.tx, tg.y - gr.ty);
            if (dist <= rad) {
              if (ctx.M && ctx.M.throwablesCrossInternalWalls === true && ctx.losNow && !ctx.losNow(gr.tx, gr.ty, tg.x, tg.y)) continue;
              var falloff = 1 - (dist / rad) * 0.72;
              var dmg = Math.round((tc.maxDmg || 68) * falloff);
              if (global.SKWeaponEcon && typeof SKWeaponEcon.absorbArmor === 'function' && (tg._armorHp | 0) > 0) {
                var _ga = SKWeaponEcon.absorbArmor(tg, dmg);
                dmg = _ga.remain;
                if (_ga.absorbed > 0 && ctx.pushDmgPopup) ctx.pushDmgPopup(tg, '护甲 -' + _ga.absorbed, { color: SKPal.n250 });
              }
              var hRes = dmg > 0
                ? global.SKSanity.hpDamage(tg._extHp, dmg, tg._extHpMax || 100)
                : { hp: tg._extHp, dealt: 0, dead: false };
              if (dmg > 0) tg._extHp = hRes.hp;
              if (hRes.dealt > 0 && ctx.pushDmgPopup) {
                ctx.pushDmgPopup(tg, hRes.dead ? ('-' + hRes.dealt + ' 击倒!') : hRes.dealt, { crit: !!hRes.dead, color: hRes.dead ? SKPal.sandBright : SKPal.redBright });
              }
              if (ownerA && ctx.addStat) ctx.addStat(ownerA, Math.max(1, Math.round(hRes.dealt / 25)), 'dmg', hRes.dealt);
              if (G.fx) G.fx.push({ type: 'blood', x: tg.x, y: tg.y, t: 0.55, dur: 0.55 });
              if (hRes.dead) {
                if (ownerA && ctx.pushKillFeed) ctx.pushKillFeed(ownerA, tg, 'grenade', 10);
                onKill(ctx, ownerA, tg);
              }
            }
          }
        }
        st.grenades.splice(gi, 1);
      }
    }
  }

  /* ---------------- 回合初始化与半场换边 ---------------- */
  function startRound(ctx, cfg, st) {
    var G = ctx.G;
    st.round += 1;

    var justSwitched = false;
    if (st.round === cfg.halftimeRound && !st.halftimeDone) {
      st.halftimeDone = true;
      st.atkSide = (st.atkSide === 'red') ? 'blue' : 'red';
      justSwitched = true;
    }
    var isFreshEconomy = (st.round === 1 || justSwitched);
    if (isFreshEconomy) {
      st.lossStreak = { blue: 0, red: 0 };
      st.prevAlive = {};
    }
    /* 2027-01-01：防守警戒情报与包点交火记录按回合重置 */
    st.defSeen = {};
    st._siteFireT = {};

    st.phase = 'prep';
    st.phaseT = cfg.prepSec;
    st.roundT = cfg.roundSec;
    st.liveElapsed = 0;
    st.roundWinner = null;
    st.roundReason = '';
    st.roundPlanted = false;
    st.roundDefuser = null;
    st.atkTargetIdx = Math.floor(Math.random() * st.sites.length);
    st.atkRotated = false;
    st.defAlertSite = null;
    st.grenades = [];
    st.firePools = [];
    st.nadeBlasts = [];
    G.smokeClouds = [];
    st.smokeClouds = G.smokeClouds;

    var defUsed = [];
    var atkUsed = [];
    var atkList = [];
    var defIdx = 0;
    var atkIdx = 0;
    var lanes = squadLanes(cfg.teamSize);

    for (var i = 0; i < G.agents.length; i++) {
      var a = G.agents[i];
      a.path = null;
      a.moving = false;
      a.downed = false;
      a.detained = false;
      a.ghost = false;
      a.bodyGone = false;
      a.deathCause = null;
      a.drag = null;
      a.draggedBy = null;
      a.knife = 0;
      a.knifeCD = 0;
      a.rushT = 0;
      a.pipeRushT = 0;
      a.tasks = [];
      a.tIdx = 0;
      a.qual = 0;
      a.qualPending = 0;
      a.med = 0;
      a.medkit = 0;
      a._demoAction = null;
      a._demoSpot = null;
      a._demoStrafeT = 0;
      a._demoNadeCD = 1.5 + Math.random() * 2.0;
      a._aiFireCD = 0;
      a._pathCD = 0.08 * (i % 7) + Math.random() * 0.12; /* 错峰寻路，彻底杜绝首帧卡顿 */
      a._nadeCharge = null;

      if (a._bench) {
        a.alive = false;
        a.exiled = true;
        a.bodyGone = true;
        continue;
      }

      a.alive = true;
      a.exiled = false;
      a._aiSwappedLife = false;
      a._extHpMax = cfg.hpMax;
      a._extHp = cfg.hpMax;
      a.hpMax = cfg.hpMax;
      a.hp = cfg.hpMax;
      a._hpPrev = cfg.hpMax;
      a._hpTrail = cfg.hpMax;
      a._hpHitT = 0;
      a._extInvulnT = (SKSanity && SKSanity.RESPAWN_PROTECT_SEC != null) ? SKSanity.RESPAWN_PROTECT_SEC : 1.0; /* 每回合出生/重生统一 1 秒复活保护 */

      var survivedPrev = !!(st.prevAlive && st.prevAlive[a.i]);
      if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
        var wCfg = global.SKWeaponEcon.getConfig();
        if (isFreshEconomy) {
          /* 首回合或第 4 回合半场换边：全员重置经济与武器，发放对称基础投掷物 */
          global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
          a._rifleReserve = Math.max(a._rifleReserve || 0, 40);
          /* V4.8：每回合复活按当前背包各持 1 件伤害道具与战术道具（玩家按出战背包，AI 按战术配装） */
          if (typeof global.SKWeaponEcon.initBagThrowables === 'function') global.SKWeaponEcon.initBagThrowables(G, a);
          else a._throwBag = { grenade: 1, molotov: 1, smoke: 1 };
        } else if (survivedPrev) {
          /* 非换边且上回合存活：保留当前已购武器/投掷物/护甲与积分，并补满弹药 */
          a._weaponSlot = (a._weaponSlot === 2) ? 2 : 1;
          a._rifleMag = wCfg.rifle.magMax;
          a._rifleReserve = Math.max(a._rifleReserve | 0, 40);
          a._rifleReloadT = 0;
          a._pistolAmmo = wCfg.pistol.magMax;
          a._fireCD = 0;
          if (!a._throwBag || typeof a._throwBag !== 'object') {
            a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
          }
          global.SKWeaponEcon.syncLegacyAmmo(G, a);
        } else {
          /* 非换边且上回合阵亡：V4.7 强制重跑 initAgent(resetCredits:false)——保留剩余 _credits，
             按最新 SKLoadout 当前背包刷新主武器/副武器/弹匣/备弹/散布，并清空上回合已购投掷物 */
          global.SKWeaponEcon.initAgent(G, a, { resetCredits: false });
          if (typeof global.SKWeaponEcon.initBagThrowables === 'function') global.SKWeaponEcon.initBagThrowables(G, a);
          else a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
        }
      } else {
        a.bullet = 4;
      }
      /* 2027-01-01 经济路线 A：R1 开局与 R4 半场换边统一发放初始积分（MODES_EXT.ecoStartCredits） */
      if (isFreshEconomy) grantCredits(a, cfg.ecoStartCredits, 'round_start');
      if (!a._throwType || !(a._throwBag && (a._throwBag[a._throwType] | 0) > 0)) {
        var _lIdB = a._lethalId;
        a._throwType = (a._throwBag && _lIdB && (a._throwBag[_lIdB] | 0) > 0) ? _lIdB
          : ((a._throwBag && (a._throwBag.grenade | 0) > 0) ? 'grenade'
            : ((a._throwBag && (a._throwBag.molotov | 0) > 0) ? 'molotov'
              : ((a._throwBag && (a._throwBag.smoke | 0) > 0) ? 'smoke' : 'grenade')));
      }
      a._activeSlot = 1;
      a._ctrlNades = (a._throwBag && a._throwBag[a._throwType] != null) ? (a._throwBag[a._throwType] | 0) : 0;
      a._nadeCharge = null;

      var atk = isAttacker(st, a);
      /* 2027-01-01：精确锚点刷人（守方仓库顶中 / 攻方医疗右下），锚点缺失时回退房间随机 */
      var sp = atk
        ? spawnAroundAnchor(ctx, cfg.atkSpawn, atkUsed, cfg.atkSpawnRoom)
        : spawnAroundAnchor(ctx, cfg.defSpawn, defUsed, cfg.defSpawnRoom);
      a.x = sp[0];
      a.y = sp[1];
      a._px = sp[0];
      a._py = sp[1];

      if (atk) {
        a._demoAtkLane = (atkIdx % lanes.n >= lanes.main) ? 'lurk' : 'main';
        atkIdx++;
        atkList.push(a);
      } else {
        /* 防守分工随队伍规模缩放（默认 7v7 = 3-2-2：0=A点 1=B点 2=中路交通站） */
        var slot = defIdx % lanes.n;
        a._demoDefRole = (slot < lanes.aN) ? 0 : ((slot < lanes.aN + lanes.bN) ? 1 : 2);
        defIdx++;
      }
    }

    var carrier = null;
    for (var j = 0; j < atkList.length; j++) {
      if (atkList[j] === G.me && !G.spectMode) { carrier = atkList[j]; break; }
    }
    if (!carrier && atkList.length) {
      carrier = atkList[Math.floor(Math.random() * atkList.length)];
    }

    st.bomb = {
      state: 'carried',
      carrier: carrier ? carrier.i : null,
      x: carrier ? carrier.x : st.sites[0].x,
      y: carrier ? carrier.y : st.sites[0].y,
      siteKey: null,
      fuseT: cfg.bombFuseSec,
      plantProg: 0,
      planter: null,
      defuseProg: 0,
      defuseHalfLocked: false,
      defuser: null
    };

    G.bullets = [];
    G.dmg = [];
    G.sabTarget = null;
    G.t = cfg.roundSec;
    if (!G.simMode && ctx.banner) {
      var sideHint = st.atkSide === 'red' ? '反叛军进攻 / 建制军防守' : '建制军进攻 / 反叛军防守';
      var prefix = justSwitched ? '半场换边！' : '';
      ctx.banner(prefix + '爆破模式 · 第 ' + st.round + ' 回合（' + sideHint + ' · 比分 ' + st.blueScore + ':' + st.redScore + '）', 3.4);
    }
  }

  function finishRound(ctx, cfg, st, winnerTeam, reason) {
    var G = ctx.G;
    if (st.phase === 'between' || G.over) return;
    st.phase = 'between';
    st.phaseT = cfg.betweenSec;
    st.roundWinner = winnerTeam;
    st.roundReason = reason;

    if (winnerTeam === 'blue') st.blueScore += 1;
    else st.redScore += 1;

    /* 回合经济结算（2027-01-01 轻量补给制）：胜方全员 +150、败方全员 +50（取消 700→1300 连败膨胀）、
       下包攻方全员 +50、拆包者 +50；存活继承（保甲补弹/阵亡清甲）由 startRound 按 prevAlive 处理 */
    var loserTeam = winnerTeam === 'blue' ? 'red' : 'blue';
    st.lossStreak = st.lossStreak || { blue: 0, red: 0 };
    st.lossStreak[winnerTeam] = 0;
    st.lossStreak[loserTeam] = 0;
    st.prevAlive = {};

    for (var ei = 0; ei < G.agents.length; ei++) {
      var ea = G.agents[ei];
      if (!ea || ea._bench) continue;
      st.prevAlive[ea.i] = isAliveActive(ea);
      var myTeam = ea.alien ? 'red' : 'blue';
      if (myTeam === winnerTeam) {
        grantCredits(ea, cfg.ecoRoundWin, 'round_win');
      } else {
        grantCredits(ea, cfg.ecoRoundLoss, 'round_loss');
      }
      if (st.roundPlanted && isAttacker(st, ea)) {
        grantCredits(ea, cfg.ecoPlantBonus, 'bomb_planted');
      }
      if (st.roundDefuser != null && ea.i === st.roundDefuser) {
        grantCredits(ea, cfg.ecoDefuseBonus, 'bomb_defused');
      }
    }

    var winLabel = winnerTeam === 'blue' ? '建制军' : '反叛军';
    if (!G.simMode && ctx.banner) {
      ctx.banner(winLabel + '赢得第 ' + st.round + ' 回合 · ' + reason + '（建制军 ' + st.blueScore + ' : ' + st.redScore + ' 反叛军）', 3.2);
    }
    if (ctx.logEvent) {
      ctx.logEvent('demolition_round', { round: st.round, winner: winnerTeam, reason: reason, blue: st.blueScore, red: st.redScore });
    }

    if (st.blueScore >= cfg.winRounds || st.redScore >= cfg.winRounds) {
      var finalBlueWin = st.blueScore >= cfg.winRounds;
      if (ctx.endGame) {
        ctx.endGame(finalBlueWin, (finalBlueWin ? '建制军' : '反叛军') + '率先赢得 ' + cfg.winRounds + ' 回合（' + st.blueScore + ' : ' + st.redScore + '）');
      } else {
        G.over = true;
        G.overWin = finalBlueWin;
        G.overWhy = (finalBlueWin ? '建制军' : '反叛军') + '获胜（' + st.blueScore + ' : ' + st.redScore + '）';
      }
    }
  }

  function init(ctx) {
    var G = ctx.G;
    var cfg = getCfg(ctx);
    G.extMode = 'demolition';
    G.ffaMode = false;
    G.over = null;
    G.bullets = [];
    G.dmg = [];
    G.smokeClouds = [];

    var me = G.me;
    var wantRed = !!(me && me.alien && !G.spectMode);
    var blues = [], reds = [];
    if (me && !G.spectMode) {
      if (wantRed) reds.push(me);
      else blues.push(me);
    }
    for (var i = 0; i < G.agents.length; i++) {
      var a = G.agents[i];
      if (a === me && !G.spectMode) continue;
      if (blues.length < cfg.teamSize) blues.push(a);
      else if (reds.length < cfg.teamSize) reds.push(a);
      else { a._bench = true; a._ctrlBench = true; }
    }
    for (var b = 0; b < blues.length; b++) { blues[b].alien = false; blues[b]._bench = false; blues[b]._ctrlBench = false; }
    for (var r = 0; r < reds.length; r++) { reds[r].alien = true; reds[r]._bench = false; reds[r]._ctrlBench = false; }

    var sites = [];
    for (var s = 0; s < cfg.sites.length; s++) {
      var sc = cfg.sites[s];
      /* 2027-01-01：显式 2×2 包点方框——直接读 poly（SKGeo.inPoly 判定下包区），AI 锚点用配置坐标，
         废弃 pickSiteCover 自动外扩 */
      if (sc.poly && sc.poly.length >= 3) {
        sites.push({
          key: sc.key,
          room: sc.room,
          label: sc.label,
          poly: sc.poly,
          x: sc.x != null ? sc.x : (sc.poly[0][0] + sc.poly[2][0]) * 0.5,
          y: sc.y != null ? sc.y : (sc.poly[0][1] + sc.poly[2][1]) * 0.5,
          r: cfg.siteRadius,
          pad: 0,
          cover: null
        });
        continue;
      }
      var covPick = pickSiteCover(ctx, sc.room, sc.coverKind);
      var pt = covPick ? [covPick.x, covPick.y] : roomCenterFree(ctx, sc.room);
      sites.push({
        key: sc.key,
        room: sc.room,
        label: sc.label,
        x: pt[0],
        y: pt[1],
        r: cfg.siteRadius,
        pad: 1.85,
        cover: covPick ? covPick.cover : null
      });
    }
    var midPt = roomCenterFree(ctx, cfg.midRoom);

    G.modeState = {
      round: 0,
      blueScore: 0,
      redScore: 0,
      winRounds: cfg.winRounds,
      atkSide: 'red',
      halftimeDone: false,
      lossStreak: { blue: 0, red: 0 },
      prevAlive: {},
      roundPlanted: false,
      roundDefuser: null,
      phase: 'prep',
      phaseT: cfg.prepSec,
      roundT: cfg.roundSec,
      liveElapsed: 0,
      roundWinner: null,
      roundReason: '',
      atkTargetIdx: 0,
      atkRotated: false,
      defAlertSite: null,
      midPt: midPt,
      sites: sites,
      bomb: null,
      defSeen: {},
      _siteFireT: {},
      grenades: [],
      firePools: [],
      nadeBlasts: [],
      smokeClouds: G.smokeClouds
    };

    startRound(ctx, cfg, G.modeState);
  }

  function findSiteAt(sites, x, y, extra) {
    var pad = extra || 0;
    var geo = global.SKGeo;
    for (var i = 0; i < sites.length; i++) {
      var si = sites[i];
      /* 2027-01-01：显式 2×2 方框包点——SKGeo.inPoly 精确判定下包区 */
      if (si.poly && si.poly.length >= 3) {
        if (geo && typeof geo.inPoly === 'function') {
          if (geo.inPoly(x, y, si.poly)) return si;
        }
        continue;
      }
      if (si.cover) {
        if (distToRect(x, y, si.cover) <= (si.pad || 1.85) + pad) return si;
      } else if (Math.hypot(x - si.x, y - si.y) <= si.r + pad) {
        return si;
      }
    }
    return null;
  }

  /* 2027-01-01：防守警戒情报累计制——修复单人见敌锁死全场回防：
     同一包点目击 ≥2 名敌人、或目击带包手、或下包警报才触发全员回防；
     目标消失超过 8s（且未下包）自动解除警戒 */
  function noteDefSighting(st, siteKey, enemyIdx, isCarrier) {
    if (!st || !siteKey) return;
    var ds = st.defSeen[siteKey] || (st.defSeen[siteKey] = { enemies: {}, carrierT: -1, lastT: -1 });
    if (enemyIdx != null) ds.enemies[enemyIdx] = st.liveElapsed;
    if (isCarrier) ds.carrierT = st.liveElapsed;
    ds.lastT = st.liveElapsed;
  }

  function updateDefAlert(st) {
    if (!st) return;
    if (!st.defAlertSite) {
      for (var key in st.defSeen) {
        var ds = st.defSeen[key];
        var n = 0;
        for (var k in ds.enemies) n++;
        if (n >= 2 || ds.carrierT >= 0) { st.defAlertSite = key; break; }
      }
    }
    if (st.defAlertSite && !st.roundPlanted) {
      var cur = st.defSeen[st.defAlertSite];
      if (!cur || (st.liveElapsed - (cur.lastT || 0)) > 8.0) st.defAlertSite = null;
    }
  }

  function tick(ctx, dt) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || G.over) return;
    var cfg = getCfg(ctx);
    var bomb = st.bomb;
    var defSide = st.atkSide === 'red' ? 'blue' : 'red';

    if (st.phase === 'between') {
      st.phaseT -= dt;
      if (st.phaseT <= 0) startRound(ctx, cfg, st);
      return;
    }

    if (st.phase === 'prep') {
      st.phaseT -= dt;
      for (var pi = 0; pi < G.agents.length; pi++) {
        var pa = G.agents[pi];
        if (!pa._bench) { pa.path = null; pa.moving = false; }
      }
      if (st.phaseT <= 0) {
        st.phase = 'live';
        if (!G.simMode && ctx.toast) ctx.toast('第 ' + st.round + ' 回合开战！');
      }
      return;
    }

    st.liveElapsed += dt;
    /* 推进玩家投掷物蓄力计时（供原生抛物线预览与松手投掷距离计算） */
    if (G.me && G.me._nadeCharge && isAliveActive(G.me)) {
      G.me._nadeCharge.t = Math.min(1.2, (G.me._nadeCharge.t || 0) + dt);
    } else if (G.me && G.me._nadeCharge) {
      G.me._nadeCharge = null;
    }
    tickThrowables(ctx, st, dt);

    /* 2027-01-01：取消 18s 无脑硬转点——25s 后仅当带包手距目标包点 >8m、
       或目标包点近 6s 内发生交火受阻时，才触发一次转点 */
    if (bomb.state === 'carried' && !st.atkRotated && st.liveElapsed >= 25) {
      var _tgtSite = st.sites[st.atkTargetIdx % st.sites.length];
      var _car0 = bomb.carrier != null ? G.agents[bomb.carrier] : null;
      var _farFromSite = !_car0 || Math.hypot(_car0.x - _tgtSite.x, _car0.y - _tgtSite.y) > 8.0;
      var _siteFireT = st._siteFireT ? st._siteFireT[_tgtSite.key] : null;
      var _siteBlocked = _siteFireT != null && (st.liveElapsed - _siteFireT) < 6.0;
      if (_farFromSite || _siteBlocked) {
        st.atkRotated = true;
        st.atkTargetIdx = (st.atkTargetIdx + 1) % st.sites.length;
      }
    }

    updateDefAlert(st);

    var atkAlive = 0, defAlive = 0;
    for (var i = 0; i < G.agents.length; i++) {
      var a = G.agents[i];
      if (a._extInvulnT > 0) a._extInvulnT = Math.max(0, a._extInvulnT - dt);
      if (!isAliveActive(a)) continue;
      if (isAttacker(st, a)) atkAlive++;
      else defAlive++;
    }

    if (bomb.state === 'carried') {
      var car = bomb.carrier != null ? G.agents[bomb.carrier] : null;
      if (car && isAliveActive(car)) {
        bomb.x = car.x;
        bomb.y = car.y;
        var site = findSiteAt(st.sites, car.x, car.y, 0.25);
        if (site && !car.moving) {
          var boost = (car._demoAction === 'plant') ? 1.25 : 1.0;
          bomb.planter = car.i;
          bomb.plantProg += dt * boost;
          if (bomb.plantProg >= cfg.plantSec) {
            bomb.state = 'planted';
            bomb.siteKey = site.key;
            /* 落包在玩家贴靠掩体的实际可站立点，避免嵌进掩体内部导致无法拆包 */
            bomb.x = car.x;
            bomb.y = car.y;
            bomb.fuseT = cfg.bombFuseSec;
            bomb.plantProg = cfg.plantSec;
            bomb.defuseProg = 0;
            bomb.defuseHalfLocked = false;
            bomb.defuser = null;
            st.roundPlanted = true;
            st.defAlertSite = site.key;
            if (ctx.addStat) ctx.addStat(car, 10, 'task', 1);
            if (!G.simMode && ctx.banner) {
              ctx.banner('警报！C4 已在 ' + site.label + ' 安放，' + cfg.bombFuseSec + ' 秒后引爆！', 4.0);
            }
          }
        } else {
          bomb.plantProg = 0;
          bomb.planter = null;
          car._demoAction = null;
        }
      } else {
        bomb.state = 'dropped';
        bomb.carrier = null;
        bomb.plantProg = 0;
        bomb.planter = null;
        if (!G.simMode && ctx.toast) ctx.toast('C4 炸弹已掉落！进攻方需拾回');
      }
    } else if (bomb.state === 'dropped') {
      for (var ri = 0; ri < G.agents.length; ri++) {
        var ra = G.agents[ri];
        if (!isAttacker(st, ra) || !isAliveActive(ra)) continue;
        if (Math.hypot(ra.x - bomb.x, ra.y - bomb.y) <= cfg.pickupRadius) {
          bomb.state = 'carried';
          bomb.carrier = ra.i;
          if (!G.simMode && ctx.toast) ctx.toast(ra.name + ' 拾取了 C4 炸弹');
          break;
        }
      }
    } else if (bomb.state === 'planted') {
      bomb.fuseT -= dt;
      G.t = Math.max(0, bomb.fuseT);

      var activeDefuser = null;
      var bestD = cfg.siteRadius + 0.25;
      for (var di = 0; di < G.agents.length; di++) {
        var da = G.agents[di];
        if (isAttacker(st, da) || !isAliveActive(da)) continue;
        var dd = Math.hypot(da.x - bomb.x, da.y - bomb.y);
        if (dd <= bestD && !da.moving) {
          bestD = dd;
          activeDefuser = da;
        }
      }
      if (activeDefuser) {
        var dBoost = (activeDefuser._demoAction === 'defuse') ? 1.25 : 1.0;
        bomb.defuser = activeDefuser.i;
        bomb.defuseProg += dt * dBoost;
        if (bomb.defuseProg >= cfg.defuseSec * 0.5) bomb.defuseHalfLocked = true;
        if (bomb.defuseProg >= cfg.defuseSec) {
          bomb.state = 'defused';
          st.roundDefuser = activeDefuser.i;
          if (ctx.addStat) ctx.addStat(activeDefuser, 12, 'task', 1);
          finishRound(ctx, cfg, st, defSide, '成功拆除 C4 炸弹');
          return;
        }
      } else {
        bomb.defuser = null;
        bomb.defuseProg = bomb.defuseHalfLocked ? (cfg.defuseSec * 0.5) : 0;
      }

      if (bomb.fuseT <= 0) {
        bomb.state = 'exploded';
        st.nadeBlasts = st.nadeBlasts || [];
        st.nadeBlasts.push({ x: bomb.x, y: bomb.y, r: 4.8, innerR: 2.5, t: 0.95, dur: 0.95, alien: st.atkSide === 'red' });
        G._shakeT = 0.65; G._shakeDur = 0.65; G._shakeMag = 11;
        finishRound(ctx, cfg, st, st.atkSide, 'C4 炸弹引爆');
        return;
      }
    }

    if (bomb.state !== 'planted') {
      st.roundT = Math.max(0, st.roundT - dt);
      G.t = st.roundT;
      if (st.roundT <= 0) { finishRound(ctx, cfg, st, defSide, '时间耗尽，防守成功'); return; }
      if (atkAlive === 0) { finishRound(ctx, cfg, st, defSide, '全歼进攻方'); return; }
      if (defAlive === 0) { finishRound(ctx, cfg, st, st.atkSide, '全歼防守方'); return; }
    } else if (defAlive === 0) {
      finishRound(ctx, cfg, st, st.atkSide, '防守方全灭，炸弹无法拆除');
      return;
    }
  }

  /* ---------------- 基于 SKBotBase 通用战斗管线的爆破战术 AI ---------------- */
  function pickSpreadSpot(ctx, st, a, cx, cy, minR, maxR, threat) {
    var B = global.SKBotBase;
    /* 兜底：锚点必须是有限坐标（历史 bug：door 锚点取错字段得到 undefined → 生成 NaN 点位 → 整局原地不动） */
    if (!isFinite(cx) || !isFinite(cy)) { cx = a ? a.x : 0; cy = a ? a.y : 0; }
    var best = null, bestSc = -1e9;
    var baseSeed = (a.i * 1.618 + Math.floor((st.liveElapsed || 0) / 4.5) * 0.7) * Math.PI * 2;
    for (var k = 0; k < 14; k++) {
      var ang = baseSeed + (k / 14) * Math.PI * 2;
      var rad = minR + ((k * 0.37) % 1) * Math.max(0.4, maxR - minR);
      var tx = cx + Math.cos(ang) * rad;
      var ty = cy + Math.sin(ang) * rad;
      if (ctx.free && !ctx.free(tx, ty)) continue;
      if (B && B.pointInCorrWall && B.pointInCorrWall(tx, ty, 0.32)) continue;
      if (isInEnemyFire(st, a, tx, ty, 0.65)) continue;
      var sc = (B && B.scoreSpot) ? B.scoreSpot(ctx, a, tx, ty, threat, { minPeerDist: 2.3 }) : 0;
      if (B && B.isCrowded && B.isCrowded(ctx, a, tx, ty, 2.2)) sc -= 6.5;
      /* 2027-01-01：换点必须真的挪窝——距当前站位 <1.8 米的候选大幅降权，
         避免重选到脚下/身旁同一个点，被玩家看成「卡在原地不动」 */
      if (a && Math.hypot(tx - a.x, ty - a.y) < 1.8) sc -= 5.5;
      if (sc > bestSc) { bestSc = sc; best = { x: tx, y: ty }; }
    }
    if (best) return best;
    var nf = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
    return { x: nf[0], y: nf[1] };
  }

  function stepMoveSafe(ctx, a, dt, spd, tx, ty) {
    var B = global.SKBotBase;
    if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dt, tx, ty)) return;
    if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
    if (ctx.stepMove) ctx.stepMove(a, dt, spd);
  }

  function aiTick(ctx, a, dt) {
    var G = ctx.G;
    var st = G && G.modeState;
    /* 必须始终 return true，彻底隔绝经典推理 AI */
    if (!st || !isAliveActive(a) || st.phase !== 'live') return true;

    var B = global.SKBotBase;
    var tacUlt = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
    var cfg = getCfg(ctx);
    var bomb = st.bomb;
    var atk = isAttacker(st, a);
    var prof = getProf(atk);
    var spd = (ctx && typeof ctx.moveSpeed === 'function')
      ? ctx.moveSpeed(a)
      : ((global.SKT2Space && global.SKT2Space.MOVE_SPEED) || 4.0);

    if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dt);
    /* _aiFireCD 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */
    if ((a._demoNadeCD || 0) > 0) a._demoNadeCD = Math.max(0, a._demoNadeCD - dt);
    if ((a._demoStrafeT || 0) > 0) a._demoStrafeT = Math.max(0, a._demoStrafeT - dt);
    if ((a._demoRepositionT || 0) > 0) a._demoRepositionT = Math.max(0, a._demoRepositionT - dt);
    if ((a._pipeCD || 0) > 0) a._pipeCD = Math.max(0, a._pipeCD - dt);

    /* 1. 最高优先级：脚下敌方手雷预警圈 / 燃烧弹火池 12 方向安全逃生（无视 _pathCD，绝不站火里烧死） */
    for (var gi = 0; gi < st.grenades.length; gi++) {
      var gr = st.grenades[gi];
      if (!gr || gr.alien === a.alien || gr.tType === 'smoke') continue;
      if (Math.hypot(a.x - gr.tx, a.y - gr.ty) <= 3.35) {
        var gEsc = findSafeEscapeSpot(ctx, st, a, gr.tx, gr.ty, 3.2);
        if (gEsc) {
          a.path = (ctx.findPath && ctx.findPath(a.x, a.y, gEsc.x, gEsc.y)) || [[gEsc.x, gEsc.y]];
          a._pathCD = 0.2;
          stepMoveSafe(ctx, a, dt, spd, gEsc.x, gEsc.y);
          return true;
        }
      }
    }
    var curFire = isInEnemyFire(st, a, a.x, a.y, 0.55);
    if (curFire) {
      /* 若自己带了烟雾弹，立刻丢烟灭火 */
      var bagF = a._throwBag || {};
      if (a._demoNadeCD <= 0 && (bagF.smoke | 0) > 0) {
        launchThrow(ctx, a, 'smoke', curFire.x, curFire.y);
        a._demoNadeCD = 3.5;
      }
      var fEsc = findSafeEscapeSpot(ctx, st, a, curFire.x, curFire.y, curFire.r || 2.35);
      if (fEsc) {
        a.path = (ctx.findPath && ctx.findPath(a.x, a.y, fEsc.x, fEsc.y)) || [[fEsc.x, fEsc.y]];
        a._pathCD = 0.18;
        stepMoveSafe(ctx, a, dt, spd, fEsc.x, fEsc.y);
        return true;
      }
    }

    /* 2. 合法视线索敌（遵守墙体/暗舱/烟雾遮蔽；支持中远程 12.5~19 米发现与主动访问） */
    var inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
    var fireRange = inDark ? (prof.fireRangeDark || 6.5) : (prof.fireRangeLit || 12.5);
    var awareRange = inDark ? (prof.awareRangeDark || 10.5) : (prof.awareRangeLit || 19.0);
    var rangedMax = inDark ? 9.5 : (prof.rangedSuppressMax || 16.5);
    var res = B
      ? B.findNearestEnemy(ctx, a, awareRange, function (b) { return isAliveActive(b) && b.alien !== a.alien; })
      : { tgt: null, dist: 1e9 };
    var tgt = (res.tgt && res.dist <= fireRange) ? res.tgt : null;
    var bd = tgt ? res.dist : 1e9;
    var rangedTgt = (!tgt && res.tgt) ? res.tgt : null;
    var rangedDist = rangedTgt ? res.dist : 1e9;

    /* 高强度受袭警觉（零透视：仅用 SKBotAlert 带误差方向线索转头扫掠反偷袭） */
    if (!tgt && !rangedTgt && B && B.isTacticalHigh && B.isTacticalHigh(G, a) &&
        global.SKBotAlert && typeof global.SKBotAlert.tick === 'function') {
      var _alD = global.SKBotAlert.tick(ctx, a, dt);
      if (_alD && _alD.active && !_alD.reacting && _alD.age < 1.6 && B.updateFacing) {
        var _swD = global.SKBotAlert.sweepAng ? global.SKBotAlert.sweepAng(_alD, G.playT || 0) : _alD.ang;
        B.updateFacing(a, a.x + Math.cos(_swD) * 4, a.y + Math.sin(_swD) * 4);
      }
    }

    /* 情报联动（2027-01-01 累计制）：防守方目击的敌人记入最近包点情报，
       ≥2 名敌人或目击带包手才由 updateDefAlert 触发全员回防 */
    var seenEnemy = tgt || rangedTgt;
    if (seenEnemy && !atk) {
      var nearSite = findSiteAt(st.sites, seenEnemy.x, seenEnemy.y, tacUlt ? 14.5 : 7.5);
      if (nearSite) {
        noteDefSighting(st, nearSite.key, seenEnemy.i, bomb.state === 'carried' && bomb.carrier === seenEnemy.i);
      }
    }

    /* 3. SKBotBase 通用切枪/换弹掩体/精准射击（积分购买统一由 game.js AI 帧入口按商城开关调度） */
    if (B && B.manageWeaponState) {
      B.manageWeaponState(ctx, a, seenEnemy, seenEnemy ? res.dist : 1e9);
    }
    if (B && B.handleReloadOrLowAmmo) {
      var reloadState = B.handleReloadOrLowAmmo(ctx, a, dt, seenEnemy, seenEnemy ? res.dist : 1e9);
      if (reloadState === 'reload_cover') return true;
    }
    if (tgt && B && B.engage) {
      var covBlkTgt = !!(B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, tgt.x, tgt.y, null, ctx.M));
      if (!covBlkTgt && (tacUlt || a._covPhase !== 'duck')) {
        B.engage(ctx, a, tgt, bd, {
          allowKnife: false,
          fireRange: fireRange,
          rangedMax: rangedMax,
          fireCD: prof.fireCD || 0.45
        });
      }
    } else if (rangedTgt && B && B.engage) {
      /* 远程目击敌人（12.5~19 米）：立刻朝向目标，在有效步枪压制距离内点射压制（避开防弹玻璃/高掩体盲射） */
      B.updateFacing(a, rangedTgt.x, rangedTgt.y);
      var covBlkR = !!(B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, rangedTgt.x, rangedTgt.y, null, ctx.M));
      if (rangedDist <= rangedMax && !covBlkR && (tacUlt || a._covPhase !== 'duck')) {
        B.engage(ctx, a, rangedTgt, rangedDist, {
          allowKnife: false,
          fireRange: fireRange,
          rangedMax: rangedMax,
          fireCD: prof.fireCD || 0.45
        });
      }
    }

    /* 4. 战术投掷物（烟雾灭火 / 手雷清点 / 燃烧弹封路 / 烟雾掩护下包拆包） */
    if (a._demoNadeCD <= 0) {
      var bag = a._throwBag || {};
      var blockFire = (B && B.hasEnemyFirePool && B.hasEnemyFirePool(G, a)) ? (st.firePools || []).find(function (fp) {
        return fp && !!fp.alien !== !!a.alien && Math.hypot(fp.x - a.x, fp.y - a.y) <= 8.5;
      }) : null;
      if (blockFire && (bag.smoke | 0) > 0) {
        launchThrow(ctx, a, 'smoke', blockFire.x, blockFire.y);
        a._demoNadeCD = 4.5;
      } else if (tacUlt && atk && bomb.state === 'planted' && tgt &&
                 Math.hypot(tgt.x - bomb.x, tgt.y - bomb.y) <= 3.8 &&
                 Math.hypot(a.x - bomb.x, a.y - bomb.y) <= 9.5 &&
                 ((bag.molotov | 0) > 0 || (bag.grenade | 0) > 0)) {
        launchThrow(ctx, a, (bag.molotov | 0) > 0 ? 'molotov' : 'grenade', bomb.x, bomb.y);
        a._demoNadeCD = 4.8;
      } else if (tgt && bd >= 3.2 && bd <= 8.5 && (bag.grenade | 0) > 0) {
        var gxT = tgt.x, gyT = tgt.y;
        if (tacUlt) {
          gxT += Math.max(-1.6, Math.min(1.6, (Number(tgt._vx) || 0) * 0.45));
          gyT += Math.max(-1.6, Math.min(1.6, (Number(tgt._vy) || 0) * 0.45));
        }
        launchThrow(ctx, a, 'grenade', gxT, gyT);
        a._demoNadeCD = 5.0;
      } else if (atk && bomb.state === 'carried' && (bag.smoke | 0) > 0 && (bomb.carrier === a.i || tacUlt)) {
        var pSite = st.sites[st.atkTargetIdx % st.sites.length];
        var smokeAlreadyOnSite = (G.smokeClouds || []).some(function (sc) {
          return sc && sc.t > 2.0 && Math.hypot(sc.x - pSite.x, sc.y - pSite.y) <= (sc.r || 3.1) + 1.0;
        });
        var carrierObj = (bomb.carrier != null && G.agents) ? G.agents.find(function (ag) { return ag && ag.i === bomb.carrier; }) : null;
        var carrierNearSite = (bomb.carrier === a.i) || !!(carrierObj && Math.hypot(carrierObj.x - pSite.x, carrierObj.y - pSite.y) <= 8.5);
        if (!smokeAlreadyOnSite && carrierNearSite && Math.hypot(a.x - pSite.x, a.y - pSite.y) <= (bomb.carrier === a.i ? 5.0 : 8.0)) {
          launchThrow(ctx, a, 'smoke', pSite.x, pSite.y);
          a._demoNadeCD = 5.5;
        }
      } else if (!atk && bomb.state === 'planted' && (bag.smoke | 0) > 0 && Math.hypot(a.x - bomb.x, a.y - bomb.y) <= (tacUlt ? 8.5 : 6.0) &&
                 !(tacUlt && (G.smokeClouds || []).some(function (sc) { return sc && sc.t > 2.0 && Math.hypot(sc.x - bomb.x, sc.y - bomb.y) <= (sc.r || 3.1) + 0.8; }))) {
        launchThrow(ctx, a, 'smoke', bomb.x, bomb.y);
        a._demoNadeCD = 5.5;
      } else if (tgt && bd >= 3.5 && bd <= 7.8 && (bag.molotov | 0) > 0) {
        launchThrow(ctx, a, 'molotov', tgt.x, tgt.y);
        a._demoNadeCD = 5.5;
      } else if (tacUlt && !tgt && rangedTgt && rangedDist <= 10.5 && ((bag.grenade | 0) > 0 || (bag.molotov | 0) > 0)) {
        var rType = (bag.grenade | 0) > 0 ? 'grenade' : 'molotov';
        var rxT = rangedTgt.x + Math.max(-1.6, Math.min(1.6, (Number(rangedTgt._vx) || 0) * 0.45));
        var ryT = rangedTgt.y + Math.max(-1.6, Math.min(1.6, (Number(rangedTgt._vy) || 0) * 0.45));
        launchThrow(ctx, a, rType, rxT, ryT);
        a._demoNadeCD = 5.0;
      }
    }

    /* 5. 来袭子弹横移躲避 */
    if (B && B.dodgeBullet && B.dodgeBullet(ctx, a, dt, { maxDist: 6.5, laneW: 1.15 })) {
      return true;
    }

    /* 6. 接敌交火移动：优先 SKBotBase 掩体探头对枪 / 避火侧移（下包/拆包读条中除外） */
    var carrierSafeToPlant = !tacUlt || !tgt || bd > 5.5 || (st.roundT != null && st.roundT < 10.0) || (ctx.losNow && !ctx.losNow(a.x, a.y, tgt.x, tgt.y));
    var isPlantingNow = (atk && bomb.state === 'carried' && bomb.carrier === a.i && carrierSafeToPlant && findSiteAt(st.sites, a.x, a.y, 0.25));
    var isDefusingNow = tacUlt
      ? (!atk && bomb.state === 'planted' && a._demoAction === 'defuse' && Math.hypot(a.x - bomb.x, a.y - bomb.y) <= cfg.siteRadius * 0.65)
      : (!atk && bomb.state === 'planted' && Math.hypot(a.x - bomb.x, a.y - bomb.y) <= cfg.siteRadius * 0.65);

    if (tgt && !isPlantingNow && !isDefusingNow) {
      var combatAnchor = null;
      if (bomb.state === 'planted') {
        combatAnchor = { x: bomb.x, y: bomb.y, maxR: 8.5 };
      } else if (st.sites && st.sites.length) {
        var focusSite = atk
          ? st.sites[st.atkTargetIdx % st.sites.length]
          : (st.defAlertSite ? st.sites.find(function (s) { return s.key === st.defAlertSite; }) : null);
        if (focusSite) combatAnchor = { x: focusSite.x, y: focusSite.y, maxR: 9.0 };
      }
      if (B && B.tickCoverCombat) {
        var covRes = B.tickCoverCombat(ctx, a, dt, tgt, {
          anchor: combatAnchor,
          maxDist: 5.5,
          preferHalfCover: true,
          stayFn: function (x, y) { return !isInEnemyFire(st, a, x, y, 0.5); }
        });
        if (covRes && covRes.handled) return true;
      }
      if (a._demoStrafeT <= 0) {
        a._demoStrafeT = 0.65 + Math.random() * 0.4;
        var sSign = ((a.i + Math.floor(st.liveElapsed)) % 2 === 0) ? 1 : -1;
        var away = Math.atan2(a.y - tgt.y, a.x - tgt.x) + sSign * 1.2;
        var sx = a.x + Math.cos(away) * 2.1, sy = a.y + Math.sin(away) * 2.1;
        if ((!ctx.free || ctx.free(sx, sy)) && !isInEnemyFire(st, a, sx, sy, 0.5)) {
          a._demoCombatSpot = { x: sx, y: sy };
        }
      }
      if (a._demoCombatSpot && B) {
        const _dcD = Math.hypot(a._demoCombatSpot.x - a.x, a._demoCombatSpot.y - a.y);
        if (_dcD > 2.1) {
          B.pathTo(ctx, a, a._demoCombatSpot.x, a._demoCombatSpot.y, 0.35);
          stepMoveSafe(ctx, a, dt, spd, a._demoCombatSpot.x, a._demoCombatSpot.y);
        } else if (tgt && B.combatFootwork) {
          /* 已到横移点仍处于交火：继续稳定横移射击，不原地站桩 */
          B.combatFootwork(ctx, a, tgt, bd, dt, {
            anchor: { x: a._demoCombatSpot.x, y: a._demoCombatSpot.y, maxR: 1.85 }, radius: 0.85,
            prefMin: 4.0, prefMax: 7.5, speedMul: 0.95,
            stayFn: function (x, y) { return !isInEnemyFire(st, a, x, y, 0.5); }
          });
        } else {
          a.path = null; a.moving = false;
        }
        return true;
      }
    }

    /* 7. 远程敌人主动访问与受击记忆反制（不再对 9~19 米远程敌人视而不见或挨远枪发呆） */
    var ultHoldObjective = false;
    if (tacUlt) {
      if (atk && bomb.state === 'planted') {
        ultHoldObjective = true;
      } else if (atk && bomb.state === 'carried' && bomb.carrier === a.i) {
        var _cSite7 = st.sites[st.atkTargetIdx % st.sites.length];
        if (!_cSite7 || Math.hypot(a.x - _cSite7.x, a.y - _cSite7.y) <= 8.5) ultHoldObjective = true;
      } else if (!atk && bomb.state === 'planted') {
        var cDef7 = null, bDefD7 = 1e9;
        for (var di7 = 0; di7 < G.agents.length; di7++) {
          var da7 = G.agents[di7];
          if (!isAliveActive(da7) || isAttacker(st, da7)) continue;
          var dd7 = Math.hypot(da7.x - bomb.x, da7.y - bomb.y);
          if (dd7 < bDefD7) { bDefD7 = dd7; cDef7 = da7; }
        }
        if (cDef7 === a) ultHoldObjective = true;
      }
    }
    if (!tgt && !isPlantingNow && !isDefusingNow && !ultHoldObjective && B) {
      var recentThreat = B.getRecentThreat ? B.getRecentThreat(a, st.liveElapsed || 0, 4.5) : null;
      var visitTarget = null;
      if (rangedTgt) {
        /* 视野内已发现远程敌人：除非自己是正准备下包的带包手且已临近包点，否则主动推进访问拉近有效射程 */
        var skipForPlant = (atk && bomb.state === 'carried' && bomb.carrier === a.i && Math.hypot(a.x - st.sites[st.atkTargetIdx % st.sites.length].x, a.y - st.sites[st.atkTargetIdx % st.sites.length].y) < 7.0);
        if (!skipForPlant) {
          /* 若远程敌人超过 12 米且自己带烟雾弹，先朝视线中段封烟掩护前压 */
          var bagR = a._throwBag || {};
          if (a._demoNadeCD <= 0 && rangedDist > 12.0 && (bagR.smoke | 0) > 0) {
            launchThrow(ctx, a, 'smoke', (a.x + rangedTgt.x) * 0.5, (a.y + rangedTgt.y) * 0.5);
            a._demoNadeCD = 5.5;
          }
          visitTarget = { x: rangedTgt.x, y: rangedTgt.y };
        }
      } else if (recentThreat) {
        /* 刚遭到远程偷枪：4.5 秒内转头警戒并借掩体前压访问偷枪方位 */
        var dThreat = Math.hypot(recentThreat.x - a.x, recentThreat.y - a.y);
        if (dThreat > 1.8 && dThreat <= 24.0) {
          B.updateFacing(a, recentThreat.x, recentThreat.y);
          visitTarget = { x: recentThreat.x, y: recentThreat.y };
        }
      }
      if (visitTarget && !isInEnemyFire(st, a, visitTarget.x, visitTarget.y, 0.45)) {
        /* 优先选取朝向远程敌人的侧翼掩体推进点，避免纯直线冲锋白给 */
        var advSpot = (B.pickCoverPeekSpot && rangedTgt)
          ? B.pickCoverPeekSpot(ctx, a, rangedTgt, null, 6.2)
          : null;
        var goX = (advSpot && Math.hypot(advSpot.x - visitTarget.x, advSpot.y - visitTarget.y) < Math.hypot(a.x - visitTarget.x, a.y - visitTarget.y) - 0.5)
          ? advSpot.x : visitTarget.x;
        var goY = (advSpot && Math.hypot(advSpot.x - visitTarget.x, advSpot.y - visitTarget.y) < Math.hypot(a.x - visitTarget.x, a.y - visitTarget.y) - 0.5)
          ? advSpot.y : visitTarget.y;
        B.pathTo(ctx, a, goX, goY, 0.42);
        stepMoveSafe(ctx, a, dt, spd, goX, goY);
        return true;
      }
    }

    /* 8. 宏观战术走位：分散架点 + 门口咽喉 + 管道快速转点（彻底禁止挤在点位旁发呆） */
    var moveGoal = null;
    var goalKey = '';

    if (atk) {
      if (bomb.state === 'dropped') {
        var isNearestPickup = true;
        if (tacUlt) {
          var myDropD = Math.hypot(a.x - bomb.x, a.y - bomb.y);
          for (var piU = 0; piU < G.agents.length; piU++) {
            var paU = G.agents[piU];
            if (!paU || paU === a || !isAliveActive(paU) || !isAttacker(st, paU)) continue;
            if (Math.hypot(paU.x - bomb.x, paU.y - bomb.y) + 0.6 < myDropD) { isNearestPickup = false; break; }
          }
        }
        if (isNearestPickup) {
          moveGoal = { x: bomb.x, y: bomb.y };
          goalKey = 'pickup';
        } else {
          goalKey = 'cover-drop';
          if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0 || isInEnemyFire(st, a, a._demoSpot.x, a._demoSpot.y, 0.5)) {
            a._demoRepositionT = 2.4 + (a.i % 3) * 0.6;
            var dCovSp = pickSpreadSpot(ctx, st, a, bomb.x, bomb.y, 2.8, 5.8, tgt);
            dCovSp.site = goalKey;
            a._demoSpot = dCovSp;
          }
          moveGoal = a._demoSpot;
        }
      } else if (bomb.state === 'planted') {
        /* 守包：分散到包点外 3.2~6.2 米交叉火力与门口位置；终极档听到拆包声（bomb.defuser!=null）立刻收拢反拆 */
        var defuseHeardUlt = !!(tacUlt && bomb.defuser != null && Math.hypot(a.x - bomb.x, a.y - bomb.y) <= 14.0);
        goalKey = defuseHeardUlt ? 'stop-defuse' : 'guard-bomb';
        if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0 || isInEnemyFire(st, a, a._demoSpot.x, a._demoSpot.y, 0.5)) {
          a._demoRepositionT = defuseHeardUlt ? 1.4 : (tacUlt ? (4.2 + (a.i % 3) * 0.8) : (2.4 + (a.i % 3) * 0.7));
          var gSp = pickSpreadSpot(ctx, st, a, bomb.x, bomb.y, defuseHeardUlt ? 1.8 : (tacUlt ? 4.0 : 3.0), defuseHeardUlt ? 4.2 : (tacUlt ? 7.0 : 6.2), tgt);
          gSp.site = goalKey;
          a._demoSpot = gSp;
        }
        moveGoal = a._demoSpot;
      } else {
        var tgtSite = st.sites[st.atkTargetIdx % st.sites.length];
        if (bomb.carrier === a.i) {
          var inPlantZone = !!findSiteAt(st.sites, a.x, a.y, 0);
          if (carrierSafeToPlant && inPlantZone && !isInEnemyFire(st, a, a.x, a.y, 0.3)) {
            a.path = null; a.moving = false; a._demoAction = 'plant';
            return true;
          }
          var dCarSite = Math.hypot(a.x - tgtSite.x, a.y - tgtSite.y);
          var trailVanguard = false;
          if (tacUlt && st.liveElapsed < 14 && dCarSite > 5.5) {
            var aheadCnt = 0;
            for (var viU = 0; viU < G.agents.length; viU++) {
              var vaU = G.agents[viU];
              if (!vaU || vaU === a || !isAliveActive(vaU) || !isAttacker(st, vaU)) continue;
              if (Math.hypot(vaU.x - tgtSite.x, vaU.y - tgtSite.y) + 1.2 < dCarSite) aheadCnt++;
            }
            if (aheadCnt < 2) trailVanguard = true;
          }
          if (trailVanguard) {
            goalKey = 'carrier-trail-' + tgtSite.key;
            if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0) {
              a._demoRepositionT = 1.6;
              var tSp = pickSpreadSpot(ctx, st, a, tgtSite.x, tgtSite.y, 6.2, 9.2, tgt);
              tSp.site = goalKey;
              a._demoSpot = tSp;
            }
            moveGoal = a._demoSpot;
          } else {
            moveGoal = { x: tgtSite.x, y: tgtSite.y };
            goalKey = 'plant-' + tgtSite.key;
          }
        } else {
          var isLurk = !tacUlt && (a._demoAtkLane === 'lurk' && st.liveElapsed < 16);
          var anchorPt = isLurk ? { x: st.midPt[0], y: st.midPt[1] } : tgtSite;
          goalKey = isLurk ? 'lurk-mid' : ('atk-' + tgtSite.key);
          if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0 || isInEnemyFire(st, a, a._demoSpot.x, a._demoSpot.y, 0.5)) {
            a._demoRepositionT = 2.2 + (a.i % 4) * 0.6;
            var aSp = pickSpreadSpot(ctx, st, a, anchorPt.x, anchorPt.y, 2.4, 5.8, tgt);
            aSp.site = goalKey;
            a._demoSpot = aSp;
          }
          moveGoal = a._demoSpot;
        }
      }
    } else {
      if (bomb.state === 'planted') {
        var closestDef = null, bestDefD = 1e9;
        for (var di = 0; di < G.agents.length; di++) {
          var da = G.agents[di];
          if (!isAliveActive(da) || isAttacker(st, da)) continue;
          var dd = Math.hypot(da.x - bomb.x, da.y - bomb.y);
          if (dd < bestDefD) { bestDefD = dd; closestDef = da; }
        }
        var tacHighDef = !!(B && B.isTacticalHigh && B.isTacticalHigh(G, a));
        var tacUltDef = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
        var needDefuse = bomb.defuseHalfLocked ? (cfg.defuseSec * 0.5) : cfg.defuseSec;
        var bombInSmoke = !!(tacUltDef && (G.smokeClouds || []).some(function (sc) {
          return sc && sc.t > 1.5 && Math.hypot(sc.x - bomb.x, sc.y - bomb.y) <= (sc.r || 3.1);
        }));
        var clearThreatFirst = tacUltDef
          ? !!(tgt && !bombInSmoke && bd <= 8.0 && bomb.fuseT > (needDefuse + 2.8) && (!ctx.losNow || ctx.losNow(a.x, a.y, tgt.x, tgt.y)))
          : !!(tacHighDef && tgt && bd <= 9.5 && bomb.fuseT > 7.5 && (!ctx.losNow || ctx.losNow(a.x, a.y, tgt.x, tgt.y)));
        var stickUrgent = !!(tacUltDef && (bombInSmoke || bomb.fuseT <= (needDefuse + 2.2)) && (!tgt || bd > 2.6));
        if (closestDef === a && !clearThreatFirst && (stickUrgent || !tgt || bd > 3.2) && !isInEnemyFire(st, a, bomb.x, bomb.y, 0.3)) {
          if (Math.hypot(a.x - bomb.x, a.y - bomb.y) <= cfg.siteRadius * 0.6) {
            a.path = null; a.moving = false; a._demoAction = 'defuse';
            return true;
          }
          moveGoal = { x: bomb.x, y: bomb.y };
          goalKey = 'defuse';
        } else {
          goalKey = 'retake-cover';
          if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0 || isInEnemyFire(st, a, a._demoSpot.x, a._demoSpot.y, 0.5)) {
            a._demoRepositionT = 2.2 + (a.i % 3) * 0.6;
            var rSp = pickSpreadSpot(ctx, st, a, bomb.x, bomb.y, 2.8, 5.8, tgt);
            rSp.site = goalKey;
            a._demoSpot = rSp;
          }
          moveGoal = a._demoSpot;
        }
      } else {
        /* 3-2-2 动态卡点：分别把守入口门口/中路咽喉/包点侧翼掩体，定期换防且强制避开队友扎堆 */
        var defAnchor;
        var alertKeyNow = st.defAlertSite;
        if (!alertKeyNow && tacUlt) {
          if (st.defUltDeathSite && st.defUltDeathSite.t <= st.liveElapsed && (st.liveElapsed - st.defUltDeathSite.t) <= 8.5) {
            alertKeyNow = st.defUltDeathSite.key;
          } else if (st.defSeen && !(a._demoDefRole !== 2 && (a.i % 4 === 0))) {
            var bestSeenT = -1;
            for (var sk in st.defSeen) {
              var sInfo = st.defSeen[sk];
              if (sInfo && sInfo.lastT >= 0 && (st.liveElapsed - sInfo.lastT) <= 5.5 && sInfo.lastT > bestSeenT) {
                bestSeenT = sInfo.lastT;
                alertKeyNow = sk;
              }
            }
          }
        }
        if (alertKeyNow) {
          var alSite = st.sites.find(function (s) { return s.key === alertKeyNow; }) || st.sites[0];
          defAnchor = { x: alSite.x, y: alSite.y };
          goalKey = 'alert-' + alSite.key;
        } else if (a._demoDefRole === 2) {
          defAnchor = { x: st.midPt[0], y: st.midPt[1] };
          goalKey = 'def-mid';
        } else {
          var sObj = st.sites[(a._demoDefRole || 0) % st.sites.length];
          /* 哨位锚点：nearestDoor(G,…) 返回 { door, dist }（不是 {x,y}）；过去误传 ctx 且直接取 .x/.y，
             得到 undefined 锚点 → pickSpreadSpot 产出 NaN 点位 → 该防守 AI 整回合停在出生点不动。 */
          var doorInfo = (B && B.nearestDoor && (a.i % 2 === 0)) ? B.nearestDoor(G, sObj.x, sObj.y) : null;
          var doorPt = (doorInfo && doorInfo.door) ? doorInfo.door : null;
          defAnchor = doorPt ? { x: doorPt.x, y: doorPt.y } : { x: sObj.x, y: sObj.y };
          goalKey = 'def-' + sObj.key + (doorPt ? '-door' : '-in');
        }
        if (!a._demoSpot || a._demoSpot.site !== goalKey || a._demoRepositionT <= 0 || isInEnemyFire(st, a, a._demoSpot.x, a._demoSpot.y, 0.5)) {
          a._demoRepositionT = (tacUlt && !alertKeyNow) ? (6.0 + (a.i % 4) * 1.2) : (2.6 + (a.i % 4) * 0.7);
          var dSp = pickSpreadSpot(ctx, st, a, defAnchor.x, defAnchor.y, 2.2, 5.6, tgt);
          dSp.site = goalKey;
          a._demoSpot = dSp;
        }
        moveGoal = a._demoSpot;
      }
    }

    if (moveGoal && B) {
      /* 远距离转点（>14 米）且无交火目标时，调用 SKBotBase 管道快转 */
      var dGoal = Math.hypot(moveGoal.x - a.x, moveGoal.y - a.y);
      if (!tgt && dGoal > 14 && (a._pipeCD || 0) <= 0 && B.pickBestPipe) {
        var pipePlan = B.pickBestPipe(ctx, a, moveGoal.x, moveGoal.y);
        if (pipePlan && pipePlan.entry && pipePlan.exit) {
          if (Math.hypot(pipePlan.entry.x - a.x, pipePlan.entry.y - a.y) <= 1.35) {
            a.x = pipePlan.exit.x; a.y = pipePlan.exit.y;
            a.path = null; a.moving = false; a._pipeCD = 12;
            if (G.fx) G.fx.push({ type: 'pipefx', x: pipePlan.exit.x, y: pipePlan.exit.y, t: 0.7, dur: 0.7 });
            return true;
          }
          B.pathTo(ctx, a, pipePlan.entry.x, pipePlan.entry.y, 0.45);
          stepMoveSafe(ctx, a, dt, spd, pipePlan.entry.x, pipePlan.entry.y);
          return true;
        }
      }
      var goalStopD = (goalKey === 'defuse' || (goalKey && goalKey.indexOf('plant-') === 0)) ? 0.45 : 1.1;
      if (dGoal > goalStopD) {
        B.pathTo(ctx, a, moveGoal.x, moveGoal.y, 0.45);
        stepMoveSafe(ctx, a, dt, spd, moveGoal.x, moveGoal.y);
      } else {
        a.path = null; a.moving = false;
      }
    }
    return true;
  }

  function onKill(ctx, killer, victim) {
    var G = ctx && ctx.G;
    var st = G && G.modeState;
    if (!victim) return;
    victim.alive = false;
    victim.downed = false;
    victim.ghost = false;
    victim.bodyX = victim.x;
    victim.bodyY = victim.y;
    victim.path = null;
    victim.moving = false;
    if (st && st.sites && !isAttacker(st, victim)) {
      var dSite = findSiteAt(st.sites, victim.x, victim.y, 14.0);
      if (dSite) st.defUltDeathSite = { key: dSite.key, t: st.liveElapsed || 0 };
    }
    if (st && st.bomb && st.bomb.state === 'carried' && st.bomb.carrier === victim.i) {
      st.bomb.state = 'dropped';
      st.bomb.carrier = null;
      st.bomb.x = victim.x;
      st.bomb.y = victim.y;
      st.bomb.plantProg = 0;
      st.bomb.planter = null;
      if (!G.simMode && ctx.toast) ctx.toast('C4 炸弹已掉落！');
    }
  }

  /* 玩家 1-5 武器/投掷物槽位切换 + 左键/右键蓄力投掷（完全对齐 control 硬核战术操作手感） */
  var SLOT_THROW_MAP = { 3: 'grenade', 4: 'molotov', 5: 'smoke' };

  function onSlotKey(ctx, a, slotNum) {
    if (!a) return false;
    var throwId = SLOT_THROW_MAP[slotNum];
    if (throwId) {
      var bag = a._throwBag || {};
      var left = bag[throwId] | 0;
      if (left <= 0) {
        if (ctx && ctx.G && !ctx.G.spectMode && a === ctx.G.me && ctx.toast) {
          var nm = throwId === 'molotov' ? '燃烧瓶' : (throwId === 'smoke' ? '烟雾弹' : '手雷');
          ctx.toast(nm + '本回合已耗尽');
        }
        return true;
      }
      a._throwType = throwId;
      a._ctrlNades = left;
      a._activeSlot = slotNum;
      if (a._nadeCharge) a._nadeCharge = null;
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

  function onAltDown(ctx, me) {
    var G = ctx && ctx.G;
    var st = G && G.modeState;
    if (!st || st.phase !== 'live' || !isAliveActive(me)) return false;
    var tType = SLOT_THROW_MAP[me._activeSlot] || me._throwType || 'grenade';
    var bag = me._throwBag || {};
    var left = bag[tType] | 0;
    if (left <= 0) {
      if (ctx.toast) {
        var nm = tType === 'molotov' ? '燃烧瓶' : (tType === 'smoke' ? '烟雾弹' : '手雷');
        ctx.toast(nm + '本回合已耗尽');
      }
      return false;
    }
    me._throwType = tType;
    me._ctrlNades = left;
    me._nadeCharge = { t: 0, tType: tType };
    return true;
  }

  function onAltUp(ctx, me) {
    var G = ctx && ctx.G;
    if (!me || !me._nadeCharge) return false;
    var ch = me._nadeCharge;
    me._nadeCharge = null;
    if (!isAliveActive(me)) return false;
    var tType = ch.tType || me._throwType || 'grenade';
    var tx = (G.aimX != null) ? G.aimX : (me.x + Math.cos(me._faceAng || 0) * 5.5);
    var ty = (G.aimY != null) ? G.aimY : (me.y + Math.sin(me._faceAng || 0) * 5.5);
    var ok = launchThrow(ctx, me, tType, tx, ty);
    if (ok && me._throwBag) {
      me._ctrlNades = me._throwBag[tType] | 0;
    }
    return ok;
  }

  function collectInteractions(ctx, me, out) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || st.phase !== 'live' || !isAliveActive(me)) return;
    var bomb = st.bomb;
    var atk = isAttacker(st, me);
    if (atk && bomb.state === 'carried' && bomb.carrier === me.i) {
      var site = findSiteAt(st.sites, me.x, me.y, 0.35);
      if (site) {
        out.push({
          id: 'demo-plant', x: site.x, y: site.y,
          short: '安放 C4 (' + site.key + ')',
          pill: '[E] 在 ' + site.label + ' 安放高能炸弹（4s）',
          accent: 'rgba(245,158,11,.85)', fg: SKPal.sand,
          run: function () {
            me.path = null; me.moving = false; me._demoAction = 'plant';
            if (ctx.toast) ctx.toast('正在 ' + site.label + ' 安放 C4（请保持原地）…');
          }
        });
      }
    } else if (!atk && bomb.state === 'planted') {
      if (Math.hypot(me.x - bomb.x, me.y - bomb.y) <= st.sites[0].r + 0.35) {
        out.push({
          id: 'demo-defuse', x: bomb.x, y: bomb.y,
          short: '拆除 C4',
          pill: '[E] 拆除已安放的高能炸弹（5s，支持半程锁定）',
          accent: 'rgba(90,169,255,.85)', fg: SKPal.n150,
          run: function () {
            me.path = null; me.moving = false; me._demoAction = 'defuse';
            if (ctx.toast) ctx.toast('正在拆除 C4（请保持原地）…');
          }
        });
      }
    }
  }

  function hudMeta(ctx) {
    var st = ctx.G && ctx.G.modeState;
    if (!st) return { title: '爆破模式', sub: '', hideProgress: true, hidePersonal: true, hideTimer: true, hideNight: true, humLabel: '建制军', aliLabel: '反叛军' };
    var b = st.bomb || {};
    var status = b.state === 'planted'
      ? ('C4 已安放(' + b.siteKey + ') · ' + Math.ceil(b.fuseT) + 's')
      : (st.phase === 'prep' ? ('准备 ' + Math.ceil(st.phaseT) + 's') : ('常规 ' + Math.ceil(st.roundT) + 's'));
    return {
      title: '爆破 · R' + st.round + '（建制军 ' + st.blueScore + ' : ' + st.redScore + ' 反叛军）',
      sub: status,
      hideProgress: true,
      hidePersonal: true,
      hideTimer: true,
      hideNight: true,
      humLabel: '建制军',
      aliLabel: '反叛军'
    };
  }

  function scoreMeta(ctx, a) {
    var st = ctx.G && ctx.G.modeState;
    if (!st || !a) return null;
    var atk = isAttacker(st, a);
    return {
      camp: (a.alien ? '反叛军' : '建制军') + (atk ? '·攻' : '·守'),
      campCol: a.alien ? SKPal.endRedTeam : SKPal.endBlueTeam
    };
  }

  function roleBadge(ctx, a) {
    var st = ctx && ctx.G && ctx.G.modeState;
    if (!a) return '';
    return isAttacker(st, a) ? '进攻方' : '防守方';
  }

  function drawGroundedC4(c, c4Img, x, y, sz, isPlanted, fuseT, T) {
    var tilt = -0.66; /* 贴合 assets/ui/c4-bomb.png 等距斜角（约 -38°） */
    var blink = 0, phase = 0;
    if (isPlanted) {
      var freq = fuseT <= 5 ? 4.8 : (fuseT <= 15 ? 2.4 : 1.25);
      phase = ((T || 0) * freq) % 1;
      blink = Math.pow(Math.max(0, 1 - phase * 2.4), 2);
    }

    /* 1) 方向性投射软影（主光左上 -> 阴影右下偏移） */
    c.save();
    c.translate(x + sz * 0.08, y + sz * 0.16);
    c.rotate(tilt);
    c.scale(sz * 0.56, sz * 0.28);
    var castGrad = c.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    castGrad.addColorStop(0, 'rgba(4, 7, 12, 0.44)');
    castGrad.addColorStop(0.62, 'rgba(4, 7, 12, 0.24)');
    castGrad.addColorStop(1, 'rgba(4, 7, 12, 0)');
    c.fillStyle = castGrad;
    c.beginPath();
    c.arc(0, 0, 1, 0, Math.PI * 2);
    c.fill();
    c.restore();

    /* 2) 底部紧贴环境光遮蔽接触影（AO，消除浮空贴图感） */
    c.save();
    c.translate(x + sz * 0.01, y + sz * 0.09);
    c.rotate(tilt);
    c.scale(sz * 0.47, sz * 0.22);
    var aoGrad = c.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    aoGrad.addColorStop(0, 'rgba(2, 4, 8, 0.78)');
    aoGrad.addColorStop(0.68, 'rgba(2, 4, 8, 0.46)');
    aoGrad.addColorStop(1, 'rgba(2, 4, 8, 0)');
    c.fillStyle = aoGrad;
    c.beginPath();
    c.arc(0, 0, 1, 0, Math.PI * 2);
    c.fill();
    c.restore();

    /* 3) 已安放态：地面红色反射光晕 + 节拍同步战术脉冲环 */
    if (isPlanted) {
      var glowR = sz * (0.95 + 0.24 * blink);
      var glowGrad = c.createRadialGradient(x + sz * 0.04, y + sz * 0.02, sz * 0.08, x + sz * 0.04, y + sz * 0.02, glowR);
      glowGrad.addColorStop(0, 'rgba(239, 68, 68, ' + (0.12 + 0.24 * blink).toFixed(3) + ')');
      glowGrad.addColorStop(0.55, 'rgba(239, 68, 68, ' + (0.04 + 0.09 * blink).toFixed(3) + ')');
      glowGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      c.fillStyle = glowGrad;
      c.beginPath();
      c.arc(x + sz * 0.04, y + sz * 0.02, glowR, 0, Math.PI * 2);
      c.fill();

      var ringRx = sz * (0.46 + phase * 0.56);
      var ringRy = ringRx * 0.54;
      c.strokeStyle = 'rgba(239, 68, 68, ' + ((1 - phase) * 0.42).toFixed(3) + ')';
      c.lineWidth = 1.25;
      c.beginPath();
      c.ellipse(x, y + sz * 0.06, ringRx, ringRy, 0, 0, Math.PI * 2);
      c.stroke();
    }

    /* 4) C4 本体 + 边缘微投影（强化机身立体分离度） */
    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.55)';
    c.shadowBlur = Math.max(4, sz * 0.14);
    c.shadowOffsetX = Math.max(1.5, sz * 0.04);
    c.shadowOffsetY = Math.max(2.5, sz * 0.08);
    if (c4Img) {
      c.drawImage(c4Img, x - sz / 2, y - sz / 2, sz, sz);
    } else {
      c.fillStyle = isPlanted ? SKPal.red : SKPal.sand;
      c.strokeStyle = SKPal.n950;
      c.lineWidth = 2;
      c.beginPath();
      c.rect(x - 7, y - 5, 14, 10);
      c.fill();
      c.stroke();
    }
    c.restore();

    /* 5) 已安放态：机身原生红色指示灯（sprite 归一化坐标 0.575, 0.195）节拍闪烁 */
    if (isPlanted && c4Img) {
      var ledX = x + sz * 0.075;
      var ledY = y - sz * 0.305;
      var ledGlowR = Math.max(4, sz * (0.14 + 0.12 * blink));
      var ledGrad = c.createRadialGradient(ledX, ledY, 0.5, ledX, ledY, ledGlowR);
      ledGrad.addColorStop(0, 'rgba(255, 120, 120, ' + (0.45 + 0.55 * blink).toFixed(3) + ')');
      ledGrad.addColorStop(0.45, 'rgba(239, 68, 68, ' + (0.22 + 0.42 * blink).toFixed(3) + ')');
      ledGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      c.fillStyle = ledGrad;
      c.beginPath();
      c.arc(ledX, ledY, ledGlowR, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = blink > 0.35 ? '#fff1f2' : '#ef4444';
      c.beginPath();
      c.arc(ledX, ledY, Math.max(1.5, sz * 0.042), 0, Math.PI * 2);
      c.fill();
    }

    /* 6) 顶部暗底战术标签胶囊（保证亮/暗甲板背景均可清晰读取） */
    var label = isPlanted ? (Math.max(0, Math.ceil(fuseT)) + 's') : 'C4';
    c.font = '700 11px system-ui';
    var tw = c.measureText(label).width;
    var pw = Math.max(26, tw + 10), ph = 16;
    var py = y - (c4Img ? Math.max(20, sz * 0.60) : 14);
    var px = x - pw * 0.5;
    c.fillStyle = 'rgba(10, 14, 22, 0.86)';
    c.strokeStyle = isPlanted ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 158, 11, 0.78)';
    c.lineWidth = 1.1;
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(px, py - ph * 0.5, pw, ph, 4);
    else c.rect(px, py - ph * 0.5, pw, ph);
    c.fill();
    c.stroke();

    c.fillStyle = isPlanted ? SKPal.redBright : SKPal.sand;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x, py + 0.5);
  }

  function drawOverlay(rc, layer, T) {
    var G = rc && rc.G;
    var st = G && G.modeState;
    if (!st || !rc.ctx) return;
    var c = rc.ctx;
    var bomb = st.bomb;
    /* 2027-01-01：C4 正统美术（assets/ui/c4-bomb.png，256×256 透明底）——全部状态禁用代码手画方块/圆圈 */
    var c4Img = (global.SKAssets && global.SKAssets.IMG && global.SKAssets.IMG.c4_bomb &&
      global.SKAssets.IMG.c4_bomb.complete && global.SKAssets.IMG.c4_bomb.naturalWidth > 0)
      ? global.SKAssets.IMG.c4_bomb : null;

    if (layer === 'world' && rc.SX && rc.SY && rc.VIEW) {
      var s = rc.VIEW.s;
      for (var i = 0; i < st.sites.length; i++) {
        var site = st.sites[i];
        var isPlantedHere = (bomb && bomb.state === 'planted' && bomb.siteKey === site.key);
        var pulse = 0.5 + 0.5 * Math.sin((T || 0) * (isPlantedHere ? 9 : 3));

        c.save();
        var fillCol = isPlantedHere
          ? ('rgba(239, 68, 68, ' + (0.16 + 0.14 * pulse).toFixed(2) + ')')
          : 'rgba(245, 158, 11, 0.11)';
        var strokeCol = isPlantedHere ? SKPal.red : 'rgba(245, 158, 11, 0.85)';
        var labelX, labelY;

        if (site.poly && site.poly.length >= 3) {
          /* 2027-01-01：沿显式 2×2 poly 绘制包点方框（彻底删除围绕巨型掩体的 roundRect 超大包点圈） */
          c.beginPath();
          for (var vi = 0; vi < site.poly.length; vi++) {
            var pv = site.poly[vi];
            if (vi === 0) c.moveTo(rc.SX(pv[0]), rc.SY(pv[1]));
            else c.lineTo(rc.SX(pv[0]), rc.SY(pv[1]));
          }
          c.closePath();
          c.fillStyle = fillCol;
          c.strokeStyle = strokeCol;
          c.lineWidth = isPlantedHere ? 2.6 : 1.9;
          c.setLineDash(isPlantedHere ? [] : [7, 5]);
          c.fill();
          c.stroke();
          c.setLineDash([]);
          var topY = site.poly[0][1];
          for (var ti = 1; ti < site.poly.length; ti++) if (site.poly[ti][1] < topY) topY = site.poly[ti][1];
          labelX = rc.SX(site.x);
          labelY = rc.SY(topY) - 10;
        } else {
          var sx = rc.SX(site.x), sy = rc.SY(site.y);
          var rad = site.r * s;
          c.fillStyle = fillCol;
          c.strokeStyle = strokeCol;
          c.lineWidth = isPlantedHere ? 2.6 : 1.8;
          c.setLineDash(isPlantedHere ? [] : [6, 5]);
          c.beginPath();
          c.arc(sx, sy, rad, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.setLineDash([]);
          labelX = sx;
          labelY = sy - rad - 10;
        }

        c.fillStyle = isPlantedHere ? SKPal.red : SKPal.sand;
        c.font = '700 ' + Math.max(12, Math.round(s * 0.44)) + 'px system-ui';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(site.label || site.key, labelX, labelY);
        c.restore();
      }

      /* 投掷物、燃烧火池、浓烟云与破片爆炸：直接复用 control 模式原生美术特效（molotov-fire / smoke-cloud / grenade-blast 等全套序列帧） */
      st.smokeClouds = G.smokeClouds || [];
      var ctrlMod = global.SKModes && global.SKModes.get && global.SKModes.get('control');
      if (ctrlMod && typeof ctrlMod.drawThrowables === 'function') {
        ctrlMod.drawThrowables(rc, st, T);
      }

      if (bomb && bomb.state === 'dropped') {
        /* 掉落态：贴地双层阴影（方向软影 + 紧贴 AO）与战术胶囊标识 */
        var bx = rc.SX(bomb.x), by = rc.SY(bomb.y);
        c.save();
        drawGroundedC4(c, c4Img, bx, by, Math.max(26, s * 1.3), false, 0, T);
        c.restore();
      }

      if (bomb && bomb.state === 'planted') {
        /* 安放态：贴地双层阴影 + 地面红色反射光 + 随倒计时加速的机身 LED 脉冲 + 倒计时胶囊 */
        var bx2 = rc.SX(bomb.x), by2 = rc.SY(bomb.y);
        c.save();
        drawGroundedC4(c, c4Img, bx2, by2, Math.max(26, s * 1.3), true, bomb.fuseT, T);
        c.restore();
      }

      if (bomb && bomb.state === 'carried' && bomb.carrier != null) {
        /* 携带态：不再把 C4 贴在人物身上，仅在己方与观战视角下于带包者身旁绘制醒目的红色菱形战术标记 */
        var car = G.agents[bomb.carrier];
        if (car && isAliveActive(car) && (G.spectMode || (G.me && isAttacker(st, G.me)))) {
          var cx = rc.SX(car.x), cy = rc.SY(car.y);
          var mx = cx + Math.max(12, s * 0.56);
          var my = cy - Math.max(10, s * 0.44);
          var mr = Math.max(5.2, Math.min(7.5, s * 0.24));
          c.save();
          /* 外层微弱红晕，提升暗/亮甲板背景下的即时辨识度 */
          c.fillStyle = 'rgba(239, 68, 68, 0.28)';
          c.beginPath();
          c.arc(mx, my, mr * 1.55, 0, Math.PI * 2);
          c.fill();
          /* 红色菱形主体 + 深色高对比描边 */
          c.beginPath();
          c.moveTo(mx, my - mr);
          c.lineTo(mx + mr * 0.86, my);
          c.lineTo(mx, my + mr);
          c.lineTo(mx - mr * 0.86, my);
          c.closePath();
          c.fillStyle = SKPal.red;
          c.fill();
          c.lineWidth = 1.6;
          c.strokeStyle = 'rgba(10, 14, 22, 0.94)';
          c.stroke();
          /* 中心高光点 */
          c.fillStyle = '#fecaca';
          c.beginPath();
          c.arc(mx, my - mr * 0.12, Math.max(1.3, mr * 0.26), 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      }
    }

    if (layer === 'hud') {
      var W = rc.W || global.innerWidth || 1280;
      c.save();
      var bw = 296, bh = 46;
      var x0 = (W - bw) * 0.5, y0 = 14;
      c.fillStyle = 'rgba(10, 14, 22, 0.88)';
      c.strokeStyle = (bomb && bomb.state === 'planted') ? SKPal.red : 'rgba(143,134,118, 0.72)';
      c.lineWidth = 1.4;
      c.fillRect(x0, y0, bw, bh);
      c.strokeRect(x0, y0, bw, bh);

      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 13px system-ui';
      c.fillStyle = SKPal.armor;
      c.fillText('建制军 ' + st.blueScore + (st.atkSide === 'blue' ? ' 攻' : ' 守'), x0 + 54, y0 + 16);
      c.fillStyle = SKPal.n100;
      c.fillText('R' + st.round + ' · BO' + (st.winRounds * 2 - 1), W * 0.5, y0 + 16);
      c.fillStyle = SKPal.red;
      c.fillText((st.atkSide === 'red' ? '攻 ' : '守 ') + st.redScore + ' 反叛军', x0 + bw - 54, y0 + 16);

      c.font = '600 11px system-ui';
      var subText = (bomb && bomb.state === 'planted')
        ? ('C4 已安放于 ' + bomb.siteKey + ' 点 · ' + Math.max(0, bomb.fuseT).toFixed(1) + 's')
        : (st.phase === 'prep' ? ('买枪准备 · ' + Math.ceil(st.phaseT) + 's（Z/X/C/V 兑换）') : ('剩余 ' + Math.ceil(st.roundT) + 's · A(配电) / B(娱乐)'));
      c.fillStyle = (bomb && bomb.state === 'planted') ? SKPal.redBright : SKPal.n150;
      c.fillText(subText, W * 0.5, y0 + 34);

      var cfg = getCfg(rc);
      var prog = 0, progLabel = '', progCol = SKPal.sand;
      if (bomb && bomb.state === 'carried' && bomb.plantProg > 0.05) {
        prog = Math.min(1, bomb.plantProg / cfg.plantSec);
        progLabel = '正在安放 C4…';
        progCol = SKPal.sand;
      } else if (bomb && bomb.state === 'planted' && bomb.defuseProg > 0.05) {
        prog = Math.min(1, bomb.defuseProg / cfg.defuseSec);
        progLabel = bomb.defuseHalfLocked ? '正在拆除 C4（半程已锁）…' : '正在拆除 C4…';
        progCol = SKPal.armor;
      }
      if (prog > 0) {
        var pw = 240, py = y0 + bh + 10, px = (W - pw) * 0.5;
        c.fillStyle = 'rgba(10, 14, 22, 0.88)';
        c.fillRect(px, py, pw, 22);
        c.fillStyle = progCol;
        c.fillRect(px + 2, py + 2, (pw - 4) * prog, 18);
        if (bomb.state === 'planted') {
          c.fillStyle = SKPal.n000;
          c.fillRect(px + pw * 0.5 - 0.5, py + 2, 1.5, 18);
        }
        c.fillStyle = SKPal.n000;
        c.font = '700 11px system-ui';
        c.fillText(progLabel + ' ' + Math.round(prog * 100) + '%', W * 0.5, py + 11);
      }

      /* 本人携带标识（2027-01-01）：HUD 固定位置静态 C4 图标 + 「你持有 C4」，低饱和无震动/闪烁 */
      if (bomb && bomb.state === 'carried' && !G.spectMode && G.me && bomb.carrier === G.me.i) {
        var ixC4 = 18, iyC4 = 64;
        c.globalAlpha = 0.82;
        if (c4Img) c.drawImage(c4Img, ixC4, iyC4, 20, 20);
        c.globalAlpha = 1;
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.font = '600 12px system-ui';
        c.fillStyle = SKPal.n150;
        c.fillText('你持有 C4', ixC4 + (c4Img ? 26 : 4), iyC4 + 10);
      }
      c.restore();
    }
  }

  function onBulletHit(ctx, shooter, victim) {
    var G = ctx && ctx.G;
    var st = G && G.modeState;
    if (st && shooter && victim && shooter.alien !== victim.alien) {
      var B = global.SKBotBase;
      if (B && B.recordHitThreat) B.recordHitThreat(victim, shooter, st.liveElapsed || 0);
      /* 2027-01-01：命中情报同样只累计不锁死（≥2 人或带包手才回防）；
         同时记录包点交火时间，供进攻方「受阻转点」判定 */
      var nearSite = findSiteAt(st.sites, shooter.x, shooter.y, 8.5) || findSiteAt(st.sites, victim.x, victim.y, 8.5);
      if (nearSite) {
        st._siteFireT[nearSite.key] = st.liveElapsed;
        if (!isAttacker(st, victim)) {
          noteDefSighting(st, nearSite.key, shooter.i,
            st.bomb && st.bomb.state === 'carried' && st.bomb.carrier === shooter.i);
        }
      }
    }
    return false;
  }

  /* 爆破回合制积分消费特化（母体 tickWeaponEconAI 统一购买，汇率/扣费/发货零重复）：
     6 秒买枪准备期里按 V4.8 三件套优先级把道具补到 2+2、护甲垫到 2 层，积分充裕再补备弹；
     选品与扣费仍走 SKAiTactics.chooseShopAction + SKWeaponEcon.buyAmmo / buySupplies / buyArmor。 */
  function econPolicy(ctx, a, cfg) {
    if (!a) return null;
    var G = ctx && ctx.G;
    var st = G && G.modeState;
    if (!st || st.phase !== 'prep') return null;
    return { reserveTarget: 40, armorTarget: 2, bagTarget: 2 };
  }

  global.SKModes.register('demolition', {
    id: 'demolition',
    name: '爆破模式',
    noMeeting: true,
    init: init,
    tick: tick,
    aiTick: aiTick,
    econPolicy: econPolicy,
    onBulletHit: onBulletHit,
    onKill: onKill,
    onSlotKey: onSlotKey,
    onPrimaryDown: onPrimaryDown,
    onPrimaryUp: onPrimaryUp,
    onAltDown: onAltDown,
    onAltUp: onAltUp,
    collectInteractions: collectInteractions,
    hudMeta: hudMeta,
    scoreMeta: scoreMeta,
    roleBadge: roleBadge,
    drawOverlay: drawOverlay
  });
})(typeof window !== 'undefined' ? window : globalThis);

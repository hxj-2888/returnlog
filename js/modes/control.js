/* =============================================================
 * SKModes['control'] · 据点夺电（Control Mode）
 * -------------------------------------------------------------
 * 规则：7 夺电队（human）vs 7 破坏队（alien），150s 或先达 100 分胜。
 *       3 个随机占领点初始熄灯；
 *       夺电队占领时立即亮灯（setRoomLit true），破坏队夺取时熄灯（false）。
 * 数值真源：SKSanity.MODES_EXT.control
 * ============================================================= */
(function (global) {
  'use strict';

  if (!global.SKModes) return;

  var HUMAN_SPAWN_ROOMS = ['ecosys', 'med'];
  var ALIEN_SPAWN_ROOMS = ['warehouse', 'engine'];
  var ENGAGE_RANGE = 7.5;
  var KNIFE_RANGE = 1.8;

  function getCfg(ctx) {
    var src = (ctx && ctx.cfg) ||
      (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.control) || {};
    return {
      durSec: src.durSec != null ? src.durSec : 150,
      winScore: src.winScore != null ? src.winScore : 100,
      points: Array.isArray(src.points) && src.points.length ? src.points : ['power', 'bridge', 'armory'],
      pointsRandom: src.pointsRandom !== false,
      pointCount: src.pointCount != null ? src.pointCount : 3,
      teamSize: src.teamSize != null ? src.teamSize : 7,
      captureRadius: src.captureRadius != null ? src.captureRadius : 4.2,
      captureSec: src.captureSec != null ? src.captureSec : 5.5,
      scorePerSecPerPoint: src.scorePerSecPerPoint != null ? src.scorePerSecPerPoint : 1.1,
      respawnSec: src.respawnSec != null ? src.respawnSec : 7,
      bulletStart: src.bulletStart != null ? src.bulletStart : 3,
      bulletMax: src.bulletMax != null ? src.bulletMax : 3,
      bulletRegenSec: src.bulletRegenSec != null ? src.bulletRegenSec : 4,
      medStart: src.medStart != null ? src.medStart : 1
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

  function spawnInRooms(ctx, agent, roomIds, idx) {
    var rid = roomIds[idx % roomIds.length];
    var rm = ctx.roomById ? ctx.roomById(rid) : null;
    if (rm && ctx.randIn) {
      var sp = ctx.randIn(rm);
      agent.x = sp[0];
      agent.y = sp[1];
    }
  }

  function setCaptureRoomLight(ctx, rid, on) {
    if (ctx.setRoomLit) ctx.setRoomLit(rid, !!on);
    if (ctx.G && ctx.G.litBase) ctx.G.litBase[rid] = !!on;
  }

  function resetCombatStats(agent, cfg) {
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
    agent.knife = agent.alien ? 1 : 0;
    agent.knifeCD = 0;
    agent._extHp = 2;
    agent._extHpMax = 2;
    agent._respawnT = 0;
    agent._bRegenT = cfg.bulletRegenSec;
  }

  function computePath(ctx, ax, ay, tx, ty) {
    var finder = (ctx && typeof ctx.findPath === 'function')
      ? ctx.findPath
      : (global.SKGeo && typeof global.SKGeo.astar === 'function' ? global.SKGeo.astar : null);
    return finder ? finder(ax, ay, tx, ty) : null;
  }

  function updateFacing(a, tx, ty) {
    var ang = Math.atan2(ty - a.y, tx - a.x);
    a._aimAng = ang;
    if (Math.abs(Math.cos(ang)) >= Math.abs(Math.sin(ang))) {
      a.dir = Math.cos(ang) >= 0 ? 'right' : 'left';
    } else {
      a.dir = Math.sin(ang) >= 0 ? 'down' : 'up';
    }
  }

  function pickTargetPoint(st, a) {
    var pts = st.points || [];
    if (!pts.length) return null;
    var myTeam = a.alien ? 'alien' : 'human';
    var best = null;
    var bestScore = 1e9;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      var d = Math.hypot(p.x - a.x, p.y - a.y);
      var needsCap = (p.owner !== myTeam) || p.contested;
      var sc = d + (needsCap ? 0 : 1000) + (p.contested ? -6 : 0) + (((a.i + i) % 3) * 1.4);
      if (sc < bestScore) {
        bestScore = sc;
        best = p;
      }
    }
    return best;
  }

  function init(ctx, opts) {
    var G = ctx.G;
    var M = ctx.M;
    var cfg = getCfg(ctx);
    var agents = (G && G.agents) ? G.agents : [];
    var teamSize = cfg.teamSize != null ? cfg.teamSize : 7;
    var wantActive = Math.min(agents.length, teamSize * 2); // 7v7 = 14
    var wantAliens = Math.floor(wantActive / 2);            // 7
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
      if (curAliens < wantAliens) {
        ag.alien = true;
        curAliens++;
      } else {
        ag.alien = false;
      }
    }

    var hIdx = 0;
    var aIdx = 0;
    for (var k = 0; k < agents.length; k++) {
      var a = agents[k];
      a.tasks = [];
      a.tIdx = 0;
      a.qual = 0;
      a.qualPending = 0;
      a._ctrlCap = 0;
      a._ctrlAimT = 0;
      a._ctrlPathT = 0;
      a._ctrlPtId = null;
      if (a._ctrlBench) {
        a.alive = false;
        a.downed = false;
        a.exiled = true;
        a.bodyGone = true;
        a.ghost = false;
        a.path = null;
        a.moving = false;
        a._respawnT = 0;
        continue;
      }
      resetCombatStats(a, cfg);
      if (a.alien && a.trait) a.trait.aggr = Math.max(a.trait.aggr || 0, 60);
      if (a.alien) {
        spawnInRooms(ctx, a, ALIEN_SPAWN_ROOMS, aIdx++);
      } else {
        spawnInRooms(ctx, a, HUMAN_SPAWN_ROOMS, hIdx++);
      }
    }

    if (G && G.me) {
      G.aimX = G.me.x + 1;
      G.aimY = G.me.y;
    }

    var ptRoomIds = cfg.points.slice();
    if (cfg.pointsRandom && M && Array.isArray(M.rooms) && M.rooms.length) {
      var allIds = [];
      for (var ri = 0; ri < M.rooms.length; ri++) {
        allIds.push(M.rooms[ri].id);
      }
      shuffleArr(allIds);
      ptRoomIds = allIds.slice(0, Math.min(cfg.pointCount || 3, allIds.length));
    }

    var points = [];
    var ptNames = [];
    for (var pIdx = 0; pIdx < ptRoomIds.length; pIdx++) {
      var rid = ptRoomIds[pIdx];
      var r = ctx.roomById ? ctx.roomById(rid) : null;
      var cx = r ? (r.rect[0] + r.rect[2] / 2) : 50;
      var cy = r ? (r.rect[1] + r.rect[3] / 2) : 50;
      var pos = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
      var rName = ctx.roomNameById ? ctx.roomNameById(rid) : rid;
      ptNames.push(rName);
      points.push({
        id: rid,
        name: rName,
        x: pos[0],
        y: pos[1],
        owner: null,
        cap: 0,
        contested: false,
        humN: 0,
        aliN: 0
      });
      setCaptureRoomLight(ctx, rid, false);
    }

    G.modeState = {
      timeLeft: cfg.durSec,
      humScore: 0,
      aliScore: 0,
      points: points
    };
    G.t = cfg.durSec;

    if (!G.simMode && ctx.banner) {
      ctx.banner('据点夺电（7v7）· 随机据点：' + ptNames.join(' / ') + ' · 先达 ' + cfg.winScore + ' 分胜', 4.0);
    }
  }

  function tick(ctx, dt) {
    var G = ctx.G;
    var st = G && G.modeState;
    if (!st || G.over) return;
    var cfg = getCfg(ctx);

    st.timeLeft = Math.max(0, st.timeLeft - dt);
    G.t = st.timeLeft;

    var agents = G.agents || [];
    for (var i = 0; i < agents.length; i++) {
      var a = agents[i];
      if (a._ctrlBench) continue;
      if (a.downed || !a.alive) {
        if (!(a._respawnT > 0)) a._respawnT = cfg.respawnSec;
        a._respawnT -= dt;
        if (a._respawnT <= 0) {
          if (G.drag === a.i) G.drag = null;
          a.draggedBy = null;
          if (ctx.respawnAgent) ctx.respawnAgent(a, a.alien ? 'warehouse' : 'ecosys');
          resetCombatStats(a, cfg);
          if (!G.spectMode && a === G.me) {
            G.aimX = a.x + 1;
            G.aimY = a.y;
            if (ctx.toast) ctx.toast('已复活返回战场！');
          }
        }
        continue;
      }

      a._respawnT = 0;
      if ((a.bullet | 0) < cfg.bulletMax) {
        a._bRegenT = (a._bRegenT != null ? a._bRegenT : cfg.bulletRegenSec) - dt;
        if (a._bRegenT <= 0) {
          a.bullet = (a.bullet | 0) + 1;
          a._bRegenT = cfg.bulletRegenSec;
        }
      } else {
        a._bRegenT = cfg.bulletRegenSec;
      }
    }

    var pts = st.points || [];
    for (var pIdx = 0; pIdx < pts.length; pIdx++) {
      var p = pts[pIdx];
      var humArr = [];
      var aliArr = [];
      for (var j = 0; j < agents.length; j++) {
        var ag = agents[j];
        if (!ag.alive || ag.downed || ag.detained) continue;
        if (Math.hypot(ag.x - p.x, ag.y - p.y) <= cfg.captureRadius) {
          if (ag.alien) aliArr.push(ag);
          else humArr.push(ag);
        }
      }

      p.humN = humArr.length;
      p.aliN = aliArr.length;

      if (p.humN > 0 && p.aliN > 0) {
        p.contested = true;
      } else {
        p.contested = false;
        if (p.humN > 0) {
          p.cap = Math.min(1, p.cap + dt / cfg.captureSec);
          if (p.cap >= 1 && p.owner !== 'human') {
            p.owner = 'human';
            setCaptureRoomLight(ctx, p.id, true);
            if (!G.simMode && ctx.banner) {
              ctx.banner('夺电队占领 ' + (p.name || p.id) + ' · 舱室亮灯！', 2.4);
            }
            if (ctx.logEvent) ctx.logEvent('ctrl_cap', { point: p.id, owner: 'human' });
            for (var h = 0; h < humArr.length; h++) {
              humArr[h]._ctrlCap = (humArr[h]._ctrlCap | 0) + 1;
              if (ctx.addStat) ctx.addStat(humArr[h], 10, null, 0);
            }
          }
        } else if (p.aliN > 0) {
          p.cap = Math.max(-1, p.cap - dt / cfg.captureSec);
          if (p.cap <= -1 && p.owner !== 'alien') {
            p.owner = 'alien';
            setCaptureRoomLight(ctx, p.id, false);
            if (!G.simMode && ctx.banner) {
              ctx.banner('破坏队夺取 ' + (p.name || p.id) + ' · 舱室熄灯！', 2.4);
            }
            if (ctx.logEvent) ctx.logEvent('ctrl_cap', { point: p.id, owner: 'alien' });
            for (var al = 0; al < aliArr.length; al++) {
              aliArr[al]._ctrlCap = (aliArr[al]._ctrlCap | 0) + 1;
              if (ctx.addStat) ctx.addStat(aliArr[al], 10, null, 0);
            }
          }
        }
      }

      if (p.owner === 'human') st.humScore += cfg.scorePerSecPerPoint * dt;
      else if (p.owner === 'alien') st.aliScore += cfg.scorePerSecPerPoint * dt;
    }
  }

  function onKill(ctx, killer, victim, cause) {
    if (!victim) return;
    var cfg = getCfg(ctx);
    victim._respawnT = cfg.respawnSec;
    victim.path = null;
    victim.moving = false;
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
    if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - dt);
    if ((a._aiKnifeCD || 0) > 0) a._aiKnifeCD = Math.max(0, a._aiKnifeCD - dt);

    // 1. 基座索敌交火（暗室视野衰减 + 统一射速/近战冷却）
    var inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
    var fireRange = inDark
      ? (prof.fireRangeDark != null ? prof.fireRangeDark : 5.2)
      : (prof.fireRangeLit != null ? prof.fireRangeLit : ENGAGE_RANGE);
    var res = B
      ? B.findNearestEnemy(ctx, a, fireRange, function (b) { return !!(ctx.isHostile && ctx.isHostile(a, b)); })
      : { tgt: null, dist: 1e9 };
    var tgt = res.tgt;
    var bd = res.dist;

    if (tgt && B) {
      B.engage(ctx, a, tgt, bd, {
        allowKnife: !!a.alien,
        knifeRange: prof.knifeRange != null ? prof.knifeRange : KNIFE_RANGE,
        knifeCD: prof.knifeCD != null ? prof.knifeCD : 0.8,
        fireRange: fireRange,
        fireCD: prof.fireCD != null ? prof.fireCD : 0.68
      });
    }

    // 2. 据点争夺：破坏队有刀且敌人贴近则短追，否则按基座防扎堆/避门走位前往占领点
    var chaseDist = prof.chaseDist != null ? prof.chaseDist : 3.6;
    if (tgt && a.alien && (a.knife | 0) > 0 && bd < chaseDist && (a.bullet | 0) <= 0) {
      if (B) B.pathTo(ctx, a, tgt.x, tgt.y, 0.45);
      else if (a._ctrlPathT <= 0 || !a.path || !a.path.length) {
        a._ctrlPathT = 0.45;
        a.path = computePath(ctx, a.x, a.y, tgt.x, tgt.y);
      }
      if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      return true;
    }

    var goal = pickTargetPoint(st, a);
    if (goal) {
      var dGoal = Math.hypot(goal.x - a.x, goal.y - a.y);
      var nearDoor = B ? (B.nearestDoor(G, a.x, a.y).dist < 1.35) : false;
      if (dGoal > cfg.captureRadius * 0.65 || nearDoor) {
        if (!a.path || !a.path.length || a._ctrlPathT <= 0 || a._ctrlPtId !== goal.id) {
          a._ctrlPtId = goal.id;
          a._ctrlPathT = 0.9 + Math.random() * 0.4;
          var spreadMul = prof.capSpreadMul != null ? prof.capSpreadMul : 0.38;
          var angOff = ((a.i * 137.5) % 360) * Math.PI / 180;
          var radOff = Math.min(1.5, cfg.captureRadius * spreadMul);
          var gx = goal.x + Math.cos(angOff) * radOff;
          var gy = goal.y + Math.sin(angOff) * radOff;
          var clamped = ctx.nearestFree ? ctx.nearestFree(gx, gy) : [gx, gy];
          if (B) B.pathTo(ctx, a, clamped[0], clamped[1], 0.45);
          else a.path = computePath(ctx, a.x, a.y, clamped[0], clamped[1]);
        }
        if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
      } else if (a.path && a.path.length && ctx.stepMove && ctx.moveSpeed) {
        ctx.stepMove(a, dt, ctx.moveSpeed(a));
      } else {
        a.moving = false;
      }
    }

    return true;
  }

  function isOver(ctx) {
    var st = ctx && ctx.G && ctx.G.modeState;
    if (!st) return null;
    var cfg = getCfg(ctx);
    if (st.humScore >= cfg.winScore) {
      return { humanWin: true, reason: '夺电队率先达到 ' + cfg.winScore + ' 分！' };
    }
    if (st.aliScore >= cfg.winScore) {
      return { humanWin: false, reason: '破坏队率先达到 ' + cfg.winScore + ' 分！' };
    }
    if (st.timeLeft <= 0) {
      return {
        humanWin: st.humScore >= st.aliScore,
        reason: '时间到 · 夺电 ' + Math.floor(st.humScore) + ' : ' + Math.floor(st.aliScore) + ' 破坏'
      };
    }
    return null;
  }

  function hudMeta(ctx) {
    var st = ctx && ctx.G && ctx.G.modeState;
    if (!st) return null;
    var cfg = getCfg(ctx);
    return {
      title: '据点夺电',
      timeLeft: Math.ceil(st.timeLeft || 0),
      humScore: Math.floor(st.humScore || 0),
      aliScore: Math.floor(st.aliScore || 0),
      winScore: cfg.winScore,
      points: (st.points || []).map(function (p) {
        return { id: p.id, name: p.name, owner: p.owner, cap: p.cap, contested: p.contested };
      }),
      text: '夺电 ' + Math.floor(st.humScore || 0) + ' : ' + Math.floor(st.aliScore || 0) + ' 破坏'
    };
  }

  function scoreMeta(ctx, a) {
    if (!a) return null;
    var caps = a._ctrlCap | 0;
    return {
      camp: a.alien ? '破坏队' : '夺电队',
      campCol: a.alien ? '#E0574F' : '#63E0A8',
      extra: caps > 0 ? ('占领' + caps) : ''
    };
  }

  function ownerColor(owner) {
    if (owner === 'human') return '#63E0A8';
    if (owner === 'alien') return '#E0574F';
    return '#8FA6C0';
  }

  function ownerFill(owner) {
    if (owner === 'human') return 'rgba(99,224,168,.14)';
    if (owner === 'alien') return 'rgba(224,87,79,.14)';
    return 'rgba(143,166,192,.08)';
  }

  function drawWorldOverlay(rc, st, cfg, T) {
    var c = rc.ctx;
    var pts = st.points || [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      var x = rc.SX(p.x);
      var y = rc.SY(p.y);
      var rPx = cfg.captureRadius * rc.VIEW.s;
      var col = ownerColor(p.owner);

      c.save();
      c.beginPath();
      c.arc(x, y, rPx, 0, Math.PI * 2);
      c.fillStyle = ownerFill(p.owner);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = p.contested
        ? 'rgba(240,198,116,' + (0.55 + 0.4 * Math.sin(T * 8)).toFixed(2) + ')'
        : col;
      c.stroke();

      // 占领进度弧
      if (Math.abs(p.cap) > 0.01) {
        var frac = Math.min(1, Math.abs(p.cap));
        c.beginPath();
        c.arc(x, y, Math.max(4, rPx - 4), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        c.lineWidth = 4.2;
        c.lineCap = 'round';
        c.strokeStyle = p.cap > 0 ? '#63E0A8' : '#E0574F';
        c.stroke();
      }

      // 中心信标
      c.beginPath();
      c.arc(x, y, Math.max(3, 0.28 * rc.VIEW.s), 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();

      // 房间标签 + 争夺状态
      var rName = rc.roomNameById ? rc.roomNameById(p.id) : (p.name || p.id);
      var tag = p.contested
        ? (rName + ' · 争夺中')
        : (rName + (p.owner === 'human' ? ' · 亮灯' : (p.owner === 'alien' ? ' · 熄灯' : ' · 中立')));
      c.font = '600 12px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(8,12,18,.88)';
      c.strokeText(tag, x, y - rPx - 12);
      c.fillStyle = p.contested ? '#F0C674' : col;
      c.fillText(tag, x, y - rPx - 12);
      c.restore();
    }
  }

  function drawHudOverlay(rc, st, cfg, T) {
    var G = rc.G;
    var c = rc.ctx;
    var cw = (c.canvas && c.canvas.clientWidth) || global.innerWidth || 960;
    var w = Math.min(368, Math.max(250, cw - 260));
    var h = 50;
    var x0 = (cw - w) / 2;
    var y0 = (G.dev || G.spectMode) ? 98 : 12;

    var humS = Math.floor(st.humScore || 0);
    var aliS = Math.floor(st.aliScore || 0);
    var winS = Math.max(1, cfg.winScore);

    c.save();
    c.fillStyle = 'rgba(8,12,18,.84)';
    c.strokeStyle = 'rgba(143,166,192,.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(x0, y0, w, h, 10);
    c.fill();
    c.stroke();

    // 顶部比分栏
    c.font = '700 12.5px system-ui';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = '#63E0A8';
    c.fillText('夺电 ' + humS, x0 + 12, y0 + 14);

    c.textAlign = 'right';
    c.fillStyle = '#E0574F';
    c.fillText(aliS + ' 破坏', x0 + w - 12, y0 + 14);

    c.textAlign = 'center';
    c.fillStyle = '#DDE3EC';
    c.font = '600 11.5px system-ui';
    c.fillText(Math.max(0, Math.ceil(st.timeLeft || 0)) + 's · /' + winS, x0 + w / 2, y0 + 14);

    // 双方比分进度条（从两侧向中间）
    var barW = w - 24;
    var bx = x0 + 12;
    var by = y0 + 24;
    c.fillStyle = 'rgba(34,42,54,.95)';
    c.fillRect(bx, by, barW, 4);
    var hFill = Math.min(0.5, (st.humScore || 0) / winS * 0.5) * barW;
    var aFill = Math.min(0.5, (st.aliScore || 0) / winS * 0.5) * barW;
    if (hFill > 0) {
      c.fillStyle = '#63E0A8';
      c.fillRect(bx, by, hFill, 4);
    }
    if (aFill > 0) {
      c.fillStyle = '#E0574F';
      c.fillRect(bx + barW - aFill, by, aFill, 4);
    }

    // 底部 3 个据点微缩状态胶囊
    var pts = st.points || [];
    var n = pts.length || 1;
    var gap = 6;
    var pw = (barW - gap * (n - 1)) / n;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      var px = bx + i * (pw + gap);
      var py = y0 + 32;
      var col = ownerColor(p.owner);
      c.fillStyle = p.contested
        ? 'rgba(240,198,116,.20)'
        : (p.owner === 'human' ? 'rgba(99,224,168,.16)' : (p.owner === 'alien' ? 'rgba(224,87,79,.16)' : 'rgba(255,255,255,.05)'));
      c.strokeStyle = p.contested
        ? 'rgba(240,198,116,' + (0.6 + 0.35 * Math.sin(T * 8)).toFixed(2) + ')'
        : col;
      c.lineWidth = 1;
      c.beginPath();
      c.roundRect(px, py, pw, 14, 4);
      c.fill();
      c.stroke();

      var nm = rc.roomNameById ? rc.roomNameById(p.id) : (p.name || p.id);
      if (nm.length > 4) nm = nm.slice(0, 4);
      c.font = '600 10px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = p.contested ? '#F0C674' : col;
      c.fillText(p.contested ? (nm + '!') : nm, px + pw / 2, py + 7);
    }

    // 玩家倒地复活倒计时提示
    if (!G.spectMode && G.me && (G.me.downed || !G.me.alive) && (G.me._respawnT || 0) > 0) {
      var ch = (c.canvas && c.canvas.clientHeight) || global.innerHeight || 720;
      var rx = cw / 2;
      var ry = ch - 92;
      c.fillStyle = 'rgba(8,12,18,.86)';
      c.strokeStyle = 'rgba(240,198,116,.65)';
      c.beginPath();
      c.roundRect(rx - 90, ry - 14, 180, 28, 8);
      c.fill();
      c.stroke();
      c.font = '600 12px system-ui';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#F0C674';
      c.fillText('复活倒计时 ' + Math.ceil(G.me._respawnT) + 's', rx, ry);
    }

    c.restore();
  }

  function drawOverlay(rc, phase, T) {
    var st = rc && rc.G && rc.G.modeState;
    if (!st) return;
    var cfg = getCfg(null);
    if (phase === 'world') drawWorldOverlay(rc, st, cfg, T || 0);
    else if (phase === 'hud') drawHudOverlay(rc, st, cfg, T || 0);
  }

  global.SKModes.register('control', {
    noMeeting: true,
    init: init,
    tick: tick,
    onKill: onKill,
    aiTick: aiTick,
    isOver: isOver,
    hudMeta: hudMeta,
    scoreMeta: scoreMeta,
    drawOverlay: drawOverlay
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKModes · Escape Mode（黑夜逃生模式）
 * -------------------------------------------------------------
 * 规则：全船强制断电（保留底图灯带微光），2 名猎手（桥接室出生）
 *       猎杀船员；船员合上随机应急电闸即可开启随机逃生门撤离。
 * 数值真源：SKSanity.MODES_EXT.escape
 * 依赖：js/modes/registry.js (window.SKModes)
 * ============================================================= */
(function (global) {
  'use strict';

  var BREAKER_USE_RADIUS = 2.2;
  var BREAKER_INTERACT_BOOST = 1.5;
  var HUNTER_SIGHT_RADIUS = 8.0;
  var HUNTER_KNIFE_RADIUS = 1.8;
  var HUNTER_STUN_SEC = 3.0;
  var SURVIVOR_FLEE_RADIUS = 6.0;
  var SURVIVOR_SHOOT_RADIUS = 4.5;

  function getCfg(ctx) {
    var sanity = global.SKSanity;
    return (ctx && ctx.cfg) || (sanity && sanity.MODES_EXT && sanity.MODES_EXT.escape) || {};
  }

  function shuffle(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /* 优先经 SKMaps.roomByTag 解析语义舱室，未命中时回退 ctx.roomById */
  function resolveRoom(ctx, tagOrId) {
    if (!tagOrId) return null;
    if (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') {
      var byTag = global.SKMaps.roomByTag(tagOrId);
      if (byTag) return byTag;
    }
    return (ctx && ctx.roomById) ? ctx.roomById(tagOrId) : null;
  }

  function pickRoomSpot(ctx, rid) {
    var rm = resolveRoom(ctx, rid);
    if (!rm) return null;
    var cx = rm.rect[0] + rm.rect[2] * 0.5;
    var cy = rm.rect[1] + rm.rect[3] * 0.5;
    var p = ctx.nearestFree(cx, cy);
    if (p && ctx.free(p[0], p[1]) && ctx.roomIdAt(p[0], p[1]) === rm.id) {
      return [+p[0].toFixed(2), +p[1].toFixed(2)];
    }
    var rp = ctx.randIn(rm);
    return [+rp[0].toFixed(2), +rp[1].toFixed(2)];
  }

  function findPathPts(ctx, sx, sy, tx, ty) {
    var fn = (ctx && ctx.findPath) || (global.SKGeo && global.SKGeo.astar);
    return fn ? fn(sx, sy, tx, ty) : null;
  }

  function moveToward(ctx, a, tx, ty, speed, dt) {
    var d = Math.hypot(tx - a.x, ty - a.y);
    if (d <= 0.25) {
      a.path = null;
      a.moving = false;
      return true;
    }
    var B = global.SKBotBase;
    if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dt, tx, ty)) return false;
    if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
    a._escPathT = Math.max(0, (a._escPathT || 0) - dt);
    var tgtChanged = a._escGoalX == null || Math.hypot(tx - a._escGoalX, ty - a._escGoalY) > 1.0;
    if (!a.path || !a.path.length || a._escPathT <= 0 || tgtChanged) {
      a._escPathT = 0.5 + Math.random() * 0.2;
      a._escGoalX = tx;
      a._escGoalY = ty;
      var p = findPathPts(ctx, a.x, a.y, tx, ty);
      if (p && p.length) {
        a.path = p;
      } else if (d < 2.2 && ctx.losNow(a.x, a.y, tx, ty)) {
        a.path = [[tx, ty]];
      }
    }
    if (a.path && a.path.length) {
      ctx.stepMove(a, dt, speed);
    } else {
      a.moving = false;
    }
    return false;
  }

  function isEligibleSurvivor(a) {
    return !!(a && !a.alien && a.alive && !a.downed && !a.detained && !a._escaped);
  }

  function completeBreaker(ctx, st, b) {
    if (!b || b.done) return;
    var cfg = getCfg(ctx);
    var holdSec = cfg.breakerHoldSec || 4.5;
    b.prog = holdSec;
    b.done = true;
    st.breakersDone = (st.breakersDone | 0) + 1;
    st.flashT = 0.75;

    for (var i = 0; i < ctx.G.agents.length; i++) {
      var ag = ctx.G.agents[i];
      if (!isEligibleSurvivor(ag)) continue;
      if (Math.hypot(ag.x - b.x, ag.y - b.y) <= BREAKER_USE_RADIUS + 0.5) {
        ctx.addStat(ag, 8, 'task', 1);
      }
    }

    var rName = ctx.roomNameById(b.room);
    var exitName = (st.exitPt && ctx.roomNameById) ? ctx.roomNameById(st.exitPt.room) : '逃生门';
    if (!st.exitOpen && st.breakersDone >= st.breakerNeed) {
      st.exitOpen = true;
      if (!ctx.G.simMode) {
        ctx.banner('应急电闸已合上 ' + st.breakersDone + '/' + st.breakerNeed + ' · ' + exitName + '逃生门已开启！', 4.0);
      }
    } else if (!ctx.G.simMode) {
      ctx.banner(rName + ' 应急电闸已合上（' + st.breakersDone + '/' + st.breakerNeed + '）', 2.8);
    }
    ctx.logEvent('escape_breaker', { room: b.room, done: st.breakersDone, need: st.breakerNeed });
  }

  function escapeAgent(ctx, st, a) {
    if (!isEligibleSurvivor(a)) return false;
    a._escaped = true;
    a.alive = false;
    a.exiled = true;
    a.bodyGone = true;
    a.ghost = false;
    a.path = null;
    a.moving = false;
    st.escapedCount = (st.escapedCount | 0) + 1;
    ctx.addStat(a, 12, 'task', 1);
    ctx.logEvent('escape_exit', { actor: a.i, escaped: st.escapedCount });
    if (!ctx.G.simMode) {
      if (a === ctx.G.me) ctx.toast('已成功从逃生门撤离！');
      else ctx.toast(a.name + ' 已通过逃生门撤离（累计 ' + st.escapedCount + ' 人）');
    }
    return true;
  }

  function pickFleeSpot(ctx, a, threat) {
    var dx = a.x - threat.x;
    var dy = a.y - threat.y;
    var baseAng = Math.hypot(dx, dy) > 0.05 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
    var curD = Math.hypot(dx, dy);
    var offsets = [0, 0.7, -0.7, 1.4, -1.4, Math.PI];
    var best = null;
    var bestDist = curD;
    for (var i = 0; i < offsets.length; i++) {
      var ang = baseAng + offsets[i];
      var cand = ctx.nearestFree(a.x + Math.cos(ang) * 5.0, a.y + Math.sin(ang) * 5.0);
      if (!cand || !ctx.free(cand[0], cand[1])) continue;
      var dThreat = Math.hypot(cand[0] - threat.x, cand[1] - threat.y);
      if (dThreat > bestDist) {
        bestDist = dThreat;
        best = cand;
      }
    }
    if (best) return best;

    var rooms = ctx.M.rooms;
    var farPt = null;
    var farD = -1;
    for (var r = 0; r < rooms.length; r++) {
      var rm = rooms[r];
      var rc = [rm.rect[0] + rm.rect[2] * 0.5, rm.rect[1] + rm.rect[3] * 0.5];
      var rd = Math.hypot(rc[0] - threat.x, rc[1] - threat.y);
      if (rd > farD) {
        farD = rd;
        farPt = ctx.nearestFree(rc[0], rc[1]);
      }
    }
    return farPt;
  }

  function drawWorldBeacon(ctx, x, y, radPx, strokeCol, fillCol, lineW) {
    ctx.save();
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.arc(x, y, radPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lineW || 2;
    ctx.beginPath();
    ctx.arc(x, y, radPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function safeRoundRect(c, x, y, w, h, r) {
    var cut = Math.min(5, Math.abs(w) * 0.22, Math.abs(h) * 0.22);
    c.moveTo(x + cut, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w, y + h - cut);
    c.lineTo(x + w - cut, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y + cut);
    c.closePath();
  }

  function drawHudLabel(ctx, text, x, y, fg, borderCol) {
    ctx.save();
    ctx.font = '600 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(8,11,16,.84)';
    ctx.beginPath();
    safeRoundRect(ctx, x - w / 2, y - 9, w, 18, 5);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawMiniLabel(c, text, lx, ly, col, mc) {
    c.save();
    c.font = '700 9px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    var tw = c.measureText(text).width;
    var minX = mc.x + tw * 0.5 + 2;
    var maxX = mc.x + mc.w - tw * 0.5 - 2;
    var cx = minX <= maxX ? Math.max(minX, Math.min(maxX, lx)) : (mc.x + mc.w * 0.5);
    var cy = Math.max(mc.y + 6, Math.min(mc.y + mc.mh - 6, ly));
    c.lineWidth = 2.6;
    c.strokeStyle = 'rgba(6,10,16,.92)';
    c.strokeText(text, cx, cy);
    c.fillStyle = col;
    c.fillText(text, cx, cy);
    c.restore();
  }

  function getHudViewport(c) {
    var vw = (c.canvas && c.canvas.clientWidth) || global.innerWidth || 1280;
    var vh = (c.canvas && c.canvas.clientHeight) || global.innerHeight || 800;
    return { vw: vw, vh: vh };
  }

  function drawObjectiveIndicator(c, opts) {
    var tx = opts.tx;
    var ty = opts.ty;
    var vw = opts.vw;
    var vh = opts.vh;
    var label = opts.label;
    var col = opts.col;
    var borderCol = opts.borderCol;
    var bgCol = opts.bgCol || 'rgba(8,12,18,.9)';
    var pulse = opts.pulse != null ? opts.pulse : 1;
    var floatY = opts.floatY;
    var avoidRect = opts.avoidRect;

    var edgePad = 48;
    var onScreen = tx >= edgePad && tx <= vw - edgePad && ty >= edgePad && ty <= vh - edgePad;

    c.save();
    c.font = '700 11.5px system-ui';
    var tw = c.measureText(label).width;
    var pw = tw + 18;
    var ph = 22;

    if (onScreen) {
      var fy = floatY != null ? floatY : (ty - 30);
      var fx = Math.max(12 + pw * 0.5, Math.min(vw - 12 - pw * 0.5, tx));
      fy = Math.max(14 + ph * 0.5, Math.min(vh - 14 - ph * 0.5, fy));

      c.fillStyle = bgCol;
      c.beginPath();
      safeRoundRect(c, fx - pw * 0.5, fy - ph * 0.5, pw, ph, 11);
      c.fill();
      c.strokeStyle = borderCol;
      c.lineWidth = 1.4;
      c.stroke();

      // 小型向下指向箭头
      var ax = Math.max(fx - pw * 0.5 + 8, Math.min(fx + pw * 0.5 - 8, tx));
      var ay = fy + ph * 0.5;
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(ax, ay + 6);
      c.lineTo(ax - 4.5, ay);
      c.lineTo(ax + 4.5, ay);
      c.closePath();
      c.fill();

      c.fillStyle = col;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, fx, fy + 0.5);
      c.restore();
      return { x: fx, y: fy, w: pw, h: ph };
    }

    var cx = vw * 0.5;
    var cy = vh * 0.5;
    var dx = tx - cx;
    var dy = ty - cy;
    var ang = Math.atan2(dy, dx);
    var tScale = Math.min(
      Math.abs(dx) > 1e-4 ? ((dx > 0 ? vw - edgePad : edgePad) - cx) / dx : 1e9,
      Math.abs(dy) > 1e-4 ? ((dy > 0 ? vh - edgePad : edgePad) - cy) / dy : 1e9
    );
    var axPos = cx + dx * tScale;
    var ayPos = cy + dy * tScale;

    // 若与已绘制边缘标牌碰撞，向屏幕内沿切线/垂直方向错开
    var pillDist = 20;
    var px = axPos - Math.cos(ang) * pillDist;
    var py = ayPos - Math.sin(ang) * pillDist;
    px = Math.max(12 + pw * 0.5, Math.min(vw - 12 - pw * 0.5, px));
    py = Math.max(14 + ph * 0.5, Math.min(vh - 14 - ph * 0.5, py));

    if (avoidRect && Math.abs(px - avoidRect.x) < (pw + avoidRect.w) * 0.5 + 6 && Math.abs(py - avoidRect.y) < ph + 8) {
      var shift = py > cy ? -(ph + 10) : (ph + 10);
      py = Math.max(14 + ph * 0.5, Math.min(vh - 14 - ph * 0.5, py + shift));
      ayPos = Math.max(edgePad, Math.min(vh - edgePad, ayPos + shift));
    }

    // 边缘脉冲底圈 + 方向箭头
    c.save();
    c.translate(axPos, ayPos);
    c.rotate(ang);
    c.globalAlpha = 0.72 + 0.28 * pulse;
    c.fillStyle = col;
    c.strokeStyle = 'rgba(6,10,16,.9)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(-5, -6.5);
    c.lineTo(-2, 0);
    c.lineTo(-5, 6.5);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // 距离药丸
    c.fillStyle = bgCol;
    c.beginPath();
    safeRoundRect(c, px - pw * 0.5, py - ph * 0.5, pw, ph, 11);
    c.fill();
    c.strokeStyle = borderCol;
    c.lineWidth = 1.4;
    c.stroke();
    c.fillStyle = col;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, px, py + 0.5);
    c.restore();
    return { x: px, y: py, w: pw, h: ph };
  }

  global.SKModes.register('escape', {
    noMeeting: true,

    init: function (ctx) {
      var G = ctx.G;
      var M = ctx.M;
      var cfg = getCfg(ctx);

      G.lightState = 2;
      G.corrLit = false;
      G.blackout = true;
      M.rooms.forEach(function (r) { ctx.setRoomLit(r.id, false); });

      var wantHunters = Math.max(1, Math.min(G.agents.length - 1, cfg.hunterCount || 2));
      var hunters = new Set();
      if (G.me && G.me.alien) hunters.add(G.me.i);

      var existingAliens = shuffle(G.agents.filter(function (a) {
        return a.alien && (!G.me || a !== G.me);
      }));
      for (var i = 0; i < existingAliens.length && hunters.size < wantHunters; i++) {
        hunters.add(existingAliens[i].i);
      }

      var pool = shuffle(G.agents.filter(function (a) {
        return !hunters.has(a.i) && (!G.me || a !== G.me);
      }));
      for (var j = 0; j < pool.length && hunters.size < wantHunters; j++) {
        hunters.add(pool[j].i);
      }

      var br = resolveRoom(ctx, 'bridge') || M.rooms[0];
      var brId = br ? br.id : 'bridge';
      var otherRooms = shuffle(M.rooms.filter(function (r) { return r.id !== brId; }));
      if (!otherRooms.length) otherRooms = M.rooms.slice();
      var survIdx = 0;

      var bulletStart = cfg.survivorBulletStart != null ? cfg.survivorBulletStart : 1;
      var medStart = cfg.survivorMedStart != null ? cfg.survivorMedStart : 1;

      for (var k = 0; k < G.agents.length; k++) {
        var a = G.agents[k];
        var isHunter = hunters.has(a.i);
        a.alive = true;
        a.downed = false;
        a.exiled = false;
        a.bodyGone = false;
        a.ghost = false;
        a.detained = false;
        a.detainedT = 0;
        a.stunT = 0;
        a.path = null;
        a.moving = false;
        a.doing = 0;
        a._doing = null;
        a.tasks = [];
        a.tIdx = 0;
        a.qual = 0;
        a.qualPending = 0;
        a._escaped = false;
        a._escPathT = 0;
        a._escPatrolIdx = k;
        a._escLastSeen = null;

        if (isHunter) {
          a.alien = true;
          a.knife = 1;
          a.knifeCD = 0;
          a.bullet = 0;
          a.medkit = 0;
          a._extHp = 2;
          a._extHpMax = 2;
          var hSpot = ctx.randIn(br);
          a.x = hSpot[0];
          a.y = hSpot[1];
        } else {
          a.alien = false;
          a.knife = 0;
          a.knifeCD = 0;
          a.bullet = bulletStart;
          a.medkit = medStart;
          a._extHp = 1;
          a._extHpMax = 1;
          var rm = otherRooms[survIdx % otherRooms.length];
          survIdx++;
          var sSpot = ctx.randIn(rm);
          a.x = sSpot[0];
          a.y = sSpot[1];
          if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
            global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
          }
        }
      }

      if (G.me) {
        G.aimX = G.me.x + 1;
        G.aimY = G.me.y;
      }

      var nonBridgeRooms = [];
      for (var ri = 0; ri < M.rooms.length; ri++) {
        if (M.rooms[ri].id !== brId) nonBridgeRooms.push(M.rooms[ri].id);
      }
      var exitRoomId = (!cfg.exitRoom || cfg.exitRoom === 'random')
        ? (nonBridgeRooms.length ? nonBridgeRooms[Math.floor(Math.random() * nonBridgeRooms.length)] : 'transit')
        : cfg.exitRoom;
      var exitCoord = pickRoomSpot(ctx, exitRoomId) || [79, 59];

      var bRooms;
      if (cfg.breakerRoomsRandom && nonBridgeRooms.length) {
        var bPool = [];
        for (var bi = 0; bi < nonBridgeRooms.length; bi++) {
          if (nonBridgeRooms[bi] !== exitRoomId) bPool.push(nonBridgeRooms[bi]);
        }
        bRooms = shuffle(bPool).slice(0, Math.min(3, bPool.length));
      } else {
        bRooms = Array.isArray(cfg.breakerRooms) && cfg.breakerRooms.length
          ? cfg.breakerRooms
          : ['power', 'cam', 'engine'];
      }
      var breakers = [];
      for (var b = 0; b < bRooms.length; b++) {
        var rid = bRooms[b];
        var bPt = pickRoomSpot(ctx, rid);
        if (!bPt) continue;
        breakers.push({
          id: 'brk_' + rid,
          room: rid,
          x: bPt[0],
          y: bPt[1],
          prog: 0,
          done: false
        });
      }

      var durSec = cfg.durSec || 150;

      G.modeState = {
        durSec: durSec,
        timeLeft: durSec,
        breakers: breakers,
        breakersDone: 0,
        breakerNeed: cfg.breakerNeed || 2,
        exitPt: { room: exitRoomId, x: exitCoord[0], y: exitCoord[1] },
        exitOpen: false,
        escapedCount: 0,
        flashT: 0
      };
      G.t = durSec;

      if (!G.simMode) {
        var exitRmName = ctx.roomNameById ? ctx.roomNameById(exitRoomId) : exitRoomId;
        ctx.banner('全船断电灯带微光 · 合上 ' + G.modeState.breakerNeed + ' 处应急电闸开启「' + exitRmName + '」逃生门！', 4.5);
      }
    },

    tick: function (ctx, dt) {
      var G = ctx.G;
      var M = ctx.M;
      var st = G.modeState;
      if (!st) return;
      var cfg = getCfg(ctx);

      st.timeLeft = Math.max(0, (st.timeLeft != null ? st.timeLeft : (cfg.durSec || 150)) - dt);
      G.t = st.timeLeft;
      if (st.flashT > 0) st.flashT = Math.max(0, st.flashT - dt);

      G.lightState = 2;
      G.corrLit = false;
      for (var r = 0; r < M.rooms.length; r++) {
        if (G.lit[M.rooms[r].id]) ctx.setRoomLit(M.rooms[r].id, false);
      }

      var hunterCD = cfg.hunterKnifeCD != null ? cfg.hunterKnifeCD : 2.0;
      for (var i = 0; i < G.agents.length; i++) {
        var a = G.agents[i];
        if (!a.alive) continue;
        if (!a.alien) {
          if (!a.downed && !a._escaped && global.SKWeaponEcon && typeof global.SKWeaponEcon.tickReload === 'function') {
            global.SKWeaponEcon.tickReload(G, a, dt);
          }
          continue;
        }
        if ((a.knife | 0) < 1) {
          if (!(a.knifeCD > 0)) a.knifeCD = hunterCD;
          else if (a.knifeCD > hunterCD) a.knifeCD = hunterCD;
        }
      }

      var holdSec = cfg.breakerHoldSec || 4.5;
      for (var b = 0; b < st.breakers.length; b++) {
        var brk = st.breakers[b];
        if (brk.done) continue;
        var charging = false;
        for (var j = 0; j < G.agents.length; j++) {
          var s = G.agents[j];
          if (!isEligibleSurvivor(s)) continue;
          if (Math.hypot(s.x - brk.x, s.y - brk.y) <= BREAKER_USE_RADIUS) {
            charging = true;
            break;
          }
        }
        if (charging) {
          brk.prog += dt;
          if (brk.prog >= holdSec) {
            completeBreaker(ctx, st, brk);
          }
        }
      }

      if (st.exitOpen && st.exitPt) {
        var exitR = cfg.exitRadius || 3.2;
        for (var e = 0; e < G.agents.length; e++) {
          var sv = G.agents[e];
          if (!isEligibleSurvivor(sv)) continue;
          if (Math.hypot(sv.x - st.exitPt.x, sv.y - st.exitPt.y) <= exitR) {
            escapeAgent(ctx, st, sv);
          }
        }
      }
    },

    collectInteractions: function (ctx, me, out) {
      var st = ctx && ctx.G && ctx.G.modeState;
      if (!st || !Array.isArray(out) || !isEligibleSurvivor(me)) return;
      var cfg = getCfg(ctx);
      var holdSec = cfg.breakerHoldSec || 4.5;

      for (var i = 0; i < st.breakers.length; i++) {
        var brk = st.breakers[i];
        if (brk.done) continue;
        if (Math.hypot(me.x - brk.x, me.y - brk.y) < BREAKER_USE_RADIUS) {
          (function (targetBrk) {
            var pct = Math.min(100, Math.round((targetBrk.prog / holdSec) * 100));
            out.push({
              id: 'esc-breaker-' + targetBrk.room,
              x: targetBrk.x,
              y: targetBrk.y,
              short: '合上应急电闸',
              pill: '[E] 合上应急电闸 (' + pct + '%)',
              accent: 'rgba(237,187,99,.88)',
              fg: SKPal.sandBright,
              run: function () {
                if (targetBrk.done) return;
                targetBrk.prog += BREAKER_INTERACT_BOOST;
                if (targetBrk.prog >= holdSec) {
                  completeBreaker(ctx, st, targetBrk);
                } else if (!ctx.G.simMode) {
                  ctx.toast('推进合闸进度（' + Math.min(99, Math.round((targetBrk.prog / holdSec) * 100)) + '%）');
                }
              }
            });
          })(brk);
        }
      }

      if (st.exitOpen && st.exitPt) {
        var exitR = cfg.exitRadius || 3.2;
        if (Math.hypot(me.x - st.exitPt.x, me.y - st.exitPt.y) <= exitR + 0.6) {
          out.push({
            id: 'esc-exit',
            x: st.exitPt.x,
            y: st.exitPt.y,
            short: '进入逃生门撤离',
            pill: '[E] 进入逃生门撤离',
            accent: 'rgba(143,168,107,.92)',
            fg: SKPal.greenBright,
            run: function () { escapeAgent(ctx, st, me); }
          });
        }
      }
    },

    onKill: function (ctx, killer, victim, cause) {
      if (!victim) return;
      if (cause === 'shot' && victim.alien) {
        victim.stunT = HUNTER_STUN_SEC;
        victim.downed = false;
        victim.downAt = 0;
        victim._knockDownT = 0;
        victim.alive = true;
        victim.path = null;
        victim.moving = false;
        victim._extHp = victim._extHpMax || 2;
        if (ctx.pushDmgPopup) ctx.pushDmgPopup(victim, '击晕 ' + HUNTER_STUN_SEC + 's!', { crit: true, color: SKPal.sand });
        if (!ctx.G.simMode) {
          if (victim === ctx.G.me) ctx.toast('被子弹击晕 ' + HUNTER_STUN_SEC + ' 秒！');
          else if (killer === ctx.G.me) ctx.toast('击晕猎手 ' + victim.name + ' ' + HUNTER_STUN_SEC + ' 秒！');
        }
        return;
      }
      if (cause === 'knife' && !victim.alien) {
        victim.downed = true;
      }
    },

    aiTick: function (ctx, a, dt) {
      var G = ctx.G;
      var st = G.modeState;
      if (!a || !st) return true;
      if (!a.alive || a.downed || a.detained || a._escaped) {
        a.moving = false;
        a.path = null;
        return true;
      }
      if ((a.stunT || 0) > 0) {
        a.moving = false;
        a.path = null;
        return true;
      }

      var cfg = getCfg(ctx);
      var B = global.SKBotBase;
      /* _aiFireCD 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */
      if ((a._aiKnifeCD || 0) > 0) a._aiKnifeCD = Math.max(0, a._aiKnifeCD - dt);

      if (a.alien) {
        var hp = B ? B.profile('escape', 'hunter') : {};
        var hSpeed = ctx.moveSpeed(a) * (cfg.hunterSpeedMul || 1.12);
        var hSight = hp.sightRange != null ? hp.sightRange : HUNTER_SIGHT_RADIUS;
        var scan = B
          ? B.findNearestEnemy(ctx, a, hSight, isEligibleSurvivor)
          : { tgt: null, dist: 1e9 };
        var tgt = scan.tgt;
        var bestD = scan.dist;

        if (tgt) {
          a._escLastSeen = { x: tgt.x, y: tgt.y, t: hp.memorySec != null ? hp.memorySec : 4.0 };
          var acted = B ? B.engage(ctx, a, tgt, bestD, {
            allowKnife: true,
            knifeRange: hp.knifeRange != null ? hp.knifeRange : HUNTER_KNIFE_RADIUS,
            knifeCD: hp.knifeCD != null ? hp.knifeCD : 0.9,
            fireRange: 0
          }) : 'none';
          if (acted === 'knife') return true;
          moveToward(ctx, a, tgt.x, tgt.y, hSpeed, dt);
          return true;
        }

        if (a._escLastSeen && a._escLastSeen.t > 0) {
          a._escLastSeen.t -= dt;
          if (Math.hypot(a._escLastSeen.x - a.x, a._escLastSeen.y - a.y) <= 0.8) {
            a._escLastSeen = null;
          } else {
            moveToward(ctx, a, a._escLastSeen.x, a._escLastSeen.y, hSpeed, dt);
            return true;
          }
        }

        var patrolPts = [];
        for (var b = 0; b < st.breakers.length; b++) {
          if (!st.breakers[b].done) patrolPts.push(st.breakers[b]);
        }
        if (st.exitPt) patrolPts.push(st.exitPt);
        if (!patrolPts.length) patrolPts = st.breakers.slice();

        if (patrolPts.length) {
          var idx = ((a._escPatrolIdx | 0) % patrolPts.length + patrolPts.length) % patrolPts.length;
          var wp = patrolPts[idx];
          if (Math.hypot(wp.x - a.x, wp.y - a.y) <= 1.6) {
            a._escPatrolIdx = (idx + 1) % patrolPts.length;
            a.path = null;
            wp = patrolPts[a._escPatrolIdx];
          }
          moveToward(ctx, a, wp.x, wp.y, hSpeed, dt);
        }
        return true;
      }

      // Survivor AI（复用 SKBotBase + AI_PROFILES.escape.survivor）
      var sp = B ? B.profile('escape', 'survivor') : {};
      var fleeRange = sp.fleeRange != null ? sp.fleeRange : SURVIVOR_FLEE_RADIUS;
      var shootRange = sp.shootRange != null ? sp.shootRange : SURVIVOR_SHOOT_RADIUS;
      var tScan = B
        ? B.findNearestEnemy(ctx, a, fleeRange, function (h) { return !!(h.alien && (h.stunT || 0) <= 0); })
        : { tgt: null, dist: 1e9 };
      var threat = tScan.tgt;
      var threatD = tScan.dist;

      var sSpeed = ctx.moveSpeed(a);
      if (threat) {
        if (B && B.manageWeaponState) B.manageWeaponState(ctx, a, threat, threatD);
        var covBlocked = !!(B && B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, threat.x, threat.y, null, ctx.M));
        if (B && !covBlocked && a._covPhase !== 'duck') {
          B.engage(ctx, a, threat, threatD, {
            allowKnife: false,
            fireRange: shootRange,
            fireCD: sp.fireCD != null ? sp.fireCD : 0.75
          });
        }
        /* 中远距持枪且非紧急撤离贴脸时接入四级掩体战术；极近距贴脸或无弹则优先逃生拉扯 */
        var hasAmmo = ((a._rifleMag | 0) > 0 || (a._pistolAmmo | 0) > 0 || (a.bullet | 0) > 0);
        if (B && B.tickCoverCombat && hasAmmo && threatD >= 3.2 && threatD <= shootRange + 1.5 && !(st.exitOpen && st.exitPt && Math.hypot(st.exitPt.x - a.x, st.exitPt.y - a.y) < 5.5)) {
          var escAnchor = (st.exitOpen && st.exitPt) ? { x: st.exitPt.x, y: st.exitPt.y, maxR: 8.5 } : null;
          var covRes = B.tickCoverCombat(ctx, a, dt, threat, {
            anchor: escAnchor,
            maxDist: 5.5,
            allowRetreat: true,
            preferHalfCover: true
          });
          if (covRes && covRes.handled) return true;
        }
        var fleePt = pickFleeSpot(ctx, a, threat);
        if (fleePt) moveToward(ctx, a, fleePt[0], fleePt[1], sSpeed, dt);
        return true;
      }

      if (st.exitOpen && st.exitPt) {
        moveToward(ctx, a, st.exitPt.x, st.exitPt.y, sSpeed, dt);
        return true;
      }

      var nearBrk = null;
      var nearBrkD = 1e9;
      for (var k = 0; k < st.breakers.length; k++) {
        var brk = st.breakers[k];
        if (brk.done) continue;
        var bd = Math.hypot(brk.x - a.x, brk.y - a.y);
        if (bd < nearBrkD) {
          nearBrkD = bd;
          nearBrk = brk;
        }
      }
      if (nearBrk) {
        if (nearBrkD > 1.35) {
          moveToward(ctx, a, nearBrk.x, nearBrk.y, sSpeed, dt);
        } else {
          a.path = null;
          a.moving = false;
        }
      } else if (st.exitPt) {
        moveToward(ctx, a, st.exitPt.x, st.exitPt.y, sSpeed, dt);
      }
      return true;
    },

    isOver: function (ctx) {
      var G = ctx.G;
      var st = G.modeState || {};
      var activeSurvivors = G.agents.filter(function (a) {
        return !a.alien && a.alive && !a.downed && !a._escaped;
      });
      if (activeSurvivors.length === 0) {
        var win = (st.escapedCount | 0) > 0;
        return {
          humanWin: win,
          reason: win
            ? ('已有 ' + st.escapedCount + ' 名船员成功逃离黑夜飞船')
            : '所有船员均已被猎手淘汰'
        };
      }
      if ((st.timeLeft || 0) <= 0) {
        var timeWin = (st.escapedCount | 0) > 0;
        return {
          humanWin: timeWin,
          reason: timeWin
            ? ('撤离时限已到 · ' + st.escapedCount + ' 名船员成功逃生')
            : '撤离时限已到 · 无船员逃生'
        };
      }
      return null;
    },

    hudMeta: function (ctx) {
      var G = ctx && ctx.G;
      var me = G && G.me;
      var st = (G && G.modeState) || {};
      var role = me ? (me.alien ? '猎手' : '幸存者') : '幸存者';
      return {
        title: '黑夜逃生',
        sub: st.exitOpen
          ? ('逃生门已开 · 已撤离 ' + (st.escapedCount | 0) + ' 人')
          : ('应急电闸 ' + (st.breakersDone | 0) + '/' + (st.breakerNeed || 2) + ' · 剩余 ' + Math.ceil(st.timeLeft || 0) + 's'),
        breakersDone: st.breakersDone | 0,
        breakerNeed: st.breakerNeed || 2,
        exitOpen: !!st.exitOpen,
        escapedCount: st.escapedCount | 0,
        humLabel: '幸存者',
        aliLabel: '猎手',
        roleText: me ? ((me.name || '') + ' · ' + role) : '',
        hideProgress: true,
        hideTimer: true,
        hideNight: true,
        hidePersonal: true,
        hideTasks: true,
        tip: me && me.alien
          ? '猎手：全船断电追猎幸存者，别让他们拉闸逃生 · Q 出刀 · 空格 开枪 · E 交互'
          : '幸存者：在配电室/监控室/引擎室拉响 2 座应急电闸打开逃生门，再冲向交通站撤离 · E 交互/拉闸 · 空格 开枪',
        downedTip: '你已倒地 · 等待施救或淘汰',
        deadTip: '你已淘汰 · 等待本局结束'
      };
    },

    scoreMeta: function (ctx, a) {
      if (!a) return null;
      if (a.alien) {
        return {
          camp: '猎手',
          campCol: SKPal.endHunt,
          extra: (a.stunT || 0) > 0 ? '受击瘫痪' : '狩猎'
        };
      }
      return {
        camp: '幸存者',
        campCol: SKPal.endSurvivor,
        extra: a._escaped ? '已撤离' : ((a.downed || !a.alive) ? '已淘汰' : '未撤离')
      };
    },

    drawOverlay: function (rc, phase, T) {
      var G = rc && rc.G;
      var st = G && G.modeState;
      if (!G || !st) return;
      var ctx = rc.ctx;
      var SX = rc.SX;
      var SY = rc.SY;
      var s = (rc.VIEW && rc.VIEW.s) || 32;
      var cfg = getCfg(null);
      var holdSec = cfg.breakerHoldSec || 4.5;
      var exitR = cfg.exitRadius || 3.2;

      if (phase === 'world') {
        for (var i = 0; i < st.breakers.length; i++) {
          var b = st.breakers[i];
          var bx = SX(b.x);
          var by = SY(b.y);
          var pulse = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(T * 4.5 + i));
          if (b.done) {
            drawWorldBeacon(ctx, bx, by, 0.72 * s, 'rgba(143,168,107,.88)', 'rgba(143,168,107,.16)', 2);
          } else {
            drawWorldBeacon(ctx, bx, by, 0.88 * s, 'rgba(255,190,64,' + pulse.toFixed(2) + ')', 'rgba(255,176,32,.14)', 2.2);
            if (b.prog > 0) {
              var frac = Math.min(1, b.prog / holdSec);
              ctx.save();
              ctx.strokeStyle = SKPal.sandBright;
              ctx.lineWidth = 3.2;
              ctx.beginPath();
              ctx.arc(bx, by, 0.62 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        if (st.exitPt) {
          var ex = SX(st.exitPt.x);
          var ey = SY(st.exitPt.y);
          var ep = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(T * 5.2));
          ctx.save();
          ctx.setLineDash(st.exitOpen ? [] : [6, 5]);
          ctx.strokeStyle = st.exitOpen
            ? ('rgba(143,168,107,' + ep.toFixed(2) + ')')
            : 'rgba(140,151,166,.55)';
          ctx.fillStyle = st.exitOpen ? 'rgba(143,168,107,.14)' : 'rgba(90,100,115,.09)';
          ctx.lineWidth = st.exitOpen ? 2.6 : 1.8;
          ctx.beginPath();
          ctx.arc(ex, ey, exitR * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      if (phase === 'hud') {
        var vp = getHudViewport(ctx);
        var vw = vp.vw;
        var vh = vp.vh;
        var refX = (G.me && !G.spectMode) ? G.me.x : ((vw * 0.5 - SX(0)) / s);
        var refY = (G.me && !G.spectMode) ? G.me.y : ((vh * 0.5 - SY(0)) / s);

        var nearBrk = null;
        var nearBrkDist = 1e9;
        if (!st.exitOpen && Array.isArray(st.breakers)) {
          for (var nb = 0; nb < st.breakers.length; nb++) {
            var candBrk = st.breakers[nb];
            if (!candBrk || candBrk.done) continue;
            var cd = Math.hypot(candBrk.x - refX, candBrk.y - refY);
            if (cd < nearBrkDist) {
              nearBrkDist = cd;
              nearBrk = candBrk;
            }
          }
        }

        for (var j = 0; j < st.breakers.length; j++) {
          var br = st.breakers[j];
          var x = SX(br.x);
          var y = SY(br.y);
          var rName = rc.roomNameById ? rc.roomNameById(br.room) : br.room;
          if (br.done) {
            drawWorldBeacon(ctx, x, y, 0.42 * s, 'rgba(143,168,107,.78)', 'rgba(143,168,107,.2)', 1.6);
            drawHudLabel(ctx, '电闸已合 · ' + rName, x, y - 0.9 * s, SKPal.greenBright, 'rgba(143,168,107,.55)');
          } else {
            var p = 0.5 + 0.5 * Math.sin(T * 5 + j);
            var ringR = (0.58 + 0.16 * p) * s;
            drawWorldBeacon(ctx, x, y, ringR, 'rgba(255,190,64,' + (0.55 + 0.4 * p).toFixed(2) + ')', 'rgba(255,176,32,.18)', 2);
            var frac2 = Math.min(1, br.prog / holdSec);
            if (frac2 > 0) {
              ctx.save();
              ctx.strokeStyle = SKPal.sandBright;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(x, y, 0.44 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac2);
              ctx.stroke();
              ctx.restore();
            }
            if (br !== nearBrk) {
              var lbl = '应急电闸 · ' + rName + (frac2 > 0 ? (' ' + Math.round(frac2 * 100) + '%') : '');
              drawHudLabel(ctx, lbl, x, y - 0.95 * s, SKPal.sandBright, 'rgba(255,190,64,.65)');
            }
          }
        }

        if (st.exitPt) {
          var gx = SX(st.exitPt.x);
          var gy = SY(st.exitPt.y);
          var gp = 0.5 + 0.5 * Math.sin(T * 5.5);
          if (st.exitOpen) {
            drawWorldBeacon(ctx, gx, gy, (0.72 + 0.18 * gp) * s, 'rgba(143,168,107,' + (0.68 + 0.32 * gp).toFixed(2) + ')', 'rgba(143,168,107,.24)', 2.6);
          } else {
            drawWorldBeacon(ctx, gx, gy, 0.55 * s, 'rgba(154,166,180,.62)', 'rgba(90,100,115,.16)', 1.7);
          }
        }

        // 黑夜断电强指引：屏幕边缘方向箭头 + 距离标牌（或屏内悬浮）
        var brkPillRect = null;
        if (!st.exitOpen && nearBrk) {
          var bRoomName = rc.roomNameById ? rc.roomNameById(nearBrk.room) : nearBrk.room;
          var bDist = Math.round(nearBrkDist);
          var bPulse = 0.5 + 0.5 * Math.sin(T * 5.2);
          brkPillRect = drawObjectiveIndicator(ctx, {
            tx: SX(nearBrk.x),
            ty: SY(nearBrk.y),
            vw: vw,
            vh: vh,
            label: '⚡ 应急电闸 · ' + bRoomName + ' ' + bDist + '米',
            col: SKPal.sandBright,
            borderCol: 'rgba(237,187,99,' + (0.65 + 0.3 * bPulse).toFixed(2) + ')',
            bgCol: 'rgba(20,16,8,.90)',
            pulse: bPulse,
            floatY: SY(nearBrk.y) - 0.98 * s
          });
        }

        if (st.exitPt) {
          var eRoomName = rc.roomNameById ? rc.roomNameById(st.exitPt.room) : st.exitPt.room;
          var eDist = Math.round(Math.hypot(st.exitPt.x - refX, st.exitPt.y - refY));
          var ePulse = 0.5 + 0.5 * Math.sin(T * 5.6);
          if (st.exitOpen) {
            drawObjectiveIndicator(ctx, {
              tx: SX(st.exitPt.x),
              ty: SY(st.exitPt.y),
              vw: vw,
              vh: vh,
              label: '▶ 逃生门已开 · ' + eRoomName + ' ' + eDist + '米',
              col: SKPal.green,
              borderCol: 'rgba(74,222,128,' + (0.72 + 0.28 * ePulse).toFixed(2) + ')',
              bgCol: 'rgba(8,22,14,.92)',
              pulse: ePulse,
              floatY: SY(st.exitPt.y) - 1.15 * s
            });
          } else {
            drawObjectiveIndicator(ctx, {
              tx: SX(st.exitPt.x),
              ty: SY(st.exitPt.y),
              vw: vw,
              vh: vh,
              label: '逃生门(锁) · ' + eRoomName + ' ' + eDist + '米',
              col: SKPal.n250,
              borderCol: 'rgba(154,166,180,.62)',
              bgCol: 'rgba(17,21,28,.90)',
              pulse: ePulse * 0.6,
              floatY: SY(st.exitPt.y) - 1.0 * s,
              avoidRect: brkPillRect
            });
          }
        }

        if (st.flashT > 0) {
          var fa = Math.min(1, st.flashT / 0.75) * 0.18;
          ctx.save();
          ctx.fillStyle = 'rgba(255,214,120,' + fa.toFixed(3) + ')';
          ctx.fillRect(0, 0, vw, vh);
          ctx.restore();
        }

        var aliveSurv = 0;
        for (var k = 0; k < G.agents.length; k++) {
          if (isEligibleSurvivor(G.agents[k])) aliveSurv++;
        }
        var statusTxt = '黑夜逃生 · 电闸 ' + (st.breakersDone | 0) + '/' + (st.breakerNeed || 2)
          + ' · ' + (st.exitOpen ? '逃生门已开启' : '逃生门未开')
          + ' · 已撤离 ' + (st.escapedCount | 0)
          + ' · 场上幸存 ' + aliveSurv;
        drawHudLabel(
          ctx,
          statusTxt,
          vw * 0.5,
          44,
          st.exitOpen ? SKPal.greenBright : SKPal.sand,
          st.exitOpen ? 'rgba(143,168,107,.68)' : 'rgba(237,187,99,.58)'
        );
      }
    },

    drawMiniOverlay: function (mc, T) {
      var G = mc && mc.G;
      var st = G && G.modeState;
      if (!G || !st) return;
      var c = mc.ctx;
      var k = mc.k;

      if (Array.isArray(st.breakers)) {
        for (var i = 0; i < st.breakers.length; i++) {
          var b = st.breakers[i];
          if (!b) continue;
          var bx = mc.x + b.x * k;
          var by = mc.y + b.y * k;
          if (b.done) {
            c.save();
            c.fillStyle = 'rgba(74,222,128,.20)';
            c.strokeStyle = 'rgba(74,222,128,.55)';
            c.lineWidth = 1.1;
            c.beginPath();
            c.arc(bx, by, 3.6, 0, Math.PI * 2);
            c.fill();
            c.stroke();
            c.strokeStyle = 'rgba(143,168,107,.85)';
            c.lineWidth = 1.4;
            c.lineCap = 'round';
            c.lineJoin = 'round';
            c.beginPath();
            c.moveTo(bx - 2.0, by + 0.1);
            c.lineTo(bx - 0.4, by + 1.8);
            c.lineTo(bx + 2.3, by - 1.7);
            c.stroke();
            c.restore();
          } else {
            var bp = 0.5 + 0.5 * Math.sin(T * 5 + i);
            c.save();
            c.strokeStyle = 'rgba(237,187,99,' + (0.45 + 0.48 * bp).toFixed(2) + ')';
            c.lineWidth = 1.4;
            c.beginPath();
            c.arc(bx, by, 4.8 + 1.8 * bp, 0, Math.PI * 2);
            c.stroke();
            c.fillStyle = SKPal.sandBright;
            c.beginPath();
            c.arc(bx, by, 3.0, 0, Math.PI * 2);
            c.fill();
            c.restore();
            drawMiniLabel(c, '闸', bx, by - 7.5, SKPal.sandBright, mc);
          }
        }
      }

      if (st.exitPt) {
        var ex = mc.x + st.exitPt.x * k;
        var ey = mc.y + st.exitPt.y * k;
        var ep = 0.5 + 0.5 * Math.sin(T * 5.2);
        c.save();
        if (st.exitOpen) {
          var dr = 6.2 + 2.0 * ep;
          c.strokeStyle = 'rgba(74,222,128,' + (0.55 + 0.45 * ep).toFixed(2) + ')';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(ex, ey - dr);
          c.lineTo(ex + dr, ey);
          c.lineTo(ex, ey + dr);
          c.lineTo(ex - dr, ey);
          c.closePath();
          c.stroke();

          var ir = 4.2;
          c.fillStyle = SKPal.green;
          c.strokeStyle = SKPal.n050;
          c.lineWidth = 1.1;
          c.beginPath();
          c.moveTo(ex, ey - ir);
          c.lineTo(ex + ir, ey);
          c.lineTo(ex, ey + ir);
          c.lineTo(ex - ir, ey);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
          drawMiniLabel(c, '逃生门(开)', ex, ey - 10.5, SKPal.green, mc);
        } else {
          c.strokeStyle = 'rgba(154,166,180,' + (0.38 + 0.42 * ep).toFixed(2) + ')';
          c.lineWidth = 1.5;
          c.beginPath();
          c.arc(ex, ey, 4.8 + 1.4 * ep, 0, Math.PI * 2);
          c.stroke();

          c.fillStyle = 'rgba(148,163,184,.28)';
          c.strokeStyle = 'rgba(180,196,214,.8)';
          c.lineWidth = 1.2;
          c.beginPath();
          c.arc(ex, ey, 3.2, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.restore();
          drawMiniLabel(c, '逃生门(锁)', ex, ey - 9.5, SKPal.n250, mc);
        }
      }
    }
  });
})(window);

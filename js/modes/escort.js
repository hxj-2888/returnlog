/* =============================================================
 * SKModes · 护送博士模式（Escort VIP）
 * -------------------------------------------------------------
 * 职责：11 名护卫方（10 护卫 + 博士 50 HP，圈内伏击≥2 时触发 6.5 格全圆扫射）沿全船环线巡检 9 舱（中央会议室→仓库→监控室→军械库→医疗间→气闸→生态舱→配电室→引擎→中央会议室，不经过食堂）；
 *       医疗间非满血停留 10s（前5s每秒+1，后5s每秒+2）；激活军械库保安机器人；4 名伏击方 25s 管道冷却 + 全局 1 次断电。
 * 数值真源：SKSanity.MODES_EXT.escort（js/ai/sanity.js）
 * 依赖：window.SKModes（js/modes/registry.js）、SKSanity、SKGeo
 * ============================================================= */
(function (global) {
  'use strict';

  if (!global.SKModes || !global.SKModes.register) return;

  function getCfg(ctx) {
    if (ctx && ctx.cfg && Object.keys(ctx.cfg).length) return ctx.cfg;
    return (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.escort) || {};
  }

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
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
      vip: { bursts: 0, burstShots: 0, burstHits: 0, burstDmg: 0, burstKills: 0, burstResets: 0 },
      heal: { starts: 0, completed: 0, interruptedBot: 0, interruptedHit: 0, gained: 0 },
      respawn: { total: 0, byTeam: { human: 0, alien: 0 }, ambGuardDSum: 0, ambGuardDCount: 0, ambGuardDMin: null },
      pipe: { byTeam: { human: 0, alien: 0 } },
      sab: { uses: 0 }
    };
  }

  function calcPath(ctx, sx, sy, tx, ty) {
    if (ctx && typeof ctx.findPath === 'function') return ctx.findPath(sx, sy, tx, ty);
    if (global.SKGeo && typeof global.SKGeo.astar === 'function') return global.SKGeo.astar(sx, sy, tx, ty);
    return [[tx, ty]];
  }

  function getVip(G) {
    if (!G || !G.agents) return null;
    const st = G.modeState;
    if (st && st.vipIdx != null && G.agents[st.vipIdx] && G.agents[st.vipIdx]._isVip) {
      return G.agents[st.vipIdx];
    }
    for (let i = 0; i < G.agents.length; i++) {
      if (G.agents[i] && G.agents[i]._isVip) return G.agents[i];
    }
    return null;
  }

  function buildWaypoints(ctx, cfg) {
    const ids = (Array.isArray(cfg.waypoints) && cfg.waypoints.length)
      ? cfg.waypoints
      : ['bridge', 'warehouse', 'cam', 'armory', 'med', 'airlock', 'ecosys', 'power', 'engine', 'bridge'];
    const wps = [];
    for (let i = 0; i < ids.length; i++) {
      const rid = ids[i];
      const rm = ctx.roomById ? ctx.roomById(rid) : null;
      if (!rm || !rm.rect) continue;
      const sp = cfg.startPoint;
      const cx = (i === 0 && sp && sp.x != null && sp.y != null) ? sp.x : (rm.rect[0] + rm.rect[2] / 2);
      const cy = (i === 0 && sp && sp.x != null && sp.y != null) ? sp.y : (rm.rect[1] + rm.rect[3] / 2);
      const p = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
      wps.push({
        rid: rid,
        name: ctx.roomNameById ? ctx.roomNameById(rid) : rid,
        x: p[0],
        y: p[1]
      });
    }
    return wps;
  }

  function pathLength(pts) {
    if (!pts || pts.length < 2) return 0;
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return len;
  }

  function buildRouteSegs(ctx, wps) {
    const segs = [];
    const lens = [];
    if (!wps || wps.length < 2) return { segs: segs, lens: lens };
    for (let i = 1; i < wps.length; i++) {
      const a = wps[i - 1];
      const b = wps[i];
      const raw = calcPath(ctx, a.x, a.y, b.x, b.y);
      const pts = [[a.x, a.y]];
      if (Array.isArray(raw) && raw.length) {
        for (let k = 0; k < raw.length; k++) {
          const p = raw[k];
          if (!p || p.length < 2) continue;
          const prev = pts[pts.length - 1];
          if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05) {
            pts.push([p[0], p[1]]);
          }
        }
      }
      const tail = pts[pts.length - 1];
      if (Math.hypot(b.x - tail[0], b.y - tail[1]) > 0.05) {
        pts.push([b.x, b.y]);
      }
      segs.push(pts);
      lens.push(Math.max(0.001, pathLength(pts)));
    }
    return { segs: segs, lens: lens };
  }

  function computeVipProg(vip, st) {
    if (!st || !st.wps || st.wps.length < 2) return 0;
    if (st.vipArrived) return 1;
    if (!vip) return 0;
    const wps = st.wps;
    const segLens = (Array.isArray(st.segLens) && st.segLens.length === wps.length - 1) ? st.segLens : null;
    let total = 0;
    const lens = [];
    for (let i = 1; i < wps.length; i++) {
      const len = segLens ? segLens[i - 1] : Math.max(0.001, Math.hypot(wps[i].x - wps[i - 1].x, wps[i].y - wps[i - 1].y));
      lens.push(len);
      total += len;
    }
    if (total <= 0.001) return 0;
    const curIdx = Math.max(1, Math.min(wps.length - 1, st.wpIdx | 0));
    let done = 0;
    for (let i = 1; i < curIdx; i++) {
      done += lens[i - 1];
    }
    const curr = wps[curIdx];
    const segLen = lens[curIdx - 1];
    let rem = Math.hypot(curr.x - vip.x, curr.y - vip.y);
    if (vip.path && vip.path.length) {
      rem = Math.hypot(vip.path[0][0] - vip.x, vip.path[0][1] - vip.y) + pathLength(vip.path);
    }
    const curPart = Math.max(0, Math.min(segLen, segLen - rem));
    return Math.max(0, Math.min(1, (done + curPart) / total));
  }

  function roomFreePoints(ctx, rm, pad, step) {
    const out = [];
    if (!rm || !rm.rect) return out;
    const p = pad != null ? pad : 0.9, s = step || 0.6;
    const x0 = rm.rect[0] + p, y0 = rm.rect[1] + p;
    const x1 = rm.rect[0] + rm.rect[2] - p, y1 = rm.rect[1] + rm.rect[3] - p;
    for (let y = y0; y <= y1 + 1e-6; y += s) {
      for (let x = x0; x <= x1 + 1e-6; x += s) {
        const rx = Math.round(x * 100) / 100, ry = Math.round(y * 100) / 100;
        if (!pointInRoom(rm, rx, ry)) continue;
        if (ctx.free && !ctx.free(rx, ry)) continue;
        out.push([rx, ry]);
      }
    }
    return out;
  }

  function pickSpreadPoint(ctx, rm, cx, cy, radius, used, minGap) {
    const all = roomFreePoints(ctx, rm, 0.8, 0.5).filter(function (p) {
      return Math.hypot(p[0] - cx, p[1] - cy) <= radius;
    });
    const usedArr = used || [];
    let pool = [];
    const gaps = [minGap || 1.5, (minGap || 1.5) * 0.65, 0.8];
    for (let gi = 0; gi < gaps.length && !pool.length; gi++) {
      pool = all.filter(function (p) {
        for (const u of usedArr) if (Math.hypot(p[0] - u[0], p[1] - u[1]) < gaps[gi]) return false;
        return true;
      });
    }
    if (!pool.length) {
      if (all.length) pool = all;
      else {
        const nf = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
        return [nf[0], nf[1]];
      }
    }
    /* 优先外环分布，避免所有人挤在同一个中心点 */
    const ring = pool.filter(function (p) { return Math.hypot(p[0] - cx, p[1] - cy) >= radius * 0.4; });
    const choose = ring.length ? ring : pool;
    return choose[Math.floor(Math.random() * choose.length)];
  }

  /* 伏击后续复活点：同一复活舱内寻找离存活守卫/博士最远的落点（再在同档内随机，避免机械贴角） */
  function pickFarSpawnInRoom(ctx, a, rm, cfg) {
    const G = ctx.G;
    const agents = (G && G.agents) || [];
    const refs = [];
    const allies = [];
    for (const g of agents) {
      if (!g || g === a || !g.alive || g.downed || g.detained) continue;
      if (!g.alien) refs.push(g);       /* 守卫 + 博士（博士 !alien）都作为拉开距离的对象 */
      else allies.push(g);
    }
    let pts = roomFreePoints(ctx, rm, 0.9, 0.65);
    if (!pts.length) {
      const rm0 = rm || (ctx.roomById ? ctx.roomById('bridge') : null);
      const cx = rm0 ? rm0.rect[0] + rm0.rect[2] / 2 : 50, cy = rm0 ? rm0.rect[1] + rm0.rect[3] / 2 : 33;
      const nf = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
      return { x: nf[0], y: nf[1], guardD: 0 };
    }
    const spreadGap = (cfg && cfg.ambushSpawnSpreadGap != null) ? cfg.ambushSpawnSpreadGap : 1.8;
    const minGuard = (cfg && cfg.ambushSpawnMinGuardDist != null) ? cfg.ambushSpawnMinGuardDist : 7.0;
    function dists(p) {
      let dG = 999, dA = 999;
      for (const g of refs) { const d = Math.hypot(p[0] - g.x, p[1] - g.y); if (d < dG) dG = d; }
      for (const g of allies) { const d = Math.hypot(p[0] - g.x, p[1] - g.y); if (d < dA) dA = d; }
      return { dG, dA, score: dG + Math.min(dA, 6) * 0.2 };
    }
    let far = pts.filter(function (p) { const d = dists(p); return d.dG >= minGuard && d.dA >= spreadGap; });
    if (!far.length) {
      let best = -1e9;
      for (const p of pts) { const d = dists(p); if (d.dA >= spreadGap && d.score > best) best = d.score; }
      if (best > -1e8) far = pts.filter(function (p) { const d = dists(p); return d.dA >= spreadGap * 0.6 && d.score >= best - 1.0; });
    }
    if (!far.length) {
      let best = -1e9;
      for (const p of pts) { const d = dists(p); if (d.score > best) best = d.score; }
      far = pts.filter(function (p) { return dists(p).score >= best - 1.0; });
    }
    const pick = far[Math.floor(Math.random() * far.length)];
    return { x: pick[0], y: pick[1], guardD: dists(pick).dG };
  }

  function pathAgentTo(ctx, a, tx, ty, cdSec) {
    if (!a) return;
    if ((a._pathCD || 0) <= 0 || !a.path || !a.path.length) {
      a._pathCD = cdSec || 0.55;
      const p = calcPath(ctx, a.x, a.y, tx, ty);
      if (p && p.length) a.path = p;
      else a.path = [[tx, ty]];
    }
  }

  function clearAgentAction(a) {
    a.alive = true;
    a.downed = false;
    a.exiled = false;
    a.detained = false;
    a.ghost = false;
    a.path = null;
    a.moving = false;
    a.doing = 0;
    a._doing = null;
    a.stunT = 0;
    a.drag = null;
    a.draggedBy = null;
    a.tasks = [];
    a.tIdx = 0;
    a.qual = 0;
    a.qualPending = 0;
    a._respawnT = null;
    a._pathCD = 0;
    a._aiFireCD = 0;
    a._aiKnifeCD = 0;
    a._wpTargetIdx = -1;
  }

  function pointInRoom(rm, x, y) {
    if (!rm || !rm.rect) return false;
    const rc = rm.rect;
    if (x < rc[0] || x > rc[0] + rc[2] || y < rc[1] || y > rc[1] + rc[3]) return false;
    const poly = rm.poly;
    if (!poly || poly.length < 3) return true;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function roomLabel(ctx, rid) {
    if (ctx && ctx.roomNameById) return ctx.roomNameById(rid);
    const rooms = (ctx && ctx.M && ctx.M.rooms) ? ctx.M.rooms : [];
    const rm = rooms.find(function (r) { return r.id === rid; });
    return rm ? (rm.name || rid) : String(rid || '');
  }

  function botRoomId(ctx, kind) {
    const M = ctx && ctx.M;
    const f = (M && M.facility) ? M.facility.find(function (q) { return q.kind === kind; }) : null;
    if (f && ctx && ctx.roomIdAt) {
      const rid = ctx.roomIdAt(f.x, f.y);
      if (rid && rid !== 'corridor' && rid !== 'unknown') return rid;
    }
    if (f && M && M.rooms) {
      for (let i = 0; i < M.rooms.length; i++) {
        if (pointInRoom(M.rooms[i], f.x, f.y)) return M.rooms[i].id;
      }
    }
    return kind === 'medbot' ? 'med' : 'armory';
  }

  function isBotDead(G, kind) {
    return kind === 'medbot' ? !!(G && G.medbotDead) : !!(G && G.secbotDead);
  }

  function isPreemptWindow(ctx, G, vip, kind) {
    if (!G || !vip || !vip.alive || vip.downed) return false;
    if (G.botProtected && G.botProtected[kind]) return false;
    if (isBotDead(G, kind)) return false;
    const bRid = botRoomId(ctx, kind);
    const vipRid = ctx.roomIdAt ? ctx.roomIdAt(vip.x, vip.y) : null;
    if (vipRid && vipRid === bRid) return false;
    return true;
  }

  function preemptProbOf(a) {
    const B = global.SKBotBase;
    if (!B || !B.profile) return a && a.alien ? 0.40 : 0.30;
    const p = B.profile('escort', a && a.alien ? 'ambush' : 'guard');
    return p && p.preemptBotProb != null ? p.preemptBotProb : (a && a.alien ? 0.40 : 0.30);
  }

  function rollPreemptForAgent(G, a, kind) {
    if (!G || !a || a._isVip || !a.alive || a.downed) return;
    if (!G.spectMode && a === G.me) return;
    if (Math.random() < preemptProbOf(a)) {
      a._preemptBot = kind;
    } else if (a._preemptBot === kind) {
      a._preemptBot = null;
    }
  }

  function activateBot(ctx, G, kind) {
    if (!G || !G.botProtected || !G.botProtected[kind]) return;
    G.botProtected[kind] = false;
    const bRid = botRoomId(ctx, kind);
    const rNm = roomLabel(ctx, bRid);
    const bNm = kind === 'medbot' ? '医疗无人机' : '保安机器人';
    if (!G.simMode && ctx.banner) {
      ctx.banner(rNm + bNm + '已解除保护并激活！', 4.0);
    }
    if (G.fx && ctx.botPos) {
      const bp = ctx.botPos(kind);
      if (bp) G.fx.push({ type: 'shield', x: bp.x, y: bp.y, t: 0.9, dur: 0.9 });
    }
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      if (!a || a._isVip || !a.alive || a.downed) continue;
      if (!G.spectMode && a === G.me) continue;
      if (Math.random() < preemptProbOf(a)) {
        a._preemptBot = kind;
      }
    }
  }

  function roomNameAtPos(M, roomNameById, x, y) {
    const rooms = (M && M.rooms) ? M.rooms : [];
    for (let i = 0; i < rooms.length; i++) {
      if (pointInRoom(rooms[i], x, y)) {
        return roomNameById ? roomNameById(rooms[i].id) : (rooms[i].name || rooms[i].id);
      }
    }
    return '走廊';
  }

  function collectAliveGuards(G) {
    const out = [];
    const agents = (G && G.agents) ? G.agents : [];
    for (let i = 0; i < agents.length; i++) {
      const g = agents[i];
      if (g && !g.alien && !g._isVip && g.alive && !g.downed && !g.detained) out.push(g);
    }
    return out;
  }

  function pickGuardSpawnRoom(ctx, st, vip, fallbackRid) {
    const wps = (st && Array.isArray(st.wps) && st.wps.length) ? st.wps : [];
    if (!wps.length || !vip) return fallbackRid || 'bridge';

    let vipRid = ctx.roomIdAt ? ctx.roomIdAt(vip.x, vip.y) : null;
    /* roomIdAt 对走廊/船体未知区会返回 'corridor'/'unknown'；只有真实舱室才可当复活候选 */
    if (vipRid && ctx.roomById && !ctx.roomById(vipRid)) vipRid = null;
    const curIdx = Math.max(1, Math.min(wps.length - 1, (st.wpIdx | 0) || 1));

    /* 2026-12-21 用户裁定：护卫复活优先落在「博士当前所在舱室」与
       「博士预计抵达的下一个舱室」（不再回落到已走过的上一舱）；两者皆可取时随机其一。 */
    let nextRid = null;
    for (let i = curIdx; i < wps.length; i++) {
      const rid = wps[i] && wps[i].rid;
      if (rid && rid !== vipRid) {
        nextRid = rid;
        break;
      }
    }

    const cands = [];
    if (vipRid) cands.push(vipRid);
    if (nextRid && nextRid !== vipRid) cands.push(nextRid);
    if (cands.length) {
      return cands[Math.floor(Math.random() * cands.length)];
    }
    return fallbackRid || 'bridge';
  }

  function respawnEscortAgent(ctx, a, cfg) {
    const G = ctx.G;
    if (!a || a._isVip) return;
    if (a.draggedBy != null && G && G.agents && G.agents[a.draggedBy]) {
      G.agents[a.draggedBy].drag = null;
    }
    a.draggedBy = null;
    if (a.alien) {
      const st = G && G.modeState;
      const vip = getVip(G);
      /* 2026-12-27：后续复活舱与护卫方一致（同走 pickGuardSpawnRoom），点与守卫/博士远距离错开 */
      const rid = pickGuardSpawnRoom(ctx, st, vip, cfg.startRoom || 'bridge');
      const rm = rid && ctx.roomById ? ctx.roomById(rid) : null;
      const spInfo = pickFarSpawnInRoom(ctx, a, rm, cfg);
      a.x = spInfo.x;
      a.y = spInfo.y;
      a.alive = true;
      a.downed = false;
      a.exiled = false;
      a.detained = false;
      a.path = null;
      a.doing = 0;
      a._doing = null;
      a.stunT = 0;
      a.drag = null;
      a._lastSpawnRoom = rid;
      a._lastSpawnGuardD = spInfo.guardD;
      if (st && st.tel && st.tel.respawn) {
        const _rtA = st.tel.respawn;
        if (spInfo.guardD > 0) {
          _rtA.ambGuardDSum = (_rtA.ambGuardDSum || 0) + spInfo.guardD;
          _rtA.ambGuardDCount = (_rtA.ambGuardDCount || 0) + 1;
          _rtA.ambGuardDMin = Math.min(_rtA.ambGuardDMin != null ? _rtA.ambGuardDMin : 1e9, spInfo.guardD);
        }
      }
    } else {
      const st = G && G.modeState;
      const vip = getVip(G);
      const rid = pickGuardSpawnRoom(ctx, st, vip, cfg.startRoom || 'bridge');
      if (ctx.respawnAgent) {
        ctx.respawnAgent(a, rid);
      } else {
        const rm = ctx.roomById(rid);
        const sp = rm ? ctx.randIn(rm) : [50, 33];
        a.x = sp[0];
        a.y = sp[1];
        a.alive = true;
        a.downed = false;
        a.exiled = false;
        a.detained = false;
        a.path = null;
        a.doing = 0;
        a._doing = null;
        a.stunT = 0;
        a.drag = null;
      }
    }
    a.ghost = false;
    a._respawnT = null;
    if (G && G.modeState && G.modeState.tel && G.modeState.tel.respawn) {
      const _rt = G.modeState.tel.respawn;
      _rt.total++; _rt.byTeam[a.alien ? 'alien' : 'human']++;
    }
    a._pathCD = 0;
    const gHp = cfg.guardHp != null ? cfg.guardHp : 2;
    const aHp = cfg.ambushHp != null ? cfg.ambushHp : 2;
    const aBMax = cfg.ambushBulletMax != null ? cfg.ambushBulletMax : 2;
    const aBRegen = cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 5.0;
    if (!a.alien) {
      a._extHp = gHp;
      a._extHpMax = gHp;
      a._extShield = 0;
      a.bullet = cfg.bulletMax != null ? cfg.bulletMax : 2;
      a.medkit = cfg.medStart != null ? cfg.medStart : 1;
      a.knife = 0;
      a.knifeCD = 0;
      a._bulletRegenT = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0;
    } else {
      a._extHp = aHp;
      a._extHpMax = aHp;
      a._extShield = 0;
      a.knife = 1;
      a.knifeCD = 0;
      a.bullet = aBMax;
      a.medkit = 0;
      a._pipeCD = 0;
      a._bulletRegenT = aBRegen;
    }
    if (G && G.fx) {
      G.fx.push({ type: 'shield', x: a.x, y: a.y, t: 0.7, dur: 0.7 });
    }
    if (G && !G.simMode && !G.spectMode && a === G.me && ctx.toast) {
      ctx.toast('已重生返回战场！');
    }
  }

  global.SKModes.register('escort', {
    noMeeting: true,

    init: function (ctx) {
      const cfg = getCfg(ctx);
      const G = ctx.G;
      const agents = G.agents || [];
      const ambushWant = Math.max(1, Math.min(agents.length - 2, cfg.ambushCount != null ? cfg.ambushCount : 4));

      for (let i = 0; i < agents.length; i++) {
        clearAgentAction(agents[i]);
        agents[i]._isVip = false;
        agents[i].mates = {};
      }

      const ambushSet = new Set();
      if (G.me && !G.spectMode && G.me.alien) {
        ambushSet.add(G.me.i);
      }
      const candidates = [];
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (!G.spectMode && a === G.me) continue;
        candidates.push(a);
      }
      shuffleInPlace(candidates);
      for (let i = 0; i < candidates.length && ambushSet.size < ambushWant; i++) {
        ambushSet.add(candidates[i].i);
      }

      const escortPool = [];
      const ambushList = [];
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        a.alien = ambushSet.has(a.i);
        if (a.alien) ambushList.push(a);
        else escortPool.push(a);
      }

      // 优先选择 AI 护卫成员担任 VIP，确保玩家可自由战斗与护航
      let vip = null;
      for (let i = 0; i < escortPool.length; i++) {
        if (G.spectMode || escortPool[i] !== G.me) {
          vip = escortPool[i];
          break;
        }
      }
      if (!vip && escortPool.length) vip = escortPool[0];

      const startRid = cfg.startRoom || 'bridge';
      const startRm = ctx.roomById ? ctx.roomById(startRid) : null;
      const wps = buildWaypoints(ctx, cfg);

      if (vip) {
        vip._isVip = true;
        vip._extHp = cfg.vipHp != null ? cfg.vipHp : 50;
        vip._extHpMax = vip._extHp;
        vip._vipBurstCD = 0;
        vip._vipBurst = null;
        vip.bullet = 0;
        vip.medkit = 0;
        vip.knife = 0;
        vip.knifeCD = 0;
        if (wps.length) {
          const vp = ctx.nearestFree ? ctx.nearestFree(wps[0].x, wps[0].y) : [wps[0].x, wps[0].y];
          vip.x = vp[0];
          vip.y = vp[1];
        } else if (startRm && ctx.randIn) {
          const vp = ctx.randIn(startRm);
          vip.x = vp[0];
          vip.y = vp[1];
        }
      }

      const bStart = cfg.bulletStart != null ? cfg.bulletStart : 2;
      const mStart = cfg.medStart != null ? cfg.medStart : 1;
      const bRegen = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0;
      const gHp = cfg.guardHp != null ? cfg.guardHp : 2;
      const aHp = cfg.ambushHp != null ? cfg.ambushHp : 2;
      const aBMax = cfg.ambushBulletMax != null ? cfg.ambushBulletMax : 2;
      const aBRegen = cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 5.0;

      const guardInitUsed = vip ? [[vip.x, vip.y]] : [];
      for (let i = 0; i < escortPool.length; i++) {
        const g = escortPool[i];
        if (g === vip) continue;
        g._isVip = false;
        g.bullet = bStart;
        g.medkit = mStart;
        g.knife = 0;
        g.knifeCD = 0;
        g._extHp = gHp;
        g._extHpMax = gHp;
        g._extShield = 0;
        g._bulletRegenT = bRegen;
        if (startRm) {
          const gcx = vip ? vip.x : startRm.rect[0] + startRm.rect[2] / 2;
          const gcy = vip ? vip.y : startRm.rect[1] + startRm.rect[3] / 2;
          const sp = pickSpreadPoint(ctx, startRm, gcx, gcy, 6.0, guardInitUsed, 1.5);
          guardInitUsed.push(sp);
          g.x = sp[0];
          g.y = sp[1];
        }
      }

      /* 2026-12-27：伏击方初始复活点固定在仓库左侧（ambushStartPoint），博士起始点在中央会议室左侧 */
      const ambPt0 = (cfg.ambushStartPoint && cfg.ambushStartPoint.x != null)
        ? cfg.ambushStartPoint : { x: 33.8, y: 11.5 };
      let ambStartRid = startRid;
      if (ctx.roomIdAt && ctx.roomById) {
        const candRid = ctx.roomIdAt(ambPt0.x, ambPt0.y);
        if (candRid && ctx.roomById(candRid)) ambStartRid = candRid;
      }
      const ambStartRm = ctx.roomById ? ctx.roomById(ambStartRid) : startRm;
      const ambInitUsed = [];
      const roomSabUses = cfg.roomSabUsesPerAmbush != null ? cfg.roomSabUsesPerAmbush : 1;
      for (let i = 0; i < ambushList.length; i++) {
        const al = ambushList[i];
        al._isVip = false;
        al.knife = 1;
        al.knifeCD = 0;
        al.bullet = aBMax;
        al.medkit = 0;
        al._extHp = aHp;
        al._extHpMax = aHp;
        al._extShield = 0;
        al._pipeCD = 0;
        al._roomSabLeft = roomSabUses;
        al._bulletRegenT = aBRegen;
        const sp = ambStartRm
          ? pickSpreadPoint(ctx, ambStartRm, ambPt0.x, ambPt0.y, 3.2, ambInitUsed, 1.7)
          : (ctx.nearestFree ? ctx.nearestFree(ambPt0.x, ambPt0.y) : [ambPt0.x, ambPt0.y]);
        ambInitUsed.push(sp);
        al.x = sp[0];
        al.y = sp[1];
        for (let j = 0; j < ambushList.length; j++) {
          if (i !== j) al.mates[ambushList[j].i] = { t: 0, kind: 'pact' };
        }
      }

      // 启用医疗间医疗无人机（无限电量） & 激活军械库保安机器人
      G.medbotDead = false;
      G.medbotUsed = false;
      G.medbotLeft = 999;
      G.secbotDead = false;
      G.secbotUsed = false;
      G.secbotUses = 0;
      G.secCatch = null;
      G.botHp = G.botHp || { secbot: 2, medbot: 2 };
      G.botHp.medbot = cfg.medbotHp != null ? cfg.medbotHp : 2;
      G.botHp.secbot = cfg.secbotHp != null ? cfg.secbotHp : 2;
      G.botHpMax = { secbot: G.botHp.secbot, medbot: G.botHp.medbot };
      G.botProtected = { secbot: true, medbot: true };
      for (let i = 0; i < G.agents.length; i++) {
        if (G.agents[i]) G.agents[i]._preemptBot = null;
      }
      G.bots = G.bots || {};
      const medRm = ctx.roomById ? ctx.roomById('med') : null;
      if (medRm && medRm.rect) {
        const mx = medRm.rect[0] + medRm.rect[2] / 2;
        const my = medRm.rect[1] + medRm.rect[3] / 2;
        const mp = ctx.nearestFree ? ctx.nearestFree(mx, my) : [mx, my];
        if (!G.bots.medbot) {
          G.bots.medbot = { x: mp[0], y: mp[1], path: null, face: 1, ang: 0 };
        } else {
          G.bots.medbot.x = mp[0];
          G.bots.medbot.y = mp[1];
          G.bots.medbot.path = null;
        }
      }
      const armRm = ctx.roomById ? ctx.roomById('armory') : null;
      if (armRm && armRm.rect) {
        const ax = armRm.rect[0] + armRm.rect[2] / 2;
        const ay = armRm.rect[1] + armRm.rect[3] / 2;
        const ap = ctx.nearestFree ? ctx.nearestFree(ax, ay) : [ax, ay];
        if (!G.bots.secbot) {
          G.bots.secbot = { x: ap[0], y: ap[1], path: null, face: 1, ang: 0, homeX: ap[0], homeY: ap[1] };
        } else {
          G.bots.secbot.x = ap[0];
          G.bots.secbot.y = ap[1];
          G.bots.secbot.path = null;
        }
      }

      const durSec = cfg.durSec != null ? cfg.durSec : 240;
      const builtRoute = buildRouteSegs(ctx, wps);
      G.modeState = {
        timeLeft: durSec,
        vipIdx: vip ? vip.i : -1,
        wps: wps,
        routeSegs: builtRoute.segs,
        segLens: builtRoute.lens,
        wpIdx: wps.length > 1 ? 1 : 0,
        vipMoving: false,
        vipProg: 0,
        vipDead: false,
        vipArrived: false,
        inspectT: 0,
        inspectRoom: '',
        medHealing: false,
        medHealT: 0,
        medHealElapsed: 0,
        medHealAcc: 0,
        medHealLastHp: 0,
        medHealGained: 0,
        medHealDone: false,
        medHealStartHp: 0,
        medFxT: 0,
        medInvulnDone: false,
        vipBurstResetDone: false,
        botHoldT: { secbot: 0, medbot: 0 },
        guardsNear: 0,
        ambushNear: 0,
        tel: makeTel()
      };
      G.t = durSec;

      if (!G.simMode && ctx.banner) {
        const medNm = roomLabel(ctx, 'med');
        const armNm = roomLabel(ctx, 'armory');
        if (!G.spectMode && G.me && G.me.alien) {
          ctx.banner('护送博士 · 伏击方（4v11）：管道独立 25s 冷却、全局 1 次 [E] 断电；' + armNm + '/' + medNm + '机器人博士临近后激活，警惕博士 6.5 格全圆扫射！', 5.2);
        } else {
          ctx.banner('护送博士 · 护卫方（10 护卫 + 博士 ' + (cfg.vipHp != null ? cfg.vipHp : 50) + ' 血）：巡检全船 ' + Math.max(1, wps.length - 1) + ' 舱返航；' + medNm + ' ' + (cfg.medHealSec != null ? cfg.medHealSec : 10) + 's（前' + (cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5) + 's+' + (cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 1) + '/s，后' + ((cfg.medHealSec != null ? cfg.medHealSec : 10) - (cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5)) + 's+' + (cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 2) + '/s），机器人博士临近后激活！', 5.2);
        }
      }
    },

    tick: function (ctx, dt) {
      const G = ctx.G;
      const st = G && G.modeState;
      if (!st || G.over) return;
      const cfg = getCfg(ctx);

      st.timeLeft = Math.max(0, (st.timeLeft != null ? st.timeLeft : (cfg.durSec || 150)) - dt);
      G.t = st.timeLeft;

      // 阵亡/倒地非 VIP 重生、护卫回弹、伏击刀与子弹回复
      const guardRespSec = cfg.guardRespawnSec != null ? cfg.guardRespawnSec : 5.5;
      const ambRespSec = cfg.ambushRespawnSec != null ? cfg.ambushRespawnSec : 5.5;
      const bMax = cfg.bulletMax != null ? cfg.bulletMax : 2;
      const bRegen = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0;
      const ambKnifeMaxCD = cfg.ambushKnifeCD != null ? cfg.ambushKnifeCD : 4.5;
      const ambBMax = cfg.ambushBulletMax != null ? cfg.ambushBulletMax : 2;
      const ambBRegen = cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 5.0;

      for (let i = 0; i < G.agents.length; i++) {
        const a = G.agents[i];
        if (!a || a._isVip) continue;

        if (!a.alive || a.downed) {
          if (a._respawnT == null) a._respawnT = a.alien ? ambRespSec : guardRespSec;
          a._respawnT -= dt;
          if (a._respawnT <= 0) {
            respawnEscortAgent(ctx, a, cfg);
            a._preemptBot = null;
          }
          continue;
        }

        if (!a.alien) {
          if ((a.bullet | 0) < bMax) {
            a._bulletRegenT = (a._bulletRegenT != null ? a._bulletRegenT : bRegen) - dt;
            if (a._bulletRegenT <= 0) {
              a.bullet = Math.min(bMax, (a.bullet | 0) + 1);
              a._bulletRegenT = bRegen;
            }
          } else {
            a._bulletRegenT = bRegen;
          }
        } else {
          if ((a.knife | 0) < 1) {
            if (!(a.knifeCD > 0) || a.knifeCD > ambKnifeMaxCD) a.knifeCD = ambKnifeMaxCD;
            a.knifeCD = Math.max(0, a.knifeCD - dt);
            if (a.knifeCD <= 0) {
              a.knife = 1;
              a.knifeCD = 0;
              if (!G.simMode && !G.spectMode && a === G.me && ctx.toast) {
                ctx.toast('利刃冷却完毕，已恢复 1 把刀');
              }
            }
          } else {
            a.knifeCD = 0;
          }
          if ((a.bullet | 0) < ambBMax) {
            a._bulletRegenT = (a._bulletRegenT != null ? a._bulletRegenT : ambBRegen) - dt;
            if (a._bulletRegenT <= 0) {
              a.bullet = Math.min(ambBMax, (a.bullet | 0) + 1);
              a._bulletRegenT = ambBRegen;
            }
          } else {
            a._bulletRegenT = ambBRegen;
          }
        }
      }

      // VIP 护送推进判定
      const vip = getVip(G);
      if (!vip || !vip.alive || vip.downed) {
        st.vipDead = true;
        st.vipMoving = false;
        if (vip) vip._vipBurst = null;
        return;
      }

      if ((vip._extInvulnT || 0) > 0) vip._extInvulnT = Math.max(0, vip._extInvulnT - dt);
      if ((G.medbotInvulnT || 0) > 0) G.medbotInvulnT = Math.max(0, G.medbotInvulnT - dt);

      // 博士首次进入医疗间时，博士与医疗无人机同时获得 2 秒无敌
      if (!st.medInvulnDone) {
        const vipRidNow = ctx.roomIdAt ? ctx.roomIdAt(vip.x, vip.y) : null;
        if (vipRidNow === 'med') {
          const invSec = cfg.medEnterInvulnSec != null ? cfg.medEnterInvulnSec : 2.0;
          st.medInvulnDone = true;
          vip._extInvulnT = Math.max(vip._extInvulnT || 0, invSec);
          G.medbotInvulnT = Math.max(G.medbotInvulnT || 0, invSec);
          if (G.fx) {
            G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: invSec, dur: invSec });
            if (G.bots && G.bots.medbot && !G.medbotDead) {
              G.fx.push({ type: 'shield', x: G.bots.medbot.x, y: G.bots.medbot.y, t: invSec, dur: invSec });
            }
          }
          if (!G.simMode && ctx.toast) ctx.toast('博士进入' + roomLabel(ctx, 'med') + '：博士与医疗无人机获得 ' + invSec + 's 无敌保护！');
        }
      }

      if ((vip._vipSlowT || 0) > 0) vip._vipSlowT = Math.max(0, vip._vipSlowT - dt);

      const auraR = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.2;
      let guardsNear = 0;
      let ambushNear = 0;
      for (let i = 0; i < G.agents.length; i++) {
        const a = G.agents[i];
        if (!a) continue;
        a._inVipAura = false;
        if (!a.alive || a.downed || a.detained || a._isVip) continue;
        // 伏击者呼吸回血：连续 5s 未受到伤害则回复 1 滴血
        if (a.alien) {
          const hpCur = a._extHp | 0;
          const hpMax = (a._extHpMax | 0) || (cfg.ambushHp != null ? cfg.ambushHp : 2);
          if (a._escLastHp == null) a._escLastHp = hpCur;
          if (hpCur < a._escLastHp) {
            a._escRegenT = 5.0;
          }
          a._escLastHp = hpCur;
          if (hpCur > 0 && hpCur < hpMax) {
            a._escRegenT = (a._escRegenT != null ? a._escRegenT : 5.0) - dt;
            if (a._escRegenT <= 0) {
              a._extHp = Math.min(hpMax, hpCur + 1);
              a._escLastHp = a._extHp;
              a._escRegenT = 5.0;
              if (!G.spectMode && a === G.me && ctx.toast) {
                ctx.toast('脱离战斗，回复 1 滴血（' + a._extHp + '/' + hpMax + '）');
              }
            }
          } else {
            a._escRegenT = 5.0;
          }
        }
        const d = Math.hypot(a.x - vip.x, a.y - vip.y);
        if (d <= auraR) {
          if (a.alien) ambushNear++;
          else {
            guardsNear++;
            a._inVipAura = true;
            // 护卫贴身护航持续计分：平衡护卫与伏击方评分差距
            if (!a._isVip && ctx.addStat) {
              const rate = (global.SKSanity && global.SKSanity.SCORE && global.SKSanity.SCORE.escortGuardAuraPerSec != null)
                ? global.SKSanity.SCORE.escortGuardAuraPerSec : 0.28;
              a._escAuraAcc = (a._escAuraAcc || 0) + dt * rate;
              if (a._escAuraAcc >= 1) {
                const pts = Math.floor(a._escAuraAcc);
                a._escAuraAcc -= pts;
                ctx.addStat(a, pts, 'escortAura', pts);
              }
            }
          }
        }
      }
      st.guardsNear = guardsNear;
      st.ambushNear = ambushNear;

      // 博士自保扫射（6.5 格半径 360° 全圆 8 发扫射，15s 冷却；当感应圈内伏击者 >= 2 名时触发）
      const burstCount = cfg.vipBurstCount != null ? cfg.vipBurstCount : 8;
      const burstIntv = cfg.vipBurstInterval != null ? cfg.vipBurstInterval : 0.22;
      const burstCD = cfg.vipBurstCD != null ? cfg.vipBurstCD : 15;
      const burstResetHp = cfg.vipBurstResetHp != null ? cfg.vipBurstResetHp : 30;
      const burstRange = cfg.vipBurstRange != null ? cfg.vipBurstRange : 6.5;
      const burstMinAmbush = cfg.vipBurstMinAmbush != null ? cfg.vipBurstMinAmbush : 2;
      const burstFull = cfg.vipBurstFullCircle !== false;
      if ((vip._vipBurstCD || 0) > 0) vip._vipBurstCD = Math.max(0, vip._vipBurstCD - dt);

      // 首次血量跌破配置阈值（vipBurstResetHp，现 1000）时立刻刷新反击冷却
      if (!st.vipBurstResetDone && (vip._extHp | 0) < burstResetHp) {
        st.vipBurstResetDone = true;
        vip._vipBurstCD = 0;
        if (st.tel && st.tel.vip) st.tel.vip.burstResets++;
        if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.85, dur: 0.85 });
        if (!G.simMode && ctx.banner) {
          ctx.banner('博士血量首次低于 ' + burstResetHp + '！反击扫射冷却已立刻刷新！', 3.5);
        }
      }

      if (!vip._vipBurst && (vip._vipBurstCD || 0) <= 0 && ambushNear >= burstMinAmbush) {
        let nearThreat = null;
        let nearThreatD = burstRange;
        for (let i = 0; i < G.agents.length; i++) {
          const al = G.agents[i];
          if (!al || !al.alien || !al.alive || al.downed) continue;
          const d = Math.hypot(al.x - vip.x, al.y - vip.y);
          if (d <= nearThreatD && (!ctx.losNow || ctx.losNow(vip.x, vip.y, al.x, al.y))) {
            nearThreatD = d;
            nearThreat = al;
          }
        }
        if (nearThreat) {
          const initAng = Math.atan2(nearThreat.y - vip.y, nearThreat.x - vip.x);
          vip._vipBurst = {
            left: burstCount,
            total: burstCount,
            t: 0,
            baseAng: initAng,
            ang: initAng,
            fullCircle: burstFull
          };
          if (st.tel && st.tel.vip) st.tel.vip.bursts++;
          if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.65, dur: 0.65 });
          if (!G.simMode && ctx.toast) {
            const dMe = (!G.spectMode && G.me) ? Math.hypot(G.me.x - vip.x, G.me.y - vip.y) : 0;
            if (G.spectMode || dMe <= 16) ctx.toast('博士触发 6.5 格全圆自保扫射！');
          }
        }
      }

      if (vip._vipBurst && vip._vipBurst.left > 0) {
        vip._vipBurst.t -= dt;
        if (vip._vipBurst.t <= 0) {
          vip._vipBurst.t = burstIntv;
          const shotIdx = Math.max(0, (vip._vipBurst.total || burstCount) - vip._vipBurst.left);
          vip._vipBurst.left--;
          const baseAng = vip._vipBurst.baseAng != null ? vip._vipBurst.baseAng : (vip._vipBurst.ang || 0);
          const isFull = !!vip._vipBurst.fullCircle;
          // 6.5 格 360° 全圆范围：优先锁定 6.5 格内任意方向可见伏击者，同时奇数发 360° 环形扫射清场
          let bestAl = null;
          let bestAlD = burstRange;
          for (let i = 0; i < G.agents.length; i++) {
            const al = G.agents[i];
            if (!al || !al.alien || !al.alive || al.downed) continue;
            const d = Math.hypot(al.x - vip.x, al.y - vip.y);
            if (d > bestAlD || (ctx.losNow && !ctx.losNow(vip.x, vip.y, al.x, al.y))) continue;
            if (!isFull) {
              let diff = Math.abs(Math.atan2(al.y - vip.y, al.x - vip.x) - baseAng);
              if (diff > Math.PI) diff = 2 * Math.PI - diff;
              if (diff > Math.PI / 2) continue;
            }
            bestAlD = d;
            bestAl = al;
          }
          const totalN = Math.max(2, vip._vipBurst.total || burstCount);
          const sweepAng = isFull
            ? (baseAng + (shotIdx / totalN) * Math.PI * 2)
            : (baseAng + ((shotIdx / (totalN - 1)) * 2 - 1) * (Math.PI / 2) * 0.92);
          const ang = (bestAl && (shotIdx % 2 === 0 || bestAlD <= 3.0))
            ? Math.atan2(bestAl.y - vip.y, bestAl.x - vip.x)
            : sweepAng;
          vip._vipBurst.ang = ang;
          vip._aimAng = ang;
          vip.face = Math.cos(ang) >= 0 ? 1 : -1;
          const bSpd = (global.SKSanity && global.SKSanity.BRAWL && global.SKSanity.BRAWL.bulletSpeed) || 30;
          const bDist = (global.SKSanity && global.SKSanity.BRAWL && global.SKSanity.BRAWL.bulletMaxDist) || 54;
          G.bullets = G.bullets || [];
          G.bullets.push({
            owner: vip.i,
            x: vip.x,
            y: vip.y,
            vx: Math.cos(ang) * bSpd,
            vy: Math.sin(ang) * bSpd,
            ang: ang,
            t: bDist / bSpd,
            isBurst: true
          });
          if (st.tel && st.tel.vip) st.tel.vip.burstShots++;
          if (G.fx) {
            G.fx.push({
              type: 'muzzle',
              x: vip.x + Math.cos(ang) * 0.55,
              y: vip.y + Math.sin(ang) * 0.55,
              t: 0.16,
              dur: 0.16,
              ang: ang
            });
          }
          if (!G.simMode && global.SKSound && typeof global.SKSound.shot === 'function') {
            const vol = typeof global.SKSound.volAt === 'function' ? global.SKSound.volAt(vip.x, vip.y, 0.6) : 0.45;
            if (vol > 0.02) global.SKSound.shot(vol);
          }
          if (vip._vipBurst.left <= 0) {
            vip._vipBurst = null;
            vip._vipBurstCD = burstCD;
          }
        }
      }

      if ((vip._pathCD || 0) > 0) vip._pathCD = Math.max(0, vip._pathCD - dt);

      const wps = st.wps || [];
      if (wps.length > 0 && !st.vipArrived) {
        const wpIdx = Math.max(0, Math.min(wps.length - 1, st.wpIdx | 0));
        const wp = wps[wpIdx];

        if (G.botProtected) {
          const vipNowRid = ctx.roomIdAt ? ctx.roomIdAt(vip.x, vip.y) : null;
          const actMode = cfg.botActivateMode || 'inRoom';
          const actDelay = Math.max(0, cfg.botActivateDelaySec != null ? cfg.botActivateDelaySec : 0);
          if (!st.botHoldT) st.botHoldT = { secbot: 0, medbot: 0 };
          const kinds = ['secbot', 'medbot'];
          for (let ki = 0; ki < kinds.length; ki++) {
            const kind = kinds[ki];
            if (!G.botProtected[kind]) continue;
            const bRid = botRoomId(ctx, kind);
            const cond = actMode === 'waypoint'
              ? (wp && wp.rid === bRid)
              : (vipNowRid === bRid || (wp && wp.rid === bRid && Math.hypot(vip.x - wp.x, vip.y - wp.y) <= 3.6));
            if (cond) {
              st.botHoldT[kind] = (st.botHoldT[kind] || 0) + dt;
              if (st.botHoldT[kind] + 1e-6 >= actDelay) activateBot(ctx, G, kind);
            } else {
              st.botHoldT[kind] = 0;
            }
          }
        }
        // 提前量窗口退出条件：机器人被击毁、博士已入该舱室、或个体阵亡/倒地
        for (let i = 0; i < G.agents.length; i++) {
          const ag = G.agents[i];
          if (!ag || !ag._preemptBot) continue;
          if (!ag.alive || ag.downed || !isPreemptWindow(ctx, G, vip, ag._preemptBot)) {
            ag._preemptBot = null;
          }
        }

        if (st.medHealing) {
          st.vipMoving = false;
          vip.moving = false;
          vip.path = null;
          const mb = G.bots && G.bots.medbot;
          if (mb && !G.medbotDead) {
            // 医疗无人机悬停贴近博士身旁施治
            const tx = vip.x + 1.1;
            const ty = vip.y - 0.8;
            mb.x += (tx - mb.x) * Math.min(1, dt * 4);
            mb.y += (ty - mb.y) * Math.min(1, dt * 4);
            mb.face = (vip.x < mb.x) ? -1 : 1;
          }
          // 判定中断条件：医疗无人机被击毁 或 博士期间受到伤害（按上一次治疗后血量对比）
          if (G.medbotDead) {
            st.medHealing = false;
            st.medHealT = 0;
            st.medHealDone = true;
            if (st.tel && st.tel.heal) { st.tel.heal.interruptedBot++; st.tel.heal.gained += (st.medHealGained | 0); }
            st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
            vip._wpTargetIdx = -1;
            vip._pathCD = 0;
            if (!G.simMode && ctx.banner) ctx.banner('医疗无人机已被击毁！博士治疗中断，继续前行！', 3.5);
          } else if ((vip._extHp | 0) < (st.medHealLastHp | 0)) {
            st.medHealing = false;
            st.medHealT = 0;
            st.medHealDone = true;
            if (st.tel && st.tel.heal) { st.tel.heal.interruptedHit++; st.tel.heal.gained += (st.medHealGained | 0); }
            st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
            vip._wpTargetIdx = -1;
            vip._pathCD = 0;
            if (!G.simMode && ctx.banner) ctx.banner('博士在治疗期间受到伤害，回血进程被打断！', 3.5);
          } else {
            const totalHealSec = cfg.medHealSec != null ? cfg.medHealSec : 10;
            const p1Sec = cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5;
            const p1Rate = cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 50;
            const p2Rate = cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 100;
            const tickSec = cfg.medHealTickSec != null ? cfg.medHealTickSec : 0.2;
            const fullHp = vip._extHpMax || (cfg.vipHp != null ? cfg.vipHp : 3000);

            const prevEl = st.medHealElapsed || 0;
            const nextEl = Math.min(totalHealSec, prevEl + dt);
            const effDt = Math.max(0, nextEl - prevEl);
            st.medHealElapsed = nextEl;
            st.medHealT = Math.max(0, totalHealSec - nextEl);

            // 固定 tick 整数结算，避免浮点尾数
            st.medHealTickT = (st.medHealTickT || 0) + effDt;
            while (st.medHealTickT >= tickSec - 1e-6) {
              st.medHealTickT = Math.max(0, st.medHealTickT - tickSec);
              const rateNow = (st.medHealElapsed <= p1Sec + 1e-6) ? p1Rate : p2Rate;
              const tickHeal = Math.max(1, Math.round(rateNow * tickSec));
              const hRes = global.SKSanity && global.SKSanity.hpHeal
                ? global.SKSanity.hpHeal(vip._extHp, tickHeal, fullHp)
                : { hp: Math.min(fullHp, (vip._extHp | 0) + tickHeal), gained: Math.max(0, Math.min(fullHp, (vip._extHp | 0) + tickHeal) - (vip._extHp | 0)) };
              vip._extHp = hRes.hp;
              st.medHealLastHp = hRes.hp;
              st.medHealGained = (st.medHealGained | 0) + hRes.gained;
            }

            st.medFxT = (st.medFxT || 0) - dt;
            if (st.medFxT <= 0) {
              st.medFxT = 0.6;
              if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.55, dur: 0.55 });
            }
            if (st.medHealT <= 0) {
              const gained = st.medHealGained | 0;
              st.medHealing = false;
              st.medHealT = 0;
              st.medHealDone = true;
              if (st.tel && st.tel.heal) { st.tel.heal.completed++; st.tel.heal.gained += gained; }
              st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
              vip._wpTargetIdx = -1;
              vip._pathCD = 0;
              if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 1.2, dur: 1.2 });
              if (!G.simMode && ctx.banner) {
                ctx.banner('医疗无人机治疗完成！博士累计回复 +' + gained + ' 血（当前 ' + vip._extHp + '/' + fullHp + ' HP）！', 4.0);
              }
            }
          }
        } else if ((st.inspectT || 0) > 0) {
          if (guardsNear > 0) {
            st.inspectT = Math.max(0, st.inspectT - dt);
            // 巡视期间在当前舱室内绕小圈巡检（合法地面寻路，不站桩）
            const pts = st.inspectPts;
            if (pts && pts.length > 0 && ctx.stepMove) {
              const idx = Math.max(0, Math.min(pts.length - 1, st.inspectPtIdx | 0));
              const pt = pts[idx];
              const dp = Math.hypot(pt[0] - vip.x, pt[1] - vip.y);
              if (dp <= 0.9) {
                st.inspectPtIdx = (idx + 1) % pts.length;
                vip.path = null;
                vip._pathCD = 0;
              }
              const cur = pts[Math.max(0, Math.min(pts.length - 1, st.inspectPtIdx | 0))];
              if (!vip.path || !vip.path.length || (vip._pathCD || 0) <= 0) {
                vip._pathCD = 0.7;
                const p = calcPath(ctx, vip.x, vip.y, cur[0], cur[1]);
                vip.path = (p && p.length) ? p : [[cur[0], cur[1]]];
              }
              st.vipMoving = true;
              const spd = (ctx.moveSpeed ? ctx.moveSpeed(vip) : 5) * (cfg.vipSpeedMul != null ? cfg.vipSpeedMul : 0.925) * 0.72;
              ctx.stepMove(vip, dt, spd);
            } else {
              st.vipMoving = false;
              vip.moving = false;
              vip.path = null;
            }
            if (st.inspectT <= 0) {
              st.inspectT = 0;
              st.inspectRoom = '';
              st.inspectPts = null;
              st.inspectPtIdx = 0;
              st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
              vip._wpTargetIdx = -1;
              vip._pathCD = 0;
            }
          } else {
            st.vipMoving = false;
            vip.moving = false;
          }
        } else {
          if (guardsNear > 0 && wp) {
            st.vipMoving = true;
            if (!vip.path || !vip.path.length || vip._wpTargetIdx !== wpIdx || (vip._pathCD || 0) <= 0) {
              vip._wpTargetIdx = wpIdx;
              vip._pathCD = 0.65;
              const p = calcPath(ctx, vip.x, vip.y, wp.x, wp.y);
              vip.path = (p && p.length) ? p : [[wp.x, wp.y]];
            }
            const spd = (ctx.moveSpeed ? ctx.moveSpeed(vip) : 5) * (cfg.vipSpeedMul != null ? cfg.vipSpeedMul : 0.925);
            if (ctx.stepMove) ctx.stepMove(vip, dt, spd);
          } else {
            st.vipMoving = false;
            vip.moving = false;
          }

          if (wp) {
            const dWp = Math.hypot(wp.x - vip.x, wp.y - vip.y);
            const isFinal = wpIdx >= wps.length - 1;
            const goalR = cfg.goalRadius != null ? cfg.goalRadius : 3.6;
            if (isFinal) {
              if (dWp <= goalR) {
                st.vipArrived = true;
                st.vipMoving = false;
                vip.moving = false;
                vip.path = null;
              }
            } else if (dWp <= 2.2) {
              const fullHp = vip._extHpMax || (cfg.vipHp != null ? cfg.vipHp : 50);
              const medHealSec = cfg.medHealSec != null ? cfg.medHealSec : 10;
              if (wp.rid === 'med' && !st.medHealDone && !G.medbotDead && (vip._extHp | 0) < fullHp) {
                st.medHealing = true;
                if (st.tel && st.tel.heal) st.tel.heal.starts++;
                st.medHealT = medHealSec;
                st.medHealElapsed = 0;
                st.medHealAcc = 0;
                st.medHealStartHp = vip._extHp | 0;
                st.medHealLastHp = vip._extHp | 0;
                st.medHealGained = 0;
                st.medFxT = 0;
                st.vipMoving = false;
                vip.moving = false;
                vip.path = null;
                vip._wpTargetIdx = -1;
                vip._pathCD = 0;
                if (!G.simMode && ctx.banner) {
                  ctx.banner('博士正在' + roomLabel(ctx, 'med') + '接受无人机治疗（前' + (cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5) + 's每秒+' + (cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 1) + '血，后' + ((cfg.medHealSec != null ? cfg.medHealSec : 10) - (cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5)) + 's每秒+' + (cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 2) + '血）· 受击打断 · 护卫队全面警戒！', 4.5);
                }
              } else {
                const inspectDur = cfg.inspectSec != null ? cfg.inspectSec : 5.0;
                const loopN = Math.max(2, cfg.inspectLoopPts != null ? cfg.inspectLoopPts : 2);
                const rm = (wp.rid && ctx.roomById) ? ctx.roomById(wp.rid) : null;
                const loopPts = [];
                if (rm && rm.rect) {
                  const cx = rm.rect[0] + rm.rect[2] / 2;
                  const cy = rm.rect[1] + rm.rect[3] / 2;
                  const rx = Math.max(1.5, Math.min(4.2, rm.rect[2] * 0.28));
                  const ry = Math.max(1.5, Math.min(3.2, rm.rect[3] * 0.28));
                  for (let k = 0; k < loopN; k++) {
                    const ang = (k / loopN) * Math.PI * 2 + 0.5;
                    const px = cx + Math.cos(ang) * rx;
                    const py = cy + Math.sin(ang) * ry;
                    const fp = (ctx.nearestFree && !(ctx.free && ctx.free(px, py))) ? ctx.nearestFree(px, py) : [px, py];
                    loopPts.push(fp);
                  }
                }
                st.inspectT = inspectDur;
                st.inspectRoom = wp.name;
                st.inspectPts = loopPts;
                st.inspectPtIdx = 0;
                st.vipMoving = false;
                vip.moving = false;
                vip.path = null;
                vip._wpTargetIdx = -1;
                vip._pathCD = 0;
                if (!G.simMode) {
                  const totalRooms = Math.max(1, wps.length - 1);
                  const msg = '博士正在巡检 ' + wp.name + '（第 ' + wpIdx + '/' + totalRooms + ' 舱）…';
                  if (ctx.banner) ctx.banner(msg, Math.max(2.2, inspectDur + 0.3));
                  else if (ctx.toast) ctx.toast(msg);
                }
              }
            }
          }
        }
      } else {
        st.vipMoving = false;
      }

      st.vipProg = computeVipProg(vip, st);
    },

    onKill: function (ctx, killer, victim) {
      const G = ctx.G;
      const st = G && G.modeState;
      const cfg = getCfg(ctx);
      if (!st || !victim) return;
      if (victim._isVip) {
        st.vipDead = true;
      } else {
        victim._respawnT = victim.alien
          ? (cfg.ambushRespawnSec != null ? cfg.ambushRespawnSec : 5.5)
          : (cfg.guardRespawnSec != null ? cfg.guardRespawnSec : 5.5);
      }
    },

    aiTick: function (ctx, a, dt) {
      const G = ctx.G;
      if (!a || !a.alive || a.downed || a.detained || (a.stunT || 0) > 0) return true;
      if (a._isVip) return true;

      const cfg = getCfg(ctx);
      const vip = getVip(G);
      const B = global.SKBotBase;
      if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dt);
      if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - dt);
      if ((a._aiKnifeCD || 0) > 0) a._aiKnifeCD = Math.max(0, a._aiKnifeCD - dt);

      if (!a.alien) {
        // 护卫方 AI（复用 SKBotBase 基座 + AI_PROFILES.escort.guard 蒸馏权重）
        const gp = B ? B.profile('escort', 'guard') : {};
        const stAlert = !!(G.modeState && G.modeState.medHealing);
        const doorInfo = B ? B.nearestDoor(G, a.x, a.y) : { door: null, dist: 1e9 };
        const nearDoorObj = doorInfo.door;
        const nearDoorD = doorInfo.dist;
        const nearDoorNow = nearDoorD < 1.65;
        const doorBlockedNow = nearDoorNow && ((a._doorWaitT || 0) > 0.12 || nearDoorD < 1.25);

        const inDarkRoom = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
        const bestDistCap = (stAlert || doorBlockedNow)
          ? (inDarkRoom ? (gp.alertRangeDark || 6.5) : (gp.alertRangeLit || 9.5))
          : (inDarkRoom ? (gp.fireRangeDark || 4.5) : (gp.fireRangeLit || 7.0));
        const scan = B
          ? B.findNearestEnemy(ctx, a, bestDistCap, function (al) { return !!al.alien; })
          : { tgt: null, dist: 1e9 };
        const bestEnemy = scan.tgt;
        const bestDist = scan.dist;

        if (bestEnemy && B) {
          B.engage(ctx, a, bestEnemy, bestDist, {
            allowKnife: false,
            fireRange: bestDistCap,
            fireCD: (stAlert || doorBlockedNow) ? (gp.alertFireCD || 0.85) : (gp.fireCD || 1.15)
          });
        }

        // 提前量护卫分流：前出至刚激活机器人附近布防，避门框防扎堆
        if (a._preemptBot && isPreemptWindow(ctx, G, vip, a._preemptBot)) {
          const bp = ctx.botPos ? ctx.botPos(a._preemptBot) : null;
          if (bp) {
            a._slotCD = Math.max(0, (a._slotCD || 0) - dt);
            const peers = collectAliveGuards(G);
            if (!a._preemptSpot || a._slotCD <= 0) {
              a._slotCD = gp.slotRefreshSec != null ? gp.slotRefreshSec : 0.35;
              const ringPts = [
                [bp.x + 2.2, bp.y], [bp.x - 2.2, bp.y],
                [bp.x, bp.y + 2.2], [bp.x, bp.y - 2.2],
                [bp.x + 1.8, bp.y + 1.6], [bp.x - 1.8, bp.y - 1.6]
              ];
              let pick = null, pickSc = -1e9;
              for (let ri = 0; ri < ringPts.length; ri++) {
                const raw = ringPts[ri];
                const cp = (ctx.free && !ctx.free(raw[0], raw[1]) && ctx.nearestFree) ? ctx.nearestFree(raw[0], raw[1]) : raw;
                const sc = B ? B.scoreSpot(ctx, a, cp[0], cp[1], {
                  doorPad: gp.doorAvoidR || 1.9,
                  crowdPad: gp.crowdAvoidR || 1.9,
                  peers: peers,
                  anchor: bp,
                  anchorMaxR: 3.6,
                  enemy: bestEnemy,
                  prefMin: gp.prefRangeMin || 3.2,
                  prefMax: gp.prefRangeMax || 6.8
                }) : 0;
                if (sc > pickSc) { pickSc = sc; pick = cp; }
              }
              a._preemptSpot = pick || [bp.x, bp.y];
            }
            const dSpot = Math.hypot(a._preemptSpot[0] - a.x, a._preemptSpot[1] - a.y);
            if (dSpot > 0.9) {
              if (B) B.pathTo(ctx, a, a._preemptSpot[0], a._preemptSpot[1], 0.45);
              else pathAgentTo(ctx, a, a._preemptSpot[0], a._preemptSpot[1], 0.45);
              if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
            } else {
              a.path = null;
              a.moving = false;
            }
            return true;
          }
        } else if (a._preemptBot) {
          a._preemptBot = null;
        }

        if (vip && vip.alive && !vip.downed) {
          const st = G.modeState || {};
          const auraR = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.2;
          // 选位评分按蒸馏节流间隔缓存，避免 60Hz 高频调用 nearestFree
          a._slotCD = Math.max(0, (a._slotCD || 0) - dt);
          const guardPeers = collectAliveGuards(G);
          const crowdedNow = B ? B.isCrowded(guardPeers, a, 1.45) : false;

          if (!a._slotPt || a._slotCD <= 0 || doorBlockedNow) {
            a._slotCD = gp.slotRefreshSec != null ? gp.slotRefreshSec : 0.35;
            const wps = st.wps || [];
            const nextWp = wps[Math.max(0, Math.min(wps.length - 1, st.wpIdx | 0))];

            let fwdAng = 0;
            if (vip.path && vip.path.length) {
              fwdAng = Math.atan2(vip.path[0][1] - vip.y, vip.path[0][0] - vip.x);
            } else if (nextWp) {
              fwdAng = Math.atan2(nextWp.y - vip.y, nextWp.x - vip.x);
            }

            let roleIdx = 0;
            for (let gi = 0; gi < guardPeers.length; gi++) {
              if (guardPeers[gi] === a) { roleIdx = gi; break; }
            }
            const formation = stAlert
              ? [
                  { angOff: 0.0, dist: 3.8 },
                  { angOff: 0.63, dist: 3.8 },
                  { angOff: -0.63, dist: 3.8 },
                  { angOff: 1.26, dist: 3.6 },
                  { angOff: -1.26, dist: 3.6 },
                  { angOff: 1.88, dist: 3.6 },
                  { angOff: -1.88, dist: 3.6 },
                  { angOff: 2.51, dist: 3.7 },
                  { angOff: -2.51, dist: 3.7 },
                  { angOff: 3.14, dist: 3.8 }
                ]
              : [
                  { angOff: 0.22, dist: 3.3 },
                  { angOff: -0.22, dist: 3.3 },
                  { angOff: 0.80, dist: 3.0 },
                  { angOff: -0.80, dist: 3.0 },
                  { angOff: 1.40, dist: 3.1 },
                  { angOff: -1.40, dist: 3.1 },
                  { angOff: 2.05, dist: 3.1 },
                  { angOff: -2.05, dist: 3.1 },
                  { angOff: 2.70, dist: 3.2 },
                  { angOff: -2.70, dist: 3.2 }
                ];
            const slot = formation[roleIdx % formation.length];
            const baseAng = fwdAng + slot.angOff;
            const baseDist = stAlert ? slot.dist : Math.min(auraR * 0.90, slot.dist);

            const candidates = [];
            if (doorBlockedNow && nearDoorObj) {
              const outAng = Math.atan2(a.y - nearDoorObj.y, a.x - nearDoorObj.x);
              const spreadSign = (roleIdx % 2 === 0) ? 1 : -1;
              candidates.push([a.x + Math.cos(outAng + spreadSign * 0.65) * 2.6, a.y + Math.sin(outAng + spreadSign * 0.65) * 2.6]);
              candidates.push([a.x + Math.cos(outAng - spreadSign * 0.65) * 2.6, a.y + Math.sin(outAng - spreadSign * 0.65) * 2.6]);
              candidates.push([a.x + Math.cos(outAng) * 2.8, a.y + Math.sin(outAng) * 2.8]);
              if (bestEnemy && bestDist > 4.2) {
                const toE = Math.atan2(bestEnemy.y - a.y, bestEnemy.x - a.x);
                candidates.push([a.x + Math.cos(toE + spreadSign * 0.45) * 2.5, a.y + Math.sin(toE + spreadSign * 0.45) * 2.5]);
              }
            } else if (bestEnemy && bestDist <= (gp.kiteDist || 3.0)) {
              const awayAng = Math.atan2(a.y - bestEnemy.y, a.x - bestEnemy.x);
              candidates.push([a.x + Math.cos(awayAng) * 2.4, a.y + Math.sin(awayAng) * 2.4]);
            }

            candidates.push(
              [vip.x + Math.cos(baseAng) * baseDist, vip.y + Math.sin(baseAng) * baseDist],
              [vip.x + Math.cos(baseAng + 0.55) * baseDist, vip.y + Math.sin(baseAng + 0.55) * baseDist],
              [vip.x + Math.cos(baseAng - 0.55) * baseDist, vip.y + Math.sin(baseAng - 0.55) * baseDist]
            );

            let bestPt = null;
            let bestSc = -1e9;
            for (let ci = 0; ci < candidates.length; ci++) {
              const raw = candidates[ci];
              const cp = (ctx.free && !ctx.free(raw[0], raw[1]) && ctx.nearestFree)
                ? ctx.nearestFree(raw[0], raw[1])
                : raw;
              const sc = B
                ? B.scoreSpot(ctx, a, cp[0], cp[1], {
                    doorPad: gp.doorAvoidR || 1.9,
                    crowdPad: gp.crowdAvoidR || 1.9,
                    peers: guardPeers,
                    anchor: vip,
                    anchorMaxR: auraR * 0.95,
                    relaxAnchor: doorBlockedNow,
                    enemy: bestEnemy,
                    prefMin: gp.prefRangeMin || 3.2,
                    prefMax: gp.prefRangeMax || 6.8
                  })
                : 0;
              if (sc > bestSc) {
                bestSc = sc;
                bestPt = cp;
              }
            }
            a._slotPt = bestPt || [vip.x, vip.y];
          }

          const pt = a._slotPt;
          const dVip = Math.hypot(vip.x - a.x, vip.y - a.y);
          const dSlot = Math.hypot(pt[0] - a.x, pt[1] - a.y);
          const inAura = dVip <= auraR * 0.95;

          if (doorBlockedNow || nearDoorNow || crowdedNow || !inAura || dSlot > 1.5) {
            if (B) B.pathTo(ctx, a, pt[0], pt[1], 0.45);
            else pathAgentTo(ctx, a, pt[0], pt[1], 0.45);
            if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
          } else {
            a.path = null;
            a.moving = false;
          }
        }
        return true;
      }

      // 伏击方 AI（复用 SKBotBase 基座 + AI_PROFILES.escort.ambush 蒸馏权重）
      const ap = B ? B.profile('escort', 'ambush') : {};

      // 提前量伏击分流：优先抢拆刚激活的机器人；途中遇贴身护卫(<2.6格)先交火自卫
      if (a._preemptBot && isPreemptWindow(ctx, G, vip, a._preemptBot)) {
        const bp = ctx.botPos ? ctx.botPos(a._preemptBot) : null;
        if (bp) {
          const dBot = Math.hypot(bp.x - a.x, bp.y - a.y);
          const hasBotLos = !ctx.losNow || ctx.losNow(a.x, a.y, bp.x, bp.y);
          const selfDef = B ? B.findNearestEnemy(ctx, a, 2.6, function (h) { return !h.alien && !h._isVip; }) : { tgt: null, dist: 1e9 };
          if (selfDef.tgt && B) {
            B.engage(ctx, a, selfDef.tgt, selfDef.dist, {
              allowKnife: true,
              knifeRange: (global.SKSanity && global.SKSanity.REACH && global.SKSanity.REACH.knife) || 1.5,
              fireRange: ap.fireRange || 7.5,
              fireCD: ap.fireCD || 0.85,
              knifeCD: ap.knifeCD || 1.0
            });
          } else {
            const knifeR = (global.SKSanity && global.SKSanity.REACH && global.SKSanity.REACH.knife) || 1.5;
            if (dBot <= knifeR + 0.25 && hasBotLos && (a.knife | 0) >= 1 && (a._aiKnifeCD || 0) <= 0 && ctx.knifeBot) {
              a._aiKnifeCD = ap.knifeCD || 1.0;
              ctx.knifeBot(a, a._preemptBot);
              return true;
            }
            if (dBot <= (ap.fireRange || 7.5) && hasBotLos && (a.bullet | 0) >= 1 && (a._aiFireCD || 0) <= 0 && ctx.fireShotBot) {
              a._aimAng = Math.atan2(bp.y - a.y, bp.x - a.x);
              a._aiFireCD = ap.fireCD || 0.85;
              ctx.fireShotBot(a, a._preemptBot);
            }
          }
          if (dBot > (ap.pipeTriggerDist || 13) && (a._pipeCD || 0) <= 0 && B) {
            const bPipe = B.pickBestPipe(ctx, a, bp, 3.5, ap.pipeMinGain || 3.0);
            if (bPipe) {
              a.x = bPipe.x;
              a.y = bPipe.y;
              a.path = null;
              a.moving = false;
              a._pipeCD = cfg.ambushPipeCD != null ? cfg.ambushPipeCD : 25;
              if (G.modeState && G.modeState.tel && G.modeState.tel.pipe) G.modeState.tel.pipe.byTeam[a.alien ? 'alien' : 'human']++;
              a.pipeRushT = 0;
              if (G.fx) G.fx.push({ type: 'pipefx', x: bPipe.x, y: bPipe.y, t: 0.8, dur: 0.8 });
              return true;
            }
          }
          if (dBot > 1.35) {
            if (B) B.pathTo(ctx, a, bp.x, bp.y, 0.55);
            else pathAgentTo(ctx, a, bp.x, bp.y, 0.55);
            if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
          }
          return true;
        }
      } else if (a._preemptBot) {
        a._preemptBot = null;
      }
      if (vip && vip.alive && !vip.downed) {
        const dVip = Math.hypot(vip.x - a.x, vip.y - a.y);
        const myRid = ctx.roomIdAt ? ctx.roomIdAt(a.x, a.y) : null;
        if (myRid && myRid !== 'corridor' && myRid !== 'bridge' && G.lit && G.lit[myRid] && (a._roomSabLeft | 0) > 0 && dVip <= (ap.sabMaxVipDist || 12)) {
          const sabDur = cfg.roomSabDurSec != null ? cfg.roomSabDurSec : 20;
          a._roomSabLeft = Math.max(0, (a._roomSabLeft | 0) - 1);
          if (G.modeState && G.modeState.tel && G.modeState.tel.sab) G.modeState.tel.sab.uses++;
          G.roomOut = G.roomOut || {};
          G.roomOut[myRid] = Math.max(G.roomOut[myRid] || 0, sabDur);
          if (ctx.setRoomLit) ctx.setRoomLit(myRid, false);
          if (G.fx) G.fx.push({ type: 'spark', x: a.x, y: a.y, t: 0.9, dur: 0.9 });
        }
        if (dVip > (ap.pipeTriggerDist || 13) && (a._pipeCD || 0) <= 0 && B) {
          const bestPipe = B.pickBestPipe(ctx, a, vip, 3.5, ap.pipeMinGain || 3.0);
          if (bestPipe) {
            a.x = bestPipe.x;
            a.y = bestPipe.y;
            a.path = null;
            a.moving = false;
              a._pipeCD = cfg.ambushPipeCD != null ? cfg.ambushPipeCD : 25;
              if (G.modeState && G.modeState.tel && G.modeState.tel.pipe) G.modeState.tel.pipe.byTeam[a.alien ? 'alien' : 'human']++;
              a.pipeRushT = 0;
              if (G.fx) G.fx.push({ type: 'pipefx', x: bestPipe.x, y: bestPipe.y, t: 0.8, dur: 0.8 });
              return true;
          }
        }
      }

      // 选取袭击目标：优先 VIP，贴身遇阻时顺手切掉身边护卫
      let nearGuard = null;
      let nearGuardD = 1e9;
      for (let i = 0; i < G.agents.length; i++) {
        const h = G.agents[i];
        if (!h || h.alien || !h.alive || h.downed || h._isVip) continue;
        const d = Math.hypot(h.x - a.x, h.y - a.y);
        if (d < nearGuardD) {
          nearGuardD = d;
          nearGuard = h;
        }
      }

      let atkTgt = (vip && vip.alive && !vip.downed) ? vip : nearGuard;
      if (vip && vip.alive && !vip.downed && nearGuard) {
        const dVipNow = Math.hypot(vip.x - a.x, vip.y - a.y);
        if (nearGuardD < 2.6 && dVipNow > 3.2) {
          atkTgt = nearGuard;
        }
      }

      if (atkTgt) {
        const dTgt = Math.hypot(atkTgt.x - a.x, atkTgt.y - a.y);
        const hasLos = !ctx.losNow || ctx.losNow(a.x, a.y, atkTgt.x, atkTgt.y);
        const knifeR = (global.SKSanity && global.SKSanity.REACH && global.SKSanity.REACH.knife) || 1.5;

        if (dTgt <= knifeR && hasLos && (a.knife | 0) >= 1 && (a._aiKnifeCD || 0) <= 0) {
          a._aiKnifeCD = 1.0;
          if (ctx.knife) ctx.knife(a, atkTgt);
          return true;
        }

        if (dTgt <= 7.5 && dTgt > knifeR && hasLos && (a.bullet | 0) >= 1 && (a._aiFireCD || 0) <= 0) {
          a._aimAng = Math.atan2(atkTgt.y - a.y, atkTgt.x - a.x);
          a._aiFireCD = 0.85;
          if (ctx.fireShot) ctx.fireShot(a, atkTgt);
        }

        if (dTgt > 1.05) {
          pathAgentTo(ctx, a, atkTgt.x, atkTgt.y, 0.55);
          if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
        }
      }

      return true;
    },

    collectInteractions: function (ctx, me, out) {
      const G = ctx.G;
      const st = G && G.modeState;
      if (!st || !me || !me.alien || !me.alive || me.downed || !Array.isArray(out)) return;
      const cfg = getCfg(ctx);
      const rid = ctx.roomIdAt ? ctx.roomIdAt(me.x, me.y) : null;
      if (!rid || rid === 'corridor' || rid === 'bridge') return;
      const rname = ctx.roomNameById ? ctx.roomNameById(rid) : rid;
      if ((me._roomSabLeft | 0) > 0 && (!G.lit || G.lit[rid] !== false)) {
        const sabDur = cfg.roomSabDurSec != null ? cfg.roomSabDurSec : 20;
        out.push({
          id: 'escort_sab_room',
          x: me.x,
          y: me.y,
          agent: me,   /* 提示挂在自己的头顶：渲染用插值坐标，避免随移动颤动 */
          short: '破坏' + rname,
          pill: '[E] 破坏当前舱室电源 · ' + rname + '（熄灯 ' + sabDur + 's · 全局仅 1 次）',
          accent: 'rgba(224,87,79,.85)',
          fg: '#FFB3AC',
          run: function () {
            me._roomSabLeft = Math.max(0, (me._roomSabLeft | 0) - 1);
            G.roomOut = G.roomOut || {};
            G.roomOut[rid] = Math.max(G.roomOut[rid] || 0, sabDur);
            if (ctx.setRoomLit) ctx.setRoomLit(rid, false);
            if (G.fx) G.fx.push({ type: 'spark', x: me.x, y: me.y, t: 1.0, dur: 1.0 });
            if (!G.simMode && ctx.toast) ctx.toast('已破坏 ' + rname + ' 电源（熄灯 ' + sabDur + 's · 剩余断电 0 次）');
          }
        });
      }
    },

    isOver: function (ctx) {
      const G = ctx.G;
      const st = G && G.modeState;
      if (!st) return null;
      if (st.vipArrived) {
        const totalRooms = Math.max(1, (st.wps && st.wps.length > 1) ? (st.wps.length - 1) : 9);
        return { humanWin: true, reason: '博士已完成全船 ' + totalRooms + ' 舱巡检并安全返航！' };
      }
      if (st.vipDead) {
        return { humanWin: false, reason: '博士已被伏击击倒！' };
      }
      if (st.timeLeft <= 0) {
        return { humanWin: false, reason: '全船巡检超时，伏击方获胜！' };
      }
      return null;
    },

    hudMeta: function (ctx) {
      const G = ctx.G;
      const st = G && G.modeState;
      const cfg = getCfg(ctx);
      const vip = getVip(G);
      const hpMax = vip ? Math.max(1, vip._extHpMax || cfg.vipHp || 20) : (cfg.vipHp || 20);
      const hp = vip ? Math.max(0, vip._extHp | 0) : 0;
      const progPct = Math.round(((st && st.vipProg) || 0) * 100);
      const tLeft = st ? Math.max(0, Math.ceil(st.timeLeft || 0)) : 0;
      const wp = st && st.wps && st.wps[st.wpIdx];
      const goalName = wp ? wp.name : roomLabel(ctx, cfg.goalRoom || 'bridge');
      const moving = !!(st && st.vipMoving);
      const inspecting = !!(st && (st.inspectT || 0) > 0);
      const statusText = (st && st.medHealing)
        ? (roomLabel(ctx, 'med') + '治疗 ' + Math.ceil(st.medHealT || 0) + 's · 全面警戒')
        : (inspecting
          ? ('巡检 ' + (st.inspectRoom || goalName) + ' ' + Math.ceil(st.inspectT) + 's')
          : (moving ? '护送推进中' : '护送停滞'));
      let roleText = '';
      if (!G.spectMode && G.me) {
        const me = G.me;
        const hpM = Math.max(1, (me._extHpMax | 0) || 2);
        const hpC = Math.max(0, Math.min(hpM, me._extHp == null ? hpM : (me._extHp | 0)));
        const bMax = me.alien ? (cfg.ambushBulletMax != null ? cfg.ambushBulletMax : 2) : (cfg.bulletMax != null ? cfg.bulletMax : 2);
        const bCur = me.bullet | 0;
        const bTxt = bCur + '/' + bMax + (bCur < bMax ? ('(' + Math.max(0, Math.ceil(me._bulletRegenT || 0)) + 's+1)') : '(满)');
        if (!me.alive || me.downed) {
          roleText = (me.alien ? '伏击手' : '护卫') + ' · 复活中 ' + Math.max(0, Math.ceil(me._respawnT || 0)) + 's';
        } else if (me.alien) {
          const kTxt = ((me.knife | 0) >= 1 && (me.knifeCD || 0) <= 0) ? '就绪' : (Math.max(0, Math.ceil(me.knifeCD || 0)) + 's');
          const pTxt = (me._pipeCD || 0) > 0 ? (Math.ceil(me._pipeCD) + 's') : '就绪';
          roleText = '伏击手 · 生命 ' + hpC + '/' + hpM + ' · 子弹 ' + bTxt + ' · 出刀 ' + kTxt + ' · 管道 ' + pTxt + ' · 断电 ' + (me._roomSabLeft | 0) + '/1';
        } else {
          roleText = '护卫 · 生命 ' + hpC + '/' + hpM + ' · 子弹 ' + bTxt + ' · 医疗包 ' + (me.medkit | 0);
        }
      }
      const burstStr = (vip && vip.alive && !vip.downed)
        ? (vip._vipBurst ? ('扫射中 ' + vip._vipBurst.left + '发') : ((vip._vipBurstCD || 0) > 0 ? ('反击冷却 ' + Math.ceil(vip._vipBurstCD) + 's') : '反击就绪'))
        : '';
      return {
        title: '护送博士',
        roleText: roleText,
        prog: progPct,
        progMax: 100,
        progLabel: '巡检',
        humLabel: '护卫方',
        aliLabel: '伏击方',
        hideNight: true,
        hideTimer: true,
        hidePersonal: true,
        hideTasks: true,
        timeLeft: tLeft,
        vipHp: hp,
        vipHpMax: hpMax,
        vipMoving: moving,
        guardsNear: st ? (st.guardsNear | 0) : 0,
        ambushNear: st ? (st.ambushNear | 0) : 0,
        targetRoom: goalName,
        text: '护送博士巡检全船 · 进度 ' + progPct + '% · 目标 ' + goalName + ' · 博士 ' + hp + '/' + hpMax + ' HP'
          + (burstStr ? (' · ' + burstStr) : '')
          + ' · ' + statusText,
        tip: !G.spectMode && G.me
          ? (G.me.alien
            ? '伏击方：沿途伏击博士 · 空格 开枪 · Q 出刀 · E 钻管道/拉闸断电 · 阻止博士完成全船巡检'
            : '护卫方：贴身护送博士走完全船 ' + Math.max(1, (st && st.wps && st.wps.length > 1) ? (st.wps.length - 1) : 9) + ' 舱 · 空格 开枪 · E 交互 · 别让博士倒下（医疗间可回血）')
          : '护送博士走完全船 ' + Math.max(1, (st && st.wps && st.wps.length > 1) ? (st.wps.length - 1) : 9) + ' 舱并安全返航 · 护卫方守人、伏击方截杀',
        downedTip: '你已阵亡 · ' + Math.ceil(Math.max(0, (G.me && G.me._respawnT) || 0)) + 's 后重生',
        deadTip: '你已阵亡 · ' + Math.ceil(Math.max(0, (G.me && G.me._respawnT) || 0)) + 's 后重生'
      };
    },

    scoreMeta: function (ctx, a) {
      const G = ctx.G;
      const st = G && G.modeState;
      if (!a) return null;
      if (a._isVip) {
        return {
          camp: '博士',
          campCol: '#F0C674',
          extra: (st && st.vipArrived) ? '全船巡检完成' : ((st && st.vipDead) ? '中途阵亡' : '全船巡检中')
        };
      }
      if (a.alien) {
        return { camp: '伏击方', campCol: '#FF8A7A' };
      }
      return { camp: '护卫方', campCol: '#5AA9FF' };
    },

    drawMiniOverlay: function (mc, T) {
      if (!mc || !mc.G || !mc.ctx) return;
      const G = mc.G;
      const st = G.modeState;
      if (!st) return;
      const ctx = mc.ctx;
      const x = mc.x;
      const y = mc.y;
      const k = mc.k;
      const wps = st.wps || [];
      const wpIdx = Math.max(0, Math.min(wps.length, st.wpIdx | 0));
      const vip = getVip(G);

      ctx.save();

      // 1. 全船外环实际 A* 巡检路线虚线（沿真实走廊与舱门折线绘制，已走过为暗绿色，前方未走为亮金色）
      const routeSegs = Array.isArray(st.routeSegs) ? st.routeSegs : [];
      function strokeMiniPoly(pts, style, lw, dashOff) {
        if (!pts || pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(x + pts[0][0] * k, y + pts[0][1] * k);
        for (let pi = 1; pi < pts.length; pi++) {
          ctx.lineTo(x + pts[pi][0] * k, y + pts[pi][1] * k);
        }
        ctx.setLineDash([4, 3]);
        ctx.lineDashOffset = dashOff || 0;
        ctx.strokeStyle = style;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      if (wps.length >= 2) {
        for (let i = 1; i < wps.length; i++) {
          const segPts = routeSegs[i - 1] || [[wps[i - 1].x, wps[i - 1].y], [wps[i].x, wps[i].y]];
          const passed = st.vipArrived || i < wpIdx;
          if (passed) {
            strokeMiniPoly(segPts, 'rgba(74, 222, 128, 0.48)', 1.4, 0);
          } else if (i === wpIdx && vip && vip.alive && !vip.downed && vip.path && vip.path.length) {
            const livePts = [[vip.x, vip.y]].concat(vip.path);
            strokeMiniPoly(livePts, 'rgba(250, 204, 21, 0.92)', 1.7, -T * 10);
          } else {
            strokeMiniPoly(segPts, 'rgba(250, 204, 21, 0.85)', 1.6, -T * 10);
          }
        }
        ctx.setLineDash([]);

        // 2. 标记未巡检舱室节点（已完成标暗绿小点，未完成标亮金圆点，当前目标带脉冲圈）
        for (let i = 1; i < wps.length; i++) {
          const wp = wps[i];
          const px = x + wp.x * k;
          const py = y + wp.y * k;
          const done = st.vipArrived || i < wpIdx;
          if (!done) {
            if (i === wpIdx) {
              const rp = 0.5 + 0.5 * Math.sin(T * 5);
              ctx.beginPath();
              ctx.arc(px, py, 3.3 + 1.1 * rp, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(250, 204, 21, ' + (0.45 + 0.35 * rp).toFixed(2) + ')';
              ctx.lineWidth = 1.0;
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(px, py, 2.0, 0, Math.PI * 2);
            ctx.fillStyle = '#FACC15';
            ctx.fill();
            ctx.strokeStyle = 'rgba(8, 13, 22, 0.9)';
            ctx.lineWidth = 0.8;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(px, py, 1.4, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(74, 222, 128, 0.55)';
            ctx.fill();
          }
        }
      }

      // 3. 博士脉冲金色星标
      if (vip && vip.alive && !vip.downed) {
        const vx = x + vip.x * k;
        const vy = y + vip.y * k;
        const pulse = 0.5 + 0.5 * Math.sin(T * 5.5);

        ctx.beginPath();
        ctx.arc(vx, vy, 4.6 + 1.8 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(250, 204, 21, ' + (0.55 + 0.35 * pulse).toFixed(2) + ')';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.beginPath();
        const outerR = 4.0;
        const innerR = 1.75;
        for (let si = 0; si < 10; si++) {
          const r = (si % 2 === 0) ? outerR : innerR;
          const a = -Math.PI / 2 + (si * Math.PI) / 5;
          const sx = vx + Math.cos(a) * r;
          const sy = vy + Math.sin(a) * r;
          if (si === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = '#FDE047';
        ctx.fill();
        ctx.strokeStyle = 'rgba(24, 16, 4, 0.92)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      ctx.restore();
    },

    drawOverlay: function (rc, phase, T) {
      if (!rc || !rc.G || !rc.ctx) return;
      const G = rc.G;
      const st = G.modeState;
      if (!st) return;
      const cfg = getCfg(null);
      const ctx = rc.ctx;
      const SX = rc.SX;
      const SY = rc.SY;
      const VIEW = rc.VIEW;
      const vip = getVip(G);
      const wps = st.wps || [];
      const _alpha = (G && typeof G._interpAlpha === 'number') ? G._interpAlpha : 1;
      const vrx = (vip && vip._px != null && Math.hypot(vip.x - vip._px, vip.y - vip._py) <= 2.5)
        ? (vip._px + (vip.x - vip._px) * _alpha)
        : (vip ? vip.x : 0);
      const vry = (vip && vip._py != null && Math.hypot(vip.x - vip._px, vip.y - vip._py) <= 2.5)
        ? (vip._py + (vip.y - vip._py) * _alpha)
        : (vip ? vip.y : 0);

      if (phase === 'world') {
        ctx.save();

        // 1. 护送实际 A* 行进路线虚线与途经航点（不穿墙，严格沿走廊/舱门绘制）
        const routeSegsW = Array.isArray(st.routeSegs) ? st.routeSegs : [];
        if (wps.length >= 2) {
          for (let i = 1; i < wps.length; i++) {
            const passed = st.vipArrived || i < (st.wpIdx | 0);
            let segPts = routeSegsW[i - 1] || [[wps[i - 1].x, wps[i - 1].y], [wps[i].x, wps[i].y]];
            if (!passed && i === (st.wpIdx | 0) && vip && vip.alive && !vip.downed && vip.path && vip.path.length) {
              segPts = [[vip.x, vip.y]].concat(vip.path);
            }
            if (segPts.length < 2) continue;
            ctx.beginPath();
            ctx.moveTo(SX(segPts[0][0]), SY(segPts[0][1]));
            for (let pi = 1; pi < segPts.length; pi++) {
              ctx.lineTo(SX(segPts[pi][0]), SY(segPts[pi][1]));
            }
            ctx.setLineDash([8, 6]);
            ctx.lineDashOffset = -T * 20;
            ctx.strokeStyle = passed ? 'rgba(74, 222, 128, 0.52)' : 'rgba(240, 198, 116, 0.62)';
            ctx.lineWidth = 2.6;
            ctx.stroke();
          }
          ctx.setLineDash([]);

          for (let i = 0; i < wps.length - 1; i++) {
            const w = wps[i];
            const wx = SX(w.x);
            const wy = SY(w.y);
            ctx.beginPath();
            ctx.arc(wx, wy, 0.42 * VIEW.s, 0, Math.PI * 2);
            ctx.fillStyle = i < (st.wpIdx | 0) ? 'rgba(74, 222, 128, 0.25)' : 'rgba(240, 198, 116, 0.22)';
            ctx.fill();
            ctx.strokeStyle = i < (st.wpIdx | 0) ? 'rgba(74, 222, 128, 0.8)' : 'rgba(240, 198, 116, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }

        // 2. 返航终点绿色脉冲区域
        const goal = wps.length ? wps[wps.length - 1] : null;
        if (goal) {
          const gx = SX(goal.x);
          const gy = SY(goal.y);
          const gr = (cfg.goalRadius != null ? cfg.goalRadius : 3.6) * VIEW.s;
          const pulse = 0.5 + 0.5 * Math.sin(T * 4.2);

          ctx.beginPath();
          ctx.arc(gx, gy, gr, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(74, 222, 128, ' + (0.09 + 0.08 * pulse).toFixed(3) + ')';
          ctx.fill();

          ctx.setLineDash([7, 5]);
          ctx.lineDashOffset = -T * 18;
          ctx.strokeStyle = 'rgba(74, 222, 128, ' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
          ctx.lineWidth = 2.4;
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(gx, gy, gr * 0.55, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(134, 239, 172, ' + (0.35 + 0.25 * pulse).toFixed(3) + ')';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.font = '700 11.5px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(6, 18, 12, 0.92)';
          ctx.strokeText('博士返航终点 · ' + goal.name, gx, gy - gr - 10);
          ctx.fillStyle = '#86EFAC';
          ctx.fillText('博士返航终点 · ' + goal.name, gx, gy - gr - 10);
        }

        // 3. 博士金色护送光环
        if (vip && vip.alive && !vip.downed) {
          const vx = SX(vrx);
          const vy = SY(vry);
          const auraR = (cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.2) * VIEW.s;
          const moving = !!st.vipMoving;
          const inspecting = (st.inspectT || 0) > 0;
          const pulse = 0.5 + 0.5 * Math.sin(T * 5);

          ctx.beginPath();
          ctx.arc(vx, vy, auraR, 0, Math.PI * 2);
          ctx.fillStyle = (moving || inspecting)
            ? 'rgba(250, 204, 21, ' + (0.07 + 0.05 * pulse).toFixed(3) + ')'
            : 'rgba(251, 146, 60, 0.05)';
          ctx.fill();

          ctx.setLineDash(moving ? [8, 5] : (inspecting ? [6, 4] : [4, 6]));
          ctx.lineDashOffset = moving ? -T * 22 : (inspecting ? T * 14 : 0);
          ctx.strokeStyle = (moving || inspecting)
            ? 'rgba(250, 204, 21, ' + (0.62 + 0.28 * pulse).toFixed(3) + ')'
            : 'rgba(251, 146, 60, 0.55)';
          ctx.lineWidth = (moving || inspecting) ? 2.2 : 1.6;
          ctx.stroke();
          ctx.setLineDash([]);

          // 医疗间治疗光束（无人机 ↔ 博士）与倒计时进度弧
          if (st.medHealing && !G.medbotDead) {
            const mb = G.bots && G.bots.medbot;
            const totalHeal = cfg.medHealSec != null ? cfg.medHealSec : 10;
            const frac = Math.max(0, Math.min(1, 1 - (st.medHealT || 0) / Math.max(0.1, totalHeal)));
            if (mb) {
              ctx.beginPath();
              ctx.moveTo(SX(mb.x), SY(mb.y));
              ctx.lineTo(vx, vy);
              ctx.strokeStyle = 'rgba(74, 222, 128, ' + (0.55 + 0.35 * pulse).toFixed(2) + ')';
              ctx.lineWidth = 3.2;
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(vx, vy, 1.35 * VIEW.s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
            ctx.strokeStyle = '#4ADE80';
            ctx.lineWidth = 3.0;
            ctx.stroke();
          }
        }

        // 4. 医疗无人机 & 保安机器人阵营脚环（护卫方友方蓝 / 伏击方敌方红）
        if (G.bots) {
          const isMeAmb = !!(!G.spectMode && G.me && G.me.alien);
          const botRingCol = isMeAmb ? 'rgba(248, 113, 113, 0.85)' : 'rgba(96, 165, 250, 0.85)';
          const botDefs = [
            { dead: !!G.medbotDead, b: G.bots.medbot },
            { dead: !!G.secbotDead, b: G.bots.secbot }
          ];
          for (let bi = 0; bi < botDefs.length; bi++) {
            const bd = botDefs[bi];
            if (bd.dead || !bd.b) continue;
            const bx = SX(bd.b.x);
            const by = SY(bd.b.y);
            ctx.beginPath();
            ctx.ellipse(bx, by + 0.12 * VIEW.s, 0.72 * VIEW.s, 0.38 * VIEW.s, 0, 0, Math.PI * 2);
            ctx.strokeStyle = botRingCol;
            ctx.lineWidth = 2.0;
            ctx.stroke();
            if (bi === 0 && (G.medbotInvulnT || 0) > 0) {
              ctx.beginPath();
              ctx.arc(bx, by - 0.15 * VIEW.s, 0.92 * VIEW.s, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
              ctx.lineWidth = 2.2;
              ctx.stroke();
            }
          }
        }
        if (vip && vip.alive && !vip.downed && (vip._extInvulnT || 0) > 0) {
          ctx.beginPath();
          ctx.arc(SX(vrx), SY(vry) - 0.15 * VIEW.s, 0.95 * VIEW.s, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        ctx.restore();
      } else if (phase === 'hud') {
        ctx.save();

        // 博士头顶星标与分格血量条（迷雾之上）
        if (vip && vip.alive && !vip.downed) {
          const canShow = !!(G.dev || G.spectMode || (rc.canSee && rc.canSee(vip)) || (G.me && !G.me.alien));
          if (canShow) {
            const vx = SX(vrx);
            const vy = SY(vry) - 1.75 * VIEW.s;
            const hpMax = Math.max(1, Math.round(vip._extHpMax || cfg.vipHp || 3000));
            const hpCur = (global.SKSanity && global.SKSanity.hpClamp)
              ? global.SKSanity.hpClamp(vip._extHp == null ? hpMax : vip._extHp, hpMax)
              : Math.max(0, Math.min(hpMax, Math.round(vip._extHp || 0)));

            const totalW = 108;
            const pipH = 6;

            const burstTxt = vip._vipBurst
              ? ('扫射中 剩' + vip._vipBurst.left + '发')
              : ((vip._vipBurstCD || 0) > 0
                ? ('反击冷却 ' + Math.ceil(vip._vipBurstCD) + 's')
                : '反击就绪');
            const label = st.medHealing
              ? ('★ 博士 · ' + roomLabel(rc, 'med') + '治疗中 ' + (st.medHealT || 0).toFixed(1) + 's')
              : (vip._vipBurst
                ? ('★ 博士 · 扫射自保中 ' + hpCur + '/' + hpMax)
                : (((st.inspectT || 0) > 0)
                  ? ('★ 博士 · 巡检中 ' + hpCur + '/' + hpMax)
                  : ('★ 博士 ' + hpCur + '/' + hpMax + ' HP')));
            ctx.font = '700 10px system-ui';
            const boxW = Math.max(totalW + 14, ctx.measureText(label).width + 14, ctx.measureText(burstTxt).width + 14);
            const bx = vx - totalW / 2;
            const by = vy - 10;

            ctx.fillStyle = 'rgba(17, 21, 28, 0.92)';
            ctx.beginPath();
            ctx.rect(vx - boxW / 2, by - 16, boxW, 38);
            ctx.fill();
            ctx.strokeStyle = 'rgba(212, 168, 98, 0.85)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#FACC15';
            ctx.fillText(label, vx, by - 8);

            const frac = Math.max(0, Math.min(1, hpCur / hpMax));
            ctx.fillStyle = 'rgba(51, 65, 85, 0.88)';
            ctx.fillRect(bx, by, totalW, pipH);
            ctx.fillStyle = frac <= 0.35 ? '#FF6B61' : '#FACC15';
            ctx.fillRect(bx, by, totalW * frac, pipH);

            ctx.font = '600 9px system-ui';
            ctx.fillStyle = vip._vipBurst ? '#FDE047' : ((vip._vipBurstCD || 0) > 0 ? '#FDBA74' : '#4ADE80');
            ctx.fillText(burstTxt, vx, by + 13);
          }

          // 博士离屏时，绘制屏幕边缘金色方向箭头 + 位置胶囊（护卫与伏击双方均可见）
          if (!G.simMode) {
            const W = typeof innerWidth === 'number' ? innerWidth : (ctx.canvas ? ctx.canvas.width : 1280);
            const H = typeof innerHeight === 'number' ? innerHeight : (ctx.canvas ? ctx.canvas.height : 800);
            const svx = SX(vrx);
            const svy = SY(vry);
            const margin = 26;
            if (svx < margin || svx > W - margin || svy < margin || svy > H - margin) {
              const cx = W / 2;
              const cy = H / 2;
              const dx = svx - cx;
              const dy = svy - cy;
              const ang = Math.atan2(dy, dx);
              const padX = 34;
              const padY = 48;
              const halfW = Math.max(20, cx - padX);
              const halfH = Math.max(20, cy - padY);
              const scaleX = Math.abs(dx) > 1e-3 ? halfW / Math.abs(dx) : 1e9;
              const scaleY = Math.abs(dy) > 1e-3 ? halfH / Math.abs(dy) : 1e9;
              const tEdge = Math.min(scaleX, scaleY);
              const ex = cx + dx * tEdge;
              const ey = cy + dy * tEdge;
              const pulse = 0.5 + 0.5 * Math.sin(T * 6);

              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.beginPath();
              ctx.moveTo(11, 0);
              ctx.lineTo(-7, -7);
              ctx.lineTo(-4, 0);
              ctx.lineTo(-7, 7);
              ctx.closePath();
              ctx.fillStyle = '#FACC15';
              ctx.fill();
              ctx.strokeStyle = 'rgba(10, 14, 22, 0.92)';
              ctx.lineWidth = 1.6;
              ctx.stroke();
              ctx.restore();

              const _meRef = (!G.spectMode && G.me && !G.designMode) ? G.me : null;
              const refX = _meRef ? (_meRef._px != null ? (_meRef._px + (_meRef.x - _meRef._px) * _alpha) : _meRef.x) : vrx;
              const refY = _meRef ? (_meRef._py != null ? (_meRef._py + (_meRef.y - _meRef._py) * _alpha) : _meRef.y) : vry;
              const distTiles = Math.round(Math.hypot(vrx - refX, vry - refY));
              const curRoom = roomNameAtPos(rc.M, rc.roomNameById, vip.x, vip.y);
              const pillTxt = '★ 博士 · ' + curRoom + ' ' + distTiles + '格';

              ctx.font = '700 11.5px system-ui';
              const tw = ctx.measureText(pillTxt).width + 18;
              const th = 22;
              let px = ex - Math.cos(ang) * (tw / 2 + 16);
              let py = ey - Math.sin(ang) * (th / 2 + 16);
              px = Math.max(tw / 2 + 10, Math.min(W - tw / 2 - 10, px));
              py = Math.max(44, Math.min(H - 22, py));

              ctx.fillStyle = 'rgba(17, 21, 28, 0.92)';
              ctx.beginPath();
              ctx.rect(px - tw / 2, py - th / 2, tw, th);
              ctx.fill();
              ctx.strokeStyle = 'rgba(212, 168, 98, ' + (0.65 + 0.30 * pulse).toFixed(2) + ')';
              ctx.lineWidth = 1.3;
              ctx.stroke();

              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#FDE047';
              ctx.fillText(pillTxt, px, py);
            }
          }
        }

        // 护送模式顶部状态横条（提示博士血量、巡检进度、推进状态与人数对比）
        if (!G.simMode && typeof innerWidth === 'number') {
          const hpMax = vip ? Math.max(1, (vip._extHpMax | 0) || (cfg.vipHp || 20)) : (cfg.vipHp || 20);
          const hpCur = (vip && vip.alive && !vip.downed) ? Math.max(0, vip._extHp | 0) : 0;
          const pct = Math.round((st.vipProg || 0) * 100);
          const inspecting = (st.inspectT || 0) > 0;
          const stateStr = st.vipArrived
            ? '博士已安全返航'
            : (st.vipDead
              ? '博士已阵亡'
              : (st.medHealing
                ? (roomLabel(rc, 'med') + '治疗 ' + (st.medHealT || 0).toFixed(1) + 's · 全面警戒')
                : (inspecting
                  ? ('巡检 ' + (st.inspectRoom || '') + ' ' + st.inspectT.toFixed(1) + 's')
                  : (st.vipMoving ? '推进中' : '停滞（需护卫贴近）'))));
          const vipBurstPill = (vip && vip.alive && !vip.downed)
            ? (vip._vipBurst ? (' · 扫射中 ' + vip._vipBurst.left + '发') : ((vip._vipBurstCD || 0) > 0 ? (' · 反击冷却 ' + Math.ceil(vip._vipBurstCD) + 's') : ' · 反击就绪'))
            : '';
          const msg = '护送博士巡检全船 · 进度 ' + pct + '% · 博士 ' + hpCur + '/' + hpMax + ' HP' + vipBurstPill
            + ' · ' + stateStr + '（护卫 ' + (st.guardsNear | 0) + ' vs 伏击 ' + (st.ambushNear | 0) + '）';
          ctx.font = '600 12px system-ui';
          const tw = ctx.measureText(msg).width + 24;
          const cx = innerWidth / 2;
          const cy = 18;
          ctx.fillStyle = 'rgba(17, 21, 28, 0.92)';
          ctx.beginPath();
          ctx.rect(cx - tw / 2, cy - 12, tw, 24);
          ctx.fill();
          ctx.strokeStyle = (st.vipMoving || inspecting) ? 'rgba(212, 168, 98, 0.85)' : 'rgba(90, 102, 117, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = (st.vipMoving || inspecting) ? '#FDE047' : '#E2E8F0';
          ctx.fillText(msg, cx, cy);
        }

        ctx.restore();
      }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);

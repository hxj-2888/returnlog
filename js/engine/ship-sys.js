/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 船体系统（自动门 / 供电三态灯 / 断电遮罩 / 电闸 / 暂停）
 * definedBy : 门禁构建与扫描 / 视线遮挡 / 照明三态 / 拉闸 / 单机暂停
 * truth     : js/engine/ship-sys.js#SKShipSys
 * verify    : npm test
 * flag      : F
 * note      : P4 从 js/game.js 拆出
 * ============================================================== */
(function (global) {
  'use strict';

  const DOOR_SCAN_TIME = 2.5;

  function create(R) {
    const {
      getG, getSND, M, segX, los, losSight, losBullet,
      DOOR_OPEN_R, DOOR_CLOSE_R, DOOR_SPEED, DOOR_W, DOOR_PASS,
      roomIdAt, hear, aiHear, envNotice, credBroadcast, noticeAction,
      logEvent, pulseHud, toast, newGame, stop,
    } = R;
    const _losSight = typeof losSight === 'function' ? losSight : los;
    const _losBullet = typeof losBullet === 'function' ? losBullet : los;

    function roomByTag(tag, fallbackId) {
      if (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') {
        const r = global.SKMaps.roomByTag(tag);
        if (r) return r;
      }
      const fid = fallbackId || tag;
      return M.rooms.find(r => r.id === fid) || null;
    }
    function isRoomTag(roomOrId, tag) {
      if (!roomOrId || !tag) return false;
      if (typeof roomOrId === 'object') {
        if (roomOrId.id === tag) return true;
        if (Array.isArray(roomOrId.tags) && roomOrId.tags.indexOf(tag) >= 0) return true;
      }
      const id = typeof roomOrId === 'string' ? roomOrId : roomOrId.id;
      if (!id) return false;
      if (id === tag) return true;
      const tagged = roomByTag(tag);
      return !!(tagged && tagged.id === id);
    }

    function buildDoors() {
      const out = [];
      for (const c of (M.corridors || [])) {
        const ends = [[0, c.a], [c.pts.length - 1, c.b]];
        for (const [ei, rid] of ends) {
          const r = M.rooms.find(q => q.id === rid); if (!r) continue;
          const p = c.pts[ei];
          let best = null, bd = 1e9;
          for (const d of r.doors) {
            const axis = d[0], v = d[1], horiz = (axis === 't' || axis === 'b');
            if (horiz) {
              const wy = axis === 't' ? r.rect[1] : r.rect[1] + r.rect[3];
              if (Math.abs(p[1] - wy) > 0.01) continue;
              const dd = Math.abs(v - p[0]);
              if (dd < bd) { bd = dd; best = d; }
            } else {
              const wx = axis === 'l' ? r.rect[0] : r.rect[0] + r.rect[2];
              if (Math.abs(p[0] - wx) > 0.01) continue;
              const dd = Math.abs(v - p[1]);
              if (dd < bd) { bd = dd; best = d; }
            }
          }
          if (!best) continue;
          const horiz = best[0] === 't' || best[0] === 'b';
          const x = horiz ? best[1] : (best[0] === 'l' ? r.rect[0] : r.rect[0] + r.rect[2]);
          const y = horiz ? (best[0] === 't' ? r.rect[1] : r.rect[1] + r.rect[3]) : best[1];
          out.push({
            id: c.id + ':' + rid, x, y, horiz, w: DOOR_W, open: 0, target: 0, scanT: 0,
            x1: horiz ? x - DOOR_W / 2 : x, y1: horiz ? y : y - DOOR_W / 2,
            x2: horiz ? x + DOOR_W / 2 : x, y2: horiz ? y : y + DOOR_W / 2,
          });
        }
      }
      if (!out.length && Array.isArray(M.doors) && M.doors.length) {
        for (let i = 0; i < M.doors.length; i++) {
          const d = M.doors[i];
          if (!d || typeof d.x !== 'number' || typeof d.y !== 'number') continue;
          const horiz = !!d.horiz;
          const w = (typeof d.w === 'number' && d.w > 0) ? d.w : DOOR_W;
          const hasAngle = typeof d.angle === 'number' && isFinite(d.angle);
          const ang = hasAngle ? d.angle : (horiz ? 0 : Math.PI / 2);
          const hx = Math.cos(ang) * (w / 2), hy = Math.sin(ang) * (w / 2);
          const roomA = d.roomId || d.room || d.a || null;
          const roomB = d.otherRoomId || d.b || null;
          const rec = {
            id: d.id || ('door:' + i),
            x: d.x, y: d.y, horiz, w, open: 0, target: 0, scanT: 0,
            room: roomA, roomId: roomA, otherRoomId: roomB,
            x1: d.x - hx, y1: d.y - hy,
            x2: d.x + hx, y2: d.y + hy,
          };
          if (hasAngle) rec.angle = d.angle;
          out.push(rec);
        }
      }
      return out;
    }

    function doorScanRule(d) {
      const G = getG();
      if (!G) return false;
      if (G.lightState === 2) return true;
      if (!G.roomOut) return false;
      if (d.roomId && G.roomOut[d.roomId] > 0) return true;
      if (d.otherRoomId && G.roomOut[d.otherRoomId] > 0) return true;
      const dRoom = String(d.id || '').split(':').pop();
      return !!(dRoom && G.roomOut[dRoom] > 0);
    }

    function doorAutoSound(d) {
      const G = getG();
      const SND = getSND();
      if (!G || G.camView || G.over) return;
      aiHear('door', d.x, d.y, 7);
      if (SND) SND.doorAuto(SND.volAt(d.x, d.y, 0.85));
    }

    const TUT_OPEN_ROOMS = { bridge: 1, transit: 1, med: 1, armory: 1, fun: 1, cam: 1 };
    const _doorPartsCache = new WeakMap();
    function _doorParts(d) {
      let o = d && typeof d === 'object' ? _doorPartsCache.get(d) : null;
      if (o) return o;
      const parts = String((d && d.id) || '').split(':');
      const cid = parts[0], dRoom = (d && d.roomId) || parts[parts.length - 1];
      const otherRoom = (d && d.otherRoomId) || null;
      const cor = (M.corridors && M.corridors.find(q => q.id === cid)) || null;
      o = { cid: cid, dRoom: dRoom, otherRoom: otherRoom, cor: cor };
      if (d && typeof d === 'object') _doorPartsCache.set(d, o);
      return o;
    }
    function isDoorLocked(G, d) {
      if (G.terminator) {
        const dp = _doorParts(d);
        const touchesBridge = isRoomTag(dp.dRoom, 'bridge') || (dp.otherRoom && isRoomTag(dp.otherRoom, 'bridge'));
        if (!touchesBridge) return true;
      }
      if (G.tutorialMode) {
        const dp = _doorParts(d);
        if (G.tutLockedDoors && d && G.tutLockedDoors[d.id]) return true;
        const openMap = G.tutOpenRooms || TUT_OPEN_ROOMS;
        if (dp.dRoom && !openMap[dp.dRoom]) return true;
        if (dp.otherRoom && !openMap[dp.otherRoom]) return true;
        const cor = dp.cor;
        if (cor && (!openMap[cor.a] || !openMap[cor.b])) return true;
      }
      return false;
    }

    function doorTick(dt) {
      const G = getG();
      if (!G || !G.doors || G.meet || G.over) return;
      for (const d of G.doors) {
        if (isDoorLocked(G, d)) {
          d.scanT = 0; d.target = 0;
        } else {
          const scanRule = doorScanRule(d);
          let busy = false;
          const range = scanRule ? DOOR_CLOSE_R : (d.open > 0.02 ? DOOR_CLOSE_R : DOOR_OPEN_R);
          const halfExtra = Math.max(0, ((d.w || DOOR_W) - DOOR_W) * 0.5);
          const hasAngle = typeof d.angle === 'number' && isFinite(d.angle);
          const ca = hasAngle ? Math.cos(d.angle) : (d.horiz ? 1 : 0);
          const sa = hasAngle ? Math.sin(d.angle) : (d.horiz ? 0 : 1);
          for (const a of G.agents) {
            if (!a.alive || a.downed || a.detained) continue;
            let dx = a.x - d.x, dy = a.y - d.y;
            if (halfExtra > 0) {
              const along = Math.abs(dx * ca + dy * sa);
              const perp = Math.abs(-dx * sa + dy * ca);
              dx = Math.max(0, along - halfExtra);
              dy = perp;
            }
            if (Math.hypot(dx, dy) < range) { busy = true; break; }
          }
          if (!scanRule) {
            d.scanT = 0;
            d.target = busy ? 1 : 0;
          } else if (!busy) {
            d.scanT = 0;
            d.target = 0;
          } else {
            d.scanT = Math.min(DOOR_SCAN_TIME, (d.scanT || 0) + dt);
            d.target = d.scanT >= DOOR_SCAN_TIME ? 1 : 0;
          }
        }
        const prev = d.open;
        if (d.open < d.target) d.open = Math.min(d.target, d.open + dt * DOOR_SPEED);
        else if (d.open > d.target) d.open = Math.max(d.target, d.open - dt * DOOR_SPEED);
        if ((prev < 1 && d.open >= 1) || (prev > 0 && d.open <= 0)) doorAutoSound(d);
      }
    }

    function _segXNum(x1, y1, x2, y2, ax, ay, bx, by) {
      const r1 = x2 - x1, r2 = y2 - y1, s1 = bx - ax, s2 = by - ay;
      const den = r1 * s2 - r2 * s1;
      if (Math.abs(den) < 1e-9) return false;
      const t = ((ax - x1) * s2 - (ay - y1) * s1) / den;
      const u = ((ax - x1) * r2 - (ay - y1) * r1) / den;
      return t > 0.001 && t < 0.999 && u >= 0 && u <= 1;
    }
    function doorBlockedSegment(x1, y1, x2, y2) {
      const G = getG();
      if (!G || !G.doors) return false;
      const sMinX = x1 < x2 ? x1 : x2, sMaxX = x1 > x2 ? x1 : x2;
      const sMinY = y1 < y2 ? y1 : y2, sMaxY = y1 > y2 ? y1 : y2;
      const doors = G.doors;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if ((d.x1 < d.x2 ? d.x2 : d.x1) < sMinX || (d.x1 > d.x2 ? d.x2 : d.x1) > sMaxX ||
            (d.y1 < d.y2 ? d.y2 : d.y1) < sMinY || (d.y1 > d.y2 ? d.y2 : d.y1) > sMaxY) continue;
        if (!_segXNum(x1, y1, x2, y2, d.x1, d.y1, d.x2, d.y2)) continue;
        if (isDoorLocked(G, d)) return true;
        if (doorScanRule(d) && (d.scanT || 0) < DOOR_SCAN_TIME) return true;
        if (d.open > DOOR_PASS) continue;
        return true;
      }
      return false;
    }

    function _doorBlocksLos(x1, y1, x2, y2) {
      const G = getG();
      if (!G || !G.doors) return false;
      const sMinX = x1 < x2 ? x1 : x2, sMaxX = x1 > x2 ? x1 : x2;
      const sMinY = y1 < y2 ? y1 : y2, sMaxY = y1 > y2 ? y1 : y2;
      const doors = G.doors;
      for (let i = 0; i < doors.length; i++) {
        const d = doors[i];
        if ((d.x1 < d.x2 ? d.x2 : d.x1) < sMinX || (d.x1 > d.x2 ? d.x2 : d.x1) > sMaxX ||
            (d.y1 < d.y2 ? d.y2 : d.y1) < sMinY || (d.y1 > d.y2 ? d.y2 : d.y1) > sMaxY) continue;
        if (d.open > DOOR_PASS && !isDoorLocked(G, d)) continue;
        if (_segXNum(x1, y1, x2, y2, d.x1, d.y1, d.x2, d.y2)) return true;
      }
      return false;
    }

    function losNow(x1, y1, x2, y2) {
      if (!_losSight(x1, y1, x2, y2)) return false;
      return !_doorBlocksLos(x1, y1, x2, y2);
    }

    function losBulletNow(x1, y1, x2, y2) {
      if (!_losBullet(x1, y1, x2, y2)) return false;
      return !_doorBlocksLos(x1, y1, x2, y2);
    }

    function applyRoomOut() {
      const G = getG();
      if (!G.lit) G.lit = {};
      for (const r of M.rooms) {
        const out = !!(G.roomOut && G.roomOut[r.id] > 0);
        G.lit[r.id] = !!(G.litBase && G.litBase[r.id]) && !out;
      }
    }

    function refreshLight() {
      const G = getG();
      const st = G.lightState | 0;
      if (!G.litBase) G.litBase = {};
      for (const r of M.rooms) {
        if (st === 2) G.litBase[r.id] = isRoomTag(r, 'bridge');
        else if (st === 1) G.litBase[r.id] = true;
        else G.litBase[r.id] = (r.light === 'bright') ||
          (!!G.powerFixed && (isRoomTag(r, 'engine') || isRoomTag(r, 'power')));
      }
      applyRoomOut();
      G.corrLit = (st !== 2);
      G.blackout = (st === 2);
    }

    function outBlocksDoing(a) {
      const G = getG();
      if (!a || !G || !G.roomOut) return false;
      if (a._doing !== 'task' && a._doing !== 'fake') return false;
      const ptIdx = a._doing === 'fake' ? a._fakePt : a._taskPt;
      const rid = (ptIdx != null && M.points[ptIdx]) ? M.points[ptIdx].room : (a._doing === 'fake' ? roomIdAt(a.x, a.y) : null);
      return !!(rid && G.roomOut[rid] > 0);
    }

    function roomOutTick(dt) {
      const G = getG();
      if (!G.roomOut) return;
      let ch = false;
      for (const k in G.roomOut) {
        G.roomOut[k] -= dt;
        if (G.roomOut[k] <= 0) { delete G.roomOut[k]; ch = true; }
      }
      if (ch) applyRoomOut();
    }

    function breakerOnTime() {
      const G = getG();
      return G.powerFixed ? 3 : 4.5;
    }

    function breakerOffTime() {
      const G = getG();
      const n = Math.max(0, (G.breakerPulls || 0)) + 1;
      return Math.min(9, 3 * n);
    }

    function breakerPullTime() {
      const G = getG();
      if (G && G.tutorialMode) return 1.2;
      return G.lightState === 2 ? breakerOnTime() : breakerOffTime();
    }

    function breakerPuller() {
      const G = getG();
      for (const a of G.agents) {
        if (a._doing === 'breaker' && a.doing > 0 && a._dur > 0)
          return { p: 1 - a.doing / a._dur, heavy: a._dur > 4 };
      }
      return null;
    }

    function pullBreaker(actor) {
      const G = getG();
      const SND = getSND();
      const wasOff = G.lightState === 2;
      G.lightState = (wasOff ? (G.powerFixed ? 1 : 0) : 2);
      if (!wasOff && G.lightState === 2) G.breakerPulls = (G.breakerPulls || 0) + 1;
      refreshLight();
      if (SND) SND.breaker();
      pulseHud('pwr');
      for (const d of (G.doors || [])) d.scanT = 0;
      const br = M.facility.find(f => f.kind === 'breaker');
      logEvent('breaker', {
        actor: actor ? actor.i : null, on: G.lightState !== 2, state: G.lightState,
        room: br ? roomIdAt(br.x, br.y) : 'power', x: br ? +br.x.toFixed(1) : null, y: br ? +br.y.toFixed(1) : null,
      });
      if (br) {
        G.fx.push({ type: 'power', x: br.x, y: br.y, t: 1.0, dur: 1.0, on: G.lightState !== 2 });
        G.fx.push({ type: 'spark', x: br.x, y: br.y, t: 1.0, dur: 1.0 });
        if (G.lightState === 2 && G.powerFixed)
          G.fx.push({ type: 'alarm', x: br.x, y: br.y, t: 1.4, dur: 1.4 });
        hear(br.x, br.y, 'power', 1.1);
        if (G.lightState !== 2) credBroadcast(actor, 'breakerOn', br.x, br.y);
        noticeAction(actor, br.x, br.y, 6, 'breaker');
        aiHear('power', br.x, br.y, 30, { actor: actor });
        envNotice('lights', br.x, br.y, G.lightState === 2 ? 0.85 : 0.45);
      }
      toast(G.lightState === 2
        ? ('电闸已拉下：全船变暗 · 走廊灯全熄 · 监控信号中断 · 所有门需扫描 ' + DOOR_SCAN_TIME + ' 秒才能通过'
          + ' · 本夜第 ' + G.breakerPulls + ' 次，再拉要 ' + breakerOffTime() + ' 秒')
        : ('电闸已合上：' + (G.powerFixed ? '配电已修复' : '') + '全船照明恢复 · 自动门安检解除'
          + ' · 合闸耗时 ' + breakerOnTime() + ' 秒'));
    }

    /* 暂停菜单进度：按当前模式分支生成，仅经典/盲鬼推理保留「第 X 夜 · 任务 A/B」 */
    function pauseProgressText(G) {
      if (!G) return '—';
      const st = G.modeState || {};
      const pulse = (v) => Math.max(0, Math.ceil(v || 0));
      if (G.bioMode) {
        const hN = G.agents.filter(a => a && !a.alien && a.alive && !a.downed).length;
        const zN = G.agents.filter(a => a && a.alien).length;
        const tTxt = G.brawlEndless ? ('无尽已坚持 ' + Math.floor(G.brawlT || 0) + 's')
          : ('剩余 ' + pulse(G.brawlT != null ? G.brawlT : (G.brawlDur || 90)) + 's');
        return '生化模式 · 人类 ' + hN + ' vs ' + zN + ' 僵尸 · ' + tTxt;
      }
      if (G.brawlMode) {
        const tTxt = G.brawlEndless ? ('无尽已坚持 ' + Math.floor(G.brawlT || 0) + 's')
          : ('剩余 ' + pulse(G.brawlT != null ? G.brawlT : (G.brawlDur || 90)) + 's');
        return '人类守卫核心 · ' + tTxt;
      }
      if (G.extMode === 'demolition') {
        return '爆破模式 · 第 ' + (st.round | 0) + ' 回合 · 建制军 ' + (st.blueScore | 0) + ' : ' + (st.redScore | 0) + ' 反叛军';
      }
      if (G.extMode === 'control') {
        return '热点争夺 · 建制军 ' + Math.floor(st.humScore || 0) + ' : ' + Math.floor(st.aliScore || 0) + ' 反叛军 · 剩余 ' + pulse(st.timeLeft) + 's';
      }
      if (G.extMode === 'escort') {
        const vip = (st.vipIdx != null && G.agents && G.agents[st.vipIdx]) ? G.agents[st.vipIdx] : null;
        const hp = vip ? Math.max(0, vip._extHp | 0) : 0;
        return '护送 VIP · 进度 ' + Math.round((st.vipProg || 0) * 100) + '% · 博士 ' + hp + ' HP';
      }
      if (G.extMode) {
        const map = { extract: '暗舱搜撤', escape: '黑夜逃生', boss: '头目围剿', expedition: '探险模式', br: '失压乱斗域' };
        return (map[G.extMode] || G.extMode) + ' · 剩余 ' + pulse(st.timeLeft != null ? st.timeLeft : G.t) + 's';
      }
      return '第 ' + G.night + ' 夜 · 剩余 ' + Math.max(0, Math.round(G.t)) + ' 秒 · 任务 ' + G.me.tIdx + '/4';
    }

    function togglePause() {
      const G = getG();
      if (!G || G.over || G.inspect || G.camView || G.pipePick || G.sabPick) return;
      if (G.meet && G.me && G.me.alive && !G.me.downed && !G.spectMode) return;
      const el = document.getElementById('pause');
      if (!G.paused) {
        G.paused = true; G.pauseAt = performance.now(); G.pauseT = performance.now() / 1000;
        G.pauseMeet = !!G.meet;
        G._fireHeld = false; G._adsHeld = false;
        if (G.me) { G.me._nadeCharge = null; G.me._knifeCharge = null; G.me._ads = false; }
        const info = document.getElementById('p-info');
        if (info) info.textContent = G.designMode
          ? '设计者纯净模式 · 世界已冻结 · 26 个任务点全开放'
          : pauseProgressText(G);
        if (el) el.classList.remove('hide');
      } else {
        const d = performance.now() - (G.pauseAt || performance.now());
        if (G.phase) { G.phase.startedAt += d; G.phase.endsAt += d; }
        G.paused = false; G.pauseMeet = false;
        if (el) el.classList.add('hide');
      }
    }

    function restartGame() {
      const G = getG();
      G.paused = false; G.pauseMeet = false;
      const el = document.getElementById('pause'); if (el) el.classList.add('hide');
      newGame();
    }

    function exitToMenu() { stop(); }

    return {
      buildDoors, doorScanRule, doorAutoSound, doorTick, doorBlockedSegment, losNow, losBulletNow,
      applyRoomOut, refreshLight, outBlocksDoing, roomOutTick,
      breakerOnTime, breakerOffTime, breakerPullTime, breakerPuller, pullBreaker,
      togglePause, restartGame, exitToMenu,
    };
  }

  global.SKShipSys = { DOOR_SCAN_TIME, create };
})(typeof window !== 'undefined' ? window : globalThis);

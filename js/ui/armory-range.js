/* =============================================================
 * SKArmoryRange · 战备演习仓「实弹靶场」子模块（V4.4+）
 * -------------------------------------------------------------
 * 复用真实数值真源：SKSanity.WEAPON_ECON.primaries（弹匣/射速/弹速/弹丸/散布/衰减）
 *   + SKWeaponEcon.evalDamageFalloff（衰减取整口径与局内一致）
 * 功能：4/8/12/16/20/26m 固定靶距切换 · 横移靶 · 1000 护盾模拟靶 · 无限备弹 · 未解锁武器免费试打
 * 输入：画布按住左键 / 空格 = 开火；ADS 由外部工具条开关（setAds）控制
 * 对外：window.SKArmoryRange = { mount(canvas, opts) → controller }
 * ============================================================= */
(function (global) {
  'use strict';

  var DISTS = [4, 8, 12, 16, 20, 26];
  var LAYER_PLAYER_X = 1.2;
  var LANE_Y = 5.0;

  function specOf(id) {
    var W = (global.SKSanity && global.SKSanity.WEAPON_ECON) || {};
    var p = (W.primaries && W.primaries[id]) || (W.secondaries && W.secondaries[id]) || null;
    return p;
  }
  function falloff(spec, dist) {
    if (global.SKWeaponEcon && typeof SKWeaponEcon.evalDamageFalloff === 'function') {
      return SKWeaponEcon.evalDamageFalloff(spec.dmg, dist, spec.halfDmgDist, spec.maxDist, spec.minDmgRatio, spec.falloffBands);
    }
    return { dmg: spec.dmg, ratio: 1, band: 'full' };
  }

  function mount(canvas, opts) {
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext('2d');
    var o = opts || {};
    var state = {
      t: 0, weaponId: 'rifle', spec: specOf('rifle'),
      cd: 0, reloadT: 0, mag: 0, scatter: 0, firing: false, ads: false, moving: false, shieldOn: false,
      dist: 12, targetX: LAYER_PLAYER_X + 12, mvT: 0,
      bullets: [], floaters: [], dummyHp: 100, dummyMax: 100, dummyResetT: 0,
      firstHitT: null, ttk: null, shieldHp: 1000, shieldMax: 1000, shieldStartT: null, shieldBreakT: 0,
      shots: 0, hits: 0, dmgTotal: 0, recoil: 0, flash: 0, shells: [], firstShotT: null,
    };
    var raf = 0, alive = true, lastNow = 0;
    var W = 860, H = 340, padL = 26, padR = 22, dpr = 1;

    function setWeapon(id) {
      var sp = specOf(id);
      if (!sp) return false;
      state.weaponId = id; state.spec = sp;
      state.mag = sp.magMax; state.scatter = sp.defaultScatter; state.reloadT = 0; state.cd = 0;
      state.bullets.length = 0; state.shells.length = 0; state.flash = 0; state.recoil = 0;
      return true;
    }

    function targetDistNow() {
      if (!state.moving) return state.dist;
      return state.dist + Math.sin(state.mvT * 1.6) * 2.4;
    }

    function resetDummy() {
      state.dummyHp = state.dummyMax;
      state.firstHitT = null;
    }
    function resetShield() {
      state.shieldHp = state.shieldMax;
      state.shieldBreakT = 0;
      state.shieldStartT = null;
    }

    function pxOf(wx) { return padL + (wx / 30) * (W - padL - padR); }
    function pyOf(wy) { return H - 42 - ((wy - 1.5) / 7.5) * (H - 78); }
    function scalePx() { return (W - padL - padR) / 30; }

    function fireOnce() {
      var sp = state.spec;
      if (!sp || state.reloadT > 0 || state.cd > 0 || state.mag <= 0) return;
      state.mag -= 1;
      state.cd = sp.fireInterval;
      state.shots += 1;
      if (state.firstShotT == null) state.firstShotT = state.t;
      var adsMul = (state.ads && sp.adsSpreadMul > 0) ? sp.adsSpreadMul : 1;
      var scatterNow;
      if (state.ads) {
        var defSc = (sp.defaultScatter != null) ? sp.defaultScatter : 0.016;
        var burstSc = Math.max(0, state.scatter - defSc);
        var adsBurstMul = (sp.adsBurstSpreadMul > 0) ? sp.adsBurstSpreadMul : adsMul;
        var adsCap = (sp.adsMaxScatter > 0) ? sp.adsMaxScatter : (sp.maxScatter * adsMul);
        scatterNow = Math.min(adsCap, Math.max(defSc * adsMul, defSc * adsMul + burstSc * adsBurstMul));
      } else {
        scatterNow = state.scatter;
      }
      var n = Math.max(1, sp.pelletCount | 0);
      var fan = sp.spreadRad || 0.05;
      for (var i = 0; i < n; i++) {
        var ang;
        if (n > 1) ang = ((i / (n - 1)) - 0.5) * 2 * fan + (Math.random() * 2 - 1) * scatterNow;
        else ang = (Math.random() * 2 - 1) * (scatterNow + 0.004);
        state.bullets.push({ x: LAYER_PLAYER_X + 0.9, y: LANE_Y, ang: ang, spd: sp.bulletSpeed || 42, traveled: 0, maxDist: sp.maxDist || 20, done: false });
      }
      state.scatter = Math.min(sp.maxScatter, state.scatter + sp.scatterGrow);
      state.recoil = 1; state.flash = 1;
      /* 抛壳（纯表现层，与局内 spawnBullet 同一套壳粒参数） */
      for (var si = 0; si < (n > 1 ? 1 : 1); si++) {
        state.shells.push({
          x: LAYER_PLAYER_X + 0.42, y: LANE_Y + 0.05, z: 0.36,
          vx: 1.4 + Math.random() * 0.9, vy: 0.12 + Math.random() * 0.25, vz: 2.1 + Math.random() * 0.7,
          rot: Math.random() * 6.28, vrot: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 9),
          t: 0.55,
        });
      }
      if (state.mag <= 0) { state.reloadT = sp.reloadSec; }
    }

    function hitTarget(b) {
      var sp = state.spec;
      var fo = falloff(sp, b.traveled);
      state.hits += 1; state.dmgTotal += fo.dmg;
      var tx = targetDistNow() + LAYER_PLAYER_X;
      var cx = pxOf(tx), cy = pyOf(LANE_Y);
      state.floaters.push({ x: cx, y: cy - 34, text: '-' + fo.dmg, col: fo.ratio >= 0.999 ? SKPal.n100 : (fo.ratio >= 0.5 ? SKPal.sand : SKPal.red), t: 0.8 });
      if (state.shieldOn) {
        if (state.shieldStartT == null) state.shieldStartT = state.t;
        state.shieldHp = Math.max(0, state.shieldHp - fo.dmg);
        if (state.shieldHp <= 0 && !state.shieldBreakT) state.shieldBreakT = Math.max(0.01, state.t - state.shieldStartT);
        return;
      }
      if (state.dummyResetT > 0) return;
      if (state.firstHitT == null) state.firstHitT = state.t;
      state.dummyHp = Math.max(0, state.dummyHp - fo.dmg);
      if (state.dummyHp <= 0) {
        state.ttk = state.t - state.firstHitT;
        state.dummyResetT = 1.1;
      }
    }

    function step(dt) {
      var sp = state.spec;
      state.t += dt;
      if (state.cd > 0) state.cd = Math.max(0, state.cd - dt);
      if (state.recoil > 0) state.recoil = Math.max(0, state.recoil - dt * 7);
      if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 12);
      if (state.reloadT > 0) {
        state.reloadT -= dt;
        if (state.reloadT <= 0) { state.reloadT = 0; state.mag = sp.magMax; state.scatter = sp.defaultScatter; }
      }
      state.scatter = Math.max(sp.defaultScatter, state.scatter - (sp.scatterRecover || 0.14) * dt);
      if (state.moving) state.mvT += dt;
      if (state.firing) fireOnce();
      /* 子弹推进与命中判定 */
      var tgtX = LAYER_PLAYER_X + targetDistNow();
      for (var i = state.bullets.length - 1; i >= 0; i--) {
        var b = state.bullets[i];
        var stepD = b.spd * dt;
        var nx = b.x + Math.cos(b.ang) * stepD, ny = b.y + Math.sin(b.ang) * stepD;
        b.x = nx; b.y = ny; b.traveled += stepD;
        if (b.traveled >= b.maxDist || b.x > 30.2 || b.x < 0) { state.bullets.splice(i, 1); continue; }
        if (Math.abs(nx - tgtX) <= 0.22 && Math.abs(ny - LANE_Y) <= 0.85) {
          hitTarget(b);
          state.bullets.splice(i, 1);
        }
      }
      for (var f = state.floaters.length - 1; f >= 0; f--) {
        state.floaters[f].t -= dt; state.floaters[f].y -= dt * 30;
        if (state.floaters[f].t <= 0) state.floaters.splice(f, 1);
      }
      for (var si = state.shells.length - 1; si >= 0; si--) {
        var sh = state.shells[si];
        sh.t -= dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.z += sh.vz * dt; sh.vz -= 7.2 * dt; sh.rot += sh.vrot * dt;
        if (sh.t <= 0 || sh.z < 0) state.shells.splice(si, 1);
      }
      if (state.dummyResetT > 0) {
        state.dummyResetT -= dt;
        if (state.dummyResetT <= 0) { state.dummyResetT = 0; resetDummy(); }
      }
    }

    function draw() {
      var sp = state.spec;
      if (!sp) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = SKPal.n950; ctx.fillRect(0, 0, W, H);
      /* 自适应度量（画布越大目标/角色/字号同比放大） */
      var pmx = (W - padL - padR) / 30;
      var pmy = (H - 78) / 7.5;
      var cm = Math.max(0.75, Math.min(2.3, pmy / 34.6));
      var tw = Math.max(24, 0.74 * pmx);
      var th = Math.max(58, 1.82 * pmy);
      var tyTop = pyOf(LANE_Y + 0.91);
      var fs = Math.max(10, Math.round(11 * cm));
      /* 顶部遥测 HUD 为 DOM 浮层（40px），画布内容从它下沿开始 */
      var hudH = 42;
      /* 跑道地台 */
      ctx.fillStyle = 'rgba(255,255,255,0.028)';
      ctx.fillRect(padL, pyOf(LANE_Y + 1.15), W - padL - padR, pyOf(LANE_Y - 1.15) - pyOf(LANE_Y + 1.15));
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
      ctx.strokeRect(padL + 0.5, pyOf(LANE_Y + 1.15) + 0.5, W - padL - padR - 1, pyOf(LANE_Y - 1.15) - pyOf(LANE_Y + 1.15) - 1);
      /* 场地网格 */
      ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 1;
      for (var gx = 0; gx <= 30; gx += 1) { ctx.beginPath(); ctx.moveTo(pxOf(gx) + 0.5, 16); ctx.lineTo(pxOf(gx) + 0.5, H - 30); ctx.stroke(); }
      for (var gy = 1.5; gy <= 9; gy += 1.5) { ctx.beginPath(); ctx.moveTo(padL, pyOf(gy) + 0.5); ctx.lineTo(W - padR, pyOf(gy) + 0.5); ctx.stroke(); }
      /* 距离标线 + 该距离单发衰减伤害（多弹丸按总伤计） */
      var totalDmg = sp.dmg * (sp.pelletCount || 1);
      ctx.font = '600 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
      for (var di = 0; di < DISTS.length; di++) {
        var d = DISTS[di];
        var fo = falloff(sp, d);
        var dTotal = fo.dmg * (sp.pelletCount || 1);
        var inRange = d <= (sp.maxDist || 20);
        var x = pxOf(LAYER_PLAYER_X + d);
        if (x > W - 8) continue;
        ctx.strokeStyle = inRange ? 'rgba(237,187,99,0.42)' : 'rgba(255,255,255,0.07)';
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(x + 0.5, hudH); ctx.lineTo(x + 0.5, H - 36); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = inRange ? SKPal.sand : SKPal.n450;
        ctx.fillText(d + 'm', x, H - 18);
        ctx.fillStyle = inRange ? (fo.ratio >= 0.999 ? SKPal.n300 : (fo.ratio >= 0.5 ? SKPal.sand : SKPal.red)) : SKPal.n450;
        ctx.fillText(inRange ? String(dTotal) : '超程', x, hudH + fs + 4);
      }
      /* 靶位虚影（未选中的 6 个固定距离仍显示站位刻度） */
      for (var gi = 0; gi < DISTS.length; gi++) {
        var gd = DISTS[gi], gx2 = pxOf(LAYER_PLAYER_X + gd);
        if (gx2 > W - 8) continue;
        ctx.fillStyle = (Math.abs(gd - state.dist) < 0.01 && !state.moving) ? 'rgba(237,187,99,0.12)' : 'rgba(255,255,255,0.035)';
        ctx.fillRect(gx2 - tw * 0.5, tyTop, tw, th);
      }
      /* 玩家 + 主武器/副武器（SKWeaponArt 成品图或占位轮廓）＋ 统一开火精灵（按 muzzle 锚点对齐） */
      var ppx = pxOf(LAYER_PLAYER_X), ppy = pyOf(LANE_Y);
      var kick = state.recoil * 5 * cm;
      var wLenWorld = 0.78;
      if (global.SKWeaponArt) wLenWorld = global.SKWeaponArt.worldLen(state.weaponId);
      /* 人形与枪械按 3× 前景尺度呈现（30m 走廊真实比例下枪身仅 40px，读不出轮廓与枪口焰） */
      var k = pmx * 3.0;
      var Lw = wLenWorld * k;
      var gunX = pxOf(LAYER_PLAYER_X + 0.9) - 0.485 * Lw - kick;
      var gunY = ppy - 0.02 * k;
      /* 玩家背影（简笔半身，位于枪身后方） */
      var pcx = ppx - 0.02 * k, pcy = ppy + 0.16 * k;
      ctx.fillStyle = SKPal.n700;
      ctx.beginPath(); ctx.arc(pcx, pcy, 0.3 * k, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(237,187,99,0.48)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = SKPal.n600;
      ctx.beginPath(); ctx.arc(pcx, pcy - 0.26 * k, 0.13 * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(237,187,99,0.92)';
      ctx.fillRect(ppx + 0.32 * k, ppy + 0.0 * k, 0.04 * k, 0.26 * k);
      var tipX = gunX + Lw * 0.5, tipY = gunY;
      if (global.SKWeaponArt) {
        global.SKWeaponArt.drawWorld(ctx, state.weaponId, { x: gunX, y: gunY, ang: 0, len: wLenWorld, scale: k });
        var _sl = global.SKWeaponArt.getSlot(state.weaponId);
        var _im = global.SKWeaponArt.getImage(state.weaponId);
        var _hr = _sl ? (_im && _im.naturalWidth > 0 ? _im.naturalHeight / _im.naturalWidth : (_sl.hRatio || 0.36)) : 0.36;
        var _mA = (_sl && _sl.anchors && _sl.anchors.muzzle) || { x: 0.985, y: 0.5 };
        tipX = (gunX - Lw * 0.5) + _mA.x * Lw;
        tipY = gunY + (_mA.y - 0.5) * Lw * _hr;
      }
      if (state.flash > 0.02) {
        if (global.SKWeaponArt && typeof global.SKWeaponArt.drawMuzzleFlash === 'function') {
          ctx.save();
          ctx.rotate(0);
          global.SKWeaponArt.drawMuzzleFlash(ctx, state.weaponId, tipX, tipY, k, Math.min(0.999, 1 - state.flash), Math.min(1, state.flash * 1.15));
          ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(255,236,170,' + (0.85 * state.flash).toFixed(2) + ')';
          ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(tipX + 22 * cm * state.flash, tipY - 7 * cm); ctx.lineTo(tipX + 30 * cm * state.flash, tipY); ctx.lineTo(tipX + 22 * cm * state.flash, tipY + 7 * cm); ctx.closePath(); ctx.fill();
        }
      }
      /* 弹壳 */
      for (var shi = 0; shi < state.shells.length; shi++) {
        var sh = state.shells[shi];
        var shx = pxOf(sh.x), shy = pyOf(sh.y) - sh.z * k * 0.5;
        var sSz = Math.max(3.4, k * 0.075);
        ctx.save();
        ctx.translate(shx, shy); ctx.rotate(sh.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, sh.t / 0.2));
        ctx.fillStyle = SKPal.sandDim;
        ctx.fillRect(-sSz, -sSz * 0.42, sSz * 2, sSz * 0.84);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      /* 靶子 */
      var tgtX = LAYER_PLAYER_X + targetDistNow();
      var tx = pxOf(tgtX), ty = tyTop;
      var barW = tw * 1.9, barH = Math.max(6, Math.round(7 * cm));
      if (state.shieldOn) {
        ctx.fillStyle = 'rgba(140,156,170,0.16)'; ctx.fillRect(tx - tw * 0.56, ty - 0.18 * th, tw * 1.12, th * 1.16);
        ctx.strokeStyle = SKPal.n300; ctx.lineWidth = 2; ctx.strokeRect(tx - tw * 0.56, ty - 0.18 * th, tw * 1.12, th * 1.16);
        ctx.fillStyle = SKPal.n950; ctx.fillRect(tx - barW * 0.5, ty - 0.44 * th, barW, barH);
        ctx.fillStyle = SKPal.n300; ctx.fillRect(tx - barW * 0.5, ty - 0.44 * th, barW * (state.shieldHp / state.shieldMax), barH);
        ctx.fillStyle = SKPal.n100; ctx.font = '600 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('护盾 ' + Math.round(state.shieldHp), tx, ty - 0.44 * th - 8);
      } else {
        ctx.fillStyle = state.dummyResetT > 0 ? 'rgba(85,88,94,0.55)' : SKPal.n600;
        ctx.fillRect(tx - tw * 0.5, ty, tw, th);
        ctx.fillStyle = SKPal.n950; ctx.fillRect(tx - tw * 0.22, ty + th * 0.16, tw * 0.44, th * 0.34);
        ctx.strokeStyle = SKPal.sand; ctx.lineWidth = 1; ctx.strokeRect(tx - tw * 0.5 - 0.5, ty - 0.5, tw + 1, th + 1);
        ctx.fillStyle = SKPal.n950; ctx.fillRect(tx - barW * 0.5, ty - 0.17 * th, barW, barH);
        ctx.fillStyle = SKPal.n150; ctx.fillRect(tx - barW * 0.5, ty - 0.17 * th, barW * (state.dummyHp / state.dummyMax), barH);
        ctx.fillStyle = SKPal.n100; ctx.font = '600 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(Math.round(state.dummyHp) + ' HP', tx, ty - 0.17 * th - 8);
      }
      /* 子弹与飘字 */
      for (var bi = 0; bi < state.bullets.length; bi++) {
        var b = state.bullets[bi];
        /* V4.9 修复：按子弹真实世界坐标 (b.x,b.y) 投影绘制（旧式 tan 近似把纵向缩放算反、且锚点错位，
           会把正角度弹道画到水平线下方，与实际命中判定不一致） */
        var bx = pxOf(b.x), by = pyOf(b.y);
        var tbx = pxOf(b.x - Math.cos(b.ang) * 0.24), tby = pyOf(b.y - Math.sin(b.ang) * 0.24);
        ctx.fillStyle = SKPal.n100;
        ctx.beginPath(); ctx.arc(bx, by, Math.max(2.4, 0.042 * k), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(234,232,227,0.35)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(tbx, tby); ctx.lineTo(bx, by); ctx.stroke();
      }
      for (var fi = 0; fi < state.floaters.length; fi++) {
        var fl = state.floaters[fi];
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.t / 0.5));
        ctx.fillStyle = fl.col; ctx.font = '700 ' + Math.round(13 * cm) + 'px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.globalAlpha = 1;
      }
    }

    function frame(now) {
      if (!alive) return;
      if (!lastNow) lastNow = now;
      var dt = Math.max(0, Math.min(0.05, (now - lastNow) / 1000));
      lastNow = now;
      step(dt);
      draw();
      raf = global.requestAnimationFrame ? global.requestAnimationFrame(frame) : 0;
    }

    function resize() {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      var cw = (rect && rect.width) || W;
      var ch = (rect && rect.height) || H;
      dpr = Math.max(1, Math.min(2, global.devicePixelRatio || 1));
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      W = cw; H = ch;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function onDown(e) { state.firing = true; if (e && e.preventDefault) e.preventDefault(); }
    function onUp() { state.firing = false; }
    function onKeyDown(e) { if (e.code === 'Space' && !e.repeat) { state.firing = true; e.preventDefault(); } }
    function onKeyUp(e) { if (e.code === 'Space') { state.firing = false; e.preventDefault(); } }

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('touchstart', onDown, { passive: false });
    global.addEventListener('mouseup', onUp);
    global.addEventListener('touchend', onUp);
    global.addEventListener('keydown', onKeyDown);
    global.addEventListener('keyup', onKeyUp);
    global.addEventListener('resize', resize);

    resize();
    setWeapon('rifle');
    raf = global.requestAnimationFrame ? global.requestAnimationFrame(frame) : 0;
    if (!global.requestAnimationFrame) { step(0.016); draw(); }

    return {
      setWeapon: setWeapon,
      setAds: function (b) { state.ads = !!b; },
      setMoving: function (b) { state.moving = !!b; },
      setShield: function (b) { state.shieldOn = !!b; resetShield(); resetDummy(); },
      setDistance: function (m) { state.dist = Math.max(2, Math.min(26, Number(m) || 12)); state.moving = false; resetDummy(); },
      reset: function () { resetDummy(); resetShield(); state.ttk = null; state.shots = 0; state.hits = 0; state.dmgTotal = 0; state.firstShotT = null; state.bullets.length = 0; },
      stateOf: function () { return state; },
      destroy: function () {
        alive = false;
        if (raf && global.cancelAnimationFrame) global.cancelAnimationFrame(raf);
        canvas.removeEventListener('mousedown', onDown);
        canvas.removeEventListener('touchstart', onDown);
        global.removeEventListener('mouseup', onUp);
        global.removeEventListener('touchend', onUp);
        global.removeEventListener('keydown', onKeyDown);
        global.removeEventListener('keyup', onKeyUp);
        global.removeEventListener('resize', resize);
      },
    };
  }

  global.SKArmoryRange = Object.freeze({ mount: mount, DISTS: DISTS });
})(typeof window !== 'undefined' ? window : globalThis);

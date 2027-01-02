/* =============================================================
 * SKBrawlBio · 人鬼大战 & 生化感染模式独立模块（2026-12-21 从 game.js 解耦）
 * -------------------------------------------------------------
 * 职责：承载「人鬼大战 (brawl)」与「生化模式 (bio)」的全部逻辑：
 *       补给箱刷新与领取、进化曲线、生化爆发感染、终极人类横扫/扫射、
 *       无限复活、狂暴阶段、以及两模式专属 AI。
 * 依赖：js/ai/sanity.js（SKSanity.BRAWL / BIO / SCORE / REACH / SHOT / PIPE / SOUND）
 * 对外：window.SKBrawlBio = { create(deps) }
 * ============================================================= */
(function (global) {
  'use strict';

  /* 当前乱斗/生化实例的 AI 帧函数（create 时绑定，供母体 SKBotBase 子体适配器钩子调用） */
  var _activeBrawlAiTick = null;

  function create(D) {
    const M = D.M, SND = D.SND;
    const randIn = D.randIn, addStat = D.addStat, setAct = D.setAct;
    const toast = D.toast, banner = D.banner, shotAimAng = D.shotAimAng;
    const playerAudibleAt = D.playerAudibleAt, losNow = D.losNow;
    const free = D.free, doorBlockedSegment = D.doorBlockedSegment;
    const _baseCoverBlocksRay = D.coverBlocksRay || global.SKCoverBlocksRay || null;
    const coverBlocksRay = (x0, y0, x1, y1) => {
      if (_baseCoverBlocksRay && _baseCoverBlocksRay(x0, y0, x1, y1)) return true;
      const cc = global.SKCorridorCover;
      if (cc && typeof cc.anySegHits === 'function' && cc.anySegHits(x0, y0, x1, y1, 0)) return true;
      return false;
    };
    function _bioSegHitsWalls(x1, y1, x2, y2, walls) {
      var rx = x2 - x1, ry = y2 - y1;
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i]; if (!w || !w[0] || !w[1]) continue;
        var ax = w[0][0], ay = w[0][1], bx = w[1][0], by = w[1][1];
        var sx = bx - ax, sy = by - ay;
        var den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) continue;
        var t = ((ax - x1) * sy - (ay - y1) * sx) / den;
        var u = ((ax - x1) * ry - (ay - y1) * rx) / den;
        if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) return true;
      }
      return false;
    }
    const applyBrawlKnifeHit = D.applyBrawlKnifeHit;
    const roomNameById = D.roomNameById, roomIdAt = D.roomIdAt;
    const endGame = D.endGame, aiCanSee = D.aiCanSee;
    const walkTo = D.walkTo, stepMove = D.stepMove, moveSpeed = D.moveSpeed;
    const knife = D.knife, throwKnife = D.throwKnife;
    const nearPipe = D.nearPipe, pipeOpts = D.pipeOpts, hear = D.hear;
    const pathClear = D.pathClear, tickDoing = D.tickDoing;
    const dirAng = D.dirAng, fireShot = D.fireShot;
    const kAtk = D.kAtk, kSht = D.kSht;
    const applyKnockback = D.applyKnockback, pushDmgPopup = D.pushDmgPopup;
    const triggerHitFeedback = D.triggerHitFeedback, emitWallImpact = D.emitWallImpact;
    const pushKillFeed = D.pushKillFeed;

    function getG() { return D.getG(); }

    /* 人鬼大战补给箱补齐：每个舱室至少 1 个、每舱最多 3 个，总计 total 个。
       evo = 本批物资箱每次领取提供的进化进度（前 60 秒为 1，第 60 秒起刷新为 2）。 */
    function brawlSupplyTopUp(list, total, evo) {
      const perMax = (SKSanity.BRAWL && SKSanity.BRAWL.supplyPerRoomMax) || 3;
      const gain = Math.max(1, (evo == null ? 1 : (evo | 0)));
      const cnt = {};
      for (const s of list) cnt[s.room] = (cnt[s.room] || 0) + 1;
      const add = rm => {
        const sp = randIn(rm);
        list.push({ x: sp[0], y: sp[1], room: rm.id, t: 0, evo: gain });
        cnt[rm.id] = (cnt[rm.id] || 0) + 1;
      };
      for (const rm of M.rooms) if (!cnt[rm.id]) add(rm);
      let guard = 0;
      while (list.length < total && guard++ < 100) {
        const cand = M.rooms.filter(r => (cnt[r.id] || 0) < perMax);
        if (!cand.length) break;
        add(cand[Math.floor(Math.random() * cand.length)]);
      }
      return list;
    }

    function _brawlHumanBulletRegenSec(a) {
      const G = getG();
      if (G && G.bioMode) {
        const B = SKSanity.BIO || {};
        if (a && (a._brawlUlt || (a._brawlEvo | 0) >= (B.evoNeed3 || 9))) return B.bulletRegenEvo9Sec || 3;
        if (a && (a._brawlEvo | 0) >= (B.evoNeed2 || 6)) return B.bulletRegenEvo6Sec || 6;
        return B.bulletRegenBaseSec || 10;
      }
      const BRW = SKSanity.BRAWL || {};
      const base = BRW.bulletRegenSec || 3;
      if (a && a._brawlEvoDone) return (BRW.humanT2BulletRegenSec != null) ? BRW.humanT2BulletRegenSec : 1.5;
      if (a && a._brawlEvoT1) return (BRW.humanT1BulletRegenSec != null) ? BRW.humanT1BulletRegenSec : 2;
      return base;
    }

    function _brawlHumanBulletMax(a) {
      const G = getG();
      if (G && G.bioMode) {
        const B = SKSanity.BIO || {};
        if (a && (a._brawlUlt || (a._brawlEvo | 0) >= (B.evoNeed1 || 3))) return B.bulletMaxEvo3 || 2;
        return B.bulletMaxBase || 1;
      }
      return (SKSanity.BRAWL && SKSanity.BRAWL.bulletMax) || 2;
    }

    function _bioZombieHpMax(a) {
      const B = SKSanity.BIO || {};
      const base = B.hpBase || 100;
      const step = B.hpEvoStep || 100;
      const e = a ? (a._brawlEvo | 0) : 0;
      if (e >= (B.zombieEvoNeed3 || 9)) return base + step * 2;
      if (e >= (B.zombieEvoNeed2 || 6)) return base + step;
      return base;
    }

    function _bioZombieEvoGain(a, amount) {
      const G = getG();
      if (!G || !G.bioMode || !a || !a.alien) return;
      const B = SKSanity.BIO || {};
      const n1 = B.zombieEvoNeed1 || 2, n2 = B.zombieEvoNeed2 || 5, n3 = B.zombieEvoNeed3 || 8;
      const prev = a._brawlEvo | 0;
      a._brawlEvo = prev + Math.max(1, (amount == null ? 1 : (amount | 0)));
      const nm = _bioZombieHpMax(a);
      const curMax = a._brawlHpMax || (B.hpBase || 100);
      if (nm > curMax) {
        const diff = nm - curMax;
        a._brawlHpMax = nm;
        const _hResEvo = SKSanity.hpHeal(a._brawlHp == null ? curMax : a._brawlHp, diff, nm);
        a._brawlHp = _hResEvo.hp;
        if (_hResEvo.gained > 0 && pushDmgPopup) pushDmgPopup(a, '+' + _hResEvo.gained, { color: SKPal.greenBright, dur: 0.8 });
      }
      if (!G.spectMode && a === G.me) {
        if (prev < n1 && a._brawlEvo >= n1) toast('僵尸进化 ' + n1 + ' 档：移速 +10% · 飞刀提速至 ' + (B.zombieEvo1KnifeSpeed || 20) + ' 米/秒！');
        if (prev < n2 && a._brawlEvo >= n2) toast('僵尸进化 ' + n2 + ' 档：血量上限 +' + (B.hpEvoStep || 100) + ' · 飞刀冷却 ' + (B.zombieEvo2KnifeThrowCD || 5) + 's · 冲刺 ' + (B.zombieEvo2DashCD || 10) + 's · 蓄力不减速！');
        if (prev < n3 && a._brawlEvo >= n3) toast('僵尸进化 ' + n3 + ' 档：血量上限 +' + (B.hpEvoStep || 100) + ' · 免疫控制 · 命中回血 · 飞刀追踪！');
      }
    }

    /* 烟雾遮挡：仅拦截僵尸 AI 的索敌视线（人类阵营烟雾，贴近 ≤1.35 米仍可见） */
    function bioSmokeBlocks(x1, y1, x2, y2) {
      const G = getG();
      const clouds = (G && G.bioSmokeClouds) || [];
      if (!clouds.length) return false;
      const S = (SKSanity.THROWABLES && SKSanity.THROWABLES.smoke) || {};
      const closeR = S.closeSeeR != null ? S.closeSeeR : 1.35;
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1e-6;
      for (const sc of clouds) {
        if (!sc || !sc.active) continue;
        const r = sc.r || 2.6;
        if (Math.hypot(x2 - sc.x, y2 - sc.y) <= closeR) continue;
        let t = ((sc.x - x1) * dx + (sc.y - y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = x1 + dx * t, py = y1 + dy * t;
        if (Math.hypot(px - sc.x, py - sc.y) <= r) return true;
        if (Math.hypot(x1 - sc.x, y1 - sc.y) <= r) return true;
      }
      return false;
    }

    /* 生化投掷物（复用 SKSanity.THROWABLES 数值真源）：飞行 → 引信 → 爆炸/火圈/烟云 */
    /* 2027-01-02 重写：opts = { arcH, ratio, lobbed } —— 玩家路径传蓄力比；AI 路径不传保持旧行为。
       飞行时长与抛物线高度对齐热点/护送口径（drawGrenades 渲染共用同一套字段）。 */
    function bioLaunchThrow(a, tType, tx, ty, opts) {
      const G = getG();
      if (!G || !a || a.alien || !a.alive || a.downed || a.detained) return false;
      const bag = a._throwBag || {};
      if ((bag[tType] | 0) <= 0) return false;
      const S = SKSanity.THROWABLES || {};
      const tc = S[tType] || {};
      if (tType !== 'grenade' && tType !== 'molotov' && tType !== 'smoke') return false;
      const minD = tc.minDist != null ? tc.minDist : 1.4;
      const maxD = tc.maxDist != null ? tc.maxDist : 9.0;
      let dx = tx - a.x, dy = ty - a.y;
      let d = Math.hypot(dx, dy);
      if (!(d > 0.001)) { dx = 1; dy = 0; d = 1; }
      const cd = Math.max(minD, Math.min(maxD, d));
      const ex = a.x + (dx / d) * cd, ey = a.y + (dy / d) * cd;
      bag[tType] = Math.max(0, (bag[tType] | 0) - 1);
      a._nadeAmmo = Math.max(0, (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0));
      const _ratio = (opts && opts.ratio != null) ? Math.max(0, Math.min(1, opts.ratio)) : 0;
      /* 热点/护送同源：飞行时长随距离与蓄力比增长（0.45~0.83s），抛物线高度随蓄力增长（0.85~2.30 米） */
      const flightDur = 0.45 + Math.min(0.38, cd * 0.036 + _ratio * 0.14);
      const arcH = (opts && opts.arcH != null) ? opts.arcH : 1.45;
      const fuseSec = tc.fuseSec != null ? tc.fuseSec : 0.5;
      G.bioGrenades = G.bioGrenades || [];
      G.bioGrenades.push({
        owner: a.i, alien: false, tType: tType, bagThrow: true,
        sx: a.x, sy: a.y, tx: ex, ty: ey, x: a.x, y: a.y,
        phase: 'flight',
        t: 0, dur: flightDur, arcH: arcH,
        lobbed: !!(opts && opts.lobbed), spin: Math.random() * Math.PI * 2,
        flightT: 0, flightDur: flightDur,
        fuseT: fuseSec, fuseMax: fuseSec,
        radius: tc.radius != null ? tc.radius : (tType === 'grenade' ? 2.5 : (tType === 'molotov' ? 2.35 : 2.6)),
        innerR: tc.innerR != null ? tc.innerR : 1.0,
        innerDmg: tc.innerDmg != null ? tc.innerDmg : 68,
        outerDmg: tc.outerDmg != null ? tc.outerDmg : 34,
        maxDmg: tc.innerDmg != null ? tc.innerDmg : 68,
        minDmg: tc.outerDmg != null ? tc.outerDmg : 34,
        slowT: 0, slowPct: 0
      });
      setAct(a, 'shoot', 0.22, { ang: Math.atan2(ey - a.y, ex - a.x) });
      if (!G.spectMode && a === G.me) {
        const nm = tc.shortName || tc.name || tType;
        toast('投出' + nm + '！（剩余 ' + (bag[tType] | 0) + '）');
      }
      return true;
    }

    /* 2027-01-02 重写：与热点/护送 calcNadeTargetAt 同源 —— 蓄力比决定投掷距离（minDist→maxDist），
       沿瞄准方向 0.2m 步进墙体/家具钳制（free 回退扫描），高抛（ratio≥0.25）可越过室内矮掩体 */
    /* _bioNadeTarget 重写（BUG-02）：与热点 calcNadeTargetAt 完全同源——
       · 低抛（ratio<0.25 且非跨内墙地图）：被室内矮掩体/家具（!free）拦截；
       · 中高抛：只被关闭的门/墙体阻挡，可越过室内矮掩体；落点若在掩体内部沿射线回退到最近合法落点。 */
    function _bioNadeTarget(a, ang, wantDist, ratio) {
      const r = Math.max(0, Math.min(1, ratio || 0));
      const crossInner = !!(M && M.throwablesCrossInternalWalls === true);
      const canLob = crossInner || r >= 0.25;
      const walls = (crossInner && M && Array.isArray(M.outerWalls) && M.outerWalls.length)
        ? M.outerWalls : ((M && M.walls) || []);
      const step = 0.2;
      let fx = a.x, fy = a.y, prevX = a.x, prevY = a.y;
      for (let s = step; s <= wantDist + 0.001; s += step) {
        const ds = Math.min(s, wantDist);
        const nx = a.x + Math.cos(ang) * ds, ny = a.y + Math.sin(ang) * ds;
        if (typeof doorBlockedSegment === 'function' && doorBlockedSegment(prevX, prevY, nx, ny)) break;
        if (walls.length && _bioSegHitsWalls(prevX, prevY, nx, ny, walls)) break;
        if (!canLob && typeof free === 'function' && !free(nx, ny)) break;
        fx = nx; fy = ny; prevX = nx; prevY = ny;
      }
      /* 高抛终点若落在矮掩体内：沿射线回退到最近合法落点（热点同款） */
      if (canLob && typeof free === 'function' && !free(fx, fy)) {
        const curDist = Math.hypot(fx - a.x, fy - a.y);
        for (let bs = curDist; bs >= step; bs -= step) {
          const bx = a.x + Math.cos(ang) * bs, by = a.y + Math.sin(ang) * bs;
          if (free(bx, by)) { fx = bx; fy = by; break; }
        }
      }
      return { x: fx, y: fy, dist: Math.hypot(fx - a.x, fy - a.y), arcH: 0.85 + r * 1.45, lobbed: canLob };
    }

    /* 玩家松开投出（G 键 / 左键 / 空格 / 触控共用；蓄力比决定距离，与热点/护送同口径） */
    function bioPlayerThrow(me) {
      const G = getG();
      if (!G || !G.bioMode || !me || me.alien || me._brawlUlt) return false;
      const ch = me._nadeCharge;
      me._nadeCharge = null;
      if (!ch || !me.alive || me.downed || me.detained) return false;
      const tType = ch.tType || me._throwType || 'grenade';
      const bag = me._throwBag || {};
      if ((bag[tType] | 0) <= 0) {
        if (!G.spectMode) toast((SKSanity.THROWABLES && SKSanity.THROWABLES[tType] && SKSanity.THROWABLES[tType].name || '投掷物') + '已用完 · 按 Z 用 50 积分补给（同时补 20 发子弹）');
        return false;
      }
      const S = SKSanity.THROWABLES || {};
      const tc = S[tType] || {};
      const minD = tc.minDist != null ? tc.minDist : 1.4;
      const maxD = tc.maxDist != null ? tc.maxDist : 9.0;
      const chSec = tc.chargeSec != null ? tc.chargeSec : 0.95;
      const ratio = Math.max(0, Math.min(1, (ch.t || 0) / chSec));
      const wantDist = minD + (maxD - minD) * ratio;
      const ax = (G.aimX != null ? G.aimX : (me.x + 1)) - me.x;
      const ay = (G.aimY != null ? G.aimY : me.y) - me.y;
      const ang = (Math.hypot(ax, ay) > 0.05) ? Math.atan2(ay, ax) : 0;
      const tgt = _bioNadeTarget(me, ang, wantDist, ratio);
      const ok = bioLaunchThrow(me, tType, tgt.x, tgt.y, { arcH: tgt.arcH, ratio: ratio, lobbed: tgt.lobbed });
      /* 与热点/护送一致：投掷完成自动回枪位（下次投掷再按 3/4/5 或 G） */
      if (ok && me === G.me && G.me._activeSlot >= 3 && G.me._activeSlot <= 5) {
        me._activeSlot = (me._weaponSlot === 2) ? 2 : 1;
      }
      return ok;
    }

    /* 对僵尸结算一次范围/持续伤害（手雷爆炸、燃烧弹火圈共用；与英雄手雷旧逻辑同口径） */
    function bioDamageZombie(ownerA, z, dmg, src, fromX, fromY) {
      const G = getG();
      const B = SKSanity.BIO || {};
      const SC = SKSanity.SCORE || {};
      if (!G || !z || !z.alien || !z.alive || z.downed) return 0;
      if (!G.spectMode && z === G.me && G.dev) {
        G.fx.push({ type: 'shield', x: z.x, y: z.y, t: 0.5, dur: 0.5 });
        return 0;
      }
      const zAng = Math.atan2(z.y - fromY, z.x - fromX);
      G.fx.push({ type: 'blood', x: z.x, y: z.y, t: 0.75, dur: 0.75, ang: zAng });
      if ((z._brawlShield | 0) > 0) {
        z._brawlShield = (z._brawlShield | 0) - 1;
        if (ownerA) addStat(ownerA, SC.dmg || 2, 'dmg', 100);
        G.fx.push({ type: 'shield', x: z.x, y: z.y, t: 0.7, dur: 0.7 });
        if (triggerHitFeedback) triggerHitFeedback(z, zAng, { shield: true, text: '护盾抵挡', knockDist: 0.35, knockDur: 0.16 });
        return 0;
      }
      const zMax = z._brawlHpMax || (B.hpBase || 100);
      const zRes = SKSanity.hpDamage(z._brawlHp == null ? zMax : z._brawlHp, dmg, zMax);
      z._brawlHp = zRes.hp;
      const dPts = Math.max(1, Math.round(zRes.dealt / (SC.dmgUnit || 34)) * (SC.dmg || 2));
      if (!zRes.dead) {
        if (ownerA) addStat(ownerA, dPts, 'dmg', zRes.dealt);
        if (triggerHitFeedback) triggerHitFeedback(z, zAng, { dmg: zRes.dealt, knockDist: src === 'molotov' ? 0.12 : 0.55, knockDur: src === 'molotov' ? 0.1 : 0.22 });
        return zRes.dealt;
      }
      z.downed = true; z.downAt = G.t; z.woundCause = src || 'grenade'; z.killedBy = ownerA ? ownerA.i : null;
      if (ownerA) {
        addStat(ownerA, dPts + (SC.killAlien || 6), 'dmg', zRes.dealt);
        addStat(ownerA, 0, 'k', 1);
        if (pushKillFeed) pushKillFeed(ownerA, z, src || 'grenade', dPts + (SC.killAlien || 6));
      }
      addStat(z, 0, 'd', 1);
      _bioZombieEvoGain(z, 1);
      G.brawlKills = (G.brawlKills | 0) + 1;
      if (triggerHitFeedback) triggerHitFeedback(z, zAng, { lethal: true, dmg: zRes.dealt });
      if (applyKnockback) applyKnockback(z, zAng, 0.55, 0.22);
      return zRes.dealt;
    }

    function explodeBioGrenade(gr) {
      const G = getG();
      const B = SKSanity.BIO || {};
      const rad = gr.radius || 3.0;
      const ownerA = G.agents[gr.owner];
      G.bioNadeBlasts = G.bioNadeBlasts || [];
      const innerR = gr.innerR != null ? gr.innerR : rad * 0.52;
      G.bioNadeBlasts.push({ x: gr.tx, y: gr.ty, r: rad, innerR: innerR, t: 0.65, dur: 0.65, alien: false });
      /* 与热点/护送 detonateGrenade 同源：手雷用爆炸音（SND.explosion），不再误用不存在的 SND.explode
         回退成枪声 SND.shot；音量按落点距离衰减（范围 22m），远离玩家时自然衰减。 */
      if (!G.simMode && SND.explosion) {
        const ev = (typeof SND.volAt === 'function') ? SND.volAt(gr.tx, gr.ty, 1.0, 22) : 0.85;
        if (ev > 0) SND.explosion(ev);
      }
      if (!G.spectMode && G.me) {
        const dMe = Math.hypot(G.me.x - gr.tx, G.me.y - gr.ty);
        if (dMe <= 10) {
          const sAtt = Math.max(0.25, 1 - dMe / 10);
          G._shakeDur = Math.max(G._shakeDur || 0.22, 0.24 * sAtt);
          G._shakeT = Math.max(G._shakeT || 0, 0.24 * sAtt);
          G._shakeMag = Math.max(G._shakeMag || 0, 5.2 * sAtt);
        }
      }
      const kbTiles = gr.kbTiles != null ? gr.kbTiles : (gr.isHeroNade ? (B.ultGrenadeKbTiles != null ? B.ultGrenadeKbTiles : 1.0) : 0);
      const kbSec = gr.kbSec != null ? gr.kbSec : (B.ultGrenadeKbSec != null ? B.ultGrenadeKbSec : 0.22);
      for (const z of G.agents) {
        if (!z.alien || !z.alive || z.downed) continue;
        const dist = Math.hypot(z.x - gr.tx, z.y - gr.ty);
        if (dist > rad) continue;
        if (M && M.throwablesCrossInternalWalls === true && !losNow(gr.tx, gr.ty, z.x, z.y)) continue;
        let dmg;
        if (gr.innerDmg != null && gr.outerDmg != null) {
          /* THROWABLES 口径：中心 ≤ innerR 满伤，innerR → radius 线性衰减到 outerDmg */
          if (dist <= innerR) dmg = gr.innerDmg;
          else {
            const k = Math.min(1, (dist - innerR) / Math.max(0.01, rad - innerR));
            dmg = Math.round(gr.innerDmg - (gr.innerDmg - gr.outerDmg) * k);
          }
        } else {
          const maxDmg = gr.maxDmg != null ? gr.maxDmg : (B.ultGrenadeMaxDmg != null ? B.ultGrenadeMaxDmg : 205);
          const minDmg = gr.minDmg != null ? gr.minDmg : (B.ultGrenadeMinDmg != null ? B.ultGrenadeMinDmg : 100);
          const tRatio = Math.min(1, Math.max(0, dist / Math.max(0.01, rad)));
          dmg = Math.round(maxDmg - (maxDmg - minDmg) * tRatio);
        }
        bioDamageZombie(ownerA, z, dmg, 'grenade', gr.tx, gr.ty);
        /* 纯径向击退：从爆炸中心指向受击僵尸，按距离线性衰减（中心 1.0×，外缘 0.5×）；三档母体抗击退/霸体由 applyKnockback 统一结算 */
        if (kbTiles > 0 && applyKnockback && z.alive && !z.downed) {
          const kbAng = dist > 1e-4 ? Math.atan2(z.y - gr.ty, z.x - gr.tx) : (Math.atan2(z.y - (gr.sy != null ? gr.sy : gr.ty), z.x - (gr.sx != null ? gr.sx : gr.tx)) || 0);
          const kbFalloff = Math.max(0.5, 1 - 0.5 * Math.min(1, dist / Math.max(0.01, rad)));
          applyKnockback(z, kbAng, kbTiles * kbFalloff, kbSec);
        }
      }
    }

    function tickBioThrowables(dt) {
      const G = getG();
      if (!G || !G.bioMode) return;
      const B = SKSanity.BIO || {};
      const S = SKSanity.THROWABLES || {};
      G.bioNadeBlasts = G.bioNadeBlasts || [];
      for (let bi = G.bioNadeBlasts.length - 1; bi >= 0; bi--) {
        G.bioNadeBlasts[bi].t -= dt;
        if (G.bioNadeBlasts[bi].t <= 0) G.bioNadeBlasts.splice(bi, 1);
      }
      G.bioGrenades = G.bioGrenades || [];
      for (let gi = G.bioGrenades.length - 1; gi >= 0; gi--) {
        const gr = G.bioGrenades[gi];
        if (gr.phase === 'flight') {
          gr.flightT = (gr.flightT || 0) + dt;
          gr.t = gr.flightT;
          const p = Math.min(1, gr.flightT / Math.max(0.05, gr.flightDur || 0.42));
          gr.x = gr.sx + (gr.tx - gr.sx) * p;
          gr.y = gr.sy + (gr.ty - gr.sy) * p;
          if (p >= 1) {
            gr.phase = 'fuse'; gr.fuseT = gr.fuseMax != null ? gr.fuseMax : (gr.fuseT || 0.5);
            /* FIX-06 手雷落地弹跳音（对齐热点 control.js 飞行→引信切换瞬间响一次，带距离衰减；
               燃烧弹/烟雾弹的落地音在其引信结束生成火池/烟云时统一播放，不重复） */
            if (!G.simMode && gr.tType !== 'molotov' && gr.tType !== 'smoke' && SND.nadeBounce) {
              const bv = (typeof SND.volAt === 'function') ? SND.volAt(gr.tx, gr.ty, 0.9, 16) : 0.55;
              if (bv > 0) SND.nadeBounce(bv);
            }
          }
          continue;
        }
        gr.fuseT = (gr.fuseT || 0) - dt;
        if (gr.fuseT > 0) continue;
        if (gr.tType === 'molotov') {
          const tc = S.molotov || {};
          G.bioFirePools = G.bioFirePools || [];
          const dur = tc.durSec != null ? tc.durSec : 5.5;
          G.bioFirePools.push({
            x: gr.tx, y: gr.ty, r: gr.radius || (tc.radius != null ? tc.radius : 2.35),
            t: dur, dur: dur, tickSec: tc.tickSec || 0.25, tickAcc: 0,
            dmgPerTick: tc.dmgPerTick != null ? tc.dmgPerTick : 8, owner: gr.owner, alien: false
          });
          if (!G.simMode && SND.nadeBounce) {
            const mv = (typeof SND.volAt === 'function') ? SND.volAt(gr.tx, gr.ty, 0.9, 18) : 0.7;
            if (mv > 0) SND.nadeBounce(mv);
          }
          G.bioGrenades.splice(gi, 1);
          continue;
        }
        if (gr.tType === 'smoke') {
          const tc = S.smoke || {};
          G.bioSmokeClouds = G.bioSmokeClouds || [];
          const dur = tc.durSec != null ? tc.durSec : 8.0;
          G.bioSmokeClouds.push({
            x: gr.tx, y: gr.ty, r: gr.radius || (tc.radius != null ? tc.radius : 2.6),
            t: dur, dur: dur, fadeIn: tc.fadeInSec != null ? tc.fadeInSec : 0.6, fadeOut: tc.fadeOutSec != null ? tc.fadeOutSec : 1.8,
            active: false, owner: gr.owner
          });
          if (!G.simMode && SND.nadeBounce) {
            const sv = (typeof SND.volAt === 'function') ? SND.volAt(gr.tx, gr.ty, 0.8, 16) : 0.6;
            if (sv > 0) SND.nadeBounce(sv);
          }
          G.bioGrenades.splice(gi, 1);
          continue;
        }
        /* 手雷爆炸（英雄手雷或人类投掷手雷） */
        explodeBioGrenade(gr);
        G.bioGrenades.splice(gi, 1);
      }
      /* 燃烧弹火圈：0.25s 整数 DoT 结算，只烧僵尸 */
      G.bioFirePools = G.bioFirePools || [];
      for (let fi = G.bioFirePools.length - 1; fi >= 0; fi--) {
        const fp = G.bioFirePools[fi];
        fp.t -= dt;
        if (fp.t <= 0) { G.bioFirePools.splice(fi, 1); continue; }
        const tickSec = fp.tickSec || 0.25;
        fp.tickAcc = (fp.tickAcc || 0) + dt;
        while (fp.tickAcc >= tickSec - 1e-6) {
          fp.tickAcc = Math.max(0, fp.tickAcc - tickSec);
          const ownerA = (fp.owner != null && fp.owner >= 0) ? G.agents[fp.owner] : null;
          for (const z of G.agents) {
            if (!z.alien || !z.alive || z.downed) continue;
            if (Math.hypot(z.x - fp.x, z.y - fp.y) > (fp.r || 2.35)) continue;
            if (M && M.throwablesCrossInternalWalls === true && !losNow(fp.x, fp.y, z.x, z.y)) continue;
            if (coverBlocksRay && coverBlocksRay(fp.x, fp.y, z.x, z.y)) continue;
            bioDamageZombie(ownerA, z, fp.dmgPerTick || 8, 'molotov', fp.x, fp.y);
          }
        }
      }
      /* 烟雾云生命周期 + 遮蔽激活窗口 */
      G.bioSmokeClouds = G.bioSmokeClouds || [];
      for (let si = G.bioSmokeClouds.length - 1; si >= 0; si--) {
        const sc = G.bioSmokeClouds[si];
        sc.t -= dt;
        if (sc.t <= 0) { G.bioSmokeClouds.splice(si, 1); continue; }
        const elapsed = (sc.dur || 8.0) - sc.t;
        sc.active = (elapsed >= (sc.fadeIn || 0.6) * 0.4) && (sc.t >= 0.65);
        /* V4.4+ 烟灭火：展开后的烟幕熄灭覆盖范围内的燃烧瓶火圈（与热点 / 爆破同规则） */
        if (sc.active && G.bioFirePools && G.bioFirePools.length) {
          const scR = sc.r || 2.6;
          for (let fi2 = G.bioFirePools.length - 1; fi2 >= 0; fi2--) {
            const fp2 = G.bioFirePools[fi2];
            if (!fp2) { G.bioFirePools.splice(fi2, 1); continue; }
            if (Math.hypot(fp2.x - sc.x, fp2.y - sc.y) <= scR + (fp2.r || 2.7) * 0.55) G.bioFirePools.splice(fi2, 1);
          }
        }
      }
      /* 蓄力推进唯一真源在 brawlTick 的逐单位循环（每帧 +dt 封顶 chargeSec）；
         此处曾重复叠加一次 dt 导致蓄力速度翻倍，已移除（BUG-01） */
    }

    function bioInfectVictim(killer, v, vang) {
      const G = getG();
      if (!v) return;
      if (!G.spectMode && v === G.me && G.dev) {
        G.fx.push({ type: 'shield', x: v.x, y: v.y, t: 0.5, dur: 0.5 });
        toast('DEV 无敌：感染被拦截');
        return;
      }
      const SC = SKSanity.SCORE || {};
      if (killer && killer !== v) {
        addStat(killer, (SC.dmg || 2) + (SC.killHuman || 10), 'k', 1);
        addStat(killer, 0, 'dmg', 1);
        addStat(killer, 0, 'infect', 1);
      }
      addStat(v, 0, 'd', 1);
      setAct(v, 'hurt', 0.6, { ang: vang || 0 });
      G.fx.push({ type: 'slash', x: v.x, y: v.y, t: 0.5, dur: 0.5, ang: vang || 0, by: killer ? killer.i : null });
      G.fx.push({ type: 'blood', x: v.x, y: v.y, t: 0.9, dur: 0.9, ang: vang || 0 });
      G.fx.push({ type: 'pipefx', x: v.x, y: v.y, t: 0.8, dur: 0.8 });
      v.alien = true; v.downed = false; v.alive = true; v.downAt = 0; v.exiled = false; v.bodyGone = false;
      v.path = null; v.doing = 0; v._doing = null; v._fix = null; v._rv = null; v._sv = null; v._taskPt = null; v.stunT = 0;
      v.knife = 1; v.knifeCD = 0; v.bullet = 0; v.medkit = 0;
      v._rifleMag = 0; v._rifleReserve = 0; v._rifleReloadT = 0; v._pistolAmmo = 0;
      const bioBase = (SKSanity.BIO && SKSanity.BIO.hpBase) || 100;
      v._brawlEvo = 0; v._brawlHp = bioBase; v._brawlHpMax = bioBase; v._brawlShield = 0; v._brawlSwingCD = 0; v._brawlThrowCD = 0;
      v._brawlDashCD = 0; v._brawlDashT = 0; v._brawlRespawnT = null; v._brawlRespawnPt = null;
      v._brawlUlt = false; v._brawlBurst = null; v._brawlBioSpeed = false; v._brawlRevivesLeft = 0;
      v._bioUpg = null; v._nadeCharge = null;
      v._throwBag = { grenade: 0, molotov: 0, smoke: 0 }; v._nadeAmmo = 0;
      v._hitFlashT = 0.18; v._hpHitT = 0.28;
      if (applyKnockback) applyKnockback(v, vang || 0, 0.45, 0.18);
      if (pushDmgPopup) pushDmgPopup(v, '感染!', { crit: true, color: SKPal.n200 });
      if (!G.simMode && playerAudibleAt(v.x, v.y, SKSanity.SOUND.knifeR, true) && SND.knockdown) {
        SND.knockdown(SND.volAt(v.x, v.y, 0.85));
      }
      if (killer && killer.alien) _bioZombieEvoGain(killer, 1);
      for (const ag of G.agents) {
        if (ag !== v && ag.mind && ag.mind.known) ag.mind.known[v.i] = -999;
      }
      if (!G.spectMode && v === G.me) toast('你已被感染成僵尸！快去感染其他人类！');
      else if (!G.spectMode && killer === G.me) toast('成功感染 ' + v.name + '！（进化进度 ' + (killer._brawlEvo | 0) + '）');
    }

    /* 生化模式人类英雄旧技能（横扫/扫射）已削出，保留空壳兼容外部调用 */
    function ultHumanSlash() { return false; }
    function startUltBurst() { return false; }

    function throwBioHeroGrenade(a, targetX, targetY) {
      const G = getG();
      if (!G || !G.bioMode || !a || a.alien || !a._brawlUlt || !a.alive || a.downed || a.detained) return false;
      if ((a._bioHeroNadeCD || 0) > 0) {
        if (!G.spectMode && a === G.me) toast('手雷冷却中：还需 ' + Math.max(0.1, a._bioHeroNadeCD).toFixed(1) + ' 秒');
        return false;
      }
      const B = SKSanity.BIO || {};
      const cd = (B.ultGrenadeCD != null) ? B.ultGrenadeCD : 3.0;
      const maxRange = 8.5;
      const rawAng = (targetX != null && targetY != null)
        ? Math.atan2(targetY - a.y, targetX - a.x)
        : shotAimAng(a);
      const rawDist = (targetX != null && targetY != null)
        ? Math.min(maxRange, Math.max(1.2, Math.hypot(targetX - a.x, targetY - a.y)))
        : 5.5;
      /* 沿投掷方向做墙体/门/掩体射线截断，避免穿墙落入不可达区 */
      const steps = Math.max(4, Math.ceil(rawDist / 0.35));
      let tx = a.x, ty = a.y;
      const _crossInner = !!(M && M.throwablesCrossInternalWalls === true);
      const _outerWalls = (_crossInner && M && Array.isArray(M.outerWalls)) ? M.outerWalls : null;
      for (let i = 1; i <= steps; i++) {
        const nx = a.x + Math.cos(rawAng) * (rawDist * (i / steps));
        const ny = a.y + Math.sin(rawAng) * (rawDist * (i / steps));
        if (_crossInner) {
          /* 跨隔墙地图：内部隔墙/高掩体可被高抛越过，只被外船壳墙/关门截断 */
          if (doorBlockedSegment(tx, ty, nx, ny)) break;
          if (_outerWalls && _bioSegHitsWalls(tx, ty, nx, ny, _outerWalls)) break;
        } else if (!free(nx, ny) || doorBlockedSegment(tx, ty, nx, ny) || (coverBlocksRay && coverBlocksRay(tx, ty, nx, ny))) {
          break;
        }
        tx = nx; ty = ny;
      }
      if (_crossInner && !free(tx, ty)) {
        const _curD = Math.hypot(tx - a.x, ty - a.y);
        for (let _bs = _curD; _bs >= 0; _bs -= 0.2) {
          const _bx = a.x + Math.cos(rawAng) * _bs, _by = a.y + Math.sin(rawAng) * _bs;
          if (free(_bx, _by)) { tx = _bx; ty = _by; break; }
        }
      }
      const dist = Math.hypot(tx - a.x, ty - a.y);
      const flightDur = Math.max(0.22, Math.min(0.58, dist / 14));
      a._bioHeroNadeCD = cd;
      G.bioGrenades = G.bioGrenades || [];
      G.bioGrenades.push({
        owner: a.i,
        alien: false,
        tType: 'grenade',
        isHeroNade: true,
        sx: a.x, sy: a.y,
        tx: tx, ty: ty,
        x: a.x, y: a.y,
        phase: 'flight',
        t: 0, dur: flightDur, arcH: 1.45,
        flightT: 0,
        flightDur: flightDur,
        fuseT: 0.45, fuseMax: 0.45,
        radius: B.ultGrenadeRadius || 3.0,
        innerR: (B.ultGrenadeRadius || 3.0) * 0.52,
        maxDmg: B.ultGrenadeMaxDmg != null ? B.ultGrenadeMaxDmg : 205,
        minDmg: B.ultGrenadeMinDmg != null ? B.ultGrenadeMinDmg : 100,
        kbTiles: B.ultGrenadeKbTiles != null ? B.ultGrenadeKbTiles : 1.0,
        kbSec: B.ultGrenadeKbSec != null ? B.ultGrenadeKbSec : 0.22
      });
      setAct(a, 'shoot', 0.22, { ang: rawAng });
      /* 投出瞬间的挥手音沿用掷刀同源 SND.knife（原 SND.interact 是 UI 提示音，与投掷语义不符） */
      if (!G.simMode && SND.knife && playerAudibleAt(a.x, a.y, SKSanity.SOUND.knifeR, true)) {
        SND.knife(SND.volAt(a.x, a.y, 0.55));
      }
      return true;
    }

    function brawlHumanEvoGain(a, amount) {
      const G = getG();
      const out = { t1: false, t2: false, t3: false };
      if (!a || a.alien) return out;
      /* 2026-12-28：生化模式移除人类进化机制（玩家与 AI 同规则）；成长改走积分商店三项升级 + 英雄档。
         人鬼大战（非生化）的人类进化保持原逻辑不变。 */
      if (G && G.bioMode) return out;
      if (a._brawlEvoDone) return out;
      const BRW = SKSanity.BRAWL || {};
      const t1 = BRW.humanEvoNeedT1 || 5, t2 = BRW.humanEvoNeedT2 || 8;
      const gain = Math.max(1, (amount == null ? 1 : (amount | 0)));
      a._brawlEvo = (a._brawlEvo | 0) + gain;
      if (!a._brawlEvoT1 && a._brawlEvo >= t1) { a._brawlEvoT1 = true; out.t1 = true; }
      if (!a._brawlEvoDone && a._brawlEvo >= t2) {
        a._brawlEvoDone = true;
        const baseH = BRW.hpBase || 100, stepH = BRW.hpEvoStep || 100;
        a._brawlHpMax = baseH + stepH;
        const _hResT2 = SKSanity.hpHeal(a._brawlHp == null ? baseH : a._brawlHp, stepH, a._brawlHpMax);
        a._brawlHp = _hResT2.hp;
        if (_hResT2.gained > 0 && pushDmgPopup) pushDmgPopup(a, '+' + _hResT2.gained, { color: SKPal.greenBright, dur: 0.8 });
        out.t2 = true;
      }
      return out;
    }

    function _brawlAlienTier1(a) {
      if (!a || !a.alien) return false;
      return (a._brawlEvo | 0) >= ((SKSanity.BRAWL && SKSanity.BRAWL.alienEvoNeedT1) || 4);
    }
    function _brawlAlienEvolved(a) {
      if (!a || !a.alien) return false;
      return (a._brawlEvo | 0) >= ((SKSanity.BRAWL && SKSanity.BRAWL.alienEvoNeedT2) || 6);
    }

    function brawlAlienDash(a) {
      const G = getG();
      if (!G || !G.brawlMode || !a || !a.alien || !a.alive || a.downed || a.detained) return false;
      if ((a._brawlDashCD || 0) > 0) return false;
      const BRW = SKSanity.BRAWL || {};
      const BIOB = SKSanity.BIO || {};
      const cd = G.bioMode
        ? ((a._brawlEvo | 0) >= (BIOB.zombieEvoNeed2 || 5)
            ? (BIOB.zombieEvo2DashCD != null ? BIOB.zombieEvo2DashCD : 10)
            : ((BRW.alienDashCDSec != null) ? BRW.alienDashCDSec : 15))
        : (_brawlAlienEvolved(a) ? ((BRW.alienDashEvolvedCDSec != null) ? BRW.alienDashEvolvedCDSec : 10) : ((BRW.alienDashCDSec != null) ? BRW.alienDashCDSec : 15));
      const dur = (BRW.alienDashDurSec != null) ? BRW.alienDashDurSec : 4;
      const mul = (BRW.alienDashSpeedMul != null) ? BRW.alienDashSpeedMul : 1.4;
      a._brawlDashCD = cd;
      a._brawlDashT = dur;
      if (!G.spectMode && a === G.me) toast('开启短期加速！' + dur + 's 内移速 +' + ((mul - 1) * 100).toFixed(1).replace(/\.0$/, '') + '%（冷却 ' + cd + 's）');
      return true;
    }

    /* 2027-01-02 用户裁定：人类守卫核心击杀内鬼，尸体原地掉落一个子弹包
       （拾取效果 = SKWeaponEcon.pickupAmmoPack：步枪备弹增加、手枪回满；生化模式不掉落） */
    function brawlDropAmmoPack(victim) {
      const G = getG();
      if (!G || !G.brawlMode || G.bioMode || !victim) return false;
      const floorMax = (SKSanity.BRAWL && SKSanity.BRAWL.killAmmoPackFloorMax) || 24;
      G.brawlAmmoPacks = G.brawlAmmoPacks || [];
      G.brawlAmmoPacks.push({ x: victim.x, y: victim.y, t: 0 });
      while (G.brawlAmmoPacks.length > floorMax) G.brawlAmmoPacks.shift();
      return true;
    }

    function brawlTick(dt) {
      const G = getG();
      if (!G || !G.brawlMode || G.over) return;
      const BRW = SKSanity.BRAWL || { dur: 90, bulletStart: 2, bulletMax: 2, bulletRegenSec: 3, medStart: 1, medMax: 2, medRegenSec: 20, reviveSec: 1.6, humanRespawnSec: 4, alienRespawnSec: 5 };
      const respSec = G.bioMode
        ? (((SKSanity.BIO && SKSanity.BIO.zombieRespawnSec) != null) ? SKSanity.BIO.zombieRespawnSec : 4)
        : (BRW.alienRespawnSec || 5);
      const medRegen = BRW.medRegenSec || 20, medMax = BRW.medMax || 2;
      const supInt = BRW.supplyIntervalSec || 15, supTotal = BRW.supplyTotal || 12, supCD = BRW.supplyPickupCD || 10;
      const humanEvoT1 = BRW.humanEvoNeedT1 || 5, humanEvoT2 = BRW.humanEvoNeedT2 || 8;
      const alienEvoT1 = BRW.alienEvoNeedT1 || 4, alienEvoT2 = BRW.alienEvoNeedT2 || 6;
      const humanT1Regen = (BRW.humanT1BulletRegenSec != null) ? BRW.humanT1BulletRegenSec : 2;
      const humanT2Regen = (BRW.humanT2BulletRegenSec != null) ? BRW.humanT2BulletRegenSec : 1.5;
      const supEvoDef = Math.max(1, (BRW.supplyEvoDefault != null ? BRW.supplyEvoDefault : 1) | 0);
      const supEvoHigh = Math.max(1, (BRW.supplyEvoHigh != null ? BRW.supplyEvoHigh : 2) | 0);
      const supEvoHighAt = (BRW.supplyEvoHighAtSec != null) ? BRW.supplyEvoHighAtSec : 60;
      const boostSec = (BRW.supplyBoostSec != null) ? BRW.supplyBoostSec : 2;
      if (G.brawlEndless) G.brawlT = (G.brawlT || 0) + dt;
      else G.brawlT = Math.max(0, (G.brawlT || 0) - dt);
      G.brawlElapsed = (G.brawlElapsed || 0) + dt;
      G.t = G.brawlT;
      G.brawlSupplies = G.brawlSupplies || [];
      for (const ag of G.agents) {
        if ((ag._brawlSupplyCD || 0) > 0) ag._brawlSupplyCD = Math.max(0, ag._brawlSupplyCD - dt);
        if ((ag._brawlBoostT || 0) > 0) ag._brawlBoostT = Math.max(0, ag._brawlBoostT - dt);
        if ((ag._brawlDashCD || 0) > 0) ag._brawlDashCD = Math.max(0, ag._brawlDashCD - dt);
        if ((ag._brawlDashT || 0) > 0) ag._brawlDashT = Math.max(0, ag._brawlDashT - dt);
        if ((ag._brawlInvulnT || 0) > 0) ag._brawlInvulnT = Math.max(0, ag._brawlInvulnT - dt);
        if ((ag._extInvulnT || 0) > 0) ag._extInvulnT = Math.max(0, ag._extInvulnT - dt);
        if ((ag._bioThrowT || 0) > 0) ag._bioThrowT = Math.max(0, ag._bioThrowT - dt);
        /* 投掷物蓄力推进（热点/护送同源）：每帧 +dt 封顶 chargeSec；倒地/被拘立即取消 */
        if (ag._nadeCharge) {
          if (!ag.alive || ag.downed || ag.detained) ag._nadeCharge = null;
          else {
            const _tch = (SKSanity.THROWABLES && SKSanity.THROWABLES[ag._nadeCharge.tType]) || {};
            const _cSec = _tch.chargeSec != null ? _tch.chargeSec : 0.95;
            ag._nadeCharge.t = Math.min(_cSec, (ag._nadeCharge.t || 0) + dt);
          }
        }
      }
      G.brawlSupplyT = (G.brawlSupplyT == null ? supInt : G.brawlSupplyT - dt);
      if (G.brawlSupplyT <= 0) {
        G.brawlSupplyT = supInt;
        const supEvo = (G.brawlElapsed >= supEvoHighAt - 1e-6) ? supEvoHigh : supEvoDef;
        brawlSupplyTopUp(G.brawlSupplies, supTotal, supEvo);
        if (!G.simMode) toast('全图物资刷新：场上共 ' + G.brawlSupplies.length + ' 个补给箱（每个舱室至少 1 个 · ' + (G.bioMode ? ('本批每箱僵尸进化 +' + supEvo) : ('本批每箱 +' + supEvo + ' 进化进度')) + '）');
      }
      for (let si = G.brawlSupplies.length - 1; si >= 0; si--) {
        const sc = G.brawlSupplies[si];
        sc.t = (sc.t || 0) + dt;
        let picker = null;
        for (const ag of G.agents) {
          if (!ag.alive || ag.downed || ag.detained || (ag._brawlSupplyCD || 0) > 0) continue;
          if (Math.hypot(ag.x - sc.x, ag.y - sc.y) <= 1.25) { picker = ag; break; }
        }
        if (picker) {
          addStat(picker, (SKSanity.SCORE && SKSanity.SCORE.crate) || 3, 'crate', 1);
          picker._brawlSupplyCD = supCD;
          picker._brawlBoostT = boostSec;
          picker._brawlUltSlashCD = 0; picker._brawlBurstCD = 0; picker._bioHeroNadeCD = 0;
          if (picker.alien) { picker._brawlThrowCD = 0; picker._brawlDashCD = 0; picker._brawlSwingCD = 0; picker._pipeCD = 0; }
          let endlessHeal = 0;
          if (G.brawlEndless) {
            const hpMax = Math.max(1, (picker._brawlHpMax | 0) || (BRW.hpBase || 100));
            const hRes = SKSanity.hpHeal(picker._brawlHp == null ? hpMax : picker._brawlHp, (BRW.hpEvoStep || 100) * 2, hpMax);
            picker._brawlHp = hRes.hp;
            endlessHeal = hRes.gained;
            if (hRes.gained > 0 && pushDmgPopup) pushDmgPopup(picker, '+' + hRes.gained, { color: SKPal.greenBright, dur: 0.85 });
          }
          const eHealTag = G.brawlEndless ? (endlessHeal > 0 ? (' · 生命 +' + endlessHeal + '（' + picker._brawlHp + '/' + picker._brawlHpMax + '）') : ' · 生命已满') : '';
          G.brawlSupplies.splice(si, 1);
          G.fx.push({ type: 'heal', x: sc.x, y: sc.y, t: 0.7, dur: 0.7 });
          /* FIX-06 补给箱拾取音：玩家本人拾取时播放补给音（无尽模式回血时叠医疗音），与热点补给/子弹包同源 */
          if (!G.simMode && picker === G.me && !G.spectMode) {
            if (SND.ammo) SND.ammo();
            if (G.brawlEndless && endlessHeal > 0 && SND.med) SND.med();
          }
          const gain = Math.max(1, (sc.evo == null ? 1 : (sc.evo | 0)));
          if (!picker.alien && G.bioMode) {
            /* 生化人类（玩家/AI 同规则）：弹药箱 = 步枪弹匣+备弹回满（20/60）、手枪回满、三栏投掷物补满各 1；
               不再提供人类进化进度，全部技能冷却照常刷新。 */
            const _econB = global.SKWeaponEcon;
            let _refill = { ammo: 0, throws: 0 };
            if (_econB && typeof _econB.refillBioHuman === 'function') _refill = _econB.refillBioHuman(G, picker);
            else {
              picker._rifleMag = 20; picker._rifleReserve = 60; picker._pistolAmmo = 4;
              picker._throwBag = { grenade: 1, molotov: 1, smoke: 1 }; picker._nadeAmmo = 3;
            }
            if (picker === G.me && !G.spectMode) {
              toast('拾取物资 · 全部技能冷却已刷新' + eHealTag + ' · 步枪与三栏投掷物已回满（' + (picker._rifleMag | 0) + '/' + (picker._rifleReserve | 0) + '）');
            }
          } else if (!picker.alien) {
            const _econP = global.SKWeaponEcon;
            const _ammoGain = (_econP && typeof _econP.pickupAmmoPack === 'function')
              ? (_econP.pickupAmmoPack(G, picker) | 0)
              : 0;
            const _ammoTag = _econP
              ? (' · 步枪备弹 +' + _ammoGain + '（' + (picker._rifleMag | 0) + '/' + (picker._rifleReserve | 0) + '）· 手枪已满')
              : (' · 子弹已回满（' + picker.bullet + '/' + _brawlHumanBulletMax(picker) + '）');
            if (!_econP) picker.bullet = _brawlHumanBulletMax(picker);
            if (!picker._brawlEvoDone) {
              const crossed = brawlHumanEvoGain(picker, gain);
              if (picker === G.me && !G.spectMode) {
                const bits = [];
                if (crossed.t1) bits.push('人类进化一档（' + humanEvoT1 + '/' + humanEvoT1 + '）！');
                if (crossed.t2) bits.push('人类进化二档（' + humanEvoT2 + '/' + humanEvoT2 + '）！血量上限提升');
                if (!bits.length) bits.push('人类进化进度 ' + picker._brawlEvo + '/' + humanEvoT2 + (gain > 1 ? ('（+' + gain + '）') : ''));
                else if (!picker._brawlEvoDone) bits.push('进度 ' + picker._brawlEvo + '/' + humanEvoT2);
                toast('拾取物资' + eHealTag + _ammoTag + ' · ' + bits.join(' · '));
              }
            } else {
              if (picker === G.me && !G.spectMode) toast('拾取物资' + eHealTag + _ammoTag + '（人类进化已达上限）');
            }
          } else {
            if (G.bioMode) {
              _bioZombieEvoGain(picker, gain);
              if (picker === G.me && !G.spectMode && G.brawlEndless) toast('拾取物资 · 全部技能冷却已刷新' + eHealTag);
            } else {
              const prevEvo = picker._brawlEvo | 0;
              picker._brawlEvo = prevEvo + gain;
              if (prevEvo < alienEvoT1 && picker._brawlEvo >= alienEvoT1) {
                const baseH = BRW.hpBase || 100, stepH = BRW.hpEvoStep || 100;
                picker._brawlHpMax = Math.max(picker._brawlHpMax || baseH, baseH + stepH);
                const _hResAli = SKSanity.hpHeal(picker._brawlHp == null ? baseH : picker._brawlHp, stepH, picker._brawlHpMax);
                picker._brawlHp = _hResAli.hp;
                if (_hResAli.gained > 0 && pushDmgPopup) pushDmgPopup(picker, '+' + _hResAli.gained, { color: SKPal.greenBright, dur: 0.8 });
              }
              if (picker === G.me && !G.spectMode) {
                const tierTag = picker._brawlEvo >= alienEvoT2 ? '（二档：血量上限+1·飞刀无冷却·蓄力不减速）' : (picker._brawlEvo >= alienEvoT1 ? '（一档：血量上限+1）' : '');
                toast('拾取物资' + eHealTag + ' · 内鬼进化进度 ' + Math.min(alienEvoT2, picker._brawlEvo) + '/' + alienEvoT2 + (gain > 1 ? ('（+' + gain + '）') : '') + tierTag);
              }
            }
          }
        }
      }
      /* 击杀掉落的子弹包：人类（玩家/AI 同规则）走近即拾取 —— 步枪备弹增加、手枪回满；
         拾取后立即消失，不占用补给箱领取冷却（与补给箱独立计件） */
      G.brawlAmmoPacks = G.brawlAmmoPacks || [];
      const packPickR = (SKSanity.BRAWL && SKSanity.BRAWL.killAmmoPackPickupR) || 1.25;
      for (let pi = G.brawlAmmoPacks.length - 1; pi >= 0; pi--) {
        const pk = G.brawlAmmoPacks[pi];
        pk.t = (pk.t || 0) + dt;
        let packer = null;
        for (const ag of G.agents) {
          if (!ag.alive || ag.downed || ag.detained || ag.alien) continue;
          if (Math.hypot(ag.x - pk.x, ag.y - pk.y) <= packPickR) { packer = ag; break; }
        }
        if (!packer) continue;
        G.brawlAmmoPacks.splice(pi, 1);
        const _econA = global.SKWeaponEcon;
        const _gain = (_econA && typeof _econA.pickupAmmoPack === 'function') ? (_econA.pickupAmmoPack(G, packer) | 0) : 0;
        G.fx.push({ type: 'pickup', x: pk.x, y: pk.y, t: 1.2, dur: 1.2, item: 'ammo' });
        /* FIX-06 掉落子弹包拾取音：仅玩家本人拾取时播放补给音（AI 拾取不发声） */
        if (!G.simMode && packer === G.me && !G.spectMode && SND.ammo) SND.ammo();
        if (packer === G.me && !G.spectMode) {
          toast('拾取子弹包 · 步枪备弹 +' + _gain + '（' + (packer._rifleMag | 0) + '/' + (packer._rifleReserve | 0) + '）· 手枪已满');
        }
      }
      const bridgeRm = (global.SKMaps && typeof global.SKMaps.roomByTag === 'function')
        ? global.SKMaps.roomByTag('bridge')
        : null;
      const bridgeId = bridgeRm ? bridgeRm.id : 'bridge';
      const otherRooms = M.rooms.filter(r => r.id !== bridgeId);
      let aliveHumans = 0, respawningHumans = 0, lostHumans = 0;
      const frenzyAt = (BRW.frenzyAtSec != null) ? BRW.frenzyAtSec : 30;
      if (!G.brawlEndless && (G.brawlT || 0) <= frenzyAt && (!G.bioMode || G.bioInfected)) {
        if (!G.brawlFrenzy) {
          G.brawlFrenzy = true;
          if (!G.simMode) banner('最后 ' + frenzyAt + ' 秒 · ' + (G.bioMode ? '僵尸' : '内鬼') + '狂暴：全员移速 +20% · 管道无冷却！', 4.0);
        }
      }
      if (G.bioMode && !G.bioInfected) {
        G.bioInfectT = Math.max(0, (G.bioInfectT || 0) - dt);
        if (G.bioInfectT <= 0) {
          G.bioInfected = true;
          const zeroSet = new Set(G.bioZeroSet || []);
          const _BIOB = SKSanity.BIO || {};
          for (const ag of G.agents) {
            if (zeroSet.has(ag.i)) {
              bioInfectVictim(null, ag, 0);
            }
          }
          /* 2026-12-28：初始 3 僵尸 = 1 个三档母体 + 2 个一档（直接按进化阈值赋予初始档位）。
             移除旧版爆发瞬间 infectStartR 邻近自动感染，保证开局严格为 12 人类 + 3 僵尸，
             母体档位精确停在 evo=8（不会因开局白捡感染跳到 9）。 */
          const zeros = [];
          for (const ag of G.agents) {
            if (zeroSet.has(ag.i)) zeros.push(ag);
          }
          if (!zeros.length) {
            for (const ag of G.agents) if (ag.alien && zeros.length < 3) zeros.push(ag);
          }
          const n3 = _BIOB.zombieEvoNeed3 || 8, n1 = _BIOB.zombieEvoNeed1 || 2;
          zeros.forEach((ag, zi) => {
            ag._brawlEvo = (zi === 0) ? n3 : n1;
            ag._bioMother = (zi === 0);
            ag._brawlHpMax = _bioZombieHpMax(ag);
            ag._brawlHp = ag._brawlHpMax;
            ag._brawlThrowCD = 0; ag._brawlDashCD = 0; ag._brawlDashT = 0;
          });
          /* 积分效率基准：爆发后仍为人类的人数（正常 12；之后每死亡/感染 1 人 +20%，10 人封顶 ×3）。
             放在初始 3 僵尸转化之后统计，保证开局不白给加成。 */
          let _humanBase = 0;
          for (const ag of G.agents) if (!ag.alien) _humanBase++;
          G.bioHumanBase = _humanBase;
          if (!G.simMode) banner('生化爆发！三档母体携两员一档僵尸来袭，活下去！', 4.5);
        }
      }
      for (const a of G.agents) {
        if (!a.alien) {
          if ((a._bioHeroNadeCD || 0) > 0) a._bioHeroNadeCD = Math.max(0, a._bioHeroNadeCD - dt);
          a._brawlUltSlashCD = 0; a._brawlBurstCD = 0; a._brawlBurst = null;
          if (a.alive && !a.downed) {
            aliveHumans++;
            const _econB = global.SKWeaponEcon;
            if (_econB && typeof _econB.isRifleMode === 'function' && _econB.isRifleMode(G)) {
              if (a._rifleMag == null && typeof _econB.initAgent === 'function') {
                _econB.initAgent(G, a, { resetCredits: true });
              }
              a._brawlBulletT = 0;
              if (typeof _econB.tickReload === 'function') _econB.tickReload(G, a, dt);
            }
            if (!G.bioMode && (a.medkit | 0) < medMax) {
              a._brawlMedT = (a._brawlMedT == null ? medRegen : a._brawlMedT - dt);
              if (a._brawlMedT <= 0) {
                a._brawlMedT = medRegen;
                a.medkit = Math.min(medMax, (a.medkit | 0) + 1);
                if (a === G.me && !G.spectMode) toast('医疗包恢复 +1（' + a.medkit + '/' + medMax + '）');
              }
            } else {
              a._brawlMedT = medRegen;
            }
          } else if ((a._brawlRevivesLeft | 0) > 0) {
            respawningHumans++;
            a._brawlRespawnT = (a._brawlRespawnT == null ? (BRW.humanRespawnSec || 4) : a._brawlRespawnT - dt);
            if (a._brawlRespawnT <= 0) {
              a._brawlRevivesLeft = Math.max(0, (a._brawlRevivesLeft | 0) - 1);
              const rm = otherRooms[Math.floor(Math.random() * otherRooms.length)];
              const sp = randIn(rm);
              a.alive = true; a.downed = false; a.downAt = 0; a.exiled = false; a.bodyGone = false;
              a.draggedBy = null; a.drag = null; a.stunT = 0; a.path = null; a.moving = false;
              a.x = sp[0]; a.y = sp[1];
              if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
                /* V4.7：乱斗玩家复活重跑 initAgent 应用最新背包并保留积分；生化人类沿用原 initAgent 规则 */
                global.SKWeaponEcon.initAgent(G, a, { resetCredits: false });
              } else {
                a.bullet = Math.min(_brawlHumanBulletMax(a), BRW.bulletStart || 2);
              }
              a._brawlBulletT = 0;
              a._brawlMedT = medRegen;
              a._brawlHp = a._brawlHpMax || (BRW.hpBase || 100);
              a._brawlInvulnT = (BRW.respawnInvulnSec != null) ? BRW.respawnInvulnSec : 1.0;
              a._respawnNoFire = true; /* V4.7：刚复活未开火前属于保护期，可按 B 立即换包 */
              a._brawlRespawnT = null;
              G.fx.push({ type: 'pipefx', x: sp[0], y: sp[1], t: 0.8, dur: 0.8 });
              if (a === G.me && !G.spectMode) toast('触发复活！已随机传送至 ' + roomNameById(rm.id) + ' · 获得 ' + a._brawlInvulnT + 's 无敌（剩余复活 0 次）');
            }
          } else {
            lostHumans++;
          }
        } else {
          if (a.alive && !a.downed) {
            a.knife = 1; a.knifeCD = 0;
            if ((a._brawlSwingCD || 0) > 0) a._brawlSwingCD = Math.max(0, a._brawlSwingCD - dt);
            if ((a._brawlThrowCD || 0) > 0) a._brawlThrowCD = Math.max(0, a._brawlThrowCD - dt);
            if (G.brawlFrenzy) a._pipeCD = 0;
          } else {
            a._knifeCharge = null;
            if (!a._brawlRespawnPt) {
              const rrm = otherRooms[Math.floor(Math.random() * otherRooms.length)];
              const rsp = randIn(rrm);
              a._brawlRespawnPt = { x: rsp[0], y: rsp[1], room: rrm.id };
            }
            a._brawlRespawnT = (a._brawlRespawnT == null ? respSec : a._brawlRespawnT - dt);
            if (a._brawlRespawnT <= 0) {
              const sp = a._brawlRespawnPt || { x: a.x, y: a.y };
              a._brawlRespawnPt = null;
              a.alive = true; a.downed = false; a.downAt = 0; a.exiled = false; a.bodyGone = false;
              a.draggedBy = null; a.drag = null; a.stunT = 0; a.knife = 1; a.knifeCD = 0;
              a._brawlRespawnT = null; a.path = null; a.moving = false;
              a.x = sp.x; a.y = sp.y;
              /* 2026-12-31 全模式统一：内鬼/僵尸重生后同样获得 1 秒复活保护 */
              a._extInvulnT = (BRW.respawnInvulnSec != null) ? BRW.respawnInvulnSec : 1.0;
              if (G.bioMode) { a._brawlHpMax = _bioZombieHpMax(a); a._brawlHp = a._brawlHpMax; }
              else if (_brawlAlienTier1(a)) {
                const baseH = BRW.hpBase || 100, stepH = BRW.hpEvoStep || 100;
                a._brawlHpMax = Math.max(a._brawlHpMax || baseH, baseH + stepH);
                a._brawlHp = a._brawlHpMax;
                if (a === G.me && !G.spectMode) toast('进化一档（' + Math.min(alienEvoT2, a._brawlEvo | 0) + '/' + alienEvoT2 + '）复活 · 血量上限提升至 ' + a._brawlHpMax + '！');
              } else {
                a._brawlHp = a._brawlHpMax || (BRW.hpBase || 100);
              }
              G.fx.push({ type: 'pipefx', x: sp.x, y: sp.y, t: 0.7, dur: 0.7 });
            }
          }
        }
      }
      G.brawlLostHumans = lostHumans;
      if (G.thrownKnives && G.thrownKnives.length) {
        for (let i = G.thrownKnives.length - 1; i >= 0; i--) {
          const tk = G.thrownKnives[i];
          tk.t -= dt;
          /* 飞刀自转（2027-01-02 用户裁定 · 参照飞刀演示视频）：飞行中刀身持续旋转，仅表现层，不改弹道与命中 */
          tk.spin = ((tk.spin || 0) + dt * ((SKSanity.BRAWL && SKSanity.BRAWL.knifeSpinRadPerSec) || 22)) % (Math.PI * 2);
          /* 三档僵尸：飞刀小幅追踪（仅追有视线、未被烟雾遮挡的近处人类，限速转向） */
          if (G.bioMode) {
            const B = SKSanity.BIO || {};
            const ow = G.agents[tk.owner];
            if (ow && ow.alien && (ow._brawlEvo | 0) >= (B.zombieEvoNeed3 || 8)) {
              const range = B.zombieEvo3HomingRange != null ? B.zombieEvo3HomingRange : 8;
              const turn = (B.zombieEvo3HomingTurn != null ? B.zombieEvo3HomingTurn : 2.0) * dt;
              let bestH = null, bestD = range;
              for (const h of G.agents) {
                if (h.alien || !h.alive || h.downed) continue;
                const dd = Math.hypot(h.x - tk.x, h.y - tk.y);
                if (dd > bestD) continue;
                if (coverBlocksRay && coverBlocksRay(tk.x, tk.y, h.x, h.y)) continue;
                if (bioSmokeBlocks(tk.x, tk.y, h.x, h.y)) continue;
                if (!losNow(tk.x, tk.y, h.x, h.y)) continue;
                bestD = dd; bestH = h;
              }
              if (bestH) {
                const want = Math.atan2(bestH.y - tk.y, bestH.x - tk.x);
                let dA = want - tk.ang;
                while (dA > Math.PI) dA -= Math.PI * 2;
                while (dA < -Math.PI) dA += Math.PI * 2;
                const step = Math.max(-turn, Math.min(turn, dA));
                if (Math.abs(step) > 1e-5) {
                  tk.ang += step;
                  const spd = Math.hypot(tk.vx, tk.vy) || ((SKSanity.BRAWL && SKSanity.BRAWL.knifeThrowSpeed) || 16);
                  tk.vx = Math.cos(tk.ang) * spd;
                  tk.vy = Math.sin(tk.ang) * spd;
                }
              }
            }
          }
          const nx = tk.x + tk.vx * dt, ny = tk.y + tk.vy * dt;
          const hitWall = !free(nx, ny) || doorBlockedSegment(tk.x, tk.y, nx, ny) || (coverBlocksRay && coverBlocksRay(tk.x, tk.y, nx, ny));
          if (tk.t <= 0 || hitWall) {
            if (hitWall && emitWallImpact) emitWallImpact(tk.x, tk.y, nx, ny, tk.ang);
            G.thrownKnives.splice(i, 1);
            continue;
          }
          tk.x = nx; tk.y = ny;
          let hit = false;
          for (const h of G.agents) {
            if (h.alien || !h.alive || h.downed) continue;
            if (Math.hypot(h.x - tk.x, h.y - tk.y) <= 0.65) {
              const owner = G.agents[tk.owner];
              applyBrawlKnifeHit(owner, h, tk.ang);
              hit = true; break;
            }
          }
          if (hit) G.thrownKnives.splice(i, 1);
        }
      }
      if (G.brawlBullets && G.brawlBullets.length) {
        G.bullets = (G.bullets || []).concat(G.brawlBullets);
        G.brawlBullets = [];
      }
      if (G.bioMode) tickBioThrowables(dt);
      if (G.bioMode && G.bioInfected) {
        const ultN = (SKSanity.BIO && SKSanity.BIO.ultHumanCount) || 2;
        if (aliveHumans > 0 && aliveHumans <= ultN) {
          let anyNew = false;
          const B = SKSanity.BIO || {};
          const heroMag = B.ultRifleMagMax || 30;
          const heroRel = B.ultRifleReloadSec || 1.5;
          for (const h of G.agents) {
            if (h.alien || !h.alive || h.downed || h._brawlUlt) continue;
            h._brawlUlt = true;
            h._bioWasHero = true;
            addStat(h, (SKSanity.SCORE && SKSanity.SCORE.ult) || 5, 'ult', 1);
            h._brawlHpMax = B.ultHpMax || 1000;
            h._brawlHp = h._brawlHpMax;
            h._brawlUltSlashCD = 0; h._brawlBurstCD = 0; h._brawlBurst = null;
            h._bioHeroNadeCD = 0;
            h._weaponSlot = 1; h._activeSlot = 1;
            h._rifleMag = heroMag; h._rifleReserve = 9999;
            h._rifleReloadT = 0; h._rifleReloadDur = heroRel;
            h._pistolAmmo = 0; h.bullet = heroMag;
            G.fx.push({ type: 'shield', x: h.x, y: h.y, t: 1.2, dur: 1.2 });
            anyNew = true;
          }
          if (anyNew && !G.bioUltShown) {
            G.bioUltShown = true;
            if (!G.simMode) banner('人类英雄降临！超级步枪（' + heroMag + '发/' + (B.ultRifleDmg || 40) + '伤/' + heroRel + 's换弹/无限备弹/爆头×2/命中击退+减速）· 生命 ' + (B.ultHpMax || 1000) + ' · [G/2] 手雷（' + (B.ultGrenadeCD || 3) + 's冷却/' + (B.ultGrenadeMinDmg || 100) + '~' + (B.ultGrenadeMaxDmg || 205) + '伤/径向击退）！', 5.0);
          }
        }
      }
      if (G.brawlMode && !G.over) {
        const sTick = (SKSanity.SCORE && SKSanity.SCORE.surviveTickSec) || 15;
        const sPts = (SKSanity.SCORE && SKSanity.SCORE.survivePts) || 1;
        G._scoreSurviveT = (G._scoreSurviveT || 0) + dt;
        if (G._scoreSurviveT >= sTick) {
          G._scoreSurviveT -= sTick;
          for (const h of G.agents) {
            if (!h.alien && h.alive && !h.downed) addStat(h, sPts, 'survive', sTick);
          }
        }
      }
      if ((!G.bioMode || G.bioInfected) && aliveHumans + respawningHumans <= 0) {
        if (G.brawlEndless) endGame(false, (G.bioMode ? '生化无尽结束' : '无尽守卫结束') + ' · 人类坚持了 ' + Math.floor(G.brawlT || 0) + ' 秒（击倒 ' + (G.brawlKills | 0) + ' 次）');
        else endGame(false, G.bioMode ? '全员感染（生化模式 · 僵尸胜利）' : '人类全灭（人类守卫核心 · 内鬼胜利）');
      } else if (!G.brawlEndless && G.brawlT <= 0) {
        endGame(true, '人类成功存活 ' + (G.brawlDur || 90) + ' 秒（' + (G.bioMode ? '生化模式' : '人类守卫核心') + ' · 人类胜利）');
      }
    }

    function nearestBrawlSupply(a, requireVis) {
      const G = getG();
      const list = (G && G.brawlSupplies) || [];
      let best = null, bd = 1e9;
      for (const sc of list) {
        if (requireVis && !aiCanSee(a, sc.x, sc.y)) continue;
        const d = Math.hypot(sc.x - a.x, sc.y - a.y);
        if (d < bd) { bd = d; best = sc; }
      }
      return best ? { sc: best, d: bd } : null;
    }

    function brawlWalkToSupply(a, dt, sup, timerKey, mul) {
      if (!a || !sup || sup.d <= 1.2) return false;
      const k = (mul && mul > 0) ? mul : 1;
      a[timerKey] = (a[timerKey] || 0) - dt;
      const backoffKey = timerKey + 'Backoff';
      if ((a[backoffKey] || 0) > 0) a[backoffKey] = Math.max(0, a[backoffKey] - dt);
      let didWalkTo = false;
      if ((a[backoffKey] || 0) <= 0 && (a[timerKey] <= 0 || !a.path || !a.path.length)) {
        a[timerKey] = 0.85 * k;
        walkTo(a, sup.sc.x, sup.sc.y);
        didWalkTo = true;
      }
      const hadPath = !!(a.path && a.path.length);
      const ox = a.x, oy = a.y;
      stepMove(a, dt, moveSpeed(a));
      if ((didWalkTo || hadPath) && (a._doorWaitT || 0) <= 0 && Math.hypot(a.x - ox, a.y - oy) < 1e-4) {
        a.path = null;
        a[timerKey] = Math.max(a[timerKey] || 0, 0.45);
        a[backoffKey] = 0.45;
      }
      return true;
    }

    function brawlRoam(a, dt, timerKey) {
      a[timerKey] = (a[timerKey] || 0) - dt;
      const backoffKey = timerKey + 'Backoff';
      if ((a[backoffKey] || 0) > 0) a[backoffKey] = Math.max(0, a[backoffKey] - dt);
      let didWalkTo = false;
      /* 游走目标防抖（2026-12-31）：只在无路径且等待期已过时换新目标，走到一半不再被 2.2s 计时提前改点 */
      if ((a[backoffKey] || 0) <= 0 && (a[timerKey] || 0) <= 0 && (!a.path || !a.path.length)) {
        const rm = M.rooms[Math.floor(Math.random() * M.rooms.length)];
        const sp = randIn(rm);
        walkTo(a, sp[0], sp[1]);
        a[timerKey] = 1.6 + Math.random() * 1.2;
        didWalkTo = true;
      }
      const hadPath = !!(a.path && a.path.length);
      const ox = a.x, oy = a.y;
      stepMove(a, dt, moveSpeed(a));
      if ((didWalkTo || hadPath) && (a._doorWaitT || 0) <= 0 && Math.hypot(a.x - ox, a.y - oy) < 1e-4) {
        a.path = null;
        a[timerKey] = Math.max(a[timerKey] || 0, 0.45);
        a[backoffKey] = 0.45;
      }
    }

    function bioAiTryThrow(a, tgt, bd) {
      const G = getG();
      if (!G || !G.bioMode || !a || !tgt) return false;
      if ((a._bioThrowT || 0) > 0) return false;
      const bag = a._throwBag;
      if (!bag) return false;
      const hasG = (bag.grenade | 0) > 0, hasM = (bag.molotov | 0) > 0, hasS = (bag.smoke | 0) > 0;
      if (!hasG && !hasM && !hasS) return false;
      const hpMax = a._brawlHpMax || 100, hpNow = a._brawlHp == null ? hpMax : a._brawlHp;
      let tType = null, tx = tgt.x, ty = tgt.y;
      if (hasS && bd <= 6.5 && hpNow < hpMax * 0.65 && Math.random() < 0.45) {
        tType = 'smoke';
        tx = a.x + (tgt.x - a.x) * 0.35;
        ty = a.y + (tgt.y - a.y) * 0.35;
      } else if (hasG && bd >= 2.4 && bd <= 8.4 && (bd <= 5.2 || !hasM)) tType = 'grenade';
      else if (hasM && bd >= 3.0 && bd <= 8.4) tType = 'molotov';
      else if (hasG && bd >= 2.4 && bd <= 8.4) tType = 'grenade';
      if (!tType && hasS && bd <= 6.5 && hpNow < hpMax) {
        tType = 'smoke';
        tx = a.x + (tgt.x - a.x) * 0.35;
        ty = a.y + (tgt.y - a.y) * 0.35;
      }
      if (!tType) return false;
      const ok = bioLaunchThrow(a, tType, tx, ty);
      if (ok) a._bioThrowT = 1.4 + Math.random() * 1.0;
      return ok;
    }

    function brawlAiTick(a, dt) {
      const G = getG();
      if (!a || !a.alive || a.downed || a.detained || (a.stunT || 0) > 0) return;
      if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dt);
      if ((a._brawlPathTBackoff || 0) > 0) a._brawlPathTBackoff = Math.max(0, a._brawlPathTBackoff - dt);
      if ((a._brawlKiteTBackoff || 0) > 0) a._brawlKiteTBackoff = Math.max(0, a._brawlKiteTBackoff - dt);
      if (G.bioMode && !G.bioInfected) {
        const supVis = nearestBrawlSupply(a, !!G.brawlFog);
        if ((a._brawlSupplyCD || 0) <= 0 && supVis && brawlWalkToSupply(a, dt, supVis, '_brawlKiteT', 1.0)) return;
        brawlRoam(a, dt, '_brawlKiteT');
        return;
      }
      if (a.alien) {
        const alienTurnDelayMul = Math.max(0.5, (SKSanity.BRAWL && SKSanity.BRAWL.aiAlienTurnDelayMul != null) ? SKSanity.BRAWL.aiAlienTurnDelayMul : 1.125);
        a.knife = 1; a.knifeCD = 0;
        if ((a._pipeCD || 0) > 0) a._pipeCD = Math.max(0, a._pipeCD - dt);
        let tgt = null, bd = 1e9;
        for (const h of G.agents) {
          if (h.alien || !h.alive || h.downed) continue;
          if (G.brawlFog && !h._brawlUlt && !aiCanSee(a, h.x, h.y)) continue;
          if (G.bioMode && bioSmokeBlocks(a.x, a.y, h.x, h.y)) continue;
          const d = Math.hypot(h.x - a.x, h.y - a.y);
          if (d < bd) { bd = d; tgt = h; }
        }
        if (G.brawlFog) {
          if (tgt) a._brawlLastSeen = { x: tgt.x, y: tgt.y, t: G.t || 0 };
          else if (a._brawlLastSeen && ((G.t || 0) - a._brawlLastSeen.t) > 10) a._brawlLastSeen = null;
        }
        if (!tgt) {
          a._aiLosOk = false;
          if (G.brawlFog && a._brawlLastSeen) {
            const lsd = Math.hypot(a._brawlLastSeen.x - a.x, a._brawlLastSeen.y - a.y);
            if (lsd > 1.2) {
              a._brawlPathT = (a._brawlPathT || 0) - dt;
              if ((a._brawlPathTBackoff || 0) <= 0 && (a._brawlPathT <= 0 || !a.path || !a.path.length)) {
                a._brawlPathT = 0.65 * alienTurnDelayMul;
                walkTo(a, a._brawlLastSeen.x, a._brawlLastSeen.y);
              }
              stepMove(a, dt, moveSpeed(a));
              return;
            }
            a._brawlLastSeen = null;
          }
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if ((a._brawlSupplyCD || 0) <= 0 && supVis && brawlWalkToSupply(a, dt, supVis, '_brawlPathT', alienTurnDelayMul)) return;
          brawlRoam(a, dt, '_brawlPathT');
          return;
        }
        /* 僵尸 AI 难度补齐（守 R20）：飞刀瞄准与近战扑抓接入 getDiffProfile（背身转身延迟 / 首次反应延迟 / 瞄准滞后与额外散布） */
        const BBZ = global.SKBotBase;
        const diffZ = (BBZ && typeof BBZ.getDiffProfile === 'function') ? BBZ.getDiffProfile(G, a) : null;
        if (a._brawlFaceAng == null) a._brawlFaceAng = (a._aimAng != null) ? a._aimAng : dirAng(a.dir || 'right');
        const hasLosZ = losNow(a.x, a.y, tgt.x, tgt.y);
        const zCtx = {
          G: G, dt: dt,
          losNow: function () { return hasLosZ && (!G.brawlFog || aiCanSee(a, tgt.x, tgt.y)); }
        };
        let inBackTurnZ = false;
        if (BBZ && typeof BBZ.tickBackTurn === 'function' && bd <= 10.5) {
          inBackTurnZ = BBZ.tickBackTurn(zCtx, a, tgt, diffZ, dt);
        }
        let inReactZ = false;
        if (!inBackTurnZ) {
          const zWantAng = hasLosZ
            ? Math.atan2(tgt.y - a.y, tgt.x - a.x)
            : ((a.path && a.path.length) ? Math.atan2(a.path[0][1] - a.y, a.path[0][0] - a.x) : a._brawlFaceAng);
          a._brawlFaceAng = zWantAng;
          a._aimAng = zWantAng;
          if (Math.abs(Math.cos(zWantAng)) >= Math.abs(Math.sin(zWantAng))) a.dir = Math.cos(zWantAng) >= 0 ? 'right' : 'left';
          else a.dir = Math.sin(zWantAng) >= 0 ? 'down' : 'up';
          if (BBZ && typeof BBZ.tickAiReaction === 'function' && bd <= 10.5 && hasLosZ) {
            inReactZ = BBZ.tickAiReaction(zCtx, a, tgt, diffZ, dt);
          }
        }
        if (bd > ((SKSanity.BRAWL && SKSanity.BRAWL.aiSupplyAlienChaseR) || 10) && (a._brawlSupplyCD || 0) <= 0 && !(a._knifeCharge && !a._knifeCharge.fired)) {
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if (supVis && brawlWalkToSupply(a, dt, supVis, '_brawlPathT', alienTurnDelayMul)) return;
        }
        if (bd > 2 && bd <= ((SKSanity.BRAWL && SKSanity.BRAWL.aiDashUseRange) || 14) && (a._brawlDashCD || 0) <= 0) brawlAlienDash(a);
        if (bd <= (SKSanity.REACH.knife || 1.5) && hasLosZ) {
          if (!inBackTurnZ && !inReactZ && (a._brawlSwingCD || 0) <= 0) {
            a._knifeCharge = null;
            knife(a, tgt);
            a.knife = 1; a.knifeCD = 0;
          }
          return;
        }
        if (a._knifeCharge && !a._knifeCharge.fired) {
          if (inBackTurnZ || bd > 10.5 || !hasLosZ) {
            a._knifeCharge = null;
          } else {
            const holdNeed = (SKSanity.BRAWL && SKSanity.BRAWL.knifeThrowHoldSec) || 1.5;
            a._knifeCharge.t += dt;
            let tAng = Math.atan2(tgt.y - a.y, tgt.x - a.x);
            if (BBZ && typeof BBZ.aimTargetAngle === 'function') {
              tAng = BBZ.aimTargetAngle(G, a, tgt, tAng).ang;
            }
            a._knifeCharge.ang = tAng;
            if (!inReactZ && a._knifeCharge.t >= holdNeed) {
              const zSpread = (diffZ && diffZ.extraSpreadRad > 0) ? diffZ.extraSpreadRad : 0;
              const fireAng = zSpread > 0 ? (tAng + (Math.random() * 2 - 1) * zSpread) : tAng;
              a._knifeCharge.fired = true;
              throwKnife(a, fireAng);
              a._knifeCharge = null;
              return;
            }
          }
        } else if (!inBackTurnZ && !inReactZ && (a._brawlThrowCD || 0) <= 0 && bd >= 3.2 && bd <= 8.5 && hasLosZ) {
          a._knifeCharge = { t: 0, fired: false, ang: Math.atan2(tgt.y - a.y, tgt.x - a.x) };
        }
        if ((a._pipeCD || 0) <= 0 && bd > 7.5) {
          const np = nearPipe(a);
          if (np) {
            let bestOut = null, bestOutD = bd - 4.5;
            for (const o of pipeOpts(np)) {
              const dd = Math.hypot(o.q.x - tgt.x, o.q.y - tgt.y);
              if (dd < bestOutD) { bestOutD = dd; bestOut = o.q; }
            }
            if (bestOut) {
              a.x = bestOut.x; a.y = bestOut.y; a.path = null; a.moving = false;
              a._pipeCD = (G.brawlFrenzy) ? 0 : ((SKSanity.PIPE && SKSanity.PIPE.cooldown) || 10);
              a.pipeRushT = (SKSanity.PIPE && SKSanity.PIPE.burstDur) || 0.5;
              G.fx.push({ type: 'pipefx', x: bestOut.x, y: bestOut.y, t: 0.8, dur: 0.8 });
              hear(bestOut.x, bestOut.y, 'pipe', 1.1);
              a._brawlPathT = 0;
              return;
            }
          } else {
            let bestIn = null, bestSave = 5.5;
            for (const p of M.pipes) {
              const dIn = Math.hypot(p.x - a.x, p.y - a.y);
              if (dIn > 4.5) continue;
              for (const o of pipeOpts(p)) {
                const save = bd - (dIn + Math.hypot(o.q.x - tgt.x, o.q.y - tgt.y));
                if (save > bestSave) { bestSave = save; bestIn = p; }
              }
            }
            if (bestIn) {
              a._brawlPathT = (a._brawlPathT || 0) - dt;
              if (a._brawlPathT <= 0 || !a.path || !a.path.length) {
                a._brawlPathT = 0.45 * alienTurnDelayMul;
                walkTo(a, bestIn.x, bestIn.y);
              }
              stepMove(a, dt, moveSpeed(a));
              return;
            }
          }
        }
        let didWalkTo = false;
        if (bd < 3.2 && pathClear(a.x, a.y, tgt.x, tgt.y) && !doorBlockedSegment(a.x, a.y, tgt.x, tgt.y)) {
          a.path = [[tgt.x, tgt.y]];
        } else {
          a._brawlPathT = (a._brawlPathT || 0) - dt;
          if ((a._brawlPathTBackoff || 0) <= 0 && (a._brawlPathT <= 0 || !a.path || !a.path.length)) {
            a._brawlPathT = 0.65 * alienTurnDelayMul;
            walkTo(a, tgt.x, tgt.y);
            didWalkTo = true;
          }
        }
        const hadPath = !!(a.path && a.path.length);
        const BB = global.SKBotBase;
        const covCtx = { G: G, M: M, free: free, losNow: losNow, stepMove: stepMove, moveSpeed: moveSpeed };
        if (hadPath && BB && BB.avoidCorridorCover) {
          BB.avoidCorridorCover(covCtx, a, dt, a.path[0][0], a.path[0][1]);
        }
        const ox = a.x, oy = a.y;
        stepMove(a, dt, moveSpeed(a));
        if ((didWalkTo || hadPath) && (a._doorWaitT || 0) <= 0 && Math.hypot(a.x - ox, a.y - oy) < 1e-4) {
          a.path = null;
          a._brawlPathT = Math.max(a._brawlPathT || 0, 0.45);
          a._brawlPathTBackoff = 0.45;
        }
      } else {
        if ((a.doing || 0) > 0) {
          tickDoing(a, dt);
          return;
        }
        const aimDelay = Math.max(0, (SKSanity.BRAWL && SKSanity.BRAWL.aiHumanAimDelaySec != null) ? SKSanity.BRAWL.aiHumanAimDelaySec : 0.25);
        const threats = [];
        let nearest = null, bd = 1e9;
        for (const al of G.agents) {
          if (!al.alien || !al.alive || al.downed) continue;
          if (G.brawlFog && !aiCanSee(a, al.x, al.y)) continue;
          const d = Math.hypot(al.x - a.x, al.y - a.y);
          threats.push({ a: al, d });
          if (d < bd) { bd = d; nearest = al; }
        }
        if (!nearest) {
          a._brawlAimT = 0; a._brawlAimTgt = null; a._aiLosOk = false;
          const BB0 = global.SKBotBase;
          const covCtx0 = { G: G, M: M, free: free, losNow: losNow, stepMove: stepMove, moveSpeed: moveSpeed };
          if (BB0 && typeof BB0.manageWeaponState === 'function') {
            BB0.manageWeaponState(covCtx0, a, null, 1e9);
          }
          if (G.bioMode && a._brawlUlt && G.brawlFog) {
            let mateH = null, md = 1e9;
            for (const h of G.agents) {
              if (h === a || h.alien || !h.alive || h.downed || !h._brawlUlt) continue;
              const d = Math.hypot(h.x - a.x, h.y - a.y);
              if (d < md) { md = d; mateH = h; }
            }
            if (mateH && md > 3.5) {
              a._brawlKiteT = (a._brawlKiteT || 0) - dt;
              if (a._brawlKiteT <= 0 || !a.path || !a.path.length) {
                a._brawlKiteT = 0.7;
                walkTo(a, mateH.x, mateH.y);
              }
              stepMove(a, dt, moveSpeed(a));
              return;
            }
          }
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if ((a._brawlSupplyCD || 0) <= 0 && supVis && brawlWalkToSupply(a, dt, supVis, '_brawlKiteT', 1.0)) return;
          brawlRoam(a, dt, '_brawlKiteT');
          return;
        }
        const range = (SKSanity.SHOT && SKSanity.SHOT.range) || 8;
        const turnRate = (G.bioMode
          ? ((SKSanity.BIO && SKSanity.BIO.aiHumanTurnRateDeg) || 180)
          : ((SKSanity.BRAWL && SKSanity.BRAWL.aiHumanTurnRateDeg) || 360)) * Math.PI / 180;
        const hasLosToNearest = bd <= range && losNow(a.x, a.y, nearest.x, nearest.y);
        if (a._brawlFaceAng == null) a._brawlFaceAng = dirAng(a.dir || 'right');
        /* 背身转身延迟与首次反应延迟（复用 SKBotBase.tickBackTurn / tickAiReaction，无 tickAiReaction 时回退固定 aimDelay） */
        const BB = global.SKBotBase;
        const covCtx = { G: G, M: M, free: free, losNow: losNow, stepMove: stepMove, moveSpeed: moveSpeed };
        /* 生化/守卫人类武器状态机：有视线接敌瞬切主武器/换弹近身切手枪补刀，隔墙拉扯/跑图时触发手枪 +0.8 m/s 提速 */
        if (BB && typeof BB.manageWeaponState === 'function') {
          BB.manageWeaponState(covCtx, a, hasLosToNearest ? nearest : null, bd);
        }
        const covBlocked = !!(BB && BB.coverBlocksSeg && BB.coverBlocksSeg(a.x, a.y, nearest.x, nearest.y, null, M));
        const hasTickReact = !!(BB && typeof BB.tickAiReaction === 'function');
        const diffBt = (BB && typeof BB.getDiffProfile === 'function') ? BB.getDiffProfile(G, a) : null;
        const btCtx = {
          G: G, dt: dt,
          losNow: function () { return hasLosToNearest && (!G.brawlFog || aiCanSee(a, nearest.x, nearest.y)); }
        };
        let inBackTurn = false, justBackTurned = false;
        if (BB && typeof BB.tickBackTurn === 'function') {
          inBackTurn = BB.tickBackTurn(btCtx, a, nearest, diffBt, dt);
          justBackTurned = !!a._aiBackJustTurned;
        }
        if (!inBackTurn) {
          const wantAng = hasLosToNearest
            ? Math.atan2(nearest.y - a.y, nearest.x - a.x)
            : ((a.path && a.path.length) ? Math.atan2(a.path[0][1] - a.y, a.path[0][0] - a.x) : a._brawlFaceAng);
          let dAng = wantAng - a._brawlFaceAng;
          while (dAng > Math.PI) dAng -= Math.PI * 2;
          while (dAng < -Math.PI) dAng += Math.PI * 2;
          const maxStep = turnRate * dt;
          if (Math.abs(dAng) <= maxStep) a._brawlFaceAng = wantAng;
          else a._brawlFaceAng += Math.sign(dAng) * maxStep;
          if (Math.abs(Math.cos(a._brawlFaceAng)) >= Math.abs(Math.sin(a._brawlFaceAng))) a.dir = Math.cos(a._brawlFaceAng) >= 0 ? 'right' : 'left';
          else a.dir = Math.sin(a._brawlFaceAng) >= 0 ? 'down' : 'up';
          let aimErr = Math.atan2(nearest.y - a.y, nearest.x - a.x) - a._brawlFaceAng;
          while (aimErr > Math.PI) aimErr -= Math.PI * 2;
          while (aimErr < -Math.PI) aimErr += Math.PI * 2;
          const aligned = hasLosToNearest && !covBlocked && a._covPhase !== 'duck' && Math.abs(aimErr) <= 0.14;
          const inReact = hasTickReact ? BB.tickAiReaction(btCtx, a, nearest, diffBt, dt) : false;
          if (G.bioMode && a._brawlUlt) {
            if (!inReact && (a._bioHeroNadeCD || 0) <= 0 && bd >= 1.8 && bd <= 8.5 && hasLosToNearest) {
              throwBioHeroGrenade(a, nearest.x, nearest.y);
            }
          }
          if (G.bioMode && !a._brawlUlt && hasLosToNearest && !inReact) bioAiTryThrow(a, nearest, bd);
          /* 生化归一化：人类 AI 接入 SKBotBase.tickAiReaction（按敌我难度区分首次反应），
             射速严格走武器原生间隔（8 发/秒，R20 平等）；无 tickAiReaction 时保留固定 aimDelay 安全回退。 */
          if (hasTickReact) {
            if ((a.bullet | 0) > 0 && aligned && !inReact) {
              if (G.bioMode || (global.SKWeaponEcon && SKWeaponEcon.isRifleMode && SKWeaponEcon.isRifleMode(G))) {
                fireShot(a, nearest);
              } else {
                if (a._brawlAimTgt !== nearest.i) { a._brawlAimTgt = nearest.i; a._brawlAimT = 0; }
                a._brawlAimT = justBackTurned ? Math.max(aimDelay, (a._brawlAimT || 0) + dt) : ((a._brawlAimT || 0) + dt);
                if (a._brawlAimT >= aimDelay) {
                  a._brawlAimT = 0;
                  fireShot(a, nearest);
                }
              }
            }
          } else if ((a.bullet | 0) > 0 && aligned) {
            if (a._brawlAimTgt !== nearest.i) { a._brawlAimTgt = nearest.i; a._brawlAimT = 0; }
            a._brawlAimT = justBackTurned ? Math.max(aimDelay, (a._brawlAimT || 0) + dt) : ((a._brawlAimT || 0) + dt);
            if (a._brawlAimT >= aimDelay) {
              a._brawlAimT = G.bioMode ? aimDelay : 0;
              fireShot(a, nearest);
            }
          } else if (G.bioMode && hasLosToNearest && a._brawlAimTgt === nearest.i) {
            a._brawlAimT = Math.min(aimDelay, (a._brawlAimT || 0) + dt);
          } else {
            a._brawlAimT = 0; a._brawlAimTgt = null;
          }
        } else {
          a._brawlAimT = 0;
        }
        if (!G.bioMode && (a.medkit | 0) > 0 && bd > 3.5) {
          let mate = null, md = 10.5;
          for (const h of G.agents) {
            if (h === a || h.alien || !h.alive || !h.downed || h.draggedBy != null) continue;
            if (G.brawlFog && !aiCanSee(a, h.x, h.y)) continue;
            const d = Math.hypot(h.x - a.x, h.y - a.y);
            if (d < md) { md = d; mate = h; }
          }
          if (mate) {
            if (md <= 1.8) {
              const rDur = (SKSanity.BRAWL && SKSanity.BRAWL.reviveSec) || 1.6;
              a.path = null; a.moving = false;
              a.doing = rDur; a._dur = rDur; a._doing = 'revive'; a._rv = mate;
              return;
            }
            a._brawlKiteT = (a._brawlKiteT || 0) - dt;
            if (a._brawlKiteT <= 0 || !a.path || !a.path.length) {
              a._brawlKiteT = 0.55;
              walkTo(a, mate.x, mate.y);
            }
            if (BB && BB.avoidCorridorCover) BB.avoidCorridorCover(covCtx, a, dt, mate.x, mate.y);
            stepMove(a, dt, moveSpeed(a));
            return;
          }
        }
        const curRoom = roomIdAt(a.x, a.y);
        const dangerClose = bd < 5.5;
        /* 人类枪手交火掩体战术：中距持弹且未贴脸时接入 SKBotBase.tickCoverCombat（半身架枪 / 高墙探头） */
        const hasGunAmmo = ((a._rifleMag | 0) > 0 || (a._pistolAmmo | 0) > 0 || (a.bullet | 0) > 0);
        if (BB && BB.tickCoverCombat && hasGunAmmo && !dangerClose && bd <= range + 2.0) {
          const covRes = BB.tickCoverCombat(covCtx, a, dt, nearest, {
            maxDist: 5.5,
            allowRetreat: true,
            preferHalfCover: true
          });
          if (covRes && covRes.handled) return;
        }
        /* 贴脸或无掩体可接时：持枪人类边稳定横移/后撤边射击（替代原地站桩与每 0.65s 随机换房间的徘徊） */
        if (hasGunAmmo && bd <= range + 2.0 && BB && BB.combatFootwork) {
          BB.combatFootwork(covCtx, a, nearest, bd, dt, { prefMin: 4.2, prefMax: 7.6, speedMul: 0.95 });
          return;
        }
        const safeR = (SKSanity.BRAWL && SKSanity.BRAWL.aiSupplyHumanSafeR) || 8.5;
        if (!dangerClose && bd >= safeR && (a._brawlSupplyCD || 0) <= 0) {
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if (supVis && brawlWalkToSupply(a, dt, supVis, '_brawlKiteT')) return;
        }
        a._brawlKiteT = (a._brawlKiteT || 0) - dt;
        let didWalkTo = false;
        /* 拉扯点防抖（2026-12-31）：持久保存 _brawlKitePt，只在计时到/抵达/无点时重选，避免 0.65s 换一次房间中心折返 */
        const _kiteNeedNew = !a._brawlKitePt ||
          Math.hypot(a._brawlKitePt[0] - a.x, a._brawlKitePt[1] - a.y) < 1.0 ||
          a._brawlKiteT <= 0;
        if ((a._brawlKiteTBackoff || 0) <= 0 && _kiteNeedNew) {
          let bestPt = null, bestScore = -1e9;
          for (const rm of M.rooms) {
            const cx = rm.rect[0] + rm.rect[2] / 2, cy = rm.rect[1] + rm.rect[3] / 2;
            let minAlD = 1e9;
            for (const th of threats) {
              const dd = Math.hypot(cx - th.a.x, cy - th.a.y);
              if (dd < minAlD) minAlD = dd;
            }
            let dirPenalty = 0;
            const toRmAng = Math.atan2(cy - a.y, cx - a.x);
            for (const th of threats) {
              if (th.d > 9) continue;
              const toThAng = Math.atan2(th.a.y - a.y, th.a.x - a.x);
              let diff = Math.abs(toRmAng - toThAng);
              if (diff > Math.PI) diff = 2 * Math.PI - diff;
              if (diff < 0.9) dirPenalty += (9 - th.d) * 2.2;
            }
            const distSelf = Math.hypot(cx - a.x, cy - a.y);
            const sameBonus = (rm.id === curRoom && bd > 10) ? 4 : 0;
            const sc = minAlD * 1.5 - distSelf * 0.28 - dirPenalty + sameBonus;
            if (sc > bestScore) { bestScore = sc; bestPt = randIn(rm); }
          }
          if (bestPt) {
            a._brawlKitePt = bestPt;
            walkTo(a, bestPt[0], bestPt[1]);
            didWalkTo = true;
          }
          a._brawlKiteT = dangerClose ? 1.15 : 1.8;
        } else if ((a._brawlKiteTBackoff || 0) <= 0 && a._brawlKitePt && (!a.path || !a.path.length)) {
          walkTo(a, a._brawlKitePt[0], a._brawlKitePt[1]);
          didWalkTo = true;
        }
        const hadPath = !!(a.path && a.path.length);
        /* 纯拉扯逃跑/换房帧（无近身对枪）：启用手枪 +0.8 m/s 移速加速甩开僵尸/内鬼 */
        if (hadPath && BB && typeof BB.manageWeaponState === 'function' && (!hasGunAmmo || !hasLosToNearest || bd > range)) {
          covCtx._brawlFleeing = true;
          BB.manageWeaponState(covCtx, a, hasLosToNearest ? nearest : null, bd);
          covCtx._brawlFleeing = false;
        }
        if (hadPath && BB && BB.avoidCorridorCover) {
          BB.avoidCorridorCover(covCtx, a, dt, a.path[0][0], a.path[0][1]);
        }
        const ox = a.x, oy = a.y;
        stepMove(a, dt, moveSpeed(a));
        if ((didWalkTo || hadPath) && (a._doorWaitT || 0) <= 0 && Math.hypot(a.x - ox, a.y - oy) < 1e-4) {
          a.path = null;
          a._brawlKiteT = Math.max(a._brawlKiteT || 0, 0.45);
          a._brawlKiteTBackoff = 0.45;
        }
      }
    }

    /* 记录当前实例的 brawlAiTick，供母体适配器钩子调用（注册在模块加载时已完成，见文件底部） */
    _activeBrawlAiTick = brawlAiTick;

    return {
      brawlSupplyTopUp,
      _brawlHumanBulletRegenSec,
      _brawlHumanBulletMax,
      _bioZombieHpMax,
      _bioZombieEvoGain,
      bioInfectVictim,
      ultHumanSlash,
      startUltBurst,
      throwBioHeroGrenade,
      brawlHumanEvoGain,
      _brawlAlienTier1,
      _brawlAlienEvolved,
      brawlAlienDash,
      brawlDropAmmoPack,
      brawlTick,
      brawlAiTick,
      playerThrow: bioPlayerThrow,
      bioLaunchThrow,
      bioSmokeBlocks
    };
  }

  global.SKBrawlBio = { create: create };

  /* 母体 AI 基底子体钩子（模块加载即注册）：乱斗/生化经 SKBotBase.getModeAdapter 统一调度，
     冷却推进与积分购买由母体 tickCommon 统一负责；实例未创建前 ready()=false，由 game.js 回退旧入口 */
  if (global.SKBotBase && typeof global.SKBotBase.registerModeAdapter === 'function') {
    var _brawlAdapter = {
      ready: function () { return !!_activeBrawlAiTick; },
      think: function (ctx, a, dt) { return _activeBrawlAiTick ? _activeBrawlAiTick(a, dt) : false; }
    };
    var _bioAdapter = {
      ready: function () { return !!_activeBrawlAiTick; },
      think: function (ctx, a, dt) { return _activeBrawlAiTick ? _activeBrawlAiTick(a, dt) : false; },
      /* 母体 tickWeaponEconAI 读取：声明生化人类走「补给包 + 三项升级」加权随机抽取（购买执行仍由母体/武器经济统一完成） */
      econPolicy: function (ctx, a) {
        var G = ctx && ctx.G;
        if (!G || !G.bioMode) return null;
        return { bioHumanShop: true };
      }
    };
    global.SKBotBase.registerModeAdapter('brawl', _brawlAdapter);
    global.SKBotBase.registerModeAdapter('bio', _bioAdapter);
  }
})(window);

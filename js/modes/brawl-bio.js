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
      const n1 = B.zombieEvoNeed1 || 3, n2 = B.zombieEvoNeed2 || 6, n3 = B.zombieEvoNeed3 || 9;
      const prev = a._brawlEvo | 0;
      a._brawlEvo = prev + Math.max(1, (amount == null ? 1 : (amount | 0)));
      const nm = _bioZombieHpMax(a);
      const curMax = a._brawlHpMax || (B.hpBase || 100);
      if (nm > curMax) {
        const diff = nm - curMax;
        a._brawlHpMax = nm;
        a._brawlHp = SKSanity.hpHeal(a._brawlHp == null ? curMax : a._brawlHp, diff, nm).hp;
      }
      if (!G.spectMode && a === G.me) {
        if (prev < n1 && a._brawlEvo >= n1) toast('僵尸进化 ' + n1 + ' 档：移速 +10%！');
        if (prev < n2 && a._brawlEvo >= n2) toast('僵尸进化 ' + n2 + ' 档：血量上限 +' + (B.hpEvoStep || 100) + ' · 飞刀与加速冷却 -20%！');
        if (prev < n3 && a._brawlEvo >= n3) toast('僵尸进化 ' + n3 + ' 档：血量上限 +' + (B.hpEvoStep || 100) + ' · 蓄力飞刀不再减速！');
      }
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
      v._hitFlashT = 0.18; v._hpHitT = 0.28;
      if (applyKnockback) applyKnockback(v, vang || 0, 0.45, 0.18);
      if (pushDmgPopup) pushDmgPopup(v, '感染!', { crit: true, color: '#A896FF' });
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
      for (let i = 1; i <= steps; i++) {
        const nx = a.x + Math.cos(rawAng) * (rawDist * (i / steps));
        const ny = a.y + Math.sin(rawAng) * (rawDist * (i / steps));
        if (!free(nx, ny) || doorBlockedSegment(tx, ty, nx, ny) || (coverBlocksRay && coverBlocksRay(tx, ty, nx, ny))) {
          break;
        }
        tx = nx; ty = ny;
      }
      const dist = Math.hypot(tx - a.x, ty - a.y);
      const flightDur = Math.max(0.22, Math.min(0.58, dist / 14));
      a._bioHeroNadeCD = cd;
      G.bioGrenades = G.bioGrenades || [];
      G.bioGrenades.push({
        owner: a.i,
        alien: false,
        tType: 'grenade',
        sx: a.x, sy: a.y,
        tx: tx, ty: ty,
        x: a.x, y: a.y,
        phase: 'flight',
        flightT: 0,
        flightDur: flightDur,
        t: 0,
        fuseT: 0.45,
        radius: B.ultGrenadeRadius || 3.0
      });
      setAct(a, 'shoot', 0.22, { ang: rawAng });
      if (!G.simMode && playerAudibleAt(a.x, a.y, SKSanity.SOUND.knifeR, true) && SND.interact) {
        SND.interact(SND.volAt(a.x, a.y, 0.7));
      }
      return true;
    }

    function brawlHumanEvoGain(a, amount) {
      const G = getG();
      const out = { t1: false, t2: false, t3: false };
      if (!a || a.alien) return out;
      if (G && G.bioMode) {
        const B = SKSanity.BIO || {};
        const n1 = B.evoNeed1 || 3, n2 = B.evoNeed2 || 6, n3 = B.evoNeed3 || 9;
        const prev = a._brawlEvo | 0;
        const gain = Math.max(1, (amount == null ? 1 : (amount | 0)));
        a._brawlEvo = prev + gain;
        if (prev < n1 && a._brawlEvo >= n1) { out.t1 = true; if (!G.spectMode && a === G.me) toast('生化进化 ' + n1 + ' 点：子弹上限提升至 2！'); }
        if (prev < n2 && a._brawlEvo >= n2) {
          out.t2 = true;
          const m2 = a._brawlHpMax || (B.hpBase || 100);
          a._brawlHp = SKSanity.hpHeal(a._brawlHp == null ? m2 : a._brawlHp, B.hpEvoStep || 100, m2).hp;
          if (!G.spectMode && a === G.me) toast('生化进化 ' + n2 + ' 点：子弹冷却缩短至 6s · 恢复 ' + (B.hpEvoStep || 100) + ' 点生命！');
        }
        if (prev < n3 && a._brawlEvo >= n3) {
          out.t3 = true; a._brawlBioSpeed = true;
          const stepH = B.hpEvoStep || 100;
          const baseH = B.hpBase || 100;
          a._brawlHpMax = Math.max(a._brawlHpMax || baseH, baseH + stepH);
          a._brawlHp = SKSanity.hpHeal(a._brawlHp == null ? baseH : a._brawlHp, stepH, a._brawlHpMax).hp;
          if (!G.spectMode && a === G.me) toast('生化进化 ' + n3 + ' 点：冷却 3s · 移速 +20% · 血量上限 +' + stepH + '！');
        }
        return out;
      }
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
        a._brawlHp = SKSanity.hpHeal(a._brawlHp == null ? baseH : a._brawlHp, stepH, a._brawlHpMax).hp;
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
      const cd = G.bioMode
        ? (((BRW.alienDashCDSec != null) ? BRW.alienDashCDSec : 15) * ((a._brawlEvo | 0) >= ((SKSanity.BIO && SKSanity.BIO.zombieEvoNeed2) || 6) ? ((SKSanity.BIO && SKSanity.BIO.zombieEvo6CDMul) || 0.8) : 1))
        : (_brawlAlienEvolved(a) ? ((BRW.alienDashEvolvedCDSec != null) ? BRW.alienDashEvolvedCDSec : 10) : ((BRW.alienDashCDSec != null) ? BRW.alienDashCDSec : 15));
      const dur = (BRW.alienDashDurSec != null) ? BRW.alienDashDurSec : 4;
      const mul = (BRW.alienDashSpeedMul != null) ? BRW.alienDashSpeedMul : 1.4;
      a._brawlDashCD = cd;
      a._brawlDashT = dur;
      if (!G.spectMode && a === G.me) toast('开启短期加速！' + dur + 's 内移速 +' + ((mul - 1) * 100).toFixed(1).replace(/\.0$/, '') + '%（冷却 ' + cd + 's）');
      return true;
    }

    function brawlTick(dt) {
      const G = getG();
      if (!G || !G.brawlMode || G.over) return;
      const BRW = SKSanity.BRAWL || { dur: 90, bulletStart: 2, bulletMax: 2, bulletRegenSec: 3, medStart: 1, medMax: 2, medRegenSec: 20, reviveSec: 1.6, humanRespawnSec: 4, alienRespawnSec: 5 };
      const respSec = BRW.alienRespawnSec || 5;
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
      }
      G.brawlSupplyT = (G.brawlSupplyT == null ? supInt : G.brawlSupplyT - dt);
      if (G.brawlSupplyT <= 0) {
        G.brawlSupplyT = supInt;
        const supEvo = (G.brawlElapsed >= supEvoHighAt - 1e-6) ? supEvoHigh : supEvoDef;
        brawlSupplyTopUp(G.brawlSupplies, supTotal, supEvo);
        if (!G.simMode) toast('全图物资刷新：场上共 ' + G.brawlSupplies.length + ' 个补给箱（每个舱室至少 1 个 · 本批每箱 +' + supEvo + ' 进化进度）');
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
          }
          const eHealTag = G.brawlEndless ? (endlessHeal > 0 ? (' · 生命 +' + endlessHeal + '（' + picker._brawlHp + '/' + picker._brawlHpMax + '）') : ' · 生命已满') : '';
          G.brawlSupplies.splice(si, 1);
          G.fx.push({ type: 'heal', x: sc.x, y: sc.y, t: 0.7, dur: 0.7 });
          const gain = Math.max(1, (sc.evo == null ? 1 : (sc.evo | 0)));
          if (!picker.alien) {
            const _econP = global.SKWeaponEcon;
            const _ammoGain = (_econP && typeof _econP.pickupAmmoPack === 'function')
              ? (_econP.pickupAmmoPack(G, picker) | 0)
              : 0;
            const _ammoTag = _econP
              ? (' · 步枪备弹 +' + _ammoGain + '（' + (picker._rifleMag | 0) + '/' + (picker._rifleReserve | 0) + '）· 手枪已满')
              : (' · 子弹已回满（' + picker.bullet + '/' + _brawlHumanBulletMax(picker) + '）');
            if (!_econP) picker.bullet = _brawlHumanBulletMax(picker);
            if (G.bioMode) {
              brawlHumanEvoGain(picker, gain);
              if (picker === G.me && !G.spectMode) {
                const B = SKSanity.BIO || {};
                const n3 = B.evoNeed3 || 9;
                toast('拾取物资 · 全部技能冷却已刷新' + eHealTag + _ammoTag + ' · 生化进化进度 ' + Math.min(n3, picker._brawlEvo | 0) + '/' + n3 + (gain > 1 ? ('（+' + gain + '）') : ''));
              }
            } else if (!picker._brawlEvoDone) {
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
                picker._brawlHp = SKSanity.hpHeal(picker._brawlHp == null ? baseH : picker._brawlHp, stepH, picker._brawlHpMax).hp;
              }
              if (picker === G.me && !G.spectMode) {
                const tierTag = picker._brawlEvo >= alienEvoT2 ? '（二档：血量上限+1·飞刀无冷却·蓄力不减速）' : (picker._brawlEvo >= alienEvoT1 ? '（一档：血量上限+1）' : '');
                toast('拾取物资' + eHealTag + ' · 内鬼进化进度 ' + Math.min(alienEvoT2, picker._brawlEvo) + '/' + alienEvoT2 + (gain > 1 ? ('（+' + gain + '）') : '') + tierTag);
              }
            }
          }
        }
      }
      const otherRooms = M.rooms.filter(r => r.id !== 'bridge');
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
          const infR = (SKSanity.BIO && SKSanity.BIO.infectStartR) || 2.2;
          for (const ag of G.agents) {
            if (zeroSet.has(ag.i)) {
              ag._bioMother = true;
              bioInfectVictim(null, ag, 0);
            }
          }
          const zeros = G.agents.filter(ag => ag.alien);
          for (const z of zeros) {
            for (const h of G.agents) {
              if (h.alien || !h.alive) continue;
              if (Math.hypot(h.x - z.x, h.y - z.y) <= infR) bioInfectVictim(z, h, Math.atan2(h.y - z.y, h.x - z.x));
            }
          }
          if (!G.simMode) banner('生化爆发！初始僵尸已感染周围人员，活下去！', 4.5);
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
                global.SKWeaponEcon.initAgent(G, a);
              } else {
                a.bullet = Math.min(_brawlHumanBulletMax(a), BRW.bulletStart || 2);
              }
              a._brawlBulletT = 0;
              a._brawlMedT = medRegen;
              a._brawlHp = a._brawlHpMax || (BRW.hpBase || 100);
              a._brawlInvulnT = (BRW.respawnInvulnSec != null) ? BRW.respawnInvulnSec : 3;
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
      if (G.bioMode) {
        G.bioNadeBlasts = G.bioNadeBlasts || [];
        for (let bi = G.bioNadeBlasts.length - 1; bi >= 0; bi--) {
          G.bioNadeBlasts[bi].t -= dt;
          if (G.bioNadeBlasts[bi].t <= 0) G.bioNadeBlasts.splice(bi, 1);
        }
        G.bioGrenades = G.bioGrenades || [];
        for (let gi = G.bioGrenades.length - 1; gi >= 0; gi--) {
          const gr = G.bioGrenades[gi];
          if (gr.phase === 'flight') {
            gr.flightT += dt;
            gr.t = gr.flightT;
            const p = Math.min(1, gr.flightT / Math.max(0.05, gr.flightDur));
            gr.x = gr.sx + (gr.tx - gr.sx) * p;
            gr.y = gr.sy + (gr.ty - gr.sy) * p;
            if (p >= 1) gr.phase = 'fuse';
            continue;
          }
          gr.fuseT -= dt;
          if (gr.fuseT <= 0) {
            const B = SKSanity.BIO || {};
            const rad = gr.radius || B.ultGrenadeRadius || 3.0;
            const maxDmg = (B.ultGrenadeMaxDmg != null) ? B.ultGrenadeMaxDmg : 200;
            const minDmg = (B.ultGrenadeMinDmg != null) ? B.ultGrenadeMinDmg : 50;
            const ownerA = G.agents[gr.owner];
            G.bioNadeBlasts.push({ x: gr.tx, y: gr.ty, r: rad, innerR: rad * 0.52, t: 0.65, dur: 0.65, alien: false });
            if (!G.simMode && playerAudibleAt(gr.tx, gr.ty, SKSanity.SOUND.shotR, true)) {
              if (SND.explode) SND.explode(SND.volAt(gr.tx, gr.ty, 0.9));
              else if (SND.shot) SND.shot(SND.volAt(gr.tx, gr.ty, 0.9));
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
            const SC = SKSanity.SCORE || {};
            for (const z of G.agents) {
              if (!z.alien || !z.alive || z.downed) continue;
              const dist = Math.hypot(z.x - gr.tx, z.y - gr.ty);
              if (dist > rad) continue;
              if (!G.spectMode && z === G.me && G.dev) {
                G.fx.push({ type: 'shield', x: z.x, y: z.y, t: 0.5, dur: 0.5 });
                toast('DEV 无敌：免疫手雷伤害');
                continue;
              }
              const tRatio = Math.min(1, Math.max(0, dist / Math.max(0.01, rad)));
              const dmg = Math.round(maxDmg - (maxDmg - minDmg) * tRatio);
              const zAng = Math.atan2(z.y - gr.ty, z.x - gr.tx);
              G.fx.push({ type: 'blood', x: z.x, y: z.y, t: 0.75, dur: 0.75, ang: zAng });
              if ((z._brawlShield | 0) > 0) {
                z._brawlShield = (z._brawlShield | 0) - 1;
                if (ownerA) addStat(ownerA, SC.dmg || 2, 'dmg', 100);
                G.fx.push({ type: 'shield', x: z.x, y: z.y, t: 0.7, dur: 0.7 });
                if (triggerHitFeedback) triggerHitFeedback(z, zAng, { shield: true, text: '护盾抵挡', knockDist: 0.35, knockDur: 0.16 });
              } else {
                const zMax = z._brawlHpMax || (B.hpBase || 100);
                const zRes = SKSanity.hpDamage(z._brawlHp == null ? zMax : z._brawlHp, dmg, zMax);
                z._brawlHp = zRes.hp;
                const dPts = Math.max(1, Math.round(zRes.dealt / (SC.dmgUnit || 34)) * (SC.dmg || 2));
                if (!zRes.dead) {
                  if (ownerA) addStat(ownerA, dPts, 'dmg', zRes.dealt);
                  if (triggerHitFeedback) triggerHitFeedback(z, zAng, { dmg: zRes.dealt, knockDist: 0.55, knockDur: 0.22 });
                } else {
                  z.downed = true; z.downAt = G.t; z.woundCause = 'grenade'; z.killedBy = ownerA ? ownerA.i : null;
                  if (ownerA) {
                    addStat(ownerA, dPts + (SC.killAlien || 6), 'dmg', zRes.dealt);
                    addStat(ownerA, 0, 'k', 1);
                    if (pushKillFeed) pushKillFeed(ownerA, z, 'grenade', dPts + (SC.killAlien || 6));
                  }
                  addStat(z, 0, 'd', 1);
                  _bioZombieEvoGain(z, 1);
                  G.brawlKills = (G.brawlKills | 0) + 1;
                  if (triggerHitFeedback) triggerHitFeedback(z, zAng, { lethal: true, dmg: zRes.dealt });
                  if (applyKnockback) applyKnockback(z, zAng, 0.55, 0.22);
                }
              }
            }
            G.bioGrenades.splice(gi, 1);
          }
        }
      }
      if (G.bioMode && G.bioInfected) {
        const ultN = (SKSanity.BIO && SKSanity.BIO.ultHumanCount) || 2;
        if (aliveHumans > 0 && aliveHumans <= ultN) {
          let anyNew = false;
          const B = SKSanity.BIO || {};
          const heroMag = B.ultRifleMagMax || 30;
          const heroRel = B.ultRifleReloadSec || 2.0;
          for (const h of G.agents) {
            if (h.alien || !h.alive || h.downed || h._brawlUlt) continue;
            h._brawlUlt = true;
            h._bioWasHero = true;
            addStat(h, (SKSanity.SCORE && SKSanity.SCORE.ult) || 5, 'ult', 1);
            h._brawlHpMax = B.ultHpMax || 500;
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
            if (!G.simMode) banner('人类英雄降临！装备超级步枪（' + heroMag + '发/' + (B.ultRifleDmg || 25) + '伤/' + heroRel + 's换弹/无限备弹）· [G/2] 手雷（' + (B.ultGrenadeCD || 3) + 's冷却/' + (B.ultGrenadeMinDmg || 50) + '~' + (B.ultGrenadeMaxDmg || 200) + '伤）！', 5.0);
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
        else endGame(false, G.bioMode ? '全员感染（生化模式 · 僵尸胜利）' : '人类全灭（人鬼大战 · 内鬼胜利）');
      } else if (!G.brawlEndless && G.brawlT <= 0) {
        endGame(true, '人类成功存活 ' + (G.brawlDur || 90) + ' 秒（' + (G.bioMode ? '生化模式' : '人鬼大战') + ' · 人类胜利）');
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
      if ((a[backoffKey] || 0) <= 0 && (a[timerKey] <= 0 || !a.path || !a.path.length)) {
        const rm = M.rooms[Math.floor(Math.random() * M.rooms.length)];
        const sp = randIn(rm);
        walkTo(a, sp[0], sp[1]);
        a[timerKey] = 2.2;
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
          const d = Math.hypot(h.x - a.x, h.y - a.y);
          if (d < bd) { bd = d; tgt = h; }
        }
        if (G.brawlFog) {
          if (tgt) a._brawlLastSeen = { x: tgt.x, y: tgt.y, t: G.t || 0 };
          else if (a._brawlLastSeen && ((G.t || 0) - a._brawlLastSeen.t) > 10) a._brawlLastSeen = null;
        }
        if (!tgt) {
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
        if (bd > ((SKSanity.BRAWL && SKSanity.BRAWL.aiSupplyAlienChaseR) || 10) && (a._brawlSupplyCD || 0) <= 0 && !(a._knifeCharge && !a._knifeCharge.fired)) {
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if (supVis && brawlWalkToSupply(a, dt, supVis, '_brawlPathT', alienTurnDelayMul)) return;
        }
        if (bd > 2 && bd <= ((SKSanity.BRAWL && SKSanity.BRAWL.aiDashUseRange) || 14) && (a._brawlDashCD || 0) <= 0) brawlAlienDash(a);
        if (bd <= (SKSanity.REACH.knife || 1.5) && losNow(a.x, a.y, tgt.x, tgt.y)) {
          if ((a._brawlSwingCD || 0) <= 0) {
            a._knifeCharge = null;
            knife(a, tgt);
            a.knife = 1; a.knifeCD = 0;
          }
          return;
        }
        if (a._knifeCharge && !a._knifeCharge.fired) {
          if (bd > 10.5 || !losNow(a.x, a.y, tgt.x, tgt.y)) {
            a._knifeCharge = null;
          } else {
            const holdNeed = (SKSanity.BRAWL && SKSanity.BRAWL.knifeThrowHoldSec) || 1.5;
            a._knifeCharge.t += dt;
            a._knifeCharge.ang = Math.atan2(tgt.y - a.y, tgt.x - a.x);
            if (a._knifeCharge.t >= holdNeed) {
              a._knifeCharge.fired = true;
              throwKnife(a, a._knifeCharge.ang);
              a._knifeCharge = null;
              return;
            }
          }
        } else if ((a._brawlThrowCD || 0) <= 0 && bd >= 3.2 && bd <= 8.5 && losNow(a.x, a.y, tgt.x, tgt.y)) {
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
          a._brawlAimT = 0; a._brawlAimTgt = null;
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
        /* 背身转身延迟（复用 SKBotBase.tickBackTurn，仅非经典模式生效；期间保持 _brawlFaceAng/dir 不变且不开枪） */
        const BB = global.SKBotBase;
        let inBackTurn = false, justBackTurned = false;
        if (BB && typeof BB.tickBackTurn === 'function') {
          const diffBt = typeof BB.getDiffProfile === 'function' ? BB.getDiffProfile(G, a) : null;
          const btCtx = {
            G: G, dt: dt,
            losNow: function () { return hasLosToNearest && (!G.brawlFog || aiCanSee(a, nearest.x, nearest.y)); }
          };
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
          const aligned = hasLosToNearest && Math.abs(aimErr) <= 0.14;
          if (G.bioMode && a._brawlUlt) {
            if ((a._bioHeroNadeCD || 0) <= 0 && bd >= 1.8 && bd <= 8.5 && hasLosToNearest) {
              throwBioHeroGrenade(a, nearest.x, nearest.y);
            }
          }
          if ((a.bullet | 0) > 0 && aligned) {
            if (a._brawlAimTgt !== nearest.i) { a._brawlAimTgt = nearest.i; a._brawlAimT = 0; }
            a._brawlAimT = justBackTurned ? Math.max(aimDelay, (a._brawlAimT || 0) + dt) : ((a._brawlAimT || 0) + dt);
            if (a._brawlAimT >= aimDelay) {
              a._brawlAimT = 0;
              fireShot(a, nearest);
            }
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
            stepMove(a, dt, moveSpeed(a));
            return;
          }
        }
        const curRoom = roomIdAt(a.x, a.y);
        const dangerClose = bd < 5.5;
        const safeR = (SKSanity.BRAWL && SKSanity.BRAWL.aiSupplyHumanSafeR) || 8.5;
        if (!dangerClose && bd >= safeR && (a._brawlSupplyCD || 0) <= 0) {
          const supVis = nearestBrawlSupply(a, !!G.brawlFog);
          if (supVis && brawlWalkToSupply(a, dt, supVis, '_brawlKiteT')) return;
        }
        a._brawlKiteT = (a._brawlKiteT || 0) - dt;
        let didWalkTo = false;
        if ((a._brawlKiteTBackoff || 0) <= 0 && (a._brawlKiteT <= 0 || !a.path || !a.path.length || (dangerClose && a._brawlKiteT < 0.6))) {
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
            walkTo(a, bestPt[0], bestPt[1]);
            didWalkTo = true;
          }
          a._brawlKiteT = dangerClose ? 0.65 : 1.25;
        }
        const hadPath = !!(a.path && a.path.length);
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
      brawlTick,
      brawlAiTick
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
    global.SKBotBase.registerModeAdapter('brawl', _brawlAdapter);
    global.SKBotBase.registerModeAdapter('bio', _brawlAdapter);
  }
})(window);

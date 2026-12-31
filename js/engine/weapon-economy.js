/* =============================================================
 * 新返航录 · 主武器突击步枪 + 副武器 4 发手枪 + 积分×3 经济核心引擎
 * 暴露全局：window.SKWeaponEcon
 * 步枪弹道系统（isRifleMode）：经典推理外的全部模式（control / escort / brawl / bio / escape /
 *   expedition / boss / br / extract）统一启用主副武器、弹匣换弹、动态散布与 ADS。
 * 积分商店系统（isShopEnabled）：isRifleMode 且非 escort —— 护送模式接入步枪但彻底解耦积分商店。
 * ============================================================= */
(function (global) {
  'use strict';

  var DEFAULT_CFG = {
    rifle: {
      magMax: 20,
      reserveStart: 20,
      reserveMax: 80,
      fireRate: 8,
      fireInterval: 0.125,
      dmg: 20,
      reloadSec: 1.6,
      ammoPackGain: 20,
      spreadRad: 0.045,
      bulletSpeed: 42,
      halfDmgDist: 5.0,          /* 满伤上限 5 米（≤5 米 ×1.0 = 20 点） */
      maxDist: 20.0,             /* 子弹最大射程 20 米（15 米以外 ×0.5 = 10 点） */
      minDmgRatio: 0.5,
      falloffBands: [
        { upTo: 5, ratio: 1.0 },
        { upTo: 10, ratio: 0.75 },
        { upTo: 15, ratio: 0.6 },
        { upTo: 9999, ratio: 0.5 },
      ],
      defaultScatter: 0.016,
      maxScatter: 0.12,
      scatterGrow: 0.025,
      scatterRecover: 0.14,
      moveScatterAdd: 0.022,
    },
    pistol: {
      magMax: 4,
      startAmmo: 4,
      fireInterval: 0.34,
      dmg: 35,
      bulletSpeed: 34,
      halfDmgDist: 7.5,
      maxDist: 14.5,
      minDmgRatio: 0.5,
      defaultScatter: 0.008,
      maxScatter: 0.072,
      scatterGrow: 0.028,
      scatterRecover: 0.07,
      moveScatterAdd: 0.012,
    },
    shop: {
      scoreMul: 3,
      ammoCost: 50,
      ammoGain: 10,
      throwCost: 50,
    },
    bio: {
      magMax: 20,
      reserveStart: 60,
      reserveMax: 60,
      bundleCost: 50,
      bundleAmmo: 20,
      upgCost: 100,
      upgMax: 2,
      upgDmg: 5,
      upgHp: 60,
      upgSpd: 0.10,
      baselineHumans: 12,
      creditPerDeath: 0.20,
      creditMaxDeaths: 10,
    },
  };

  var VALID_THROWS = { grenade: true, molotov: true, smoke: true };
  var THROW_NAMES = { grenade: '手雷', molotov: '燃烧弹', smoke: '烟雾弹' };

  function getConfig() {
    var src = global.SKSanity && global.SKSanity.WEAPON_ECON;
    if (!src) return DEFAULT_CFG;
    return {
      rifle: Object.assign({}, DEFAULT_CFG.rifle, src.rifle || {}),
      pistol: Object.assign({}, DEFAULT_CFG.pistol, src.pistol || {}),
      shop: Object.assign({}, DEFAULT_CFG.shop, src.shop || {}),
      bio: Object.assign({}, DEFAULT_CFG.bio, src.bio || {}),
    };
  }

  function isBioHero(G, a) {
    return !!(G && G.bioMode && a && !a.alien && a._brawlUlt);
  }

  function getRifleSpec(G, a) {
    var cfg = getConfig();
    if (isBioHero(G, a)) {
      var B = (global.SKSanity && global.SKSanity.BIO) || {};
      return {
        magMax: B.ultRifleMagMax || 30,
        dmg: B.ultRifleDmg || 40,
        reloadSec: B.ultRifleReloadSec || 1.5,
        fireInterval: cfg.rifle.fireInterval,
        infiniteReserve: true,
      };
    }
    var bioDmgBonus = 0;
    if (G && G.bioMode && a && !a.alien && a._bioUpg) {
      bioDmgBonus = (a._bioUpg.dmg | 0) * cfg.bio.upgDmg;
    }
    /* V4.3.1（仅 Map 2 护送）：伏击手换弹速度加快（SKSanity.MODES_EXT.escort.ambushReloadSec） */
    var reloadSec = cfg.rifle.reloadSec;
    if (G && G.extMode === 'escort' && a && a.alien) {
      var ec = (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.escort) || {};
      if (ec.ambushReloadSec != null && isFinite(ec.ambushReloadSec) && ec.ambushReloadSec > 0) {
        reloadSec = ec.ambushReloadSec;
      }
    }
    return {
      magMax: cfg.rifle.magMax,
      dmg: cfg.rifle.dmg + bioDmgBonus,
      reloadSec: reloadSec,
      fireInterval: cfg.rifle.fireInterval,
      infiniteReserve: false,
    };
  }

  /* 生化备弹上限 60（总弹 80 = 20 弹匣 + 60 备弹）；其余模式仍用 80 */
  function getReserveMax(G) {
    var cfg = getConfig();
    if (G && G.bioMode) return cfg.bio.reserveMax;
    return cfg.rifle.reserveMax;
  }

  /* 生化僵尸屏蔽商城（玩家与 AI 同判据）；其余模式不按角色拦截 */
  function isAgentShopAllowed(G, a) {
    if (G && G.bioMode && a && a.alien) return false;
    return true;
  }

  function getBioUpg(a) {
    if (!a) return { dmg: 0, hp: 0, spd: 0 };
    if (!a._bioUpg || typeof a._bioUpg !== 'object') a._bioUpg = { dmg: 0, hp: 0, spd: 0 };
    return a._bioUpg;
  }

  /* 生化积分效率：基准 12 名人类，每死亡 1 人 +20%，最多 10 人计 = +200%（×3） */
  function getCreditMul(G, a) {
    if (!G || !G.bioMode || !a || a.alien) return 1;
    var cfg = getConfig();
    var base = cfg.bio.baselineHumans || 12;
    if (G.bioHumanBase != null) base = G.bioHumanBase;
    var alive = 0;
    if (Array.isArray(G.agents)) {
      for (var i = 0; i < G.agents.length; i++) {
        var ag = G.agents[i];
        if (ag && !ag.alien && ag.alive && !ag.downed) alive++;
      }
    }
    var dead = Math.max(0, Math.min(cfg.bio.creditMaxDeaths || 10, base - alive));
    return 1 + (cfg.bio.creditPerDeath || 0.2) * dead;
  }

  function isRifleMode(G) {
    if (!G) return false;
    if (!G.extMode && !G.brawlMode && !G.bioMode) return false;
    return true;
  }

  /* 积分商店准入：护送模式（escort）正式接入步枪弹道，但严禁套用积分与商店系统 */
  function isShopEnabled(G) {
    if (!isRifleMode(G)) return false;
    if (G.extMode === 'escort') return false;
    return true;
  }

  function syncLegacyAmmo(G, a) {
    if (!a || !isRifleMode(G)) return;
    var slot = (a._weaponSlot === 2) ? 2 : 1;
    a.bullet = (slot === 2) ? Math.max(0, a._pistolAmmo | 0) : Math.max(0, a._rifleMag | 0);
  }

  function initAgent(G, a, opts) {
    if (!a || !isRifleMode(G)) return false;
    var cfg = getConfig();
    var resetCredits = !!(opts && opts.resetCredits);
    var isBioHuman = !!(G.bioMode && !a.alien);
    a._weaponSlot = 1;
    a._activeSlot = 1;
    if (isBioHuman) {
      a._rifleMag = cfg.bio.magMax;
      a._rifleReserve = cfg.bio.reserveStart;
    } else {
      a._rifleMag = cfg.rifle.magMax;
      a._rifleReserve = cfg.rifle.reserveStart;
    }
    a._rifleReloadT = 0;
    a._rifleReloadDur = cfg.rifle.reloadSec;
    a._pistolAmmo = cfg.pistol.startAmmo;
    a._fireCD = 0;
    a._scatter = cfg.rifle.defaultScatter;
    a._scatterPunch = 0;
    a._credits = resetCredits ? 0 : Math.max(0, Math.round(a._credits || 0));
    a._creditsEarned = resetCredits ? 0 : Math.max(0, Math.round(a._creditsEarned || 0));
    if (isBioHuman) {
      /* 生化人类：开局三栏投掷物各 1 颗满装（玩家与 AI 同规则） */
      a._throwBag = { grenade: 1, molotov: 1, smoke: 1 };
      a._nadeAmmo = 3;
      a._throwType = a._throwType || 'grenade';
    } else if (!a._throwBag || typeof a._throwBag !== 'object') {
      a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
    }
    if (G.bioMode && !a.alien && (!a._bioUpg || typeof a._bioUpg !== 'object')) {
      a._bioUpg = { dmg: 0, hp: 0, spd: 0 };
    }
    a.bullet = a._rifleMag;
    return true;
  }

  function getBallisticProfile(G, a) {
    var cfg = getConfig();
    var slot = (a && a._weaponSlot === 2) ? 2 : 1;
    var p = (slot === 2) ? cfg.pistol : cfg.rifle;
    return {
      slot: slot,
      isRifle: slot === 1,
      bulletSpeed: p.bulletSpeed || (slot === 2 ? 34 : 42),
      halfDmgDist: p.halfDmgDist || (slot === 2 ? 7.5 : 8.0),
      maxDist: p.maxDist || (slot === 2 ? 14.5 : 20.0),
      minDmgRatio: (p.minDmgRatio != null) ? p.minDmgRatio : 0.5,
      falloffBands: Array.isArray(p.falloffBands) ? p.falloffBands : null,
      defaultScatter: (p.defaultScatter != null) ? p.defaultScatter : (slot === 2 ? 0.008 : 0.016),
      maxScatter: (p.maxScatter != null) ? p.maxScatter : (slot === 2 ? 0.065 : 0.115),
      scatterGrow: (p.scatterGrow != null) ? p.scatterGrow : (slot === 2 ? 0.026 : 0.022),
      scatterRecover: (p.scatterRecover != null) ? p.scatterRecover : (slot === 2 ? 0.18 : 0.14),
      moveScatterAdd: (p.moveScatterAdd != null) ? p.moveScatterAdd : (slot === 2 ? 0.012 : 0.022),
    };
  }

  function isAgentMoving(a) {
    if (!a) return false;
    var spd = Math.hypot(a._vx || 0, a._vy || 0);
    if (spd > 0.12) return true;
    return !!a._movingNow;
  }

  function getCurrentScatter(G, a, movingOverride) {
    if (!a) return 0;
    var prof = getBallisticProfile(G, a);
    var base = (a._scatter != null) ? a._scatter : prof.defaultScatter;
    if (base < prof.defaultScatter) base = prof.defaultScatter;
    var moving = (movingOverride != null) ? !!movingOverride : isAgentMoving(a);
    var total = base + (moving ? prof.moveScatterAdd : 0);
    /* AI 开镜（2026-12-31 试点）：按 SKSanity.AI_ADS.spreadMul（默认 0.5）削减当前散布；
       不套用玩家 ADS 的 0.28 收束与 clamp，增长/后坐折扣也仅限玩家（见 consumeShot） */
    if (a._aiAds) {
      var aiMul = (global.SKSanity && global.SKSanity.AI_ADS && global.SKSanity.AI_ADS.spreadMul != null)
        ? Number(global.SKSanity.AI_ADS.spreadMul) : 0.5;
      if (!(aiMul > 0 && aiMul <= 1)) aiMul = 0.5;
      var aiTotal = total * aiMul;
      return Math.min(prof.maxScatter * aiMul, Math.max(prof.defaultScatter * aiMul, aiTotal));
    }
    if (a._ads) {
      total *= 0.28;
      return Math.min(prof.maxScatter * 0.35, Math.max(prof.defaultScatter * 0.25, total));
    }
    return Math.min(prof.maxScatter + prof.moveScatterAdd, Math.max(prof.defaultScatter, total));
  }

  /* 伤害距离衰减：
     - 传入 falloffBands（分段表 [{upTo, ratio}]，如步枪 ≤8 米×1.0 / ≤14 米×0.8 / >14 米×0.5）时按所在段直接取倍率；
     - 未传时沿用旧线性衰减（halfDmgDist → maxDist 线性降到 minDmgRatio，手枪走此路）。
     返回 { dmg, ratio, band }；band：'full' 满伤 / 'half' 中间衰减 / 'over' 最低档或超距。 */
  function evalDamageFalloff(baseDmg, traveled, halfDmgDist, maxDist, minDmgRatio, falloffBands) {
    var d = Math.max(0, Number(baseDmg) || 0);
    if (d <= 0) return { dmg: 0, ratio: 1, band: 'full' };
    var dist = Math.max(0, Number(traveled) || 0);
    if (Array.isArray(falloffBands) && falloffBands.length) {
      var chosen = null;
      var lastRatio = 1;
      for (var i = 0; i < falloffBands.length; i++) {
        var b = falloffBands[i];
        if (!b) continue;
        var up = (b.upTo != null && isFinite(Number(b.upTo))) ? Number(b.upTo) : Infinity;
        lastRatio = Math.max(0.1, Math.min(1, Number(b.ratio != null ? b.ratio : 1)));
        if (dist <= up + 1e-9) { chosen = lastRatio; break; }
      }
      var rB = (chosen != null) ? chosen : lastRatio;
      var bandB = (rB >= 0.999) ? 'full' : ((rB <= 0.5 + 1e-9) ? 'over' : 'half');
      return { dmg: Math.max(1, Math.round(d * rB)), ratio: rB, band: bandB };
    }
    var hd = Number(halfDmgDist) || 0;
    var md = Number(maxDist) || 0;
    if (hd <= 0 || md <= hd || !(dist > hd)) {
      return { dmg: d, ratio: 1, band: 'full' };
    }
    var minR = (minDmgRatio != null) ? Math.max(0.1, Math.min(1, Number(minDmgRatio))) : 0.5;
    var t = Math.min(1, Math.max(0, (dist - hd) / (md - hd)));
    var ratio = 1 - (1 - minR) * t;
    return { dmg: Math.max(1, Math.round(d * ratio)), ratio: ratio, band: (dist >= md ? 'over' : 'half') };
  }

  function switchSlot(G, a, slot) {
    if (!a || !isRifleMode(G)) return false;
    var next = (slot === 2 && !isBioHero(G, a)) ? 2 : 1;
    if (a._weaponSlot !== next) {
      a._weaponSlot = next;
      if (next === 2 && (a._rifleReloadT || 0) > 0) {
        a._rifleReloadT = 0;
      }
      var prof = getBallisticProfile(G, a);
      a._scatter = prof.defaultScatter;
      a._scatterPunch = 0;
    }
    a._activeSlot = next;
    syncLegacyAmmo(G, a);
    return true;
  }

  function startReload(G, a) {
    if (!a || !isRifleMode(G)) return false;
    if (!a.alive || a.downed || a.detained) return false;
    var spec = getRifleSpec(G, a);
    var mag = a._rifleMag | 0;
    var reserve = a._rifleReserve | 0;
    if (mag >= spec.magMax || (!spec.infiniteReserve && reserve <= 0) || (a._rifleReloadT || 0) > 0) {
      return false;
    }
    a._weaponSlot = 1;
    a._activeSlot = 1;
    a._rifleReloadT = spec.reloadSec;
    a._rifleReloadDur = spec.reloadSec;
    syncLegacyAmmo(G, a);
    return true;
  }

  function tickReload(G, a, dt) {
    if (!a || !isRifleMode(G)) return false;
    var d = Math.max(0, Number(dt) || 0);
    if (G._econTickSeq && a._econLastTickSeq === G._econTickSeq) {
      return false;
    }
    if (G._econTickSeq) {
      a._econLastTickSeq = G._econTickSeq;
    }
    if ((a._fireCD || 0) > 0) {
      a._fireCD = Math.max(0, a._fireCD - d);
      /* 浮点残差（如 0.125-10×0.0125 ≈ 1.7e-17）归零，避免卡掉下一发节拍 */
      if (a._fireCD < 1e-6) a._fireCD = 0;
    }
    /* 动态散布随时间回缩至 defaultScatter（借鉴 Duckov ItemAgent_Gun.ScatterRecover） */
    var profS = getBallisticProfile(G, a);
    if (a._scatter == null) {
      a._scatter = profS.defaultScatter;
    } else if (a._scatter > profS.defaultScatter) {
      a._scatter = Math.max(profS.defaultScatter, a._scatter - profS.scatterRecover * d);
    } else if (a._scatter < profS.defaultScatter) {
      a._scatter = profS.defaultScatter;
    }
    if ((a._scatterPunch || 0) > 0) {
      a._scatterPunch = Math.max(0, a._scatterPunch - d * 5.5);
    }
    if (!a.alive || a.downed || a.detained) {
      a._rifleReloadT = 0;
      return false;
    }
    if ((a._rifleReloadT || 0) > 0) {
      a._rifleReloadT = Math.max(0, a._rifleReloadT - d);
      if (a._rifleReloadT <= 0) {
        var specR = getRifleSpec(G, a);
        if (specR.infiniteReserve) {
          a._rifleMag = specR.magMax;
          a._rifleReserve = 9999;
        } else {
          var mag = a._rifleMag | 0;
          var reserve = a._rifleReserve | 0;
          var need = Math.max(0, specR.magMax - mag);
          var take = Math.min(need, reserve);
          a._rifleMag = mag + take;
          a._rifleReserve = reserve - take;
        }
        syncLegacyAmmo(G, a);
        return true;
      }
    }
    return false;
  }

  function canFire(G, a) {
    if (!a || !isRifleMode(G)) return false;
    if (!a.alive || a.downed || a.detained) return false;
    if ((a._fireCD || 0) > 0) return false;
    if ((a._weaponSlot || 1) === 2) {
      return (a._pistolAmmo | 0) > 0;
    }
    if ((a._rifleReloadT || 0) > 0) return false;
    return (a._rifleMag | 0) > 0;
  }

  function consumeShot(G, a) {
    if (!a || !isRifleMode(G)) {
      return { ok: false, reason: 'not_rifle_mode' };
    }
    if (!a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'incapacitated' };
    }
    if ((a._fireCD || 0) > 0) {
      return { ok: false, reason: 'cooldown', cdLeft: a._fireCD };
    }
    var cfg = getConfig();
    var heroSpec = getRifleSpec(G, a);
    var slot = (a._weaponSlot === 2 && !heroSpec.infiniteReserve) ? 2 : 1;
    if (slot === 1) {
      if ((a._rifleReloadT || 0) > 0) {
        return { ok: false, reason: 'reloading', isRifle: true, reloadLeft: a._rifleReloadT };
      }
      var mag = a._rifleMag | 0;
      if (mag <= 0) {
        if (heroSpec.infiniteReserve || (a._rifleReserve | 0) > 0) {
          startReload(G, a);
          return { ok: false, reason: 'reloading', isRifle: true, autoReload: true, reloadLeft: a._rifleReloadT };
        }
        return { ok: false, reason: 'empty', isRifle: true };
      }
      a._rifleMag = mag - 1;
      a._fireCD = heroSpec.fireInterval;
      var rProf = getBallisticProfile(G, a);
      var rSpread = getCurrentScatter(G, a);
      var rAdsPlayer = !!a._ads && !a._aiAds;
      var rGrowMul = rAdsPlayer ? 0.55 : 1.0;
      a._scatter = Math.min(rProf.maxScatter, Math.max(rProf.defaultScatter, (a._scatter != null ? a._scatter : rProf.defaultScatter)) + rProf.scatterGrow * rGrowMul);
      a._scatterPunch = Math.min(1, (a._scatterPunch || 0) + (rAdsPlayer ? 0.33 : 0.55));
      var autoReload = false;
      if (a._rifleMag <= 0 && (heroSpec.infiniteReserve || (a._rifleReserve | 0) > 0)) {
        autoReload = startReload(G, a);
      }
      if (heroSpec.infiniteReserve) a._rifleReserve = 9999;
      syncLegacyAmmo(G, a);
      return {
        ok: true,
        slot: 1,
        isRifle: true,
        isSuperRifle: heroSpec.infiniteReserve,
        dmg: heroSpec.dmg,
        interval: heroSpec.fireInterval,
        spreadRad: rSpread,
        bulletSpeed: rProf.bulletSpeed,
        halfDmgDist: rProf.halfDmgDist,
        maxDist: rProf.maxDist,
        minDmgRatio: rProf.minDmgRatio,
        falloffBands: rProf.falloffBands,
        magLeft: a._rifleMag,
        reserveLeft: a._rifleReserve | 0,
        autoReload: autoReload,
      };
    } else {
      var pAmmo = a._pistolAmmo | 0;
      if (pAmmo <= 0) {
        return { ok: false, reason: 'empty', isRifle: false };
      }
      a._pistolAmmo = pAmmo - 1;
      a._fireCD = cfg.pistol.fireInterval;
      var pProf = getBallisticProfile(G, a);
      var pSpread = getCurrentScatter(G, a);
      var pAdsPlayer = !!a._ads && !a._aiAds;
      var pGrowMul = pAdsPlayer ? 0.55 : 1.0;
      a._scatter = Math.min(pProf.maxScatter, Math.max(pProf.defaultScatter, (a._scatter != null ? a._scatter : pProf.defaultScatter)) + pProf.scatterGrow * pGrowMul);
      a._scatterPunch = Math.min(1, (a._scatterPunch || 0) + (pAdsPlayer ? 0.42 : 0.72));
      syncLegacyAmmo(G, a);
      return {
        ok: true,
        slot: 2,
        isRifle: false,
        dmg: cfg.pistol.dmg,
        interval: cfg.pistol.fireInterval,
        spreadRad: pSpread,
        bulletSpeed: pProf.bulletSpeed,
        halfDmgDist: pProf.halfDmgDist,
        maxDist: pProf.maxDist,
        minDmgRatio: pProf.minDmgRatio,
        falloffBands: pProf.falloffBands,
        pistolLeft: a._pistolAmmo,
      };
    }
  }

  function pickupAmmoPack(G, a) {
    if (!a || !isRifleMode(G)) return 0;
    if (isBioHero(G, a)) {
      a._rifleReserve = 9999;
      syncLegacyAmmo(G, a);
      return 0;
    }
    var cfg = getConfig();
    var rMax = getReserveMax(G);
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var rAfter = Math.min(rMax, rBefore + cfg.rifle.ammoPackGain);
    a._rifleReserve = rAfter;
    var gained = rAfter - rBefore;

    var pBefore = Math.max(0, a._pistolAmmo | 0);
    var pGained = 0;
    if (pBefore < cfg.pistol.magMax) {
      a._pistolAmmo = cfg.pistol.magMax;
      pGained = cfg.pistol.magMax - pBefore;
    }

    if ((a._rifleMag | 0) <= 0 && !(a._rifleReloadT > 0) && a._rifleReserve > 0) {
      startReload(G, a);
    }
    syncLegacyAmmo(G, a);
    return gained > 0 ? gained : pGained;
  }

  function awardScore(G, a, basePts, reason) {
    if (!a || !isShopEnabled(G)) return 0;
    var pts = Number(basePts) || 0;
    if (pts <= 0) return 0;
    var cfg = getConfig();
    var delta = Math.round(pts * (cfg.shop.scoreMul || 3) * getCreditMul(G, a));
    if (delta <= 0) return 0;
    a._credits = Math.max(0, Math.round(a._credits || 0)) + delta;
    a._creditsEarned = Math.max(0, Math.round(a._creditsEarned || 0)) + delta;
    a._lastCreditReason = reason || '';
    return delta;
  }

  function buyAmmo(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', gained: 0, credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', gained: 0, credits: curCredits };
    }
    var cfg = getConfig();
    var rMax = getReserveMax(G);
    var cost = cfg.shop.ammoCost;
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', gained: 0, credits: curCredits };
    }
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var mBefore = Math.max(0, a._rifleMag | 0);
    if (rBefore >= rMax && mBefore >= cfg.rifle.magMax) {
      return { ok: false, reason: 'full', gained: 0, credits: curCredits };
    }
    var gainWant = cfg.shop.ammoGain;
    var rAfter = Math.min(rMax, rBefore + gainWant);
    var gained = rAfter - rBefore;
    a._rifleReserve = rAfter;
    if (gained < gainWant && mBefore < cfg.rifle.magMax) {
      var mAfter = Math.min(cfg.rifle.magMax, mBefore + (gainWant - gained));
      gained += (mAfter - mBefore);
      a._rifleMag = mAfter;
    }
    a._credits = curCredits - cost;
    if ((a._rifleMag | 0) <= 0 && !(a._rifleReloadT > 0) && (a._rifleReserve | 0) > 0) {
      startReload(G, a);
    }
    syncLegacyAmmo(G, a);
    return { ok: true, gained: gained, credits: a._credits };
  }

  function buyThrowable(G, a, type) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (!VALID_THROWS[type]) {
      return { ok: false, reason: 'bad_type', type: type, credits: curCredits };
    }
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', type: type, credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', type: type, credits: curCredits };
    }
    var cfg = getConfig();
    var cost = cfg.shop.throwCost;
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', type: type, credits: curCredits };
    }
    if (!a._throwBag || typeof a._throwBag !== 'object') {
      a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
    }
    if ((a._throwBag[type] | 0) >= 2 && (a._nadeAmmo | 0) >= 2 && a._throwType === type) {
      return { ok: false, reason: 'full', type: type, credits: curCredits };
    }
    a._credits = curCredits - cost;
    a._throwBag[type] = Math.min(2, (a._throwBag[type] | 0) + 1);
    a._throwType = type;
    a._nadeAmmo = Math.min(2, (a._nadeAmmo | 0) + 1);
    return {
      ok: true,
      type: type,
      name: THROW_NAMES[type] || type,
      credits: a._credits,
      bagCount: a._throwBag[type],
      nadeAmmo: a._nadeAmmo,
    };
  }

  /* 生化人类：弹药箱拾取回满（步枪 20+60、手枪 4、三栏投掷物各 1） */
  function refillBioHuman(G, a) {
    if (!a || !isRifleMode(G) || !G.bioMode || a.alien) return { ammo: 0, throws: 0 };
    var cfg = getConfig();
    if (isBioHero(G, a)) {
      /* 英雄：超级步枪保持无限备弹、弹匣回满 */
      var heroB = (global.SKSanity && global.SKSanity.BIO) || {};
      a._rifleMag = heroB.ultRifleMagMax || 30;
      a._rifleReserve = 9999;
      a._rifleReloadT = 0;
      syncLegacyAmmo(G, a);
      return { ammo: 0, throws: 0 };
    }
    var mBefore = a._rifleMag | 0, rBefore = a._rifleReserve | 0, pBefore = a._pistolAmmo | 0;
    a._rifleMag = cfg.bio.magMax;
    a._rifleReserve = cfg.bio.reserveMax;
    a._pistolAmmo = cfg.pistol.magMax;
    a._rifleReloadT = 0;
    var bag = a._throwBag || (a._throwBag = { grenade: 0, molotov: 0, smoke: 0 });
    var throwsGained = 0;
    ['grenade', 'molotov', 'smoke'].forEach(function (k) {
      var had = bag[k] | 0;
      bag[k] = 1;
      if (had < 1) throwsGained += (1 - had);
    });
    a._nadeAmmo = 3;
    a._throwType = a._throwType || 'grenade';
    syncLegacyAmmo(G, a);
    return { ammo: (cfg.bio.magMax - mBefore) + (cfg.bio.reserveMax - rBefore) + (cfg.pistol.magMax - pBefore), throws: throwsGained };
  }

  /* 生化补给包（Z）：50 分 = 备弹 +20（不足 20 溢出到弹匣）+ 三栏投掷物补满各 1 颗 */
  function buyBioBundle(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !G.bioMode || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', gained: 0, credits: curCredits };
    }
    var cfg = getConfig();
    var cost = cfg.bio.bundleCost;
    if (curCredits < cost) return { ok: false, reason: 'no_credits', gained: 0, credits: curCredits };
    var mBefore = a._rifleMag | 0, rBefore = a._rifleReserve | 0;
    var bag = a._throwBag || (a._throwBag = { grenade: 0, molotov: 0, smoke: 0 });
    var throwMissing = 0;
    ['grenade', 'molotov', 'smoke'].forEach(function (k) { if ((bag[k] | 0) < 1) throwMissing += (1 - (bag[k] | 0)); });
    if (rBefore >= cfg.bio.reserveMax && mBefore >= cfg.bio.magMax && throwMissing <= 0) {
      return { ok: false, reason: 'full', gained: 0, credits: curCredits };
    }
    var want = cfg.bio.bundleAmmo;
    var rAfter = Math.min(cfg.bio.reserveMax, rBefore + want);
    var gained = rAfter - rBefore;
    a._rifleReserve = rAfter;
    if (gained < want && mBefore < cfg.bio.magMax) {
      var mAfter = Math.min(cfg.bio.magMax, mBefore + (want - gained));
      gained += (mAfter - mBefore);
      a._rifleMag = mAfter;
    }
    ['grenade', 'molotov', 'smoke'].forEach(function (k) { bag[k] = 1; });
    a._nadeAmmo = 3;
    a._credits = curCredits - cost;
    if ((a._rifleMag | 0) <= 0 && !(a._rifleReloadT > 0) && (a._rifleReserve | 0) > 0) startReload(G, a);
    syncLegacyAmmo(G, a);
    return { ok: true, gained: gained, throws: throwMissing, credits: a._credits };
  }

  /* 生化升级（X 伤害 / C 血量 / V 移速）：100 分/次，各上限 2 次 */
  function buyUpgrade(G, a, key) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !G.bioMode || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', key: key, credits: curCredits };
    }
    if (key !== 'dmg' && key !== 'hp' && key !== 'spd') return { ok: false, reason: 'bad_key', key: key, credits: curCredits };
    var cfg = getConfig();
    var upg = getBioUpg(a);
    var cost = cfg.bio.upgCost;
    if ((upg[key] | 0) >= cfg.bio.upgMax) return { ok: false, reason: 'maxed', key: key, credits: curCredits };
    if (curCredits < cost) return { ok: false, reason: 'no_credits', key: key, credits: curCredits };
    upg[key] = (upg[key] | 0) + 1;
    a._credits = curCredits - cost;
    if (key === 'hp') {
      var add = cfg.bio.upgHp;
      a._brawlHpMax = (a._brawlHpMax || (global.SKSanity && global.SKSanity.BIO && global.SKSanity.BIO.hpBase) || 100) + add;
      var cur = a._brawlHp == null ? a._brawlHpMax : a._brawlHp;
      a._brawlHp = Math.min(a._brawlHpMax, cur + add);
    }
    return { ok: true, key: key, level: upg[key], credits: a._credits };
  }

  function totalAmmo(a) {
    if (!a) return 0;
    return Math.max(0, a._rifleMag | 0) + Math.max(0, a._rifleReserve | 0) + Math.max(0, a._pistolAmmo | 0);
  }

  global.SKWeaponEcon = {
    CFG: DEFAULT_CFG,
    THROW_NAMES: THROW_NAMES,
    getConfig: getConfig,
    isBioHero: isBioHero,
    getRifleSpec: getRifleSpec,
    getReserveMax: getReserveMax,
    isAgentShopAllowed: isAgentShopAllowed,
    getBioUpg: getBioUpg,
    getCreditMul: getCreditMul,
    refillBioHuman: refillBioHuman,
    buyBioBundle: buyBioBundle,
    buyUpgrade: buyUpgrade,
    getBallisticProfile: getBallisticProfile,
    getCurrentScatter: getCurrentScatter,
    evalDamageFalloff: evalDamageFalloff,
    isRifleMode: isRifleMode,
    isShopEnabled: isShopEnabled,
    initAgent: initAgent,
    switchSlot: switchSlot,
    pickupAmmoPack: pickupAmmoPack,
    awardScore: awardScore,
    buyAmmo: buyAmmo,
    buyThrowable: buyThrowable,
    tickReload: tickReload,
    startReload: startReload,
    consumeShot: consumeShot,
    canFire: canFire,
    syncLegacyAmmo: syncLegacyAmmo,
    totalAmmo: totalAmmo,
  };
})(window);

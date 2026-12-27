/* =============================================================
 * 新返航录 · 主武器突击步枪 + 副武器 4 发手枪 + 积分×3 经济核心引擎
 * 暴露全局：window.SKWeaponEcon
 * 适用范围：除经典推理（!extMode && !brawlMode && !bioMode）与护送（extMode==='escort'）
 *          外的全部试点模式（control / brawl / bio / escape / expedition / boss / br / extract）。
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
      dmg: 15,
      reloadSec: 1.6,
      ammoPackGain: 20,
      spreadRad: 0.045,
    },
    pistol: {
      magMax: 4,
      startAmmo: 4,
      fireInterval: 0.34,
      dmg: 35,
    },
    shop: {
      scoreMul: 3,
      ammoCost: 50,
      ammoGain: 10,
      throwCost: 50,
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
    };
  }

  function isRifleMode(G) {
    if (!G) return false;
    if (G.extMode === 'escort') return false;
    if (!G.extMode && !G.brawlMode && !G.bioMode) return false;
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
    a._weaponSlot = 1;
    a._activeSlot = 1;
    a._rifleMag = cfg.rifle.magMax;
    a._rifleReserve = cfg.rifle.reserveStart;
    a._rifleReloadT = 0;
    a._rifleReloadDur = cfg.rifle.reloadSec;
    a._pistolAmmo = cfg.pistol.startAmmo;
    a._fireCD = 0;
    a._credits = resetCredits ? 0 : Math.max(0, Math.round(a._credits || 0));
    a._creditsEarned = resetCredits ? 0 : Math.max(0, Math.round(a._creditsEarned || 0));
    if (!a._throwBag || typeof a._throwBag !== 'object') {
      a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
    }
    a.bullet = a._rifleMag;
    return true;
  }

  function switchSlot(G, a, slot) {
    if (!a || !isRifleMode(G)) return false;
    var next = (slot === 2) ? 2 : 1;
    if (a._weaponSlot !== next) {
      a._weaponSlot = next;
      if (next === 2 && (a._rifleReloadT || 0) > 0) {
        a._rifleReloadT = 0;
      }
    }
    a._activeSlot = next;
    syncLegacyAmmo(G, a);
    return true;
  }

  function startReload(G, a) {
    if (!a || !isRifleMode(G)) return false;
    if (!a.alive || a.downed || a.detained) return false;
    var cfg = getConfig();
    var mag = a._rifleMag | 0;
    var reserve = a._rifleReserve | 0;
    if (mag >= cfg.rifle.magMax || reserve <= 0 || (a._rifleReloadT || 0) > 0) {
      return false;
    }
    a._weaponSlot = 1;
    a._activeSlot = 1;
    a._rifleReloadT = cfg.rifle.reloadSec;
    a._rifleReloadDur = cfg.rifle.reloadSec;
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
    }
    if (!a.alive || a.downed || a.detained) {
      a._rifleReloadT = 0;
      return false;
    }
    if ((a._rifleReloadT || 0) > 0) {
      a._rifleReloadT = Math.max(0, a._rifleReloadT - d);
      if (a._rifleReloadT <= 0) {
        var cfg = getConfig();
        var mag = a._rifleMag | 0;
        var reserve = a._rifleReserve | 0;
        var need = Math.max(0, cfg.rifle.magMax - mag);
        var take = Math.min(need, reserve);
        a._rifleMag = mag + take;
        a._rifleReserve = reserve - take;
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
    var slot = (a._weaponSlot === 2) ? 2 : 1;
    if (slot === 1) {
      if ((a._rifleReloadT || 0) > 0) {
        return { ok: false, reason: 'reloading', isRifle: true, reloadLeft: a._rifleReloadT };
      }
      var mag = a._rifleMag | 0;
      if (mag <= 0) {
        if ((a._rifleReserve | 0) > 0) {
          startReload(G, a);
          return { ok: false, reason: 'reloading', isRifle: true, autoReload: true, reloadLeft: a._rifleReloadT };
        }
        return { ok: false, reason: 'empty', isRifle: true };
      }
      a._rifleMag = mag - 1;
      a._fireCD = cfg.rifle.fireInterval;
      var autoReload = false;
      if (a._rifleMag <= 0 && (a._rifleReserve | 0) > 0) {
        autoReload = startReload(G, a);
      }
      syncLegacyAmmo(G, a);
      return {
        ok: true,
        slot: 1,
        isRifle: true,
        dmg: cfg.rifle.dmg,
        interval: cfg.rifle.fireInterval,
        spreadRad: cfg.rifle.spreadRad,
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
      syncLegacyAmmo(G, a);
      return {
        ok: true,
        slot: 2,
        isRifle: false,
        dmg: cfg.pistol.dmg,
        interval: cfg.pistol.fireInterval,
        spreadRad: 0,
        pistolLeft: a._pistolAmmo,
      };
    }
  }

  function pickupAmmoPack(G, a) {
    if (!a || !isRifleMode(G)) return 0;
    var cfg = getConfig();
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var rAfter = Math.min(cfg.rifle.reserveMax, rBefore + cfg.rifle.ammoPackGain);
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
    if (!a || !isRifleMode(G)) return 0;
    var pts = Number(basePts) || 0;
    if (pts <= 0) return 0;
    var cfg = getConfig();
    var delta = Math.round(pts * (cfg.shop.scoreMul || 3));
    if (delta <= 0) return 0;
    a._credits = Math.max(0, Math.round(a._credits || 0)) + delta;
    a._creditsEarned = Math.max(0, Math.round(a._creditsEarned || 0)) + delta;
    a._lastCreditReason = reason || '';
    return delta;
  }

  function buyAmmo(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (!a || !isRifleMode(G) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', gained: 0, credits: curCredits };
    }
    var cfg = getConfig();
    var cost = cfg.shop.ammoCost;
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', gained: 0, credits: curCredits };
    }
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var mBefore = Math.max(0, a._rifleMag | 0);
    if (rBefore >= cfg.rifle.reserveMax && mBefore >= cfg.rifle.magMax) {
      return { ok: false, reason: 'full', gained: 0, credits: curCredits };
    }
    var gainWant = cfg.shop.ammoGain;
    var rAfter = Math.min(cfg.rifle.reserveMax, rBefore + gainWant);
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
    if (!a || !isRifleMode(G) || !a.alive || a.downed || a.detained) {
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

  function totalAmmo(a) {
    if (!a) return 0;
    return Math.max(0, a._rifleMag | 0) + Math.max(0, a._rifleReserve | 0) + Math.max(0, a._pistolAmmo | 0);
  }

  global.SKWeaponEcon = {
    CFG: DEFAULT_CFG,
    THROW_NAMES: THROW_NAMES,
    getConfig: getConfig,
    isRifleMode: isRifleMode,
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

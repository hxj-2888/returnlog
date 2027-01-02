/* =============================================================
 * 新返航录 · 武器经济核心引擎（V4.4+ 多主武器 / 背包投掷物槽 / 开火减速）
 * 暴露全局：window.SKWeaponEcon
 * 弹道系统（isRifleMode）：经典推理外的全部模式（control / escort / brawl / bio / escape /
 *   expedition / boss / br / extract）统一启用主副武器、弹匣换弹、动态散布与 ADS。
 * 多主武器（V4.4+）：agent._primaryId ∈ SKSanity.WEAPON_ECON.primaries（rifle / smg / shotgun / lmg / dmr），
 *   默认 'rifle' 与旧口径完全一致；弹丸数、ADS 倍率、开火减速、持枪移速增减均在此统一结算（R20）。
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
      halfDmgDist: 5.0,
      maxDist: 20.0,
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
      pelletCount: 1,
      adsSpreadMul: 0.50,
      adsMoveMul: 0.78,
      moveSpeedDelta: 0,
      fireMoveSlow: 0.20,
      fireSlowHoldSec: 0.22,
    },
    pistol: {
      magMax: 8,
      startAmmo: 8,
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
      pelletCount: 1,
      adsSpreadMul: 0.50,
      adsMoveMul: 0.78,
      moveSpeedDelta: 0.8,
      fireMoveSlow: 0.10,
      fireSlowHoldSec: 0.22,
    },
    fireSlowFloor: 0.35,
    shop: {
      scoreMul: 3,
      /* V4.8 积分商城三件套（统一 100 积分/件，玩家与 AI 同价同规则）：
         ① Z 两个弹匣：主武器备弹 +2×弹匣容量（不足溢出到当前弹匣）
         ② X 道具补齐：当前背包伤害道具 +1 且战术道具 +1（各上限 2）
         ③ C 护甲板：+15 点不可回复额外护盾，最多叠加 2 层（上限 30） */
      magPackCost: 100,
      magPackCount: 2,
      supplyCost: 100,
      armorCost: 100,
      armorPerPlate: 15,
      armorMaxPlates: 2,
      lowAmmoThreshold: 30,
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
  var THROW_NAMES = { grenade: '手雷', molotov: '燃烧瓶', smoke: '烟雾弹' };

  function getConfig() {
    var src = global.SKSanity && global.SKSanity.WEAPON_ECON;
    if (!src) return DEFAULT_CFG;
    var prim = {};
    var basePrim = src.primaries || {};
    var order = Array.isArray(src.primaryOrder) ? src.primaryOrder : ['rifle'];
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      var sp = basePrim[id];
      if (!sp) continue;
      prim[id] = Object.assign({}, (id === 'rifle' ? DEFAULT_CFG.rifle : {}), sp);
    }
    if (!prim.rifle) prim.rifle = Object.assign({}, DEFAULT_CFG.rifle, src.rifle || {});
    var sec = {};
    var baseSec = src.secondaries || {};
    if (baseSec.pistol) sec.pistol = Object.assign({}, DEFAULT_CFG.pistol, baseSec.pistol);
    if (!sec.pistol) sec.pistol = Object.assign({}, DEFAULT_CFG.pistol, src.pistol || {});
    var sOrder = Array.isArray(src.secondaryOrder) ? src.secondaryOrder : [];
    for (var j = 0; j < sOrder.length; j++) {
      var sid = sOrder[j];
      if (sid !== 'pistol' && baseSec[sid]) sec[sid] = Object.assign({}, baseSec[sid]);
    }
    return {
      rifle: prim.rifle,
      pistol: sec.pistol,
      primaries: prim,
      secondaries: sec,
      fireSlowFloor: (src.fireSlowFloor != null && isFinite(Number(src.fireSlowFloor))) ? Number(src.fireSlowFloor) : DEFAULT_CFG.fireSlowFloor,
      shop: Object.assign({}, DEFAULT_CFG.shop, src.shop || {}),
      bio: Object.assign({}, DEFAULT_CFG.bio, src.bio || {}),
    };
  }

  function isBioHero(G, a) {
    return !!(G && G.bioMode && a && !a.alien && a._brawlUlt);
  }

  function normalizePrimaryId(cfg, id) {
    return (id && cfg.primaries[id]) ? id : 'rifle';
  }

  /* 当前主武器 id（R20：玩家与 AI 同字段 _primaryId；缺省回退基准步枪） */
  function getPrimaryId(G, a) {
    if (!a) return 'rifle';
    if (isBioHero(G, a)) return 'rifle';
    return normalizePrimaryId(getConfig(), a._primaryId);
  }

  function getSecondaryId(G, a) {
    var id = (a && a._secondaryId) || 'pistol';
    var cfg = getConfig();
    return cfg.secondaries[id] ? id : 'pistol';
  }

  /* 当前副武器规格（沙鹰 / 左轮均按各自真源取值：弹匣、伤害、射速、散射、移速修正） */
  function getSecondarySpec(G, a) {
    var cfg = getConfig();
    return cfg.secondaries[getSecondaryId(G, a)] || cfg.secondaries.pistol || cfg.pistol;
  }

  /* ---------- V4.8 护甲板（积分购买 · 不可回复的额外护盾） ---------- */
  function armorCfg() {
    var sh = getConfig().shop || {};
    return {
      cost: sh.armorCost != null ? Math.max(0, Number(sh.armorCost)) : 100,
      perPlate: sh.armorPerPlate != null ? Math.max(1, Number(sh.armorPerPlate)) : 15,
      maxPlates: sh.armorMaxPlates != null ? Math.max(1, Number(sh.armorMaxPlates)) : 2,
    };
  }
  function ensureArmor(a) {
    var ac = armorCfg();
    var maxHp = ac.perPlate * ac.maxPlates;
    if (!a) return { hp: 0, plates: 0, maxHp: maxHp, maxPlates: ac.maxPlates, perPlate: ac.perPlate };
    var hp = Math.max(0, Math.round(Number(a._armorHp) || 0));
    if (hp > maxHp) hp = maxHp;
    var plates = hp > 0 ? Math.min(ac.maxPlates, Math.ceil(hp / ac.perPlate)) : 0;
    a._armorHp = hp;
    a._armorPlates = plates;
    return { hp: hp, plates: plates, maxHp: maxHp, maxPlates: ac.maxPlates, perPlate: ac.perPlate };
  }
  function getArmor(a) { return ensureArmor(a); }
  function resetArmor(a) {
    if (!a) return;
    a._armorHp = 0;
    a._armorPlates = 0;
  }
  /* 伤害先扣护甲：返回 { remain, absorbed }；护甲只减不回复（呼吸回血/医疗只回本体血量） */
  function absorbArmor(a, dmg) {
    var raw = Math.max(0, Number(dmg) || 0);
    if (!a || raw <= 0 || !(Number(a._armorHp) > 0)) return { remain: raw, absorbed: 0 };
    var ac = armorCfg();
    if ((a._armorHp | 0) > ac.perPlate * ac.maxPlates) a._armorHp = ac.perPlate * ac.maxPlates;
    var used = Math.min(a._armorHp, raw);
    a._armorHp = Math.max(0, a._armorHp - used);
    a._armorPlates = a._armorHp > 0 ? Math.min(ac.maxPlates, Math.ceil(a._armorHp / ac.perPlate)) : 0;
    return { remain: Math.max(0, raw - used), absorbed: used };
  }

  /* ---------- V4.8 复活投掷物包：按当前背包的伤害道具 + 战术道具各持 1 件 ---------- */
  function initBagThrowables(G, a, opts) {
    if (!a) return null;
    var lethal = a._lethalId;
    if (!VALID_THROWS[lethal]) lethal = 'grenade';
    var tact = a._tacticalId;
    if (!VALID_THROWS[tact]) tact = 'smoke';
    var bag = { grenade: 0, molotov: 0, smoke: 0 };
    bag[lethal] = 1;
    if (tact !== lethal) bag[tact] = 1;
    a._throwBag = bag;
    var want = (opts && opts.throwType) || a._wantThrowType;
    if (!want || !(bag[want] > 0)) {
      want = (bag.grenade > 0) ? 'grenade' : (bag.molotov > 0) ? 'molotov' : (bag.smoke > 0 ? 'smoke' : lethal);
    }
    a._throwType = want;
    a._ctrlNades = bag[want] | 0;
    a._nadeAmmo = (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0);
    return bag;
  }

  /* 当前手持武器 id（1 主武器 / 2 副武器） */
  function getWeaponId(G, a) {
    if (!a) return 'rifle';
    return ((a._weaponSlot || 1) === 2) ? getSecondaryId(G, a) : getPrimaryId(G, a);
  }

  function getWeaponName(id) {
    var cfg = getConfig();
    if (cfg.primaries[id] && cfg.primaries[id].name) return cfg.primaries[id].name;
    if (cfg.secondaries[id] && cfg.secondaries[id].name) return cfg.secondaries[id].name;
    return id || '步枪';
  }

  /* 主武器完整规格（含英雄超级步枪覆写 / 生化伤害升级 / 护送伏击手换弹加速） */
  function getRifleSpec(G, a) {
    var cfg = getConfig();
    if (isBioHero(G, a)) {
      var B = (global.SKSanity && global.SKSanity.BIO) || {};
      var heroBase = cfg.primaries.rifle;
      return {
        magMax: B.ultRifleMagMax || 30,
        dmg: B.ultRifleDmg || 40,
        reloadSec: B.ultRifleReloadSec || 1.5,
        fireInterval: heroBase.fireInterval,
        infiniteReserve: true,
        weaponId: 'rifle',
        name: heroBase.name || '突击步枪',
        pelletCount: 1,
        fireMoveSlow: 0,
        fireSlowHoldSec: 0,
        ammoPackGain: heroBase.ammoPackGain,
        reserveStart: heroBase.reserveStart,
        reserveMax: heroBase.reserveMax,
        spreadRad: heroBase.spreadRad,
      };
    }
    var id = getPrimaryId(G, a);
    var sp = cfg.primaries[id] || cfg.primaries.rifle;
    var bioDmgBonus = 0;
    if (G && G.bioMode && a && !a.alien && a._bioUpg) {
      bioDmgBonus = (a._bioUpg.dmg | 0) * cfg.bio.upgDmg;
    }
    /* V4.3.1（仅 Map 2 护送）：伏击手换弹速度加快（SKSanity.MODES_EXT.escort.ambushReloadSec） */
    var reloadSec = sp.reloadSec;
    if (G && G.extMode === 'escort' && a && a.alien) {
      var ec = (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.escort) || {};
      if (ec.ambushReloadSec != null && isFinite(ec.ambushReloadSec) && ec.ambushReloadSec > 0) {
        reloadSec = ec.ambushReloadSec;
      }
    }
    return {
      magMax: sp.magMax,
      dmg: sp.dmg + bioDmgBonus,
      reloadSec: reloadSec,
      fireInterval: sp.fireInterval,
      infiniteReserve: false,
      weaponId: id,
      name: sp.name || id,
      pelletCount: sp.pelletCount || 1,
      fireMoveSlow: sp.fireMoveSlow != null ? sp.fireMoveSlow : 0,
      fireSlowHoldSec: sp.fireSlowHoldSec != null ? sp.fireSlowHoldSec : 0,
      ammoPackGain: sp.ammoPackGain != null ? sp.ammoPackGain : cfg.rifle.ammoPackGain,
      reserveStart: sp.reserveStart != null ? sp.reserveStart : cfg.rifle.reserveStart,
      reserveMax: sp.reserveMax != null ? sp.reserveMax : cfg.rifle.reserveMax,
      spreadRad: sp.spreadRad != null ? sp.spreadRad : cfg.rifle.spreadRad,
    };
  }

  /* 生化备弹上限按主武器弹匣比例折算（基准 20 弹匣 ↔ 60 备弹）；非生化按该主武器 reserveMax */
  function bioReserveMul(cfg, sp) {
    var baseMag = Math.max(1, cfg.rifle.magMax || 20);
    if (!sp || (sp.id || 'rifle') === 'rifle') return 1;
    return Math.max(0.05, (sp.magMax || baseMag) / baseMag);
  }

  function getReserveMax(G, a) {
    var cfg = getConfig();
    if (G && G.bioMode) {
      if (a && !isBioHero(G, a)) {
        var bsp = cfg.primaries[getPrimaryId(G, a)] || cfg.primaries.rifle;
        if ((bsp.id || 'rifle') !== 'rifle') {
          return Math.max(bsp.magMax, Math.round((cfg.bio.reserveMax || 60) * bioReserveMul(cfg, bsp)));
        }
      }
      return cfg.bio.reserveMax;
    }
    if (a) {
      var spec = getRifleSpec(G, a);
      if (spec && spec.reserveMax != null) return spec.reserveMax;
    }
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

  function ensureThrowBag(a) {
    if (!a._throwBag || typeof a._throwBag !== 'object') {
      a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
    }
    return a._throwBag;
  }

  function initAgent(G, a, opts) {
    if (!a || !isRifleMode(G)) return false;
    var cfg = getConfig();
    var resetCredits = !!(opts && opts.resetCredits);
    var isBioHuman = !!(G.bioMode && !a.alien);
    /* V4.4+ 战备背包：玩家取出战背包，AI 按 MERIT.aiArsenal 开关取模式权重池（关闭时保持步枪兼容） */
    if (global.SKLoadout && typeof global.SKLoadout.applyToAgent === 'function') {
      if (opts && opts.loadout) global.SKLoadout.applyToAgent(G, a, { bag: opts.loadout, bagIndex: opts.bagIndex, isPlayer: opts.isPlayer });
      else global.SKLoadout.applyToAgent(G, a);
    }
    var spec = getRifleSpec(G, a);
    var bsp = cfg.primaries[getPrimaryId(G, a)] || cfg.primaries.rifle;
    var prof = getBallisticProfile(G, a);
    a._weaponSlot = 1;
    a._activeSlot = 1;
    if (isBioHuman) {
      a._rifleMag = bsp.magMax;
      a._rifleReserve = Math.max(0, Math.round(cfg.bio.reserveStart * bioReserveMul(cfg, bsp)));
    } else {
      a._rifleMag = spec.magMax;
      a._rifleReserve = spec.reserveStart != null ? spec.reserveStart : cfg.rifle.reserveStart;
    }
    a._rifleReloadT = 0;
    a._rifleReloadDur = spec.reloadSec;
    a._pistolAmmo = getSecondarySpec(G, a).magMax || 8;
    a._fireCD = 0;
    a._scatter = prof.defaultScatter;
    a._scatterPunch = 0;
    a.fireSlowTimer = 0;
    a._credits = resetCredits ? 0 : Math.max(0, Math.round(a._credits || 0));
    a._creditsEarned = resetCredits ? 0 : Math.max(0, Math.round(a._creditsEarned || 0));
    /* V4.8 护甲板：每次复活清零（不可回复），保护期内换包即时生效时保留（resetArmor:false） */
    if (!(opts && opts.resetArmor === false)) resetArmor(a);
    if (isBioHuman) {
      /* 生化人类：沿用现役三栏投掷物各 1 颗满装（生化商城 X/C/V 三升级键位保持兼容） */
      a._throwBag = { grenade: 1, molotov: 1, smoke: 1 };
      a._nadeAmmo = 3;
      a._throwType = a._throwType || 'grenade';
    } else {
      /* V4.8：按当前背包伤害道具 + 战术道具各持 1 件（不再初始化成空包） */
      initBagThrowables(G, a);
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
    if (slot === 2) {
      var sec = cfg.secondaries[getSecondaryId(G, a)] || cfg.secondaries.pistol || cfg.pistol;
      return {
        slot: 2,
        isRifle: false,
        weaponId: sec.id || 'pistol',
        bulletSpeed: sec.bulletSpeed || 34,
        halfDmgDist: sec.halfDmgDist || 7.5,
        maxDist: sec.maxDist || 14.5,
        minDmgRatio: (sec.minDmgRatio != null) ? sec.minDmgRatio : 0.5,
        falloffBands: Array.isArray(sec.falloffBands) ? sec.falloffBands : null,
        defaultScatter: (sec.defaultScatter != null) ? sec.defaultScatter : 0.008,
        maxScatter: (sec.maxScatter != null) ? sec.maxScatter : 0.072,
        scatterGrow: (sec.scatterGrow != null) ? sec.scatterGrow : 0.028,
        scatterRecover: (sec.scatterRecover != null) ? sec.scatterRecover : 0.07,
        moveScatterAdd: (sec.moveScatterAdd != null) ? sec.moveScatterAdd : 0.012,
        spreadRad: (sec.spreadRad != null) ? sec.spreadRad : 0.03,
        pelletCount: sec.pelletCount || 1,
        adsSpreadMul: (sec.adsSpreadMul != null) ? sec.adsSpreadMul : 0.5,
        adsBurstSpreadMul: (sec.adsBurstSpreadMul != null) ? sec.adsBurstSpreadMul : null,
        adsMaxScatter: (sec.adsMaxScatter != null) ? sec.adsMaxScatter : null,
        adsScatterGrowMul: (sec.adsScatterGrowMul != null) ? sec.adsScatterGrowMul : null,
        adsMoveMul: (sec.adsMoveMul != null) ? sec.adsMoveMul : 0.78,
        moveSpeedDelta: sec.moveSpeedDelta || 0,
        fireMoveSlow: (sec.fireMoveSlow != null) ? sec.fireMoveSlow : 0.10,
        fireSlowHoldSec: (sec.fireSlowHoldSec != null) ? sec.fireSlowHoldSec : 0.22,
      };
    }
    var id = isBioHero(G, a) ? 'rifle' : getPrimaryId(G, a);
    var p = (id === 'rifle' && isBioHero(G, a)) ? Object.assign({}, cfg.primaries.rifle) : (cfg.primaries[id] || cfg.primaries.rifle);
    return {
      slot: 1,
      isRifle: true,
      weaponId: id,
      bulletSpeed: p.bulletSpeed || 42,
      halfDmgDist: p.halfDmgDist || 5.0,
      maxDist: p.maxDist || 20.0,
      minDmgRatio: (p.minDmgRatio != null) ? p.minDmgRatio : 0.5,
      falloffBands: Array.isArray(p.falloffBands) ? p.falloffBands : null,
      defaultScatter: (p.defaultScatter != null) ? p.defaultScatter : 0.016,
      maxScatter: (p.maxScatter != null) ? p.maxScatter : 0.12,
      scatterGrow: (p.scatterGrow != null) ? p.scatterGrow : 0.025,
      scatterRecover: (p.scatterRecover != null) ? p.scatterRecover : 0.14,
      moveScatterAdd: (p.moveScatterAdd != null) ? p.moveScatterAdd : 0.022,
      spreadRad: (p.spreadRad != null) ? p.spreadRad : 0.045,
      pelletCount: p.pelletCount || 1,
      adsSpreadMul: (p.adsSpreadMul != null) ? p.adsSpreadMul : 0.5,
      adsBurstSpreadMul: (p.adsBurstSpreadMul != null) ? p.adsBurstSpreadMul : null,
      adsMaxScatter: (p.adsMaxScatter != null) ? p.adsMaxScatter : null,
      adsScatterGrowMul: (p.adsScatterGrowMul != null) ? p.adsScatterGrowMul : null,
      adsMoveMul: (p.adsMoveMul != null) ? p.adsMoveMul : 0.78,
      moveSpeedDelta: p.moveSpeedDelta || 0,
      fireMoveSlow: (p.fireMoveSlow != null) ? p.fireMoveSlow : 0.20,
      fireSlowHoldSec: (p.fireSlowHoldSec != null) ? p.fireSlowHoldSec : 0.22,
    };
  }

  function isAgentMoving(a) {
    if (!a) return false;
    var spd = Math.hypot(a._vx || 0, a._vy || 0);
    if (spd > 0.12) return true;
    return !!a._movingNow;
  }

  /* 动态散布：base + 移动附加，开镜（玩家 _ads 与 AI _aiAds 同权）统一乘武器 adsSpreadMul（R20） */
  function getCurrentScatter(G, a, movingOverride) {
    if (!a) return 0;
    var prof = getBallisticProfile(G, a);
    var base = (a._scatter != null) ? a._scatter : prof.defaultScatter;
    if (base < prof.defaultScatter) base = prof.defaultScatter;
    var moving = (movingOverride != null) ? !!movingOverride : isAgentMoving(a);
    var total = base + (moving ? prof.moveScatterAdd : 0);
    var adsMul = (prof.adsSpreadMul > 0 && prof.adsSpreadMul <= 1) ? prof.adsSpreadMul : 0.5;
    if (a._aiAds || a._ads) {
      var burst = Math.max(0, base - prof.defaultScatter);
      var adsBurstMul = (prof.adsBurstSpreadMul > 0) ? prof.adsBurstSpreadMul : adsMul;
      var adsCap = (prof.adsMaxScatter > 0) ? prof.adsMaxScatter : (prof.maxScatter * adsMul);
      var v = (prof.defaultScatter + (moving ? prof.moveScatterAdd : 0)) * adsMul + burst * adsBurstMul;
      return Math.min(adsCap, Math.max(prof.defaultScatter * adsMul, v));
    }
    return Math.min(prof.maxScatter + prof.moveScatterAdd, Math.max(prof.defaultScatter, total));
  }

  /* 伤害距离衰减：
     - 传入 falloffBands 时按分段表直接取倍率；未传时走线性衰减（手枪/左轮等）。
     返回 { dmg, ratio, band }；band：'full' / 'half' / 'over'。 */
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
      if (a._fireCD < 1e-6) a._fireCD = 0;
    }
    /* V4.4+ 开火减速滞留计时器（玩家与 AI 同一路径）：>0 时移速 ×(1 - fireMoveSlow) */
    if ((a.fireSlowTimer || 0) > 0) {
      a.fireSlowTimer = Math.max(0, a.fireSlowTimer - d);
      if (a.fireSlowTimer < 1e-6) a.fireSlowTimer = 0;
    }
    /* 通用减速 CC（英雄步枪命中减速等）逐帧衰减，与 SKSlowCC.getSlowFactor 配套 */
    if (global.SKSlowCC && typeof global.SKSlowCC.tickAgentEffects === 'function') {
      global.SKSlowCC.tickAgentEffects(a, d);
    }
    /* 动态散布随时间回缩至 defaultScatter */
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
      var rSpreadNow = getCurrentScatter(G, a);
      var rAdsPlayer = !!a._ads && !a._aiAds;
      var rGrowMul = rAdsPlayer ? ((rProf.adsScatterGrowMul != null) ? rProf.adsScatterGrowMul : 0.55) : 1.0;
      a._scatter = Math.min(rProf.maxScatter, Math.max(rProf.defaultScatter, (a._scatter != null ? a._scatter : rProf.defaultScatter)) + rProf.scatterGrow * rGrowMul);
      a._scatterPunch = Math.min(1, (a._scatterPunch || 0) + (rAdsPlayer ? 0.33 : 0.55));
      /* 开火减速滞留计时：每次开火刷新，全自动无缝维持（英雄超级步枪不减速） */
      var slowHold = heroSpec.infiniteReserve ? 0 : (rProf.fireSlowHoldSec || 0);
      a.fireSlowTimer = Math.max(a.fireSlowTimer || 0, slowHold);
      var autoReload = false;
      if (a._rifleMag <= 0 && (heroSpec.infiniteReserve || (a._rifleReserve | 0) > 0)) {
        autoReload = startReload(G, a);
      }
      if (heroSpec.infiniteReserve) a._rifleReserve = 9999;
      syncLegacyAmmo(G, a);
      var pellets = Math.max(1, rProf.pelletCount | 0);
      return {
        ok: true,
        slot: 1,
        isRifle: true,
        isSuperRifle: heroSpec.infiniteReserve,
        weaponId: rProf.weaponId,
        weaponName: heroSpec.name,
        pelletCount: pellets,
        pelletFan: rProf.spreadRad,      /* 霰弹扇面半角（每颗弹丸沿 ±pelletFan 均匀分布） */
        pelletJitter: rSpreadNow,        /* 单颗弹丸附加随机抖动（动态散布） */
        dmg: heroSpec.dmg,
        interval: heroSpec.fireInterval,
        spreadRad: rSpreadNow,
        bulletSpeed: rProf.bulletSpeed,
        halfDmgDist: rProf.halfDmgDist,
        maxDist: rProf.maxDist,
        minDmgRatio: rProf.minDmgRatio,
        falloffBands: rProf.falloffBands,
        fireMoveSlow: rProf.fireMoveSlow,
        fireSlowHoldSec: rProf.fireSlowHoldSec,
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
      var secS = getSecondarySpec(G, a);
      a._fireCD = secS.fireInterval;
      var pProf = getBallisticProfile(G, a);
      var pSpread = getCurrentScatter(G, a);
      var pAdsPlayer = !!a._ads && !a._aiAds;
      var pGrowMul = pAdsPlayer ? 0.55 : 1.0;
      a._scatter = Math.min(pProf.maxScatter, Math.max(pProf.defaultScatter, (a._scatter != null ? a._scatter : pProf.defaultScatter)) + pProf.scatterGrow * pGrowMul);
      a._scatterPunch = Math.min(1, (a._scatterPunch || 0) + (pAdsPlayer ? 0.42 : 0.72));
      a.fireSlowTimer = Math.max(a.fireSlowTimer || 0, pProf.fireSlowHoldSec || 0);
      syncLegacyAmmo(G, a);
      return {
        ok: true,
        slot: 2,
        isRifle: false,
        weaponId: pProf.weaponId,
        pelletCount: 1,
        pelletFan: 0,
        pelletJitter: 0,
        dmg: secS.dmg,
        interval: secS.fireInterval,
        spreadRad: pSpread,
        bulletSpeed: pProf.bulletSpeed,
        halfDmgDist: pProf.halfDmgDist,
        maxDist: pProf.maxDist,
        minDmgRatio: pProf.minDmgRatio,
        falloffBands: pProf.falloffBands,
        fireMoveSlow: pProf.fireMoveSlow,
        fireSlowHoldSec: pProf.fireSlowHoldSec,
        pistolLeft: a._pistolAmmo,
      };
    }
  }

  /* V4.4+ 移速统一修正（game.js moveSpeed 末尾唯一入口，玩家与 AI 同源）：
     持枪 base+moveSpeedDelta → 开镜 ×adsMoveMul → 开火滞留 ×(1-fireMoveSlow) → 不低于基础移速 × fireSlowFloor */
  function applyMoveModifiers(G, a, sp) {
    if (!a || !(sp > 0) || !isRifleMode(G)) return sp;
    var cfg = getConfig();
    var prof = getBallisticProfile(G, a);
    var base = sp;
    var out = sp + (Number(prof.moveSpeedDelta) || 0);
    if (out < base * 0.35) out = base * 0.35;
    if (a._ads) out *= (prof.adsMoveMul > 0 ? prof.adsMoveMul : 0.78);
    if ((a.fireSlowTimer || 0) > 0) out *= (1 - (Number(prof.fireMoveSlow) || 0));
    var floor = base * (cfg.fireSlowFloor > 0 ? cfg.fireSlowFloor : 0.35);
    if (out < floor) out = floor;
    return Math.max(0, out);
  }

  function pickupAmmoPack(G, a) {
    if (!a || !isRifleMode(G)) return 0;
    if (isBioHero(G, a)) {
      a._rifleReserve = 9999;
      syncLegacyAmmo(G, a);
      return 0;
    }
    var cfg = getConfig();
    var spec = getRifleSpec(G, a);
    var rMax = getReserveMax(G, a);
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var rAfter = Math.min(rMax, rBefore + (spec.ammoPackGain || cfg.rifle.ammoPackGain));
    a._rifleReserve = rAfter;
    var gained = rAfter - rBefore;

    var pBefore = Math.max(0, a._pistolAmmo | 0);
    var pGained = 0;
    var secMax = getSecondarySpec(G, a).magMax || 8;
    if (pBefore < secMax) {
      a._pistolAmmo = secMax;
      pGained = secMax - pBefore;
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

  /* V4.8 商品①：两个弹匣（100 积分）——主武器补 2×弹匣容量备弹，备弹满则溢出填当前弹匣 */
  function buyAmmo(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', gained: 0, credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', gained: 0, credits: curCredits };
    }
    var cfg = getConfig();
    var shop = cfg.shop || {};
    var spec = getRifleSpec(G, a);
    var mMax = spec.magMax || cfg.rifle.magMax;
    var rMax = getReserveMax(G, a);
    var cost = shop.magPackCost != null ? Number(shop.magPackCost) : 100;
    var packs = Math.max(1, Number(shop.magPackCount) || 2);
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', gained: 0, credits: curCredits };
    }
    var rBefore = Math.max(0, a._rifleReserve | 0);
    var mBefore = Math.max(0, a._rifleMag | 0);
    if (rBefore >= rMax && mBefore >= mMax) {
      return { ok: false, reason: 'full', gained: 0, credits: curCredits };
    }
    var gainWant = mMax * packs;
    var rAfter = Math.min(rMax, rBefore + gainWant);
    var gained = rAfter - rBefore;
    a._rifleReserve = rAfter;
    if (gained < gainWant && mBefore < mMax) {
      var mAfter = Math.min(mMax, mBefore + (gainWant - gained));
      gained += (mAfter - mBefore);
      a._rifleMag = mAfter;
    }
    a._credits = curCredits - cost;
    if ((a._rifleMag | 0) <= 0 && !(a._rifleReloadT > 0) && (a._rifleReserve | 0) > 0) {
      startReload(G, a);
    }
    syncLegacyAmmo(G, a);
    return { ok: true, gained: gained, mags: packs, credits: a._credits };
  }

  /* V4.8 商品②：道具补齐（100 积分）——当前背包伤害道具 +1 与战术道具 +1（各上限 2） */
  function buySupplies(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', credits: curCredits };
    }
    var cfg = getConfig();
    var shop = cfg.shop || {};
    var cost = shop.supplyCost != null ? Number(shop.supplyCost) : 100;
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', credits: curCredits };
    }
    var bag = ensureThrowBag(a);
    var lethal = resolveThrowType(a, 'lethal');
    var tact = resolveThrowType(a, 'tactical');
    var addL = 0, addT = 0;
    if (VALID_THROWS[lethal] && (bag[lethal] | 0) < 2) {
      bag[lethal] = Math.min(2, (bag[lethal] | 0) + 1);
      addL = 1;
    }
    if (VALID_THROWS[tact] && (bag[tact] | 0) < 2) {
      bag[tact] = Math.min(2, (bag[tact] | 0) + 1);
      addT = 1;
    }
    if (!addL && !addT) {
      return { ok: false, reason: 'full', credits: curCredits, lethal: lethal, tactical: tact };
    }
    a._credits = curCredits - cost;
    if (a._throwType === lethal || a._throwType === tact) {
      a._ctrlNades = bag[a._throwType] | 0;
    }
    a._nadeAmmo = (bag.grenade | 0) + (bag.molotov | 0) + (bag.smoke | 0);
    return {
      ok: true, lethal: lethal, tactical: tact,
      lethalAdded: addL, tacticalAdded: addT,
      bag: { grenade: bag.grenade | 0, molotov: bag.molotov | 0, smoke: bag.smoke | 0 },
      credits: a._credits
    };
  }

  /* V4.8 商品③：护甲板（100 积分）——+15 点不可回复额外护盾，最多 2 层（上限 30） */
  function buyArmor(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', credits: curCredits };
    }
    var ac = armorCfg();
    var hpScale = (a._extHpMax != null && a._extHpMax > 0) ? Number(a._extHpMax)
      : ((a._brawlHpMax != null && a._brawlHpMax > 0) ? Number(a._brawlHpMax) : 100);
    if (!(hpScale >= 50)) {
      return { ok: false, reason: 'mode_unsupported', credits: curCredits };
    }
    if (curCredits < ac.cost) {
      return { ok: false, reason: 'no_credits', credits: curCredits };
    }
    var arm = ensureArmor(a);
    if (arm.hp >= arm.maxHp) {
      return { ok: false, reason: 'full', credits: curCredits, armorHp: arm.hp, plates: arm.plates };
    }
    a._armorHp = Math.min(arm.maxHp, arm.hp + ac.perPlate);
    var arm2 = ensureArmor(a);
    a._credits = curCredits - ac.cost;
    return { ok: true, added: arm2.hp - arm.hp, armorHp: arm2.hp, plates: arm2.plates, credits: a._credits };
  }

  /* 背包槽位别名解析：'lethal' → agent._lethalId（手雷 / 燃烧瓶）；'tactical' → agent._tacticalId（烟雾弹） */
  function resolveThrowType(a, type) {
    if (type === 'lethal') return (a && a._lethalId) || 'grenade';
    if (type === 'tactical') return (a && a._tacticalId) || 'smoke';
    return type;
  }

  function buyThrowable(G, a, type) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    var resolved = resolveThrowType(a, type);
    if (!VALID_THROWS[resolved]) {
      return { ok: false, reason: 'bad_type', type: type, credits: curCredits };
    }
    if (a && isRifleMode(G) && !isShopEnabled(G)) {
      return { ok: false, reason: 'shop_disabled', type: resolved, credits: curCredits };
    }
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', type: resolved, credits: curCredits };
    }
    var cfg = getConfig();
    var cost = (cfg.shop.supplyCost != null) ? Number(cfg.shop.supplyCost) : 100;
    if (curCredits < cost) {
      return { ok: false, reason: 'no_credits', type: resolved, credits: curCredits };
    }
    var bag = ensureThrowBag(a);
    if ((bag[resolved] | 0) >= 2 && (a._nadeAmmo | 0) >= 2 && a._throwType === resolved) {
      return { ok: false, reason: 'full', type: resolved, credits: curCredits };
    }
    a._credits = curCredits - cost;
    bag[resolved] = Math.min(2, (bag[resolved] | 0) + 1);
    a._throwType = resolved;
    a._nadeAmmo = Math.min(2, (a._nadeAmmo | 0) + 1);
    return {
      ok: true,
      type: resolved,
      slot: type === 'lethal' || type === 'tactical' ? type : undefined,
      name: THROW_NAMES[resolved] || resolved,
      credits: a._credits,
      bagCount: bag[resolved],
      nadeAmmo: a._nadeAmmo,
    };
  }

  /* 生化人类：弹药箱拾取回满（主武器弹匣 + 备弹、手枪、三栏投掷物各 1） */
  function refillBioHuman(G, a) {
    if (!a || !isRifleMode(G) || !G.bioMode || a.alien) return { ammo: 0, throws: 0 };
    var cfg = getConfig();
    if (isBioHero(G, a)) {
      var heroB = (global.SKSanity && global.SKSanity.BIO) || {};
      a._rifleMag = heroB.ultRifleMagMax || 30;
      a._rifleReserve = 9999;
      a._rifleReloadT = 0;
      syncLegacyAmmo(G, a);
      return { ammo: 0, throws: 0 };
    }
    var bsp = cfg.primaries[getPrimaryId(G, a)] || cfg.primaries.rifle;
    var bMag = bsp.magMax;
    var bRes = Math.max(0, Math.round(cfg.bio.reserveMax * bioReserveMul(cfg, bsp)));
    var mBefore = a._rifleMag | 0, rBefore = a._rifleReserve | 0, pBefore = a._pistolAmmo | 0;
    var secFull = getSecondarySpec(G, a).magMax || 8;
    a._rifleMag = bMag;
    a._rifleReserve = bRes;
    a._pistolAmmo = secFull;
    a._rifleReloadT = 0;
    var bag = ensureThrowBag(a);
    var throwsGained = 0;
    ['grenade', 'molotov', 'smoke'].forEach(function (k) {
      var had = bag[k] | 0;
      bag[k] = 1;
      if (had < 1) throwsGained += (1 - had);
    });
    a._nadeAmmo = 3;
    a._throwType = a._throwType || 'grenade';
    syncLegacyAmmo(G, a);
    return { ammo: (bMag - mBefore) + (bRes - rBefore) + (secFull - pBefore), throws: throwsGained };
  }

  /* 生化补给包（Z）：50 分 = 备弹 +20（不足 20 溢出到弹匣）+ 三栏投掷物补满各 1 颗 */
  function buyBioBundle(G, a) {
    var curCredits = a ? Math.max(0, Math.round(a._credits || 0)) : 0;
    if (!a || !isShopEnabled(G) || !isAgentShopAllowed(G, a) || !G.bioMode || !a.alive || a.downed || a.detained) {
      return { ok: false, reason: 'invalid', gained: 0, credits: curCredits };
    }
    var cfg = getConfig();
    var bsp = cfg.primaries[getPrimaryId(G, a)] || cfg.primaries.rifle;
    var bMagMax = bsp.magMax;
    var rMax = Math.max(0, Math.round(cfg.bio.reserveMax * bioReserveMul(cfg, bsp)));
    var cost = cfg.bio.bundleCost;
    if (curCredits < cost) return { ok: false, reason: 'no_credits', gained: 0, credits: curCredits };
    var mBefore = a._rifleMag | 0, rBefore = a._rifleReserve | 0;
    var bag = ensureThrowBag(a);
    var throwMissing = 0;
    ['grenade', 'molotov', 'smoke'].forEach(function (k) { if ((bag[k] | 0) < 1) throwMissing += (1 - (bag[k] | 0)); });
    if (rBefore >= rMax && mBefore >= bMagMax && throwMissing <= 0) {
      return { ok: false, reason: 'full', gained: 0, credits: curCredits };
    }
    var want = cfg.bio.bundleAmmo;
    var rAfter = Math.min(rMax, rBefore + want);
    var gained = rAfter - rBefore;
    a._rifleReserve = rAfter;
    if (gained < want && mBefore < bMagMax) {
      var mAfter = Math.min(bMagMax, mBefore + (want - gained));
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
    getPrimaryId: getPrimaryId,
    getSecondaryId: getSecondaryId,
    getSecondarySpec: getSecondarySpec,
    armorCfg: armorCfg,
    getArmor: getArmor,
    ensureArmor: ensureArmor,
    resetArmor: resetArmor,
    absorbArmor: absorbArmor,
    initBagThrowables: initBagThrowables,
    getWeaponId: getWeaponId,
    getWeaponName: getWeaponName,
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
    applyMoveModifiers: applyMoveModifiers,
    resolveThrowType: resolveThrowType,
    isRifleMode: isRifleMode,
    isShopEnabled: isShopEnabled,
    initAgent: initAgent,
    switchSlot: switchSlot,
    pickupAmmoPack: pickupAmmoPack,
    awardScore: awardScore,
    buyAmmo: buyAmmo,
    buySupplies: buySupplies,
    buyArmor: buyArmor,
    buyThrowable: buyThrowable,
    tickReload: tickReload,
    startReload: startReload,
    consumeShot: consumeShot,
    canFire: canFire,
    syncLegacyAmmo: syncLegacyAmmo,
    totalAmmo: totalAmmo,
  };
})(window);

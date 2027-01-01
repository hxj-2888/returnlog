/* =============================================================
 * SKLoadout · V4.4+ 战备背包 / 功勋解锁 / 局外演习仓存档（母底模块）
 * -------------------------------------------------------------
 * 真源：SKSanity.WEAPON_ECON.primaries[*].unlockCost、SKSanity.ITEM_SLOTS、SKSanity.MERIT
 * 存档：localStorage[sk_v44_loadout_v1] 轻量 JSON { merit, unlockedWeapons, bags[5], activeBag }
 * 背包 4 格：primary（主武器）/ secondary（副武器）/ lethal（伤害道具 3 选 1）/ tactical（战术道具 2 选 1）
 * R20：applyToAgent 同时服务玩家与 AI；V4.8 起 aiArsenal 默认开启，AI 经 SKAiTactics 按战术（模式/职责/队伍/态势）选枪与配装。
 * 对外：window.SKLoadout
 * ============================================================= */
(function (global) {
  'use strict';

  var MEM = null; /* localStorage 不可用时的内存兜底（file:// 隐私模式 / Node 测试） */

  function sanity() { return global.SKSanity || {}; }
  function wcfg() { return (sanity().WEAPON_ECON && sanity().WEAPON_ECON.primaries) || {}; }
  function scfg() { return (sanity().WEAPON_ECON && sanity().WEAPON_ECON.secondaries) || {}; }
  function items() { return sanity().ITEM_SLOTS || {}; }
  function mcfg() {
    return sanity().MERIT || {
      storageKey: 'sk_v44_loadout_v1', bagCount: 5, winMin: 120, winMax: 150, loseMin: 70, loseMax: 90,
      killBonus: 2, objBonus: 3, bonusCap: 60, aiArsenal: true,
      aiWeights: { default: { rifle: 100 } }, aiLethalPool: ['grenade', 'molotov'], aiTacticalPool: ['smoke'],
    };
  }
  function lethalOrder() { return (items().lethalsOrder && items().lethalsOrder.slice()) || ['grenade', 'molotov', 'tripmine']; }
  function tacticalOrder() { return (items().tacticalsOrder && items().tacticalsOrder.slice()) || ['smoke', 'wall']; }
  function itemRec(id) {
    var it = items();
    return (it.lethals && it.lethals[id]) || (it.tacticals && it.tacticals[id]) || null;
  }
  /* 真源 status==='pending'（凝墙 / 绊雷）：引擎已就绪但局内暂未接入部署，不可装配 */
  function isPendingItem(id) {
    var rec = itemRec(id);
    return !!(rec && rec.status === 'pending');
  }
  function primaryOrder() {
    var ec = sanity().WEAPON_ECON;
    return (ec && Array.isArray(ec.primaryOrder) && ec.primaryOrder.slice()) || ['rifle', 'smg', 'shotgun', 'lmg', 'dmr'];
  }
  function defaultBag() {
    return { primary: 'rifle', secondary: 'pistol', lethal: 'grenade', tactical: 'smoke' };
  }
  function copyBag(b) {
    var d = defaultBag();
    b = b || {};
    return { primary: b.primary || d.primary, secondary: b.secondary || d.secondary, lethal: b.lethal || d.lethal, tactical: b.tactical || d.tactical };
  }
  function activeSecondaries() {
    var ec = sanity().WEAPON_ECON;
    if (ec && Array.isArray(ec.activeSecondaries) && ec.activeSecondaries.length) return ec.activeSecondaries.slice();
    return ['pistol'];
  }

  function defaultState() {
    var n = mcfg().bagCount || 5;
    var bags = [];
    for (var i = 0; i < n; i++) bags.push(defaultBag());
    return { version: 1, merit: 0, unlockedWeapons: ['rifle'], bags: bags, activeBag: 0 };
  }

  function normalize(st) {
    var d = defaultState();
    if (!st || typeof st !== 'object') return d;
    var n = d.bags.length;
    var out = { version: 1, merit: Math.max(0, Math.round(Number(st.merit) || 0)), unlockedWeapons: ['rifle'], bags: [], activeBag: 0 };
    var seen = { rifle: true };
    if (Array.isArray(st.unlockedWeapons)) {
      for (var i = 0; i < st.unlockedWeapons.length; i++) {
        var id = st.unlockedWeapons[i];
        if (wcfg()[id] && !seen[id]) { seen[id] = true; out.unlockedWeapons.push(id); }
      }
    }
    var rawBags = Array.isArray(st.bags) ? st.bags : [];
    for (var b = 0; b < n; b++) {
      var bag = copyBag(rawBags[b]);
      if (!wcfg()[bag.primary] || !seen[bag.primary]) bag.primary = 'rifle';
      if (activeSecondaries().indexOf(bag.secondary) < 0) bag.secondary = 'pistol';
      if (lethalOrder().indexOf(bag.lethal) < 0 || isPendingItem(bag.lethal)) bag.lethal = 'grenade';
      if (tacticalOrder().indexOf(bag.tactical) < 0 || isPendingItem(bag.tactical)) bag.tactical = 'smoke';
      out.bags.push(bag);
    }
    out.activeBag = Math.max(0, Math.min(n - 1, Math.round(Number(st.activeBag) || 0)));
    return out;
  }

  function load() {
    if (MEM) return MEM;
    var raw = null;
    try { if (global.localStorage) raw = global.localStorage.getItem(mcfg().storageKey); } catch (_) { raw = null; }
    var parsed = null;
    if (raw) {
      try { parsed = JSON.parse(raw); } catch (_) { parsed = null; }
    }
    MEM = normalize(parsed);
    return MEM;
  }

  function save() {
    if (!MEM) return false;
    try { if (global.localStorage) global.localStorage.setItem(mcfg().storageKey, JSON.stringify(MEM)); } catch (_) { return false; }
    return true;
  }

  function getState() { return load(); }
  function reset() { MEM = defaultState(); save(); return MEM; }
  function getMerit() { return load().merit; }

  function awardMerit(amount, reason) {
    var n = Math.round(Number(amount) || 0);
    if (!n) return load().merit;
    var st = load();
    st.merit = Math.max(0, st.merit + n);
    st._lastReason = reason || '';
    save();
    return st.merit;
  }

  /* 单局功勋结算：胜 120–150 / 负 70–90 基线 + 战绩挂钩加成（击杀×2 + 贡献×3，上限 60） */
  function awardMatchResult(res) {
    var m = mcfg();
    res = res || {};
    var rnd = (typeof res.rng === 'function') ? res.rng : Math.random;
    var lo = res.win ? m.winMin : m.loseMin;
    var hi = res.win ? m.winMax : m.loseMax;
    var base = Math.round(lo + rnd() * Math.max(0, hi - lo));
    var bonusRaw = Math.max(0, Math.round((Number(res.kills) || 0) * m.killBonus + (Number(res.objScore) || 0) * m.objBonus));
    var bonus = Math.min(m.bonusCap || 60, bonusRaw);
    var total = base + bonus;
    var merit = awardMerit(total, 'match');
    return { base: base, bonus: bonus, total: total, merit: merit };
  }

  function isUnlocked(id) {
    if (id === 'rifle') return true;
    return load().unlockedWeapons.indexOf(id) >= 0;
  }
  function unlockCost(id) {
    var p = wcfg()[id];
    return p && p.unlockCost != null ? Number(p.unlockCost) || 0 : 0;
  }
  function canUnlock(id) {
    if (!wcfg()[id]) return { ok: false, reason: 'unknown' };
    if (isUnlocked(id)) return { ok: false, reason: 'unlocked' };
    var cost = unlockCost(id);
    var merit = getMerit();
    if (merit < cost) return { ok: false, reason: 'no_merit', need: cost, merit: merit };
    return { ok: true, cost: cost };
  }
  function unlockWeapon(id) {
    var c = canUnlock(id);
    if (!c.ok) return c;
    var st = load();
    st.merit -= c.cost;
    st.unlockedWeapons.push(id);
    save();
    return { ok: true, cost: c.cost, merit: st.merit };
  }

  function bagCount() { return load().bags.length; }
  function getBag(i) {
    var st = load();
    var idx = Math.max(0, Math.min(st.bags.length - 1, i | 0));
    return copyBag(st.bags[idx]);
  }
  function setActiveBag(i) {
    var st = load();
    st.activeBag = Math.max(0, Math.min(st.bags.length - 1, i | 0));
    save();
    return st.activeBag;
  }
  function getActiveBagIndex() { return load().activeBag; }
  function getActiveBag() { return getBag(load().activeBag); }
  function setBagField(i, field, value) {
    var st = load();
    var idx = Math.max(0, Math.min(st.bags.length - 1, i | 0));
    var bag = copyBag(st.bags[idx]);
    if (field === 'primary') {
      if (!wcfg()[value]) return { ok: false, reason: 'unknown' };
      if (!isUnlocked(value)) return { ok: false, reason: 'locked' };
      bag.primary = value;
    } else if (field === 'secondary') {
      if (activeSecondaries().indexOf(value) < 0) return { ok: false, reason: 'reserved_or_unknown' };
      bag.secondary = value;
    } else if (field === 'lethal') {
      if (lethalOrder().indexOf(value) < 0) return { ok: false, reason: 'unknown' };
      if (isPendingItem(value)) return { ok: false, reason: 'pending' };
      bag.lethal = value;
    } else if (field === 'tactical') {
      if (tacticalOrder().indexOf(value) < 0) return { ok: false, reason: 'unknown' };
      if (isPendingItem(value)) return { ok: false, reason: 'pending' };
      bag.tactical = value;
    } else {
      return { ok: false, reason: 'bad_field' };
    }
    st.bags[idx] = bag;
    save();
    return { ok: true, bag: copyBag(bag) };
  }

  function modeKeyOf(G) {
    if (!G) return 'default';
    if (G.bioMode) return 'bio';
    if (G.brawlMode) return 'brawl';
    if (G.extMode && mcfg().aiWeights && mcfg().aiWeights[G.extMode]) return G.extMode;
    return 'default';
  }

  function weightedPick(weights, rnd) {
    var keys = Object.keys(weights || {});
    var total = 0, i;
    for (i = 0; i < keys.length; i++) total += Math.max(0, Number(weights[keys[i]]) || 0);
    if (total <= 0) return keys[0] || 'rifle';
    var r = rnd() * total;
    for (i = 0; i < keys.length; i++) {
      r -= Math.max(0, Number(weights[keys[i]]) || 0);
      if (r <= 0) return keys[i];
    }
    return keys[keys.length - 1];
  }

  /* AI 配装抽取（兼容入口）：与玩家同一套背包模板池，按模式权重区分主武器偏好；
     过滤 pending 道具（绊雷/凝墙未接入不可入包）；战术化选枪主入口为 SKAiTactics.pickBag */
  function rollAiLoadout(modeKey, rndFn) {
    var m = mcfg();
    var rnd = typeof rndFn === 'function' ? rndFn : Math.random;
    var w = (m.aiWeights && m.aiWeights[modeKey]) || (m.aiWeights && m.aiWeights['default']) || { rifle: 100 };
    var pool = {};
    for (var k in w) { if (wcfg()[k]) pool[k] = w[k]; }
    if (!Object.keys(pool).length) pool = { rifle: 100 };
    var primary = weightedPick(pool, rnd);
    var lethalSrc = (m.aiLethalPool && m.aiLethalPool.length) ? m.aiLethalPool : lethalOrder();
    var lethalPool = lethalSrc.filter(function (id) { return lethalOrder().indexOf(id) >= 0 && !isPendingItem(id); });
    if (!lethalPool.length) lethalPool = ['grenade'];
    var tactSrc = (m.aiTacticalPool && m.aiTacticalPool.length) ? m.aiTacticalPool : tacticalOrder();
    var tactPool = tactSrc.filter(function (id) { return tacticalOrder().indexOf(id) >= 0 && !isPendingItem(id); });
    if (!tactPool.length) tactPool = ['smoke'];
    var lethal = lethalPool[Math.floor(rnd() * lethalPool.length)] || 'grenade';
    var tactical = tactPool[Math.floor(rnd() * tactPool.length)] || 'smoke';
    var secs = activeSecondaries();
    var secondary = (secs.length > 1 && rnd() < 0.22) ? secs[1] : 'pistol';
    return { primary: primary, secondary: secondary, lethal: lethal, tactical: tactical };
  }

  function isPlayerAgent(G, a) {
    if (!G || !a) return false;
    if (G.me && (G.me === a || G.me.i === a.i)) return true;
    return !!a._isPlayer;
  }

  /* 把一套背包写入 agent 字段（_primaryId/_secondaryId/_lethalId/_tacticalId/_bagId）。
     opts.bag 指定背包（复活切包 / 测试）；opts.isPlayer 强制玩家身份。不传则按 G.me 自动判定。 */
  function applyToAgent(G, a, opts) {
    if (!a) return null;
    var o = opts || {};
    var m = mcfg();
    var player = (o.isPlayer != null) ? !!o.isPlayer : isPlayerAgent(G, a);
    var bag, bagIdx = -1;
    if (o.bag) {
      bag = copyBag(o.bag);
    } else if (player) {
      bagIdx = load().activeBag;
      bag = getActiveBag();
    } else if (m.aiArsenal) {
      var tact = global.SKAiTactics;
      if (tact && typeof tact.pickBag === 'function') {
        a._aiLastPrimary = a._primaryId || a._aiLastPrimary;
        bag = tact.pickBag(G, a, o.rng);
      } else {
        bag = rollAiLoadout(modeKeyOf(G), o.rng);
      }
    } else {
      bag = defaultBag();
    }
    a._primaryId = wcfg()[bag.primary] ? bag.primary : 'rifle';
    a._secondaryId = activeSecondaries().indexOf(bag.secondary) >= 0 ? bag.secondary : 'pistol';
    a._lethalId = lethalOrder().indexOf(bag.lethal) >= 0 ? bag.lethal : 'grenade';
    a._tacticalId = tacticalOrder().indexOf(bag.tactical) >= 0 ? bag.tactical : 'smoke';
    a._bagId = (o.bagIndex != null) ? (o.bagIndex | 0) : bagIdx;
    return { primary: a._primaryId, secondary: a._secondaryId, lethal: a._lethalId, tactical: a._tacticalId, bagId: a._bagId };
  }

  /* 给 UI 用的武器/道具清单（只读视图，不复制数值真源） */
  function weaponList() {
    var out = [];
    var order = primaryOrder();
    for (var i = 0; i < order.length; i++) {
      var p = wcfg()[order[i]];
      if (!p) continue;
      out.push({ id: p.id || order[i], name: p.name || order[i], role: p.role || '', unlockCost: Number(p.unlockCost) || 0, unlocked: isUnlocked(order[i]), spec: p });
    }
    return out;
  }
  function itemLabel(id) {
    var rec = itemRec(id);
    return (rec && rec.name) || id;
  }

  global.SKLoadout = Object.freeze({
    load: load,
    save: save,
    reset: reset,
    getState: getState,
    getMerit: getMerit,
    awardMerit: awardMerit,
    awardMatchResult: awardMatchResult,
    isUnlocked: isUnlocked,
    unlockCost: unlockCost,
    canUnlock: canUnlock,
    unlockWeapon: unlockWeapon,
    bagCount: bagCount,
    getBag: getBag,
    setBagField: setBagField,
    setActiveBag: setActiveBag,
    getActiveBagIndex: getActiveBagIndex,
    getActiveBag: getActiveBag,
    primaryOrder: primaryOrder,
    lethalOrder: lethalOrder,
    tacticalOrder: tacticalOrder,
    activeSecondaries: activeSecondaries,
    defaultBag: defaultBag,
    rollAiLoadout: rollAiLoadout,
    applyToAgent: applyToAgent,
    weaponList: weaponList,
    itemLabel: itemLabel,
    isPendingItem: isPendingItem,
    modeKeyOf: modeKeyOf,
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKAiTactics · V4.8 AI 战术决策内核（选枪 / 换包 / 投掷物 / 积分购买）
 * -------------------------------------------------------------
 * 设计目标（用户裁定）：
 *   1) AI 按「战术」选枪：模式 × 职责（锚点/前压/转点/攻守）× 队伍射程搭配 ×
 *      热点态势 × 个人偏好，不再是全员步枪；每次复活重新评估并自动换包。
 *   2) AI 与人类同规则使用积分商城三件套（弹匣×2 / 道具补齐 / 护甲板），
 *      根据缺弹、缺道具、护甲层数、职责与敌方火力做加权决策。
 *   3) AI 与人类同规则使用战术道具：每命携带背包的伤害道具 + 战术道具各 1 件，
 *      按敌方火圈 / 热点归属 / 职责动态切换投掷物种类。
 * 依赖（加载顺序）：sanity.js → loadout.js → weapon-economy.js → 本文件
 * 对外：window.SKAiTactics
 * ============================================================= */
(function (global) {
  'use strict';

  function econ() { return global.SKWeaponEcon || null; }
  function sanity() { return global.SKSanity || {}; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* 稳定伪随机（0..1）：同一 agent / salt 下结果可复现，避免同帧抖动 */
  function hash01(i, salt) {
    var x = Math.sin(((i | 0) + 1) * 12.9898 + ((salt | 0) + 1) * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function modeOf(G) {
    if (!G) return 'default';
    if (G.bioMode) return 'bio';
    if (G.brawlMode) return 'brawl';
    if (G.extMode) return G.extMode;
    return 'default';
  }

  /* 当前战术职责：热点为锚点/前压/转点；爆破为攻方前压/守方锚点；生化/守卫为核心守点 */
  function aiRole(G, a) {
    if (!a) return 'default';
    if (G && G.extMode === 'control') return a._ctrlRole || 'default';
    if (G && G.extMode === 'demolition') {
      var st = G.modeState;
      var side = a.alien ? 'red' : 'blue';
      var atkSide = (st && st.atkSide) ? st.atkSide : 'red';
      return side === atkSide ? 'push' : 'anchor';
    }
    if (G && (G.bioMode || (G.brawlMode && !a.alien))) return 'anchor';
    if (G && G.brawlMode && a.alien) return 'push';
    if (G && (G.extMode === 'boss' || G.extMode === 'extract')) return 'anchor';
    return 'default';
  }

  /* 角色 × 模式 的候选主武器倍率（只放大/压低基础权重，不改变真实数值真源） */
  var ROLE_MUL = {
    control: {
      anchor: { rifle: 1.10, smg: 0.55, shotgun: 0.35, lmg: 1.50, dmr: 1.70 },
      push:   { rifle: 1.10, smg: 1.65, shotgun: 1.55, lmg: 0.55, dmr: 0.35 },
      rotate: { rifle: 1.15, smg: 1.45, shotgun: 0.95, lmg: 0.70, dmr: 0.80 },
      default:{ rifle: 1.10, smg: 1.10, shotgun: 0.95, lmg: 0.95, dmr: 0.95 }
    },
    demolition: {
      anchor: { rifle: 1.10, smg: 0.65, shotgun: 0.45, lmg: 1.35, dmr: 1.50 },
      push:   { rifle: 1.10, smg: 1.60, shotgun: 1.45, lmg: 0.70, dmr: 0.55 },
      default:{ rifle: 1.10, smg: 1.05, shotgun: 0.95, lmg: 1.00, dmr: 1.00 }
    },
    brawl: {
      anchor: { rifle: 1.00, smg: 1.35, shotgun: 1.50, lmg: 1.30, dmr: 0.45 },
      push:   { rifle: 1.00, smg: 1.25, shotgun: 1.40, lmg: 1.10, dmr: 0.45 }
    },
    bio: {
      anchor: { rifle: 1.00, smg: 1.35, shotgun: 1.55, lmg: 1.30, dmr: 0.50 },
      push:   { rifle: 1.00, smg: 1.30, shotgun: 1.45, lmg: 1.15, dmr: 0.50 }
    },
    default: {
      default: { rifle: 1.10, smg: 1.05, shotgun: 0.95, lmg: 1.00, dmr: 0.95 }
    }
  };

  function baseWeights(mode) {
    var m = sanity().MERIT || {};
    var w = (m.aiWeights && (m.aiWeights[mode] || m.aiWeights['default'])) || null;
    if (w && typeof w === 'object' && Object.keys(w).length) return w;
    return { rifle: 40, smg: 25, shotgun: 15, lmg: 10, dmr: 10 };
  }

  /* 计算主武器各候选的战术分（返回 {id: score}） */
  function primaryScores(G, a) {
    var mode = modeOf(G);
    var role = aiRole(G, a);
    var we = econ();
    var cfg = (we && we.getConfig) ? we.getConfig() : {};
    var prim = (cfg && cfg.primaries) || {};
    var base = baseWeights(mode);
    var roleTbl = (ROLE_MUL[mode] && (ROLE_MUL[mode][role] || ROLE_MUL[mode].default)) || (ROLE_MUL.default && ROLE_MUL.default.default) || {};
    var ids = Object.keys(prim).length ? Object.keys(prim) : Object.keys(base);

    /* 队伍射程结构：统计同队其他人的主武器 */
    var team = { n: 0, same: {}, longRange: 0, closeRange: 0 };
    var agents = (G && Array.isArray(G.agents)) ? G.agents : [];
    for (var i = 0; i < agents.length; i++) {
      var b = agents[i];
      if (!b || b === a || b._ctrlBench) continue;
      if (!!b.alien !== !!a.alien && !G.ffaMode) continue;
      var pid = b._primaryId;
      if (!pid) continue;
      team.n++;
      team.same[pid] = (team.same[pid] | 0) + 1;
      if (pid === 'dmr' || pid === 'lmg') team.longRange++;
      if (pid === 'smg' || pid === 'shotgun') team.closeRange++;
    }

    /* 热点态势：敌方控点/争夺 → 需要前压近战；己方稳控 → 需要远距架点 */
    var hotState = '';
    if (G && G.extMode === 'control' && G.modeState && G.modeState.points) {
      var hot = G.modeState.points[G.modeState.hotIdx];
      if (hot) {
        var myTeam = a && a.alien ? 'alien' : 'human';
        if (hot.contested) hotState = 'contested';
        else if (hot.controller && hot.controller !== myTeam && hot.controller !== 'empty') hotState = 'enemy';
        else if (hot.controller === myTeam) hotState = 'owned';
      }
    }

    var salt = ((a && a.i) | 0) * 31 + mode.length * 7 + role.length * 3;
    var out = {};
    for (var k = 0; k < ids.length; k++) {
      var id = ids[k];
      var w = Math.max(0.01, Number(base[id]) || 0);
      var s = w * ((roleTbl && roleTbl[id] != null) ? Number(roleTbl[id]) : 1);
      /* 队伍射程互补：同枪 ≥2 人压低，缺远程/缺近战补位 */
      var sameN = team.same[id] | 0;
      if (sameN >= 2) s *= 0.42;
      else if (sameN === 1) s *= 0.78;
      if (team.n >= 1) {
        if ((id === 'dmr' || id === 'lmg') && team.longRange === 0) s *= 1.35;
        if ((id === 'smg' || id === 'shotgun') && team.closeRange === 0) s *= 1.30;
      }
      /* 热点态势：敌方控点/焦灼 → 近战前压；己方控点 → 远距压制 */
      if (hotState === 'enemy' || hotState === 'contested') {
        if (id === 'smg' || id === 'shotgun') s *= 1.22;
        if (id === 'dmr') s *= 0.80;
      } else if (hotState === 'owned') {
        if (id === 'dmr' || id === 'lmg') s *= 1.18;
        if (id === 'shotgun') s *= 0.85;
      }
      /* 爆破攻方偏突破、守方偏架点 */
      if (mode === 'demolition') {
        if (role === 'push' && (id === 'smg' || id === 'shotgun')) s *= 1.12;
        if (role === 'anchor' && (id === 'dmr' || id === 'lmg')) s *= 1.12;
      }
      /* 生化/守卫：僵尸纯近身冲锋 → 近距火力与持续压制更值 */
      if (mode === 'bio' || mode === 'brawl') {
        if (id === 'dmr' || id === 'shotgun') s *= 0.92;
        if (id === 'lmg') s *= 1.08;
      }
      /* 新数值环境全档位策略红利 + 终极档最优阵容选枪（手枪加强 + LMG 回调 adsMaxScatter=0.096 + SMG 3.5m/7m）：
         - 低/中/高三档也享受新数值下的合理配枪红利（不再高频选弱势枪种送头）；
         - 终极档吃满最优阵容：据点主力 SMG(前压)+步枪+LMG(锚点架枪)，爆破主力 步枪+LMG(配合手枪跑图消除慢腿)，护送主力 步枪+LMG+少量DMR。 */
      var isUltPick = !!(global.SKBotBase && typeof global.SKBotBase.isTacticalUltimate === 'function' && global.SKBotBase.isTacticalUltimate(G, a));
      if (isUltPick) {
        if (mode === 'control') {
          if (role === 'anchor') {
            if (id === 'lmg') s *= 2.40;
            else if (id === 'rifle') s *= 2.15;
            else if (id === 'smg') s *= 0.85;
            else if (id === 'dmr') s *= 0.35;
            else if (id === 'shotgun') s *= 0.12;
          } else {
            if (id === 'smg') s *= 2.10;
            else if (id === 'rifle') s *= 2.00;
            else if (id === 'lmg') s *= 1.15;
            else if (id === 'dmr') s *= 0.25;
            else if (id === 'shotgun') s *= 0.15;
          }
        } else if (mode === 'demolition') {
          if (id === 'rifle') s *= 2.70;
          else if (id === 'lmg') s *= (role === 'anchor' ? 2.65 : 1.75);
          else if (id === 'smg') s *= (role === 'push' ? 0.80 : 0.25);
          else if (id === 'dmr') s *= 0.14;
          else if (id === 'shotgun') s *= 0.06;
        } else if (mode === 'escort') {
          if (id === 'rifle') s *= 2.35;
          else if (id === 'lmg') s *= 1.85;
          else if (id === 'dmr') s *= 0.85;
          else if (id === 'smg') s *= 0.18;
          else if (id === 'shotgun') s *= 0.08;
        } else {
          if (id === 'rifle') s *= 1.95;
          else if (id === 'lmg') s *= 1.45;
          else if (id === 'smg') s *= 1.30;
          else if (id === 'dmr') s *= 0.65;
          else if (id === 'shotgun') s *= 0.22;
        }
      } else {
        /* 低/中/高档共享新数值策略红利（温和版）：适度偏向步枪与回调后的轻机枪，略压低极弱场景枪种 */
        if (mode === 'control') {
          if (id === 'rifle') s *= 1.25;
          else if (id === 'lmg') s *= (role === 'anchor' ? 1.40 : 1.05);
          else if (id === 'smg') s *= 1.15;
          else if (id === 'shotgun') s *= 0.65;
        } else if (mode === 'demolition') {
          if (id === 'rifle') s *= 1.35;
          else if (id === 'lmg') s *= 1.30;
          else if (id === 'shotgun') s *= 0.55;
        } else if (mode === 'escort') {
          if (id === 'rifle') s *= 1.30;
          else if (id === 'lmg') s *= 1.25;
          else if (id === 'shotgun') s *= 0.55;
        }
      }
      /* 个人偏好（0.86 ~ 1.20）+ 本局内轻量记忆：上一命用的枪略降，鼓励按态势轮换 */
      var pref = 0.86 + hash01((a && a.i) | 0, salt) * 0.34;
      var lastId = a && a._aiLastPrimary;
      if (lastId && lastId === id) pref *= 0.88;
      out[id] = Math.max(0.01, s * pref);
    }
    return out;
  }

  function weightedPick(scores, rnd) {
    var ids = Object.keys(scores);
    if (!ids.length) return null;
    var total = 0, i;
    for (i = 0; i < ids.length; i++) total += Math.max(0, Number(scores[ids[i]]) || 0);
    if (total <= 0) return ids[0];
    var r = Math.max(0, Math.min(0.999999, rnd())) * total;
    for (i = 0; i < ids.length; i++) {
      r -= Math.max(0, Number(scores[ids[i]]) || 0);
      if (r <= 0) return ids[i];
    }
    return ids[ids.length - 1];
  }

  /* AI 单命配装：主武器按战术分抽取；副武器/伤害道具/战术道具与职责和主武器互补 */
  function pickBag(G, a, rndFn) {
    var rnd = (typeof rndFn === 'function') ? rndFn : Math.random;
    var mode = modeOf(G);
    var role = aiRole(G, a);
    var scores = primaryScores(G, a);
    var primary = weightedPick(scores, rnd) || 'rifle';

    /* 副武器：新数值下沙鹰 8发×35伤 +0.8m/s 综合收割能力极强，终极档优先沙鹰（88%+），其余档位也提高沙鹰占比 */
    var isUltBag = !!(global.SKBotBase && typeof global.SKBotBase.isTacticalUltimate === 'function' && global.SKBotBase.isTacticalUltimate(G, a));
    var secRoll = rnd();
    var secondary;
    if (isUltBag) {
      secondary = (primary === 'smg' || primary === 'shotgun')
        ? ((secRoll < 0.25) ? 'revolver' : 'pistol')
        : ((secRoll < 0.10) ? 'revolver' : 'pistol');
    } else if (primary === 'dmr' || primary === 'lmg' || primary === 'rifle') {
      secondary = (secRoll < 0.15) ? 'revolver' : 'pistol';
    } else {
      secondary = (secRoll < 0.35) ? 'revolver' : 'pistol';
    }

    /* 伤害道具：前压/突破带手雷，锚点/守点带燃烧瓶，转点两者均衡 */
    var lRoll = rnd();
    var lethal;
    if (role === 'anchor') lethal = (lRoll < 0.68) ? 'molotov' : 'grenade';
    else if (role === 'push') lethal = (lRoll < 0.68) ? 'grenade' : 'molotov';
    else if (role === 'rotate') lethal = (lRoll < 0.5) ? 'molotov' : 'grenade';
    else lethal = (lRoll < 0.55) ? 'grenade' : 'molotov';
    if (mode === 'bio' || mode === 'brawl') lethal = (lRoll < 0.72) ? 'grenade' : 'molotov';

    /* 战术道具：固定烟雾弹（2027-01-02 凝墙废案已移除） */
    var tactical = 'smoke';
    return { primary: primary, secondary: secondary, lethal: lethal, tactical: tactical };
  }

  /* AI 动态投掷物种类选择：读当前 _throwBag 的实有数量，按敌方火圈 / 热点态势 / 职责选型 */
  function pickThrowType(G, a, hot) {
    if (!a || !a._throwBag) return null;
    var bag = a._throwBag;
    function cnt(t) { return bag[t] | 0; }
    var st = G && G.modeState;
    var fires = (st && st.firePools) || [];
    for (var i = 0; i < fires.length; i++) {
      var fp = fires[i];
      if (!fp || !!fp.alien === !!a.alien) continue;
      if ((fp.t == null || fp.t > 0) && Math.hypot(fp.x - a.x, fp.y - a.y) <= 8.0 && cnt('smoke') > 0) return 'smoke';
    }
    var role = a._ctrlRole || 'default';
    var myTeam = a.alien ? 'alien' : 'human';
    var contested = !!(hot && hot.contested);
    var enemyOwns = !!(hot && hot.controller && hot.controller !== myTeam && hot.controller !== 'empty');
    var order;
    if (role === 'push' || contested || enemyOwns) order = ['grenade', 'molotov', 'smoke'];
    else if (role === 'anchor') order = ['molotov', 'grenade', 'smoke'];
    else order = ['smoke', 'molotov', 'grenade'];
    for (var k = 0; k < order.length; k++) {
      if (cnt(order[k]) > 0) return order[k];
    }
    return null;
  }

  /* AI 积分购买决策：三件套（弹匣×2 / 道具补齐 / 护甲板）按需求加权，返回 'ammo' | 'supplies' | 'armor' | null */
  function chooseShopAction(G, a, policy) {
    var e = econ();
    if (!e || !a || !e.isShopEnabled || !e.isShopEnabled(G)) return null;
    if (!a.alive || a.downed || a.detained) return null;
    if (typeof e.isAgentShopAllowed === 'function' && !e.isAgentShopAllowed(G, a)) return null;
    var cfg = e.getConfig ? (e.getConfig() || {}) : {};
    var shop = cfg.shop || {};
    var magCost = shop.magPackCost != null ? Number(shop.magPackCost) : 100;
    var supCost = shop.supplyCost != null ? Number(shop.supplyCost) : 100;
    var armCost = shop.armorCost != null ? Number(shop.armorCost) : 100;
    var credits = a._credits | 0;
    if (credits < Math.min(magCost, supCost, armCost)) return null;

    var spec = e.getRifleSpec ? (e.getRifleSpec(G, a) || {}) : {};
    var mMax = Math.max(1, Number(spec.magMax) || 20);
    var rMax = (e.getReserveMax ? Number(e.getReserveMax(G, a)) : 80) || 80;
    var mag = a._rifleMag | 0, res = a._rifleReserve | 0;
    var pAmmo = a._pistolAmmo | 0;
    var total = mag + res;
    /* 终极档最优经济策略（同价同规则、零额外钱）：
       弹药见底先保弹 -> 优先叠满 2 层护甲板（+30 有效 HP，改变对枪 TTK 阈值）-> 补伤害/战术道具 -> 再补余弹 */
    var isUltShop = !!(global.SKBotBase && typeof global.SKBotBase.isTacticalUltimate === 'function' && global.SKBotBase.isTacticalUltimate(G, a));
    if (isUltShop) {
      var lowThU = (policy && policy.lowAmmoThreshold != null && policy.lowAmmoThreshold > 0)
        ? Number(policy.lowAmmoThreshold) : (Number(shop.lowAmmoThreshold) || 30);
      if ((total <= Math.min(lowThU, mMax + 8) || res <= Math.floor(mMax * 0.4)) && !(res >= rMax && mag >= mMax) && credits >= magCost) {
        return 'ammo';
      }
      var acU = e.armorCfg ? e.armorCfg() : { perPlate: 15, maxPlates: 2 };
      var armHpU = a._armorHp | 0;
      var armMaxU = acU.perPlate * acU.maxPlates;
      var hpScaleU = (a._extHpMax != null && a._extHpMax > 0) ? Number(a._extHpMax)
        : ((a._brawlHpMax != null && a._brawlHpMax > 0) ? Number(a._brawlHpMax) : 100);
      if (credits >= armCost && hpScaleU >= 50 && armHpU < armMaxU) {
        return 'armor';
      }
      var bagU = a._throwBag || {};
      var lIdU = e.resolveThrowType ? e.resolveThrowType(a, 'lethal') : (a._lethalId || 'grenade');
      var tIdU = e.resolveThrowType ? e.resolveThrowType(a, 'tactical') : (a._tacticalId || 'smoke');
      if (credits >= supCost && ((bagU[lIdU] | 0) <= 0 || (bagU[tIdU] | 0) <= 0)) {
        return 'supplies';
      }
      if (!(res >= rMax && mag >= mMax) && res < rMax * 0.75 && credits >= magCost) {
        return 'ammo';
      }
      return null;
    }
    var scores = { ammo: 0, supplies: 0, armor: 0 };

    /* ① 两个弹匣：看主武器总余弹与本命备弹缺口 */
    if (!(res >= rMax && mag >= mMax) && credits >= magCost) {
      var lowTh = (policy && policy.lowAmmoThreshold != null && policy.lowAmmoThreshold > 0)
        ? Number(policy.lowAmmoThreshold) : (Number(shop.lowAmmoThreshold) || 30);
      var needFrac = 1 - Math.min(1, total / Math.max(1, rMax + mMax));
      var sAmmo = 18 + needFrac * 68;
      if (total <= lowTh) sAmmo += 30;
      if (res <= mMax * 0.5) sAmmo += 22;
      if (pAmmo <= 0 && mag <= 0 && res <= 0) sAmmo += 40;
      if (policy && policy.reserveTarget != null && policy.reserveTarget > 0 && res < policy.reserveTarget) sAmmo += 18;
      scores.ammo = sAmmo;
    }

    /* ② 道具补齐：伤害道具 + 战术道具各 +1（各上限 2） */
    var bag = a._throwBag || {};
    var lId = e.resolveThrowType ? e.resolveThrowType(a, 'lethal') : (a._lethalId || 'grenade');
    var tId = e.resolveThrowType ? e.resolveThrowType(a, 'tactical') : (a._tacticalId || 'smoke');
    var lHave = bag[lId] | 0, tHave = bag[tId] | 0;
    var bagTarget = (policy && policy.bagTarget != null) ? Math.max(0, policy.bagTarget | 0) : 2;
    if (credits >= supCost && (lHave < bagTarget || tHave < bagTarget)) {
      /* 2027-01-01 Map2 平衡批：基数 28→14、缺口权重改分段（0 个 32/26、不满 8/6），
         压低道具补齐对弹匣/护甲的比分压制，三件套分布目标 37/36/27 */
      var sSup = 14
        + (lHave <= 0 ? 32 : (lHave < bagTarget ? 8 : 0))
        + (tHave <= 0 ? 26 : (tHave < bagTarget ? 6 : 0));
      var roleS = a._ctrlRole || '';
      if (roleS === 'push') sSup += 10;
      else if (roleS === 'anchor') sSup += 4;
      if (lHave <= 0 && tHave <= 0) sSup += 10;
      /* 敌方火圈存在且身上无烟 → 急需道具补齐（可买烟灭火） */
      var fires = (G && G.modeState && G.modeState.firePools) || [];
      for (var fi = 0; fi < fires.length; fi++) {
        var fp = fires[fi];
        if (!fp || !!fp.alien === !!a.alien) continue;
        if ((fp.t == null || fp.t > 0) && Math.hypot(fp.x - a.x, fp.y - a.y) <= 9.0 && tHave <= 0) { sSup += 30; break; }
      }
      scores.supplies = sSup;
    }

    /* ③ 护甲板：+15 不可回复护盾，上限 2 层；低血/守点更愿意先垫护甲，弹尽时让位补弹 */
    var ac = e.armorCfg ? e.armorCfg() : { perPlate: 15, maxPlates: 2 };
    var armHp = a._armorHp | 0;
    var armMax = ac.perPlate * ac.maxPlates;
    var armTarget = (policy && policy.armorTarget != null) ? Math.min(ac.maxPlates, Math.max(0, policy.armorTarget | 0)) : ac.maxPlates;
    var hpScale = (a._extHpMax != null && a._extHpMax > 0) ? Number(a._extHpMax)
      : ((a._brawlHpMax != null && a._brawlHpMax > 0) ? Number(a._brawlHpMax) : 100);
    if (credits >= armCost && hpScale >= 50 && armHp < armMax && armHp < armTarget * ac.perPlate) {
      /* 全档位共享经济策略红利：空甲优先垫护甲（+15 有效 HP 直接提升对枪胜率），高档/中低档均受益 */
      var sArm = armHp <= 0 ? 64 : 42;
      var roleA = a._ctrlRole || '';
      if (roleA === 'anchor') sArm += 10;
      else if (roleA === 'push') sArm += 8;
      var hpCurA = (a._extHp != null) ? Number(a._extHp) : ((a._brawlHp != null) ? Number(a._brawlHp) : hpScale);
      if (hpCurA / hpScale < 0.65) sArm += 12;
      if (scores.ammo >= 78) sArm *= 0.55;
      scores.armor = sArm;
    }

    /* 个人偏好抖动（0.85 ~ 1.15）改按品类独立掷（hash 混入品类序号 k）：
       同局面下不同 AI 会分化出补弹/补道具/垫护甲，且同一 AI 三件套不再同涨同跌 */
    var best = null, bestScore = 0;
    var order2 = ['ammo', 'supplies', 'armor'];
    for (var k = 0; k < order2.length; k++) {
      var key = order2[k];
      var sc = scores[key];
      if (sc <= 0) continue;
      var costOk = (key === 'ammo' && credits >= magCost) || (key === 'supplies' && credits >= supCost) || (key === 'armor' && credits >= armCost);
      if (!costOk) continue;
      var jitter = 0.85 + hash01((a.i | 0) * 13 + k * 31, 97) * 0.30;
      sc *= jitter;
      if (sc > bestScore) { bestScore = sc; best = key; }
    }
    return best;
  }

  /* 保护期内即时换包（与人类按 B 在保护期切包同规则：initAgent 重置弹药并保留积分/护甲） */
  function maybeSwapBag(G, a) {
    if (!G || !a || !a.alive || a.downed || a.detained) return false;
    if (!(G.extMode === 'control' || G.extMode === 'demolition')) return false;
    if (a._aiSwappedLife) return false;
    var prot = Math.max(a._extInvulnT || 0, a._brawlInvulnT || 0);
    if (prot < 0.25) return false;
    if (a._respawnNoFire === false) return false; /* 已开火：按人类规则只保留到下次复活 */
    var pick = pickBag(G, a, null);
    var same = (pick.primary === (a._primaryId || 'rifle') && pick.lethal === (a._lethalId || 'grenade') && pick.secondary === (a._secondaryId || 'pistol'));
    if (same) return false;
    a._aiSwappedLife = true;
    a._wantThrowType = pick.lethal;
    a._throwType = pick.lethal;
    var e = econ();
    if (e && typeof e.initAgent === 'function') {
      e.initAgent(G, a, { resetCredits: false, loadout: pick, isPlayer: false, resetArmor: false });
    }
    return true;
  }

  global.SKAiTactics = {
    hash01: hash01,
    modeOf: modeOf,
    aiRole: aiRole,
    primaryScores: primaryScores,
    pickBag: pickBag,
    pickThrowType: pickThrowType,
    chooseShopAction: chooseShopAction,
    maybeSwapBag: maybeSwapBag
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKModes · 护送博士模式（Escort VIP）
 * -------------------------------------------------------------
 * 职责：11 名护卫方（10 护卫 + 博士 3000 HP，方案 B：ADS 主动防御脉冲拦截 4.5 米手雷 + 3 发 25 伤定向点射，
 *       受击减速每次受击刷新 3 秒时长、-10%/层、最多 3 层，连续 3 秒未受击才清零）沿全船环线巡检 9 舱（中央会议室→仓库→监控室→军械库→
 *       医疗间→气闸→引擎→生态舱→配电室→中央会议室，全 11 舱）；医疗间停留 10s（前5s +100/s，后5s +200/s，
 *       共 +1500）并挂载 200 等效治疗护盾（打穿即停治）；激活军械库保安机器人；4 名伏击方自带手雷
 *       （开局 1 颗、每 4 秒恢复 1 颗、上限 2 颗，1 颗即可投掷；爆炸附带击退与 50% 减速 2s，无出刀）25s 管道冷却 + 每名伏击手 1 次破坏电源断电。
 *       接入步枪系统（主副武器 / 弹匣换弹 / 动态散布 / ADS / CREW_RIFLE_4DIR），彻底解耦积分商店。
 * 数值真源：SKSanity.MODES_EXT.escort（js/ai/sanity.js）
 * 依赖：window.SKModes（js/modes/registry.js）、SKSanity、SKGeo、SKWeaponEcon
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

  /* 博士专用寻路（2026-12-31 卡死修复）：
     A* 返回空时不再用 [[tx,ty]] 穿墙直线硬走 —— 先把非法起点/终点吸附到最近可站点重试，
     再沿目标方向找 0.6~2.4 米可站中转点；仍失败则返回 null 交给卡死恢复逻辑。 */
  function vipPickPath(ctx, sx, sy, tx, ty) {
    const geo = global.SKGeo;
    const freeOk = (x, y) => {
      if (!isFinite(x) || !isFinite(y)) return false;
      if (ctx.free && !ctx.free(x, y)) return false;
      if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) return false;
      return true;
    };
    const go = (ax, ay, bx, by) => {
      const p = calcPath(ctx, ax, ay, bx, by);
      return (Array.isArray(p) && p.length) ? p : null;
    };
    let p = go(sx, sy, tx, ty);
    if (p) return p;
    let ax = sx, ay = sy;
    if (!freeOk(ax, ay)) {
      const nf = ctx.nearestFree ? ctx.nearestFree(ax, ay) : null;
      if (nf && Math.hypot(nf[0] - ax, nf[1] - ay) <= 1.8 &&
          (!ctx.doorBlockedSegment || !ctx.doorBlockedSegment(ax, ay, nf[0], nf[1]))) { ax = nf[0]; ay = nf[1]; }
    }
    let bx = tx, by = ty;
    if (!freeOk(bx, by)) {
      const nf = ctx.nearestFree ? ctx.nearestFree(bx, by) : null;
      if (nf) { bx = nf[0]; by = nf[1]; }
    }
    if (ax !== sx || ay !== sy || bx !== tx || by !== ty) {
      p = go(ax, ay, bx, by);
      if (p) return p;
    }
    const ang = Math.atan2(by - ay, bx - ax);
    const offs = [0, 0.5, -0.5, 1.0, -1.0];
    for (let ri = 1; ri <= 4; ri++) {
      const rr = 0.6 * ri;
      for (let oi = 0; oi < offs.length; oi++) {
        const nx = ax + Math.cos(ang + offs[oi]) * rr;
        const ny = ay + Math.sin(ang + offs[oi]) * rr;
        if (!freeOk(nx, ny)) continue;
        if (ctx.doorBlockedSegment && ctx.doorBlockedSegment(ax, ay, nx, ny)) continue;
        if (ctx.losNow && !ctx.losNow(ax, ay, nx, ny)) continue;
        const p2 = go(nx, ny, bx, by);
        if (p2) return [[nx, ny]].concat(p2);
      }
    }
    return null;
  }

  /* 博士推进单步：复用母体走廊 OBB 避障 + 角点脱困（此前博士裸奔 stepMove，是偶现蹭角卡死的根因之一） */
  function vipAdvance(ctx, vip, dt, spd, tx, ty) {
    const B = global.SKBotBase;
    if (B && B.avoidCorridorCover && tx != null && ty != null) B.avoidCorridorCover(ctx, vip, dt, tx, ty);
    if (B && B.unstuckFromCover && tx != null && ty != null) B.unstuckFromCover(ctx, vip, dt, tx, ty);
    if (ctx.stepMove) ctx.stepMove(vip, dt, spd);
  }

  /* 博士路线卡死恢复：① 非法位置拉回最近可站点；② 8 向 0.6~1.8 米找“可站 + 更接近目标 + 直线可达”的脱困点前移；
     ③ 无前推点则清路径强制重寻路；连续 3 次仍无法脱困则跳过当前航点（保底不软锁，计入 tel.vip.stuckSkips）。 */
  function vipRecoverStuck(ctx, G, vip, wp, wpIdx, wps, st) {
    const geo = global.SKGeo;
    const freeOk = (x, y) => {
      if (ctx.free && !ctx.free(x, y)) return false;
      if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) return false;
      return true;
    };
    /* ① 博士被击退/挤压到非行走格：先小幅吸回最近可站点（不跨门不穿墙） */
    if (ctx.free && !ctx.free(vip.x, vip.y)) {
      const nf = ctx.nearestFree ? ctx.nearestFree(vip.x, vip.y) : null;
      if (nf && Math.hypot(nf[0] - vip.x, nf[1] - vip.y) <= 1.4 &&
          (!ctx.doorBlockedSegment || !ctx.doorBlockedSegment(vip.x, vip.y, nf[0], nf[1]))) {
        vip.x = nf[0]; vip.y = nf[1];
      }
    }
    const tx = (wp && wp.x != null) ? wp.x : vip.x;
    const ty = (wp && wp.y != null) ? wp.y : vip.y;
    const baseAng = Math.atan2(ty - vip.y, tx - vip.x);
    const curD = Math.hypot(tx - vip.x, ty - vip.y);
    const offs = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, Math.PI];
    let best = null, bestD = curD;
    for (let ri = 0; ri < 3 && !best; ri++) {
      const rr = 0.6 + ri * 0.55;
      for (let oi = 0; oi < offs.length; oi++) {
        const nx = vip.x + Math.cos(baseAng + offs[oi]) * rr;
        const ny = vip.y + Math.sin(baseAng + offs[oi]) * rr;
        if (!freeOk(nx, ny)) continue;
        if (ctx.doorBlockedSegment && ctx.doorBlockedSegment(vip.x, vip.y, nx, ny)) continue;
        if (ctx.losNow && !ctx.losNow(vip.x, vip.y, nx, ny)) continue;
        const nd = Math.hypot(tx - nx, ty - ny);
        if (nd < bestD - 0.12) { bestD = nd; best = [nx, ny]; }
      }
    }
    if (best) {
      vip.x = best[0]; vip.y = best[1];
      vip.path = null; vip._wpTargetIdx = -1; vip._pathCD = 0; vip._stuckT = 0;
      if (G && G.fx) G.fx.push({ type: 'impact', x: vip.x, y: vip.y, t: 0.35, dur: 0.35 });
      return true;
    }
    /* ③ 清路径重寻路；连续失败则跳过当前航点 */
    vip.path = null; vip._wpTargetIdx = -1; vip._pathCD = 0; vip._stuckT = 0;
    st._vipRecoverN = (st._vipRecoverN || 0) + 1;
    if (st._vipRecoverN >= 3 && wp && Array.isArray(wps) && wpIdx < wps.length - 1) {
      st.wpIdx = wpIdx + 1;
      st._vipRecoverN = 0;
      vip._wpTargetIdx = -1; vip._pathCD = 0; vip.path = null;
      if (st.tel && st.tel.vip) st.tel.vip.stuckSkips = (st.tel.vip.stuckSkips || 0) + 1;
      if (G && !G.simMode && ctx.banner) ctx.banner('博士航点受阻，已自动改道前往下一舱！', 2.6);
    }
    return false;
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

  /* 最近一次 init/tick 的 ctx（供 game.js 直接调用 absorbMedShield 时播放提示/音效） */
  let _lastCtx = null;

  function escortCfgOf(G) {
    return (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.escort) || {};
  }

  /* 受击减速（方案 B · 2026-12-28 修订）：每次博士本体实际扣血都刷新减速时长为 3.0s，
     并叠加 1 层（上限 3 层：-10% / -20% / -30%）；不再「3 秒到点清零后重新叠层」，
     只有连续 3 秒未再受击时倒计时才归零、清空层数并恢复 100% 移速 */
  function noteVipHitSlow(G, vip) {
    if (!G || G.extMode !== 'escort' || !vip || !vip._isVip) return;
    const cfg = escortCfgOf(G);
    const maxSt = cfg.vipHitSlowMaxStacks != null ? cfg.vipHitSlowMaxStacks : 3;
    const maxDur = cfg.vipHitSlowMaxDurSec != null ? cfg.vipHitSlowMaxDurSec : 3.0;
    vip._vipSlowT = maxDur;
    vip._vipSlowStacks = Math.min(maxSt, (vip._vipSlowStacks || 0) + 1);
  }

  /* 博士受击记录（2026-12-31）：记录"谁打的 + 受击瞬间从博士指向攻击者的方位"，
     供 ADS 受击还击（与 ADS 同冷却规则、独立计时）使用；不写精确追踪坐标。 */
  function noteVipHitBy(G, vip, attacker) {
    if (!G || G.extMode !== 'escort' || !vip || !vip._isVip || !attacker) return;
    if (attacker.alien === vip.alien) return;
    vip._vipHurtClue = {
      ang: Math.atan2(attacker.y - vip.y, attacker.x - vip.x),
      idx: attacker.i,
      t: (typeof G.playT === 'number' ? G.playT : 0)
    };
  }

  /* 护送模式受击统一通知（game.js 子弹 / 刀 + 本文件手雷爆炸调用）：
     - 博士中弹 → 记 ADS 受击还击线索；
     - 任意友方中弹 → 写入母底 SKBotAlert 线索环（护卫受袭还击的方位线索，带误差不写坐标）。 */
  function onUnitDamaged(ctx, victim, attacker, cause, incomingAng) {
    const G = ctx && ctx.G ? ctx.G : null;
    if (!G || !victim || !attacker || victim === attacker) return;
    if (victim.alien === attacker.alien) return;
    if (victim._isVip) noteVipHitBy(G, victim, attacker);
    const SA = global.SKBotAlert;
    if (SA && typeof SA.noteHit === 'function') {
      SA.noteHit(G, victim, attacker, cause || 'bullet', Number.isFinite(incomingAng) ? incomingAng : 0);
    }
  }

  /* ================= V4.3.3 博士分阶段血量（3000 血三段） ================= */
  function vipTierCfg(cfg) {
    const c = cfg || {};
    const th = (Array.isArray(c.vipTierThresholds) && c.vipTierThresholds.length >= 2) ? c.vipTierThresholds : [2000, 1000];
    return {
      t2: Number(th[0]) || 2000,
      t3: Number(th[1]) || 1000,
      adsCD2: c.vipTier2AdsCD != null ? c.vipTier2AdsCD : 7,
      speedAdd2: c.vipTier2SpeedAdd != null ? c.vipTier2SpeedAdd : 0.5,
      tenacity3: c.vipTier3Tenacity != null ? c.vipTier3Tenacity : 0.5,
      extraShots3: c.vipTier3AdsExtraShots != null ? c.vipTier3AdsExtraShots : 3,
      shieldHp: c.vipTierCrossShieldHp != null ? c.vipTierCrossShieldHp : 1000,
      shieldDecaySec: c.vipTierCrossShieldDecaySec != null ? c.vipTierCrossShieldDecaySec : 20
    };
  }

  /* 按当前 HP 推导档位：>t2 一档；(t3, t2] 二档；<=t3 三档（2000 已算二档，1000 已算三档） */
  function vipTierOf(hp, hpMax) {
    const cfg = (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.escort) || {};
    const tc = vipTierCfg(cfg);
    const h = Number.isFinite(hp) ? hp : (Number.isFinite(hpMax) ? hpMax : 3000);
    if (h > tc.t2) return 1;
    if (h > tc.t3) return 2;
    return 3;
  }

  function vipTierName(tier) {
    return tier >= 3 ? '三档' : (tier === 2 ? '二档' : '一档');
  }

  /* 档位同步入口：子弹 / 刀（game.js）与手雷 / 治疗 tick（本文件）在 HP 变化后统一调用。
     只在档位真正变化时触发：降档（tier 变大）= 受伤跨档；升档（tier 变小）= 治疗回血跨档。
     直接致死（已倒地/阵亡）只记录档位，不给无敌/冷却收益。 */
  function syncVipTier(G, vip, opts) {
    if (!G || G.extMode !== 'escort' || !vip || !vip._isVip) return null;
    const cfg = escortCfgOf(G);
    const tc = vipTierCfg(cfg);
    const hpMax = Math.max(1, vip._extHpMax || cfg.vipHp || 3000);
    const hp = Math.max(0, Math.min(hpMax, Number.isFinite(vip._extHp) ? vip._extHp : hpMax));
    const tier = vipTierOf(hp, hpMax);
    const prev = (vip._vipTier | 0) || 1;
    if (tier === prev) return null;
    vip._vipTier = tier;
    const alive = !!vip.alive && !vip.downed && hp > 0;
    if (!alive) return { from: prev, to: tier, down: tier > prev, dead: true };

    const ctx = _lastCtx;
    const down = tier > prev;
    const sim = !!G.simMode;
    const fxX = vip.x, fxY = vip.y;
    if (down) {
      /* 降档：ADS 冷却清零立即可用 + 1000 点跨档护盾（20 秒内均匀衰减，50 点/秒）+ 跨档特效（受击还击独立冷却同步清零） */
      vip._vipAdsCD = 0;
      vip._vipHurtCD = 0;
      if (tc.shieldHp > 0) {
        vip._vipTierShieldMax = tc.shieldHp;
        vip._vipTierShieldHp = tc.shieldHp;
        vip._vipTierShieldDecaySec = tc.shieldDecaySec > 0 ? tc.shieldDecaySec : 20;
      }
      vip._vipTierFxT = 0.75;
      vip._vipTierFxUp = false;
      if (G.fx) {
        G.fx.push({ type: 'tierBreak', x: fxX, y: fxY, t: 0.2, dur: 0.2, tier: tier, inner: true });
        G.fx.push({ type: 'tierBreak', x: fxX, y: fxY, t: 0.8, dur: 0.8, tier: tier });
        G.fx.push({ type: 'shield', x: fxX, y: fxY, t: 0.9, dur: 0.9 });
        if (tier >= 3) {
          G.fx.push({ type: 'shield', x: fxX, y: fxY, t: 0.75, dur: 0.75 });
          G.fx.push({ type: 'blood', x: fxX, y: fxY, t: 0.6, dur: 0.6, ang: 0 });
        }
      }
      if (G.modeState && G.modeState.tel && G.modeState.tel.vip) {
        G.modeState.tel.vip.tierBreaks = (G.modeState.tel.vip.tierBreaks || 0) + 1;
      }
      if (!sim) {
        const strong = tier >= 3;
        const nearMe = G.spectMode || (G.me && Math.hypot(G.me.x - fxX, G.me.y - fxY) <= 20);
        if (ctx) {
          if (ctx.pushDmgPopup) ctx.pushDmgPopup(vip, '跨档！', { crit: true, color: strong ? SKPal.red : SKPal.sand, dur: 1.05 });
          const _shTxt = '跨档护盾 ' + Math.round(tc.shieldHp) + '（' + Math.round(tc.shieldDecaySec) + 's 均匀衰减）';
          if (ctx.pushCombatFeedback) {
            ctx.pushCombatFeedback('hit', '博士跨档 → ' + vipTierName(tier) + '（ADS 冷却清零 · ' + _shTxt + '）', strong ? SKPal.red : SKPal.sand);
          }
          const tip = strong
            ? ('博士进入三档血线！韧性 ' + Math.round(tc.tenacity3 * 100) + '%（减速减半）· ADS 点射 +' + tc.extraShots3 + ' 发 · 冷却清零并 ' + _shTxt + '！')
            : ('博士进入二档血线！ADS 冷却 ' + tc.adsCD2 + 's · 移速 +' + tc.speedAdd2 + ' 米/秒 · 冷却清零并 ' + _shTxt + '！');
          if (ctx.banner) ctx.banner(tip, strong ? 3.0 : 2.2);
          if (ctx.toast && nearMe) ctx.toast(tip);
        }
        G._shakeDur = Math.max(G._shakeDur || 0, strong ? 0.26 : 0.2);
        G._shakeT = Math.max(G._shakeT || 0, strong ? 0.26 : 0.2);
        G._shakeMag = Math.max(G._shakeMag || 0, strong ? 6.2 : 4.8);
        if (ctx && ctx.SND) {
          if (ctx.SND.hit) {
            const vol = typeof ctx.SND.volAt === 'function' ? ctx.SND.volAt(fxX, fxY, 0.95) : 0.8;
            if (vol > 0.03) ctx.SND.hit(vol, true);
          }
          if (strong && ctx.SND.explosion) {
            const vol2 = typeof ctx.SND.volAt === 'function' ? ctx.SND.volAt(fxX, fxY, 0.6) : 0.5;
            if (vol2 > 0.03) ctx.SND.explosion(vol2);
          }
        }
      }
    } else {
      /* 升档（治疗回血）：低档收益（移速/韧性/额外弹数）由 moveSpeed 与 ADS 入口实时按档位读取，自动失效；
         不强行延长在途 ADS 冷却；重置 _vipTier 后再次被打回低档可重新触发跨档 */
      vip._vipTierFxT = 0.55;
      vip._vipTierFxUp = true;
      if (G.fx) {
        G.fx.push({ type: 'tierBreak', x: fxX, y: fxY, t: 0.6, dur: 0.6, tier: tier, up: true });
        G.fx.push({ type: 'shield', x: fxX, y: fxY, t: 0.55, dur: 0.55 });
      }
      if (G.modeState && G.modeState.tel && G.modeState.tel.vip) {
        G.modeState.tel.vip.tierRises = (G.modeState.tel.vip.tierRises || 0) + 1;
      }
      if (!sim && ctx) {
        const txt = '博士回复至' + vipTierName(tier) + '（低档收益已移除）';
        if (ctx.pushDmgPopup) ctx.pushDmgPopup(vip, txt, { color: SKPal.greenBright, dur: 1.0 });
        if (ctx.toast && (G.spectMode || (G.me && Math.hypot(G.me.x - fxX, G.me.y - fxY) <= 20))) ctx.toast(txt);
      }
    }
    return { from: prev, to: tier, down: down, dead: false };
  }

  /* 破盾停治：立刻停止治疗、博士推进至下一航点，播放护盾破碎特效与提示 */
  function breakMedShield(G, vip, cfg) {
    const st = G && G.modeState;
    if (!st) return;
    if (!st.medHealing && st.medHealDone) return;
    const wps = st.wps || [];
    const wpIdx = Math.max(0, Math.min(wps.length - 1, st.wpIdx | 0));
    st.medShieldHp = 0;
    st.medHealing = false;
    st.medHealT = 0;
    st.medHealDone = true;
    st.medShieldBroken = true;
    if (st.tel && st.tel.heal) {
      st.tel.heal.interruptedHit++;
      st.tel.heal.gained += (st.medHealGained | 0);
    }
    st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
    if (vip) { vip._wpTargetIdx = -1; vip._pathCD = 0; }
    if (G.fx) {
      if (vip) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 1.1, dur: 1.1 });
      if (G.bots && G.bots.medbot && !G.medbotDead) {
        G.fx.push({ type: 'shield', x: G.bots.medbot.x, y: G.bots.medbot.y, t: 0.9, dur: 0.9 });
      }
    }
    if (!G.simMode && _lastCtx) {
      const shMax = cfg && cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200;
      const msg = '博士治疗护盾被击碎（' + shMax + ' 等效护盾归零）！治疗立刻中断，博士继续前往下一舱！';
      if (_lastCtx.banner) _lastCtx.banner(msg, 4.0);
      else if (_lastCtx.toast) _lastCtx.toast(msg);
      if (_lastCtx.SND && _lastCtx.SND.explosion) _lastCtx.SND.explosion(0.72);
    }
  }

  /* 200 等效治疗护盾吸收：st.medHealing 且 st.medShieldHp > 0 时，伏击方命中博士/医疗无人机的
     全部伤害（步枪、手枪、手雷爆炸）优先由 st.medShieldHp 吸收；只要护盾 > 0，博士不扣血、
     无人机不掉耐久且治疗不中断。护盾归零（破盾）立刻停治并推进下一航点，溢出伤害不再继续吸收。
     返回 { absorbed, hp, broken }。 */
  function absorbMedShield(G, dmg, src) {
    const st = G && G.modeState;
    if (!st || !st.medHealing || !((st.medShieldHp || 0) > 0)) return { absorbed: 0, hp: 0, broken: false };
    const vip = getVip(G);
    const cfg = escortCfgOf(G);
    const want = Math.max(0, Math.round(Number(dmg) || 0));
    const hpBefore = st.medShieldHp || 0;
    const take = Math.min(hpBefore, want);
    st.medShieldHp = Math.max(0, hpBefore - take);
    if (G.fx) {
      const fxX = (src && src.x != null) ? src.x : (vip ? vip.x : 0);
      const fxY = (src && src.y != null) ? src.y : (vip ? vip.y : 0);
      G.fx.push({ type: 'shield', x: fxX, y: fxY, t: 0.45, dur: 0.45 });
      if (vip) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.45, dur: 0.45 });
    }
    let broken = false;
    if (st.medShieldHp <= 0) {
      broken = true;
      st.medShieldHp = 0;
      if (!st.medShieldMax) st.medShieldMax = cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200;
      breakMedShield(G, vip, cfg);
    }
    return { absorbed: take, hp: st.medShieldHp, broken: broken };
  }

  /* 跨档护盾（替代旧 2 秒无敌）：降档瞬间获得 1000 点护盾，20 秒内均匀衰减（50 点/秒）。
     子弹 / 刀 / 手雷命中博士时优先由护盾吸收，溢出部分继续结算治疗护盾与本体；
     护盾被打空即碎（返回 broken），自然衰减也在 20 秒内线性归零。返回 { absorbed, hp, broken, remain }。 */
  function absorbVipTierShield(G, vip, dmg, src) {
    const want = Math.max(0, Number(dmg) || 0);
    if (!vip || !vip._isVip) return { absorbed: 0, hp: 0, broken: false, remain: want };
    const hp0 = Math.max(0, Number(vip._vipTierShieldHp) || 0);
    if (hp0 <= 0 || want <= 0) return { absorbed: 0, hp: hp0, broken: false, remain: want };
    const take = Math.min(hp0, want);
    const hpLeft = Math.max(0, hp0 - take);
    vip._vipTierShieldHp = hpLeft;
    if (G && G.fx) {
      const fxX = (src && src.x != null) ? src.x : vip.x;
      const fxY = (src && src.y != null) ? src.y : vip.y;
      G.fx.push({ type: 'shield', x: fxX, y: fxY, t: 0.45, dur: 0.45 });
    }
    const broken = hpLeft <= 1e-4;
    if (broken) vip._vipTierShieldMax = 0;
    return { absorbed: take, hp: hpLeft, broken: broken, remain: want - take };
  }

  function buildWaypoints(ctx, cfg) {
    const ids = (Array.isArray(cfg.waypoints) && cfg.waypoints.length)
      ? cfg.waypoints
      : ['bridge', 'warehouse', 'cam', 'transit', 'fun', 'armory', 'med', 'airlock', 'engine', 'ecosys', 'power', 'bridge'];
    const wps = [];
    for (let i = 0; i < ids.length; i++) {
      const rid = ids[i];
      const rm = ctx.roomById ? ctx.roomById(rid) : null;
      if (!rm || !rm.rect) continue;
      const sp = cfg.startPoint;
      const cx = (i === 0 && sp && sp.x != null && sp.y != null) ? sp.x : (rm.rect[0] + rm.rect[2] / 2);
      const cy = (i === 0 && sp && sp.x != null && sp.y != null) ? sp.y : (rm.rect[1] + rm.rect[3] / 2);
      let p = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
      /* 航点必须可站立且在主连通域内（避免把航点落在掩体边缘/口袋导致博士抵近时卡住） */
      const _geoW = global.SKGeo;
      if (_geoW && typeof _geoW.canStand === 'function' && !_geoW.canStand(p[0], p[1], 0.30)) {
        const offsW = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI];
        for (let rw = 0.6; rw <= 2.4 && !_geoW.canStand(p[0], p[1], 0.30); rw += 0.6) {
          for (let ow = 0; ow < offsW.length; ow++) {
            const nx = cx + Math.cos(offsW[ow]) * rw, ny = cy + Math.sin(offsW[ow]) * rw;
            if (ctx.free && !ctx.free(nx, ny)) continue;
            if (!_geoW.canStand(nx, ny, 0.30)) continue;
            if (rm && _geoW.inRoomMain && !_geoW.inRoomMain(rm, nx, ny, 0.30)) continue;
            p = [nx, ny];
            break;
          }
        }
      }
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
    /* 已抵达当前航点并进入巡检绕圈或医疗间治疗时，当前段视为已完成：
       避免博士绕圈/治疗移动导致 rem 增大、进度条反向回退 */
    const busyAtWp = (st.inspectT || 0) > 0 || !!st.medHealing;
    let curPart = segLen;
    if (!busyAtWp) {
      let rem = Math.hypot(curr.x - vip.x, curr.y - vip.y);
      if (vip.path && vip.path.length) {
        rem = Math.hypot(vip.path[0][0] - vip.x, vip.path[0][1] - vip.y) + pathLength(vip.path);
      }
      curPart = Math.max(0, Math.min(segLen, segLen - rem));
    }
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
        /* 复活/落点必须可站立，并落在房间主连通域（拒绝被掩体/墙围死的边缘口袋） */
        const _geo = global.SKGeo;
        if (_geo && typeof _geo.canStand === 'function' && !_geo.canStand(rx, ry, 0.32)) continue;
        if (_geo && typeof _geo.inRoomMain === 'function' && !_geo.inRoomMain(rm, rx, ry, 0.32)) continue;
        out.push([rx, ry]);
      }
    }
    return out;
  }

  /* 选中舱内确定安全的兜底点：优先主连通域锚点，其次 nearestFree */
  function safeFallbackInRoom(ctx, rm, cx, cy) {
    const geo = global.SKGeo;
    if (geo && rm && typeof geo.roomMainPoint === 'function') {
      const mp = geo.roomMainPoint(rm, 0.32);
      if (mp) return [mp[0], mp[1]];
    }
    const nf = ctx.nearestFree ? ctx.nearestFree(cx, cy) : [cx, cy];
    return [nf[0], nf[1]];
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
      else return safeFallbackInRoom(ctx, rm, cx, cy);
    }
    /* 优先外环分布，避免所有人挤在同一个中心点 */
    const ring = pool.filter(function (p) { return Math.hypot(p[0] - cx, p[1] - cy) >= radius * 0.4; });
    const choose = ring.length ? ring : pool;
    return choose[Math.floor(Math.random() * choose.length)];
  }

  /* 开局护卫小队环形/扇形散开：以博士为圆心逐环逐扇区取点，
     每个候选必须 pointInRoom + ctx.free + SKGeo.canStand(x,y,0.30)，且与已落位成员间距 >= 1.2 米 */
  function pickEscortSquadPoint(ctx, rm, cx, cy, seq, total, used) {
    const usedArr = used || [];
    const geo = global.SKGeo;
    const START_ANG = -Math.PI / 2;
    const rings = [1.55, 2.25, 2.95, 3.65, 4.35, 5.0];
    function canStand(x, y) {
      if (!pointInRoom(rm, x, y)) return false;
      if (ctx.free && !ctx.free(x, y)) return false;
      if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) return false;
      if (geo && typeof geo.inRoomMain === 'function' && !geo.inRoomMain(rm, x, y, 0.30)) return false;
      return true;
    }
    const slots = Math.max(8, total || 10);
    for (let ri = 0; ri < rings.length; ri++) {
      const r = rings[ri];
      for (let k = 0; k < slots; k++) {
        const idx = ((seq || 0) + k) % slots;
        const ang = START_ANG + (idx / slots) * Math.PI * 2;
        const x = Math.round((cx + Math.cos(ang) * r) * 100) / 100;
        const y = Math.round((cy + Math.sin(ang) * r) * 100) / 100;
        if (!canStand(x, y)) continue;
        let ok = true;
        for (let u = 0; u < usedArr.length; u++) {
          if (Math.hypot(x - usedArr[u][0], y - usedArr[u][1]) < 1.2) { ok = false; break; }
        }
        if (ok) return [x, y];
      }
    }
    const fb = pickSpreadPoint(ctx, rm, cx, cy, 6.0, usedArr, 1.2);
    if (fb && canStand(fb[0], fb[1])) return fb;
    return safeFallbackInRoom(ctx, rm, cx, cy);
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
      const nf = safeFallbackInRoom(ctx, rm0, cx, cy);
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
    a._respawnNoFire = true; /* V4.7：刚复活未开火前属于保护期，可按 B 立即换包 */
    if (G && G.modeState && G.modeState.tel && G.modeState.tel.respawn) {
      const _rt = G.modeState.tel.respawn;
      _rt.total++; _rt.byTeam[a.alien ? 'alien' : 'human']++;
    }
    a._pathCD = 0;
    /* 开局/每次复活：按最新出战背包补满主副武器弹药（V4.7 复活换背包：resetCredits:false 不清积分） */
    if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
      global.SKWeaponEcon.initAgent(G, a, { resetCredits: false });
    }
    a._nadeCharge = null;
    a._escNadeSlowT = 0;
    a._knockT = 0; a._knockVx = 0; a._knockVy = 0;
    a._escDuty = null; a._auraHealT = 0; a._auraHealAcc = 0;
    /* 2026-12-31：复活清空受袭还击状态，避免沿用上一轮线索 */
    if (global.SKBotAlert && global.SKBotAlert.clear) global.SKBotAlert.clear(a);
    a._alertSeenSeq = null;
    /* 2026-12-31：复活后清空旧攻防走位缓存，避免沿用上一轮/上一位置的堵截或防区槽位 */
    a._whSpot = null; a._whSwitch = false; a._whStillT = 0; a._whCD = 0; a._whForVip = null; a._whRoomWas = null;
    a._defSpot = null; a._ambSlotPt = null; a._ambStandT = 0; a._ambFlankFlip = 0;
    if (G && G.modeState) { G.modeState._defSig = null; G.modeState._defTickAt = null; }
    a._reserveRegenT = a.alien
      ? (cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 3.0)
      : (cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0);
    const gHp = cfg.guardHp != null ? cfg.guardHp : 100;
    const aHp = cfg.ambushHp != null ? cfg.ambushHp : 100;
    const ambNadeStart = cfg.ambushNadeStart != null ? cfg.ambushNadeStart : 1;
    const ambNadeRegen = cfg.ambushNadeRegenSec != null ? cfg.ambushNadeRegenSec : 4.0;
    if (!a.alien) {
      a._extHp = gHp;
      a._extHpMax = gHp;
      a._extShield = 0;
      a.medkit = cfg.medStart != null ? cfg.medStart : 1;
      a.knife = 0;
      a.knifeCD = 0;
      a._activeSlot = 1;
      a._throwType = null;
      a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
      a._ctrlNades = 0;
      a._nadeAmmo = 0;
      a._nadeRegenT = 0;
    } else {
      a._extHp = aHp;
      a._extHpMax = aHp;
      a._extShield = 0;
      /* 伏击方取消出刀：knife 恒为 0，改用自带手雷（每 4 秒恢复 1 颗，上限 2 颗；1 颗即可投掷） */
      a.knife = 0;
      a.knifeCD = 0;
      a.medkit = 0;
      a._pipeCD = 0;
      a._activeSlot = 1;
      a._throwType = 'grenade';
      a._throwBag = { grenade: ambNadeStart, molotov: 0, smoke: 0 };
      a._ctrlNades = ambNadeStart;
      a._nadeAmmo = ambNadeStart;
      a._nadeRegenT = ambNadeRegen;
    }
    /* 全模式统一复活保护：重生后 1 秒内免疫一切伤害（与 SKSanity.RESPAWN_PROTECT_SEC 对齐） */
    const rpSec = (cfg.respawnInvulnSec != null) ? cfg.respawnInvulnSec : 1.5;
    if (rpSec > 0) a._extInvulnT = Math.max(a._extInvulnT || 0, rpSec);
    if (G && G.fx && rpSec > 0) {
      G.fx.push({ type: 'shield', x: a.x, y: a.y, t: rpSec, dur: rpSec });
    }
    if (G && !G.simMode && !G.spectMode && a === G.me && ctx.toast) {
      ctx.toast('已重生返回战场！' + (rpSec > 0 ? ('（' + rpSec.toFixed(1) + 's 复活保护）') : ''));
    }
  }

  /* ---------------- 伏击方自带手雷（复用 control 美术资产与爆炸逻辑） ---------------- */
  /* 线段与墙段集合相交（投掷物外轮廓墙截断用） */
  function _escortSegHitsWalls(x1, y1, x2, y2, walls) {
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
  function launchEscortGrenade(ctx, a, tx, ty) {
    const G = ctx && ctx.G;
    const st = G && G.modeState;
    if (!st || !a || !a.alien || !a.alive || a.downed || a.detained) return false;
    const bag = a._throwBag || {};
    if ((bag.grenade | 0) <= 0) return false;
    const rawAng = Math.atan2(ty - a.y, tx - a.x);
    /* 投掷距离上限 11.5 米（与 AI_PROFILES.escort.ambush.nadeMaxDist 一致），沿途墙体/关门截断 */
    const rawDist = Math.min(11.5, Math.max(1.2, Math.hypot(tx - a.x, ty - a.y)));
    const steps = Math.max(4, Math.ceil(rawDist / 0.35));
    let gx = a.x, gy = a.y;
    const _M = ctx && ctx.M;
    const _crossInner = !!(_M && _M.throwablesCrossInternalWalls === true);
    const _outerWalls = (_crossInner && _M && Array.isArray(_M.outerWalls)) ? _M.outerWalls : null;
    for (let i = 1; i <= steps; i++) {
      const nx = a.x + Math.cos(rawAng) * (rawDist * (i / steps));
      const ny = a.y + Math.sin(rawAng) * (rawDist * (i / steps));
      if (ctx.doorBlockedSegment && ctx.doorBlockedSegment(gx, gy, nx, ny)) break;
      if (_crossInner) {
        /* 二图：内部隔墙/高掩体可被高抛越过，只被外船壳墙截断 */
        if (_outerWalls && _escortSegHitsWalls(gx, gy, nx, ny, _outerWalls)) break;
      } else if (ctx.free && !ctx.free(nx, ny)) {
        break;
      }
      gx = nx; gy = ny;
    }
    if (_crossInner && ctx.free && !ctx.free(gx, gy)) {
      /* 落点不在合法可站立区域：沿射线回退到最近合法 free 点 */
      const curD = Math.hypot(gx - a.x, gy - a.y);
      for (let bs = curD; bs >= 0; bs -= 0.2) {
        const bx = Math.round((a.x + Math.cos(rawAng) * bs) * 1000) / 1000;
        const by = Math.round((a.y + Math.sin(rawAng) * bs) * 1000) / 1000;
        if (ctx.free(bx, by)) { gx = bx; gy = by; break; }
      }
    }
    bag.grenade = (bag.grenade | 0) - 1;
    a._ctrlNades = bag.grenade;
    a._nadeAmmo = bag.grenade;
    const th = (global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.grenade) || {};
    const flightDur = th.flightSec || 0.42;
    const fuseSec = th.fuseSec != null ? th.fuseSec : 1.25;
    st.grenades = st.grenades || [];
    st.grenades.push({
      owner: a.i,
      alien: true,
      tType: 'grenade',
      sx: a.x, sy: a.y,
      x: a.x, y: a.y,
      tx: gx, ty: gy,
      phase: 'flight',
      t: 0,
      dur: flightDur,
      arcH: 1.55,
      flightT: 0,
      flightDur: flightDur,
      fuseT: fuseSec,
      fuseMax: fuseSec
    });
    if (st.tel) st.tel.ambushNadesThrown = (st.tel.ambushNadesThrown || 0) + 1;
    if (ctx.SND && ctx.SND.interact) ctx.SND.interact();
    return true;
  }

  function tickEscortThrowables(ctx, st, dt) {
    const G = ctx.G;
    if (!st) return;
    const cfg = getCfg(ctx);
    const nadeKnockDist = cfg.nadeKnockDist != null ? cfg.nadeKnockDist : 1.2;
    const nadeKnockDur = cfg.nadeKnockDur != null ? cfg.nadeKnockDur : 0.22;
    const nadeSlowSec = cfg.nadeSlowSec != null ? cfg.nadeSlowSec : 2.0;
    st.nadeBlasts = st.nadeBlasts || [];
    for (let bi = st.nadeBlasts.length - 1; bi >= 0; bi--) {
      st.nadeBlasts[bi].t -= dt;
      if (st.nadeBlasts[bi].t <= 0) st.nadeBlasts.splice(bi, 1);
    }
    st.grenades = st.grenades || [];
    const th = (global.SKSanity && global.SKSanity.THROWABLES && global.SKSanity.THROWABLES.grenade) || {};
    const rad = th.radius || 2.5;
    /* 与 control 手雷同源伤害字段（innerR/innerDmg/outerDmg）：≤innerR(1.0) 格满伤 68，1.0~2.5 米线性衰减到 34 */
    const innerR = th.innerR != null ? th.innerR : 1.0;
    const innerDmg = th.innerDmg != null ? th.innerDmg : 68;
    const outerDmg = th.outerDmg != null ? th.outerDmg : 34;
    function nadeDmgAt(dist) {
      if (dist <= innerR) return innerDmg;
      const fallFrac = Math.max(0, Math.min(1, (dist - innerR) / Math.max(0.1, rad - innerR)));
      return Math.max(1, Math.round(innerDmg - (innerDmg - outerDmg) * fallFrac));
    }
    for (let gi = st.grenades.length - 1; gi >= 0; gi--) {
      const gr = st.grenades[gi];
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
        const ownerA = G.agents[gr.owner];
        const isMeOwner = !!(ownerA && !G.spectMode && ownerA === G.me);
        const txB = gr.tx, tyB = gr.ty;
        st.nadeBlasts.push({ x: txB, y: tyB, r: rad, innerR: innerR, t: 0.65, dur: 0.65, alien: !!gr.alien });
        if (G.fx) G.fx.push({ type: 'impact', x: txB, y: tyB, t: 0.5, dur: 0.5 });
        /* 爆炸音效（按距玩家距离衰减，避免全图乱响） */
        if (!G.simMode && ctx.SND) {
          if (ctx.SND.explosion) {
            const ev = ctx.SND.volAt ? ctx.SND.volAt(txB, tyB, 1.0, 22) : 0.85;
            if (ev > 0.03) ctx.SND.explosion(ev);
          }
        }
        if (!G.simMode && G.me && !G.spectMode) {
          const dMe = Math.hypot(G.me.x - txB, G.me.y - tyB);
          if (dMe <= 10) {
            const sAtt = Math.max(0.25, 1 - dMe / 10);
            G._shakeT = Math.max(G._shakeT || 0, 0.22 * sAtt);
            G._shakeDur = Math.max(G._shakeDur || 0.22, 0.22 * sAtt);
            G._shakeMag = Math.max(G._shakeMag || 0, 4.5 * sAtt);
          }
        }

        /* 本轮爆炸的玩家伤害/护盾反馈汇总（用于浮动数字之外的命中提示、准星反馈、toast） */
        let myHitN = 0, myKillN = 0, myDealtSum = 0, myShieldSum = 0, myPtsSum = 0;
        let vipDmg = 0, vipShieldAbs = 0, vipHpAfter = null, vipShieldAfter = null, vipKilled = false;
        const otherNames = [];

        for (let vi = 0; vi < G.agents.length; vi++) {
          const tg = G.agents[vi];
          if (!tg || !tg.alive || tg.downed || tg.detained) continue;
          if (!!tg.alien === !!gr.alien) continue;
          if ((!G.spectMode && tg === G.me && G.dev) || (tg._extInvulnT || 0) > 0) continue;
          const dist = Math.hypot(tg.x - txB, tg.y - tyB);
          if (dist > rad) continue;
          /* 跨隔墙抛雷地图：爆炸伤害仍按真实墙体/高掩体遮挡，只在落点所在侧生效 */
          if (ctx.M && ctx.M.throwablesCrossInternalWalls === true && ctx.losNow && !ctx.losNow(txB, tyB, tg.x, tg.y)) continue;

          let dmg = nadeDmgAt(dist);
          const hitAng = Math.atan2(tg.y - tyB, tg.x - txB);
          /* 2026-12-31：手雷命中同样记受袭线索（守卫/博士都会知道火力来自投掷者方位；护盾吸收也记） */
          if (ownerA && tg.alien !== ownerA.alien) {
            onUnitDamaged(ctx, tg, ownerA, 'grenade', Math.atan2(tg.y - ownerA.y, tg.x - ownerA.x));
          }
          /* V4.3.1（仅 Map 2 护送）：手雷命中附加 50% 减速；击退仅对护卫生效，博士免疫手雷击退 */
          tg._escNadeSlowT = Math.max(tg._escNadeSlowT || 0, nadeSlowSec);
          if (!tg._isVip && ctx.applyKnockback) ctx.applyKnockback(tg, hitAng, nadeKnockDist, nadeKnockDur);

          /* 治疗 200 护盾吸收（优先于跨档护盾）：青色护盾伤害浮动数字 + 护盾受击反馈 */
          if (tg._isVip && st.medHealing && (st.medShieldHp || 0) > 0) {
            const shRes = absorbMedShield(G, dmg, { source: 'grenade', attacker: ownerA, x: txB, y: tyB });
            if (shRes && shRes.absorbed > 0) {
              if (ctx.noteDmgAbsorbed) ctx.noteDmgAbsorbed(ownerA, tg, shRes.absorbed);
              if (ctx.pushDmgPopup) ctx.pushDmgPopup(tg, shRes.absorbed, { color: SKPal.n150, dur: 0.85 });
              if (!G.simMode && ctx.SND && ctx.SND.hit && ctx.SND.volAt) {
                const hv = ctx.SND.volAt(tg.x, tg.y, 0.8, 20);
                if (hv > 0.03) ctx.SND.hit(hv, true);
              }
              myShieldSum += shRes.absorbed;
              vipShieldAbs += shRes.absorbed;
              vipShieldAfter = Math.max(0, shRes.hp | 0);
              continue;
            }
          }

          /* 跨档护盾（1000 点 / 20s 均匀衰减，替代旧 2s 无敌）：在治疗护盾之后吸收手雷伤害，溢出继续结算本体 */
          if (tg._isVip && (tg._vipTierShieldHp || 0) > 0) {
            const tsRes = absorbVipTierShield(G, tg, dmg, { source: 'grenade', attacker: ownerA, x: txB, y: tyB });
            if (tsRes && tsRes.absorbed > 0) {
              if (ctx.noteDmgAbsorbed) ctx.noteDmgAbsorbed(ownerA, tg, tsRes.absorbed);
              dmg = Math.max(0, tsRes.remain || 0);
              if (ctx.pushDmgPopup) ctx.pushDmgPopup(tg, tsRes.absorbed, { color: SKPal.n150, dur: 0.85 });
              if (!G.simMode && ctx.SND && ctx.SND.hit && ctx.SND.volAt) {
                const hv2 = ctx.SND.volAt(tg.x, tg.y, 0.8, 20);
                if (hv2 > 0.03) ctx.SND.hit(hv2, true);
              }
              myShieldSum += tsRes.absorbed;
              vipShieldAbs += tsRes.absorbed;
              vipShieldAfter = Math.max(0, Math.ceil(tsRes.hp));
              if (dmg <= 0) continue;
            }
          }

          const hpMaxT = tg._extHpMax || 100;
          const hRes = global.SKSanity.hpDamage(tg._extHp == null ? hpMaxT : tg._extHp, dmg, hpMaxT);
          tg._extHp = hRes.hp;
          /* V4.3.3 分阶段血量：手雷伤害后统一同步档位（直接致死不触发跨档收益） */
          if (tg._isVip) syncVipTier(G, tg, { fromDamage: true });
          /* 手雷的 50% 减速由 _escNadeSlowT 统一承载（不再叠加受击层数减速，保持雷伤减速精确 50%） */

          /* 计分与子弹统一：走 scoreDmgFor 分段计分，不再硬编码 /25 */
          if (ownerA && ctx.noteDmgDealt) ctx.noteDmgDealt(ownerA, tg, hRes.dealt);
          const pts = (ownerA && ctx.scoreDmgFor) ? ctx.scoreDmgFor(ownerA, tg, hRes.dealt) : Math.max(1, Math.round(hRes.dealt / 25));
          if (ownerA && ctx.addStat) ctx.addStat(ownerA, pts, 'dmg', hRes.dealt);
          if (ownerA && ctx.recordAssistDmg) ctx.recordAssistDmg(ownerA, tg);

          /* 浮动伤害数字 + 受击闪白/血量跳动/轻微击退/玩家被炸方向指示 */
          if (ctx.triggerHitFeedback) {
            if (hRes.dead) ctx.triggerHitFeedback(tg, hitAng, { lethal: true, dmg: Math.max(1, hRes.dealt), knockDist: tg._isVip ? 0 : undefined, knockDur: tg._isVip ? 0 : undefined });
            else ctx.triggerHitFeedback(tg, hitAng, { dmg: hRes.dealt, knockDist: tg._isVip ? 0 : 0.16, knockDur: tg._isVip ? 0 : 0.12, muteSnd: true });
          } else if (ctx.pushDmgPopup) {
            ctx.pushDmgPopup(tg, hRes.dealt, { color: SKPal.redBright });
          }
          /* triggerHitFeedback 会写入较小常规击退，这里覆盖为手雷专用击退（博士免疫） */
          if (!tg._isVip && ctx.applyKnockback) ctx.applyKnockback(tg, hitAng, nadeKnockDist, nadeKnockDur);
          if (G.fx) G.fx.push({ type: 'blood', x: tg.x, y: tg.y, t: 0.55, dur: 0.55 });

          /* 受害者本人（玩家被敌方手雷炸中）的即时提示 */
          if (!G.simMode && !G.spectMode && tg === G.me && ctx.toast && !hRes.dead) {
            ctx.toast('被手雷炸伤 -' + hRes.dealt + '！剩余血量 ' + tg._extHp + '/' + hpMaxT);
          }

          myHitN++;
          myDealtSum += hRes.dealt;
          myPtsSum += (pts || 0);
          if (tg._isVip) {
            vipDmg += hRes.dealt;
            vipHpAfter = tg._extHp;
            if (hRes.dead) vipKilled = true;
          } else {
            otherNames.push((tg._isVip ? '博士' : (tg.name || '目标')));
          }

          if (hRes.dead) {
            tg.downed = true;
            tg.downAt = G.t;
            tg.deathCause = 'grenade';
            tg.woundCause = 'grenade';
            tg.killedBy = ownerA ? ownerA.i : null;
            const kPts = (ownerA && ctx.scoreKillFor) ? ctx.scoreKillFor(ownerA, tg) : 10;
            if (ownerA && ctx.addStat) ctx.addStat(ownerA, kPts, 'k', 1);
            if (ctx.addStat) ctx.addStat(tg, 0, 'd', 1);
            if (ownerA && ctx.pushKillFeed) ctx.pushKillFeed(ownerA, tg, 'grenade', pts + kPts);
            if (ctx.grantAssists) ctx.grantAssists(tg, ownerA);
            myKillN++;
            myPtsSum += (kPts || 0);
            if (tg._isVip) st.vipDead = true;
            else tg._respawnT = 5.5;
          }
        }

        /* 手雷爆炸波及医疗无人机：治疗护盾期间优先由护盾吸收（不掉耐久，也弹护盾数字），无护盾时正常扣耐久 */
        if (gr.alien && G.bots && G.bots.medbot && !G.medbotDead && !(G.botProtected && G.botProtected.medbot)) {
          const mb = G.bots.medbot;
          const dMb = Math.hypot(mb.x - txB, mb.y - tyB);
          /* 本轮爆炸若已通过博士结算过共享护盾（vipShieldAbs > 0），跳过对医疗无人机的二次吸盾与同帧扣耐久，
             确保一颗手雷对博士+无人机共享的 200 护盾只造成一次伤害 */
          if (dMb <= rad && !(vipShieldAbs > 0)) {
            const dmgB = nadeDmgAt(dMb);
            let absorbedB = 0;
            if (st.medHealing && (st.medShieldHp || 0) > 0) {
              const shB = absorbMedShield(G, dmgB, { source: 'grenade', attacker: ownerA, onBot: true, x: mb.x, y: mb.y });
              absorbedB = (shB && shB.absorbed) || 0;
              if (absorbedB > 0) {
                if (ctx.pushDmgPopup) ctx.pushDmgPopup({ x: mb.x, y: mb.y }, absorbedB, { color: SKPal.n150, dur: 0.8 });
                myShieldSum += absorbedB;
              }
            }
            if (absorbedB <= 0 && ownerA && ctx.damageBot) {
              ctx.damageBot('medbot', ownerA, 'grenade', dmgB);
              if (ctx.pushDmgPopup) ctx.pushDmgPopup({ x: mb.x, y: mb.y }, '命中', { color: SKPal.sandBright, dur: 0.6 });
              myHitN++;
            }
          }
        }

        /* 玩家投出的手雷命中反馈：仅在真实命中或护盾吸伤时亮准星 X 叉标（扔空雷不闪标）+ 顶部播报 + 底部 toast 汇总 */
        if (isMeOwner && !G.simMode) {
          if (myHitN > 0 || myShieldSum > 0) {
            G._hitMarkerT = Math.max(G._hitMarkerT || 0, 0.25);
            G._hitMarkerFalloff = false;
            G._hitMarkerHead = false;
            if (myKillN > 0) G._killMarkerT = Math.max(G._killMarkerT || 0, 0.45);
            const ptsTag = myPtsSum > 0 ? ('（+' + myPtsSum + ' 分）') : '';
            if (vipDmg > 0) {
              const hpTxt = vipKilled ? '（已击倒博士！）' : ('（博士剩 ' + (vipHpAfter != null ? vipHpAfter : 0) + '）');
              const extraTxt = otherNames.length ? (' · 波及 ' + otherNames.length + ' 名护卫') : '';
              if (ctx.pushCombatFeedback) {
                ctx.pushCombatFeedback(vipKilled ? 'kill' : 'hit',
                  (vipKilled ? '手雷击倒博士 -' : '手雷命中博士 -') + vipDmg + ptsTag + (vipKilled ? '' : hpTxt) + extraTxt, vipKilled ? SKPal.red : SKPal.sandBright);
              }
              if (ctx.toast) ctx.toast('手雷命中博士 -' + vipDmg + hpTxt + extraTxt);
            } else if (myHitN > 0) {
              const namesTxt = otherNames.slice(0, 2).join('、');
              if (ctx.pushCombatFeedback) {
                ctx.pushCombatFeedback(myKillN > 0 ? 'kill' : 'hit', '手雷命中 ' + namesTxt + (myHitN > 2 ? (' 等 ' + myHitN + ' 人') : '') + ' -' + myDealtSum + ptsTag, myKillN > 0 ? SKPal.red : SKPal.sandBright);
              }
              if (ctx.toast) ctx.toast('手雷造成 ' + myDealtSum + ' 伤害（' + myHitN + ' 人' + (myKillN > 0 ? (' · 击倒 ' + myKillN + ' 人') : '') + '）');
            } else if (myShieldSum > 0) {
              const shLeftTxt = (vipShieldAfter != null) ? ('（护盾剩 ' + vipShieldAfter + '）') : '';
              if (ctx.pushCombatFeedback) ctx.pushCombatFeedback('hit', '手雷被博士护盾挡下 -' + myShieldSum, SKPal.n150);
              if (ctx.toast) ctx.toast('手雷伤害被博士护盾吸收 -' + myShieldSum + shLeftTxt);
            }
          }
        }
        st.grenades.splice(gi, 1);
      }
    }
  }

  function onSlotKey(ctx, a, slotNum) {
    if (!a || a._isVip) return false;
    if (slotNum === 3 && a.alien) {
      const bag = a._throwBag || {};
      const left = bag.grenade | 0;
      a._throwType = 'grenade';
      a._ctrlNades = left;
      a._activeSlot = 3;
      if (a._nadeCharge) a._nadeCharge = null;
      if (ctx && ctx.G) ctx.G._fireHeld = false;
      return true;
    }
    if ((slotNum === 1 || slotNum === 2) && global.SKWeaponEcon && typeof global.SKWeaponEcon.switchSlot === 'function') {
      global.SKWeaponEcon.switchSlot(ctx && ctx.G, a, slotNum);
    }
    if (slotNum === 1 || slotNum === 2) {
      a._activeSlot = slotNum;
      if (a._nadeCharge) a._nadeCharge = null;
      if (ctx && ctx.G && a === ctx.G.me) ctx.G._fireHeld = false;
      return true;
    }
    /* 护卫方没有 [3] 手雷槽：3/4/5 键直接吞掉，避免 _activeSlot 落到空槽位导致无法 ADS/开火 */
    return true;
  }

  function onPrimaryDown(ctx, a) {
    if (!a || !a.alien || a._activeSlot !== 3) return false;
    return onAltDown(ctx, a);
  }

  function onPrimaryUp(ctx, a) {
    if (!a || !a._nadeCharge) return false;
    return onAltUp(ctx, a);
  }

  function onAltDown(ctx, me) {
    const G = ctx && ctx.G;
    const st = G && G.modeState;
    if (!st || !me || !me.alien || !me.alive || me.downed || me.detained) return false;
    const bag = me._throwBag || {};
    const left = bag.grenade | 0;
    if (left <= 0) {
      if (!G.spectMode && me === G.me && ctx.toast) {
        ctx.toast('手雷恢复中（还需 ' + Math.max(1, Math.ceil(me._nadeRegenT || 0)) + 's）');
      }
      return false;
    }
    me._throwType = 'grenade';
    me._ctrlNades = left;
    me._nadeCharge = { t: 0, tType: 'grenade' };
    return true;
  }

  function onAltUp(ctx, me) {
    const G = ctx && ctx.G;
    if (!me || !me._nadeCharge) return false;
    me._nadeCharge = null;
    if (!me.alien || !me.alive || me.downed || me.detained) return false;
    const tx = (G.aimX != null) ? G.aimX : (me.x + Math.cos(me._faceAng || 0) * 5.5);
    const ty = (G.aimY != null) ? G.aimY : (me.y + Math.sin(me._faceAng || 0) * 5.5);
    const ok = launchEscortGrenade(ctx, me, tx, ty);
    if (ok) {
      const left = (me._throwBag && (me._throwBag.grenade | 0)) || 0;
      /* 投出后消耗 1 颗：耗尽则自动切回 [1] 步枪，仍有剩余则留在 [3] 手雷槽 */
      if (left <= 0) {
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.switchSlot === 'function') {
          global.SKWeaponEcon.switchSlot(G, me, 1);
        }
        me._activeSlot = 1;
        me._weaponSlot = 1;
        if (me === G.me) G._fireHeld = false;
        if (!G.simMode && !G.spectMode && me === G.me && ctx.toast) {
          ctx.toast('手雷已耗尽 · 自动切回 [1] 步枪');
        }
      }
    }
    return ok;
  }

  /* ================= 远程化 AI 公共工具（护卫 / 伏击共用） ================= */

  /* 手雷威胁检测：伏击方尚未引爆（飞行中 flight / 落地待爆 fuse）的手雷，当前位置或落点 ≤ radius 格 */
  function findGuardNadeThreat(G, a, radius) {
    const st = G && G.modeState;
    if (!st || !Array.isArray(st.grenades) || !st.grenades.length) return null;
    let best = null, bd = radius;
    for (let i = 0; i < st.grenades.length; i++) {
      const g = st.grenades[i];
      if (!g || !g.alien || g.detonated) continue;
      if (g.phase !== 'flight' && g.phase !== 'fuse') continue;
      const cx = g.x != null ? g.x : g.tx;
      const cy = g.y != null ? g.y : g.ty;
      const tx = g.tx != null ? g.tx : cx;
      const ty = g.ty != null ? g.ty : cy;
      const dCur = Math.hypot(cx - a.x, cy - a.y);
      const dTgt = Math.hypot(tx - a.x, ty - a.y);
      const d = Math.min(dCur, dTgt);
      if (d <= bd) { bd = d; best = { g: g, x: tx, y: ty, cx: cx, cy: cy, dist: d }; }
    }
    return best;
  }

  /* 沿指定方向（带角度偏转兜底）找最近的可行走撤离点 */
  function pickEscapePoint(ctx, a, dirAng, wantDist, offs) {
    if (!a) return null;
    const list = offs || [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.6, -1.6];
    for (let i = 0; i < list.length; i++) {
      const ang = dirAng + list[i];
      const nx = a.x + Math.cos(ang) * wantDist;
      const ny = a.y + Math.sin(ang) * wantDist;
      if (!ctx.free || ctx.free(nx, ny)) return [nx, ny];
      if (ctx.nearestFree) {
        const nf = ctx.nearestFree(nx, ny);
        if (nf && Math.hypot(nf[0] - a.x, nf[1] - a.y) >= 0.8) return [nf[0], nf[1]];
      }
    }
    return null;
  }

  /* 护送模式子体开火包装：仅保留本模式射程/可见性/烟雾前置，
     背身延迟 + 首次反应 + 三档平等射速 + 武器状态管理 + 开火全部委托母体 SKBotBase.engage */
  function aiBurstFire(ctx, a, tgt, dist, prof, fireRange) {
    if (!tgt || !tgt.alive || tgt.downed || !ctx.fireShot) return false;
    const B = global.SKBotBase;
    if (!B || typeof B.engage !== 'function') return false;
    const fRange = fireRange != null ? fireRange : (prof && prof.fireRangeLit != null ? prof.fireRangeLit : 10.5);
    if (dist > fRange) return false;
    if (ctx.losNow && !ctx.losNow(a.x, a.y, tgt.x, tgt.y)) return false;
    if (B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, tgt.x, tgt.y, null, ctx.M)) return false;
    if (ctx.smokeBlocks && ctx.smokeBlocks(a.x, a.y, tgt.x, tgt.y)) return false;
    return B.engage(ctx, a, tgt, dist, {
      allowKnife: false, fireRange: fRange, rangedMax: fRange,
      fireCD: 0.125, dt: undefined
    }) === 'shot';
  }

  /* 护送模式子体打机器人包装：统一委托母体 SKBotBase.engageBot（背身/反应/难度/特效/弹药同源） */
  function aiBurstFireBot(ctx, a, kind, bp, dist, prof, fireRange) {
    const B = global.SKBotBase;
    if (!B || typeof B.engageBot !== 'function') return false;
    const fRange = fireRange != null ? fireRange : (prof && prof.botRangeMax != null ? prof.botRangeMax : 11.0);
    if (dist > fRange) return false;
    if (ctx.losNow && !ctx.losNow(a.x, a.y, bp.x, bp.y)) return false;
    return B.engageBot(ctx, a, kind, bp, dist, { fireRange: fRange, dt: undefined });
  }

  /* 伏击方管道位移（沿用原护送管道落点与计分逻辑） */
  function ambushUsePipe(ctx, G, a, target, cfg, ap, anchorDist) {
    const B = global.SKBotBase;
    if (!a || !target || !B || (a._pipeCD || 0) > 0) return false;
    const pipe = B.pickBestPipe(ctx, a, target, anchorDist != null ? anchorDist : 3.5, ap.pipeMinGain != null ? ap.pipeMinGain : 3.0);
    if (!pipe) return false;
    a.x = pipe.x;
    a.y = pipe.y;
    a.path = null;
    a.moving = false;
    a._pipeCD = cfg.ambushPipeCD != null ? cfg.ambushPipeCD : 25;
    if (G.modeState && G.modeState.tel && G.modeState.tel.pipe) G.modeState.tel.pipe.byTeam[a.alien ? 'alien' : 'human']++;
    a.pipeRushT = 0;
    if (G.fx) G.fx.push({ type: 'pipefx', x: pipe.x, y: pipe.y, t: 0.8, dur: 0.8 });
    return true;
  }

  /* 残血撤退专用管道脱离：选「附近（≤12 米）」且出口落在安全圈（距威胁 safeDist ~ safeDist+6 米）的管道点，
     避免把伏击方传送到半船之外导致再也不接敌 */
  function ambushEscapePipe(ctx, G, a, threat, cfg, ap, safeDist) {
    const pipes = (ctx.M && ctx.M.pipes) ? ctx.M.pipes : [];
    if (!a || !threat || !pipes.length || (a._pipeCD || 0) > 0) return false;
    const threatD = Math.hypot(threat.x - a.x, threat.y - a.y);
    const safeR = safeDist != null ? safeDist : 11.0;
    let best = null, bestSc = -1e9;
    for (let i = 0; i < pipes.length; i++) {
      const p = pipes[i];
      if (!p) continue;
      const dA = Math.hypot(p.x - a.x, p.y - a.y);
      if (dA > 12.0) continue; /* 附近的管道口 */
      const dNew = Math.hypot(p.x - threat.x, p.y - threat.y);
      /* 出口必须比当前位置离威胁更远至少 3 米，且落在合理安全圈带内 */
      if (dNew < Math.max(threatD + 3.0, safeR)) continue;
      if (dNew > safeR + 8.0) continue;
      const sc = -(Math.abs(dNew - (safeR + 2.0)) * 2.0) - dA * 0.5;
      if (sc > bestSc) { bestSc = sc; best = p; }
    }
    if (!best) return false;
    a.x = best.x;
    a.y = best.y;
    a.path = null;
    a.moving = false;
    a._pipeCD = cfg.ambushPipeCD != null ? cfg.ambushPipeCD : 25;
    if (G.modeState && G.modeState.tel && G.modeState.tel.pipe) G.modeState.tel.pipe.byTeam[a.alien ? 'alien' : 'human']++;
    a.pipeRushT = 0;
    if (G.fx) G.fx.push({ type: 'pipefx', x: best.x, y: best.y, t: 0.8, dur: 0.8 });
    return true;
  }

  /* 残血撤退撤离点评分：最大化「离最近敌方的最小距离」+「拉断最近威胁视线」奖励 - 移动距离惩罚，避免撞向其它敌人 */
  function pickRetreatEscapePoint(ctx, G, a, threat, safeDist) {
    const cands = [];
    const offs = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4];
    const baseAng = threat ? Math.atan2(a.y - threat.y, a.x - threat.x) : Math.random() * Math.PI * 2;
    for (let oi = 0; oi < offs.length; oi++) {
      for (let di = 0; di < 2; di++) {
        const dist = di === 0 ? 4.5 : 8.0;
        const ang = baseAng + offs[oi];
        cands.push([a.x + Math.cos(ang) * dist, a.y + Math.sin(ang) * dist, dist]);
      }
    }
    let bestPt = null, bestSc = -1e9;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (ctx.free && !ctx.free(c[0], c[1])) continue;
      let minEnemyD = 999;
      for (let j = 0; j < G.agents.length; j++) {
        const e = G.agents[j];
        if (!e || e.alien || !e.alive || e.downed || e.detained) continue;
        const d = Math.hypot(e.x - c[0], e.y - c[1]);
        if (d < minEnemyD) minEnemyD = d;
      }
      const losBreak = (!threat || !ctx.losNow || !ctx.losNow(c[0], c[1], threat.x, threat.y)) ? 5.0 : 0;
      const minCap = Math.min(minEnemyD, safeDist + 4.0);
      const sc = minCap * 2.0 + losBreak - c[2] * 0.2;
      if (sc > bestSc) { bestSc = sc; bestPt = [c[0], c[1]]; }
    }
    if (bestPt) return bestPt;
    return threat ? pickEscapePoint(ctx, a, Math.atan2(a.y - threat.y, a.x - threat.x), 5.0) : null;
  }

  /* 伏击方手雷策略（复用 launchEscortGrenade 投掷/引信/爆炸）：
     投掷距离 4.5~11.5 米、单 AI 间隔 nadeCD（默认 2.0s），按优先级命中高价值时机 */
  function aiAmbushTryGrenade(ctx, G, a, vip, prof) {
    const st = G && G.modeState;
    if (!st || !a || !a.alien || !a.alive || a.downed || a.detained) return false;
    if ((a._aiNadeCD || 0) > 0) return false;
    const bag = a._throwBag || {};
    if ((bag.grenade | 0) <= 0) return false;
    const nMin = prof.nadeMinDist != null ? prof.nadeMinDist : 4.5;
    const nMax = prof.nadeMaxDist != null ? prof.nadeMaxDist : 11.5;
    const vipOk = !!(vip && vip.alive && !vip.downed);
    let tx = null, ty = null;

    /* 1) 医疗间破盾优先：治疗进行中且 200 共享护盾 > 0 → 朝博士/医疗间方向丢雷 */
    if (vipOk && st.medHealing && (st.medShieldHp || 0) > 0) {
      const dVip = Math.hypot(vip.x - a.x, vip.y - a.y);
      if (dVip >= nMin && dVip <= nMax) { tx = vip.x; ty = vip.y; }
    }
    /* 2) 聚集压制：博士周围 3.5 米内 ≥2 名护卫，或任意 ≥2 名护卫聚集在 3.0 米内 */
    if (tx == null) {
      const guards = [];
      for (let i = 0; i < G.agents.length; i++) {
        const g = G.agents[i];
        if (g && !g.alien && !g._isVip && g.alive && !g.downed && !g.detained) guards.push(g);
      }
      const vipClR = prof.nadeVipClusterR != null ? prof.nadeVipClusterR : 3.5;
      const vipClN = prof.nadeVipClusterN != null ? prof.nadeVipClusterN : 2;
      if (vipOk) {
        let n = 0, sx = vip.x, sy = vip.y;
        for (let i = 0; i < guards.length; i++) {
          const g = guards[i];
          if (Math.hypot(g.x - vip.x, g.y - vip.y) <= vipClR) { n++; sx += g.x; sy += g.y; }
        }
        if (n >= vipClN) {
          const cx = sx / (n + 1), cy = sy / (n + 1);
          const dc = Math.hypot(cx - a.x, cy - a.y);
          if (dc >= nMin && dc <= nMax) { tx = cx; ty = cy; }
        }
      }
      if (tx == null) {
        const clR = prof.nadeClusterR != null ? prof.nadeClusterR : 3.0;
        let bestPair = null, bestSep = 1e9;
        for (let i = 0; i < guards.length; i++) {
          for (let j = i + 1; j < guards.length; j++) {
            const gi = guards[i], gj = guards[j];
            const sep = Math.hypot(gi.x - gj.x, gi.y - gj.y);
            if (sep > clR || sep >= bestSep) continue;
            const cx = (gi.x + gj.x) * 0.5, cy = (gi.y + gj.y) * 0.5;
            const dc = Math.hypot(cx - a.x, cy - a.y);
            if (dc < nMin || dc > nMax) continue;
            bestSep = sep; bestPair = [cx, cy];
          }
        }
        void bestSep;
        if (bestPair) { tx = bestPair[0]; ty = bestPair[1]; }
      }
    }
    /* 3) 破 ADS 协同：博士正在移动 或 ADS 冷却中（刚被友方手雷触发）→ 向博士前方略预判落点丢雷 */
    if (tx == null && vipOk) {
      const dVip = Math.hypot(vip.x - a.x, vip.y - a.y);
      const adsOnCd = (vip._vipAdsCD || 0) > 0;
      const moving = !!st.vipMoving || !!vip.moving || !!(vip.path && vip.path.length);
      if ((adsOnCd || moving) && dVip >= nMin && dVip <= nMax) {
        let leadX = 0, leadY = 0;
        if (vip.path && vip.path.length) {
          const p0 = vip.path[0];
          const la = Math.atan2(p0[1] - vip.y, p0[0] - vip.x);
          const lead = adsOnCd ? 1.6 : 1.2;
          leadX = Math.cos(la) * lead;
          leadY = Math.sin(la) * lead;
        }
        tx = vip.x + leadX; ty = vip.y + leadY;
      }
    }
    if (tx == null) return false;
    if (!launchEscortGrenade(ctx, a, tx, ty)) return false;
    a._aiNadeCD = prof.nadeCD != null ? prof.nadeCD : 2.0;
    return true;
  }

  /* 伏击方中远距站位候选筛选（scoreSpot：6.5~12.0 米 prefMin/prefMax + 视线优先 + 避门框/防扎堆） */
  function aiAmbushPickSpot(ctx, G, a, atkTgt, prof) {
    const B = global.SKBotBase;
    if (!B || !atkTgt) return null;
    const prefMin = prof.prefRangeMin != null ? prof.prefRangeMin : 6.5;
    const prefMax = prof.prefRangeMax != null ? prof.prefRangeMax : 12.0;
    const peers = [];
    for (let i = 0; i < G.agents.length; i++) {
      const o = G.agents[i];
      if (o && o !== a && o.alien && o.alive && !o.downed) peers.push(o);
    }
    const baseAng = Math.atan2(a.y - atkTgt.y, a.x - atkTgt.x);
    const offAngs = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35];
    /* 2026-12-31：换位轮次倾斜基础角，避免站桩后仍选中同一掩体位 */
    const _flipN = (a._ambFlankFlip || 0);
    const _flankBias = (((a.i | 0) + _flipN) % 2 ? 1 : -1) * 0.32;
    const midR = (prefMin + prefMax) * 0.5;
    const cands = [];
    for (let i = 0; i < offAngs.length; i++) {
      const ang = baseAng + offAngs[i] + _flankBias;
      cands.push([atkTgt.x + Math.cos(ang) * midR, atkTgt.y + Math.sin(ang) * midR]);
      cands.push([atkTgt.x + Math.cos(ang) * (prefMax - 0.8), atkTgt.y + Math.sin(ang) * (prefMax - 0.8)]);
    }
    /* 自身位置附近横向微调（保持射界时减少大位移） */
    const perpA = baseAng + Math.PI * 0.5, perpB = baseAng - Math.PI * 0.5;
    cands.push([a.x + Math.cos(perpA) * 1.5, a.y + Math.sin(perpA) * 1.5]);
    cands.push([a.x + Math.cos(perpB) * 1.5, a.y + Math.sin(perpB) * 1.5]);
    cands.push([a.x, a.y]);

    let bestPt = null, bestSc = -1e9;
    for (let i = 0; i < cands.length; i++) {
      const raw = cands[i];
      const cp = (ctx.free && !ctx.free(raw[0], raw[1]) && ctx.nearestFree) ? ctx.nearestFree(raw[0], raw[1]) : raw;
      if (!cp || isNaN(cp[0]) || isNaN(cp[1])) continue;
      const sc = B.scoreSpot(ctx, a, cp[0], cp[1], {
        doorPad: 1.9, crowdPad: 1.8, peers: peers,
        enemy: atkTgt, prefMin: prefMin, prefMax: prefMax
      });
      const losBonus = (!ctx.losNow || ctx.losNow(cp[0], cp[1], atkTgt.x, atkTgt.y)) ? 6 : 0;
      const geoA = global.SKGeo;
      const coverBonus = (geoA && typeof geoA.inCover === 'function' && geoA.inCover(cp[0], cp[1], 1.15)) ? 1.6 : 0;
      const movePen = Math.hypot(cp[0] - a.x, cp[1] - a.y) * 0.35;
      const stayPen = (_flipN > 0 && Math.hypot(cp[0] - a.x, cp[1] - a.y) < 1.6) ? 4.5 : 0;
      const total = sc + losBonus + coverBonus - movePen - stayPen;
      if (total > bestSc) { bestSc = total; bestPt = cp; }
    }
    return bestPt;
  }

  /* ================= 2026-12-31 AI 攻防增强：威胁记忆 / 护卫防区 / 伏击仓库机动堵截 ================= */
  var ESC_DEF_OFFS = [0.0, 0.55, -0.55, 1.05, -1.05, 1.5, -1.5, 1.95, -1.95, 2.85];

  function escortLos(ctx, x0, y0, x1, y1) {
    if (!ctx || typeof ctx.losNow !== 'function') return true;
    return !!ctx.losNow(x0, y0, x1, y1);
  }

  /* 队伍共享威胁方位：优先当前可见伏击者（加权合向量）；否则沿用最近 6s 记忆；再否则回退路由/入口方向 */
  function escortThreatInfo(ctx, G, vip, st, viewer, fallbackAng) {
    let sx = 0, sy = 0, seen = false;
    if (vip && st) {
      for (let i = 0; i < G.agents.length; i++) {
        const e = G.agents[i];
        if (!e || !e.alien || !e.alive || e.downed || e.detained) continue;
        const dV = Math.hypot(e.x - vip.x, e.y - vip.y);
        if (dV > 18) continue;
        const seenV = escortLos(ctx, vip.x, vip.y, e.x, e.y);
        const dMe = viewer ? Math.hypot(e.x - viewer.x, e.y - viewer.y) : 999;
        const seenMe = !!(viewer && dMe < 14 && escortLos(ctx, viewer.x, viewer.y, e.x, e.y));
        if (!seenV && !seenMe) continue;
        const w = 1 / (Math.max(1, dV) + 2);
        sx += (e.x - vip.x) * w;
        sy += (e.y - vip.y) * w;
        seen = true;
      }
    }
    if (seen && (Math.abs(sx) + Math.abs(sy)) > 1e-4) {
      const ang = Math.atan2(sy, sx);
      st._escThreatAng = ang;
      st._escThreatX = vip.x + Math.cos(ang) * 6;
      st._escThreatY = vip.y + Math.sin(ang) * 6;
      st._escThreatT = 6.0;
      return { ang: ang, x: st._escThreatX, y: st._escThreatY, seen: true };
    }
    if (st && (st._escThreatT || 0) > 0 && st._escThreatAng != null) {
      return { ang: st._escThreatAng, x: st._escThreatX, y: st._escThreatY, seen: false };
    }
    const fa = fallbackAng != null ? fallbackAng : 0;
    return { ang: fa, x: vip ? vip.x + Math.cos(fa) * 6 : 0, y: vip ? vip.y + Math.sin(fa) * 6 : 0, seen: false };
  }

  /* 护卫防区站位（队伍级指派）：按威胁轴向给每名护卫分配不同扇区角与半径，
     在同舱可站立栅米内贪心选点，逐个占领互不重叠的掩体/射界位（间距 ≥1.55 米，不足时放宽）。
     仓库四排货架把光环内切成十字通道，纯环形槽位会被迫全挤到门外/博士身后；
     栅格 + 互斥指派让 10 名护卫在十字通道与南北侧通道内自然铺开。 */
  function assignGuardDefenseSlots(ctx, G, vip, gp, guards, threat, roomId) {
    const B = global.SKBotBase;
    const geo = global.SKGeo;
    const cfg = getCfg(ctx);
    const auraR = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5;
    const maxR = Math.max(auraR - 0.15, gp.defenseRadiusMax != null ? gp.defenseRadiusMax : 6.0);
    const minR = Math.max(2.2, gp.defenseRadiusMin != null ? gp.defenseRadiusMin : 2.4);
    const covR = gp.defenseCoverR != null ? gp.defenseCoverR : 1.25;
    const rmDef = roomId ? ((ctx.roomById ? ctx.roomById(roomId) : null) || (geo && geo.roomAt ? geo.roomAt(vip.x, vip.y) : null)) : null;
    const threatAng = (threat && threat.ang != null) ? threat.ang : 0;
    const cands = [];
    /* 绝对 0.4 米网格（与 SKGeo 寻路格同相位 x=0.2+0.4k）：
       能命中仓库两排货架间 0.8 米宽的中央竖缝（x=51.8），不再因以 VIP 为原点的粗格错过窄通道 */
    const GS = 0.4;
    const gx0 = Math.floor((vip.x - maxR) / GS), gx1 = Math.ceil((vip.x + maxR) / GS);
    const gy0 = Math.floor((vip.y - maxR) / GS), gy1 = Math.ceil((vip.y + maxR) / GS);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const x = Math.round(((gx + 0.5) * GS) * 100) / 100;
        const y = Math.round(((gy + 0.5) * GS) * 100) / 100;
        const ox = x - vip.x, oy = y - vip.y;
        const dVip = Math.hypot(ox, oy);
        if (dVip < minR || dVip > maxR) continue;
        if (ctx.free && !ctx.free(x, y)) continue;
        if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) continue;
        if (roomId) {
          if (ctx.roomIdAt && ctx.roomIdAt(x, y) !== roomId) continue;
          if (!rmDef || !geo || typeof geo.inRoomMain !== 'function' || !geo.inRoomMain(rmDef, x, y, 0.30)) continue;
          if (geo && geo.inPoly && rmDef && !geo.inPoly(x, y, rmDef.poly)) continue;
        }
        let base = (geo && typeof geo.inCover === 'function' && geo.inCover(x, y, covR)) ? 2.0 : 0;
        if (threat && escortLos(ctx, x, y, threat.x, threat.y)) base += 1.8;
        if (dVip <= auraR * 0.95 + 0.05) base += 2.4;
        else base -= (dVip - auraR * 0.95) * 0.9;
        cands.push({ x: x, y: y, dVip: dVip, ang: Math.atan2(oy, ox), base: base });
      }
    }
    const n = guards.length;
    const prevSpots = [];
    for (let gi = 0; gi < n; gi++) { prevSpots[gi] = guards[gi]._defSpot || null; guards[gi]._defSpot = null; }
    if (!cands.length) return;
    const offsN = ESC_DEF_OFFS.length;
    const claimed = [];
    const minSepList = [1.55, 1.15, 0.8, 0];
    for (let gi = 0; gi < n; gi++) {
      const g = guards[gi];
      const off = ESC_DEF_OFFS[gi % offsN];
      const baseAng = threatAng + off;
      const _ghMax = (g._extHpMax | 0) || (cfg.guardHp != null ? cfg.guardHp : 100);
      const _ghCur = g._extHp == null ? _ghMax : g._extHp;
      const _gFull = _ghCur >= _ghMax - 0.5;
      /* 满血护卫偏外侧值守，残血护卫偏内侧（留出光环内圈回血位） */
      const baseR = _gFull
        ? Math.min(maxR - 0.3, Math.max(auraR - 1.05, 3.6) + (gi % 2) * 0.45)
        : Math.min(maxR - 0.3, minR + (gi % 2) * 0.5);
      let pick = null, pickSc = -1e9;
      for (let k = 0; k < minSepList.length && !pick; k++) {
        const minSep = minSepList[k];
        for (let ci = 0; ci < cands.length; ci++) {
          const c = cands[ci];
          if (minSep > 0) {
            let blocked = false;
            for (let qi = 0; qi < claimed.length; qi++) {
              if (Math.hypot(c.x - claimed[qi][0], c.y - claimed[qi][1]) < minSep) { blocked = true; break; }
            }
            if (blocked) continue;
          }
          const offT = Math.atan2(Math.sin(c.ang - baseAng), Math.cos(c.ang - baseAng));
          let sc = c.base + Math.max(0, 3.6 - Math.abs(offT) * 4.2);
          sc -= Math.abs(c.dVip - baseR) * 1.15;
          sc -= Math.hypot(c.x - g.x, c.y - g.y) * 0.16;
          /* 防抖：上一轮自己在用的防区位给予 +2.2 偏好（1 米内），避免每次重算左右换位 */
          if (prevSpots[gi]) {
            const _pvd = Math.hypot(c.x - prevSpots[gi][0], c.y - prevSpots[gi][1]);
            if (_pvd < 1.0) sc += 2.2 - _pvd * 0.8;
          }
          /* 已有存活队友正停在该点附近（非本次指派）时轻微避让，防重叠站位 */
          for (let pi2 = 0; pi2 < guards.length; pi2++) {
            const o = guards[pi2];
            if (o === g) continue;
            const dp = Math.hypot(c.x - o.x, c.y - o.y);
            if (dp < 1.5) sc -= (1.5 - dp) * 2.2;
          }
          if (sc > pickSc) { pickSc = sc; pick = c; }
        }
      }
      if (!pick && cands.length && minSepList[minSepList.length - 1] === 0) {
        /* 超出栅格上限（极窄地形）：退到离自己最近的合法同舱候选点 */
        let bd = 1e9;
        for (let ci = 0; ci < cands.length; ci++) {
          const d0 = Math.hypot(cands[ci].x - g.x, cands[ci].y - g.y);
          if (d0 < bd) { bd = d0; pick = cands[ci]; }
        }
      }
      if (pick) {
        g._defSpot = [pick.x, pick.y];
        claimed.push([pick.x, pick.y]);
        g._defRoom = roomId;
        g._defThreatAng = threatAng;
      }
    }
  }

  /* 伏击仓库堵截拉扯点：只在仓库内选可站立/主连通域点，最大化与目标的距离 */
  function pickWhEscape(ctx, whRm, a, awayAng, target) {
    const geo = global.SKGeo;
    const offs = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35];
    let best = null, bestD = -1;
    for (let oi = 0; oi < offs.length; oi++) {
      for (let di = 0; di < 2; di++) {
        const dist = di === 0 ? 2.6 : 3.6;
        const ang = awayAng + offs[oi];
        const x = Math.round((a.x + Math.cos(ang) * dist) * 100) / 100;
        const y = Math.round((a.y + Math.sin(ang) * dist) * 100) / 100;
        if (ctx.roomIdAt && ctx.roomIdAt(x, y) !== 'warehouse') continue;
        if (whRm && geo && geo.inPoly && !geo.inPoly(x, y, whRm.poly)) continue;
        if (ctx.free && !ctx.free(x, y)) continue;
        if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) continue;
        if (whRm && geo && typeof geo.inRoomMain === 'function' && !geo.inRoomMain(whRm, x, y, 0.30)) continue;
        const d = target ? Math.hypot(x - target.x, y - target.y) : dist;
        if (d > bestD) { bestD = d; best = [x, y]; }
      }
    }
    return best;
  }

  /* 伏击方仓库机动堵截选点：
     · 博士未进仓库：围绕仓库南入口内圈，按角色占侧翼/后侧射界位并盯住入口；
     · 博士进仓库：围绕博士实时位置 5.2~11 米动态重选，优先有视线、贴掩体、侧翼包夹、避开正中；
     · 同时避开队友过于贴近，并对上一落点施加惩罚以促成换位（不站桩）。 */
  function pickAmbushWhSpot(ctx, G, a, vip, st, cfg, ap, roleIdx, total, prevSpot, switchMode) {
    const geo = global.SKGeo;
    const whRm = ctx.roomById ? ctx.roomById('warehouse') : null;
    if (!whRm) return null;
    const wpsW = st.wps || [];
    const whWp = wpsW[1] || null;
    const vipInWh = !!(vip && vip.alive && !vip.downed && ctx.roomIdAt && ctx.roomIdAt(vip.x, vip.y) === 'warehouse');
    const focus = vipInWh ? { x: vip.x, y: vip.y } : { x: (whWp ? whWp.x : 51.9), y: (whWp ? whWp.y + 4.4 : 22.0) };
    let entryAng;
    if (vipInWh) entryAng = Math.atan2(27.0 - focus.y, 51.9 - focus.x);
    else entryAng = Math.atan2((vip ? vip.y : 33) - focus.y, (vip ? vip.x : 51.9) - focus.x);
    /* 入口方向为南（护卫进入方向）：侧翼=西/东（±1.55），后侧翼=西北/东北（±2.35） */
    const FLANK_OFFS = [1.55, -1.55, 2.35, -2.35];
    const prefAng = entryAng + FLANK_OFFS[((roleIdx % FLANK_OFFS.length) + FLANK_OFFS.length) % FLANK_OFFS.length];
    const minD = ap.whMinDist != null ? ap.whMinDist : 5.0;
    const maxD = ap.whMaxDist != null ? ap.whMaxDist : 9.4;
    const idealD = ap.whIdealDist != null ? ap.whIdealDist : 6.8;
    const centerAvoidR = ap.whCenterAvoidR != null ? ap.whCenterAvoidR : 3.4;
    const whCx = whWp ? whWp.x : 51.9, whCy = whWp ? whWp.y : 17.4;
    const peers = [];
    for (let i = 0; i < G.agents.length; i++) {
      const o = G.agents[i];
      if (o && o !== a && o.alien && o.alive && !o.downed) peers.push(o);
    }
    const radii = vipInWh ? [5.6, 6.8, 8.0, 9.3, 10.4] : [5.8, 7.0, 8.2, 9.4];
    let bestPt = null, bestSc = -1e9;
    for (let ri2 = 0; ri2 < radii.length; ri2++) {
      const rr = radii[ri2];
      /* 全环采样（16 向）：避免窄扇区全部落在货架背面→无视线；侧翼偏好改为软权重 */
      for (let ai2 = 0; ai2 < 16; ai2++) {
        const aa = ai2 * Math.PI / 8;
        const x = Math.round((focus.x + Math.cos(aa) * rr) * 100) / 100;
        const y = Math.round((focus.y + Math.sin(aa) * rr) * 100) / 100;
        if (ctx.roomIdAt && ctx.roomIdAt(x, y) !== 'warehouse') continue;
        if (!(geo && geo.inPoly && geo.inPoly(x, y, whRm.poly))) continue;
        if (ctx.free && !ctx.free(x, y)) continue;
        if (geo && typeof geo.canStand === 'function' && !geo.canStand(x, y, 0.30)) continue;
        if (geo && typeof geo.inRoomMain === 'function' && !geo.inRoomMain(whRm, x, y, 0.30)) continue;
        const dFocus = Math.hypot(x - focus.x, y - focus.y);
        if (dFocus < minD || dFocus > maxD) continue;
        if (prevSpot && switchMode && Math.hypot(x - prevSpot[0], y - prevSpot[1]) < 1.8) continue;
        let sc = 0;
        if (vipInWh) {
          if (escortLos(ctx, x, y, vip.x, vip.y)) sc += 8.0;
        } else if (whWp) {
          if (escortLos(ctx, x, y, whWp.x, whWp.y)) sc += 4.0;
        }
        if (geo && typeof geo.inCover === 'function' && geo.inCover(x, y, 1.15)) sc += 2.2;
        sc -= Math.abs(dFocus - idealD) * 1.15;
        const off = Math.atan2(Math.sin(aa - prefAng), Math.cos(aa - prefAng));
        sc -= Math.abs(off) * 1.6;
        if (Math.hypot(x - whCx, y - whCy) < centerAvoidR) sc -= 3.0;
        for (let pi2 = 0; pi2 < peers.length; pi2++) {
          const dp = Math.hypot(x - peers[pi2].x, y - peers[pi2].y);
          if (dp < 2.4) sc -= (2.4 - dp) * 3.2;
          else if (dp < 4.2) sc -= (4.2 - dp) * 0.6;
        }
        /* 换位语义（2026-12-31）：常规刷新必须贴近上一落点（防左右横跳）；
           站满/被压近后的 switchMode 才要求离开旧点位 ≥1.8 米换下一个掩体位 */
        if (prevSpot) {
          const dPrev = Math.hypot(x - prevSpot[0], y - prevSpot[1]);
          if (switchMode) sc -= dPrev * 1.3;
          else if (dPrev > 1.6) sc -= Math.min(6.5, (dPrev - 1.6) * 1.5);
        }
        sc -= Math.hypot(x - a.x, y - a.y) * 0.10;
        sc += Math.random() * 0.04;
        if (sc > bestSc) { bestSc = sc; bestPt = [x, y]; }
      }
    }
    return bestPt;
  }

  function moveAiTo(ctx, a, tx, ty, dt, cdSec) {
    const B = global.SKBotBase;
    if (B) {
      if (B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
      B.pathTo(ctx, a, tx, ty, cdSec != null ? cdSec : 0.45);
      if (B.unstuckFromCover) B.unstuckFromCover(ctx, a, dt, tx, ty);
    } else {
      pathAgentTo(ctx, a, tx, ty, cdSec != null ? cdSec : 0.45);
    }
    if (ctx.stepMove && ctx.moveSpeed) ctx.stepMove(a, dt, ctx.moveSpeed(a));
  }

  /* 博士停滞时的护送职责指派：只选一名范围内最近的健康护卫（_escDuty='escort'），
     由该护卫进入博士光环贴身随行；其余护卫维持阵型/防区。返回是否处于护送职责。 */
  function updateVipEscortDuty(ctx, G, vip, st, cfg) {
    if (!G || !vip || !st) return;
    const range = cfg.escortDutyRange != null ? cfg.escortDutyRange : 9.0;
    const prev = (st._escortGuardIdx != null && st._escortGuardIdx >= 0 && G.agents) ? G.agents[st._escortGuardIdx] : null;
    const travelOk = !st.vipArrived && !st.medHealing && !((st.inspectT || 0) > 0);
    const prevOk = !!(prev && prev.alive && !prev.downed && !prev.detained && !prev.alien && !prev._isVip
      && prev._escDuty === 'escort' && travelOk);
    if (!prevOk) {
      if (prev && prev._escDuty === 'escort') prev._escDuty = null;
      st._escortGuardIdx = -1;
    }
    /* 已有两名及以上护卫在光环内且博士不再缺护卫 → 护送职责交还，回阵型/防区 */
    if (prevOk && !st._vipStallNoGuard && (st.guardsNear | 0) >= 2) {
      prev._escDuty = null;
      st._escortGuardIdx = -1;
    }
    if ((st._escortGuardIdx == null || st._escortGuardIdx < 0) && st._vipStallNoGuard) {
      let best = null, bestSc = 1e9;
      const guardMaxHp = cfg.guardHp != null ? cfg.guardHp : 100;
      for (let i = 0; i < G.agents.length; i++) {
        const g = G.agents[i];
        if (!g || g === vip || g.alien || g._isVip || !g.alive || g.downed || g.detained) continue;
        if ((g.stunT || 0) > 0) continue;
        const d = Math.hypot(g.x - vip.x, g.y - vip.y);
        if (d > range) continue;
        const hMax = (g._extHpMax | 0) || guardMaxHp;
        const hCur = g._extHp == null ? hMax : g._extHp;
        const low = hCur < hMax * 0.999; /* 残血优先留在回血职责，不抢护送职责 */
        const sc = d + (low ? range + 4 : 0);
        if (sc < bestSc) { bestSc = sc; best = g; }
      }
      if (best) {
        best._escDuty = 'escort';
        st._escortGuardIdx = best.i;
      }
    }
  }

  global.SKModes.register('escort', {
    noMeeting: true,
    /* 供 game.js 伤害入口调用：200 治疗护盾吸收 / 跨档护盾吸收 / 博士受击叠加减速 / 分阶段血量档位同步 / 受击线索 */
    absorbMedShield: absorbMedShield,
    absorbVipTierShield: absorbVipTierShield,
    noteVipHitSlow: noteVipHitSlow,
    syncVipTier: syncVipTier,
    vipTierOf: vipTierOf,
    onUnitDamaged: onUnitDamaged,
    onSlotKey: onSlotKey,
    onPrimaryDown: onPrimaryDown,
    onPrimaryUp: onPrimaryUp,
    onAltDown: onAltDown,
    onAltUp: onAltUp,

    init: function (ctx) {
      const cfg = getCfg(ctx);
      const G = ctx.G;
      const agents = G.agents || [];
      const ambushWant = Math.max(1, Math.min(agents.length - 2, cfg.ambushCount != null ? cfg.ambushCount : 4));

      for (let i = 0; i < agents.length; i++) {
        clearAgentAction(agents[i]);
        agents[i]._isVip = false;
        agents[i].mates = {};
        agents[i]._escNadeSlowT = 0;
        agents[i]._knockT = 0; agents[i]._knockVx = 0; agents[i]._knockVy = 0;
        agents[i]._escDuty = null; agents[i]._auraHealT = 0; agents[i]._auraHealAcc = 0; agents[i]._auraHealTotal = 0;
        /* 2026-12-31：清空受袭还击线索/计时，避免跨局残留 */
        if (global.SKBotAlert && global.SKBotAlert.clear) global.SKBotAlert.clear(agents[i]);
        agents[i]._alertSeenSeq = null;
        agents[i]._blindShots = 0;
        agents[i]._lastBlindShotT = 0;
      }
      G._alertShots = [];
      G._alertHits = [];
      G._aiBlindShots = 0;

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
        vip._extHp = cfg.vipHp != null ? cfg.vipHp : 3000;
        vip._extHpMax = vip._extHp;
        /* 方案 B：ADS 主动防御拦截冷却 + 定向点射；受击叠加减速（单轮最多 3 秒） */
        vip._vipAdsCD = 0;
        vip._vipAdsCounter = null;
        /* 2026-12-31：ADS 受击还击（独立计时、冷却时长与 ADS 同档：一档 10s / 二档起 7s） */
        vip._vipHurtCD = 0;
        vip._vipHurtClue = null;
        vip._vipSlowT = 0;
        vip._vipSlowStacks = 0;
        vip._extInvulnT = 0;
        /* V4.3.3 分阶段血量：开局满血一档，跨档特效计时与跨档护盾清零 */
        vip._vipTier = 1;
        vip._vipTierFxT = 0;
        vip._vipTierFxUp = false;
        vip._vipTierShieldHp = 0;
        vip._vipTierShieldMax = 0;
        vip._vipTierShieldDecaySec = 0;
        vip.bullet = 0;
        vip._rifleMag = 0;
        vip._rifleReserve = 0;
        vip._rifleReloadT = 0;
        vip._pistolAmmo = 0;
        vip._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
        vip._ctrlNades = 0;
        vip._nadeAmmo = 0;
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

      const mStart = cfg.medStart != null ? cfg.medStart : 1;
      const gHp = cfg.guardHp != null ? cfg.guardHp : 100;
      const aHp = cfg.ambushHp != null ? cfg.ambushHp : 100;
      const ambNadeStart = cfg.ambushNadeStart != null ? cfg.ambushNadeStart : 1;
      const ambNadeRegen = cfg.ambushNadeRegenSec != null ? cfg.ambushNadeRegenSec : 4.0;
      const resRegenSecG = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0;
      const resRegenSecA = cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 3.0;

      /* 护卫散开以博士实际所在舱室为准（startPoint 可能落在 startRoom 之外的舱室，如 Map 2 配电室），
         否则所有环绕点都会被 pointInRoom(startRoom) 过滤后回退到同一坐标造成叠点 */
      const guardSpawnRm = (vip && ctx.roomIdAt && ctx.roomById ? ctx.roomById(ctx.roomIdAt(vip.x, vip.y)) : null) || startRm;
      const guardInitUsed = vip ? [[vip.x, vip.y]] : [];
      const guardTotal = Math.max(1, escortPool.length - (vip ? 1 : 0));
      let guardSeq = 0;
      for (let i = 0; i < escortPool.length; i++) {
        const g = escortPool[i];
        if (g === vip) continue;
        g._isVip = false;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
          global.SKWeaponEcon.initAgent(G, g, { resetCredits: true });
        }
        g.medkit = mStart;
        g.knife = 0;
        g.knifeCD = 0;
        g._extHp = gHp;
        g._extHpMax = gHp;
        g._extShield = 0;
        g._activeSlot = 1;
        g._reserveRegenT = resRegenSecG;
        g._nadeCharge = null;
        g._throwType = null;
        g._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
        g._ctrlNades = 0;
        g._nadeAmmo = 0;
        g._nadeRegenT = 0;
        if (guardSpawnRm) {
          const gcx = vip ? vip.x : guardSpawnRm.rect[0] + guardSpawnRm.rect[2] / 2;
          const gcy = vip ? vip.y : guardSpawnRm.rect[1] + guardSpawnRm.rect[3] / 2;
          const sp = pickEscortSquadPoint(ctx, guardSpawnRm, gcx, gcy, guardSeq, guardTotal, guardInitUsed);
          guardSeq++;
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
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
          global.SKWeaponEcon.initAgent(G, al, { resetCredits: true });
        }
        al.knife = 0;
        al.knifeCD = 0;
        al.medkit = 0;
        al._extHp = aHp;
        al._extHpMax = aHp;
        al._extShield = 0;
        al._pipeCD = 0;
        al._roomSabLeft = roomSabUses;
        al._activeSlot = 1;
        al._reserveRegenT = resRegenSecA;
        al._nadeCharge = null;
        al._throwType = 'grenade';
        al._throwBag = { grenade: ambNadeStart, molotov: 0, smoke: 0 };
        al._ctrlNades = ambNadeStart;
        al._nadeAmmo = ambNadeStart;
        al._nadeRegenT = ambNadeRegen;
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
      G.botHp = G.botHp || { secbot: 300, medbot: 300 };
      G.botHp.medbot = cfg.medbotHp != null ? cfg.medbotHp : 300;
      G.botHp.secbot = cfg.secbotHp != null ? cfg.secbotHp : 300;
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
        /* 医疗间 200 等效治疗护盾（替代旧 2s 无敌）：治疗开始挂盾，破盾即停治，满 10s 自然消散 */
        medShieldHp: 0,
        medShieldMax: 0,
        medShieldFxT: 0,
        medShieldBroken: false,
        botHoldT: { secbot: 0, medbot: 0 },
        guardsNear: 0,
        ambushNear: 0,
        _vipStallNoGuard: false,
        _escortGuardIdx: -1,
        grenades: [],
        nadeBlasts: [],
        firePools: [],
        smokeClouds: [],
        tel: makeTel()
      };
      G.t = durSec;

      if (!G.simMode && ctx.banner) {
        const medNm = roomLabel(ctx, 'med');
        const armNm = roomLabel(ctx, 'armory');
        const vipHpShown = cfg.vipHp != null ? cfg.vipHp : 3000;
        const healTotal = cfg.medHealSec != null ? cfg.medHealSec : 10;
        const healP1 = cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5;
        const healP1Rate = cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 100;
        const healP2Rate = cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 200;
        const shieldHpShown = cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200;
        const adsR = cfg.vipAdsRadius != null ? cfg.vipAdsRadius : 4.5;
        const adsShots = cfg.vipAdsCounterShots != null ? cfg.vipAdsCounterShots : 3;
        const adsDmg = cfg.vipAdsCounterDmg != null ? cfg.vipAdsCounterDmg : 25;
        const nadeMaxShown = cfg.ambushNadeMax != null ? cfg.ambushNadeMax : 2;
        const nadeRegenShown = cfg.ambushNadeRegenSec != null ? cfg.ambushNadeRegenSec : 4;
        if (!G.spectMode && G.me && G.me.alien) {
          ctx.banner('护送博士 · 伏击方（4v11）：[1/2] 主武器/副武器 · [3/G] 手雷（每 ' + nadeRegenShown + 's 恢复 1 颗，上限 ' + nadeMaxShown + '）· 管道独立 25s 冷却、每人 1 次 [E] 破坏电源（熄灯 20s）；' + armNm + '/' + medNm + '机器人博士临近后激活，警惕博士 ADS 拦截 ' + adsR + ' 米手雷并还击 ' + adsShots + ' 发 ' + adsDmg + ' 伤点射！', 5.2);
        } else {
          ctx.banner('护送博士 · 护卫方（10 护卫 + 博士 ' + vipHpShown + ' 血）：巡检全船 ' + Math.max(1, wps.length - 1) + ' 段航程返航；' + medNm + ' ' + healTotal + 's（前' + healP1 + 's+' + healP1Rate + '/s，后' + Math.max(0, healTotal - healP1) + 's+' + healP2Rate + '/s，共 +' + Math.round(healP1 * healP1Rate + Math.max(0, healTotal - healP1) * healP2Rate) + '）并获 ' + shieldHpShown + ' 等效治疗护盾（打穿即停治）；机器人博士临近后激活！', 5.2);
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
      /* 威胁方位记忆衰减（供护卫防区朝向回落） */
      if ((st._escThreatT || 0) > 0) st._escThreatT = Math.max(0, st._escThreatT - dt);

      _lastCtx = ctx;
      // 阵亡/倒地非 VIP 重生、步枪备弹补给与伏击方手雷恢复（每 5s +1）
      const guardRespSec = cfg.guardRespawnSec != null ? cfg.guardRespawnSec : 5.5;
      const ambRespSec = cfg.ambushRespawnSec != null ? cfg.ambushRespawnSec : 5.5;
      const econ = global.SKWeaponEcon;
      const rCfg = (econ && typeof econ.getConfig === 'function') ? econ.getConfig().rifle : { magMax: 20, reserveMax: 80 };
      const resMax = rCfg.reserveMax || 80;
      /* 护送无商店备弹续航：备弹未满上限时，沿用 bulletRegenSec / ambushBulletRegenSec 周期每 5 秒 +5 发步枪备弹 */
      const resRegenSecG = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 5.0;
      const resRegenSecA = cfg.ambushBulletRegenSec != null ? cfg.ambushBulletRegenSec : 3.0;
      const resRegenAmt = cfg.rifleReserveRegenAmt != null ? cfg.rifleReserveRegenAmt : 5;
      const resRegenAmtA = cfg.ambushReserveRegenAmt != null ? cfg.ambushReserveRegenAmt : 5;
      const ambNadeMax = cfg.ambushNadeMax != null ? cfg.ambushNadeMax : 2;
      const ambNadeRegen = cfg.ambushNadeRegenSec != null ? cfg.ambushNadeRegenSec : 4.0;

      if (G.me && G.me._nadeCharge && G.me.alive && !G.me.downed && !G.me.detained) {
        G.me._nadeCharge.t = Math.min(1.2, (G.me._nadeCharge.t || 0) + dt);
      } else if (G.me && G.me._nadeCharge) {
        G.me._nadeCharge = null;
      }

      for (let i = 0; i < G.agents.length; i++) {
        const a = G.agents[i];
        if (!a) continue;
        /* 全模式统一复活保护计时（含博士/护卫/伏击手，所有存活与待复活单位每帧递减） */
        if ((a._extInvulnT || 0) > 0) a._extInvulnT = Math.max(0, a._extInvulnT - dt);
        if (a._isVip) continue;
        if ((a._aiNadeCD || 0) > 0) a._aiNadeCD = Math.max(0, a._aiNadeCD - dt);

        if (!a.alive || a.downed) {
          if (a._respawnT == null) a._respawnT = a.alien ? ambRespSec : guardRespSec;
          a._respawnT -= dt;
          if (a._respawnT <= 0) {
            respawnEscortAgent(ctx, a, cfg);
            a._preemptBot = null;
          }
          continue;
        }

        const resRegenSec = a.alien ? resRegenSecA : resRegenSecG;
        const resRegenGain = a.alien ? resRegenAmtA : resRegenAmt;
        if ((a._rifleReserve | 0) < resMax) {
          a._reserveRegenT = (a._reserveRegenT != null ? a._reserveRegenT : resRegenSec) - dt;
          if (a._reserveRegenT <= 0) {
            a._rifleReserve = Math.min(resMax, (a._rifleReserve | 0) + resRegenGain);
            a._reserveRegenT = resRegenSec;
            if ((a._rifleMag | 0) <= 0 && (a._rifleReloadT || 0) <= 0 && econ && typeof econ.startReload === 'function') {
              econ.startReload(G, a);
            }
          }
        } else {
          a._reserveRegenT = resRegenSec;
        }

        if (a.alien) {
          a.knife = 0;
          a.knifeCD = 0;
          const bag = a._throwBag || (a._throwBag = { grenade: 0, molotov: 0, smoke: 0 });
          if ((bag.grenade | 0) < ambNadeMax) {
            a._nadeRegenT = (a._nadeRegenT != null ? a._nadeRegenT : ambNadeRegen) - dt;
            if (a._nadeRegenT <= 0) {
              bag.grenade = Math.min(ambNadeMax, (bag.grenade | 0) + 1);
              a._throwType = 'grenade';
              a._ctrlNades = bag.grenade;
              a._nadeAmmo = bag.grenade;
              a._nadeRegenT = ambNadeRegen;
              if (!G.simMode && !G.spectMode && a === G.me && ctx.toast) {
                ctx.toast('手雷恢复 +1（' + bag.grenade + '/' + ambNadeMax + '）');
              }
            }
          } else {
            a._nadeRegenT = ambNadeRegen;
          }
        }
      }

      tickEscortThrowables(ctx, st, dt);
      st._vipStallNoGuard = false;

      // VIP 护送推进判定
      const vip = getVip(G);
      if (!vip || !vip.alive || vip.downed) {
        st.vipDead = true;
        st.vipMoving = false;
        if (vip) { vip._vipAdsCounter = null; vip._vipHurtClue = null; vip._vipTierShieldHp = 0; vip._vipTierShieldMax = 0; }
        return;
      }

      /* 跨档护盾（替代旧 2s 无敌）：1000 点在 20 秒内均匀衰减（50 点/秒），归零即消失 */
      if ((vip._vipTierShieldHp || 0) > 0) {
        const _tsMax = vip._vipTierShieldMax || (cfg.vipTierCrossShieldHp != null ? cfg.vipTierCrossShieldHp : 1000);
        const _tsDur = vip._vipTierShieldDecaySec || (cfg.vipTierCrossShieldDecaySec != null ? cfg.vipTierCrossShieldDecaySec : 20);
        const _tsRate = _tsDur > 0 ? (_tsMax / _tsDur) : _tsMax;
        vip._vipTierShieldHp = Math.max(0, vip._vipTierShieldHp - _tsRate * dt);
        if (vip._vipTierShieldHp <= 1e-4) {
          vip._vipTierShieldHp = 0;
          vip._vipTierShieldMax = 0;
        }
      }
      if ((vip._vipTierFxT || 0) > 0) vip._vipTierFxT = Math.max(0, vip._vipTierFxT - dt);
      /* V4.3.3 档位兜底同步（伤害/治疗入口已即时同步，此处幂等；直接致死只记录档位不触发跨档收益） */
      syncVipTier(G, vip);

      /* 受击减速计时：每次受击都会刷新 vip._vipSlowT = 3.0s（见 noteVipHitSlow），
         只有连续 3 秒未再受击、倒计时归零时才清空层数恢复 100% 移速；旧出刀 50% 减速已彻底移除 */
      if ((vip._vipSlowT || 0) > 0) {
        vip._vipSlowT = Math.max(0, vip._vipSlowT - dt);
        if (vip._vipSlowT <= 0) {
          vip._vipSlowT = 0;
          vip._vipSlowStacks = 0;
        }
      } else if ((vip._vipSlowStacks || 0) > 0) {
        vip._vipSlowStacks = 0;
      }

      const auraR = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5;
      const auraScoreR = cfg.auraScoreR != null ? cfg.auraScoreR : (cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5);
      const auraScoreRate = (cfg.auraScoreRate != null && isFinite(cfg.auraScoreRate)) ? cfg.auraScoreRate : 1;
      const auraScoreOn = !G.prepT && !G.paused && !G.over && !st.vipDead && auraScoreRate > 0;
      let guardsNear = 0;
      let ambushNear = 0;
      const auraHealDelay = cfg.vipAuraHealDelaySec != null ? cfg.vipAuraHealDelaySec : 3.0;
      const auraHealPerSec = cfg.vipAuraHealPerSec != null ? cfg.vipAuraHealPerSec : 10;
      for (let i = 0; i < G.agents.length; i++) {
        const a = G.agents[i];
        if (!a) continue;
        a._inVipAura = false;
        if (!a.alive || a.downed || a.detained || a._isVip) {
          a._auraHealT = 0; a._auraHealAcc = 0;
          continue;
        }
        // 伏击者呼吸回血（强化版）：连续 ambushRegenSec（默认 3s）未扣血即开始回复 ambushRegenAmt（默认 +30）滴血，每 3s 一跳
        if (a.alien) {
          a._auraHealT = 0; a._auraHealAcc = 0;
          const hpCur = a._extHp | 0;
          const hpMax = (a._extHpMax | 0) || (cfg.ambushHp != null ? cfg.ambushHp : 100);
          const regenSec = cfg.ambushRegenSec != null ? cfg.ambushRegenSec : 3.0;
          const regenAmt = cfg.ambushRegenAmt != null ? cfg.ambushRegenAmt : 30;
          if (a._escLastHp == null) a._escLastHp = hpCur;
          if (hpCur < a._escLastHp) {
            a._escRegenT = regenSec;
          }
          a._escLastHp = hpCur;
          if (hpCur > 0 && hpCur < hpMax) {
            a._escRegenT = (a._escRegenT != null ? a._escRegenT : regenSec) - dt;
            if (a._escRegenT <= 0) {
              const _oldHpR = hpCur;
              a._extHp = Math.min(hpMax, hpCur + regenAmt);
              a._escLastHp = a._extHp;
              a._escRegenT = regenSec;
              const _healGainR = Math.max(0, Math.round(a._extHp - _oldHpR));
              if (_healGainR > 0) {
                if (ctx.pushHealPopup) ctx.pushHealPopup(a, _healGainR, { instant: true, dur: 0.85 });
                else if (ctx.pushDmgPopup) ctx.pushDmgPopup(a, '+' + _healGainR, { color: SKPal.greenBright, dur: 0.85 });
              }
              if (!G.spectMode && a === G.me && ctx.toast) {
                ctx.toast('呼吸回血 +' + _healGainR + '（' + a._extHp + '/' + hpMax + '）');
              }
            }
          } else {
            a._escRegenT = regenSec;
          }
        }
        const d = Math.hypot(a.x - vip.x, a.y - vip.y);
        if (d <= auraR) {
          if (a.alien) ambushNear++;
          else {
            guardsNear++;
            a._inVipAura = true;
            /* 护航光环加分：正式开局后、博士存活未倒地、护卫存活未倒地且在 auraScoreR 内，
               按 auraScoreRate 浮点累加，满 1 进 1 分计入个人战局积分与结算；离开光环/倒地/暂停立即停增 */
            if (auraScoreOn && !a._isVip && d <= auraScoreR && ctx.addStat) {
              a._escAuraAcc = (a._escAuraAcc || 0) + dt * auraScoreRate;
              if (a._escAuraAcc >= 1 - 1e-9) {
                const pts = Math.floor(a._escAuraAcc + 1e-9);
                a._escAuraAcc = Math.max(0, a._escAuraAcc - pts);
                ctx.addStat(a, pts, 'escortAura', pts);
              }
            }
            /* 博士光环治疗：连续在光环内满 3 秒后，每秒回复 10 HP（仅护卫；离开光环重置连续计时） */
            a._auraHealT = (a._auraHealT || 0) + dt;
            if (auraHealPerSec > 0 && a._auraHealT >= auraHealDelay - 1e-6) {
              const hpMaxH = (a._extHpMax | 0) || (cfg.guardHp != null ? cfg.guardHp : 100);
              const hpCurH = a._extHp == null ? hpMaxH : a._extHp;
              if (hpCurH < hpMaxH - 1e-6) {
                a._auraHealAcc = (a._auraHealAcc || 0) + dt;
                if (a._auraHealAcc >= 1 - 1e-9) {
                  const ticks = Math.floor(a._auraHealAcc + 1e-9);
                  a._auraHealAcc -= ticks;
                  const healAmt = Math.min(hpMaxH - hpCurH, auraHealPerSec * ticks);
                  a._extHp = hpCurH + healAmt;
                  a._auraHealTotal = (a._auraHealTotal || 0) + healAmt;
                  if (!G.simMode && !G.spectMode && healAmt > 0) {
                    if (ctx.pushHealPopup) ctx.pushHealPopup(a, healAmt, { instant: true, dur: 0.75 });
                    else if (ctx.pushDmgPopup) ctx.pushDmgPopup(a, '+' + Math.round(healAmt), { color: SKPal.greenBright, dur: 0.75 });
                  }
                }
              } else {
                a._auraHealAcc = 0;
              }
            }
          }
        } else if (!a.alien) {
          a._auraHealT = 0; a._auraHealAcc = 0;
        }
      }
      st.guardsNear = guardsNear;
      st.ambushNear = ambushNear;

      /* 方案 B：博士 ADS 主动防御脉冲拦截手雷（4.5 米 / 基础 10s 冷却，二档 7s）+ 3 发 25 伤定向点射还击（三档 +3 发）
         （彻底替换旧「圈内 ≥2 名伏击者触发 6.5 米全圆 8 发扫射」） */
      const vipTierNow = Math.max(1, Math.min(3, vip._vipTier | 0 || 1));
      const adsCD = (vipTierNow >= 2 && cfg.vipTier2AdsCD != null)
        ? cfg.vipTier2AdsCD
        : (cfg.vipAdsCD != null ? cfg.vipAdsCD : 10);
      const adsRadius = cfg.vipAdsRadius != null ? cfg.vipAdsRadius : 4.5;
      const adsShots = Math.max(1, (cfg.vipAdsCounterShots != null ? cfg.vipAdsCounterShots : 3)
        + ((vipTierNow >= 3) ? (cfg.vipTier3AdsExtraShots != null ? cfg.vipTier3AdsExtraShots : 3) : 0));
      const adsInterval = cfg.vipAdsCounterInterval != null ? cfg.vipAdsCounterInterval : 0.16;
      const adsDmg = cfg.vipAdsCounterDmg != null ? cfg.vipAdsCounterDmg : 25;
      const adsRange = cfg.vipAdsCounterRange != null ? cfg.vipAdsCounterRange : 20;
      if ((vip._vipAdsCD || 0) > 0) vip._vipAdsCD = Math.max(0, vip._vipAdsCD - dt);
      /* 2026-12-31 ADS 受击还击：独立冷却计时（时长与 ADS 同档：一档 10s / 二档起 7s） */
      if ((vip._vipHurtCD || 0) > 0) vip._vipHurtCD = Math.max(0, vip._vipHurtCD - dt);
      const _ALC = (global.SKSanity && global.SKSanity.ALERT) || {};
      const _hurtClueMaxAge = _ALC.adsHurtClueMaxAgeSec != null ? _ALC.adsHurtClueMaxAgeSec : 1.2;
      if (vip._vipHurtClue && ((G.playT || 0) - (vip._vipHurtClue.t || 0)) > _hurtClueMaxAge) vip._vipHurtClue = null;

      if ((vip._vipAdsCD || 0) <= 0 && Array.isArray(st.grenades) && st.grenades.length) {
        for (let gi = st.grenades.length - 1; gi >= 0; gi--) {
          const gr = st.grenades[gi];
          if (!gr || !gr.alien) continue;
          if (gr.phase !== 'flight' && gr.phase !== 'fuse') continue;
          const gd = Math.hypot((gr.x != null ? gr.x : gr.tx) - vip.x, (gr.y != null ? gr.y : gr.ty) - vip.y);
          if (gd > adsRadius) continue;
          /* 1) 立即销毁该颗手雷（不产生爆炸伤害）+ 护盾脉冲波纹特效 + 清晰提示/音效 */
          const gx = gr.x != null ? gr.x : gr.tx;
          const gy = gr.y != null ? gr.y : gr.ty;
          const thrower = (gr.owner != null && G.agents) ? G.agents[gr.owner] : null;
          st.grenades.splice(gi, 1);
          if (G.fx) {
            G.fx.push({ type: 'shield', x: gx, y: gy, t: 0.85, dur: 0.85 });
            G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.85, dur: 0.85 });
            G.fx.push({ type: 'impact', x: gx, y: gy, t: 0.45, dur: 0.45 });
          }
          if (st.tel && st.tel.vip) st.tel.vip.bursts++;
          /* 2) 进入 ADS 冷却（一档 10 秒 / 二档起 7 秒） */
          vip._vipAdsCD = adsCD;
          /* 3) 朝投掷者 / 手雷来袭反方向打出 3 发（三档 6 发）25 伤定向高速点射；
                仅当投掷者当前在博士真视野内（observerVisionAt）才精确跟踪，否则沿手雷来袭方向射击 */
          let tgtAl = null;
          let aimAng = Math.atan2(gy - vip.y, gx - vip.x);
          if (thrower && thrower.alive && !thrower.downed && !thrower.detained) {
            const td = Math.hypot(thrower.x - vip.x, thrower.y - vip.y);
            if (td <= adsRange) {
              const throwAng = Math.atan2(thrower.y - vip.y, thrower.x - vip.x);
              const visT = ctx.observerVisionAt ? !!ctx.observerVisionAt(vip.x, vip.y, false, throwAng, thrower.x, thrower.y) : false;
              if (visT) { tgtAl = thrower; aimAng = throwAng; }
            }
          }
          vip._vipAdsCounter = {
            left: adsShots,
            total: adsShots,
            t: 0,
            ang: aimAng,
            targetIdx: tgtAl ? tgtAl.i : -1,
            x: gx,
            y: gy,
            src: 'nade'
          };
          if (!G.simMode) {
            const dMe = (!G.spectMode && G.me) ? Math.hypot(G.me.x - vip.x, G.me.y - vip.y) : 0;
            if (G.spectMode || dMe <= 18) {
              if (ctx.toast) ctx.toast('博士 ADS 主动防御拦截手雷！朝来袭方向还击 ' + adsShots + ' 发点射！');
              if (ctx.banner) ctx.banner('博士 ADS 拦截手雷！护盾脉冲驱散 · ' + adsShots + ' 发 ' + adsDmg + ' 伤定向点射还击', 3.2);
            }
          }
          if (ctx.SND) {
            if (ctx.SND.explosion) ctx.SND.explosion(0.45);
            else if (ctx.SND.sabotage) ctx.SND.sabotage();
          }
          break;
        }
      }

      /* 2026-12-31 ADS 受击还击：博士本体/护盾中弹且受击还击冷却就绪 → 朝来袭方位还击一轮点射。
         冷却与 ADS 同档（一档 10s / 二档起 7s）但独立计时；正在点射时不覆盖、线索排队等本轮结束。 */
      if ((vip._vipHurtCD || 0) <= 0 && !vip._vipAdsCounter && vip._vipHurtClue) {
        const hc = vip._vipHurtClue;
        vip._vipHurtClue = null;
        const atk = (hc.idx != null && G.agents) ? G.agents[hc.idx] : null;
        if (atk && atk.alive && !atk.downed && !atk.detained && atk.alien !== vip.alien) {
          const tdH = Math.hypot(atk.x - vip.x, atk.y - vip.y);
          if (tdH <= adsRange) {
            const hurtAng = Math.atan2(atk.y - vip.y, atk.x - vip.x);
            const visH = ctx.observerVisionAt ? !!ctx.observerVisionAt(vip.x, vip.y, false, hurtAng, atk.x, atk.y) : false;
            vip._vipHurtCD = adsCD;
            vip._vipAdsCounter = {
              left: adsShots,
              total: adsShots,
              t: 0,
              ang: visH ? hurtAng : hc.ang,
              targetIdx: visH ? atk.i : -1,
              x: null,
              y: null,
              src: 'hurt'
            };
            if (st.tel && st.tel.vip) st.tel.vip.hurtCounters = (st.tel.vip.hurtCounters || 0) + 1;
            if (!G.simMode && !G.spectMode && G.me && G.me.i === hc.idx && ctx.toast) {
              ctx.toast('博士 ADS 受击反击！朝你开火方向还击 ' + adsShots + ' 发点射！');
            }
          }
        }
      }

      if (vip._vipAdsCounter && vip._vipAdsCounter.left > 0) {
        vip._vipAdsCounter.t -= dt;
        if (vip._vipAdsCounter.t <= 0) {
          vip._vipAdsCounter.t = adsInterval;
          vip._vipAdsCounter.left--;
          /* 每发优先跟踪"当前在真视野内"的存活目标（≤adsRange）；失去视野/不可用时沿既有还击方位盲射 */
          let ang = vip._vipAdsCounter.ang != null ? vip._vipAdsCounter.ang : 0;
          const tIdx = vip._vipAdsCounter.targetIdx;
          const tAl = (tIdx != null && tIdx >= 0 && G.agents) ? G.agents[tIdx] : null;
          if (tAl && tAl.alive && !tAl.downed && !tAl.detained) {
            const td = Math.hypot(tAl.x - vip.x, tAl.y - vip.y);
            const trackAng = Math.atan2(tAl.y - vip.y, tAl.x - vip.x);
            const aimNow = vip._aimAng != null ? vip._aimAng : trackAng;
            const visTrack = td <= adsRange && (!ctx.observerVisionAt || !!ctx.observerVisionAt(vip.x, vip.y, false, aimNow, tAl.x, tAl.y));
            if (visTrack) ang = trackAng;
            else vip._vipAdsCounter.targetIdx = -1;
          } else if (vip._vipAdsCounter.x != null) {
            ang = Math.atan2(vip._vipAdsCounter.y - vip.y, vip._vipAdsCounter.x - vip.x);
          }
          vip._vipAdsCounter.ang = ang;
          vip._aimAng = ang;
          vip.face = Math.cos(ang) >= 0 ? 1 : -1;
          const bSpd = 46;
          const bDist = Math.max(6, adsRange);
          G.bullets = G.bullets || [];
          G.bullets.push({
            owner: vip.i,
            x: vip.x,
            y: vip.y,
            vx: Math.cos(ang) * bSpd,
            vy: Math.sin(ang) * bSpd,
            ang: ang,
            t: bDist / bSpd,
            dmg: adsDmg,
            noHead: true,
            isBurst: true,
            isVipAds: true
          });
          if (st.tel && st.tel.vip) st.tel.vip.burstShots++;
          if (G.fx) {
            G.fx.push({
              type: 'muzzle',
              x: vip.x + Math.cos(ang) * 0.55,
              y: vip.y + Math.sin(ang) * 0.55,
              t: 0.14,
              dur: 0.14,
              ang: ang
            });
          }
          /* 护卫/博士枪声走局内音频实例 ctx.SND（BUG-06：原 global.SKSound 全仓不存在） */
          if (!G.simMode && ctx.SND && typeof ctx.SND.shot === 'function') {
            const sndRange = (global.SKSanity && global.SKSanity.SOUND && global.SKSanity.SOUND.shotR) || 20;
            const vol = typeof ctx.SND.volAt === 'function' ? ctx.SND.volAt(vip.x, vip.y, 0.78, sndRange) : 0.45;
            if (vol > 0.02) ctx.SND.shot(vol);
          }
          if (vip._vipAdsCounter.left <= 0) vip._vipAdsCounter = null;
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
          /* 200 等效治疗护盾：治疗开始即挂盾；治疗期间伏击方对博士/医疗无人机的伤害全部由 st.medShieldHp
             优先吸收，只要护盾 > 0 博士本体不扣血、无人机不掉耐久、治疗不中断；破盾由 absorbMedShield 立刻停治并推进航点 */
          if (!(st.medShieldHp > 0) && !st.medShieldBroken) {
            const shMax = cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200;
            st.medShieldMax = shMax;
            st.medShieldHp = shMax;
            st.medShieldBroken = false;
            if (G.fx) {
              G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.9, dur: 0.9 });
              if (mb && !G.medbotDead) G.fx.push({ type: 'shield', x: mb.x, y: mb.y, t: 0.9, dur: 0.9 });
            }
          }
          // 兜底中断：医疗无人机被击毁（护盾期间无人机不会被击毁）或护盾失效后血量异常下降
          if (G.medbotDead) {
            st.medShieldHp = 0;
            st.medHealing = false;
            st.medHealT = 0;
            st.medHealDone = true;
            if (st.tel && st.tel.heal) { st.tel.heal.interruptedBot++; st.tel.heal.gained += (st.medHealGained | 0); }
            st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
            vip._wpTargetIdx = -1;
            vip._pathCD = 0;
            if (!G.simMode && ctx.banner) ctx.banner('医疗无人机已被击毁！博士治疗中断，继续前行！', 3.5);
          } else if (!(st.medShieldHp > 0) && (vip._extHp | 0) < (st.medHealLastHp | 0)) {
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
            const p1Rate = cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 100;
            const p2Rate = cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 200;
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
              const _hpPrevMed = vip._extHp | 0;
              const hRes = global.SKSanity && global.SKSanity.hpHeal
                ? global.SKSanity.hpHeal(vip._extHp, tickHeal, fullHp)
                : { hp: Math.min(fullHp, (vip._extHp | 0) + tickHeal), gained: Math.max(0, Math.min(fullHp, (vip._extHp | 0) + tickHeal) - (vip._extHp | 0)) };
              vip._extHp = hRes.hp;
              st.medHealLastHp = hRes.hp;
              st.medHealGained = (st.medHealGained | 0) + hRes.gained;
              const _medGain = Math.max(0, (hRes.gained != null ? hRes.gained : ((vip._extHp | 0) - _hpPrevMed)));
              if (_medGain > 0 && ctx.pushHealPopup) ctx.pushHealPopup(vip, _medGain, { winSec: 0.4 });
            }
            /* V4.3.3 分阶段血量：治疗回血升档时移除低档收益并重置跨档状态 */
            syncVipTier(G, vip);

            st.medFxT = (st.medFxT || 0) - dt;
            if (st.medFxT <= 0) {
              st.medFxT = 0.6;
              if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.55, dur: 0.55 });
            }
            /* 治疗护盾低频脉冲波纹（护盾仍存在时） */
            st.medShieldFxT = (st.medShieldFxT || 0) - dt;
            if (st.medShieldFxT <= 0 && st.medShieldHp > 0) {
              st.medShieldFxT = 1.1;
              if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.45, dur: 0.45 });
            }
            if (st.medHealT <= 0) {
              const gained = st.medHealGained | 0;
              const shieldLeft = st.medShieldHp | 0;
              st.medHealing = false;
              st.medHealT = 0;
              st.medHealDone = true;
              /* 10 秒完整治疗结束：剩余护盾自然消散，治疗正常完成 */
              st.medShieldHp = 0;
              st.medShieldMax = 0;
              if (st.tel && st.tel.heal) { st.tel.heal.completed++; st.tel.heal.gained += gained; }
              st.wpIdx = Math.min(wps.length - 1, wpIdx + 1);
              vip._wpTargetIdx = -1;
              vip._pathCD = 0;
              if (G.fx) G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 1.2, dur: 1.2 });
              if (!G.simMode && ctx.banner) {
                ctx.banner('医疗无人机治疗完成！博士累计回复 +' + gained + ' 血（当前 ' + vip._extHp + '/' + fullHp + ' HP）' + (shieldLeft > 0 ? (' · 剩余护盾 ' + shieldLeft + ' 自然消散') : '') + '！', 4.0);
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
                const p = vipPickPath(ctx, vip.x, vip.y, cur[0], cur[1]);
                vip.path = (p && p.length) ? p : null;
              }
              st.vipMoving = true;
              /* moveSpeed(vip) 已含 vipSpeedMul 与二档 +0.5 米/秒 / 三档韧性减速（见 game.js moveSpeed） */
              const spd = (ctx.moveSpeed ? ctx.moveSpeed(vip) : 5) * 0.72;
              vipAdvance(ctx, vip, dt, spd, cur[0], cur[1]);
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
            const _wpChanged = vip._wpTargetIdx !== wpIdx;
            if (_wpChanged) { st._vipStuckT = 0; st._vipRecoverN = 0; }
            if (!vip.path || !vip.path.length || _wpChanged || (vip._pathCD || 0) <= 0) {
              vip._wpTargetIdx = wpIdx;
              vip._pathCD = 0.65;
              const p = vipPickPath(ctx, vip.x, vip.y, wp.x, wp.y);
              vip.path = (p && p.length) ? p : null;
            }
            /* moveSpeed(vip) 已含 vipSpeedMul 与二档 +0.5 米/秒 / 三档韧性减速（见 game.js moveSpeed） */
            const spd = (ctx.moveSpeed ? ctx.moveSpeed(vip) : 5);
            const _vx0 = vip.x, _vy0 = vip.y;
            if (ctx.stepMove) vipAdvance(ctx, vip, dt, spd, wp.x, wp.y);
            /* 路线卡死看门狗：等自动门（_doorWaitT）不算卡死；连续 0.75s 几乎无位移才触发脱困 */
            const _waitDoor = (vip._doorWaitT || 0) > 0.02;
            const _mvD = Math.hypot(vip.x - _vx0, vip.y - _vy0);
            if (_waitDoor || _mvD > 0.2 * dt * Math.max(1, spd)) {
              st._vipStuckT = 0;
            } else {
              st._vipStuckT = (st._vipStuckT || 0) + dt;
              if (st._vipStuckT >= 0.75) {
                st._vipStuckT = 0;
                if (st.tel && st.tel.vip) st.tel.vip.stuckRecover = (st.tel.vip.stuckRecover || 0) + 1;
                vipRecoverStuck(ctx, G, vip, wp, wpIdx, wps, st);
              }
            }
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
              const fullHp = vip._extHpMax || (cfg.vipHp != null ? cfg.vipHp : 3000);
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
                /* 治疗开始即挂 200 等效共享护盾（替代旧 2s 无敌）：护盾归零立刻停治，满 10s 自然消散 */
                const shMaxStart = cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200;
                st.medShieldHp = shMaxStart;
                st.medShieldMax = shMaxStart;
                st.medShieldBroken = false;
                st.medShieldFxT = 0;
                st.vipMoving = false;
                vip.moving = false;
                vip.path = null;
                vip._wpTargetIdx = -1;
                vip._pathCD = 0;
                if (G.fx) {
                  G.fx.push({ type: 'shield', x: vip.x, y: vip.y, t: 0.9, dur: 0.9 });
                  if (G.bots && G.bots.medbot && !G.medbotDead) {
                    G.fx.push({ type: 'shield', x: G.bots.medbot.x, y: G.bots.medbot.y, t: 0.9, dur: 0.9 });
                  }
                }
                if (!G.simMode && ctx.banner) {
                  const p1s = cfg.medHealPhase1Sec != null ? cfg.medHealPhase1Sec : 5;
                  const p1r = cfg.medHealPhase1Rate != null ? cfg.medHealPhase1Rate : 100;
                  const p2r = cfg.medHealPhase2Rate != null ? cfg.medHealPhase2Rate : 200;
                  ctx.banner('博士正在' + roomLabel(ctx, 'med') + '接受无人机治疗（前' + p1s + 's每秒+' + p1r + '血，后' + Math.max(0, medHealSec - p1s) + 's每秒+' + p2r + '血，共+' + Math.round(p1s * p1r + Math.max(0, medHealSec - p1s) * p2r) + '）· 获得 ' + shMaxStart + ' 等效治疗护盾（打穿即停治）· 护卫队全面警戒！', 4.5);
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
          /* 行进阶段因光环内没有护卫而停滞（含在上一舱防区姿态中博士试图离开的情形） */
          st._vipStallNoGuard = !!(guardsNear <= 0 && wp && !st.vipArrived && !((st.inspectT || 0) > 0) && !st.medHealing);
        }
      } else {
        st.vipMoving = false;
      }

      /* 博士停滞时指派「护送职责」：仅一名近处健康护卫切换职责进入光环带路（优先级高于阵型/防区） */
      updateVipEscortDuty(ctx, G, vip, st, cfg);

      /* 巡检进度只增不减：路径中心/绕圈/短暂滑步都不回退 */
      st.vipProg = Math.max(st.vipProg || 0, computeVipProg(vip, st));
    },

    onKill: function (ctx, killer, victim) {
      const G = ctx.G;
      const st = G && G.modeState;
      const cfg = getCfg(ctx);
      if (!st || !victim) return;
      if (victim._isVip) {
        st.vipDead = true;
        victim._vipAdsCounter = null;
        victim._vipHurtClue = null;
        victim._vipTierShieldHp = 0;
        victim._vipTierShieldMax = 0;
        victim._vipTierFxT = 0;
        st.medHealing = false;
        st.medShieldHp = 0;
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
      const st = G.modeState || {};
      const vip = getVip(G);
      const B = global.SKBotBase;
      const econ = global.SKWeaponEcon;
      const dStep = dt > 0 ? dt : 0.016;
      if ((a._pathCD || 0) > 0) a._pathCD = Math.max(0, a._pathCD - dStep);
      /* _aiFireCD / _aiBurstPauseT 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */

      if (!a.alien) {
        /* ================= 护卫方 AI：步枪短点射 + 避雷位移 + 空匣换弹后撤 + 10 人环形阵型 ================= */
        const gp = B ? B.profile('escort', 'guard') : {};
        const tacUltG = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
        const stAlert = !!st.medHealing;
        /* 2026-12-31 受袭还击：每帧汇总枪声/枪口焰/中弹线索（带误差方位），供转向扫掠、追兵推进与盲射压制 */
        const SA = global.SKBotAlert || null;
        const diffG = (B && typeof B.getDiffProfile === 'function') ? B.getDiffProfile(G, a) : null;
        const alertInfo = (SA && typeof SA.tick === 'function') ? SA.tick(ctx, a, dStep, diffG) : null;
        const alertActive = !!(alertInfo && alertInfo.active);
        /* 警戒波次结束才清空追兵指派，保证同一波次内追兵固定、不随走位循环换人 */
        if (!alertActive && st && st._escAssaultSet) st._escAssaultSet = null;
        const nowVH0 = G.playT != null ? G.playT : 0;
        const vipHurtRecent = !!(tacUltG && vip && vip._vipHurtClue && (nowVH0 - (vip._vipHurtClue.t || 0)) < 3.5);
        const stAlertNow = stAlert || alertActive || vipHurtRecent;
        const doorInfo = B ? B.nearestDoor(G, a.x, a.y) : { door: null, dist: 1e9 };
        const nearDoorObj = doorInfo.door;
        const nearDoorD = doorInfo.dist;
        const nearDoorNow = nearDoorD < 1.65;
        /* 2026-12-31：只有真实受阻门（_doorWaitT）才触发后撤；开放通口贴门不再把护卫弹回门外造成门口拥堵 */
        const doorBlockedNow = nearDoorNow && ((a._doorWaitT || 0) > 0.12);

        const inDarkRoom = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
        const bestDistCap = (stAlertNow || doorBlockedNow)
          ? (inDarkRoom ? (gp.alertRangeDark != null ? gp.alertRangeDark : 8.5) : (gp.alertRangeLit != null ? gp.alertRangeLit : 13.5))
          : (inDarkRoom ? (gp.fireRangeDark != null ? gp.fireRangeDark : 7.0) : (gp.fireRangeLit != null ? gp.fireRangeLit : 11.0));
        const scan = B
          ? B.findNearestEnemy(ctx, a, bestDistCap, function (al) { return !!al.alien; })
          : { tgt: null, dist: 1e9 };
        let bestEnemy = scan.tgt;
        let bestDist = scan.dist;
        /* 终极护卫集火协同（零透视：仅在自身合法视野与射程内筛选对博士威胁最大的可见伏击者，集中火力秒杀） */
        if (tacUltG && bestEnemy && vip && vip.alive && !vip.downed && G && Array.isArray(G.agents)) {
          let focusTgt = bestEnemy;
          let focusDist = bestDist;
          let focusSc = 1e9;
          for (let fi = 0; fi < G.agents.length; fi++) {
            const fa = G.agents[fi];
            if (!fa || !fa.alive || fa.downed || !fa.alien) continue;
            const dSelf = Math.hypot(fa.x - a.x, fa.y - a.y);
            if (dSelf > bestDistCap) continue;
            if (ctx.observerVisionAt && !ctx.observerVisionAt(a.x, a.y, false, a.aim != null ? a.aim : 0, fa.x, fa.y)) continue;
            if (ctx.losNow && !ctx.losNow(a.x, a.y, fa.x, fa.y)) continue;
            if (ctx.smokeBlocks && ctx.smokeBlocks(a.x, a.y, fa.x, fa.y)) continue;
            const dToVip = Math.hypot(fa.x - vip.x, fa.y - vip.y);
            const losToVip = (!ctx.losNow || ctx.losNow(fa.x, fa.y, vip.x, vip.y));
            const faHp = fa._extHp != null ? fa._extHp : 100;
            const scF = dToVip * 0.75 + dSelf * 0.35 - (losToVip ? 3.5 : 0) - (faHp <= 50 ? 2.8 : 0);
            if (scF < focusSc) { focusSc = scF; focusTgt = fa; focusDist = dSelf; }
          }
          bestEnemy = focusTgt;
          bestDist = focusDist;
        }
        /* 终极护卫受袭方位响应：无可见敌人时若博士 2.5s 内刚遭射击，立即转向博士受击方位扫敌（零透视、复用合法 _vipHurtClue） */
        if (tacUltG && !bestEnemy && vip && vip._vipHurtClue && B && B.updateFacing) {
          const vhc = vip._vipHurtClue;
          const nowVH = G.playT != null ? G.playT : 0;
          if (vhc.ang != null && (nowVH - (vhc.t || 0)) < 2.5) {
            B.updateFacing(a, a.x + Math.cos(vhc.ang) * 4, a.y + Math.sin(vhc.ang) * 4);
          }
        }

        /* ---- 1. 高优先级躲避手雷：落点/当前位置 ≤ nadeDodgeRadius 格时，沿反方向撤出 3.2~4.0 米 ---- */
        const nadeDodgeR = gp.nadeDodgeRadius != null ? gp.nadeDodgeRadius : 2.8;
        const threatNade = findGuardNadeThreat(G, a, nadeDodgeR);
        if (threatNade) {
          const dMin = gp.nadeDodgeDistMin != null ? gp.nadeDodgeDistMin : 3.2;
          const dMax = gp.nadeDodgeDistMax != null ? gp.nadeDodgeDistMax : 4.0;
          a._nadeDodgeT = 1.0;
          /* 避雷落点防抖（2026-12-31）：同一颗雷只选一次落点，抵达/落点失效/换雷才重选，不再 0.25s 随机换向抖动 */
          {
            a._nadeDodgeRecalcT = 0;
            if (a._nadeDodgePt && a._nadeDodgeForG === threatNade.g) {
              const _ndOk = (!ctx.free || ctx.free(a._nadeDodgePt[0], a._nadeDodgePt[1])) &&
                Math.hypot(a._nadeDodgePt[0] - threatNade.x, a._nadeDodgePt[1] - threatNade.y) >= dMin - 0.35;
              if (_ndOk) { /* 保持当前落点 */ }
              else a._nadeDodgePt = null;
            }
            if (!a._nadeDodgePt) {
              a._nadeDodgeForG = threatNade.g;
              const gx = threatNade.x, gy = threatNade.y;
            const away = Math.atan2(a.y - gy, a.x - gx);
            const wantD = dMin + Math.random() * Math.max(0, dMax - dMin);
            let pick = pickEscapePoint(ctx, a, away, wantD, [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]);
            if (!pick || Math.hypot(pick[0] - gx, pick[1] - gy) < dMin) {
              const fx = gx + Math.cos(away) * (wantD + 0.8);
              const fy = gy + Math.sin(away) * (wantD + 0.8);
              const nf = ctx.nearestFree ? ctx.nearestFree(fx, fy) : null;
              if (nf && Math.hypot(nf[0] - gx, nf[1] - gy) >= dMin - 0.2) pick = nf;
            }
              a._nadeDodgePt = pick;
            }
          }
          const dp = a._nadeDodgePt;
          if (dp && Math.hypot(dp[0] - a.x, dp[1] - a.y) > 0.35) {
            moveAiTo(ctx, a, dp[0], dp[1], dStep, 0.3);
          } else {
            a.path = null; a.moving = false;
          }
          if (bestEnemy) aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
          return true;
        }
        if ((a._nadeDodgeT || 0) > 0) {
          /* 手雷引爆或被博士 ADS 拦截后：走完最后一段撤离位移再回归阵型 */
          a._nadeDodgeT = Math.max(0, a._nadeDodgeT - dStep);
          const dp = a._nadeDodgePt;
          if (dp && Math.hypot(dp[0] - a.x, dp[1] - a.y) > 0.5 && a._nadeDodgeT > 0) {
            moveAiTo(ctx, a, dp[0], dp[1], dStep, 0.3);
            if (bestEnemy) aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
            return true;
          }
          a._nadeDodgePt = null;
          a._nadeDodgeForG = null;
        }

        /* 武器状态机（切手枪机动 / 换弹 / 换弹时近距切手枪由 manageWeaponState 统一处理） */
        const wsInit = (B && B.manageWeaponState) ? B.manageWeaponState(ctx, a, bestEnemy || null, bestEnemy ? bestDist : 1e9) : null;
        /* 步枪主备弹均空且手枪有弹：显式切至副武器槽位 */
        if (econ && (a._rifleMag | 0) <= 0 && (a._rifleReserve | 0) <= 0 && (a._pistolAmmo | 0) > 0 && a._weaponSlot !== 2) {
          econ.switchSlot(G, a, 2);
        }
        const ws = wsInit;

        /* ---- 1.45 职责切换（2026-12-31）：残血护卫进光环回血 / 博士停滞时护送职责（优先级高于阵型/防区） ---- */
        const hpMaxGD = (a._extHpMax | 0) || (cfg.guardHp != null ? cfg.guardHp : 100);
        const hpCurGD = a._extHp == null ? hpMaxGD : a._extHp;
        const baseHealFrac = cfg.guardHealHpFrac != null ? cfg.guardHealHpFrac : 0.5;
        const healFracGD = (tacUltG && st.medHealing && bestEnemy && bestDist <= 7.5) ? 0.38 : baseHealFrac;
        const lowHpGD = hpCurGD <= hpMaxGD * healFracGD + 1e-6;
        const fullHpGD = (tacUltG && bestEnemy && bestDist <= bestDistCap) ? (hpCurGD >= hpMaxGD * 0.85) : (hpCurGD >= hpMaxGD - 0.5);
        const healSeekR = cfg.guardHealSeekRange != null ? cfg.guardHealSeekRange : 10.0;
        const dVipDuty = (vip && vip.alive && !vip.downed) ? Math.hypot(vip.x - a.x, vip.y - a.y) : 1e9;
        if (a._escDuty === 'heal') {
          if (fullHpGD || !vip || !vip.alive || vip.downed || dVipDuty > healSeekR * 1.6) a._escDuty = null;
        } else if (lowHpGD && dVipDuty <= healSeekR && vip && vip.alive && !vip.downed) {
          a._escDuty = 'heal';
        }
        if ((a._escDuty === 'heal' || a._escDuty === 'escort') && vip && vip.alive && !vip.downed) {
          const followR = a._escDuty === 'escort' ? 1.5 : 1.9;
          if (dVipDuty > followR) {
            moveAiTo(ctx, a, vip.x, vip.y, dStep, 0.3);
          } else if (bestEnemy && bestDist <= bestDistCap && B && B.combatFootwork) {
            /* 贴身随行/回血时若接敌：围绕博士小半径稳定横移射击 */
            B.combatFootwork(ctx, a, bestEnemy, bestDist, dStep, {
              anchor: { x: vip.x, y: vip.y, maxR: followR - 0.1 }, radius: 0.45, prefMin: 2.5, prefMax: 6.0
            });
          } else {
            a.path = null;
            a.moving = false;
          }
          if (bestEnemy && bestDist <= bestDistCap) aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
          return true;
        }

        /* ---- 1.5 受袭还击（2026-12-31）：线索 → 反应延迟 → 追兵推进/留队扫掠 → 真视野看见后还击 ----
           线索只提供带误差方位（SKBotAlert），精确开火仍走 findNearestEnemy（observerVisionAt）+ aiBurstFire；
           盲射压制只由追兵、线索新鲜时触发（大散布、耗弹、限频）。 */
        if (alertActive && SA && typeof SA.respondGuard === 'function') {
          const handled = SA.respondGuard(ctx, a, dStep, alertInfo, {
            vip: vip, gp: gp, diff: diffG, cfg: cfg,
            guards: collectAliveGuards(G),
            bestEnemy: bestEnemy, bestDist: bestDist, bestDistCap: bestDistCap,
            slotPt: a._slotPt || null,
            burst: function (tg, d, r) { return aiBurstFire(ctx, a, tg, d, gp, r); }
          });
          if (handled) return true;
        }

        /* ---- 2. 提前量护卫分流：前出至刚激活机器人附近布防（保留原逻辑 + 步枪短点射） ---- */
        if (a._preemptBot && !(tacUltG && st.medHealing && (st.medShieldHp || 0) > 0) && isPreemptWindow(ctx, G, vip, a._preemptBot)) {
          const bp = ctx.botPos ? ctx.botPos(a._preemptBot) : null;
          if (bp) {
            a._slotCD = Math.max(0, (a._slotCD || 0) - dStep);
            const peers = collectAliveGuards(G);
            const _preAtSpot = !!(a._preemptSpot && Math.hypot(a._preemptSpot[0] - a.x, a._preemptSpot[1] - a.y) <= 0.9);
            if (!a._preemptSpot || a._preemptFor !== a._preemptBot || (a._slotCD <= 0 && _preAtSpot)) {
              a._slotCD = 1.4;
              a._preemptFor = a._preemptBot;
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
                  doorPad: gp.doorAvoidR != null ? gp.doorAvoidR : 1.9,
                  crowdPad: gp.crowdAvoidR != null ? gp.crowdAvoidR : 1.9,
                  peers: peers,
                  anchor: bp,
                  anchorMaxR: 3.6,
                  enemy: bestEnemy,
                  prefMin: gp.prefRangeMin != null ? gp.prefRangeMin : 3.2,
                  prefMax: gp.prefRangeMax != null ? gp.prefRangeMax : 6.8
                }) : 0;
                if (sc > pickSc) { pickSc = sc; pick = cp; }
              }
              a._preemptSpot = pick || [bp.x, bp.y];
            }
            const dSpot = Math.hypot(a._preemptSpot[0] - a.x, a._preemptSpot[1] - a.y);
            if (dSpot > 2.1) {
              moveAiTo(ctx, a, a._preemptSpot[0], a._preemptSpot[1], dStep, 0.45);
            } else if (bestEnemy && bestDist <= bestDistCap && B && B.combatFootwork) {
              B.combatFootwork(ctx, a, bestEnemy, bestDist, dStep, {
                anchor: { x: a._preemptSpot[0], y: a._preemptSpot[1], maxR: 1.7 }, radius: 0.8, prefMin: 3.2, prefMax: 6.8
              });
            } else {
              a.path = null;
              a.moving = false;
            }
            if (bestEnemy) aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
            return true;
          }
        } else if (a._preemptBot) {
          a._preemptBot = null;
        }

        /* ---- 3. 空匣换弹后撤：_rifleReloadT > 0 且距离最近可见伏击者 <8 米时，向博士后侧/远离敌方后撤 1.5~2.5 米 ---- */
        const reloadingNow = (a._rifleReloadT || 0) > 0 || !!(ws && ws.reloading && ws.slot === 1);
        const relThreatD = gp.reloadRetreatEnemyDist != null ? gp.reloadRetreatEnemyDist : 8.0;
        if (reloadingNow && bestEnemy && bestDist < relThreatD) {
          a._reloadRetreatCD = (a._reloadRetreatCD || 0) - dStep;
          const _rrOk = !!(a._reloadRetreatPt && (!ctx.free || ctx.free(a._reloadRetreatPt[0], a._reloadRetreatPt[1])));
          const _rrMoved = !a._reloadRetreatFor || Math.hypot(bestEnemy.x - a._reloadRetreatFor[0], bestEnemy.y - a._reloadRetreatFor[1]) > 2.0;
          if (!a._reloadRetreatPt || !_rrOk || (a._reloadRetreatCD <= 0 && _rrMoved)) {
            a._reloadRetreatCD = 0.9;
            a._reloadRetreatFor = [bestEnemy.x, bestEnemy.y];
            const rMin = gp.reloadRetreatMin != null ? gp.reloadRetreatMin : 1.5;
            const rMax = gp.reloadRetreatMax != null ? gp.reloadRetreatMax : 2.5;
            const awayAng = Math.atan2(a.y - bestEnemy.y, a.x - bestEnemy.x);
            let ang = awayAng;
            if (vip && vip.alive && !vip.downed) {
              const backAng = Math.atan2(a.y - vip.y, a.x - vip.x);
              const bx = Math.cos(awayAng) * 0.7 + Math.cos(backAng) * 0.6;
              const by = Math.sin(awayAng) * 0.7 + Math.sin(backAng) * 0.6;
              if (Math.abs(bx) + Math.abs(by) > 0.05) ang = Math.atan2(by, bx);
            }
            const rDist = rMin + Math.random() * Math.max(0, rMax - rMin);
            a._reloadRetreatPt = pickEscapePoint(ctx, a, ang, rDist, [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]);
          }
          const rp = a._reloadRetreatPt;
          if (rp && Math.hypot(rp[0] - a.x, rp[1] - a.y) > 0.3) {
            moveAiTo(ctx, a, rp[0], rp[1], dStep, 0.3);
          } else if (ws && ws.slot === 2 && ws.canFire && bestEnemy && B && B.combatFootwork) {
            B.combatFootwork(ctx, a, bestEnemy, bestDist, dStep, { prefMin: 3.2, prefMax: 6.5 });
          } else {
            a.path = null; a.moving = false;
          }
          /* 若切了副手枪（近距有弹）仍可用点射还击 */
          if (ws && ws.slot === 2 && ws.canFire) aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
          return true;
        }
        if (!reloadingNow) a._reloadRetreatPt = null;

        /* ---- 4. 交火掩体走位与步枪短点射（统一接母底 SKBotBase.tickCoverCombat，修掉隔 glass 瞎打） ---- */
        if (bestEnemy && bestDist <= bestDistCap) {
          const shotBlocked = !!(B && B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, bestEnemy.x, bestEnemy.y, null, ctx.M));
          const noLos = !!(ctx.losNow && !ctx.losNow(a.x, a.y, bestEnemy.x, bestEnemy.y));
          const auraRNow = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5;
          const ultAggressiveGuard = !!(tacUltG && (st.medHealing || vipHurtRecent) && !reloadingNow && hpCurGD >= hpMaxGD * 0.65);
          const combatAuraMul = ultAggressiveGuard ? 1.65 : 1.15;
          const cartAnchor = (vip && vip.alive && !vip.downed)
            ? { x: vip.x, y: vip.y, maxR: auraRNow + (ultAggressiveGuard ? 4.0 : 1.2) }
            : null;
          const dVipNow = (vip && vip.alive && !vip.downed) ? Math.hypot(vip.x - a.x, vip.y - a.y) : 0;
          let covRes = null;
          if (B && B.tickCoverCombat && (shotBlocked || noLos || (!doorBlockedNow && dVipNow <= auraRNow * combatAuraMul))) {
            covRes = B.tickCoverCombat(ctx, a, dStep, bestEnemy, {
              anchor: cartAnchor,
              maxDist: 5.5,
              preferHalfCover: true
            });
          }
          if (!shotBlocked && (!covRes || covRes.canShoot !== false)) {
            aiBurstFire(ctx, a, bestEnemy, bestDist, gp, bestDistCap);
          }
          if (covRes && covRes.handled && (shotBlocked || noLos || (!doorBlockedNow && dVipNow <= auraRNow * combatAuraMul))) {
            return true;
          }
        }

        /* ---- 5. 护卫阵型 / 防区选位（抵达目标舱或停步巡检时切换威胁扇区防区；否则 10 人环形阵型） ---- */
        if (vip && vip.alive && !vip.downed) {
          const auraR = cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5;
          a._slotCD = Math.max(0, (a._slotCD || 0) - dStep);
          const guardPeers = collectAliveGuards(G);
          const crowdedNow = B ? B.isCrowded(guardPeers, a, 1.45) : false;
          const wpsG = st.wps || [];
          const _wIdxG = Math.max(0, Math.min(wpsG.length - 1, st.wpIdx | 0));
          const curWpG = wpsG[_wIdxG];
          const prevWpG = wpsG[Math.max(0, _wIdxG - 1)];
          const vipRoomNow = (ctx.roomIdAt && vip) ? ctx.roomIdAt(vip.x, vip.y) : null;
          const defenseNow = !!((st.inspectT || 0) > 0 || (curWpG && (st.wpIdx | 0) >= 1 && (curWpG.rid === vipRoomNow || (prevWpG && prevWpG.rid === vipRoomNow))));

          if (defenseNow) {
            /* 2026-12-31 防区姿态：博士抵达目标舱（含仓库）或停步巡检时，
               全队按威胁轴向分扇区在光环/侧通道就地设防（互斥指派防扎堆、优先同舱掩体位）。 */
            let fwdAngD = 0;
            if (vip.path && vip.path.length) fwdAngD = Math.atan2(vip.path[0][1] - vip.y, vip.path[0][0] - vip.x);
            else if (curWpG) fwdAngD = Math.atan2(curWpG.y - vip.y, curWpG.x - vip.x);
            let fallbackThreat = fwdAngD;
            if (vipRoomNow === 'warehouse') fallbackThreat = Math.atan2(18.1 - vip.y, 36.0 - vip.x);
            const threatD = escortThreatInfo(ctx, G, vip, st, a, fallbackThreat);
            const sig = (vipRoomNow || '-') + '|' + guardPeers.length + '|' + Math.round(vip.x / 1.2) + ',' + Math.round(vip.y / 1.2) + '|' + Math.round(threatD.ang * 1.6);
            const nowT = (G.t != null ? G.t : 0);
            if (st._defSig !== sig || st._defTickAt == null || Math.abs(nowT - st._defTickAt) > 1.0) {
              st._defSig = sig;
              st._defTickAt = nowT;
              assignGuardDefenseSlots(ctx, G, vip, gp, guardPeers, threatD, vipRoomNow);
            }
            const dsp = a._defSpot;
            if (dsp) {
              const dSlotD = Math.hypot(dsp[0] - a.x, dsp[1] - a.y);
              if (dSlotD > 1.7) {
                moveAiTo(ctx, a, dsp[0], dsp[1], dStep, 0.4);
              } else if (bestEnemy && bestDist <= bestDistCap && B && B.combatFootwork) {
                /* 防区到位接敌：围绕防区点稳定横移射击，不原地站桩 */
                B.combatFootwork(ctx, a, bestEnemy, bestDist, dStep, {
                  anchor: { x: dsp[0], y: dsp[1], maxR: 1.4 }, radius: 0.75, prefMin: 3.2, prefMax: 6.8
                });
              } else {
                a.path = null;
                a.moving = false;
              }
            }
            return true;
          }
          st._defSig = null; st._defTickAt = null;
          a._defSpot = null;

          /* 阵型槽位防抖（2026-12-31）：在途/已在位不每帧重算槽位；只有没点位、被门堵、
             博士移动超过 1.35 米、槽位越出光环或警戒/阵型切换、或到点后周期微调才重选 */
          const _slotNowD = a._slotPt ? Math.hypot(a._slotPt[0] - a.x, a._slotPt[1] - a.y) : 1e9;
          const _slotOut = !a._slotPt || Math.hypot(a._slotPt[0] - vip.x, a._slotPt[1] - vip.y) > auraR * 0.95;
          const _vipMovedSlot = !a._slotFor || Math.hypot(vip.x - a._slotFor[0], vip.y - a._slotFor[1]) > 1.35;
          if (!a._slotPt || doorBlockedNow || _slotOut || _vipMovedSlot || a._slotAlert !== stAlert || (a._slotCD <= 0 && _slotNowD > 1.25)) {
            a._slotCD = 1.5 + Math.random() * 0.35;
            a._slotFor = [vip.x, vip.y];
            a._slotAlert = stAlert;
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
            /* 满血护卫偏外侧值守（让出内圈给残血回血护卫），非满血保持内圈站位 */
            const _fmGD = (a._extHpMax | 0) || (cfg.guardHp != null ? cfg.guardHp : 100);
            const _fcGD = a._extHp == null ? _fmGD : a._extHp;
            const fullNowGD = _fcGD >= _fmGD - 0.5;
            const baseDist = stAlert
              ? (fullNowGD ? Math.min(auraR - 0.25, slot.dist + 0.7) : slot.dist)
              : (fullNowGD ? Math.min(auraR - 0.30, slot.dist + 0.85) : Math.min(auraR * 0.90, slot.dist));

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
            } else if (bestEnemy && bestDist <= (gp.kiteDist != null ? gp.kiteDist : 3.0)) {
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
                    doorPad: gp.doorAvoidR != null ? gp.doorAvoidR : 1.9,
                    crowdPad: gp.crowdAvoidR != null ? gp.crowdAvoidR : 1.9,
                    peers: guardPeers,
                    anchor: vip,
                    anchorMaxR: auraR * 0.95,
                    relaxAnchor: doorBlockedNow,
                    enemy: bestEnemy,
                    prefMin: gp.prefRangeMin != null ? gp.prefRangeMin : 3.2,
                    prefMax: gp.prefRangeMax != null ? gp.prefRangeMax : 6.8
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
            moveAiTo(ctx, a, pt[0], pt[1], dStep, 0.45);
          } else if (bestEnemy && bestDist <= bestDistCap && B && B.combatFootwork) {
            /* 已在阵型位且接敌：围绕站位点稳定横移射击，不原地站桩 */
            B.combatFootwork(ctx, a, bestEnemy, bestDist, dStep, {
              anchor: { x: pt[0], y: pt[1], maxR: 1.0 }, radius: 0.65, prefMin: 3.2, prefMax: 6.8
            });
          } else {
            a.path = null;
            a.moving = false;
          }
        }
        return true;
      }

      /* ================= 伏击方 AI：中远距游击（6.5~12 米） + 残血回血拉扯 + 手雷破盾/逼位 ================= */
      const ap = B ? B.profile('escort', 'ambush') : {};
      const tacUltAmb = !!(B && B.isTacticalUltimate && B.isTacticalUltimate(G, a));
      const inDark = B ? B.inDarkRoom(ctx, a.x, a.y) : false;
      const fireRange = inDark
        ? (ap.fireRangeDark != null ? ap.fireRangeDark : 8.5)
        : (ap.fireRangeLit != null ? ap.fireRangeLit : 13.5);
      if (a.knife !== 0 || a.knifeCD !== 0) { a.knife = 0; a.knifeCD = 0; }

      /* ---- 1. 残血撤退回血态（≤50% 触发；≥80% 或满血恢复，上限 7s；终极档平时 55% 提前脱战保命，医疗护盾期压至 22% 拼破盾） ---- */
      const hpMaxA = (a._extHpMax | 0) || (cfg.ambushHp != null ? cfg.ambushHp : 100);
      const hpCurA = a._extHp == null ? hpMaxA : a._extHp;
      const hpFracA = hpMaxA > 0 ? hpCurA / hpMaxA : 1;
      const medShieldActive = !!(st.medHealing && (st.medShieldHp || 0) > 0);
      const vipLowHpEnd = !!(vip && vip.alive && !vip.downed && ((vip._extHp != null ? vip._extHp : 9999) <= 550 || (st.wpIdx | 0) >= 8));
      const retFrac = tacUltAmb
        ? ((medShieldActive || vipLowHpEnd) ? 0.20 : 0.44)
        : (ap.retreatHpFrac != null ? ap.retreatHpFrac : 0.5);
      const recFrac = tacUltAmb
        ? ((medShieldActive || vipLowHpEnd) ? 0.50 : 0.78)
        : (ap.recoverHpFrac != null ? ap.recoverHpFrac : 0.8);
      const retMaxSec = tacUltAmb ? 5.2 : (ap.retreatMaxSec != null ? ap.retreatMaxSec : 7.0);
      const safeDist = ap.retreatSafeDist != null ? ap.retreatSafeDist : 11.0;
      if (!a._aiRetreating) {
        a._aiRetreatCd = Math.max(0, (a._aiRetreatCd || 0) - dStep);
        if (hpFracA <= retFrac && (a._aiRetreatCd || 0) <= 0) {
          a._aiRetreating = true;
          a._aiRetreatT = 0;
          a._aiRetreatPt = null;
          a._aiRetreatRecalcT = 0;
        }
      } else {
        a._aiRetreatT = (a._aiRetreatT || 0) + dStep;
        if (hpFracA >= recFrac || a._aiRetreatT >= retMaxSec) {
          /* 达血量恢复阈值即结束；若因 7s 上限退出但血量仍低，留 2s 重整间隔防止「退出即重进」死循环 */
          a._aiRetreatCd = (hpFracA >= recFrac) ? 0 : 2.0;
          a._aiRetreating = false;
          a._aiRetreatT = 0;
          a._aiRetreatPt = null;
        }
      }
      if (a._aiRetreating) {
        let threat = null, threatD = 1e9;
        for (let i = 0; i < G.agents.length; i++) {
          const h = G.agents[i];
          if (!h || h.alien || !h.alive || h.downed || h.detained) continue;
          const d = Math.hypot(h.x - a.x, h.y - a.y);
          if (d < threatD) { threatD = d; threat = h; }
        }
        /* 附近有可用管道且冷却就绪 → 优先钻管道脱离交火区（出口远离威胁） */
        if (threat && threatD < safeDist + 4 && ambushEscapePipe(ctx, G, a, threat, cfg, ap, safeDist)) {
          a._aiRetreatPt = null;
          a._aiRetreatRecalcT = 0;
          return true;
        }
        a._aiRetreatRecalcT = (a._aiRetreatRecalcT || 0) - dStep;
        /* 后撤落点防抖：同一威胁只选一次，抵达/落点失效/威胁移动超过 2.2 米才重选 */
        const _retOk = !!(a._aiRetreatPt && (!ctx.free || ctx.free(a._aiRetreatPt[0], a._aiRetreatPt[1])) &&
          (!threat || Math.hypot(a._aiRetreatPt[0] - threat.x, a._aiRetreatPt[1] - threat.y) >= safeDist * 0.8));
        const _thMoved = !!(threat && a._aiRetreatFor && Math.hypot(threat.x - a._aiRetreatFor[0], threat.y - a._aiRetreatFor[1]) > 2.2);
        if (!a._aiRetreatPt || !_retOk || (a._aiRetreatRecalcT <= 0 && _thMoved)) {
          a._aiRetreatRecalcT = 0.9;
          a._aiRetreatPt = threat ? pickRetreatEscapePoint(ctx, G, a, threat, safeDist) : null;
          a._aiRetreatFor = threat ? [threat.x, threat.y] : null;
        }
        const rp = a._aiRetreatPt;
        if (rp && Math.hypot(rp[0] - a.x, rp[1] - a.y) > 0.4) {
          moveAiTo(ctx, a, rp[0], rp[1], dStep, 0.35);
        } else {
          a.path = null; a.moving = false;
        }
        return true;
      }

      /* ---- 1.5 开局仓库机动堵截（wpIdx <= 1）：不再在仓库正中呆站，改为
         · 博士未进仓库：按角色分侧翼占仓库内掩体/射界位并盯住南入口，待机定时换位；
         · 博士进仓库：随博士位置动态刷新堵截点（5.2~11 米），有视线即短点射+手雷，
           被压近则仓库内拉扯换位，打完一轮/无视线即换下一掩体位。 ---- */
      if ((st.wpIdx | 0) <= 1) {
        const whRm = (ctx.roomById ? ctx.roomById('warehouse') : null) || (ctx.M && ctx.M.rooms ? ctx.M.rooms.find(function (r) { return r.id === 'warehouse'; }) : null);
        const ambAlive = [];
        let roleIdx = 0;
        for (let i = 0; i < G.agents.length; i++) {
          const o = G.agents[i];
          if (o && o.alien && o.alive && !o.downed) { if (o === a) roleIdx = ambAlive.length; ambAlive.push(o); }
        }
        a._whCD = Math.max(0, (a._whCD || 0) - dStep);
        const vipInWh = !!(vip && vip.alive && !vip.downed && ctx.roomIdAt && ctx.roomIdAt(vip.x, vip.y) === 'warehouse');
        const movedFocus = !!(vip && a._whForVip && Math.hypot(vip.x - a._whForVip[0], vip.y - a._whForVip[1]) > 2.2);
        const switchNow = !!a._whSwitch;
        const _atWhSpot = !!(a._whSpot && Math.hypot(a._whSpot[0] - a.x, a._whSpot[1] - a.y) <= 0.9);
        /* 仓库堵截点防抖：在途期间不重选，只有到点后才按冷却换位（或博士位移 >2.2m / 进出仓库 / 被压近换位） */
        if (!a._whSpot || (_atWhSpot && a._whCD <= 0) || movedFocus || a._whRoomWas !== vipInWh || switchNow) {
          const ns = pickAmbushWhSpot(ctx, G, a, vip, st, cfg, ap, roleIdx, ambAlive.length, a._whSpot, switchNow);
          if (ns) {
            a._whPrev = a._whSpot;
            a._whSpot = ns;
            a._whForVip = vip ? [vip.x, vip.y] : null;
            a._whRoomWas = vipInWh;
            a._whCD = 1.6 + Math.random() * 0.4;
            a._whSwitch = false;
          } else if (switchNow) {
            a._whSwitch = false;
            a._whCD = 0.5;
          }
        }
        const scanA = B ? B.findNearestEnemy(ctx, a, fireRange, function (h) { return !h.alien; }) : { tgt: null, dist: 1e9 };
        const tgtA = scanA && scanA.tgt ? scanA.tgt : null;
        const dTgtA = scanA ? scanA.dist : 1e9;
        if (tgtA) {
          if (B && B.manageWeaponState) B.manageWeaponState(ctx, a, tgtA, dTgtA);
          if (vip && vip.alive && !vip.downed) aiAmbushTryGrenade(ctx, G, a, vip, ap);
          if (escortLos(ctx, a.x, a.y, tgtA.x, tgtA.y)) aiBurstFire(ctx, a, tgtA, dTgtA, ap, fireRange);
        } else if (B && B.manageWeaponState) {
          B.manageWeaponState(ctx, a, null, 1e9);
        }
        const whMin = ap.whMinDist != null ? ap.whMinDist : 5.0;
        const spotA = a._whSpot;
        const dSpotA = spotA ? Math.hypot(spotA[0] - a.x, spotA[1] - a.y) : 0;
        if (tgtA && dTgtA < whMin - 0.4) {
          const away = Math.atan2(a.y - tgtA.y, a.x - tgtA.x);
          const ep = pickWhEscape(ctx, whRm, a, away, tgtA);
          if (ep && Math.hypot(ep[0] - a.x, ep[1] - a.y) > 0.3) {
            moveAiTo(ctx, a, ep[0], ep[1], dStep, 0.3);
          } else {
            a.path = null; a.moving = false;
          }
          a._whStillT = 0;
          a._whCD = 0;
          a._whSwitch = true;
          return true;
        }
        if (spotA && dSpotA > 2.1) {
          moveAiTo(ctx, a, spotA[0], spotA[1], dStep, 0.45);
          a._whStillT = 0;
        } else {
          /* 已到仓库堵截位：接敌时围绕点位稳定横移射击（不停在原地对枪） */
          if (spotA && tgtA && B && B.combatFootwork) {
            B.combatFootwork(ctx, a, tgtA, dTgtA, dStep, {
              anchor: { x: spotA[0], y: spotA[1], maxR: 1.8 }, radius: 0.85, prefMin: whMin, prefMax: Math.max(whMin + 5.5, 11.0)
            });
          } else {
            a.path = null; a.moving = false;
          }
          a._whStillT = (a._whStillT || 0) + dStep;
          const holdLim = tgtA ? (ap.whHoldSec != null ? ap.whHoldSec : 2.8) : (ap.whWaitHoldSec != null ? ap.whWaitHoldSec : 1.6);
          if (a._whStillT >= holdLim) {
            a._whStillT = 0;
            a._whCD = 0;
            a._whSwitch = true;
          }
        }
        return true;
      }

      /* ---- 2. 抢拆机器人分支（远程化：6.5~11.0 米步枪点射；<5.0 米护卫拦截先拉扯自卫；必要时补手雷） ---- */
      if (a._preemptBot && isPreemptWindow(ctx, G, vip, a._preemptBot)) {
        const bp = ctx.botPos ? ctx.botPos(a._preemptBot) : null;
        if (bp) {
          const dBot = Math.hypot(bp.x - a.x, bp.y - a.y);
          const hasBotLos = (!ctx.losNow || ctx.losNow(a.x, a.y, bp.x, bp.y));
          const botMin = ap.botRangeMin != null ? ap.botRangeMin : 6.5;
          const botMax = ap.botRangeMax != null ? ap.botRangeMax : 11.0;
          const interceptD = ap.botGuardInterceptDist != null ? ap.botGuardInterceptDist : 5.0;
          const selfDef = B ? B.findNearestEnemy(ctx, a, interceptD, function (h) { return !h.alien && !h._isVip; }) : { tgt: null, dist: 1e9 };
          if (selfDef.tgt) {
            /* 途中遇贴身护卫拦截：先步枪点射自卫 + 反方向拉扯，不贴脸 */
            B.manageWeaponState(ctx, a, selfDef.tgt, selfDef.dist);
            aiBurstFire(ctx, a, selfDef.tgt, selfDef.dist, ap, fireRange);
            const away = Math.atan2(a.y - selfDef.tgt.y, a.x - selfDef.tgt.x);
            const rp = pickEscapePoint(ctx, a, away, Math.max(2.0, 4.5 - selfDef.dist + 1.5), [0, 0.5, -0.5, 1.0, -1.0]);
            if (rp) moveAiTo(ctx, a, rp[0], rp[1], dStep, 0.35);
            return true;
          }
          /* 拆机器人前先用武器状态机保证弹药/副手枪就绪 */
          B.manageWeaponState(ctx, a, vip && vip.alive ? vip : null, vip ? Math.hypot(vip.x - a.x, vip.y - a.y) : 1e9);
          if (dBot >= botMin && dBot <= botMax && hasBotLos) {
            /* 医疗治疗期间优先打穿 200 共享护盾：必要时补一颗手雷配合集火 */
            if (a._preemptBot === 'medbot' && st.medHealing && (st.medShieldHp || 0) > 0 &&
                (a._throwBag && (a._throwBag.grenade | 0) > 0) && (a._aiNadeCD || 0) <= 0) {
              const medNMin = ap.nadeMinDist != null ? ap.nadeMinDist : 4.5;
              const medNMax = ap.nadeMaxDist != null ? ap.nadeMaxDist : 11.5;
              if (dBot >= medNMin && dBot <= medNMax && launchEscortGrenade(ctx, a, vip ? vip.x : bp.x, vip ? vip.y : bp.y)) {
                a._aiNadeCD = ap.nadeCD != null ? ap.nadeCD : 2.0;
              }
            }
            aiBurstFireBot(ctx, a, a._preemptBot, bp, dBot, ap, botMax);
            if (B && B.combatFootwork) B.combatFootwork(ctx, a, bp, dBot, dStep, { prefMin: botMin, prefMax: botMax });
            else { a.path = null; a.moving = false; }
            return true;
          }
          if (dBot < botMin) {
            /* 贴得过近：后退到中远距射界 6.5~11.0 米 */
            const awayB = Math.atan2(a.y - bp.y, a.x - bp.x);
            const rp = pickEscapePoint(ctx, a, awayB, Math.max(2.2, botMin - dBot + 1.5), [0, 0.5, -0.5, 1.0, -1.0]);
            if (rp) moveAiTo(ctx, a, rp[0], rp[1], dStep, 0.35);
            aiBurstFireBot(ctx, a, a._preemptBot, bp, dBot, ap, botMax);
            return true;
          }
          /* 拆机器人不主动跳管近身，保持 6.5~11.0 米远程推进 */
          moveAiTo(ctx, a, bp.x, bp.y, dStep, 0.55);
          return true;
        }
      } else if (a._preemptBot) {
        a._preemptBot = null;
      }

      /* ---- 3. 沿途舱室断电（保留原机制）与远距离管道绕侧 ---- */
      if (vip && vip.alive && !vip.downed) {
        const dVip = Math.hypot(vip.x - a.x, vip.y - a.y);
        const myRid = ctx.roomIdAt ? ctx.roomIdAt(a.x, a.y) : null;
        if (myRid && myRid !== 'corridor' && myRid !== 'bridge' && G.lit && G.lit[myRid] && (a._roomSabLeft | 0) > 0 && dVip <= (ap.sabMaxVipDist != null ? ap.sabMaxVipDist : 12)) {
          const sabDur = cfg.roomSabDurSec != null ? cfg.roomSabDurSec : 20;
          a._roomSabLeft = Math.max(0, (a._roomSabLeft | 0) - 1);
          if (st.tel && st.tel.sab) st.tel.sab.uses++;
          G.roomOut = G.roomOut || {};
          G.roomOut[myRid] = Math.max(G.roomOut[myRid] || 0, sabDur);
          if (ctx.setRoomLit) ctx.setRoomLit(myRid, false);
          if (G.fx) G.fx.push({ type: 'spark', x: a.x, y: a.y, t: 0.9, dur: 0.9 });
        }
        if (dVip > (ap.pipeTriggerDist != null ? ap.pipeTriggerDist : 13) && (a._pipeCD || 0) <= 0) {
          if (ambushUsePipe(ctx, G, a, vip, cfg, ap, 3.5)) {
            a._ambSlotPt = null;
            return true;
          }
        }
      }

      /* ---- 4. 选取袭击目标：优先博士；护卫贴身威胁 <4.5 米或挡线时优先还击护卫 ---- */
      let nearGuard = null;
      let nearGuardD = 1e9;
      for (let i = 0; i < G.agents.length; i++) {
        const h = G.agents[i];
        if (!h || h.alien || !h.alive || h.downed || h.detained || h._isVip) continue;
        const d = Math.hypot(h.x - a.x, h.y - a.y);
        if (d < nearGuardD) { nearGuardD = d; nearGuard = h; }
      }

      let atkTgt = (vip && vip.alive && !vip.downed) ? vip : nearGuard;
      let shieldBreakNow = false;
      let effSwitchD = ap.guardSwitchDist != null ? ap.guardSwitchDist : 4.5;
      if (vip && vip.alive && !vip.downed && nearGuard) {
        const dVipNow = Math.hypot(vip.x - a.x, vip.y - a.y);
        const losVip = (!ctx.losNow || ctx.losNow(a.x, a.y, vip.x, vip.y));
        const losGuard = (!ctx.losNow || ctx.losNow(a.x, a.y, nearGuard.x, nearGuard.y));
        const tacHighAmb = !!(B && B.isTacticalHigh && B.isTacticalHigh(G, a));
        const vipFinishNow = !!(tacUltAmb && (vip._extHp != null ? vip._extHp : 9999) <= 550 && losVip && dVipNow <= fireRange);
        shieldBreakNow = !!(tacHighAmb && st.medHealing && (st.medShieldHp || 0) > 0 && losVip && dVipNow <= fireRange) || vipFinishNow;
        effSwitchD = shieldBreakNow
          ? (tacUltAmb ? 1.8 : 3.0)
          : ((tacUltAmb && losVip && dVipNow <= fireRange) ? 3.2 : (ap.guardSwitchDist != null ? ap.guardSwitchDist : 4.5));
        if (nearGuardD < effSwitchD || (!losVip && losGuard && nearGuardD <= fireRange && dVipNow <= (ap.advanceDist != null ? ap.advanceDist : 12.5))) {
          atkTgt = nearGuard;
        }
      }
      /* 目标粘滞（2026-12-31）：在威胁距离阈值附近加 0.7~0.9 米滞回，避免护卫擦边时目标每帧在博士/护卫间抖动；破盾集火期不回粘护卫 */
      if (!shieldBreakNow && a._ambTgt && a._ambTgt.alive && !a._ambTgt.downed && !a._ambTgt.detained && a._ambTgt !== atkTgt && nearGuard) {
        if (a._ambTgt === vip) { if (nearGuardD > effSwitchD - 0.9) atkTgt = vip; }
        else if (nearGuardD < effSwitchD + 0.7) atkTgt = a._ambTgt;
      }
      if (atkTgt) a._ambTgt = atkTgt;

      /* ---- 5. 中远距拉扯走位 + 短点射 + 手雷策略（彻底删除贴脸 1.05 米寻路） ---- */
      if (atkTgt) {
        const dTgt = Math.hypot(atkTgt.x - a.x, atkTgt.y - a.y);
        const hasLos = (!ctx.losNow || ctx.losNow(a.x, a.y, atkTgt.x, atkTgt.y)) &&
          !(ctx.smokeBlocks && ctx.smokeBlocks(a.x, a.y, atkTgt.x, atkTgt.y));
        /* 换弹/弹匣管理与副手枪兜底：不再依赖旧 a.bullet 判断 */
        if (B) B.manageWeaponState(ctx, a, atkTgt, dTgt);
        if (econ && (a._rifleMag | 0) <= 0 && (a._rifleReserve | 0) <= 0 && (a._pistolAmmo | 0) > 0 && a._weaponSlot !== 2) {
          econ.switchSlot(G, a, 2);
        }

        /* 手雷：医疗破盾 / 聚集压制 / 破 ADS 协同 */
        aiAmbushTryGrenade(ctx, G, a, vip, ap);

        /* 步枪短点射：3~5 发 + 0.55~0.75s 停顿 */
        aiBurstFire(ctx, a, atkTgt, dTgt, ap, fireRange);

        const advD = ap.advanceDist != null ? ap.advanceDist : 12.5;
        const retD = ap.retreatDist != null ? ap.retreatDist : 5.5;

        if (dTgt < retD) {
          /* 被护卫/目标压进 5.5 米：主动向反方向拉扯后撤 */
          const away = Math.atan2(a.y - atkTgt.y, a.x - atkTgt.x);
          const rp = pickEscapePoint(ctx, a, away, Math.max(2.2, retD - dTgt + 2.2), [0, 0.5, -0.5, 1.0, -1.0]);
          if (rp) moveAiTo(ctx, a, rp[0], rp[1], dStep, 0.35);
          else { a.path = null; a.moving = false; }
        } else if (!hasLos || dTgt > advD) {
          /* 距离 >12.5 米或无视线：正常推进 / 掩体绕行 */
          moveAiTo(ctx, a, atkTgt.x, atkTgt.y, dStep, 0.55);
        } else {
          /* 处于 5.5~12.5 米射界内：scoreSpot 选 6.5~12.0 米射界点，停步或横向微调 */
          a._ambSlotCD = Math.max(0, (a._ambSlotCD || 0) - dStep);
          /* 射界落点防抖（2026-12-31）：在途期间不每 0.45s 重选，只有无点位/落点失效/目标更换/
             站桩计时触发换位才重选，避免折返徘徊 */
          const _ambSlotBad = !a._ambSlotPt ||
            (ctx.free && !ctx.free(a._ambSlotPt[0], a._ambSlotPt[1])) ||
            Math.hypot(a._ambSlotPt[0] - atkTgt.x, a._ambSlotPt[1] - atkTgt.y) > (ap.prefRangeMax != null ? ap.prefRangeMax : 12.0) + 2.5;
          if (_ambSlotBad || a._ambSlotFor !== atkTgt) {
            a._ambSlotCD = 0.6;
            a._ambSlotFor = atkTgt;
            const sp = aiAmbushPickSpot(ctx, G, a, atkTgt, ap);
            if (sp) a._ambSlotPt = sp;
          }
          const pt = a._ambSlotPt;
          if (pt) {
            const dSpot = Math.hypot(pt[0] - a.x, pt[1] - a.y);
            if (dSpot > 2.15) {
              moveAiTo(ctx, a, pt[0], pt[1], dStep, 0.45);
              a._ambStandT = 0;
            } else {
              /* 射界内到达落点：保持围绕点位稳定横移射击（不再原地站桩） */
              if (B && B.combatFootwork) {
                B.combatFootwork(ctx, a, atkTgt, dTgt, dStep, {
                  anchor: { x: pt[0], y: pt[1], maxR: 1.85 }, radius: 0.9,
                  prefMin: ap.prefRangeMin != null ? ap.prefRangeMin : 6.5,
                  prefMax: ap.prefRangeMax != null ? ap.prefRangeMax : 12.0
                });
              } else {
                a.path = null;
                a.moving = false;
              }
              /* 2026-12-31：射界内停留超时则换侧翼掩体位（避免固定点对枪僵住） */
              a._ambStandT = (a._ambStandT || 0) + dStep;
              const standLim = ap.standRepositionSec != null ? ap.standRepositionSec : 2.6;
              if (a._ambStandT >= standLim) {
                a._ambStandT = 0;
                a._ambSlotCD = 0;
                a._ambSlotPt = null;
                a._ambFlankFlip = (a._ambFlankFlip || 0) + 1;
              }
            }
          } else {
            a.path = null; a.moving = false;
          }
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
          fg: SKPal.redBright,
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
        return { humanWin: true, reason: '博士已完成全船环线 ' + totalRooms + ' 段航程巡检并安全返航！' };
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
      const hpMax = vip ? Math.max(1, vip._extHpMax || cfg.vipHp || 3000) : (cfg.vipHp || 3000);
      const hp = vip ? Math.max(0, vip._extHp | 0) : 0;
      const progPct = Math.round(((st && st.vipProg) || 0) * 100);
      const tLeft = st ? Math.max(0, Math.ceil(st.timeLeft || 0)) : 0;
      const wp = st && st.wps && st.wps[st.wpIdx];
      const goalName = wp ? wp.name : roomLabel(ctx, cfg.goalRoom || 'bridge');
      const moving = !!(st && st.vipMoving);
      const inspecting = !!(st && (st.inspectT || 0) > 0);
      const shieldNow = (st && st.medHealing && (st.medShieldHp || 0) > 0) ? Math.round(st.medShieldHp) : 0;
      const shieldMax = (st && st.medShieldMax) || (cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200);
      const statusText = (st && st.medHealing)
        ? (roomLabel(ctx, 'med') + '治疗 ' + Math.ceil(st.medHealT || 0) + 's · 护盾 ' + shieldNow + '/' + shieldMax + ' · 全面警戒')
        : (inspecting
          ? ('巡检 ' + (st.inspectRoom || goalName) + ' ' + Math.ceil(st.inspectT) + 's')
          : (moving ? '护送推进中' : '护送停滞'));
      let roleText = '';
      if (!G.spectMode && G.me) {
        const me = G.me;
        const hpM = Math.max(1, (me._extHpMax | 0) || 100);
        const hpC = Math.max(0, Math.min(hpM, me._extHp == null ? hpM : (me._extHp | 0)));
        const rMag = me._rifleMag | 0;
        const rRes = me._rifleReserve | 0;
        const pAmmo = me._pistolAmmo | 0;
        const bTxt = rMag + '/' + rRes + ' · 副' + pAmmo;
        if (!me.alive || me.downed) {
          roleText = (me.alien ? '伏击手' : '护卫') + ' · 复活中 ' + Math.max(0, Math.ceil(me._respawnT || 0)) + 's';
        } else if (me.alien) {
          const gBag = (me._throwBag && me._throwBag.grenade != null) ? (me._throwBag.grenade | 0) : (me._ctrlNades | 0);
          const gMax = cfg.ambushNadeMax != null ? cfg.ambushNadeMax : 2;
          const gTxt = gBag + '/' + gMax + (gBag < gMax ? ('(' + Math.max(0, Math.ceil(me._nadeRegenT || 0)) + 's+1)') : '(满)');
          const pTxt = (me._pipeCD || 0) > 0 ? (Math.ceil(me._pipeCD) + 's') : '就绪';
          roleText = '伏击手 · 生命 ' + hpC + '/' + hpM + ' · 步枪 ' + bTxt + ' · 手雷[3/G] ' + gTxt + ' · 管道 ' + pTxt + ' · 断电 ' + (me._roomSabLeft | 0) + '/1';
        } else {
          roleText = '护卫 · 生命 ' + hpC + '/' + hpM + ' · 步枪 ' + bTxt + ' · 医疗包 ' + (me.medkit | 0) + (me._inVipAura ? ' · 护航中 +1/s' : '');
        }
      }
      const burstStr = (vip && vip.alive && !vip.downed)
        ? (vip._vipAdsCounter ? ('ADS点射 ' + vip._vipAdsCounter.left + '发') : ((vip._vipAdsCD || 0) > 0 ? ('ADS冷却 ' + Math.ceil(vip._vipAdsCD) + 's') : 'ADS就绪'))
        : '';
      const tcHud = vipTierCfg(cfg);
      const tierHud = (vip && vip.alive && !vip.downed) ? vipTierOf(hp, hpMax) : 1;
      const tierStr = tierHud >= 3
        ? ('三档·韧性' + Math.round(tcHud.tenacity3 * 100) + '%·ADS+' + tcHud.extraShots3 + '发')
        : (tierHud === 2 ? ('二档·ADS ' + tcHud.adsCD2 + 's·移速+' + tcHud.speedAdd2) : '一档');
      const tierShHp = (vip && vip.alive && !vip.downed && (vip._vipTierShieldHp || 0) > 0.5) ? Math.ceil(vip._vipTierShieldHp) : 0;
      const tierShMax = Math.round((vip && vip._vipTierShieldMax) || (cfg.vipTierCrossShieldHp != null ? cfg.vipTierCrossShieldHp : 1000));
      const invulnStr = tierShHp > 0 ? (' · 跨档护盾 ' + tierShHp + '/' + tierShMax) : '';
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
        inAura: !!(G.me && !G.me.alien && !G.me._isVip && G.me._inVipAura && G.me.alive && !G.me.downed && !G.me.detained),
        text: '护送博士巡检全船 · 进度 ' + progPct + '% · 目标 ' + goalName + ' · 博士 ' + hp + '/' + hpMax + ' HP'
          + (vip && vip.alive && !vip.downed ? (' · 档位 ' + tierStr + invulnStr) : '')
          + (shieldNow > 0 ? (' · 治疗护盾 ' + shieldNow + '/' + shieldMax) : '')
          + (burstStr ? (' · ' + burstStr) : '')
          + ' · ' + statusText,
        tip: !G.spectMode && G.me
          ? (G.me.alien
            ? '伏击方：[1/2] 主武器/副武器（右键 ADS）· [3/G] 手雷（5s 回 1 颗·上限 2·小心博士 4.5 米 ADS 拦截，抓 ADS 冷却补雷：一档 10s / 二档起 7s）· [E] 管道(25s)/断电 · 3 秒不扣血即开始回血（每 3s +30）'
            : '护卫方：护送博士走完环线 ' + Math.max(1, (st && st.wps && st.wps.length > 1) ? (st.wps.length - 1) : 9) + ' 段航程 · [1/2] 主武器/副武器（右键 ADS）· [E] 交互 · 贴身光环推进得分 · 医疗间回血 10s 挂治疗护盾（打穿即停治）')
          : '护送博士完成全船环线 ' + Math.max(1, (st && st.wps && st.wps.length > 1) ? (st.wps.length - 1) : 9) + ' 段航程并安全返航 · 双方主武器/副武器无刀无商店无尸体交互',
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
          campCol: SKPal.endVip,
          extra: (st && st.vipArrived) ? '全船巡检完成' : ((st && st.vipDead) ? '中途阵亡' : '全船巡检中')
        };
      }
      if (a.alien) {
        return { camp: '伏击方', campCol: SKPal.endHunt };
      }
      return { camp: '护卫方', campCol: SKPal.endBlueTeam };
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
            ctx.fillStyle = SKPal.sand;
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
        ctx.fillStyle = SKPal.sand;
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
            ctx.strokeStyle = passed ? 'rgba(74, 222, 128, 0.52)' : 'rgba(237,187,99, 0.62)';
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
            ctx.fillStyle = i < (st.wpIdx | 0) ? 'rgba(74, 222, 128, 0.25)' : 'rgba(237,187,99, 0.22)';
            ctx.fill();
            ctx.strokeStyle = i < (st.wpIdx | 0) ? 'rgba(74, 222, 128, 0.8)' : 'rgba(237,187,99, 0.85)';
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
          ctx.fillStyle = SKPal.greenBright;
          ctx.fillText('博士返航终点 · ' + goal.name, gx, gy - gr - 10);
        }

        // 3. 博士金色护送光环
        if (vip && vip.alive && !vip.downed) {
          const vx = SX(vrx);
          const vy = SY(vry);
          const auraR = (cfg.vipAuraRadius != null ? cfg.vipAuraRadius : 4.5) * VIEW.s;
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
            ctx.strokeStyle = SKPal.green;
            ctx.lineWidth = 3.0;
            ctx.stroke();

            /* 200 等效治疗护盾视觉环：青色脉冲护盾球，半径随剩余护盾比例收缩 + 剩余比例内环 */
            const shHp = st.medShieldHp || 0;
            if (shHp > 0) {
              const shMax = st.medShieldMax || (cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200);
              const shFrac = Math.max(0, Math.min(1, shHp / Math.max(1, shMax)));
              const shPulse = 0.5 + 0.5 * Math.sin(T * 6.5);
              const shR = (1.55 + 0.55 * shFrac + 0.08 * shPulse) * VIEW.s;
              const shCy = vy - 0.45 * VIEW.s;
              ctx.save();
              const shGrad = ctx.createRadialGradient(vx, shCy, shR * 0.25, vx, shCy, shR);
              shGrad.addColorStop(0, 'rgba(111,227,242,0.02)');
              shGrad.addColorStop(0.72, 'rgba(111,227,242,' + (0.08 + 0.06 * shPulse).toFixed(3) + ')');
              shGrad.addColorStop(1, 'rgba(56,189,248,' + (0.18 + 0.10 * shPulse).toFixed(3) + ')');
              ctx.fillStyle = shGrad;
              ctx.beginPath();
              ctx.arc(vx, shCy, shR, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = 'rgba(111,227,242,' + (0.72 + 0.24 * shPulse).toFixed(3) + ')';
              ctx.lineWidth = 2.2;
              ctx.setLineDash([9, 6]);
              ctx.lineDashOffset = -T * 26;
              ctx.beginPath();
              ctx.arc(vx, shCy, shR, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.strokeStyle = 'rgba(186,230,253,0.92)';
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.arc(vx, shCy, shR * (0.55 + 0.40 * shFrac), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shFrac);
              ctx.stroke();
              ctx.restore();
            }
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
            if (bi === 0 && st.medHealing && (st.medShieldHp || 0) > 0) {
              /* 医疗无人机同步挂载治疗护盾环（青色，与博士护盾同源） */
              const shPulseB = 0.5 + 0.5 * Math.sin(T * 6.5);
              ctx.beginPath();
              ctx.arc(bx, by - 0.15 * VIEW.s, 0.92 * VIEW.s, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(111,227,242,' + (0.72 + 0.24 * shPulseB).toFixed(2) + ')';
              ctx.lineWidth = 2.2;
              ctx.setLineDash([5, 4]);
              ctx.lineDashOffset = -T * 18;
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }
        if (vip && vip.alive && !vip.downed && (vip._vipTierShieldHp || 0) > 0) {
          ctx.beginPath();
          ctx.arc(SX(vrx), SY(vry) - 0.15 * VIEW.s, 0.95 * VIEW.s, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.92)';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        const ctrlMod = global.SKModes && global.SKModes.get && global.SKModes.get('control');
        if (ctrlMod && typeof ctrlMod.drawThrowables === 'function') {
          ctrlMod.drawThrowables(rc, st, T);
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
            const tcBar = vipTierCfg(cfg);
            const tierNow = vipTierOf(hpCur, hpMax);
            const tierCol = tierNow >= 3 ? SKPal.red : (tierNow === 2 ? SKPal.sand : SKPal.sand);
            const tierMark = tierNow >= 3 ? '【三阶】' : (tierNow === 2 ? '【二阶】' : '');

            const shHpTop = (st.medHealing && (st.medShieldHp || 0) > 0) ? Math.round(st.medShieldHp) : 0;
            const shMaxTop = Math.max(1, Math.round(st.medShieldMax || (cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200)));
            const shieldTxt = shHpTop > 0 ? (' · 护盾 ' + shHpTop + '/' + shMaxTop) : '';
            const tierShTop = (vip._vipTierShieldHp || 0) > 0.5 ? Math.ceil(vip._vipTierShieldHp) : 0;
            const tierShMaxTop = Math.max(1, Math.round(vip._vipTierShieldMax || (cfg.vipTierCrossShieldHp != null ? cfg.vipTierCrossShieldHp : 1000)));
            const invTxt = tierShTop > 0 ? (' · 跨档盾 ' + tierShTop + '/' + tierShMaxTop) : '';
            const tierTag = tierNow >= 3
              ? ('三阶·韧性' + Math.round(tcBar.tenacity3 * 100) + '%')
              : (tierNow === 2 ? ('二阶·ADS ' + tcBar.adsCD2 + 's') : '一阶');
            const burstCore = vip._vipAdsCounter
              ? ('ADS拦截点射 剩' + vip._vipAdsCounter.left + '发')
              : ((vip._vipAdsCD || 0) > 0
                ? ('ADS拦截冷却 ' + Math.ceil(vip._vipAdsCD) + 's')
                : 'ADS拦截就绪');
            const burstTxt = tierTag + ' · ' + burstCore + invTxt;
            const label = st.medHealing
              ? ('★ 博士' + tierMark + ' · ' + roomLabel(rc, 'med') + '治疗中 ' + (st.medHealT || 0).toFixed(1) + 's' + shieldTxt)
              : (vip._vipAdsCounter
                ? ('★ 博士' + tierMark + ' · ADS点射还击中 ' + hpCur + '/' + hpMax)
                : (((st.inspectT || 0) > 0)
                  ? ('★ 博士' + tierMark + ' · 巡检中 ' + hpCur + '/' + hpMax)
                  : ('★ 博士' + tierMark + ' ' + hpCur + '/' + hpMax + ' HP')));
            ctx.font = '700 10px system-ui';
            const boxW = Math.max(totalW + 14, ctx.measureText(label).width + 14, ctx.measureText(burstTxt).width + 14);
            const bx = vx - totalW / 2;
            const by = vy - 10;
            const boxH = shHpTop > 0 ? 46 : 40;

            ctx.fillStyle = 'rgba(17, 21, 28, 0.92)';
            ctx.beginPath();
            ctx.rect(vx - boxW / 2, by - 16, boxW, boxH);
            ctx.fill();
            ctx.strokeStyle = shHpTop > 0 ? 'rgba(111,227,242, 0.85)'
              : (tierNow >= 3 ? 'rgba(255,107,97, 0.9)' : (tierNow === 2 ? 'rgba(251,146,60, 0.88)' : 'rgba(237,187,99, 0.85)'));
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = tierNow >= 2 ? tierCol : SKPal.sand;
            ctx.fillText(label, vx, by - 8);

            const frac = Math.max(0, Math.min(1, hpCur / hpMax));
            /* V4.3.3 三段血条：2000 / 1000 刻度处留 2px 缺口，按当前档位上色（三档脉冲 + 跨档闪白/青绿） */
            const f2 = Math.max(0, Math.min(1, tcBar.t2 / hpMax));
            const f3 = Math.max(0, Math.min(1, tcBar.t3 / hpMax));
            ctx.fillStyle = 'rgba(51, 65, 85, 0.88)';
            ctx.fillRect(bx, by, totalW, pipH);
            const tierPulse = tierNow >= 3 ? (0.72 + 0.28 * (0.5 + 0.5 * Math.sin(T * 7.5))) : 1;
            ctx.save();
            ctx.globalAlpha = tierPulse;
            ctx.fillStyle = tierCol;
            ctx.fillRect(bx, by, totalW * frac, pipH);
            ctx.restore();
            if ((vip._vipTierFxT || 0) > 0) {
              const fxDur = vip._vipTierFxUp ? 0.55 : 0.75;
              const fl = Math.max(0, Math.min(1, (vip._vipTierFxT || 0) / fxDur));
              ctx.fillStyle = vip._vipTierFxUp
                ? ('rgba(127,227,180,' + (0.78 * fl).toFixed(2) + ')')
                : ('rgba(255,255,255,' + (0.85 * fl).toFixed(2) + ')');
              ctx.fillRect(bx, by, totalW * frac, pipH);
            }
            /* 档位刻度缺口（2px，对应 2000 / 1000 血线） */
            ctx.fillStyle = 'rgba(17, 21, 28, 0.96)';
            ctx.fillRect(bx + totalW * f3 - 1, by, 2, pipH);
            ctx.fillRect(bx + totalW * f2 - 1, by, 2, pipH);
            if (shHpTop > 0) {
              /* 治疗护盾条（血量条正下方，青色） */
              const shFracBar = Math.max(0, Math.min(1, shHpTop / shMaxTop));
              ctx.fillStyle = 'rgba(30, 58, 74, 0.92)';
              ctx.fillRect(bx, by + pipH + 1, totalW, 3);
              ctx.fillStyle = SKPal.n150;
              ctx.fillRect(bx, by + pipH + 1, totalW * shFracBar, 3);
            }

            ctx.font = '600 9px system-ui';
            ctx.fillStyle = vip._vipAdsCounter ? SKPal.sand : ((vip._vipAdsCD || 0) > 0 ? SKPal.sand : SKPal.green);
            if ((vip._vipTierShieldHp || 0) > 0.5) ctx.fillStyle = SKPal.n150;
            ctx.fillText(burstTxt, vx, by + (shHpTop > 0 ? 18 : 13));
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
              ctx.fillStyle = SKPal.sand;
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
              const pillTxt = '★ 博士 · ' + curRoom + ' ' + distTiles + '米';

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
              ctx.strokeStyle = 'rgba(237,187,99, ' + (0.65 + 0.30 * pulse).toFixed(2) + ')';
              ctx.lineWidth = 1.3;
              ctx.stroke();

              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = SKPal.sand;
              ctx.fillText(pillTxt, px, py);
            }
          }
        }

        // 护送模式顶部状态横条（提示博士血量、巡检进度、推进状态与人数对比）
        if (!G.simMode && typeof innerWidth === 'number') {
          const hpMax = vip ? Math.max(1, (vip._extHpMax | 0) || (cfg.vipHp || 3000)) : (cfg.vipHp || 3000);
          const hpCur = (vip && vip.alive && !vip.downed) ? Math.max(0, vip._extHp | 0) : 0;
          const pct = Math.round((st.vipProg || 0) * 100);
          const inspecting = (st.inspectT || 0) > 0;
          const shHpTop2 = (st.medHealing && (st.medShieldHp || 0) > 0) ? Math.round(st.medShieldHp) : 0;
          const shMaxTop2 = Math.max(1, Math.round(st.medShieldMax || (cfg.medHealShieldHp != null ? cfg.medHealShieldHp : 200)));
          const stateStr = st.vipArrived
            ? '博士已安全返航'
            : (st.vipDead
              ? '博士已阵亡'
              : (st.medHealing
                ? (roomLabel(rc, 'med') + '治疗 ' + (st.medHealT || 0).toFixed(1) + 's' + (shHpTop2 > 0 ? (' · 护盾 ' + shHpTop2 + '/' + shMaxTop2) : '') + ' · 全面警戒')
                : (inspecting
                  ? ('巡检 ' + (st.inspectRoom || '') + ' ' + st.inspectT.toFixed(1) + 's')
                  : (st.vipMoving ? '推进中' : '停滞（需护卫贴近）'))));
          const vipAdsPill = (vip && vip.alive && !vip.downed)
            ? (vip._vipAdsCounter ? (' · ADS点射 ' + vip._vipAdsCounter.left + '发') : ((vip._vipAdsCD || 0) > 0 ? (' · ADS冷却 ' + Math.ceil(vip._vipAdsCD) + 's') : ' · ADS就绪'))
            : '';
          const tcTop2 = vipTierCfg(cfg);
          const tierTop2 = (vip && vip.alive && !vip.downed) ? vipTierOf(hpCur, hpMax) : 1;
          const tierPill2 = (vip && vip.alive && !vip.downed)
            ? (tierTop2 >= 3
              ? (' · 三阶(韧性' + Math.round(tcTop2.tenacity3 * 100) + '%·ADS+' + tcTop2.extraShots3 + '发)')
              : (tierTop2 === 2 ? (' · 二阶(ADS ' + tcTop2.adsCD2 + 's·移速+' + tcTop2.speedAdd2 + ')') : ''))
            : '';
          const tierShTop2 = (vip && vip.alive && !vip.downed && (vip._vipTierShieldHp || 0) > 0.5) ? Math.ceil(vip._vipTierShieldHp) : 0;
          const tierShMax2 = Math.max(1, Math.round((vip && vip._vipTierShieldMax) || (cfg.vipTierCrossShieldHp != null ? cfg.vipTierCrossShieldHp : 1000)));
          const invPill2 = tierShTop2 > 0 ? (' · 跨档护盾 ' + tierShTop2 + '/' + tierShMax2) : '';
          const shieldPill = shHpTop2 > 0 ? (' · 护盾 ' + shHpTop2 + '/' + shMaxTop2) : '';
          const msg = '护送博士巡检全船 · 进度 ' + pct + '% · 博士 ' + hpCur + '/' + hpMax + ' HP' + tierPill2 + invPill2 + shieldPill + vipAdsPill
            + ' · ' + stateStr + '（护卫 ' + (st.guardsNear | 0) + ' vs 伏击 ' + (st.ambushNear | 0) + '）';
          ctx.font = '600 12px system-ui';
          const tw = ctx.measureText(msg).width + 24;
          const cx = innerWidth / 2;
          const cy = 18;
          ctx.fillStyle = 'rgba(17, 21, 28, 0.92)';
          ctx.beginPath();
          ctx.rect(cx - tw / 2, cy - 12, tw, 24);
          ctx.fill();
          ctx.strokeStyle = (st.vipMoving || inspecting) ? 'rgba(237,187,99, 0.85)' : 'rgba(90, 102, 117, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = (st.vipMoving || inspecting) ? SKPal.sand : SKPal.n100;
          ctx.fillText(msg, cx, cy);
        }

        ctx.restore();
      }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);

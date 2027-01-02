/* 新返航录 · 扩展模式：头目模式（Boss 战样本怪原型 · 待打磨）
 * --------------------------------------------------------------------------
 * 设计：
 *   - 14 名船员（玩家 + AI 队友）全部编入围剿小队，不占用船员名额；
 *   - 全船 10 个房间驻守独立样本怪实体（st.mobs）：
 *       * 中央会议室（超大）→ 唯一 1 只「大头目」（tier: 'boss'）
 *       * 其余 9 个房间 → 9 只「小头目」（tier: 'mini'）
 *   - 全部房间名走 roomNameById 动态解析；怪物子弹走 G.bullets（带 mobOwner），
 *     通过 onBulletHit / extraAimTargets 与 game.js 低耦合对接。
 *   - 后续打磨方向：阶段演出、掉落强化、专属技能 telegraph、剧情对话等。
 */
(function (global) {
  'use strict';

  const MOB_DEFS = [
    /* -------- 唯一大头目（中央会议室） -------- */
    {
      room: 'bridge', tier: 'boss', isOverlord: true,
      name: '虚空议长', title: '大头目',
      hp: 100, radius: 0.96, color: SKPal.red, rim: SKPal.sand, glow: 'rgba(255,77,79,.38)',
      speed: 2.35, aggroR: 14.0, fireR: 9.8, fireCD: 1.3, burstCD: 5.2, pattern: 'ring8',
      scoreKill: 35, regenPerSec: 0
    },
    /* -------- 其余 9 间舱室：小头目 -------- */
    {
      room: 'warehouse', tier: 'mini',
      name: '重甲搬运者', title: '小头目',
      hp: 34, radius: 0.66, color: SKPal.sand, rim: SKPal.sandBright, glow: 'rgba(245,158,11,.28)',
      speed: 1.95, aggroR: 10.5, fireR: 8.0, fireCD: 1.65, burstCD: 5.5, pattern: 'spread3',
      scoreKill: 12, regenPerSec: 0
    },
    {
      room: 'ecosys', tier: 'mini',
      name: '孢子母体', title: '小头目',
      hp: 30, radius: 0.64, color: SKPal.green, rim: SKPal.greenBright, glow: 'rgba(52,211,153,.28)',
      speed: 2.1, aggroR: 10.0, fireR: 7.8, fireCD: 1.55, burstCD: 6.0, pattern: 'ring6',
      scoreKill: 12, regenPerSec: 0
    },
    {
      room: 'fun', tier: 'mini',
      name: '霓虹幻影', title: '小头目',
      hp: 28, radius: 0.60, color: SKPal.n200, rim: SKPal.n100, glow: 'rgba(232,121,249,.28)',
      speed: 2.9, aggroR: 10.5, fireR: 8.2, fireCD: 1.0, burstCD: 6.4, pattern: 'twin',
      scoreKill: 12, regenPerSec: 0
    },
    {
      room: 'engine', tier: 'mini',
      name: '熔核技师', title: '小头目',
      hp: 32, radius: 0.64, color: SKPal.redBright, rim: SKPal.sand, glow: 'rgba(251,113,133,.28)',
      speed: 2.25, aggroR: 9.8, fireR: 7.4, fireCD: 1.45, burstCD: 5.8, pattern: 'cross4',
      scoreKill: 12, regenPerSec: 0
    },
    {
      room: 'med', tier: 'mini',
      name: '异变医师', title: '小头目',
      hp: 28, radius: 0.62, color: SKPal.n250, rim: SKPal.n050, glow: 'rgba(34,211,238,.26)',
      speed: 2.2, aggroR: 10.0, fireR: 7.8, fireCD: 1.4, burstCD: 0, pattern: 'single',
      scoreKill: 12, regenPerSec: 0.7
    },
    {
      room: 'armory', tier: 'mini',
      name: '失控炮台', title: '小头目',
      hp: 34, radius: 0.64, color: SKPal.n250, rim: SKPal.redBright, glow: 'rgba(248,113,113,.26)',
      speed: 1.8, aggroR: 10.8, fireR: 8.5, fireCD: 0.95, burstCD: 5.5, pattern: 'cross4',
      scoreKill: 12, regenPerSec: 0
    },
    {
      room: 'power', tier: 'mini',
      name: '电弧潜伏者', title: '小头目',
      hp: 22, radius: 0.58, color: SKPal.n300, rim: SKPal.n150, glow: 'rgba(56,189,248,.28)',
      speed: 2.75, aggroR: 8.5, fireR: 6.2, fireCD: 1.45, burstCD: 0, pattern: 'single',
      scoreKill: 10, regenPerSec: 0
    },
    {
      room: 'cam', tier: 'mini',
      name: '窥视眼', title: '小头目',
      hp: 20, radius: 0.56, color: SKPal.n250, rim: SKPal.n100, glow: 'rgba(167,139,250,.28)',
      speed: 2.35, aggroR: 9.2, fireR: 8.2, fireCD: 1.25, burstCD: 0, pattern: 'single',
      scoreKill: 10, regenPerSec: 0
    },
    {
      room: 'transit', tier: 'mini',
      name: '吞噬杂兵', title: '小头目',
      hp: 24, radius: 0.60, color: SKPal.sand, rim: SKPal.sandBright, glow: 'rgba(251,146,60,.28)',
      speed: 2.9, aggroR: 8.5, fireR: 5.5, fireCD: 1.55, burstCD: 0, pattern: 'single',
      scoreKill: 10, regenPerSec: 0
    }
  ];

  function getCfg(ctx) {
    return (ctx && ctx.cfg) || (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.boss) || {};
  }

  /* 优先经 SKMaps.roomByTag 解析语义舱室，找不到回退 roomById / M.rooms */
  function resolveRoom(ctx, tagOrId) {
    if (!tagOrId) return null;
    if (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') {
      const byTag = global.SKMaps.roomByTag(tagOrId);
      if (byTag) return byTag;
    }
    if (ctx && ctx.roomById) {
      const byId = ctx.roomById(tagOrId);
      if (byId) return byId;
    }
    const rooms = (ctx && ctx.M && ctx.M.rooms) ? ctx.M.rooms : [];
    return rooms.find(function (r) { return r && r.id === tagOrId; }) || null;
  }

  function roomLabel(ctx, rid) {
    const rm = resolveRoom(ctx, rid);
    if (rm) return rm.name || rm.id;
    if (ctx && ctx.roomNameById) return ctx.roomNameById(rid);
    return String(rid || '');
  }

  function roomCenter(M, rid) {
    const rooms = (M && M.rooms) ? M.rooms : [];
    const byTag = (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') ? global.SKMaps.roomByTag(rid) : null;
    const rm = byTag || rooms.find(function (r) { return r.id === rid; });
    if (rm && rm.rect) return [rm.rect[0] + rm.rect[2] / 2, rm.rect[1] + rm.rect[3] / 2];
    if (rooms[0] && rooms[0].rect) return [rooms[0].rect[0] + rooms[0].rect[2] / 2, rooms[0].rect[1] + rooms[0].rect[3] / 2];
    return [56, 32];
  }

  function pickRoomSpot(ctx, rid, spread) {
    const rm = resolveRoom(ctx, rid);
    if (rm && rm.rect) {
      const cx = rm.rect[0] + rm.rect[2] / 2;
      const cy = rm.rect[1] + rm.rect[3] / 2;
      const sp = spread != null ? spread : Math.min(3.5, rm.rect[2] * 0.25, rm.rect[3] * 0.25);
      const geo = global.SKGeo;
      for (let k = 0; k < 24; k++) {
        const tx = cx + (Math.random() - 0.5) * sp * 2;
        const ty = cy + (Math.random() - 0.5) * sp * 2;
        if (ctx.free && !ctx.free(tx, ty)) continue;
        if (geo && typeof geo.canStand === 'function' && !geo.canStand(tx, ty, 0.32)) continue;
        if (geo && typeof geo.inRoomMain === 'function' && !geo.inRoomMain(rm, tx, ty, 0.32)) continue;
        return [tx, ty];
      }
      if (geo && typeof geo.roomMainPoint === 'function') {
        const mp = geo.roomMainPoint(rm, 0.32);
        if (mp) return [mp[0], mp[1]];
      }
      if (ctx.nearestFree) return ctx.nearestFree(cx, cy);
      return [cx, cy];
    }
    const c = roomCenter(ctx.M, rid);
    return ctx.nearestFree ? ctx.nearestFree(c[0], c[1]) : c;
  }

  function segDist(ctx, px, py, x1, y1, x2, y2) {
    if (ctx && typeof ctx.d2seg === 'function') return ctx.d2seg(px, py, x1, y1, x2, y2);
    const dx = x2 - x1, dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 <= 1e-8) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function spawnMobBullet(G, mob, ang, spd, dmg, color) {
    G.bullets = G.bullets || [];
    const life = 0.55;
    G.bullets.push({
      owner: -1,
      mobOwner: mob.id,
      mobDmg: dmg || 1,
      mobColor: color || mob.color || SKPal.red,
      x: mob.x + Math.cos(ang) * (mob.radius * 0.65),
      y: mob.y + Math.sin(ang) * (mob.radius * 0.65),
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      ang: ang,
      t: life,
      isBurst: true
    });
    if (G.fx) {
      G.fx.push({
        type: 'muzzle',
        x: mob.x + Math.cos(ang) * (mob.radius * 0.8),
        y: mob.y + Math.sin(ang) * (mob.radius * 0.8),
        t: 0.16, dur: 0.16, ang: ang
      });
    }
  }

  function countStats(st) {
    let bossAlive = 0, bossTotal = 0, miniAlive = 0, miniTotal = 0;
    const mobs = (st && st.mobs) || [];
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i];
      if (m.tier === 'boss') { bossTotal++; if (m.alive) bossAlive++; }
      else { miniTotal++; if (m.alive) miniAlive++; }
    }
    return {
      bossAlive: bossAlive, bossTotal: bossTotal,
      miniAlive: miniAlive, miniTotal: miniTotal,
      totalAlive: bossAlive + miniAlive,
      total: bossTotal + miniTotal
    };
  }

  function findNearestMob(mobs, x, y, maxR) {
    let best = null, bestD = maxR != null ? maxR : 1e9;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i];
      if (!m || !m.alive) continue;
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bestD) { bestD = d; best = m; }
    }
    return best ? { mob: best, dist: bestD } : null;
  }

  function buildMobs(ctx) {
    const cfg = getCfg(ctx);
    const hpScale = cfg.miniHpScale != null ? cfg.miniHpScale : 25;
    const bossHpCfg = cfg.bossHp != null ? cfg.bossHp : 2500;
    const mobs = [];
    for (let i = 0; i < MOB_DEFS.length; i++) {
      const d = MOB_DEFS[i];
      const resolvedRm = resolveRoom(ctx, d.room);
      const actualRoomId = resolvedRm ? resolvedRm.id : d.room;
      const pos = pickRoomSpot(ctx, actualRoomId, d.tier === 'boss' ? 2.8 : 1.4);
      const scaledHp = d.tier === 'boss' ? bossHpCfg : Math.max(100, Math.round(d.hp * hpScale));
      mobs.push({
        id: 'mob_' + actualRoomId + '_' + i,
        idx: i,
        room: actualRoomId,
        roomName: roomLabel(ctx, actualRoomId),
        tier: d.tier,
        isOverlord: !!d.isOverlord,
        name: d.name,
        title: d.title,
        hp: scaledHp,
        hpMax: scaledHp,
        hpTrail: scaledHp,
        hpHitT: 0,
        radius: d.radius,
        color: d.color,
        rim: d.rim,
        glow: d.glow,
        speed: d.speed,
        aggroR: d.aggroR,
        fireR: d.fireR,
        fireCDMax: d.fireCD,
        burstCDMax: d.burstCD,
        pattern: d.pattern,
        scoreKill: d.scoreKill,
        regenPerSec: d.regenPerSec ? Math.round(d.regenPerSec * hpScale) : 0,
        regenTickT: 0,
        x: pos[0],
        y: pos[1],
        homeX: pos[0],
        homeY: pos[1],
        patrolX: pos[0],
        patrolY: pos[1],
        patrolWait: 1.0 + Math.random() * 1.5,
        ang: Math.random() * Math.PI * 2,
        alive: true,
        fireCD: 0.8 + Math.random() * 0.6,
        burstCD: d.burstCD > 0 ? (2.8 + Math.random() * 1.6) : 0,
        hitFlash: 0,
        lastHitAt: -99,
        meleeCD: 0,
        spin: Math.random() * Math.PI * 2,
        deadAt: 0
      });
    }
    return mobs;
  }

  function moveMobStep(ctx, m, tx, ty, spd, dt) {
    const dx = tx - m.x, dy = ty - m.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.15) return;
    const step = Math.min(d, spd * dt);
    const nx = m.x + (dx / d) * step;
    const ny = m.y + (dy / d) * step;
    m.ang = Math.atan2(dy, dx);
    if (!ctx.free || ctx.free(nx, ny)) {
      m.x = nx; m.y = ny;
      return;
    }
    if (ctx.free(nx, m.y)) { m.x = nx; return; }
    if (ctx.free(m.x, ny)) { m.y = ny; return; }
    // 沿切线轻滑绕开掩体
    const px = -dy / d, py = dx / d;
    const sx = m.x + px * step * 0.8, sy = m.y + py * step * 0.8;
    if (ctx.free(sx, sy)) { m.x = sx; m.y = sy; return; }
    const sx2 = m.x - px * step * 0.8, sy2 = m.y - py * step * 0.8;
    if (ctx.free(sx2, sy2)) { m.x = sx2; m.y = sy2; }
  }

  function fireMobPattern(G, m, baseAng) {
    const spd = m.isOverlord ? 15.5 : (m.tier === 'boss' ? 14.0 : 12.5);
    const p = m.pattern;
    if (p === 'ring8') {
      const n = (m.hp <= m.hpMax * 0.5) ? 12 : 8;
      for (let k = 0; k < n; k++) {
        spawnMobBullet(G, m, baseAng + k * (Math.PI * 2 / n), spd * 0.88, 1, m.color);
      }
    } else if (p === 'ring6') {
      for (let k = 0; k < 6; k++) {
        spawnMobBullet(G, m, baseAng + k * (Math.PI / 3), spd * 0.78, 1, m.color);
      }
    } else if (p === 'spread3') {
      for (let k = -1; k <= 1; k++) {
        spawnMobBullet(G, m, baseAng + k * 0.24, spd, 1, m.color);
      }
    } else if (p === 'cross4') {
      for (let k = 0; k < 4; k++) {
        spawnMobBullet(G, m, baseAng + k * (Math.PI / 2), spd * 0.92, 1, m.color);
      }
    } else if (p === 'twin') {
      spawnMobBullet(G, m, baseAng - 0.11, spd * 1.05, 1, m.color);
      spawnMobBullet(G, m, baseAng + 0.11, spd * 1.05, 1, m.color);
    } else {
      spawnMobBullet(G, m, baseAng, spd, 1, m.color);
    }
  }

  function damageCrewByMob(ctx, mob, tg, dmg, ang) {
    const G = ctx.G;
    if (!tg || !tg.alive || tg.downed) return;
    if ((tg._extInvulnT || 0) > 0) {
      if (G.fx) G.fx.push({ type: 'shield', x: tg.x, y: tg.y, t: 0.45, dur: 0.45 });
      return;
    }
    if (!G.spectMode && tg === G.me && G.dev) {
      if (G.fx) G.fx.push({ type: 'shield', x: tg.x, y: tg.y, t: 0.45, dur: 0.45 });
      return;
    }
    const cfg = getCfg(ctx);
    const baseMobDmg = cfg.mobBulletDmg != null ? cfg.mobBulletDmg : 25;
    let rawDmg = dmg <= 4 ? (dmg * baseMobDmg) : dmg;
    const hpMax = tg._extHpMax || cfg.crewHp || 100;
    /* V4.8 护甲板：先扣不可回复护盾，溢出再扣本体血量 */
    if (global.SKWeaponEcon && typeof SKWeaponEcon.absorbArmor === 'function' && (tg._armorHp | 0) > 0) {
      const armHit = SKWeaponEcon.absorbArmor(tg, rawDmg);
      if (armHit && armHit.absorbed > 0) {
        rawDmg = armHit.remain;
        if (!G.spectMode && tg === G.me && ctx.toast) ctx.toast('护甲板吸收 -' + armHit.absorbed + '（剩余护甲 ' + (tg._armorHp | 0) + '）');
        if (rawDmg <= 0) return;
      }
    }
    const res = (global.SKSanity && global.SKSanity.hpDamage)
      ? global.SKSanity.hpDamage(tg._extHp, rawDmg, hpMax)
      : { hp: Math.max(0, (tg._extHp | 0) - Math.round(rawDmg)), dealt: Math.round(rawDmg), dead: (tg._extHp | 0) - Math.round(rawDmg) <= 0 };
    tg._extHp = res.hp;
    if (G.fx) G.fx.push({ type: 'blood', x: tg.x, y: tg.y, t: 0.55, dur: 0.55, ang: ang });
    if (res.dead) {
      tg.downed = true;
      tg.downAt = G.t;
      tg.path = null;
      tg.doing = 0;
      tg._respawnT = 0;
      tg.downX = tg.x;
      tg.downY = tg.y;
      tg.downRoom = ctx.roomIdAt ? ctx.roomIdAt(tg.x, tg.y) : '';
      if (ctx.triggerHitFeedback) ctx.triggerHitFeedback(tg, ang, { lethal: true, dmg: res.dealt });
      if (ctx.addStat) ctx.addStat(tg, 0, 'd', 1);
      if (!G.spectMode && tg === G.me && ctx.toast) {
        ctx.toast('你被「' + mob.name + '」击倒，' + Math.round(cfg.crewRespawnSec || 5) + ' 秒后复活');
      }
    } else {
      if (ctx.triggerHitFeedback) ctx.triggerHitFeedback(tg, ang, { dmg: res.dealt, knockDist: 0.28, knockDur: 0.14 });
      if (!G.spectMode && tg === G.me && ctx.toast) {
        ctx.toast('受到「' + mob.name + '」攻击 -' + res.dealt + '！剩余血量 ' + tg._extHp + '/' + hpMax);
      }
    }
  }

  function damageMob(ctx, mob, shooter, dmg, ang) {
    const G = ctx.G;
    if (!mob || !mob.alive) return;
    const prev = mob.hp;
    const res = (global.SKSanity && global.SKSanity.hpDamage)
      ? global.SKSanity.hpDamage(mob.hp, dmg, mob.hpMax)
      : { hp: Math.max(0, Math.round(mob.hp - dmg)), dealt: Math.round(dmg), dead: mob.hp - dmg <= 0 };
    mob.hp = res.hp;
    mob.hpTrail = Math.max(mob.hpTrail || prev, prev);
    mob.hpHitT = 0.65;
    mob.hitFlash = 0.18;
    mob.lastHitAt = G.modeState ? (G.modeState.elapsed || 0) : 0;
    if (G.fx) G.fx.push({ type: 'blood', x: mob.x, y: mob.y, t: 0.45, dur: 0.45, ang: ang });

    if (shooter && ctx.addStat) {
      const dPts = ctx.scoreDmgFor ? ctx.scoreDmgFor(shooter, mob, res.dealt) : Math.max(1, Math.round(res.dealt / 25) * 2);
      ctx.addStat(shooter, dPts, 'dmg', res.dealt);
    }

    if (res.dead) {
      mob.alive = false;
      mob.deadAt = G.modeState ? (G.modeState.elapsed || 0) : 0;
      if (G.fx) G.fx.push({ type: 'impact', x: mob.x, y: mob.y, t: 0.85, dur: 0.85 });
      if (ctx.pushDmgPopup) ctx.pushDmgPopup(mob, '-' + res.dealt + ' 清除!', { crit: true });
      if (shooter && ctx.addStat) {
        ctx.addStat(shooter, mob.scoreKill || 10, 'k', 1);
      }
      if (!G.simMode && ctx.banner) {
        const who = shooter ? shooter.name : '小队';
        ctx.banner('【清除】' + who + ' 击败了' + mob.roomName + '的' + mob.title + '「' + mob.name + '」！', 3.4);
      }
      if (!G.spectMode && shooter === G.me && ctx.pushCombatFeedback) {
        ctx.pushCombatFeedback('kill', '清除 ' + mob.name + ' · +' + (mob.scoreKill || 10) + ' 分');
      }
    } else {
      if (ctx.pushDmgPopup) ctx.pushDmgPopup(mob, res.dealt, { color: mob.rim || SKPal.sandBright });
      if (!G.spectMode && shooter === G.me && ctx.pushCombatFeedback) {
        ctx.pushCombatFeedback('hit', '命中 ' + mob.name + '（' + mob.hp + '/' + mob.hpMax + '）', mob.rim || SKPal.sandBright);
      }
    }
  }

  function init(ctx) {
    const G = ctx.G;
    const cfg = getCfg(ctx);
    const durSec = cfg.durSec || 360;
    const crewHp = cfg.crewHp || 100;
    const bMax = cfg.bulletMax != null ? cfg.bulletMax : 3;

    G.extMode = 'boss';
    G.ffaMode = false;
    G.t = durSec;
    G.over = null;
    G.bullets = [];

    // 14 名船员全部归为围剿小队（不占用船员当 Boss）
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      a.alive = true;
      a.downed = false;
      a.exiled = false;
      a.detained = false;
      a.alien = false;
      a._isBoss = false;
      a._extHpMax = crewHp;
      a._extHp = crewHp;
      a.bullet = bMax;
      a.med = cfg.medStart != null ? cfg.medStart : 1;
      a._respawnT = 0;
      a._bulletRegenT = 0;
      a._extInvulnT = (SKSanity && SKSanity.RESPAWN_PROTECT_SEC != null) ? SKSanity.RESPAWN_PROTECT_SEC : 1.0;
      a._aiFireCD = 0;
      a._hpPrev = crewHp;
      a._hpTrail = crewHp;
      a._hpHitT = 0;
      if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
        global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
      }
    }

    const mobs = buildMobs(ctx);
    const c = countStats({ mobs: mobs });

    G.modeState = {
      mobs: mobs,
      elapsed: 0,
      timeLeft: durSec,
      spawnRoom: cfg.spawnRoom || 'med',
      bossTotal: c.bossTotal,
      miniTotal: c.miniTotal
    };

    if (!G.simMode && ctx.banner) {
      ctx.banner(
        '头目模式（原型）· 全船已刷新 ' + c.bossTotal + ' 只大头目 + ' + c.miniTotal + ' 只小头目，全员协作清除！',
        5.2
      );
    }
  }

  function tick(ctx, dt) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st || G.over) return;
    const cfg = getCfg(ctx);

    st.elapsed = (st.elapsed || 0) + dt;
    st.timeLeft = Math.max(0, (st.timeLeft != null ? st.timeLeft : (G.t || 0)) - dt);
    G.t = st.timeLeft;

    const mobs = st.mobs || [];
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i];
      if (!m) continue;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      if (m.hpHitT > 0) {
        m.hpHitT = Math.max(0, m.hpHitT - dt);
        if (m.hpHitT <= 0) m.hpTrail = m.hp;
      }
      if (!m.alive) continue;

      m.spin += dt * (m.isOverlord ? 1.8 : (m.tier === 'boss' ? 1.25 : 2.1));
      if (m.fireCD > 0) m.fireCD = Math.max(0, m.fireCD - dt);
      if (m.burstCD > 0) m.burstCD = Math.max(0, m.burstCD - dt);
      if (m.meleeCD > 0) m.meleeCD = Math.max(0, m.meleeCD - dt);

      // 异变医师：脱战 3 秒后固定 0.25s 整数 tick 回血（杜绝浮点尾数）
      if (m.regenPerSec > 0 && m.hp < m.hpMax && (st.elapsed - (m.lastHitAt || -99)) > 3.0) {
        m.regenTickT = (m.regenTickT || 0) + dt;
        let _regenGainM = 0;
        while (m.regenTickT >= 0.25 - 1e-6) {
          m.regenTickT = Math.max(0, m.regenTickT - 0.25);
          const stepH = Math.max(1, Math.round(m.regenPerSec * 0.25));
          const _hpPrevMob = m.hp;
          m.hp = (global.SKSanity && global.SKSanity.hpHeal)
            ? global.SKSanity.hpHeal(m.hp, stepH, m.hpMax).hp
            : Math.min(m.hpMax, m.hp + stepH);
          _regenGainM += Math.max(0, m.hp - _hpPrevMob);
        }
        if (_regenGainM > 0) {
          if (ctx.pushHealPopup) ctx.pushHealPopup(m, _regenGainM, { winSec: 0.5 });
          else if (ctx.pushDmgPopup) ctx.pushDmgPopup(m, '+' + Math.round(_regenGainM), { color: SKPal.greenBright, dur: 0.75 });
        }
      } else {
        m.regenTickT = 0;
      }

      // 索敌：优先找 aggroR 内且有视线的船员
      let target = null, bestD = m.aggroR;
      for (let j = 0; j < G.agents.length; j++) {
        const a = G.agents[j];
        if (!a || !a.alive || a.downed) continue;
        const d = Math.hypot(a.x - m.x, a.y - m.y);
        if (d < bestD && (!ctx.losNow || ctx.losNow(m.x, m.y, a.x, a.y))) {
          bestD = d;
          target = a;
        }
      }

      if (target) {
        const ang = Math.atan2(target.y - m.y, target.x - m.x);
        m.ang = ang;
        // 近战贴脸伤害
        if (bestD <= m.radius + 0.85 && m.meleeCD <= 0) {
          damageCrewByMob(ctx, m, target, m.tier === 'boss' ? 2 : 1, ang);
          m.meleeCD = 1.4;
        }
        // 距离过远时逼近，但限制在驻守房间周边 10 米内
        const distHome = Math.hypot(m.x - m.homeX, m.y - m.homeY);
        if (bestD > Math.max(2.2, m.radius + 1.4) && distHome < (m.tier === 'boss' ? 11.5 : 8.5)) {
          moveMobStep(ctx, m, target.x, target.y, m.speed, dt);
        }
        // 弹幕/点射
        if (bestD <= m.fireR) {
          if (m.burstCDMax > 0 && m.burstCD <= 0) {
            fireMobPattern(G, m, ang);
            m.burstCD = m.burstCDMax;
            m.fireCD = Math.max(m.fireCD, 0.9);
          } else if (m.fireCD <= 0) {
            spawnMobBullet(G, m, ang + (Math.random() - 0.5) * 0.12, m.tier === 'boss' ? 14.5 : 12.5, 1, m.color);
            m.fireCD = m.fireCDMax;
          }
        }
      } else {
        // 无目标：在驻守房间内巡游
        const dP = Math.hypot(m.patrolX - m.x, m.patrolY - m.y);
        if (dP < 0.45) {
          m.patrolWait -= dt;
          if (m.patrolWait <= 0) {
            const np = pickRoomSpot(ctx, m.room, m.tier === 'boss' ? 3.2 : 1.5);
            m.patrolX = np[0]; m.patrolY = np[1];
            m.patrolWait = 1.6 + Math.random() * 2.0;
          }
        } else {
          moveMobStep(ctx, m, m.patrolX, m.patrolY, m.speed * 0.55, dt);
        }
      }
    }

    // 船员换弹驱动 & 阵亡复活（试点武器经济已取消自动回弹）
    const respawnSec = cfg.crewRespawnSec != null ? cfg.crewRespawnSec : 5.0;
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      if (!a) continue;
      if ((a._extInvulnT || 0) > 0) a._extInvulnT = Math.max(0, a._extInvulnT - dt);
      if (a.alive && !a.downed) {
        a._bulletRegenT = 0;
        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.tickReload === 'function') {
          global.SKWeaponEcon.tickReload(G, a, dt);
        }
      } else {
        a._respawnT = (a._respawnT || 0) + dt;
        if (a._respawnT >= respawnSec) {
          const p = pickRoomSpot(ctx, st.spawnRoom || 'med', 2.4);
          a.x = p[0]; a.y = p[1];
          a._rx = a.x; a._ry = a.y;
          a.alive = true;
          a.downed = false;
          a._respawnT = 0;
          a._extHp = a._extHpMax || cfg.crewHp || 100;
          if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
            global.SKWeaponEcon.initAgent(G, a);
          } else {
            a.bullet = cfg.bulletMax != null ? cfg.bulletMax : 3;
          }
          a._extInvulnT = (SKSanity && SKSanity.RESPAWN_PROTECT_SEC != null) ? SKSanity.RESPAWN_PROTECT_SEC : 1.0;
        }
      }
    }

    const c = countStats(st);
    if (c.totalAlive <= 0) {
      if (ctx.endGame) ctx.endGame(true, '全船 10 只头目样本怪已全部清除！');
      else G.over = { winner: 'human', reason: '全部头目已清除！' };
      return;
    }
    if (st.timeLeft <= 0) {
      if (ctx.endGame) ctx.endGame(false, '超时！仍有 ' + c.totalAlive + ' 只头目盘踞在舱室内。');
      else G.over = { winner: 'alien', reason: '超时失败' };
    }
  }

  function onBulletHit(ctx, bl, owner, ox, oy, nx, ny) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st) return false;

    // 1) 怪物子弹命中船员
    if (bl && bl.mobOwner) {
      const mobs = st.mobs || [];
      const mob = mobs.find(function (m) { return m.id === bl.mobOwner; }) || { name: '样本怪', color: SKPal.red };
      for (let i = 0; i < G.agents.length; i++) {
        const tg = G.agents[i];
        if (!tg || !tg.alive || tg.downed) continue;
        if (segDist(ctx, tg.x, tg.y, ox, oy, nx, ny) <= 0.55) {
          damageCrewByMob(ctx, mob, tg, bl.mobDmg || 1, bl.ang);
          return true;
        }
      }
      return false;
    }

    // 2) 船员子弹命中样本怪（步枪按 15 点单发伤害结算）
    if (owner && !owner.alien) {
      const mobs = st.mobs || [];
      const rifleDmg = (global.SKSanity && global.SKSanity.WEAPON_ECON && global.SKSanity.WEAPON_ECON.rifle && global.SKSanity.WEAPON_ECON.rifle.dmg) || 15;
      const bDmg = (bl && bl.isRifle)
        ? ((bl.dmg != null) ? bl.dmg : rifleDmg)
        : ((bl && bl.dmg != null) ? bl.dmg : ((getCfg(ctx).bulletDmg != null) ? getCfg(ctx).bulletDmg : 25));
      for (let i = 0; i < mobs.length; i++) {
        const m = mobs[i];
        if (!m || !m.alive) continue;
        if (segDist(ctx, m.x, m.y, ox, oy, nx, ny) <= (m.radius + 0.3)) {
          damageMob(ctx, m, owner, bDmg, bl.ang);
          return true;
        }
      }
    }
    return false;
  }

  function extraAimTargets(ctx) {
    const st = ctx && ctx.G && ctx.G.modeState;
    return (st && st.mobs) ? st.mobs : [];
  }

  function aiWalkTo(ctx, a, tx, ty, spd, dt) {
    if (!ctx.stepMove) return;
    const B = global.SKBotBase;
    if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dt, tx, ty)) return;
    if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dt, tx, ty);
    if (!a.path || !a.path.length || (a._bossPathT || 0) <= 0) {
      if (ctx.findPath) {
        a.path = ctx.findPath(a.x, a.y, tx, ty) || [[tx, ty]];
      } else {
        a.path = [[tx, ty]];
      }
      a._bossPathT = 0.8 + Math.random() * 0.4;
    }
    a._bossPathT = (a._bossPathT || 0) - dt;
    ctx.stepMove(a, dt, spd);
  }

  function aiTick(ctx, a, dt) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st || !a || !a.alive || a.downed || G.over) return true;
    const mobs = st.mobs || [];
    /* _aiFireCD 统一由母体 SKBotBase.tickCommon 递减（见 game.js AI 主循环） */

    // 优先打最近的活怪
    const found = findNearestMob(mobs, a.x, a.y, 999);
    if (!found) return true;
    const m = found.mob;
    const d = found.dist;

    // 射击（适配 SKWeaponEcon 步枪 8 发/秒连射 + 副手枪切枪 + 换弹 + 四级掩体防盲射）
    const B = global.SKBotBase;
    const see = !ctx.losNow || ctx.losNow(a.x, a.y, m.x, m.y);
    const covBlocked = !!(B && B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, m.x, m.y, null, ctx.M));
    const econ = global.SKWeaponEcon;
    if (econ && typeof econ.isRifleMode === 'function' && econ.isRifleMode(G)) {
      if ((a._rifleMag | 0) <= 0) {
        if (d < 5.5 && (a._pistolAmmo | 0) > 0 && a._weaponSlot !== 2 && econ.switchSlot) {
          econ.switchSlot(G, a, 2);
        } else if ((a._rifleReserve | 0) > 0 && !(a._rifleReloadT > 0)) {
          if (a._weaponSlot !== 1 && econ.switchSlot) econ.switchSlot(G, a, 1);
          if (econ.startReload) econ.startReload(G, a);
        }
      } else if (a._weaponSlot === 2 && (a._rifleMag | 0) > 0 && d >= 5.5 && econ.switchSlot) {
        econ.switchSlot(G, a, 1);
      }
      if (B && B.tickBackTurn && B.tickBackTurn({ G: G, dt: dt, losNow: ctx.losNow }, a, m, B.getDiffProfile(G, a), dt, 'bossTarget')) {
        return true;
      }
      if (see && !covBlocked && a._covPhase !== 'duck' && d <= 8.2 && (a._aiFireCD || 0) <= 0 && ctx.spawnBullet && econ.canFire && econ.canFire(G, a)) {
        /* 共用母体难度瞄准角（aimLag + extraSpread + noHead 同源），再叠加本模式基础散布 */
        const baseA = Math.atan2(m.y - a.y, m.x - a.x) + (Math.random() - 0.5) * 0.08;
        const aiAim = (B && B.aimTargetAngle) ? B.aimTargetAngle(G, a, m, baseA) : { ang: baseA, diff: null, noHead: false };
        const ex = (aiAim.diff && aiAim.diff.extraSpreadRad > 0) ? (Math.random() * 2 - 1) * aiAim.diff.extraSpreadRad : 0;
        ctx.spawnBullet(a, aiAim.ang + ex, false, { noHead: !!aiAim.noHead });
        a._aiFireCD = (a._weaponSlot === 2 ? 0.34 : 0.125);
      }
    } else if (see && !covBlocked && a._covPhase !== 'duck' && d <= 8.2 && (a.bullet | 0) > 0 && (a._aiFireCD || 0) <= 0 && ctx.spawnBullet) {
      a.bullet--;
      const ang = Math.atan2(m.y - a.y, m.x - a.x) + (Math.random() - 0.5) * 0.08;
      ctx.spawnBullet(a, ang, false);
      a._aiFireCD = 0.72 + Math.random() * 0.3;
    }

    // 走位：躲弹幕优先；有效交火距离内接入 SKBotBase.tickCoverCombat 四级掩体架枪/探头，过远推进、过近后撤
    if (B && B.dodgeBullet && B.dodgeBullet(ctx, a, dt, { maxDist: 4.5 })) {
      return true;
    }
    if (B && B.tickCoverCombat && d >= 3.6 && d <= 8.2 && (see || covBlocked)) {
      const covRes = B.tickCoverCombat(ctx, a, dt, m, {
        anchor: { x: m.x, y: m.y, maxR: 8.8 },
        maxDist: 5.5,
        allowRetreat: true,
        preferHalfCover: true
      });
      if (covRes && covRes.handled) return true;
    }
    if (!see || d > 6.6) {
      aiWalkTo(ctx, a, m.x, m.y, 3.35, dt);
    } else if (d < 3.6) {
      const dx = a.x - m.x, dy = a.y - m.y;
      const len = Math.max(0.01, Math.hypot(dx, dy));
      aiWalkTo(ctx, a, a.x + (dx / len) * 2.5, a.y + (dy / len) * 2.5, 2.9, dt);
    } else if (B && B.combatFootwork) {
      /* 3.6~6.6 米无掩体可接时保持稳定侧移射击（不再原地站桩） */
      B.combatFootwork(ctx, a, m, d, dt, { prefMin: 4.0, prefMax: 6.6 });
    }
    return true;
  }

  function hudMeta(ctx) {
    const G = ctx && ctx.G;
    const st = G && G.modeState;
    if (!st) return null;
    const me = G && G.me;
    const c = countStats(st);
    const bossDone = c.bossTotal - c.bossAlive;
    const miniDone = c.miniTotal - c.miniAlive;
    return {
      title: '头目模式（原型）',
      progLabel: '清除进度',
      roleText: me ? ((me.name || '') + ' · 围剿队员') : '围剿队员',
      hideProgress: true,
      hideNight: true,
      hideTimer: true,
      hidePersonal: true,
      hideTasks: true,
      hideSurv: true,
      tip: '围剿头目：空格 开枪 · E 交互 · 躲避弹幕与近战，优先集火中央会议室的大头目与各舱小头目',
      downedTip: '你已倒地 · 等待复活继续围剿',
      deadTip: '你已阵亡 · 等待复活继续围剿',
      text: '大头目 ' + bossDone + '/' + c.bossTotal + ' · 小头目 ' + miniDone + '/' + c.miniTotal
    };
  }

  function scoreMeta(ctx, a) {
    if (!a) return null;
    return { camp: '围剿小队', campCol: SKPal.endGold, extra: '' };
  }

  function drawWorldMob(rc, m, T) {
    const c = rc.ctx;
    const px = rc.SX(m.x), py = rc.SY(m.y);
    const scale = Math.max(12, Math.abs(rc.SX(m.x + 1) - px));
    const r = m.radius * scale;

    if (!m.alive) {
      // 已清除印记
      c.save();
      c.globalAlpha = 0.42;
      c.strokeStyle = 'rgba(148,163,184,.65)';
      c.lineWidth = 1.6;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.arc(px, py, r * 0.72, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = SKPal.n150;
      c.font = '600 10px system-ui';
      c.textAlign = 'center';
      c.fillText('已清除 · ' + m.name, px, py + 3);
      c.restore();
      return;
    }

    const pulse = 1 + Math.sin(T * (m.isOverlord ? 3.8 : 2.8) + m.idx) * 0.08;
    c.save();

    // 脚底光环
    c.fillStyle = m.glow;
    c.beginPath();
    c.arc(px, py, r * 1.45 * pulse, 0, Math.PI * 2);
    c.fill();

    // 旋转轮廓棱角（大头目八角星/六边，小头目菱形）
    const sides = m.isOverlord ? 8 : (m.tier === 'boss' ? 6 : 4);
    c.translate(px, py);
    c.rotate(m.spin);
    c.beginPath();
    for (let k = 0; k < sides; k++) {
      const a = k * (Math.PI * 2 / sides);
      const rad = (k % 2 === 0 || m.tier !== 'boss') ? r : r * 0.76;
      if (k === 0) c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    c.closePath();
    c.fillStyle = m.hitFlash > 0 ? SKPal.n000 : m.color;
    c.fill();
    c.lineWidth = m.isOverlord ? 2.8 : 2.0;
    c.strokeStyle = m.rim;
    c.stroke();

    // 核心瞳孔
    c.rotate(-m.spin);
    c.fillStyle = SKPal.n850;
    c.beginPath();
    c.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = m.isOverlord ? SKPal.sand : SKPal.n050;
    c.beginPath();
    c.arc(Math.cos(m.ang) * r * 0.14, Math.sin(m.ang) * r * 0.14, r * 0.13, 0, Math.PI * 2);
    c.fill();

    // 总头目金冠标记
    if (m.isOverlord) {
      c.fillStyle = SKPal.sand;
      c.beginPath();
      c.moveTo(-r * 0.42, -r * 0.92);
      c.lineTo(-r * 0.28, -r * 1.24);
      c.lineTo(0, -r * 1.02);
      c.lineTo(r * 0.28, -r * 1.24);
      c.lineTo(r * 0.42, -r * 0.92);
      c.closePath();
      c.fill();
    }
    c.restore();

    // 头顶名字 + 绿→黄延时血条
    const bw = Math.max(46, r * 2.2);
    const bh = m.tier === 'boss' ? 6 : 5;
    const bx = px - bw / 2;
    const by = py - r - (m.isOverlord ? 22 : 15);
    const ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.hpMax)));
    const trRatio = Math.max(ratio, Math.min(1, (m.hpTrail || m.hp) / Math.max(1, m.hpMax)));

    c.save();
    c.fillStyle = 'rgba(0,0,0,.62)';
    c.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    if (trRatio > ratio + 0.001 && m.hpHitT > 0) {
      const ht = m.hpHitT;
      if (ht > 0.40) {
        const p = (0.65 - ht) / 0.25;
        const rr = Math.round(74 + (250 - 74) * p);
        const gg = Math.round(222 + (204 - 222) * p);
        const bb = Math.round(128 + (21 - 128) * p);
        c.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
      } else {
        const alpha = Math.max(0, ht / 0.40);
        c.fillStyle = 'rgba(250,204,21,' + alpha.toFixed(2) + ')';
      }
      c.fillRect(bx + bw * ratio, by, bw * (trRatio - ratio), bh);
    }
    c.fillStyle = m.color;
    c.fillRect(bx, by, bw * ratio, bh);

    c.font = (m.isOverlord ? '800 11px' : '700 10px') + ' system-ui';
    c.textAlign = 'center';
    c.fillStyle = SKPal.n950;
    c.fillText(m.title + ' · ' + m.name, px + 1, by - 3);
    c.fillStyle = m.isOverlord ? SKPal.sandBright : SKPal.n000;
    c.fillText(m.title + ' · ' + m.name, px, by - 4);
    c.restore();
  }

  function drawOverlay(rc, layer, T) {
    const G = rc.G;
    const st = G && G.modeState;
    const c = rc.ctx;
    if (!st || !c) return;
    const mobs = st.mobs || [];

    if (layer === 'world') {
      for (let i = 0; i < mobs.length; i++) {
        const m = mobs[i];
        if (!m) continue;
        if (m.alive && rc.visibleAt && !rc.visibleAt(m.x, m.y) && !G.spectMode && !G.dev) continue;
        drawWorldMob(rc, m, T || 0);
      }
      return;
    }

    if (layer !== 'hud') return;
    const W = typeof innerWidth === 'number' ? innerWidth : (c.canvas ? c.canvas.width : 1280);
    const H = typeof innerHeight === 'number' ? innerHeight : (c.canvas ? c.canvas.height : 720);
    const stats = countStats(st);

    // 顶部总览进度牌
    const bw = Math.min(400, W * 0.44);
    const bx = (W - bw) / 2;
    const by = 44;
    c.save();
    c.fillStyle = 'rgba(10,14,22,.82)';
    c.strokeStyle = 'rgba(224,87,79,.75)';
    c.lineWidth = 1.2;
    c.fillRect(bx - 12, by - 16, bw + 24, 34);
    c.strokeRect(bx - 12, by - 16, bw + 24, 34);
    c.fillStyle = SKPal.sandBright;
    c.font = '700 12px system-ui';
    c.textAlign = 'center';
    c.fillText(
      '头目模式（原型） · 大头目 ' + (stats.bossTotal - stats.bossAlive) + '/' + stats.bossTotal +
      ' · 小头目 ' + (stats.miniTotal - stats.miniAlive) + '/' + stats.miniTotal,
      W / 2, by + 4
    );

    // 如果玩家所在附近有活头目，显示该头目专属血条
    const me = G.me;
    const near = (me && me.alive) ? findNearestMob(mobs, me.x, me.y, 13) : null;
    if (near && near.mob) {
      const m = near.mob;
      const ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.hpMax)));
      const my = by + 28;
      c.fillStyle = 'rgba(10,14,22,.86)';
      c.strokeStyle = m.rim || m.color;
      c.fillRect(bx - 12, my, bw + 24, 36);
      c.strokeRect(bx - 12, my, bw + 24, 36);
      c.fillStyle = m.rim || SKPal.n000;
      c.font = '700 11.5px system-ui';
      c.fillText(m.roomName + ' · ' + m.title + '「' + m.name + '」  ' + Math.ceil(m.hp) + ' / ' + m.hpMax, W / 2, my + 14);
      c.fillStyle = 'rgba(255,255,255,.14)';
      c.fillRect(bx, my + 20, bw, 9);
      c.fillStyle = m.color;
      c.fillRect(bx, my + 20, bw * ratio, 9);
    } else if (me && me.alive) {
      // 周围无怪时：在屏幕边缘画一个指向最近活头目的箭头
      const far = findNearestMob(mobs, me.x, me.y, 999);
      if (far && far.mob) {
        const tm = far.mob;
        const ang = Math.atan2(tm.y - me.y, tm.x - me.x);
        const rx = Math.min(W * 0.38, 300), ry = Math.min(H * 0.32, 220);
        const ax = W / 2 + Math.cos(ang) * rx;
        const ay = H / 2 + Math.sin(ang) * ry;
        c.save();
        c.translate(ax, ay);
        c.rotate(ang);
        c.fillStyle = tm.color;
        c.beginPath();
        c.moveTo(12, 0);
        c.lineTo(-8, -7);
        c.lineTo(-4, 0);
        c.lineTo(-8, 7);
        c.closePath();
        c.fill();
        c.restore();
        c.fillStyle = SKPal.n000;
        c.font = '600 10.5px system-ui';
        c.fillText(tm.roomName + ' · ' + tm.name + ' (' + Math.round(far.dist) + 'm)', ax, ay + 20);
      }
    }
    c.restore();
  }

  function roleBadge(ctx, a) {
    if (!a) return '';
    return '围剿小队';
  }

  if (global.SKModes && typeof global.SKModes.register === 'function') {
    global.SKModes.register('boss', {
      id: 'boss',
      name: '头目模式',
      noMeeting: true,
      init: init,
      tick: tick,
      aiTick: aiTick,
      onBulletHit: onBulletHit,
      extraAimTargets: extraAimTargets,
      hudMeta: hudMeta,
      scoreMeta: scoreMeta,
      drawOverlay: drawOverlay,
      roleBadge: roleBadge
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);

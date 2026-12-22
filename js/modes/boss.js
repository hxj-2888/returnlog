/* 新返航录 · 扩展模式：头目围剿（Boss 战 PvE 原型 Demo）
 * --------------------------------------------------------------------------
 * 替代原「全船失压大乱斗」：
 *   - 14 名船员（玩家 + AI 队友）协作围剿 1 名强 AI 原型异形头目；
 *   - 3 阶段轻剧情推进：
 *       P1 猎影初现 (100% -> 65%)：头目在暗舱游走、近战突袭与点射；
 *       P2 核心过载 ( 65% -> 30%)：触发全船警报与周期脉冲扫射，玩家/AI 需利用掩体规避；
 *       P3 舱室决战 ( 30% ->  0%)：头目退回最终决战舱室（默认 bridge），全员集火击杀。
 *   - 全部房间名称走 roomNameById 动态解析，无硬编码旧房名。
 *   - 粗糙 Demo 版：后续可继续打磨专属技能、阶段召唤、能源节点与演出细节。
 */
(function (global) {
  'use strict';

  function getCfg(ctx) {
    return (ctx && ctx.cfg) || (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT.boss) || {};
  }

  function roomLabel(ctx, rid) {
    if (ctx && ctx.roomNameById) return ctx.roomNameById(rid);
    const rooms = (ctx && ctx.M && ctx.M.rooms) ? ctx.M.rooms : [];
    const rm = rooms.find(function (r) { return r.id === rid; });
    return rm ? (rm.name || rid) : String(rid || '');
  }

  function roomCenter(M, rid) {
    const rooms = (M && M.rooms) ? M.rooms : [];
    const rm = rooms.find(function (r) { return r.id === rid; });
    if (rm && rm.rect) return [rm.rect[0] + rm.rect[2] / 2, rm.rect[1] + rm.rect[3] / 2];
    if (rooms[0] && rooms[0].rect) return [rooms[0].rect[0] + rooms[0].rect[2] / 2, rooms[0].rect[1] + rooms[0].rect[3] / 2];
    return [56, 32];
  }

  function spawnRoomPos(ctx, rid) {
    const c = roomCenter(ctx.M, rid);
    if (ctx.nearestFree) return ctx.nearestFree(c[0] + (Math.random() - 0.5) * 4, c[1] + (Math.random() - 0.5) * 4);
    return c;
  }

  function pickBossAgent(G) {
    // 优先选非玩家 AI 作为头目，保证玩家默认处于合作围剿方
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      if (a && a !== G.me && a.alien) return a;
    }
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      if (a && a !== G.me) return a;
    }
    return G.agents[0] || null;
  }

  function phaseName(p) {
    if (p === 2) return 'P2 · 核心过载';
    if (p === 3) return 'P3 · 舱室决战';
    return 'P1 · 猎影初现';
  }

  function init(ctx) {
    const G = ctx.G;
    const cfg = getCfg(ctx);
    const durSec = cfg.durSec || 240;
    const bossHp = cfg.bossHp || 120;
    const crewHp = cfg.crewHp || 4;
    const bMax = cfg.bulletMax != null ? cfg.bulletMax : 3;
    const arenaRoom = cfg.arenaRoom || 'bridge';

    G.extMode = 'boss';
    G.ffaMode = false;
    G.t = durSec;
    G.over = null;

    const boss = pickBossAgent(G);
    const arenaPos = spawnRoomPos(ctx, arenaRoom);

    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      a.alive = true;
      a.downed = false;
      a._isBoss = (a === boss);
      a.alien = a._isBoss;
      a._respawnT = 0;
      a._bossDmgDealt = 0;
      a._bossBurstCD = 0;
      a._bossBurst = null;
      a._bulletRegenT = 0;
      if (a._isBoss) {
        a._extHpMax = bossHp;
        a._extHp = bossHp;
        a.bullet = cfg.bossBulletMax || 6;
        a.x = arenaPos[0];
        a.y = arenaPos[1];
      } else {
        a._extHpMax = crewHp;
        a._extHp = crewHp;
        a.bullet = bMax;
        a.med = cfg.medStart != null ? cfg.medStart : 1;
      }
      a._rx = a.x;
      a._ry = a.y;
    }

    G.modeState = {
      bossIdx: boss ? boss.i : -1,
      phase: 1,
      arenaRoom: arenaRoom,
      timeLeft: durSec,
      totalDmg: 0,
      lastBossHp: bossHp,
      respawnQueue: {},
      phaseBanner: ''
    };

    if (!G.simMode && ctx.banner) {
      const nm = roomLabel(ctx, arenaRoom);
      ctx.banner('头目围剿（原型 Demo）· 与 AI 队友协作击败「原型异形」，利用掩体躲避扫射，终战地点：' + nm, 5.2);
    }
  }

  function tick(ctx, dt) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st || G.over) return;
    const cfg = getCfg(ctx);

    st.timeLeft = Math.max(0, (st.timeLeft != null ? st.timeLeft : (G.t || 0)) - dt);
    G.t = st.timeLeft;

    const boss = st.bossIdx >= 0 ? G.agents[st.bossIdx] : null;
    if (!boss || !boss.alive || (boss._extHp | 0) <= 0) {
      if (ctx.endExt) ctx.endExt('human', '原型异形已被击溃！全船警报解除。');
      else G.over = { winner: 'human', reason: '原型异形已被击溃！' };
      return;
    }

    // 追踪累计伤害与阶段推进
    const curHp = Math.max(0, boss._extHp | 0);
    const maxHp = Math.max(1, boss._extHpMax || cfg.bossHp || 120);
    if (curHp < st.lastBossHp) {
      st.totalDmg += (st.lastBossHp - curHp);
      st.lastBossHp = curHp;
    }
    const ratio = curHp / maxHp;
    if (st.phase === 1 && ratio <= 0.65) {
      st.phase = 2;
      if (!G.simMode && ctx.banner) {
        ctx.banner('【剧情 · P2 核心过载】头目进入暴走状态！善用掩体挡住扇形/全圆弹幕，继续集火！', 4.8);
      }
    } else if (st.phase === 2 && ratio <= 0.30) {
      st.phase = 3;
      const arenaNm = roomLabel(ctx, st.arenaRoom);
      if (!G.simMode && ctx.banner) {
        ctx.banner('【剧情 · P3 舱室决战】头目退守' + arenaNm + '，全员合围发起总攻！', 4.8);
      }
    }

    // 头目周期脉冲扫射
    if (boss._bossBurstCD > 0) boss._bossBurstCD = Math.max(0, boss._bossBurstCD - dt);
    if (boss._bossBurst) {
      boss._bossBurst.cd -= dt;
      if (boss._bossBurst.cd <= 0 && boss._bossBurst.left > 0) {
        const ang = boss._bossBurst.ang + (boss._bossBurst.n - boss._bossBurst.left) * ((Math.PI * 2) / boss._bossBurst.n);
        if (ctx.fireShot) {
          boss.bullet = Math.max(boss.bullet || 0, 1);
          const tx = boss.x + Math.cos(ang) * 8;
          const ty = boss.y + Math.sin(ang) * 8;
          ctx.fireShot(boss, { x: tx, y: ty, alive: true });
        }
        boss._bossBurst.left--;
        boss._bossBurst.cd = 0.08;
        if (boss._bossBurst.left <= 0) boss._bossBurst = null;
      }
    } else if (st.phase >= 2 && boss._bossBurstCD <= 0) {
      const burstN = st.phase >= 3 ? 12 : 8;
      boss._bossBurst = { n: burstN, left: burstN, cd: 0, ang: Math.random() * Math.PI * 2 };
      boss._bossBurstCD = st.phase >= 3 ? (cfg.bossBurstCDP3 || 7.5) : (cfg.bossBurstCDP2 || 10.5);
    }

    // 船员子弹回复 & 阵亡复活
    const bMax = cfg.bulletMax != null ? cfg.bulletMax : 3;
    const regenSec = cfg.bulletRegenSec != null ? cfg.bulletRegenSec : 4.5;
    const respawnSec = cfg.crewRespawnSec != null ? cfg.crewRespawnSec : 6.0;
    let aliveCrew = 0;
    for (let i = 0; i < G.agents.length; i++) {
      const a = G.agents[i];
      if (!a || a._isBoss) continue;
      if (a.alive && !a.downed) {
        aliveCrew++;
        if ((a.bullet | 0) < bMax) {
          a._bulletRegenT = (a._bulletRegenT || regenSec) - dt;
          if (a._bulletRegenT <= 0) {
            a.bullet = (a.bullet | 0) + 1;
            a._bulletRegenT = (a.bullet < bMax) ? regenSec : 0;
          }
        }
      } else {
        a._respawnT = (a._respawnT || 0) + dt;
        if (a._respawnT >= respawnSec) {
          const p = spawnRoomPos(ctx, st.arenaRoom);
          a.x = p[0];
          a.y = p[1];
          a._rx = a.x;
          a._ry = a.y;
          a.alive = true;
          a.downed = false;
          a._respawnT = 0;
          a._extHp = a._extHpMax || cfg.crewHp || 4;
          a.bullet = bMax;
          a._extInvulnT = 1.5;
        }
      }
    }

    if (st.timeLeft <= 0 && aliveCrew >= 0) {
      if (ctx.endExt) ctx.endExt('alien', '超时！原型异形仍盘踞在船舱深处。');
      else G.over = { winner: 'alien', reason: '超时失败' };
    }
  }

  function aiTick(ctx, a, dt) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st || !a || !a.alive || G.over) return;
    const B = global.SKBotBase;
    const boss = st.bossIdx >= 0 ? G.agents[st.bossIdx] : null;
    if (!boss) return;

    if (a._aiFireCD > 0) a._aiFireCD = Math.max(0, a._aiFireCD - dt);
    if (a._aiKnifeCD > 0) a._aiKnifeCD = Math.max(0, a._aiKnifeCD - dt);

    if (a._isBoss) {
      const prof = (B && B.profile) ? B.profile('boss', 'boss') : { fireRangeLit: 8.5, fireRangeDark: 6.5, fireCD: 0.9, knifeRange: 2.3 };
      const dark = B && B.inDarkRoom && B.inDarkRoom(ctx, a.x, a.y);
      const maxR = dark ? (prof.fireRangeDark || 6.5) : (prof.fireRangeLit || 8.5);
      const found = (B && B.findNearestEnemy)
        ? B.findNearestEnemy(ctx, a, 16, function (e) { return !e._isBoss && e.alive && !e.downed; })
        : { tgt: null, dist: 1e9 };
      const target = found && found.tgt;
      if (target) {
        const d = found.dist;
        if (B && B.engage) B.engage(ctx, a, target, d, {
          allowKnife: true,
          knifeRange: prof.knifeRange || 2.3,
          fireRange: maxR,
          fireCD: prof.fireCD || 0.9
        });
        if (d > 2.2 && ctx.walkTo) ctx.walkTo(a, target.x, target.y, 3.0 + (st.phase - 1) * 0.25, dt);
      } else if (st.phase === 3 && ctx.walkTo) {
        const c = roomCenter(ctx.M, st.arenaRoom);
        ctx.walkTo(a, c[0], c[1], 2.8, dt);
      }
      return;
    }

    // 合作 AI 队友：保持中距风筝集火头目
    const prof = (B && B.profile) ? B.profile('boss', 'crew') : { fireRangeLit: 8.0, fireRangeDark: 5.5, fireCD: 0.85, aimDelaySec: 0.25 };
    if (boss.alive) {
      const d = Math.hypot(boss.x - a.x, boss.y - a.y);
      const dark = B && B.inDarkRoom && B.inDarkRoom(ctx, a.x, a.y);
      const maxR = dark ? (prof.fireRangeDark || 5.5) : (prof.fireRangeLit || 8.0);
      if (B && B.engage) B.engage(ctx, a, boss, d, {
        allowKnife: false,
        fireRange: maxR,
        fireCD: prof.fireCD || 0.85
      });
      if (d > 6.5 && ctx.walkTo) {
        ctx.walkTo(a, boss.x, boss.y, 3.2, dt);
      } else if (d < 3.6 && ctx.walkTo) {
        const dx = a.x - boss.x, dy = a.y - boss.y, len = Math.max(0.01, Math.hypot(dx, dy));
        ctx.walkTo(a, a.x + dx / len * 3, a.y + dy / len * 3, 2.9, dt);
      }
    }
  }

  function hudMeta(ctx) {
    const G = ctx.G;
    const st = G && G.modeState;
    if (!st) return null;
    const boss = st.bossIdx >= 0 ? G.agents[st.bossIdx] : null;
    const hp = boss ? Math.max(0, boss._extHp | 0) : 0;
    const hpMax = boss ? Math.max(1, boss._extHpMax || 120) : 120;
    return {
      title: '头目围剿（Demo）',
      progLabel: '头目血量',
      hideNight: true,
      hidePersonal: true,
      text: phaseName(st.phase) + ' · 原型异形 ' + hp + '/' + hpMax + ' HP · 终战 ' + roomLabel(ctx, st.arenaRoom)
    };
  }

  function drawOverlay(rc, layer) {
    if (layer !== 'hud') return;
    const G = rc.G;
    const st = G && G.modeState;
    const c = rc.ctx;
    if (!st || !c) return;
    const boss = st.bossIdx >= 0 ? G.agents[st.bossIdx] : null;
    if (!boss || !boss.alive) return;
    const hp = Math.max(0, boss._extHp | 0);
    const hpMax = Math.max(1, boss._extHpMax || 120);
    const ratio = Math.max(0, Math.min(1, hp / hpMax));
    const W = typeof innerWidth === 'number' ? innerWidth : (c.canvas ? c.canvas.width : 1280);
    const bw = Math.min(420, W * 0.46);
    const bh = 12;
    const bx = (W - bw) / 2;
    const by = 48;

    c.save();
    c.fillStyle = 'rgba(10,14,22,.82)';
    c.strokeStyle = 'rgba(224,87,79,.75)';
    c.lineWidth = 1.2;
    c.fillRect(bx - 10, by - 20, bw + 20, 40);
    c.strokeRect(bx - 10, by - 20, bw + 20, 40);

    c.fillStyle = '#F5B5B0';
    c.font = '700 12px system-ui';
    c.textAlign = 'center';
    c.fillText(phaseName(st.phase) + ' · 原型异形  ' + hp + ' / ' + hpMax, W / 2, by - 6);

    c.fillStyle = 'rgba(255,255,255,.12)';
    c.fillRect(bx, by, bw, bh);
    c.fillStyle = st.phase === 3 ? '#FF4D4F' : (st.phase === 2 ? '#FA8C16' : '#E0574F');
    c.fillRect(bx, by, bw * ratio, bh);
    c.restore();
  }

  function roleBadge(ctx, a) {
    if (!a) return '';
    return a._isBoss ? '原型异形（头目）' : '围剿小队';
  }

  if (global.SKModes && typeof global.SKModes.register === 'function') {
    global.SKModes.register('boss', {
      id: 'boss',
      name: '头目围剿',
      noMeeting: true,
      init: init,
      tick: tick,
      aiTick: aiTick,
      hudMeta: hudMeta,
      drawOverlay: drawOverlay,
      roleBadge: roleBadge
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);

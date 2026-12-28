/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 肉鸽探险模式（四合一爬塔：搜打撤 + 黑夜逃生 + 大逃杀缩圈 + 头目围剿）
 * truth     : js/modes/expedition.js#SKModes.expedition
 * verify    : 冒烟 / 实机试玩
 * flag      : F
 * ============================================================== */
/* =============================================================
 * SKModes · 肉鸽探险模式（expedition · 四合一类杀戮尖塔爬塔构筑）
 * -------------------------------------------------------------
 * 职责：把「暗舱搜打撤」「黑夜逃生」「大逃杀缩圈」「头目围剿」融合为单局四幕递进式
 *       Roguelike 探险：
 *       第 1 幕（暗舱搜刮与构筑）→ 第 2 幕（黑夜逃生断电拉闸）→
 *       第 3 幕（毒圈收缩与精英小头目）→ 第 4 幕（虚空议长终战与气闸撤离）
 *       每完成一个舱段节点，触发硬朗工业风「三选一战术遗物」构筑升级。
 * 依赖：js/modes/registry.js（必须在 registry.js 之后、game.js 之前加载）。
 * ============================================================= */
(function (global) {
  'use strict';
  if (!global.SKModes) return;

  /* 战术遗物池（对齐 SKSanity.HP.base = 100 HP 体系，可层层叠加） */
  var HP_BASE = (global.SKSanity && global.SKSanity.HP && global.SKSanity.HP.base) || 100;
  var RELICS = [
    { id: 'ext_mag', name: '扩容弹匣', desc: '子弹上限 +2，立即补满弹药', apply: function (a) { a.bulletMax = (a.bulletMax || 4) + 2; a.bullet = a.bulletMax; } },
    { id: 'nano_armor', name: '纳米防弹衬层', desc: '生命上限 +25 并立刻回复 25 点生命', apply: function (a) {
      var baseMax = a._extHpMax || a.hpMax || HP_BASE;
      a._extHpMax = baseMax + 25;
      a.hpMax = a._extHpMax;
      var cur = (a._extHp != null ? a._extHp : (a.hp != null ? a.hp : baseMax));
      a._extHp = Math.min(a._extHpMax, cur + 25);
      a.hp = a._extHp;
    } },
    { id: 'overclock_boot', name: '过载推进靴', desc: '基础移速永久提升 15%', apply: function (a) { a._expSpeedMul = (a._expSpeedMul || 1) * 1.15; } },
    { id: 'med_injector', name: '战地肾上腺素', desc: '立即获得 2 个医疗包，击杀回复 15 点生命', apply: function (a) { a.med = (a.med || 0) + 2; a.medkit = (a.medkit || 0) + 2; a._expVamp = true; } },
    { id: 'ap_rounds', name: '钨芯穿甲弹', desc: '对精英与头目伤害提升 40%', apply: function (a) { a._expDmgMul = (a._expDmgMul || 1) * 1.4; } },
    { id: 'sonar_chip', name: '全频声纹芯片', desc: '暗舱视野与声纹感知范围扩大 35%', apply: function (a) { a._expVisionMul = (a._expVisionMul || 1) * 1.35; } },
    { id: 'flash_rig', name: '应急强光手电', desc: '黑夜逃生断电幕视野 +50%，应急拉闸速度提升 40%', apply: function (a) { a._expFlashRig = true; a._expBreakerMul = (a._expBreakerMul || 1) * 1.4; } }
  ];

  /* 四幕式爬塔节点路由定义（每幕 2 条可选路线 + 关底头目） */
  var ACTS = [
    {
      act: 1, title: '第一幕 · 暗舱搜刮',
      desc: '在仓库 / 军械库搜刮高价值战利品并击溃巡逻样本，攒齐第一批战术遗物。',
      nodes: [
        { id: 'a1_loot', kind: 'loot', room: 'warehouse', label: '仓库 · 高危物资搜刮', reward: '遗物 3 选 1 + 弹药补给' },
        { id: 'a1_elite', kind: 'elite', room: 'armory', label: '军械库 · 失控炮台遭遇', reward: '高阶遗物 3 选 1 + 满血' }
      ]
    },
    {
      act: 2, title: '第二幕 · 黑夜逃生',
      desc: '全船突发断电警报！躲避暗影猎手追击，在配电室 / 监控室 / 引擎室拉响 2 座应急电闸恢复供电并突围。',
      nodes: [
        { id: 'a2_escape_power', kind: 'escape', room: 'power', label: '配电室 · 断电应急拉闸', reward: '遗物 3 选 1 + 应急强光' },
        { id: 'a2_escape_engine', kind: 'escape', room: 'engine', label: '引擎室 · 备用电源合闸', reward: '遗物 3 选 1 + 移速强化' }
      ]
    },
    {
      act: 3, title: '第三幕 · 缩圈突围',
      desc: '飞船失压毒圈开始收缩！沿生态舱 / 气闸突破封锁线并击败舱段精英。',
      nodes: [
        { id: 'a3_zone', kind: 'br', room: 'ecosys', label: '生态舱 · 毒圈缩围混战', reward: '遗物 3 选 1 + 速度强化' },
        { id: 'a3_airlock', kind: 'elite', room: 'airlock', label: '气闸 · 减压舱精英伏击', reward: '遗物 3 选 1 + 医疗包' }
      ]
    },
    {
      act: 4, title: '第四幕 · 议长终战与撤离',
      desc: '直捣中央会议室清除大头目「虚空议长」，随后携带战利品抵达气闸完成撤离！',
      nodes: [
        { id: 'a4_boss', kind: 'boss', room: 'bridge', label: '中央会议室 · 虚空议长', reward: '开启气闸终极撤离' }
      ]
    }
  ];

  function pickRelics(n) {
    var pool = RELICS.slice();
    var out = [];
    while (out.length < n && pool.length) {
      var idx = Math.floor(Math.random() * pool.length);
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  function showRelicPicker(st, actor, onDone) {
    if (!global.document) { if (onDone) onDone(); return; }
    var old = document.getElementById('exp-relic-modal');
    if (old) old.remove();
    var choices = pickRelics(3);
    var ov = document.createElement('div');
    ov.id = 'exp-relic-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:10015;display:flex;align-items:center;justify-content:center;background:rgba(5,7,10,.88);font-family:system-ui,"Microsoft YaHei",sans-serif;color:#E5E7EB';
    var box = document.createElement('div');
    box.style.cssText = 'width:min(760px,94vw);background:linear-gradient(rgba(14,18,24,.86),rgba(10,13,18,.94)),url(\'assets/ui/panel-steel-bg.webp\') repeat;background-size:auto,256px 256px;border:1px solid #B88B4A;border-top:4px solid #D4A862;padding:24px;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)';
    box.innerHTML = '<div style="font-size:11px;letter-spacing:2.5px;color:#E0B66E;margin-bottom:4px">EXPEDITION · 第 ' + st.act + ' 幕节点奖励</div>' +
      '<div style="font-size:18px;font-weight:600;margin-bottom:16px">选择一件战术遗物（构筑叠加）</div>' +
      '<div id="exp-relic-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px"></div>';
    ov.appendChild(box);
    var grid = box.querySelector('#exp-relic-grid');
    choices.forEach(function (rel) {
      var card = document.createElement('button');
      card.type = 'button';
      card.style.cssText = 'text-align:left;padding:16px;background:#151A22;border:1px solid rgba(184,139,74,.38);color:#E5E7EB;cursor:pointer;display:flex;flex-direction:column;gap:8px';
      card.innerHTML = '<b style="font-size:15px;color:#E0B66E">' + rel.name + '</b><span style="font-size:12px;color:#9CA3AF;line-height:1.55">' + rel.desc + '</span>';
      card.onmouseenter = function () { card.style.borderColor = '#E2AE55'; };
      card.onmouseleave = function () { card.style.borderColor = 'rgba(184,139,74,.38)'; };
      card.onclick = function () {
        if (actor) rel.apply(actor);
        st.relics.push(rel.id);
        ov.remove();
        if (onDone) onDone(rel);
      };
      grid.appendChild(card);
    });
    document.body.appendChild(ov);
  }

  global.SKModes.register('expedition', {
    noMeeting: true,
    acts: ACTS,
    relics: RELICS,
    showRelicPicker: showRelicPicker,

    init: function (ctx, opts) {
      var G = ctx.G;
      /* 底层复用头目围剿的基础对抗状态，随后把 extMode 保持为 expedition */
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.init === 'function') {
        bossImpl.init(ctx, Object.assign({ expedition: true }, opts || {}));
      }
      G.extMode = 'expedition';
      G.expState = {
        act: 1,
        actElapsed: 0,
        nodeIdx: 0,
        relics: [],
        escapeBreakersDone: 0,
        escapeBreakerNeed: 2,
        breakerRoomsDone: {},
        zoneR: 58,
        zoneCenter: [53, 32.8],
        lootValue: 0,
        lastKills: 0,
        bossCleared: false,
        pickingRelic: false
      };
      if (!G.simMode && ctx.banner) {
        ctx.banner('肉鸽探险 · 第一幕：暗舱搜刮（搜刮 → 黑夜逃生拉闸 → 缩圈精英 → 虚空议长终战）', 4.0);
      }
    },

    tick: function (ctx, dt) {
      var G = ctx.G;
      var st = G && G.expState;
      if (!st) return;
      st.actElapsed += dt;

      /* 统计已击败目标数，支持吸血遗物与四幕递进 */
      var mobs = (G.modeState && G.modeState.mobs) || [];
      var deadCount = 0;
      for (var mi = 0; mi < mobs.length; mi++) {
        if (!mobs[mi].alive) deadCount++;
      }
      if (deadCount > st.lastKills) {
        var delta = deadCount - st.lastKills;
        st.lastKills = deadCount;
        st.lootValue += delta * 150;
        if (G.me && G.me._expVamp && G.me.alive) {
          var hpMax = G.me._extHpMax || HP_BASE;
          G.me._extHp = Math.min(hpMax, (G.me._extHp != null ? G.me._extHp : hpMax) + 15 * delta);
          G.me.hp = G.me._extHp;
        }
      }

      /* 推进至下一幕并弹出遗物 3 选 1 */
      function advanceAct(nextAct, bannerMsg) {
        st.act = nextAct;
        st.actElapsed = 0;
        if (!G.simMode && ctx.banner) ctx.banner(bannerMsg, 4.0);
        if (!G.simMode && !G.spectMode && !st.pickingRelic) {
          st.pickingRelic = true;
          showRelicPicker(st, G.me, function () {
            st.pickingRelic = false;
          });
        }
      }

      if (st.act === 1) {
        /* 第 1 幕完成条件：击溃至少 1 名目标 或 搜刮坚持满 28 秒 */
        if (deadCount >= 1 || st.actElapsed >= 28) {
          advanceAct(2, '肉鸽探险 · 第二幕：黑夜逃生！全船断电，前往配电室 / 引擎室完成应急合闸！');
        }
      } else if (st.act === 2) {
        /* 第 2 幕：黑夜逃生触发断电；玩家抵达配电室/引擎室/监控室或时间推进计入合闸 */
        if (st.escapeBreakersDone < st.escapeBreakerNeed) {
          if (!st._escapeBlackoutApplied && typeof ctx.refreshLight === 'function') {
            st._escapeBlackoutApplied = true;
            G.lightState = 2;
            ctx.refreshLight();
          }
          if (G.me && G.me.alive && ctx.roomAt) {
            var rm = ctx.roomAt(G.me.x, G.me.y);
            if (rm && (rm.id === 'power' || rm.id === 'engine' || rm.id === 'cam') && !st.breakerRoomsDone[rm.id]) {
              st.breakerRoomsDone[rm.id] = true;
              st.escapeBreakersDone++;
              if (!G.simMode && ctx.toast) {
                ctx.toast('应急合闸进度：' + st.escapeBreakersDone + '/' + st.escapeBreakerNeed);
              }
            }
          }
          if (st.actElapsed >= 32) {
            st.escapeBreakersDone = st.escapeBreakerNeed;
          }
        }
        if (st.escapeBreakersDone >= st.escapeBreakerNeed) {
          if (st._escapeBlackoutApplied) {
            st._escapeBlackoutApplied = false;
            G.lightState = 0;
            if (typeof ctx.refreshLight === 'function') ctx.refreshLight();
          }
          advanceAct(3, '肉鸽探险 · 第三幕：缩圈突围！失压毒圈开始收缩，向中央集结清剿精英！');
        }
      } else if (st.act === 3) {
        if (st.zoneR > 18) {
          st.zoneR = Math.max(18, st.zoneR - dt * 0.28);
        }
        if (deadCount >= Math.min(3, Math.max(2, Math.floor(mobs.length * 0.6))) || st.actElapsed >= 35) {
          advanceAct(4, '肉鸽探险 · 第四幕：虚空议长终战！彻底清除剩余头目完成撤离！');
        }
      } else if (st.act >= 4) {
        if (st.zoneR > 18) {
          st.zoneR = Math.max(18, st.zoneR - dt * 0.22);
        }
        if (mobs.length > 0 && deadCount >= mobs.length) {
          st.bossCleared = true;
        }
      }

      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.tick === 'function') {
        bossImpl.tick(ctx, dt);
      }
    },

    aiTick: function (ctx, a, dt) {
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.aiTick === 'function') {
        return bossImpl.aiTick(ctx, a, dt);
      }
    },

    onBulletHit: function (ctx, b) {
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.onBulletHit === 'function') {
        return bossImpl.onBulletHit(ctx, b);
      }
      return false;
    },

    extraAimTargets: function (ctx, shooter) {
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.extraAimTargets === 'function') {
        return bossImpl.extraAimTargets(ctx, shooter);
      }
      return [];
    },

    hudMeta: function (ctx) {
      var G = ctx.G;
      var st = G && G.expState;
      var bossImpl = global.SKModes.get('boss');
      var base = (bossImpl && typeof bossImpl.hudMeta === 'function') ? bossImpl.hudMeta(ctx) : {};
      if (st) {
        var actObj = ACTS[Math.max(0, Math.min(ACTS.length - 1, (st.act || 1) - 1))];
        base = Object.assign({}, base, {
          title: '肉鸽探险 · ' + (actObj ? actObj.title : ('第 ' + st.act + ' 幕')),
          sub: (base.sub ? base.sub + ' · ' : '') + '遗物 ' + (st.relics ? st.relics.length : 0)
        });
      }
      return base;
    },

    scoreMeta: function (ctx) {
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.scoreMeta === 'function') {
        return bossImpl.scoreMeta(ctx);
      }
      return null;
    },

    roleBadge: function (ctx, a) {
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.roleBadge === 'function') {
        return bossImpl.roleBadge(ctx, a);
      }
      return '探险小队';
    },

    drawOverlay: function (rc, layer, T) {
      var G = rc && rc.G;
      var st = G && G.expState;
      if (layer === 'world' && st && st.act >= 3 && rc.ctx && rc.VIEW && rc.SX && rc.SY) {
        var c = rc.ctx;
        c.save();
        c.strokeStyle = 'rgba(224, 87, 79, 0.72)';
        c.lineWidth = 2.5;
        c.setLineDash([8, 6]);
        c.beginPath();
        c.arc(rc.SX(st.zoneCenter[0]), rc.SY(st.zoneCenter[1]), st.zoneR * rc.VIEW.s, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
      var bossImpl = global.SKModes.get('boss');
      if (bossImpl && typeof bossImpl.drawOverlay === 'function') {
        bossImpl.drawOverlay(rc, layer, T);
      }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);

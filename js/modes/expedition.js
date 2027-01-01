/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 探险模式（三幕飞船探索、遗物构筑与撤离）
 * truth     : js/modes/expedition.js#SKModes.expedition
 * verify    : 冒烟 / 实机试玩 / 多地图自检
 * flag      : F
 * ============================================================== */
/* =============================================================
 * SKModes · 探险模式（expedition · 三合一三幕封版）
 * -------------------------------------------------------------
 * 职责：将「暗舱搜刮与构筑」「黑夜断电突围」「深空首领终战与气闸撤离」
 *       整合为单局三幕递进式 PvE/PvPvE 探险，全面基于多地图注册表与
 *       P0/P1 引擎底座（SKMaps / SKModeUtils / SKStatus / SKZones /
 *       SKPickups / SKEntities / SKThrowables / SKRespawn / SKBotBase）。
 * 依赖：js/modes/registry.js（及可选 engine/*、ai/bot-base.js）。
 * ============================================================= */
(function (global) {
  'use strict';
  if (!global.SKModes) return;

  var HP_BASE = (global.SKSanity && global.SKSanity.HP && global.SKSanity.HP.base) || 100;

  /* ---------------- 辅助工具（零地图硬编码、无头兼容） ---------------- */
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function shuffleArr(arr) {
    if (global.SKModeUtils && typeof global.SKModeUtils.shuffle === 'function') {
      return global.SKModeUtils.shuffle(arr);
    }
    var out = Array.isArray(arr) ? arr.slice() : [];
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function getActiveMap(ctx) {
    if (ctx && ctx.M && Array.isArray(ctx.M.rooms) && ctx.M.rooms.length) return ctx.M;
    if (global.SKMaps && typeof global.SKMaps.current === 'function') {
      var cur = global.SKMaps.current();
      if (cur && Array.isArray(cur.rooms) && cur.rooms.length) return cur;
    }
    return global.SKMapData || null;
  }

  function roomCenter(rm) {
    if (!rm) return [30, 30];
    if (Array.isArray(rm.rect) && rm.rect.length >= 4) {
      return [rm.rect[0] + rm.rect[2] * 0.5, rm.rect[1] + rm.rect[3] * 0.5];
    }
    if (Array.isArray(rm.label) && rm.label.length >= 2) {
      return [rm.label[0], rm.label[1]];
    }
    if (Array.isArray(rm.poly) && rm.poly.length) {
      var sx = 0, sy = 0;
      for (var i = 0; i < rm.poly.length; i++) {
        sx += rm.poly[i][0];
        sy += rm.poly[i][1];
      }
      return [sx / rm.poly.length, sy / rm.poly.length];
    }
    return [30, 30];
  }

  /* 语义标签动态查舱：优先 SKMaps.roomsByTag / roomByTag（仅当激活地图与 M 一致），否则扫描 M.rooms */
  function findRoomsByTag(M, tag) {
    if (!M || !tag) return [];
    if (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current() === M) {
      if (typeof global.SKMaps.roomsByTag === 'function') {
        var byReg = global.SKMaps.roomsByTag(tag);
        if (Array.isArray(byReg) && byReg.length) return byReg;
      }
      if (typeof global.SKMaps.roomByTag === 'function') {
        var one = global.SKMaps.roomByTag(tag);
        if (one) return [one];
      }
    }
    var rooms = Array.isArray(M.rooms) ? M.rooms : [];
    var out = [];
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (!r) continue;
      if (r.id === tag || r.tag === tag ||
          (Array.isArray(r.tags) && r.tags.indexOf(tag) >= 0)) {
        out.push(r);
      }
    }
    return out;
  }

  function resolveRoomByTags(M, tagList, usedIds, fallbackIdx) {
    var rooms = (M && Array.isArray(M.rooms)) ? M.rooms : [];
    if (!rooms.length) return null;
    var tags = Array.isArray(tagList) ? tagList : (tagList ? [tagList] : []);
    var avoid = usedIds || Object.create(null);

    /* 第一轮：优先挑未被占用的语义命中舱室 */
    for (var i = 0; i < tags.length; i++) {
      var list = findRoomsByTag(M, tags[i]);
      for (var j = 0; j < list.length; j++) {
        if (list[j] && !avoid[list[j].id]) return list[j];
      }
    }
    /* 第二轮：允许复用语义命中舱室 */
    for (var k = 0; k < tags.length; k++) {
      var list2 = findRoomsByTag(M, tags[k]);
      if (list2.length) return list2[0];
    }
    /* 第三轮：按未占用舱室或索引兜底，保证任意自定义地图不崩 */
    for (var r = 0; r < rooms.length; r++) {
      if (rooms[r] && !avoid[rooms[r].id]) return rooms[r];
    }
    var idx = Math.abs(fallbackIdx | 0) % rooms.length;
    return rooms[idx];
  }

  function pickSpotInRoom(ctx, M, room, opts) {
    var o = opts || {};
    if (room && global.SKModeUtils && typeof global.SKModeUtils.pickRoomSpot === 'function') {
      var sp = global.SKModeUtils.pickRoomSpot(M, room.id, o);
      if (sp && Number.isFinite(sp.x) && Number.isFinite(sp.y)) {
        return { x: sp.x, y: sp.y, room: room };
      }
    }
    if (room && ctx && typeof ctx.randIn === 'function') {
      var rp = ctx.randIn(room);
      if (rp && Number.isFinite(rp[0]) && Number.isFinite(rp[1])) {
        return { x: rp[0], y: rp[1], room: room };
      }
    }
    var c = roomCenter(room);
    if (global.SKGeo && typeof global.SKGeo.nearestFree === 'function') {
      var nf = global.SKGeo.nearestFree(c[0], c[1]);
      if (nf && Number.isFinite(nf[0]) && Number.isFinite(nf[1])) {
        return { x: nf[0], y: nf[1], room: room };
      }
    }
    return { x: c[0], y: c[1], room: room };
  }

  function roomDisplayName(ctx, M, room) {
    if (!room) return '未知舱室';
    if (ctx && typeof ctx.roomNameById === 'function') {
      var n = ctx.roomNameById(room.id);
      if (n) return n;
    }
    return room.name || room.id || '未知舱室';
  }

  function getAgentHp(a) {
    if (!a) return 0;
    if (typeof a._extHp === 'number') return a._extHp;
    if (typeof a.hp === 'number') return a.hp;
    return HP_BASE;
  }

  function getAgentMaxHp(a) {
    if (!a) return HP_BASE;
    return Math.max(1, Number(a._extHpMax || a.hpMax || HP_BASE));
  }

  function setAgentHp(a, hpVal, maxHpVal) {
    if (!a) return;
    var mx = Math.max(1, Math.round(maxHpVal != null ? maxHpVal : getAgentMaxHp(a)));
    var clamped = (global.SKSanity && typeof global.SKSanity.hpClamp === 'function')
      ? global.SKSanity.hpClamp(hpVal, mx)
      : Math.max(0, Math.min(mx, Math.round(hpVal)));
    a._extHpMax = mx;
    a._extHp = clamped;
    a.hpMax = mx;
    a.hp = clamped;
  }

  function applyStatusSafe(agent, spec) {
    if (!agent || !spec) return null;
    if (global.SKStatus && typeof global.SKStatus.apply === 'function') {
      return global.SKStatus.apply(agent, spec);
    }
    return null;
  }

  /* ---------------- 战术遗物体系（100 HP + SKStatus 驱动） ---------------- */
  var RELICS = [
    {
      id: 'nano_plate',
      name: '纳米护盾核心',
      desc: '获得 40 点可吸收护盾（可叠加 3 层），生命上限 +20 并恢复 20 点生命',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_nano_shield', shield: 40, stack: 'add', maxStacks: 3 });
        var mx = getAgentMaxHp(a) + 20;
        setAgentHp(a, getAgentHp(a) + 20, mx);
      }
    },
    {
      id: 'overclock_servo',
      name: '过载伺服推进靴',
      desc: '永久提升 12% 移动速度（可叠加 3 层，经 SKStatus 统一倍率生效）',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_overclock_spd', speedMul: 1.12, stack: 'add', maxStacks: 3 });
      }
    },
    {
      id: 'ap_tungsten',
      name: '钨芯穿甲弹头',
      desc: '武器对护卫、猎手与首领伤害提升 25%（可叠加 3 层）',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_ap_rounds', dmgMul: 1.25, stack: 'add', maxStacks: 3 });
      }
    },
    {
      id: 'bio_regen',
      name: '战场纳米再生仪',
      desc: '每秒持续恢复 4 点生命（可叠加 3 层），并立即获得 1 个医疗包',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_bio_regen', regen: 4, stack: 'add', maxStacks: 3 });
        a.med = (a.med || 0) + 1;
        a.medkit = (a.medkit || 0) + 1;
      }
    },
    {
      id: 'juggernaut_brace',
      name: '重型防爆稳定架',
      desc: '免疫僵直控制、击退受击缩减 60%，并附加 20 点护盾',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_cc_brace', knockbackMult: 0.4, ccImmune: true, shield: 20, stack: 'add', maxStacks: 2 });
      }
    },
    {
      id: 'ext_mag_module',
      name: '战术扩容弹鼓',
      desc: '主武器弹匣 +10、备弹 +30（上限 80），手枪弹匣上限 +2 并补满，伤害 +8%',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_ext_mag', dmgMul: 1.08, stack: 'add', maxStacks: 3 });
        a._rifleMag = (a._rifleMag || 0) + 10;
        a._rifleReserve = Math.min(80, (a._rifleReserve || 0) + 30);
        a.bulletMax = (a.bulletMax || 4) + 2;
        a.bullet = Math.max(a.bullet || 0, a.bulletMax);
      }
    },
    {
      id: 'tactical_beacon_rig',
      name: '强光声纹模组',
      desc: '应急拉闸与解码速度提升 35%，移速额外 +6%',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_vision_rig', speedMul: 1.06, stack: 'add', maxStacks: 2 });
        a._expChannelMul = (a._expChannelMul || 1) * 1.35;
        a._expFlashRig = true;
      }
    },
    {
      id: 'cryo_grenade_belt',
      name: '战术投掷腰带',
      desc: '手雷/燃烧瓶/烟雾弹各 +1 枚，获得 15 点护盾与 10% 伤害增幅',
      apply: function (a) {
        if (!a) return;
        applyStatusSafe(a, { id: 'relic_throw_belt', shield: 15, dmgMul: 1.10, stack: 'add', maxStacks: 3 });
        a._throwBag = a._throwBag || { grenade: 0, molotov: 0, smoke: 0 };
        a._throwBag.grenade = (a._throwBag.grenade | 0) + 1;
        a._throwBag.molotov = (a._throwBag.molotov | 0) + 1;
        a._throwBag.smoke = (a._throwBag.smoke | 0) + 1;
      }
    }
  ];

  /* ---------------- 三幕语义模板（零 Map 1 房间名、无 br 残留） ---------------- */
  var ACTS_META = [
    {
      act: 1,
      id: 'act1_loot',
      title: '第一幕 · 暗舱搜刮与构筑',
      desc: '前往高价值舱段搜刮物资箱、击溃巡逻守卫并完成解码区校准，获取第一件战术遗物。',
      nodes: [
        { id: 'a1_loot', kind: 'loot', tagFallbacks: ['loot', 'cargo', 'storage', 'supply', 'outer'], label: '物资舱 · 搜刮与解码', reward: '遗物 3 选 1 + 弹药补给' },
        { id: 'a1_elite', kind: 'elite', tagFallbacks: ['arsenal', 'tactical', 'security', 'lab'], label: '军备舱 · 精英守卫遭遇', reward: '高阶遗物 3 选 1' }
      ]
    },
    {
      act: 2,
      id: 'act2_escape',
      title: '第二幕 · 黑夜断电突围',
      desc: '全船突发断电！躲避或击溃暗影猎手，在供能舱室合上 2 座应急电闸恢复照明。',
      nodes: [
        { id: 'a2_breaker_1', kind: 'escape', tagFallbacks: ['reactor', 'grid', 'breaker', 'generator'], label: '供能舱 I · 应急合闸', reward: '主电网恢复' },
        { id: 'a2_breaker_2', kind: 'escape', tagFallbacks: ['comms', 'control', 'monitor', 'propulsion', 'mid'], label: '供能舱 II · 备用合闸', reward: '遗物 3 选 1 + 照明恢复' }
      ]
    },
    {
      act: 3,
      id: 'act3_boss_extract',
      title: '第三幕 · 深空首领终战与气闸撤离',
      desc: '直捣核心枢纽击溃首领「虚空议长」，随后前往撤离气闸完成读条撤离！',
      nodes: [
        { id: 'a3_boss', kind: 'boss', tagFallbacks: ['hub', 'core', 'command', 'center'], label: '核心枢纽 · 虚空议长', reward: '开启撤离信标' },
        { id: 'a3_extract', kind: 'extract', tagFallbacks: ['dock', 'hangar', 'exit', 'extract', 'port'], label: '撤离气闸 · 坚守撤离', reward: '探险通关胜利' }
      ]
    }
  ];

  /* 动态构建当前地图的三幕节点与安全坐标 */
  function buildActsForMap(ctx, M) {
    var anchor = (M && M.modeAnchors && M.modeAnchors.expedition) ? M.modeAnchors.expedition : null;
    var anchorActs = (anchor && Array.isArray(anchor.acts)) ? anchor.acts : [];
    var used = Object.create(null);

    /* 解析来自 modeAnchors.expedition 的动态标签（兼容 3 幕或 4 幕锚点结构） */
    var a1Anchor = anchorActs[0] || {};
    var a2Anchor = anchorActs[1] || {};
    var aLastAnchor = anchorActs.length ? anchorActs[anchorActs.length - 1] : {};

    var a1LootTags = (Array.isArray(a1Anchor.nodeTags) && a1Anchor.nodeTags.length ? [a1Anchor.nodeTags[0]] : [])
      .concat(ACTS_META[0].nodes[0].tagFallbacks);
    var a1EliteTags = (Array.isArray(a1Anchor.nodeTags) && a1Anchor.nodeTags.length > 1 ? [a1Anchor.nodeTags[1]] : [])
      .concat(ACTS_META[0].nodes[1].tagFallbacks);

    var a2Tags = [];
    if (Array.isArray(a2Anchor.breakerTags)) a2Tags = a2Tags.concat(a2Anchor.breakerTags);
    if (Array.isArray(a2Anchor.nodeTags)) a2Tags = a2Tags.concat(a2Anchor.nodeTags);
    var a2Tags1 = a2Tags.concat(ACTS_META[1].nodes[0].tagFallbacks);
    var a2Tags2 = a2Tags.slice(1).concat(a2Tags, ACTS_META[1].nodes[1].tagFallbacks);

    var bossTags = [];
    if (aLastAnchor.bossTag) bossTags.push(aLastAnchor.bossTag);
    if (Array.isArray(aLastAnchor.nodeTags)) bossTags = bossTags.concat(aLastAnchor.nodeTags);
    bossTags = bossTags.concat(ACTS_META[2].nodes[0].tagFallbacks);

    var extractTags = [];
    if (anchor && anchor.extractTag) extractTags.push(anchor.extractTag);
    if (aLastAnchor.extractTag) extractTags.push(aLastAnchor.extractTag);
    extractTags = extractTags.concat(ACTS_META[2].nodes[1].tagFallbacks);

    var rmLoot = resolveRoomByTags(M, a1LootTags, used, 1);
    if (rmLoot) used[rmLoot.id] = true;
    var rmElite = resolveRoomByTags(M, a1EliteTags, used, 2);
    if (rmElite) used[rmElite.id] = true;
    var rmBrk1 = resolveRoomByTags(M, a2Tags1, used, 3);
    if (rmBrk1) used[rmBrk1.id] = true;
    var rmBrk2 = resolveRoomByTags(M, a2Tags2, used, 4);
    if (rmBrk2) used[rmBrk2.id] = true;
    var rmBoss = resolveRoomByTags(M, bossTags, used, 0);
    if (rmBoss) used[rmBoss.id] = true;
    var rmExtract = resolveRoomByTags(M, extractTags, used, 5);
    if (rmExtract) used[rmExtract.id] = true;

    function buildNode(metaNode, rm, preferCenter) {
      var spot = pickSpotInRoom(ctx, M, rm, { preferCenter: !!preferCenter });
      return {
        id: metaNode.id,
        kind: metaNode.kind,
        roomId: rm ? rm.id : '',
        roomName: roomDisplayName(ctx, M, rm),
        x: spot.x,
        y: spot.y,
        label: roomDisplayName(ctx, M, rm) + ' · ' + metaNode.label.split('·').pop().trim(),
        reward: metaNode.reward
      };
    }

    var zoneCenter = (anchor && Array.isArray(anchor.zoneCenter) && anchor.zoneCenter.length >= 2)
      ? [Number(anchor.zoneCenter[0]) || 30, Number(anchor.zoneCenter[1]) || 30]
      : roomCenter(rmBoss || (M && M.rooms && M.rooms[0]));

    return {
      zoneCenter: zoneCenter,
      hubRoom: rmBoss,
      extractRoom: rmExtract,
      acts: [
        {
          act: 1,
          id: ACTS_META[0].id,
          title: ACTS_META[0].title,
          desc: ACTS_META[0].desc,
          nodes: [buildNode(ACTS_META[0].nodes[0], rmLoot, false), buildNode(ACTS_META[0].nodes[1], rmElite, false)]
        },
        {
          act: 2,
          id: ACTS_META[1].id,
          title: ACTS_META[1].title,
          desc: ACTS_META[1].desc,
          nodes: [buildNode(ACTS_META[1].nodes[0], rmBrk1, false), buildNode(ACTS_META[1].nodes[1], rmBrk2, false)]
        },
        {
          act: 3,
          id: ACTS_META[2].id,
          title: ACTS_META[2].title,
          desc: ACTS_META[2].desc,
          nodes: [buildNode(ACTS_META[2].nodes[0], rmBoss, true), buildNode(ACTS_META[2].nodes[1], rmExtract, true)]
        }
      ]
    };
  }

  /* ---------------- 遗物三选一弹窗（无头自动选第一项推进） ---------------- */
  function pickRelics(n) {
    var pool = shuffleArr(RELICS);
    return pool.slice(0, Math.min(n, pool.length));
  }

  function applyRelicChoice(st, actor, rel) {
    if (!rel) return null;
    if (actor && typeof rel.apply === 'function') {
      rel.apply(actor);
      actor._expRelicCount = (actor._expRelicCount || 0) + 1;
    }
    if (st && Array.isArray(st.relics)) st.relics.push(rel.id);
    return rel;
  }

  function showRelicPicker(st, actor, onDone) {
    var choices = pickRelics(3);
    var autoOnly = !global.document || !global.document.body || (st && st.headless);
    if (autoOnly) {
      var autoPick = choices[0] || null;
      applyRelicChoice(st, actor, autoPick);
      if (typeof onDone === 'function') onDone(autoPick);
      return autoPick;
    }

    var old = global.document.getElementById('exp-relic-modal');
    if (old) old.remove();

    var ov = global.document.createElement('div');
    ov.id = 'exp-relic-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:10015;display:flex;align-items:center;justify-content:center;background:rgba(8,11,16,0.88);font-family:system-ui,"Microsoft YaHei",sans-serif;color:#E5E7EB';

    var box = global.document.createElement('div');
    box.style.cssText = 'width:min(760px,94vw);background:#121822;border:1px solid #B89B6E;border-top:3px solid #6FE3F2;padding:24px;clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)';
    box.innerHTML = '<div style="font-size:11px;letter-spacing:2.4px;color:#6FE3F2;margin-bottom:4px">EXPEDITION · 第 ' + (st ? st.act : 1) + ' 幕节点构筑</div>' +
      '<div style="font-size:18px;font-weight:700;color:#F0C674;margin-bottom:16px">选择一件战术遗物（经 SKStatus 实时生效）</div>' +
      '<div id="exp-relic-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px"></div>';
    ov.appendChild(box);

    var grid = box.querySelector('#exp-relic-grid');
    choices.forEach(function (rel) {
      var card = global.document.createElement('button');
      card.type = 'button';
      card.style.cssText = 'text-align:left;padding:16px;background:#1A222E;border:1px solid rgba(184,155,110,0.45);color:#E5E7EB;cursor:pointer;display:flex;flex-direction:column;gap:8px';
      card.innerHTML = '<b style="font-size:15px;color:#F0C674">' + rel.name + '</b><span style="font-size:12px;color:#9AA6B4;line-height:1.55">' + rel.desc + '</span>';
      card.onmouseenter = function () { card.style.borderColor = '#6FE3F2'; };
      card.onmouseleave = function () { card.style.borderColor = 'rgba(184,155,110,0.45)'; };
      card.onclick = function () {
        applyRelicChoice(st, actor, rel);
        ov.remove();
        if (typeof onDone === 'function') onDone(rel);
      };
      grid.appendChild(card);
    });
    global.document.body.appendChild(ov);
    return null;
  }

  /* ---------------- 投掷物与伤害辅助 ---------------- */
  function buildThrowCtx(ctx, st) {
    var M = getActiveMap(ctx);
    return {
      G: ctx ? ctx.G : null,
      M: M,
      _throwState: st.throwState,
      free: ctx && ctx.free,
      doorBlockedSegment: ctx && ctx.doorBlockedSegment,
      coverBlocksRay: ctx && ctx.coverBlocksRay
    };
  }

  function applyDamageToAgent(ctx, tg, rawDmg, srcName, ang) {
    if (!tg || !tg.alive || tg.downed) return 0;
    var G = ctx && ctx.G;
    if (G && !G.spectMode && tg === G.me && G.dev) return 0;
    if ((tg._extInvulnT || 0) > 0) return 0;

    var remain = Math.max(0, Number(rawDmg) || 0);
    if (global.SKStatus && typeof global.SKStatus.absorbDamage === 'function') {
      remain = global.SKStatus.absorbDamage(tg, remain);
    }
    var absorbed = Math.max(0, rawDmg - remain);
    if (absorbed > 0 && G && G.fx) {
      G.fx.push({ type: 'shield', x: tg.x, y: tg.y, t: 0.45, dur: 0.45 });
    }
    if (remain <= 0) return 0;

    var hpMax = getAgentMaxHp(tg);
    var curHp = getAgentHp(tg);
    var res = (global.SKSanity && typeof global.SKSanity.hpDamage === 'function')
      ? global.SKSanity.hpDamage(curHp, remain, hpMax)
      : { hp: Math.max(0, curHp - Math.round(remain)), dealt: Math.round(remain), dead: curHp - remain <= 0 };
    setAgentHp(tg, res.hp, hpMax);

    if (G && G.fx) G.fx.push({ type: 'blood', x: tg.x, y: tg.y, t: 0.5, dur: 0.5, ang: ang || 0 });
    if (res.dead) {
      tg.downed = true;
      tg.downAt = G ? G.t : 0;
      tg.path = null;
      tg.doing = 0;
      tg._respawnT = 0;
      if (ctx && typeof ctx.addStat === 'function') ctx.addStat(tg, 0, 'd', 1);
      if (ctx && typeof ctx.triggerHitFeedback === 'function') ctx.triggerHitFeedback(tg, ang || 0, { lethal: true, dmg: res.dealt });
      if (G && !G.simMode && !G.spectMode && tg === G.me && ctx && ctx.toast) {
        ctx.toast('你被「' + (srcName || '敌方') + '」击倒，等待复活…');
      }
    } else if (ctx && typeof ctx.triggerHitFeedback === 'function') {
      ctx.triggerHitFeedback(tg, ang || 0, { dmg: res.dealt, knockDist: 0.22, knockDur: 0.12 });
    }
    return res.dealt;
  }

  function spawnEntityBullet(ctx, ent, ang, spd, dmg, color) {
    var G = ctx && ctx.G;
    if (!G) return;
    G.bullets = G.bullets || [];
    G.bullets.push({
      owner: -1,
      mobOwner: ent.id,
      mobDmg: dmg || ent.dmg || 16,
      mobColor: color || (ent.meta && ent.meta.color) || '#E0574F',
      x: ent.x + Math.cos(ang) * ((ent.r || 0.5) * 0.7),
      y: ent.y + Math.sin(ang) * ((ent.r || 0.5) * 0.7),
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      ang: ang,
      t: 0.65,
      isBurst: true
    });
    if (G.fx) {
      G.fx.push({ type: 'muzzle', x: ent.x + Math.cos(ang) * 0.6, y: ent.y + Math.sin(ang) * 0.6, t: 0.14, dur: 0.14, ang: ang });
    }
  }

  /* ---------------- 各幕实体与区域生成 ---------------- */
  function spawnEntitySafe(ctx, M, room, cfg, avoid) {
    var sp = pickSpotInRoom(ctx, M, room, { avoid: avoid || [] });
    if (global.SKEntities && typeof global.SKEntities.spawn === 'function') {
      var ent = global.SKEntities.spawn(Object.assign({}, cfg, { x: sp.x, y: sp.y, homeX: sp.x, homeY: sp.y }));
      ent.alien = true;
      return ent;
    }
    return Object.assign({
      id: 'ent_fb_' + Math.random().toString(36).slice(2, 7),
      kind: cfg.kind || 'guard',
      name: cfg.name || '守卫',
      x: sp.x,
      y: sp.y,
      r: cfg.r || 0.48,
      hp: cfg.maxHp || 120,
      maxHp: cfg.maxHp || 120,
      speed: cfg.speed || 2.2,
      dmg: cfg.dmg || 15,
      alive: true,
      team: 'pve',
      alien: true,
      ang: 0,
      meta: cfg.meta || {},
      _skEntity: true
    }, cfg);
  }

  function spawnPickupSafe(ctx, M, room, cfg, avoid) {
    var sp = pickSpotInRoom(ctx, M, room, { avoid: avoid || [] });
    if (global.SKPickups && typeof global.SKPickups.spawn === 'function') {
      return global.SKPickups.spawn(Object.assign({}, cfg, { x: sp.x, y: sp.y }));
    }
    return Object.assign({ id: 'pk_fb', kind: cfg.kind || 'supply', x: sp.x, y: sp.y, r: 1.1, active: true }, cfg);
  }

  function createZoneSafe(cfg) {
    if (global.SKZones && typeof global.SKZones.create === 'function') {
      return global.SKZones.create(cfg);
    }
    return Object.assign({ progress: 0, active: true, completed: false, contested: false, occupants: [] }, cfg);
  }

  function setupAct1(ctx, st) {
    var M = getActiveMap(ctx);
    var act1 = st.acts[0];
    var lootNode = act1.nodes[0];
    var eliteNode = act1.nodes[1] || lootNode;
    var rmLoot = ctx && ctx.roomById ? ctx.roomById(lootNode.roomId) : findRoomsByTag(M, lootNode.roomId)[0];
    var rmElite = ctx && ctx.roomById ? ctx.roomById(eliteNode.roomId) : findRoomsByTag(M, eliteNode.roomId)[0];

    st.zones = [
      createZoneSafe({
        id: 'exp_act1_hack',
        x: lootNode.x,
        y: lootNode.y,
        r: 2.5,
        dur: 6.0,
        decayRate: 0.05,
        teamFilter: 'human',
        mode: 'channel',
        contestByEnemy: true,
        color: '#6FE3F2',
        label: '暗舱解码区'
      })
    ];

    st.pickups = [
      spawnPickupSafe(ctx, M, rmLoot, { kind: 'relic', label: '战术遗物箱', payload: { act: 1, grantRelic: true } }),
      spawnPickupSafe(ctx, M, rmLoot, { kind: 'ammo', label: '步枪弹药箱', payload: { ammo: 20 } }),
      spawnPickupSafe(ctx, M, rmLoot, { kind: 'med', label: '战地医疗箱', payload: { heal: 35 } }),
      spawnPickupSafe(ctx, M, rmElite, { kind: 'supply', label: '军备补给箱', payload: { ammo: 15, heal: 25 } })
    ];

    st.entities = [
      spawnEntitySafe(ctx, M, rmLoot, {
        kind: 'guard', name: '舱段巡逻守卫', r: 0.48, maxHp: 140, speed: 2.2, dmg: 14,
        attackRange: 6.5, attackCd: 1.25, aggroRange: 10.5, team: 'pve',
        meta: { act: 1, color: '#D4A862', rim: '#F0C674', returnHome: true }
      }),
      spawnEntitySafe(ctx, M, rmElite, {
        kind: 'guard', name: '失控重装炮台', r: 0.58, maxHp: 240, speed: 1.7, dmg: 18,
        attackRange: 8.2, attackCd: 1.05, aggroRange: 12.0, team: 'pve',
        meta: { act: 1, elite: true, color: '#E0574F', rim: '#F0C674', returnHome: true }
      }),
      spawnEntitySafe(ctx, M, rmElite, {
        kind: 'drone', name: '侦察防卫机', r: 0.40, maxHp: 95, speed: 2.9, dmg: 11,
        attackRange: 6.8, attackCd: 1.15, aggroRange: 11.0, team: 'pve',
        meta: { act: 1, color: '#6FE3F2', rim: '#9AA6B4', returnHome: true }
      })
    ];
    st.act1ZoneDone = false;
    st.act1Kills = 0;
  }

  function setupAct2(ctx, st) {
    var G = ctx && ctx.G;
    var M = getActiveMap(ctx);
    var act2 = st.acts[1];
    var b1 = act2.nodes[0];
    var b2 = act2.nodes[1] || b1;
    var rm1 = ctx && ctx.roomById ? ctx.roomById(b1.roomId) : findRoomsByTag(M, b1.roomId)[0];
    var rm2 = ctx && ctx.roomById ? ctx.roomById(b2.roomId) : findRoomsByTag(M, b2.roomId)[0];

    /* 触发黑夜断电 */
    if (G) {
      G.lightState = 2;
      st._blackoutOn = true;
      if (ctx && typeof ctx.refreshLight === 'function') ctx.refreshLight();
    }

    st.breakersDone = 0;
    st.breakerNeed = 2;
    st.zones = [
      createZoneSafe({
        id: 'exp_act2_brk1', x: b1.x, y: b1.y, r: 2.4, dur: 5.0, decayRate: 0.04,
        teamFilter: 'human', mode: 'hold', contestByEnemy: true, color: '#F0C674',
        label: b1.roomName + ' · 应急合闸'
      }),
      createZoneSafe({
        id: 'exp_act2_brk2', x: b2.x, y: b2.y, r: 2.4, dur: 5.0, decayRate: 0.04,
        teamFilter: 'human', mode: 'hold', contestByEnemy: true, color: '#F0C674',
        label: b2.roomName + ' · 应急合闸'
      })
    ];

    st.pickups.push(
      spawnPickupSafe(ctx, M, rm1, { kind: 'battery', label: '应急电容', payload: { channelBoost: 1 } }),
      spawnPickupSafe(ctx, M, rm2, { kind: 'ammo', label: '穿甲弹匣', payload: { ammo: 20 } }),
      spawnPickupSafe(ctx, M, rm2, { kind: 'med', label: '急救包', payload: { heal: 40 } })
    );

    /* 清理第 1 幕残留实体，刷新第 2 幕暗影猎手 */
    st.entities = [
      spawnEntitySafe(ctx, M, rm1, {
        kind: 'guard', name: '暗影猎手·甲', r: 0.50, maxHp: 175, speed: 2.85, dmg: 19,
        attackRange: 5.8, attackCd: 1.0, aggroRange: 12.5, team: 'pve',
        meta: { act: 2, hunter: true, color: '#A896FF', rim: '#F0C674' }
      }),
      spawnEntitySafe(ctx, M, rm2, {
        kind: 'guard', name: '暗影猎手·乙', r: 0.50, maxHp: 175, speed: 2.85, dmg: 19,
        attackRange: 5.8, attackCd: 1.0, aggroRange: 12.5, team: 'pve',
        meta: { act: 2, hunter: true, color: '#A896FF', rim: '#F0C674' }
      })
    ];
  }

  function setupAct3(ctx, st) {
    var G = ctx && ctx.G;
    var M = getActiveMap(ctx);
    if (G && st._blackoutOn) {
      st._blackoutOn = false;
      G.lightState = 0;
      if (ctx && typeof ctx.refreshLight === 'function') ctx.refreshLight();
    }

    var act3 = st.acts[2];
    var bossNode = act3.nodes[0];
    var rmBoss = ctx && ctx.roomById ? ctx.roomById(bossNode.roomId) : findRoomsByTag(M, bossNode.roomId)[0];

    st.zones = [];
    st.bossCleared = false;
    st.phase = 'boss';

    var bossEnt = spawnEntitySafe(ctx, M, rmBoss, {
      kind: 'boss', name: '虚空议长', r: 0.85, maxHp: 1100, speed: 2.25, dmg: 24,
      attackRange: 9.2, attackCd: 1.2, aggroRange: 15.0, team: 'pve',
      meta: { act: 3, isOverlord: true, phase: 1, color: '#E0574F', rim: '#F0C674', burstT: 4.0, returnHome: true }
    });
    st.bossId = bossEnt.id;

    st.entities = [
      bossEnt,
      spawnEntitySafe(ctx, M, rmBoss, {
        kind: 'drone', name: '议长护卫机', r: 0.40, maxHp: 120, speed: 2.9, dmg: 12,
        attackRange: 7.2, attackCd: 1.15, aggroRange: 13.0, team: 'pve',
        meta: { act: 3, color: '#6FE3F2', rim: '#B89B6E' }
      })
    ];

    st.pickups.push(
      spawnPickupSafe(ctx, M, rmBoss, { kind: 'ammo', label: '决战弹药箱', payload: { ammo: 30 } }),
      spawnPickupSafe(ctx, M, rmBoss, { kind: 'med', label: '决战医疗包', payload: { heal: 50 } })
    );
  }

  function openExtractZone(ctx, st) {
    if (st.extractOpen) return;
    st.extractOpen = true;
    st.phase = 'extract';
    var act3 = st.acts[2];
    var extNode = act3.nodes[1] || act3.nodes[0];
    st.zones = [
      createZoneSafe({
        id: 'exp_act3_extract',
        x: extNode.x,
        y: extNode.y,
        r: 2.8,
        dur: 6.0,
        decayRate: 0.06,
        teamFilter: 'human',
        mode: 'extract',
        contestByEnemy: true,
        color: '#6FE3F2',
        label: extNode.roomName + ' · 气闸撤离点'
      })
    ];
    var G = ctx && ctx.G;
    if (G && !G.simMode && ctx && ctx.banner) {
      ctx.banner('首领「虚空议长」已被击溃！全员前往「' + extNode.roomName + '」气闸完成撤离读条！', 4.5);
    }
  }

  /* ---------------- 当前主目标解析（供 AI / 信标 / 小地图共享） ---------------- */
  function getPrimaryObjective(st) {
    if (!st) return null;
    if (st.zones && st.zones.length) {
      for (var i = 0; i < st.zones.length; i++) {
        var z = st.zones[i];
        if (z && z.active && !z.completed) {
          return { x: z.x, y: z.y, label: z.label || '目标区域', kind: z.mode || 'zone' };
        }
      }
    }
    if (st.entities && st.entities.length) {
      for (var j = 0; j < st.entities.length; j++) {
        var e = st.entities[j];
        if (e && e.alive) {
          return { x: e.x, y: e.y, label: e.name || '敌方目标', kind: e.kind || 'entity' };
        }
      }
    }
    var curAct = st.acts && st.acts[clamp((st.act || 1) - 1, 0, st.acts.length - 1)];
    if (curAct && curAct.nodes && curAct.nodes.length) {
      var nd = curAct.nodes[0];
      return { x: nd.x, y: nd.y, label: nd.label, kind: nd.kind };
    }
    return null;
  }

  /* ---------------- SKBotBase 统一管线适配器与安全回退 ---------------- */
  function findHostileForAgent(ctx, a, maxRange) {
    var G = ctx && ctx.G;
    var st = G && G.expState;
    var best = null;
    var bestD = maxRange != null ? maxRange : 14.0;
    var bestLos = false;

    function consider(tg) {
      if (!tg || tg === a || tg.alive === false || tg.downed || tg._expBench) return;
      if (!!tg.alien === !!a.alien) return;
      var d = Math.hypot(tg.x - a.x, tg.y - a.y);
      if (d > bestD) return;
      var hasLos = !ctx || !ctx.losNow || ctx.losNow(a.x, a.y, tg.x, tg.y);
      if (hasLos && st && st.throwState && global.SKThrowables && typeof global.SKThrowables.blocksSight === 'function') {
        if (global.SKThrowables.blocksSight({ G: G, M: getActiveMap(ctx), _throwState: st.throwState }, a.x, a.y, tg.x, tg.y)) {
          hasLos = false;
        }
      }
      if (!hasLos) return;
      bestD = d;
      best = tg;
      bestLos = true;
    }

    if (G && Array.isArray(G.agents)) {
      for (var i = 0; i < G.agents.length; i++) consider(G.agents[i]);
    }
    if (!a.alien && st && Array.isArray(st.entities)) {
      for (var j = 0; j < st.entities.length; j++) consider(st.entities[j]);
    }
    return best ? { target: best, dist: bestD, los: bestLos } : null;
  }

  var EXPEDITION_ADAPTER = {
    econEnabled: function (ctx) {
      return !!(global.SKWeaponEcon && typeof global.SKWeaponEcon.isShopEnabled === 'function' && global.SKWeaponEcon.isShopEnabled(ctx && ctx.G));
    },
    econPolicy: function () {
      return { lowAmmoThreshold: 25, reserveTarget: 40, bagTarget: 2 };
    },
    preTick: function (ctx, a) {
      var G = ctx && ctx.G;
      if (!a || !a.alive || a.downed || a.detained || a._expBench || (G && G.over)) return true;
      return false;
    },
    targetPolicy: function (ctx, a) {
      var G = ctx && ctx.G;
      var range = (G && G.lightState === 2 && !a._expFlashRig) ? 8.5 : 14.0;
      return findHostileForAgent(ctx, a, range);
    },
    objectivePolicy: function (ctx, a) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st) return null;

      /* 残血且附近有医疗箱时优先拾取 */
      if (!a.alien && getAgentHp(a) <= getAgentMaxHp(a) * 0.55 && Array.isArray(st.pickups)) {
        for (var pi = 0; pi < st.pickups.length; pi++) {
          var pk = st.pickups[pi];
          if (pk && pk.active && pk.kind === 'med' && Math.hypot(pk.x - a.x, pk.y - a.y) <= 14) {
            return { x: pk.x, y: pk.y, urgency: 0.92, hold: false };
          }
        }
      }

      if (a.alien) {
        /* 敌对掠夺者：压迫当前目标区或最近人类 */
        var objE = getPrimaryObjective(st);
        if (objE) return { x: objE.x, y: objE.y, urgency: 0.78, hold: false };
        return null;
      }

      /* 友方探险小队：优先夺取激活区域，其次拾取遗物/补给，最后集火存活 PvE 目标 */
      var nearThreat = findHostileForAgent(ctx, a, 9.5);
      if (Array.isArray(st.zones)) {
        for (var zi = 0; zi < st.zones.length; zi++) {
          var z = st.zones[zi];
          if (z && z.active && !z.completed) {
            return { x: z.x, y: z.y, urgency: (st.extractOpen || !nearThreat) ? 0.92 : 0.68, hold: true };
          }
        }
      }
      if (st.act === 1 && Array.isArray(st.pickups)) {
        for (var ri = 0; ri < st.pickups.length; ri++) {
          var rpk = st.pickups[ri];
          if (rpk && rpk.active && (rpk.kind === 'relic' || rpk.kind === 'ammo') && Math.hypot(rpk.x - a.x, rpk.y - a.y) <= 16) {
            return { x: rpk.x, y: rpk.y, urgency: nearThreat ? 0.55 : 0.78, hold: false };
          }
        }
      }
      var obj = getPrimaryObjective(st);
      return obj ? { x: obj.x, y: obj.y, urgency: nearThreat ? 0.65 : 0.84, hold: false } : null;
    },
    throwablePolicy: function (ctx, a, dt, targetInfo) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st || !targetInfo || !targetInfo.target) return false;
      a._expNadeCD = Math.max(0, (a._expNadeCD || 0) - (dt || 0.05));
      if (a._expNadeCD > 0) return false;
      var d = targetInfo.dist;
      if (d < 3.6 || d > 8.6 || !targetInfo.los) return false;
      var bag = a._throwBag || {};
      var tType = (bag.grenade > 0) ? 'grenade' : (bag.molotov > 0 ? 'molotov' : (bag.smoke > 0 ? 'smoke' : null));
      if (!tType) return false;
      if (global.SKThrowables && typeof global.SKThrowables.throw === 'function') {
        var proj = global.SKThrowables.throw(buildThrowCtx(ctx, st), a, tType, { x: targetInfo.target.x, y: targetInfo.target.y });
        if (proj) {
          bag[tType] = Math.max(0, (bag[tType] | 0) - 1);
          a._expNadeCD = 7.5;
          return true;
        }
      }
      return false;
    },
    combatStyle: function (ctx, a) {
      return a && a.alien
        ? { preferDist: 4.8, strafe: true, useCover: true, allowMelee: true, fireRange: 10.5, rangedMax: 14.5 }
        : { preferDist: 6.2, strafe: true, useCover: true, allowMelee: false, fireRange: 11.5, rangedMax: 16.0 };
    },
    think: function (ctx, a, dt) {
      return expeditionAiTick(ctx, a, dt);
    }
  };

  /* 安全回退 AI 步进（当 SKBotBase.tickUnified 尚未就绪时使用） */
  function fallbackAiTick(ctx, a, dt) {
    var G = ctx && ctx.G;
    var B = global.SKBotBase;
    var dSec = Math.max(0.01, Math.min(0.25, Number(dt) || 0.05));
    var mods = (global.SKStatus && typeof global.SKStatus.getModifiers === 'function') ? global.SKStatus.getModifiers(a) : null;
    var spMul = mods ? mods.speedMul : 1;

    var targetInfo = EXPEDITION_ADAPTER.targetPolicy(ctx, a, dSec);
    if (targetInfo && targetInfo.target) {
      EXPEDITION_ADAPTER.throwablePolicy(ctx, a, dSec, targetInfo);
      var tgt = targetInfo.target;
      var dist = targetInfo.dist;

      if (B && typeof B.manageWeaponState === 'function') {
        B.manageWeaponState(ctx, a, tgt, dist);
      }
      if (B && typeof B.handleReloadOrLowAmmo === 'function') {
        var actState = B.handleReloadOrLowAmmo(ctx, a, dSec, tgt, dist);
        if (actState === 'reload_cover' || actState === 'seek_ammo') return true;
      }

      var covBlocked = !!(B && B.coverBlocksSeg && B.coverBlocksSeg(a.x, a.y, tgt.x, tgt.y, null, ctx && ctx.M));
      if (B && typeof B.engage === 'function' && !tgt._skEntity) {
        if (!covBlocked && a._covPhase !== 'duck') {
          B.engage(ctx, a, tgt, dist, { dt: dSec, fireRange: 11.5, allowKnife: !!a.alien });
        }
      } else {
        /* 针对 PvE SKEntities 或无 SKBotBase 时的平等 R20 射击驱动（避开防弹玻璃/高掩体盲射） */
        var diff = (B && typeof B.getDiffProfile === 'function') ? B.getDiffProfile(G, a) : null;
        if (B && typeof B.tickBackTurn === 'function' && B.tickBackTurn(ctx, a, tgt, diff, dSec, 'exp_' + (tgt.id || 't'))) {
          return true;
        }
        if (B && typeof B.updateFacing === 'function') B.updateFacing(a, tgt.x, tgt.y);
        if (!(B && typeof B.tickAiReaction === 'function' && B.tickAiReaction(ctx, a, tgt, diff, dSec, 'exp_' + (tgt.id || 't')))) {
          var canShoot = !covBlocked && a._covPhase !== 'duck' && (a._aiFireCD || 0) <= 0 && dist <= 12.0;
          if (canShoot && ctx && typeof ctx.fireShot === 'function') {
            a._aiFireCD = (a._weaponSlot === 2 ? 0.34 : 0.125);
            ctx.fireShot(a, tgt);
          }
        }
      }

      if (B && typeof B.dodgeBullet === 'function' && B.dodgeBullet(ctx, a, dSec, { maxDist: 4.5 })) {
        return true;
      }
      /* 交火掩体走位：有效射程内统一接入 SKBotBase.tickCoverCombat（四级掩体半身架枪 + 三态探头） */
      if (B && typeof B.tickCoverCombat === 'function' && dist <= 11.5) {
        var objGoal = EXPEDITION_ADAPTER.objectivePolicy(ctx, a, dSec);
        var expAnchor = objGoal ? { x: objGoal.x, y: objGoal.y, maxR: 9.5 } : null;
        var covRes = B.tickCoverCombat(ctx, a, dSec, tgt, {
          anchor: expAnchor,
          maxDist: 5.5,
          allowRetreat: !a.alien,
          preferHalfCover: true,
          moveSpeedMul: spMul
        });
        if (covRes && covRes.handled) return true;
      }
      if (dist > 7.0 && ctx && ctx.stepMove && ctx.moveSpeed) {
        if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dSec, tgt.x, tgt.y)) return true;
        if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dSec, tgt.x, tgt.y);
        if (B && typeof B.pathTo === 'function') B.pathTo(ctx, a, tgt.x, tgt.y, 0.45);
        else a.path = [[tgt.x, tgt.y]];
        ctx.stepMove(a, dSec, ctx.moveSpeed(a) * spMul);
        return true;
      }
      if (dist < 3.4 && ctx && ctx.stepMove && ctx.moveSpeed) {
        var dx = a.x - tgt.x, dy = a.y - tgt.y;
        var len = Math.max(0.01, Math.hypot(dx, dy));
        a.path = [[a.x + (dx / len) * 2.4, a.y + (dy / len) * 2.4]];
        ctx.stepMove(a, dSec, ctx.moveSpeed(a) * spMul);
        return true;
      }
      if (B && typeof B.combatFootwork === 'function' && ctx && ctx.stepMove && ctx.moveSpeed) {
        B.combatFootwork(ctx, a, tgt, dist, dSec, { prefMin: 4.2, prefMax: 7.2, speedMul: spMul });
      }
      return true;
    }

    var goal = EXPEDITION_ADAPTER.objectivePolicy(ctx, a, dSec);
    if (goal && ctx && ctx.stepMove && ctx.moveSpeed) {
      var dg = Math.hypot(goal.x - a.x, goal.y - a.y);
      if (dg > (goal.hold ? 1.1 : 0.6)) {
        if (B && B.unstuckFromCover && B.unstuckFromCover(ctx, a, dSec, goal.x, goal.y)) return true;
        if (B && B.avoidCorridorCover) B.avoidCorridorCover(ctx, a, dSec, goal.x, goal.y);
        if (B && typeof B.pathTo === 'function') B.pathTo(ctx, a, goal.x, goal.y, 0.55);
        else a.path = (ctx.findPath && ctx.findPath(a.x, a.y, goal.x, goal.y)) || [[goal.x, goal.y]];
        ctx.stepMove(a, dSec, ctx.moveSpeed(a) * spMul);
      } else {
        a.path = null;
        a.moving = false;
      }
    }
    return true;
  }

  function expeditionAiTick(ctx, a, dt) {
    if (EXPEDITION_ADAPTER.preTick(ctx, a, dt)) return true;
    var B = global.SKBotBase;
    if (B && typeof B.tickUnified === 'function') {
      try {
        B.tickUnified(ctx, a, dt, 'expedition');
        return true;
      } catch (_) {}
    }
    return fallbackAiTick(ctx, a, dt);
  }

  /* ---------------- 工业风世界与 HUD 渲染 ---------------- */
  function drawWorld(rc, T) {
    var G = rc && rc.G;
    var st = G && G.expState;
    var ctx = rc && rc.ctx;
    if (!ctx || !st) return;

    var VIEW = rc.VIEW || {};
    var s = Number.isFinite(VIEW.s) ? VIEW.s : (Number.isFinite(rc.s) ? rc.s : 32);
    var SX = typeof rc.SX === 'function' ? rc.SX : function (wx) { return wx * s; };
    var SY = typeof rc.SY === 'function' ? rc.SY : function (wy) { return wy * s; };
    var tNow = Number.isFinite(T) ? T : 0;

    var viewOpts = {
      SX: SX,
      SY: SY,
      s: s,
      scale: s,
      VIEW: { s: s },
      T: tNow,
      time: tNow,
      visibleAt: typeof rc.visibleAt === 'function' ? rc.visibleAt : null,
      showAll: !!(G.dev || G.spectMode || rc.showAll),
      me: G.me || null,
      spectMode: !!G.spectMode
    };

    /* 1. 当前目标舱室信标 */
    var obj = getPrimaryObjective(st);
    if (obj && global.SKModeUtils && typeof global.SKModeUtils.drawWorldBeacon === 'function') {
      global.SKModeUtils.drawWorldBeacon(ctx, obj.x, obj.y, {
        r: 2.6,
        SX: SX,
        SY: SY,
        s: s,
        color: '#6FE3F2',
        fillColor: 'rgba(20, 28, 40, 0.24)',
        borderColor: '#B89B6E',
        dashed: true,
        pulse: true,
        time: tNow,
        label: '目标 · ' + obj.label
      });
    }

    /* 2. 读条/合闸/撤离区 */
    if (global.SKZones && typeof global.SKZones.draw === 'function' && Array.isArray(st.zones)) {
      global.SKZones.draw(ctx, st.zones, viewOpts);
    }

    /* 3. 世界物资拾取 */
    if (global.SKPickups && typeof global.SKPickups.draw === 'function' && Array.isArray(st.pickups)) {
      global.SKPickups.draw(ctx, st.pickups, viewOpts);
    }

    /* 4. PvE 守卫/猎手/首领实体 */
    if (global.SKEntities && typeof global.SKEntities.draw === 'function' && Array.isArray(st.entities)) {
      global.SKEntities.draw(ctx, st.entities, viewOpts);
    }

    /* 5. 投掷物、火焰与烟雾 */
    if (global.SKThrowables && typeof global.SKThrowables.draw === 'function' && st.throwState) {
      global.SKThrowables.draw(ctx, st.throwState, viewOpts);
    }
  }

  function drawHudOverlay(rc, T) {
    var G = rc && rc.G;
    var st = G && G.expState;
    var ctx = rc && rc.ctx;
    if (!ctx || !st) return;
    var vw = (ctx.canvas && ctx.canvas.clientWidth) || global.innerWidth || 1280;
    var actObj = st.acts && st.acts[clamp((st.act || 1) - 1, 0, st.acts.length - 1)];
    var actTitle = actObj ? actObj.title : ('第 ' + st.act + ' 幕');
    var sh = (G.me && global.SKStatus && typeof global.SKStatus.getModifiers === 'function')
      ? Math.round(global.SKStatus.getModifiers(G.me).shieldTotal || 0) : 0;
    var txt = actTitle + ' · 遗物 ' + (st.relics ? st.relics.length : 0) +
      (sh > 0 ? (' · 护盾 ' + sh) : '') +
      ' · 复活储备 ' + (st.teamLives | 0) +
      ' · 剩余 ' + Math.max(0, Math.ceil(st.timeLeft || 0)) + 's';

    ctx.save();
    ctx.font = '600 12px system-ui, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var tw = (typeof ctx.measureText === 'function' ? ctx.measureText(txt).width : txt.length * 10) + 24;
    var bx = vw * 0.5 - tw * 0.5;
    var by = 28;
    ctx.fillStyle = 'rgba(14, 18, 26, 0.88)';
    ctx.beginPath();
    if (global.SKModeUtils && typeof global.SKModeUtils.safeRoundRect === 'function') {
      global.SKModeUtils.safeRoundRect(ctx, bx, by, tw, 24, 3);
    } else {
      ctx.rect(bx, by, tw, 24);
    }
    ctx.fill();
    ctx.strokeStyle = '#B89B6E';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#6FE3F2';
    ctx.fillText(txt, vw * 0.5, by + 12.5);
    ctx.restore();
  }

  function drawMiniOverlay(mc) {
    var G = mc && mc.G;
    var st = G && G.expState;
    var c = mc && mc.ctx;
    if (!c || !st) return;
    var k = mc.k || 1;
    var obj = getPrimaryObjective(st);
    if (obj) {
      var ox = mc.x + obj.x * k;
      var oy = mc.y + obj.y * k;
      c.save();
      c.strokeStyle = '#6FE3F2';
      c.fillStyle = 'rgba(111, 227, 242, 0.28)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(ox, oy, 4.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.restore();
    }
  }

  /* ---------------- 模式生命周期注册 ---------------- */
  var EXPEDITION_IMPL = {
    noMeeting: true,
    acts: ACTS_META,
    relics: RELICS,
    showRelicPicker: showRelicPicker,
    buildActsForMap: buildActsForMap,
    drawWorld: drawWorld,

    init: function (ctx, opts) {
      var G = ctx && ctx.G;
      if (!G) return;
      var M = getActiveMap(ctx);
      var plan = buildActsForMap(ctx, M);

      G.extMode = 'expedition';
      G.ffaMode = false;
      G.revealAll = false;
      G.over = null;
      G.bullets = [];

      var durSec = (opts && opts.durSec) || 360;
      G.t = durSec;

      var st = {
        act: 1,
        phase: 'loot',
        elapsed: 0,
        actElapsed: 0,
        timeLeft: durSec,
        acts: plan.acts,
        hubRoomId: plan.hubRoom ? plan.hubRoom.id : '',
        extractRoomId: plan.extractRoom ? plan.extractRoom.id : '',
        zoneCenter: plan.zoneCenter,
        relics: [],
        zones: [],
        pickups: [],
        entities: [],
        throwState: (global.SKThrowables && typeof global.SKThrowables.createState === 'function')
          ? global.SKThrowables.createState() : { proj: [], fires: [], smokes: [], blasts: [] },
        act1ZoneDone: false,
        act1Kills: 0,
        breakersDone: 0,
        breakerNeed: 2,
        bossId: null,
        bossPhase: 1,
        bossCleared: false,
        extractOpen: false,
        extracted: false,
        pickingRelic: false,
        teamLives: 6,
        lootValue: 0,
        _blackoutOn: false,
        headless: !!(opts && opts.headless)
      };
      G.expState = st;
      G.modeState = st;

      /* 编组探险小队（最多 4 名探险员 + 2 名堕落掠夺者），其余席位静默退场避免 15 人混战过载 */
      var agents = Array.isArray(G.agents) ? G.agents : [];
      var maxActive = agents.length <= 6 ? agents.length : 6;
      var wantRaiders = agents.length >= 5 ? 2 : 0;
      var hubSpot = pickSpotInRoom(ctx, M, plan.hubRoom, { preferCenter: true });
      var act1Spot = plan.acts[0] && plan.acts[0].nodes[0] ? plan.acts[0].nodes[0] : hubSpot;

      var assignedRaiders = 0;
      var activeIdx = 0;
      for (var i = 0; i < agents.length; i++) {
        var a = agents[i];
        if (!a) continue;
        if (global.SKStatus && typeof global.SKStatus.clear === 'function') global.SKStatus.clear(a);
        a._expBench = false;
        a._expRelicCount = 0;
        a._expChannelMul = 1;
        a._expFlashRig = false;
        a._expNadeCD = 2.0 + Math.random() * 2.5;
        a.tasks = [];
        a.tIdx = 0;
        a.detained = false;
        a.detainedT = 0;
        a.ghost = false;
        a.path = null;
        a.moving = false;
        a.doing = 0;
        a._doing = null;

        var keepActive = (a === G.me) || (activeIdx < maxActive);
        if (!keepActive) {
          a._expBench = true;
          a.alive = false;
          a.downed = false;
          a.exiled = true;
          a.bodyGone = true;
          a.bullet = 0;
          a.medkit = 0;
          continue;
        }
        activeIdx++;

        var isRaider = (a !== G.me) && (assignedRaiders < wantRaiders) && (i >= maxActive - wantRaiders);
        if (isRaider) assignedRaiders++;
        a.alien = isRaider;
        a.team = isRaider ? 'alien' : 'human';
        a.alive = true;
        a.downed = false;
        a.exiled = false;
        a.bodyGone = false;
        a._extInvulnT = (SKSanity && SKSanity.RESPAWN_PROTECT_SEC != null) ? SKSanity.RESPAWN_PROTECT_SEC : 1.0;
        a._respawnT = 0;
        setAgentHp(a, HP_BASE, HP_BASE);

        if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
          global.SKWeaponEcon.initAgent(G, a, { resetCredits: true });
        } else {
          a.bulletMax = 4;
          a.bullet = 4;
          a.med = 1;
          a.medkit = 1;
        }

        if (global.SKRespawn && typeof global.SKRespawn.pickSafeSpot === 'function') {
          var sp = global.SKRespawn.pickSafeSpot(M, [], {
            team: a.team,
            preferredTags: [isRaider ? (plan.acts[0].nodes[1] ? plan.acts[0].nodes[1].roomId : act1Spot.roomId) : st.hubRoomId],
            fallbackSpot: isRaider ? act1Spot : hubSpot
          });
          a.x = sp.x;
          a.y = sp.y;
        } else {
          a.x = isRaider ? act1Spot.x : hubSpot.x;
          a.y = isRaider ? act1Spot.y : hubSpot.y;
        }
      }

      setupAct1(ctx, st);
      if (!G.simMode && ctx && ctx.banner) {
        ctx.banner('探险模式 · ' + plan.acts[0].title + '（搜刮构筑 → 断电突围 → 虚空议长与气闸撤离）', 4.5);
      }
    },

    tick: function (ctx, dt) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st || G.over) return;
      var M = getActiveMap(ctx);
      var stepDt = Math.max(0, Math.min(0.25, Number(dt) || 0));

      st.elapsed += stepDt;
      st.actElapsed += stepDt;
      st.timeLeft = Math.max(0, st.timeLeft - stepDt);
      G.t = st.timeLeft;

      /* 1. 驱动角色 SKStatus 再生/护盾与移速/免控同步 */
      var activeAgents = [];
      var aliveHumans = 0;
      var agents = Array.isArray(G.agents) ? G.agents : [];
      for (var ai = 0; ai < agents.length; ai++) {
        var a = agents[ai];
        if (!a || a._expBench) continue;
        if ((a._extInvulnT || 0) > 0) a._extInvulnT = Math.max(0, a._extInvulnT - stepDt);

        if (a.alive && !a.downed) {
          activeAgents.push(a);
          if (!a.alien) aliveHumans++;
          if (global.SKStatus && typeof global.SKStatus.tick === 'function') {
            global.SKStatus.tick(a, stepDt);
          }
          var mods = (global.SKStatus && typeof global.SKStatus.getModifiers === 'function')
            ? global.SKStatus.getModifiers(a) : null;
          if (mods) {
            a._expDmgMul = mods.dmgMul;
            if (mods.ccImmune) { a.stunT = 0; a._knockT = 0; }
            if (!G.spectMode && a === G.me && mods.speedMul > 1.001 && a.moving && (a._vx || a._vy)) {
              var ex = a.x + a._vx * (mods.speedMul - 1) * stepDt;
              var ey = a.y + a._vy * (mods.speedMul - 1) * stepDt;
              if ((!ctx.free || ctx.free(ex, ey)) && (!ctx.doorBlockedSegment || !ctx.doorBlockedSegment(a.x, a.y, ex, ey))) {
                a.x = ex;
                a.y = ey;
              }
            }
          }
        } else {
          /* 阵亡自动复活（使用 SKRespawn.pickSafeSpot） */
          a._respawnT = (a._respawnT || 0) + stepDt;
          var rNeed = a.alien ? 10.0 : 6.0;
          if (a._respawnT >= rNeed && (!a.alien ? st.teamLives > 0 : st.act < 3)) {
            if (!a.alien) st.teamLives--;
            var rsp = (global.SKRespawn && typeof global.SKRespawn.pickSafeSpot === 'function')
              ? global.SKRespawn.pickSafeSpot(M, activeAgents, {
                team: a.team, alien: a.alien, self: a,
                preferredTags: a.alien ? [st.acts[clamp(st.act - 1, 0, st.acts.length - 1)].nodes[0].roomId] : [st.hubRoomId],
                throwCtx: buildThrowCtx(ctx, st),
                minEnemyDist: 6.0
              })
              : pickSpotInRoom(ctx, M, M && M.rooms ? M.rooms[0] : null);
            a.x = rsp.x;
            a.y = rsp.y;
            a.alive = true;
            a.downed = false;
            a._respawnT = 0;
            a._extInvulnT = (SKSanity && SKSanity.RESPAWN_PROTECT_SEC != null) ? SKSanity.RESPAWN_PROTECT_SEC : 1.0;
            setAgentHp(a, getAgentMaxHp(a), getAgentMaxHp(a));
            if (global.SKWeaponEcon && typeof global.SKWeaponEcon.initAgent === 'function') {
              global.SKWeaponEcon.initAgent(G, a);
            }
          }
        }
      }

      if (aliveHumans <= 0 && st.teamLives <= 0) {
        if (ctx && typeof ctx.endGame === 'function') ctx.endGame(false, '探险小队全员阵亡，撤离失败。');
        else G.over = { winner: 'alien', reason: '探险小队全员阵亡' };
        return;
      }

      /* 2. 驱动拾取物（SKPickups） */
      if (global.SKPickups && typeof global.SKPickups.tick === 'function') {
        global.SKPickups.tick(st.pickups, activeAgents, stepDt, function (picker, item) {
          if (picker.alien) return false;
          var pl = item.payload || {};
          if (pl.ammo) {
            picker._rifleReserve = Math.min(80, (picker._rifleReserve || 0) + pl.ammo);
            picker.bullet = Math.min(picker.bulletMax || 6, (picker.bullet || 0) + 2);
          }
          if (pl.heal) {
            setAgentHp(picker, getAgentHp(picker) + pl.heal, getAgentMaxHp(picker));
          }
          if (pl.channelBoost && st.zones && st.zones.length) {
            for (var zi = 0; zi < st.zones.length; zi++) {
              if (st.zones[zi] && !st.zones[zi].completed) {
                st.zones[zi].progress = Math.min(1, st.zones[zi].progress + 0.25);
              }
            }
          }
          if (pl.grantRelic) {
            if (picker === G.me && !G.simMode && !G.spectMode && !st.headless) {
              showRelicPicker(st, G.me);
            } else {
              showRelicPicker(Object.assign({}, st, { headless: true }), picker);
            }
          }
          st.lootValue += 100;
          if (G && !G.simMode && !G.spectMode && picker === G.me && ctx && ctx.toast) {
            ctx.toast('已拾取「' + item.label + '」');
          }
          return true;
        });
      }

      /* 3. 驱动区域读条（SKZones） */
      var allForZone = activeAgents.concat((st.entities || []).filter(function (e) { return e && e.alive; }));
      if (global.SKZones && typeof global.SKZones.tick === 'function') {
        global.SKZones.tick(st.zones, allForZone, stepDt, {
          onTick: function (z, eligible, step) {
            /* 强光声纹模组加速读条 */
            for (var ei = 0; ei < eligible.length; ei++) {
              var mul = eligible[ei]._expChannelMul || 1;
              if (mul > 1 && z.dur > 0) {
                z.progress = Math.min(1, z.progress + ((mul - 1) * step) / z.dur);
              }
            }
          },
          onComplete: function (z) {
            if (st.act === 1 && z.id === 'exp_act1_hack') {
              st.act1ZoneDone = true;
            } else if (st.act === 2 && String(z.id).indexOf('exp_act2_brk') === 0) {
              st.breakersDone = (st.breakersDone | 0) + 1;
              if (!G.simMode && ctx && ctx.toast) {
                ctx.toast('应急合闸完成：' + st.breakersDone + '/' + st.breakerNeed);
              }
            } else if (st.act === 3 && z.id === 'exp_act3_extract') {
              st.extracted = true;
              if (ctx && typeof ctx.endGame === 'function') {
                ctx.endGame(true, '探险通关！击败「虚空议长」并携带 ' + st.relics.length + ' 件遗物成功撤离！');
              } else {
                G.over = { winner: 'human', reason: '探险撤离成功！' };
              }
            }
          }
        });
      }
      if (G.over) return;

      /* 4. 驱动 PvE 实体（SKEntities） */
      var humanTargets = activeAgents.filter(function (u) { return !u.alien; });
      if (global.SKEntities && typeof global.SKEntities.tick === 'function') {
        global.SKEntities.tick(st.entities, humanTargets, stepDt, {
          throwCtx: buildThrowCtx(ctx, st),
          onThink: function (ent, targets, sDt) {
            /* 虚空议长二阶段狂暴与弹幕投掷演出 */
            if (ent.kind === 'boss' && ent.alive) {
              if (st.bossPhase === 1 && ent.hp <= ent.maxHp * 0.5) {
                st.bossPhase = 2;
                applyStatusSafe(ent, { id: 'boss_enrage', speedMul: 1.2, dmgMul: 1.25, shield: 120 });
                if (!G.simMode && ctx && ctx.banner) {
                  ctx.banner('警告：「虚空议长」进入二阶段过载状态，激活高能护盾！', 3.5);
                }
              }
              if (ent.meta) {
                ent.meta.burstT = Math.max(0, (ent.meta.burstT || 0) - sDt);
                if (ent.meta.burstT <= 0 && targets.length) {
                  ent.meta.burstT = st.bossPhase === 2 ? 3.5 : 5.2;
                  var nShots = st.bossPhase === 2 ? 8 : 5;
                  for (var bi = 0; bi < nShots; bi++) {
                    spawnEntityBullet(ctx, ent, ent.ang + bi * (Math.PI * 2 / nShots), 12.5, Math.round(ent.dmg * 0.7), '#E0574F');
                  }
                }
              }
            }
          },
          onAttack: function (ent, tgt, effDmg) {
            var ang = Math.atan2(tgt.y - ent.y, tgt.x - ent.x);
            if (Math.hypot(tgt.x - ent.x, tgt.y - ent.y) <= 1.8) {
              applyDamageToAgent(ctx, tgt, effDmg, ent.name, ang);
            } else {
              spawnEntityBullet(ctx, ent, ang + (Math.random() - 0.5) * 0.08, ent.kind === 'boss' ? 14.5 : 12.5, effDmg, (ent.meta && ent.meta.color) || '#E0574F');
            }
          },
          onDeath: function (ent) {
            st.lootValue += (ent.kind === 'boss' ? 500 : 150);
            if (st.act === 1) st.act1Kills++;
            if (ent.id === st.bossId || ent.kind === 'boss') {
              st.bossCleared = true;
              openExtractZone(ctx, st);
            }
          }
        });
      }

      /* 5. 驱动投掷物（SKThrowables） */
      if (global.SKThrowables && typeof global.SKThrowables.tick === 'function' && st.throwState) {
        var throwTargets = activeAgents.concat((st.entities || []).filter(function (e) { return e && e.alive; }));
        global.SKThrowables.tick(buildThrowCtx(ctx, st), stepDt, {
          agents: throwTargets,
          onDamage: function (tg, dmg, proj) {
            if (tg._skEntity && global.SKEntities) {
              global.SKEntities.damage(tg, dmg, proj);
              return false;
            }
            applyDamageToAgent(ctx, tg, dmg, '战术投掷物', 0);
            return false;
          }
        });
      }

      /* 6. 三幕推进与无卡死兜底 */
      function advanceToAct(nextAct, setupFn, bannerMsg) {
        st.act = nextAct;
        st.actElapsed = 0;
        setupFn(ctx, st);
        if (!G.simMode && ctx && ctx.banner) ctx.banner(bannerMsg, 4.2);
        var autoMode = !!(G.simMode || G.spectMode || st.headless);
        if (!st.pickingRelic) {
          st.pickingRelic = true;
          showRelicPicker(autoMode ? Object.assign({}, st, { headless: true }) : st, G.me, function () {
            st.pickingRelic = false;
          });
        }
      }

      if (st.act === 1) {
        var aliveAct1 = (st.entities || []).filter(function (e) { return e && e.alive; }).length;
        if ((st.act1ZoneDone && st.act1Kills >= 1) || aliveAct1 === 0 || st.actElapsed >= 45) {
          advanceToAct(2, setupAct2, '第二幕 · 黑夜断电突围！全船断电，前往供能舱室合上 2 座应急电闸！');
        }
      } else if (st.act === 2) {
        if (st.breakersDone >= st.breakerNeed || st.actElapsed >= 50) {
          st.breakersDone = st.breakerNeed;
          advanceToAct(3, setupAct3, '第三幕 · 虚空议长终战！清除首领后前往气闸撤离点！');
        }
      } else if (st.act === 3) {
        var bossAlive = (st.entities || []).some(function (e) { return e && e.alive && (e.id === st.bossId || e.kind === 'boss'); });
        if (!bossAlive && !st.extractOpen) {
          st.bossCleared = true;
          openExtractZone(ctx, st);
        }
      }

      if (st.timeLeft <= 0 && !G.over) {
        if (ctx && typeof ctx.endGame === 'function') ctx.endGame(false, '探险超时，飞船失联坠入深空。');
        else G.over = { winner: 'alien', reason: '探险超时' };
      }
    },

    aiTick: expeditionAiTick,

    econPolicy: EXPEDITION_ADAPTER.econPolicy,

    onBulletHit: function (ctx, bl, owner, ox, oy, nx, ny) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st) return false;
      var d2s = (ctx && typeof ctx.d2seg === 'function') ? ctx.d2seg : function (px, py, x1, y1, x2, y2) {
        var dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
        if (l2 <= 1e-8) return Math.hypot(px - x1, py - y1);
        var t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      };

      /* 1. PvE 实体子弹命中探险员 */
      if (bl && bl.mobOwner) {
        var mob = null;
        for (var mi = 0; mi < (st.entities || []).length; mi++) {
          if (st.entities[mi].id === bl.mobOwner) { mob = st.entities[mi]; break; }
        }
        var agents = Array.isArray(G.agents) ? G.agents : [];
        for (var i = 0; i < agents.length; i++) {
          var tg = agents[i];
          if (!tg || tg._expBench || !tg.alive || tg.downed || tg.alien) continue;
          if (d2s(tg.x, tg.y, ox, oy, nx, ny) <= 0.55) {
            applyDamageToAgent(ctx, tg, bl.mobDmg || 16, mob ? mob.name : '敌方火力', bl.ang);
            return true;
          }
        }
        return false;
      }

      /* 2. 敌对玩家/AI 单位子弹命中持有 SKStatus 护盾的探险员时优先走护盾吸收 */
      if (owner && owner.alien && global.SKStatus && typeof global.SKStatus.getModifiers === 'function') {
        var crewAgents = Array.isArray(G.agents) ? G.agents : [];
        for (var ci = 0; ci < crewAgents.length; ci++) {
          var ctg = crewAgents[ci];
          if (!ctg || ctg._expBench || !ctg.alive || ctg.downed || ctg.alien) continue;
          if (d2s(ctg.x, ctg.y, ox, oy, nx, ny) <= 0.55) {
            var cMods = global.SKStatus.getModifiers(ctg);
            if (cMods && cMods.shieldTotal > 0) {
              var rawD = (bl && bl.dmg != null) ? bl.dmg : 20;
              var dealtC = applyDamageToAgent(ctx, ctg, rawD, owner.name, bl ? bl.ang : 0);
              if (ctx && typeof ctx.addStat === 'function' && dealtC > 0) {
                ctx.addStat(owner, Math.max(1, Math.round(dealtC / 25) * 2), 'dmg', dealtC);
              }
              return true;
            }
          }
        }
      }

      /* 3. 探险员子弹命中 PvE 实体（接入 SKStatus.getModifiers().dmgMul） */
      if (owner && !owner.alien && Array.isArray(st.entities)) {
        var baseDmg = (bl && bl.dmg != null) ? bl.dmg : 20;
        var dmgMul = (global.SKStatus && typeof global.SKStatus.getModifiers === 'function')
          ? global.SKStatus.getModifiers(owner).dmgMul : 1;
        var effDmg = Math.max(1, Math.round(baseDmg * dmgMul));
        for (var ei = 0; ei < st.entities.length; ei++) {
          var ent = st.entities[ei];
          if (!ent || !ent.alive) continue;
          if (d2s(ent.x, ent.y, ox, oy, nx, ny) <= (ent.r || 0.5) + 0.32) {
            if (global.SKEntities && typeof global.SKEntities.damage === 'function') {
              var dr = global.SKEntities.damage(ent, effDmg, owner, {
                onDeath: function (deadEnt) {
                  if (ctx && typeof ctx.addStat === 'function') ctx.addStat(owner, deadEnt.kind === 'boss' ? 40 : 12, 'k', 1);
                  if (deadEnt.id === st.bossId || deadEnt.kind === 'boss') {
                    st.bossCleared = true;
                    openExtractZone(ctx, st);
                  }
                }
              });
              if (ctx && typeof ctx.addStat === 'function' && dr.dealt > 0) {
                ctx.addStat(owner, Math.max(1, Math.round(dr.dealt / 25) * 2), 'dmg', dr.dealt);
              }
              if (ctx && typeof ctx.pushDmgPopup === 'function' && dr.dealt > 0) {
                ctx.pushDmgPopup(ent, '-' + dr.dealt, { color: dr.absorbed > 0 ? '#6FE3F2' : '#F0C674' });
              }
            }
            return true;
          }
        }
      }
      return false;
    },

    onKill: function (ctx, killer, victim) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st || !victim) return;
      st.lootValue += 80;
      if (global.SKPickups && typeof global.SKPickups.spawn === 'function') {
        st.pickups.push(global.SKPickups.spawn({
          kind: victim.alien ? 'ammo' : 'med',
          x: victim.x,
          y: victim.y,
          label: victim.alien ? '战利弹药' : '急救包',
          ttl: 30,
          payload: victim.alien ? { ammo: 15 } : { heal: 30 }
        }));
      }
    },

    extraAimTargets: function (ctx) {
      var st = ctx && ctx.G && ctx.G.expState;
      if (!st || !Array.isArray(st.entities)) return [];
      return st.entities.filter(function (e) { return e && e.alive; });
    },

    collectInteractions: function (ctx, me, out) {
      var st = ctx && ctx.G && ctx.G.expState;
      if (!st || !me || !me.alive || me.downed || !Array.isArray(st.zones)) return;
      for (var i = 0; i < st.zones.length; i++) {
        var z = st.zones[i];
        if (!z || !z.active || z.completed) continue;
        if (Math.hypot(me.x - z.x, me.y - z.y) <= z.r + 0.8) {
          out.push({
            id: 'exp_zone_boost',
            x: z.x,
            y: z.y,
            short: '加速推进',
            pill: '[E] 校准「' + (z.label || '节点') + '」（当前 ' + Math.round(z.progress * 100) + '%）',
            accent: '#6FE3F2',
            fg: '#E5E7EB',
            run: function () {
              z.progress = Math.min(1, z.progress + 0.18 * (me._expChannelMul || 1));
              if (ctx && ctx.toast) ctx.toast('节点校准加速至 ' + Math.round(z.progress * 100) + '%');
            }
          });
          break;
        }
      }
    },

    hudMeta: function (ctx) {
      var G = ctx && ctx.G;
      var st = G && G.expState;
      if (!st) return { title: '探险模式' };
      var actObj = st.acts && st.acts[clamp((st.act || 1) - 1, 0, st.acts.length - 1)];
      var obj = getPrimaryObjective(st);
      return {
        title: '探险模式 · ' + (actObj ? actObj.title : ('第 ' + st.act + ' 幕')),
        sub: (obj ? obj.label : '推进中') + ' · 遗物 ' + (st.relics ? st.relics.length : 0),
        roleText: (G.me ? G.me.name : '') + ' · 探险小队',
        hideProgress: true,
        hideNight: true,
        hideTimer: true,
        hidePersonal: true,
        hideTasks: true,
        hideSurv: true,
        tip: '探险：WASD/点击移动 · 空格/左键开枪 · E 交互加速节点 · 跟随冰青色信标推进三幕并撤离',
        downedTip: '你已倒地 · 等待队伍复活储备自动复起',
        deadTip: '你已阵亡 · 等待本局结束'
      };
    },

    scoreMeta: function (ctx, a) {
      if (!a) return null;
      return {
        camp: a.alien ? '堕落掠夺者' : '探险小队',
        campCol: a.alien ? '#E0574F' : '#6FE3F2',
        extra: a.alien ? '阻击' : ('遗物 ' + (a._expRelicCount || 0))
      };
    },

    roleBadge: function (ctx, a) {
      return (a && a.alien) ? '堕落掠夺者' : '探险小队';
    },

    drawOverlay: function (rc, layer, T) {
      if (layer === 'world') drawWorld(rc, T);
      else if (layer === 'hud') drawHudOverlay(rc, T);
    },

    drawMiniOverlay: drawMiniOverlay
  };

  global.SKModes.register('expedition', EXPEDITION_IMPL);

  /* 在 SKModes.register 之后覆盖注册完整战术适配器，防止被 registry.js 默认浅适配器覆写 */
  if (global.SKBotBase && typeof global.SKBotBase.registerModeAdapter === 'function') {
    global.SKBotBase.registerModeAdapter('expedition', Object.assign({}, EXPEDITION_ADAPTER, { impl: EXPEDITION_IMPL }));
  }
})(typeof window !== 'undefined' ? window : globalThis);

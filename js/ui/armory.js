/* =============================================================
 * SKArmory · 战备演习仓（V4.4+ 反 AI 味低饱和工业风改版）
 * -------------------------------------------------------------
 * 信息架构（对标 COD / 三角洲行动 / Valorant / CS2）：
 *   · 顶层仅 2 个视图：01 战备背包（浏览 + 对比 + 解锁 + 装配一体化） / 02 实弹靶场
 *   · 战备背包：顶部 01–05 预设背包轨 → 中央主舞台（透明枪图 + 5 条 3px 细条，
 *               悬停候选实时显示绿/红差值）→ 底部 4 槽位配装卡 → 右侧候选抽屉原位解锁/装备；
 *               衰减表与机制说明收纳进二级「弹道明细」弹层。无调试入口、无资源路径、无锚点。
 *   · 实弹靶场：画布占视口 94% 宽，顶部单行切枪 + 靶位开关 + 一键转化 CTA，单行半透明遥测 HUD
 *               （弹匣 / 靶距衰减 / 实时散布 / TTK / DPS / 命中率），切枪自动对焦最佳射距。
 * 数据：SKLoadout · SKSanity.WEAPON_ECON/ITEM_SLOTS · SKWeaponArt · SKArmoryRange
 * 对外：window.SKArmory = { open, close, toggle, isOpen, setTab }
 * ============================================================= */
(function (global) {
  'use strict';

  var root = null, rangeCtl = null, rangeHudRaf = 0, openFlag = false;
  var tab = 'bag';
  var selBag = 0, activeSlot = 'primary', previewId = null, notice = '', noticeCls = '';
  var modalOpen = false;
  var rangeId = 'rifle', rangeMsg = '';
  var rangeOpts = { ads: false, moving: false, shield: false, dist: 12 };

  var SLOT_DEFS = [
    { f: 'primary', label: '主武器', en: 'PRIMARY', key: '1' },
    { f: 'secondary', label: '副武器', en: 'SECONDARY', key: '2' },
    { f: 'lethal', label: '伤害道具', en: 'LETHAL', key: '3' },
    { f: 'tactical', label: '战术道具', en: 'TACTICAL', key: '4' },
  ];
  var BEST_DIST = { rifle: 12, smg: 3.5, shotgun: 4, lmg: 12, dmr: 16, pistol: 8, revolver: 12 };

  var ROLE_TIPS = {
    rifle: ['全距离均衡基准：全武器 1.0× 参照系，无明显短板', '中距点射稳定，20 发弹匣节奏平顺；开火仅 -20% 移速、滞留 0.22s'],
    smg: ['0–7m 贴脸跑打：3.5m 内 17 伤，3.5–7m 14，7m 后衰减至 7；25 发弹匣', '移速 +0.6 m/s、开火仅 -8%，腰射初散 0.010 几乎无开火减速'],
    shotgun: ['8 弹丸扇形 15 伤：3.5m 内全中 120，一发入魂', '2 发一换 2.5s：打空后切沙鹰补枪或撤步；3.5m 外开始衰减，6.5m 后 ×0.333'],
    lmg: ['中近持续压制 / 护送破盾专精：50 发弹链，22 伤四段射程', '重移速 -0.8 m/s + 开火 -42%，必须停步开镜（×0.26）架点兑现火力'],
    dmr: ['16–26m 长廊控线：60 伤躯干两枪倒，26m 仍有 45；16m 内爆头 ×2 可一枪倒', 'ADS 散布 ×0.06，开火 -38% 滞留 0.40s，脚步明显发沉'],
    pistol: ['4 发弹匣 35 伤：满伤 7.5m / 最大 14.5m（7.5m 后线性衰减，末段 50%），补枪收残专用', '主武器打空或换弹时按 2 切副武器，切枪不减速；开火 -10% 滞留 0.22s'],
    revolver: ['12–20m 高伤单发：5 发 55 伤，12m 内全额，12–20m 衰减至 ×0.818（约 45 伤）', 'ADS 散布 ×0.40，开火 -15% 滞留 0.30s；单发间隔 0.80s，换弹 2.0s'],
  };
  var ITEM_TIPS = {
    grenade: ['爆炸半径 2.5m：中心 ≤1.0m 68 伤，向外线性衰减至 34 伤', '对凝墙 ×2 伤害（中心 136 / 边缘 68），爆炸同步清除 20 HP 绊雷', '投掷蓄力 0.95s · 冷却 15s · 携带上限 1'],
    molotov: ['落地生成 2.70m 火圈，持续 6.0s，每 0.25s 结算 8 伤（32 HP/s）', '走过吃 16–24 伤，原地站立约 3.25s 烧倒；烟雾可熄灭火焰', '投掷蓄力 0.85s · 冷却 16s · 携带上限 1'],
    tripmine: ['【局内暂未开放 · 引擎已就绪】部署 0.25s 后激活，1.0m 感应圈需视线（LOS），可波及多名敌人', '触发造成 80 伤 + 90% 减速 1.0s；本体 20 HP，枪械 1–2 发或爆炸可拆', '部署距离 2.5m · 冷却 18s · 同时最多存在 1 个'],
    smoke: ['2.6m 烟幕持续 8.0s（最后 1.8s 渐散），1.35m 内贴近可互见', '可熄灭燃烧瓶火圈（热点 / 爆破 / 生化 / 探险）；开场展开 + 收尾淡出，无稳态呼吸动画', '投掷蓄力 0.85s · 冷却 15s · 携带上限 1'],
    wall: ['【局内暂未开放 · 引擎已就绪】落地 1.5s 后成型（半透明投影 + 倒计时提示）', '成型墙体 250 HP · 1.0×0.25m · 12s 后消散；成型前受击半伤（步枪 26 发）；成型后步枪近距离 13 发、5–10m 17 发；手雷中心 ×2（两颗中心雷可拆）', '成型时把重叠单位沿法线挤出 · 冷却 18s'],
  };
  var GADGET_SHORT = {
    grenade: '68/34 伤 · 破墙 ×2', molotov: '2.70m 火圈 · 6.0s', tripmine: '80 伤 · 90% 减速 · 待接入',
    smoke: '2.6m 烟幕 · 8.0s', wall: '250 HP · 12s · 待接入',
  };

  function LO() { return global.SKLoadout; }
  function WECON() { return (global.SKSanity && global.SKSanity.WEAPON_ECON) || {}; }
  function ITEMS() { return (global.SKSanity && global.SKSanity.ITEM_SLOTS) || {}; }
  function $id(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function slotDef(f) {
    for (var i = 0; i < SLOT_DEFS.length; i++) if (SLOT_DEFS[i].f === f) return SLOT_DEFS[i];
    return SLOT_DEFS[0];
  }
  function itemOf(id) {
    var it = ITEMS();
    return (it.lethals && it.lethals[id]) || (it.tacticals && it.tacticals[id]) || null;
  }
  function weaponOf(id) {
    var w = WECON();
    if (w.primaries && w.primaries[id]) return { spec: w.primaries[id], kind: 'primary' };
    if (w.secondaries && w.secondaries[id]) return { spec: w.secondaries[id], kind: 'secondary' };
    return null;
  }
  function reservedOf(id) {
    var s = WECON().secondaries && WECON().secondaries[id];
    return !!(s && s.status === 'reserved');
  }
  /* 道具真源 status==='pending'（凝墙 / 绊雷）：引擎已就绪但局内暂未接入部署，不可装配、不可兑换 */
  function pendingOf(id) {
    var it = itemOf(id);
    return !!(it && it.status === 'pending');
  }
  function nameOf(id) {
    var wp = weaponOf(id);
    if (wp) return wp.spec.name || id;
    var it = itemOf(id);
    if (it && it.name) return it.name;
    return (LO() && LO().itemLabel) ? LO().itemLabel(id) : id;
  }
  function slotIds(field) {
    var L = LO(), w = WECON();
    if (field === 'primary') return L.primaryOrder();
    if (field === 'secondary') {
      var so = (w.secondaryOrder && w.secondaryOrder.length) ? w.secondaryOrder : ['pistol'];
      var sec = w.secondaries || {};
      return so.filter(function (id) { return !!sec[id]; });
    }
    return field === 'lethal' ? L.lethalOrder() : L.tacticalOrder();
  }
  function activeBag() { return LO().getBag(selBag); }
  function fireRateOf(sp) {
    if (sp.fireRate != null) return sp.fireRate;
    var iv = Number(sp.fireInterval) || 0.3;
    return Math.round((1 / iv) * 10) / 10;
  }
  function statLine(id) {
    var wp = weaponOf(id);
    if (wp) {
      var s = wp.spec;
      return s.dmg + (s.pelletCount > 1 ? '×' + s.pelletCount : '') + ' 伤 · ' + s.magMax + ' 发 · ' + fireRateOf(s) + '/s' + (reservedOf(id) ? ' · 草案' : '');
    }
    return GADGET_SHORT[id] || itemOf(id) && itemOf(id).name || '';
  }

  /* ---------- 5 条宏观性能细条（含与当前装备的差值） ---------- */
  function mobOf(sp) {
    var ads = sp.adsSpreadMul || 0.5;
    return Math.max(0, Math.min(1, 0.5 + (sp.moveSpeedDelta || 0) / 2.4 * 0.5 + ads * 0.35 - (sp.fireMoveSlow || 0) * 0.35));
  }
  function barDefs(sp) {
    var pk = sp.dmg * (sp.pelletCount || 1);
    var fr = fireRateOf(sp);
    return [
      { k: '单发火力', v: Math.min(1, pk / 120), raw: pk, fmt: function (x) { return String(Math.round(x * 10) / 10); }, unit: '' },
      { k: '射速', v: Math.min(1, fr / 12), raw: fr, fmt: function (x) { return String(Math.round(x * 10) / 10); }, unit: '' },
      { k: '弹匣', v: Math.min(1, (sp.magMax || 0) / 50), raw: sp.magMax || 0, fmt: function (x) { return String(x); }, unit: '' },
      { k: '射程', v: Math.min(1, (sp.maxDist || 0) / 26), raw: sp.maxDist || 0, fmt: function (x) { return String(Math.round(x * 10) / 10); }, unit: 'm' },
      { k: '机动', v: mobOf(sp), raw: sp.moveSpeedDelta || 0, fmt: function (x) { return (x >= 0 ? '+' : '') + (Math.round(x * 10) / 10); }, unit: ' m/s' },
    ];
  }
  function bars5Html(sp, refSp) {
    var defs = barDefs(sp), refs = refSp ? barDefs(refSp) : null, out = '';
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i], v = d.v, rv = refs ? refs[i].v : v;
      var baseW = Math.max(2, Math.round(Math.min(v, rv) * 100));
      var deltaBar = '', deltaTxt = '';
      if (refs && Math.abs(v - rv) > 0.0005) {
        var up = v > rv;
        var dw = Math.max(2, Math.round(Math.abs(v - rv) * 100));
        deltaBar = '<i class="delta ' + (up ? 'up' : 'down') + '" style="left:' + baseW + '%;width:' + dw + '%"></i>';
        var rawD = Math.round((d.raw - refs[i].raw) * 10) / 10;
        var ds = d.fmt(rawD);
        if (ds.charAt(0) === '+') ds = ds.slice(1);
        deltaTxt = '<i class="' + (up ? 'up' : 'down') + '">' + (up ? '+' : '') + ds + d.unit + '</i>';
      }
      out += '<div class="ska-bar"><div class="ska-bar-top"><span class="ska-bar-k">' + d.k + '</span>' +
        '<span class="ska-bar-v">' + esc(d.fmt(d.raw)) + d.unit + deltaTxt + '</span></div>' +
        '<div class="ska-bar-track"><i class="base" style="width:' + baseW + '%"></i>' + deltaBar + '</div></div>';
    }
    return out;
  }

  /* ---------- 道具数据与弹道明细 ---------- */
  function gadgetStats(id, g) {
    if (id === 'grenade') return [[g.innerDmg + ' / ' + g.outerDmg, '中心 / 边缘伤害'], [g.radius + 'm', '爆炸半径'], [g.fuseSec + 's', '引信'], [g.regenSec + 's', '冷却恢复']];
    if (id === 'molotov') return [[g.dmgPerTick + '×4', '每秒伤害'], [g.radius + 'm', '火圈半径'], [g.durSec + 's', '持续时间'], [g.regenSec + 's', '冷却恢复']];
    if (id === 'tripmine') return [[g.dmg, '触发伤害'], [Math.round((g.slowRatio || 0) * 100) + '% / ' + g.slowSec + 's', '减速'], [g.triggerRadius + 'm', '感应半径'], [g.hp, '自身耐久']];
    if (id === 'smoke') return [[g.radius + 'm', '烟幕半径'], [g.durSec + 's', '持续时间'], [g.closeSeeR + 'm', '贴脸可见'], [g.regenSec + 's', '冷却恢复']];
    if (id === 'wall') return [[g.hp || 250, '墙体耐久'], [(g.width != null ? g.width : 1.0) + '×' + (g.thickness != null ? g.thickness : 0.25) + 'm', '墙体尺寸'], [g.deployDelaySec + 's', '成型延迟'], [g.durSec || 12, '秒后消散']];
  }
  function falloffOf(sp, dist) {
    if (global.SKWeaponEcon && typeof global.SKWeaponEcon.evalDamageFalloff === 'function') {
      return global.SKWeaponEcon.evalDamageFalloff(sp.dmg, dist, sp.halfDmgDist, sp.maxDist, sp.minDmgRatio, sp.falloffBands);
    }
    return { dmg: sp.dmg, ratio: 1, band: 'full' };
  }
  function ttkOf(sp, dmgPerHit) {
    if (!(dmgPerHit > 0)) return null;
    var shots = Math.ceil(100 / dmgPerHit);
    return { shots: shots, t: Math.max(0, (shots - 1) * (Number(sp.fireInterval) || 0)) };
  }
  function falloffRows(sp) {
    var rows = [], bands = sp.falloffBands || [], lo = 0;
    if (bands.length) {
      for (var i = 0; i < bands.length; i++) {
        var hi = bands[i].upTo >= 9000 ? sp.maxDist : Math.min(bands[i].upTo, sp.maxDist);
        rows.push({ lo: lo, hi: hi, ratio: bands[i].ratio, dmg: Math.max(1, Math.round(sp.dmg * bands[i].ratio)) });
        lo = hi;
      }
    } else {
      var hd = Math.min(sp.halfDmgDist || sp.maxDist || 0, sp.maxDist || 0);
      rows.push({ lo: 0, hi: hd, ratio: 1, dmg: sp.dmg });
      if ((sp.maxDist || 0) > hd) {
        var mr = sp.minDmgRatio != null ? sp.minDmgRatio : 0.5;
        rows.push({ lo: hd, hi: sp.maxDist, ratio: mr, dmg: Math.max(1, Math.round(sp.dmg * mr)) });
      }
    }
    return rows;
  }
  function falloffTableHtml(sp) {
    var rows = '', list = falloffRows(sp);
    for (var i = 0; i < list.length; i++) {
      var r = list[i], dmg = r.dmg, total = dmg * (sp.pelletCount || 1);
      var tk = ttkOf(sp, total);
      rows += '<tr><td>' + r.lo + '–' + r.hi + ' m</td><td>' + (sp.pelletCount > 1 ? dmg + '×' + sp.pelletCount + ' = ' + total : total) +
        '</td><td>×' + r.ratio + '</td><td>' + (tk ? tk.t.toFixed(2) + 's / ' + tk.shots + ' 发' : '—') + '</td></tr>';
    }
    rows += '<tr class="dim"><td>' + (sp.maxDist || '—') + ' m+</td><td>超程失效</td><td>—</td><td>—</td></tr>';
    return '<table class="ska-ftable"><thead><tr><th>距离</th><th>单发伤害</th><th>倍率</th><th>TTK 100 HP</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function weaponTips(id, sp) {
    return (ROLE_TIPS[id] || []).concat([
      '开镜 ADS：散布 ×' + sp.adsSpreadMul + '（初散 ' + ((sp.defaultScatter || 0) * sp.adsSpreadMul).toFixed(4) + '）· 移速 ×' + sp.adsMoveMul,
      '开火减速 -' + Math.round((sp.fireMoveSlow || 0) * 100) + '%，滞留 ' + sp.fireSlowHoldSec + 's；叠加后移速不低于基础 35%',
      '爆头伤害 ×2（100 HP 基准：连狙 16m 内 60×2=120 可一枪倒；双管霰弹 3.5m 内 8 丸全中 120 亦可一枪）',
    ]);
  }

  /* ---------- 外壳 ---------- */
  function ensureRoot() {
    if (root) return root;
    root = document.createElement('div');
    root.id = 'sk-armory';
    root.className = 'ska hide';
    root.innerHTML =
      '<div class="ska-shell">' +
        '<header class="ska-top">' +
          '<div class="ska-brand"><span class="ska-brand-mark"></span><div><div class="ska-brand-t">战备演习仓</div><div class="ska-brand-s">ARMORY</div></div></div>' +
          '<nav class="ska-tabs">' +
            '<button type="button" data-ska-tab="bag"><b>01</b>战备背包</button>' +
            '<button type="button" data-ska-tab="range"><b>02</b>实弹靶场</button>' +
          '</nav>' +
          '<div class="ska-topr">' +
            '<div class="ska-merit"><span>功勋</span><b id="ska-merit">0</b></div>' +
            '<button type="button" class="ska-close" data-ska-close="1"><em>ESC</em>关闭</button>' +
          '</div>' +
        '</header>' +
        '<main class="ska-body">' +
          '<section class="ska-pane" id="ska-pane-bag"></section>' +
          '<section class="ska-pane hide" id="ska-pane-range"></section>' +
        '</main>' +
        '<div id="ska-modal-wrap"></div>' +
      '</div>';
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('mouseover', onHover);
    root.addEventListener('mouseout', onHoverOut);
    return root;
  }
  function refreshMerit() {
    var el = $id('ska-merit');
    if (el) el.textContent = String(LO().getMerit());
  }
  function modalPaint() {
    var wrap = $id('ska-modal-wrap');
    if (!wrap) return;
    if (!modalOpen) { wrap.innerHTML = ''; return; }
    var id = stageTargetId(), wp = weaponOf(id);
    if (!wp) { wrap.innerHTML = ''; return; }
    var sp = wp.spec;
    wrap.innerHTML = '<div class="ska-modal" data-ska-modalback="1"><div class="ska-modal-panel" data-ska-modalpanel="1">' +
      '<div class="ska-modal-h"><b>' + esc(sp.name) + ' · 弹道明细</b><button type="button" class="ska-modal-close" data-ska-modal="0">×</button></div>' +
      falloffTableHtml(sp) +
      '<ul class="ska-notes">' + weaponTips(id, sp).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '</div></div>';
  }
  function paintPreviews(scope) {
    var cvs = (scope || document).querySelectorAll('canvas[data-preview]');
    for (var i = 0; i < cvs.length; i++) {
      (function (cv) {
        var id = cv.getAttribute('data-preview');
        if (!global.SKWeaponArt || !id) return;
        var rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
        var w = Math.round((rect && rect.width) || cv.clientWidth || 320);
        var h = Math.round((rect && rect.height) || cv.clientHeight || 160);
        if (w < 8 || h < 8) return;
        global.SKWeaponArt.preview(cv, id, { w: w, h: h, anchors: false });
      })(cvs[i]);
    }
  }
  function paintThumbs(scope) {
    var cvs = (scope || document).querySelectorAll('canvas[data-thumb]');
    for (var i = 0; i < cvs.length; i++) {
      (function (cv) {
        var id = cv.getAttribute('data-thumb');
        if (!global.SKWeaponArt || !id) return;
        var rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
        var w = Math.round((rect && rect.width) || cv.clientWidth || 48);
        var h = Math.round((rect && rect.height) || cv.clientHeight || 32);
        if (w < 4 || h < 4) return;
        global.SKWeaponArt.thumb(cv, id, { w: w, h: h });
      })(cvs[i]);
    }
  }

  /* ================= 01 战备背包 ================= */
  function stageTargetId() {
    var bag = activeBag();
    var ids = slotIds(activeSlot);
    if (previewId && ids.indexOf(previewId) >= 0) return previewId;
    return bag[activeSlot];
  }
  function stageHtml() {
    var L = LO(), bag = activeBag(), eqId = bag[activeSlot], id = stageTargetId(), sd = slotDef(activeSlot);
    var wp = weaponOf(id), reserved = reservedOf(id);
    var locked = !!(wp && wp.kind === 'primary' && !L.isUnlocked(id));
    var comparing = !!(wp && id !== eqId && weaponOf(eqId) && weaponOf(eqId).kind === wp.kind);
    var name = nameOf(id);
    var stateHtml;
    if (reserved) stateHtml = '<span class="ska-lockinfo">草案搁置 · 仅靶场试射</span>';
    else if (pendingOf(id)) stateHtml = '<span class="ska-lockinfo">局内暂未开放 · 引擎已就绪</span>';
    else if (locked) stateHtml = '<span class="ska-lockinfo"><span class="ska-lock-ico"></span>未解锁 · ' + L.unlockCost(id) + '</span>';
    else if (id === eqId) stateHtml = '<span class="ska-eq ska-eq-lg"><i></i>EQUIPPED</span>';
    else stateHtml = '<span class="ska-lockinfo">预览对比中</span>';
    var cat = sd.label + ' / ' + sd.en;
    var sub = wp ? (wp.spec.role || (wp.kind === 'secondary' ? (reserved ? '副武器草案 · 暂未启用' : '2 号位补枪') : '')) : '';
    var head = '<div class="ska-stage-head"><div class="ska-stage-id"><span class="ska-stage-cat">' + cat + '</span><h2>' + esc(name) + '</h2><p>' + esc(sub) + '</p></div>' +
      '<div class="ska-stage-state">' + stateHtml + '</div></div>';

    var mid = '', cta = '';
    if (wp) {
      var sp = wp.spec;
      var ref = comparing ? weaponOf(eqId).spec : null;
      mid = '<div class="ska-bars">' + bars5Html(sp, ref) + '</div>' +
        (comparing ? '<div class="ska-delta-note">对比当前装备「' + esc(nameOf(eqId)) + '」· 绿增红减</div>' : '');
      if (reserved) cta = '<span class="ska-lockinfo">草案搁置 · 仅靶场可试射</span>';
      else if (locked) cta = '<button type="button" class="ska-btn cta" data-ska-act="unlock">解锁并装备 · ' + L.unlockCost(id) + ' 功勋</button>';
      else if (id !== eqId) cta = '<button type="button" class="ska-btn cta" data-ska-act="equip">装备到当前背包</button>';
      else cta = '<span class="ska-eq"><i></i>当前背包已装备</span>';
      cta += '<span class="ska-sp"></span>';
      cta += '<button type="button" class="ska-btn line" data-ska-act="detail">弹道明细</button>';
      cta += '<button type="button" class="ska-btn line" data-ska-try="' + esc(id) + '">去靶场试射 →</button>';
    } else {
      var g = itemOf(id) || {};
      var stats = gadgetStats(id, g);
      var isPend = pendingOf(id);
      mid = '<div class="ska-gstats">' + stats.map(function (kv) {
        return '<div class="ska-gstat"><b>' + esc(kv[0]) + '</b><span>' + esc(kv[1]) + '</span></div>';
      }).join('') + '</div>' +
        '<ul class="ska-gnotes">' + (ITEM_TIPS[id] || []).slice(0, 2).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        '<div class="ska-delta-note">槽位用途：局内按 X / C 商店兑换当前道具；初始携带按模式规则（热点 / 爆破 / 生化三栏投掷物，护送固定手雷）。</div>';
      if (isPend) cta = '<span class="ska-lockinfo">局内暂未开放 · 引擎已就绪</span>';
      else if (id !== eqId) cta = '<button type="button" class="ska-btn cta" data-ska-act="equip">装配到「' + sd.label + '」</button>';
      else cta = '<span class="ska-eq"><i></i>当前背包已装配</span>';
      cta += '<span class="ska-sp"></span>';
      cta += '<button type="button" class="ska-btn line" data-ska-act="detail">机制说明</button>';
    }
    return head +
      '<div class="ska-stage-canvas"><canvas data-preview="' + esc(id) + '" data-anchors="0"></canvas></div>' +
      mid +
      '<div class="ska-stage-cta">' + cta + '</div>';
  }
  function paintStage() {
    var st = $id('ska-stage');
    if (!st) return;
    st.innerHTML = stageHtml();
    paintPreviews(st);
  }
  function markPv() {
    if (!root) return;
    var els = root.querySelectorAll('[data-ska-cand]');
    for (var i = 0; i < els.length; i++) els[i].classList.toggle('pv', els[i].getAttribute('data-ska-cand') === previewId);
  }
  function drawerHtml() {
    var L = LO(), bag = activeBag(), eq = bag[activeSlot], ids = slotIds(activeSlot), sd = slotDef(activeSlot);
    var cands = ids.map(function (id, idx) {
      var wp = weaponOf(id);
      var locked = !!(wp && wp.kind === 'primary' && !L.isUnlocked(id));
      var reserved = reservedOf(id);
      var pending = pendingOf(id);
      var eqC = id === eq;
      var cost = locked ? L.unlockCost(id) : 0;
      var st = eqC ? '<span class="ska-cand-st eqst"><span class="bar"></span>EQUIPPED</span>'
        : locked ? '<span class="ska-cand-st"><span class="ska-lock-ico"></span>' + cost + '</span>'
          : pending ? '<span class="ska-cand-st">待接入</span>'
            : reserved ? '<span class="ska-cand-st">草案</span>' : '';
      return '<button type="button" class="ska-cand' + (eqC ? ' eq' : '') + (locked ? ' locked' : '') + (reserved || pending ? ' reserved' : '') + '" data-ska-cand="' + esc(id) + '">' +
        '<span class="ska-cand-key">' + pad2(idx + 1) + '</span>' +
        '<span class="ska-cand-thumb"><canvas class="ska-thumb" data-thumb="' + esc(id) + '"></canvas></span>' +
        '<span class="ska-cand-body"><b>' + esc(nameOf(id)) + '</b><small>' + esc(statLine(id)) + '</small></span>' +
        st + '</button>';
    }).join('');
    var note = notice || '悬停预览并对比 · 点击装备 / 解锁';
    return '<div class="ska-drawer-h"><span>' + sd.label + '</span><em>' + sd.en + '</em></div>' +
      '<div class="ska-cands">' + cands + '</div>' +
      '<div class="ska-drawer-f' + (noticeCls ? ' ' + noticeCls : '') + '" id="ska-note">' + esc(note) + '</div>';
  }
  function slotCardHtml(sd) {
    var bag = activeBag(), id = bag[sd.f], on = activeSlot === sd.f;
    return '<button type="button" class="ska-slot' + (on ? ' on' : '') + '" data-ska-slotpick="' + sd.f + '">' +
      '<span class="ska-slot-key">' + sd.key + '</span>' +
      '<span class="ska-slot-thumb"><canvas class="ska-thumb" data-thumb="' + esc(id) + '"></canvas></span>' +
      '<span class="ska-slot-body"><span class="ska-slot-k">' + sd.label + '</span><b>' + esc(nameOf(id)) + '</b><small>' + esc(statLine(id)) + '</small></span>' +
      '</button>';
  }
  function renderBag() {
    var pane = $id('ska-pane-bag');
    if (!pane) return;
    var L = LO(), n = L.bagCount(), activeIdx = L.getActiveBagIndex();
    selBag = Math.max(0, Math.min(n - 1, selBag | 0));
    if (slotIds(activeSlot).indexOf(activeBag()[activeSlot]) < 0) activeSlot = 'primary';
    if (previewId && slotIds(activeSlot).indexOf(previewId) < 0) previewId = null;
    var psels = '';
    for (var i = 0; i < n; i++) {
      var b = L.getBag(i);
      psels += '<button type="button" class="ska-psel' + (i === selBag ? ' on' : '') + '" data-ska-bagsel="' + i + '" title="' +
        esc(nameOf(b.primary) + ' · ' + nameOf(b.secondary) + ' · ' + nameOf(b.lethal) + ' / ' + nameOf(b.tactical)) + '">' +
        '<b>' + pad2(i + 1) + '</b>' + (i === activeIdx ? '<em>出战</em>' : '') + '</button>';
    }
    pane.innerHTML = '<div class="ska-bag">' +
      '<div class="ska-presets"><span class="ska-presets-k">预设背包</span><div class="ska-pselist">' + psels + '</div>' +
        '<div class="ska-presets-r">' + (selBag === activeIdx ? '<span class="ska-eq"><i></i>当前出战</span>'
          : '<button type="button" class="ska-btn line" data-ska-setactive="' + selBag + '">设为出战背包</button>') + '</div></div>' +
      '<section class="ska-stage" id="ska-stage">' + stageHtml() + '</section>' +
      '<aside class="ska-drawer">' + drawerHtml() + '</aside>' +
      '<div class="ska-slots">' + SLOT_DEFS.map(slotCardHtml).join('') + '</div>' +
      '</div>';
    paintPreviews(pane);
    paintThumbs(pane);
    refreshMerit();
  }
  function setNote(msg, cls) {
    notice = msg || ''; noticeCls = cls || '';
    var el = $id('ska-note');
    if (el) { el.textContent = notice || '悬停预览并对比 · 点击装备 / 解锁'; el.className = 'ska-drawer-f' + (noticeCls ? ' ' + noticeCls : ''); }
  }
  function pickCandidate(id) {
    var L = LO(), bag = activeBag();
    if (id === bag[activeSlot]) { previewId = null; notice = ''; noticeCls = ''; renderBag(); return; }
    var wp = weaponOf(id);
    if (!wp) {
      if (pendingOf(id)) {
        previewId = id; markPv(); paintStage();
        setNote('「' + nameOf(id) + '」局内暂未开放（引擎已就绪），暂不可装配', 'warn');
        return;
      }
      var rg = L.setBagField(selBag, activeSlot, id);
      notice = rg.ok ? ('已装配「' + nameOf(id) + '」') : (rg.reason === 'pending' ? '该道具局内暂未开放，暂不可装配' : '该道具无法装配'); noticeCls = '';
      previewId = null; renderBag(); return;
    }
    if (reservedOf(id)) {
      previewId = id; markPv(); paintStage();
      setNote('「' + nameOf(id) + '」为草案搁置，仅靶场可试射', 'warn');
      return;
    }
    if (wp.kind === 'primary' && !L.isUnlocked(id)) {
      var c = L.canUnlock(id);
      if (!c.ok) {
        previewId = id; markPv(); paintStage();
        setNote('功勋不足：还需 ' + Math.max(0, (c.need || 0) - (c.merit || 0)) + ' 功勋', 'warn');
        return;
      }
      L.unlockWeapon(id);
      L.setBagField(selBag, activeSlot, id);
      notice = '已解锁并装备「' + nameOf(id) + '」'; noticeCls = ''; previewId = null; renderBag(); return;
    }
    var r = L.setBagField(selBag, activeSlot, id);
    notice = r.ok ? ('已装备「' + nameOf(id) + '」到背包 ' + pad2(selBag + 1)) : '当前背包无法装备该物品';
    noticeCls = r.ok ? '' : 'warn';
    previewId = null; renderBag();
  }
  function doAct(act) {
    var id = stageTargetId();
    if (act === 'detail') { modalOpen = true; modalPaint(); return; }
    if (act === 'equip' || act === 'unlock') pickCandidate(id);
  }

  /* ================= 02 实弹靶场 ================= */
  function bestDist(id) { return BEST_DIST[id] || 12; }
  function rangeCtaHtml() {
    var L = LO(), w = WECON(), prim = w.primaries || {}, bag = L.getActiveBag();
    var id = rangeId;
    if (prim[id]) {
      if (!L.isUnlocked(id)) return '<button type="button" class="ska-btn cta" data-ska-cta="unlock">解锁并装备 · ' + L.unlockCost(id) + ' 功勋</button>';
      if (bag.primary !== id) return '<button type="button" class="ska-btn cta" data-ska-cta="equip">装备到当前背包</button>';
      return '<span class="ska-eq"><i></i>当前背包已装备</span>';
    }
    if (reservedOf(id)) return '<span class="ska-lockinfo">草案搁置 · 仅靶场试用</span>';
    if (bag.secondary !== id) return '<button type="button" class="ska-btn cta" data-ska-cta="equip">装备到当前背包</button>';
    return '<span class="ska-eq"><i></i>当前背包已装备</span>';
  }
  function renderRange() {
    var pane = $id('ska-pane-range');
    if (!pane) return;
    var L = LO(), w = WECON(), prim = w.primaries || {}, sec = w.secondaries || {};
    if (!prim[rangeId] && !sec[rangeId]) rangeId = L.getActiveBag().primary || 'rifle';
    var wbtns = L.primaryOrder().map(function (id) {
      var p = prim[id] || {};
      return '<button type="button" class="ska-wbtn' + (id === rangeId ? ' on' : '') + (L.isUnlocked(id) ? '' : ' lock') + '" data-ska-rweapon="' + esc(id) + '">' + esc(p.name || id) + '</button>';
    }).join('');
    var so = (w.secondaryOrder && w.secondaryOrder.length) ? w.secondaryOrder : ['pistol'];
    var sbtns = so.filter(function (id) { return !!sec[id]; }).map(function (id) {
      var s = sec[id] || {};
      return '<button type="button" class="ska-wbtn' + (id === rangeId ? ' on' : '') + (s.status === 'reserved' ? ' lock' : '') + '" data-ska-rweapon="' + esc(id) + '">' +
        esc(s.name || id) + (s.status === 'reserved' ? '<em>草案</em>' : '') + '</button>';
    }).join('');
    function tgl(f, label) { return '<button type="button" class="ska-wbtn' + (rangeOpts[f] ? ' on' : '') + '" data-ska-rtoggle="' + f + '">' + label + '</button>'; }
    function hud(l, id) { return '<span><em>' + l + '</em><b id="' + id + '">—</b></span>'; }
    pane.innerHTML = '<div class="ska-range">' +
      '<div class="ska-rtool">' +
        '<div class="ska-rgroup"><span>主武器</span>' + wbtns + '</div>' +
        '<div class="ska-rsep"></div>' +
        '<div class="ska-rgroup"><span>副武器</span>' + sbtns + '</div>' +
        '<div class="ska-rsep"></div>' +
        '<div class="ska-rgroup">' + tgl('ads', 'ADS 开镜') + tgl('moving', '横移靶') + tgl('shield', '护盾靶') +
          '<button type="button" class="ska-wbtn" data-ska-rreset="1">重置</button></div>' +
        '<div class="ska-ctawrap">' + (rangeMsg ? '<span class="ska-rmsg">' + esc(rangeMsg) + '</span>' : '') + rangeCtaHtml() + '</div>' +
      '</div>' +
      '<div class="ska-rstage"><canvas id="ska-range-canvas" class="ska-range-canvas"></canvas>' +
        '<div class="ska-hud">' + hud('弹匣', 'ska-hud-mag') + hud('靶距', 'ska-hud-dist') + hud('实时散布', 'ska-hud-sc') +
          hud('TTK', 'ska-hud-ttk') + hud('DPS', 'ska-hud-dps') + hud('命中率', 'ska-hud-hit') + '</div>' +
      '</div>' +
    '</div>';
    mountRange();
    refreshMerit();
  }
  function destroyRange() {
    if (rangeCtl) { rangeCtl.destroy(); rangeCtl = null; }
    if (rangeHudRaf) {
      if (global.cancelAnimationFrame) global.cancelAnimationFrame(rangeHudRaf);
      else clearTimeout(rangeHudRaf);
      rangeHudRaf = 0;
    }
  }
  function mountRange() {
    destroyRange();
    var cv = $id('ska-range-canvas');
    if (!cv || !global.SKArmoryRange) return;
    rangeCtl = global.SKArmoryRange.mount(cv);
    if (!rangeCtl) return;
    rangeCtl.setWeapon(rangeId);
    rangeCtl.setAds(rangeOpts.ads);
    rangeCtl.setDistance(rangeOpts.dist);
    if (rangeOpts.moving) rangeCtl.setMoving(true);
    if (rangeOpts.shield) rangeCtl.setShield(true);
    startHud();
  }
  function updateHud() {
    if (!rangeCtl) return;
    var st = rangeCtl.stateOf();
    if (!st || !st.spec) return;
    var sp = st.spec, el;
    el = $id('ska-hud-mag');
    if (el) el.textContent = st.reloadT > 0 ? ('换弹 ' + st.reloadT.toFixed(1) + 's') : (st.mag + ' / ∞');
    el = $id('ska-hud-dist');
    if (el) {
      var d = st.dist, fo = falloffOf(sp, d), inR = d <= (sp.maxDist || 20);
      el.textContent = d + 'm · ' + (inR ? ('×' + (Math.round(fo.ratio * 100) / 100)) : '超程');
    }
    el = $id('ska-hud-sc');
    if (el) el.textContent = (st.scatter * (st.ads ? (sp.adsSpreadMul || 1) : 1)).toFixed(4);
    el = $id('ska-hud-ttk');
    if (el) el.textContent = st.shieldOn ? ('破盾 ' + (st.shieldBreakT ? st.shieldBreakT.toFixed(2) + 's' : '—')) : (st.ttk != null ? st.ttk.toFixed(2) + 's' : '—');
    el = $id('ska-hud-dps');
    if (el) el.textContent = (st.shots > 0 && st.firstShotT != null) ? String(Math.round(st.dmgTotal / Math.max(0.05, st.t - st.firstShotT))) : '—';
    el = $id('ska-hud-hit');
    if (el) {
      var maxHits = st.shots * Math.max(1, sp.pelletCount || 1);
      el.textContent = st.shots > 0 ? (Math.min(100, Math.round(st.hits / maxHits * 100)) + '%') : '—';
    }
  }
  function startHud() {
    if (rangeHudRaf) return;
    var raf = global.requestAnimationFrame ? function (fn) { return global.requestAnimationFrame(fn); } : function (fn) { return setTimeout(fn, 33); };
    var tick = function () {
      rangeHudRaf = 0;
      if (!openFlag || tab !== 'range' || !rangeCtl) return;
      updateHud();
      rangeHudRaf = raf(tick);
    };
    rangeHudRaf = raf(tick);
  }
  function setRangeWeapon(id) {
    if (!weaponOf(id)) return;
    rangeId = id;
    rangeOpts.dist = bestDist(id);
    rangeOpts.moving = false;
    rangeMsg = '';
    renderRange();
  }
  function rangeAct(kind) {
    var L = LO(), id = rangeId, msg = '';
    if (kind === 'unlock') {
      var u = L.unlockWeapon(id);
      if (!u.ok) msg = '功勋不足：还需 ' + Math.max(0, (u.need || 0) - (u.merit || 0)) + ' 功勋';
      else { L.setBagField(L.getActiveBagIndex(), 'primary', id); msg = '已解锁并装备「' + nameOf(id) + '」'; }
    } else if (kind === 'equip') {
      var wp = weaponOf(id);
      var r = wp ? L.setBagField(L.getActiveBagIndex(), wp.kind, id) : { ok: false };
      msg = r.ok ? ('已装备「' + nameOf(id) + '」到当前背包') : '';
    }
    rangeMsg = msg;
    renderRange();
  }

  /* ================= 路由 / 事件 ================= */
  function switchTab(t) {
    if (t === 'weapons' || t === 'bags') t = 'bag';
    tab = t === 'range' ? 'range' : 'bag';
    var bagPane = $id('ska-pane-bag'), rangePane = $id('ska-pane-range');
    if (bagPane) bagPane.classList.toggle('hide', tab !== 'bag');
    if (rangePane) rangePane.classList.toggle('hide', tab !== 'range');
    if (root) {
      var tabs = root.querySelectorAll('[data-ska-tab]');
      for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('on', tabs[i].getAttribute('data-ska-tab') === tab);
    }
    if (tab !== 'range') { destroyRange(); rangeMsg = ''; }
    if (tab === 'bag') renderBag(); else renderRange();
    refreshMerit();
  }
  function onClick(e) {
    var sel = '[data-ska-tab],[data-ska-close],[data-ska-bagsel],[data-ska-setactive],[data-ska-slotpick],[data-ska-cand],' +
      '[data-ska-act],[data-ska-try],[data-ska-modal],[data-ska-modalback],[data-ska-rweapon],[data-ska-rtoggle],[data-ska-rreset],[data-ska-cta]';
    var t = e.target && e.target.closest ? e.target.closest(sel) : null;
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-ska-modal')) { modalOpen = t.getAttribute('data-ska-modal') === '1'; modalPaint(); return; }
    if (t.hasAttribute('data-ska-modalback')) {
      if (e.target && e.target.closest && e.target.closest('[data-ska-modalpanel]')) return;
      modalOpen = false; modalPaint(); return;
    }
    if (t.hasAttribute('data-ska-close')) { close(); return; }
    if (t.hasAttribute('data-ska-tab')) { switchTab(t.getAttribute('data-ska-tab')); return; }
    if (t.hasAttribute('data-ska-bagsel')) { selBag = +t.getAttribute('data-ska-bagsel'); previewId = null; notice = ''; noticeCls = ''; renderBag(); return; }
    if (t.hasAttribute('data-ska-setactive')) {
      LO().setActiveBag(selBag); notice = '背包 ' + pad2(selBag + 1) + ' 已设为出战'; noticeCls = ''; renderBag(); return;
    }
    if (t.hasAttribute('data-ska-slotpick')) { activeSlot = t.getAttribute('data-ska-slotpick'); previewId = null; notice = ''; noticeCls = ''; renderBag(); return; }
    if (t.hasAttribute('data-ska-cand')) { pickCandidate(t.getAttribute('data-ska-cand')); return; }
    if (t.hasAttribute('data-ska-act')) { doAct(t.getAttribute('data-ska-act')); return; }
    if (t.hasAttribute('data-ska-try')) {
      rangeId = t.getAttribute('data-ska-try'); rangeOpts.dist = bestDist(rangeId); rangeOpts.moving = false; rangeMsg = '';
      modalOpen = false; modalPaint(); switchTab('range'); return;
    }
    if (t.hasAttribute('data-ska-rweapon')) { setRangeWeapon(t.getAttribute('data-ska-rweapon')); return; }
    if (t.hasAttribute('data-ska-rtoggle')) {
      var f = t.getAttribute('data-ska-rtoggle');
      rangeOpts[f] = !rangeOpts[f];
      if (f === 'moving' && rangeOpts.moving) rangeOpts.shield = false;
      if (f === 'shield' && rangeOpts.shield) rangeOpts.moving = false;
      rangeMsg = '';
      renderRange(); return;
    }
    if (t.hasAttribute('data-ska-rreset')) { if (rangeCtl) rangeCtl.reset(); return; }
    if (t.hasAttribute('data-ska-cta')) { rangeAct(t.getAttribute('data-ska-cta')); return; }
  }
  function candOf(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-ska-cand]') : null;
    return t && !t.disabled ? t : null;
  }
  function onHover(e) {
    if (tab !== 'bag') return;
    var t = candOf(e);
    if (!t) return;
    var id = t.getAttribute('data-ska-cand');
    if (previewId === id) return;
    previewId = id; markPv(); paintStage();
  }
  function onHoverOut(e) {
    if (tab !== 'bag') return;
    var t = candOf(e);
    if (!t) return;
    var to = e.relatedTarget;
    if (to && t.contains(to)) return;
    if (to && to.closest && to.closest('[data-ska-cand]')) return;
    if (previewId !== null) { previewId = null; markPv(); paintStage(); }
  }
  function onKeyCapture(e) {
    if (!openFlag) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'escape' || e.code === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (e.type !== 'keydown') return;
      if (modalOpen) { modalOpen = false; modalPaint(); } else close();
      return;
    }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (k && e.type === 'keydown') e.stopPropagation();
  }
  function onResize() {
    if (!openFlag) return;
    paintPreviews(root);
    paintThumbs(root);
  }

  function open(t) {
    ensureRoot();
    openFlag = true;
    selBag = LO().getActiveBagIndex();
    previewId = null; notice = ''; noticeCls = ''; modalOpen = false; modalPaint();
    root.classList.remove('hide');
    document.documentElement.classList.add('ska-lock');
    document.addEventListener('keydown', onKeyCapture, true);
    document.addEventListener('keyup', onKeyCapture, true);
    global.addEventListener('resize', onResize);
    if (global.SKWeaponArt) {
      if (!open._hooked && typeof global.SKWeaponArt.onImageReady === 'function') {
        open._hooked = true;
        global.SKWeaponArt.onImageReady(function () {
          if (openFlag && tab === 'bag') { paintStage(); paintThumbs(root); }
        });
      }
      if (typeof global.SKWeaponArt.getImage === 'function') {
        var ids = global.SKWeaponArt.ORDER || [];
        for (var i = 0; i < ids.length; i++) { try { global.SKWeaponArt.getImage(ids[i]); } catch (_) {} }
      }
      if (typeof global.SKWeaponArt.getMuzzleSheet === 'function') { try { global.SKWeaponArt.getMuzzleSheet(); } catch (_) {} }
    }
    switchTab(t || tab);
  }
  function close() {
    if (!root) return;
    openFlag = false;
    modalOpen = false; modalPaint();
    destroyRange();
    root.classList.add('hide');
    document.documentElement.classList.remove('ska-lock');
    document.removeEventListener('keydown', onKeyCapture, true);
    document.removeEventListener('keyup', onKeyCapture, true);
    global.removeEventListener('resize', onResize);
  }
  function toggle() { if (openFlag) close(); else open(); }
  function isOpen() { return openFlag; }
  function setTab(t) { if (openFlag) switchTab(t); else tab = (t === 'range') ? 'range' : 'bag'; }

  global.SKArmory = Object.freeze({ open: open, close: close, toggle: toggle, isOpen: isOpen, setTab: setTab });
})(typeof window !== 'undefined' ? window : globalThis);

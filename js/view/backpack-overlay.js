/* =============================================================
 * SKBackpackOverlay · V4.7 局内全屏 B 键战备背包（100vw × 100vh）
 * -------------------------------------------------------------
 * 真源：SKLoadout（5 格背包 / activeBag）、SKSanity.WEAPON_ECON / ITEM_SLOTS；
 * 规则：仅按 B 主动打开（阵亡倒计时期间也不自动弹出）；阵亡倒计时切包 → 复活生效；
 *       复活保护期且未开火 → 立即生效；正常交战切包 → 只标记「下次复活生效」；
 * 视觉：哑光炭黑 --n-950 / --n-850 / --n-750，1px 细框，0–2px 直角，
 *       唯一强调色哑光沙 --sand（选中左竖条 + 保护期状态），差值绿 --green / 红 --red。
 * 对外：window.SKBackpackOverlay
 * ============================================================= */
(function (global) {
  'use strict';

  var open = false;
  var lastCtx = null;
  var rootEl = null;
  var styleDone = false;
  var prevDead = false;
  var hoverIdx = null;
  var lastSig = '';
  var lastFootMode = '';
  var PRESETS = ['均衡突击', '爆破控线', '护送压制', '近点破门', '生化守点'];

  function pad2(n) { return n < 10 ? ('0' + n) : String(n); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function S() { return global.SKSanity || {}; }
  function primaries() { var e = S().WEAPON_ECON || {}; return e.primaries || {}; }
  function secondaries() { var e = S().WEAPON_ECON || {}; return e.secondaries || {}; }
  function loadout() { return global.SKLoadout || null; }

  function weaponName(id) {
    var p = primaries()[id] || secondaries()[id] || null;
    return (p && (p.shortName || p.name)) || id || '—';
  }
  function weaponFullName(id) {
    var p = primaries()[id] || secondaries()[id] || null;
    return (p && (p.name || p.shortName)) || id || '—';
  }
  function itemLabel(id) {
    var L = loadout();
    if (L && typeof L.itemLabel === 'function') return L.itemLabel(id);
    var it = S().ITEM_SLOTS || {};
    var r = (it.lethals && it.lethals[id]) || (it.tacticals && it.tacticals[id]) || null;
    return (r && (r.shortName || r.name)) || id || '—';
  }
  function meOf(G) { return (G && G.me) ? G.me : null; }

  function canUse(G) {
    if (!G || G.spectMode || G.over || !G.me) return false;
    var econ = global.SKWeaponEcon;
    if (!econ || typeof econ.isRifleMode !== 'function' || !econ.isRifleMode(G)) return false;
    var me = G.me;
    if (G.brawlMode && !G.bioMode && me.alien) return false;
    if (G.bioMode && me.alien) return false;
    if (G.extMode === 'escort' && me._isVip) return false;
    return true;
  }

  function deadCountdown(me) {
    if (!me) return 0;
    if (me.alive && !me.downed) return 0;
    var sec = 0;
    if ((me._respawnT || 0) > 0) sec = Math.max(sec, me._respawnT);
    if ((me._brawlRespawnT || 0) > 0 && (me._brawlRevivesLeft | 0) > 0) sec = Math.max(sec, me._brawlRespawnT);
    return sec;
  }
  function protectRemain(me) {
    if (!me || !me.alive || me.downed) return 0;
    return Math.max(me._respawnProtectT || 0, me._extInvulnT || 0, me._brawlInvulnT || 0);
  }
  function timingOf(G) {
    var me = meOf(G);
    var dead = deadCountdown(me);
    if (dead > 0) return { mode: 'dead', sec: dead, label: '阵亡倒计时 ' + Math.ceil(dead) + 's · 复活生效' };
    var prot = protectRemain(me);
    if (prot > 0 && me._respawnNoFire !== false) return { mode: 'protection', sec: prot, label: '复活保护期 · 切换立即生效' };
    return { mode: 'combat', sec: 0, label: '交战中 · 下次复活生效' };
  }

  function assetOf(id, kind) {
    if (kind === 'primary' || kind === 'secondary') return 'assets/weapons/' + id + '.webp';
    if (id === 'grenade') return 'assets/grenade-sprite.webp';
    if (id === 'molotov') return 'assets/molotov-sprite.webp';
    if (id === 'smoke') return 'assets/smoke-sprite.webp';
    return '';
  }
  function bagThrow(bag) {
    if (bag.lethal === 'grenade' || bag.lethal === 'molotov' || bag.lethal === 'smoke') return bag.lethal;
    if (bag.tactical === 'smoke') return 'smoke';
    return 'grenade';
  }
  function rangeBandText(p) {
    var bs = Array.isArray(p && p.falloffBands) ? p.falloffBands : null;
    var parts = [];
    if (bs) {
      for (var i = 0; i < bs.length; i++) {
        var up = Number(bs[i] && bs[i].upTo);
        if (isFinite(up) && up > 0 && up < 9000) parts.push(String(up));
      }
    }
    var seg = parts.length ? (parts.join('/') + 'm 分段') : ('有效射程 ' + (p && p.maxDist || 0) + 'm');
    return (p && p.magMax || 0) + ' 发弹匣 · ' + seg;
  }
  function mechanism(id, kind) {
    if (kind === 'primary') { var p = primaries()[id] || {}; return p.role || '均衡火力'; }
    if (kind === 'secondary') return ({ pistol: '高单发伤害 · 8 发弹匣', revolver: '0–8m 高伤重击 · 5 发弹匣' })[id] || '2 号位补枪';
    return ({
      grenade: '范围爆炸 · 可拆凝墙', molotov: '持续火区 · 封锁通道', smoke: '大范围遮蔽视野',
      tripmine: '引擎就绪 · 局内暂未开放', wall: '引擎就绪 · 局内暂未开放'
    })[id] || '战术道具';
  }

  /* ---------- 5 条性能细条（参考图：左标签 / 右数值 / 下方横条） ---------- */
  function statsOf(id) {
    var p = primaries()[id] || primaries().rifle || {};
    var pellets = Math.max(1, p.pelletCount || 1);
    return {
      dmg: (Number(p.dmg) || 0) * pellets,
      rof: 1 / Math.max(0.02, Number(p.fireInterval) || 0.125),
      mag: Number(p.magMax) || 0,
      rng: Number(p.maxDist) || 0,
      mob: 1 + (Number(p.moveSpeedDelta) || 0)
    };
  }
  function statRows(id, baseId) {
    var a = statsOf(id), b = statsOf(baseId);
    var defs = [
      { k: 'dmg', label: '单发伤害', fmt: function (v) { var p = primaries()[id] || {}; return (p.pelletCount || 1) > 1 ? (p.dmg + '×' + p.pelletCount) : String(v); } },
      { k: 'rof', label: '射速', fmt: function (v) { return v.toFixed(1) + '/s'; } },
      { k: 'mag', label: '弹匣', fmt: function (v) { return v + ' 发'; } },
      { k: 'rng', label: '有效射程', fmt: function (v) { return v + 'm'; } },
      { k: 'mob', label: '机动性', fmt: function (v) { return (v >= 1 ? '+' : '') + (v - 1).toFixed(1); } }
    ];
    var max = { dmg: 1, rof: 1, mag: 1, rng: 1, mob: 2 };
    Object.keys(primaries()).forEach(function (pid) {
      var s = statsOf(pid);
      max.dmg = Math.max(max.dmg, s.dmg); max.rof = Math.max(max.rof, s.rof);
      max.mag = Math.max(max.mag, s.mag); max.rng = Math.max(max.rng, s.rng);
      max.mob = Math.max(max.mob, s.mob);
    });
    return defs.map(function (d) {
      var av = a[d.k], bv = b[d.k];
      var w = Math.max(4, Math.min(100, Math.round(av / max[d.k] * 100)));
      var diff = av - bv;
      var eps = d.k === 'rof' ? 0.05 : (d.k === 'mob' ? 0.05 : 0.01);
      var cls = diff > eps ? 'up' : (diff < -eps ? 'down' : '');
      var txt = '';
      if (cls) {
        var dv = d.k === 'rof' ? diff.toFixed(1) : (d.k === 'mob' ? (diff >= 0 ? '+' : '') + diff.toFixed(1) : (diff > 0 ? '+' : '') + Math.round(diff));
        txt = (diff > 0 ? '▲ ' : '▼ ') + dv;
      }
      return { label: d.label, val: d.fmt(av), width: w, cls: cls, delta: txt };
    });
  }

  /* 样式已外置至 css/screens/backpack.css（由 index.html 统一加载），此处不再注入样式表 */
  function ensureStyle() {}

  function ensureDom() {
    if (typeof document === 'undefined') return null;
    var container = document.getElementById('v3-root') || document.body;
    if (!container) return null;
    if (!rootEl) rootEl = document.getElementById('sk-backpack');
    if (!rootEl) {
      rootEl = document.createElement('div');
      rootEl.id = 'sk-backpack';
      rootEl.className = 'hide';
      rootEl.setAttribute('role', 'dialog');
      rootEl.setAttribute('aria-modal', 'true');
      rootEl.setAttribute('aria-label', '战备背包');
      rootEl.innerHTML =
        '<div class="sk-bp-top"><div class="sk-bp-title">战备背包</div>' +
        '<div class="sk-bp-topright"><span class="sk-bp-state" id="sk-bp-state"></span><span class="sk-bp-sep">|</span>' +
        '<span class="sk-bp-back">[B / ESC] 返回战局</span></div></div>' +
        '<div class="sk-bp-main"><aside class="sk-bp-left" id="sk-bp-list"></aside>' +
        '<section class="sk-bp-right"><div class="sk-bp-stage" id="sk-bp-stage"></div>' +
        '<div class="sk-bp-slots" id="sk-bp-slots"></div></section></div>' +
        '<div class="sk-bp-foot" id="sk-bp-foot"></div>';
      rootEl.addEventListener('click', function (ev) {
        var card = ev.target && ev.target.closest ? ev.target.closest('.sk-bp-card') : null;
        if (!card) return;
        ev.preventDefault(); ev.stopPropagation();
        applyBag(parseInt(card.getAttribute('data-bag'), 10), true);
      });
      rootEl.addEventListener('mouseover', function (ev) {
        var card = ev.target && ev.target.closest ? ev.target.closest('.sk-bp-card') : null;
        if (!card) return;
        var idx = parseInt(card.getAttribute('data-bag'), 10);
        if (hoverIdx !== idx) { hoverIdx = idx; renderPreview(lastCtx && lastCtx.getG()); }
      });
      rootEl.addEventListener('mouseleave', function () {
        if (hoverIdx != null) { hoverIdx = null; renderPreview(lastCtx && lastCtx.getG()); }
      });
    }
    if (rootEl.parentNode !== container) container.appendChild(rootEl);
    return rootEl;
  }

  function ensureOpenDom() { ensureStyle(); return ensureDom(); }

  function listHtml(G) {
    var L = loadout(); if (!L) return '';
    var act = L.getActiveBagIndex();
    var n = Math.min(5, L.bagCount() | 0);
    var out = '';
    for (var i = 0; i < n; i++) {
      var bag = L.getBag(i) || {};
      var img = assetOf(bag.primary, 'primary');
      var isSel = (i === act);
      var sub = isSel ? '已装备' : (weaponName(bag.primary) + '·' + weaponName(bag.secondary) + '·' + itemLabel(bag.lethal) + '/' + itemLabel(bag.tactical));
      out += '<div class="sk-bp-card' + (isSel ? ' sel' : '') + '" data-bag="' + i + '">' +
        '<div class="sk-bp-cardmain"><div class="sk-bp-cardhead"><span class="sk-bp-num">' + pad2(i + 1) + '</span>' +
        '<span class="sk-bp-slash">/</span><span class="sk-bp-preset">' + esc(PRESETS[i] || ('方案 ' + pad2(i + 1))) + '</span></div>' +
        '<div class="sk-bp-sub">' + esc(sub) + '</div></div>' +
        '<div class="sk-bp-thumb"><img src="' + esc(img) + '" alt=""></div></div>';
    }
    return out;
  }

  function glyphSvg(id, kind) {
    if (kind === 'tactical') {
      if (id === 'wall') return '<svg viewBox="0 0 48 48"><path d="M8 12h32v24H8z"/><path d="M8 24h32M20 12v12M32 24v12"/></svg>';
      return '<svg viewBox="0 0 48 48"><rect x="16" y="20" width="16" height="20"/><path d="M20 20v-6h8v6M18 30h12"/></svg>';
    }
    if (id === 'tripmine') return '<svg viewBox="0 0 48 48"><circle cx="24" cy="26" r="12"/><circle cx="24" cy="26" r="4"/><path d="M12 40h24M24 8v10"/></svg>';
    return '<svg viewBox="0 0 48 48"><circle cx="24" cy="28" r="10"/><path d="M24 18v-5h7M20 28h8M18 10l4 4"/></svg>';
  }

  function slotCardHtml(bag, key, label, id, kind, hint, isDiff) {
    var art = assetOf(id, kind);
    var imgHtml = art
      ? '<img src="' + esc(art) + '" alt="">'
      : '<span class="sk-bp-slot-glyph">' + glyphSvg(id, kind) + '</span>';
    return '<div class="sk-bp-slot' + (isDiff ? ' diff' : '') + '">' +
      '<div class="sk-bp-slot-h"><span><span class="sk-kc">' + esc(key) + '</span> ' + esc(label) + '</span>' +
      (hint ? '<span class="sk-bp-keyitem"><span class="sk-kc">' + esc(hint) + '</span></span>' : '') + '</div>' +
      '<div class="sk-bp-slot-art">' + imgHtml + '</div>' +
      '<div class="sk-bp-slot-n">' + esc(kind === 'primary' || kind === 'secondary' ? weaponFullName(id) : itemLabel(id)) + '</div>' +
      '<div class="sk-bp-slot-d">' + esc(mechanism(id, kind)) + '</div></div>';
  }

  function renderPreview(G) {
    if (!G || !rootEl) return;
    var L = loadout(); if (!L) return;
    var actIdx = L.getActiveBagIndex();
    var idx = (hoverIdx != null && hoverIdx >= 0 && hoverIdx < Math.min(5, L.bagCount() | 0)) ? hoverIdx : actIdx;
    var bag = L.getBag(idx) || {};
    var baseBag = L.getBag(actIdx) || {};
    var stage = document.getElementById('sk-bp-stage');
    var slots = document.getElementById('sk-bp-slots');
    if (!stage || !slots) return;
    var p = primaries()[bag.primary] || {};
    var rows = statRows(bag.primary, baseBag.primary);
    var statHtml = rows.map(function (r) {
      return '<div class="sk-bp-stat"><div class="sk-bp-stat-top"><span class="sk-bp-stat-l">' + esc(r.label) + '</span>' +
        '<span class="sk-bp-stat-v">' + esc(r.val) + (r.delta ? '<em class="sk-bp-delta ' + r.cls + '">' + esc(r.delta) + '</em>' : '') + '</span></div>' +
        '<div class="sk-bp-bar"><i style="width:' + r.width + '%"></i></div></div>';
    }).join('');
    var tag = (idx === actIdx) ? '' : '<span class="sk-bp-art-tag">预览对比 · 当前背包 ' + pad2(actIdx + 1) + '（绿增 / 红减）</span>';
    stage.innerHTML =
      '<div class="sk-bp-art"><div class="sk-bp-art-img">' + tag +
      '<img src="' + esc(assetOf(bag.primary, 'primary')) + '" alt="' + esc(weaponFullName(bag.primary)) + '"></div>' +
      '<div class="sk-bp-art-name"><b>' + esc(weaponFullName(bag.primary)) + '</b>' +
      '<span>' + esc(rangeBandText(p)) + '</span></div></div>' +
      '<div class="sk-bp-stats">' + statHtml + '</div>';
    var same = idx === actIdx;
    slots.innerHTML =
      slotCardHtml(bag, '1', '主武器', bag.primary, 'primary', '', !same && bag.primary !== baseBag.primary) +
      slotCardHtml(bag, '2', '副武器', bag.secondary, 'secondary', '', !same && bag.secondary !== baseBag.secondary) +
      slotCardHtml(bag, '3', '伤害道具', bag.lethal, 'lethal', 'X', !same && bag.lethal !== baseBag.lethal) +
      slotCardHtml(bag, '4', '战术道具', bag.tactical, 'tactical', 'C', !same && bag.tactical !== baseBag.tactical);
  }

  function renderFoot(timing) {
    var foot = document.getElementById('sk-bp-foot');
    if (!foot) return;
    var main = timing.mode === 'dead'
      ? '<span class="sk-bp-keyitem"><span class="sk-kc">1–5</span> 切换下局背包</span>'
      : '<span class="sk-bp-keyitem"><span class="sk-kc">1–5</span> 快捷选包</span>';
    foot.innerHTML = '<div class="sk-bp-keys">' + main +
      '<span class="sk-bp-keyitem"><span class="sk-kc">点击 / Enter</span> 应用并关闭</span>' +
      '<span class="sk-bp-keyitem"><span class="sk-kc">B / ESC</span> 返回战局</span></div>';
  }

  function updateStatus(G, timing) {
    var el = document.getElementById('sk-bp-state');
    if (!el) return;
    var L = loadout();
    var plan = (L && typeof L.getActiveBagIndex === 'function') ? ('方案 ' + pad2(L.getActiveBagIndex() + 1)) : '';
    var txt = plan ? (plan + ' ｜ ' + timing.label) : timing.label;
    if (el.textContent !== txt) el.textContent = txt;
    el.classList.toggle('is-combat', timing.mode === 'combat');
  }

  function renderOpen(G) {
    if (!ensureOpenDom()) return;
    var L = loadout(); if (!L) return;
    lastSig = bagSig(G);
    hoverIdx = null;
    rootEl.classList.remove('hide');
    if (!document.getElementById('sk-bp-list')) return;
    document.getElementById('sk-bp-list').innerHTML = listHtml(G);
    renderPreview(G);
    var timing = timingOf(G);
    renderFoot(timing);
    lastFootMode = timing.mode;
    updateStatus(G, timing);
  }

  function bagSig(G) {
    var L = loadout(); if (!L) return '';
    try {
      return JSON.stringify({ a: L.getActiveBagIndex(), b: L.getBag(0), c: L.getBag(1), d: L.getBag(2), e: L.getBag(3), f: L.getBag(4), m: G.extMode || '' });
    } catch (_) { return String(L.getActiveBagIndex()); }
  }

  function switchThrowToBag(G, me, bag) {
    var want = bagThrow(bag);
    me._wantThrowType = want;
    if (G.extMode === 'control' || G.extMode === 'demolition') {
      me._nadeCharge = null;
      /* V4.7 补充：复活时按背包各持 1 件伤害道具与战术道具（而非只带单一种类） */
      if (global.SKWeaponEcon && typeof SKWeaponEcon.initBagThrowables === 'function') {
        SKWeaponEcon.initBagThrowables(G, me, { throwType: want });
      } else {
        var lethal = bag.lethal || 'grenade';
        var tact = bag.tactical || 'smoke';
        me._throwBag = { grenade: 0, molotov: 0, smoke: 0, tripmine: 0, wall: 0 };
        me._throwBag[lethal] = 1;
        me._throwBag[tact] = 1;
        me._throwType = me._throwBag[want] > 0 ? want : lethal;
        me._ctrlNades = me._throwBag[me._throwType] | 0;
        me._nadeAmmo = (me._throwBag[lethal] | 0) + (me._throwBag[tact] | 0);
      }
    }
    if (me._activeSlot >= 3 && me._activeSlot <= 5) me._activeSlot = 1;
  }

  function applyBag(idx, closeAfter) {
    var ctx = lastCtx;
    var G = (ctx && typeof ctx.getG === 'function') ? ctx.getG() : null;
    if (!G || !canUse(G)) return false;
    var L = loadout(); if (!L || typeof L.setActiveBag !== 'function') return false;
    var n = Math.min(5, L.bagCount() | 0);
    if (!(idx >= 0 && idx < n)) return false;
    var me = G.me;
    var timing = timingOf(G);
    var chosen = L.setActiveBag(idx);
    var bag = L.getBag(chosen) || {};
    if (me) {
      if (timing.mode === 'protection') {
        /* 保护期且未开火：立即按新背包重刷，保留积分与已购护甲（合规即时切包） */
        if (global.SKWeaponEcon && typeof SKWeaponEcon.initAgent === 'function') {
          SKWeaponEcon.initAgent(G, me, { resetCredits: false, resetArmor: false });
        }
        switchThrowToBag(G, me, bag);
        if (ctx && typeof ctx.toast === 'function') ctx.toast('已切换至背包 0' + (chosen + 1) + '（立即生效）');
      } else if (timing.mode === 'dead') {
        /* 阵亡倒计时：只记入背包与预约投掷物，复活时由 initAgent 统一生效 */
        me._wantThrowType = bagThrow(bag);
        if (ctx && typeof ctx.toast === 'function') ctx.toast('已切换至背包 0' + (chosen + 1) + '（复活生效）');
      } else {
        /* 正常交战：标记下次复活生效，严禁回满弹匣 */
        me._wantThrowType = bagThrow(bag);
        if (ctx && typeof ctx.toast === 'function') ctx.toast('已标记：下次复活生效（背包 0' + (chosen + 1) + '）');
      }
    }
    hoverIdx = null;
    if (open) {
      if (rootEl && document.getElementById('sk-bp-list')) document.getElementById('sk-bp-list').innerHTML = listHtml(G);
      renderPreview(G);
      var tm = timingOf(G);
      renderFoot(tm);
      updateStatus(G, tm);
    }
    if (closeAfter) close();
    return true;
  }

  function show(G) {
    if (!canUse(G)) return false;
    G._fireHeld = false;
    G._adsHeld = false;
    if (G.me) { G.me._ads = false; G.me._nadeCharge = null; }
    open = true;
    hoverIdx = null;
    renderOpen(G);
    return true;
  }
  function hide() {
    open = false;
    hoverIdx = null;
    if (rootEl) rootEl.classList.add('hide');
  }
  function close() { hide(); }
  function toggle(G) {
    if (open) { close(); return false; }
    return show(G);
  }

  function sync(ctx, G) {
    if (ctx) lastCtx = ctx;
    if (typeof document === 'undefined') return;
    if (!G || !canUse(G)) {
      if (open) hide();
      prevDead = false;
      return;
    }
    var me = G.me;
    /* V4.7 修订：阵亡复活倒计时不再自动弹出背包，只有玩家主动按 B 才打开（prevDead 仅保留状态跟踪） */
    prevDead = deadCountdown(me) > 0;
    if (!open) return;
    ensureOpenDom();
    if (!rootEl) return;
    rootEl.classList.remove('hide');
    var timing = timingOf(G);
    updateStatus(G, timing);
    if (timing.mode !== lastFootMode) { lastFootMode = timing.mode; renderFoot(timing); }
    var sig = bagSig(G);
    if (sig !== lastSig) {
      lastSig = sig;
      if (document.getElementById('sk-bp-list')) document.getElementById('sk-bp-list').innerHTML = listHtml(G);
      renderPreview(G);
    }
  }

  global.SKBackpackOverlay = {
    sync: sync,
    open: show,
    close: close,
    toggle: toggle,
    isOpen: function () { return open; },
    canUse: canUse,
    timingOf: timingOf,
    switchBag: function (idx, closeAfter) { return applyBag(idx, closeAfter !== false); },
    dynamicSwitch: function (idx) { return applyBag(idx, false); },
    confirm: function () {
      if (!open) return false;
      var G = (lastCtx && typeof lastCtx.getG === 'function') ? lastCtx.getG() : null;
      if (!G) return false;
      var L = loadout(); if (!L) return false;
      var idx = (hoverIdx != null) ? hoverIdx : L.getActiveBagIndex();
      return applyBag(idx, true);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* =============================================================
 * SKPickups · 地面拾取物引擎（P0 可复用基础层）
 * -------------------------------------------------------------
 * 职责：管理弹药/医疗/遗物/电池/任务物件等世界拾取物的生成、TTL
 *       生命周期、触碰拾取回调与回收，以及工业风图标渲染。
 * 依赖：可选调用 window.SKModeUtils（独立加载零副作用）。
 * 对外：window.SKPickups = { spawn, tick, draw }
 * ============================================================= */
(function (global) {
  'use strict';

  var _seq = 0;

  var KIND_DEFAULTS = {
    ammo:    { label: '弹药', color: SKPal.sand },
    med:     { label: '医疗', color: SKPal.green },
    relic:   { label: '遗物', color: SKPal.n150 },
    battery: { label: '电池', color: SKPal.n200 },
    quest:   { label: '物件', color: SKPal.sand },
    supply:  { label: '补给', color: SKPal.n250 }
  };

  function _isAlive(a) {
    return !!(a && a.alive !== false && !a.downed && !a.detained && !a.ghost &&
      Number.isFinite(a.x) && Number.isFinite(a.y));
  }

  function spawn(cfg) {
    var c = cfg || {};
    var kind = c.kind ? String(c.kind) : 'supply';
    var def = KIND_DEFAULTS[kind] || KIND_DEFAULTS.supply;
    var ttl = (c.ttl != null && Number.isFinite(Number(c.ttl))) ? Number(c.ttl) : Infinity;
    return {
      id: c.id != null ? String(c.id) : ('pk_' + (++_seq)),
      kind: kind,
      x: Number(c.x) || 0,
      y: Number(c.y) || 0,
      r: Math.max(0.1, Number(c.r != null ? c.r : c.radius) || 1.1),
      label: c.label != null ? String(c.label) : def.label,
      color: c.color || def.color,
      ttl: ttl,
      maxTtl: ttl,
      active: c.active !== false,
      payload: c.payload !== undefined ? c.payload : null,
      phase: c.phase != null ? Number(c.phase) : (Math.random() * Math.PI * 2),
      filter: typeof c.filter === 'function' ? c.filter : null,
      meta: c.meta != null ? c.meta : null
    };
  }

  function tick(list, agents, dt, onPick, opts) {
    if (!Array.isArray(list)) return list;
    var ags = Array.isArray(agents) ? agents : [];
    var step = Math.max(0, Number(dt) || 0);
    var pickFn = typeof onPick === 'function' ? onPick : (onPick && typeof onPick.onPick === 'function' ? onPick.onPick : null);
    var filterFn = (opts && typeof opts.filter === 'function')
      ? opts.filter
      : (onPick && typeof onPick.filter === 'function' ? onPick.filter : null);

    var writeIdx = 0;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.active) continue;

      item.phase = ((item.phase || 0) + step * 3.0) % (Math.PI * 2);

      if (Number.isFinite(item.ttl)) {
        item.ttl -= step;
        if (item.ttl <= 0) {
          item.ttl = 0;
          item.active = false;
          continue;
        }
      }

      var rad = Math.max(0.1, Number(item.r) || 1.1);
      for (var ai = 0; ai < ags.length; ai++) {
        var a = ags[ai];
        if (!_isAlive(a)) continue;
        if (item.filter && !item.filter(a, item)) continue;
        if (filterFn && !filterFn(a, item)) continue;
        if (Math.hypot(a.x - item.x, a.y - item.y) <= rad) {
          var res = pickFn ? pickFn(a, item) : true;
          if (res !== false) {
            item.active = false;
            item.pickedBy = a;
            break;
          }
        }
      }

      if (item.active) {
        list[writeIdx++] = item;
      }
    }
    list.length = writeIdx;
    return list;
  }

  function _drawGlyph(ctx, kind, px, py, size, col) {
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.6;
    if (kind === 'med') {
      var arm = size * 0.55;
      var thk = Math.max(2, size * 0.24);
      ctx.fillRect(px - arm, py - thk * 0.5, arm * 2, thk);
      ctx.fillRect(px - thk * 0.5, py - arm, thk, arm * 2);
    } else if (kind === 'ammo') {
      var bw = Math.max(2.5, size * 0.24);
      var bh = size * 0.72;
      ctx.fillRect(px - bw * 1.4, py - bh * 0.45, bw, bh);
      ctx.fillRect(px + bw * 0.4, py - bh * 0.45, bw, bh);
    } else if (kind === 'battery') {
      var w = size * 0.7, h = size * 0.95;
      ctx.strokeRect(px - w * 0.5, py - h * 0.45, w, h);
      ctx.fillRect(px - w * 0.22, py - h * 0.62, w * 0.44, h * 0.16);
      ctx.fillRect(px - w * 0.3, py - h * 0.05, w * 0.6, h * 0.35);
    } else {
      /* relic / quest / supply：菱形工业徽记 */
      var d = size * 0.58;
      ctx.beginPath();
      ctx.moveTo(px, py - d);
      ctx.lineTo(px + d, py);
      ctx.lineTo(px, py + d);
      ctx.lineTo(px - d, py);
      ctx.closePath();
      ctx.stroke();
    }
  }

  function draw(ctx, list, viewOpts) {
    if (!ctx || !Array.isArray(list)) return;
    var o = viewOpts || {};
    var utils = global.SKModeUtils;
    var hasTransform = typeof o.SX === 'function' && typeof o.SY === 'function';
    var scale = o.s != null ? o.s : (o.scale != null ? o.scale : (o.VIEW && o.VIEW.s != null ? o.VIEW.s : (hasTransform ? 32 : 1)));

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.active) continue;

      var px = hasTransform ? o.SX(item.x) : item.x;
      var py = hasTransform ? o.SY(item.y) : item.y;
      var pulse = 0.5 + 0.5 * Math.sin(item.phase || 0);
      var baseR = Math.max(8, Math.min(20, (item.r || 1.1) * scale * 0.38));
      var col = item.color || SKPal.sand;

      ctx.save();
      /* 呼吸底座光环 */
      ctx.fillStyle = 'rgba(20, 28, 40, 0.72)';
      ctx.beginPath();
      ctx.arc(px, py, baseR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.45 + 0.4 * pulse;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, baseR * (1.0 + 0.14 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      _drawGlyph(ctx, item.kind, px, py, baseR * 0.9, col);

      if (item.label && o.showLabels !== false) {
        var txt = String(item.label);
        ctx.font = o.font || '600 10px system-ui, "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var tw = (typeof ctx.measureText === 'function' ? ctx.measureText(txt).width : txt.length * 9) + 10;
        var ly = py - baseR - 10;
        ctx.fillStyle = 'rgba(14, 18, 24, 0.88)';
        ctx.beginPath();
        if (utils && typeof utils.safeRoundRect === 'function') {
          utils.safeRoundRect(ctx, px - tw * 0.5, ly - 7.5, tw, 15, 2);
        } else {
          ctx.rect(px - tw * 0.5, ly - 7.5, tw, 15);
        }
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = SKPal.n100;
        ctx.fillText(txt, px, ly + 0.5);
      }
      ctx.restore();
    }
  }

  global.SKPickups = {
    spawn: spawn,
    tick: tick,
    draw: draw
  };
})(typeof window !== 'undefined' ? window : globalThis);

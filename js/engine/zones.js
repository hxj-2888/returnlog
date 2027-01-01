/* =============================================================
 * SKZones · 读条/占领/撤离区引擎（P0 可复用基础层）
 * -------------------------------------------------------------
 * 职责：管理世界空间圆形读条/占领/撤离区生命周期：进出判定、敌我争夺
 *       停滞、无人衰减、进度完成回调与工业风环形进度渲染。
 * 依赖：可选调用 window.SKModeUtils（独立加载零副作用）。
 * 对外：window.SKZones = { create, tick, draw }
 * ============================================================= */
(function (global) {
  'use strict';

  var _seq = 0;

  function _clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function _teamOf(a) {
    if (!a) return 'default';
    if (a.team != null) return a.team;
    if (typeof a.alien === 'boolean') return a.alien ? 'alien' : 'human';
    return 'default';
  }

  function _matchesTeam(a, filter, zone) {
    if (filter == null) return true;
    if (typeof filter === 'function') return !!filter(a, zone);
    var team = _teamOf(a);
    if (Array.isArray(filter)) return filter.indexOf(team) >= 0;
    if (filter === 'human' && a.team == null && typeof a.alien === 'boolean') return !a.alien;
    if (filter === 'alien' && a.team == null && typeof a.alien === 'boolean') return !!a.alien;
    return team === filter;
  }

  function _isAlive(a) {
    return !!(a && a.alive !== false && !a.downed && !a.detained && !a.ghost &&
      Number.isFinite(a.x) && Number.isFinite(a.y));
  }

  function create(cfg) {
    var c = cfg || {};
    var mode = (c.mode === 'channel' || c.mode === 'extract' || c.mode === 'hold') ? c.mode : 'hold';
    var defaultCol = mode === 'extract' ? SKPal.n150 : (mode === 'channel' ? SKPal.sand : SKPal.sand);
    return {
      id: c.id != null ? String(c.id) : ('zone_' + (++_seq)),
      x: Number(c.x) || 0,
      y: Number(c.y) || 0,
      r: Math.max(0.1, Number(c.r != null ? c.r : c.radius) || 2.5),
      label: c.label != null ? String(c.label) : '',
      dur: Math.max(0.05, Number(c.dur) || 5),
      decayRate: Math.max(0, Number(c.decayRate) || 0),
      teamFilter: c.teamFilter !== undefined ? c.teamFilter : null,
      mode: mode,
      color: c.color || defaultCol,
      meta: c.meta != null ? c.meta : null,
      progress: _clamp(Number(c.progress) || 0, 0, 1),
      active: c.active !== false,
      completed: !!c.completed,
      contested: false,
      ownerTeam: c.ownerTeam || null,
      repeatable: !!c.repeatable,
      contestByEnemy: !!c.contestByEnemy,
      occupants: []
    };
  }

  function tick(zones, agents, dt, hooks) {
    var list = Array.isArray(zones) ? zones : (zones ? [zones] : []);
    var ags = Array.isArray(agents) ? agents : [];
    var step = Math.max(0, Number(dt) || 0);
    var h = hooks || {};

    for (var zi = 0; zi < list.length; zi++) {
      var z = list[zi];
      if (!z || !z.active || z.completed) continue;

      var prevOcc = Array.isArray(z.occupants) ? z.occupants : [];
      var eligible = [];
      var teams = Object.create(null);
      var teamCount = 0;
      var hasEnemy = false;

      for (var ai = 0; ai < ags.length; ai++) {
        var a = ags[ai];
        if (!_isAlive(a)) continue;
        if (Math.hypot(a.x - z.x, a.y - z.y) > z.r) continue;
        if (typeof h.filter === 'function' && !h.filter(a, z)) continue;

        if (_matchesTeam(a, z.teamFilter, z)) {
          eligible.push(a);
          var tm = String(_teamOf(a));
          if (!teams[tm]) {
            teams[tm] = true;
            teamCount++;
          }
        } else if (z.contestByEnemy) {
          hasEnemy = true;
        }
      }

      /* 触发 onEnter / onExit */
      for (var ei = 0; ei < eligible.length; ei++) {
        if (prevOcc.indexOf(eligible[ei]) < 0 && typeof h.onEnter === 'function') {
          h.onEnter(z, eligible[ei]);
        }
      }
      if (typeof h.onExit === 'function') {
        for (var pi = 0; pi < prevOcc.length; pi++) {
          if (eligible.indexOf(prevOcc[pi]) < 0) {
            h.onExit(z, prevOcc[pi]);
          }
        }
      }
      z.occupants = eligible;

      /* 争夺停滞：多阵营同圈（或敌方打断） */
      z.contested = (teamCount > 1) || (hasEnemy && eligible.length > 0);
      if (z.contested) {
        continue;
      }

      if (eligible.length > 0) {
        z.ownerTeam = _teamOf(eligible[0]);
        var rate = 1 / Math.max(0.05, z.dur);
        z.progress = _clamp(z.progress + rate * step, 0, 1);
        if (typeof h.onTick === 'function') {
          h.onTick(z, eligible, step);
        }
        if (z.progress >= 1 && !z.completed) {
          z.progress = 1;
          z.completed = !z.repeatable;
          if (typeof h.onComplete === 'function') {
            h.onComplete(z, eligible.slice());
          }
          if (z.repeatable) {
            z.progress = 0;
          }
        }
      } else if (z.decayRate > 0 && z.progress > 0) {
        z.progress = Math.max(0, z.progress - z.decayRate * step);
        if (z.progress <= 0) z.ownerTeam = null;
      }
    }
  }

  function _drawZone(ctx, z, o) {
    var utils = global.SKModeUtils;
    var SX = o.SX;
    var SY = o.SY;
    var scale = o.s != null ? o.s : (o.scale != null ? o.scale : (o.VIEW && o.VIEW.s != null ? o.VIEW.s : 1));
    var px = (typeof SX === 'function') ? SX(z.x) : z.x;
    var py = (typeof SY === 'function') ? SY(z.y) : z.y;
    var rad = Math.max(8, z.r * (typeof SX === 'function' ? (o.s != null ? o.s : (o.VIEW && o.VIEW.s != null ? o.VIEW.s : 32)) : scale));

    var baseCol = z.contested ? SKPal.sandDim : (z.completed ? SKPal.green : (z.color || SKPal.sand));
    var fillCol = z.contested
      ? 'rgba(212, 130, 74, 0.14)'
      : (z.completed ? 'rgba(127, 168, 112, 0.12)' : 'rgba(20, 28, 40, 0.28)');

    if (utils && typeof utils.drawWorldBeacon === 'function') {
      var lbl = z.label || '';
      if (z.contested) lbl = (lbl ? lbl + ' · ' : '') + '争夺中';
      else if (z.progress > 0 && !z.completed) lbl = (lbl ? lbl + ' ' : '') + Math.round(z.progress * 100) + '%';
      utils.drawWorldBeacon(ctx, z.x, z.y, {
        r: z.r,
        SX: SX,
        SY: SY,
        s: o.s != null ? o.s : (o.VIEW && o.VIEW.s),
        scale: o.scale,
        color: baseCol,
        fillColor: fillCol,
        progress: z.progress,
        progressColor: z.contested ? SKPal.sandDim : SKPal.n150,
        dashed: z.mode === 'extract' && !z.completed,
        pulse: z.occupants && z.occupants.length > 0,
        time: o.time != null ? o.time : (o.T || 0),
        label: lbl
      });
      return;
    }

    ctx.save();
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = baseCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.stroke();

    if (z.progress > 0) {
      ctx.strokeStyle = z.contested ? SKPal.sandDim : SKPal.n150;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, rad - 3), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * _clamp(z.progress, 0, 1));
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(ctx, zones, viewOpts) {
    if (!ctx) return;
    var list = Array.isArray(zones) ? zones : (zones ? [zones] : []);
    var o = viewOpts || {};
    for (var i = 0; i < list.length; i++) {
      var z = list[i];
      if (!z || !z.active) continue;
      _drawZone(ctx, z, o);
    }
  }

  global.SKZones = {
    create: create,
    tick: tick,
    draw: draw
  };
})(typeof window !== 'undefined' ? window : globalThis);

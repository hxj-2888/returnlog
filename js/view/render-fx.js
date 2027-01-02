/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T3
 * domain    : Canvas 2.5D 交火与任务特效层
 * definedBy : 声波缓存池 / 管道灯晕 / 交火与任务特效 / 扣血飘字
 * truth     : js/view/render-fx.js#SKRenderFx
 * verify    : node --check js/view/render-fx.js
 * flag      : F
 * note      : A3 从 js/view/render.js 抽离；纯表现层，只读依赖注入
 * ============================================================== */
(function (global) {
  "use strict";

  const DEFAULT_WAVE_COL = {
    step: '203,218,234', knife: '255,107,97', shot: '255,192,97',
    drag: '224,169,75', power: '212,168,98', pipe: '168,150,255', robot: '255,138,101',
    medbot: '143,168,107', alarm: '255,107,97'
  };

  function create(deps) {
    const {
      ctx, getG, SX, SY, VIEW, IMG,
      ready, visibleAt, gunZFor, k1, drawIcon
    } = deps;
    const WAVE_COL = deps.WAVE_COL || DEFAULT_WAVE_COL;

    /* 管道灯晕预烘焙：lighter 加色混合下按 globalAlpha=glowA 缩放与逐点 alpha 乘法严格等价 */
    let _pipeGlowStamp = null;
    function _getPipeGlowStamp() {
      if (_pipeGlowStamp) return _pipeGlowStamp;
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const o = c.getContext('2d');
      const g = o.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,242,196,0.820)');
      g.addColorStop(0.28, 'rgba(255,190,96,0.380)');
      g.addColorStop(1, 'rgba(255,146,40,0)');
      o.fillStyle = g; o.beginPath(); o.arc(64, 64, 64, 0, 7); o.fill();
      _pipeGlowStamp = c; return c;
    }

    /* 声波预渲染缓存池（LRU 上限 56 + 对象池复用） */
    const _waveStampCache = new Map(), _waveFreePool = [];
    function _getWaveStamp(col, isSelf, lwQ, rQ) {
      const key = (isSelf ? 's' : 'n') + '|' + col + '|' + lwQ + '|' + rQ;
      const hit = _waveStampCache.get(key);
      if (hit) { _waveStampCache.delete(key); _waveStampCache.set(key, hit); return hit; }
      let obj = _waveFreePool.pop();
      if (!obj) {
        obj = { c: document.createElement('canvas') };
        obj.c.width = 416; obj.c.height = 416;
      }
      const center = 208, pad = 18, R = rQ + pad, S = R * 2;
      const o = obj.c.getContext('2d');
      o.save();
      o.setTransform(1, 0, 0, 1, 0, 0);
      o.clearRect(center - R - 2, center - R - 2, S + 4, S + 4);
      o.beginPath(); o.rect(center - R, center - R, S, S); o.clip();
      o.shadowColor = 'rgba(' + col + ',0.42)';
      o.shadowBlur = isSelf ? 3 : 4;
      o.strokeStyle = 'rgba(' + col + ',1)';
      o.lineWidth = lwQ;
      if (isSelf) o.setLineDash([5, 4]);
      o.beginPath(); o.ellipse(center, center, rQ, rQ * 0.6, 0, 0, 7); o.stroke();
      o.restore();
      const rec = { obj: obj, c: obj.c, sx: center - R, sy: center - R, sw: S, sh: S, R: R };
      _waveStampCache.set(key, rec);
      while (_waveStampCache.size > 56) {
        const k0 = _waveStampCache.keys().next().value, old = _waveStampCache.get(k0);
        _waveStampCache.delete(k0);
        if (old && old.obj) _waveFreePool.push(old.obj);
      }
      return rec;
    }

    function drawWaves(d) {
      const G = getG();
      if (!G || !G.waves.length) return;
      const s = VIEW.s, W = innerWidth, H = innerHeight, pad = 40;
      for (const w of G.waves) {
        w.t = (w.t || 0) + d;
        if (w.t >= w.dur) continue;
        const sx = SX(w.x), sy = SY(w.y);
        const p = Math.max(0, Math.min(1, w.t / w.dur));
        const rMax = (0.30 + 1.90) * s + pad;
        if (sx + rMax < 0 || sx - rMax > W || sy + rMax < 0 || sy - rMax > H) continue;
        const a = Math.min(1, (1 - p) * (w.str == null ? 0.85 : Math.max(0.38, w.str)));
        const col = w.self ? '240,198,116' : (WAVE_COL[w.kind] || WAVE_COL.step);
        const r = (0.30 + 1.90 * p) * s, rQ = Math.max(4, Math.round(r / 4) * 4);
        const lw = w.self ? (1.7 + 0.8 * (1 - p)) : (1.6 + 1.4 * (1 - p)), lwQ = Math.round(lw * 4) / 4;
        const st1 = _getWaveStamp(col, !!w.self, lwQ, rQ);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, (w.self ? 0.72 : 0.74) * a));
        ctx.drawImage(st1.c, st1.sx, st1.sy, st1.sw, st1.sh, sx - st1.R, sy - st1.R, st1.R * 2, st1.R * 2);
        ctx.restore();
        if (p > 0.20) {
          const r2 = (0.14 + 1.40 * (p - 0.20)) * s, r2Q = Math.max(4, Math.round(r2 / 4) * 4);
          const st2 = _getWaveStamp(col, !!w.self, 1.1, r2Q);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, 0.44 * a));
          ctx.drawImage(st2.c, st2.sx, st2.sy, st2.sw, st2.sh, sx - st2.R, sy - st2.R, st2.R * 2, st2.R * 2);
          ctx.restore();
        }
        const dot = Math.max(0, (w.self ? 2.4 : 4.4) * (1 - p));
        if (dot > 0.4) {
          ctx.fillStyle = 'rgba(' + col + ',' + ((w.self ? 0.62 : 0.86) * a).toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(sx, sy, dot, 0, 7); ctx.fill();
        }
      }
      let wIdx = 0;
      for (let i = 0; i < G.waves.length; i++) { const w = G.waves[i]; if (w.t < w.dur) G.waves[wIdx++] = w; }
      G.waves.length = wIdx;
    }

    function drawFxSprite(key, x, y, w, h, alpha, rot, frame, grid) {
      const im = IMG[key];
      if (!ready(im)) return false;
      const n = grid || 1, tot = n * n;
      const f = n > 1 ? (((frame | 0) % tot) + tot) % tot : 0;
      const sw = im.naturalWidth / n, sh = im.naturalHeight / n;
      const sx = (f % n) * sw, sy = ((f / n) | 0) * sh;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(x, y);
      if (rot) ctx.rotate(rot);
      ctx.drawImage(im, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
      ctx.restore();
      return true;
    }

    function paintFxHit(f, p, a, T) {
      if (f.type === 'slash') {
        const a0 = f.ang - 1.6 + 2.6 * p;
        const rO = (0.62 + 0.95 * p) * VIEW.s, rI = (0.38 + 0.75 * p) * VIEW.s;
        ctx.save(); ctx.translate(SX(f.x), SY(f.y)); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, rO, a0 - 0.55, a0 + 0.55);
        ctx.arc(0, 0, rI, a0 + 0.55, a0 - 0.55, true);
        ctx.closePath();
        ctx.fillStyle = 'rgba(200,225,255,' + (0.30 * a).toFixed(2) + ')'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,245,235,' + (0.95 * a).toFixed(2) + ')'; ctx.lineWidth = 1.5 + 6 * a;
        ctx.beginPath(); ctx.arc(0, 0, rO, a0 - 0.5, a0 + 0.5); ctx.stroke();
        ctx.strokeStyle = 'rgba(224,87,79,' + (0.85 * a).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, rI, a0 - 0.62, a0 + 0.62); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(Math.cos(a0) * rO, Math.sin(a0) * rO, 3.2, 0, 7); ctx.fill();
        ctx.restore();
      } else if (f.type === 'blood') {
        for (let i = 0; i < 12; i++) {
          const sp = 0.4 + (((i * 37) % 10) / 10) * 1.2;
          const ang = f.ang + (((i * 53) % 100) / 100 - 0.5) * 1.4;
          const dist = sp * (0.25 + k1(p)) * VIEW.s;
          const px = SX(f.x) + Math.cos(ang) * dist, py = SY(f.y) + Math.sin(ang) * dist + p * p * 0.28 * VIEW.s;
          ctx.fillStyle = 'rgba(150,20,20,' + (0.85 * a).toFixed(2) + ')';
          ctx.beginPath(); ctx.ellipse(px, py, 3.1 * (1 - p * 0.45), 1.9 * (1 - p * 0.45), ang, 0, 7); ctx.fill();
        }
      } else if (f.type === 'tracer') {
        const tz = (f.z != null ? f.z : gunZFor(f.ang != null ? f.ang : Math.atan2(f.y2 - f.y1, f.x2 - f.x1), f.wid)) * VIEW.s;
        const x1 = SX(f.x1), y1 = SY(f.y1) - tz, x2 = SX(f.x2), y2 = SY(f.y2) - tz;
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,225,140,' + (0.26 * a).toFixed(2) + ')'; ctx.lineWidth = 11;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        g.addColorStop(0, 'rgba(255,250,220,' + a.toFixed(2) + ')');
        g.addColorStop(0.75, 'rgba(255,220,120,' + (0.85 * a).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 2 + 3.6 * a;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.restore();
      } else if (f.type === 'muzzle') {
        const mz = (f.z != null ? f.z : gunZFor(f.ang, f.wid)) * VIEW.s;
        const x = SX(f.x), y = SY(f.y) - mz;
        /* V4.4+ 统一分型开火精灵：按 f.wid 选择 standard/scatter/brake，其次回退 fx_muzzle_flash */
        const _wa = global.SKWeaponArt || null;
        const mIm = (_wa && typeof _wa.getMuzzleSheet === 'function' ? _wa.getMuzzleSheet(f.wid || null) : null)
          || ((typeof IMG !== 'undefined' && IMG.fx_muzzle_flash && ready(IMG.fx_muzzle_flash)) ? IMG.fx_muzzle_flash : null);
        if (mIm && mIm.naturalWidth > 0) {
          const n = 4, tot = 16;
          const fr = Math.min(tot - 1, Math.max(0, Math.floor(p * tot)));
          const sw = mIm.naturalWidth / n, sh = mIm.naturalHeight / n;
          const sx = (fr % n) * sw, sy = Math.floor(fr / n) * sh;
          const fl = (_wa && f.wid) ? _wa.flashOf(f.wid) : { len: 0.42, width: 0.20 };
          const drawW = fl.len * VIEW.s * (0.82 + 0.28 * a) * 1.45;
          const drawH = drawW * (sh / Math.max(1, sw));
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, Math.min(1, a * 0.96));
          ctx.translate(x, y);
          ctx.rotate(f.ang || 0);
          ctx.drawImage(mIm, sx, sy, sw, sh, -drawW * 0.135, -drawH * 0.5, drawW, drawH);
          ctx.restore();
        } else {
          const g = ctx.createRadialGradient(x, y, 0, x, y, 0.9 * VIEW.s);
          g.addColorStop(0, 'rgba(255,250,210,' + a.toFixed(2) + ')');
          g.addColorStop(0.35, 'rgba(255,200,90,' + (0.55 * a).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(255,180,60,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 0.9 * VIEW.s, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,180,' + a.toFixed(2) + ')'; ctx.lineWidth = 2;
          for (let i = 0; i < 4; i++) {
            const ang = (f.ang || 0) + i * Math.PI / 2 + 0.3, r0 = 0.12 * VIEW.s, r1 = (0.5 + 0.4 * a) * VIEW.s;
            ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
            ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1); ctx.stroke();
          }
        }
      } else if (f.type === 'impact') {
        const x = SX(f.x), y = SY(f.y);
        ctx.strokeStyle = 'rgba(255,210,160,' + (0.9 * a).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, (0.12 + 0.7 * p) * VIEW.s, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,235,190,' + (0.7 * a).toFixed(2) + ')'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          const ang = i * 1.047 + 0.4, r0 = (0.18 + 0.5 * p) * VIEW.s, r1 = (0.3 + 0.65 * p) * VIEW.s;
          ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
          ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(190,30,30,' + a.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill();
      } else if (f.type === 'wallImpact') {
        const mat = f.mat || 'steel';
        const im = IMG['fx_impact_' + mat] || IMG['fx_impact_steel'];
        const x = SX(f.x), y = SY(f.y);
        const rot = (f.ang || 0) + Math.PI;
        const sz = 1.35 * VIEW.s;
        if (ready(im)) {
          const n = 4, tot = 16;
          const fr = Math.min(tot - 1, Math.max(0, Math.floor(p * tot)));
          const sw = im.naturalWidth / n, sh = im.naturalHeight / n;
          const sx = (fr % n) * sw, sy = Math.floor(fr / n) * sh;
          ctx.save();
          ctx.globalCompositeOperation = (mat === 'steel') ? 'lighter' : 'source-over';
          ctx.globalAlpha = Math.max(0, Math.min(1, a * 1.15));
          ctx.translate(x, y);
          ctx.rotate(rot);
          ctx.drawImage(im, sx, sy, sw, sh, -sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        } else {
          const col = mat === 'glass' ? 'rgba(218,236,246,'
            : (mat === 'wood' ? 'rgba(196,148,96,'
              : (mat === 'armor' ? 'rgba(240,180,92,'
                : 'rgba(255,212,130,'));
          ctx.save();
          ctx.translate(x, y); ctx.rotate(rot);
          ctx.strokeStyle = col + a.toFixed(2) + ')';
          ctx.lineWidth = 1.8; ctx.lineCap = 'butt';
          for (let k = 0; k < 4; k++) {
            const ka = (k - 1.5) * 0.42;
            const r0 = (0.08 + 0.18 * p) * VIEW.s, r1 = (0.24 + 0.34 * p) * VIEW.s;
            ctx.beginPath(); ctx.moveTo(Math.cos(ka) * r0, Math.sin(ka) * r0);
            ctx.lineTo(Math.cos(ka) * r1, Math.sin(ka) * r1); ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    function paintFxTask(f, p, a, T) {
      if (f.type === 'done') {
        const x = SX(f.x), y = SY(f.y);
        const sz = (0.34 + 0.26 * p) * VIEW.s;
        drawFxSprite('fx_arc', x, y, sz, sz, a * 0.42 * 0.55, 0, Math.floor(f.t * 30), 2);
        ctx.font = '600 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(214,236,226,' + (a * 0.85).toFixed(2) + ')';
        ctx.fillText('✓', x - 0.72 * VIEW.s, y - (1.32 + 0.28 * p) * VIEW.s);
      } else if (f.type === 'qual') {
        const qr = 0.40 * VIEW.s;
        const x = SX(f.x) + 1.45 * VIEW.s, y = SY(f.y) - (2.05 + 0.6 * p) * VIEW.s;
        ctx.strokeStyle = 'rgba(237,187,99,' + a.toFixed(2) + ')'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(x, y, qr, 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(237,187,99,' + (0.20 * a).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(x, y, qr, 0, 7); ctx.fill();
        ctx.font = '600 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,244,214,' + a.toFixed(2) + ')';
        ctx.strokeStyle = 'rgba(8,10,14,' + (0.6 * a).toFixed(2) + ')'; ctx.lineWidth = 3;
        ctx.strokeText('申请单 +1', x, y + 1);
        ctx.fillText('申请单 +1', x, y + 1);
        ctx.strokeStyle = 'rgba(237,187,99,' + (0.55 * a).toFixed(2) + ')'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(SX(f.x), SY(f.y), (0.5 + 1.0 * p) * VIEW.s, (0.3 + 0.55 * p) * VIEW.s, 0, 0, 7); ctx.stroke();
      } else if (f.type === 'pickup') {
        const isMed = f.item === 'med';
        const c = isMed ? SKPal.green : SKPal.sand;
        const rgba = isMed ? '143,168,107' : '212,168,98';
        const x = SX(f.x), y = SY(f.y);
        ctx.strokeStyle = 'rgba(' + rgba + ',' + (0.55 * a).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, y, (0.45 + 0.6 * p) * VIEW.s, (0.28 + 0.35 * p) * VIEW.s, 0, 0, 7); ctx.stroke();
        const pg = ctx.createLinearGradient(x, y - 1.8 * VIEW.s, x, y);
        pg.addColorStop(0, 'rgba(' + rgba + ',0)');
        pg.addColorStop(0.6, 'rgba(' + rgba + ',' + (0.30 * a).toFixed(2) + ')');
        pg.addColorStop(1, 'rgba(' + rgba + ',' + (0.08 * a).toFixed(2) + ')');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(x - 0.18 * VIEW.s, y); ctx.lineTo(x - 0.32 * VIEW.s, y - 1.8 * VIEW.s);
        ctx.lineTo(x + 0.32 * VIEW.s, y - 1.8 * VIEW.s); ctx.lineTo(x + 0.18 * VIEW.s, y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(' + rgba + ',' + (0.22 * a).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(x, y - 1.0 * VIEW.s, 0.62 * VIEW.s, 0, 7); ctx.fill();
        drawIcon(isMed ? 'cross' : 'bullet', c, x, y - (0.8 + 0.5 * p) * VIEW.s, 0.76 * VIEW.s, 0);
        ctx.font = '600 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,12,10,.75)';
        const label = isMed ? '拿到医疗包' : '拿到子弹';
        ctx.strokeText(label, x, y - (1.9 + 0.25 * p) * VIEW.s);
        ctx.fillStyle = 'rgba(235,245,240,' + a.toFixed(2) + ')';
        ctx.fillText(label, x, y - (1.9 + 0.25 * p) * VIEW.s);
      } else if (f.type === 'power') {
        const x = SX(f.x), y = SY(f.y);
        const sz = (1.1 + 1.5 * p) * VIEW.s;
        const fr = Math.floor(f.t * 26);
        if (!drawFxSprite('fx_arc', x, y, sz, sz, a * 0.95, f.t * 1.7, fr, 2)) {
          ctx.strokeStyle = 'rgba(237,187,99,' + a.toFixed(2) + ')'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(x, y, (0.5 + 1.4 * p) * VIEW.s, 0, 7); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(237,187,99,' + (a * 0.5).toFixed(2) + ')'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(x, y, (0.5 + 1.4 * p) * VIEW.s, 0, 7); ctx.stroke();
      }
    }

    function paintFxSite(f, p, a, T) {
      if (f.type === 'heal') {
        const x = SX(f.x), y = SY(f.y);
        ctx.strokeStyle = 'rgba(143,168,107,' + a.toFixed(2) + ')'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(x, y, (0.35 + 1.0 * p) * VIEW.s, 0, 7); ctx.stroke();
        drawIcon('revive', SKPal.greenBright, x, y - (0.3 + 0.8 * p) * VIEW.s, 0.5 * VIEW.s, 0);
      } else if (f.type === 'search') {
        const x = SX(f.x), y = SY(f.y);
        ctx.strokeStyle = 'rgba(237,187,99,' + (0.8 * a).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, (0.3 + 0.9 * p) * VIEW.s, 0, 7); ctx.stroke();
        drawIcon('lens', SKPal.sand, x, y - (0.4 + 0.5 * p) * VIEW.s, 0.45 * VIEW.s, 0);
      } else if (f.type === 'workSpark') {
        const x = SX(f.x), y = SY(f.y) - 0.2 * VIEW.s;
        const sz = (0.58 + 0.26 * p) * VIEW.s;
        const fr = Math.floor((1 - p) * 4 * 2.2);
        if (!drawFxSprite('fx_weld', x, y, sz, sz, a * 0.52, f.ang || 0, fr, 2)) {
          ctx.strokeStyle = 'rgba(180,230,255,' + (0.9 * a).toFixed(2) + ')'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
          for (let i = 0; i < 3; i++) {
            const ang = f.ang + i * 2.1, r0 = (0.1 + 0.5 * p) * VIEW.s;
            ctx.beginPath();
            ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0 * 0.6);
            ctx.lineTo(x + Math.cos(ang) * (r0 + 0.14 * VIEW.s), y + Math.sin(ang) * (r0 + 0.14 * VIEW.s) * 0.6 - 0.06 * VIEW.s);
            ctx.stroke();
          }
        }
      } else if (f.type === 'spark') {
        const ang0 = Math.abs(Math.sin(f.t * 18));
        const sz = (0.9 + 0.5 * ang0) * VIEW.s;
        if (!drawFxSprite('fx_arc', SX(f.x), SY(f.y), sz, sz, (0.55 + 0.45 * ang0) * a,
          f.t * 9, Math.floor(f.t * 22), 2)) {
          ctx.strokeStyle = 'rgba(150,220,255,' + (ang0 * 0.95).toFixed(2) + ')'; ctx.lineWidth = 2;
          for (let i = 0; i < 5; i++) {
            const ang = f.t * 7 + i * 1.7, r0 = 0.25 * VIEW.s, r1 = (0.7 + ang0 * 0.5) * VIEW.s;
            ctx.beginPath();
            ctx.moveTo(SX(f.x) + Math.cos(ang) * r0, SY(f.y) + Math.sin(ang) * r0);
            ctx.lineTo(SX(f.x) + Math.cos(ang) * r1, SY(f.y) + Math.sin(ang) * r1);
            ctx.stroke();
          }
        }
      } else if (f.type === 'shield') {
        ctx.strokeStyle = 'rgba(237,187,99,' + (0.92 * a).toFixed(2) + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(SX(f.x), SY(f.y), (0.4 + 1.6 * p) * VIEW.s, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(154,166,180,' + (0.58 * a).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(SX(f.x), SY(f.y), 1.1 * VIEW.s, 0, 7); ctx.stroke();
      } else if (f.type === 'tierBreak') {
        /* V4.3.3 博士跨档特效：内环白闪 0.2s + 外环双冲击波 0.8s + 12 条径向射线 + 火星；
           二档沙色 / 三档语义红（更强更大）；回血升档为语义绿柔光 */
        const x = SX(f.x), y = SY(f.y), tier = f.tier | 0;
        if (f.up) {
          const uc = '127,227,180';
          ctx.strokeStyle = 'rgba(' + uc + ',' + (0.75 * a).toFixed(2) + ')';
          ctx.lineWidth = 0.8 + 2.2 * a;
          ctx.beginPath(); ctx.arc(x, y, (0.45 + 1.5 * p) * VIEW.s, 0, 7); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + uc + ',' + (0.38 * a).toFixed(2) + ')';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, (0.3 + 0.95 * p) * VIEW.s, 0, 7); ctx.stroke();
          for (let i = 0; i < 4; i++) {
            const ang = -Math.PI / 2 + (i - 1.5) * 0.55;
            const r0 = (0.5 + 0.7 * p) * VIEW.s, r1 = r0 + (0.1 + 0.35 * (1 - p)) * VIEW.s;
            ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
            ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1); ctx.stroke();
          }
        } else if (f.inner) {
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(2) + ')';
          ctx.lineWidth = 2 + 4 * a;
          ctx.beginPath(); ctx.arc(x, y, (0.25 + 1.0 * p) * VIEW.s, 0, 7); ctx.stroke();
        } else {
          const col = tier >= 3 ? '255,107,97' : '251,146,60';
          const k = tier >= 3 ? 1.25 : 1.0;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          /* 外环冲击波（主环） */
          ctx.strokeStyle = 'rgba(' + col + ',' + (0.9 * a).toFixed(2) + ')';
          ctx.lineWidth = (1.2 + 3.2 * a) * k;
          ctx.beginPath(); ctx.arc(x, y, (0.5 + 2.3 * p * k) * VIEW.s, 0, 7); ctx.stroke();
          /* 错开 0.16 的虚线副环 */
          const p2 = Math.max(0, (p - 0.16) / 0.84), a2 = Math.max(0, 1 - p2);
          if (p2 > 0) {
            ctx.strokeStyle = 'rgba(' + col + ',' + (0.62 * a2).toFixed(2) + ')';
            ctx.lineWidth = 2.2;
            ctx.setLineDash([9, 6]); ctx.lineDashOffset = -T * 26;
            ctx.beginPath(); ctx.arc(x, y, (0.4 + 1.7 * p2 * k) * VIEW.s, 0, 7); ctx.stroke();
            ctx.setLineDash([]);
          }
          /* 12 条径向射线 */
          ctx.strokeStyle = 'rgba(' + col + ',' + (0.85 * a).toFixed(2) + ')';
          ctx.lineWidth = 2.0 * k * (0.4 + 0.6 * a);
          for (let i = 0; i < 12; i++) {
            const ang = i * (Math.PI / 6) + 0.26;
            const r0 = (0.45 + 1.05 * p) * VIEW.s * k, len = (0.28 + 0.5 * p) * VIEW.s * k;
            ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
            ctx.lineTo(x + Math.cos(ang) * (r0 + len), y + Math.sin(ang) * (r0 + len)); ctx.stroke();
          }
          /* 火星碎片 */
          ctx.fillStyle = 'rgba(255,236,200,' + (0.85 * a).toFixed(2) + ')';
          for (let i = 0; i < 8; i++) {
            const ang = i * 0.785 + 0.5, rr = (0.55 + 2.0 * p) * VIEW.s * k;
            ctx.beginPath(); ctx.arc(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, 0.6 + 2.2 * a, 0, 7); ctx.fill();
          }
          ctx.restore();
        }
      } else if (f.type === 'healBeam') {
        const x1 = SX(f.x1), y1 = SY(f.y1), x2 = SX(f.x2), y2 = SY(f.y2);
        ctx.save(); ctx.setLineDash([5, 4]); ctx.lineDashOffset = -T * 30;
        ctx.strokeStyle = 'rgba(127,227,180,' + (0.65 * a).toFixed(2) + ')'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(127,227,180,' + (0.45 * a).toFixed(2) + ')'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(x2, y2, (0.35 + 0.8 * p) * VIEW.s, 0, 7); ctx.stroke();
        ctx.restore();
      } else if (f.type === 'detain') {
        const x1 = SX(f.x1), y1 = SY(f.y1), x2 = SX(f.x2), y2 = SY(f.y2);
        ctx.strokeStyle = 'rgba(255,138,101,' + (0.75 * a).toFixed(2) + ')'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,107,97,' + (0.85 * a).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x2, y2, (0.4 + 0.9 * p) * VIEW.s, 0, 7); ctx.stroke();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(255,180,160,' + (0.5 * a).toFixed(2) + ')'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x2, y2, 0.52 * VIEW.s, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
      } else if (f.type === 'alarm') {
        const x = SX(f.x), y = SY(f.y);
        for (let i = 0; i < 3; i++) {
          const k = Math.max(0, Math.min(1, p - i * 0.18));
          if (k <= 0) continue;
          ctx.strokeStyle = 'rgba(255,107,97,' + (0.55 * (1 - k) * a).toFixed(2) + ')'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, (0.4 + 1.5 * k) * VIEW.s, 0, 7); ctx.stroke();
        }
      } else if (f.type === 'pipefx') {
        const x = SX(f.x), y = SY(f.y);
        for (let i = 0; i < 3; i++) {
          const k = Math.max(0, Math.min(1, p - i * 0.15));
          if (k <= 0) continue;
          ctx.strokeStyle = 'rgba(168,150,255,' + (0.7 * (1 - k) * a).toFixed(2) + ')'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(x, y, (0.3 + 1.1 * k) * VIEW.s, (0.2 + 0.7 * k) * VIEW.s, 0, 0, 7); ctx.stroke();
        }
      }
    }

    function paintFxGun(f, p, a, T) {
      if (f.type === 'knife') {
        ctx.strokeStyle = 'rgba(224,87,79,' + a.toFixed(2) + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(SX(f.x), SY(f.y), (0.3 + 1.3 * p) * VIEW.s, 0, 7); ctx.stroke();
      } else if (f.type === 'shot') {
        const sz = (f.z != null ? f.z : gunZFor(f.ang != null ? f.ang : Math.atan2(f.y2 - f.y1, f.x2 - f.x1), f.wid)) * VIEW.s;
        ctx.strokeStyle = 'rgba(255,235,150,' + a.toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(SX(f.x1), SY(f.y1) - sz); ctx.lineTo(SX(f.x2), SY(f.y2) - sz); ctx.stroke();
      } else if (f.type === 'shell') {
        const elapsed = Math.max(0, (f.dur || 0.55) - Math.max(0, f.t || 0));
        const gx = f.x + (f.vx || 0) * elapsed;
        const gy = f.y + (f.vy || 0) * elapsed;
        const zRaw = (f.z || 0.35) + (f.vz || 2.0) * elapsed - 4.9 * elapsed * elapsed;
        const z = (zRaw >= 0) ? zRaw : Math.abs(zRaw) * 0.32;
        const sx = SX(gx), sy = SY(gy) - z * VIEW.s;
        const slen = f.slen || 4.8, sw = f.sw || 2.0;
        const kind = f.kind || 'brass';
        ctx.save();
        ctx.globalAlpha = Math.min(1, a * 1.45);
        ctx.translate(sx, sy);
        ctx.rotate((f.rot || 0) + (f.vrot || 12) * elapsed);
        if (kind === 'hull') {
          /* 霰弹红壳 + 黄铜底缘 */
          ctx.fillStyle = SKPal.red;
          ctx.fillRect(-slen * 0.5, -sw * 0.5, slen * 0.72, sw);
          ctx.fillStyle = SKPal.sand;
          ctx.fillRect(slen * 0.22, -sw * 0.5, slen * 0.28, sw);
          ctx.fillStyle = SKPal.redBright;
          ctx.fillRect(-slen * 0.42, -sw * 0.35, slen * 0.50, sw * 0.32);
        } else if (kind === 'heavy') {
          /* 轻机枪/连狙加长重型黄铜弹壳 */
          ctx.fillStyle = SKPal.sandDim;
          ctx.fillRect(-slen * 0.5, -sw * 0.5, slen, sw);
          ctx.fillStyle = SKPal.sandBright;
          ctx.fillRect(-slen * 0.36, -sw * 0.38, slen * 0.55, sw * 0.38);
        } else {
          ctx.fillStyle = SKPal.sand;
          ctx.fillRect(-slen * 0.5, -sw * 0.5, slen, sw);
          ctx.fillStyle = SKPal.sandBright;
          ctx.fillRect(-slen * 0.36, -sw * 0.38, slen * 0.45, sw * 0.38);
        }
        ctx.restore();
      } else if (f.type === 'flyby') {
        const fx = SX(f.x), fy = SY(f.y);
        const len = (0.9 + 0.6 * p) * VIEW.s;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a * 0.65);
        ctx.translate(fx, fy);
        ctx.rotate(f.ang || 0);
        const fg = ctx.createLinearGradient(-len * 0.6, 0, len * 0.6, 0);
        fg.addColorStop(0, 'rgba(226,232,240,0)');
        fg.addColorStop(0.5, 'rgba(248,250,252,0.85)');
        fg.addColorStop(1, 'rgba(226,232,240,0)');
        ctx.strokeStyle = fg;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-len * 0.6, 0); ctx.lineTo(len * 0.6, 0); ctx.stroke();
        ctx.restore();
      }
    }

    function drawFx(d, T) {
      const G = getG();
      if (!G || !G.fx) return;
      for (const f of G.fx) {
        f.t -= d;
        if (f.t <= 0) continue;
        if (f.x != null && !visibleAt(f.x, f.y)) continue;
        if (f.type === 'tracer' && !(visibleAt(f.x1, f.y1) || visibleAt(f.x2, f.y2))) continue;
        const D = f.dur || 0.6, p = 1 - Math.max(0, f.t) / D, a = 1 - p;
        paintFxHit(f, p, a, T); paintFxTask(f, p, a, T); paintFxSite(f, p, a, T); paintFxGun(f, p, a, T);
      }
      G.fx = G.fx.filter(f => f.t > 0);
    }

    function drawDmgPopups(d) {
      const G = getG();
      if (!G || !G.dmgPopups || !G.dmgPopups.length) return;
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let pi = G.dmgPopups.length - 1; pi >= 0; pi--) {
        const pop = G.dmgPopups[pi];
        pop.t -= d;
        if (pop.t <= 0) { G.dmgPopups.splice(pi, 1); continue; }
        pop.x += (pop.vx || 0) * d * 0.42;
        pop.y += (pop.vy || -1.6) * d * 0.48;
        pop.vy = (pop.vy || -1.6) + 2.2 * d;
        if (!pop.isMe && !visibleAt(pop.x, pop.y)) continue;
        const dur = pop.dur || 0.78;
        const age = dur - pop.t;
        const popIn = age < 0.12 ? (1.35 - 0.35 * (age / 0.12)) : 1.0;
        const al = pop.t < 0.25 ? Math.max(0, pop.t / 0.25) : 1.0;
        const sc = (pop.scale || 1) * popIn;
        const px = SX(pop.x), py = SY(pop.y);
        ctx.save();
        ctx.globalAlpha = al;
        ctx.translate(px, py);
        ctx.scale(sc, sc);
        ctx.font = (pop.crit ? '800 14px' : '700 12.5px') + ' system-ui';
        ctx.lineWidth = 3.6; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(7,9,12,0.92)';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color || SKPal.redBright;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    return {
      getPipeGlowStamp: _getPipeGlowStamp,
      drawWaves: drawWaves,
      drawFxSprite: drawFxSprite,
      drawFx: drawFx,
      drawDmgPopups: drawDmgPopups
    };
  }

  global.SKRenderFx = { create: create };
})(window);

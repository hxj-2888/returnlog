/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 任务系统改造（Plate Task）
 * truth     : js/t2/plate-task.js#SKPlateTask
 * verify    : npm run plate:check / tests/test-plate.cjs / 全量门禁（?test 自动解题）
 * flag      : N
 * note      : 图内任务通用引擎；板数据仍只放 js/data/plates.js
 * ============================================================== */
/* 图内任务引擎 · 六动词（tap / tapSeq / hold / holdBand / drag / aim）——一张贴图 + 若干热点：
   未完成的热点处，面层贴图被遮罩挖掉，露出底下「模糊压暗」的同一张图；做完一处把洞缩到 0，
   原图像素自己长回来；声明了 fx 的热点改成把这块贴图搬走/旋开/压下，完成态留在图上。
   动词：tap 点一下 · tapSeq 按编号点 · hold 按住充满 · holdBand 按住推进松手落在亮带 ·
   drag 拖到目标位 · aim 准星进亮带时点（编号常驻可见，不靠记忆）。
   约束：不定义坐标/数值（读 plates.js 与 minigame.js#TASKS）；不读对局状态、不写分数；经典 <script> 加载，排在 minigame.js 之前；贴图缺失/动词不支持 → build() 返回 false。 */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var clipSeq = 0;   /* 每块板的 clipPath id 序号 */
  /* 皮肤：只决定「未处理处」长什么样（底层副本的滤镜），不是板几何。 */
  var SKIN = {
    cut: { under: 'blur(7px) brightness(.34) saturate(.7)' },
    dirty: { under: 'grayscale(.7) brightness(.62)' },
    off: { under: 'grayscale(1) brightness(.4)' }
  };

  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  /* 热点几何：坐标一律图片原始像素，支持矩形 / 圆 / 点；点按命中区按 28px 下限展开。 */
  function boxOf(p) {
    if (p.shape === 'circle') {
      var r = Math.max(14, p.r || 20);
      return { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 };
    }
    var w = Math.max(28, p.w != null ? p.w : 36);
    var h = Math.max(28, p.h != null ? p.h : 36);
    if (p.shape === 'point') return { x: p.x - w / 2, y: p.y - h / 2, w: w, h: h };
    return { x: p.x, y: p.y, w: w, h: h };
  }

  function pct(v, origin, len) {
    return ((v - origin) / len * 100).toFixed(3) + '%';
  }

  /* 完成态的物理机械反馈：全部在 SVG 用户坐标系内以 (cx, cy) 为中心变换，零偏移 */
  function applyFx(S, st, accent) {
    var f = st.p.fx || {}, b = st.box, m = st.movedImg;
    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (st.moved) st.moved.setAttribute('opacity', '1');
    if (m) {
      m.style.transform = '';
      m.style.filter = f.dim != null ? 'brightness(' + f.dim + ')' : f.lit != null ? 'brightness(' + f.lit + ') saturate(1.22)' : '';
    }
    if (f.k === 'turn' && m) {
      var targetDeg = f.deg != null ? f.deg : 180;
      var t0 = (global.performance || Date).now(), dur = 300;
      (function spin(now) {
        var p = Math.min(1, (now - t0) / dur);
        var e = 1 - Math.pow(1 - p, 3);
        m.setAttribute('transform', 'rotate(' + (targetDeg * e).toFixed(1) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')');
        if (p < 1 && m.isConnected) global.requestAnimationFrame(spin);
      })(t0);
    } else if (f.k === 'slide' && m) {
      var dx = (f.dx || 0) * b.w, dy = (f.dy || -0.14) * b.h;
      var t0s = (global.performance || Date).now(), durs = 240;
      (function slide(now) {
        var p = Math.min(1, (now - t0s) / durs);
        var e = 1 - Math.pow(1 - p, 3);
        m.setAttribute('transform', 'translate(' + (dx * e).toFixed(1) + ' ' + (dy * e).toFixed(1) + ')');
        if (p < 1 && m.isConnected) global.requestAnimationFrame(slide);
      })(t0s);
    } else if (m && f.s != null) {
      var sc = f.s;
      m.setAttribute('transform', 'translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') scale(' + sc + ') translate(' + (-cx).toFixed(1) + ' ' + (-cy).toFixed(1) + ')');
    }
    /* 在部件上留下清晰的物理完成态指示（锁定绿环 + 确认角标） */
    var lockR = Math.max(10, Math.min(b.w, b.h) * 0.16);
    var lx = b.x + b.w - lockR - 4, ly = b.y + lockR + 4;
    var badge = svgEl('g', { 'class': 'spot-done-mark' });
    badge.appendChild(svgEl('circle', { cx: lx, cy: ly, r: lockR, fill: '#0B141C', stroke: '#5ADCA0', 'stroke-width': 2.2 }));
    badge.appendChild(svgEl('path', {
      d: 'M' + (lx - lockR * 0.45).toFixed(1) + ',' + ly.toFixed(1) +
         ' L' + (lx - lockR * 0.1).toFixed(1) + ',' + (ly + lockR * 0.38).toFixed(1) +
         ' L' + (lx + lockR * 0.48).toFixed(1) + ',' + (ly - lockR * 0.36).toFixed(1),
      fill: 'none', stroke: '#5ADCA0', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    }));
    S.fx.appendChild(badge);
  }
  /* 舞台：两层贴图 + 遮罩 + 三组反馈层 + 热点层 + 「按住看原图」。
     与判分无关，单独成函数是为了守住「单函数 ≤200 行」的棘轮。 */
  function stage(bd, plate, spec, el, crop) {
    var uid = ++clipSeq, maskId = 'ptSpotMask_' + uid, gradId = 'ptSpotGrad_' + uid, srcId = 'ptSpotSrc_' + uid;
    var W = plate.size[0], H = plate.size[1];
    var cx0 = crop[0], cy0 = crop[1], cw = crop[2], ch = crop[3];
    var image = plate.image;
    var skin = SKIN[spec.skin] || SKIN[plate.skin] || SKIN.cut;
    var wrap = el('div', 'plate-wrap');
    /* 满屏 contain（2026-11-20 裁定）：整块板图必须完整装进屏幕；手机端按顶栏+底栏实测高度留白 98px 避免压边 */
    var isMob = document.documentElement && document.documentElement.dataset.mobile === '1';
    var availW = (bd.clientWidth || 720) - 16, availH = (bd.clientHeight || 440) - (isMob ? 98 : 128), scale = Math.min(availW / cw, availH / ch);
    var dispW = cw * scale, dispH = ch * scale;
    wrap.style.width = dispW.toFixed(1) + 'px';
    wrap.style.height = dispH.toFixed(1) + 'px';
    wrap.style.aspectRatio = cw + ' / ' + ch;

    var svg = svgEl('svg', {
      'class': 'plate-svg',
      viewBox: cx0 + ' ' + cy0 + ' ' + cw + ' ' + ch,
      preserveAspectRatio: 'xMidYMid meet'
    });

    var defs = svgEl('defs', {});
    var mask = svgEl('mask', {
      id: maskId, maskUnits: 'userSpaceOnUse',
      x: 0, y: 0, width: W, height: H
    });
    mask.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }));
    var holes = svgEl('g', { 'class': 'plate-holes' });
    mask.appendChild(holes);
    defs.appendChild(mask);

    var grad = svgEl('radialGradient', { id: gradId });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#000' }));
    grad.appendChild(svgEl('stop', { offset: '58%', 'stop-color': '#000' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#fff' }));
    defs.appendChild(grad);

    var src = svgEl('image', {
      id: srcId, href: image, x: 0, y: 0, width: W, height: H
    });
    defs.appendChild(src);
    svg.appendChild(defs);

    var under = svgEl('use', { href: '#' + srcId, 'class': 'plate-under' });
    under.style.filter = skin.under;
    svg.appendChild(under);
    svg.appendChild(svgEl('use', {
      href: '#' + srcId, 'class': 'plate-face', mask: 'url(#' + maskId + ')'
    }));
    /* 进度填充 / 亮带画在面层之上：它们是「这处正在被处理」的反馈，
       不是遮罩的一部分，也不能塞进 <defs>（那里不参与渲染）。 */
    var fills = svgEl('g', { 'class': 'plate-fills' });
    var rings = svgEl('g', { 'class': 'plate-rings' });
    var fx = svgEl('g', { 'class': 'plate-fx' });
    var moved = svgEl('g', { 'class': 'plate-moved' });   /* 完成态位移层：底层暗图就是空位 */
    svg.appendChild(fills);
    svg.appendChild(rings);
    svg.appendChild(fx);
    svg.appendChild(moved);
    wrap.appendChild(svg);
    var face = svg.querySelector('.plate-face');

    var layer = el('div', 'plate-spots');
    wrap.appendChild(layer);

    var peek = el('button', 'plate-peek', '按住看原图');
    function setPeek(on) {
      face.setAttribute('mask', on ? 'none' : 'url(#' + maskId + ')');
      peek.textContent = on ? '原图' : '按住看原图';
    }
    peek.addEventListener('pointerdown', function (e) { e.preventDefault(); setPeek(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) {
      peek.addEventListener(t, function () { setPeek(false); });
    });

    bd.appendChild(wrap);
    bd.appendChild(peek);
    return { wrap: wrap, svg: svg, src: src, holes: holes, fills: fills, rings: rings, fx: fx,
      moved: moved, defs: defs, image: image, layer: layer, gradId: gradId };
  }

  /* 公共骨架：两层贴图 + 遮罩 + 热点层 + 进度/结算回调。 */
  function scaffold(bd, plate, spec, host) {
    var image = plate.image || '';
    if (!image || !plate.size) return null;
    /* file:// 下缺图只会静默裂图：已经确认加载失败的（缓存里 complete 且宽度 0）
       当场回退；异步失败交给调用方监听 error。 */
    if (global.Image) {
      var probe = new global.Image();
      probe.src = image;
      if (probe.complete && probe.naturalWidth === 0) return null;
    }

    var el = host.el || function (tag, cls, txt) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (txt != null) e.textContent = txt;
      return e;
    };

    var W = plate.size[0], H = plate.size[1];
    var crop = (plate.crop && plate.crop.length === 4) ? plate.crop : [0, 0, W, H];
    var cx0 = crop[0], cy0 = crop[1], cw = crop[2], ch = crop[3];
    var skin = SKIN[spec.skin] || SKIN[plate.skin] || SKIN.cut;
    var accent = spec.color || '#F0C674';

    var spots = (plate.spots || []).slice().sort(function (a, b) {
      return (a.order || 0) - (b.order || 0);
    });
    if (!spots.length && spec.verb !== 'aim') return null;

    var st = stage(bd, plate, spec, el, crop);

    var S = {
      el: el, wrap: st.wrap, layer: st.layer, svg: st.svg, holes: st.holes,
      rings: st.rings, fx: st.fx, fills: st.fills, moved: st.moved, defs: st.defs, image: st.image, gradId: st.gradId,
      W: W, img: { x: 0, y: 0, w: W, h: H }, crop: crop,
      cx0: cx0, cy0: cy0, cw: cw, ch: ch,
      accent: accent, spots: spots, states: [],
      need: 0, done: 0, finished: false, dead: false, raf: 0,
      /* 任务只挑自己那几个热点：同一张板可以被多个任务复用，
         靠 role 区分「这根是加热管 / 那是键盘」。挑完按 1..k 重新编号。 */
      pick: function (sp) {
        var use = sp.use, list = S.spots;
        if (use) {
          var arr = [].concat(use);
          list = S.spots.filter(function (p) { return arr.indexOf(p.role) >= 0; });
        }
        return list.map(function (p, i) {
          var q = {};
          for (var k in p) q[k] = p[k];
          q.order = i + 1;
          return q;
        });
      },
      live: function () {
        if (S.finished || S.dead) return false;
        return !(host.api && host.api.done);
      },
      tip: function (m, bad) { if (host.tip) host.tip(m, bad); },
      prog: function (msg) {
        if (host.setProg) host.setProg(S.done, S.need, msg);
      },
      finish: function (msg) {
        if (S.finished) return;
        S.finished = true;
        if (S.raf && global.cancelAnimationFrame) global.cancelAnimationFrame(S.raf);
        S.raf = 0;
        if (host.settle) host.settle(true, msg || spec.win || '任务完成');
      },
      /* 无 fx：洞缩 0、原图长回；有 fx：把这块贴图搬走/旋开/压下，完成态留在图上 */
      close: function (st) {
        if (!st || st.closed) return;
        st.closed = true;
        if (st.p && st.p.fx) S.fxDone(st);
        else {
          if (st.hole) st.hole.style.transform = 'scale(0)';
          applyFx(S, st, accent);
        }
        if (st.ring && st.ring.parentNode) st.ring.parentNode.removeChild(st.ring);
        if (st.halo && st.halo.parentNode) st.halo.parentNode.removeChild(st.halo);
        if (st.node) st.node.classList.add('done');
        S.pop(st.holeBox || st.box);
      },
      fxDone: function (st) { applyFx(S, st, accent); },
      pop: function (box) {
        var c = svgEl('circle', {
          cx: box.x + box.w / 2, cy: box.y + box.h / 2,
          r: Math.max(6, Math.min(box.w, box.h) * 0.5),
          fill: 'none', stroke: accent, 'stroke-width': 2.5, 'class': 'spot-pop'
        });
        S.fx.appendChild(c);
        var c2 = svgEl('circle', {
          cx: box.x + box.w / 2, cy: box.y + box.h / 2,
          r: Math.max(4, Math.min(box.w, box.h) * 0.25),
          fill: accent, opacity: 0.45, 'class': 'spot-burst'
        });
        S.fx.appendChild(c2);
        setTimeout(function () {
          if (c.parentNode) c.parentNode.removeChild(c);
          if (c2.parentNode) c2.parentNode.removeChild(c2);
        }, 560);
      },
      /* 建一个可点热点；返回 state */
      spot: function (i, p, cls) {
        var b = boxOf(p);
        var node = el('div', 'pspot' + (cls ? ' ' + cls : ''));
        node.dataset.i = String(i);
        node.dataset.order = String(p.order || i + 1);
        if (p.role) node.dataset.role = p.role;
        node.style.left = pct(b.x, cx0, cw);
        node.style.top = pct(b.y, cy0, ch);
        node.style.width = (b.w / cw * 100).toFixed(3) + '%';
        node.style.height = (b.h / ch * 100).toFixed(3) + '%';
        S.layer.appendChild(node);
        var holeBox = p.hole ? boxOf(p.hole) : b;
        var st = {
          i: i, p: p, box: b, holeBox: holeBox, node: node, hole: null,
          ring: null, halo: null, done: false, closed: false, moved: null, movedImg: null
        };
        if (p.fx) {
          var cid = 'ptClip' + (clipSeq++), cp = svgEl('clipPath', { id: cid, clipPathUnits: 'userSpaceOnUse' });
          cp.appendChild(p.fx.clip === 'circle'
            ? svgEl('circle', { cx: b.x + b.w / 2, cy: b.y + b.h / 2, r: Math.min(b.w, b.h) * 0.46 })
            : svgEl('rect', { x: b.x, y: b.y, width: b.w, height: b.h }));
          S.defs.appendChild(cp);
          st.moved = svgEl('g', { 'class': 'pmoved', opacity: '0', 'clip-path': 'url(#' + cid + ')' });
          st.movedImg = svgEl('image', { href: S.image, x: 0, y: 0, width: W, height: H });
          st.moved.appendChild(st.movedImg);
          S.moved.appendChild(st.moved);
        }
        S.states[i] = st;
        return st;
      },
      /* 把 state 标记完成（不重复计数） */
      mark: function (st, msg) {
        if (!st || st.done) return;
        st.done = true;
        S.done++;
        S.close(st);
        S.prog(msg);
        if (S.done >= S.need) S.finish(spec.win);
      },
      /* 客户端坐标 → 图片像素 */
      toImg: function (clientX, clientY) {
        var r = st.wrap.getBoundingClientRect();
        if (!r.width || !r.height) return { x: 0, y: 0 };
        return {
          x: cx0 + (clientX - r.left) / r.width * cw,
          y: cy0 + (clientY - r.top) / r.height * ch
        };
      }
    };

    st.src.addEventListener('error', function () {
      if (S.dead) return;
      S.dead = true;
      S.finished = true;
      if (S.raf && global.cancelAnimationFrame) global.cancelAnimationFrame(S.raf);
      if (host.fallback) host.fallback();
    });

    return S;
  }

  /* ---------------- 动词 1：点按 ---------------- */
  function vTap(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    list.forEach(function (p, i) {
      var st = S.spot(i, p);
      if (spec.stain) {
        var cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
        var rx = st.box.w * 0.42, ry = st.box.h * 0.36;
        var sg = svgEl('g', { 'class': 'spot-stain', opacity: '0.88' });
        sg.appendChild(svgEl('ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: '#3B2818', opacity: '0.78' }));
        sg.appendChild(svgEl('ellipse', { cx: cx - rx * 0.25, cy: cy + ry * 0.18, rx: rx * 0.65, ry: ry * 0.55, fill: '#26180C', opacity: '0.72' }));
        sg.appendChild(svgEl('ellipse', { cx: cx + rx * 0.28, cy: cy - ry * 0.15, rx: rx * 0.48, ry: ry * 0.42, fill: '#5A3E24', opacity: '0.55' }));
        S.fills.appendChild(sg);
        st.stainEl = sg;
      }
      st.node.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (!S.live()) return;
        if (st.done) { S.tip(spec.againTip || '这处已经处理过了'); return; }
        if (st.stainEl) {
          var elS = st.stainEl;
          elS.style.transition = 'opacity 0.28s ease-out';
          elS.setAttribute('opacity', '0');
          setTimeout(function () { if (elS.parentNode) elS.parentNode.removeChild(elS); }, 300);
        }
        S.mark(st, '已处理 ' + (S.done + 1) + ' / ' + S.need);
      });
    });
    S.prog(spec.hint || '点按图上标出的位置，逐个处理；点错不重置');
    return true;
  }

  /* ---------------- 动词 2：顺序点按（编号画在图上） ---------------- */
  function vTapSeq(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var next = 0, sts = [];
    function syncNext() {
      sts.forEach(function (st) {
        if (!st || !st.node) return;
        st.node.classList.toggle('next', !st.done && st.ord === next);
      });
    }
    list.forEach(function (p, i) {
      var st = S.spot(i, p);
      st.ord = i;
      sts.push(st);
      /* 超出 n 的是余量（例如 6 颗子弹只要 5 颗）：不参与顺序，也不抢点击 */
      if (i >= S.need) { st.node.classList.add('idle'); return; }
      var badge = S.el('i', 'pord', String(i + 1));
      st.node.appendChild(badge);
      st.node.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (!S.live()) return;
        if (st.done) return;
        if (i !== next) {
          S.tip('顺序不对：先把 ' + (next + 1) + ' 号处理掉（编号就画在图上）', true);
          st.node.classList.remove('shake');
          void st.node.offsetWidth;
          st.node.classList.add('shake');
          return;
        }
        next++;
        S.mark(st, '已处理 ' + S.done + ' / ' + S.need);
        syncNext();
      });
    });
    syncNext();
    S.prog(spec.hint || '按图上的 1→2→3 顺序点；点错不重置');
    return true;
  }

  /* ---------------- 动词 3：长按到满 ---------------- */
  /* 长按类动词统一用**墙钟**累计，不按帧累加：
     帧率低的机器上「按满 0.9 秒」不会变成按 1.4 秒，判定与手感脱钩。 */
  function vHold(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var dur = (spec.hold || 0.9);
    var active = [];
    list.forEach(function (p, i) {
      var st = S.spot(i, p);
      var fill = svgEl('rect', {
        x: st.box.x, y: st.box.y + st.box.h, width: st.box.w, height: 0,
        fill: S.accent, opacity: 0.26, 'class': 'pfill'
      });
      S.fills.appendChild(fill);
      st.fill = fill;
      st.v = 0; st.v0 = 0; st.h0 = 0; st.dur = p.hold || dur;
      st.node.classList.add('phold');
      st.node.dataset.hold = String(Math.round(st.dur * 1000));
      st.node.addEventListener('pointerdown', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (!S.live() || st.done) return;
        try { if (ev && ev.pointerId != null) st.node.setPointerCapture(ev.pointerId); } catch (_) {}
        st.v0 = st.v; st.h0 = (global.performance || Date).now();
        st.node.classList.add('holding');
      });
      var up = function () {
        if (!st.h0) return;
        var now = (global.performance || Date).now();
        st.v = Math.min(1, st.v0 + (now - st.h0) / (st.dur * 1000));
        st.h0 = 0; st.v0 = st.v;
        st.node.classList.remove('holding');
        if (S.live() && st.v >= 1) S.mark(st, '已处理 ' + S.done + ' / ' + S.need);
      };
      st.node.addEventListener('pointerup', up);
      st.node.addEventListener('pointercancel', up);
      active.push(st);
    });
    var last = 0;
    function loop(ts) {
      if (!S.live()) return;
      var now = ts || (global.performance || Date).now();
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      active.forEach(function (st) {
        if (st.done) return;
        if (st.h0) st.v = Math.min(1, st.v0 + (now - st.h0) / (st.dur * 1000));
        else if (st.v > 0) { st.v = Math.max(0, st.v - dt * 0.9); st.v0 = st.v; }
        st.fill.setAttribute('stroke-dasharray', (st.arcSpan * st.v).toFixed(2) + ' ' + st.circ.toFixed(2));
        var val = st.v * 100;
        var inB = val >= st.lo && val <= st.hi;
        st.fill.setAttribute('stroke', inB ? '#5ADCA0' : S.accent);
        if (st.needle) {
          var ang = -135 + 270 * st.v;
          st.needle.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ' ' + st.cx + ' ' + st.cy + ')');
          st.needle.setAttribute('stroke', inB ? '#5ADCA0' : '#F0C674');
        }
        st.node.classList.toggle('inband', inB);
        if (st.v >= 1) S.mark(st, '已处理 ' + S.done + ' / ' + S.need);
      });
      S.raf = global.requestAnimationFrame(loop);
    }
    S.prog(spec.hint || '按住不放，圆环充满即完成；松手会慢慢退回');
    S.raf = global.requestAnimationFrame(loop);
    return true;
  }

  /* ---------------- 动词 4：长按到位（松手落在亮带） ---------------- */
  function vHoldBand(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var dur = (spec.dur || 2.2);
    var active = [];
    list.forEach(function (p, i) {
      var st = S.spot(i, p);
      var band = p.band || spec.band || [55, 75];
      var lo = Math.max(2, Math.min(band[0], band[1]));
      var hi = Math.min(98, Math.max(band[0], band[1]));
      var cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
      var r = Math.max(16, Math.min(st.box.w, st.box.h) * 0.44);
      var circ = 2 * Math.PI * r;
      var arcSpan = circ * 0.75;
      var track = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: 'rgba(220,235,250,0.22)',
        'stroke-width': 4, 'stroke-linecap': 'round',
        'stroke-dasharray': arcSpan.toFixed(2) + ' ' + circ.toFixed(2),
        transform: 'rotate(135 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(track);
      var bandLen = arcSpan * (hi - lo) / 100;
      var bandOffset = -(arcSpan * lo / 100);
      var stripe = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: '#5ADCA0', opacity: 0.85,
        'stroke-width': 6, 'stroke-linecap': 'round', 'class': 'pband-arc',
        'stroke-dasharray': bandLen.toFixed(2) + ' ' + circ.toFixed(2),
        'stroke-dashoffset': bandOffset.toFixed(2),
        transform: 'rotate(135 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(stripe);
      var fill = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: S.accent,
        'stroke-width': 4, 'stroke-linecap': 'round', 'class': 'pfill-arc',
        'stroke-dasharray': '0 ' + circ.toFixed(2),
        transform: 'rotate(135 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(fill);
      /* 物理旋转指针 + 中心轴帽：随按住实时平滑偏转（-135° → +135°） */
      var needle = svgEl('line', {
        x1: cx, y1: cy, x2: cx, y2: (cy - r * 0.78).toFixed(1),
        stroke: '#F0C674', 'stroke-width': 3, 'stroke-linecap': 'round',
        transform: 'rotate(-135 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(needle);
      S.fills.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 4.5, fill: '#DDE3EC', stroke: '#0D141D', 'stroke-width': 1.5 }));
      st.fill = fill; st.stripe = stripe; st.needle = needle; st.cx = cx; st.cy = cy; st.arcSpan = arcSpan; st.circ = circ;
      st.v = 0; st.v0 = 0; st.h0 = 0;
      st.dur = p.dur || dur; st.lo = lo; st.hi = hi;
      st.node.classList.add('phold');
      st.node.dataset.lo = String(lo);
      st.node.dataset.hi = String(hi);
      st.node.dataset.dur = String(st.dur);
      st.node.addEventListener('pointerdown', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (!S.live() || st.done) return;
        try { if (ev && ev.pointerId != null) st.node.setPointerCapture(ev.pointerId); } catch (_) {}
        st.v0 = st.v; st.h0 = (global.performance || Date).now();
        st.node.classList.add('holding');
      });
      var release = function () {
        if (!st.h0) return;
        var now = (global.performance || Date).now();
        st.v = Math.min(1, st.v0 + (now - st.h0) / (st.dur * 1000));
        st.h0 = 0; st.v0 = st.v;
        st.node.classList.remove('holding');
        if (!S.live() || st.done) return;
        var val = st.v * 100;
        if (val >= st.lo && val <= st.hi) {
          S.mark(st, '到位 ' + S.done + ' / ' + S.need);
        } else if (val > 0) {
          S.tip(val < st.lo ? '还没到亮带，再按住一会儿' : '过头了，等它退回来再松手', true);
        }
      };
      st.node.addEventListener('pointerup', release);
      st.node.addEventListener('pointercancel', release);
      active.push(st);
    });
    var last = 0;
    function loop(ts) {
      if (!S.live()) return;
      var now = ts || (global.performance || Date).now();
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      active.forEach(function (st) {
        if (st.done) return;
        if (st.h0) st.v = Math.min(1, st.v0 + (now - st.h0) / (st.dur * 1000));
        else if (st.v > 0) { st.v = Math.max(0, st.v - dt * 0.45); st.v0 = st.v; }
        st.fill.setAttribute('stroke-dasharray', (st.arcSpan * st.v).toFixed(2) + ' ' + st.circ.toFixed(2));
        var val = st.v * 100;
        var inB = val >= st.lo && val <= st.hi;
        st.fill.setAttribute('stroke', inB ? '#5ADCA0' : S.accent);
        if (st.needle) {
          var ang = -135 + 270 * st.v;
          st.needle.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ' ' + st.cx + ' ' + st.cy + ')');
          st.needle.setAttribute('stroke', inB ? '#5ADCA0' : '#F0C674');
        }
        st.node.classList.toggle('inband', inB);
      });
      S.raf = global.requestAnimationFrame(loop);
    }
    S.prog(spec.hint || '按住推进，松手落在亮带上即完成；过头会自己退回来');
    S.raf = global.requestAnimationFrame(loop);
    return true;
  }

  /* ---------------- 动词 5：拖动到位（实体切块 + 引导线 + 吸附高光；支持同形槽位交叉配对） ---------------- */
  function vDrag(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var slotMap = list.map(function (_, idx) { return idx; });
    if (spec.cross && list.length >= 2) {
      var tries = 0;
      do {
        for (var k = slotMap.length - 1; k > 0; k--) {
          var j = Math.floor(Math.random() * (k + 1));
          var tmp = slotMap[k]; slotMap[k] = slotMap[j]; slotMap[j] = tmp;
        }
        tries++;
      } while (tries < 12 && slotMap.every(function (v, idx) { return v === idx; }));
      if (slotMap.every(function (v, idx) { return v === idx; })) {
        var sw = slotMap[0]; slotMap[0] = slotMap[1]; slotMap[1] = sw;
      }
    }
    list.forEach(function (p, i) {
      var st = S.spot(i, p, 'pdrag');
      var tp = (spec.cross && list[slotMap[i]]) ? list[slotMap[i]] : p;
      var to = tp.to || [st.box.x + st.box.w / 2 + 90, st.box.y + st.box.h / 2];
      var tr = Math.max(24, tp.toR || p.toR || 42);
      st.to = { x: to[0], y: to[1], r: tr };
      if (spec.cross && tp.hole) {
        st.holeBox = { x: tp.hole.x, y: tp.hole.y, w: tp.hole.w, h: tp.hole.h };
      }
      var origCx = st.box.x + st.box.w / 2, origCy = st.box.y + st.box.h / 2;
      var isRound = Math.abs(st.box.w - st.box.h) <= 18;
      var bayW = st.holeBox ? st.holeBox.w : st.box.w;
      var bayH = st.holeBox ? st.holeBox.h : st.box.h;
      var tg = S.el('div', 'ptarget');
      tg.dataset.i = String(i);
      if (spec.cross) {
        var tgLbl = S.el('span', 'pord', String(i + 1));
        tgLbl.style.cssText = 'position:absolute;right:6px;top:6px;pointer-events:none;';
        tg.appendChild(tgLbl);
      }
      if (isRound) {
        tg.style.left = pct(to[0] - tr, S.cx0, S.cw);
        tg.style.top = pct(to[1] - tr, S.cy0, S.ch);
        tg.style.width = (tr * 2 / S.cw * 100).toFixed(3) + '%';
        tg.style.height = (tr * 2 / S.ch * 100).toFixed(3) + '%';
      } else {
        tg.style.left = pct(to[0] - bayW / 2, S.cx0, S.cw);
        tg.style.top = pct(to[1] - bayH / 2, S.cy0, S.ch);
        tg.style.width = (bayW / S.cw * 100).toFixed(3) + '%';
        tg.style.height = (bayH / S.ch * 100).toFixed(3) + '%';
        tg.style.borderRadius = '14px';
      }
      S.layer.appendChild(tg);
      var tRing = isRound
        ? svgEl('circle', {
            cx: to[0], cy: to[1], r: tr,
            fill: 'none', stroke: S.accent, 'stroke-width': 2.2,
            'stroke-dasharray': '5 6', opacity: 0.78, 'class': 'ptarget-ring'
          })
        : svgEl('rect', {
            x: to[0] - bayW / 2, y: to[1] - bayH / 2, width: bayW, height: bayH, rx: 14,
            fill: 'none', stroke: S.accent, 'stroke-width': 2.2,
            'stroke-dasharray': '7 5', opacity: 0.82, 'class': 'ptarget-rect'
          });
      S.rings.appendChild(tRing);
      var guide = svgEl('line', {
        x1: origCx, y1: origCy, x2: to[0], y2: to[1],
        stroke: S.accent, 'stroke-width': 2.4, opacity: '0', 'class': 'drag-guide'
      });
      S.rings.appendChild(guide);

      var dcid = 'ptDragMask' + (clipSeq++), fId = 'ptFeather' + (clipSeq++);
      var flt = svgEl('filter', { id: fId, x: '-10%', y: '-10%', width: '120%', height: '120%' });
      flt.appendChild(svgEl('feGaussianBlur', { stdDeviation: '1.8' }));
      S.defs.appendChild(flt);
      var dmask = svgEl('mask', { id: dcid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: S.img.w, height: S.img.h });
      dmask.appendChild(isRound
        ? svgEl('circle', { cx: origCx, cy: origCy, r: Math.min(st.box.w, st.box.h) * 0.47, fill: '#fff', filter: 'url(#' + fId + ')' })
        : svgEl('rect', { x: st.box.x + 2, y: st.box.y + 2, width: st.box.w - 4, height: st.box.h - 4, rx: 12, fill: '#fff', filter: 'url(#' + fId + ')' }));
      S.defs.appendChild(dmask);
      var originShade = isRound
        ? svgEl('circle', { cx: origCx, cy: origCy, r: Math.min(st.box.w, st.box.h) * 0.48, fill: '#070B10', opacity: '0', 'pointer-events': 'none' })
        : svgEl('rect', { x: st.box.x + 2, y: st.box.y + 2, width: st.box.w - 4, height: st.box.h - 4, rx: 12, fill: '#070B10', opacity: '0', 'pointer-events': 'none' });
      S.moved.appendChild(originShade);
      var dragWrap = svgEl('g', { opacity: '0', 'pointer-events': 'none' });
      var dragClip = svgEl('g', { mask: 'url(#' + dcid + ')' });
      dragClip.appendChild(svgEl('image', { href: S.image, x: 0, y: 0, width: S.img.w, height: S.img.h }));
      dragWrap.appendChild(dragClip);
      var dragRim = isRound
        ? svgEl('circle', { cx: origCx, cy: origCy, r: Math.min(st.box.w, st.box.h) * 0.47, fill: 'none', stroke: S.accent, 'stroke-width': 2.5, opacity: '0.88' })
        : svgEl('rect', { x: st.box.x + 2, y: st.box.y + 2, width: st.box.w - 4, height: st.box.h - 4, rx: 12, fill: 'none', stroke: S.accent, 'stroke-width': 2.5, opacity: '0.88' });
      dragWrap.appendChild(dragRim);
      S.moved.appendChild(dragWrap);

      function isNearTarget(pt) {
        if (isRound) return Math.hypot(pt.x - st.to.x, pt.y - st.to.y) <= st.to.r * 1.15;
        return Math.abs(pt.x - st.to.x) <= bayW * 0.56 && Math.abs(pt.y - st.to.y) <= bayH * 0.65;
      }
      var grab = null, pid = null, grabImg = null;
      function onMove(ev) {
        if (!grab || (pid != null && ev.pointerId !== pid)) return;
        var cur = S.toImg(ev.clientX, ev.clientY);
        var idx = cur.x - grabImg.x, idy = cur.y - grabImg.y;
        dragWrap.setAttribute('transform', 'translate(' + idx.toFixed(1) + ' ' + idy.toFixed(1) + ')');
        var near = isNearTarget(cur);
        tg.classList.toggle('snap', near);
        dragRim.setAttribute('stroke', near ? '#5ADCA0' : S.accent);
      }
      function onUp(ev) {
        if (!grab || (pid != null && ev.pointerId !== pid)) return;
        var dx = ev.clientX - grab.x, dy = ev.clientY - grab.y;
        grab = null;
        st.node.classList.remove('dragging');
        tg.classList.remove('snap');
        guide.setAttribute('opacity', '0');
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('pointerup', onUp);
        global.removeEventListener('pointercancel', onUp);
        var ip = S.toImg(ev.clientX, ev.clientY);
        if (isNearTarget(ip)) {
          if (tRing.parentNode) tRing.parentNode.removeChild(tRing);
          if (tg.parentNode) tg.parentNode.removeChild(tg);
          if (guide.parentNode) guide.parentNode.removeChild(guide);
          originShade.setAttribute('opacity', '0.82');
          /* 1:1 严丝合缝落槽：抓起 1.04 → 压实回 1.00 完美贴合右侧剪影，不再缩水 */
          var curDx = ip.x - grabImg.x, curDy = ip.y - grabImg.y;
          var snapX = st.to.x - origCx, snapY = st.to.y - origCy;
          var t0 = (global.performance || Date).now(), dur = 210;
          var bx = st.to.x - bayW / 2, by = st.to.y - bayH / 2;
          var clampL = svgEl('path', {
            d: 'M' + (bx + 18) + ',' + (by + 4) + ' L' + (bx + 2) + ',' + (by + 4) +
               ' L' + (bx + 2) + ',' + (by + bayH - 4) + ' L' + (bx + 18) + ',' + (by + bayH - 4),
            fill: 'none', stroke: '#5ADCA0', 'stroke-width': 4, 'stroke-linecap': 'round', opacity: '0', 'pointer-events': 'none'
          });
          var clampR = svgEl('path', {
            d: 'M' + (bx + bayW - 18) + ',' + (by + 4) + ' L' + (bx + bayW - 2) + ',' + (by + 4) +
               ' L' + (bx + bayW - 2) + ',' + (by + bayH - 4) + ' L' + (bx + bayW - 18) + ',' + (by + bayH - 4),
            fill: 'none', stroke: '#5ADCA0', 'stroke-width': 4, 'stroke-linecap': 'round', opacity: '0', 'pointer-events': 'none'
          });
          S.moved.appendChild(clampL);
          S.moved.appendChild(clampR);
          var flash = svgEl('rect', {
            x: bx, y: by, width: bayW, height: bayH, rx: 12,
            fill: '#5ADCA0', opacity: '0', 'pointer-events': 'none'
          });
          S.moved.appendChild(flash);
          dragRim.setAttribute('stroke', spec.lockClick ? '#F0C674' : '#5ADCA0');
          dragRim.setAttribute('stroke-width', '2.2');
          function finishLock() {
            clampL.setAttribute('opacity', '1');
            clampR.setAttribute('opacity', '1');
            clampL.setAttribute('transform', 'translate(0 0)');
            clampR.setAttribute('transform', 'translate(0 0)');
            dragRim.setAttribute('opacity', '0');
            if (flash.parentNode) flash.parentNode.removeChild(flash);
            S.mark(st, '已插入锁紧 ' + (S.done + 1) + ' / ' + S.need);
          }
          (function seat(now) {
            var p = Math.min(1, (now - t0) / dur);
            var e = 1 - Math.pow(1 - p, 3);
            var tx = curDx + (snapX - curDx) * e;
            var ty = curDy + (snapY - curDy) * e;
            var sc = 1.04 - 0.04 * e; /* 1.04 → 1.00 严格 1:1 贴合凹槽 */
            dragWrap.setAttribute('transform',
              'translate(' + (origCx + tx).toFixed(1) + ' ' + (origCy + ty).toFixed(1) + ') ' +
              'scale(' + sc.toFixed(3) + ') ' +
              'translate(' + (-origCx).toFixed(1) + ' ' + (-origCy).toFixed(1) + ')');
            dragWrap.setAttribute('opacity', '1');
            if (!spec.lockClick) {
              var cp = Math.max(0, (p - 0.35) / 0.65);
              var ce = 1 - Math.pow(1 - cp, 3);
              clampL.setAttribute('opacity', ce.toFixed(2));
              clampR.setAttribute('opacity', ce.toFixed(2));
              clampL.setAttribute('transform', 'translate(' + (-20 * (1 - ce)).toFixed(1) + ' 0)');
              clampR.setAttribute('transform', 'translate(' + (20 * (1 - ce)).toFixed(1) + ' 0)');
              flash.setAttribute('opacity', (Math.sin(cp * Math.PI) * 0.32).toFixed(2));
            }
            if (p < 1 && dragWrap.isConnected) global.requestAnimationFrame(seat);
            else if (spec.lockClick) {
              st.node.style.pointerEvents = 'none';
              var lbtn = S.el('button', 'pdrag-lock-btn', '点击锁紧卡爪');
              lbtn.style.left = pct(st.to.x, S.cx0, S.cw);
              lbtn.style.top = pct(st.to.y, S.cy0, S.ch);
              lbtn.addEventListener('click', function (ev2) {
                if (ev2 && ev2.stopPropagation) ev2.stopPropagation();
                if (!S.live() || st.done) return;
                if (lbtn.parentNode) lbtn.parentNode.removeChild(lbtn);
                finishLock();
              });
              S.layer.appendChild(lbtn);
              S.tip('已就位，点击绿色卡爪锁紧固定');
            } else {
              finishLock();
            }
          })(t0);
        } else {
          dragWrap.setAttribute('opacity', '0');
          dragWrap.setAttribute('transform', '');
          originShade.setAttribute('opacity', '0');
          if (Math.abs(dx) + Math.abs(dy) > 6) S.tip('请拖进闪烁的圆形槽位，变绿时松手', true);
        }
      }
      st.node.addEventListener('pointerdown', function (ev) {
        if (!S.live() || st.done) return;
        ev.preventDefault();
        grab = { x: ev.clientX, y: ev.clientY };
        grabImg = S.toImg(ev.clientX, ev.clientY);
        pid = ev.pointerId;
        st.node.classList.add('dragging');
        originShade.setAttribute('opacity', '0.72');
        dragWrap.setAttribute('opacity', '1');
        guide.setAttribute('opacity', '0.85');
        global.addEventListener('pointermove', onMove);
        global.addEventListener('pointerup', onUp);
        global.addEventListener('pointercancel', onUp);
      });
    });
    S.prog(spec.hint || '按住带「拖」标的零件，沿虚线拖入发光槽位；变绿松手即嵌入');
    return true;
  }

  /* ---------------- 动词 7：激光扫描条（拖拽光束扫过标签） ---------------- */
  function vScan(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var tags = list.slice(0, S.need).map(function (p, i) {
      var st = S.spot(i, p, 'pscan-tag');
      st.node.style.pointerEvents = 'none';
      var prog = S.el('div', 'pscan-prog');
      var stamp = S.el('div', 'pscan-stamp', spec.stamp || 'VERIFIED ✓');
      st.node.appendChild(prog);
      st.node.appendChild(stamp);
      st.progEl = prog;
      st.v = 0;
      return st;
    });
    var barY = S.cy0 + S.ch * 0.12;
    var bar = S.el('div', 'pscan-bar');
    bar.appendChild(S.el('div', 'pscan-beam'));
    bar.appendChild(S.el('div', 'pscan-grip', '▲▼ 拖住激光条上下扫描标签'));
    S.layer.appendChild(bar);
    function syncBar() { bar.style.top = pct(barY, S.cy0, S.ch); }
    syncBar();

    var dragging = false, pid = null;
    function moveTo(ev) {
      var ip = S.toImg(ev.clientX, ev.clientY);
      barY = Math.max(S.cy0 + 16, Math.min(S.cy0 + S.ch - 16, ip.y));
      syncBar();
    }
    S.layer.addEventListener('pointerdown', function (ev) {
      if (!S.live()) return;
      ev.preventDefault();
      dragging = true; pid = ev.pointerId;
      moveTo(ev);
    });
    global.addEventListener('pointermove', function (ev) {
      if (!dragging || (pid != null && ev.pointerId !== pid) || !S.live()) return;
      moveTo(ev);
    });
    var endDrag = function (ev) {
      if (!dragging || (pid != null && ev.pointerId !== pid)) return;
      dragging = false; pid = null;
    };
    global.addEventListener('pointerup', endDrag);
    global.addEventListener('pointercancel', endDrag);

    var last = 0, scanDur = spec.scanDur || 0.36;
    function loop(ts) {
      if (!S.live()) return;
      var dt = last ? Math.min(0.06, (ts - last) / 1000) : 0.016;
      last = ts;
      tags.forEach(function (st) {
        if (st.done) return;
        var hit = barY >= st.box.y - 14 && barY <= st.box.y + st.box.h + 14;
        st.node.classList.toggle('scanning', hit);
        if (hit) {
          st.v = Math.min(1, st.v + dt / scanDur);
          st.progEl.style.width = (st.v * 100).toFixed(1) + '%';
          if (st.v >= 1) {
            st.node.classList.remove('scanning');
            S.mark(st, '已扫描 ' + (S.done + 1) + ' / ' + S.need);
          }
        }
      });
      S.raf = global.requestAnimationFrame(loop);
    }
    S.prog(spec.hint || '按住激光扫描条上下扫过每个标签，读条满即核验通过');
    S.raf = global.requestAnimationFrame(loop);
    return true;
  }

  /* ---------------- 动词 8：真实图内实体推杆 / 滑块 / 锁扣（零假进度条！） ---------------- */
  function vSlide(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    list.slice(0, S.need).forEach(function (p, i) {
      var st = S.spot(i, p, 'pslide');
      var b = st.box;
      /* 方向支持每根独立指定（如操作台看灯决定上推/下拉），也支持统一 dir */
      var dir = (spec.dirs && spec.dirs[i]) || spec.dir || 'up';
      var band = (spec.bands && spec.bands[i]) || spec.band || null;
      var bubble = !!spec.bubble; /* 货架校准：联动上方水平仪气泡 */
      var hh = Math.max(26, Math.min(44, b.h * 0.14));
      var hx = b.x + b.w * 0.12, hw = b.w * 0.76, hy = b.y + b.h * 0.5 - hh / 2;
      var travelTop = b.y + b.h * 0.08, travelBot = b.y + b.h * 0.92 - hh;
      var railX = b.x + b.w * 0.5 - 4, railY0 = travelTop + hh * 0.5, railY1 = travelBot + hh * 0.5;
      /* 1. 保留原图底板，在轨道中心叠加细长导轨槽 + 进度填充条（不再裁切原图方块遮挡） */
      S.fills.appendChild(svgEl('rect', {
        x: railX, y: railY0, width: 8, height: Math.max(10, railY1 - railY0), rx: 4,
        fill: 'rgba(6,10,16,0.68)', stroke: 'rgba(220,235,250,0.22)', 'stroke-width': 1.2, 'pointer-events': 'none'
      }));
      var railFill = svgEl('rect', {
        x: railX + 1.5, y: railY0, width: 5, height: 0, rx: 2.5,
        fill: S.accent, opacity: '0.88', 'pointer-events': 'none'
      });
      S.fills.appendChild(railFill);
      /* 2. 实体金属推杆拨头：横跨滑槽的拟物推杆，带防滑纹与指示灯条 */
      var handleWrap = svgEl('g', { 'pointer-events': 'none' });
      handleWrap.appendChild(svgEl('rect', {
        x: hx, y: hy + 3, width: hw, height: hh, rx: 9,
        fill: 'rgba(0,0,0,0.48)'
      }));
      handleWrap.appendChild(svgEl('rect', {
        x: hx, y: hy, width: hw, height: hh, rx: 9,
        fill: '#263140'
      }));
      var handleRim = svgEl('rect', {
        x: hx + 1, y: hy + 1, width: hw - 2, height: hh - 2, rx: 8,
        fill: 'none', stroke: S.accent, 'stroke-width': 2.2, opacity: '0.9'
      });
      handleWrap.appendChild(handleRim);
      handleWrap.appendChild(svgEl('rect', {
        x: hx + hw * 0.22, y: hy + hh * 0.40, width: hw * 0.56, height: Math.max(4, hh * 0.20), rx: 2,
        fill: S.accent, opacity: '0.92'
      }));
      S.moved.appendChild(handleWrap);

      if (band) {
        var bEl = S.el('div', 'pslide-band');
        bEl.style.top = (100 - band[1]) + '%';
        bEl.style.height = (band[1] - band[0]) + '%';
        st.node.appendChild(bEl);
      }
      /* 货架校准：联动上方绿色水平仪气泡 */
      var bubDot = null;
      if (bubble) {
        var bCx = b.x + b.w / 2, bCy = b.y - 110;
        S.fills.appendChild(svgEl('line', { x1: bCx, y1: bCy - 18, x2: bCx, y2: bCy + 18, stroke: '#5ADCA0', 'stroke-width': 2, opacity: '0.8' }));
        bubDot = svgEl('ellipse', { cx: bCx, cy: bCy, rx: 16, ry: 9, fill: '#9EFFC8', stroke: '#0A2418', 'stroke-width': 2 });
        S.moved.appendChild(bubDot);
      }
      var hintTxt = bubble ? '↕ 调平气泡' : (band ? '↕ 对准绿区' : (dir === 'down' ? '▼ 下拉锁紧' : '▲ 上推到位'));
      var hintEl = S.el('div', 'pslide-hint', hintTxt);
      st.node.appendChild(hintEl);

      /* 初始位置：气泡/音准模式给错开的初始值，方向模式放在起始端 */
      var t = bubble ? (i % 2 === 0 ? 0.14 : 0.86) : (band ? 0.12 : (dir === 'down' ? 0.92 : 0.08));
      var dragging = false, pid = null;
      function render() {
        var curTop = travelBot - t * (travelBot - travelTop);
        var dy = curTop - hy;
        handleWrap.setAttribute('transform', 'translate(0 ' + dy.toFixed(1) + ')');
        var curMid = curTop + hh * 0.5;
        if (dir === 'down') {
          railFill.setAttribute('y', railY0.toFixed(1));
          railFill.setAttribute('height', Math.max(0, curMid - railY0).toFixed(1));
        } else {
          railFill.setAttribute('y', curMid.toFixed(1));
          railFill.setAttribute('height', Math.max(0, railY1 - curMid).toFixed(1));
        }
        if (bubDot) {
          var offX = (t - 0.5) * 110;
          var ok = Math.abs(t - 0.5) <= 0.1;
          bubDot.setAttribute('transform', 'translate(' + offX.toFixed(1) + ' 0)');
          bubDot.setAttribute('fill', ok ? '#5ADCA0' : '#F0C674');
          handleRim.setAttribute('stroke', ok ? '#5ADCA0' : S.accent);
          railFill.setAttribute('fill', ok ? '#5ADCA0' : S.accent);
        } else if (band) {
          var v = t * 100, inB = v >= band[0] && v <= band[1];
          handleRim.setAttribute('stroke', inB ? '#5ADCA0' : S.accent);
          railFill.setAttribute('fill', inB ? '#5ADCA0' : S.accent);
        }
      }
      render();
      function updateFromEvent(ev) {
        var ip = S.toImg(ev.clientX, ev.clientY);
        var norm = (travelBot - (ip.y - hh / 2)) / Math.max(1, travelBot - travelTop);
        t = Math.max(0, Math.min(1, norm));
        render();
      }
      function lockSpot() {
        t = bubble ? 0.5 : (band ? (band[0] + band[1]) / 200 : (dir === 'down' ? 0.04 : 0.96));
        render();
        handleRim.setAttribute('stroke', '#5ADCA0');
        handleRim.setAttribute('opacity', '0.9');
        if (spec.airflow) {
          for (var a = 0; a < 3; a++) {
            var ax = b.x + b.w * (0.28 + a * 0.22);
            S.fx.appendChild(svgEl('line', {
              x1: ax, y1: b.y + b.h * 0.85, x2: ax, y2: b.y + b.h * 0.12,
              stroke: '#5ADCA0', 'stroke-width': 2.6, 'class': 'vent-air'
            }));
          }
        }
        S.mark(st, '已到位 ' + (S.done + 1) + ' / ' + S.need);
      }
      function onMove(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid) || st.done) return;
        updateFromEvent(ev);
        if (!band && !bubble) {
          if ((dir === 'up' && t >= 0.86) || (dir === 'down' && t <= 0.14)) { onUp(ev); lockSpot(); }
        }
      }
      function onUp(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid)) return;
        dragging = false; pid = null;
        st.node.classList.remove('dragging');
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('pointerup', onUp);
        global.removeEventListener('pointercancel', onUp);
        if (st.done) return;
        if (bubble) {
          if (Math.abs(t - 0.5) <= 0.11) lockSpot();
          else S.tip('请拖动液压手柄，让上方水平仪气泡居中对齐绿线', true);
        } else if (band) {
          var v = t * 100;
          if (v >= band[0] && v <= band[1]) lockSpot();
          else S.tip('请将金属滑块推入绿色目标区间后松手', true);
        } else if ((dir === 'up' && t >= 0.8) || (dir === 'down' && t <= 0.2)) {
          lockSpot();
        } else {
          S.tip(dir === 'down' ? '按住真实手柄继续向下拉到底部' : '按住真实手柄继续向上推到顶部', true);
        }
      }
      st.node.addEventListener('pointerdown', function (ev) {
        if (!S.live() || st.done) return;
        ev.preventDefault();
        dragging = true; pid = ev.pointerId;
        st.node.classList.add('dragging');
        updateFromEvent(ev);
        global.addEventListener('pointermove', onMove);
        global.addEventListener('pointerup', onUp);
        global.addEventListener('pointercancel', onUp);
      });
    });
    S.prog(spec.hint || '直接按住图里的金属手柄上下拖动到位');
    return true;
  }

  /* ---------------- 动词 9：旋转阀门 / 旋钮调频（支持目标刻度对齐！） ---------------- */
  function vTurn(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var targetDeg = spec.deg || 270;
    var bands = spec.targetBands || null; /* [loDeg, hiDeg] 每枚旋钮的目标绿色刻度区间 */
    list.slice(0, S.need).forEach(function (p, i) {
      var st = S.spot(i, p, 'pturn');
      var cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
      var r = Math.max(22, Math.min(st.box.w, st.box.h) * 0.48);
      var circ = 2 * Math.PI * r;
      var tb = bands && bands[i];
      S.fills.appendChild(svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: 'rgba(220,235,250,0.22)', 'stroke-width': 4
      }));
      if (tb) {
        var span = (tb[1] - tb[0]) / 360 * circ;
        var off = -(tb[0] / 360 * circ);
        S.fills.appendChild(svgEl('circle', {
          cx: cx, cy: cy, r: r, fill: 'none', stroke: '#5ADCA0', 'stroke-width': 7, opacity: '0.78',
          'stroke-dasharray': span.toFixed(1) + ' ' + circ.toFixed(1),
          'stroke-dashoffset': off.toFixed(1),
          transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
        }));
      }
      var arc = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: S.accent, 'stroke-width': 4.5,
        'stroke-linecap': 'round', 'stroke-dasharray': '0 ' + circ.toFixed(1),
        transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(arc);
      var dot = svgEl('circle', { cx: cx, cy: (cy - r).toFixed(1), r: 6, fill: S.accent, stroke: '#081018', 'stroke-width': 1.8 });
      S.fills.appendChild(dot);
      var staticOverlay = null;
      if (spec.staticNoise) {
        staticOverlay = svgEl('rect', {
          x: st.box.x - 16, y: st.box.y - st.box.h * 1.48, width: st.box.w + 32, height: st.box.h * 1.0,
          rx: 10, fill: 'rgba(170,215,245,0.52)', stroke: 'rgba(220,245,255,0.45)', 'stroke-dasharray': '6 4'
        });
        S.fills.appendChild(staticOverlay);
      }
      var degEl = S.el('div', 'pturn-deg', tb ? '↻ 对准绿区' : '↻ 0°');
      st.node.appendChild(degEl);

      var acc = 0, curDeg = 0, lastAng = null, dragging = false, pid = null;
      function inBand() {
        if (!tb) return acc >= targetDeg;
        var d = ((curDeg % 360) + 360) % 360;
        return d >= tb[0] && d <= tb[1];
      }
      function render() {
        var frac = tb ? (((curDeg % 360) + 360) % 360) / 360 : Math.min(1, acc / targetDeg);
        var ok = inBand();
        if (!tb) arc.setAttribute('stroke-dasharray', (circ * frac).toFixed(1) + ' ' + circ.toFixed(1));
        arc.setAttribute('stroke', ok ? '#5ADCA0' : S.accent);
        var rot = tb ? curDeg : acc;
        dot.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' ' + cx + ' ' + cy + ')');
        dot.setAttribute('fill', ok ? '#5ADCA0' : S.accent);
        degEl.textContent = st.done ? '✓ 已校准' : (tb ? (ok ? '✓ 松手锁定' : '↻ ' + Math.round(((curDeg % 360) + 360) % 360) + '°') : '↻ ' + Math.round(acc) + '°');
        if (st.movedImg) {
          st.moved.setAttribute('opacity', '1');
          st.movedImg.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' ' + cx + ' ' + cy + ')');
        }
        if (staticOverlay) {
          var clarity = tb ? (ok ? 1 : Math.max(0, 1 - Math.abs((((curDeg % 360) + 360) % 360) - (tb[0] + tb[1]) / 2) / 140)) : frac;
          staticOverlay.setAttribute('opacity', (1 - clarity).toFixed(2));
        }
      }
      function angleOf(ev) {
        var ip = S.toImg(ev.clientX, ev.clientY);
        return Math.atan2(ip.y - cy, ip.x - cx) * 180 / Math.PI;
      }
      function onMove(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid) || st.done) return;
        var a = angleOf(ev);
        if (lastAng != null) {
          var da = a - lastAng;
          if (da > 180) da -= 360;
          if (da < -180) da += 360;
          curDeg += da;
          acc = Math.min(targetDeg, acc + Math.abs(da));
          render();
          if (!tb && acc >= targetDeg) {
            onUp(ev);
            if (staticOverlay && staticOverlay.parentNode) staticOverlay.parentNode.removeChild(staticOverlay);
            S.mark(st, '已旋紧 ' + (S.done + 1) + ' / ' + S.need);
          }
        }
        lastAng = a;
      }
      function onUp(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid)) return;
        dragging = false; pid = null; lastAng = null;
        st.node.classList.remove('dragging');
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('pointerup', onUp);
        global.removeEventListener('pointercancel', onUp);
        if (st.done) return;
        if (tb) {
          if (inBand()) {
            if (staticOverlay && staticOverlay.parentNode) staticOverlay.parentNode.removeChild(staticOverlay);
            S.mark(st, '已校准 ' + (S.done + 1) + ' / ' + S.need);
            render();
          } else {
            S.tip('请将金属轮盘指针转进绿色刻度带后松手', true);
          }
        }
      }
      st.node.addEventListener('pointerdown', function (ev) {
        if (!S.live() || st.done) return;
        ev.preventDefault();
        dragging = true; pid = ev.pointerId; lastAng = angleOf(ev);
        st.node.classList.add('dragging');
        global.addEventListener('pointermove', onMove);
        global.addEventListener('pointerup', onUp);
        global.addEventListener('pointercancel', onUp);
      });
    });
    S.prog(spec.hint || (bands ? '绕圈转动真实金属手轮，将指针停在绿色刻度带松手' : '按住旋钮绕圈转动，转满进度环即锁定'));
    return true;
  }

  /* ---------------- 动词 10：擦拭清洁（按住来回擦除污渍） ---------------- */
  function vScrub(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var stains = list.slice(0, S.need).map(function (p, i) {
      var st = S.spot(i, p, 'pscrub-spot');
      st.node.style.pointerEvents = 'none';
      var cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
      var rx = st.box.w * 0.46, ry = st.box.h * 0.38;
      var sg = svgEl('g', { 'class': 'spot-stain', opacity: '0.92' });
      sg.appendChild(svgEl('ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: '#3B2818', opacity: '0.84' }));
      sg.appendChild(svgEl('ellipse', { cx: cx - rx * 0.24, cy: cy + ry * 0.16, rx: rx * 0.68, ry: ry * 0.56, fill: '#26180C', opacity: '0.78' }));
      sg.appendChild(svgEl('ellipse', { cx: cx + rx * 0.26, cy: cy - ry * 0.14, rx: rx * 0.5, ry: ry * 0.44, fill: '#5C3F23', opacity: '0.62' }));
      S.fills.appendChild(sg);
      st.stainEl = sg;
      st.dirt = 1;
      return st;
    });
    var scrubLayer = S.el('div', 'pscrub-layer');
    var cloth = S.el('div', 'pscrub-cloth');
    scrubLayer.appendChild(cloth);
    S.layer.appendChild(scrubLayer);

    var rubbing = false, lastPt = null, bubTick = 0;
    function moveCloth(ev) {
      var r = S.wrap.getBoundingClientRect();
      cloth.style.left = (ev.clientX - r.left).toFixed(1) + 'px';
      cloth.style.top = (ev.clientY - r.top).toFixed(1) + 'px';
    }
    scrubLayer.addEventListener('pointerdown', function (ev) {
      if (!S.live()) return;
      ev.preventDefault();
      rubbing = true;
      lastPt = S.toImg(ev.clientX, ev.clientY);
      cloth.classList.add('on');
      moveCloth(ev);
    });
    scrubLayer.addEventListener('pointermove', function (ev) {
      moveCloth(ev);
      if (!rubbing || !S.live()) return;
      var cur = S.toImg(ev.clientX, ev.clientY);
      var dist = lastPt ? Math.hypot(cur.x - lastPt.x, cur.y - lastPt.y) : 0;
      lastPt = cur;
      if (dist < 2) return;
      stains.forEach(function (st) {
        if (st.done) return;
        var b = st.box;
        if (cur.x >= b.x - 24 && cur.x <= b.x + b.w + 24 && cur.y >= b.y - 24 && cur.y <= b.y + b.h + 24) {
          st.dirt = Math.max(0, st.dirt - dist / 210);
          st.stainEl.setAttribute('opacity', (st.dirt * 0.92).toFixed(2));
          if ((++bubTick) % 3 === 0) {
            var bub = svgEl('circle', {
              cx: cur.x + (Math.random() - 0.5) * 18, cy: cur.y + (Math.random() - 0.5) * 18,
              r: 4 + Math.random() * 4, fill: 'rgba(180,245,255,0.65)', stroke: '#fff', 'stroke-width': 1,
              'class': 'scrub-bubble'
            });
            S.fx.appendChild(bub);
            setTimeout(function () { if (bub.parentNode) bub.parentNode.removeChild(bub); }, 500);
          }
          if (st.dirt <= 0.08) {
            if (st.stainEl.parentNode) st.stainEl.parentNode.removeChild(st.stainEl);
            S.mark(st, '已擦净 ' + (S.done + 1) + ' / ' + S.need);
          }
        }
      });
    });
    var endRub = function () { rubbing = false; lastPt = null; cloth.classList.remove('on'); };
    global.addEventListener('pointerup', endRub);
    global.addEventListener('pointercancel', endRub);
    S.prog(spec.hint || '按住鼠标在污渍上来回擦拭，起泡擦净全部污渍');
    return true;
  }

  /* ---------------- 动词 6：节奏点按（准星进亮带时点） ---------------- */
  function vAim(S, spec, plate) {
    var lane = (plate.lanes && plate.lanes[0]) || spec.lane;
    if (!lane) return false;
    S.need = Math.max(1, spec.n || 4);
    var b = boxOf({ x: lane.x, y: lane.y, w: lane.w, h: lane.h });
    var st = S.spot(0, { x: b.x, y: b.y, w: b.w, h: b.h, order: 1, role: 'lane' }, 'paim');
    st.node.dataset.verb = 'aim';
    var band = lane.band || [0.44, 0.56];
    var lo = Math.max(0, Math.min(band[0], band[1]));
    var hi = Math.min(1, Math.max(band[0], band[1]));
    st.node.dataset.lo = String(lo);
    st.node.dataset.hi = String(hi);
    /* 亮带：图上被标出来的那一段，命中区就是它 */
    var zone = S.el('div', 'paim-band');
    zone.style.left = (lo * 100).toFixed(2) + '%';
    zone.style.width = ((hi - lo) * 100).toFixed(2) + '%';
    st.node.appendChild(zone);
    var mk = S.el('div', 'paim-mk');
    st.node.appendChild(mk);

    var period = Math.max(0.6, lane.period || 1.8);
    var pos = 0, dir = 1, hits = 0, last = 0;
    function inBand() { return pos >= lo && pos <= hi; }
    function loop(ts) {
      if (!S.live()) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      pos += dir * dt / period;
      if (pos >= 1) { pos = 1; dir = -1; }
      if (pos <= 0) { pos = 0; dir = 1; }
      mk.style.left = (pos * 100).toFixed(2) + '%';
      st.node.dataset.inband = inBand() ? '1' : '0';
      S.raf = global.requestAnimationFrame(loop);
    }
    st.node.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      if (!S.live()) return;
      if (!inBand()) { S.tip('脱靶了，等准星进亮带再点；不扣进度', true); return; }
      hits++;
      S.done = hits;
      S.pop(b);
      st.node.classList.remove('hit');
      void st.node.offsetWidth;
      st.node.classList.add('hit');
      S.prog('命中 ' + hits + ' / ' + S.need);
      if (hits >= S.need) {
        S.close(st);
        S.finish(spec.win || '校准完成 · 任务成功');
      }
    });
    S.prog(spec.hint || '准星扫进亮带时点击；脱靶不扣进度');
    S.raf = global.requestAnimationFrame(loop);
    return true;
  }

  var VERBS = { tap: vTap, tapSeq: vTapSeq, hold: vHold, holdBand: vHoldBand, drag: vDrag, aim: vAim,
    scan: vScan, slide: vSlide, turn: vTurn, scrub: vScrub };

  /* host = { el, cfg, setProg, settle, tip, api, fallback }
     返回 false 表示「这块板 / 这个动词本引擎接不了」，由调用方回退旧玩法。 */
  function build(bd, plate, spec, host) {
    host = host || {};
    spec = spec || {};
    if (!bd || !plate || !plate.size) return false;
    var verb = spec.verb || 'tap';
    var fn = VERBS[verb];
    if (!fn) return false;                 /* 未实现动词：明确回退，不写半成品 */
    if (!plate.spots && verb !== 'aim') return false;

    var S = scaffold(bd, plate, spec, host);
    if (!S) return false;
    global.__SKPlateState = function () {
      return { verb: verb, dead: S.dead, finished: S.finished, need: S.need, done: S.done,
        apiDone: !!(host.api && host.api.done), spots: (S.spots || []).length };
    };
    var ok = fn(S, spec, plate);
    if (ok === false) {
      S.dead = true;
      if (S.wrap.parentNode) S.wrap.parentNode.removeChild(S.wrap);
      return false;
    }
    return true;
  }

  var api = {
    version: 2,
    verbs: Object.freeze(Object.keys(VERBS)),
    build: build
  };

  global.SKPlateTask = api;
})(typeof window !== 'undefined' ? window : globalThis);

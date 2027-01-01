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

  /* 工业四角定位括弧（替代生硬整圈绿框/红框，保持硬朗直角机械感） */
  function makeBrackets(x, y, w, h, color, len, sw) {
    var l = Math.max(8, Math.min(len || 16, w * 0.28, h * 0.28));
    var d =
      'M' + x.toFixed(1) + ',' + (y + l).toFixed(1) + ' L' + x.toFixed(1) + ',' + y.toFixed(1) + ' L' + (x + l).toFixed(1) + ',' + y.toFixed(1) +
      ' M' + (x + w - l).toFixed(1) + ',' + y.toFixed(1) + ' L' + (x + w).toFixed(1) + ',' + y.toFixed(1) + ' L' + (x + w).toFixed(1) + ',' + (y + l).toFixed(1) +
      ' M' + x.toFixed(1) + ',' + (y + h - l).toFixed(1) + ' L' + x.toFixed(1) + ',' + (y + h).toFixed(1) + ' L' + (x + l).toFixed(1) + ',' + (y + h).toFixed(1) +
      ' M' + (x + w - l).toFixed(1) + ',' + (y + h).toFixed(1) + ' L' + (x + w).toFixed(1) + ',' + (y + h).toFixed(1) + ' L' + (x + w).toFixed(1) + ',' + (y + h - l).toFixed(1);
    return svgEl('path', {
      d: d, fill: 'none', stroke: color || SKPal.red,
      'stroke-width': sw || 2.4, 'stroke-linecap': 'square', 'pointer-events': 'none'
    });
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
      /* 不再切出整块圆形贴纸旋转，保留原图结构完整，仅做微亮反馈 */
      st.moved.setAttribute('opacity', '0');
    } else if (f.k === 'slide' && m) {
      /* 有真实视频雪碧图或避免生硬贴图平移时，不再对静态贴图做整块位移 */
      st.moved.setAttribute('opacity', '0');
    } else if (m && f.s != null) {
      var sc = f.s;
      m.setAttribute('transform', 'translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') scale(' + sc + ') translate(' + (-cx).toFixed(1) + ' ' + (-cy).toFixed(1) + ')');
    }
    /* 克制的极简状态微灯（去掉显眼的绿色方框角标） */
    var dotR = Math.max(4, Math.min(b.w, b.h) * 0.04);
    var lx = b.x + b.w - dotR * 2.2, ly = b.y + dotR * 2.2;
    var badge = svgEl('g', { 'class': 'spot-done-mark' });
    badge.appendChild(svgEl('circle', { cx: lx, cy: ly, r: dotR, fill: SKPal.greenBright, stroke: 'rgba(8,14,18,0.85)', 'stroke-width': 1.5 }));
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
    /* 任意常见桌面比例（16:10 / 3:2 / 16:9 / 21:9）等比居中 cover 铺满全屏：
       零上下黑区、绝不压扁圆形、热点与底图 1:1 严格对齐；仅极端竖屏回退 contain */
    var isWide = (cw / ch) >= 1.5;
    function fitWrap() {
      var availW = bd.clientWidth || global.innerWidth || 1280;
      var availH = bd.clientHeight || global.innerHeight || 720;
      var viewRatio = availW / Math.max(1, availH);
      var useCover = isWide ? (viewRatio >= 1.25 && viewRatio <= 2.35) : (viewRatio >= 0.75 && viewRatio <= 1.45);
      var scale = useCover
        ? Math.max(availW / cw, availH / ch)
        : Math.min(availW / cw, availH / ch);
      var dispW = Math.max(120, cw * scale), dispH = Math.max(120, ch * scale);
      wrap.style.width = dispW.toFixed(1) + 'px';
      wrap.style.height = dispH.toFixed(1) + 'px';
      wrap.style.aspectRatio = cw + ' / ' + ch;
    }
    fitWrap();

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
    mask.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: SKPal.n000 }));
    var holes = svgEl('g', { 'class': 'plate-holes' });
    mask.appendChild(holes);
    defs.appendChild(mask);

    var grad = svgEl('radialGradient', { id: gradId });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': SKPal.n1000 }));
    grad.appendChild(svgEl('stop', { offset: '58%', 'stop-color': SKPal.n1000 }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': SKPal.n000 }));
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
    var moved = svgEl('g', { 'class': 'plate-moved' });   /* 位移层必须放在 fx 之下，绝不遮挡提示与完成标记 */
    svg.appendChild(moved);
    svg.appendChild(fills);
    svg.appendChild(rings);
    svg.appendChild(fx);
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
      moved: moved, defs: defs, image: image, layer: layer, gradId: gradId, fitWrap: fitWrap };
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
    var accent = spec.color || SKPal.sandBright;

    var spots = (plate.spots || []).slice().sort(function (a, b) {
      return (a.order || 0) - (b.order || 0);
    });
    if (!spots.length && spec.verb !== 'aim') return null;

    var st = stage(bd, plate, spec, el, crop);

    var S = {
      el: el, wrap: st.wrap, layer: st.layer, svg: st.svg, holes: st.holes,
      rings: st.rings, fx: st.fx, fills: st.fills, moved: st.moved, defs: st.defs, image: st.image, gradId: st.gradId,
      sheet: plate.sheet || null,
      W: W, img: { x: 0, y: 0, w: W, h: H }, crop: crop,
      cx0: cx0, cy0: cy0, cw: cw, ch: ch,
      accent: accent, spots: spots, states: [],
      need: 0, done: 0, finished: false, dead: false, raf: 0, cleanups: [],
      /* 创建雪碧图逐帧驱动器：mode='global' 驱动整板，mode='spot' 仅裁剪驱动单个部件窗口 */
      makeScrubber: function (box, isCircle) {
        var sh = S.sheet;
        if (!sh || !sh.image || !sh.cols || !sh.rows || !sh.frames) return null;
        var cols = sh.cols, rows = sh.rows, frames = sh.frames;
        var img = svgEl('image', {
          href: sh.image, x: 0, y: 0,
          width: W * cols, height: H * rows,
          preserveAspectRatio: 'none', 'pointer-events': 'none'
        });
        var wrapG;
        if (sh.mode === 'global') {
          wrapG = svgEl('g', { 'class': 'plate-sheet-global', 'pointer-events': 'none' });
          wrapG.appendChild(img);
        } else {
          /* 使用羽化柔边 <mask> 替代硬边 clipPath，让动态部件与底图钢板自然融合无接缝 */
          var mid = 'ptSheetMask' + (clipSeq++);
          var fid = 'ptSheetFeather' + (clipSeq++);
          var flt = svgEl('filter', { id: fid, x: '-15%', y: '-15%', width: '130%', height: '130%' });
          flt.appendChild(svgEl('feGaussianBlur', { stdDeviation: isCircle ? '6' : '7' }));
          S.defs.appendChild(flt);
          var msk = svgEl('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
          if (isCircle) {
            msk.appendChild(svgEl('circle', {
              cx: box.x + box.w / 2, cy: box.y + box.h / 2,
              r: Math.max(10, Math.min(box.w, box.h) * 0.48),
              fill: SKPal.n000, filter: 'url(#' + fid + ')'
            }));
          } else {
            var pad = 6;
            msk.appendChild(svgEl('rect', {
              x: box.x + pad, y: box.y + pad,
              width: Math.max(12, box.w - pad * 2), height: Math.max(12, box.h - pad * 2),
              rx: 10, fill: SKPal.n000, filter: 'url(#' + fid + ')'
            }));
          }
          S.defs.appendChild(msk);
          wrapG = svgEl('g', { 'class': 'plate-sheet-spot', mask: 'url(#' + mid + ')', 'pointer-events': 'none' });
          wrapG.appendChild(img);
        }
        S.moved.appendChild(wrapG);
        var lastIdx = -1;
        return {
          set: function (progress) {
            var p = Math.max(0, Math.min(1, progress));
            var idx = Math.min(frames - 1, Math.max(0, Math.round(p * (frames - 1))));
            if (idx === lastIdx) return;
            lastIdx = idx;
            var c = idx % cols, r = Math.floor(idx / cols);
            img.setAttribute('x', String(-c * W));
            img.setAttribute('y', String(-r * H));
          }
        };
      },
      onCleanup: function (fn) {
        S.cleanups.push(fn);
        if (host.onCleanup) host.onCleanup(fn);
      },
      cleanup: function () {
        while (S.cleanups.length) {
          var fn = S.cleanups.pop();
          try { fn(); } catch (_) {}
        }
      },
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
        S.cleanup();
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
        var cName = 'pspot' + (p.shape === 'circle' ? ' pcircle' : '') + (cls ? ' ' + cls : '');
        var node = el('div', cName);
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

    if (st.fitWrap && global.addEventListener) {
      var onResize = function () { if (S.live()) st.fitWrap(); else S.cleanup(); };
      global.addEventListener('resize', onResize);
      S.onCleanup(function () { global.removeEventListener('resize', onResize); });
    }

    st.src.addEventListener('error', function () {
      if (S.dead) return;
      S.dead = true;
      S.finished = true;
      if (S.raf && global.cancelAnimationFrame) global.cancelAnimationFrame(S.raf);
      S.cleanup();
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
        sg.appendChild(svgEl('ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: SKPal.sand900, opacity: '0.78' }));
        sg.appendChild(svgEl('ellipse', { cx: cx - rx * 0.25, cy: cy + ry * 0.18, rx: rx * 0.65, ry: ry * 0.55, fill: SKPal.sand950, opacity: '0.72' }));
        sg.appendChild(svgEl('ellipse', { cx: cx + rx * 0.28, cy: cy - ry * 0.15, rx: rx * 0.48, ry: ry * 0.42, fill: SKPal.sandDeep, opacity: '0.55' }));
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
        fill: S.accent, opacity: 0.24, 'class': 'pfill'
      });
      S.fills.appendChild(fill);
      /* 底部高对比工业蓄力进度轨（解决纯透明填充在复杂贴图上不易读的问题） */
      var barW = Math.max(36, st.box.w * 0.78);
      var barX = st.box.x + (st.box.w - barW) / 2;
      var barY = st.box.y + st.box.h - 10;
      var barBg = svgEl('rect', {
        x: barX, y: barY, width: barW, height: 5,
        fill: 'rgba(8,14,22,0.86)', stroke: 'rgba(220,235,250,0.42)', 'stroke-width': 1, 'pointer-events': 'none'
      });
      var barFill = svgEl('rect', {
        x: barX, y: barY, width: 0, height: 5,
        fill: SKPal.sandBright, 'pointer-events': 'none'
      });
      S.fx.appendChild(barBg);
      S.fx.appendChild(barFill);
      st.fill = fill; st.barBg = barBg; st.barFill = barFill; st.barW = barW;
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
        if (S.live() && st.v >= 1) {
          if (st.barBg && st.barBg.parentNode) st.barBg.parentNode.removeChild(st.barBg);
          if (st.barFill && st.barFill.parentNode) st.barFill.parentNode.removeChild(st.barFill);
          S.mark(st, '已处理 ' + (S.done + 1) + ' / ' + S.need);
        } else if (S.live() && !st.done && st.v < 0.35) {
          S.tip('需要按住不放，等进度条充满', true);
        }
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
        var fh = st.box.h * st.v;
        st.fill.setAttribute('y', (st.box.y + st.box.h - fh).toFixed(1));
        st.fill.setAttribute('height', fh.toFixed(1));
        if (st.barFill) st.barFill.setAttribute('width', (st.barW * st.v).toFixed(1));
        if (st.v >= 1) {
          if (st.barBg && st.barBg.parentNode) st.barBg.parentNode.removeChild(st.barBg);
          if (st.barFill && st.barFill.parentNode) st.barFill.parentNode.removeChild(st.barFill);
          S.mark(st, '已处理 ' + (S.done + 1) + ' / ' + S.need);
        }
      });
      S.raf = global.requestAnimationFrame(loop);
    }
    S.prog(spec.hint || '按住不放，进度条充满即完成；松手会慢慢退回');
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
        cx: cx, cy: cy, r: r, fill: 'none', stroke: 'rgba(220,235,250,0.34)',
        'stroke-width': 3.5, 'stroke-linecap': 'round',
        'stroke-dasharray': arcSpan.toFixed(2) + ' ' + circ.toFixed(2),
        transform: 'rotate(135 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(track);
      /* 外圈虚线边界环 + 目标区间双径向虚线边界线 */
      var outerRing = svgEl('circle', {
        cx: cx, cy: cy, r: (r + 7).toFixed(1), fill: 'none',
        stroke: 'rgba(255,75,62,0.72)', 'stroke-width': 1.6, 'stroke-dasharray': '5 4', 'pointer-events': 'none'
      });
      S.fills.appendChild(outerRing);
      var loRad = (-135 + 270 * lo / 100 - 90) * Math.PI / 180;
      var hiRad = (-135 + 270 * hi / 100 - 90) * Math.PI / 180;
      [loRad, hiRad].forEach(function (rad) {
        S.fills.appendChild(svgEl('line', {
          x1: (cx + Math.cos(rad) * (r * 0.55)).toFixed(1), y1: (cy + Math.sin(rad) * (r * 0.55)).toFixed(1),
          x2: (cx + Math.cos(rad) * (r + 10)).toFixed(1), y2: (cy + Math.sin(rad) * (r + 10)).toFixed(1),
          stroke: SKPal.greenBright, 'stroke-width': 1.8, 'stroke-dasharray': '4 3', opacity: '0.9', 'pointer-events': 'none'
        }));
      });
      var bandLen = arcSpan * (hi - lo) / 100;
      var bandOffset = -(arcSpan * lo / 100);
      var stripe = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: SKPal.greenBright, opacity: 0.85,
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
      /* 虚线指针引导射线（实时指向当前刻度，进绿色虚线边界时变翠绿） */
      var ptrRay = svgEl('line', {
        x1: cx, y1: cy, x2: cx, y2: (cy - r - 6).toFixed(1),
        stroke: SKPal.red, 'stroke-width': 2, 'stroke-dasharray': '5 3', opacity: '0.88',
        transform: 'rotate(-135 ' + cx + ' ' + cy + ')', 'pointer-events': 'none'
      });
      S.fx.appendChild(ptrRay);
      /* 物理旋转指针 + 中心轴帽：若有真实动作雪碧图（如培养罐液面动画），则由原图动画表达，不叠假指针 */
      var hScrub = S.makeScrubber(p.animBox || st.box, !p.animBox);
      if (hScrub) hScrub.set(0);
      var needle = null;
      if (!hScrub) {
        needle = svgEl('line', {
          x1: cx, y1: cy, x2: cx, y2: (cy - r * 0.78).toFixed(1),
          stroke: SKPal.sandBright, 'stroke-width': 3, 'stroke-linecap': 'round',
          transform: 'rotate(-135 ' + cx + ' ' + cy + ')'
        });
        S.fills.appendChild(needle);
        S.fills.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 4.5, fill: SKPal.n100, stroke: SKPal.n850, 'stroke-width': 1.5 }));
      }
      st.fill = fill; st.stripe = stripe; st.needle = needle; st.ptrRay = ptrRay; st.outerRing = outerRing; st.scrubber = hScrub; st.cx = cx; st.cy = cy; st.arcSpan = arcSpan; st.circ = circ;
      st.v = 0; st.v0 = 0; st.h0 = 0;
      st.dur = p.dur || dur; st.lo = lo; st.hi = hi;
      st.node.classList.add('phold', 'phold-band');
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
          if (st.outerRing && st.outerRing.parentNode) st.outerRing.parentNode.removeChild(st.outerRing);
          if (st.ptrRay && st.ptrRay.parentNode) st.ptrRay.parentNode.removeChild(st.ptrRay);
          S.mark(st, '到位 ' + (S.done + 1) + ' / ' + S.need);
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
        st.fill.setAttribute('stroke', inB ? SKPal.greenBright : S.accent);
        var ang = -135 + 270 * st.v;
        if (st.needle) {
          st.needle.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ' ' + st.cx + ' ' + st.cy + ')');
          st.needle.setAttribute('stroke', inB ? SKPal.greenBright : SKPal.sandBright);
        }
        if (st.ptrRay) {
          st.ptrRay.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ' ' + st.cx + ' ' + st.cy + ')');
          st.ptrRay.setAttribute('stroke', inB ? SKPal.greenBright : SKPal.red);
        }
        if (st.scrubber) st.scrubber.set(st.v);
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
    list = list.slice(0, S.need);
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
    if (spec.wireDrag) {
      var wireColors = spec.wireColors || [SKPal.red, SKPal.n350, SKPal.sand, SKPal.green];
      list.forEach(function (p, i) {
        var st = S.spot(i, p, 'pdrag');
        var origCx = st.box.x + st.box.w / 2, origCy = st.box.y + st.box.h / 2;
        var startX = st.box.x + st.box.w - 6, startY = origCy;
        var to = p.to || [origCx + 600, origCy];
        var tr = Math.max(48, p.toR || 95);
        var wColor = wireColors[i % wireColors.length];
        st.to = { x: to[0], y: to[1], r: tr };

        var cableG = svgEl('g', { opacity: '0', 'pointer-events': 'none' });
        var cableShadow = svgEl('path', { fill: 'none', stroke: 'rgba(0,0,0,0.62)', 'stroke-width': 17, 'stroke-linecap': 'round' });
        var cableBody = svgEl('path', { fill: 'none', stroke: wColor, 'stroke-width': 12, 'stroke-linecap': 'round' });
        var cableHi = svgEl('path', { fill: 'none', stroke: 'rgba(255,255,255,0.34)', 'stroke-width': 3, 'stroke-linecap': 'round' });
        var plugG = svgEl('g', {});
        plugG.appendChild(svgEl('rect', { x: -16, y: -11, width: 22, height: 22, rx: 3, fill: SKPal.n750, stroke: SKPal.n450, 'stroke-width': 1.5 }));
        plugG.appendChild(svgEl('rect', { x: 6, y: -7, width: 14, height: 4.5, rx: 1, fill: SKPal.n150 }));
        plugG.appendChild(svgEl('rect', { x: 6, y: 2.5, width: 14, height: 4.5, rx: 1, fill: SKPal.n150 }));
        var startBoot = svgEl('circle', { cx: startX, cy: startY, r: 8, fill: SKPal.n750, stroke: wColor, 'stroke-width': 2.5 });
        cableG.appendChild(cableShadow);
        cableG.appendChild(cableBody);
        cableG.appendChild(cableHi);
        cableG.appendChild(startBoot);
        cableG.appendChild(plugG);
        S.fx.appendChild(cableG);

        var targetGlow = svgEl('circle', {
          cx: to[0], cy: to[1], r: 34, fill: 'none',
          stroke: wColor, 'stroke-width': 2.5, 'stroke-dasharray': '6 4', opacity: '0.42', 'pointer-events': 'none'
        });
        S.rings.appendChild(targetGlow);

        function drawCable(ex, ey) {
          var dx = ex - startX, dy = ey - startY;
          var dist = Math.hypot(dx, dy);
          var sag = Math.min(95, 22 + dist * 0.11);
          var c1x = startX + Math.max(70, Math.abs(dx) * 0.38), c1y = startY + sag * 0.65;
          var c2x = ex - Math.max(70, Math.abs(dx) * 0.35), c2y = ey + sag;
          var d = 'M' + startX.toFixed(1) + ',' + startY.toFixed(1) +
            ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + ex.toFixed(1) + ',' + ey.toFixed(1);
          var ds = 'M' + startX.toFixed(1) + ',' + (startY + 8).toFixed(1) +
            ' C' + c1x.toFixed(1) + ',' + (c1y + 10).toFixed(1) + ' ' + c2x.toFixed(1) + ',' + (c2y + 10).toFixed(1) + ' ' + ex.toFixed(1) + ',' + (ey + 8).toFixed(1);
          var dh = 'M' + startX.toFixed(1) + ',' + (startY - 2.5).toFixed(1) +
            ' C' + c1x.toFixed(1) + ',' + (c1y - 2.5).toFixed(1) + ' ' + c2x.toFixed(1) + ',' + (c2y - 2.5).toFixed(1) + ' ' + ex.toFixed(1) + ',' + (ey - 2.5).toFixed(1);
          cableShadow.setAttribute('d', ds);
          cableBody.setAttribute('d', d);
          cableHi.setAttribute('d', dh);
          var ang = Math.atan2(ey - c2y, ex - c2x) * 180 / Math.PI;
          plugG.setAttribute('transform', 'translate(' + ex.toFixed(1) + ' ' + ey.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')');
        }
        function nearSock(pt) {
          return Math.hypot(pt.x - to[0], pt.y - to[1]) <= tr * 1.15;
        }
        var grabbing = false, pid = null;
        function onMove(ev) {
          if (!grabbing || (pid != null && ev.pointerId !== pid)) return;
          var cur = S.toImg(ev.clientX, ev.clientY);
          var near = nearSock(cur);
          drawCable(near ? to[0] : cur.x, near ? to[1] : cur.y);
          targetGlow.setAttribute('opacity', near ? '0.98' : '0.78');
          targetGlow.setAttribute('stroke-dasharray', near ? '' : '6 4');
        }
        function onUp(ev) {
          if (!grabbing || (pid != null && ev.pointerId !== pid)) return;
          grabbing = false;
          st.node.classList.remove('dragging');
          global.removeEventListener('pointermove', onMove);
          global.removeEventListener('pointerup', onUp);
          global.removeEventListener('pointercancel', onUp);
          var cur = S.toImg(ev.clientX, ev.clientY);
          if (nearSock(cur)) {
            drawCable(to[0] - 8, to[1]);
            plugG.setAttribute('transform', 'translate(' + (to[0] - 8).toFixed(1) + ' ' + to[1].toFixed(1) + ') rotate(0)');
            targetGlow.setAttribute('opacity', '0');
            var spark = svgEl('circle', { cx: to[0], cy: to[1], r: 22, fill: SKPal.sandBright, opacity: '0.85', 'class': 'spot-pop', 'pointer-events': 'none' });
            S.fx.appendChild(spark);
            S.mark(st, '已接通 ' + (S.done + 1) + ' / ' + S.need);
          } else {
            cableG.setAttribute('opacity', '0');
            targetGlow.setAttribute('opacity', '0.42');
            targetGlow.setAttribute('stroke-dasharray', '6 4');
            S.tip('请将电缆拖入右侧对应颜色插座', true);
          }
        }
        st.node.addEventListener('pointerdown', function (ev) {
          if (!S.live() || st.done) return;
          ev.preventDefault();
          grabbing = true; pid = ev.pointerId;
          st.node.classList.add('dragging');
          cableG.setAttribute('opacity', '1');
          targetGlow.setAttribute('opacity', '0.82');
          var cur = S.toImg(ev.clientX, ev.clientY);
          drawCable(cur.x, cur.y);
          global.addEventListener('pointermove', onMove);
          global.addEventListener('pointerup', onUp);
          global.addEventListener('pointercancel', onUp);
        });
      });
      S.prog(spec.hint || '按住左侧端子拉出电缆，插入右侧对应颜色插座完成接线');
      return true;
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
        tg.style.borderRadius = '2px';
      }
      S.layer.appendChild(tg);
      var tRing = isRound
        ? svgEl('circle', {
            cx: to[0], cy: to[1], r: tr,
            fill: 'none', stroke: S.accent, 'stroke-width': 2.2,
            'stroke-dasharray': '5 6', opacity: 0.82, 'class': 'ptarget-ring'
          })
        : makeBrackets(to[0] - bayW / 2, to[1] - bayH / 2, bayW, bayH, S.accent, 22, 2.8);
      S.rings.appendChild(tRing);
      var guide = svgEl('line', {
        x1: origCx, y1: origCy, x2: to[0], y2: to[1],
        stroke: S.accent, 'stroke-width': 2.0, opacity: '0.22', 'class': 'drag-guide'
      });
      S.rings.appendChild(guide);

      var dcid = 'ptDragMask' + (clipSeq++), fId = 'ptFeather' + (clipSeq++);
      var flt = svgEl('filter', { id: fId, x: '-10%', y: '-10%', width: '120%', height: '120%' });
      flt.appendChild(svgEl('feGaussianBlur', { stdDeviation: '1.8' }));
      S.defs.appendChild(flt);
      var dmask = svgEl('mask', { id: dcid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: S.img.w, height: S.img.h });
      dmask.appendChild(isRound
        ? svgEl('circle', { cx: origCx, cy: origCy, r: Math.min(st.box.w, st.box.h) * 0.47, fill: SKPal.n000, filter: 'url(#' + fId + ')' })
        : svgEl('rect', { x: st.box.x + 2, y: st.box.y + 2, width: st.box.w - 4, height: st.box.h - 4, rx: 12, fill: SKPal.n000, filter: 'url(#' + fId + ')' }));
      S.defs.appendChild(dmask);
      var originShade = isRound
        ? svgEl('circle', { cx: origCx, cy: origCy, r: Math.min(st.box.w, st.box.h) * 0.48, fill: SKPal.n1000, opacity: '0', 'pointer-events': 'none' })
        : svgEl('rect', { x: st.box.x + 2, y: st.box.y + 2, width: st.box.w - 4, height: st.box.h - 4, rx: 12, fill: SKPal.n1000, opacity: '0', 'pointer-events': 'none' });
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
        tRing.setAttribute('stroke', near ? SKPal.sandBright : S.accent);
        tRing.setAttribute('stroke-width', near ? '3.4' : '2.6');
        dragRim.setAttribute('stroke', near ? SKPal.sandBright : S.accent);
      }
      function onUp(ev) {
        if (!grab || (pid != null && ev.pointerId !== pid)) return;
        var dx = ev.clientX - grab.x, dy = ev.clientY - grab.y;
        grab = null;
        st.node.classList.remove('dragging');
        tg.classList.remove('snap');
        tRing.setAttribute('stroke', S.accent);
        tRing.setAttribute('stroke-width', '2.6');
        guide.setAttribute('opacity', '0.22');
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
            fill: 'none', stroke: SKPal.greenBright, 'stroke-width': 4, 'stroke-linecap': 'round', opacity: '0', 'pointer-events': 'none'
          });
          var clampR = svgEl('path', {
            d: 'M' + (bx + bayW - 18) + ',' + (by + 4) + ' L' + (bx + bayW - 2) + ',' + (by + 4) +
               ' L' + (bx + bayW - 2) + ',' + (by + bayH - 4) + ' L' + (bx + bayW - 18) + ',' + (by + bayH - 4),
            fill: 'none', stroke: SKPal.greenBright, 'stroke-width': 4, 'stroke-linecap': 'round', opacity: '0', 'pointer-events': 'none'
          });
          S.moved.appendChild(clampL);
          S.moved.appendChild(clampR);
          var flash = svgEl('rect', {
            x: bx, y: by, width: bayW, height: bayH, rx: 12,
            fill: SKPal.greenBright, opacity: '0', 'pointer-events': 'none'
          });
          S.moved.appendChild(flash);
          dragRim.setAttribute('stroke', spec.lockClick ? SKPal.sandBright : SKPal.greenBright);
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
              S.tip('已就位，点击「锁紧卡爪」完成固定');
            } else {
              finishLock();
            }
          })(t0);
        } else {
          dragWrap.setAttribute('opacity', '0');
          dragWrap.setAttribute('transform', '');
          originShade.setAttribute('opacity', '0');
          if (Math.abs(dx) + Math.abs(dy) > 6) S.tip('请拖进右侧高亮定位槽，高亮吸附时松手', true);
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
    S.prog(spec.hint || '按住左侧零件拖入右侧发光槽位；变绿松手即嵌入');
    return true;
  }

  /* ---------------- 动词 7：激光扫描条（拖拽光束扫过标签） ---------------- */
  function vScan(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var tags = list.slice(0, S.need).map(function (p, i) {
      var st = S.spot(i, p, 'pscan-tag');
      st.node.style.pointerEvents = 'none';
      var b = st.box;
      var brk = makeBrackets(b.x, b.y, b.w, b.h, SKPal.red, 18, 2.4);
      S.rings.appendChild(brk);
      st.brackets = brk;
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
    bar.appendChild(S.el('div', 'pscan-grip', '▲▼ 上下拖动扫描'));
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
    var onScanMove = function (ev) {
      if (!S.live()) { S.cleanup(); return; }
      if (!dragging || (pid != null && ev.pointerId !== pid)) return;
      moveTo(ev);
    };
    var endDrag = function (ev) {
      if (!S.live()) { S.cleanup(); return; }
      if (!dragging || (pid != null && ev.pointerId !== pid)) return;
      dragging = false; pid = null;
    };
    global.addEventListener('pointermove', onScanMove);
    global.addEventListener('pointerup', endDrag);
    global.addEventListener('pointercancel', endDrag);
    S.onCleanup(function () {
      global.removeEventListener('pointermove', onScanMove);
      global.removeEventListener('pointerup', endDrag);
      global.removeEventListener('pointercancel', endDrag);
    });

    var last = 0, scanDur = spec.scanDur || 0.36;
    function loop(ts) {
      if (!S.live()) return;
      var dt = last ? Math.min(0.06, (ts - last) / 1000) : 0.016;
      last = ts;
      tags.forEach(function (st) {
        if (st.done) return;
        var hit = barY >= st.box.y - 14 && barY <= st.box.y + st.box.h + 14;
        st.node.classList.toggle('scanning', hit);
        if (st.brackets) st.brackets.setAttribute('stroke', hit ? SKPal.n100 : SKPal.red);
        if (hit) {
          st.v = Math.min(1, st.v + dt / scanDur);
          st.progEl.style.width = (st.v * 100).toFixed(1) + '%';
          if (st.v >= 1) {
            st.node.classList.remove('scanning');
            if (st.brackets && st.brackets.parentNode) st.brackets.parentNode.removeChild(st.brackets);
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
    var dwellNeed = Math.max(0, spec.dwell || 0);
    var useSeq = !!spec.seq;
    var useSpring = !!spec.spring;
    var useLockClick = !!spec.lockClick;
    var nextOrd = 0;
    var slideStates = [];
    function syncSlideNext() {
      if (!useSeq) return;
      slideStates.forEach(function (it, idx) {
        it.st.node.classList.toggle('next', !it.st.done && idx === nextOrd);
      });
    }
    list.slice(0, S.need).forEach(function (p, i) {
      var st = S.spot(i, p, 'pslide');
      var b = st.box;
      if (useSeq) {
        st.node.appendChild(S.el('i', 'pord', String(i + 1)));
      }
      var dir = (spec.dirs && spec.dirs[i]) || spec.dir || 'up';
      var band = (spec.bands && spec.bands[i]) || spec.band || p.band || null;
      var bubble = !!spec.bubble;
      var hh = Math.max(26, Math.min(44, b.h * 0.14));
      var travelTop = b.y + b.h * 0.08, travelBot = b.y + b.h * 0.92 - hh;

      /* 工业双侧游标刻度标尺（无绿色方框，精确标示目标高度区间与推拉方向） */
      var targetTop = band ? (b.y + b.h * (1 - band[1] / 100)) : (dir === 'down' ? travelBot : travelTop);
      var targetH = Math.max(18, band ? (b.h * (band[1] - band[0]) / 100) : hh);
      var targetX = b.x + b.w * 0.14, targetW = b.w * 0.72;
      var targetMid = targetTop + targetH / 2;
      var lx = b.x + b.w * 0.08, rx = b.x + b.w * 0.92;
      var bandTicks = svgEl('g', { 'class': 'pslide-ticks', 'pointer-events': 'none' });
      var tickPath =
        'M' + (lx + 10).toFixed(1) + ',' + targetTop.toFixed(1) + ' L' + lx.toFixed(1) + ',' + targetTop.toFixed(1) +
        ' L' + lx.toFixed(1) + ',' + (targetTop + targetH).toFixed(1) + ' L' + (lx + 10).toFixed(1) + ',' + (targetTop + targetH).toFixed(1) +
        ' M' + (rx - 10).toFixed(1) + ',' + targetTop.toFixed(1) + ' L' + rx.toFixed(1) + ',' + targetTop.toFixed(1) +
        ' L' + rx.toFixed(1) + ',' + (targetTop + targetH).toFixed(1) + ' L' + (rx - 10).toFixed(1) + ',' + (targetTop + targetH).toFixed(1);
      var tickBracket = svgEl('path', {
        d: tickPath, fill: 'none', stroke: SKPal.sandBright, 'stroke-width': 2.2, 'stroke-linecap': 'square', opacity: '0.9'
      });
      var triL = svgEl('polygon', {
        points: (lx - 7).toFixed(1) + ',' + (targetMid - 5).toFixed(1) + ' ' + (lx - 7).toFixed(1) + ',' + (targetMid + 5).toFixed(1) + ' ' + (lx + 1).toFixed(1) + ',' + targetMid.toFixed(1),
        fill: SKPal.sandBright, opacity: '0.92'
      });
      var triR = svgEl('polygon', {
        points: (rx + 7).toFixed(1) + ',' + (targetMid - 5).toFixed(1) + ' ' + (rx + 7).toFixed(1) + ',' + (targetMid + 5).toFixed(1) + ' ' + (rx - 1).toFixed(1) + ',' + targetMid.toFixed(1),
        fill: SKPal.sandBright, opacity: '0.92'
      });
      bandTicks.appendChild(tickBracket);
      bandTicks.appendChild(triL);
      bandTicks.appendChild(triR);
      S.fills.appendChild(bandTicks);

      /* 极简方向双折线箭头（未拖动前直观指示上推/下拉，避免操作台5路方向混淆） */
      var midX = b.x + b.w / 2;
      var arrY = dir === 'down' ? (b.y + b.h * 0.56) : (b.y + b.h * 0.44);
      var arrSign = dir === 'down' ? 1 : -1;
      var dirArrow = svgEl('path', {
        d: 'M' + (midX - 11).toFixed(1) + ',' + (arrY - 6 * arrSign).toFixed(1) + ' L' + midX.toFixed(1) + ',' + (arrY + 5 * arrSign).toFixed(1) + ' L' + (midX + 11).toFixed(1) + ',' + (arrY - 6 * arrSign).toFixed(1) +
           ' M' + (midX - 11).toFixed(1) + ',' + (arrY + 6 * arrSign).toFixed(1) + ' L' + midX.toFixed(1) + ',' + (arrY + 17 * arrSign).toFixed(1) + ' L' + (midX + 11).toFixed(1) + ',' + (arrY + 6 * arrSign).toFixed(1),
        fill: 'none', stroke: SKPal.sandBright, 'stroke-width': 2.4, 'stroke-linecap': 'square', opacity: '0.78', 'pointer-events': 'none'
      });
      S.fx.appendChild(dirArrow);

      var dwellFill = svgEl('rect', {
        x: targetX, y: targetTop + targetH - 3, width: 0, height: 3,
        rx: 1, fill: SKPal.sand, 'pointer-events': 'none'
      });
      S.fills.appendChild(dwellFill);

      /* 视频逐帧驱动器（已配线性重采样雪碧图时，仅在两侧边缘画极短游标刻点，不遮挡真实手柄） */
      var t0 = bubble ? (i % 2 === 0 ? 0.14 : 0.86) : (dir === 'down' ? 0.92 : 0.08);
      var tGoal = band ? (band[0] + band[1]) / 200 : (dir === 'down' ? 0.08 : 0.92);
      var scrubber = S.makeScrubber(b, false);
      if (scrubber) scrubber.set(0);

      var cursorLine = svgEl('line', {
        x1: b.x + b.w * 0.18, y1: travelBot + hh * 0.5, x2: b.x + b.w * 0.82, y2: travelBot + hh * 0.5,
        stroke: S.accent, 'stroke-width': 2.5, 'stroke-linecap': 'square',
        opacity: scrubber ? '0' : '0.88', 'pointer-events': 'none'
      });
      S.fx.appendChild(cursorLine);
      var cursorEdgeL = svgEl('line', {
        x1: (lx - 4).toFixed(1), y1: travelBot + hh * 0.5, x2: (lx + 6).toFixed(1), y2: travelBot + hh * 0.5,
        stroke: SKPal.red, 'stroke-width': 2.6, 'stroke-linecap': 'square', 'pointer-events': 'none'
      });
      var cursorEdgeR = svgEl('line', {
        x1: (rx - 6).toFixed(1), y1: travelBot + hh * 0.5, x2: (rx + 4).toFixed(1), y2: travelBot + hh * 0.5,
        stroke: SKPal.red, 'stroke-width': 2.6, 'stroke-linecap': 'square', 'pointer-events': 'none'
      });
      S.fx.appendChild(cursorEdgeL);
      S.fx.appendChild(cursorEdgeR);

      var bubDot = null;
      if (bubble) {
        var bCx = b.x + b.w / 2, bCy = b.y - 110;
        S.fills.appendChild(svgEl('line', { x1: bCx, y1: bCy - 18, x2: bCx, y2: bCy + 18, stroke: SKPal.greenBright, 'stroke-width': 2, opacity: '0.8' }));
        bubDot = svgEl('ellipse', { cx: bCx, cy: bCy, rx: 16, ry: 9, fill: SKPal.greenBright, stroke: SKPal.green950, 'stroke-width': 2 });
        S.fx.appendChild(bubDot);
      }

      var t = t0;
      var dragging = false, pid = null, dwellAcc = 0, awaitingLock = false;
      function isInTarget() {
        if (bubble) return Math.abs(t - 0.5) <= 0.11;
        if (band) {
          var v = t * 100;
          var lo = band[0] <= 10 ? 0 : band[0];
          var hi = band[1] >= 85 ? 100 : band[1];
          return v >= lo && v <= hi;
        }
        return dir === 'down' ? t <= 0.18 : t >= 0.82;
      }
      function render() {
        var curTop = travelBot - t * (travelBot - travelTop);
        var curMid = curTop + hh * 0.5;
        cursorLine.setAttribute('y1', curMid.toFixed(1));
        cursorLine.setAttribute('y2', curMid.toFixed(1));
        cursorEdgeL.setAttribute('y1', curMid.toFixed(1));
        cursorEdgeL.setAttribute('y2', curMid.toFixed(1));
        cursorEdgeR.setAttribute('y1', curMid.toFixed(1));
        cursorEdgeR.setAttribute('y2', curMid.toFixed(1));
        if (scrubber) {
          if (st.done) {
            scrubber.set(1);
          } else {
            var span = Math.max(0.08, Math.abs(tGoal - t0));
            var rawP = dir === 'down' ? (t0 - t) / span : (t - t0) / span;
            /* 到达目标框中心精确落在 0.88 帧，留最后 12% 给锁定完成/火花爆发帧 */
            scrubber.set(Math.max(0, Math.min(0.95, rawP * 0.88)));
          }
        }
        var inT = isInTarget();
        var tickCol = (st.done || inT) ? SKPal.greenBright : SKPal.sandBright;
        tickBracket.setAttribute('stroke', tickCol);
        triL.setAttribute('fill', tickCol);
        triR.setAttribute('fill', tickCol);
        cursorEdgeL.setAttribute('stroke', (st.done || inT) ? SKPal.greenBright : SKPal.red);
        cursorEdgeR.setAttribute('stroke', (st.done || inT) ? SKPal.greenBright : SKPal.red);
        if (bubDot) {
          var offX = (t - 0.5) * 110;
          var ok = Math.abs(t - 0.5) <= 0.1;
          bubDot.setAttribute('transform', 'translate(' + offX.toFixed(1) + ' 0)');
          bubDot.setAttribute('fill', ok ? SKPal.greenBright : SKPal.sandBright);
          cursorLine.setAttribute('stroke', ok ? SKPal.greenBright : S.accent);
        } else if (band) {
          cursorLine.setAttribute('stroke', inT ? SKPal.greenBright : S.accent);
        } else {
          var donePos = dir === 'down' ? t <= 0.18 : t >= 0.82;
          cursorLine.setAttribute('stroke', donePos ? SKPal.greenBright : S.accent);
        }
        if (dwellNeed > 0) {
          var frac = st.done ? 1 : Math.min(1, dwellAcc / dwellNeed);
          dwellFill.setAttribute('width', (targetW * frac).toFixed(1));
        }
      }
      render();
      function updateFromEvent(ev) {
        var ip = S.toImg(ev.clientX, ev.clientY);
        var norm = (travelBot - (ip.y - hh / 2)) / Math.max(1, travelBot - travelTop);
        t = Math.max(0, Math.min(1, norm));
        render();
      }
      function releaseDrag() {
        if (!dragging) return;
        dragging = false; pid = null;
        st.node.classList.remove('dragging');
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('pointerup', onUp);
        global.removeEventListener('pointercancel', onUp);
      }
      function finishLockSpot() {
        if (st.done) return;
        awaitingLock = false;
        releaseDrag();
        t = bubble ? 0.5 : tGoal;
        dwellAcc = dwellNeed;
        if (useSeq) nextOrd++;
        cursorLine.setAttribute('stroke', SKPal.greenBright);
        if (dirArrow && dirArrow.parentNode) dirArrow.parentNode.removeChild(dirArrow);
        if (bandTicks && bandTicks.parentNode) bandTicks.parentNode.removeChild(bandTicks);
        if (cursorEdgeL && cursorEdgeL.parentNode) cursorEdgeL.parentNode.removeChild(cursorEdgeL);
        if (cursorEdgeR && cursorEdgeR.parentNode) cursorEdgeR.parentNode.removeChild(cursorEdgeR);
        dwellFill.setAttribute('width', targetW.toFixed(1));
        if (spec.airflow) {
          for (var a = 0; a < 3; a++) {
            var ax = b.x + b.w * (0.28 + a * 0.22);
            S.fx.appendChild(svgEl('line', {
              x1: ax, y1: b.y + b.h * 0.85, x2: ax, y2: b.y + b.h * 0.12,
              stroke: SKPal.greenBright, 'stroke-width': 2.6, 'class': 'vent-air'
            }));
          }
        }
        S.mark(st, '已到位 ' + (S.done + 1) + ' / ' + S.need);
        if (scrubber) scrubber.set(1);
        syncSlideNext();
      }
      function triggerLock() {
        if (st.done || awaitingLock) return;
        if (useLockClick) {
          awaitingLock = true;
          releaseDrag();
          t = tGoal;
          render();
          st.node.style.pointerEvents = 'none';
          var lbtn = S.el('button', 'pdrag-lock-btn', '点击扣锁');
          lbtn.style.left = pct(b.x + b.w / 2, S.cx0, S.cw);
          lbtn.style.top = pct(targetTop + targetH / 2, S.cy0, S.ch);
          lbtn.addEventListener('click', function (ev2) {
            if (ev2 && ev2.stopPropagation) ev2.stopPropagation();
            if (!S.live() || st.done) return;
            if (lbtn.parentNode) lbtn.parentNode.removeChild(lbtn);
            finishLockSpot();
          });
          S.layer.appendChild(lbtn);
          S.tip('已就位，点击「扣锁」完成磁吸锁死');
        } else {
          finishLockSpot();
        }
      }
      function onMove(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid) || st.done || awaitingLock) return;
        updateFromEvent(ev);
        if (!bubble && dwellNeed <= 0 && !useLockClick && isInTarget()) {
          triggerLock();
        }
      }
      function onUp(ev) {
        if (!dragging || (pid != null && ev.pointerId !== pid)) return;
        releaseDrag();
        if (st.done || awaitingLock) return;
        if (isInTarget()) {
          if (dwellNeed <= 0 || dwellAcc >= dwellNeed) {
            triggerLock();
          } else {
            S.tip('请在目标刻度区内稳住约 ' + dwellNeed + ' 秒直至充能满格', true);
          }
        } else if (bubble) {
          S.tip('请拖动液压手柄，让上方水平仪气泡居中对齐绿线', true);
        } else if (band) {
          S.tip('请将手柄推入双侧目标刻度之间', true);
        } else {
          S.tip(dir === 'down' ? '按住真实手柄继续向下拉到底部' : '按住真实手柄继续向上推到顶部', true);
        }
      }
      st.node.addEventListener('pointerdown', function (ev) {
        if (!S.live() || st.done || awaitingLock) return;
        if (useSeq && i !== nextOrd) {
          S.tip('请按顺序先操作 ' + (nextOrd + 1) + ' 号位', true);
          st.node.classList.remove('shake');
          void st.node.offsetWidth;
          st.node.classList.add('shake');
          return;
        }
        ev.preventDefault();
        dragging = true; pid = ev.pointerId;
        st.node.classList.add('dragging');
        if (dirArrow) dirArrow.setAttribute('opacity', '0.18');
        updateFromEvent(ev);
        global.addEventListener('pointermove', onMove);
        global.addEventListener('pointerup', onUp);
        global.addEventListener('pointercancel', onUp);
      });
      S.onCleanup(releaseDrag);
      slideStates.push({
        st: st,
        step: function (dt) {
          if (st.done || awaitingLock) return;
          if (dragging && isInTarget()) {
            if (dwellNeed > 0) {
              dwellAcc = Math.min(dwellNeed, dwellAcc + dt);
              render();
              if (dwellAcc >= dwellNeed) triggerLock();
            }
          } else {
            if (dwellAcc > 0) {
              dwellAcc = Math.max(0, dwellAcc - dt * 1.8);
              render();
            }
            if (useSpring && !dragging && Math.abs(t - t0) > 0.01) {
              t += (t0 - t) * Math.min(1, dt * 3.2);
              render();
            }
          }
        }
      });
    });
    syncSlideNext();
    if (dwellNeed > 0 || useSpring) {
      var lastSlideTs = 0;
      function slideLoop(ts) {
        if (!S.live()) return;
        var dt = lastSlideTs ? Math.min(0.08, (ts - lastSlideTs) / 1000) : 0.016;
        lastSlideTs = ts;
        for (var k = 0; k < slideStates.length; k++) slideStates[k].step(dt);
        S.raf = global.requestAnimationFrame(slideLoop);
      }
      S.raf = global.requestAnimationFrame(slideLoop);
    }
    S.prog(spec.hint || '直接按住图里的金属手柄上下拖动到位');
    return true;
  }

  /* ---------------- 动词 9：旋转阀门 / 旋钮调频（支持连续有符号角防跳帧 + 按序启阀） ---------------- */
  function vTurn(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var targetDeg = spec.deg || 270;
    var bands = spec.targetBands || null;
    var useSeq = !!spec.seq;
    var nextOrd = 0;
    var turnStates = [];
    function syncTurnNext() {
      if (!useSeq) return;
      turnStates.forEach(function (st, idx) {
        var isNext = !st.done && idx === nextOrd;
        st.node.classList.toggle('next', isNext);
        if (st.outerRing) {
          st.outerRing.setAttribute('opacity', st.done ? '0' : (isNext ? '0.95' : '0.28'));
          st.outerRing.setAttribute('stroke-width', isNext ? '2.2' : '1.2');
        }
      });
    }
    list.slice(0, S.need).forEach(function (p, i) {
      var st = S.spot(i, p, 'pturn');
      turnStates.push(st);
      if (useSeq) st.node.appendChild(S.el('i', 'pord', String(i + 1)));
      var cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
      var r = Math.max(22, Math.min(st.box.w, st.box.h) * 0.48);
      var circ = 2 * Math.PI * r;
      var tb = bands && bands[i];
      S.fills.appendChild(svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: 'rgba(220,235,250,0.22)', 'stroke-width': 4
      }));
      /* 外圈信号红虚线边界环（替代重复方框，与圆形手轮严密贴合） */
      var outerRing = svgEl('circle', {
        cx: cx, cy: cy, r: (r + 7).toFixed(1), fill: 'none',
        stroke: 'rgba(255,75,62,0.74)', 'stroke-width': 1.6, 'stroke-dasharray': '5 4', 'pointer-events': 'none'
      });
      S.fills.appendChild(outerRing);
      st.outerRing = outerRing;
      if (tb) {
        var span = (tb[1] - tb[0]) / 360 * circ;
        var off = -(tb[0] / 360 * circ);
        S.fills.appendChild(svgEl('circle', {
          cx: cx, cy: cy, r: r, fill: 'none', stroke: SKPal.greenBright, 'stroke-width': 7, opacity: '0.78',
          'stroke-dasharray': span.toFixed(1) + ' ' + circ.toFixed(1),
          'stroke-dashoffset': off.toFixed(1),
          transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
        }));
        /* 目标绿区起止两条径向虚线边界线 */
        [tb[0], tb[1]].forEach(function (degB) {
          var radB = (degB - 90) * Math.PI / 180;
          S.fills.appendChild(svgEl('line', {
            x1: (cx + Math.cos(radB) * (r * 0.58)).toFixed(1), y1: (cy + Math.sin(radB) * (r * 0.58)).toFixed(1),
            x2: (cx + Math.cos(radB) * (r + 11)).toFixed(1), y2: (cy + Math.sin(radB) * (r + 11)).toFixed(1),
            stroke: SKPal.greenBright, 'stroke-width': 1.8, 'stroke-dasharray': '4 3', opacity: '0.92', 'pointer-events': 'none'
          }));
        });
      }
      var arc = svgEl('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: S.accent, 'stroke-width': 4.5,
        'stroke-linecap': 'round', 'stroke-dasharray': '0 ' + circ.toFixed(1),
        transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
      });
      S.fills.appendChild(arc);
      /* 指针虚线引导射线：随手轮同步旋转，进入目标虚线边界变翠绿 */
      var ptrRay = svgEl('line', {
        x1: cx, y1: cy, x2: cx, y2: (cy - r - 6).toFixed(1),
        stroke: SKPal.red, 'stroke-width': 2, 'stroke-dasharray': '5 3', opacity: '0.88', 'pointer-events': 'none'
      });
      S.fx.appendChild(ptrRay);
      var dot = svgEl('circle', { cx: cx, cy: (cy - r).toFixed(1), r: 6, fill: S.accent, stroke: SKPal.n900, 'stroke-width': 1.8 });
      S.fills.appendChild(dot);
      var staticOverlay = null;
      if (spec.staticNoise) {
        var patId = 'ptScanPat' + (clipSeq++);
        var pat = svgEl('pattern', { id: patId, width: 6, height: 6, patternUnits: 'userSpaceOnUse' });
        pat.appendChild(svgEl('rect', { x: 0, y: 0, width: 6, height: 3, fill: 'rgba(175,220,245,0.42)' }));
        pat.appendChild(svgEl('rect', { x: 0, y: 3, width: 6, height: 3, fill: 'rgba(16,28,38,0.68)' }));
        pat.appendChild(svgEl('rect', { x: (i * 2) % 6, y: 0, width: 2, height: 2, fill: 'rgba(230,248,255,0.55)' }));
        S.defs.appendChild(pat);
        staticOverlay = svgEl('rect', {
          x: st.box.x - 24, y: st.box.y - st.box.h * 1.68, width: st.box.w + 48, height: st.box.h * 1.02,
          rx: 6, fill: 'url(#' + patId + ')', stroke: 'rgba(180,225,245,0.38)', 'stroke-width': 1.2
        });
        S.fills.appendChild(staticOverlay);
      }
      /* 联动实体仪表盘指针：表盘坐标由 plates.js 的 p.gauge 声明 */
      var gaugeNeedle = null;
      if (p.gauge) {
        var gx = p.gauge.cx, gy = p.gauge.cy, gr = p.gauge.r || 60;
        var gWrap = svgEl('g', { 'pointer-events': 'none' });
        gaugeNeedle = svgEl('line', {
          x1: gx, y1: gy + gr * 0.16, x2: gx, y2: gy - gr * 0.82,
          stroke: SKPal.sandBright, 'stroke-width': Math.max(3, gr * 0.055).toFixed(1), 'stroke-linecap': 'round',
          transform: 'rotate(-110 ' + gx + ' ' + gy + ')'
        });
        gWrap.appendChild(gaugeNeedle);
        gWrap.appendChild(svgEl('circle', { cx: gx, cy: gy, r: Math.max(5, gr * 0.095).toFixed(1), fill: SKPal.n750, stroke: SKPal.n100, 'stroke-width': 1.8 }));
        S.fx.appendChild(gWrap);
      }
      var degEl = S.el('div', 'pturn-deg', '↻ 0°');
      st.node.appendChild(degEl);
      var turnScrubber = S.makeScrubber(p.animBox || st.box, !p.animBox);
      if (turnScrubber) turnScrubber.set(0);
      /* 平面六角螺栓（无视频雪碧图时）：仅切出螺母内圆（不含外框底座）做柔边原地刚体自转 */
      var boltRotor = null;
      if (!turnScrubber && p.role === 'bolt') {
        var bmid = 'ptBoltMask' + (clipSeq++), bfid = 'ptBoltBlur' + (clipSeq++);
        var bflt = svgEl('filter', { id: bfid, x: '-20%', y: '-20%', width: '140%', height: '140%' });
        bflt.appendChild(svgEl('feGaussianBlur', { stdDeviation: '2.2' }));
        S.defs.appendChild(bflt);
        var bmsk = svgEl('mask', { id: bmid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: S.img.w, height: S.img.h });
        bmsk.appendChild(svgEl('circle', { cx: cx, cy: cy, r: Math.min(st.box.w, st.box.h) * 0.30, fill: SKPal.n000, filter: 'url(#' + bfid + ')' }));
        S.defs.appendChild(bmsk);
        var bwrap = svgEl('g', { mask: 'url(#' + bmid + ')', 'pointer-events': 'none' });
        boltRotor = svgEl('image', { href: S.image, x: 0, y: 0, width: S.img.w, height: S.img.h });
        bwrap.appendChild(boltRotor);
        S.moved.appendChild(bwrap);
      }

      var acc = 0, curDeg = 0, lastAng = null, dragging = false, pid = null;
      function inBand() {
        if (!tb) return acc >= targetDeg;
        return curDeg >= tb[0] && curDeg <= tb[1];
      }
      function render() {
        var frac = tb ? (curDeg / 350) : Math.min(1, acc / targetDeg);
        var ok = inBand();
        if (!tb) arc.setAttribute('stroke-dasharray', (circ * frac).toFixed(1) + ' ' + circ.toFixed(1));
        arc.setAttribute('stroke', ok ? SKPal.greenBright : S.accent);
        var rot = tb ? curDeg : acc;
        dot.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' ' + cx + ' ' + cy + ')');
        dot.setAttribute('fill', ok ? SKPal.greenBright : S.accent);
        ptrRay.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' ' + cx + ' ' + cy + ')');
        ptrRay.setAttribute('stroke', (st.done || ok) ? SKPal.greenBright : SKPal.red);
        degEl.textContent = st.done ? '' : (tb ? (ok ? '松手锁定' : Math.round(curDeg) + '°') : Math.round(acc) + '°');
        if (st.done) {
          degEl.style.display = 'none';
          if (st.outerRing && st.outerRing.parentNode) st.outerRing.parentNode.removeChild(st.outerRing);
          if (ptrRay && ptrRay.parentNode) ptrRay.parentNode.removeChild(ptrRay);
        }
        if (staticOverlay) {
          var clarity = tb ? (ok ? 1 : Math.max(0, 1 - Math.abs(curDeg - (tb[0] + tb[1]) / 2) / 140)) : frac;
          staticOverlay.setAttribute('opacity', (1 - clarity).toFixed(2));
        }
        if (gaugeNeedle && p.gauge) {
          var midBand = tb ? (tb[0] + tb[1]) / 2 : targetDeg;
          var diff = curDeg - midBand;
          var needleAng = Math.max(-125, Math.min(125, diff * 0.72));
          gaugeNeedle.setAttribute('transform', 'rotate(' + needleAng.toFixed(1) + ' ' + p.gauge.cx + ' ' + p.gauge.cy + ')');
          gaugeNeedle.setAttribute('stroke', ok ? SKPal.greenBright : SKPal.sandBright);
        }
        if (turnScrubber) {
          /* 连续有符号角度映射：绝不跨 0° 跳变到尾帧，过冲时继续自然推进 */
          var midT = tb ? (tb[0] + tb[1]) / 2 : targetDeg;
          var tp = tb ? Math.max(0, Math.min(1, curDeg / Math.max(1, midT * 1.15))) : frac;
          turnScrubber.set(st.done ? 1 : tp);
        }
        if (boltRotor) {
          boltRotor.setAttribute('transform', 'rotate(' + (tb ? curDeg : acc).toFixed(1) + ' ' + cx + ' ' + cy + ')');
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
          curDeg = Math.max(0, Math.min(350, curDeg + da));
          acc = Math.min(targetDeg, acc + Math.abs(da));
          render();
          if (!tb && acc >= targetDeg) {
            onUp(ev);
            if (staticOverlay && staticOverlay.parentNode) staticOverlay.parentNode.removeChild(staticOverlay);
            if (useSeq) nextOrd++;
            S.mark(st, '已旋紧 ' + (S.done + 1) + ' / ' + S.need);
            render();
            syncTurnNext();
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
            if (useSeq) nextOrd++;
            S.mark(st, '已校准 ' + (S.done + 1) + ' / ' + S.need);
            render();
            syncTurnNext();
          } else {
            S.tip('请将金属轮盘指针转进绿色刻度带后松手', true);
          }
        }
      }
      st.node.addEventListener('pointerdown', function (ev) {
        if (!S.live() || st.done) return;
        if (useSeq && i !== nextOrd) {
          S.tip('请按顺序先旋开 ' + (nextOrd + 1) + ' 号阀门', true);
          st.node.classList.remove('shake');
          void st.node.offsetWidth;
          st.node.classList.add('shake');
          return;
        }
        ev.preventDefault();
        dragging = true; pid = ev.pointerId; lastAng = angleOf(ev);
        st.node.classList.add('dragging');
        global.addEventListener('pointermove', onMove);
        global.addEventListener('pointerup', onUp);
        global.addEventListener('pointercancel', onUp);
      });
    });
    syncTurnNext();
    S.prog(spec.hint || (bands ? '绕圈转动真实金属手轮，将指针停在绿色刻度带松手' : '按住旋钮绕圈转动，转满进度环即锁定'));
    return true;
  }

  /* ---------------- 动词 10：擦拭清洁（工业跟随抹布 + 污渍定位括弧 + 起泡擦净） ---------------- */
  function vScrub(S, spec) {
    var list = S.pick(spec);
    S.need = Math.max(1, Math.min(spec.n || list.length, list.length));
    var blurId = 'ptStainBlur' + (clipSeq++);
    var bflt = svgEl('filter', { id: blurId, x: '-20%', y: '-20%', width: '140%', height: '140%' });
    bflt.appendChild(svgEl('feGaussianBlur', { stdDeviation: '4.2' }));
    S.defs.appendChild(bflt);
    var stainVars = [
      { ox: -0.06, oy: 0.08, sx: 0.35, sy: 0.29, rot: -14 },
      { ox: 0.05,  oy: -0.05, sx: 0.32, sy: 0.26, rot: 18 },
      { ox: -0.04, oy: 0.04, sx: 0.37, sy: 0.27, rot: 8 },
      { ox: 0.07,  oy: 0.06, sx: 0.31, sy: 0.30, rot: -22 },
      { ox: -0.05, oy: -0.06, sx: 0.34, sy: 0.28, rot: 12 }
    ];
    var stains = list.slice(0, S.need).map(function (p, i) {
      var st = S.spot(i, p, 'pscrub-spot');
      st.node.style.pointerEvents = 'none';
      var b = st.box;
      var sv = stainVars[i % stainVars.length];
      var cx = b.x + b.w * (0.5 + sv.ox), cy = b.y + b.h * (0.5 + sv.oy);
      var rx = b.w * sv.sx, ry = b.h * sv.sy;
      var sg = svgEl('g', {
        'class': 'spot-stain', opacity: '0.92', filter: 'url(#' + blurId + ')',
        transform: 'rotate(' + sv.rot + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')'
      });
      sg.appendChild(svgEl('ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: SKPal.sand900, opacity: '0.88' }));
      sg.appendChild(svgEl('ellipse', { cx: cx - rx * 0.26, cy: cy + ry * 0.18, rx: rx * 0.64, ry: ry * 0.54, fill: SKPal.sand950, opacity: '0.82' }));
      sg.appendChild(svgEl('ellipse', { cx: cx + rx * 0.24, cy: cy - ry * 0.16, rx: rx * 0.50, ry: ry * 0.44, fill: SKPal.sandDeep, opacity: '0.68' }));
      sg.appendChild(svgEl('ellipse', { cx: cx + rx * 0.12, cy: cy + ry * 0.28, rx: rx * 0.34, ry: ry * 0.26, fill: SKPal.sand900, opacity: '0.72' }));
      S.fills.appendChild(sg);

      /* 未擦净餐盘的工业定位括弧 + 底部清洁进度细条（一眼识别剩余脏污与擦净度） */
      var pad = 8;
      var brk = makeBrackets(b.x + pad, b.y + pad, b.w - pad * 2, b.h - pad * 2, SKPal.red, 18, 2.4);
      S.rings.appendChild(brk);
      var barW = Math.max(44, b.w * 0.54);
      var barX = b.x + (b.w - barW) / 2;
      var barY = b.y + b.h - 14;
      var barBg = svgEl('rect', {
        x: barX, y: barY, width: barW, height: 4,
        fill: 'rgba(8,14,22,0.85)', stroke: 'rgba(220,235,250,0.38)', 'stroke-width': 1, 'pointer-events': 'none'
      });
      var barFill = svgEl('rect', {
        x: barX, y: barY, width: 0, height: 4,
        fill: SKPal.sandBright, 'pointer-events': 'none'
      });
      S.fx.appendChild(barBg);
      S.fx.appendChild(barFill);

      st.stainEl = sg;
      st.brackets = brk;
      st.barBg = barBg;
      st.barFill = barFill;
      st.barW = barW;
      st.dirt = 1;
      return st;
    });

    var scrubLayer = S.el('div', 'pscrub-layer');
    var cloth = S.el('div', 'pscrub-cloth');
    /* 高辨识度工业清洁抹布（inline SVG，零外部依赖，100% file:// 兼容） */
    cloth.innerHTML =
      '<svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">' +
      '<defs>' +
      '<pattern id="ptRagWeave_' + clipSeq + '" width="6" height="6" patternUnits="userSpaceOnUse">' +
      '<path d="M0 3 H6 M3 0 V6" stroke="rgba(90,78,56,0.22)" stroke-width="0.9"/>' +
      '</pattern>' +
      '</defs>' +
      '<path d="M12 18 L50 11 L56 46 L16 54 Z" fill="rgba(4,8,14,0.48)" transform="translate(2,4)"/>' +
      '<path d="M10 16 L49 9 L55 44 L15 52 Z" fill=SKPal.sandBright stroke=SKPal.n650 stroke-width="2.2" stroke-linejoin="miter"/>' +
      '<path d="M10 16 L49 9 L55 44 L15 52 Z" fill="url(#ptRagWeave_' + clipSeq + ')"/>' +
      '<path d="M12 18 L47 12 L48 17 L13 23 Z" fill=SKPal.sand opacity="0.92"/>' +
      '<path d="M16 47 L52 40 L53 43 L17 50 Z" fill=SKPal.sand opacity="0.85"/>' +
      '<path d="M18 26 Q32 23 46 25" fill="none" stroke=SKPal.sand stroke-width="1.8"/>' +
      '<path d="M19 36 Q34 39 48 34" fill="none" stroke=SKPal.sandBright stroke-width="1.6"/>' +
      '<path d="M39 10 L49 9 L51 20 L42 18 Z" fill=SKPal.sandBright stroke=SKPal.n650 stroke-width="1.4"/>' +
      '</svg>';
    scrubLayer.appendChild(cloth);
    S.layer.appendChild(scrubLayer);

    var rubbing = false, lastPt = null, lastClientX = null, bubTick = 0, phase = 0;
    var clothX = 0, clothY = 0, clothTilt = -8;
    function renderCloth() {
      var sc = rubbing ? ' scale(0.92)' : ' scale(1)';
      cloth.style.transform = 'translate3d(' + clothX.toFixed(1) + 'px,' + clothY.toFixed(1) + 'px,0) rotate(' + clothTilt.toFixed(1) + 'deg)' + sc;
    }
    /* 初始就位在第一个脏污餐盘上方，打开即见抹布，不等鼠标移动 */
    if (stains.length) {
      var r0 = S.wrap.getBoundingClientRect();
      var f0 = stains[0].box;
      if (r0.width && r0.height) {
        clothX = ((f0.x + f0.w * 0.5 - S.cx0) / S.cw) * r0.width;
        clothY = ((f0.y + f0.h * 0.5 - S.cy0) / S.ch) * r0.height;
        cloth.classList.add('visible');
        renderCloth();
      }
    }
    function moveCloth(ev) {
      var r = S.wrap.getBoundingClientRect();
      clothX = ev.clientX - r.left;
      clothY = ev.clientY - r.top;
      if (lastClientX != null) {
        var vx = ev.clientX - lastClientX;
        if (rubbing) {
          phase += Math.min(0.8, Math.abs(vx) * 0.045 + 0.12);
          clothTilt = Math.max(-24, Math.min(24, vx * 1.15 + Math.sin(phase) * 9));
        } else {
          clothTilt = Math.max(-14, Math.min(14, -6 + vx * 0.35));
        }
      }
      lastClientX = ev.clientX;
      cloth.classList.add('visible');
      renderCloth();
    }
    scrubLayer.addEventListener('pointerenter', function (ev) {
      if (!S.live()) return;
      moveCloth(ev);
    });
    scrubLayer.addEventListener('pointerleave', function () {
      if (!rubbing) cloth.classList.remove('visible');
      lastClientX = null;
    });
    scrubLayer.addEventListener('pointerdown', function (ev) {
      if (!S.live()) return;
      ev.preventDefault();
      rubbing = true;
      lastPt = S.toImg(ev.clientX, ev.clientY);
      lastClientX = ev.clientX;
      cloth.classList.add('visible', 'rubbing');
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
        var hit = cur.x >= b.x - 24 && cur.x <= b.x + b.w + 24 && cur.y >= b.y - 24 && cur.y <= b.y + b.h + 24;
        if (st.brackets) st.brackets.setAttribute('stroke', hit ? SKPal.sandBright : SKPal.red);
        if (hit) {
          st.dirt = Math.max(0, st.dirt - dist / 210);
          st.stainEl.setAttribute('opacity', (st.dirt * 0.92).toFixed(2));
          if (st.barFill) st.barFill.setAttribute('width', (st.barW * (1 - st.dirt)).toFixed(1));
          if ((++bubTick) % 2 === 0) {
            var bub = svgEl('circle', {
              cx: cur.x + (Math.random() - 0.5) * 24, cy: cur.y + (Math.random() - 0.5) * 22,
              r: 3.5 + Math.random() * 5.5, fill: 'rgba(205,248,255,0.72)', stroke: SKPal.n000, 'stroke-width': 1.2,
              'class': 'scrub-bubble'
            });
            S.fx.appendChild(bub);
            setTimeout(function () { if (bub.parentNode) bub.parentNode.removeChild(bub); }, 500);
          }
          if (st.dirt <= 0.08) {
            if (st.stainEl.parentNode) st.stainEl.parentNode.removeChild(st.stainEl);
            if (st.brackets && st.brackets.parentNode) st.brackets.parentNode.removeChild(st.brackets);
            if (st.barBg && st.barBg.parentNode) st.barBg.parentNode.removeChild(st.barBg);
            if (st.barFill && st.barFill.parentNode) st.barFill.parentNode.removeChild(st.barFill);
            S.mark(st, '已擦净 ' + (S.done + 1) + ' / ' + S.need);
          }
        }
      });
    });
    var endRub = function () {
      if (!S.live()) { S.cleanup(); return; }
      rubbing = false; lastPt = null; clothTilt = -8;
      cloth.classList.remove('rubbing');
      stains.forEach(function (st) {
        if (!st.done && st.brackets) st.brackets.setAttribute('stroke', SKPal.red);
      });
      renderCloth();
    };
    global.addEventListener('pointerup', endRub);
    global.addEventListener('pointercancel', endRub);
    S.onCleanup(function () {
      global.removeEventListener('pointerup', endRub);
      global.removeEventListener('pointercancel', endRub);
    });
    S.prog(spec.hint || '按住抹布在五个餐盘油污上来回擦拭，起泡擦净全部污渍');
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
      var inB = inBand();
      st.node.dataset.inband = inB ? '1' : '0';
      st.node.classList.toggle('inband', inB);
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

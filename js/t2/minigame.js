/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 小游戏
 * truth     : js/t2/minigame.js#SKMiniGame
 * verify    : 全量门禁（?test 自动解题）/ 真实试玩
 * flag      : F
 * note      : 2026-11-05 接入：站桩动作改为遮罩小游戏；高难 8 型各一、普通按舱室归类
 * ============================================================== */
/* 小游戏
   -------------------------------------------------------------
   高难 8 个任务点各占一个独立玩法；普通 18 个按舱室与名称归类复用。
   玩法原型与 tools/minigame-preview.html 同源（那边是设计台，这里是运行时）。
   设计约束（用户 2026-11-05 裁定）：
     · UI 遮罩盖住大半屏幕 → 做任务时看不见有人走近（attention='ui'）
     · **没有限时**：计时只是「保底」——到点自动算完成，不是"完不成就清零"
     · 中断（Esc / 点中断）→ 进度清零，必须重做
     · 遮罩样式位于 css/screens/minigame.css，色值全部引用 css/tokens.css 令牌
     · 目标时长（普通玩家）：普通 4~6s、高难 8~10s、电路维修 9~12s
   本文件不读对局状态、不写任何分数；完成/中断通过回调交回 game.js。 */
(function (global) {
  'use strict';

  /* 26 个任务点 → 独立配置（2026-11-06 用户裁定：普通任务也单独定制）。
     底层仍是可复用的交互原型，但每个任务有自己的步数 / 符号 / 颜色 / 规则参数 / 提示，
     不再只是"按舱室归类复用"。高难 8 个保持 2.5D 的独特玩法；
     普通任务从 10 型里选最贴任务语义的一型，并给出独立配置。 */
  /* 26 个任务全部是「一张贴图 + 若干热点 + 一个动词」。
     没有记忆型玩法：顺序点按的编号直接画在图上（.pord 徽章），不靠记。
     难度只靠「简单动作 × 重复次数」，不收窄窗口、不藏线索（R4.5）。 */
  const TASKS = {
    /* ---- 电力 · 电闸柜与涡轮 ---- */
    '引擎组同步': { k:'plate', plate:'engine-sync', verb:'turn', use:'turbine', n:4,
      targetBands:[[120,175],[215,270],[60,115],[185,240]],
      color:SKPal.sand, hint:'转动四组黄铜涡轮盘，将指针停在绿色目标刻度带松手锁定' },
    '温控面板': { k:'plate', plate:'thermal-coils', verb:'turn', use:'dial', n:1,
      targetBands:[[115,185]],
      color:SKPal.n250, hint:'转动左侧重型调温转盘，将右侧温度指针稳在绿色恒温区锁定' },
    '消毒循环': { k:'plate', plate:'sterilize-chamber', verb:'turn', use:'valve', n:4, seq:true,
      targetBands:[[110,170],[190,250],[80,140],[200,260]],
      color:SKPal.green, hint:'按 1→2→3→4 顺序转动紫外消毒手轮，停在绿色刻度带松手锁定' },

    /* ---- 维修 · 电路板 / 扳手 ---- */
    '电路维修': { k:'plate', plate:'panel-fix-wide', verb:'drag', use:'part', n:4,
      wireDrag:true, wireColors:[SKPal.red,SKPal.n350,SKPal.sand,SKPal.green], color:SKPal.red,
      hint:'按住左侧红/蓝/黄/绿端子拉出工业电缆，插入右侧对应颜色插座完成接线' },
    '保险盘接线': { k:'wire', n:3, color:SKPal.sandBright,
      hint:'点断口一端再点另一端，直接将配电盘实线断口逐一焊通' },
    '零件车': { k:'plate', plate:'parts-cart', verb:'drag', use:'part', n:3,
      color:SKPal.n200, hint:'将左侧三件机械零件拖入右侧对应凹槽' },
    '变压器换芯': { k:'plate', plate:'transformer-core', verb:'drag', use:'core', n:3, lockClick:true,
      color:SKPal.n250, hint:'将左侧电芯拖入右侧横向卡槽，再点击「锁紧卡爪」完成固定' },
    '外门气密': { k:'plate', plate:'airlock-seal', verb:'turn', use:'bolt', n:3, deg:270,
      color:SKPal.n200, hint:'按住气闸外门三枚六角气压螺栓绕圈旋紧完成气密锁定' },
    '工作台': { k:'plate', plate:'armory-bench', verb:'turn', use:'bolt', n:3, deg:270,
      color:SKPal.sand, hint:'按住枪械机匣上的三枚六角螺栓绕圈拧紧' },

    /* ---- 生态 · 通风与补液 ---- */
    '氧气循环': { k:'plate', plate:'oxygen-vents', verb:'slide', use:'vent', n:4,
      dirs:['up','up','up','up'], band:[62,82], dwell:0.45, spring:true,
      color:SKPal.green, hint:'高难 · 顶住气压阻力上推四根通风拉杆，在双侧目标刻度间稳住 0.45 秒锁定' },
    '培养罐补液': { k:'plate', plate:'tank-fill', verb:'holdBand', use:'valve', n:3, band:[62,82], dur:2.0,
      color:SKPal.green, hint:'长按三座培养罐下方注液阀蓄力，待营养液升至绿色刻度带时松手停注' },

    /* ---- 医疗 · 医疗箱 / 无人机 ---- */
    '药柜': { k:'plate', plate:'med-case', verb:'slide', use:'latch', n:3,
      dirs:['up','up','up'], band:[68,88],
      color:SKPal.greenBright, hint:'依次向上推起三枚实体金属锁扣，推入顶部目标刻度区间瞬间弹锁' },
    '手术台校准': { k:'plate', plate:'surgery-cal', verb:'drag', use:'probe', n:3, lockClick:true,
      color:SKPal.green, hint:'将左侧探针拖入右侧同形底座，再点击「锁紧卡爪」完成校准' },
    '餐台清洁': { k:'plate', plate:'galley-clean', verb:'scrub', use:'dish', n:5,
      color:SKPal.sand, hint:'按住抹布在五个餐盘油污上来回擦拭，起泡擦净全部污渍' },
    '配餐台盘点': { k:'plate', plate:'galley-ration', verb:'tapSeq', use:'pack', n:3,
      color:SKPal.sandBright, hint:'按 1→2→3 编号顺序点击左侧真空餐盒完成清点出餐' },

    /* ---- 娱乐 · 全息桌与点唱机 ---- */
    '娱乐桌': { k:'plate', plate:'rec-board', verb:'drag', use:'puck', n:3,
      color:SKPal.n300, hint:'将左侧三枚霓虹全息圆盘拖入右侧对应彩环槽位' },
    '点唱机': { k:'plate', plate:'jukebox-panel', verb:'slide', use:'key', n:4,
      dirs:['up','up','up','up'], bands:[[42,60],[68,86],[34,52],[58,76]], dwell:0.2,
      color:SKPal.n250, hint:'将四根实体均衡器推子分别推入各自高度的双侧音准刻度间调音' },

    /* ---- 监控 · 监控墙与操作台 ---- */
    '监控墙重连': { k:'plate', plate:'cam-wall', verb:'turn', use:'channel', n:4,
      targetBands:[[130,190],[210,270],[70,130],[170,230]], staticNoise:true,
      color:SKPal.n250, hint:'转动四枚调频旋钮至绿色刻度带，消除上方监控屏雪花噪点' },
    '操作台': { k:'plate', plate:'bridge-console', verb:'slide', use:'key', n:5,
      dirs:['down','up','down','down','up'],
      color:SKPal.n200, hint:'按槽位方向依次拨动五路实体金属拨杆，拨到底清脆锁定' },
    '录像归档': { k:'plate', plate:'archive-desk', verb:'hold', use:'tape', n:3, hold:0.75,
      color:SKPal.greenBright, hint:'长按三盘监控录像带直至读取进度充满，完成归档备份' },

    /* ---- 军械 · 弹药箱 ---- */
    '弹药清点': { k:'plate', plate:'ammo-load', verb:'slide', use:'round', n:5,
      dirs:['down','down','down','down','down'], band:[8,28], seq:true,
      color:SKPal.sandBright, hint:'按 1→2→3→4→5 顺序逐一向下压至底部目标刻度区间完成装弹' },
    '靶道校准': { k:'plate', plate:'target-lane', verb:'aim', n:4,
      color:SKPal.red, hint:'准星扫进亮带时点击，连中 4 次；脱靶不扣进度' },

    /* ---- 仓储 · 舱门板与货位 ---- */
    '库存盘点': { k:'plate', plate:'inventory-bay', verb:'scan', use:'deck', n:4, stamp:'已入库 ✓',
      color:SKPal.sand, hint:'拖住激光扫描条上下扫过四层条码货架完成库存盘点' },
    '舱压均衡': { k:'plate', plate:'airlock-pressure', verb:'turn', use:'valve', n:4,
      targetBands:[[120,175],[215,270],[60,115],[185,240]],
      color:SKPal.sandBright, hint:'转动四组气闸减压手轮，将对应气压表指针稳在绿色安全区锁定' },
    '货箱封条': { k:'plate', plate:'cargo-seal', verb:'slide', use:'seal', n:4,
      dirs:['down','down','down','down'], band:[8,28], lockClick:true,
      color:SKPal.sandBright, hint:'向下拉动磁力封条卡扣到底部目标刻度，再点击「扣锁」完成封箱' },
    '出库扫描': { k:'plate', plate:'outbound-scan', verb:'scan', use:'tag', n:4, stamp:'已出库 ✓',
      color:SKPal.n200, hint:'按住激光扫描条上下扫过货箱上的四个电子标签完成核验' }
  };

  const BY_LABEL = {};
  for (const k in TASKS) BY_LABEL[k] = TASKS[k].k;
  /* 动作兜底：摸不到具体点位时按动作类型选 */
  const ARCH = {
    fix: 'plate', revive: 'wire',
    task: 'place', search: 'place', qual: 'place', ammo: 'place', med: 'place',
    breaker: 'lever'
  };
  /* 图内任务的通用兜底提示；每个任务自己的提示在 TASKS[label].hint。 */
  const HINT = {
    wire: '点断口这头 → 再点那头，直接把图里的线接回去；接错线不重置',
    place: '零件 → 槽位，形状要对上；放错不重置',
    lever: '按住不放直到充满；松手保持进度',
    animHold: '按住按钮推进动画，进度进入绿色目标区后松手',
    plate: '点按 / 长按 / 拖动贴图上标出的位置；做错不重置，进度不清零'
  };

  let node = null, api = null;

  function ensure() {
    if (node) return node;
    node = document.createElement('div');
    node.id = 'mg';
    node.innerHTML =
      '<div class="card"><div class="hd"><strong id="mg-t">小游戏</strong>' +
      '<span id="mg-s">—</span><div class="bar"><i id="mg-p"></i></div><span class="tm" id="mg-tm">—</span></div>' +
      '<div class="bd" id="mg-b"></div>' +
      '<div class="ft"><span id="mg-f">—</span><button id="mg-a">中断（进度清零）</button></div></div>';
    /* 2026-11-06 补：这个按钮此前只有样子、没有绑定，点它不会中断。
       与 Esc 走同一条口径：不结算、进度清零、回调交回 game.js。 */
    node.querySelector('#mg-a').addEventListener('click', function () {
      if (!api || api.done) return;
      const cancel = api.onCancel;
      close();
      if (cancel) cancel();
    });
    document.body.appendChild(node);
    return node;
  }

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffled(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function tip(txt, bad) {
    const h = node && node.querySelector('.tip');
    if (!h) return;
    h.textContent = txt;
    h.className = 'tip' + (bad === true ? ' bad' : bad === 'good' ? ' good' : '');
  }

  function close() {
    if (api && !api.done) (global.__SK_CLOSE = global.__SK_CLOSE || []).push(new Error().stack);
    if (api) {
      api.done = true;
      if (api.raf) cancelAnimationFrame(api.raf);
      if (api.anim) cancelAnimationFrame(api.anim);
      if (api.cleanups && api.cleanups.length) {
        api.cleanups.forEach(function (fn) { try { fn(); } catch (_) {} });
        api.cleanups.length = 0;
      }
    }
    api = null;
    if (node) node.classList.remove('on', 'near-done', 'done-surge');
  }

  function settle(ok, msg) {
    if (!api || api.done) return;
    if (ok && api.need > 0 && (api.have || 0) < api.need) {
      (global.__SK_PREMATURE = global.__SK_PREMATURE || []).push(msg + "\n" + new Error().stack);
    }
    api.done = true;
    if (api.raf) cancelAnimationFrame(api.raf);
    if (api.anim) cancelAnimationFrame(api.anim);
    api.raf = api.anim = 0;
    const mine = api, cb = ok ? api.onDone : api.onCancel;
    tip(msg, ok ? 'good' : true);
    if (ok && node) node.classList.add('done-surge');
    const fire = function () {
      if (mine.fired) return;
      mine.fired = true;
      if (cb) cb();
    };
    if (!ok) {
      fire();
      const b = el('button', null, '关闭');
      b.style.marginTop = '8px';
      b.onclick = function () { close(); };
      node.querySelector('#mg-b').appendChild(b);
      return;
    }
    /* BUG-18：700ms 延迟回调把 fire() 一并纳入 api===mine 守卫，旧任务结算不会误触发新任务 */
    setTimeout(function () { if (api === mine) { close(); fire(); } }, 700);
  }

  /* 保底计时：到点自动完成（不是限时清零，防止手慢或卡住无法结算）。 */
  function tick() {
    if (!api || api.done) return;
    const el2 = (performance.now() - api.t0) / 1000;
    const left = api.limit - el2;
    if (left <= 0) {
      node.querySelector('#mg-tm').textContent = '保底完成';
      node.querySelector('#mg-p').style.width = '100%';
      if (api.need > 0) setProg(api.need, api.need);
      settle(true, '保底时间到 · 自动完成');
      return;
    }
    node.querySelector('#mg-tm').textContent = '保底 ' + Math.ceil(left) + 's';
    api.raf = requestAnimationFrame(tick);
  }
  /* 步骤进度：让玩家随时知道「还差几步」。total 由各玩法自己定。 */
  function setProg(done, total, msg) {
    if (!api) return;
    api.have = done; api.need = total;
    const s = node && node.querySelector('#mg-s');
    if (s) s.textContent = total ? (Math.min(done, total) + ' / ' + total) : '—';
    const pBar = node && node.querySelector('#mg-p');
    if (pBar && total > 0) pBar.style.width = Math.min(100, (done / total) * 100).toFixed(1) + '%';
    if (node) node.classList.toggle('near-done', total > 0 && done > 0 && (done / total >= 0.72 || done >= total - 1));
    if (msg) tip(msg);
  }
  /* 难度档：normal / hard / circuit（电路维修单独一档） */
  function tierN(normal, hard, circuit) {
    const t = api && api.tier;
    return t === 'circuit' ? (circuit == null ? hard : circuit) : t === 'hard' ? hard : normal;
  }
  /* 当前任务的独立配置；没有配置时回退到旧默认值。 */
  function cfg(key, def) {
    return api && api.cfg && api.cfg[key] != null ? api.cfg[key] : def;
  }
  /* 给「下一步该动的东西」加高亮；传 null 清空 */
  function hintEl(e, on) {
    if (!e) return;
    if (on) e.classList.add('hint'); else e.classList.remove('hint');
  }

  /* ---------- 接线 · 图内要素（2026-11-06 落实） ----------
     用户口径：「不要在图外面再画四根新线，要直接操控生成图里的电线」。
     板描述唯一真源在 js/data/plates.js：path / cut 都是图片像素坐标，
     path 只用于接通瞬间的一道电流脉冲，断口靠 mask 挖掉原图中段，
     接通时遮罩合拢、原图像素自己长回来 —— 全程不新增任何一根线。
     没有加载板数据时回退到旧的「两端端口 + SVG 连线」，保证 file:// 降级可玩。 */
  function buildWire(bd) {
    const P = global.SKPlates;
    const plate = P && (P.forLabel(api.label) || P.defaultPlate());
    if (plate && plate.wires && plate.wires.length) { buildPlate(bd, plate); return; }
    buildWireClassic(bd);
  }

  function buildPlate(bd, plate) {
    const NS = 'http://www.w3.org/2000/svg';
    const [W, H] = plate.size;
    const crop = plate.crop || [0, 0, W, H];
    const CW = plate.cut.w, CH = plate.cut.h;
    const ER = plate.ember.r, HIT = plate.ember.hit;
    /* 难度档只决定「启用几处断口」，不改动板数据：普通 2 / 高难 3 / 电路 5 */
    const pick = shuffled(plate.wires.map(function (_, i) { return i; }))
      .slice(0, Math.max(1, Math.min(plate.wires.length, cfg('n', tierN(2, 3, 5)))));
    const wires = pick.map(function (i) { return plate.wires[i]; });
    const state = wires.map(function () { return { held: -1, done: false }; });
    let heldWire = -1;
    /* 分组重接机制保留给以后要用「重复次数」抬难度的板；电路维修已改成 5 处真实断口，
       cfg.rounds 缺省为 1，不再走复位重接。 */
    const ROUNDS = Math.max(1, cfg('rounds', 1));
    let round = 1;

    function s(tag, attrs) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      return e;
    }
    function endsOf(w) {
      const a = w.cut.angle * Math.PI / 180;
      const dx = Math.cos(a), dy = Math.sin(a), d = CH / 2 + 2.5;
      return [[w.cut.x - dx * d, w.cut.y - dy * d],
              [w.cut.x + dx * d, w.cut.y + dy * d]];
    }

    const wrap = el('div', 'plate-wrap');
    /* 与 plate-task 同一口径：整块板图完整装进屏幕（contain），上下让出 HUD 浮层高度。
       cover 会把 crop 放大推出屏幕，断口/线头就落到看不见的地方（2026-11-20 用户裁定改回）。 */
    const cw = crop[2], ch = crop[3];
    const availW = bd.clientWidth || global.innerWidth || 1280;
    const availH = bd.clientHeight || global.innerHeight || 720;
    const viewRatio = availW / Math.max(1, availH);
    const useCover = (cw / ch) >= 1.5 && viewRatio >= 1.25 && viewRatio <= 2.35;
    const sc = useCover ? Math.max(availW / cw, availH / ch) : Math.min(availW / cw, availH / ch);
    wrap.style.width = (cw * sc).toFixed(1) + 'px';
    wrap.style.height = (ch * sc).toFixed(1) + 'px';
    wrap.style.aspectRatio = cw + ' / ' + ch;
    const svg = s('svg', { 'class': 'plate-svg', viewBox: crop.join(' '),
      preserveAspectRatio: 'xMidYMid meet' });
    const defs = s('defs', {});
    const mask = s('mask', { id: 'mgCutMask', maskUnits: 'userSpaceOnUse',
      x: 0, y: 0, width: W, height: H });
    mask.appendChild(s('rect', { x: 0, y: 0, width: W, height: H, fill: SKPal.n000 }));
    const cuts = s('g', { 'class': 'plate-cuts' });
    mask.appendChild(cuts);
    defs.appendChild(mask);
    const grad = s('radialGradient', { id: 'mgCutGrad' });
    grad.appendChild(s('stop', { offset: '0%', 'stop-color': SKPal.n1000 }));
    grad.appendChild(s('stop', { offset: '52%', 'stop-color': SKPal.n1000 }));
    grad.appendChild(s('stop', { offset: '100%', 'stop-color': SKPal.n000 }));
    defs.appendChild(grad);
    /* 图只挂一份，底层虚化副本用 <use> 引用；href 是相对 index.html 的路径 */
    const img = s('image', { id: 'mgPlateSrc', href: plate.image,
      x: 0, y: 0, width: W, height: H });
    defs.appendChild(img);
    svg.appendChild(defs);
    svg.appendChild(s('use', { href: '#mgPlateSrc', 'class': 'plate-under' }));
    const face = s('use', { href: '#mgPlateSrc', 'class': 'plate-face',
      mask: 'url(#mgCutMask)' });
    svg.appendChild(face);
    const embers = s('g', { 'class': 'plate-embers' });
    const pulses = s('g', { 'class': 'plate-pulses' });
    svg.appendChild(embers);
    svg.appendChild(pulses);
    wrap.appendChild(svg);

    const peek = el('button', 'plate-peek', '按住看原图');
    bd.appendChild(wrap);
    bd.appendChild(peek);

    function setCuts() {
      cuts.innerHTML = '';
      wires.forEach(function (w) {
        const r = s('rect', {
          x: w.cut.x - CW / 2, y: w.cut.y - CH / 2,
          width: CW, height: CH, fill: 'url(#mgCutGrad)', 'class': 'cut-rect'
        });
        r.style.transformOrigin = 'center';
        r.style.transformBox = 'fill-box';
        r.style.transform = 'rotate(' + w.cut.angle + 'deg)';
        cuts.appendChild(r);
      });
    }
    function setEmbers() {
      embers.innerHTML = '';
      wires.forEach(function (w, i) {
        if (state[i].done) return;
        endsOf(w).forEach(function (p, k) {
          const x = p[0], y = p[1], held = state[i].held === k;
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 2,
            fill: w.color, opacity: .35, 'class': 'plate-halo' }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 2.4,
            fill: 'rgba(4,7,11,.72)' }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 1.4,
            fill: 'none', stroke: w.color, 'stroke-width': held ? 2.2 : 1.5 }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: held ? 2.9 : 2.1,
            fill: held ? SKPal.sandBright : SKPal.sandBright }));
          const hit = s('circle', { cx: x, cy: y, r: HIT, fill: 'transparent',
            'class': 'ember-hit', 'data-i': i, 'data-k': k });
          hit.addEventListener('click', function (e) {
            e.stopPropagation();
            onEnd(i, k);
          });
          embers.appendChild(hit);
        });
      });
    }
    function repair(i) {
      const w = wires[i];
      state[i].done = true; state[i].held = -1; heldWire = -1;
      const rect = cuts.children[i];
      if (rect) rect.style.transform = 'rotate(' + w.cut.angle + 'deg) scaleX(0)';
      /* 电流脉冲只是特效，沿标注路径跑一趟，不是新画的一根线 */
      const pulse = s('path', { d: w.path, fill: 'none', stroke: SKPal.greenBright,
        'stroke-width': 2.2, 'stroke-linecap': 'round' });
      pulse.style.strokeDasharray = '26 480';
      pulses.appendChild(pulse);
      if (pulse.animate) {
        pulse.animate(
          [{ strokeDashoffset: 480, opacity: .95 }, { strokeDashoffset: -40, opacity: 0 }],
          { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)' }
        ).onfinish = function () { if (pulse.parentNode) pulse.parentNode.removeChild(pulse); };
      } else {
        setTimeout(function () { if (pulse.parentNode) pulse.parentNode.removeChild(pulse); }, 620);
      }
      setEmbers();
      const done = state.filter(function (st) { return st.done; }).length;
      if (done === wires.length && round < ROUNDS) {
        /* 这一组接完、还没到总组数：断口复位重接（同一张图、同样的线头位置），
           只重复次数变多。进度条仍按「当前组」的 3 处走（门禁读 0/3），组数靠文案说明。 */
        round++;
        state.forEach(function (st) { st.held = -1; st.done = false; });
        heldWire = -1;
        cuts.innerHTML = ''; pulses.innerHTML = '';
        setCuts(); setEmbers();
        setProg(0, wires.length,
          '第 ' + round + ' / ' + ROUNDS + ' 组：断口已复位，再把这几处接一遍');
        return;
      }
      setProg(done, wires.length,
        done === wires.length ? (ROUNDS > 1 ? '第 ' + round + ' / ' + ROUNDS + ' 组 · 全部接通' : '全部接通')
          : '接上了 · 还有 ' + (wires.length - done) + ' 处断口');
      if (done === wires.length) settle(true, '接线完成 · 任务成功');
    }
    function onEnd(i, k) {
      if (!api || api.done) return;
      const st = state[i];
      if (st.done) return;
      /* 捏住 A 的一头却点了 B 的端头 = 串错线：只松开手、提示，不清已接好的进度
         （2026-11-09 用户裁定取消「接错不重置」惩罚）。 */
      if (heldWire >= 0 && heldWire !== i) {
        state[heldWire].held = -1; heldWire = -1; setEmbers();
        tip('接错线 · 已接的保留，重新捏这头', true); return;
      }
      if (st.held === k) {
        st.held = -1; heldWire = -1;
        setEmbers(); tip('松开线头 · 这头那头都行'); return;
      }
      if (st.held >= 0) { repair(i); return; }
      st.held = k; heldWire = i;
      setEmbers(); tip('已捏住这头 · 点另一头接上（接错线不重置）');
    }
    function setPeek(on) {
      face.setAttribute('mask', on ? 'none' : 'url(#mgCutMask)');
      peek.textContent = on ? '原图（没有断口）' : '按住看原图';
    }
    peek.addEventListener('pointerdown', function (e) { e.preventDefault(); setPeek(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) {
      peek.addEventListener(t, function () { setPeek(false); });
    });

    setCuts();
    setEmbers();
    setProg(0, wires.length, ROUNDS > 1
      ? '共 ' + ROUNDS + ' 组、每组 ' + wires.length + ' 处断口：点一头 → 再点另一头，接一组复位再接下一组'
      : '共 ' + wires.length + ' 处断口：点断口这头 → 再点那头，接错线不重置');
  }

  /* ---------- 接线 · 旧版（无板数据时的降级玩法） ---------- */
  function buildWireClassic(bd) {
    /* 条数按档位：普通 4 / 高难 5 / 电路维修 6 —— 电路维修就是"线最多"的那一档 */
    const ALL = ['t', 'a', 'r', 'b', 'g', 'v'];
    const cols = ALL.slice(0, tierN(4, 5, 6));
    const box = el('div', 'wire');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ln');
    const lc = el('div', 'col'), rc = el('div', 'col');
    let sel = null, pairs = [];
    setProg(0, cols.length, '共 ' + cols.length + ' 条线：先点左端，再点右边同色的那一端');
    cols.forEach(function (c) {
      const p = el('div', 'port'); p.dataset.c = c;
      p.onclick = function () {
        if (api.done || p.classList.contains('done')) return;
        if (sel) hintEl(sel, false);
        sel = p; p.classList.add('sel'); hintEl(p, true);
        tip('已选左端（' + (pairs.length + 1) + ' / ' + cols.length + '）：点右边同色的端口');
      };
      lc.appendChild(p);
    });
    shuffled(cols).forEach(function (c) {
      const p = el('div', 'port'); p.dataset.c = c;
      p.onclick = function () {
        if (api.done || !sel || p.classList.contains('done')) return;
        if (p.dataset.c !== sel.dataset.c) {
          sel.classList.remove('sel', 'hint'); sel = null;
          tip('颜色不对 · 已接的保留，另选同色端', true); return;
        }
        const a = sel; a.classList.remove('sel'); a.classList.remove('hint');
        a.classList.add('done'); p.classList.add('done');
        pairs.push([a, p]); sel = null; draw();
        setProg(pairs.length, cols.length,
          pairs.length === cols.length ? '全部接通' : '已接 ' + pairs.length + ' / ' + cols.length + ' 条，继续');
        if (pairs.length === cols.length) settle(true, '接线完成 · 任务成功');
      };
      rc.appendChild(p);
    });
    box.appendChild(lc); box.appendChild(rc); box.appendChild(svg);
    bd.appendChild(box);
    function draw() {
      const bb = box.getBoundingClientRect(); svg.innerHTML = '';
      pairs.forEach(function (pr) {
        const X = pr[0].getBoundingClientRect(), Y = pr[1].getBoundingClientRect();
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M' + (X.right - bb.left) + ' ' + (X.top - bb.top + X.height / 2) +
          ' C' + (X.right - bb.left + 40) + ' ' + (X.top - bb.top + X.height / 2) + ',' +
          (Y.left - bb.left - 40) + ' ' + (Y.top - bb.top + Y.height / 2) + ',' +
          (Y.left - bb.left) + ' ' + (Y.top - bb.top + Y.height / 2));
        p.setAttribute('stroke', SKPal.sandBright);
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke-width', '2');
        svg.appendChild(p);
      });
    }
  }

  /* ---------- 放置 ---------- */
  function buildPlace(bd) {
    /* 零件数按任务配置；槽位永远多一个诱饵 */
    const shapes = cfg('shapes', ['▲', '●', '■', '◆', '✦', '✚']);
    const N = Math.max(2, Math.min(cfg('n', tierN(4, 5, 5)), shapes.length - 1));
    const need = shuffled(shapes.slice(0, N));
    const decoy = shapes.filter(function (s) { return need.indexOf(s) < 0; })[0];
    const slots = shuffled(need.concat([decoy]));
    const wrap = el('div', null);
    const grid = el('div', 'grid'), tray = el('div', 'tray');
    let sel = null, placed = 0;
    /* 槽位水印 + 选中高亮：把"点错反推"变成"看清楚再点"的执行挑战；诱饵仍要辨认。 */
    setProg(0, N, '共 ' + N + ' 个零件：槽位上标着形状，先点下方零件，再点同一个形状的槽（有一个诱饵槽）');
    const clearSlotHints = function () {
      Array.prototype.forEach.call(grid.children, function (d) { d.classList.remove('sel-hint'); });
    };
    slots.forEach(function (s) {
      const d = el('div', 'slot'); d.dataset.s = s;
      if (s === decoy) d.classList.add('decoy');
      d.onclick = function () {
        if (api.done || !sel || d.classList.contains('filled')) return;
        if (d.dataset.s !== sel.dataset.s) {
          sel.classList.remove('sel', 'hint'); sel = null; clearSlotHints();
          tip('形状不符 · 已放的保留，每个零件只认一个槽', true); return;
        }
        d.classList.add('filled'); d.textContent = sel.dataset.s;
        sel.classList.add('used'); sel.classList.remove('sel', 'hint'); sel = null; clearSlotHints();
        placed++;
        setProg(placed, N, placed === N ? '全部归位' : '已放置 ' + placed + ' / ' + N + '，继续');
        if (placed === N) settle(true, '放置完成 · 任务成功');
      };
      grid.appendChild(d);
    });
    shuffled(need).forEach(function (s) {
      const b = el('button', 'blk', s); b.dataset.s = s;
      b.onclick = function () {
        if (api.done || b.classList.contains('used')) return;
        if (sel) hintEl(sel, false);
        sel = b; b.classList.add('sel'); hintEl(b, true);
        clearSlotHints();
        Array.prototype.forEach.call(grid.children, function (d) {
          if (!d.classList.contains('filled') && d.dataset.s === s) d.classList.add('sel-hint');
        });
        tip('已选零件「' + s + '」：点高亮的同形状槽位');
      };
      tray.appendChild(b);
    });
    wrap.appendChild(grid); wrap.appendChild(tray);
    bd.appendChild(wrap);
  }

  /* ---------- 拉闸 / 合闸（专属动态图舞台 + 帧动画 / AI 部件联动） ---------- */
  function buildLever(bd) {
    const row = el('div', 'row lever');
    const rail = el('div', 'rail'), fill = el('i');
    rail.appendChild(fill);
    const stage = el('div', 'lever-stage');
    const bg = el('img', 'lever-bg');
    bg.src = 'assets/minigame/panel-breaker.webp';
    bg.alt = '配电室电闸';
    const armImg = el('img', 'lever-arm-img');
    armImg.src = 'assets/scene/v4/facility/breaker-lever.webp';
    armImg.alt = '电闸拉杆';
    const sheet = el('div', 'lever-sheet');
    const arc = el('div', 'lever-arc');
    stage.appendChild(bg);
    stage.appendChild(armImg);
    stage.appendChild(sheet);
    stage.appendChild(arc);

    /* 使用 Google Flow 生成的 8x4 = 32 帧高帧率序列帧动图（breaker-anim-sheet.webp），拉杆丝滑无突变 */
    const useSheet = true;
    sheet.style.backgroundImage = 'url("assets/minigame/breaker-anim-sheet.webp")';
    sheet.style.display = 'block';
    bg.style.display = 'none';
    armImg.style.display = 'none';

    const hold = el('button', 'mg-hold-btn', '按住不放 · 拉到底');
    row.appendChild(rail); row.appendChild(stage); row.appendChild(hold);
    bd.appendChild(row);
    setProg(0, 1, '按住按钮不放，直到拉杆转到底（约 ' + cfg('hold', 1.2) + ' 秒）');
    let charge = 0, held = false, last = 0, fire = 0;
    hold.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { if (e && e.pointerId != null) hold.setPointerCapture(e.pointerId); } catch (_) {}
      held = true;
    });
    hold.addEventListener('pointerup', function () { held = false; });
    hold.addEventListener('pointercancel', function () { held = false; });
    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;
      if (held && charge < 1) charge = Math.min(1, charge + dt / cfg('hold', 1.2));
      /* 2026-11-09 取消「松手保持进度」：松手保持已充进度，可分多次按住 */
      fill.style.height = (charge * 100).toFixed(0) + '%';
      if (useSheet) {
        const frame = Math.min(31, Math.floor(charge * 31.99));
        const col = frame % 8, rowIdx = Math.floor(frame / 8);
        sheet.style.backgroundPosition = (col / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      } else {
        armImg.style.transform = 'rotate(' + (-68 * charge).toFixed(1) + 'deg)';
      }
      if (fire > 0) { fire -= dt; if (fire <= 0) stage.classList.remove('fire'); }
      if (charge >= 1) {
        stage.classList.add('fire'); fire = .4;
        setTimeout(function () { settle(true, '电闸已到位'); }, 120);
        return;
      }
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  /* ---------- 高帧率 Google Flow 32 帧连续动图多模态交互（stepLock / dwellBalance / multiStage / beatGate） ---------- */
  function buildAnimHold(bd) {
    const mode = cfg('mode', 'hold');
    const bands = cfg('bands', null);
    const need = Math.max(1, bands ? bands.length : cfg('n', 1));
    const defBand = cfg('band', [60, 82]);
    const dur = cfg('dur', 2.2);
    const dwellNeed = cfg('dwell', 0.8);
    const sheetUrl = cfg('sheet', 'assets/minigame/tank-fill-sheet.webp');
    let done = 0, charge = 0, held = false, last = 0, dwellT = 0, sweepDir = 1, floorCharge = 0;

    function curBand() { return (bands && bands[done]) ? bands[done] : defBand; }

    const row = el('div', 'row lever');
    const rail = el('div', 'rail'), fill = el('i');
    const bandEl = el('div', 'rail-band');
    rail.appendChild(fill);
    rail.appendChild(bandEl);

    function syncBandEl() {
      const b = curBand();
      bandEl.style.display = mode === 'stepLock' ? 'none' : 'block';
      bandEl.style.bottom = b[0] + '%';
      bandEl.style.height = (b[1] - b[0]) + '%';
    }
    syncBandEl();

    const stage = el('div', 'lever-stage');
    stage.style.cursor = 'pointer';
    const sheet = el('div', 'lever-sheet');
    sheet.style.backgroundImage = 'url("' + sheetUrl + '")';
    sheet.style.display = 'block';
    const arc = el('div', 'lever-arc');
    stage.appendChild(sheet);
    stage.appendChild(arc);

    const hold = el('button', 'mg-hold-btn', cfg('btn', '按住推进 · 进绿区松手'));
    row.appendChild(rail); row.appendChild(stage); row.appendChild(hold);
    bd.appendChild(row);
    setProg(done, need, cfg('hint', '按住推进，进入绿色目标区后松手'));

    function flashStage() {
      stage.classList.add('fire');
      setTimeout(function () { stage.classList.remove('fire'); }, 300);
    }

    function advanceDone(msg) {
      done++;
      flashStage();
      setProg(done, need, msg || ('已完成 ' + done + ' / ' + need));
      if (done >= need) {
        setTimeout(function () { settle(true, '校准完成 · 任务成功'); }, 180);
        return true;
      }
      syncBandEl();
      return false;
    }

    function onPress(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!api || api.done) return;
      if (mode === 'beatGate') {
        const b = curBand(), pct = charge * 100;
        if (pct >= b[0] && pct <= b[1]) {
          advanceDone('节拍锁定 ' + (done + 1) + ' / ' + need);
        } else {
          tip('还没进绿色音准区，等音柱扫进绿带再点', true);
        }
        return;
      }
      try { if (e && e.pointerId != null && e.currentTarget && e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
      held = true;
    }

    function onRelease() {
      if (!held) return;
      held = false;
      if (!api || api.done || mode === 'stepLock' || mode === 'dwellBalance' || mode === 'beatGate') return;
      const b = curBand(), pct = charge * 100;
      if (pct >= b[0] && pct <= b[1]) {
        if (mode === 'multiStage') floorCharge = charge;
        if (advanceDone('档位锁定 ' + (done + 1) + ' / ' + need)) return;
        if (mode !== 'multiStage') charge = 0;
      } else if (pct > floorCharge * 100 + 2) {
        if (mode === 'multiStage') charge = floorCharge;
        tip(pct < b[0] ? '还没到当前绿区，再按住推进' : '过头了，回落到当前档位重调', true);
      }
    }

    [hold, stage].forEach(function (target) {
      target.addEventListener('pointerdown', onPress);
      target.addEventListener('pointerup', onRelease);
      target.addEventListener('pointercancel', onRelease);
    });

    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;

      if (mode === 'beatGate') {
        charge += sweepDir * dt / dur;
        if (charge >= 1) { charge = 1; sweepDir = -1; }
        else if (charge <= 0) { charge = 0; sweepDir = 1; }
      } else if (mode === 'stepLock') {
        if (held && charge < 1) {
          charge = Math.min(1, charge + dt / dur);
          const segEnd = (done + 1) / need;
          if (charge >= segEnd - 0.005) {
            charge = segEnd;
            if (advanceDone('已锁紧 ' + (done + 1) + ' / ' + need)) return;
          }
        }
      } else {
        const spdMul = mode === 'multiStage' ? (1 + done * 0.22) : 1;
        if (held && charge < 1) charge = Math.min(1, charge + (dt / dur) * spdMul);
        else if (!held && charge > floorCharge) charge = Math.max(floorCharge, charge - dt * 0.36);
      }

      const b = curBand(), pct = charge * 100;
      const inB = mode === 'stepLock' ? (held && pct > (done / need) * 100) : (pct >= b[0] && pct <= b[1]);

      if (mode === 'dwellBalance') {
        if (inB) {
          dwellT += dt;
          if (dwellT >= dwellNeed) {
            dwellT = 0; charge = 0;
            if (advanceDone('稳态锁定 ' + (done + 1) + ' / ' + need)) return;
          }
        } else {
          dwellT = Math.max(0, dwellT - dt * 1.4);
        }
      }

      fill.style.height = pct.toFixed(1) + '%';
      fill.style.background = inB ? SKPal.greenBright : SKPal.sandBright;
      const frame = Math.min(31, Math.floor(charge * 31.99));
      const col = frame % 8, rowIdx = Math.floor(frame / 8);
      sheet.style.backgroundPosition = (col / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  /* ---------- 多拉杆独立上下推拉（动图舞台联动：氧气循环 / 操作台 / 货箱封条 / 药柜 / 弹药清点） ---------- */
  function buildMultiLever(bd) {
    const n = Math.max(2, cfg('n', 4));
    const dirs = cfg('dirs', []);
    const band = cfg('band', null);
    const dwellNeed = cfg('dwell', 0);
    const sheetUrl = cfg('sheet', 'assets/minigame/cargo-seal-anim-sheet.webp');
    const accent = cfg('color', SKPal.n200);

    const row = el('div', 'row lever');
    const stage = el('div', 'lever-stage');
    const sheet = el('div', 'lever-sheet');
    sheet.style.backgroundImage = 'url("' + sheetUrl + '")';
    sheet.style.display = 'block';
    const arc = el('div', 'lever-arc');
    stage.appendChild(sheet);
    stage.appendChild(arc);

    const overlay = el('div', 'mlev-overlay');
    stage.appendChild(overlay);
    row.appendChild(stage);
    bd.appendChild(row);

    let done = 0;
    const states = [];
    for (let i = 0; i < n; i++) {
      const dir = dirs[i] || cfg('dir', 'up');
      const st = {
        i: i, dir: dir,
        v: dir === 'down' ? 0.92 : 0.08, // 1=top, 0=bottom
        done: false, dragging: false, dwellT: 0
      };
      const col = el('div', 'mlev-col');
      const lbl = el('div', 'mlev-lbl', (i + 1) + (dir === 'down' ? ' ▼' : ' ▲'));
      col.appendChild(lbl);

      const rail = el('div', 'mlev-rail');
      col.appendChild(rail);

      if (band) {
        const bEl = el('div', 'mlev-band');
        bEl.style.bottom = band[0] + '%';
        bEl.style.height = (band[1] - band[0]) + '%';
        rail.appendChild(bEl);
      }

      const handle = el('div', 'mlev-handle');
      const bar = el('div', 'mlev-bar');
      handle.appendChild(bar);
      col.appendChild(handle);
      overlay.appendChild(col);

      st.col = col; st.handle = handle; st.bar = bar; st.lbl = lbl;
      states.push(st);

      function renderSt() {
        const hAvail = Math.max(40, col.clientHeight - 64);
        const topPx = 28 + (1 - st.v) * hAvail;
        handle.style.top = topPx.toFixed(1) + 'px';
        if (st.done) {
          col.classList.add('done');
          handle.classList.add('done');
          bar.classList.add('done');
          lbl.classList.add('done');
          lbl.textContent = (i + 1) + ' ✓';
        }
      }
      st.render = renderSt;

      function updateFromPtr(ev) {
        const rect = col.getBoundingClientRect();
        const yMin = rect.top + 28, yMax = rect.bottom - 28;
        const norm = (yMax - ev.clientY) / Math.max(1, yMax - yMin);
        st.v = Math.max(0, Math.min(1, norm));
        if (!band) {
          const hit = (st.dir === 'down') ? (st.v <= 0.12) : (st.v >= 0.88);
          if (hit && !st.done) {
            st.v = st.dir === 'down' ? 0.02 : 0.98;
            st.done = true; st.dragging = false; done++;
            stage.classList.add('fire');
            setTimeout(function () { stage.classList.remove('fire'); }, 220);
            setProg(done, n, '拉杆到位 ' + done + ' / ' + n);
            if (done >= n) setTimeout(function () { settle(true, '全部拉杆到位 · 任务成功'); }, 180);
          }
        }
        renderSt();
      }

      col.addEventListener('pointerdown', function (ev) {
        if (!api || api.done || st.done) return;
        ev.preventDefault();
        try { if (ev.pointerId != null) col.setPointerCapture(ev.pointerId); } catch (_) {}
        st.dragging = true;
        col.style.cursor = 'grabbing';
        updateFromPtr(ev);
      });
      col.addEventListener('pointermove', function (ev) {
        if (!st.dragging || st.done || !api || api.done) return;
        updateFromPtr(ev);
      });
      const stopDrag = function () {
        if (!st.dragging) return;
        st.dragging = false;
        col.style.cursor = st.done ? 'default' : 'grab';
      };
      col.addEventListener('pointerup', stopDrag);
      col.addEventListener('pointercancel', stopDrag);
    }

    setProg(0, n, cfg('hint', '逐一按箭头方向上下拖动所有拉杆'));
    let last = 0;
    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;
      let sumP = 0;
      states.forEach(function (st) {
        st.render();
        if (band && !st.done) {
          const pct = st.v * 100;
          if (pct >= band[0] && pct <= band[1]) {
            st.dwellT += dt;
            st.handle.style.borderColor = SKPal.greenBright;
            if (st.dwellT >= dwellNeed) {
              st.done = true; st.dragging = false; done++;
              stage.classList.add('fire');
              setTimeout(function () { stage.classList.remove('fire'); }, 220);
              setProg(done, n, '拉杆稳态锁定 ' + done + ' / ' + n);
              if (done >= n) setTimeout(function () { settle(true, '全部拉杆到位 · 任务成功'); }, 180);
            }
          } else {
            st.dwellT = Math.max(0, st.dwellT - dt * 1.2);
            st.handle.style.borderColor = accent;
            if (!st.dragging && st.dir === 'up' && st.v > 0.08) st.v = Math.max(0.08, st.v - dt * 0.22);
          }
        }
        const p = st.done ? 1 : (st.dir === 'down' ? (1 - st.v) : st.v);
        sumP += Math.max(0, Math.min(1, p));
      });
      const tot = sumP / n;
      const frame = Math.min(31, Math.floor(tot * 31.99));
      const colIdx = frame % 8, rowIdx = Math.floor(frame / 8);
      sheet.style.backgroundPosition = (colIdx / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  const BUILD = {
    wire: buildWire, place: buildPlace, lever: buildLever, animHold: buildAnimHold, multiLever: buildMultiLever
  };

  function kindOf(action, label) {
    if (label && BY_LABEL[label]) return BY_LABEL[label];
    return ARCH[action] || 'place';
  }

  /* 保底时长（秒）：到点自动完成，**不是**限时。
     按任务类别给：普通 10、高难 16、电路维修 20。
     目标解谜时间由玩法步数控制（普通 4~6s / 高难 8~10s / 电路 9~12s），
     保底留了约 2 倍的余量，手慢的人也做得完。 */
  const FALLBACK = { normal: 10, hard: 16, circuit: 20 };

  function open(action, opts) {
    ensure();
    close();
    opts = opts || {};
    const kind = kindOf(action, opts.label);
    const tier = opts.tier || 'normal';
    const task = (opts.label && TASKS[opts.label]) || null;
    api = {
      done: false, raf: 0, anim: 0, kind: kind, tier: tier, label: opts.label || null,
      cfg: task || {}, cleanups: [],
      limit: Math.max(3, opts.fallback || (task && task.fallback) ||
        FALLBACK[tier] || FALLBACK.normal),
      t0: performance.now(), onDone: opts.onDone, onCancel: opts.onCancel
    };
    node.style.setProperty('--mg-accent', (task && task.color) || SKPal.sandBright);
    node.querySelector('#mg-t').textContent = opts.title || '任务';
    node.querySelector('#mg-f').textContent = kind === 'plate' ? '直接操作图面部件 · Esc 中断' : 'Esc 或点击右侧按钮可中断';
    node.querySelector('#mg-s').textContent = '—';
    node.querySelector('#mg-tm').textContent = '保底 ' + api.limit + 's';
    node.querySelector('#mg-p').style.width = '0%';
    const bd = node.querySelector('#mg-b');
    bd.innerHTML = '';
    node.classList.add('on');
    bd.appendChild(el('div', 'tip', HINT[kind]));
    /* 图内任务（k:'plate'）：板数据唯一真源在 js/data/plates.js，
       引擎是 js/t2/plate-task.js；引擎接不了（贴图缺失 / 动词未实现）就回退旧玩法。 */
    if (kind === 'plate') {
      const P = global.SKPlateTask;
      const plate = global.SKPlates ? global.SKPlates.forLabel(opts.label) : null;
      if (plate && P && P.build) {
        const host = {
          el: el, cfg: cfg, setProg: setProg, settle: settle, tip: tip, api: api,
          onCleanup: function (fn) { if (api && api.cleanups) api.cleanups.push(fn); },
          fallback: function () {
            if (api && api.done) return;
            bd.innerHTML = '';
            bd.appendChild(el('div', 'tip', HINT.place));
            buildPlace(bd);
          }
        };
        if (P.build(bd, plate, task || {}, host) !== false) {
          api.raf = requestAnimationFrame(tick);
          return kind;
        }
      }
      /* 降级：贴图缺失时仍可玩，只是不在图上作业（file:// 无图也不卡死） */
      bd.innerHTML = '';
      bd.appendChild(el('div', 'tip', HINT.place));
      buildPlace(bd);
      api.raf = requestAnimationFrame(tick);
      return kind;
    }
    (BUILD[kind] || buildPlace)(bd);
    api.raf = requestAnimationFrame(tick);
    return kind;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !api || api.done) return;
    api.done = true;
    if (api.raf) cancelAnimationFrame(api.raf);
    if (api.anim) cancelAnimationFrame(api.anim);
    const cancel = api.onCancel;
    close();
    if (cancel) cancel();
  });

  global.SKMiniGame = Object.freeze({
    open: open,
    close: close,
    kindOf: kindOf,
    isOpen: function () { return !!api && !api.done; },
    /* 只读数据出口：3D 端 / tools 用它导出同一张「任务→玩法」表与保底时长，
       不复制常量。这里只暴露数据，不暴露任何构建函数或对局状态。 */
    data: Object.freeze({
      byLabel: BY_LABEL,
      tasks: TASKS,
      arch: ARCH,
      hint: HINT,
      fallback: FALLBACK,
      /* plate 不进 BUILD（它由 js/t2/plate-task.js 引擎接），但它是合法的
         任务玩法，必须出现在只读数据出口里，否则 3D 导出会判「未知玩法」。 */
      kinds: Object.freeze(Object.keys(BUILD).concat(['plate']))
    })
  });
})(typeof window !== 'undefined' ? window : globalThis);

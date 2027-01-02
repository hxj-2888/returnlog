/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 新手教程
 * truth     : js/ui/tutorial.js#SKTutorial
 * verify    : Playwright 教程与主页门禁
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 4 页图文指南 + 首次开局 4 步轻引导 + 1 分钟独立训练关（PC/手机自适应）
 * ============================================================== */
(function (global) {
  'use strict';

  var STORE_KEY = 'sk.tutorial.v1';

  function loadCfg() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return {
        auto: typeof raw.auto === 'boolean' ? raw.auto : true,
        doneHuman: !!raw.doneHuman,
        doneAlien: !!raw.doneAlien,
      };
    } catch (_) {
      return { auto: true, doneHuman: false, doneAlien: false };
    }
  }
  function saveCfg(cfg) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function nums() {
    var S = global.SKSanity || {};
    return {
      night: (S.NIGHT && S.NIGHT.len) || 85,
      win: (S.WIN && S.WIN.pts) || 45,
      pen: (S.WIN && S.WIN.faultPenalty) || 3,
      fault: (S.STAND && S.STAND.fault) || 40,
      selfRev: (S.STAND && S.STAND.selfRevive) || 12,
      revive: (S.STAND && S.STAND.revive) || 5,
      stun: (S.STAND && S.STAND.reviveStun) || 6,
      knifeCD: (S.KNIFE && S.KNIFE.cooldown) || 55,
      red: (S.RED_BODY && S.RED_BODY.dur) || 0.5,
      pipeCD: (S.PIPE && S.PIPE.cooldown) || 10,
      searchR: (S.REACH && S.REACH.search) || 1.3,
    };
  }

  function isTouch() {
    return !!(global.SKTouch && global.SKTouch.isTouchMode && global.SKTouch.isTouchMode());
  }

  function isWasd() {
    return !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
  }

  /* ---------------- 4 页图文指南弹窗（支持按甲板切换上层/下层手册） ---------------- */
  var guidePage = 0;
  var guideDeck = 'map1';

  function getActiveDeckId() {
    var cur = (global.SKMaps && typeof global.SKMaps.current === 'function') ? global.SKMaps.current() : null;
    if (cur && cur.id) return cur.id;
    return (global.SKMapData && global.SKMapData.id) || 'map2';
  }

  function buildDeck2GuidePages() {
    return [
      {
        tag: '热点争夺',
        title: '下层战区 · 热点轮换与站点得分',
        badge: '5v5 / 6v6 / 7v7 · 150 分制胜 · 8 分钟保底',
        note: '建制军与反叛军对称纯枪战，无搜尸交互，优先围绕当前激活热点建立交叉火力。',
        points: [
          '开局从下层战区舱室抽取 4 个热点排成固定路线轮换，同一时刻仅 1 个热点激活。',
          '区域内仅剩己方存活队员时每秒 +1 队伍分，双方同在则停分争夺；先到 150 分或超时分高者胜。',
          '全员 100 HP 连续血量，连续 5 秒未受伤开始呼吸回血；走过子弹包自动补弹。',
        ],
      },
      {
        tag: '爆破攻防',
        title: '单命回合制 · 买枪准备与 C4 拆装',
        badge: 'BO7 先胜 4 局 · A/B 双包点 · 半场换边',
        note: '每回合 6 秒准备期可在战备栏快速配装，阵亡需等下一回合复活，切忌单走送首杀。',
        points: [
          '反叛军携带 C4 突击 A 点（生态舱）或 B 点（监控室），贴近包点按 [E] 读条 3.5 秒安放并守满 35 秒引爆。',
          '建制军阻止下包、全歼进攻方或在引爆前按 [E] 读条 4.5 秒拆除 C4 即可赢下回合。',
          '第 4 回合结束后双方半场换边，合理利用掩体与烟雾弹封锁枪线。',
        ],
      },
      {
        tag: '护送与生化',
        title: '护送 VIP 环线与生化感染防线',
        badge: '4v11 护送博士 · 生化 10s 爆发母体',
        note: '下层战区同步开放护送 VIP、人类守卫核心与前线生化感染模式，节奏更紧凑。',
        points: [
          '护送 VIP：护卫留在 3000 HP 博士 4.5 米光环内持续推进并得分；伏击手善用手雷打穿 200 治疗盾并避开博士 ADS 拦截窗口。',
          '生化模式：开局 10 秒爆发 3 只僵尸，人类按 [Z/X/C/V] 在积分商城强化战力，剩 ≤2 人变身人类英雄。',
          '人类守卫核心：抵御无限复活波次内鬼围攻，击倒敌人拾取物资进化回血。',
        ],
      },
      {
        tag: '枪械与投掷',
        title: '开镜 ADS、距离衰减与三栏投掷物',
        badge: '[1/2] 主副武器 · 右键开镜 · [3/4/5/G] 投掷',
        note: '在「战备演习仓 · 实弹靶场」可随时测试每把枪的伤害衰减与移动散布，推荐开局前校准。',
        points: [
          '按住右键开启 ADS 瞄准镜：显著收束散布并解锁 2× 精准爆头倍率，中远距离对枪必备。',
          '按 [3/4/5] 切换手雷、燃烧瓶或烟雾弹，或直接按 [G] 快捷蓄力抛投；长按可拉远投掷距离。',
          '按 [R] 主动换弹，贴近掩体利用低掩体减伤机制对枪，避免在开阔通道空枪换弹。',
        ],
      },
    ];
  }

  function buildGuidePages(deckId) {
    if (deckId === 'map2') return buildDeck2GuidePages();
    var N = nums();
    return [
      {
        tag: '基础节奏',
        title: '昼夜循环、双模式与操控键位',
        badge: N.night + 's 夜晚 ⇄ 会议 · ' + N.win + ' 分返航',
        note: '上层舰岛经典局（3 明鬼）与盲鬼局（4 盲鬼）通用规则，局内可随时按 ESC 查看设置。',
        points: [
          '每夜 ' + N.night + ' 秒实时行动（做任务、潜行、破坏与救援）；夜尽进入白天会议讨论投票。',
          '人类修满 ' + N.win + ' 分或清出全部内鬼即胜利；人类全灭则内鬼获胜。每人全局限 2 次主动报告。',
          '统一左手键位（支持设置切换 WASD / 点击移动）：[E] 交互/钻道、[Q] 出刀（WASD 兼右键）、[空格] 开枪（WASD 兼左键）、[C] 搜尸、[X] 拖放、[Z] 破坏、[F] 施救、[R] 报告。',
        ],
      },
      {
        tag: '信息与射击',
        title: '视野、声纹、弹道与倒地致盲',
        badge: '亮舱全视 · 30米/s 飞弹 · 强辅助瞄准',
        note: '暗舱听声辨位、亮舱记清路线，搜尸前先确认周围有无埋伏。',
        points: [
          '玩家与 AI 视野完全同源：亮舱整间可见，暗舱靠 7 米 60° 手电锥 + 近身圆；视野外声纹环提示方位。',
          '枪械为 30 米/秒实体飞行弹（射程 8 米、墙门遮挡），带强辅助瞄准：准星 ±25°（贴脸 2.2 米内 ±70°）强力吸附，偏移过大不命中。',
          '倒地致盲规则：被击倒后仍能看清周围动作，但看不到任何人头顶名字，无法直接指认凶手。',
        ],
      },
      {
        tag: '生存与幽灵',
        title: '自救、' + N.stun + 's 瘫痪与幽灵续战',
        badge: '自救 ' + N.selfRev + 's · 瘫痪 ' + N.stun + 's · 幽灵不退场',
        note: '淘汰不等于挂机：人类幽灵继续做任务依然可以帮队伍攒满返航分翻盘。',
        points: [
          '持医疗包可按 [F] 施救队友（' + N.revive + 's）或濒死自救（' + N.selfRev + 's）；救起后均带 ' + N.stun + 's 瘫痪，且自救时医疗包被偷会立刻打断。',
          '人类幽灵：被淘汰后可穿墙继续按 [E] 做任务（不参与故障维修），帮队友攒满 ' + N.win + ' 分仍可翻盘。',
          '内鬼幽灵：被放逐或击杀后仍保留全局 1 次「幽灵破坏」（按 [Z]，除中央会议室外）。',
        ],
      },
      {
        tag: '对抗与治安',
        title: '内鬼能力、保安巡逻与故障抢修',
        badge: N.knifeCD + 's 回刀 · ' + N.pipeCD + 's 管道 · 故障 ' + N.fault + 's 扣分',
        note: '内鬼需避开保安机器人正面扇形视野，人类收到断电警报后应结伴前往配电室合闸。',
        points: [
          '经典/盲鬼：内鬼每 ' + N.knifeCD + 's 回 1 刀，钻道冷却 ' + N.pipeCD + 's；破坏使舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分）。',
          '保安机器人扇形区内行凶会被立刻拘留 30 秒；内鬼可绕后出刀拆解或停摆医疗无人机。',
          '上层生化模式（90/120/150s）：3 僵尸开局感染传染，人类靠积分商城强化，剩 ≤2 人触发人类英雄。',
        ],
      },
    ];
  }

  /* 样式已外置至 css/screens/tutorial.css（由 index.html 统一加载），此处不再注入样式表 */
  function ensureTutStyle() {}
  function returnToTutHub() {
    var hub = document.getElementById('lobby-pop-tut');
    if (hub) {
      hub.hidden = false;
      syncDeck();
    }
  }
  function ensureGuideModal() {
    ensureTutStyle();
    var el = document.getElementById('tut-guide-modal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tut-guide-modal';
    el.className = 'fs-overlay hide';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '四页图文速查');
    el.innerHTML =
      '<div class="tg-shell">' +
      '  <header class="fs-header">' +
      '    <div class="fs-head-left">' +
      '      <strong class="fs-title" id="tg-head-title">四页图文速查</strong>' +
      '      <span class="fs-sub" id="tg-head-sub">FIELD MANUAL · 4-PAGE QUICK GUIDE</span>' +
      '    </div>' +
      '    <div class="fs-head-right">' +
      '      <button type="button" class="fs-esc-btn" id="tg-close-top">[ESC] 关闭</button>' +
      '    </div>' +
      '  </header>' +
      '  <main class="fs-main tg-main-center">' +
      '    <div class="tg-guide-wrap">' +
      '      <div class="tg-tabs" id="tg-tabs"></div>' +
      '      <div class="tg-body" id="tg-body"></div>' +
      '    </div>' +
      '  </main>' +
      '  <footer class="fs-footer">' +
      '    <div class="fs-foot-left">' +
      '      <button type="button" class="fs-btn" id="tg-prev">上一页</button>' +
      '      <span id="tg-page" class="tg-page">1 / 4</span>' +
      '      <button type="button" class="fs-btn fs-btn-primary" id="tg-next">下一页</button>' +
      '    </div>' +
      '    <div class="fs-foot-right">' +
      '      <button type="button" class="fs-btn" id="tg-train">去训练关试玩</button>' +
      '      <button type="button" class="fs-btn" id="tg-back">返回上一级</button>' +
      '      <button type="button" class="fs-btn" id="tg-close">[ESC] 关闭</button>' +
      '    </div>' +
      '  </footer>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#tg-close').onclick = closeGuide;
    el.querySelector('#tg-close-top').onclick = closeGuide;
    el.querySelector('#tg-back').onclick = function () {
      closeGuide();
      returnToTutHub();
    };
    el.querySelector('#tg-prev').onclick = function () { guidePage = (guidePage + 3) % 4; renderGuide(); };
    el.querySelector('#tg-next').onclick = function () { guidePage = (guidePage + 1) % 4; renderGuide(); };
    el.querySelector('#tg-train').onclick = function () {
      closeGuide();
      var hub = document.getElementById('lobby-pop-tut');
      if (hub) hub.hidden = true;
      if (guideDeck === 'map2' && global.SKArmory && typeof global.SKArmory.open === 'function') {
        global.SKArmory.open();
        if (typeof global.SKArmory.setTab === 'function') global.SKArmory.setTab('range');
      } else {
        startTraining();
      }
    };
    return el;
  }

  function renderGuide() {
    var pages = buildGuidePages(guideDeck);
    var p = pages[guidePage];
    var modal = ensureGuideModal();
    var hTitle = modal.querySelector('#tg-head-title');
    var hSub = modal.querySelector('#tg-head-sub');
    var trainBtn = modal.querySelector('#tg-train');
    if (hTitle) hTitle.textContent = guideDeck === 'map2' ? '下层战区 · 四页图文速查' : '上层舰岛 · 四页图文速查';
    if (hSub) hSub.textContent = guideDeck === 'map2' ? 'DECK 02 FIELD MANUAL · 下层模式规则速览' : 'DECK 01 FIELD MANUAL · 推理机制速览';
    if (trainBtn) trainBtn.textContent = guideDeck === 'map2' ? '去实弹靶场试枪' : '去训练关试玩';
    var tabs = modal.querySelector('#tg-tabs');
    tabs.innerHTML = pages.map(function (it, idx) {
      return '<button type="button" class="tg-tab' + (idx === guidePage ? ' on' : '') + '" data-gp="' + idx + '">' +
        '0' + (idx + 1) + ' · ' + it.tag + '</button>';
    }).join('');
    tabs.querySelectorAll('[data-gp]').forEach(function (b) {
      b.onclick = function () { guidePage = +b.getAttribute('data-gp'); renderGuide(); };
    });
    modal.querySelector('#tg-body').innerHTML =
      '<div class="tg-reading-card">' +
      '  <span class="tg-tag">' + p.tag + '</span>' +
      '  <h4 class="tg-title">' + p.title + '</h4>' +
      '  <ul class="tg-list">' + p.points.map(function (pt) { return '<li>' + pt + '</li>'; }).join('') + '</ul>' +
      '</div>' +
      '<aside class="tg-badgebox">' +
      '  <small>KEY TAKEAWAY · 核心记忆点</small>' +
      '  <b>' + p.badge + '</b>' +
      '  <p class="tg-badge-note">' + (p.note || '') + '</p>' +
      '</aside>';
    modal.querySelector('#tg-page').textContent = (guidePage + 1) + ' / ' + pages.length;
  }

  function openGuide(idx, deckOverride) {
    guideDeck = deckOverride || getActiveDeckId();
    guidePage = Math.max(0, Math.min(3, idx | 0));
    renderGuide();
    ensureGuideModal().classList.remove('hide');
  }
  function closeGuide() {
    var el = document.getElementById('tut-guide-modal');
    if (el) el.classList.add('hide');
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      try { document.activeElement.blur(); } catch (_) {}
    }
  }

  function startTraining(track) {
    var go = document.getElementById('home-go');
    if (go && go.disabled) return;
    var roster = (global.SKHome && global.SKHome.roster) ? global.SKHome.roster() : null;
    var map = {
      alien: 'tutorial_alien',
      alien_medbot: 'tutorial_medbot',
      alien_secbot: 'tutorial_secbot',
      self_revive: 'tutorial_selfrevive',
      ghost: 'tutorial_ghost',
      human: 'tutorial_human',
    };
    var want = map[track] || 'tutorial_human';
    if (global.SKV3 && global.SKV3.start) global.SKV3.start(want, roster, 'classic');
  }

  /* ---------------- 局内轻引导 & 1 分钟独立训练关 ---------------- */
  var state = null;

  function buildInGameSteps(isAlien) {
    var N = nums();
    var mob = isTouch();
    var wasd = isWasd();
    var mvDesc = mob ? '拖动左下摇杆移动并转动手电方向'
                     : (wasd ? '按 WASD 移动，移动鼠标瞄准与转动手电' : '点击地面移动，移动鼠标瞄准与转动手电');
    var kAtk = wasd ? '[右键/Q]' : '[Q]';
    var kSht = wasd ? '[左键/空格]' : '[空格]';
    if (!isAlien) {
      return [
        {
          title: '移动与手电视野',
          desc: mvDesc + '；亮舱全见，暗舱靠手电与声纹环。',
          cond: '条件：累计移动 3 米',
          done: function (G, st) { return st.moved >= 3; },
        },
        {
          title: '前往维修任务点',
          desc: mob ? '靠近黄色任务点点击右侧 [交互]；若有破坏故障需在 ' + N.fault + 's 内抢修。'
                    : '靠近黄色任务点按 [E] 开始维修；若有破坏故障需在 ' + N.fault + 's 内抢修。',
          cond: '条件：开始或完成 1 次任务',
          done: function (G) { return G.me._doing === 'task' || G.me.tIdx > 0 || G.prog > 0; },
        },
        {
          title: '领申请单与救援',
          desc: mob ? '回会议室圆桌点 [交互] 领单，去医疗间/军械库换包弹；按 [施救]/[自救] 起身后瘫痪 ' + N.stun + 's。'
                    : '回圆桌按 [E] 领单，换包后按 [F] 施救（' + N.revive + 's）或濒死自救（' + N.selfRev + 's），起身后瘫痪 ' + N.stun + 's。',
          cond: '条件：领单/换物资或施救 1 次',
          done: function (G) { return (G.me.qual || 0) > 0 || (G.me.medkit || 0) > 0 || (G.me.bullet || 0) > 0 || G.me._doing === 'revive'; },
        },
        {
          title: '搜尸取证与报告',
          desc: mob ? '在尸体 ' + N.searchR + ' 米内点 [搜尸] 取证，点 [报告] 拉铃开会（全局限 2 次）。'
                    : '在尸体 ' + N.searchR + ' 米内按 [C] 搜证、[X] 拖放，按 [R] 拉铃开会（全局限 2 次）。',
          cond: '条件：搜尸或进入会议',
          done: function (G) { return G.me._doing === 'search' || !!G.meet; },
        },
      ];
    }
    return [
      {
        title: '潜行与近身视野',
        desc: mvDesc + '；暗区有 3.5 米近身视野，注意避开保安机器人扇形区。',
        cond: '条件：累计移动 3 米',
        done: function (G, st) { return st.moved >= 3; },
      },
      {
        title: '出刀时机与 ' + N.red + 's 红身',
        desc: mob ? '入夜带 1 刀（' + N.knifeCD + 's 回刀），靠近点 [出刀]，趁 ' + N.red + 's 红身消失前撤离或 [拖尸]。'
                  : '入夜带 1 刀（' + N.knifeCD + 's 回刀），靠近按 ' + kAtk + ' 出刀，趁 ' + N.red + 's 红身消失前撤离或 [X] 藏尸。',
        cond: '条件：成功出刀 1 次',
        done: function (G) { return (G.me.knife | 0) < 1 || (G.me.redT || 0) > 0 || (G.stats && G.stats.knives > 0); },
      },
      {
        title: '钻管道快速转移',
        desc: mob ? '站在管道口点 [交互] 瞬移（冷却 ' + N.pipeCD + 's，出管短暂加速），别当面钻管。'
                  : '站在管道口按 [E] 瞬移（冷却 ' + N.pipeCD + 's，出管短暂加速），别当面钻管。',
        cond: '条件：钻管道 1 次',
        done: function (G) { return (G.me._pipeCD || 0) > 0; },
      },
      {
        title: '破坏舱室或停摆无人机',
        desc: mob ? '点 [破坏] 选舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分），或贴近无人机停摆（不红身）。'
                  : '按 [Z] 破坏舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分），或贴近无人机停摆（不红身）；' + kSht + ' 可开枪。',
        cond: '条件：发动 1 次破坏',
        done: function (G) { return !!G.me.sabUsed || !!G.medbotDead || !!G.secbotDead; },
      },
    ];
  }

  function buildHumanTrainingSteps() {
    var N = nums();
    var mob = isTouch();
    var kSht = isWasd() ? '[左键/空格]' : '[空格]';
    return [
      {
        title: '① 中央会议室 · 领初始申请单',
        desc: mob ? '按脚下箭头走到圆桌，点 [交互] 领取初始物资申请单（其余舱室门已锁死）。'
                  : '按脚下箭头走到圆桌，按 [E] 领取初始物资申请单（其余舱室门已锁死）。',
        cond: '目标：领取初始申请单',
        done: function (G) { return (G.me.qual | 0) >= 1; },
      },
      {
        title: '② 食堂 · 普通任务维修',
        desc: mob ? '通往食堂的门已解锁！到食堂任务点点 [交互] 完成一次普通维修。'
                  : '通往食堂的门已解锁！到食堂任务点按 [E] 完成一次普通维修。',
        cond: '目标：完成食堂维修任务',
        done: function (G) { return (G.me.tIdx | 0) >= 1 || G.prog > 0; },
      },
      {
        title: '③ 医疗间 · 搜尸点领申请单 → 拖入 → 残电无人机救援',
        desc: mob ? '医疗间门口有伤员：点 [搜尸] 打开面板后手动点击领取第 2 张申请单，再 [拖拽] 进医疗间交无人机救起。'
                  : '医疗间门口有伤员：按 [C] 打开搜尸面板手动点击领取第 2 张申请单，再按 [X] 拖入医疗间交无人机救起。',
        cond: '目标：搜尸 + 拖进医疗间由无人机救起（耗尽电量）',
        done: function (G) {
          var npc = G.agents.find(function (a) { return a !== G.me && !a.exiled; });
          return !!(G.tutSearched3 && npc && !npc.downed && (G.medbotLeft | 0) <= 0);
        },
      },
      {
        title: '④ 医疗间 → 军械库走廊 · 换医疗包救人',
        desc: mob ? '无人机已耗尽电量！用 1 张申请单在医疗间点 [交互] 换医疗包，去军械库上方走廊点 [施救] 救起伤员。'
                  : '无人机已耗尽电量！用 1 张申请单在医疗间按 [E] 换医疗包，去军械库上方走廊按 [F] 救起伤员。',
        cond: '目标：换医疗包并救起走廊伤员（带 ' + N.stun + 's 瘫痪）',
        done: function (G) {
          var npc = G.agents.find(function (a) { return a !== G.me && !a.exiled; });
          return !!(npc && !npc.downed && (G.stats && G.stats.medkitRevives > 0));
        },
      },
      {
        title: '⑤ 军械库 · 申请单换子弹 → 射杀目标',
        desc: mob ? '进军械库用申请单点 [交互] 领子弹，瞄准目标点 [开枪] 击倒（飞弹带强辅助瞄准，贴脸更好命中）。'
                  : '进军械库用申请单按 [E] 领子弹，鼠标瞄准目标按 ' + kSht + ' 发射飞弹击倒（±25° / 贴脸 ±70° 强辅助吸附）。',
        cond: '目标：换子弹并射杀军械库内鬼目标',
        done: function (G) {
          var npc = G.agents.find(function (a) { return a !== G.me && !a.exiled; });
          return !!(npc && (npc.downed || !npc.alive));
        },
      },
      {
        title: '⑥ 娱乐室 · 躲避内鬼追逐 6 秒',
        desc: '内鬼正在追你！在娱乐室躲避追逐 6 秒不被刀到；若被刀到会直接重置回娱乐室门口重来。',
        cond: '目标：6 秒内不被内鬼刀到',
        done: function (G) { return (G.tutChaseT || 0) >= 6; },
      },
      {
        title: '⑦ 监控室 · 修故障 → 高难任务 → 看监控',
        desc: mob ? '进门突发故障且内鬼逃向走廊！按顺序：[交互] 修故障 → 完成高难任务 → 打开 [监控]。'
                  : '进门突发故障且内鬼逃向走廊！按顺序：[E] 修故障 → 完成高难任务 → [E] 看监控。',
        cond: '目标：修故障 + 高难任务 + 按 [E] 看监控',
        done: function (G) { return !!(G.tutEnteredCam && G.tutFixedCam && G.tutTaskCam && G.tutSawCam); },
      },
      {
        title: '⑧ 走廊遇尸按 R 召开会议',
        desc: mob ? '前往走廊尸体旁点 [报告] 进入正式会议并完成投票。'
                  : '前往走廊尸体旁按 [R] 进入正式会议并完成投票。',
        cond: '目标：按 [R] 报告并完成会议流程',
        done: function (G) { return !!G.tutMeetDone; },
      },
    ];
  }

  function buildAlienTrainingSteps() {
    var mob = isTouch();
    var kAtk = isWasd() ? '[右键/Q]' : '[Q]';
    return [
      {
        title: '① 仓库 · 等人群离开后追杀落单并钻管逃离',
        desc: mob ? '先等仓库里的 3 名船员走出去！确认落单后再追上点 [出刀]，趁击杀加速冲进右侧管道（被尚未离开的人看到则重来）。'
                  : '先等仓库里的 3 名船员走出去！确认落单后再追上按 ' + kAtk + ' 出刀，趁击杀加速按 [E] 钻右侧管道（被尚未离开的人看到则重来）。',
        cond: '目标：等 3 人离开仓库后击杀并钻管道抵达引擎',
        done: function (G) { return !!G.tutUsedPipe1; },
      },
      {
        title: '② 引擎 · 刀冷却期间发动破坏',
        desc: mob ? '此时出刀正在冷却！直接点 [破坏] 选舱室发动破坏。'
                  : '此时出刀正在冷却！直接按 [Z] 打开破坏面板发动破坏。',
        cond: '目标：发动 1 次舱室破坏',
        done: function (G) { return !!G.me.sabUsed; },
      },
      {
        title: '③ 生态舱 · 在人群中假装做任务',
        desc: mob ? '生态舱内有多名船员巡逻！走到任务点点 [交互] 读条假装做任务混过视野。'
                  : '生态舱内有多名船员巡逻！走到任务点按 [E] 读条假装做任务混过视野。',
        cond: '目标：完成 1 次假装做任务',
        done: function (G) { return !!G.tutFakeDone || (G.me._fakeCD || 0) > 0; },
      },
      {
        title: '④ 配电室 · 拉闸断电全船变黑 → 拖尸藏人',
        desc: mob ? '进配电室先点 [拉闸] 让全船由白变黑，再 [拖拽] 尸体藏入右下角暗处放下。'
                  : '进配电室先按 [E] 拉闸让全船由白变黑，再按 [X] 拖尸藏入右下角暗处放下。',
        cond: '目标：拉闸断电 + 把尸体藏入暗角',
        done: function (G) { return G.lightState === 2 && !!G.tutHidBody; },
      },
      {
        title: '⑤ 走廊 · 复电过渡与搜尸拾取物资',
        desc: mob ? '离开配电室走向医疗间走廊（外围人机将进入合闸复电），途中靠近尸体点 [搜尸] 并手动拾取零星物资。'
                  : '离开配电室走向医疗间走廊（外围人机将进入合闸复电），途中靠近尸体按 [C] 搜尸并手动拾取零星物资。',
        cond: '目标：全船复电并搜索走廊尸体',
        done: function (G) {
          var corp = G.agents.find(function (a) { return a !== G.me && !a.alive && !a.exiled; });
          return G.lightState !== 2 && !!(corp && corp.searched);
        },
      },
      {
        title: '⑥ 医疗间 · 把伤员拖离无人机 → 钻管回会议室',
        desc: mob ? '限时把伤员 [拖离] 医疗无人机打断救援，随后直接钻医疗间管道回到中央会议室！'
                  : '限时把伤员 [X] 拖离医疗无人机打断救援，随后直接按 [E] 钻医疗间管道回中央会议室！',
        cond: '目标：拖开伤员 + 钻管道回会议室',
        done: function (G) {
          return !!G.tutDraggedOut && (G.me.x >= 32 && G.me.x <= 74 && G.me.y >= 25 && G.me.y <= 41);
        },
      },
    ];
  }

  function buildMedbotSteps() {
    var mob = isTouch();
    var kAtk = isWasd() ? '[右键/Q]' : '[Q]';
    return [
      {
        title: '内鬼专项 · 刀掉医疗无人机',
        desc: mob ? '靠近医疗间内的医疗无人机，点击 [出刀] 将其击毁（停摆本夜医疗救援）。'
                  : '靠近医疗间内的医疗无人机，按 ' + kAtk + ' 出刀将其击毁（停摆本夜医疗救援）。',
        cond: '目标：刀掉医疗无人机',
        done: function (G) { return !!G.medbotDead; },
      },
    ];
  }

  function buildSecbotSteps() {
    var mob = isTouch();
    var kAtk = isWasd() ? '[右键/Q]' : '[Q]';
    var kSht = isWasd() ? '[左键/空格]' : '[空格]';
    return [
      {
        title: '① 保安周旋 · 不被逮捕并刀杀游荡者',
        desc: mob ? '避开保安机器人扇形区（被逮捕即失败），趁游荡船员走出视野盲区时点 [出刀] 击倒。'
                  : '避开保安机器人扇形区（被逮捕即失败），趁游荡船员走出视野盲区时按 ' + kAtk + ' 出刀击倒。',
        cond: '目标：不被逮捕并刀杀目标',
        done: function (G) { return !!G.tutSecStage1Ok; },
      },
      {
        title: '② 保安周旋 · 不被逮捕并开枪击杀游荡者',
        desc: mob ? '同样避开保安扇形视野！瞄准游荡船员点 [开枪] 击倒（被逮捕重置）。'
                  : '同样避开保安扇形视野！鼠标瞄准游荡船员按 ' + kSht + ' 开枪击倒（被逮捕重置）。',
        cond: '目标：不被逮捕并开枪击倒目标',
        done: function (G) { return !!G.tutSecStage2Ok; },
      },
      {
        title: '③ 保安拆解 · 绕后刀掉保安机器人',
        desc: mob ? '绕到保安机器人背后，点 [出刀] 直接将其击毁（正面视野内出刀/开枪会被先发制人拘捕）。'
                  : '绕到保安机器人背后，按 ' + kAtk + ' 直接将其击毁（正面视野内出刀/开枪会被先发制人拘捕）。',
        cond: '目标：刀掉保安机器人',
        done: function (G) { return !!G.secbotDead; },
      },
    ];
  }

  function buildSelfReviveSteps() {
    var N = nums();
    var mob = isTouch();
    return [
      {
        title: '① 医疗间 · 领取医疗包',
        desc: mob ? '先用申请单在医疗间补给点点击 [交互] 领取 1 个医疗包。'
                  : '先用申请单在医疗间补给点按 [E] 领取 1 个医疗包。',
        cond: '目标：持有医疗包（medkit ≥ 1）',
        done: function (G) { return (G.me.medkit | 0) >= 1; },
      },
      {
        title: '② 濒死自救 · 抢在人机拖走前按 F',
        desc: mob ? '你已被内鬼击伤！人机正在赶来，趁它把你拖走打断前赶紧点 [自救]（' + N.selfRev + 's）。'
                  : '你已被内鬼击伤！人机正在赶来，趁它把你拖走打断前赶紧按 [F] 自救（' + N.selfRev + 's）。',
        cond: '目标：在人机赶到前完成自救',
        done: function (G) { return !!G.tutSelfRevHit && !G.me.downed; },
      },
      {
        title: '③ 完全瘫痪 · 僵直 ' + N.stun + ' 秒等待恢复',
        desc: '自救起身后会进入 ' + N.stun + ' 秒完全瘫痪：看不见周围人名字、无法移动和任何交互，撑过 ' + N.stun + ' 秒恢复正常！',
        cond: '目标：等待 ' + N.stun + ' 秒瘫痪结束',
        done: function (G) { return (G.me.stunT || 0) <= 0; },
      },
    ];
  }

  function buildGhostSteps() {
    var mob = isTouch();
    return [
      {
        title: '① 人类幽灵 · 穿墙全视修任务',
        desc: mob ? '人类死后变幽灵可穿墙飞行且全图可见！直接穿墙飞到食堂点 [交互] 修完 1 分任务。'
                  : '人类死后变幽灵可穿墙飞行且全图可见！直接穿墙飞到食堂按 [E] 修完 1 分任务。',
        cond: '目标：幽灵完成 1 分维修任务',
        done: function (G) { return (G.me.ghostPts || 0) >= 1; },
      },
      {
        title: '② 内鬼幽灵 · 全局 1 次幽灵破坏',
        desc: mob ? '已切为内鬼幽灵！点击 [破坏] 选任意外舱发动全局仅 1 次的「幽灵破坏」。'
                  : '已切为内鬼幽灵！按 [Z] 选任意外舱发动全局仅 1 次的「幽灵破坏」。',
        cond: '目标：发动 1 次幽灵破坏',
        done: function (G) { return !!G.alienGhostSabUsed; },
      },
    ];
  }

  function buildTrainingSteps(track) {
    if (track === 'alien') return buildAlienTrainingSteps();
    if (track === 'alien_medbot') return buildMedbotSteps();
    if (track === 'alien_secbot') return buildSecbotSteps();
    if (track === 'self_revive') return buildSelfReviveSteps();
    if (track === 'ghost') return buildGhostSteps();
    return buildHumanTrainingSteps();
  }

  function ensureHud() {
    ensureTutStyle();
    var root = document.getElementById('v3-root');
    if (!root) return null;
    var hud = document.getElementById('tut-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'tut-hud';
      root.appendChild(hud);
    }
    return hud;
  }

  function renderHud(G) {
    if (!state || state.closed) return;
    var hud = ensureHud();
    if (!hud) return;
    var st = state.steps[state.idx];
    if (!st) { finishTut(G); return; }
    var total = state.steps.length;
    var roleBtn = '';
    var nextTxt = (state.idx + 1 >= total) ? '完成教程' : '下一步';
    var exitTxt = state.isTrain ? '结束训练' : '跳过教程';
    var navBtns = state.isTrain
      ? ''
      : ('<button type="button" class="th-b" id="th-next">' + nextTxt + '</button>');
    hud.innerHTML =
      '<div class="th-box">' +
      '  <div class="th-top">' +
      '    <div><span class="th-step">' + (state.isTrain ? '训练 ' : '引导 ') + (state.idx + 1) + ' / ' + total + '</span>' +
      '    <span class="th-title">' + st.title + '</span></div>' +
      '    <button type="button" class="th-b" id="th-exit">' + exitTxt + '</button>' +
      '  </div>' +
      '  <p class="th-desc">' + st.desc + '</p>' +
      '  <div class="th-acts"><span class="th-cond">' + st.cond + '</span>' +
      '    <div class="th-btns">' + roleBtn + navBtns +
      '    </div>' +
      '  </div>' +
      '</div>';
    hud.querySelector('#th-exit').onclick = function () {
      if (state.isTrain && global.SKV3 && global.SKV3.stop) {
        onGameStop();
        global.SKV3.stop();
      } else {
        finishTut(G);
      }
    };
    var btnNext = hud.querySelector('#th-next');
    if (btnNext) btnNext.onclick = function () {
      state.idx++;
      if (state.idx >= state.steps.length) finishTut(G);
      else {
        if (state.isTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(state.idx + 1, true);
        renderHud(G);
      }
    };
  }

  function showTrainDoneModal(track) {
    ensureTutStyle();
    var m = document.getElementById('tut-done-modal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'tut-done-modal';
      document.body.appendChild(m);
    }
    var summaryMap = {
      alien: '恭喜完成<b class="tg-hi">内鬼左半圈训练</b>！已掌握追杀逃逸、破坏、伪装、拉闸藏尸与打断无人机。',
      alien_medbot: '恭喜完成<b class="tg-hi">刀掉医疗无人机</b>专项训练！',
      alien_secbot: '恭喜完成<b class="tg-hi">刀掉保安机器人</b>专项训练！',
      self_revive: '恭喜完成<b class="tg-hi">倒地自救与 6s 完全瘫痪</b>专项训练！',
      ghost: '恭喜完成<b class="tg-hi">幽灵态续战（人类幽灵 & 内鬼幽灵）</b>专项训练！',
      human: '恭喜完成<b class="tg-hi">人类右半圈训练</b>！已掌握领单补给、拖尸救援、开枪、躲避、修故障与会议投票。',
    };
    m.className = 'fs-overlay';
    m.innerHTML =
      '<div class="tg-shell">' +
      '  <header class="fs-header">' +
      '    <div class="fs-head-left">' +
      '      <strong class="fs-title">训练已完成</strong>' +
      '      <span class="fs-sub">TRAINING COMPLETE · 科目达标</span>' +
      '    </div>' +
      '  </header>' +
      '  <main class="fs-main tg-main-center">' +
      '    <div class="tg-modal-box tg-center">' +
      '      <p class="tg-p">' + (summaryMap[track] || summaryMap.human) + '</p>' +
      '      <div class="tg-act-row tg-center">' +
      '        <button type="button" class="fs-btn fs-btn-primary" id="tdone-home">结束并返回主页</button>' +
      '      </div>' +
      '    </div>' +
      '  </main>' +
      '  <footer class="fs-footer">' +
      '    <div class="fs-foot-left"><span class="fs-hint">可在新手教程中随时重练任意科目</span></div>' +
      '    <div class="fs-foot-right"></div>' +
      '  </footer>' +
      '</div>';
    m.querySelector('#tdone-home').onclick = function () {
      if (m.parentNode) m.parentNode.removeChild(m);
      onGameStop();
      if (global.SKV3 && global.SKV3.stop) global.SKV3.stop();
    };
  }

  function finishTut(G) {
    if (!state) return;
    var wasTrain = !!state.isTrain;
    var track = state.track || 'human';
    if (!wasTrain) {
      var cfg = loadCfg();
      if (G && G.me && G.me.alien) cfg.doneAlien = true;
      else cfg.doneHuman = true;
      saveCfg(cfg);
    }
    state.closed = true;
    if (wasTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(0);
    var hud = document.getElementById('tut-hud');
    if (hud && hud.parentNode) hud.parentNode.removeChild(hud);
    if (wasTrain) {
      showTrainDoneModal(track);
    }
  }

  function onGameStart(G) {
    onGameStop();
    if (!G || G.spectMode || G.designMode || G.simMode) return;
    /* 2026-12-23 文案分模式收口：经典新手引导（做任务/手电/报告）只在经典局与盲鬼局自动弹出；
       热点/护送/暗舱/逃生/头目/人类守卫核心/生化不再叠加「引导 1/4 移动与手电视野」等串台步骤 */
    if (G.extMode || G.brawlMode || G.bioMode) return;
    if (!G.me) return;
    var isTrain = !!G.tutorialMode;
    if (!isTrain) {
      var cfg = loadCfg();
      if (!cfg.auto) return;
      if (G.me.alien && cfg.doneAlien) return;
      if (!G.me.alien && cfg.doneHuman) return;
    }
    state = {
      isTrain: isTrain,
      track: isTrain ? (G.tutorialTrack || 'human') : null,
      idx: 0,
      moved: 0,
      chaseSurvive: 0,
      lastT: performance.now(),
      lx: G.me.x,
      ly: G.me.y,
      steps: isTrain ? buildTrainingSteps(G.tutorialTrack || 'human') : buildInGameSteps(!!G.me.alien),
      closed: false,
    };
    if (isTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(1);
    renderHud(G);
  }

  function tick(G) {
    if (!state || state.closed || !G || !G.me) return;
    var now = performance.now();
    var dt = Math.min(0.1, Math.max(0, (now - (state.lastT || now)) / 1000));
    state.lastT = now;
    state.moved += Math.hypot(G.me.x - state.lx, G.me.y - state.ly);
    state.lx = G.me.x;
    state.ly = G.me.y;
    var st = state.steps[state.idx];
    if (st && st.done(G, state)) {
      state.idx++;
      if (state.idx >= state.steps.length) finishTut(G);
      else {
        if (state.isTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(state.idx + 1);
        renderHud(G);
      }
    }
  }

  function onGameStop() {
    state = null;
    var hud = document.getElementById('tut-hud');
    if (hud && hud.parentNode) hud.parentNode.removeChild(hud);
    var dm = document.getElementById('tut-deduct-modal');
    if (dm && dm.parentNode) dm.parentNode.removeChild(dm);
    var tm = document.getElementById('tut-done-modal');
    if (tm && tm.parentNode) tm.parentNode.removeChild(tm);
  }

  function onReportBody(G) {
    if (!G || !G.tutorialMode) return;
    ensureTutStyle();
    var m = document.getElementById('tut-deduct-modal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'tut-deduct-modal';
      document.body.appendChild(m);
    }
    m.className = 'fs-overlay';
    m.innerHTML =
      '<div class="tg-shell">' +
      '  <header class="fs-header">' +
      '    <div class="fs-head-left">' +
      '      <strong class="fs-title">紧急会议 · 小剧情推演</strong>' +
      '      <span class="fs-sub">EMERGENCY MEETING · 按 R 报告触发</span>' +
      '    </div>' +
      '  </header>' +
      '  <main class="fs-main tg-main-center">' +
      '    <div class="tg-modal-box">' +
      '      <span class="tg-tag">推演演练</span>' +
      '      <p class="tg-p tg-p-lead"><b class="tg-hi">案发现场：</b>监控室通往中央会议室的走廊发现尸体。</p>' +
      '      <ul class="tg-list">' +
      '        <li><b>线索 1（你的目击）：</b>刚才一进监控室就发生故障，有黑影直接往走廊逃跑。</li>' +
      '        <li><b>线索 2（食堂证言）：</b>1 号船员一直在食堂修机械，有完整不在场证明。</li>' +
      '        <li><b>线索 3（监控回放）：</b>3 号目标曾在监控室与走廊交界徘徊且无任务记录。</li>' +
      '      </ul>' +
      '      <p class="tg-p tg-ask"><b>请结合线索投票放逐最可疑的目标：</b></p>' +
      '      <div class="tg-act-row">' +
      '        <button type="button" class="fs-btn" id="td-v1">投 1 号（食堂船员）</button>' +
      '        <button type="button" class="fs-btn fs-btn-primary" id="td-v3">投 3 号（监控室逃窜者）</button>' +
      '      </div>' +
      '    </div>' +
      '  </main>' +
      '  <footer class="fs-footer">' +
      '    <div class="fs-foot-left"><span class="fs-hint">结合线索选出最可疑目标完成本步训练</span></div>' +
      '    <div class="fs-foot-right"></div>' +
      '  </footer>' +
      '</div>';
    m.querySelector('#td-v1').onclick = function () {
      var p = m.querySelector('p:last-of-type');
      if (p) p.innerHTML = '<b class="tg-bad">1 号在食堂有完整维修记录！再核对监控室逃跑路线试试。</b>';
    };
    m.querySelector('#td-v3').onclick = function () {
      if (m.parentNode) m.parentNode.removeChild(m);
      G.tutMeetDone = true;
    };
  }

  function openSubModal() {
    ensureTutStyle();
    var m = document.getElementById('tut-sub-modal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'tut-sub-modal';
      m.className = 'fs-overlay';
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.setAttribute('aria-label', '子教程栏目');
      document.body.appendChild(m);
    }
    var items = [
      { num: '01', track: 'alien_medbot', tag: '内鬼专项', title: '刀掉医疗无人机', desc: '潜入医疗间击毁医疗无人机，瘫痪本夜远程自动救援，阻断人类伤员自愈通道。' },
      { num: '02', track: 'alien_secbot', tag: '内鬼专项', title: '保安机器人对抗（3 关）', desc: '避开正面扇形视野分别用刀、用枪击杀游荡船员，再绕后拆解保安机器人。' },
      { num: '03', track: 'self_revive', tag: '人类专项', title: '倒地自救与 6s 完全瘫痪', desc: '领取医疗包被击倒后抢在人机拖走前按 [F] 完成自救，并体验 6 秒起身瘫痪期。' },
      { num: '04', track: 'ghost', tag: '通用专项', title: '幽灵态续战', desc: '分别体验人类幽灵穿墙修任务攒分翻盘，以及内鬼幽灵全局 1 次「幽灵破坏」。' },
    ];
    m.className = 'fs-overlay';
    m.innerHTML =
      '<div class="tg-shell">' +
      '  <header class="fs-header">' +
      '    <div class="fs-head-left">' +
      '      <strong class="fs-title">专项子教程</strong>' +
      '      <span class="fs-sub">DECK 01 SPECIALIST DRILLS · 上层舰岛 4 项专项训练</span>' +
      '    </div>' +
      '    <div class="fs-head-right">' +
      '      <button type="button" class="fs-esc-btn" id="tsub-close-top">[ESC] 关闭</button>' +
      '    </div>' +
      '  </header>' +
      '  <main class="fs-main tg-main-center">' +
      '    <div class="tg-sub-wrap">' +
      '      <div class="tg-subgrid">' +
      items.map(function (it) {
        return '<article class="tg-subcard">' +
          '  <div class="tg-subcard-top">' +
          '    <div class="tg-subcard-meta"><span class="tg-tag">' + it.tag + '</span><span class="tg-subcard-num">' + it.num + '</span></div>' +
          '    <h4 class="tg-subb-t">' + it.title + '</h4>' +
          '    <p class="tg-subb-d">' + it.desc + '</p>' +
          '  </div>' +
          '  <button type="button" class="tg-subcard-cta" data-sub="' + it.track + '">开始专项训练</button>' +
          '</article>';
      }).join('') +
      '      </div>' +
      '    </div>' +
      '  </main>' +
      '  <footer class="fs-footer">' +
      '    <div class="fs-foot-left"><span class="fs-hint">上层舰岛专项科目 · 每项约 30–60 秒独立实战演练</span></div>' +
      '    <div class="fs-foot-right">' +
      '      <button type="button" class="fs-btn" id="tsub-back">返回上一级</button>' +
      '      <button type="button" class="fs-btn" id="tsub-close">[ESC] 关闭</button>' +
      '    </div>' +
      '  </footer>' +
      '</div>';
    m.classList.remove('hide');
    m.style.display = 'flex';
    m.querySelector('#tsub-close').onclick = closeSubModal;
    m.querySelector('#tsub-close-top').onclick = closeSubModal;
    m.querySelector('#tsub-back').onclick = function () {
      closeSubModal();
      returnToTutHub();
    };
    m.querySelectorAll('[data-sub]').forEach(function (b) {
      b.onclick = function () {
        var tr = b.getAttribute('data-sub');
        closeSubModal();
        var hub = document.getElementById('lobby-pop-tut');
        if (hub) hub.hidden = true;
        startTraining(tr);
      };
    });
  }
  function closeSubModal() {
    var m = document.getElementById('tut-sub-modal');
    if (m) {
      m.classList.add('hide');
      m.style.display = 'none';
    }
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      try { document.activeElement.blur(); } catch (_) {}
    }
  }

  function syncDeck() {
    var deckId = getActiveDeckId();
    var isDeck2 = deckId === 'map2';
    var grid = document.getElementById('tut-hub-grid');
    if (grid) {
      grid.classList.toggle('is-deck2', isDeck2);
      var cards = grid.querySelectorAll('[data-tut-deck]');
      for (var i = 0; i < cards.length; i++) {
        var want = cards[i].getAttribute('data-tut-deck');
        cards[i].hidden = (want !== deckId);
      }
    }
    var sub = document.getElementById('tut-hub-sub');
    if (sub) {
      sub.textContent = isDeck2
        ? 'DECK 02 · 下层战区演习中心（实弹靶场与模式速查）'
        : 'DECK 01 · 上层舰岛训练中心（社会推理与专项科目）';
    }
    var autoWrap = document.getElementById('tut-auto-guide-wrap');
    if (autoWrap) autoWrap.hidden = isDeck2;
  }

  function bindHome() {
    var cfg = loadCfg();
    var chk = document.getElementById('home-auto-guide');
    var seg = document.getElementById('tut-auto-guide-seg');
    function syncAutoGuideSeg(on) {
      if (!seg) return;
      seg.querySelectorAll('button[data-val]').forEach(function (b) {
        var sel = (b.getAttribute('data-val') === '1') === !!on;
        b.classList.toggle('sel', sel);
        b.setAttribute('aria-pressed', sel ? 'true' : 'false');
      });
    }
    if (chk) {
      chk.checked = cfg.auto;
      syncAutoGuideSeg(cfg.auto);
      chk.onchange = function () {
        var c = loadCfg();
        c.auto = !!chk.checked;
        if (c.auto) { c.doneHuman = false; c.doneAlien = false; }
        saveCfg(c);
        syncAutoGuideSeg(c.auto);
      };
    }
    if (seg) {
      seg.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest('button[data-val]') : null;
        if (!b || !chk) return;
        chk.checked = b.getAttribute('data-val') === '1';
        if (typeof chk.onchange === 'function') chk.onchange();
      });
    }
    var btnHuman = document.getElementById('btn-tut-human') || document.getElementById('btn-tut-train');
    if (btnHuman) btnHuman.onclick = function () { startTraining('human'); };
    var btnAlien = document.getElementById('btn-tut-alien');
    if (btnAlien) btnAlien.onclick = function () { startTraining('alien'); };
    var btnSub = document.getElementById('btn-tut-sub');
    if (btnSub) btnSub.onclick = openSubModal;
    var btnGuide = document.getElementById('btn-tut-guide');
    if (btnGuide) btnGuide.onclick = function () { openGuide(0, 'map1'); };
    var btnRange = document.getElementById('btn-tut-range');
    if (btnRange) {
      btnRange.onclick = function () {
        var hub = document.getElementById('lobby-pop-tut');
        if (hub) hub.hidden = true;
        if (global.SKArmory && typeof global.SKArmory.open === 'function') {
          global.SKArmory.open();
          if (typeof global.SKArmory.setTab === 'function') global.SKArmory.setTab('range');
        }
      };
    }
    var btnGuideM2 = document.getElementById('btn-tut-guide-m2');
    if (btnGuideM2) btnGuideM2.onclick = function () { openGuide(0, 'map2'); };

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      var subM = document.getElementById('tut-sub-modal');
      if (subM && !subM.classList.contains('hide') && subM.style.display !== 'none') {
        closeSubModal();
        ev.stopPropagation();
        return;
      }
      var guideM = document.getElementById('tut-guide-modal');
      if (guideM && !guideM.classList.contains('hide')) {
        closeGuide();
        ev.stopPropagation();
      }
    }, true);

    global.addEventListener('sk:mapchange', syncDeck);
    syncDeck();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindHome);
  else bindHome();

  global.SKTutorial = {
    openGuide: openGuide,
    closeGuide: closeGuide,
    openSubModal: openSubModal,
    closeSubModal: closeSubModal,
    syncDeck: syncDeck,
    startTraining: startTraining,
    onReportBody: onReportBody,
    onGameStart: onGameStart,
    onGameStop: onGameStop,
    tick: tick,
  };
})(typeof window !== 'undefined' ? window : globalThis);
